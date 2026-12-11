"""Core data model for the FIGSA organisation database."""

from __future__ import annotations

import calendar
import secrets
from datetime import date
from decimal import Decimal

from django.conf import settings
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.core.validators import MinValueValidator
from django.db import models, transaction
from django.utils import timezone


# ---------------------------------------------------------------------------
# Reference data
# ---------------------------------------------------------------------------


class Province(models.Model):
    name = models.CharField(max_length=80, unique=True)
    slug = models.SlugField(max_length=80, unique=True)

    class Meta:
        ordering = ["id"]

    def __str__(self) -> str:
        return self.name


class District(models.Model):
    province = models.ForeignKey(Province, on_delete=models.CASCADE, related_name="districts")
    name = models.CharField(max_length=120)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["province", "name"], name="unique_district_per_province"),
        ]

    def __str__(self) -> str:
        return self.name


class Municipality(models.Model):
    district = models.ForeignKey(District, on_delete=models.CASCADE, related_name="municipalities")
    name = models.CharField(max_length=120)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["district", "name"], name="unique_municipality_per_district"),
        ]

    def __str__(self) -> str:
        return self.name


# ---------------------------------------------------------------------------
# Administrators
# ---------------------------------------------------------------------------


class UserManager(BaseUserManager):
    use_in_migrations = True

    def _create_user(self, email, password, **extra_fields):
        if not email:
            raise ValueError("An email address is required.")
        email = self.normalize_email(email).lower()
        user = self.model(email=email, **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_user(self, email, password=None, **extra_fields):
        extra_fields.setdefault("role", User.Role.PROVINCIAL)
        return self._create_user(email, password, **extra_fields)

    def create_superuser(self, email, password=None, **extra_fields):
        extra_fields.setdefault("role", User.Role.SUPER)
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        if extra_fields.get("role") != User.Role.SUPER:
            raise ValueError("Superusers must have the super administrator role.")
        return self._create_user(email, password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    class Role(models.TextChoices):
        SUPER = "super", "Super Administrator"
        PROVINCIAL = "provincial", "Provincial Administrator"

    email = models.EmailField(unique=True)
    name = models.CharField(max_length=120)
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.PROVINCIAL)
    province = models.ForeignKey(
        Province,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="administrators",
    )
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    must_change_password = models.BooleanField(default=False)
    date_joined = models.DateTimeField(default=timezone.now)
    last_login = models.DateTimeField(null=True, blank=True)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["name"]

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return f"{self.name} <{self.email}>"

    def clean(self):
        from django.core.exceptions import ValidationError

        if self.role == self.Role.PROVINCIAL and not self.province_id:
            raise ValidationError({"province": "A provincial administrator must be linked to a province."})
        if self.role == self.Role.SUPER:
            self.province = None

    @property
    def is_super_admin(self) -> bool:
        return self.role == self.Role.SUPER

    @property
    def is_provincial_admin(self) -> bool:
        return self.role == self.Role.PROVINCIAL


# ---------------------------------------------------------------------------
# Sporting codes and provincial registration
# ---------------------------------------------------------------------------


class SportingCode(models.Model):
    name = models.CharField(max_length=120, unique=True)
    slug = models.SlugField(max_length=120, unique=True)
    description = models.TextField(blank=True, default="")
    affiliation_fee_cents = models.PositiveIntegerField(null=True, blank=True)
    team_fee_cents = models.PositiveIntegerField(null=True, blank=True)
    player_fee_cents = models.PositiveIntegerField(null=True, blank=True)
    active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class CodeRegistration(models.Model):
    """A sporting code registered in a particular province.

    Fee fields left blank inherit the national fee configured on the code.
    """

    code = models.ForeignKey(SportingCode, on_delete=models.CASCADE, related_name="registrations")
    province = models.ForeignKey(Province, on_delete=models.CASCADE, related_name="code_registrations")
    affiliation_fee_cents = models.PositiveIntegerField(null=True, blank=True)
    team_fee_cents = models.PositiveIntegerField(null=True, blank=True)
    player_fee_cents = models.PositiveIntegerField(null=True, blank=True)
    active = models.BooleanField(default=True)
    registered_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["province_id", "code__name"]
        constraints = [
            models.UniqueConstraint(fields=["code", "province"], name="unique_code_per_province"),
        ]

    def __str__(self) -> str:
        return f"{self.code.name} — {self.province.name}"

    def resolved_fee(self, field: str) -> int | None:
        """Resolve a fee by kind: 'affiliation', 'team' or 'player'."""
        attribute = f"{field}_fee_cents"
        override = getattr(self, attribute)
        if override is not None:
            return override
        national = getattr(self.code, attribute)
        if national is not None:
            return national
        return OrganisationSettings.load().standard_fee(field)


# ---------------------------------------------------------------------------
# Membership
# ---------------------------------------------------------------------------


def add_months(start: date, months: int) -> date:
    month_index = start.month - 1 + months
    year = start.year + month_index // 12
    month = month_index % 12 + 1
    day = min(start.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)


class Member(models.Model):
    class IdType(models.TextChoices):
        SA_ID = "sa_id", "South African ID"
        PASSPORT = "passport", "Passport"
        OTHER = "other", "Other identification"

    class Gender(models.TextChoices):
        FEMALE = "female", "Female"
        MALE = "male", "Male"
        OTHER = "other", "Other"
        UNDISCLOSED = "undisclosed", "Prefer not to say"

    membership_number = models.CharField(max_length=30, unique=True, editable=False)
    first_name = models.CharField(max_length=80)
    last_name = models.CharField(max_length=80)
    id_type = models.CharField(max_length=20, choices=IdType.choices, default=IdType.SA_ID)
    id_number = models.CharField(max_length=40, blank=True, default="")
    date_of_birth = models.DateField(null=True, blank=True)
    gender = models.CharField(max_length=20, choices=Gender.choices, blank=True, default="")
    nationality = models.CharField(max_length=60, default="South African")
    phone = models.CharField(max_length=40, blank=True, default="")
    email = models.EmailField(blank=True, default="")
    address_line1 = models.CharField(max_length=160, blank=True, default="")
    address_line2 = models.CharField(max_length=160, blank=True, default="")
    suburb = models.CharField(max_length=120, blank=True, default="")
    city = models.CharField(max_length=120, blank=True, default="")
    province = models.ForeignKey(Province, on_delete=models.PROTECT, related_name="members")
    district = models.ForeignKey(District, null=True, blank=True, on_delete=models.SET_NULL, related_name="members")
    municipality = models.ForeignKey(
        Municipality, null=True, blank=True, on_delete=models.SET_NULL, related_name="members"
    )
    start_date = models.DateField(default=date.today)
    expiry_date = models.DateField(editable=False)
    deactivated = models.BooleanField(default=False)
    deactivated_reason = models.CharField(max_length=240, blank=True, default="")
    notes = models.TextField(blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="members_created"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["membership_number"]),
            models.Index(fields=["province", "deactivated"]),
            models.Index(fields=["last_name", "first_name"]),
        ]

    def __str__(self) -> str:
        return f"{self.first_name} {self.last_name} ({self.membership_number})"

    def save(self, *args, **kwargs):
        months = 12
        settings_row = OrganisationSettings.objects.filter(pk=1).first()
        if settings_row:
            months = settings_row.membership_term_months
        self.expiry_date = add_months(self.start_date, months)
        super().save(*args, **kwargs)

    @property
    def status(self) -> str:
        if self.deactivated:
            return "inactive"
        if self.expiry_date < timezone.localdate():
            return "expired"
        return "active"

    @property
    def full_name(self) -> str:
        return f"{self.first_name} {self.last_name}".strip()


