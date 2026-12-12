"""
Django settings for the FIGSA Organisation Database and Membership App.
"""

import os
import sys
import urllib.parse
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BASE_DIR.parent

DEBUG = os.environ.get("FIGSA_DEBUG", "1") == "1"


def _split_env(name):
    return [item.strip() for item in os.environ.get(name, "").split(",") if item.strip()]


def _secret_key():
    key = os.environ.get("FIGSA_SECRET_KEY")
    if key:
        return key
    if not DEBUG:
        raise RuntimeError(
            "FIGSA_SECRET_KEY must be set when FIGSA_DEBUG=0. Generate one with: "
            'python -c "from django.core.management.utils import get_random_secret_key as k; print(k())"'
        )
    key_file = REPO_ROOT / ".secret_key"
    if key_file.exists():
        return key_file.read_text(encoding="utf-8").strip()
    from django.core.management.utils import get_random_secret_key

    key = get_random_secret_key()
    try:
        key_file.write_text(key, encoding="utf-8")
    except OSError:
        pass
    return key


SECRET_KEY = _secret_key()

# Vercel provides the deployment hostname at build and runtime. Accept it
# automatically so a first deployment works without hand-editing host names.
VERCEL_HOSTNAMES = [
    host
    for host in (
        os.environ.get("VERCEL_URL"),
        os.environ.get("VERCEL_PROJECT_PRODUCTION_URL"),
    )
    if host
]

ALLOWED_HOSTS = _split_env("FIGSA_ALLOWED_HOSTS")
if not ALLOWED_HOSTS:
    ALLOWED_HOSTS = ["*"] if DEBUG else ["localhost", "127.0.0.1", ".vercel.app"]
for host in VERCEL_HOSTNAMES:
    if host not in ALLOWED_HOSTS:
        ALLOWED_HOSTS.append(host)

CSRF_TRUSTED_ORIGINS = _split_env("FIGSA_CSRF_TRUSTED_ORIGINS")
if not CSRF_TRUSTED_ORIGINS and DEBUG:
    CSRF_TRUSTED_ORIGINS = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ]
for host in VERCEL_HOSTNAMES:
    origin = f"https://{host}"
    if origin not in CSRF_TRUSTED_ORIGINS:
        CSRF_TRUSTED_ORIGINS.append(origin)

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "figsa",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    # WhiteNoise serves Django admin and DRF static assets from the Python
    # function; without it /static/ returns 404 when DEBUG=0 on Vercel.
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

def _database_url():
    """Return the PostgreSQL connection URL from any supported variable.

    Vercel's Neon integration prefixes every variable with the project name,
    producing e.g. `FIGSA_DB_DATABASE_URL`. The conventional names are checked
    first so a hand-configured database keeps working.
    """
    explicit = (
        os.environ.get("FIGSA_DATABASE_URL")
        or os.environ.get("DATABASE_URL")
        or os.environ.get("POSTGRES_URL")
    )
    if explicit:
        return explicit

    pooled = os.environ.get("FIGSA_DB_DATABASE_URL") or os.environ.get("FIGSA_DB_POSTGRES_URL")
    if not pooled:
        host = os.environ.get("FIGSA_DB_PGHOST")
        if not host:
            return ""
        user = urllib.parse.quote(os.environ.get("FIGSA_DB_PGUSER", ""), safe="")
        password = urllib.parse.quote(os.environ.get("FIGSA_DB_PGPASSWORD", ""), safe="")
        database = os.environ.get("FIGSA_DB_PGDATABASE", "")
        port = os.environ.get("FIGSA_DB_PGPORT", "5432")
        return f"postgresql://{user}:{password}@{host}:{port}/{database}"

    # Migrations and other one-off commands run during the Vercel build use the
    # direct (unpooled) connection Neon provides for exactly this purpose.
    command = Path(sys.argv[1]).name if len(sys.argv) > 1 else ""
    unpooled = os.environ.get("FIGSA_DB_DATABASE_URL_UNPOOLED")
    if unpooled and command in {"migrate", "makemigrations", "createsuperuser", "flush", "loaddata"}:
        return unpooled
    return pooled


