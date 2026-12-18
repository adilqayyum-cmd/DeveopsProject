#!/usr/bin/env python3
"""Reverse proxy that exposes ONLY the Jenkins GitHub webhook endpoint.

Why: GitHub needs a public URL to deliver webhooks, but Jenkins itself must not
be reachable from the internet. This proxy listens on localhost and forwards
only POST /github-webhook/ requests whose X-Hub-Signature-256 HMAC matches the
shared secret. Every other path and method returns 404.

Usage:
    GITHUB_WEBHOOK_SECRET=... python jenkins/webhook-proxy.py
    python jenkins/webhook-proxy.py --port 8081 --secret-file path/to/secret

Then expose this port with a tunnel, e.g.:
    cloudflared tunnel --url http://localhost:8081
and set the GitHub webhook URL to https://<tunnel-host>/github-webhook/
"""

import argparse
import hashlib
import hmac
import os
import sys
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

WEBHOOK_PATH = "/github-webhook/"
MAX_BODY_BYTES = 25 * 1024 * 1024  # GitHub caps payloads at 25 MB
FORWARD_HEADERS = (
    "Content-Type",
    "User-Agent",
    "X-GitHub-Event",
    "X-GitHub-Delivery",
    "X-GitHub-Hook-ID",
    "X-GitHub-Hook-Installation-Target-ID",
    "X-GitHub-Hook-Installation-Target-Type",
    "X-Hub-Signature-256",
)


def log(message):
    stamp = time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime())
    print(f"[{stamp}Z] {message}", flush=True)


def valid_signature(secret, body, header):
    if not header or not header.startswith("sha256="):
        return False
    expected = hmac.new(secret, body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(header[len("sha256="):], expected)


class WebhookProxyHandler(BaseHTTPRequestHandler):
    server_version = "StockFlowWebhookProxy/1.0"

    def _respond(self, status, body=b""):
        self.send_response(status)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if body:
            self.wfile.write(body)

    def _reject(self):
        # Everything that is not the signed webhook POST is invisible.
        self._respond(404, b"Not found\n")

    do_GET = _reject
    do_HEAD = _reject
    do_PUT = _reject
    do_PATCH = _reject
    do_DELETE = _reject
    do_OPTIONS = _reject

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if path != WEBHOOK_PATH:
            self._reject()
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = -1
        if length <= 0:
            self._respond(400, b"Missing body\n")
            return
        if length > MAX_BODY_BYTES:
            self._respond(413, b"Payload too large\n")
            return

        body = self.rfile.read(length)
        signature = self.headers.get("X-Hub-Signature-256", "")
        if not valid_signature(self.server.webhook_secret, body, signature):
            log(f"REJECTED invalid signature delivery={self.headers.get('X-GitHub-Delivery', '-')}")
            self._respond(403, b"Invalid signature\n")
            return

        headers = {name: self.headers[name] for name in FORWARD_HEADERS if name in self.headers}
        request = urllib.request.Request(
            self.server.jenkins_webhook_url,
            data=body,
            headers=headers,
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                status = response.status
                response_body = response.read()
        except urllib.error.HTTPError as error:
            status = error.code
            response_body = error.read()
        except urllib.error.URLError as error:
            log(f"ERROR Jenkins unreachable: {error.reason}")
            self._respond(502, b"Jenkins unreachable\n")
            return

        log(
            f"FORWARDED event={self.headers.get('X-GitHub-Event', '-')} "
            f"delivery={self.headers.get('X-GitHub-Delivery', '-')} status={status}"
        )
        self._respond(status, response_body)


def main():
    parser = argparse.ArgumentParser(description="Signed GitHub webhook proxy for Jenkins")
    parser.add_argument("--bind", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8081)
    parser.add_argument("--jenkins-url", default="http://127.0.0.1:8080")
    parser.add_argument("--secret-file", help="File containing the GitHub webhook secret")
    args = parser.parse_args()

    secret = os.environ.get("GITHUB_WEBHOOK_SECRET", "")
    if not secret and args.secret_file:
        with open(args.secret_file, encoding="utf-8") as handle:
            secret = handle.read().strip()
    if not secret:
        sys.exit("Set GITHUB_WEBHOOK_SECRET or pass --secret-file")

    server = ThreadingHTTPServer((args.bind, args.port), WebhookProxyHandler)
    server.webhook_secret = secret.encode("utf-8")
    server.jenkins_webhook_url = args.jenkins_url.rstrip("/") + WEBHOOK_PATH
    log(f"Listening on http://{args.bind}:{args.port}{WEBHOOK_PATH} -> {server.jenkins_webhook_url}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