# ---------------------------------------------------------------------------
# Teams and players
# ---------------------------------------------------------------------------


class Team(models.Model):
    name = models.CharField(max_length=120)
    code = models.ForeignKey(SportingCode, on_delete=models.PROTECT, related_name="teams")
    province = models.ForeignKey(Province, on_delete=models.PROTECT, related_name="teams")
    district = models.ForeignKey(District, null=True, blank=True, on_delete=models.SET_NULL, related_name="teams")
    municipality = models.ForeignKey(
        Municipality, null=True, blank=True, on_delete=models.SET_NULL, related_name="teams"
    )
    contact_name = models.CharField(max_length=120, blank=True, default="")
    contact_phone = models.CharField(max_length=40, blank=True, default="")
    contact_email = models.EmailField(blank=True, default="")
    fee_cents = models.PositiveIntegerField(null=True, blank=True)
    registered_at = models.DateField(default=date.today)
    active = models.BooleanField(default=True)
    notes = models.TextField(blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="teams_created"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["code", "province", "name"], name="unique_team_name_per_code_province"),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.code.name})"


class Registration(models.Model):
    """A public registration profile for a player, team or organisation.

    Public visitors can submit a registration without an account and later
    check its status and assigned competition level using the reference number
    plus the contact email or phone number they supplied.
    """

    class Kind(models.TextChoices):
        PLAYER = "player", "Player"
        TEAM = "team", "Team"
        ORGANISATION = "organisation", "Organisation"

    class Status(models.TextChoices):
        PENDING = "pending", "Pending review"
        ACTIVE = "active", "Active"
        INACTIVE = "inactive", "Inactive"
        REJECTED = "rejected", "Rejected"

    class Level(models.TextChoices):
        NATIONAL = "national", "National"
        PROVINCIAL = "provincial", "Provincial"
        DISTRICTS = "districts", "Districts"
        MUNICIPALITY = "municipality", "Municipality"
        CLUSTER = "cluster", "Cluster"
        LOCAL = "local", "Local"
        VILLAGE = "village", "Village"
        ADMIN_LEVEL = "admin_level", "Admin Level"

    reference = models.CharField(max_length=30, unique=True, editable=False)
    kind = models.CharField(max_length=20, choices=Kind.choices)
    first_name = models.CharField(max_length=80)
    last_name = models.CharField(max_length=80)
    team_name = models.CharField(max_length=120, blank=True, default="")
    organisation_name = models.CharField(max_length=160, blank=True, default="")
    email = models.EmailField(blank=True, default="")
    phone = models.CharField(max_length=40, blank=True, default="")
    province = models.ForeignKey(Province, on_delete=models.PROTECT, related_name="registrations")
    district = models.ForeignKey(
        District, null=True, blank=True, on_delete=models.SET_NULL, related_name="registrations"
    )
    municipality = models.ForeignKey(
        Municipality, null=True, blank=True, on_delete=models.SET_NULL, related_name="registrations"
    )
    code = models.ForeignKey(
        SportingCode, null=True, blank=True, on_delete=models.SET_NULL, related_name="public_registrations"
    )
    level = models.CharField(max_length=20, choices=Level.choices, blank=True, default="")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    fee_cents = models.PositiveIntegerField(null=True, blank=True)
    notes = models.TextField(blank=True, default="")
    review_notes = models.TextField(blank=True, default="")
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="registrations_reviewed",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "kind"]),
            models.Index(fields=["province", "status"]),
            models.Index(fields=["reference"]),
        ]

    def save(self, *args, **kwargs):
        if not self.reference:
            alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
            for _ in range(10):
                candidate = f"FIG-{timezone.localdate():%Y}-{''.join(secrets.choice(alphabet) for _ in range(6))}"
                if not Registration.objects.filter(reference=candidate).exists():
                    self.reference = candidate
                    break
            else:  # pragma: no cover - extremely unlikely
                raise ValueError("Could not allocate a unique registration reference.")
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.reference} — {self.display_name}"

    @property
    def display_name(self) -> str:
        if self.kind == self.Kind.TEAM:
            return self.team_name or "Team"
        if self.kind == self.Kind.ORGANISATION:
            return self.organisation_name or "Organisation"
        return f"{self.first_name} {self.last_name}".strip() or "Player"

    @property
    def is_active(self) -> bool:
        return self.status == self.Status.ACTIVE


