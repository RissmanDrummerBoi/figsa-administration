from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("figsa", "0003_provisional_games"),
    ]

    operations = [
        migrations.AddField(
            model_name="match",
            name="clock",
            field=models.CharField(
                blank=True,
                default="",
                help_text="Optional live clock or period, for example 35' or Set 2.",
                max_length=24,
            ),
        ),
        migrations.AddField(
            model_name="match",
            name="updated_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AlterField(
            model_name="match",
            name="status",
            field=models.CharField(
                choices=[
                    ("scheduled", "Scheduled"),
                    ("live", "Live"),
                    ("completed", "Completed"),
                    ("cancelled", "Cancelled"),
                ],
                default="scheduled",
                max_length=20,
            ),
        ),
    ]
