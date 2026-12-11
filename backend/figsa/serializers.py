"""API serializers: validation and representation for the React client."""

from __future__ import annotations

import re
from datetime import date

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.utils import timezone
from django.utils.text import slugify
from rest_framework import serializers

from .models import (
    AuditLog,
    CodeRegistration,
    District,
    DocumentSequence,
    Event,
    Match,
    MatchPeriod,
    Member,
    Municipality,
    OrganisationSettings,
    Payment,
    Player,
    Province,
    Registration,
    SportingCode,
    Team,
    User,
)
from .models import add_months
from .permissions import IsProvincialOrSuper


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------


def luhn_valid(number: str) -> bool:
    digits = [int(d) for d in number if d.isdigit()]
    if len(digits) != 13:
        return False
    checksum = 0
    for index, digit in enumerate(reversed(digits)):
        if index % 2 == 1:
            digit *= 2
            if digit > 9:
                digit -= 9
        checksum += digit
    return checksum % 10 == 0


def not_future(value: date, label: str):
    if value and value > timezone.localdate():
        raise serializers.ValidationError(f"{label} cannot be in the future.")
    return value


def sum_payments(obj) -> int:
    return sum(p.amount_cents for p in obj.payments.all() if not p.voided)


def fee_state(paid: int, fee: int | None) -> str:
    if fee is None:
        return "not_set"
    if fee == 0:
        return "no_fee"
    if paid <= 0:
        return "unpaid"
    if paid < fee:
        return "partial"
    return "paid"


def province_for(request):
    return getattr(request.user, "province", None)


def enforce_province(attrs, request, instance=None):
    """Force provincial administrators onto their own province."""
    user = request.user
    current = attrs.get("province", getattr(instance, "province", None) if instance else None)
    if user.is_super_admin:
        if current is None:
            raise serializers.ValidationError({"province": "Province is required."})
        return current
    if current is not None and current.id != user.province_id:
        raise serializers.ValidationError({"province": "You can only work within your own province."})
    attrs["province"] = user.province
    return user.province


def check_geography(attrs, instance=None):
    province = attrs.get("province", getattr(instance, "province", None) if instance else None)
    district = attrs.get("district", getattr(instance, "district", None) if instance else None)
    municipality = attrs.get("municipality", getattr(instance, "municipality", None) if instance else None)
    if district is not None and province is not None and district.province_id != province.id:
        raise serializers.ValidationError({"district": "That district is not in the selected province."})
    if municipality is not None and district is not None and municipality.district_id != district.id:
        raise serializers.ValidationError(
            {"municipality": "That municipality is not in the selected district."}
        )


def resolve_fee(code: SportingCode, province: Province, field: str) -> int | None:
    registration = CodeRegistration.objects.filter(code=code, province=province, active=True).first()
    if registration:
        return registration.resolved_fee(field)
    value = getattr(code, f"{field}_fee_cents")
    if value is not None:
        return value
    return OrganisationSettings.load().standard_fee(field)


# ---------------------------------------------------------------------------
# Reference data
# ---------------------------------------------------------------------------


class ProvinceSerializer(serializers.ModelSerializer):
    administrator_count = serializers.SerializerMethodField()
    member_count = serializers.SerializerMethodField()
    team_count = serializers.SerializerMethodField()
    code_count = serializers.SerializerMethodField()

    class Meta:
        model = Province
        fields = [
            "id",
            "name",
            "slug",
            "administrator_count",
            "member_count",
            "team_count",
            "code_count",
        ]

    def get_administrator_count(self, obj):
        return obj.administrators.filter(is_active=True).count()

    def get_member_count(self, obj):
        return obj.members.count()

    def get_team_count(self, obj):
        return obj.teams.count()

    def get_code_count(self, obj):
        return obj.code_registrations.filter(active=True).count()


class DistrictSerializer(serializers.ModelSerializer):
    province = serializers.PrimaryKeyRelatedField(queryset=Province.objects.all(), required=False)
    province_name = serializers.CharField(source="province.name", read_only=True)
    municipality_count = serializers.SerializerMethodField()

    class Meta:
        model = District
        fields = ["id", "name", "province", "province_name", "municipality_count"]

    def get_municipality_count(self, obj):
        return obj.municipalities.count()

    def validate(self, attrs):
        user = self.context["request"].user
        province = attrs.get("province", getattr(self.instance, "province", None) if self.instance else None)
        if not user.is_super_admin:
            if province is not None and province.id != user.province_id:
                raise serializers.ValidationError({"province": "You can only work within your own province."})
            attrs["province"] = user.province
        elif province is None:
            raise serializers.ValidationError({"province": "Province is required."})
        return attrs


class MunicipalitySerializer(serializers.ModelSerializer):
    province = serializers.IntegerField(source="district.province_id", read_only=True)
    province_name = serializers.CharField(source="district.province.name", read_only=True)
    district_name = serializers.CharField(source="district.name", read_only=True)

    class Meta:
        model = Municipality
        fields = ["id", "name", "district", "district_name", "province", "province_name"]

    def validate_district(self, value):
        user = self.context["request"].user
        if not user.is_super_admin and value.province_id != user.province_id:
            raise serializers.ValidationError("You can only work within your own province.")
        return value