class Player(models.Model):
    team = models.ForeignKey(Team, on_delete=models.CASCADE, related_name="players")
    first_name = models.CharField(max_length=80)
    last_name = models.CharField(max_length=80)
    gender = models.CharField(max_length=20, choices=Member.Gender.choices, blank=True, default="")
    date_of_birth = models.DateField(null=True, blank=True)
    id_number = models.CharField(max_length=40, blank=True, default="")
    phone = models.CharField(max_length=40, blank=True, default="")
    guardian_name = models.CharField(max_length=120, blank=True, default="")
    guardian_phone = models.CharField(max_length=40, blank=True, default="")
    fee_cents = models.PositiveIntegerField(null=True, blank=True)
    registered_at = models.DateField(default=date.today)
    active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["last_name", "first_name"]

    def __str__(self) -> str:
        return f"{self.first_name} {self.last_name}"


# ---------------------------------------------------------------------------
# Events, competitions and results
# ---------------------------------------------------------------------------


class Event(models.Model):
    class Status(models.TextChoices):
        PLANNED = "planned", "Planned"
        OPEN = "open", "Open for entries"
        IN_PROGRESS = "in_progress", "In progress"
        COMPLETED = "completed", "Completed"
        CANCELLED = "cancelled", "Cancelled"

    name = models.CharField(max_length=160)
    code = models.ForeignKey(SportingCode, null=True, blank=True, on_delete=models.PROTECT, related_name="events")
    province = models.ForeignKey(Province, null=True, blank=True, on_delete=models.PROTECT, related_name="events")
    venue = models.CharField(max_length=160, blank=True, default="")
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PLANNED)
    description = models.TextField(blank=True, default="")
    scores_public = models.BooleanField(
        default=False,
        help_text=(
            "Show this event's live, recent and upcoming scores on the public "
            "scoreboard without requiring a sign-in."
        ),
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="events_created"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-start_date", "name"]

    def __str__(self) -> str:
        return self.name


class Match(models.Model):
    class Status(models.TextChoices):
        SCHEDULED = "scheduled", "Scheduled"
        LIVE = "live", "Live"
        COMPLETED = "completed", "Completed"
        CANCELLED = "cancelled", "Cancelled"

    class ScoringMode(models.TextChoices):
        AGGREGATE = "aggregate", "Single total"
        SETS = "sets", "Sets / periods"

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name="matches")
    code = models.ForeignKey(SportingCode, on_delete=models.PROTECT, related_name="matches")
    home_team = models.ForeignKey(Team, on_delete=models.PROTECT, related_name="home_matches")
    away_team = models.ForeignKey(Team, on_delete=models.PROTECT, related_name="away_matches")
    home_score = models.PositiveIntegerField(null=True, blank=True)
    away_score = models.PositiveIntegerField(null=True, blank=True)
    played_at = models.DateField(null=True, blank=True)
    stage = models.CharField(max_length=80, blank=True, default="")
    scoring_mode = models.CharField(
        max_length=20,
        choices=ScoringMode.choices,
        default=ScoringMode.AGGREGATE,
        help_text=(
            "Aggregate keeps home/away scores as the overall total. Sets derives "
            "the totals from the number of periods won."
        ),
    )
    period_label = models.CharField(
        max_length=24,
        blank=True,
        default="",
        help_text="Optional name for a scoring period, for example Set, Innings or Quarter.",
    )
    clock = models.CharField(
        max_length=24,
        blank=True,
        default="",
        help_text="Optional live clock or period, for example 35' or Set 2.",
    )
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.SCHEDULED)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["played_at", "id"]

    def __str__(self) -> str:
        return f"{self.home_team} vs {self.away_team}"

    def save(self, *args, **kwargs):
        self.updated_at = timezone.now()
        super().save(*args, **kwargs)

    @property
    def winner(self):
        if self.status != self.Status.COMPLETED:
            return None
        if self.home_score is None or self.away_score is None:
            return None
        if self.home_score == self.away_score:
            return "draw"
        return self.home_team_id if self.home_score > self.away_score else self.away_team_id