def _database_config():
    """Use PostgreSQL when a connection URL is provided, otherwise SQLite.

    Vercel's filesystem is ephemeral, so a hosted PostgreSQL database (Vercel
    Postgres, Neon, Supabase, etc.) is required for a persistent deployment.
    `FIGSA_DATABASE_URL`, `DATABASE_URL`, `POSTGRES_URL` and the Neon/Vercel
    prefixed `FIGSA_DB_DATABASE_URL` are all accepted.
    """
    url = _database_url()
    if url:
        parsed = urllib.parse.urlparse(url)
        if parsed.scheme.startswith("postgres"):
            query = urllib.parse.parse_qs(parsed.query)
            options = {
                "sslmode": query.get("sslmode", [os.environ.get("FIGSA_DB_SSLMODE", "require")])[0]
                or "require"
            }
            return {
                "ENGINE": "django.db.backends.postgresql",
                "NAME": parsed.path.lstrip("/"),
                "USER": urllib.parse.unquote(parsed.username or ""),
                "PASSWORD": urllib.parse.unquote(parsed.password or ""),
                "HOST": parsed.hostname or "",
                "PORT": parsed.port or "",
                "CONN_MAX_AGE": 0,
                # Neon's pooler (PgBouncer, transaction mode) does not support
                # server-side cursors.
                "DISABLE_SERVER_SIDE_CURSORS": True,
                "OPTIONS": options,
            }
    return {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": os.environ.get("FIGSA_DB_PATH", str(BASE_DIR / "db.sqlite3")),
        "OPTIONS": {"timeout": 20},
    }


DATABASES = {"default": _database_config()}

AUTH_USER_MODEL = "figsa.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 10}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-za"
TIME_ZONE = "Africa/Johannesburg"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

# Hash and compress static assets in production so WhiteNoise and the Vercel
# CDN can cache them. Development keeps the plain storage so `runserver` works
# without running `collectstatic` first.
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {
        "BACKEND": (
            "django.contrib.staticfiles.storage.StaticFilesStorage"
            if DEBUG
            else "whitenoise.storage.CompressedManifestStaticFilesStorage"
        )
    },
}

SESSION_COOKIE_AGE = 60 * 60 * 12
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_HTTPONLY = False
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_RENDERER_CLASSES": ["figsa.camel.CamelCaseJSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["figsa.camel.CamelCaseJSONParser"],
    "UNAUTHENTICATED_USER": "django.contrib.auth.models.AnonymousUser",
    "EXCEPTION_HANDLER": "figsa.exceptions.api_exception_handler",
    "DEFAULT_THROTTLE_RATES": {
        "login": "10/min",
        "public_scores": "60/min",
        "public_registration": "20/min",
        "public_reference": "60/min",
    },
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

if DEBUG:
    MAILERS = {
        "default": {
            "BACKEND": "django.core.mail.backends.console.EmailBackend",
        },
    }
else:
    MAILERS = {
        "default": {
            "BACKEND": os.environ.get(
                "FIGSA_EMAIL_BACKEND", "django.core.mail.backends.smtp.EmailBackend"
            ),
            "OPTIONS": {
                "host": os.environ.get("FIGSA_EMAIL_HOST", "localhost"),
                "port": int(os.environ.get("FIGSA_EMAIL_PORT", "25")),
                "username": os.environ.get("FIGSA_EMAIL_USER", ""),
                "password": os.environ.get("FIGSA_EMAIL_PASSWORD", ""),
                "use_tls": os.environ.get("FIGSA_EMAIL_USE_TLS", "0") == "1",
            },
        },
    }

DEFAULT_FROM_EMAIL = os.environ.get("FIGSA_DEFAULT_FROM_EMAIL", "noreply@figsa.local")

# Production security switches (enabled when FIGSA_DEBUG=0).
if not DEBUG:
    SESSION_COOKIE_SECURE = os.environ.get("FIGSA_INSECURE_COOKIES", "0") != "1"
    CSRF_COOKIE_SECURE = SESSION_COOKIE_SECURE
    SECURE_CONTENT_TYPE_NOSNIFF = True
    X_FRAME_OPTIONS = "DENY"
    if os.environ.get("FIGSA_BEHIND_TLS_PROXY", "1") == "1":
        SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