# ---------------------------------------------------------------------------
# Sporting codes
# ---------------------------------------------------------------------------


class CodeRegistrationSerializer(serializers.ModelSerializer):
    province = serializers.PrimaryKeyRelatedField(queryset=Province.objects.all(), required=False)
    code_name = serializers.CharField(source="code.name", read_only=True)
    province_name = serializers.CharField(source="province.name", read_only=True)
    resolved_affiliation_fee_cents = serializers.SerializerMethodField()
    resolved_team_fee_cents = serializers.SerializerMethodField()
    resolved_player_fee_cents = serializers.SerializerMethodField()

    class Meta:
        model = CodeRegistration
        fields = [
            "id",
            "code",
            "code_name",
            "province",
            "province_name",
            "affiliation_fee_cents",
            "team_fee_cents",
            "player_fee_cents",
            "resolved_affiliation_fee_cents",
            "resolved_team_fee_cents",
            "resolved_player_fee_cents",
            "active",
            "registered_at",
        ]
        read_only_fields = ["registered_at"]
        # Province is filled from the signed-in administrator in validate().
        validators = []

    def get_resolved_affiliation_fee_cents(self, obj):
        return obj.resolved_fee("affiliation")

    def get_resolved_team_fee_cents(self, obj):
        return obj.resolved_fee("team")

    def get_resolved_player_fee_cents(self, obj):
        return obj.resolved_fee("player")

    def validate(self, attrs):
        user = self.context["request"].user
        province = attrs.get("province", getattr(self.instance, "province", None) if self.instance else None)
        code = attrs.get("code", getattr(self.instance, "code", None) if self.instance else None)
        if not user.is_super_admin:
            if province is not None and province.id != user.province_id:
                raise serializers.ValidationError(
                    {"province": "You can only register codes in your own province."}
                )
            attrs["province"] = user.province
            province = user.province
        elif province is None:
            raise serializers.ValidationError({"province": "Province is required."})
        if province and code:
            duplicate = CodeRegistration.objects.filter(code=code, province=province)
            if self.instance:
                duplicate = duplicate.exclude(pk=self.instance.pk)
            if duplicate.exists():
                raise serializers.ValidationError({"code": "That code is already registered in this province."})
        return attrs


class SportingCodeSerializer(serializers.ModelSerializer):
    registrations = serializers.SerializerMethodField()
    team_count = serializers.SerializerMethodField()
    player_count = serializers.SerializerMethodField()
    registered_province_ids = serializers.SerializerMethodField()

    class Meta:
        model = SportingCode
        fields = [
            "id",
            "name",
            "slug",
            "description",
            "affiliation_fee_cents",
            "team_fee_cents",
            "player_fee_cents",
            "active",
            "team_count",
            "player_count",
            "registered_province_ids",
            "registrations",
            "created_at",
        ]
        read_only_fields = ["created_at", "slug"]

    def get_team_count(self, obj):
        user = self.context["request"].user
        teams = obj.teams.all()
        if not user.is_super_admin:
            teams = [team for team in teams if team.province_id == user.province_id]
        return len(list(teams))

    def get_player_count(self, obj):
        user = self.context["request"].user
        teams = obj.teams.all()
        if not user.is_super_admin:
            team_ids = {team.id for team in teams if team.province_id == user.province_id}
            return Player.objects.filter(team_id__in=team_ids).count()
        return Player.objects.filter(team__code=obj).count()

    def get_registrations(self, obj):
        qs = obj.registrations.all()
        request = self.context.get("request")
        if request is not None and not request.user.is_super_admin:
            qs = qs.filter(province=request.user.province)
        return CodeRegistrationSerializer(qs, many=True, context=self.context).data

    def get_registered_province_ids(self, obj):
        qs = obj.registrations.filter(active=True)
        request = self.context.get("request")
        if request is not None and not request.user.is_super_admin:
            qs = qs.filter(province=request.user.province)
        return list(qs.values_list("province_id", flat=True))

    def validate_name(self, value):
        if not value.strip():
            raise serializers.ValidationError("A code name is required.")
        return value.strip()

    def create(self, validated_data):
        validated_data["slug"] = slugify(validated_data["name"])
        return super().create(validated_data)

    def update(self, instance, validated_data):
        if "name" in validated_data and validated_data["name"] != instance.name:
            validated_data["slug"] = slugify(validated_data["name"])
        return super().update(instance, validated_data)


# ---------------------------------------------------------------------------
# Members
# ---------------------------------------------------------------------------


class PaymentBriefSerializer(serializers.ModelSerializer):
    amount_cents = serializers.IntegerField(read_only=True)

    class Meta:
        model = Payment
        fields = ["id", "receipt_number", "category", "amount_cents", "paid_at", "method", "voided"]


