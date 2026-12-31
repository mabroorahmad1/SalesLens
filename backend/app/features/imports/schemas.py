from pydantic import BaseModel, Field


class ImportJobOut(BaseModel):
    id: str
    original_filename: str
    status: str
    phase: str
    total_rows: int
    rows_read: int
    rows_imported: int
    rows_duplicate: int
    rows_failed: int
    percentage: int
    duration_seconds: float | None = None
    rows_per_second: float | None = None
    failure_code: str | None = None
    failure_message: str | None = None
    warnings: list[str] = Field(default_factory=list)
    created_at: str
    finished_at: str | None = None


class ImportErrorOut(BaseModel):
    row_number: int
    column: str
    code: str
    message: str
    raw_row: str


class UploadResponse(BaseModel):
    job_id: str
    filename: str
    status: str
    is_duplicate: bool = False
    message: str

