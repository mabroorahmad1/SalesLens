import sys
sys.path.insert(0, "backend")

import argparse
import asyncio
import os
from datetime import datetime, timezone
from getpass import getpass
from app.core.config import settings
from app.core.database import close_client, get_database
from app.core.security import hash_password
from app.shared.ids import to_object_id


async def create_admin():
    parser = argparse.ArgumentParser(description="Create or bootstrap an Organization Owner account in MongoDB.")
    parser.add_argument("--email", help="Admin email address", default=os.getenv("ADMIN_EMAIL"))
    parser.add_argument("--password", help="Admin password", default=os.getenv("ADMIN_PASSWORD"))
    parser.add_argument("--name", help="Admin display name", default=os.getenv("ADMIN_NAME", "Administrator"))
    parser.add_argument("--org", help="Organization name", default=os.getenv("ORG_NAME", "SalesLens Organization"))

    args = parser.parse_args()

    email = args.email
    if not email:
        if sys.stdin.isatty():
            email = input("Enter admin email address: ").strip()
        else:
            print("Error: --email or ADMIN_EMAIL environment variable is required.")
            sys.exit(1)

    password = args.password
    if not password:
        if sys.stdin.isatty():
            password = getpass("Enter admin password (min 8 chars): ").strip()
        else:
            print("Error: --password or ADMIN_PASSWORD environment variable is required.")
            sys.exit(1)

    if len(password) < 8:
        print("Error: Password must be at least 8 characters.")
        sys.exit(1)

    admin_email = email.strip().lower()
    org_name = args.org.strip()
    display_name = args.name.strip()

    db = get_database()
    users_coll = db["users"]
    orgs_coll = db["organizations"]

    now_utc = datetime.now(timezone.utc)

    # 1. Ensure organization
    org = await orgs_coll.find_one({"is_deleted": False})
    if not org:
        org_doc = {
            "name": org_name,
            "is_deleted": False,
            "deleted_at": None,
            "created_at": now_utc,
            "updated_at": now_utc,
        }
        res = await orgs_coll.insert_one(org_doc)
        org_oid = to_object_id(res.inserted_id)
        print(f"Organization '{org_name}' created with ID: {org_oid}")
    else:
        org_oid = to_object_id(org["_id"])

    existing = await users_coll.find_one({"email_normalized": admin_email, "is_deleted": False})

    if existing:
        owner_uid = to_object_id(existing["_id"])
        await users_coll.update_one(
            {"_id": owner_uid},
            {
                "$set": {
                    "password_hash": hash_password(password),
                    "org_id": org_oid,
                    "role": "owner",
                    "is_owner": True,
                    "is_active": True,
                    "updated_at": now_utc,
                }
            },
        )
        print(f"User account '{admin_email}' password reset and confirmed as Organization Owner.")
    else:
        admin_doc = {
            "email_normalized": admin_email,
            "password_hash": hash_password(password),
            "display_name": display_name,
            "role": "owner",
            "is_owner": True,
            "org_id": org_oid,
            "is_active": True,
            "is_deleted": False,
            "deleted_at": None,
            "created_at": now_utc,
            "updated_at": now_utc,
        }
        user_res = await users_coll.insert_one(admin_doc)
        owner_uid = to_object_id(user_res.inserted_id)
        print(f"Admin user '{admin_email}' created successfully as Organization Owner.")

    # 3. Associate owner_user_id as BSON ObjectId in organizations collection
    await orgs_coll.update_one(
        {"_id": org_oid},
        {"$set": {"owner_user_id": owner_uid, "updated_at": now_utc}},
    )

    close_client()


if __name__ == "__main__":
    asyncio.run(create_admin())
