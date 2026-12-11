"""Populate the database with clearly-labelled demo data for testing and demos.

Usage:
    python manage.py seed_demo

This command refuses to touch a database that already contains members. It is
for development and demonstrations only. All people, teams and results are
fictional. Fee amounts on demo codes are illustrative only and must be replaced
with FIGSA-approved amounts before real use.
"""

import random
from datetime import date, timedelta

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from figsa.models import (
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
    SportingCode,
    Team,
    User,
)

DEMO_PASSWORD = "FigsaDemo2026!"

FIRST_NAMES = [
    "Thandi", "Sipho", "Nomvula", "Lerato", "Kagiso", "Naledi", "Tebogo", "Zanele",
    "Mandla", "Palesa", "Kabelo", "Ayanda", "Bongani", "Refilwe", "Tumelo", "Nontobeko",
    "Johan", "Amahle", "Lwazi", "Karabo", "Naledi", "Sizwe", "Mbali", "Pieter",
    "Anele", "Rethabile", "Dineo", "Siyabonga", "Mpho", "Lindiwe",
]
LAST_NAMES = [
    "Nkosi", "Mokoena", "Botha", "Dlamini", "Ndlovu", "Mahlangu", "Khumalo", "Smit",
    "Petersen", "Molefe", "Mabena", "Zulu", "Nkomo", "Naidoo", "Tshabalala", "Van Wyk",
    "Mthembu", "Radebe", "Maseko", "Jacobs",
]
CITIES = {
    "Gauteng": ("Johannesburg", ["Soweto", "Sandton", "Randburg", "Alexandra"]),
    "KwaZulu-Natal": ("Durban", ["Umlazi", "Chatsworth", "Phoenix", "Pinetown"]),
    "Western Cape": ("Cape Town", ["Khayelitsha", "Gugulethu", "Mitchells Plain", "Bellville"]),
    "Eastern Cape": ("Mthatha", ["Ngcobo", "Butterworth", "Queenstown", "East London"]),
    "Free State": ("Bloemfontein", ["Botshabelo", "Welkom", "Sasolburg", "Bethlehem"]),
    "Limpopo": ("Polokwane", ["Tzaneen", "Thohoyandou", "Mokopane", "Lephalale"]),
    "Mpumalanga": ("Mbombela", ["Emalahleni", "Middelburg", "Secunda", "Barberton"]),
    "Northern Cape": ("Kimberley", ["Upington", "Kuruman", "De Aar", "Springbok"]),
    "North West": ("Rustenburg", ["Mahikeng", "Klerksdorp", "Potchefstroom", "Brits"]),
}


def sa_id_for(dob: date, sequence: int = 5000) -> str:
    """Build a Luhn-valid, clearly fictional SA ID number matching a DOB."""
    base = f"{dob.year % 100:02d}{dob.month:02d}{dob.day:02d}{sequence:04d}08"
    total = 0
    for index, char in enumerate(reversed(base)):
        digit = int(char)
        # With a check digit appended the parity flips, so the rightmost
        # digit of the 12-digit base is doubled.
        if index % 2 == 0:
            digit *= 2
            if digit > 9:
                digit -= 9
        total += digit
    check = (10 - (total % 10)) % 10
    return f"{base}{check}"


