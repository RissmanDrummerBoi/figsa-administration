"""CamelCase JSON rendering/parsing.

The React client works with camelCase keys; Django models and serializers use
snake_case. Converting at the HTTP boundary keeps both sides idiomatic.
"""

import re

from rest_framework.parsers import JSONParser
from rest_framework.renderers import JSONRenderer


def camelize(value):
    if isinstance(value, dict):
        return {camelize_key(key): camelize(item) for key, item in value.items()}
    if isinstance(value, list):
        return [camelize(item) for item in value]
    return value


def camelize_key(key):
    if not isinstance(key, str):
        return key
    parts = [part for part in key.split("_") if part]
    if not parts:
        return key
    first, *rest = parts
    return first + "".join(part[:1].upper() + part[1:] for part in rest)


def underscore(value):
    if isinstance(value, dict):
        return {underscore_key(key): underscore(item) for key, item in value.items()}
    if isinstance(value, list):
        return [underscore(item) for item in value]
    return value


def underscore_key(key):
    if not isinstance(key, str):
        return key
    key = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1_\2", key)
    key = re.sub(r"([a-z\d])([A-Z])", r"\1_\2", key)
    return key.lower()


class CamelCaseJSONRenderer(JSONRenderer):
    def render(self, data, accepted_media_type=None, renderer_context=None):
        return super().render(camelize(data), accepted_media_type, renderer_context)


class CamelCaseJSONParser(JSONParser):
    def parse(self, stream, media_type=None, parser_context=None):
        return underscore(super().parse(stream, media_type, parser_context))
