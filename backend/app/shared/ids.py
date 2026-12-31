from typing import Any
from bson import ObjectId


def is_valid_object_id(val: Any) -> bool:
    """Check if value is an ObjectId or a 24-character hexadecimal string representing a valid ObjectId."""
    if isinstance(val, ObjectId):
        return True
    if isinstance(val, str) and ObjectId.is_valid(val):
        return True
    return False


def to_object_id(val: Any) -> ObjectId | Any:
    """Safely convert a string or ObjectId to ObjectId.
    
    If val is already an ObjectId, returns it.
    If val is a valid 24-hex ObjectId string, returns ObjectId(val).
    If val is None or invalid, returns original val.
    """
    if val is None:
        return None
    if isinstance(val, ObjectId):
        return val
    if isinstance(val, str) and ObjectId.is_valid(val):
        return ObjectId(val)
    return val


def to_str_id(val: Any) -> str | None:
    """Safely convert an ObjectId or any ID to string."""
    if val is None:
        return None
    return str(val)