class MemberSerializer(serializers.ModelSerializer):
    province = serializers.PrimaryKeyRelatedField(queryset=Province.objects.all(), required=False)
    full_name = serializers.CharField(read_only=True)
    province_name = serializers.CharField(source="province.name", read_only=True)
    district_name = serializers.CharField(source="district.name", read_only=True, default="")
    municipality_name = serializers.CharField(source="municipality.name", read_only=True, default="")
    expiry_date = serializers.DateField(read_only=True)
    status = serializers.CharField(read_only=True)
    paid_cents = serializers.SerializerMethodField()
    fee_cents = serializers.SerializerMethodField()
    fee_state = serializers.SerializerMethodField()
    payments = serializers.SerializerMethodField()
    created_by_name = serializers.CharField(source="created_by.name", read_only=True, default="")

    class Meta:
        model = Member
        fields = [
            "id",
            "membership_number",
            "first_name",
            "last_name",
            "full_name",
            "id_type",
            "id_number",
            "date_of_birth",
            "gender",
            "nationality",
            "phone",
            "email",
            "address_line1",
            "address_line2",
            "suburb",
            "city",
            "province",
            "province_name",
            "district",
            "district_name",
            "municipality",
            "municipality_name",
            "start_date",
            "expiry_date",
            "status",
            "deactivated",
            "deactivated_reason",
            "notes",
            "created_by_name",
            "created_at",
            "updated_at",
            "paid_cents",
            "fee_cents",
            "fee_state",
            "payments",
        ]
        read_only_fields = [
            "membership_number",
            "deactivated",
            "deactivated_reason",
            "created_at",
            "updated_at",
        ]

    def get_paid_cents(self, obj):
        return sum_payments(obj)

    def get_fee_cents(self, obj):
        return OrganisationSettings.load().membership_fee_cents

    def get_fee_state(self, obj):
        return fee_state(self.get_paid_cents(obj), self.get_fee_cents(obj))

    def get_payments(self, obj):
        payments = sorted(
            (p for p in obj.payments.all() if not p.voided),
            key=lambda p: (p.paid_at, p.id),
            reverse=True,
        )
        return PaymentBriefSerializer(payments[:5], many=True).data

    def validate(self, attrs):
        request = self.context["request"]
        province = enforce_province(attrs, request, self.instance)
        check_geography(attrs, self.instance)

        id_type = attrs.get("id_type", getattr(self.instance, "id_type", Member.IdType.SA_ID))
        id_number = attrs.get("id_number", getattr(self.instance, "id_number", "")) or ""
        id_number = re.sub(r"\s+", "", id_number)
        if id_number and id_type == Member.IdType.SA_ID:
            if not re.fullmatch(r"\d{13}", id_number):
                raise serializers.ValidationError({"id_number": "A South African ID number must be 13 digits."})
            if not luhn_valid(id_number):
                raise serializers.ValidationError({"id_number": "That South African ID number is not valid."})
        attrs["id_number"] = id_number

        dob = attrs.get("date_of_birth")
        if dob:
            not_future(dob, "Date of birth")
        if province is None:
            raise serializers.ValidationError({"province": "Province is required."})
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        year = timezone.localdate().year
        seq = DocumentSequence.next_value("MEM")
        validated_data["membership_number"] = f"FIGSA-{year}-{seq:04d}"
        validated_data["created_by"] = self.context["request"].user
        return super().create(validated_data)


# ---------------------------------------------------------------------------
# Teams and players
# ---------------------------------------------------------------------------


class TeamSerializer(serializers.ModelSerializer):
    province = serializers.PrimaryKeyRelatedField(queryset=Province.objects.all(), required=False)
    code_name = serializers.CharField(source="code.name", read_only=True)
    province_name = serializers.CharField(source="province.name", read_only=True)
    district_name = serializers.CharField(source="district.name", read_only=True, default="")
    municipality_name = serializers.CharField(source="municipality.name", read_only=True, default="")
    player_count = serializers.SerializerMethodField()
    paid_cents = serializers.SerializerMethodField()
    fee_state = serializers.SerializerMethodField()
    payments = serializers.SerializerMethodField()

    class Meta:
        model = Team
        fields = [
            "id",
            "name",
            "code",
            "code_name",
            "province",
            "province_name",
            "district",
            "district_name",
            "municipality",
            "municipality_name",
            "contact_name",
            "contact_phone",
            "contact_email",
            "fee_cents",
            "registered_at",
            "active",
            "notes",
            "player_count",
            "paid_cents",
            "fee_state",
            "payments",
            "created_at",
        ]
        read_only_fields = ["created_at"]
        # Uniqueness is checked in validate() after the province is resolved.
        validators = []

    def get_player_count(self, obj):
        return obj.players.count()

    def get_paid_cents(self, obj):
        return sum_payments(obj)

    def get_fee_state(self, obj):
        return fee_state(self.get_paid_cents(obj), obj.fee_cents)

    def get_payments(self, obj):
        payments = sorted(
            (p for p in obj.payments.all() if not p.voided),
            key=lambda p: (p.paid_at, p.id),
            reverse=True,
        )
        return PaymentBriefSerializer(payments[:5], many=True).data

    def validate(self, attrs):
        request = self.context["request"]
        province = enforce_province(attrs, request, self.instance)
        check_geography(attrs, self.instance)
        code = attrs.get("code", getattr(self.instance, "code", None))
        if code is None:
            raise serializers.ValidationError({"code": "Sporting code is required."})
        if province and not CodeRegistration.objects.filter(code=code, province=province, active=True).exists():
            raise serializers.ValidationError(
                {"code": "This code is not registered in the selected province yet."}
            )
        name = attrs.get("name", getattr(self.instance, "name", None))
        if province and name:
            duplicate = Team.objects.filter(code=code, province=province, name__iexact=name)
            if self.instance:
                duplicate = duplicate.exclude(pk=self.instance.pk)
            if duplicate.exists():
                raise serializers.ValidationError(
                    {"name": "A team with that name is already registered for this code in the province."}
                )
        fee = attrs.get("fee_cents", None)
        if fee is None and self.instance is None:
            attrs["fee_cents"] = resolve_fee(code, province, "team")
        if self.instance is None and attrs.get("active") is None:
            attrs["active"] = True
        return attrs

    def create(self, validated_data):
        validated_data["created_by"] = self.context["request"].user
        return super().create(validated_data)


