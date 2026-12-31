from collections.abc import AsyncGenerator, Callable
from typing import Any
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase, AsyncIOMotorClientSession
from pymongo.errors import PyMongoError
from app.core.config import settings

_client: AsyncIOMotorClient | None = None


def get_client() -> AsyncIOMotorClient:
    global _client
    if _client is None:
        _client = AsyncIOMotorClient(settings.mongo_uri, tz_aware=True)
    return _client


def get_database() -> AsyncIOMotorDatabase:
    client = get_client()
    return client[settings.mongo_db]


def close_client() -> None:
    global _client
    if _client is not None:
        _client.close()
        _client = None


async def run_transaction(
    callback: Callable[[AsyncIOMotorClientSession], Any],
    max_retries: int = 3,
) -> Any:
    """Execute a callback within a MongoDB transaction session with retry on transient failure."""
    client = get_client()
    async with await client.start_session() as session:
        for attempt in range(max_retries):
            try:
                async with session.start_transaction():
                    result = await callback(session)
                    return result
            except PyMongoError as err:
                if attempt == max_retries - 1:
                    raise err

