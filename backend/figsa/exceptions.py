from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import status
from rest_framework.exceptions import APIException
from rest_framework.views import exception_handler as drf_exception_handler


class Conflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "That action conflicts with the current state of the record."
    default_code = "conflict"


def api_exception_handler(exc, context):
    """Return errors in a predictable shape for the React client.

    Success responses stay as normal DRF payloads; errors always include a
    human readable ``detail`` and, where relevant, a ``fields`` map.
    """
    if isinstance(exc, DjangoValidationError):
        if hasattr(exc, "message_dict"):
            fields = {key: [str(m) for m in messages] for key, messages in exc.message_dict.items()}
        else:
            fields = {"non_field_errors": [str(m) for m in exc.messages]}
        from rest_framework.response import Response

        return Response(
            {"detail": "Please correct the highlighted fields.", "fields": fields},
            status=status.HTTP_400_BAD_REQUEST,
        )

    response = drf_exception_handler(exc, context)
    if response is None:
        return None

    data = response.data
    if isinstance(data, dict) and set(data.keys()) == {"detail"}:
        response.data = {"detail": str(data["detail"])}
    elif isinstance(data, dict):
        # Serializer field errors.
        response.data = {"detail": "Please correct the highlighted fields.", "fields": data}
    elif isinstance(data, list):
        response.data = {"detail": "; ".join(str(item) for item in data)}

    return response