class PlayerSerializer(serializers.ModelSerializer):
    team_name = serializers.CharField(source="team.name", read_only=True)
    code = serializers.IntegerField(source="team.code_id", read_only=True)
    code_name = serializers.CharField(source="team.code.name", read_only=True)
    province = serializers.IntegerField(source="team.province_id", read_only=True)
    province_name = serializers.CharField(source="team.province.name", read_only=True)
    paid_cents = serializers.SerializerMethodField()
    fee_state = serializers.SerializerMethodField()
    payments = serializers.SerializerMethodField()

    class Meta:
        model = Player
        fields = [
            "id",
            "team",
            "team_name",
            "code",
            "code_name",
            "province",
            "province_name",
            "first_name",
            "last_name",
            "gender",
            "date_of_birth",
            "id_number",
            "phone",
            "guardian_name",
            "guardian_phone",
            "fee_cents",
            "registered_at",
            "active",
            "paid_cents",
            "fee_state",
            "payments",
            "created_at",
        ]
        read_only_fields = ["created_at"]

    def get_paid_cents(self, obj):
        return sum_payments(obj)

    def get_fee_state(self, obj):
        return fee_state(self.get_paid_cents(obj), obj.fee_cents)

    def get_payments(self, obj):
        payments = sorted(
            (p for p in obj.payments.all() if not p.voided),
            key=lambda p: (p.paid_at, p.id),
            reverse=True,
        )
        return PaymentBriefSerializer(payments[:5], many=True).data

    def validate(self, attrs):
        request = self.context["request"]
        team = attrs.get("team", getattr(self.instance, "team", None))
        if team is None:
            raise serializers.ValidationError({"team": "Team is required."})
        if not request.user.is_super_admin and team.province_id != request.user.province_id:
            raise serializers.ValidationError({"team": "That team belongs to another province."})
        dob = attrs.get("date_of_birth")
        if dob:
            not_future(dob, "Date of birth")
            age = timezone.localdate().year - dob.year
            if age < 5:
                raise serializers.ValidationError({"date_of_birth": "Player is too young to register."})
        if self.instance is None:
            fee = attrs.get("fee_cents", None)
            if fee is None:
                attrs["fee_cents"] = resolve_fee(team.code, team.province, "player")
        return attrs


# ---------------------------------------------------------------------------
# Public registration profiles
# ---------------------------------------------------------------------------


class PublicRegistrationCreateSerializer(serializers.ModelSerializer):
    """Validates a public player, team or organisation registration."""

    class Meta:
        model = Registration
        fields = [
            "kind",
            "first_name",
            "last_name",
            "team_name",
            "organisation_name",
            "email",
            "phone",
            "province",
            "district",
            "municipality",
            "code",
            "notes",
        ]

    def validate(self, attrs):
        kind = attrs.get("kind")
        first_name = (attrs.get("first_name") or "").strip()
        last_name = (attrs.get("last_name") or "").strip()
        team_name = (attrs.get("team_name") or "").strip()
        organisation_name = (attrs.get("organisation_name") or "").strip()
        email = (attrs.get("email") or "").strip()
        phone = (attrs.get("phone") or "").strip()

        errors = {}
        if not first_name:
            errors["first_name"] = "A first name is required."
        if not last_name:
            errors["last_name"] = "A surname is required."
        if kind == Registration.Kind.TEAM and not team_name:
            errors["team_name"] = "A team name is required."
        if kind == Registration.Kind.ORGANISATION and not organisation_name:
            errors["organisation_name"] = "An organisation name is required."
        if not email and not phone:
            errors["email"] = "Provide an email address or a phone number."
        if errors:
            raise serializers.ValidationError(errors)

        check_geography(attrs)
        code = attrs.get("code")
        if code is not None and not code.active:
            raise serializers.ValidationError({"code": "That sporting code is not active."})

        attrs["first_name"] = first_name
        attrs["last_name"] = last_name
        attrs["team_name"] = team_name
        attrs["organisation_name"] = organisation_name
        attrs["email"] = email.lower()
        attrs["phone"] = phone
        return attrs

    def create(self, validated_data):
        fee_field = {
            Registration.Kind.PLAYER: "player",
            Registration.Kind.TEAM: "team",
            Registration.Kind.ORGANISATION: "affiliation",
        }[validated_data["kind"]]
        code = validated_data.get("code")
        if code is not None:
            # Provincial override, then the national code fee, then the
            # standard registration fee.
            validated_data["fee_cents"] = resolve_fee(code, validated_data["province"], fee_field)
        else:
            validated_data["fee_cents"] = OrganisationSettings.load().standard_fee(fee_field)
        return super().create(validated_data)


