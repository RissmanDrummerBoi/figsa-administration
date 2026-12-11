from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from django.core.exceptions import ValidationError
from django.forms.models import BaseInlineFormSet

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


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    ordering = ("name",)
    list_display = ("name", "email", "role", "province", "is_active", "last_login")
    list_filter = ("role", "province", "is_active")
    search_fields = ("name", "email")
    fieldsets = (
        (None, {"fields": ("email", "password")}),
        ("Profile", {"fields": ("name", "role", "province", "must_change_password")}),
        ("Permissions", {"fields": ("is_active", "is_staff", "is_superuser", "groups", "user_permissions")}),
        ("Important dates", {"fields": ("last_login", "date_joined")}),
    )
    add_fieldsets = (
        (
            None,
            {
                "classes": ("wide",),
                "fields": ("email", "name", "role", "province", "password1", "password2"),
            },
        ),
    )


@admin.register(Province)
class ProvinceAdmin(admin.ModelAdmin):
    list_display = ("name", "slug")
    search_fields = ("name",)


@admin.register(District)
class DistrictAdmin(admin.ModelAdmin):
    list_display = ("name", "province")
    list_filter = ("province",)
    search_fields = ("name",)


@admin.register(Municipality)
class MunicipalityAdmin(admin.ModelAdmin):
    list_display = ("name", "district")
    list_filter = ("district__province",)
    search_fields = ("name",)


@admin.register(SportingCode)
class SportingCodeAdmin(admin.ModelAdmin):
    list_display = ("name", "affiliation_fee_cents", "team_fee_cents", "player_fee_cents", "active")
    list_filter = ("active",)
    search_fields = ("name",)


@admin.register(CodeRegistration)
class CodeRegistrationAdmin(admin.ModelAdmin):
    list_display = ("code", "province", "active", "registered_at")
    list_filter = ("province", "active")


@admin.register(Registration)
class RegistrationAdmin(admin.ModelAdmin):
    list_display = (
        "reference",
        "display_name",
        "kind",
        "province",
        "level",
        "status",
        "created_at",
    )
    list_filter = ("kind", "status", "level", "province")
    search_fields = ("reference", "first_name", "last_name", "team_name", "organisation_name", "email", "phone")
    readonly_fields = (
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
        "created_at",
        "updated_at",
    )


@admin.register(Member)
class MemberAdmin(admin.ModelAdmin):
    list_display = ("membership_number", "first_name", "last_name", "province", "status", "expiry_date")
    list_filter = ("province", "deactivated", "gender")
    search_fields = ("membership_number", "first_name", "last_name", "id_number", "phone")
    readonly_fields = ("membership_number", "expiry_date", "created_at", "updated_at")


@admin.register(Team)
class TeamAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "province", "fee_cents", "active")
    list_filter = ("code", "province", "active")
    search_fields = ("name",)


@admin.register(Player)
class PlayerAdmin(admin.ModelAdmin):
    list_display = ("first_name", "last_name", "team", "fee_cents", "active")
    list_filter = ("team__code", "team__province", "active")
    search_fields = ("first_name", "last_name", "id_number")


@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "province", "start_date", "status", "scores_public")
    list_filter = ("status", "province", "code", "scores_public")
    search_fields = ("name", "venue")


class MatchPeriodInlineFormSet(BaseInlineFormSet):
    """Reject drawn periods for sets matches, matching the API rules."""

    def clean(self):
        super().clean()
        if any(self.errors):
            return
        match = self.instance
        if not match or match.scoring_mode != Match.ScoringMode.SETS:
            return
        for form in self.forms:
            if not form.cleaned_data or form.cleaned_data.get("DELETE"):
                continue
            home = form.cleaned_data.get("home_score")
            away = form.cleaned_data.get("away_score")
            if home is not None and away is not None and home == away:
                raise ValidationError("In sets mode every period needs a winner; remove the draw.")


class MatchPeriodInline(admin.TabularInline):
    model = MatchPeriod
    formset = MatchPeriodInlineFormSet
    extra = 0


@admin.register(Match)
class MatchAdmin(admin.ModelAdmin):
    list_display = ("event", "home_team", "away_team", "home_score", "away_score", "scoring_mode", "status")
    list_filter = ("status", "code", "scoring_mode")
    inlines = [MatchPeriodInline]

    def save_related(self, request, form, formsets, change):
        super().save_related(request, form, formsets, change)
        match = form.instance
        periods = list(match.periods.all())
        if not periods:
            # Without periods the totals are entered independently.
            return
        if match.scoring_mode == Match.ScoringMode.SETS:
            home_score = sum(1 for period in periods if period.home_score > period.away_score)
            away_score = sum(1 for period in periods if period.away_score > period.home_score)
        else:
            home_score = sum(period.home_score for period in periods)
            away_score = sum(period.away_score for period in periods)
        if match.home_score != home_score or match.away_score != away_score:
            match.home_score = home_score
            match.away_score = away_score
            match.save(update_fields=["home_score", "away_score", "updated_at"])


@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = ("receipt_number", "category", "payer_name", "amount_cents", "paid_at", "voided")
    list_filter = ("category", "method", "voided", "province")
    search_fields = ("receipt_number", "reference")
    readonly_fields = ("receipt_number",)


@admin.register(OrganisationSettings)
class OrganisationSettingsAdmin(admin.ModelAdmin):
    list_display = (
        "org_name",
        "abbreviation",
        "membership_fee_cents",
        "membership_term_months",
        "player_registration_fee_cents",
        "team_registration_fee_cents",
        "organisation_registration_fee_cents",
    )


@admin.register(DocumentSequence)
class DocumentSequenceAdmin(admin.ModelAdmin):
    list_display = ("key", "value")


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ("created_at", "user_name", "action", "entity", "entity_id", "detail")
    list_filter = ("action", "entity")
    search_fields = ("user_name", "detail")
    readonly_fields = ("created_at",)
