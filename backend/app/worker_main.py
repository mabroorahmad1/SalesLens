import asyncio
import logging
from app.features.imports.worker import ImportWorker

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("worker")


async def main():
    logger.info("Starting SalesLens Import Worker...")
    worker = ImportWorker()
    await worker.run()


if __name__ == "__main__":
    asyncio.run(main())