class PublicRegistrationStatusSerializer(serializers.ModelSerializer):
    display_name = serializers.CharField(read_only=True)
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    level_label = serializers.CharField(source="get_level_display", read_only=True)
    province_name = serializers.CharField(source="province.name", read_only=True)
    code_name = serializers.CharField(source="code.name", read_only=True, default="")
    active = serializers.BooleanField(source="is_active", read_only=True)

    class Meta:
        model = Registration
        fields = [
            "reference",
            "kind",
            "kind_label",
            "display_name",
            "status",
            "status_label",
            "active",
            "level",
            "level_label",
            "province_name",
            "code_name",
            "fee_cents",
            "created_at",
            "reviewed_at",
        ]


class RegistrationSerializer(serializers.ModelSerializer):
    """Administrator view of a public registration profile."""

    display_name = serializers.CharField(read_only=True)
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    level_label = serializers.CharField(source="get_level_display", read_only=True)
    province_name = serializers.CharField(source="province.name", read_only=True)
    district_name = serializers.CharField(source="district.name", read_only=True, default="")
    municipality_name = serializers.CharField(source="municipality.name", read_only=True, default="")
    code_name = serializers.CharField(source="code.name", read_only=True, default="")
    reviewed_by_name = serializers.CharField(source="reviewed_by.name", read_only=True, default="")
    active = serializers.BooleanField(source="is_active", read_only=True)

    class Meta:
        model = Registration
        fields = [
            "id",
            "reference",
            "kind",
            "kind_label",
            "display_name",
            "first_name",
            "last_name",
            "team_name",
            "organisation_name",
            "email",
            "phone",
            "province",
            "province_name",
            "district",
            "district_name",
            "municipality",
            "municipality_name",
            "code",
            "code_name",
            "level",
            "level_label",
            "status",
            "status_label",
            "active",
            "fee_cents",
            "notes",
            "review_notes",
            "reviewed_by",
            "reviewed_by_name",
            "reviewed_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "reference",
            "kind",
            "first_name",
            "last_name",
            "team_name",
            "organisation_name",
            "email",
            "phone",
            "province",
            "district",
            "municipality",
            "code",
            "fee_cents",
            "notes",
            "reviewed_by",
            "reviewed_at",
            "created_at",
            "updated_at",
        ]

    def update(self, instance, validated_data):
        previous_status = instance.status
        previous_level = instance.level
        instance = super().update(instance, validated_data)
        if instance.status != previous_status or instance.level != previous_level:
            request = self.context.get("request")
            if instance.status == Registration.Status.PENDING:
                instance.reviewed_by = None
                instance.reviewed_at = None
            else:
                instance.reviewed_by = getattr(request, "user", None)
                instance.reviewed_at = timezone.now()
            instance.save(update_fields=["reviewed_by", "reviewed_at"])
        return instance


# ---------------------------------------------------------------------------
# Events and results
# ---------------------------------------------------------------------------


class MatchPeriodSerializer(serializers.ModelSerializer):
    class Meta:
        model = MatchPeriod
        fields = ["id", "label", "home_score", "away_score", "order"]
        read_only_fields = ["id"]
        extra_kwargs = {
            "label": {"required": True, "allow_blank": False},
            "home_score": {"required": True},
            "away_score": {"required": True},
            "order": {"read_only": True},
        }


