#!/usr/bin/env python3
"""Optional stdin adapter for an explicitly configured Chat Completions endpoint."""
from http.client import HTTPConnection, HTTPSConnection, HTTPException
import json
import os
import sys
from urllib.parse import urlsplit


def request(model, prompt):
    url = urlsplit(os.environ.get("EVAL_API_URL", ""))
    if not url.hostname or url.username or url.password or url.query or url.fragment:
        raise ValueError("set EVAL_API_URL to a full endpoint URL without credentials or query")
    if url.scheme == "https":
        connection = HTTPSConnection
    elif url.scheme == "http" and url.hostname in ("localhost", "127.0.0.1", "::1"):
        connection = HTTPConnection
    else:
        raise ValueError("use HTTPS or a loopback endpoint")
    headers = {"Content-Type": "application/json"}
    if key := os.environ.get("EVAL_API_KEY"):
        headers["Authorization"] = "Bearer " + key
    body = json.dumps({"model": model, "messages": [{"role": "user", "content": prompt}],
                       "stream": False})
    client = connection(url.hostname, url.port, timeout=480)
    try:
        client.request("POST", url.path, body=body, headers=headers)
        response = client.getresponse()
        if response.status != 200:
            sys.exit(f"HTTP {response.status}")
        data = json.load(response)
    finally:
        client.close()
    reply = data["choices"][0]
    if reply["finish_reason"] not in ("end_turn", "stop"):
        sys.exit("incomplete reply")
    return {"model": data["model"], "text": reply["message"]["content"],
            "usage": {k: v for k, v in data.get("usage", {}).items() if type(v) is int}}


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("provide a model ID")
    try:
        print(json.dumps(request(sys.argv[1], sys.stdin.read()), ensure_ascii=False))
    except (KeyError, ValueError, IndexError, TypeError, OSError, HTTPException) as exc:
        sys.exit(f"adapter failed ({type(exc).__name__}), check endpoint and response format")
