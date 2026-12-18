#!/usr/bin/env python3
"""Keep the GitHub webhook pointed at the current tunnel URL.

Starts the signed webhook proxy (if not already listening), starts a tunnel to
it, updates the repository's GitHub webhook payload URL, verifies it with a
test ping, and repeats whenever the tunnel exits or the URL changes.

Usage:
    python jenkins/webhook-tunnel.py
    python jenkins/webhook-tunnel.py --tunnel cloudflared
    python jenkins/webhook-tunnel.py --repo owner/repo --hook-id 123456

The GitHub token is read from GITHUB_TOKEN or from git's credential helper.
Leave the script running; Ctrl+C stops the tunnel and any proxy it started.
"""

import argparse
import json
import os
import queue
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / ".tools"
PROXY_SCRIPT = ROOT / "jenkins" / "webhook-proxy.py"
API_ROOT = "https://api.github.com"

TUNNEL_PATTERNS = {
    "pinggy": re.compile(r"https://[A-Za-z0-9.-]+\.(?:run\.pinggy-free\.link|free\.pinggy\.net)"),
    "cloudflared": re.compile(r"https://[a-z0-9-]+\.trycloudflare\.com"),
}


def log(message):
    stamp = time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime())
    print(f"[{stamp}Z] {message}", flush=True)


def port_open(port):
    with socket.socket() as sock:
        sock.settimeout(0.5)
        return sock.connect_ex(("127.0.0.1", port)) == 0


def git_credential_token():
    try:
        result = subprocess.run(
            ["git", "credential", "fill"],
            input="protocol=https\nhost=github.com\n\n",
            capture_output=True,
            text=True,
            timeout=20,
        )
    except Exception:
        return None
    for line in result.stdout.splitlines():
        if line.startswith("password="):
            return line[len("password="):]
    return None


def api_request(method, path, token, payload=None):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    request = urllib.request.Request(
        API_ROOT + path,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "stockflow-webhook-tunnel",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            body = response.read()
            return response.status, json.loads(body) if body else None
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"{method} {path} failed: HTTP {error.code} {detail[:300]}") from error


def ensure_proxy(port, secret_file):
    """Start webhook-proxy.py if nothing is listening on the port."""
    if port_open(port):
        log(f"Webhook proxy already listening on 127.0.0.1:{port}")
        return None, None
    log_file = open(TOOLS / "webhook-proxy.log", "ab", buffering=0)
    process = subprocess.Popen(
        [sys.executable, str(PROXY_SCRIPT), "--port", str(port), "--secret-file", str(secret_file)],
        stdin=subprocess.DEVNULL,
        stdout=log_file,
        stderr=subprocess.STDOUT,
    )
    deadline = time.time() + 10
    while time.time() < deadline:
        if port_open(port):
            log(f"Started webhook proxy on 127.0.0.1:{port} (pid {process.pid})")
            return process, log_file
        if process.poll() is not None:
            break
        time.sleep(0.2)
    process.terminate()
    log_file.close()
    raise RuntimeError("webhook proxy failed to start; see .tools/webhook-proxy.log")


def wait_for_dns(host, timeout):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            socket.gethostbyname(host)
            return True
        except OSError:
            time.sleep(2)
    return False


def launch_tunnel(kind, port):
    """Start the tunnel and return (process, public_url)."""
    if kind == "pinggy":
        ssh = shutil.which("ssh")
        if not ssh:
            raise RuntimeError("ssh not found in PATH (required for the pinggy tunnel)")
        command = [
            ssh, "-p", "443", "-T",
            "-o", "StrictHostKeyChecking=no",
            "-o", f"UserKnownHostsFile={(TOOLS / '.ssh_known_hosts').as_posix()}",
            "-o", "ServerAliveInterval=30",
            "-o", "ExitOnForwardFailure=yes",
            "-R", f"0:localhost:{port}",
            "a.pinggy.io",
        ]
    else:
        executable = TOOLS / "cloudflared.exe"
        if not executable.exists():
            found = shutil.which("cloudflared")
            if not found:
                raise RuntimeError("cloudflared not found (expected .tools/cloudflared.exe)")
            executable = found
        command = [str(executable), "tunnel", "--no-autoupdate", "--url", f"http://localhost:{port}"]

    process = subprocess.Popen(
        command,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
        bufsize=1,
    )
    lines = queue.Queue()

    def reader():
        for line in process.stdout:
            lines.put(line.rstrip())
        lines.put(None)

    threading.Thread(target=reader, daemon=True).start()

    pattern = TUNNEL_PATTERNS[kind]
    deadline = time.time() + 60
    url = None
    while time.time() < deadline:
        try:
            line = lines.get(timeout=1)
        except queue.Empty:
            if process.poll() is not None:
                break
            continue
        if line is None:
            break
        match = pattern.search(line)
        if match:
            url = match.group(0)
            break
    if not url:
        process.terminate()
        raise RuntimeError(f"{kind} tunnel did not report a public URL")
    return process, url


