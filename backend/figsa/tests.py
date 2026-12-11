"""End-to-end API tests for the FIGSA app."""

import json
from datetime import date, timedelta

from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APITestCase

from .models import (
    CodeRegistration,
    District,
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
    add_months,
)


def member_payload(province, **overrides):
    payload = {
        "first_name": "Thandi",
        "last_name": "Nkosi",
        "id_type": "sa_id",
        "id_number": "8001015009087",
        "date_of_birth": "1980-01-01",
        "gender": "female",
        "nationality": "South African",
        "phone": "0712345678",
        "email": "thandi@example.com",
        "address_line1": "1 Demo Street",
        "suburb": "Soweto",
        "city": "Johannesburg",
        "province": province.id,
        "start_date": timezone.localdate().isoformat(),
    }
    payload.update(overrides)
    return payload


class BaseTestCase(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.gauteng = Province.objects.get(slug="gauteng")
        cls.limpopo = Province.objects.get(slug="limpopo")
        cls.super_admin = User.objects.create_superuser(
            email="super@test.local", password="SuperPassword123", name="Super Tester"
        )
        cls.gauteng_admin = User.objects.create_user(
            email="gp@test.local",
            password="Provincial123",
            name="Gauteng Admin",
            province=cls.gauteng,
        )
        cls.limpopo_admin = User.objects.create_user(
            email="lp@test.local",
            password="Provincial123",
            name="Limpopo Admin",
            province=cls.limpopo,
        )
        cls.code = SportingCode.objects.create(
            name="Morabaraba",
            slug="morabaraba",
            affiliation_fee_cents=20000,
            team_fee_cents=10000,
            player_fee_cents=2000,
        )
        cls.code_registration = CodeRegistration.objects.create(
            code=cls.code, province=cls.gauteng, affiliation_fee_cents=25000
        )

    def as_super(self):
        self.client.force_login(self.super_admin)

    def as_gauteng(self):
        self.client.force_login(self.gauteng_admin)

    def as_limpopo(self):
        self.client.force_login(self.limpopo_admin)


class AuthenticationTests(BaseTestCase):
    def setUp(self):
        cache.clear()

    def test_first_run_setup_and_login(self):
        User.objects.all().delete()
        response = self.client.get("/api/auth/session/")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["setupRequired"])

        weak = self.client.post(
            "/api/auth/setup/",
            {"name": "New Admin", "email": "new@figsa.local", "password": "123"},
            format="json",
        )
        self.assertEqual(weak.status_code, 400)
        self.assertIn("password", weak.data["fields"])

        created = self.client.post(
            "/api/auth/setup/",
            {"name": "New Admin", "email": "new@figsa.local", "password": "StrongPassw0rd!"},
            format="json",
        )
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.data["admin"]["role"], "super")

        again = self.client.post(
            "/api/auth/setup/",
            {"name": "Second", "email": "second@figsa.local", "password": "StrongPassw0rd!"},
            format="json",
        )
        self.assertEqual(again.status_code, 403)

        self.client.post("/api/auth/logout/")
        login = self.client.post(
            "/api/auth/login/", {"email": "new@figsa.local", "password": "StrongPassw0rd!"}, format="json"
        )
        self.assertEqual(login.status_code, 200)
        self.assertEqual(login.data["admin"]["email"], "new@figsa.local")

    def test_bad_login_is_rejected(self):
        response = self.client.post(
            "/api/auth/login/", {"email": "super@test.local", "password": "wrong"}, format="json"
        )
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.data["detail"], "Email or password is incorrect.")

    def test_anonymous_cannot_read_members(self):
        response = self.client.get("/api/members/")
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.data["detail"], "Authentication credentials were not provided.")

    def test_change_password(self):
        self.as_super()
        response = self.client.post(
            "/api/auth/password/",
            {"currentPassword": "SuperPassword123", "newPassword": "AnotherPassw0rd!"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.super_admin.refresh_from_db()
        self.assertTrue(self.super_admin.check_password("AnotherPassw0rd!"))

    def test_session_reports_admin_and_settings(self):
        self.as_gauteng()
        response = self.client.get("/api/auth/session/")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["authenticated"])
        self.assertEqual(body["admin"]["provinceName"], "Gauteng")
        self.assertEqual(body["settings"]["membershipFeeCents"], 2000)
        self.assertFalse(body["setupRequired"])


class MembershipTests(BaseTestCase):
    def setUp(self):
        self.as_super()

    def test_create_member_generates_number_and_expiry(self):
        response = self.client.post("/api/members/", member_payload(self.gauteng), format="json")
        self.assertEqual(response.status_code, 201, response.data)
        member = response.data
        self.assertRegex(member["membershipNumber" if "membershipNumber" in member else "membership_number"], r"^FIGSA-\d{4}-\d{4}$")
        self.assertEqual(member["status"], "active")
        self.assertEqual(member["fee_state"], "unpaid")
        self.assertEqual(member["fee_cents"], 2000)
        expected_expiry = add_months(timezone.localdate(), 12)
        self.assertEqual(member["expiry_date"], expected_expiry.isoformat())

        # The rendered JSON contract must be camelCase for the React client.
        rendered = self.client.get(f"/api/members/{member['id']}/").json()
        self.assertEqual(rendered["membershipNumber"], member["membership_number"])
        self.assertIn("feeState", rendered)
        self.assertIn("expiryDate", rendered)

    def test_invalid_sa_id_is_rejected(self):
        payload = member_payload(self.gauteng, id_number="1234567890123")
        response = self.client.post("/api/members/", payload, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("id_number", response.data["fields"])

    def test_foreign_national_with_passport(self):
        payload = member_payload(
            self.gauteng,
            nationality="Zimbabwean",
            id_type="passport",
            id_number="ZW1234567",
        )
        response = self.client.post("/api/members/", payload, format="json")
        self.assertEqual(response.status_code, 201, response.data)

    def test_provincial_membership_is_forced_to_own_province(self):
        self.as_gauteng()
        response = self.client.post("/api/members/", member_payload(self.limpopo), format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("province", response.data["fields"])

        response = self.client.post("/api/members/", member_payload(self.gauteng), format="json")
        self.assertEqual(response.status_code, 201)

    def test_provincial_cannot_see_other_province_member(self):
        member = Member.objects.create(
            membership_number="FIGSA-2026-9001",
            first_name="Other",
            last_name="Province",
            province=self.limpopo,
            start_date=timezone.localdate(),
        )
        self.as_gauteng()
        response = self.client.get(f"/api/members/{member.id}/")
        self.assertEqual(response.status_code, 404)

    def test_membership_payment_and_receipt(self):
        created = self.client.post("/api/members/", member_payload(self.gauteng), format="json").data
        payment = self.client.post(
            "/api/payments/",
            {
                "category": "membership",
                "member": created["id"],
                "amount_cents": 2000,
                "method": "cash",
                "paid_at": timezone.localdate().isoformat(),
            },
            format="json",
        )
        self.assertEqual(payment.status_code, 201, payment.data)
        self.assertRegex(payment.data["receipt_number"], r"^RCP-\d{4}-\d{5}$")
        self.assertEqual(payment.data["province"], self.gauteng.id)

        refreshed = self.client.get(f"/api/members/{created['id']}/").data
        self.assertEqual(refreshed["fee_state"], "paid")
        self.assertEqual(refreshed["paid_cents"], 2000)

        receipt = self.client.get(f"/api/payments/{payment.data['id']}/receipt/")
        self.assertEqual(receipt.status_code, 200)
        self.assertEqual(receipt.data["organisation"]["abbreviation"], "FIGSA")
        self.assertEqual(receipt.data["payment"]["payer_name"], "Thandi Nkosi")

    def test_voiding_payment_reopens_balance(self):
        created = self.client.post("/api/members/", member_payload(self.gauteng), format="json").data
        payment = self.client.post(
            "/api/payments/",
            {"category": "membership", "member": created["id"], "amount_cents": 2000},
            format="json",
        ).data
        void = self.client.post(f"/api/payments/{payment['id']}/void/", {}, format="json")
        self.assertEqual(void.status_code, 200)
        self.assertTrue(void.data["voided"])
        again = self.client.post(f"/api/payments/{payment['id']}/void/", {}, format="json")
        self.assertEqual(again.status_code, 409)
        refreshed = self.client.get(f"/api/members/{created['id']}/").data
        self.assertEqual(refreshed["fee_state"], "unpaid")

    def test_renewal_extends_from_current_expiry(self):
        created = self.client.post("/api/members/", member_payload(self.gauteng), format="json").data
        renewed = self.client.post(f"/api/members/{created['id']}/renew/", {}, format="json")
        self.assertEqual(renewed.status_code, 200)
        first_expiry = date.fromisoformat(created["expiry_date"])
        self.assertEqual(renewed.data["start_date"], first_expiry.isoformat())
        self.assertEqual(renewed.data["expiry_date"], add_months(first_expiry, 12).isoformat())

    def test_deactivate_and_activate(self):
        created = self.client.post("/api/members/", member_payload(self.gauteng), format="json").data
        off = self.client.post(
            f"/api/members/{created['id']}/status/",
            {"deactivated": True, "reason": "Requested by member"},
            format="json",
        )
        self.assertEqual(off.data["status"], "inactive")
        self.assertEqual(off.data["deactivated_reason"], "Requested by member")
        on = self.client.post(
            f"/api/members/{created['id']}/status/", {"deactivated": False}, format="json"
        )
        self.assertEqual(on.data["status"], "active")

    def test_search_and_status_filter(self):
        self.client.post("/api/members/", member_payload(self.gauteng), format="json")
        found = self.client.get("/api/members/?q=Thandi")
        self.assertEqual(found.data["count"], 1)
        none = self.client.get("/api/members/?q=Nobody")
        self.assertEqual(none.data["count"], 0)

    def test_member_csv_export(self):
        self.client.post("/api/members/", member_payload(self.gauteng), format="json")
        response = self.client.get("/api/exports/members.csv")
        self.assertEqual(response.status_code, 200)
        self.assertIn("text/csv", response["Content-Type"])
        content = response.content.decode()
        self.assertIn("Membership number", content)
        self.assertIn("Thandi", content)


class CodeTeamPlayerTests(BaseTestCase):
    def test_super_creates_code_and_provincial_registers_it(self):
        self.as_super()
        created = self.client.post(
            "/api/codes/",
            {"name": "Jukskei", "affiliation_fee_cents": 30000, "team_fee_cents": 12000, "player_fee_cents": 2500},
            format="json",
        )
        self.assertEqual(created.status_code, 201, created.data)

        self.as_gauteng()
        forbidden = self.client.post("/api/codes/", {"name": "Ncuva"}, format="json")
        self.assertEqual(forbidden.status_code, 403)

        registration = self.client.post(
            "/api/code-registrations/",
            {"code": created.data["id"], "affiliation_fee_cents": 35000},
            format="json",
        )
        self.assertEqual(registration.status_code, 201, registration.data)
        self.assertEqual(registration.data["province"], self.gauteng.id)
        self.assertEqual(registration.data["resolved_affiliation_fee_cents"], 35000)
        self.assertEqual(registration.data["resolved_team_fee_cents"], 12000)

        duplicate = self.client.post(
            "/api/code-registrations/", {"code": created.data["id"]}, format="json"
        )
        self.assertEqual(duplicate.status_code, 400)

    def test_provincial_only_sees_registered_codes(self):
        self.as_gauteng()
        response = self.client.get("/api/codes/")
        names = [row["name"] for row in response.data]
        self.assertIn("Morabaraba", names)

        lonely = SportingCode.objects.create(name="Dibeke", slug="dibeke")
        names = [row["name"] for row in self.client.get("/api/codes/").data]
        self.assertNotIn(lonely.name, names)

        self.as_limpopo()
        names = [row["name"] for row in self.client.get("/api/codes/").data]
        self.assertNotIn("Morabaraba", names)

    def test_provincial_code_detail_only_includes_own_registrations(self):
        CodeRegistration.objects.create(code=self.code, province=self.limpopo)

        self.as_gauteng()
        row = next(r for r in self.client.get("/api/codes/").data if r["id"] == self.code.id)
        self.assertEqual([reg["province"] for reg in row["registrations"]], [self.gauteng.id])
        self.assertEqual(row["registered_province_ids"], [self.gauteng.id])

        self.as_super()
        row = next(r for r in self.client.get("/api/codes/").data if r["id"] == self.code.id)
        self.assertEqual(
            {reg["province"] for reg in row["registrations"]},
            {self.gauteng.id, self.limpopo.id},
        )
        self.assertEqual(
            set(row["registered_province_ids"]),
            {self.gauteng.id, self.limpopo.id},
        )

    def test_team_fee_snapshot_and_player_fee(self):
        self.as_gauteng()
        team = self.client.post(
            "/api/teams/",
            {"name": "Rising Stars", "code": self.code.id, "province": self.gauteng.id},
            format="json",
        )
        self.assertEqual(team.status_code, 201, team.data)
        self.assertEqual(team.data["fee_cents"], 10000)
        self.assertEqual(team.data["fee_state"], "unpaid")

        player = self.client.post(
            "/api/players/",
            {"team": team.data["id"], "first_name": "Sipho", "last_name": "Dlamini", "date_of_birth": "2000-02-02"},
            format="json",
        )
        self.assertEqual(player.status_code, 201, player.data)
        self.assertEqual(player.data["fee_cents"], 2000)

        payment = self.client.post(
            "/api/payments/",
            {"category": "player_registration", "player": player.data["id"], "amount_cents": 1000},
            format="json",
        )
        self.assertEqual(payment.status_code, 201)
        refreshed = self.client.get(f"/api/players/{player.data['id']}/").data
        self.assertEqual(refreshed["fee_state"], "partial")

    def test_fees_fall_back_to_standard_registration_prices(self):
        blank = SportingCode.objects.create(name="Blank", slug="blank")
        registration = CodeRegistration.objects.create(code=blank, province=self.gauteng)
        self.assertEqual(registration.resolved_fee("affiliation"), 1000000)
        self.assertEqual(registration.resolved_fee("team"), 100000)
        self.assertEqual(registration.resolved_fee("player"), 10000)

        self.as_gauteng()
        team = self.client.post(
            "/api/teams/",
            {"name": "Standard Team", "code": blank.id},
            format="json",
        )
        self.assertEqual(team.status_code, 201, team.data)
        self.assertEqual(team.data["fee_cents"], 100000)

        player = self.client.post(
            "/api/players/",
            {"team": team.data["id"], "first_name": "Standard", "last_name": "Player", "date_of_birth": "2000-01-01"},
            format="json",
        )
        self.assertEqual(player.status_code, 201, player.data)
        self.assertEqual(player.data["fee_cents"], 10000)

    def test_team_requires_code_registered_in_province(self):
        lonely = SportingCode.objects.create(name="Khokho", slug="khokho", team_fee_cents=5000)
        self.as_gauteng()
        response = self.client.post(
            "/api/teams/", {"name": "Team X", "code": lonely.id}, format="json"
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("code", response.data["fields"])

    def test_provincial_cannot_manage_other_province_team(self):
        team = Team.objects.create(
            name="Limpopo Team",
            code=self.code,
            province=self.limpopo,
            fee_cents=10000,
        )
        self.as_gauteng()
        self.assertEqual(self.client.get(f"/api/teams/{team.id}/").status_code, 404)
        self.assertEqual(self.client.patch(f"/api/teams/{team.id}/", {"name": "Hacked"}, format="json").status_code, 404)

    def test_team_with_payments_cannot_be_deleted(self):
        self.as_super()
        team = Team.objects.create(name="Paid Team", code=self.code, province=self.gauteng, fee_cents=10000)
        self.client.post(
            "/api/payments/",
            {"category": "team_registration", "team": team.id, "amount_cents": 10000},
            format="json",
        )
        response = self.client.delete(f"/api/teams/{team.id}/")
        self.assertEqual(response.status_code, 409)


class EventTests(BaseTestCase):
    def setUp(self):
        self.as_gauteng()

    def test_event_match_and_standings(self):
        self.as_super()
        team_a = Team.objects.create(name="Team A", code=self.code, province=self.gauteng, fee_cents=10000)
        team_b = Team.objects.create(name="Team B", code=self.code, province=self.gauteng, fee_cents=10000)

        event = self.client.post(
            "/api/events/",
            {
                "name": "Gauteng Championship",
                "code": self.code.id,
                "province": self.gauteng.id,
                "venue": "Demo Ground",
                "start_date": timezone.localdate().isoformat(),
                "end_date": (timezone.localdate() + timedelta(days=1)).isoformat(),
                "status": "open",
            },
            format="json",
        )
        self.assertEqual(event.status_code, 201, event.data)

        match = self.client.post(
            "/api/matches/",
            {
                "event": event.data["id"],
                "code": self.code.id,
                "home_team": team_a.id,
                "away_team": team_b.id,
                "home_score": 5,
                "away_score": 3,
                "status": "completed",
            },
            format="json",
        )
        self.assertEqual(match.status_code, 201, match.data)

        overview = self.client.get(f"/api/events/{event.data['id']}/overview/")
        self.assertEqual(overview.status_code, 200)
        self.assertEqual(len(overview.data["matches"]), 1)
        standings = overview.data["standings"]
        self.assertEqual(standings[0]["teamName"], "Team A")
        self.assertEqual(standings[0]["points"], 3)

    def test_match_requires_scores_when_completed(self):
        self.as_super()
        team_a = Team.objects.create(name="Team A", code=self.code, province=self.gauteng)
        team_b = Team.objects.create(name="Team B", code=self.code, province=self.gauteng)
        event = Event.objects.create(
            name="Event", code=self.code, province=self.gauteng, start_date=timezone.localdate()
        )
        response = self.client.post(
            "/api/matches/",
            {
                "event": event.id,
                "code": self.code.id,
                "home_team": team_a.id,
                "away_team": team_b.id,
                "status": "completed",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)


class LiveScoresTests(BaseTestCase):
    def setUp(self):
        self.team_a = Team.objects.create(name="Team A", code=self.code, province=self.gauteng)
        self.team_b = Team.objects.create(name="Team B", code=self.code, province=self.gauteng)
        self.event = Event.objects.create(
            name="Live Event",
            code=self.code,
            province=self.gauteng,
            start_date=timezone.localdate(),
            status=Event.Status.IN_PROGRESS,
        )
        self.match = Match.objects.create(
            event=self.event,
            code=self.code,
            home_team=self.team_a,
            away_team=self.team_b,
            home_score=2,
            away_score=1,
            played_at=timezone.localdate(),
            stage="Group A",
            clock="35'",
            status=Match.Status.LIVE,
        )

    def test_live_scoreboard_is_scoped_and_returns_clock(self):
        self.as_gauteng()
        response = self.client.get("/api/live-scores/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["counts"]["live"], 1)
        self.assertEqual(len(response.data["live"]), 1)
        live_match = response.data["live"][0]
        self.assertEqual(live_match["home_team_name"], "Team A")
        self.assertEqual(live_match["away_team_name"], "Team B")
        self.assertEqual(live_match["home_score"], 2)
        self.assertEqual(live_match["clock"], "35'")
        self.assertEqual(live_match["status"], "live")
        self.assertIsNotNone(live_match["updated_at"])

        filtered = self.client.get(f"/api/live-scores/?eventId={self.event.id}")
        self.assertEqual(len(filtered.data["live"]), 1)

        self.as_limpopo()
        response = self.client.get("/api/live-scores/")
        self.assertEqual(response.data["counts"]["live"], 0)
        self.assertEqual(len(response.data["live"]), 0)

    def test_live_match_requires_both_scores(self):
        self.as_super()
        response = self.client.post(
            "/api/matches/",
            {
                "event": self.event.id,
                "code": self.code.id,
                "home_team": self.team_a.id,
                "away_team": self.team_b.id,
                "status": "live",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("status", response.data["fields"])

    def test_live_match_can_be_updated_and_completed(self):
        self.as_super()
        update = self.client.patch(
            f"/api/matches/{self.match.id}/",
            {"home_score": 3, "away_score": 2, "clock": "62'"},
            format="json",
        )
        self.assertEqual(update.status_code, 200, update.data)
        self.assertEqual(update.data["home_score"], 3)

        completed = self.client.patch(
            f"/api/matches/{self.match.id}/",
            {"home_score": 3, "away_score": 2, "status": "completed", "clock": ""},
            format="json",
        )
        self.assertEqual(completed.status_code, 200, completed.data)
        self.assertEqual(completed.data["winner"], str(self.team_a.id))

        board = self.client.get("/api/live-scores/")
        self.assertEqual(len(board.data["live"]), 0)
        self.assertEqual(len(board.data["recent"]), 1)
        self.assertEqual(board.data["recent"][0]["home_team_name"], "Team A")


class PeriodScoringTests(BaseTestCase):
    def setUp(self):
        self.as_super()
        self.team_a = Team.objects.create(name="Team A", code=self.code, province=self.gauteng)
        self.team_b = Team.objects.create(name="Team B", code=self.code, province=self.gauteng)
        self.event = Event.objects.create(
            name="Period Event",
            code=self.code,
            province=self.gauteng,
            start_date=timezone.localdate(),
            status=Event.Status.IN_PROGRESS,
        )

    def payload(self, **overrides):
        data = {
            "event": self.event.id,
            "code": self.code.id,
            "home_team": self.team_a.id,
            "away_team": self.team_b.id,
            "played_at": timezone.localdate().isoformat(),
            "status": "completed",
        }
        data.update(overrides)
        return data

    def test_aggregate_periods_are_saved_and_returned(self):
        response = self.client.post(
            "/api/matches/",
            self.payload(
                home_score=5,
                away_score=3,
                scoring_mode="aggregate",
                period_label="Quarter",
                periods=[
                    {"label": "Q1", "home_score": 2, "away_score": 1},
                    {"label": "Q2", "home_score": 1, "away_score": 1},
                    {"label": "Q3", "home_score": 0, "away_score": 1},
                    {"label": "Q4", "home_score": 2, "away_score": 0},
                ],
            ),
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["scoring_mode"], "aggregate")
        self.assertEqual(len(response.data["periods"]), 4)
        self.assertEqual(response.data["periods"][0]["label"], "Q1")
        self.assertEqual(response.data["periods"][3]["home_score"], 2)

    def test_aggregate_period_totals_must_match(self):
        response = self.client.post(
            "/api/matches/",
            self.payload(
                home_score=9,
                away_score=3,
                periods=[
                    {"label": "Q1", "home_score": 2, "away_score": 1},
                    {"label": "Q2", "home_score": 1, "away_score": 1},
                ],
            ),
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("home_score", response.data["fields"])

    def test_aggregate_totals_are_filled_from_periods(self):
        response = self.client.post(
            "/api/matches/",
            self.payload(
                status="scheduled",
                periods=[
                    {"label": "Innings 1", "home_score": 4, "away_score": 3},
                    {"label": "Innings 2", "home_score": 2, "away_score": 2},
                ],
            ),
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["home_score"], 6)
        self.assertEqual(response.data["away_score"], 5)

    def test_sets_mode_derives_totals_from_period_winners(self):
        response = self.client.post(
            "/api/matches/",
            self.payload(
                scoring_mode="sets",
                period_label="Set",
                periods=[
                    {"label": "Set 1", "home_score": 21, "away_score": 18},
                    {"label": "Set 2", "home_score": 19, "away_score": 21},
                    {"label": "Set 3", "home_score": 21, "away_score": 15},
                ],
            ),
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["home_score"], 2)
        self.assertEqual(response.data["away_score"], 1)

    def test_sets_mode_rejects_drawn_period(self):
        response = self.client.post(
            "/api/matches/",
            self.payload(
                scoring_mode="sets",
                periods=[
                    {"label": "Set 1", "home_score": 21, "away_score": 21},
                    {"label": "Set 2", "home_score": 21, "away_score": 18},
                ],
            ),
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("periods", response.data["fields"])

    def test_updating_periods_replaces_the_previous_set(self):
        created = self.client.post(
            "/api/matches/",
            self.payload(
                scoring_mode="sets",
                home_score=2,
                away_score=0,
                periods=[
                    {"label": "Set 1", "home_score": 21, "away_score": 18},
                    {"label": "Set 2", "home_score": 21, "away_score": 15},
                ],
            ),
            format="json",
        )
        self.assertEqual(created.status_code, 201, created.data)

        updated = self.client.patch(
            f"/api/matches/{created.data['id']}/",
            {
                "home_score": 0,
                "away_score": 2,
                "periods": [
                    {"label": "Set 2", "home_score": 15, "away_score": 21},
                    {"label": "Set 3", "home_score": 12, "away_score": 21},
                ],
            },
            format="json",
        )
        self.assertEqual(updated.status_code, 200, updated.data)
        self.assertEqual(len(updated.data["periods"]), 2)
        self.assertEqual(updated.data["periods"][1]["label"], "Set 3")
        self.assertEqual(MatchPeriod.objects.filter(match_id=created.data["id"]).count(), 2)

    def test_replacing_periods_without_totals_derives_new_totals(self):
        created = self.client.post(
            "/api/matches/",
            self.payload(
                home_score=3,
                away_score=1,
                periods=[
                    {"label": "Q1", "home_score": 2, "away_score": 0},
                    {"label": "Q2", "home_score": 1, "away_score": 1},
                ],
            ),
            format="json",
        )
        self.assertEqual(created.status_code, 201, created.data)

        updated = self.client.patch(
            f"/api/matches/{created.data['id']}/",
            {
                "periods": [
                    {"label": "Q1", "home_score": 2, "away_score": 0},
                    {"label": "Q2", "home_score": 2, "away_score": 1},
                ],
            },
            format="json",
        )
        self.assertEqual(updated.status_code, 200, updated.data)
        self.assertEqual(updated.data["home_score"], 4)
        self.assertEqual(updated.data["away_score"], 1)

    def test_replacing_periods_still_rejects_an_explicit_wrong_total(self):
        created = self.client.post(
            "/api/matches/",
            self.payload(
                home_score=3,
                away_score=1,
                periods=[
                    {"label": "Q1", "home_score": 2, "away_score": 0},
                    {"label": "Q2", "home_score": 1, "away_score": 1},
                ],
            ),
            format="json",
        )
        self.assertEqual(created.status_code, 201, created.data)

        updated = self.client.patch(
            f"/api/matches/{created.data['id']}/",
            {
                "home_score": 9,
                "periods": [
                    {"label": "Q1", "home_score": 2, "away_score": 0},
                    {"label": "Q2", "home_score": 2, "away_score": 1},
                ],
            },
            format="json",
        )
        self.assertEqual(updated.status_code, 400)
        self.assertIn("home_score", updated.data["fields"])

    def test_incomplete_period_returns_a_field_error(self):
        created = self.client.post(
            "/api/matches/",
            self.payload(status="scheduled"),
            format="json",
        )
        self.assertEqual(created.status_code, 201, created.data)

        updated = self.client.patch(
            f"/api/matches/{created.data['id']}/",
            {"periods": [{"label": "Q1", "home_score": 1}]},
            format="json",
        )
        self.assertEqual(updated.status_code, 400)
        self.assertIn("periods", updated.data["fields"])


class PublicScoreboardTests(BaseTestCase):
    def setUp(self):
        self.team_a = Team.objects.create(name="Team A", code=self.code, province=self.gauteng)
        self.team_b = Team.objects.create(name="Team B", code=self.code, province=self.gauteng)
        self.private_event = Event.objects.create(
            name="Private Event",
            code=self.code,
            province=self.gauteng,
            start_date=timezone.localdate(),
            status=Event.Status.IN_PROGRESS,
        )
        self.public_event = Event.objects.create(
            name="Public Event",
            code=self.code,
            province=self.gauteng,
            start_date=timezone.localdate(),
            status=Event.Status.IN_PROGRESS,
            scores_public=True,
        )
        for event, home_score, away_score in (
            (self.private_event, 9, 1),
            (self.public_event, 2, 1),
        ):
            Match.objects.create(
                event=event,
                code=self.code,
                home_team=self.team_a,
                away_team=self.team_b,
                home_score=home_score,
                away_score=away_score,
                played_at=timezone.localdate(),
                clock="20'",
                status=Match.Status.LIVE,
            )

    def test_public_feed_is_anonymous_and_limited_to_opted_in_events(self):
        self.client.logout()
        response = self.client.get("/api/public/live-scores/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["counts"]["live"], 1)
        self.assertEqual(len(response.data["live"]), 1)
        self.assertEqual(response.data["live"][0]["home_score"], 2)
        self.assertEqual(response.data["live"][0]["event_name"], "Public Event")

    def test_public_feed_cannot_be_filtered_to_private_events(self):
        self.client.logout()
        response = self.client.get(f"/api/public/live-scores/?eventId={self.private_event.id}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data["live"]), 0)
        self.assertEqual(response.data["counts"]["completed"], 0)

    def test_public_feed_rejects_non_numeric_filters(self):
        self.client.logout()
        response = self.client.get("/api/public/live-scores/?eventId=not-a-number")
        self.assertEqual(response.status_code, 400)

        self.as_gauteng()
        response = self.client.get("/api/live-scores/?codeId=-4")
        self.assertEqual(response.status_code, 400)

    def test_authenticated_feed_still_includes_private_events(self):
        self.as_gauteng()
        response = self.client.get("/api/live-scores/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["counts"]["live"], 2)


class AdminAndSettingsTests(BaseTestCase):
    def test_super_can_manage_administrators(self):
        self.as_super()
        created = self.client.post(
            "/api/admins/",
            {
                "name": "Free State Admin",
                "email": "fs@test.local",
                "role": "provincial",
                "province": Province.objects.get(slug="free-state").id,
                "password": "ProvincialPass123",
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual(created.data["role"], "provincial")

        second_super = self.client.post(
            "/api/admins/",
            {
                "name": "Another Super",
                "email": "super2@test.local",
                "role": "super",
                "password": "AnotherPassw0rd!",
            },
            format="json",
        )
        self.assertEqual(second_super.status_code, 400)
        self.assertIn("role", second_super.data["fields"])

        self_delete = self.client.delete(f"/api/admins/{self.super_admin.id}/")
        self.assertEqual(self_delete.status_code, 409)

    def test_provincial_cannot_manage_administrators(self):
        self.as_gauteng()
        self.assertEqual(self.client.get("/api/admins/").status_code, 403)

    def test_reset_password(self):
        self.as_super()
        response = self.client.post(
            f"/api/admins/{self.gauteng_admin.id}/reset_password/",
            {"password": "BrandNewPass123"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.gauteng_admin.refresh_from_db()
        self.assertTrue(self.gauteng_admin.check_password("BrandNewPass123"))
        self.assertTrue(self.gauteng_admin.must_change_password)

    def test_settings_cannot_change_membership_fee(self):
        self.as_super()
        response = self.client.put(
            "/api/settings/",
            {"org_name": "Federation of Indigenous Games South Africa", "membership_fee_cents": 5000},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["membership_fee_cents"], 2000)
        self.assertEqual(response.json()["membershipFeeCents"], 2000)

    def test_standard_registration_fees_are_configurable(self):
        self.as_super()
        response = self.client.get("/api/settings/")
        self.assertEqual(response.data["player_registration_fee_cents"], 10000)
        self.assertEqual(response.data["team_registration_fee_cents"], 100000)
        self.assertEqual(response.data["organisation_registration_fee_cents"], 1000000)

        updated = self.client.put(
            "/api/settings/",
            {
                "player_registration_fee_cents": 12000,
                "team_registration_fee_cents": 120000,
                "organisation_registration_fee_cents": 1200000,
            },
            format="json",
        )
        self.assertEqual(updated.status_code, 200, updated.data)
        self.assertEqual(updated.json()["playerRegistrationFeeCents"], 12000)
        self.assertEqual(updated.data["team_registration_fee_cents"], 120000)
        self.assertEqual(updated.data["organisation_registration_fee_cents"], 1200000)

    def test_provincial_cannot_change_settings(self):
        self.as_gauteng()
        response = self.client.put("/api/settings/", {"org_name": "Hacked"}, format="json")
        self.assertEqual(response.status_code, 403)

    def test_audit_log_is_super_only(self):
        self.as_gauteng()
        self.assertEqual(self.client.get("/api/audit/").status_code, 403)
        self.as_super()
        self.assertEqual(self.client.get("/api/audit/").status_code, 200)


class PublicRegistrationTests(BaseTestCase):
    def payload(self, **overrides):
        data = {
            "kind": "player",
            "first_name": "Sipho",
            "last_name": "Dlamini",
            "email": "sipho@example.com",
            "phone": "0821234567",
            "province": self.gauteng.id,
            "code": self.code.id,
            "notes": "",
        }
        data.update(overrides)
        return data

    def create_profile(self, **overrides):
        response = self.client.post("/api/public/registrations/", self.payload(**overrides), format="json")
        self.assertEqual(response.status_code, 201, response.data)
        return response.data

    def test_reference_data_is_public_and_hides_inactive_codes(self):
        inactive = SportingCode.objects.create(name="Hidden Code", slug="hidden-code", active=False)
        district = District.objects.create(name="Reference District", province=self.gauteng)
        Municipality.objects.create(name="Reference Municipality", district=district)

        response = self.client.get("/api/public/reference/")

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["provinces"])
        self.assertTrue(response.data["codes"])
        self.assertNotIn(inactive.id, [code["id"] for code in response.data["codes"]])
        self.assertEqual(response.data["districts"][0]["provinceId"], self.gauteng.id)
        self.assertEqual(response.data["municipalities"][0]["districtId"], district.id)

    def test_player_registration_snapshots_standard_fee_and_starts_pending(self):
        profile = self.create_profile(code=None)

        self.assertRegex(profile["reference"], r"^FIG-\d{4}-[A-Z0-9]{6}$")
        self.assertEqual(profile["status"], "pending")
        self.assertFalse(profile["active"])
        self.assertEqual(profile["level"], "")
        self.assertEqual(profile["fee_cents"], 10000)
        self.assertEqual(profile["display_name"], "Sipho Dlamini")

    def test_team_and_organisation_registrations_use_their_own_fees(self):
        team = self.create_profile(kind="team", team_name="Soweto Stars", code=None)
        organisation = self.create_profile(
            kind="organisation", organisation_name="Gauteng Indigenous Games", code=None
        )

        self.assertEqual(team["fee_cents"], 100000)
        self.assertEqual(team["display_name"], "Soweto Stars")
        self.assertEqual(organisation["fee_cents"], 1000000)
        self.assertEqual(organisation["display_name"], "Gauteng Indigenous Games")

    def test_registration_fee_uses_code_and_provincial_overrides(self):
        national = SportingCode.objects.create(
            name="National Fee Code", slug="national-fee-code", player_fee_cents=12000
        )
        national_fee = self.create_profile(code=national.id)

        CodeRegistration.objects.create(
            code=national, province=self.gauteng, player_fee_cents=15000
        )
        override_fee = self.create_profile(code=national.id, email="override@example.com")

        plain = SportingCode.objects.create(name="Plain Code", slug="plain-code")
        standard_fee = self.create_profile(code=plain.id, email="plain@example.com")

        self.assertEqual(national_fee["fee_cents"], 12000)
        self.assertEqual(override_fee["fee_cents"], 15000)
        self.assertEqual(standard_fee["fee_cents"], 10000)

    def test_team_and_organisation_require_a_name(self):
        team = self.client.post(
            "/api/public/registrations/", self.payload(kind="team"), format="json"
        )
        organisation = self.client.post(
            "/api/public/registrations/", self.payload(kind="organisation"), format="json"
        )

        self.assertEqual(team.status_code, 400)
        self.assertIn("team_name", team.data["fields"])
        self.assertEqual(organisation.status_code, 400)
        self.assertIn("organisation_name", organisation.data["fields"])

    def test_contact_details_and_known_geography_are_required(self):
        no_contact = self.client.post(
            "/api/public/registrations/", self.payload(email="", phone=""), format="json"
        )
        wrong_district = District.objects.create(name="Wrong District", province=self.limpopo)
        mismatch = self.client.post(
            "/api/public/registrations/",
            self.payload(district=wrong_district.id),
            format="json",
        )
        inactive_code = SportingCode.objects.create(name="Inactive", slug="inactive", active=False)
        inactive = self.client.post(
            "/api/public/registrations/", self.payload(code=inactive_code.id), format="json"
        )

        self.assertEqual(no_contact.status_code, 400)
        self.assertIn("email", no_contact.data["fields"])
        self.assertEqual(mismatch.status_code, 400)
        self.assertIn("district", mismatch.data["fields"])
        self.assertEqual(inactive.status_code, 400)
        self.assertIn("code", inactive.data["fields"])

    def test_public_form_cannot_self_activate_or_set_a_level(self):
        profile = self.create_profile(status="active", level="national")

        self.assertEqual(profile["status"], "pending")
        self.assertEqual(profile["level"], "")

    def test_lookup_requires_the_reference_and_matching_contact(self):
        profile = self.create_profile()
        reference = profile["reference"]

        wrong = self.client.post(
            "/api/public/registrations/lookup/",
            {"reference": reference, "contact": "someone@example.com"},
            format="json",
        )
        by_email = self.client.post(
            "/api/public/registrations/lookup/",
            {"reference": reference.lower(), "contact": "SIPHO@EXAMPLE.COM"},
            format="json",
        )
        by_phone = self.client.post(
            "/api/public/registrations/lookup/",
            {"reference": reference, "contact": "082 123 4567"},
            format="json",
        )

        self.assertEqual(wrong.status_code, 404)
        self.assertEqual(by_email.status_code, 200)
        self.assertEqual(by_email.data["reference"], reference)
        self.assertEqual(by_phone.status_code, 200)

    def test_public_lookup_does_not_expose_personal_details(self):
        profile = self.create_profile()
        response = self.client.post(
            "/api/public/registrations/lookup/",
            {"reference": profile["reference"], "contact": "sipho@example.com"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        for field in ("email", "phone", "first_name", "last_name", "notes"):
            self.assertNotIn(field, response.data)

    def test_administrator_review_activates_and_assigns_level(self):
        profile = self.create_profile()
        registration = Registration.objects.get(reference=profile["reference"])
        self.as_gauteng()

        response = self.client.patch(
            f"/api/registrations/{registration.id}/",
            {"status": "active", "level": "provincial", "review_notes": "Verified documents."},
            format="json",
        )

        self.assertEqual(response.status_code, 200, response.data)
        registration.refresh_from_db()
        self.assertEqual(registration.status, Registration.Status.ACTIVE)
        self.assertEqual(registration.level, Registration.Level.PROVINCIAL)
        self.assertEqual(registration.reviewed_by, self.gauteng_admin)
        self.assertIsNotNone(registration.reviewed_at)

        lookup = self.client.post(
            "/api/public/registrations/lookup/",
            {"reference": profile["reference"], "contact": "sipho@example.com"},
            format="json",
        )
        self.assertTrue(lookup.data["active"])
        self.assertEqual(lookup.data["level_label"], "Provincial")
        self.assertEqual(lookup.data["status_label"], "Active")

    def test_registration_profiles_are_scoped_to_the_administrators_province(self):
        gauteng = self.create_profile()
        limpopo = self.create_profile(province=self.limpopo.id, email="limpopo@example.com")

        self.as_gauteng()
        gauteng_rows = self.client.get("/api/registrations/")
        self.as_limpopo()
        limpopo_rows = self.client.get("/api/registrations/")
        self.as_super()
        all_rows = self.client.get("/api/registrations/")

        self.assertEqual(gauteng_rows.status_code, 200)
        self.assertEqual(
            [row["reference"] for row in gauteng_rows.data["results"]], [gauteng["reference"]]
        )
        self.assertEqual(
            [row["reference"] for row in limpopo_rows.data["results"]], [limpopo["reference"]]
        )
        self.assertEqual(all_rows.data["count"], 2)

    def test_public_registration_requires_an_administrator_to_list_profiles(self):
        self.create_profile()
        response = self.client.get("/api/registrations/")
        self.assertEqual(response.status_code, 403)


class ReportingTests(BaseTestCase):
    def setUp(self):
        self.as_super()
        member = self.client.post("/api/members/", member_payload(self.gauteng), format="json").data
        self.client.post(
            "/api/payments/",
            {"category": "membership", "member": member["id"], "amount_cents": 2000},
            format="json",
        )
        self.member = Member.objects.get(pk=member["id"])
        self.team = Team.objects.create(name="Unpaid Team", code=self.code, province=self.gauteng, fee_cents=10000)

    def test_summary_scoped_for_provincial(self):
        summary = self.client.get("/api/reports/summary/")
        self.assertEqual(summary.data["members"]["total"], 1)
        self.assertEqual(summary.data["revenue"]["allCents"], 2000)
        self.assertEqual(summary.data["outstanding"]["teams"], 1)

        self.as_limpopo()
        summary = self.client.get("/api/reports/summary/")
        self.assertEqual(summary.data["members"]["total"], 0)
        self.assertEqual(summary.data["revenue"]["allCents"], 0)

    def test_revenue_report(self):
        response = self.client.get("/api/reports/revenue/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["totalCents"], 2000)
        categories = {row["category"]: row["totalCents"] for row in response.data["byCategory"]}
        self.assertEqual(categories["membership"], 2000)

    def test_outstanding_report_and_export(self):
        # The member created in setUp is fully paid, so it must not be listed.
        paid_member_id = self.member.id
        response = self.client.get("/api/reports/outstanding/")
        types = {row["type"] for row in response.data["rows"]}
        self.assertIn("team", types)
        self.assertNotIn(paid_member_id, [row["id"] for row in response.data["rows"] if row["type"] == "member"])

        unpaid_member = Member.objects.create(
            membership_number="FIGSA-2026-9002",
            first_name="Unpaid",
            last_name="Member",
            province=self.gauteng,
            start_date=timezone.localdate(),
        )
        response = self.client.get("/api/reports/outstanding/")
        member_rows = [row for row in response.data["rows"] if row["type"] == "member"]
        self.assertEqual([row["id"] for row in member_rows], [unpaid_member.id])

        csv_response = self.client.get("/api/exports/outstanding.csv")
        self.assertEqual(csv_response.status_code, 200)
        self.assertIn("Outstanding (R)", csv_response.content.decode())

    def test_membership_report(self):
        response = self.client.get("/api/reports/membership/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data["byProvince"]), 1)
        self.assertEqual(response.data["byProvince"][0]["province__name"], "Gauteng")

    def test_backup_is_super_only_and_contains_tables(self):
        self.as_gauteng()
        self.assertEqual(self.client.get("/api/backup/").status_code, 403)
        self.as_super()
        response = self.client.get("/api/backup/")
        self.assertEqual(response.status_code, 200)
        payload = json.loads(response.content)
        self.assertIn("members", payload["tables"])
        self.assertEqual(len(payload["tables"]["members"]), 1)
