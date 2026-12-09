"""Serve the built React single-page app from Django.

In development the React app runs on Vite (port 5173) and proxies /api to
Django. In production (or whenever a build exists) Django serves the compiled
assets so the whole app runs from a single process.
"""

from pathlib import Path

from django.conf import settings
from django.http import FileResponse, Http404, HttpResponse

DIST = Path(settings.BASE_DIR).parent / "frontend" / "dist"

MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
    ".webmanifest": "application/manifest+json",
    ".txt": "text/plain; charset=utf-8",
}


def _index():
    index = DIST / "index.html"
    if not index.exists():
        return HttpResponse(
            "<html><body style='font-family:sans-serif;padding:40px;max-width:720px;margin:auto'>"
            "<h1>FIGSA app</h1>"
            "<p>The frontend has not been built yet.</p>"
            "<p>Run <code>npm install</code> and <code>npm run build</code> inside the "
            "<code>frontend</code> folder, or start the Vite dev server with "
            "<code>npm run dev</code>.</p>"
            "</body></html>",
            content_type="text/html",
            status=200,
        )
    return FileResponse(open(index, "rb"), content_type="text/html; charset=utf-8")


def index(request):
    return _index()


def asset_or_index(request, path):
    """Serve a real asset when it exists, otherwise fall back to index.html."""
    candidate = (DIST / path).resolve()
    try:
        candidate.relative_to(DIST.resolve())
    except ValueError:
        raise Http404("Not found")
    if candidate.is_file():
        content_type = MIME_TYPES.get(candidate.suffix.lower(), "application/octet-stream")
        return FileResponse(open(candidate, "rb"), content_type=content_type)
    return _index()