def update_webhook(token, repo, hook_id_hint, payload_url, secret):
    """Point the existing webhook at payload_url, or create one if missing."""
    _, hooks = api_request("GET", f"/repos/{repo}/hooks", token)
    hook = None
    if hook_id_hint:
        hook = next((item for item in hooks if item["id"] == hook_id_hint), None)
    if hook is None:
        hook = next(
            (item for item in hooks if item.get("config", {}).get("url", "").endswith("/github-webhook/")),
            None,
        )

    config = {
        "url": payload_url,
        "content_type": "json",
        "secret": secret,
        "insecure_ssl": "0",
    }
    if hook is not None:
        api_request(
            "PATCH",
            f"/repos/{repo}/hooks/{hook['id']}",
            token,
            {"active": True, "events": ["push"], "config": config},
        )
        log(f"Updated GitHub webhook {hook['id']} -> {payload_url}")
        return hook["id"]

    _, created = api_request(
        "POST",
        f"/repos/{repo}/hooks",
        token,
        {"name": "web", "active": True, "events": ["push"], "config": config},
    )
    log(f"Created GitHub webhook {created['id']} -> {payload_url}")
    return created["id"]


def verify_test_delivery(token, repo, hook_id):
    """Ask GitHub for a test delivery and wait for the new delivery to return 200.

    GitHub's test endpoint sends the latest push when the hook is subscribed to
    push events, otherwise a ping, so accept any new delivery event.
    """
    _, before = api_request("GET", f"/repos/{repo}/hooks/{hook_id}/deliveries?per_page=5", token)
    known_ids = {delivery["id"] for delivery in before or []}
    api_request("POST", f"/repos/{repo}/hooks/{hook_id}/tests", token)
    for _ in range(10):
        time.sleep(2)
        _, deliveries = api_request("GET", f"/repos/{repo}/hooks/{hook_id}/deliveries?per_page=5", token)
        for delivery in deliveries or []:
            if delivery["id"] in known_ids:
                continue
            code = delivery.get("status_code")
            if code is None:
                continue
            if code == 200:
                log(f"Test delivery OK (event={delivery.get('event')}, HTTP 200, delivery {delivery['id']})")
                return True
            log(f"WARNING: test delivery failed with HTTP {code} (event={delivery.get('event')})")
            return False
    log("WARNING: no test delivery result from GitHub yet")
    return False


def main():
    parser = argparse.ArgumentParser(description="Keep the GitHub webhook pointed at the current tunnel URL")
    parser.add_argument("--repo", default="adilqayyum-cmd/DeveopsProject")
    parser.add_argument("--hook-id", type=int, help="Webhook id (default: auto-detect the */github-webhook/ hook)")
    parser.add_argument("--tunnel", choices=sorted(TUNNEL_PATTERNS), default="pinggy")
    parser.add_argument("--port", type=int, default=8081, help="Local webhook proxy port")
    parser.add_argument("--secret-file", default=str(TOOLS / "webhook_secret.txt"))
    args = parser.parse_args()

    secret_file = Path(args.secret_file)
    if not secret_file.exists():
        sys.exit(f"Webhook secret file not found: {secret_file}")
    secret = secret_file.read_text(encoding="utf-8").strip()

    token = os.environ.get("GITHUB_TOKEN") or git_credential_token()
    if not token:
        sys.exit("GitHub token not found: set GITHUB_TOKEN or log in with git credential manager")

    TOOLS.mkdir(exist_ok=True)
    proxy_process, proxy_log = ensure_proxy(args.port, secret_file)
    tunnel_process = None

    try:
        while True:
            try:
                tunnel_process, url = launch_tunnel(args.tunnel, args.port)
                host = url.split("://", 1)[1]
                if not wait_for_dns(host, 25):
                    raise RuntimeError(f"tunnel host {host} does not resolve in DNS")
                payload_url = url + "/github-webhook/"
                try:
                    hook_id = update_webhook(token, args.repo, args.hook_id, payload_url, secret)
                    verify_test_delivery(token, args.repo, hook_id)
                except Exception as error:
                    log(f"ERROR updating webhook: {error}")
                log(f"Tunnel active: {url} (Ctrl+C to stop)")
                tunnel_process.wait()
                log(f"Tunnel exited with code {tunnel_process.returncode}; restarting in 5s")
            except Exception as error:
                log(f"Tunnel error: {error}; retrying in 5s")
                if tunnel_process is not None and tunnel_process.poll() is None:
                    tunnel_process.terminate()
            time.sleep(5)
    except KeyboardInterrupt:
        log("Stopping...")
    finally:
        for process in (tunnel_process, proxy_process):
            if process is not None and process.poll() is None:
                process.terminate()
        if proxy_log is not None:
            proxy_log.close()


if __name__ == "__main__":
    main()
