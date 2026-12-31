from typing import Any


class AppError(Exception):
    def __init__(self, code: str, message: str, status_code: int = 400, details: Any = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details


class NotFoundError(AppError):
    def __init__(self, resource: str, identifier: str):
        super().__init__(
            code="NOT_FOUND",
            message=f"{resource} '{identifier}' was not found.",
            status_code=404,
        )


class ConflictError(AppError):
    def __init__(self, message: str, code: str = "CONFLICT"):
        super().__init__(code=code, message=message, status_code=409)


class UnauthorizedError(AppError):
    def __init__(self, message: str = "Authentication required or invalid session."):
        super().__init__(code="UNAUTHORIZED", message=message, status_code=401)


class ForbiddenError(AppError):
    def __init__(self, message: str = "Insufficient permissions for this operation."):
        super().__init__(code="FORBIDDEN", message=message, status_code=403)


class PayloadTooLargeError(AppError):
    def __init__(self, message: str = "Uploaded file exceeds size limit."):
        super().__init__(code="FILE_TOO_LARGE", message=message, status_code=413)


class StructureValidationError(AppError):
    def __init__(self, code: str, message: str, details: Any = None):
        super().__init__(code=code, message=message, status_code=422, details=details)


class LeaseLostError(Exception):
    """Raised when worker detects that another worker claimed the job lease."""
    pass