class Command(BaseCommand):
    help = "Create demo administrators, members, codes, teams, events and payments."

    def add_arguments(self, parser):
        parser.add_argument(
            "--force",
            action="store_true",
            help="Add demo data even when members already exist (may duplicate records).",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        random.seed(2026)
        if Member.objects.exists() and not options["force"]:
            self.stdout.write(self.style.WARNING("Members already exist — demo seeding skipped."))
            return

        settings_row = OrganisationSettings.load()
        settings_row.org_name = "Federation of Indigenous Games South Africa"
        settings_row.abbreviation = "FIGSA"
        settings_row.support_email = "info@figsa.example"
        settings_row.support_phone = "000 000 0000"
        settings_row.player_registration_fee_cents = 10000
        settings_row.team_registration_fee_cents = 100000
        settings_row.organisation_registration_fee_cents = 1000000
        settings_row.save()

        provinces = {p.name: p for p in Province.objects.all()}

        # --- Administrators -------------------------------------------------
        super_admin, created = User.objects.get_or_create(
            email="super@figsa.local",
            defaults={
                "name": "FIGSA Super Administrator",
                "role": User.Role.SUPER,
                "is_staff": True,
                "is_superuser": True,
            },
        )
        if created:
            super_admin.set_password(DEMO_PASSWORD)
            super_admin.save()
        for province in provinces.values():
            email = f"{province.slug}@figsa.local"
            admin, was_created = User.objects.get_or_create(
                email=email,
                defaults={"name": f"{province.name} Administrator", "role": User.Role.PROVINCIAL, "province": province},
            )
            if was_created:
                admin.set_password(DEMO_PASSWORD)
                admin.save()

        # --- Geography (demo subset of real district/metro names) -----------
        geography = {
            "Gauteng": [
                ("City of Johannesburg", ["Soweto", "Sandton", "Randburg"]),
                ("City of Tshwane", ["Mamelodi", "Centurion", "Pretoria West"]),
                ("Ekurhuleni", ["Daveyton", "Katlehong", "Tembisa"]),
            ],
            "KwaZulu-Natal": [
                ("eThekwini", ["Umlazi", "Chatsworth", "Phoenix"]),
                ("uMgungundlovu", ["Msunduzi", "uMshwathi", "Mkhambathini"]),
            ],
            "Western Cape": [
                ("City of Cape Town", ["Khayelitsha", "Gugulethu", "Mitchells Plain"]),
                ("Cape Winelands", ["Stellenbosch", "Paarl", "Worcester"]),
            ],
            "Eastern Cape": [
                ("OR Tambo", ["Mthatha", "Ngcobo", "Butterworth"]),
                ("Buffalo City", ["East London", "King William's Town", "Mdantsane"]),
            ],
        }
        for province_name, districts in geography.items():
            province = provinces[province_name]
            for district_name, municipalities in districts:
                district, _ = District.objects.get_or_create(province=province, name=district_name)
                for municipality_name in municipalities:
                    Municipality.objects.get_or_create(district=district, name=municipality_name)

        # --- Sporting codes ------------------------------------------------
        demo_codes = [
            ("Morabaraba", "Board game played with cowrie shells or stones.", 1000000, 100000, 10000),
            ("Jukskei", "Traditional team game involving throwing a peg at a stick.", 1000000, 100000, 10000),
            ("Khokho", "Traditional running and catching game.", 1000000, 100000, 10000),
            ("Intonga", "Traditional stick fighting.", 1000000, 100000, 10000),
            ("Dibeke", "Traditional ball game played by teams.", 1000000, 100000, 10000),
            ("Ncuva", "Traditional board game played with stones and holes.", 1000000, 100000, 10000),
        ]
        codes = {}
        for name, description, affiliation, team_fee, player_fee in demo_codes:
            code, _ = SportingCode.objects.get_or_create(
                name=name,
                defaults={
                    "slug": name.lower().replace(" ", "-"),
                    "description": (
                        f"{description} Demo record — the standard registration fees apply "
                        "and can be overridden per province."
                    ),
                    "affiliation_fee_cents": affiliation,
                    "team_fee_cents": team_fee,
                    "player_fee_cents": player_fee,
                },
            )
            codes[name] = code

        for province in provinces.values():
            for name in ("Morabaraba", "Jukskei"):
                CodeRegistration.objects.get_or_create(
                    code=codes[name],
                    province=province,
                    defaults={
                        "affiliation_fee_cents": 1000000,
                        "team_fee_cents": 100000,
                        "player_fee_cents": 10000,
                    },
                )

        # --- Members -------------------------------------------------------
        today = timezone.localdate()
        members = []
        for index in range(1, 37):
            province_name = random.choice(list(provinces.keys()))
            province = provinces[province_name]
            city, suburbs = CITIES[province_name]
            district = District.objects.filter(province=province).order_by("id").first()
            municipality = Municipality.objects.filter(district=district).order_by("id").first() if district else None
            first = FIRST_NAMES[index % len(FIRST_NAMES)]
            last = LAST_NAMES[(index * 3) % len(LAST_NAMES)]
            dob = date(1970 + (index % 30), (index % 12) + 1, (index % 27) + 1)
            start = today - timedelta(days=random.randint(10, 700))
            seq = DocumentSequence.next_value("MEM")
            member = Member.objects.create(
                membership_number=f"FIGSA-{today.year}-{seq:04d}",
                first_name=first,
                last_name=last,
                id_type=Member.IdType.SA_ID,
                id_number=sa_id_for(dob, sequence=1000 + index),
                date_of_birth=dob,
                gender=random.choice([Member.Gender.FEMALE, Member.Gender.MALE]),
                nationality="South African",
                phone=f"071{random.randint(1000000, 9999999)}",
                email=f"{first.lower()}.{last.lower().replace(' ', '')}{index}@example.com",
                address_line1=f"{random.randint(1, 250)} Demo Street",
                suburb=random.choice(suburbs),
                city=city,
                province=province,
                district=district,
                municipality=municipality,
                start_date=start,
                created_by=super_admin,
            )
            members.append(member)

        # One foreign national member to exercise passport handling.
        province = provinces["Gauteng"]
        foreign_dob = date(1994, 7, 14)
        seq = DocumentSequence.next_value("MEM")
        foreign = Member.objects.create(
            membership_number=f"FIGSA-{today.year}-{seq:04d}",
            first_name="Grace",
            last_name="Mwangi",
            id_type=Member.IdType.PASSPORT,
            id_number="KE4821093",
            date_of_birth=foreign_dob,
            gender=Member.Gender.FEMALE,
            nationality="Kenyan",
            phone="0721234567",
            email="grace.mwangi@example.com",
            address_line1="12 Demo Avenue",
            suburb="Braamfontein",
            city="Johannesburg",
            province=province,
            start_date=today - timedelta(days=120),
            created_by=super_admin,
        )
        members.append(foreign)

        # --- Teams and players --------------------------------------------
        team_names = ["Rising Stars", "Golden Eagles", "Ubuntu Warriors", "Future Legends", "Kasi Kings", "Amandla"]
        teams = []
        for index, member in enumerate(members[:18]):
            code = codes["Morabaraba"] if index % 2 == 0 else codes["Jukskei"]
            name = f"{team_names[index % len(team_names)]} {member.province.name.split()[0]}"
            team, _ = Team.objects.get_or_create(
                code=code,
                province=member.province,
                name=name,
                defaults={
                    "district": member.district,
                    "municipality": member.municipality,
                    "contact_name": member.full_name,
                    "contact_phone": member.phone,
                    "fee_cents": 100000,
                    "registered_at": today - timedelta(days=random.randint(5, 300)),
                    "created_by": super_admin,
                },
            )
            teams.append(team)

        for team in teams:
            for index in range(random.randint(4, 8)):
                first = random.choice(FIRST_NAMES)
                last = random.choice(LAST_NAMES)
                dob = date(1995 + (index % 12), (index % 12) + 1, (index % 27) + 1)
                Player.objects.create(
                    team=team,
                    first_name=first,
                    last_name=last,
                    gender=random.choice([Member.Gender.FEMALE, Member.Gender.MALE]),
                    date_of_birth=dob,
                    id_number=sa_id_for(dob, sequence=2000 + index),
                    phone=f"072{random.randint(1000000, 9999999)}",
                    fee_cents=10000,
                    registered_at=team.registered_at,
                )

        # --- Events and results -------------------------------------------
        events = []
        for index, (name, offset) in enumerate(
            [
                ("National Indigenous Games Festival", -90),
                ("Gauteng Provincial Tournament", 20),
                ("KwaZulu-Natal Jukskei Challenge", 45),
                ("Western Cape Morabaraba League", -30),
            ]
        ):
            province = None if index == 0 else list(provinces.values())[index % 9]
            event = Event.objects.create(
                name=name,
                code=None if index == 0 else codes["Morabaraba"],
                province=province,
                venue="Demo Sports Ground, " + (province.name if province else "National"),
                start_date=today + timedelta(days=offset),
                end_date=today + timedelta(days=offset + 2),
                status=Event.Status.COMPLETED if offset < 0 else Event.Status.OPEN,
                description="Demo event created for testing. Not an official FIGSA calendar entry.",
                created_by=super_admin,
            )
            events.append(event)

        # A clearly-labelled live fixture so the live scoreboard can be tried
        # immediately in demo mode.
        live_teams = [team for team in teams if team.code_id == codes["Morabaraba"].id][:2]
        live_province = live_teams[0].province if len(live_teams) == 2 else provinces["Gauteng"]
        live_event = Event.objects.create(
            name="Live Scoreboard Demo",
            code=codes["Morabaraba"],
            province=live_province,
            venue=f"Demo Sports Ground, {live_province.name}",
            start_date=today,
            end_date=today,
            status=Event.Status.IN_PROGRESS,
            description="Demo live fixture created for testing. Not an official FIGSA event.",
            scores_public=True,
            created_by=super_admin,
        )
        events.append(live_event)
        if len(live_teams) == 2:
            live_match = Match.objects.create(
                event=live_event,
                code=codes["Morabaraba"],
                home_team=live_teams[0],
                away_team=live_teams[1],
                home_score=4,
                away_score=3,
                played_at=today,
                stage="Live demonstration",
                scoring_mode=Match.ScoringMode.AGGREGATE,
                period_label="Period",
                clock="35'",
                status=Match.Status.LIVE,
            )
            for order, (label, home, away) in enumerate(
                [("Period 1", 1, 0), ("Period 2", 1, 1), ("Period 3", 2, 2)]
            ):
                MatchPeriod.objects.create(
                    match=live_match,
                    label=label,
                    home_score=home,
                    away_score=away,
                    order=order,
                )

        # A completed fixture demonstrating sets scoring (best of three).
        set_teams = [team for team in teams if team.code_id == codes["Morabaraba"].id][2:4]
        if len(set_teams) == 2:
            sets_match = Match.objects.create(
                event=live_event,
                code=codes["Morabaraba"],
                home_team=set_teams[0],
                away_team=set_teams[1],
                home_score=2,
                away_score=1,
                played_at=today,
                stage="Sets demonstration",
                scoring_mode=Match.ScoringMode.SETS,
                period_label="Set",
                status=Match.Status.COMPLETED,
            )
            for order, (label, home, away) in enumerate(
                [("Set 1", 21, 18), ("Set 2", 19, 21), ("Set 3", 21, 15)]
            ):
                MatchPeriod.objects.create(
                    match=sets_match,
                    label=label,
                    home_score=home,
                    away_score=away,
                    order=order,
                )

        completed = events[0]
        for index in range(0, min(6, len(teams) - 1), 2):
            home, away = teams[index], teams[index + 1]
            Match.objects.create(
                event=completed,
                code=home.code,
                home_team=home,
                away_team=away,
                home_score=random.randint(3, 12),
                away_score=random.randint(0, 10),
                played_at=completed.start_date,
                stage="Round robin",
                status=Match.Status.COMPLETED,
            )

        # --- Payments ------------------------------------------------------
        def receipt():
            seq = DocumentSequence.next_value("RCP")
            return f"RCP-{today.year}-{seq:05d}"

        for member in members[:20]:
            Payment.objects.create(
                receipt_number=receipt(),
                category=Payment.Category.MEMBERSHIP,
                member=member,
                province=member.province,
                amount_cents=2000,
                method=Payment.Method.CASH,
                paid_at=member.start_date + timedelta(days=2),
                reference="Membership fee",
                recorded_by=super_admin,
            )
        for team in teams[:8]:
            Payment.objects.create(
                receipt_number=receipt(),
                category=Payment.Category.TEAM_REGISTRATION,
                team=team,
                province=team.province,
                amount_cents=15000,
                method=Payment.Method.EFT,
                paid_at=team.registered_at + timedelta(days=1),
                reference="Team registration",
                recorded_by=super_admin,
            )
        for player in Player.objects.all()[:16]:
            amount = 3000 if player.id % 3 else 1500
            Payment.objects.create(
                receipt_number=receipt(),
                category=Payment.Category.PLAYER_REGISTRATION,
                player=player,
                province=player.team.province,
                amount_cents=amount,
                method=Payment.Method.MOBILE,
                paid_at=player.registered_at + timedelta(days=1),
                reference="Player registration",
                recorded_by=super_admin,
            )

        AuditLog.objects.create(
            user=super_admin,
            user_name=super_admin.name,
            action="seed",
            entity="system",
            detail="Demo data loaded (fictional records).",
        )

        self.stdout.write(self.style.SUCCESS("Demo data created."))
        self.stdout.write("")
        self.stdout.write("  Super Administrator:      super@figsa.local")
        self.stdout.write("  Provincial Administrators: <province-slug>@figsa.local")
        self.stdout.write("                            e.g. gauteng@figsa.local")
        self.stdout.write(f"  Password (all accounts):  {DEMO_PASSWORD}")
        self.stdout.write("")
        self.stdout.write(self.style.WARNING("Demo data is fictional. Do not use it as official FIGSA records."))
