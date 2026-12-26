"""Initialize the isolated MongoDB 7 development replica set."""
import os
import sys
import time

from pymongo import MongoClient
from pymongo.errors import AutoReconnect, OperationFailure, ServerSelectionTimeoutError

uri = os.environ.get(
    "MONGO_URL",
    "mongodb://mongo:27017/daylaborcrew_dev?replicaSet=rs0",
)
seed_uri = uri.split("?", 1)[0]
seed_client = MongoClient(seed_uri, serverSelectionTimeoutMS=3000)

for _ in range(60):
    try:
        seed_client.admin.command("ping")
        break
    except (AutoReconnect, ServerSelectionTimeoutError):
        time.sleep(2)
else:
    print("MongoDB did not become available.", file=sys.stderr)
    raise SystemExit(1)

try:
    seed_client.admin.command("replSetGetStatus")
except OperationFailure as exc:
    if exc.code == 94:  # ReplicaSetNotYetInitialized
        try:
            seed_client.admin.command(
                "replSetInitiate",
                {"_id": "rs0", "members": [{"_id": 0, "host": "mongo:27017"}]},
            )
        except OperationFailure as initiate_error:
            if initiate_error.code != 23:  # AlreadyInitialized
                raise
    else:
        raise

replica_client = MongoClient(uri, serverSelectionTimeoutMS=3000)
for _ in range(60):
    try:
        hello = replica_client.admin.command("hello")
        if hello.get("isWritablePrimary"):
            print("MongoDB 7 replica set rs0 is ready for transactions.")
            raise SystemExit(0)
    except (AutoReconnect, ServerSelectionTimeoutError):
        pass
    time.sleep(2)

print("MongoDB replica set did not elect a primary.", file=sys.stderr)
raise SystemExit(1)