class MatchSerializer(serializers.ModelSerializer):
    home_team_name = serializers.CharField(source="home_team.name", read_only=True)
    away_team_name = serializers.CharField(source="away_team.name", read_only=True)
    code_name = serializers.CharField(source="code.name", read_only=True)
    event_name = serializers.CharField(source="event.name", read_only=True)
    winner = serializers.CharField(read_only=True)
    periods = MatchPeriodSerializer(many=True, required=False)

    class Meta:
        model = Match
        fields = [
            "id",
            "event",
            "event_name",
            "code",
            "code_name",
            "home_team",
            "home_team_name",
            "away_team",
            "away_team_name",
            "home_score",
            "away_score",
            "played_at",
            "stage",
            "scoring_mode",
            "period_label",
            "clock",
            "status",
            "periods",
            "winner",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["created_at", "updated_at"]

    def _effective_periods(self, attrs):
        if "periods" in self.initial_data:
            return attrs.get("periods", [])
        if self.instance is not None:
            return [
                {"home_score": period.home_score, "away_score": period.away_score}
                for period in self.instance.periods.all()
            ]
        return []

    def _save_periods(self, match, periods):
        match.periods.all().delete()
        MatchPeriod.objects.bulk_create(
            [
                MatchPeriod(
                    match=match,
                    label=period.get("label") or f"Period {index + 1}",
                    home_score=period["home_score"],
                    away_score=period["away_score"],
                    order=index,
                )
                for index, period in enumerate(periods)
            ]
        )

    @transaction.atomic
    def create(self, validated_data):
        periods = validated_data.pop("periods", [])
        match = super().create(validated_data)
        self._save_periods(match, periods)
        return match

    def _derive_totals(self, periods, scoring_mode):
        if scoring_mode == Match.ScoringMode.SETS:
            return (
                sum(1 for period in periods if period["home_score"] > period["away_score"]),
                sum(1 for period in periods if period["away_score"] > period["home_score"]),
            )
        return (
            sum(period["home_score"] for period in periods),
            sum(period["away_score"] for period in periods),
        )

    @transaction.atomic
    def update(self, instance, validated_data):
        periods = validated_data.pop("periods", None)
        # Lock the row so derived totals come from the same period state that
        # is committed with this save, even if another edit runs concurrently.
        match = Match.objects.select_for_update().get(pk=instance.pk)
        if periods is None:
            stored = [
                {"home_score": period.home_score, "away_score": period.away_score}
                for period in match.periods.all()
            ]
            if stored:
                scoring_mode = validated_data.get("scoring_mode", match.scoring_mode)
                derived_home, derived_away = self._derive_totals(stored, scoring_mode)
                explicit_home = "home_score" in self.initial_data and self.initial_data["home_score"] is not None
                explicit_away = "away_score" in self.initial_data and self.initial_data["away_score"] is not None
                if explicit_home and validated_data.get("home_score") != derived_home:
                    raise serializers.ValidationError(
                        {"home_score": f"Home total must equal the period scores ({derived_home})."}
                    )
                if explicit_away and validated_data.get("away_score") != derived_away:
                    raise serializers.ValidationError(
                        {"away_score": f"Away total must equal the period scores ({derived_away})."}
                    )
                if not explicit_home:
                    validated_data["home_score"] = derived_home
                if not explicit_away:
                    validated_data["away_score"] = derived_away
        match = super().update(match, validated_data)
        if periods is not None:
            self._save_periods(match, periods)
        return match

    def validate(self, attrs):
        request = self.context["request"]
        event = attrs.get("event", getattr(self.instance, "event", None))
        code = attrs.get("code", getattr(self.instance, "code", None))
        home = attrs.get("home_team", getattr(self.instance, "home_team", None))
        away = attrs.get("away_team", getattr(self.instance, "away_team", None))
        errors = {}
        if event is None:
            errors["event"] = "Event is required."
        elif not request.user.is_super_admin and event.province_id != request.user.province_id:
            errors["event"] = "Matches can only be captured for events in your own province."
        if home and away and home.id == away.id:
            errors["away_team"] = "A team cannot play itself."
        if home and code and home.code_id != code.id:
            errors["home_team"] = "Home team does not play the selected code."
        if away and code and away.code_id != code.id:
            errors["away_team"] = "Away team does not play the selected code."
        if home and away and home.code_id != away.code_id:
            errors["away_team"] = "Both teams must play the same code."

        scoring_mode = attrs.get(
            "scoring_mode", getattr(self.instance, "scoring_mode", Match.ScoringMode.AGGREGATE)
        )
        home_score = attrs.get("home_score", getattr(self.instance, "home_score", None))
        away_score = attrs.get("away_score", getattr(self.instance, "away_score", None))
        periods = self._effective_periods(attrs)
        if periods:
            incomplete = [
                index + 1
                for index, period in enumerate(periods)
                if period.get("home_score") is None or period.get("away_score") is None
            ]
            if incomplete:
                row_list = ", ".join(str(index) for index in incomplete)
                errors["periods"] = f"Enter both scores for every period. Missing scores in period {row_list}."
        if periods and "periods" not in errors:
            if scoring_mode == Match.ScoringMode.SETS:
                drawn = [
                    period.get("label") or f"Period {index + 1}"
                    for index, period in enumerate(periods)
                    if period["home_score"] == period["away_score"]
                ]
                if drawn:
                    errors["periods"] = (
                        "In sets mode every period needs a winner. "
                        f"Remove the draw from {', '.join(drawn)}."
                    )
                derived_home = sum(1 for period in periods if period["home_score"] > period["away_score"])
                derived_away = sum(1 for period in periods if period["away_score"] > period["home_score"])
            else:
                derived_home = sum(period["home_score"] for period in periods)
                derived_away = sum(period["away_score"] for period in periods)
            # Only totals explicitly submitted in this request are checked
            # against the periods; omitted totals are derived from them.
            if "home_score" in attrs and home_score is not None and home_score != derived_home:
                errors["home_score"] = (
                    f"Home total must equal the period scores ({derived_home})."
                )
            if "away_score" in attrs and away_score is not None and away_score != derived_away:
                errors["away_score"] = (
                    f"Away total must equal the period scores ({derived_away})."
                )
            if "home_score" not in attrs or home_score is None:
                attrs["home_score"] = home_score = derived_home
            if "away_score" not in attrs or away_score is None:
                attrs["away_score"] = away_score = derived_away

        status = attrs.get("status", getattr(self.instance, "status", Match.Status.SCHEDULED))
        if status in (Match.Status.LIVE, Match.Status.COMPLETED) and (home_score is None or away_score is None):
            if status == Match.Status.LIVE:
                errors["status"] = "Enter both scores before starting a live match (use 0–0 if no score yet)."
            else:
                errors["status"] = "Enter both scores before marking the match completed."
        if errors:
            raise serializers.ValidationError(errors)
        return attrs


class LiveMatchSerializer(serializers.ModelSerializer):
    event_name = serializers.CharField(source="event.name", read_only=True)
    event_status = serializers.CharField(source="event.status", read_only=True)
    venue = serializers.CharField(source="event.venue", read_only=True, default="")
    province_name = serializers.CharField(source="event.province.name", read_only=True, default="")
    code_name = serializers.CharField(source="code.name", read_only=True)
    home_team_name = serializers.CharField(source="home_team.name", read_only=True)
    away_team_name = serializers.CharField(source="away_team.name", read_only=True)
    periods = MatchPeriodSerializer(many=True, read_only=True)

    class Meta:
        model = Match
        fields = [
            "id",
            "event",
            "event_name",
            "event_status",
            "venue",
            "province_name",
            "code_name",
            "home_team_name",
            "away_team_name",
            "home_score",
            "away_score",
            "played_at",
            "stage",
            "scoring_mode",
            "period_label",
            "clock",
            "status",
            "periods",
            "updated_at",
        ]


class EventSerializer(serializers.ModelSerializer):
    code_name = serializers.CharField(source="code.name", read_only=True, default="")
    province_name = serializers.CharField(source="province.name", read_only=True, default="")
    match_count = serializers.SerializerMethodField()

    class Meta:
        model = Event
        fields = [
            "id",
            "name",
            "code",
            "code_name",
            "province",
            "province_name",
            "venue",
            "start_date",
            "end_date",
            "status",
            "description",
            "scores_public",
            "match_count",
            "created_at",
        ]
        read_only_fields = ["created_at"]

    def get_match_count(self, obj):
        return obj.matches.count()

    def validate(self, attrs):
        request = self.context["request"]
        user = request.user
        province = attrs.get("province", getattr(self.instance, "province", None) if self.instance else None)
        if not user.is_super_admin:
            if province is not None and province.id != user.province_id:
                raise serializers.ValidationError({"province": "You can only work within your own province."})
            if province is None:
                attrs["province"] = user.province
                province = user.province
        start = attrs.get("start_date", getattr(self.instance, "start_date", None))
        end = attrs.get("end_date", getattr(self.instance, "end_date", None))
        if start and end and end < start:
            raise serializers.ValidationError({"end_date": "End date cannot be before the start date."})
        return attrs


# ---------------------------------------------------------------------------
# Payments
# ---------------------------------------------------------------------------


class PaymentSerializer(serializers.ModelSerializer):
    payer_name = serializers.CharField(read_only=True)
    province_name = serializers.CharField(source="province.name", read_only=True, default="")
    recorded_by_name = serializers.CharField(source="recorded_by.name", read_only=True, default="")
    voided_by_name = serializers.CharField(source="voided_by.name", read_only=True, default="")
    member_no = serializers.CharField(source="member.membership_number", read_only=True, default="")
    team_name = serializers.CharField(source="team.name", read_only=True, default="")

    class Meta:
        model = Payment
        fields = [
            "id",
            "receipt_number",
            "category",
            "member",
            "member_no",
            "team",
            "team_name",
            "player",
            "code_registration",
            "province",
            "province_name",
            "amount_cents",
            "method",
            "reference",
            "paid_at",
            "note",
            "payer_name",
            "recorded_by_name",
            "voided",
            "voided_at",
            "voided_by_name",
            "created_at",
        ]
        read_only_fields = [
            "receipt_number",
            "recorded_by",
            "voided",
            "voided_at",
            "voided_by",
            "created_at",
        ]

    def validate(self, attrs):
        request = self.context["request"]
        user = request.user
        category = attrs.get("category", getattr(self.instance, "category", None))
        member = attrs.get("member")
        team = attrs.get("team")
        player = attrs.get("player")
        registration = attrs.get("code_registration")
        if self.instance is None:
            member = attrs.get("member")
            team = attrs.get("team")
            player = attrs.get("player")
            registration = attrs.get("code_registration")
        else:
            member = member or self.instance.member
            team = team or self.instance.team
            player = player or self.instance.player
            registration = registration or self.instance.code_registration

        subjects = [x for x in (member, team, player, registration) if x is not None]
        expected = {
            Payment.Category.MEMBERSHIP: member,
            Payment.Category.TEAM_REGISTRATION: team,
            Payment.Category.PLAYER_REGISTRATION: player,
            Payment.Category.CODE_AFFILIATION: registration,
        }
        if category in expected and expected[category] is None:
            raise serializers.ValidationError({"category": "Select the record this payment belongs to."})
        if category in expected and len(subjects) > 1:
            raise serializers.ValidationError({"category": "A payment can only belong to one record."})

        province = None
        if member:
            province = member.province
        elif team:
            province = team.province
        elif player:
            province = player.team.province
        elif registration:
            province = registration.province
        elif attrs.get("province"):
            province = attrs["province"]
        elif user.is_super_admin:
            raise serializers.ValidationError({"province": "Province is required for this payment."})

        if not user.is_super_admin:
            if province is None or province.id != user.province_id:
                raise serializers.ValidationError({"detail": "That record belongs to another province."})
            province = user.province
        attrs["province"] = province

        paid_at = attrs.get("paid_at", getattr(self.instance, "paid_at", None))
        if paid_at and paid_at > timezone.localdate():
            raise serializers.ValidationError({"paid_at": "Payment date cannot be in the future."})
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        year = timezone.localdate().year
        seq = DocumentSequence.next_value("RCP")
        validated_data["receipt_number"] = f"RCP-{year}-{seq:05d}"
        validated_data["recorded_by"] = self.context["request"].user
        return super().create(validated_data)


# ---------------------------------------------------------------------------
# Administration / system
# ---------------------------------------------------------------------------


class UserSerializer(serializers.ModelSerializer):
    province_name = serializers.CharField(source="province.name", read_only=True, default="")
    password = serializers.CharField(write_only=True, required=False, allow_blank=False)
    role_label = serializers.CharField(source="get_role_display", read_only=True)

    class Meta:
        model = User
        fields = [
            "id",
            "name",
            "email",
            "role",
            "role_label",
            "province",
            "province_name",
            "is_active",
            "must_change_password",
            "date_joined",
            "last_login",
            "password",
        ]
        read_only_fields = ["date_joined", "last_login"]

    def validate_email(self, value):
        value = value.strip().lower()
        existing = User.objects.filter(email__iexact=value)
        if self.instance:
            existing = existing.exclude(pk=self.instance.pk)
        if existing.exists():
            raise serializers.ValidationError("An administrator with that email already exists.")
        return value

    def validate_role(self, value):
        if value == User.Role.SUPER:
            existing = User.objects.filter(role=User.Role.SUPER, is_active=True)
            if self.instance:
                existing = existing.exclude(pk=self.instance.pk)
            if existing.exists():
                raise serializers.ValidationError("There can only be one active Super Administrator.")
        return value

    def validate(self, attrs):
        role = attrs.get("role", getattr(self.instance, "role", User.Role.PROVINCIAL))
        province = attrs.get("province", getattr(self.instance, "province", None) if self.instance else None)
        if role == User.Role.PROVINCIAL and province is None:
            raise serializers.ValidationError({"province": "Select the province this administrator manages."})
        if role == User.Role.SUPER:
            attrs["province"] = None
        if self.instance is None and not attrs.get("password"):
            raise serializers.ValidationError({"password": "A password is required."})
        if attrs.get("password"):
            try:
                validate_password(attrs["password"], user=self.instance)
            except DjangoValidationError as exc:
                raise serializers.ValidationError({"password": list(exc.messages)})
        if self.instance and self.instance.id == self.context["request"].user.id and attrs.get("is_active") is False:
            raise serializers.ValidationError({"is_active": "You cannot deactivate your own account."})
        return attrs

    def create(self, validated_data):
        password = validated_data.pop("password")
        user = User(**validated_data)
        user.set_password(password)
        user.save()
        return user

    def update(self, instance, validated_data):
        password = validated_data.pop("password", None)
        for key, value in validated_data.items():
            setattr(instance, key, value)
        if password:
            instance.set_password(password)
            instance.must_change_password = False
        instance.save()
        return instance


class AuditLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = AuditLog
        fields = ["id", "user_name", "action", "entity", "entity_id", "detail", "created_at"]


class SettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrganisationSettings
        fields = [
            "org_name",
            "abbreviation",
            "membership_fee_cents",
            "membership_term_months",
            "player_registration_fee_cents",
            "team_registration_fee_cents",
            "organisation_registration_fee_cents",
            "support_email",
            "support_phone",
            "updated_at",
        ]
        read_only_fields = ["membership_fee_cents", "membership_term_months", "updated_at"]

    def update(self, instance, validated_data):
        # The R20 membership fee and 12-month term are confirmed organisation
        # policy and are intentionally not editable through the API. The
        # standard registration fees are configurable by the Super Administrator.
        validated_data.pop("membership_fee_cents", None)
        validated_data.pop("membership_term_months", None)
        return super().update(instance, validated_data)