class MatchPeriod(models.Model):
    """One set, inning, quarter or other scoring period within a match."""

    match = models.ForeignKey(Match, on_delete=models.CASCADE, related_name="periods")
    label = models.CharField(max_length=32, help_text="For example Set 1, Innings 2 or Q3.")
    home_score = models.PositiveIntegerField()
    away_score = models.PositiveIntegerField()
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["order", "id"]
        constraints = [
            models.UniqueConstraint(fields=["match", "order"], name="unique_match_period_order"),
        ]

    def __str__(self) -> str:
        return f"{self.label}: {self.home_score}-{self.away_score}"


# ---------------------------------------------------------------------------
# Payments
# ---------------------------------------------------------------------------


class Payment(models.Model):
    class Category(models.TextChoices):
        MEMBERSHIP = "membership", "Membership"
        TEAM_REGISTRATION = "team_registration", "Team registration"
        PLAYER_REGISTRATION = "player_registration", "Player registration"
        CODE_AFFILIATION = "code_affiliation", "Sporting code affiliation"
        OTHER = "other", "Other"

    class Method(models.TextChoices):
        CASH = "cash", "Cash"
        EFT = "eft", "EFT / bank transfer"
        CARD = "card", "Card"
        MOBILE = "mobile", "Mobile money"
        OTHER = "other", "Other"

    receipt_number = models.CharField(max_length=30, unique=True, editable=False)
    category = models.CharField(max_length=30, choices=Category.choices)
    member = models.ForeignKey(Member, null=True, blank=True, on_delete=models.PROTECT, related_name="payments")
    team = models.ForeignKey(Team, null=True, blank=True, on_delete=models.PROTECT, related_name="payments")
    player = models.ForeignKey(Player, null=True, blank=True, on_delete=models.PROTECT, related_name="payments")
    code_registration = models.ForeignKey(
        CodeRegistration, null=True, blank=True, on_delete=models.PROTECT, related_name="payments"
    )
    province = models.ForeignKey(Province, null=True, blank=True, on_delete=models.PROTECT, related_name="payments")
    amount_cents = models.PositiveIntegerField(validators=[MinValueValidator(1)])
    method = models.CharField(max_length=20, choices=Method.choices, default=Method.CASH)
    reference = models.CharField(max_length=120, blank=True, default="")
    paid_at = models.DateField(default=date.today)
    note = models.CharField(max_length=240, blank=True, default="")
    recorded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="payments_recorded"
    )
    voided = models.BooleanField(default=False)
    voided_at = models.DateTimeField(null=True, blank=True)
    voided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="payments_voided"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-paid_at", "-id"]
        indexes = [
            models.Index(fields=["category", "paid_at"]),
            models.Index(fields=["province", "paid_at"]),
        ]
        constraints = [
            models.CheckConstraint(condition=models.Q(amount_cents__gt=0), name="payment_amount_positive"),
        ]

    def __str__(self) -> str:
        return f"{self.receipt_number} — {self.amount_cents / 100:.2f}"

    @property
    def amount(self) -> Decimal:
        return Decimal(self.amount_cents) / Decimal(100)

    @property
    def payer_name(self) -> str:
        if self.member_id:
            return self.member.full_name
        if self.team_id:
            return self.team.name
        if self.player_id:
            return f"{self.player.first_name} {self.player.last_name}"
        if self.code_registration_id:
            return f"{self.code_registration.code.name} ({self.code_registration.province.name})"
        return "Other"


