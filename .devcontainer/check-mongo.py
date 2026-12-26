"""Report actionable diagnostics for the isolated Codespaces MongoDB service."""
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
    addresses = sorted(
        {item[4][0] for item in socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)}
    )
    print(f"DNS: resolved to {', '.join(addresses)}")
except OSError as exc:
    print(f"DNS FAILURE: {type(exc).__name__}: {exc}")
    print("Check whether the isolated MongoDB Compose service is running.")
    raise SystemExit(1)

try:
    client = MongoClient(uri, serverSelectionTimeoutMS=5000, connectTimeoutMS=3000)
    hello = client.admin.command("hello")
    print(f"MongoDB ping: {client.admin.command('ping').get('ok')}")
    if not hello.get("setName"):
        print("REPLICA SET FAILURE: MongoDB answered, but no replica set is configured.")
        raise SystemExit(1)
    print(f"Replica set: {hello.get('setName')}")
    print(f"Reported member: {hello.get('me', 'not reported')}")
    print(f"Reported primary: {hello.get('primary', 'not elected')}")
    if not hello.get("isWritablePrimary"):
        print("PRIMARY ELECTION FAILURE: member is reachable but not writable primary.")
        print("Run DayLaborCrew: MongoDB initialize / repair.")
        raise SystemExit(1)
    print("PASS: MongoDB replica-set primary is writable; transaction tests can connect.")
except PyMongoError as exc:
    print(f"MONGODB CONNECTION FAILURE: {type(exc).__name__}: {exc}")
    print("Run DayLaborCrew: MongoDB initialize / repair, then retry diagnostics.")
    raise SystemExit(1)
