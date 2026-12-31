import sys
import asyncio
from pymongo import ASCENDING, DESCENDING, IndexModel

sys.path.insert(0, "backend")

from app.core.database import get_database, close_client


async def ensure_validators(db):
    """Enforce MongoDB $jsonSchema validators so all ID references are strictly BSON ObjectIDs."""
    print("Configuring MongoDB collection $jsonSchema validators...")

    validators = {
        "users": {
            "$jsonSchema": {
                "bsonType": "object",
                "required": ["email_normalized"],
                "properties": {
                    "_id": {"bsonType": "objectId"},
                    "org_id": {
                        "bsonType": ["objectId", "null"],
                        "description": "org_id must be a BSON ObjectId or null",
                    },
                    "email_normalized": {"bsonType": "string"},
                },
            }
        },
        "organizations": {
            "$jsonSchema": {
                "bsonType": "object",
                "required": ["name"],
                "properties": {
                    "_id": {"bsonType": "objectId"},
                    "owner_user_id": {
                        "bsonType": ["objectId", "null"],
                        "description": "owner_user_id must be a BSON ObjectId or null",
                    },
                    "name": {"bsonType": "string"},
                },
            }
        },
        "import_jobs": {
            "$jsonSchema": {
                "bsonType": "object",
                "properties": {
                    "_id": {"bsonType": "objectId"},
                    "org_id": {
                        "bsonType": ["objectId", "null"],
                        "description": "org_id must be a BSON ObjectId or null",
                    },
                    "created_by": {
                        "bsonType": ["objectId", "null"],
                        "description": "created_by must be a BSON ObjectId or null",
                    },
                },
            }
        },
        "import_errors": {
            "$jsonSchema": {
                "bsonType": "object",
                "properties": {
                    "_id": {"bsonType": "objectId"},
                    "org_id": {
                        "bsonType": ["objectId", "null"],
                        "description": "org_id must be a BSON ObjectId or null",
                    },
                    "import_job_id": {
                        "bsonType": ["objectId", "null"],
                        "description": "import_job_id must be a BSON ObjectId or null",
                    },
                },
            }
        },
        "sales_orders": {
            "$jsonSchema": {
                "bsonType": "object",
                "properties": {
                    "_id": {"bsonType": "objectId"},
                    "org_id": {
                        "bsonType": ["objectId", "null"],
                        "description": "org_id must be a BSON ObjectId or null",
                    },
                    "import_job_id": {
                        "bsonType": ["objectId", "null"],
                        "description": "import_job_id must be a BSON ObjectId or null",
                    },
                },
            }
        },
    }

    existing_collections = await db.list_collection_names()
    for coll_name, validator in validators.items():
        try:
            if coll_name in existing_collections:
                await db.command(
                    "collMod",
                    coll_name,
                    validator=validator,
                    validationLevel="strict",
                    validationAction="error",
                )
                print(f"  Strict validator updated for '{coll_name}'.")
            else:
                await db.create_collection(
                    coll_name,
                    validator=validator,
                    validationLevel="strict",
                    validationAction="error",
                )
                print(f"  Collection '{coll_name}' created with strict schema validator.")
        except Exception as err:
            print(f"  Notice for '{coll_name}' validator: {err}")


async def ensure_indexes(close_on_finish: bool = False):
    db = get_database()
    await ensure_validators(db)
    print("Ensuring SalesLens partial unique indexes...")

    # 1. users: unique email among non-deleted
    await db["users"].create_indexes([
        IndexModel(
            [("email_normalized", ASCENDING)],
            unique=True,
            partialFilterExpression={"is_deleted": False},
            name="uniq_email_not_deleted",
        )
    ])

    # Drop legacy global non-org-scoped unique indexes if they exist
    for coll_name, old_idx in [
        ("sales_orders", "uniq_natural_key_not_deleted"),
        ("import_jobs", "uniq_active_file_hash"),
    ]:
        try:
            await db[coll_name].drop_index(old_idx)
            print(f"  Dropped legacy global index '{old_idx}' on '{coll_name}'.")
        except Exception:
            pass

    # 2. sales_orders: unique (org_id, natural_key) among non-deleted + org-scoped query indexes
    await db["sales_orders"].create_indexes([
        IndexModel(
            [("org_id", ASCENDING), ("natural_key", ASCENDING)],
            unique=True,
            partialFilterExpression={"is_deleted": False},
            name="uniq_org_natural_key_not_deleted",
        ),
        IndexModel(
            [("org_id", ASCENDING), ("ordered_at", DESCENDING), ("_id", DESCENDING)],
            partialFilterExpression={"is_deleted": False},
            name="idx_orders_org_timeline",
        ),
        IndexModel(
            [("org_id", ASCENDING), ("order_id", ASCENDING)],
            partialFilterExpression={"is_deleted": False},
            name="idx_orders_org_order_id",
        ),
        IndexModel(
            [("org_id", ASCENDING), ("product_sku", ASCENDING)],
            partialFilterExpression={"is_deleted": False},
            name="idx_orders_org_sku",
        ),
    ])

    # 3. import_jobs: unique (org_id, active_file_hash)
    await db["import_jobs"].create_indexes([
        IndexModel(
            [("org_id", ASCENDING), ("active_file_hash", ASCENDING)],
            unique=True,
            partialFilterExpression={"active_file_hash": {"$type": "string"}},
            name="uniq_org_active_file_hash",
        ),
        IndexModel(
            [("org_id", ASCENDING), ("created_at", DESCENDING)],
            name="idx_import_org_created",
        ),
        IndexModel(
            [("status", ASCENDING), ("created_at", ASCENDING)],
            name="idx_import_queue",
        ),
    ])

    # 4. import_errors: fast row lookup
    await db["import_errors"].create_indexes([
        IndexModel(
            [("import_job_id", ASCENDING), ("row_number", ASCENDING)],
            name="idx_errors_job_row",
        )
    ])

    print("Indexes created successfully.")
    if close_on_finish:
        close_client()


if __name__ == "__main__":
    asyncio.run(ensure_indexes(close_on_finish=True))