# ---------------------------------------------------------------------------
# System
# ---------------------------------------------------------------------------


class OrganisationSettings(models.Model):
    """Singleton row holding organisation-wide configuration."""

    org_name = models.CharField(
        max_length=160, default="Federation of Indigenous Games South Africa"
    )
    abbreviation = models.CharField(max_length=20, default="FIGSA")
    membership_fee_cents = models.PositiveIntegerField(default=2000)
    membership_term_months = models.PositiveIntegerField(default=12)
    player_registration_fee_cents = models.PositiveIntegerField(
        default=10000,
        help_text=(
            "Standard player registration price. Used when a sporting code does "
            "not set its own player fee."
        ),
    )
    team_registration_fee_cents = models.PositiveIntegerField(
        default=100000,
        help_text=(
            "Standard team registration price. Used when a sporting code does "
            "not set its own team fee."
        ),
    )
    organisation_registration_fee_cents = models.PositiveIntegerField(
        default=1000000,
        help_text=(
            "Standard organisation/affiliation registration price. Used when a "
            "sporting code does not set its own affiliation fee."
        ),
    )
    support_email = models.EmailField(blank=True, default="")
    support_phone = models.CharField(max_length=40, blank=True, default="")
    updated_at = models.DateTimeField(auto_now=True)

    STANDARD_FEE_FIELDS = {
        "player": "player_registration_fee_cents",
        "team": "team_registration_fee_cents",
        "affiliation": "organisation_registration_fee_cents",
    }

    class Meta:
        verbose_name_plural = "Organisation settings"

    def __str__(self) -> str:
        return self.org_name

    def save(self, *args, **kwargs):
        self.pk = 1
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):  # pragma: no cover - protect singleton
        raise NotImplementedError("Organisation settings cannot be deleted.")

    @classmethod
    def load(cls) -> "OrganisationSettings":
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    def standard_fee(self, field: str) -> int | None:
        """Return the configured standard fee for 'affiliation', 'team' or 'player'."""
        attribute = self.STANDARD_FEE_FIELDS.get(field)
        return getattr(self, attribute) if attribute else None


class DocumentSequence(models.Model):
    """Monotonic counters for membership numbers and receipt numbers."""

    key = models.CharField(max_length=40, unique=True)
    value = models.PositiveIntegerField(default=0)

    @classmethod
    def next_value(cls, prefix: str) -> int:
        year = timezone.localdate().year
        key = f"{prefix}-{year}"
        with transaction.atomic():
            row, _ = cls.objects.select_for_update().get_or_create(key=key, defaults={"value": 0})
            row.value += 1
            row.save(update_fields=["value"])
            return row.value


class AuditLog(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="audit_entries"
    )
    user_name = models.CharField(max_length=120, blank=True, default="")
    action = models.CharField(max_length=40)
    entity = models.CharField(max_length=60)
    entity_id = models.CharField(max_length=40, blank=True, default="")
    detail = models.CharField(max_length=300, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["-created_at"])]

    def __str__(self) -> str:
        return f"{self.action} {self.entity} ({self.created_at:%Y-%m-%d})"
