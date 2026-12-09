from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path

from . import spa


def health(request):
    return JsonResponse({"status": "ok", "app": "figsa"})


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health/", health, name="health"),
    path("api/", include("figsa.urls")),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

urlpatterns += [
    path("", spa.index, name="spa-index"),
    path("<path:path>", spa.asset_or_index, name="spa-asset"),
]
