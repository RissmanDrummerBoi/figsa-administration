"""REST API views for the FIGSA app."""

from __future__ import annotations

import csv
import re
from datetime import date, timedelta

from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Count, Prefetch, Q, Sum
from django.db.models.deletion import ProtectedError
from django.db.models.functions import TruncMonth
from django.http import HttpResponse, JsonResponse
from django.middleware.csrf import get_token
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .exceptions import Conflict
from .models import (
    AuditLog,
    CodeRegistration,
    District,
    Event,
    Match,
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
    add_months,
)
from .permissions import IsSuperAdmin
from .serializers import (
    AuditLogSerializer,
    CodeRegistrationSerializer,
    DistrictSerializer,
    EventSerializer,
    LiveMatchSerializer,
    MatchSerializer,
    MemberSerializer,
    MunicipalitySerializer,
    PaymentSerializer,
    PlayerSerializer,
    ProvinceSerializer,
    PublicRegistrationCreateSerializer,
    PublicRegistrationStatusSerializer,
    RegistrationSerializer,
    SettingsSerializer,
    SportingCodeSerializer,
    TeamSerializer,
    UserSerializer,
)


class StandardPagination(PageNumberPagination):
    page_size = 25
    page_size_query_param = "pageSize"
    max_page_size = 200


def log_action(request, action_name, entity, entity_id="", detail=""):
    user = request.user if request.user.is_authenticated else None
    AuditLog.objects.create(
        user=user,
        user_name=user.name if user else "system",
        action=action_name,
        entity=entity,
        entity_id=str(entity_id or ""),
        detail=detail[:300],
    )


def scoped(queryset, user, field="province"):
    if user.is_super_admin:
        return queryset
    return queryset.filter(**{field: user.province})


class SafeDestroyMixin:
    """Turn PROTECT errors into a helpful 409 instead of a server error."""

    def destroy(self, request, *args, **kwargs):
        try:
            return super().destroy(request, *args, **kwargs)
        except ProtectedError:
            raise Conflict(
                "This record is linked to payments or other records and cannot be deleted. "
                "Deactivate or void it instead."
            )


# ---------------------------------------------------------------------------
# Authentication
# ---------------------------------------------------------------------------


@method_decorator(ensure_csrf_cookie, name="dispatch")
class SessionView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        setup_required = not User.objects.exists()
        settings_row = OrganisationSettings.load()
        public_settings = {
            "orgName": settings_row.org_name,
            "abbreviation": settings_row.abbreviation,
            "membershipFeeCents": settings_row.membership_fee_cents,
            "membershipTermMonths": settings_row.membership_term_months,
            "playerRegistrationFeeCents": settings_row.player_registration_fee_cents,
            "teamRegistrationFeeCents": settings_row.team_registration_fee_cents,
            "organisationRegistrationFeeCents": settings_row.organisation_registration_fee_cents,
            "supportEmail": settings_row.support_email,
            "supportPhone": settings_row.support_phone,
        }
        user = request.user if request.user.is_authenticated else None
        return Response(
            {
                "setupRequired": setup_required,
                "authenticated": bool(user),
                "admin": UserSerializer(user).data if user else None,
                "settings": public_settings,
                "csrfToken": get_token(request),
            }
        )


