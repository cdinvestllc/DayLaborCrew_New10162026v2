"""Report safe, actionable diagnostics for the Codespaces MongoDB service."""
import os
import socket
import sys
from urllib.parse import urlsplit

from pymongo import MongoClient
from pymongo.errors import PyMongoError

uri = os.environ.get(
    "MONGO_URL",
    "mongodb://mongo:27017/daylaborcrew_dev?replicaSet=rs0",
)
parsed = urlsplit(uri)
host = parsed.hostname or "mongo"
port = parsed.port or 27017
print(f"MongoDB target: {host}:{port} (credentials and query parameters hidden)")

try:
    addresses = sorted({item[4][0] for item in socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)})
    print(f"DNS: resolved to {', '.join(addresses)}")
except OSError as exc:
    print(f"DNS FAILURE: {type(exc).__name__}: {exc}")
    print("Check whether the MongoDB Compose service is running and attached to the Codespace network.")
    raise SystemExit(1)

try:
    client = MongoClient(uri, serverSelectionTimeoutMS=5000, connectTimeoutMS=3000)
    ping = client.admin.command("ping")
    print(f"MongoDB ping: {ping.get('ok')}")
    hello = client.admin.command("hello")
    if not hello.get("setName"):
        print("REPLICA SET FAILURE: MongoDB answered, but no replica set is configured.")
        raise SystemExit(1)
    print(f"Replica set: {hello.get('setName')}")
    if not hello.get("isWritablePrimary"):
        print("PRIMARY ELECTION FAILURE: replica set exists, but this node is not writable primary.")
        raise SystemExit(1)
    print("MongoDB 7 replica-set primary is writable; transaction tests can connect.")
except PyMongoError as exc:
    print(f"MONGODB CONNECTION FAILURE: {type(exc).__name__}: {exc}")
    print("Likely causes: MongoDB service stopped/unhealthy, replica-set initialization failed, or no primary elected.")
    print("The next check should inspect the Codespace container startup and MongoDB service logs.")
    raise SystemExit(1)
