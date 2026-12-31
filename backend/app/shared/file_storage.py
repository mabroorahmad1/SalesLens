import os
from collections.abc import AsyncIterator
from typing import BinaryIO, Protocol
import aiofiles
import aiofiles.os
from app.core.config import settings


class FileStorage(Protocol):
    async def save(self, key: str, chunks: AsyncIterator[bytes]) -> int: ...
    def open_read(self, key: str) -> BinaryIO: ...
    async def move(self, source_key: str, target_key: str) -> None: ...
    async def exists(self, key: str) -> bool: ...


class LocalFileStorage:
    def __init__(self, base_dir: str | None = None):
        self.base_dir = base_dir or settings.upload_dir
        os.makedirs(self.base_dir, exist_ok=True)

    def _full_path(self, key: str) -> str:
        # Prevent directory traversal
        sanitized = key.lstrip("/\\")
        path = os.path.abspath(os.path.join(self.base_dir, sanitized))
        if os.path.exists(path):
            return path

        # Multi-location fallback resolver (handles project-root vs backend-root runtime directories)
        candidates = [
            os.path.abspath(os.path.join(os.getcwd(), "backend", "data", "uploads", sanitized)),
            os.path.abspath(os.path.join(os.getcwd(), "data", "uploads", sanitized)),
            os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", "data", "uploads", sanitized)),
            os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", "backend", "data", "uploads", sanitized)),
        ]
        for cand in candidates:
            if os.path.exists(cand):
                return cand

        return path

    async def save(self, key: str, chunks: AsyncIterator[bytes]) -> int:
        path = self._full_path(key)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        total_bytes = 0
        async with aiofiles.open(path, "wb") as f:
            async for chunk in chunks:
                await f.write(chunk)
                total_bytes += len(chunk)
        return total_bytes

    def open_read(self, key: str) -> BinaryIO:
        path = self._full_path(key)
        return open(path, "rb")

    async def move(self, source_key: str, target_key: str) -> None:
        src = self._full_path(source_key)
        dst = self._full_path(target_key)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        await aiofiles.os.rename(src, dst)

    async def exists(self, key: str) -> bool:
        path = self._full_path(key)
        return os.path.exists(path)


_storage: FileStorage | None = None


def get_file_storage() -> FileStorage:
    global _storage
    if _storage is None:
        _storage = LocalFileStorage()
    return _storage