class SetupView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    def post(self, request):
        if User.objects.exists():
            return Response(
                {"detail": "This system has already been set up. Please sign in."},
                status=status.HTTP_403_FORBIDDEN,
            )
        name = (request.data.get("name") or "").strip()
        email = (request.data.get("email") or "").strip().lower()
        password = request.data.get("password") or ""
        errors = {}
        if not name:
            errors["name"] = "Your name is required."
        if "@" not in email:
            errors["email"] = "Enter a valid email address."
        try:
            validate_password(password)
        except DjangoValidationError as exc:
            errors["password"] = list(exc.messages)
        if errors:
            return Response(
                {"detail": "Please correct the highlighted fields.", "fields": errors},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user = User.objects.create_superuser(email=email, password=password, name=name)
        user.last_login = timezone.now()
        user.save(update_fields=["last_login"])
        login(request, user)
        log_action(request, "setup", "system", detail="Super Administrator account created")
        return Response({"admin": UserSerializer(user).data}, status=status.HTTP_201_CREATED)


class LoginView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    def post(self, request):
        email = (request.data.get("email") or "").strip().lower()
        password = request.data.get("password") or ""
        if not email or not password:
            return Response(
                {"detail": "Enter your email address and password."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user = authenticate(request, username=email, password=password)
        if user is None:
            return Response(
                {"detail": "Email or password is incorrect."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        if not user.is_active:
            return Response(
                {"detail": "This administrator account has been deactivated."},
                status=status.HTTP_403_FORBIDDEN,
            )
        user.last_login = timezone.now()
        user.save(update_fields=["last_login"])
        login(request, user)
        return Response({"admin": UserSerializer(user).data})


class LogoutView(APIView):
    def post(self, request):
        logout(request)
        return Response({"detail": "You have been signed out."})


class ChangePasswordView(APIView):
    def post(self, request):
        current = request.data.get("current_password") or request.data.get("currentPassword") or ""
        new_password = request.data.get("new_password") or request.data.get("newPassword") or ""
        if not request.user.check_password(current):
            return Response(
                {"detail": "Your current password is incorrect."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            validate_password(new_password, user=request.user)
        except DjangoValidationError as exc:
            return Response(
                {"detail": "Please correct the highlighted fields.", "fields": {"newPassword": list(exc.messages)}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        request.user.set_password(new_password)
        request.user.must_change_password = False
        request.user.save()
        update_session_auth_hash(request, request.user)
        log_action(request, "update", "password", request.user.id, "Administrator changed their own password")
        return Response({"detail": "Password updated."})


# ---------------------------------------------------------------------------
# Reference data
# ---------------------------------------------------------------------------


class ProvinceViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = ProvinceSerializer

    def get_queryset(self):
        qs = Province.objects.all()
        if not self.request.user.is_super_admin:
            qs = qs.filter(id=self.request.user.province_id)
        return qs


class DistrictViewSet(SafeDestroyMixin, viewsets.ModelViewSet):
    serializer_class = DistrictSerializer
    pagination_class = None

    def get_queryset(self):
        qs = District.objects.select_related("province").annotate(
            municipality_count=Count("municipalities")
        )
        qs = scoped(qs, self.request.user)
        province_id = self.request.query_params.get("provinceId")
        if province_id:
            qs = qs.filter(province_id=province_id)
        q = self.request.query_params.get("q")
        if q:
            qs = qs.filter(name__icontains=q)
        return qs

    def perform_create(self, serializer):
        obj = serializer.save()
        log_action(self.request, "create", "district", obj.id, f"{obj.name} ({obj.province.name})")

    def perform_update(self, serializer):
        obj = serializer.save()
        log_action(self.request, "update", "district", obj.id, obj.name)

    def perform_destroy(self, instance):
        log_action(self.request, "delete", "district", instance.id, instance.name)
        instance.delete()


class MunicipalityViewSet(SafeDestroyMixin, viewsets.ModelViewSet):
    serializer_class = MunicipalitySerializer
    pagination_class = None

    def get_queryset(self):
        qs = Municipality.objects.select_related("district", "district__province")
        qs = scoped(qs, self.request.user, field="district__province")
        district_id = self.request.query_params.get("districtId")
        if district_id:
            qs = qs.filter(district_id=district_id)
        province_id = self.request.query_params.get("provinceId")
        if province_id:
            qs = qs.filter(district__province_id=province_id)
        q = self.request.query_params.get("q")
        if q:
            qs = qs.filter(name__icontains=q)
        return qs

    def perform_create(self, serializer):
        obj = serializer.save()
        log_action(self.request, "create", "municipality", obj.id, obj.name)

    def perform_update(self, serializer):
        obj = serializer.save()
        log_action(self.request, "update", "municipality", obj.id, obj.name)

    def perform_destroy(self, instance):
        log_action(self.request, "delete", "municipality", instance.id, instance.name)
        instance.delete()


class SportingCodeViewSet(SafeDestroyMixin, viewsets.ModelViewSet):
    serializer_class = SportingCodeSerializer
    pagination_class = None

    def get_queryset(self):
        user = self.request.user
        qs = SportingCode.objects.prefetch_related("registrations", "teams")
        if not user.is_super_admin:
            qs = qs.filter(
                Q(registrations__province=user.province, registrations__active=True)
                | Q(teams__province=user.province)
            ).distinct()
        q = self.request.query_params.get("q")
        if q:
            qs = qs.filter(name__icontains=q)
        active = self.request.query_params.get("active")
        if active in ("true", "false"):
            qs = qs.filter(active=active == "true")
        return qs

    def get_permissions(self):
        if self.request.method in ("GET", "HEAD", "OPTIONS"):
            return [IsAuthenticated()]
        return [IsSuperAdmin()]

    def perform_create(self, serializer):
        obj = serializer.save()
        log_action(self.request, "create", "sporting_code", obj.id, obj.name)

    def perform_update(self, serializer):
        obj = serializer.save()
        log_action(self.request, "update", "sporting_code", obj.id, obj.name)

    def perform_destroy(self, instance):
        log_action(self.request, "delete", "sporting_code", instance.id, instance.name)
        instance.delete()


class CodeRegistrationViewSet(SafeDestroyMixin, viewsets.ModelViewSet):
    serializer_class = CodeRegistrationSerializer
    pagination_class = None

    def get_queryset(self):
        qs = CodeRegistration.objects.select_related("code", "province")
        if not self.request.user.is_super_admin:
            qs = qs.filter(province=self.request.user.province)
        code_id = self.request.query_params.get("codeId")
        if code_id:
            qs = qs.filter(code_id=code_id)
        province_id = self.request.query_params.get("provinceId")
        if province_id:
            qs = qs.filter(province_id=province_id)
        return qs

    def perform_create(self, serializer):
        obj = serializer.save()
        log_action(
            self.request,
            "create",
            "code_registration",
            obj.id,
            f"{obj.code.name} registered in {obj.province.name}",
        )

    def perform_update(self, serializer):
        obj = serializer.save()
        log_action(
            self.request,
            "update",
            "code_registration",
            obj.id,
            f"{obj.code.name} fees updated for {obj.province.name}",
        )

    def perform_destroy(self, instance):
        log_action(self.request, "delete", "code_registration", instance.id, str(instance))
        instance.delete()


# ---------------------------------------------------------------------------
# Membership
# ---------------------------------------------------------------------------


class MemberViewSet(SafeDestroyMixin, viewsets.ModelViewSet):
    serializer_class = MemberSerializer
    pagination_class = StandardPagination

    def get_queryset(self):
        user = self.request.user
        qs = Member.objects.select_related("province", "district", "municipality", "created_by").prefetch_related(
            Prefetch("payments", queryset=Payment.objects.order_by("-paid_at"))
        )
        qs = scoped(qs, user)
        params = self.request.query_params

        q = params.get("q")
        if q:
            qs = qs.filter(
                Q(first_name__icontains=q)
                | Q(last_name__icontains=q)
                | Q(membership_number__icontains=q)
                | Q(id_number__icontains=q)
                | Q(phone__icontains=q)
                | Q(email__icontains=q)
            )
        status_filter = params.get("status")
        today = timezone.localdate()
        if status_filter == "active":
            qs = qs.filter(deactivated=False, expiry_date__gte=today)
        elif status_filter == "expired":
            qs = qs.filter(deactivated=False, expiry_date__lt=today)
        elif status_filter == "inactive":
            qs = qs.filter(deactivated=True)
        gender = params.get("gender")
        if gender:
            qs = qs.filter(gender=gender)
        district_id = params.get("districtId")
        if district_id:
            qs = qs.filter(district_id=district_id)
        if params.get("provinceId") and user.is_super_admin:
            qs = qs.filter(province_id=params["provinceId"])

        sort = params.get("sort") or "-created_at"
        allowed = {
            "name": ("last_name", "first_name"),
            "-name": ("-last_name", "-first_name"),
            "created": ("created_at",),
            "-created": ("-created_at",),
            "expiry": ("expiry_date",),
            "-expiry": ("-expiry_date",),
            "number": ("membership_number",),
            "-number": ("-membership_number",),
        }
        if sort in allowed:
            qs = qs.order_by(*allowed[sort])
        return qs

    def perform_create(self, serializer):
        obj = serializer.save()
        log_action(self.request, "create", "member", obj.id, f"{obj.full_name} ({obj.membership_number})")

    def perform_update(self, serializer):
        obj = serializer.save()
        log_action(self.request, "update", "member", obj.id, obj.full_name)

    def perform_destroy(self, instance):
        log_action(self.request, "delete", "member", instance.id, instance.full_name)
        instance.delete()

    @action(detail=True, methods=["post"])
    def status(self, request, pk=None):
        member = self.get_object()
        deactivated = bool(request.data.get("deactivated"))
        reason = (request.data.get("reason") or "").strip()[:240]
        member.deactivated = deactivated
        member.deactivated_reason = reason if deactivated else ""
        member.save(update_fields=["deactivated", "deactivated_reason"])
        log_action(
            request,
            "deactivate" if deactivated else "activate",
            "member",
            member.id,
            f"{member.full_name}{' — ' + reason if reason else ''}",
        )
        return Response(MemberSerializer(member, context={"request": request}).data)

    @action(detail=True, methods=["post"])
    def renew(self, request, pk=None):
        member = self.get_object()
        today = timezone.localdate()
        base = member.expiry_date if member.expiry_date >= today else today
        member.start_date = base
        member.save(update_fields=["start_date", "expiry_date"])
        log_action(request, "renew", "member", member.id, f"{member.full_name} renewed to {member.expiry_date}")
        data = MemberSerializer(member, context={"request": request}).data
        data["renewedFrom"] = base.isoformat()
        return Response(data)

    @action(detail=True, methods=["get"])
    def card(self, request, pk=None):
        member = self.get_object()
        data = MemberSerializer(member, context={"request": request}).data
        settings_row = OrganisationSettings.load()
        return Response(
            {
                "member": data,
                "organisation": {
                    "name": settings_row.org_name,
                    "abbreviation": settings_row.abbreviation,
                    "supportEmail": settings_row.support_email,
                    "supportPhone": settings_row.support_phone,
                },
                "issuedAt": timezone.localdate().isoformat(),
            }
        )


# ---------------------------------------------------------------------------
# Teams and players
# ---------------------------------------------------------------------------


class TeamViewSet(SafeDestroyMixin, viewsets.ModelViewSet):
    serializer_class = TeamSerializer
    pagination_class = StandardPagination

    def get_queryset(self):
        qs = Team.objects.select_related("code", "province", "district", "municipality").prefetch_related(
            Prefetch("payments", queryset=Payment.objects.order_by("-paid_at")),
            "players",
        )
        qs = scoped(qs, self.request.user)
        params = self.request.query_params
        code_id = params.get("codeId")
        if code_id:
            qs = qs.filter(code_id=code_id)
        if params.get("provinceId") and self.request.user.is_super_admin:
            qs = qs.filter(province_id=params["provinceId"])
        district_id = params.get("districtId")
        if district_id:
            qs = qs.filter(district_id=district_id)
        if params.get("active") in ("true", "false"):
            qs = qs.filter(active=params["active"] == "true")
        q = params.get("q")
        if q:
            qs = qs.filter(Q(name__icontains=q) | Q(code__name__icontains=q))
        sort = params.get("sort") or "name"
        if sort in {"name", "-name", "registered_at", "-registered_at"}:
            qs = qs.order_by(sort)
        return qs

    def perform_create(self, serializer):
        obj = serializer.save()
        log_action(self.request, "create", "team", obj.id, f"{obj.name} ({obj.code.name})")

    def perform_update(self, serializer):
        obj = serializer.save()
        log_action(self.request, "update", "team", obj.id, obj.name)

    def perform_destroy(self, instance):
        log_action(self.request, "delete", "team", instance.id, instance.name)
        instance.delete()

    @action(detail=True, methods=["get"])
    def players(self, request, pk=None):
        team = self.get_object()
        players = team.players.select_related("team", "team__code", "team__province").prefetch_related("payments")
        return Response(PlayerSerializer(players, many=True, context={"request": request}).data)


class PlayerViewSet(SafeDestroyMixin, viewsets.ModelViewSet):
    serializer_class = PlayerSerializer
    pagination_class = StandardPagination

    def get_queryset(self):
        qs = Player.objects.select_related("team", "team__code", "team__province").prefetch_related(
            Prefetch("payments", queryset=Payment.objects.order_by("-paid_at")),
        )
        qs = scoped(qs, self.request.user, field="team__province")
        params = self.request.query_params
        team_id = params.get("teamId")
        if team_id:
            qs = qs.filter(team_id=team_id)
        code_id = params.get("codeId")
        if code_id:
            qs = qs.filter(team__code_id=code_id)
        if params.get("provinceId") and self.request.user.is_super_admin:
            qs = qs.filter(team__province_id=params["provinceId"])
        if params.get("active") in ("true", "false"):
            qs = qs.filter(active=params["active"] == "true")
        gender = params.get("gender")
        if gender:
            qs = qs.filter(gender=gender)
        q = params.get("q")
        if q:
            qs = qs.filter(Q(first_name__icontains=q) | Q(last_name__icontains=q) | Q(id_number__icontains=q))
        return qs

    def perform_create(self, serializer):
        obj = serializer.save()
        log_action(self.request, "create", "player", obj.id, f"{obj.first_name} {obj.last_name}")

    def perform_update(self, serializer):
        obj = serializer.save()
        log_action(self.request, "update", "player", obj.id, f"{obj.first_name} {obj.last_name}")

    def perform_destroy(self, instance):
        log_action(self.request, "delete", "player", instance.id, f"{instance.first_name} {instance.last_name}")
        instance.delete()


# ---------------------------------------------------------------------------
# Events and results
# ---------------------------------------------------------------------------


class EventViewSet(SafeDestroyMixin, viewsets.ModelViewSet):
    serializer_class = EventSerializer
    pagination_class = StandardPagination

    def get_queryset(self):
        qs = Event.objects.select_related("code", "province")
        qs = scoped(qs, self.request.user)
        params = self.request.query_params
        if params.get("codeId"):
            qs = qs.filter(code_id=params["codeId"])
        if params.get("status"):
            qs = qs.filter(status=params["status"])
        if params.get("from"):
            qs = qs.filter(start_date__gte=params["from"])
        if params.get("to"):
            qs = qs.filter(start_date__lte=params["to"])
        if params.get("provinceId") and self.request.user.is_super_admin:
            qs = qs.filter(province_id=params["provinceId"])
        q = params.get("q")
        if q:
            qs = qs.filter(Q(name__icontains=q) | Q(venue__icontains=q))
        return qs

    def perform_create(self, serializer):
        obj = serializer.save(created_by=self.request.user)
        log_action(self.request, "create", "event", obj.id, obj.name)

    def perform_update(self, serializer):
        obj = serializer.save()
        log_action(self.request, "update", "event", obj.id, obj.name)

    def perform_destroy(self, instance):
        log_action(self.request, "delete", "event", instance.id, instance.name)
        instance.delete()

    @action(detail=True, methods=["get"])
    def overview(self, request, pk=None):
        event = self.get_object()
        matches = event.matches.select_related("home_team", "away_team", "code").prefetch_related("periods")
        standings = build_standings(matches)
        return Response(
            {
                "event": EventSerializer(event, context={"request": request}).data,
                "matches": MatchSerializer(matches, many=True, context={"request": request}).data,
                "standings": standings,
            }
        )


def build_standings(matches):
    table = {}
    for match in matches:
        if match.status != Match.Status.COMPLETED or match.home_score is None or match.away_score is None:
            continue
        for team in (match.home_team, match.away_team):
            table.setdefault(
                team.id,
                {
                    "teamId": team.id,
                    "teamName": team.name,
                    "played": 0,
                    "won": 0,
                    "drawn": 0,
                    "lost": 0,
                    "points": 0,
                    "scored": 0,
                    "conceded": 0,
                },
            )
        home = table[match.home_team_id]
        away = table[match.away_team_id]
        home["played"] += 1
        away["played"] += 1
        home["scored"] += match.home_score
        home["conceded"] += match.away_score
        away["scored"] += match.away_score
        away["conceded"] += match.home_score
        if match.home_score > match.away_score:
            home["won"] += 1
            away["lost"] += 1
            home["points"] += 3
        elif match.home_score < match.away_score:
            away["won"] += 1
            home["lost"] += 1
            away["points"] += 3
        else:
            home["drawn"] += 1
            away["drawn"] += 1
            home["points"] += 1
            away["points"] += 1
    rows = list(table.values())
    for row in rows:
        row["difference"] = row["scored"] - row["conceded"]
    rows.sort(key=lambda r: (-r["points"], -r["difference"], -r["scored"], r["teamName"]))
    for index, row in enumerate(rows, start=1):
        row["position"] = index
    return rows


class MatchViewSet(viewsets.ModelViewSet):
    serializer_class = MatchSerializer
    pagination_class = StandardPagination

    def get_queryset(self):
        qs = Match.objects.select_related("event", "code", "home_team", "away_team").prefetch_related("periods")
        qs = scoped(qs, self.request.user, field="event__province")
        params = self.request.query_params
        if params.get("eventId"):
            qs = qs.filter(event_id=params["eventId"])
        if params.get("codeId"):
            qs = qs.filter(code_id=params["codeId"])
        if params.get("teamId"):
            qs = qs.filter(Q(home_team_id=params["teamId"]) | Q(away_team_id=params["teamId"]))
        if params.get("status"):
            qs = qs.filter(status=params["status"])
        return qs

    def perform_create(self, serializer):
        obj = serializer.save()
        log_action(self.request, "create", "match", obj.id, str(obj))

    def perform_update(self, serializer):
        obj = serializer.save()
        log_action(self.request, "update", "match", obj.id, str(obj))

    def perform_destroy(self, instance):
        log_action(self.request, "delete", "match", instance.id, str(instance))
        instance.delete()


def _positive_int_param(params, name):
    """Read an optional positive integer query parameter with a clean 400."""
    raw = params.get(name)
    if raw in (None, ""):
        return None
    try:
        value = int(raw)
    except (TypeError, ValueError):
        raise ValidationError({name: "Enter a whole number."})
    if value < 1:
        raise ValidationError({name: "Enter a positive whole number."})
    return value


def _scoreboard_payload(base, request):
    params = request.query_params
    event_id = _positive_int_param(params, "eventId")
    if event_id is not None:
        base = base.filter(event_id=event_id)
    code_id = _positive_int_param(params, "codeId")
    if code_id is not None:
        base = base.filter(code_id=code_id)

    live = list(base.filter(status=Match.Status.LIVE).order_by("-updated_at", "id"))
    recent = list(base.filter(status=Match.Status.COMPLETED).order_by("-played_at", "-id")[:6])
    upcoming = list(
        base.filter(status=Match.Status.SCHEDULED, played_at__gte=timezone.localdate())
        .order_by("played_at", "id")[:6]
    )
    context = {"request": request}
    return {
        "generatedAt": timezone.now(),
        "counts": {
            "live": len(live),
            "scheduled": base.filter(status=Match.Status.SCHEDULED).count(),
            "completed": base.filter(status=Match.Status.COMPLETED).count(),
        },
        "live": LiveMatchSerializer(live, many=True, context=context).data,
        "recent": LiveMatchSerializer(recent, many=True, context=context).data,
        "upcoming": LiveMatchSerializer(upcoming, many=True, context=context).data,
    }


class LiveScoresView(APIView):
    """Read-only scoreboard feed for automatic refresh in the frontend."""

    def get(self, request):
        base = Match.objects.select_related(
            "event", "event__province", "code", "home_team", "away_team"
        ).prefetch_related("periods")
        base = scoped(base, request.user, field="event__province")
        return Response(_scoreboard_payload(base, request))


class PublicLiveScoresView(APIView):
    """Unauthenticated scoreboard limited to events that opted in to publication.

    Only team, fixture and score data is exposed; no member or player records.
    """

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "public_scores"

    def get(self, request):
        base = (
            Match.objects.filter(event__scores_public=True)
            .select_related("event", "event__province", "code", "home_team", "away_team")
            .prefetch_related("periods")
        )
        return Response(_scoreboard_payload(base, request))


# ---------------------------------------------------------------------------
# Public registration profiles
# ---------------------------------------------------------------------------


class PublicReferenceView(APIView):
    """Minimal reference lists needed by the public registration form."""

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "public_reference"

    def get(self, request):
        return Response(
            {
                "provinces": list(Province.objects.values("id", "name")),
                "districts": [
                    {"id": row["id"], "name": row["name"], "provinceId": row["province_id"]}
                    for row in District.objects.values("id", "name", "province_id")
                ],
                "municipalities": [
                    {"id": row["id"], "name": row["name"], "districtId": row["district_id"]}
                    for row in Municipality.objects.values("id", "name", "district_id")
                ],
                "codes": list(SportingCode.objects.filter(active=True).values("id", "name")),
            }
        )


class PublicRegistrationView(APIView):
    """Accept a player, team or organisation registration without an account."""

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "public_registration"

    def post(self, request):
        serializer = PublicRegistrationCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        registration = serializer.save()
        log_action(
            request,
            "public_register",
            "registration",
            registration.id,
            f"{registration.reference} — {registration.display_name} ({registration.get_kind_display()})",
        )
        return Response(
            PublicRegistrationStatusSerializer(registration).data,
            status=status.HTTP_201_CREATED,
        )


class PublicRegistrationLookupView(APIView):
    """Let a registrant check their own status and level using reference + contact."""

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "public_reference"

    def post(self, request):
        reference = (request.data.get("reference") or "").strip().upper()
        contact = (request.data.get("contact") or "").strip()
        errors = {}
        if not reference:
            errors["reference"] = "Enter your registration reference."
        if not contact:
            errors["contact"] = "Enter the email address or phone number used to register."
        if errors:
            return Response(
                {"detail": "Please correct the highlighted fields.", "fields": errors},
                status=status.HTTP_400_BAD_REQUEST,
            )

        registration = (
            Registration.objects.select_related("province", "code")
            .filter(reference__iexact=reference)
            .first()
        )
        if registration is None:
            return Response(
                {"detail": "No registration matches that reference and contact details."},
                status=status.HTTP_404_NOT_FOUND,
            )

        email_match = bool(registration.email) and registration.email.lower() == contact.lower()
        contact_digits = re.sub(r"\D", "", contact)
        phone_match = bool(registration.phone) and bool(contact_digits) and re.sub(
            r"\D", "", registration.phone
        ) == contact_digits
        if not (email_match or phone_match):
            return Response(
                {"detail": "No registration matches that reference and contact details."},
                status=status.HTTP_404_NOT_FOUND,
            )

        return Response(PublicRegistrationStatusSerializer(registration).data)


# ---------------------------------------------------------------------------
# Payments
# ---------------------------------------------------------------------------


class PaymentViewSet(viewsets.ModelViewSet):
    serializer_class = PaymentSerializer
    pagination_class = StandardPagination
    http_method_names = ["get", "post", "head", "options"]

    def get_queryset(self):
        qs = Payment.objects.select_related(
            "member", "team", "player", "code_registration", "province", "recorded_by", "voided_by"
        )
        qs = scoped(qs, self.request.user)
        params = self.request.query_params
        if params.get("category"):
            qs = qs.filter(category=params["category"])
        if params.get("method"):
            qs = qs.filter(method=params["method"])
        if params.get("from"):
            qs = qs.filter(paid_at__gte=params["from"])
        if params.get("to"):
            qs = qs.filter(paid_at__lte=params["to"])
        if params.get("provinceId") and self.request.user.is_super_admin:
            qs = qs.filter(province_id=params["provinceId"])
        if params.get("voided") in ("true", "false"):
            qs = qs.filter(voided=params["voided"] == "true")
        q = params.get("q")
        if q:
            qs = qs.filter(
                Q(receipt_number__icontains=q)
                | Q(reference__icontains=q)
                | Q(member__first_name__icontains=q)
                | Q(member__last_name__icontains=q)
                | Q(team__name__icontains=q)
                | Q(player__first_name__icontains=q)
                | Q(player__last_name__icontains=q)
            )
        return qs

    def perform_create(self, serializer):
        obj = serializer.save()
        log_action(
            self.request,
            "payment",
            "payment",
            obj.id,
            f"{obj.receipt_number} — {obj.payer_name} — R{obj.amount_cents / 100:.2f}",
        )

    @action(detail=True, methods=["post"])
    def void(self, request, pk=None):
        payment = self.get_object()
        if payment.voided:
            raise Conflict("This payment has already been voided.")
        payment.voided = True
        payment.voided_at = timezone.now()
        payment.voided_by = request.user
        payment.save(update_fields=["voided", "voided_at", "voided_by"])
        log_action(request, "void", "payment", payment.id, f"{payment.receipt_number} voided")
        return Response(PaymentSerializer(payment, context={"request": request}).data)

    @action(detail=True, methods=["get"])
    def receipt(self, request, pk=None):
        payment = self.get_object()
        settings_row = OrganisationSettings.load()
        return Response(
            {
                "payment": PaymentSerializer(payment, context={"request": request}).data,
                "organisation": {
                    "name": settings_row.org_name,
                    "abbreviation": settings_row.abbreviation,
                    "supportEmail": settings_row.support_email,
                    "supportPhone": settings_row.support_phone,
                },
            }
        )


# ---------------------------------------------------------------------------
# Registration profiles
# ---------------------------------------------------------------------------


class RegistrationViewSet(viewsets.ModelViewSet):
    serializer_class = RegistrationSerializer
    pagination_class = StandardPagination
    http_method_names = ["get", "patch", "put", "delete", "head", "options"]

    def get_queryset(self):
        qs = Registration.objects.select_related(
            "province", "district", "municipality", "code", "reviewed_by"
        )
        qs = scoped(qs, self.request.user)
        params = self.request.query_params
        if params.get("kind"):
            qs = qs.filter(kind=params["kind"])
        if params.get("status"):
            qs = qs.filter(status=params["status"])
        if params.get("level"):
            qs = qs.filter(level=params["level"])
        if params.get("provinceId") and self.request.user.is_super_admin:
            qs = qs.filter(province_id=params["provinceId"])
        q = params.get("q")
        if q:
            qs = qs.filter(
                Q(reference__icontains=q)
                | Q(first_name__icontains=q)
                | Q(last_name__icontains=q)
                | Q(team_name__icontains=q)
                | Q(organisation_name__icontains=q)
                | Q(email__icontains=q)
                | Q(phone__icontains=q)
            )
        return qs

    def perform_update(self, serializer):
        registration = serializer.save()
        log_action(
            self.request,
            "update",
            "registration",
            registration.id,
            f"{registration.reference} — {registration.get_status_display()}",
        )

    def perform_destroy(self, instance):
        log_action(
            self.request,
            "delete",
            "registration",
            instance.id,
            f"{instance.reference} — {instance.display_name}",
        )
        instance.delete()


# ---------------------------------------------------------------------------
# Administration and system
# ---------------------------------------------------------------------------


class AdminViewSet(viewsets.ModelViewSet):
    serializer_class = UserSerializer
    permission_classes = [IsSuperAdmin]
    pagination_class = None

    def get_queryset(self):
        return User.objects.select_related("province").order_by("role", "name")

    def perform_create(self, serializer):
        obj = serializer.save()
        log_action(self.request, "create", "administrator", obj.id, f"{obj.name} ({obj.get_role_display()})")

    def perform_update(self, serializer):
        obj = serializer.save()
        log_action(self.request, "update", "administrator", obj.id, obj.name)

    def perform_destroy(self, instance):
        if instance.id == self.request.user.id:
            raise Conflict("You cannot delete your own administrator account.")
        if instance.role == User.Role.SUPER and User.objects.filter(role=User.Role.SUPER).count() <= 1:
            raise Conflict("The last Super Administrator cannot be deleted.")
        log_action(self.request, "delete", "administrator", instance.id, instance.name)
        instance.delete()

    @action(detail=True, methods=["post"])
    def reset_password(self, request, pk=None):
        user = self.get_object()
        password = request.data.get("password") or ""
        try:
            validate_password(password, user=user)
        except DjangoValidationError as exc:
            return Response(
                {"detail": "Please correct the highlighted fields.", "fields": {"password": list(exc.messages)}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user.set_password(password)
        user.must_change_password = True
        user.save(update_fields=["password", "must_change_password"])
        log_action(request, "reset_password", "administrator", user.id, user.name)
        return Response({"detail": f"Password reset for {user.name}."})


class SettingsView(APIView):
    def get_permissions(self):
        return [IsAuthenticated()] if self.request.method == "GET" else [IsSuperAdmin()]

    def get(self, request):
        return Response(SettingsSerializer(OrganisationSettings.load()).data)

    def put(self, request):
        settings_row = OrganisationSettings.load()
        serializer = SettingsSerializer(settings_row, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        log_action(request, "update", "settings", 1, "Organisation settings updated")
        return Response(serializer.data)


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = AuditLogSerializer
    permission_classes = [IsSuperAdmin]
    pagination_class = StandardPagination

    def get_queryset(self):
        qs = AuditLog.objects.select_related("user")
        params = self.request.query_params
        if params.get("entity"):
            qs = qs.filter(entity=params["entity"])
        if params.get("action"):
            qs = qs.filter(action=params["action"])
        q = params.get("q")
        if q:
            qs = qs.filter(Q(user_name__icontains=q) | Q(detail__icontains=q) | Q(entity__icontains=q))
        return qs


class BackupView(APIView):
    permission_classes = [IsSuperAdmin]

    def get(self, request):
        payload = {
            "exportedAt": timezone.now().isoformat(),
            "app": "FIGSA Organisation Database",
            "tables": {
                "provinces": list(Province.objects.values()),
                "districts": list(District.objects.values()),
                "municipalities": list(Municipality.objects.values()),
                "codes": list(SportingCode.objects.values()),
                "code_registrations": list(CodeRegistration.objects.values()),
                "members": list(Member.objects.values()),
                "teams": list(Team.objects.values()),
                "players": list(Player.objects.values()),
                "events": list(Event.objects.values()),
                "matches": list(Match.objects.values()),
                "payments": list(Payment.objects.values()),
                "administrators": list(User.objects.values("id", "name", "email", "role", "province_id", "is_active")),
                "audit_log": list(AuditLog.objects.values()),
            },
        }
        response = JsonResponse(payload, json_dumps_params={"indent": 2})
        response["Content-Disposition"] = (
            f'attachment; filename="figsa-backup-{timezone.localdate().isoformat()}.json"'
        )
        return response


# ---------------------------------------------------------------------------
# Reporting
# ---------------------------------------------------------------------------


def report_scope(request, field="province"):
    qs = Payment.objects.all()
    if not request.user.is_super_admin:
        qs = qs.filter(province=request.user.province)
    return qs


def revenue_summary(request, start=None, end=None):
    qs = report_scope(request).filter(voided=False)
    if start:
        qs = qs.filter(paid_at__gte=start)
    if end:
        qs = qs.filter(paid_at__lte=end)
    total = qs.aggregate(total=Sum("amount_cents"))["total"] or 0
    return qs, total


class SummaryReportView(APIView):
    def get(self, request):
        today = timezone.localdate()
        members = scoped(Member.objects.all(), request.user)
        teams = scoped(Team.objects.all(), request.user)
        players = scoped(Player.objects.all(), request.user, field="team__province")
        member_stats = members.aggregate(
            total=Count("id"),
            active=Count("id", filter=Q(deactivated=False, expiry_date__gte=today)),
            expired=Count("id", filter=Q(deactivated=False, expiry_date__lt=today)),
            inactive=Count("id", filter=Q(deactivated=True)),
        )
        start_of_month = today.replace(day=1)
        start_of_year = date(today.year, 1, 1)
        _, month_total = revenue_summary(request, start=start_of_month)
        _, year_total = revenue_summary(request, start=start_of_year)
        _, all_total = revenue_summary(request)

        outstanding_teams = 0
        outstanding_players = 0
        for team in teams.annotate(paid=Sum("payments__amount_cents", filter=Q(payments__voided=False))):
            paid = team.paid or 0
            if team.fee_cents and paid < team.fee_cents:
                outstanding_teams += 1
        for player in players.annotate(paid=Sum("payments__amount_cents", filter=Q(payments__voided=False))):
            paid = player.paid or 0
            if player.fee_cents and paid < player.fee_cents:
                outstanding_players += 1

        member_fee = OrganisationSettings.load().membership_fee_cents
        unpaid_members = members.filter(deactivated=False).annotate(
            paid=Sum("payments__amount_cents", filter=Q(payments__voided=False))
        ).filter(Q(paid__lt=member_fee) | Q(paid__isnull=True)).count()

        recent_payments = (
            report_scope(request)
            .filter(voided=False)
            .select_related("member", "team", "player")[:6]
        )
        return Response(
            {
                "members": {
                    "total": member_stats["total"] or 0,
                    "active": member_stats["active"] or 0,
                    "expired": member_stats["expired"] or 0,
                    "inactive": member_stats["inactive"] or 0,
                    "unpaid": unpaid_members,
                },
                "teams": teams.count(),
                "players": players.count(),
                "codes": SportingCode.objects.filter(active=True).count()
                if request.user.is_super_admin
                else SportingCode.objects.filter(
                    Q(registrations__province=request.user.province, registrations__active=True)
                    | Q(teams__province=request.user.province)
                ).distinct().count(),
                "events": scoped(Event.objects.all(), request.user).count(),
                "revenue": {
                    "monthCents": month_total,
                    "yearCents": year_total,
                    "allCents": all_total,
                },
                "outstanding": {
                    "teams": outstanding_teams,
                    "players": outstanding_players,
                    "members": unpaid_members,
                },
                "recentPayments": [
                    {
                        "id": p.id,
                        "receiptNumber": p.receipt_number,
                        "payerName": p.payer_name,
                        "amountCents": p.amount_cents,
                        "paidAt": p.paid_at,
                    }
                    for p in recent_payments
                ],
            }
        )


class MembershipReportView(APIView):
    def get(self, request):
        today = timezone.localdate()
        members = scoped(Member.objects.all(), request.user)
        by_province = (
            members.values("province__id", "province__name")
            .annotate(
                total=Count("id"),
                active=Count("id", filter=Q(deactivated=False, expiry_date__gte=today)),
                expired=Count("id", filter=Q(deactivated=False, expiry_date__lt=today)),
                inactive=Count("id", filter=Q(deactivated=True)),
            )
            .order_by("province__name")
        )
        by_gender = members.values("gender").annotate(total=Count("id")).order_by("-total")
        by_district = (
            members.filter(district__isnull=False)
            .values("district__name", "province__name")
            .annotate(total=Count("id"))
            .order_by("-total")[:15]
        )
        ages = [m.date_of_birth for m in members.exclude(date_of_birth=None).only("date_of_birth")]
        bands = {"Under 13": 0, "13–17": 0, "18–35": 0, "36–49": 0, "50–64": 0, "65+": 0, "Unknown": 0}
        for dob in ages:
            age = today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))
            if age < 13:
                bands["Under 13"] += 1
            elif age < 18:
                bands["13–17"] += 1
            elif age < 36:
                bands["18–35"] += 1
            elif age < 50:
                bands["36–49"] += 1
            elif age < 65:
                bands["50–64"] += 1
            else:
                bands["65+"] += 1
        bands["Unknown"] = members.filter(date_of_birth__isnull=True).count()
        return Response(
            {
                "byProvince": list(by_province),
                "byGender": list(by_gender),
                "byDistrict": list(by_district),
                "ageBands": [{"band": k, "total": v} for k, v in bands.items()],
            }
        )


class RevenueReportView(APIView):
    def get(self, request):
        qs = report_scope(request).filter(voided=False)
        start = request.query_params.get("from")
        end = request.query_params.get("to")
        if start:
            qs = qs.filter(paid_at__gte=start)
        if end:
            qs = qs.filter(paid_at__lte=end)
        by_category = [
            {"category": row["category"], "totalCents": row["total"] or 0, "count": row["count"]}
            for row in qs.values("category").annotate(total=Sum("amount_cents"), count=Count("id")).order_by("-total")
        ]
        by_month = [
            {"month": row["month"], "totalCents": row["total"] or 0, "count": row["count"]}
            for row in qs.annotate(month=TruncMonth("paid_at"))
            .values("month")
            .annotate(total=Sum("amount_cents"), count=Count("id"))
            .order_by("month")
        ]
        methods = [
            {"method": row["method"], "totalCents": row["total"] or 0}
            for row in qs.values("method").annotate(total=Sum("amount_cents")).order_by("-total")
        ]
        total = sum(row["totalCents"] for row in by_category)
        return Response(
            {"totalCents": total, "byCategory": by_category, "byMonth": by_month, "byMethod": methods}
        )


class OutstandingReportView(APIView):
    """Lists records whose configured fee has not been fully paid."""

    def get(self, request):
        teams = scoped(Team.objects.all(), request.user).annotate(
            paid=Sum("payments__amount_cents", filter=Q(payments__voided=False))
        )
        players = scoped(Player.objects.select_related("team"), request.user, field="team__province").annotate(
            paid=Sum("payments__amount_cents", filter=Q(payments__voided=False))
        )
        member_fee = OrganisationSettings.load().membership_fee_cents
        members = (
            scoped(Member.objects.filter(deactivated=False), request.user)
            .annotate(paid=Sum("payments__amount_cents", filter=Q(payments__voided=False)))
            .filter(Q(paid__lt=member_fee) | Q(paid__isnull=True))
        )

        def team_rows():
            for team in teams:
                paid = team.paid or 0
                if team.fee_cents and paid < team.fee_cents:
                    yield {
                        "type": "team",
                        "id": team.id,
                        "name": team.name,
                        "context": team.code.name,
                        "province": team.province.name,
                        "feeCents": team.fee_cents,
                        "paidCents": paid,
                        "outstandingCents": team.fee_cents - paid,
                    }

        def player_rows():
            for player in players:
                paid = player.paid or 0
                if player.fee_cents and paid < player.fee_cents:
                    yield {
                        "type": "player",
                        "id": player.id,
                        "name": f"{player.first_name} {player.last_name}",
                        "context": player.team.name,
                        "province": player.team.province.name,
                        "feeCents": player.fee_cents,
                        "paidCents": paid,
                        "outstandingCents": player.fee_cents - paid,
                    }

        def member_rows():
            for member in members:
                paid = member.paid or 0
                yield {
                    "type": "member",
                    "id": member.id,
                    "name": member.full_name,
                    "context": member.membership_number,
                    "province": member.province.name,
                    "feeCents": member_fee,
                    "paidCents": paid,
                    "outstandingCents": max(0, member_fee - paid),
                }

        rows = list(team_rows()) + list(player_rows()) + list(member_rows())
        rows.sort(key=lambda row: (-row["outstandingCents"], row["name"]))
        return Response(
            {
                "rows": rows,
                "totals": {
                    "count": len(rows),
                    "outstandingCents": sum(row["outstandingCents"] for row in rows),
                },
            }
        )


# ---------------------------------------------------------------------------
# CSV exports
# ---------------------------------------------------------------------------


def csv_response(filename, header, rows):
    response = HttpResponse(content_type="text/csv")
    response["Content-Disposition"] = f'attachment; filename="{filename}"'
    writer = csv.writer(response)
    writer.writerow(header)
    for row in rows:
        writer.writerow(row)
    return response


class MemberExportView(APIView):
    def get(self, request):
        members = scoped(Member.objects.select_related("province", "district"), request.user).order_by(
            "last_name", "first_name"
        )
        status_filter = request.query_params.get("status")
        today = timezone.localdate()
        if status_filter == "active":
            members = members.filter(deactivated=False, expiry_date__gte=today)
        elif status_filter == "expired":
            members = members.filter(deactivated=False, expiry_date__lt=today)
        elif status_filter == "inactive":
            members = members.filter(deactivated=True)
        header = [
            "Membership number",
            "First name",
            "Last name",
            "ID type",
            "ID number",
            "Date of birth",
            "Gender",
            "Nationality",
            "Phone",
            "Email",
            "Address",
            "Suburb",
            "City",
            "Province",
            "District",
            "Start date",
            "Expiry date",
            "Status",
        ]
        rows = [
            [
                m.membership_number,
                m.first_name,
                m.last_name,
                m.get_id_type_display(),
                m.id_number,
                m.date_of_birth or "",
                m.get_gender_display() if m.gender else "",
                m.nationality,
                m.phone,
                m.email,
                " ".join(filter(None, [m.address_line1, m.address_line2])),
                m.suburb,
                m.city,
                m.province.name,
                m.district.name if m.district else "",
                m.start_date,
                m.expiry_date,
                m.status,
            ]
            for m in members
        ]
        return csv_response(f"figsa-members-{today}.csv", header, rows)


class PaymentExportView(APIView):
    def get(self, request):
        payments = report_scope(request).select_related("member", "team", "player", "code_registration").order_by(
            "-paid_at", "-id"
        )
        header = [
            "Receipt",
            "Date",
            "Category",
            "Payer",
            "Amount (R)",
            "Method",
            "Reference",
            "Province",
            "Voided",
        ]
        rows = [
            [
                p.receipt_number,
                p.paid_at,
                p.get_category_display(),
                p.payer_name,
                f"{p.amount_cents / 100:.2f}",
                p.get_method_display(),
                p.reference,
                p.province.name if p.province else "",
                "yes" if p.voided else "no",
            ]
            for p in payments
        ]
        return csv_response(f"figsa-payments-{timezone.localdate()}.csv", header, rows)


class OutstandingExportView(APIView):
    def get(self, request):
        data = OutstandingReportView().get(request).data
        header = ["Type", "Name", "Context", "Province", "Fee (R)", "Paid (R)", "Outstanding (R)"]
        rows = [
            [
                row["type"],
                row["name"],
                row["context"],
                row["province"],
                f"{row['feeCents'] / 100:.2f}",
                f"{row['paidCents'] / 100:.2f}",
                f"{row['outstandingCents'] / 100:.2f}",
            ]
            for row in data["rows"]
        ]
        return csv_response(f"figsa-outstanding-{timezone.localdate()}.csv", header, rows)
