"""Safely initialize/repair the isolated one-member MongoDB 7 Codespaces replica set.

This script refuses to run unless it is pointed at the Compose service named
mongo and the development database daylaborcrew_dev. It never drops collections
or deletes the Docker volume.
"""
import os
import sys
import time
from urllib.parse import urlsplit

from pymongo import MongoClient
from pymongo.errors import AutoReconnect, OperationFailure, PyMongoError, ServerSelectionTimeoutError

uri = os.environ.get(
    "MONGO_URL",
    "mongodb://mongo:27017/daylaborcrew_dev?replicaSet=rs0",
)
parsed = urlsplit(uri)
database = (parsed.path or "").lstrip("/").split("/", 1)[0]
if parsed.scheme not in ("mongodb", "mongodb+srv") or parsed.hostname != "mongo" or parsed.port not in (None, 27017):
    print("REFUSED: MongoDB repair only accepts the isolated Compose host mongo:27017.", file=sys.stderr)
    raise SystemExit(2)
if database != "daylaborcrew_dev" or parsed.username or parsed.password:
    print("REFUSED: MongoDB repair only accepts the credential-free daylaborcrew_dev database.", file=sys.stderr)
    raise SystemExit(2)

# Connect directly to the local development mongod, bypassing replica-set
# discovery so that an RSghost / no-primary configuration can be inspected.
seed_uri = f"mongodb://{parsed.hostname}:{parsed.port or 27017}/"
seed_client = MongoClient(seed_uri, directConnection=True, serverSelectionTimeoutMS=5000, connectTimeoutMS=3000)

for _ in range(60):
    try:
        seed_client.admin.command("ping")
        break
    except (AutoReconnect, ServerSelectionTimeoutError):
        time.sleep(2)
else:
    print("MongoDB service is not accepting connections at mongo:27017.", file=sys.stderr)
    raise SystemExit(1)

try:
    options = seed_client.admin.command("getCmdLineOpts")
    # MongoDB getCmdLineOpts exposes the CLI flag as replication.replSet;
    # YAML config files may instead surface replication.replSetName. Support both.
    replication_options = options.get("parsed", {}).get("replication", {})
    configured_name = replication_options.get("replSet") or replication_options.get("replSetName")
    argv = options.get("argv", [])
    if not configured_name:
        for index, argument in enumerate(argv):
            if argument in ("--replSet", "--replSetName") and index + 1 < len(argv):
                configured_name = argv[index + 1]
                break
            if argument.startswith("--replSet=") or argument.startswith("--replSetName="):
                configured_name = argument.split("=", 1)[1]
                break
    if configured_name != "rs0":
        print(
            f"REFUSED: mongod replica-set option is {configured_name!r}, expected 'rs0'. "
            f"Parsed replication options: {replication_options!r}; argv: {argv!r}",
            file=sys.stderr,
        )
        raise SystemExit(2)

    try:
        status = seed_client.admin.command("replSetGetStatus")
        print(f"Existing replica-set configuration found: {status.get('set')}.")
    except OperationFailure as exc:
        if exc.code != 94:  # ReplicaSetNotYetInitialized
            raise
        print("Replica set is not initialized; creating the one-member development set.")
        seed_client.admin.command(
            "replSetInitiate",
            {"_id": "rs0", "members": [{"_id": 0, "host": "mongo:27017"}]},
        )

    # A single-node development replica set must advertise the Compose DNS name.
    # If a prior initialization advertised localhost/container IP, clients see
    # the server as RSghost. Repair just that one-member config without dropping data.
    try:
        config = seed_client.admin.command("replSetGetConfig")["config"]
    except OperationFailure as exc:
        if exc.code != 94:
            raise
        config = None

    if config:
        members = config.get("members", [])
        if len(members) != 1:
            print(
                f"REFUSED: expected one development replica-set member; found {len(members)}. "
                "No automatic changes were made.",
                file=sys.stderr,
            )
            raise SystemExit(2)
        current_host = members[0].get("host")
        if current_host != "mongo:27017":
            print(f"Repairing development replica-set host {current_host!r} -> 'mongo:27017'.")
            members[0]["host"] = "mongo:27017"
            config["version"] = int(config.get("version", 1)) + 1
            seed_client.admin.command("replSetReconfig", config, force=True)
        else:
            print("Replica-set member host already matches mongo:27017.")

except SystemExit:
    raise
except PyMongoError as exc:
    print(f"MongoDB initialization/repair failed: {type(exc).__name__}: {exc}", file=sys.stderr)
    raise SystemExit(1)
finally:
    seed_client.close()

replica_client = MongoClient(uri, serverSelectionTimeoutMS=5000, connectTimeoutMS=3000)
for _ in range(60):
    try:
        hello = replica_client.admin.command("hello")
        if hello.get("setName") == "rs0" and hello.get("isWritablePrimary"):
            print("PASS: MongoDB 7 replica set rs0 has a writable primary.")
            raise SystemExit(0)
        state = "primary not elected" if hello.get("setName") == "rs0" else "replica-set name not visible"
    except (AutoReconnect, ServerSelectionTimeoutError) as exc:
        state = f"waiting for primary ({type(exc).__name__})"
    time.sleep(2)

print(f"MongoDB replica set did not become writable: {state}.", file=sys.stderr)
raise SystemExit(1)
