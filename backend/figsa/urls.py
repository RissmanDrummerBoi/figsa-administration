from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("provinces", views.ProvinceViewSet, basename="province")
router.register("districts", views.DistrictViewSet, basename="district")
router.register("municipalities", views.MunicipalityViewSet, basename="municipality")
router.register("codes", views.SportingCodeViewSet, basename="code")
router.register("code-registrations", views.CodeRegistrationViewSet, basename="code-registration")
router.register("members", views.MemberViewSet, basename="member")
router.register("teams", views.TeamViewSet, basename="team")
router.register("players", views.PlayerViewSet, basename="player")
router.register("events", views.EventViewSet, basename="event")
router.register("matches", views.MatchViewSet, basename="match")
router.register("payments", views.PaymentViewSet, basename="payment")
router.register("registrations", views.RegistrationViewSet, basename="registration")
router.register("admins", views.AdminViewSet, basename="admin")
router.register("audit", views.AuditLogViewSet, basename="audit")

urlpatterns = [
    path("auth/session/", views.SessionView.as_view(), name="session"),
    path("auth/setup/", views.SetupView.as_view(), name="setup"),
    path("auth/login/", views.LoginView.as_view(), name="login"),
    path("auth/logout/", views.LogoutView.as_view(), name="logout"),
    path("auth/password/", views.ChangePasswordView.as_view(), name="change-password"),
    path("settings/", views.SettingsView.as_view(), name="settings"),
    path("live-scores/", views.LiveScoresView.as_view(), name="live-scores"),
    path("public/live-scores/", views.PublicLiveScoresView.as_view(), name="public-live-scores"),
    path("public/reference/", views.PublicReferenceView.as_view(), name="public-reference"),
    path("public/registrations/", views.PublicRegistrationView.as_view(), name="public-registration"),
    path(
        "public/registrations/lookup/",
        views.PublicRegistrationLookupView.as_view(),
        name="public-registration-lookup",
    ),
    path("reports/summary/", views.SummaryReportView.as_view(), name="report-summary"),
    path("reports/membership/", views.MembershipReportView.as_view(), name="report-membership"),
    path("reports/revenue/", views.RevenueReportView.as_view(), name="report-revenue"),
    path("reports/outstanding/", views.OutstandingReportView.as_view(), name="report-outstanding"),
    path("exports/members.csv", views.MemberExportView.as_view(), name="export-members"),
    path("exports/payments.csv", views.PaymentExportView.as_view(), name="export-payments"),
    path("exports/outstanding.csv", views.OutstandingExportView.as_view(), name="export-outstanding"),
    path("backup/", views.BackupView.as_view(), name="backup"),
    path("", include(router.urls)),
]
