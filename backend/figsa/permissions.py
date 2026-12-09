from rest_framework.permissions import BasePermission, SAFE_METHODS


class IsSuperAdmin(BasePermission):
    message = "Only the Super Administrator can do that."

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.is_super_admin)


class IsSuperOrReadOnly(BasePermission):
    message = "Only the Super Administrator can change this."

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        if request.method in SAFE_METHODS:
            return True
        return request.user.is_super_admin


class IsProvincialOrSuper(BasePermission):
    message = "You do not have access to that record."

    def has_object_permission(self, request, view, obj):
        user = request.user
        if user.is_super_admin:
            return True
        province_id = getattr(obj, "province_id", None)
        if province_id is None and hasattr(obj, "province"):
            province_id = getattr(obj.province, "id", None)
        return province_id is not None and province_id == user.province_id
