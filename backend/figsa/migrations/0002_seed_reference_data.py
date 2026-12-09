from django.db import migrations

PROVINCES = [
    ("Eastern Cape", "eastern-cape"),
    ("Free State", "free-state"),
    ("Gauteng", "gauteng"),
    ("KwaZulu-Natal", "kwazulu-natal"),
    ("Limpopo", "limpopo"),
    ("Mpumalanga", "mpumalanga"),
    ("Northern Cape", "northern-cape"),
    ("North West", "north-west"),
    ("Western Cape", "western-cape"),
]


def seed(apps, schema_editor):
    Province = apps.get_model("figsa", "Province")
    OrganisationSettings = apps.get_model("figsa", "OrganisationSettings")
    for name, slug in PROVINCES:
        Province.objects.get_or_create(slug=slug, defaults={"name": name})
    OrganisationSettings.objects.get_or_create(
        pk=1,
        defaults={
            "org_name": "Federation of Indigenous Games South Africa",
            "abbreviation": "FIGSA",
            "membership_fee_cents": 2000,
            "membership_term_months": 12,
        },
    )


def unseed(apps, schema_editor):
    Province = apps.get_model("figsa", "Province")
    Province.objects.filter(slug__in=[slug for _, slug in PROVINCES]).delete()


class Migration(migrations.Migration):
    dependencies = [
        ("figsa", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(seed, unseed),
    ]
