"""Add provisional game/activity names transcribed from the supplied reference image.

These records intentionally carry no fees and are labelled as provisional. The
spelling and official status must be confirmed by FIGSA before they are treated
as the official code list. They are ordinary sporting-code records, so an
administrator can rename, edit or deactivate them through the Sporting codes
section.
"""

from django.db import migrations
from django.utils.text import slugify

PROVISIONAL_DESCRIPTION = (
    "Provisional activity name transcribed from a supplied reference image. "
    "Confirm the spelling and official status before using this code for "
    "registrations."
)

PROVISIONAL_GAMES = [
    "Moruba",
    "Ludo",
    "FIFA 21",
    "Diketo",
    "Mr/Miss Traditional",
    "Catsin",
    "Wool",
    "Pool",
    "Bicycle",
    "Net Ball",
    "Gove-la",
    "Kgati",
    "Draft Chess",
    "Sack Jump",
    "Volley Ball",
    "FIFA",
    "Ally",
]


def seed(apps, schema_editor):
    SportingCode = apps.get_model("figsa", "SportingCode")
    for name in PROVISIONAL_GAMES:
        slug = slugify(name)
        if SportingCode.objects.filter(name=name).exists():
            continue
        if SportingCode.objects.filter(slug=slug).exists():
            slug = f"{slug}-game"
        SportingCode.objects.create(
            name=name,
            slug=slug,
            description=PROVISIONAL_DESCRIPTION,
            active=True,
        )


def unseed(apps, schema_editor):
    SportingCode = apps.get_model("figsa", "SportingCode")
    SportingCode.objects.filter(
        name__in=PROVISIONAL_GAMES,
        description=PROVISIONAL_DESCRIPTION,
        affiliation_fee_cents__isnull=True,
        team_fee_cents__isnull=True,
        player_fee_cents__isnull=True,
    ).delete()


class Migration(migrations.Migration):
    dependencies = [
        ("figsa", "0002_seed_reference_data"),
    ]

    operations = [
        migrations.RunPython(seed, unseed),
    ]
