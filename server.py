#!/usr/bin/env python3
"""
Spillburg Holdings Master Company Portal Server
A unified, zero-external-dependency HTTP & REST API server providing:
- Role-Based Access Control (Director, Admin, Staff with Editor/Viewer granularity)
- Operations Tracker (preloaded from Google Sheets)
- Customer File Database (connected to Office File Register.accdb via 32-bit PowerShell bridge)
- Financial Files Database (digitized from 44 physical register photos)
- Spillburg Corporate Hub (services, bilateral business councils, company info)
"""

import os
import sys
import json
import uuid
import time
import copy
import shutil
import urllib.parse
import urllib.request
import urllib.error
import base64
import threading
import subprocess
import sqlite3
import re
import datetime
import hmac
import hashlib
from http.server import HTTPServer, SimpleHTTPRequestHandler
from socketserver import ThreadingMixIn
import payroll_excel
import spillburg_ai


BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# Persistent storage directory configuration (supports Render persistent disks, cloud volumes, or local active dir)
PERSISTENT_ENV_DIR = os.environ.get("PORTAL_DATA_DIR")
if PERSISTENT_ENV_DIR:
    DATA_DIR = os.path.abspath(PERSISTENT_ENV_DIR)
elif os.path.exists("/var/data") and os.path.isdir("/var/data"):
    DATA_DIR = "/var/data"
else:
    DATA_DIR = os.path.join(BASE_DIR, "data")

os.makedirs(DATA_DIR, exist_ok=True)
PUBLIC_DIR = os.path.join(BASE_DIR, "public")
FINANCIAL_PHOTOS_DIR = os.path.join(BASE_DIR, "financial_files_db")
ACTIVE_CUSTOMER_DB = os.path.join(BASE_DIR, "customer_file_db", "Customer_Files_Active.accdb")
CUSTOMER_DB_PATH = ACTIVE_CUSTOMER_DB if os.path.exists(ACTIVE_CUSTOMER_DB) else os.path.join(BASE_DIR, "customer_file_db", "Office File Register.accdb")
SQLITE_CUSTOMER_DB = os.path.join(BASE_DIR, "customer_file_db", "customers.sqlite")
BRIDGE_SCRIPT = os.path.join(BASE_DIR, "access_bridge.ps1")
POWERSHELL_32 = r"C:\Windows\SysWOW64\WindowsPowerShell\v1.0\powershell.exe"

# Session storage configuration & HMAC secret for seamless restart persistence
SESSIONS_FILE = os.path.join(DATA_DIR, "sessions.json")
AUTH_SECRET_FILE = os.path.join(DATA_DIR, ".auth_secret")

def init_auth_secret():
    env_sec = os.environ.get("SESSION_SECRET")
    if env_sec:
        return env_sec.encode("utf-8")
    if os.path.exists(AUTH_SECRET_FILE):
        try:
            with open(AUTH_SECRET_FILE, "rb") as f:
                s = f.read().strip()
                if s:
                    return s
        except Exception:
            pass
    sec = (uuid.uuid4().hex + uuid.uuid4().hex).encode("utf-8")
    try:
        with open(AUTH_SECRET_FILE, "wb") as f:
            f.write(sec)
    except Exception:
        pass
    return sec

AUTH_SECRET = init_auth_secret()
SESSIONS = {}

def sync_sessions_from_disk():
    global SESSIONS
    if os.path.exists(SESSIONS_FILE):
        try:
            with open(SESSIONS_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, dict):
                    cutoff = time.time() - 30 * 86400
                    SESSIONS = {t: v for t, v in data.items() if isinstance(v, dict) and v.get("createdAt", 0) > cutoff}
        except Exception as e:
            print(f"[AUTH] Notice syncing sessions: {e}")

def save_sessions_to_disk():
    try:
        tmp = SESSIONS_FILE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(SESSIONS, f, indent=2)
        if os.path.exists(SESSIONS_FILE):
            os.replace(tmp, SESSIONS_FILE)
        else:
            os.rename(tmp, SESSIONS_FILE)
    except Exception as e:
        print(f"[AUTH] Notice saving sessions: {e}")

def generate_auth_token(user_id):
    rand_prefix = uuid.uuid4().hex[:12]
    now_ts = int(time.time())
    payload = f"{user_id}:{now_ts}:{rand_prefix}".encode("utf-8")
    sig = hmac.new(AUTH_SECRET, payload, hashlib.sha256).hexdigest()[:20]
    return f"tok_{rand_prefix}.{user_id}.{now_ts}.{sig}"

def verify_auth_token_signature(token):
    if not token or not token.startswith("tok_"):
        return None
    raw = token[4:]
    parts = raw.split(".")
    if len(parts) == 4:
        rand_prefix, user_id, ts_str, sig = parts
        try:
            ts = int(ts_str)
        except ValueError:
            return None
        now = int(time.time())
        if now - ts > 30 * 86400 or ts > now + 3600:
            return None
        payload = f"{user_id}:{ts}:{rand_prefix}".encode("utf-8")
        expected_sig = hmac.new(AUTH_SECRET, payload, hashlib.sha256).hexdigest()[:20]
        if hmac.compare_digest(sig, expected_sig):
            return user_id
    return None

# In-memory caches for high-speed responsiveness
USERS = []
OPERATIONS = []
FINANCIAL_RECORDS = []
CUSTOMER_RECORDS = []
PAYROLL_RECORDS = {}

# Canonical Default Users Format (Preserved baseline - do NOT wipe or alter on portal updates)
DEFAULT_USERS = [
    {
        "id": "usr_dir_master",
        "username": "director",
        "password": "director123",
        "fullName": "Executive Director",
        "role": "director",
        "title": "Managing Director / Board Member",
        "email": "director@spillburg.com",
        "permissions": {
            "operations": "full",
            "customer_files": "full",
            "financial_files": "full",
            "payroll": "full",
            "user_management": "full"
        },
        "createdAt": "2026-09-01T08:00:00Z",
        "status": "active"
    },
    {
        "id": "usr_staff_insaaf",
        "username": "staff_insaaf",
        "password": "staff123",
        "fullName": "Insaaf",
        "role": "staff",
        "title": "Customer Database Coordinator",
        "email": "insaaf@spillburg.com",
        "permissions": {
            "operations": "editor",
            "customer_files": "editor",
            "financial_files": "none",
            "payroll": "none",
            "user_management": "none"
        },
        "createdAt": "2026-09-12T10:00:00Z",
        "status": "active"
    },
    {
        "id": "usr_staff_hemanthi",
        "username": "staff_hemanthi",
        "password": "staff123",
        "fullName": "Miss Hemanthi",
        "role": "staff",
        "title": "Office Operations Officer",
        "email": "hemanthi@spillburg.com",
        "permissions": {
            "operations": "editor",
            "customer_files": "editor",
            "financial_files": "editor",
            "payroll": "editor",
            "user_management": "none"
        },
        "createdAt": "2026-09-10T09:30:00Z",
        "status": "active"
    },
    {
        "id": "usr_dir_hameez",
        "username": "hameez",
        "password": "spillburg123",
        "fullName": "Mohamed Hussain Kariapper Hameez",
        "role": "director",
        "title": "Managing Director",
        "email": "hameezm@yahoo.com",
        "permissions": {
            "operations": "full",
            "customer_files": "full",
            "financial_files": "full",
            "payroll": "full",
            "user_management": "full"
        },
        "createdAt": "2026-09-01T08:00:00Z",
        "status": "active"
    },
    {
        "id": "usr_dir_shameel",
        "username": "shameel",
        "password": "spillburg123",
        "fullName": "Mohamed Shaameel Mohideen",
        "role": "director",
        "title": "Director/CEO",
        "email": "shaameelmohideen@gmail.com",
        "permissions": {
            "operations": "full",
            "customer_files": "full",
            "financial_files": "full",
            "payroll": "full",
            "user_management": "full"
        },
        "createdAt": "2026-09-01T08:00:00Z",
        "status": "active"
    },
    {
        "id": "usr_admin_zaharan",
        "username": "zaharan",
        "password": "admin123",
        "fullName": "Muhammad Zaharan",
        "role": "admin",
        "title": "Operations & Systems Admin",
        "email": "zaharan@spillburg.com",
        "permissions": {
            "operations": "full",
            "customer_files": "full",
            "financial_files": "full",
            "payroll": "full",
            "user_management": "full"
        },
        "createdAt": "2026-09-01T08:00:00Z",
        "status": "active"
    },
    {
        "id": "usr_staff_editor",
        "username": "staff_editor",
        "password": "staff123",
        "fullName": "Staff Member (Editor)",
        "role": "staff",
        "title": "Senior Operations Executive",
        "email": "editor@spillburg.com",
        "permissions": {
            "operations": "editor",
            "customer_files": "editor",
            "financial_files": "editor",
            "payroll": "editor",
            "user_management": "none"
        },
        "createdAt": "2026-09-15T11:00:00Z",
        "status": "active"
    },
    {
        "id": "usr_staff_viewer",
        "username": "staff_viewer",
        "password": "staff123",
        "fullName": "Staff Member (Viewer)",
        "role": "staff",
        "title": "Research & Audit Assistant",
        "email": "viewer@spillburg.com",
        "permissions": {
            "operations": "viewer",
            "customer_files": "viewer",
            "financial_files": "viewer",
            "payroll": "none",
            "user_management": "none"
        },
        "createdAt": "2026-09-15T11:00:00Z",
        "status": "active"
    },
    {
        "id": "usr_admin_master",
        "username": "admin",
        "password": "admin123",
        "fullName": "System Administrator",
        "role": "admin",
        "title": "Corporate Portal Administrator",
        "email": "admin@spillburg.com",
        "permissions": {
            "operations": "full",
            "customer_files": "full",
            "financial_files": "full",
            "payroll": "full",
            "user_management": "full"
        },
        "createdAt": "2026-09-01T08:00:00Z",
        "status": "active"
    }
]

def load_json_file(filename, default_val):
    path = os.path.join(DATA_DIR, filename)
    if os.path.exists(path):
        try:
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            print(f"[WARN] Failed to load {filename}: {e}")
    # Fallback to repository baseline if custom persistent volume is used and file not yet seeded
    default_repo_data = os.path.join(BASE_DIR, "data")
    if os.path.abspath(DATA_DIR) != os.path.abspath(default_repo_data):
        fallback_path = os.path.join(default_repo_data, filename)
        if os.path.exists(fallback_path):
            try:
                with open(fallback_path, "r", encoding="utf-8") as f:
                    return json.load(f)
            except Exception:
                pass
    return default_val

def save_json_file(filename, data):
    path = os.path.join(DATA_DIR, filename)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    temp_path = path + ".tmp"
    with open(temp_path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    if os.path.exists(path):
        try:
            shutil.copy2(path, path + ".bak")
        except Exception:
            pass
    shutil.move(temp_path, path)

    # Automated snapshot backup in data/backups/
    try:
        backup_dir = os.path.join(DATA_DIR, "backups")
        os.makedirs(backup_dir, exist_ok=True)
        stem = os.path.splitext(filename)[0]
        shutil.copy2(path, os.path.join(backup_dir, f"{stem}_latest.json"))
    except Exception:
        pass

    # Maintain continuous full snapshot in backup_files/ and data/backups/
    if filename in ["operations.json", "users.json", "payroll_records.json", "financial_records_active.json", "financial_records.json", "customer_records_cache.json"]:
        try:
            auto_save_backup_snapshot()
            if SERVER_INITIALIZED:
                queue_debounced_cloud_sync(reason=f"edit in {filename}")
        except Exception:
            pass


def load_ai_chats_store():
    """Loads per-user persistent SpillburgAI chat threads from data/ai_chats.json."""
    data = load_json_file("ai_chats.json", {})
    return data if isinstance(data, dict) else {}


def save_ai_chats_store(store):
    """Persists per-user SpillburgAI chat threads to data/ai_chats.json."""
    try:
        save_json_file("ai_chats.json", store)
    except Exception:
        pass


def get_user_ai_threads_bundle(user_id):
    """Returns or initializes a user's SpillburgAI thread bundle."""
    store = load_ai_chats_store()
    uid = str(user_id or "guest")
    bundle = store.get(uid)
    if not isinstance(bundle, dict) or not isinstance(bundle.get("threads"), list):
        bundle = {"activeThreadId": "", "threads": []}
        store[uid] = bundle
    return store, bundle


def append_ai_thread_turn(user_id, thread_id, user_msg_text, assistant_record):
    """Appends a user/assistant exchange to the specified server-side thread and trims safely."""
    store, bundle = get_user_ai_threads_bundle(user_id)
    threads = bundle["threads"]
    now_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    target = next((t for t in threads if t.get("id") == thread_id), None) if thread_id else None
    if not target:
        tid = thread_id or f"thr_{uuid.uuid4().hex[:8]}"
        title_src = (user_msg_text or "New Conversation").strip().splitlines()[0][:52]
        target = {
            "id": tid,
            "title": title_src or "New Conversation",
            "createdAt": now_iso,
            "updatedAt": now_iso,
            "messages": []
        }
        threads.insert(0, target)
    else:
        if (not target.get("title") or target.get("title") == "New Conversation") and user_msg_text:
            target["title"] = user_msg_text.strip().splitlines()[0][:52]
        target["updatedAt"] = now_iso

    msgs = target.setdefault("messages", [])
    if user_msg_text is not None:
        msgs.append({"role": "user", "content": user_msg_text[:4000], "ts": now_iso})
    if assistant_record:
        safe_rec = {
            "role": "assistant",
            "content": str(assistant_record.get("reply") or "")[:12000],
            "intent": assistant_record.get("intent") or "knowledge_response",
            "navActions": assistant_record.get("navActions") or [],
            "staffFollowUps": assistant_record.get("staffFollowUps") or [],
            "draftCommunication": assistant_record.get("draftCommunication") or None,
            "engineInfo": assistant_record.get("engineInfo") or None,
            "ts": now_iso
        }
        msgs.append(safe_rec)

    target["messages"] = msgs[-60:]
    bundle["activeThreadId"] = target["id"]
    # Keep up to 20 most recent threads per user
    threads.sort(key=lambda x: x.get("updatedAt", ""), reverse=True)
    bundle["threads"] = threads[:20]
    save_ai_chats_store(store)
    return target["id"]

# =========================================================================
# REAL-TIME EDIT PERSISTENCE & DEBOUNCED CLOUD AUTO-SYNC ENGINE
# Ensures every edit by any logged-in user is saved to disk and automatically
# committed directly to GitHub via REST API (zero manual backups required).
# =========================================================================
SERVER_INITIALIZED = False
AUTO_SYNC_DEBOUNCE_SECONDS = 8
AUTO_SYNC_TIMER = None
AUTO_SYNC_LOCK = threading.Lock()
PENDING_EDITS_COUNT = 0
LAST_AUTO_SYNC_TIME = None
LAST_AUTO_SYNC_STATUS = "Ready"
LAST_GITHUB_PUSH = None
GITHUB_PUSH_STATUS = "Not configured"

def get_github_repo_slug():
    """Returns the target GitHub repo (owner/repo) from env or git remote origin."""
    env_repo = os.environ.get("GITHUB_REPO")
    if env_repo and env_repo.strip():
        return env_repo.strip()
    try:
        if shutil.which("git") and os.path.exists(os.path.join(BASE_DIR, ".git")):
            proc = subprocess.run(["git", "config", "--get", "remote.origin.url"], cwd=BASE_DIR, capture_output=True, text=True, timeout=5)
            url = proc.stdout.strip()
            if url:
                m = re.search(r"github\.com[:/]([^/]+/[^/.]+)", url)
                if m:
                    return m.group(1).removesuffix(".git")
    except Exception:
        pass
    return "muhzahjr07/spillburg_portal"

def auto_save_backup_snapshot():
    """
    Saves an updated snapshot into backup_files/ and DATA_DIR/backups/
    whenever live portal records are modified, ensuring that fresh
    container loads or Render restarts have the latest active state.
    """
    try:
        repo_backup_dir = os.path.join(BASE_DIR, "backup_files")
        os.makedirs(repo_backup_dir, exist_ok=True)
        
        backup_obj = {
            "portal": "Spillburg Holdings Corporate Portal",
            "version": "3.0",
            "exportTimestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "storageLocation": DATA_DIR,
            "users": USERS if USERS else sync_users_from_disk(),
            "operations": OPERATIONS if OPERATIONS else sync_operations_from_disk(),
            "payroll": PAYROLL_RECORDS if PAYROLL_RECORDS else sync_payroll_from_disk(),
            "financial_records": FINANCIAL_RECORDS if FINANCIAL_RECORDS else sync_financials_from_disk(),
            "customer_records": CUSTOMER_RECORDS if CUSTOMER_RECORDS else load_json_file("customer_records_cache.json", [])
        }
        
        # Save to backup_files/spillburg_portal_backup_latest.json
        latest_file = os.path.join(repo_backup_dir, "spillburg_portal_backup_latest.json")
        with open(latest_file, "w", encoding="utf-8") as f:
            json.dump(backup_obj, f, indent=2, ensure_ascii=False)
            
        # Also mirror in DATA_DIR/backups
        data_backups = os.path.join(DATA_DIR, "backups")
        os.makedirs(data_backups, exist_ok=True)
        with open(os.path.join(data_backups, "spillburg_portal_backup_latest.json"), "w", encoding="utf-8") as f:
            json.dump(backup_obj, f, indent=2, ensure_ascii=False)
    except Exception as e:
        print(f"[AUTO_SNAPSHOT] Notice updating auto backup snapshot: {e}")

def push_file_to_github_api(file_path_in_repo, content_bytes, commit_message):
    """
    Directly commits a file to the GitHub repository using the GitHub Contents REST API.
    Zero Git CLI required - works directly inside Render cloud containers.
    Handles automatic SHA refresh retry on 409 conflicts.
    """
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    if not token:
        return False, "GITHUB_TOKEN not configured"
    
    repo = get_github_repo_slug()
    branch = os.environ.get("GITHUB_BRANCH", "main").strip()
    clean_path = file_path_in_repo.replace("\\", "/").lstrip("/")
    api_url = f"https://api.github.com/repos/{repo}/contents/{clean_path}"
    
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "User-Agent": "Spillburg-Portal-Sync/1.0"
    }
    
    for attempt in range(2):
        sha = None
        try:
            req_get = urllib.request.Request(f"{api_url}?ref={branch}", headers=headers, method="GET")
            with urllib.request.urlopen(req_get, timeout=10) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                sha = data.get("sha")
        except urllib.error.HTTPError as e:
            if e.code != 404:
                return False, f"GitHub API check failed: HTTP {e.code}"
        except Exception as e:
            return False, f"GitHub API check error: {e}"

        b64_content = base64.b64encode(content_bytes).decode("ascii")
        payload = {
            "message": commit_message,
            "content": b64_content,
            "branch": branch
        }
        if sha:
            payload["sha"] = sha
            
        try:
            req_put = urllib.request.Request(
                api_url,
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json", **headers},
                method="PUT"
            )
            with urllib.request.urlopen(req_put, timeout=15) as resp:
                if resp.status in [200, 201]:
                    return True, "Success"
                return False, f"Unexpected status HTTP {resp.status}"
        except urllib.error.HTTPError as e:
            if e.code == 409 and attempt == 0:
                time.sleep(0.5)
                continue
            err_msg = e.read().decode("utf-8", errors="ignore")
            return False, f"HTTP {e.code}: {err_msg}"
        except Exception as e:
            return False, str(e)

    return False, "GitHub conflict resolution timed out"

def fetch_latest_backup_from_github_api():
    """
    Directly queries GitHub repository for the latest backup snapshot.
    Ensures Render containers waking up from free-tier sleep always pull
    the most recent state edited by other users.
    """
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    repo = get_github_repo_slug()
    branch = os.environ.get("GITHUB_BRANCH", "main").strip()
    clean_path = "backup_files/spillburg_portal_backup_latest.json"

    # 1. First try authenticated GitHub Contents API
    if token:
        try:
            api_url = f"https://api.github.com/repos/{repo}/contents/{clean_path}?ref={branch}"
            headers = {
                "Authorization": f"Bearer {token}",
                "Accept": "application/vnd.github+json",
                "User-Agent": "Spillburg-Portal-Sync/1.0"
            }
            req = urllib.request.Request(api_url, headers=headers, method="GET")
            with urllib.request.urlopen(req, timeout=12) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                content_b64 = data.get("content", "")
                if content_b64:
                    raw_bytes = base64.b64decode(content_b64)
                    backup_dict = json.loads(raw_bytes.decode("utf-8"))
                    if isinstance(backup_dict, dict) and any(k in backup_dict for k in ["operations", "users", "payroll", "financial_records"]):
                        print(f"[GITHUB_PULL] Successfully fetched live cloud backup from {repo}@{branch} (Timestamp: {backup_dict.get('exportTimestamp')})")
                        return backup_dict, raw_bytes
        except Exception as e:
            print(f"[GITHUB_PULL] Notice querying GitHub API: {e}")

    # 2. Fallback to raw.githubusercontent.com (works for public repos or when API rate limited)
    try:
        raw_url = f"https://raw.githubusercontent.com/{repo}/{branch}/{clean_path}"
        headers = {"User-Agent": "Spillburg-Portal-Sync/1.0"}
        if token:
            headers["Authorization"] = f"token {token}"
        req_raw = urllib.request.Request(raw_url, headers=headers, method="GET")
        with urllib.request.urlopen(req_raw, timeout=10) as resp:
            raw_bytes = resp.read()
            backup_dict = json.loads(raw_bytes.decode("utf-8"))
            if isinstance(backup_dict, dict) and any(k in backup_dict for k in ["operations", "users", "payroll", "financial_records"]):
                print(f"[GITHUB_PULL] Successfully fetched raw backup from GitHub ({repo}@{branch})")
                return backup_dict, raw_bytes
    except Exception:
        pass

    return None, None

def perform_auto_cloud_sync(reason="live edit saved"):
    """
    Executes background auto-sync to GitHub. Bundles all live data into
    backup_files/spillburg_portal_backup_latest.json and commits directly to GitHub.
    """
    global AUTO_SYNC_TIMER, PENDING_EDITS_COUNT, LAST_AUTO_SYNC_TIME, LAST_AUTO_SYNC_STATUS, GITHUB_PUSH_STATUS, LAST_GITHUB_PUSH
    with AUTO_SYNC_LOCK:
        AUTO_SYNC_TIMER = None
        edits = PENDING_EDITS_COUNT
        PENDING_EDITS_COUNT = 0

    try:
        snapshot_data = {
            "portal": "Spillburg Holdings Corporate Portal",
            "version": "3.0",
            "exportTimestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "storageLocation": DATA_DIR,
            "users": sync_users_from_disk(),
            "operations": sync_operations_from_disk(),
            "payroll": sync_payroll_from_disk(),
            "financial_records": sync_financials_from_disk(),
            "customer_records": CUSTOMER_RECORDS if CUSTOMER_RECORDS else load_json_file("customer_records_cache.json", [])
        }
        raw_bytes = json.dumps(snapshot_data, indent=2, ensure_ascii=False).encode("utf-8")

        # Save to local repository backup folder & data/backups/
        repo_backup_dir = os.path.join(BASE_DIR, "backup_files")
        os.makedirs(repo_backup_dir, exist_ok=True)
        latest_file = os.path.join(repo_backup_dir, "spillburg_portal_backup_latest.json")
        with open(latest_file, "wb") as f:
            f.write(raw_bytes)

        data_backups = os.path.join(DATA_DIR, "backups")
        os.makedirs(data_backups, exist_ok=True)
        with open(os.path.join(data_backups, "spillburg_portal_backup_latest.json"), "wb") as f:
            f.write(raw_bytes)

        token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
        iso_now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

        if token:
            commit_msg = f"chore(auto-sync): live edit ({reason}) at {iso_now}"
            success, msg = push_file_to_github_api(
                "backup_files/spillburg_portal_backup_latest.json",
                raw_bytes,
                commit_msg
            )
            if success:
                LAST_GITHUB_PUSH = iso_now
                LAST_AUTO_SYNC_TIME = iso_now
                GITHUB_PUSH_STATUS = f"Auto-synced to GitHub at {LAST_GITHUB_PUSH}"
                LAST_AUTO_SYNC_STATUS = GITHUB_PUSH_STATUS
                print(f"[AUTO_SYNC] {GITHUB_PUSH_STATUS} ({edits} edit(s) persisted to GitHub)")
            else:
                GITHUB_PUSH_STATUS = f"Auto-sync failed: {msg}"
                LAST_AUTO_SYNC_STATUS = GITHUB_PUSH_STATUS
                print(f"[AUTO_SYNC] {GITHUB_PUSH_STATUS}")
        else:
            # If token is not set, try local git push if on local Windows git clone
            if shutil.which("git") and os.path.exists(os.path.join(BASE_DIR, ".git")):
                try:
                    subprocess.run(["git", "add", "backup_files/spillburg_portal_backup_latest.json"], cwd=BASE_DIR, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    subprocess.run(
                        ["git", "-c", "user.name=Spillburg AutoSync", "-c", "user.email=portal@spillburg.com", "commit", "-m", f"chore(auto-sync): live edit ({reason}) at {iso_now}"],
                        cwd=BASE_DIR, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
                    )
                    proc = subprocess.run(["git", "push", "origin", "main"], cwd=BASE_DIR, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=25)
                    if proc.returncode == 0:
                        LAST_GITHUB_PUSH = iso_now
                        LAST_AUTO_SYNC_TIME = iso_now
                        GITHUB_PUSH_STATUS = f"Local git push succeeded at {LAST_GITHUB_PUSH}"
                        LAST_AUTO_SYNC_STATUS = GITHUB_PUSH_STATUS
                        print(f"[AUTO_SYNC] {GITHUB_PUSH_STATUS}")
                    else:
                        GITHUB_PUSH_STATUS = f"Local git push notice (exit {proc.returncode})"
                        LAST_AUTO_SYNC_STATUS = GITHUB_PUSH_STATUS
                except Exception as e:
                    GITHUB_PUSH_STATUS = f"Local auto-sync notice: {e}"
                    LAST_AUTO_SYNC_STATUS = GITHUB_PUSH_STATUS
            else:
                GITHUB_PUSH_STATUS = "Local disk saved. (Add GITHUB_TOKEN in Render Dashboard for auto cloud push)"
                LAST_AUTO_SYNC_STATUS = GITHUB_PUSH_STATUS
                print(f"[AUTO_SYNC] Local disk saved. Notice: {GITHUB_PUSH_STATUS}")
    except Exception as e:
        LAST_AUTO_SYNC_STATUS = f"Error during auto-sync: {e}"
        print(f"[AUTO_SYNC] Error: {e}")

def queue_debounced_cloud_sync(reason="live edit saved"):
    """
    Schedules an automatic background sync to GitHub.
    Uses debounce so multiple edits in quick succession are bundled into a single commit.
    Never blocks HTTP request thread.
    """
    global AUTO_SYNC_TIMER, PENDING_EDITS_COUNT, LAST_AUTO_SYNC_STATUS
    with AUTO_SYNC_LOCK:
        PENDING_EDITS_COUNT += 1
        LAST_AUTO_SYNC_STATUS = f"Pending auto-sync ({PENDING_EDITS_COUNT} edit{'s' if PENDING_EDITS_COUNT > 1 else ''} queued)..."
        
        if AUTO_SYNC_TIMER is not None:
            try:
                AUTO_SYNC_TIMER.cancel()
            except Exception:
                pass
                
        def _runner():
            perform_auto_cloud_sync(reason)

        AUTO_SYNC_TIMER = threading.Timer(AUTO_SYNC_DEBOUNCE_SECONDS, _runner)
        AUTO_SYNC_TIMER.daemon = True
        AUTO_SYNC_TIMER.start()

def flush_pending_cloud_sync(force=False):
    """Immediately executes any pending debounced sync (used on shutdown or manual trigger)."""
    global AUTO_SYNC_TIMER
    with AUTO_SYNC_LOCK:
        if AUTO_SYNC_TIMER is not None:
            try:
                AUTO_SYNC_TIMER.cancel()
            except Exception:
                pass
            AUTO_SYNC_TIMER = None
    if force or PENDING_EDITS_COUNT > 0: perform_auto_cloud_sync(reason="immediate flush")

import atexit
atexit.register(flush_pending_cloud_sync)

def trigger_github_backup_push(backup_fname, raw_backup_bytes):
    """
    Pushes backup snapshot to GitHub. If GITHUB_TOKEN is set, pushes via GitHub API.
    If running locally with git installed, triggers background git push.
    """
    global LAST_GITHUB_PUSH, GITHUB_PUSH_STATUS
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")

    if not token:
        # Check if local git repo can push
        if shutil.which("git") and os.path.exists(os.path.join(BASE_DIR, ".git")):
            def _bg_local_git():
                global LAST_GITHUB_PUSH, GITHUB_PUSH_STATUS
                try:
                    subprocess.run(["git", "add", "backup_files/"], cwd=BASE_DIR, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    subprocess.run(
                        ["git", "-c", "user.name=Spillburg AutoSync", "-c", "user.email=portal@spillburg.com", "commit", "-m", f"chore(backup): auto-save backup {backup_fname}"],
                        cwd=BASE_DIR, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
                    )
                    proc = subprocess.run(
                        ["git", "push", "origin", "main"],
                        cwd=BASE_DIR,
                        stdout=subprocess.PIPE,
                        stderr=subprocess.PIPE,
                        text=True,
                        timeout=30
                    )
                    if proc.returncode == 0:
                        LAST_GITHUB_PUSH = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
                        GITHUB_PUSH_STATUS = f"Local git push succeeded at {LAST_GITHUB_PUSH}"
                        print(f"[GIT_SYNC] {GITHUB_PUSH_STATUS}")
                    else:
                        GITHUB_PUSH_STATUS = f"Local git push exited {proc.returncode}"
                        print(f"[GIT_SYNC] {GITHUB_PUSH_STATUS}: {proc.stderr.strip()[:100]}")
                except Exception as e:
                    GITHUB_PUSH_STATUS = f"Local git push notice: {e}"
                    print(f"[GIT_SYNC] {GITHUB_PUSH_STATUS}")

            t = threading.Thread(target=_bg_local_git, daemon=True)
            t.start()
            GITHUB_PUSH_STATUS = "Local git commit & push queued"
            return True, GITHUB_PUSH_STATUS
        GITHUB_PUSH_STATUS = "GITHUB_TOKEN not configured (set in Render Dashboard for auto cloud push)"
        return False, GITHUB_PUSH_STATUS

    def _bg_push():
        global LAST_GITHUB_PUSH, GITHUB_PUSH_STATUS
        try:
            # If a specific timestamped backup was exported, push it
            if backup_fname != "spillburg_portal_backup_latest.json":
                push_file_to_github_api(
                    f"backup_files/{backup_fname}",
                    raw_backup_bytes,
                    f"chore(backup): auto-sync backup archive {backup_fname}"
                )
            # Always update latest pointer
            success, msg = push_file_to_github_api(
                "backup_files/spillburg_portal_backup_latest.json",
                raw_backup_bytes,
                f"chore(auto-sync): update latest pointer to {backup_fname}"
            )
            if success:
                LAST_GITHUB_PUSH = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
                GITHUB_PUSH_STATUS = f"Auto-pushed {backup_fname} to GitHub at {LAST_GITHUB_PUSH}"
                print(f"[GITHUB_SYNC] {GITHUB_PUSH_STATUS}")
            else:
                GITHUB_PUSH_STATUS = f"GitHub sync failed: {msg}"
                print(f"[GITHUB_SYNC] {GITHUB_PUSH_STATUS}")
        except Exception as e:
            GITHUB_PUSH_STATUS = f"GitHub sync error: {e}"
            print(f"[GITHUB_SYNC] {GITHUB_PUSH_STATUS}")

    t = threading.Thread(target=_bg_push, daemon=True)
    t.start()
    return True, "GitHub push queued"

def sync_users_from_disk():
    global USERS
    disk_users = load_json_file("users.json", None)
    if disk_users and isinstance(disk_users, list) and len(disk_users) > 0:
        USERS = disk_users
    return USERS

def sync_operations_from_disk():
    global OPERATIONS
    disk_ops = load_json_file("operations.json", None)
    if disk_ops and isinstance(disk_ops, list):
        OPERATIONS = disk_ops
    return OPERATIONS

def sync_payroll_from_disk():
    global PAYROLL_RECORDS
    disk_pr = load_json_file("payroll_records.json", None)
    if disk_pr and isinstance(disk_pr, dict):
        PAYROLL_RECORDS = disk_pr
    return PAYROLL_RECORDS

def sync_financials_from_disk():
    global FINANCIAL_RECORDS
    active_fin = os.path.join(DATA_DIR, "financial_records_active.json")
    if os.path.exists(active_fin):
        disk_fin = load_json_file("financial_records_active.json", None)
    else:
        disk_fin = load_json_file("financial_records.json", None)
    if disk_fin and isinstance(disk_fin, list):
        FINANCIAL_RECORDS = disk_fin
    return FINANCIAL_RECORDS

def get_latest_backup_file_path():
    """
    Scans the repository's 'backup_files' directory (and DATA_DIR/backups if available)
    for all spillburg_portal_backup_*.json files and returns:
    (latest_file_path, latest_file_name, latest_backup_dict)
    or (None, None, None) if none found.
    
    Accurately identifies the latest backup by prioritizing:
    1. Canonical exportTimestamp from inside the JSON payload
    2. Normalized timestamp extracted from filename (YYYY-MM-DDTHH-MM-SS or YYYYMMDD_HHMMSS)
    3. File system mtime fallback
    """
    candidate_dirs = [
        os.path.join(BASE_DIR, "backup_files"),
        os.path.join(DATA_DIR, "backups"),
        os.path.join(BASE_DIR, "data", "backups")
    ]
    seen_paths = set()
    all_files = []
    for c_dir in candidate_dirs:
        if os.path.exists(c_dir) and os.path.isdir(c_dir):
            for fname in os.listdir(c_dir):
                if fname.endswith(".json") and ("spillburg_portal_backup" in fname or "backup" in fname.lower()):
                    fpath = os.path.abspath(os.path.join(c_dir, fname))
                    if os.path.isfile(fpath) and fpath not in seen_paths:
                        seen_paths.add(fpath)
                        all_files.append((fname, fpath))
    
    if not all_files:
        return None, None, None

    # Pre-rank files by filename timestamp & mtime BEFORE reading JSON so we never
    # parse 100+ historical backups (20+ MB) into memory on startup.
    def _extract_fname_ts(fname):
        m1 = re.search(r"(\d{4})[-_](\d{2})[-_](\d{2})[T_](\d{2})[-_](\d{2})[-_](\d{2})", fname)
        m2 = re.search(r"(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})", fname)
        m3 = re.search(r"(\d{4})[-_](\d{2})[-_](\d{2})", fname)
        if m1:
            return f"{m1.group(1)}-{m1.group(2)}-{m1.group(3)}T{m1.group(4)}-{m1.group(5)}-{m1.group(6)}Z"
        if m2:
            return f"{m2.group(1)}-{m2.group(2)}-{m2.group(3)}T{m2.group(4)}-{m2.group(5)}-{m2.group(6)}Z"
        if m3:
            return f"{m3.group(1)}-{m3.group(2)}-{m3.group(3)}T00-00-00Z"
        return ""

    latest_named = []
    other_files = []
    for fname, fpath in all_files:
        try:
            mtime = os.path.getmtime(fpath)
        except OSError:
            mtime = 0.0
        entry = (fname, fpath, _extract_fname_ts(fname), mtime)
        if fname.lower() == "spillburg_portal_backup_latest.json":
            latest_named.append(entry)
        else:
            other_files.append(entry)

    other_files.sort(key=lambda x: (x[2], x[3], x[0]), reverse=True)
    # Inspect all *_latest.json candidates plus the top 3 newest timestamped backups
    shortlist = latest_named + other_files[:3]

    best = None
    best_key = None
    for fname, fpath, fname_ts, mtime in shortlist:
        try:
            with open(fpath, "r", encoding="utf-8") as f:
                data = json.load(f)
            if not (isinstance(data, dict) and ("operations" in data or "users" in data or "payroll" in data or "financial_records" in data)):
                continue

            raw_ts = data.get("exportTimestamp", "")
            sort_ts = raw_ts.strip().replace(":", "-").replace(".", "-") if (raw_ts and isinstance(raw_ts, str)) else fname_ts
            cand_key = (sort_ts, mtime, fname)
            if best_key is None or cand_key > best_key:
                best_key = cand_key
                best = (fpath, fname, data)
        except Exception as e:
            print(f"[BACKUP_SCAN] Skipped unreadable candidate {fname}: {e}")

    if not best:
        return None, None, None

    return best

# Canonical requester aliases connected to created portal user accounts.
# Note: 'Self' is intentionally kept separate and never merged into any user.
CANONICAL_REQUESTER_ALIASES = {
    "mr shameel": ("Mr. Shameel", "usr_dir_shameel"),
    "mr shaameel": ("Mr. Shameel", "usr_dir_shameel"),
    "shameel": ("Mr. Shameel", "usr_dir_shameel"),
    "shaameel": ("Mr. Shameel", "usr_dir_shameel"),
    "mohamed shaameel mohideen": ("Mr. Shameel", "usr_dir_shameel"),
    "mohamed shameel mohideen": ("Mr. Shameel", "usr_dir_shameel"),

    "mr hameez": ("Mr. Hameez", "usr_dir_hameez"),
    "hameez": ("Mr. Hameez", "usr_dir_hameez"),
    "mohamed hussain kariapper hameez": ("Mr. Hameez", "usr_dir_hameez"),

    "miss hemanthi": ("Miss Hemanthi", "usr_staff_hemanthi"),
    "ms hemanthi": ("Miss Hemanthi", "usr_staff_hemanthi"),
    "mrs hemanthi": ("Miss Hemanthi", "usr_staff_hemanthi"),
    "hemanthi": ("Miss Hemanthi", "usr_staff_hemanthi"),

    "muhammad zaharan": ("Muhammad Zaharan", "usr_admin_zaharan"),
    "zaharan": ("Muhammad Zaharan", "usr_admin_zaharan"),

    "mr azad": ("Mr. Azad", None),
    "mr gehan": ("Mr. Gehan", None),
    "mr firzan": ("Mr. Firzan", None),
}

def _requester_norm_key(val):
    cleaned = " ".join(str(val or "").strip().split()).lower()
    cleaned = re.sub(r"\b(mr|mrs|ms|miss|dr)\.\s*", r"\1 ", cleaned)
    return " ".join(cleaned.split())

def normalize_requester_info(raw_name, users_list=None):
    """
    Canonicalizes a task's requestedBy value and resolves its linked created user ID (if any).
    Preserves 'Self' as a distinct label without merging it into any user.
    """
    cleaned = " ".join(str(raw_name or "").strip().split())
    if not cleaned:
        return "", None

    key = _requester_norm_key(cleaned)
    if key == "self":
        return "Self", None

    active_users = users_list if isinstance(users_list, list) and len(users_list) > 0 else (USERS if isinstance(USERS, list) else [])

    alias = CANONICAL_REQUESTER_ALIASES.get(key)
    if alias:
        canon_name, preferred_uid = alias
        matched_uid = None
        if preferred_uid:
            for u in active_users:
                if u.get("id") == preferred_uid:
                    matched_uid = u.get("id")
                    break
        if not matched_uid:
            canon_key = _requester_norm_key(canon_name)
            for u in active_users:
                if _requester_norm_key(u.get("fullName")) == canon_key or _requester_norm_key(u.get("username")) == canon_key:
                    matched_uid = u.get("id")
                    break
        return canon_name, (matched_uid or preferred_uid)

    # Connect dynamically to any created portal user by fullName or username
    for u in active_users:
        fn_key = _requester_norm_key(u.get("fullName"))
        un_key = _requester_norm_key(u.get("username"))
        if (fn_key and fn_key == key) or (un_key and un_key == key):
            fn_alias = CANONICAL_REQUESTER_ALIASES.get(fn_key)
            canon = fn_alias[0] if fn_alias else " ".join(str(u.get("fullName") or u.get("username") or cleaned).strip().split())
            return canon, u.get("id")

    return cleaned, None

def normalize_requester_name(raw_name, users_list=None):
    canon, _ = normalize_requester_info(raw_name, users_list=users_list)
    return canon

def apply_canonical_requester_to_task(task, users_list=None):
    if not isinstance(task, dict):
        return False
    raw = task.get("requestedBy")
    if raw is None or not str(raw).strip():
        return False
    canon, uid = normalize_requester_info(raw, users_list=users_list)
    changed = False
    if canon and task.get("requestedBy") != canon:
        task["requestedBy"] = canon
        changed = True
    if uid:
        if task.get("requestedByUserId") != uid:
            task["requestedByUserId"] = uid
            changed = True
    else:
        if "requestedByUserId" in task and task.get("requestedByUserId") is not None:
            task["requestedByUserId"] = None
            changed = True
    return changed

def normalize_all_operations_requesters(ops_list, users_list=None):
    if not isinstance(ops_list, list):
        return 0
    changed_count = 0
    for t in ops_list:
        if apply_canonical_requester_to_task(t, users_list=users_list):
            changed_count += 1
    return changed_count

def build_requester_directory(users_list=None):
    active_users = users_list if isinstance(users_list, list) and len(users_list) > 0 else (USERS if isinstance(USERS, list) else [])
    directory = []
    for u in active_users:
        if not isinstance(u, dict) or not u.get("id"):
            continue
        full_name = (u.get("fullName") or u.get("username") or "").strip()
        canon_name, _ = normalize_requester_info(full_name, users_list=active_users)
        directory.append({
            "id": u.get("id"),
            "username": u.get("username", ""),
            "fullName": full_name,
            "canonicalName": canon_name or full_name,
            "role": u.get("role", "staff")
        })
    return directory

def auto_sync_latest_backup_to_data(force=False, target_dir=None, check_github=True):
    """
    Automatically detects the latest exported backup file in backup_files/
    and synchronizes users.json, operations.json, payroll_records.json,
    financial_records_active.json, financial_records.json, and customer_records_cache.json
    into target_dir (default DATA_DIR and repo data/).
    
    Ensures that Render deploys and free-tier instance loads/spin-ups always
    boot with the latest backup data.
    """
    # 1. Check if newer backup is available directly on GitHub Cloud (skipped during fast port-bind boot; runs in background)
    if check_github:
        try:
            gh_backup, gh_raw = fetch_latest_backup_from_github_api()
            if gh_backup and gh_raw:
                latest_path, latest_fname, local_backup = get_latest_backup_file_path()
                gh_ts = gh_backup.get("exportTimestamp", "")
                loc_ts = local_backup.get("exportTimestamp", "") if local_backup else ""
                if not local_backup or (gh_ts >= loc_ts and len(gh_backup.get("operations", [])) >= len(local_backup.get("operations", []))):
                    repo_backup_dir = os.path.join(BASE_DIR, "backup_files")
                    os.makedirs(repo_backup_dir, exist_ok=True)
                    with open(os.path.join(repo_backup_dir, "spillburg_portal_backup_latest.json"), "wb") as f:
                        f.write(gh_raw)
                    data_backups = os.path.join(DATA_DIR, "backups")
                    os.makedirs(data_backups, exist_ok=True)
                    with open(os.path.join(data_backups, "spillburg_portal_backup_latest.json"), "wb") as f:
                        f.write(gh_raw)
                    print(f"[DEPLOY_SYNC] Synced latest GitHub cloud backup into local storage ({gh_ts}).")
        except Exception as e:
            print(f"[DEPLOY_SYNC] Notice checking GitHub cloud backup: {e}")

    latest_path, latest_fname, backup_data = get_latest_backup_file_path()
    if not latest_path or not backup_data:
        print("[DEPLOY_SYNC] No valid backup files found in backup_files/ to synchronize.")
        return False

    targets = [DATA_DIR]
    default_repo_data = os.path.join(BASE_DIR, "data")
    if os.path.abspath(DATA_DIR) != os.path.abspath(default_repo_data):
        targets.append(default_repo_data)
    if target_dir and os.path.abspath(target_dir) not in [os.path.abspath(t) for t in targets]:
        targets.append(target_dir)

    is_render = bool(os.environ.get("RENDER")) or bool(os.environ.get("PORTAL_DATA_DIR")) or bool(os.environ.get("RENDER_INSTANCE_ID")) or bool(os.environ.get("RENDER_SERVICE_ID"))
    env_force = os.environ.get("FORCE_BACKUP_SYNC_ON_START", "").strip().lower() in ["true", "1", "yes"]

    synced_any = False
    for t_dir in targets:
        os.makedirs(t_dir, exist_ok=True)
        marker_file = os.path.join(t_dir, ".last_deployed_backup")
        meta_file = os.path.join(t_dir, ".last_deployed_backup_meta.json")
        last_applied = ""
        if os.path.exists(marker_file):
            try:
                with open(marker_file, "r", encoding="utf-8") as mf:
                    last_applied = mf.read().strip()
            except Exception:
                pass

        # Check existing operations count on disk
        ops_disk_path = os.path.join(t_dir, "operations.json")
        ops_disk_count = 0
        if os.path.exists(ops_disk_path):
            try:
                with open(ops_disk_path, "r", encoding="utf-8") as of:
                    ops_disk_count = len(json.load(of))
            except Exception:
                pass

        backup_ops = backup_data.get("operations", [])
        backup_users = backup_data.get("users", [])
        backup_payroll = backup_data.get("payroll", {})
        backup_fin = backup_data.get("financial_records", [])
        backup_customers = backup_data.get("customer_records", [])

        should_apply = (
            force or
            env_force or
            is_render or
            not os.path.exists(ops_disk_path) or
            last_applied != latest_fname or
            ops_disk_count < len(backup_ops)
        )

        if should_apply:
            try:
                # 1. users.json
                if backup_users and isinstance(backup_users, list):
                    with open(os.path.join(t_dir, "users.json"), "w", encoding="utf-8") as f:
                        json.dump(backup_users, f, indent=2, ensure_ascii=False)

                # 2. operations.json
                if backup_ops is not None and isinstance(backup_ops, list) and (force or len(backup_ops) >= ops_disk_count):
                    normalize_all_operations_requesters(backup_ops, backup_users if isinstance(backup_users, list) and backup_users else USERS)
                    with open(os.path.join(t_dir, "operations.json"), "w", encoding="utf-8") as f:
                        json.dump(backup_ops, f, indent=2, ensure_ascii=False)

                # 3. payroll_records.json
                if backup_payroll and isinstance(backup_payroll, dict):
                    with open(os.path.join(t_dir, "payroll_records.json"), "w", encoding="utf-8") as f:
                        json.dump(backup_payroll, f, indent=2, ensure_ascii=False)

                # 4. financial_records_active.json & financial_records.json
                if backup_fin and isinstance(backup_fin, list):
                    with open(os.path.join(t_dir, "financial_records_active.json"), "w", encoding="utf-8") as f:
                        json.dump(backup_fin, f, indent=2, ensure_ascii=False)
                    with open(os.path.join(t_dir, "financial_records.json"), "w", encoding="utf-8") as f:
                        json.dump(backup_fin, f, indent=2, ensure_ascii=False)

                # 5. customer_records_cache.json (if included in backup)
                if backup_customers and isinstance(backup_customers, list):
                    with open(os.path.join(t_dir, "customer_records_cache.json"), "w", encoding="utf-8") as f:
                        json.dump(backup_customers, f, indent=2, ensure_ascii=False)

                # 6. Write marker and diagnostic metadata file
                with open(marker_file, "w", encoding="utf-8") as mf:
                    mf.write(latest_fname)

                with open(meta_file, "w", encoding="utf-8") as mf:
                    json.dump({
                        "backupFile": latest_fname,
                        "backupPath": latest_path,
                        "exportTimestamp": backup_data.get("exportTimestamp", ""),
                        "appliedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                        "operationsCount": len(backup_ops),
                        "usersCount": len(backup_users),
                        "payrollPeriodsCount": len(backup_payroll.get("periods", [])) if isinstance(backup_payroll, dict) else 0,
                        "financialRecordsCount": len(backup_fin),
                        "customerRecordsCount": len(backup_customers) if isinstance(backup_customers, list) else 0,
                        "trigger": "render_cloud_sync" if is_render else ("force" if force else "auto_detected")
                    }, mf, indent=2, ensure_ascii=False)

                print(f"[DEPLOY_SYNC] Applied latest backup '{latest_fname}' to {t_dir}: {len(backup_ops)} tasks, {len(backup_users)} users, {len(backup_payroll.get('periods', [])) if isinstance(backup_payroll, dict) else 0} payroll periods, {len(backup_fin)} financial records.")
                synced_any = True
            except Exception as e:
                print(f"[DEPLOY_SYNC] Error applying backup to {t_dir}: {e}")

    # Synchronize in-memory caches if this is being called while the server is active
    if synced_any:
        try:
            sync_users_from_disk()
            sync_operations_from_disk()
            sync_payroll_from_disk()
            sync_financials_from_disk()
            if "customer_records" in backup_data and isinstance(backup_data["customer_records"], list):
                global CUSTOMER_RECORDS
                CUSTOMER_RECORDS = backup_data["customer_records"]
        except Exception:
            pass

    return synced_any

def bootstrap_persistent_data():
    """
    If DATA_DIR is configured to a persistent volume (e.g. /var/data on Render)
    and has not been seeded yet, copy all baseline data files from the project repo.
    Never overwrites existing files in DATA_DIR.
    """
    default_repo_data = os.path.join(BASE_DIR, "data")
    if os.path.abspath(DATA_DIR) == os.path.abspath(default_repo_data):
        return
    os.makedirs(DATA_DIR, exist_ok=True)
    for fname in ["users.json", "operations.json", "payroll_records.json", "financial_records.json", "financial_records_active.json", "customer_records_cache.json"]:
        src = os.path.join(default_repo_data, fname)
        dst = os.path.join(DATA_DIR, fname)
        if os.path.exists(src) and not os.path.exists(dst):
            try:
                shutil.copy2(src, dst)
                print(f"[BOOTSTRAP] Copied initial {fname} to persistent volume: {dst}")
            except Exception as e:
                print(f"[BOOTSTRAP] Warning copying {fname}: {e}")

def init_data(check_github=False):
    global USERS, OPERATIONS, FINANCIAL_RECORDS, CUSTOMER_RECORDS, PAYROLL_RECORDS
    auto_sync_latest_backup_to_data(force=False, check_github=check_github)
    bootstrap_persistent_data()
    sync_sessions_from_disk()

    existing_users = load_json_file("users.json", None)
    if not existing_users or not isinstance(existing_users, list) or len(existing_users) == 0:
        USERS = copy.deepcopy(DEFAULT_USERS)
        save_json_file("users.json", USERS)
        print(f"[INIT] Initialized default user format with {len(USERS)} accounts.")
    else:
        USERS = existing_users
        print(f"[INIT] Loaded {len(USERS)} user accounts from users.json (all user edits and additions preserved).")

    OPERATIONS = load_json_file("operations.json", [])
    norm_changed = normalize_all_operations_requesters(OPERATIONS, USERS)
    if norm_changed > 0:
        save_json_file("operations.json", OPERATIONS)
        print(f"[INIT] Normalized requestedBy & user links on {norm_changed} operations tasks.")
    print(f"[INIT] Loaded {len(OPERATIONS)} operations tasks from disk.")

    active_fin = os.path.join(DATA_DIR, "financial_records_active.json")
    if os.path.exists(active_fin):
        FINANCIAL_RECORDS = load_json_file("financial_records_active.json", [])
    else:
        FINANCIAL_RECORDS = load_json_file("financial_records.json", [])
        save_json_file("financial_records_active.json", FINANCIAL_RECORDS)
    
    # Initialize customer records from Access DB bridge
    sync_customer_records_from_access()
    print(f"[INIT] Active Cust DB: {CUSTOMER_DB_PATH}")

    # Initialize payroll records
    PAYROLL_RECORDS = load_json_file("payroll_records.json", {})
    print(f"[INIT] Storage Location: {DATA_DIR} (Persistent Engine: {'Enabled' if DATA_DIR != os.path.join(BASE_DIR, 'data') else 'Standard Active Directory'})")
    global SERVER_INITIALIZED
    SERVER_INITIALIZED = True
    print("[INIT] Real-time edit auto-sync active: debounced cloud persistence ready.")

def save_payroll_records():
    global PAYROLL_RECORDS
    save_json_file("payroll_records.json", PAYROLL_RECORDS)

def calculate_apit_tax(gross_lkr, include_decimals=False):
    g = float(gross_lkr or 0.0)
    if g <= 150000.0:
        val = 0.0
    elif g <= 191666.67:
        val = (g - 150000.0) * 0.06
    elif g <= 233333.33:
        val = g * 0.12 - 11500.0
    elif g <= 275000.0:
        val = g * 0.18 - 25500.0
    elif g <= 316666.67:
        val = g * 0.24 - 42000.0
    elif g <= 358333.33:
        val = g * 0.30 - 61000.0
    else:
        val = g * 0.36 - 94000.0
    return round(val, 2) if include_decimals else float(round(val))

def compute_employee_payroll(emp, exchange_rate, currency_mode='dual', include_decimals=False):
    def r_val(v):
        val = float(v or 0.0)
        return round(val, 2) if include_decimals else float(round(val))

    if currency_mode == 'single':
        raw_lkr_salary = float(emp.get('lkrSalary') or emp.get('baseSalaryLkr') or emp.get('lkrGross') or emp.get('earnedLkr') or emp.get('gbpSalary') or 0.0)
        lkr_salary = r_val(raw_lkr_salary)
        earned_lkr = lkr_salary
        lkr_gross = lkr_salary
        fixed_allowance = r_val(emp.get('fixedAllowance') or 0.0)
        special_allowance = r_val(emp.get('specialAllowance') or 0.0)
        total_gross_lkr = r_val(lkr_gross + fixed_allowance + special_allowance)
        
        no_pay_late = 0.0
        net_total_gross = total_gross_lkr
        
        # EPF & ETF are calculated strictly on Basic Salary (lkr_gross), excluding Fixed & Special Allowances
        epf8_lkr = r_val(lkr_gross * 0.08)
        epf12_lkr = r_val(lkr_gross * 0.12)
        etf3_lkr = r_val(lkr_gross * 0.03)
        
        if emp.get('apit') is not None and str(emp.get('apit')).strip() != '':
            apit = r_val(emp.get('apit'))
        else:
            apit = 0.0
            
        advance = r_val(emp.get('advance') or 0.0)
        loan = r_val(emp.get('loan') or 0.0)
        if emp.get('otherDeductions') is not None and str(emp.get('otherDeductions')).strip() != '':
            other_deductions = r_val(emp.get('otherDeductions'))
        else:
            other_deductions = r_val(advance + loan)
        
        total_deductions = r_val(epf8_lkr + apit + other_deductions)
        net_salary_lkr = r_val(net_total_gross - total_deductions)
        total_employer_lkr = r_val(total_gross_lkr + epf12_lkr + etf3_lkr - other_deductions)
        
        return {
            **emp,
            'rawLkrSalary': raw_lkr_salary,
            'rawGbpSalary': 0.0,
            'rawEarnedGbp': 0.0,
            'lkrSalary': lkr_salary,
            'earnedLkr': earned_lkr,
            'earnedSalaryLkr': total_gross_lkr,
            'gbpSalary': 0.0,
            'earnedGbp': 0.0,
            'totalEarnedGbp': 0.0,
            'fixedAllowanceGbp': 0.0,
            'specialAllowanceGbp': 0.0,
            'otherDeductionsGbp': 0.0,
            'epf12Gbp': 0.0,
            'etf3Gbp': 0.0,
            'totalGbp': 0.0,
            'lkrGross': lkr_gross,
            'fixedAllowance': fixed_allowance,
            'specialAllowance': special_allowance,
            'totalGrossLkr': total_gross_lkr,
            'noPayLate': no_pay_late,
            'netTotalGross': net_total_gross,
            'epf8Lkr': epf8_lkr,
            'epf12Lkr': epf12_lkr,
            'epf20Lkr': r_val(epf8_lkr + epf12_lkr),
            'etf3Lkr': etf3_lkr,
            'totalEmployerLkr': total_employer_lkr,
            'apit': apit,
            'advance': advance,
            'loan': loan,
            'otherDeductions': other_deductions,
            'totalDeductions': total_deductions,
            'netSalaryLkr': net_salary_lkr
        }
    else:
        raw_gbp_salary = float(emp.get('gbpSalary') or 0.0)
        raw_earned_gbp = float(emp.get('earnedGbp') if (emp.get('earnedGbp') is not None and str(emp.get('earnedGbp')).strip() != '') else raw_gbp_salary)
        gbp_salary = r_val(raw_gbp_salary)
        earned_gbp = r_val(raw_earned_gbp)
        rate = float(exchange_rate or 440.0)
        
        fixed_allowance = r_val(emp.get('fixedAllowance') or 0.0)
        special_allowance = r_val(emp.get('specialAllowance') or 0.0)
        fixed_allowance_gbp = r_val(fixed_allowance / rate) if rate else 0.0
        special_allowance_gbp = r_val(special_allowance / rate) if rate else 0.0
        total_earned_gbp = r_val(earned_gbp + fixed_allowance_gbp + special_allowance_gbp)
        
        # EPF & ETF are calculated strictly on Basic Salary (raw_earned_gbp / lkr_gross), excluding Fixed & Special Allowances
        epf12_gbp = r_val(raw_earned_gbp * 0.12)
        etf3_gbp = r_val(raw_earned_gbp * 0.03)
        
        lkr_gross = r_val(raw_earned_gbp * rate)
        total_gross_lkr = r_val(lkr_gross + fixed_allowance + special_allowance)
        
        no_pay_late = 0.0
        net_total_gross = total_gross_lkr
        
        epf8_lkr = r_val(lkr_gross * 0.08)
        epf12_lkr = r_val(lkr_gross * 0.12)
        etf3_lkr = r_val(lkr_gross * 0.03)
        
        if emp.get('apit') is not None and str(emp.get('apit')).strip() != '':
            apit = r_val(emp.get('apit'))
        else:
            apit = 0.0
            
        advance = r_val(emp.get('advance') or 0.0)
        loan = r_val(emp.get('loan') or 0.0)
        if emp.get('otherDeductions') is not None and str(emp.get('otherDeductions')).strip() != '':
            other_deductions = r_val(emp.get('otherDeductions'))
        else:
            other_deductions = r_val(advance + loan)
        
        other_deductions_gbp = r_val(other_deductions / rate) if rate else 0.0
        total_gbp = r_val(total_earned_gbp + epf12_gbp + etf3_gbp - other_deductions_gbp)
        
        total_deductions = r_val(epf8_lkr + apit + other_deductions)
        net_salary_lkr = r_val(net_total_gross - total_deductions)
        total_employer_lkr = r_val(total_gross_lkr + epf12_lkr + etf3_lkr - other_deductions)
        
        return {
            **emp,
            'rawGbpSalary': raw_gbp_salary,
            'rawEarnedGbp': raw_earned_gbp,
            'rawLkrSalary': 0.0,
            'gbpSalary': gbp_salary,
            'earnedGbp': earned_gbp,
            'totalEarnedGbp': total_earned_gbp,
            'fixedAllowanceGbp': fixed_allowance_gbp,
            'specialAllowanceGbp': special_allowance_gbp,
            'otherDeductionsGbp': other_deductions_gbp,
            'epf12Gbp': epf12_gbp,
            'etf3Gbp': etf3_gbp,
            'totalGbp': total_gbp,
            'lkrGross': lkr_gross,
            'earnedSalaryLkr': total_gross_lkr,
            'fixedAllowance': fixed_allowance,
            'specialAllowance': special_allowance,
            'totalGrossLkr': total_gross_lkr,
            'noPayLate': no_pay_late,
            'netTotalGross': net_total_gross,
            'epf8Lkr': epf8_lkr,
            'epf12Lkr': epf12_lkr,
            'epf20Lkr': r_val(epf8_lkr + epf12_lkr),
            'etf3Lkr': etf3_lkr,
            'totalEmployerLkr': total_employer_lkr,
            'apit': apit,
            'advance': advance,
            'loan': loan,
            'otherDeductions': other_deductions,
            'totalDeductions': total_deductions,
            'netSalaryLkr': net_salary_lkr
        }

def enrich_payroll_period(period, include_decimals_override=None):
    rate = float(period.get('exchangeRate', 440.0) or 440.0)
    employees = period.get('employees', [])
    computed_emps = []

    # Check company currency mode & decimal preference
    comp_id = period.get('companyId')
    comp = {}
    if comp_id and "companies" in PAYROLL_RECORDS:
        comp = next((c for c in PAYROLL_RECORDS["companies"] if c.get("id") == comp_id), {})
    currency_mode = comp.get("currencyMode") or period.get("currencyMode") or "dual"

    if include_decimals_override is not None:
        include_decimals = bool(include_decimals_override)
    elif period.get("includeDecimals") is not None:
        include_decimals = bool(period.get("includeDecimals"))
    elif comp.get("includeDecimals") is not None:
        include_decimals = bool(comp.get("includeDecimals"))
    else:
        include_decimals = False

    def r_tot(v):
        val = float(v or 0.0)
        return round(val, 2) if include_decimals else float(round(val))
    
    sum_gbp_salary = 0.0
    sum_earned_gbp = 0.0
    sum_total_earned_gbp = 0.0
    sum_fixed_allowance_gbp = 0.0
    sum_special_allowance_gbp = 0.0
    sum_epf12_gbp = 0.0
    sum_etf3_gbp = 0.0
    sum_total_gbp = 0.0
    sum_lkr_gross = 0.0
    sum_total_gross_lkr = 0.0
    sum_fixed_allowance_lkr = 0.0
    sum_special_allowance_lkr = 0.0
    sum_epf8_lkr = 0.0
    sum_epf12_lkr = 0.0
    sum_etf3_lkr = 0.0
    sum_apit_lkr = 0.0
    sum_deductions_lkr = 0.0
    sum_net_salary_lkr = 0.0
    sum_other_deductions_lkr = 0.0
    sum_other_deductions_gbp = 0.0
    
    for emp in employees:
        c = compute_employee_payroll(emp, rate, currency_mode, include_decimals=include_decimals)
        computed_emps.append(c)
        sum_gbp_salary += c.get('gbpSalary', 0.0)
        sum_earned_gbp += c.get('earnedGbp', 0.0)
        sum_total_earned_gbp += c.get('totalEarnedGbp', 0.0)
        sum_fixed_allowance_gbp += c.get('fixedAllowanceGbp', 0.0)
        sum_special_allowance_gbp += c.get('specialAllowanceGbp', 0.0)
        sum_other_deductions_gbp += c.get('otherDeductionsGbp', 0.0)
        sum_epf12_gbp += c.get('epf12Gbp', 0.0)
        sum_etf3_gbp += c.get('etf3Gbp', 0.0)
        sum_total_gbp += c.get('totalGbp', 0.0)
        sum_lkr_gross += c.get('lkrGross', 0.0)
        sum_total_gross_lkr += c.get('totalGrossLkr', 0.0)
        sum_fixed_allowance_lkr += c.get('fixedAllowance', 0.0)
        sum_special_allowance_lkr += c.get('specialAllowance', 0.0)
        sum_epf8_lkr += c.get('epf8Lkr', 0.0)
        sum_epf12_lkr += c.get('epf12Lkr', 0.0)
        sum_etf3_lkr += c.get('etf3Lkr', 0.0)
        sum_apit_lkr += c.get('apit', 0.0)
        sum_deductions_lkr += c.get('totalDeductions', 0.0)
        sum_net_salary_lkr += c.get('netSalaryLkr', 0.0)
        sum_other_deductions_lkr += c.get('otherDeductions', 0.0)
        
    enriched = copy.deepcopy(period)
    enriched['currencyMode'] = currency_mode
    enriched['isSingleCurrency'] = (currency_mode == 'single')
    enriched['includeDecimals'] = include_decimals
    if enriched.get('epfRegNo') is None and comp.get('epfRegNo'):
        enriched['epfRegNo'] = comp.get('epfRegNo')
    if enriched.get('etfRegNo') is None and comp.get('etfRegNo'):
        enriched['etfRegNo'] = comp.get('etfRegNo')
    if enriched.get('phone') is None and comp.get('phone'):
        enriched['phone'] = comp.get('phone')
    if enriched.get('email') is None and comp.get('email'):
        enriched['email'] = comp.get('email')
    if enriched.get('epfExtraMembers') is None and comp.get('epfExtraMembers') is not None:
        enriched['epfExtraMembers'] = copy.deepcopy(comp.get('epfExtraMembers'))
    if enriched.get('etfExtraMembers') is None and comp.get('etfExtraMembers') is not None:
        enriched['etfExtraMembers'] = copy.deepcopy(comp.get('etfExtraMembers'))
    enriched['employees'] = computed_emps
    enriched['totals'] = {
        'totalEmployees': len(computed_emps),
        'sumGbpSalary': r_tot(sum_gbp_salary),
        'sumEarnedGbp': r_tot(sum_earned_gbp),
        'sumTotalEarnedGbp': r_tot(sum_total_earned_gbp),
        'sumFixedAllowanceGbp': r_tot(sum_fixed_allowance_gbp),
        'sumSpecialAllowanceGbp': r_tot(sum_special_allowance_gbp),
        'sumOtherDeductionsGbp': r_tot(sum_other_deductions_gbp),
        'sumEpf12Gbp': r_tot(sum_epf12_gbp),
        'sumEtf3Gbp': r_tot(sum_etf3_gbp),
        'sumTotalGbp': r_tot(sum_total_gbp),
        'sumLkrGross': r_tot(sum_lkr_gross),
        'sumTotalGrossLkr': r_tot(sum_total_gross_lkr),
        'sumGrossSalaryLkr': r_tot(sum_total_gross_lkr),
        'sumFixedAllowanceLkr': r_tot(sum_fixed_allowance_lkr),
        'sumSpecialAllowanceLkr': r_tot(sum_special_allowance_lkr),
        'sumEpf8Lkr': r_tot(sum_epf8_lkr),
        'sumEpf12Lkr': r_tot(sum_epf12_lkr),
        'sumEtf3Lkr': r_tot(sum_etf3_lkr),
        'sumTotalEmployerLkr': r_tot(sum_lkr_gross + sum_fixed_allowance_lkr + sum_special_allowance_lkr + sum_epf12_lkr + sum_etf3_lkr - sum_other_deductions_lkr),
        'sumApitLkr': r_tot(sum_apit_lkr),
        'sumOtherDeductionsLkr': r_tot(sum_other_deductions_lkr),
        'sumDeductionsLkr': r_tot(sum_deductions_lkr),
        'sumNetSalaryLkr': r_tot(sum_net_salary_lkr)
    }
    return enriched

def get_latest_payroll_period(periods):
    """
    Returns the most recently created / latest chronological payroll period.
    Evaluates:
    1. Explicit createdAt ISO timestamp
    2. Parsed letterDate (DD.MM.YYYY)
    3. Parsed month string (Month YYYY)
    4. Index position in periods list (most recently appended)
    """
    if not periods:
        return None
    if len(periods) == 1:
        return periods[0]

    def parse_period_sort_key(p):
        if not p:
            return (0, "")
        c_at = p.get("createdAt")
        if c_at and isinstance(c_at, str):
            return (1, c_at.strip())
        ld = p.get("letterDate")
        if ld and isinstance(ld, str):
            try:
                parts = [int(x) for x in ld.strip().split(".")]
                if len(parts) == 3:
                    return (1, f"{parts[2]:04d}-{parts[1]:02d}-{parts[0]:02d}")
            except Exception:
                pass
        m = p.get("month")
        if m and isinstance(m, str):
            try:
                dt = datetime.datetime.strptime(m.strip(), "%B %Y")
                return (1, dt.strftime("%Y-%m-%d"))
            except Exception:
                pass
        return (0, "")

    indexed = list(enumerate(periods))
    indexed.sort(key=lambda item: (parse_period_sort_key(item[1]), item[0]), reverse=True)
    return indexed[0][1]

def generate_payroll_csv(enriched_period, company_info=None):
    comp = company_info or {}
    currency_mode = comp.get("currencyMode") or enriched_period.get("currencyMode") or "dual"
    base_curr = comp.get("foreignCurrency") or enriched_period.get("baseCurrency") or "GBP"
    month = enriched_period.get("month", "Period")
    rate = enriched_period.get("exchangeRate", 440.0)
    employees = enriched_period.get("employees", [])
    totals = enriched_period.get("totals", {})

    if enriched_period.get("includeDecimals") is not None:
        include_decimals = bool(enriched_period.get("includeDecimals"))
    elif comp.get("includeDecimals") is not None:
        include_decimals = bool(comp.get("includeDecimals"))
    else:
        include_decimals = False

    def fmt_n(v):
        val = float(v or 0.0)
        return f"{val:.2f}" if include_decimals else f"{int(round(val))}"

    lines = []
    if currency_mode == "dual":
        lines.append(f'SALARY SHEET (IN {base_curr}) - {month.upper()}')
        lines.append(f'No,Employee Name,POSITION,{base_curr} Salary,Fixed Allowance ({base_curr}),Special Allowance ({base_curr}),Working Days,Earned Salary ({base_curr}),EPF (12%),ETF (3%),Total Employer Cost ({base_curr}),BANK ACCOUNT NO,TIN NO,IDNO,Date Joined')
        for e in employees:
            bank_str = f"{e.get('bankAccountNo','')}({e.get('bankCode','')})" if e.get('bankCode') else str(e.get('bankAccountNo',''))
            lines.append(f'"{e.get("no","")}","{str(e.get("name","")).upper()}","{e.get("position","")}",{fmt_n(e.get("gbpSalary",0))},{fmt_n(e.get("fixedAllowanceGbp",0))},{fmt_n(e.get("specialAllowanceGbp",0))},"{e.get("workDays","")}",{fmt_n(e.get("totalEarnedGbp", e.get("earnedGbp",0)))},{fmt_n(e.get("epf12Gbp",0))},{fmt_n(e.get("etf3Gbp",0))},{fmt_n(e.get("totalGbp",0))},"{bank_str}","{e.get("tinNo","")}","{e.get("idNo","")}","{e.get("dateJoined","")}"')
        lines.append(f',,,{fmt_n(totals.get("sumGbpSalary",0))},{fmt_n(totals.get("sumFixedAllowanceGbp",0))},{fmt_n(totals.get("sumSpecialAllowanceGbp",0))},,{fmt_n(totals.get("sumTotalEarnedGbp", totals.get("sumEarnedGbp",0)))},{fmt_n(totals.get("sumEpf12Gbp",0))},{fmt_n(totals.get("sumEtf3Gbp",0))},{fmt_n(totals.get("sumTotalGbp",0))},,,,')
        lines.append('')
        lines.append(f'Checked by: {enriched_period.get("checkedBy","")},{enriched_period.get("checkedTitle","Accountant")},,,Authorized by: {enriched_period.get("authorizedSignatory","")},{enriched_period.get("authorizedCompany","")}')
        lines.append('')
        rate_disp = int(rate) if rate == int(rate) else rate
        lines.append(f'SALARY SHEET (IN LKR) - {month.upper()} @ {rate_disp}')
        lines.append(f'No,Employee Name,POSITION,{base_curr} Salary,Working Days,Earned Base ({base_curr}),Basic Salary (LKR),Fixed Allowance (LKR),Special Allowance (LKR),Earned Salary (LKR),EPF 8%,EPF12%,ETF 3%,APIT,Other Deductions,Net Remittance (LKR)')
        for e in employees:
            lines.append(f'"{e.get("no","")}","{str(e.get("name","")).upper()}","{e.get("position","")}",{fmt_n(e.get("gbpSalary",0))},"{e.get("workDays","")}",{fmt_n(e.get("earnedGbp",0))},{fmt_n(e.get("lkrGross",0))},{fmt_n(e.get("fixedAllowance",0))},{fmt_n(e.get("specialAllowance",0))},{fmt_n(e.get("totalGrossLkr", e.get("lkrGross",0)))},{fmt_n(e.get("epf8Lkr",0))},{fmt_n(e.get("epf12Lkr",0))},{fmt_n(e.get("etf3Lkr",0))},{fmt_n(e.get("apit",0))},{fmt_n(e.get("otherDeductions",0))},{fmt_n(e.get("netSalaryLkr",0))}')
        lines.append(f',,,{fmt_n(totals.get("sumGbpSalary",0))},,{fmt_n(totals.get("sumEarnedGbp",0))},{fmt_n(totals.get("sumLkrGross",0))},{fmt_n(totals.get("sumFixedAllowanceLkr",0))},{fmt_n(totals.get("sumSpecialAllowanceLkr",0))},{fmt_n(totals.get("sumTotalGrossLkr", totals.get("sumLkrGross",0)))},{fmt_n(totals.get("sumEpf8Lkr",0))},{fmt_n(totals.get("sumEpf12Lkr",0))},{fmt_n(totals.get("sumEtf3Lkr",0))},{fmt_n(totals.get("sumApitLkr",0))},{fmt_n(totals.get("sumOtherDeductionsLkr",0))},{fmt_n(totals.get("sumNetSalaryLkr",0))}')
    else:
        lines.append(f'SALARY SHEET (IN LKR) - {month.upper()}')
        lines.append('No,Employee Name,POSITION,Basic Salary (LKR),Fixed Allowance (LKR),Special Allowance (LKR),Working Days,Earned Salary (LKR),EPF 8%,EPF 12%,ETF 3%,APIT,Other Deductions,Net Remittance (LKR),BANK ACCOUNT NO,TIN NO,IDNO,Date Joined')
        for e in employees:
            bank_str = f"{e.get('bankAccountNo','')}({e.get('bankCode','')})" if e.get('bankCode') else str(e.get('bankAccountNo',''))
            base_sal = e.get("lkrSalary") or e.get("baseSalaryLkr") or e.get("lkrGross", 0)
            lines.append(f'"{e.get("no","")}","{str(e.get("name","")).upper()}","{e.get("position","")}",{fmt_n(base_sal)},{fmt_n(e.get("fixedAllowance",0))},{fmt_n(e.get("specialAllowance",0))},"{e.get("workDays","")}",{fmt_n(e.get("totalGrossLkr", e.get("lkrGross",0)))},{fmt_n(e.get("epf8Lkr",0))},{fmt_n(e.get("epf12Lkr",0))},{fmt_n(e.get("etf3Lkr",0))},{fmt_n(e.get("apit",0))},{fmt_n(e.get("otherDeductions",0))},{fmt_n(e.get("netSalaryLkr",0))},"{bank_str}","{e.get("tinNo","")}","{e.get("idNo","")}","{e.get("dateJoined","")}"')
        lines.append(f',,,{fmt_n(totals.get("sumLkrGross",0))},{fmt_n(totals.get("sumFixedAllowanceLkr",0))},{fmt_n(totals.get("sumSpecialAllowanceLkr",0))},,{fmt_n(totals.get("sumTotalGrossLkr", totals.get("sumLkrGross",0)))},{fmt_n(totals.get("sumEpf8Lkr",0))},{fmt_n(totals.get("sumEpf12Lkr",0))},{fmt_n(totals.get("sumEtf3Lkr",0))},{fmt_n(totals.get("sumApitLkr",0))},{fmt_n(totals.get("sumOtherDeductionsLkr",0))},{fmt_n(totals.get("sumNetSalaryLkr",0))},,,,')
        lines.append('')
        lines.append(f'Checked by: {enriched_period.get("checkedBy","")},{enriched_period.get("checkedTitle","Accountant")},,,Authorized by: {enriched_period.get("authorizedSignatory","")},{enriched_period.get("authorizedCompany","")}')
    return '\n'.join(lines)


def extract_month_from_tasked_date(date_str):
    if not date_str:
        return None
    s = str(date_str).strip()
    month_map = {
        "jan": ("jan", "january"),
        "feb": ("feb", "february"),
        "mar": ("mar", "march"),
        "apr": ("apr", "april"),
        "may": ("may", "may"),
        "jun": ("jun", "june"),
        "jul": ("jul", "july"),
        "aug": ("aug", "august"),
        "sep": ("sep", "september"),
        "oct": ("oct", "october"),
        "nov": ("nov", "november"),
        "dec": ("dec", "december"),
    }
    # Pattern: DD-MMM-YYYY or D-MMM-YYYY (e.g. 03-Sep-2026)
    m1 = re.match(r"^(\d{1,2})-([A-Za-z]{3})-(\d{4})$", s)
    if m1:
        mon = m1.group(2).lower()
        if mon in month_map:
            return month_map[mon]
    # Pattern: YYYY-MM-DD
    m2 = re.match(r"^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})", s)
    num_to_mon = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
    if m2:
        idx = int(m2.group(2)) - 1
        if 0 <= idx < 12:
            return month_map[num_to_mon[idx]]
    # Pattern: DD/MM/YYYY or DD-MM-YYYY
    m3 = re.match(r"^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})", s)
    if m3:
        idx = int(m3.group(2)) - 1
        if 0 <= idx < 12:
            return month_map[num_to_mon[idx]]
    s_lower = s.lower()
    for short_m, names in month_map.items():
        if names[0] in s_lower or names[1] in s_lower:
            return names
    return None

def extract_year_from_tasked_date(date_str):
    if not date_str:
        return None
    s = str(date_str).strip()
    # Pattern: DD-MMM-YYYY or D-MMM-YYYY (e.g. 03-Sep-2026)
    m1 = re.match(r"^(\d{1,2})-([A-Za-z]{3})-(\d{4})$", s)
    if m1:
        return m1.group(3)
    # Pattern: YYYY-MM-DD or YYYY/MM/DD
    m2 = re.match(r"^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})", s)
    if m2:
        return m2.group(1)
    # Pattern: DD/MM/YYYY or DD-MM-YYYY
    m3 = re.match(r"^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})", s)
    if m3:
        return m3.group(3)
    m4 = re.search(r"\b(20\d\d)\b", s)
    if m4:
        return m4.group(1)
    return None


def parse_date_to_object(date_str):
    if not date_str:
        return None
    s = str(date_str).strip()
    month_map = {
        'jan': 1, 'feb': 2, 'mar': 3, 'apr': 4, 'may': 5, 'jun': 6,
        'jul': 7, 'aug': 8, 'sep': 9, 'oct': 10, 'nov': 11, 'dec': 12
    }
    # Pattern: DD-MMM-YYYY or D-MMM-YYYY (e.g. 03-Sep-2026)
    m1 = re.match(r"^(\d{1,2})-([A-Za-z]{3})-(\d{4})$", s)
    if m1:
        d = int(m1.group(1))
        m = month_map.get(m1.group(2).lower())
        y = int(m1.group(3))
        if m:
            try: return datetime.date(y, m, d)
            except ValueError: pass
    # Pattern: YYYY-MM-DD or YYYY/MM/DD
    m2 = re.match(r"^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})", s)
    if m2:
        try: return datetime.date(int(m2.group(1)), int(m2.group(2)), int(m2.group(3)))
        except ValueError: pass
    # Pattern: DD/MM/YYYY or DD-MM-YYYY
    m3 = re.match(r"^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})", s)
    if m3:
        try: return datetime.date(int(m3.group(3)), int(m3.group(2)), int(m3.group(1)))
        except ValueError: pass
    return None


def format_date_standard(dt):
    if not dt or not isinstance(dt, (datetime.date, datetime.datetime)):
        return ""
    months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    return f"{dt.day:02d}-{months[dt.month - 1]}-{dt.year}"


def parse_cost_amount(cost_str):
    if not cost_str:
        return 0.0
    s = str(cost_str).replace("Rs.", "").replace("Rs", "").replace(",", "").strip()
    m = re.search(r"([0-9]+(?:\.[0-9]+)?)", s)
    return float(m.group(1)) if m else 0.0


def build_operations_period_report(base_tasks, period_type="monthly", date_param=None, start_date_param=None, end_date_param=None, month_param=None, year_param=None, week_offset=0, workstream_param=None, search_param=None):
    today = datetime.date(2026, 10, 15)
    if workstream_param:
        base_tasks = [t for t in base_tasks if (t.get("workstream") or "").lower() == workstream_param.lower()]
    if search_param:
        q = search_param.lower().strip()
        base_tasks = [t for t in base_tasks if q in (t.get("title") or "").lower() or q in (t.get("notes") or "").lower() or q in (t.get("requestedBy") or "").lower()]

    period_type = (period_type or "monthly").lower().strip()
    
    # 1. Determine period date boundaries
    if period_type == "daily":
        ref_d = parse_date_to_object(date_param) if date_param else today
        if not ref_d: ref_d = today
        start_date = ref_d
        end_date = ref_d
        period_label = f"Daily Report: {format_date_standard(start_date)}"
    elif period_type == "weekly":
        ref_d = parse_date_to_object(date_param) if date_param else today
        if not ref_d: ref_d = today
        try:
            offset_days = int(week_offset) * 7
            ref_d = ref_d + datetime.timedelta(days=offset_days)
        except Exception:
            pass
        day_of_week = ref_d.weekday() # 0 = Monday, 6 = Sunday
        start_date = ref_d - datetime.timedelta(days=day_of_week)
        end_date = start_date + datetime.timedelta(days=6)
        period_label = f"Weekly Report: {format_date_standard(start_date)} to {format_date_standard(end_date)}"
    elif period_type == "custom":
        start_date = parse_date_to_object(start_date_param) if start_date_param else None
        end_date = parse_date_to_object(end_date_param) if end_date_param else None
        if not start_date and not end_date:
            start_date = datetime.date(today.year, today.month, 1)
            end_date = today
        elif not start_date:
            start_date = end_date - datetime.timedelta(days=30)
        elif not end_date:
            end_date = start_date + datetime.timedelta(days=30)
        period_label = f"Custom Report: {format_date_standard(start_date)} to {format_date_standard(end_date)}"
    else: # monthly
        y = int(year_param) if year_param and str(year_param).isdigit() else today.year
        month_map = {'jan': 1, 'feb': 2, 'mar': 3, 'apr': 4, 'may': 5, 'jun': 6,
                     'jul': 7, 'aug': 8, 'sep': 9, 'oct': 10, 'nov': 11, 'dec': 12}
        m = today.month
        if month_param:
            mp = str(month_param).lower().strip()
            if mp.isdigit() and 1 <= int(mp) <= 12:
                m = int(mp)
            elif mp[:3] in month_map:
                m = month_map[mp[:3]]

        start_date = datetime.date(y, m, 1)
        if m == 12:
            end_date = datetime.date(y, 12, 31)
        else:
            end_date = datetime.date(y, m + 1, 1) - datetime.timedelta(days=1)
        months_full = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
        period_label = f"Monthly Report: {months_full[m-1]} {y}"

    # 2. Categorize tasks
    tasked_in_p = []
    completed_in_p = []
    in_prog_in_p = []
    pending_in_p = []
    on_hold_in_p = []
    all_in_p = []

    for t in base_tasks:
        td = parse_date_to_object(t.get("taskedDate"))
        cd = parse_date_to_object(t.get("completedDate"))
        st = (t.get("status") or "").strip().lower()

        # Check if completed strictly before this period began
        completed_before = False
        if cd and cd < start_date:
            completed_before = True
        elif not cd and st == "completed" and td and td < start_date:
            completed_before = True

        if completed_before:
            continue

        is_tasked = (td is not None and start_date <= td <= end_date)
        is_completed = ((cd is not None and start_date <= cd <= end_date) or (not cd and st == "completed" and is_tasked))
        is_in_prog = (st == "in progress" and (td is None or td <= end_date))
        is_pending = (st == "pending" and (td is None or td <= end_date))
        is_on_hold = (st == "on hold" and (td is None or td <= end_date))

        t_copy = dict(t)
        t_copy["isTaskedInPeriod"] = is_tasked
        t_copy["isCompletedInPeriod"] = is_completed
        t_copy["isInProgressInPeriod"] = is_in_prog
        t_copy["isPendingInPeriod"] = is_pending
        t_copy["isOnHoldInPeriod"] = is_on_hold

        if is_tasked: tasked_in_p.append(t_copy)
        if is_completed: completed_in_p.append(t_copy)
        if is_in_prog: in_prog_in_p.append(t_copy)
        if is_pending: pending_in_p.append(t_copy)
        if is_on_hold: on_hold_in_p.append(t_copy)

        if is_tasked or is_completed or is_in_prog or is_pending or is_on_hold:
            all_in_p.append(t_copy)

    total_count = len(all_in_p)
    comp_count = len(completed_in_p)
    eff_rate = round((comp_count / total_count * 100), 1) if total_count else 0.0
    total_cost = sum(parse_cost_amount(t.get("estimatedCost")) for t in all_in_p)

    # Workstream breakdown
    ws_counts = {}
    for t in all_in_p:
        ws = t.get("workstream") or "General"
        ws_counts[ws] = ws_counts.get(ws, 0) + 1

    # Priority breakdown
    pri_counts = {}
    for t in all_in_p:
        pri = t.get("priority") or "Medium"
        pri_counts[pri] = pri_counts.get(pri, 0) + 1

    # Requester breakdown
    req_counts = {}
    for t in all_in_p:
        req = t.get("requestedBy") or "Management"
        req_counts[req] = req_counts.get(req, 0) + 1

    return {
        "period": {
            "type": period_type,
            "label": period_label,
            "startDate": format_date_standard(start_date),
            "endDate": format_date_standard(end_date),
            "startISO": start_date.isoformat(),
            "endISO": end_date.isoformat(),
            "generatedAt": time.strftime("%Y-%m-%d %H:%M:%S")
        },
        "summary": {
            "total": total_count,
            "taskedCount": len(tasked_in_p),
            "completedCount": comp_count,
            "inProgressCount": len(in_prog_in_p),
            "pendingCount": len(pending_in_p),
            "onHoldCount": len(on_hold_in_p),
            "completionRate": eff_rate,
            "totalEstimatedCost": total_cost,
            "formattedTotalCost": f"Rs. {total_cost:,.2f}"
        },
        "workstreams": ws_counts,
        "priorities": pri_counts,
        "requesters": req_counts,
        "tasked": tasked_in_p,
        "completed": completed_in_p,
        "inProgress": in_prog_in_p,
        "pending": pending_in_p,
        "onHold": on_hold_in_p,
        "allTasks": all_in_p
    }


def init_sqlite_db():
    os.makedirs(os.path.dirname(SQLITE_CUSTOMER_DB), exist_ok=True)
    conn = sqlite3.connect(SQLITE_CUSTOMER_DB)
    c = conn.cursor()
    c.execute("""
        CREATE TABLE IF NOT EXISTS file_register (
            no TEXT PRIMARY KEY,
            registration_no TEXT,
            company_name TEXT,
            type TEXT,
            category TEXT,
            cupboard TEXT,
            box_no TEXT,
            date_of_incorporation TEXT
        )
    """)
    conn.commit()

    c.execute("SELECT COUNT(*) FROM file_register")
    count = c.fetchone()[0]
    if count == 0:
        cache_path = os.path.join(DATA_DIR, "customer_records_cache.json")
        records = []
        if os.path.exists(cache_path):
            records = load_json_file("customer_records_cache.json", [])
        for r in records:
            c.execute("""
                INSERT OR REPLACE INTO file_register (no, registration_no, company_name, type, category, cupboard, box_no, date_of_incorporation)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                str(r.get("No", "")),
                r.get("Registration No", ""),
                r.get("Company Name", ""),
                r.get("Type", ""),
                r.get("Category", ""),
                r.get("Cupboard", ""),
                r.get("Box No", ""),
                r.get("Date of Incorporation", "")
            ))
        conn.commit()
    conn.close()

def query_sqlite(action, payload=None):
    init_sqlite_db()
    conn = sqlite3.connect(SQLITE_CUSTOMER_DB)
    conn.row_factory = sqlite3.Row
    c = conn.cursor()

    try:
        if action == "GetRecords":
            c.execute("SELECT no as [No], registration_no as [Registration No], company_name as [Company Name], type as [Type], category as [Category], cupboard as [Cupboard], box_no as [Box No], date_of_incorporation as [Date of Incorporation] FROM file_register WHERE company_name IS NOT NULL AND company_name != '' ORDER BY company_name ASC")
            rows = [dict(r) for r in c.fetchall()]
            return {"success": True, "total": len(rows), "records": rows}

        elif action == "GetStats":
            c.execute("SELECT type, cupboard, company_name FROM file_register WHERE company_name IS NOT NULL AND company_name != ''")
            rows = c.fetchall()
            orig = sum(1 for r in rows if "original" in (r["type"] or "").lower())
            copy = sum(1 for r in rows if "copy" in (r["type"] or "").lower() or "customer" in (r["type"] or "").lower())
            cupboards = list(set(r["cupboard"] for r in rows if r["cupboard"]))
            companies = list(set(r["company_name"] for r in rows if r["company_name"]))
            return {
                "success": True,
                "totalRecords": len(rows),
                "originalCount": orig,
                "copyCount": copy,
                "uniqueCompaniesCount": len(companies),
                "cupboards": sorted(cupboards)
            }

        elif action == "AddRecord":
            data = payload or {}
            rec_no = str(data.get("No")) if data.get("No") else None
            if not rec_no:
                c.execute("SELECT no FROM file_register")
                nums = [int(r[0]) for r in c.fetchall() if r[0] and r[0].isdigit()]
                rec_no = str(max(nums, default=0) + 1)
            c.execute("""
                INSERT INTO file_register (no, registration_no, company_name, type, category, cupboard, box_no, date_of_incorporation)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                rec_no,
                data.get("Registration No", data.get("regNo", "")),
                data.get("Company Name", data.get("companyName", "")),
                data.get("Type", "Customer Files"),
                data.get("Category", "Customer Files"),
                data.get("Cupboard", "Cupboard 2"),
                data.get("Box No", data.get("boxNo", "")),
                data.get("Date of Incorporation", data.get("dateOfIncorporation", ""))
            ))
            conn.commit()
            return {"success": True, "message": "Record added successfully", "recordNo": rec_no}

        elif action == "DualOnboard":
            data = payload or {}
            c.execute("SELECT no FROM file_register")
            nums = [int(r[0]) for r in c.fetchall() if r[0] and r[0].isdigit()]
            no1 = str(max(nums, default=0) + 1)
            no2 = str(int(no1) + 1)

            # 1. Original
            c.execute("""
                INSERT INTO file_register (no, registration_no, company_name, type, category, cupboard, box_no, date_of_incorporation)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                no1,
                data.get("RegistrationNo", data.get("regNo", "")),
                data.get("CompanyName", data.get("companyName", "")),
                "Original",
                "Original Files",
                data.get("Cupboard", "Cupboard 1"),
                data.get("BoxNo", data.get("originalBox", "Box 1")),
                data.get("DateOfIncorporation", data.get("dateOfIncorporation", ""))
            ))
            # 2. Customer Copy
            c.execute("""
                INSERT INTO file_register (no, registration_no, company_name, type, category, cupboard, box_no, date_of_incorporation)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                no2,
                data.get("RegistrationNo", data.get("regNo", "")),
                data.get("CompanyName", data.get("companyName", "")),
                "Copy",
                "Customer Files",
                "Cupboard 2",
                data.get("BoxNo", data.get("copyBox", "Box 2")),
                data.get("DateOfIncorporation", data.get("dateOfIncorporation", ""))
            ))
            conn.commit()
            return {"success": True, "message": "Dual file records created successfully", "originalNo": no1, "copyNo": no2}

        elif action == "UpdateRecord":
            data = payload or {}
            c.execute("""
                UPDATE file_register
                SET registration_no = ?, company_name = ?, type = ?, category = ?, cupboard = ?, box_no = ?, date_of_incorporation = ?
                WHERE no = ?
            """, (
                data.get("Registration No", data.get("regNo", "")),
                data.get("Company Name", data.get("companyName", "")),
                data.get("Type", ""),
                data.get("Category", ""),
                data.get("Cupboard", ""),
                data.get("Box No", data.get("boxNo", "")),
                data.get("Date of Incorporation", data.get("dateOfIncorporation", "")),
                str(data.get("No"))
            ))
            conn.commit()
            return {"success": True, "message": "Record updated successfully"}

        elif action == "DeleteRecord":
            data = payload or {}
            c.execute("DELETE FROM file_register WHERE no = ?", (str(data.get("No")),))
            conn.commit()
            return {"success": True, "message": "Record deleted successfully"}

        elif action == "Backup":
            backup_dir = os.path.join(BASE_DIR, "customer_file_db", "backups")
            os.makedirs(backup_dir, exist_ok=True)
            ts = time.strftime("%Y%m%d_%H%M%S")
            fname = f"Customer_Files_backup_{ts}.sqlite"
            dest = os.path.join(backup_dir, fname)
            import shutil
            shutil.copyfile(SQLITE_CUSTOMER_DB, dest)
            return {"success": True, "filename": fname, "sizeBytes": os.path.getsize(dest), "created": time.strftime("%Y-%m-%d %H:%M:%S")}

        return {"success": False, "error": f"Unknown action {action}"}
    finally:
        conn.close()

def call_access_bridge(action, payload=None):
    # If running on Linux / Render / non-Windows, or if PowerShell/Access DB not available:
    if os.name != "nt" or not os.path.exists(CUSTOMER_DB_PATH) or not os.path.exists(BRIDGE_SCRIPT):
        return query_sqlite(action, payload)

    # On Windows: try PowerShell bridge first; if it fails, fallback to query_sqlite!
    try:
        ps_cmd = POWERSHELL_32 if os.path.exists(POWERSHELL_32) else "powershell.exe"
        cmd = [
            ps_cmd,
            "-NoProfile",
            "-ExecutionPolicy", "Bypass",
            "-File", BRIDGE_SCRIPT,
            "-Action", action
        ]
        if payload is not None:
            cmd.extend(["-PayloadJson", json.dumps(payload)])
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=20)
        out = proc.stdout.strip()
        if out:
            start = out.find("{")
            end = out.rfind("}")
            if start != -1 and end != -1:
                res = json.loads(out[start:end+1])
                if res.get("success"):
                    try: query_sqlite(action, payload)
                    except Exception: pass
                    return res
    except Exception as e:
        print(f"[BRIDGE NOTICE] PowerShell bridge unavailable ({e}), using native database engine.")

    return query_sqlite(action, payload)

MONTHS_LIST = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
MONTH_NAME_TO_IDX = {m.lower(): i for i, m in enumerate(MONTHS_LIST)}

def to_standard_date_format(val):
    if not val or str(val).strip() in ['', '-', 'N/A', 'None']:
        return ''
    val = str(val).strip()
    # Already DD-MMM-YYYY or D-MMM-YYYY
    m = re.match(r'^(\d{1,2})-([A-Za-z]{3})-(\d{4})$', val)
    if m:
        day = int(m.group(1))
        mon_str = m.group(2).lower()
        year = int(m.group(3))
        if mon_str in MONTH_NAME_TO_IDX:
            return f"{day:02d}-{MONTHS_LIST[MONTH_NAME_TO_IDX[mon_str]]}-{year}"
    # YYYY-MM-DD or YYYY/MM/DD
    m = re.match(r'^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})', val)
    if m:
        year = int(m.group(1))
        mon = int(m.group(2)) - 1
        day = int(m.group(3))
        if 0 <= mon < 12 and 1 <= day <= 31:
            return f"{day:02d}-{MONTHS_LIST[mon]}-{year}"
    # DD/MM/YYYY or DD-MM-YYYY
    m = re.match(r'^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})', val)
    if m:
        day = int(m.group(1))
        mon = int(m.group(2)) - 1
        year = int(m.group(3))
        if 0 <= mon < 12 and 1 <= day <= 31:
            return f"{day:02d}-{MONTHS_LIST[mon]}-{year}"
    return val

def sync_customer_records_from_access():
    global CUSTOMER_RECORDS
    init_sqlite_db()
    res = call_access_bridge("GetRecords")
    if res.get("success") and "records" in res:
        records = res["records"]
        for r in records:
            if "Date of Incorporation" in r and r["Date of Incorporation"]:
                r["Date of Incorporation"] = to_standard_date_format(r["Date of Incorporation"])
        CUSTOMER_RECORDS = records
        save_json_file("customer_records_cache.json", CUSTOMER_RECORDS)
    else:
        records = load_json_file("customer_records_cache.json", [])
        for r in records:
            if "Date of Incorporation" in r and r["Date of Incorporation"]:
                r["Date of Incorporation"] = to_standard_date_format(r["Date of Incorporation"])
        CUSTOMER_RECORDS = records

class ThreadedHTTPServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True
    allow_reuse_address = True

class PortalRequestHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def send_json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def parse_body(self):
        content_len = int(self.headers.get("Content-Length", 0))
        if content_len > 0:
            raw = self.rfile.read(content_len).decode("utf-8")
            try:
                return json.loads(raw)
            except Exception:
                return {}
        return {}

    def get_auth_user(self):
        auth_header = self.headers.get("Authorization", "")
        token = ""
        if auth_header.startswith("Bearer "):
            token = auth_header[7:].strip()
        elif "token=" in self.headers.get("Cookie", ""):
            for part in self.headers.get("Cookie", "").split(";"):
                if part.strip().startswith("token="):
                    token = part.strip()[6:]
                    break
        
        # Also check URL query string for token (critical for <img> tags and direct links)
        if not token:
            try:
                parsed = urllib.parse.urlparse(self.path)
                qs = urllib.parse.parse_qs(parsed.query)
                if "token" in qs and qs["token"]:
                    token = qs["token"][0].strip()
            except Exception:
                pass
        
        if token:
            # 1. In-memory session check
            if token in SESSIONS:
                user_id = SESSIONS[token]["userId"]
                for u in USERS:
                    if u["id"] == user_id:
                        return u
                sync_users_from_disk()
                for u in USERS:
                    if u["id"] == user_id:
                        return u

            # 2. Check disk sessions (handles process restart)
            sync_sessions_from_disk()
            if token in SESSIONS:
                user_id = SESSIONS[token]["userId"]
                for u in USERS:
                    if u["id"] == user_id:
                        return u
                sync_users_from_disk()
                for u in USERS:
                    if u["id"] == user_id:
                        return u

            # 3. Stateless cryptographic signature verification fallback
            verified_uid = verify_auth_token_signature(token)
            if verified_uid:
                sync_users_from_disk()
                for u in USERS:
                    if u["id"] == verified_uid:
                        SESSIONS[token] = {
                            "userId": verified_uid,
                            "createdAt": time.time()
                        }
                        save_sessions_to_disk()
                        return u
        return None

    def resolve_scoped_operations(self, for_user, user):
        sync_users_from_disk()
        sync_operations_from_disk()
        role = user.get("role", "staff")
        if for_user and role in ["director", "admin"]:
            if for_user.lower() == "all":
                return list(OPERATIONS)
            target_u = next((u for u in USERS if u.get("id") == for_user or u.get("username").lower() == for_user.lower()), None)
            target_id = target_u.get("id") if target_u else for_user
            target_uname = target_u.get("username").lower() if target_u else for_user.lower()
            target_fname = target_u.get("fullName", "").lower() if target_u else ""
            return [
                t for t in OPERATIONS
                if t.get("userId") == target_id
                or (t.get("ownerUsername") and t.get("ownerUsername").lower() == target_uname)
                or (target_fname and t.get("assignedTo") and t.get("assignedTo").lower() == target_fname)
            ]
        else:
            u_id = user.get("id")
            u_uname = (user.get("username") or "").lower()
            u_fname = (user.get("fullName") or "").lower()
            return [
                t for t in OPERATIONS
                if t.get("userId") == u_id
                or (t.get("ownerUsername") and t.get("ownerUsername").lower() == u_uname)
                or (u_fname and t.get("assignedTo") and t.get("assignedTo").lower() == u_fname)
            ]

    def require_permission(self, module, required_level="editor"):
        user = self.get_auth_user()
        if not user:
            self.send_json({"error": "Authentication required"}, 401)
            return None
        
        role = user.get("role", "staff")
        user_perms = user.get("permissions", {})
        mod_perm = user_perms.get(module, "none")
        
        if mod_perm == "none":
            self.send_json({
                "error": f"Access Denied: You need '{required_level}' access for module '{module}'. Your permission level is '{mod_perm}'."
            }, 403)
            return None

        if role in ["director", "admin"]:
            return user
        
        if required_level == "viewer":
            if mod_perm in ["viewer", "editor", "full"]:
                return user
        elif required_level == "editor":
            if mod_perm in ["editor", "full"]:
                return user
        elif required_level == "full":
            if mod_perm == "full":
                return user
        
        self.send_json({
            "error": f"Access Denied: You need '{required_level}' access for module '{module}'. Your permission level is '{mod_perm}'."
        }, 403)
        return None

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        query = urllib.parse.parse_qs(parsed.query)

        # 1. API: Auth Me
        if path == "/api/auth/me":
            user = self.get_auth_user()
            if user:
                safe_user = dict(user)
                safe_user.pop("password", None)
                self.send_json({"authenticated": True, "user": safe_user})
            else:
                self.send_json({"authenticated": False}, 401)
            return

        # 2. API: Users List (Admin and Director)
        elif path == "/api/users":
            user = self.get_auth_user()
            if not user or user.get("role") not in ["admin", "director"]:
                self.send_json({"error": "Admin or Director privileges required"}, 403)
                return
            sync_users_from_disk()
            safe_list = []
            for u in USERS:
                cu = dict(u)
                cu.pop("password", None)
                safe_list.append(cu)
            self.send_json({"users": safe_list})
            return

        # 2.1 API: System Backup Export (Admin and Director)
        elif path == "/api/system/backup":
            user = self.get_auth_user()
            if not user or user.get("role") not in ["admin", "director"]:
                self.send_json({"error": "Admin or Director privileges required to export system backups"}, 403)
                return

            backup_data = {
                "portal": "Spillburg Holdings Corporate Portal",
                "version": "3.0",
                "exportTimestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "storageLocation": DATA_DIR,
                "users": sync_users_from_disk(),
                "operations": sync_operations_from_disk(),
                "payroll": sync_payroll_from_disk(),
                "financial_records": sync_financials_from_disk(),
                "customer_records": CUSTOMER_RECORDS if CUSTOMER_RECORDS else load_json_file("customer_records_cache.json", [])
            }
            raw = json.dumps(backup_data, indent=2, ensure_ascii=False).encode("utf-8")
            ts = time.strftime("%Y%m%d_%H%M%S")
            iso_ts = time.strftime("%Y-%m-%dT%H-%M-%S")
            try:
                repo_backup_dir = os.path.join(BASE_DIR, "backup_files")
                os.makedirs(repo_backup_dir, exist_ok=True)
                repo_backup_file = os.path.join(repo_backup_dir, f"spillburg_portal_backup_{iso_ts}.json")
                with open(repo_backup_file, "wb") as bf:
                    bf.write(raw)
                # Also maintain latest pointer
                with open(os.path.join(repo_backup_dir, "spillburg_portal_backup_latest.json"), "wb") as bf:
                    bf.write(raw)
                # Trigger automatic GitHub cloud commit & push
                trigger_github_backup_push(f"spillburg_portal_backup_{iso_ts}.json", raw)
            except Exception as e:
                print(f"[BACKUP] Notice saving to backup_files: {e}")

            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Disposition", f'attachment; filename="spillburg_portal_backup_{ts}.json"')
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
            return

        # 2.2 API: System Storage Status & Diagnostics
        elif path == "/api/system/status":
            user = self.get_auth_user()
            if not user:
                self.send_json({"error": "Authentication required"}, 401)
                return

            is_persistent = (os.path.abspath(DATA_DIR) != os.path.abspath(os.path.join(BASE_DIR, "data"))) or bool(os.environ.get("PORTAL_DATA_DIR")) or os.path.exists("/var/data")
            latest_path, latest_fname, backup_dict = get_latest_backup_file_path()
            marker_file = os.path.join(DATA_DIR, ".last_deployed_backup")
            last_applied = ""
            if os.path.exists(marker_file):
                try:
                    with open(marker_file, "r", encoding="utf-8") as mf:
                        last_applied = mf.read().strip()
                except Exception:
                    pass

            self.send_json({
                "dataDir": DATA_DIR,
                "isPersistent": is_persistent,
                "storageType": "Persistent Cloud Volume" if is_persistent else "Render Free Tier (Auto-Sync Active)",
                "usersCount": len(sync_users_from_disk()),
                "operationsCount": len(sync_operations_from_disk()),
                "payrollPeriodsCount": len(sync_payroll_from_disk().get("periods", [])),
                "financialRecordsCount": len(sync_financials_from_disk()),
                "customerRecordsCount": len(CUSTOMER_RECORDS),
                "latestBackupFile": latest_fname or "None",
                "latestBackupTimestamp": backup_dict.get("exportTimestamp", "") if backup_dict else "",
                "lastAppliedBackup": last_applied or "None",
                "autoSyncOnBoot": True,
                "backupDir": os.path.join(DATA_DIR, "backups"),
                "githubSync": {
                    "enabled": bool(os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")),
                    "status": GITHUB_PUSH_STATUS,
                    "lastPush": LAST_GITHUB_PUSH or "None",
                    "repo": get_github_repo_slug(),
                    "autoSyncOnEdit": True,
                    "pendingEdits": PENDING_EDITS_COUNT,
                    "debounceSeconds": AUTO_SYNC_DEBOUNCE_SECONDS,
                    "lastAutoSync": LAST_AUTO_SYNC_TIME or "None"
                },
                "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
            })
            return

        # 3. API: Company Overview
        elif path == "/api/company/overview":
            self.send_json({
                "companyName": "Spillburg Holdings (Pvt) Ltd",
                "tagline": "Connecting Global Investors with Sri Lankan Opportunity",
                "incorporationDate": "2010-06-24",
                "address": "Office 14, Basement Level, Cinnamon Lakeside Hotel, No 115, Sir Chittampalam A Gardiner Mawatha, Colombo 2, Sri Lanka",
                "contacts": {
                    "general": "+94 11 233 6116",
                    "sales1": "+94 77 748 7720",
                    "sales2": "+94 77 779 0919",
                    "fax": "+94 11 252 9309",
                    "email": "info@spillburg.com",
                    "website": "https://www.spillburg.com"
                },
                "leadership": [
                    {"name": "Mohamed Hussain Kariapper Hameez", "role": "Managing Director"},
                    {"name": "Mohamed Shaameel Mohideen", "role": "Director - Operations & Development"},
                    {"name": "Mr. Azad", "role": "Director - Designing & Strategy"}
                ],
                "services": [
                    "Bilateral Business Councils & Chamber Advocacy",
                    "Corporate Secretarial & Entity Onboarding",
                    "Foreign Direct Investment (FDI) Advisory",
                    "Tax Registration & IRD Compliance Management",
                    "Digital Transformation & Corporate Branding"
                ],
                "businessCouncils": [
                    "Sri Lanka - France Business Council",
                    "Sri Lanka - Japan Business Council",
                    "Bilateral Chambers of Commerce"
                ]
            })
            return

        # 4. API: Operations Tracker (Personalized per user)
        elif path == "/api/operations":
            user = self.require_permission("operations", "viewer")
            if not user: return
            sync_operations_from_disk()
            
            search = query.get("search", [""])[0].lower()
            workstream = query.get("workstream", [""])[0]
            status = query.get("status", [""])[0]
            priority = query.get("priority", [""])[0]
            requestedBy = query.get("requestedBy", [""])[0]
            month_param = query.get("month", [""])[0].strip().lower()
            year_param = query.get("year", [""])[0].strip().lower()
            for_user = query.get("forUser", [""])[0]

            base_tasks = self.resolve_scoped_operations(for_user, user)

            filtered = base_tasks
            if search:
                filtered = [t for t in filtered if search in t.get("title", "").lower() or search in t.get("notes", "").lower()]
            if workstream:
                filtered = [t for t in filtered if t.get("workstream", "").lower() == workstream.lower()]
            if status:
                filtered = [t for t in filtered if t.get("status", "").lower() == status.lower()]
            if priority:
                filtered = [t for t in filtered if t.get("priority", "").lower() == priority.lower()]
            if requestedBy:
                req_canon = normalize_requester_name(requestedBy, USERS).lower()
                filtered = [t for t in filtered if normalize_requester_name(t.get("requestedBy", ""), USERS).lower() == req_canon]
            if month_param and month_param not in ["all", ""]:
                def task_matches_month(task):
                    m_info = extract_month_from_tasked_date(task.get("taskedDate"))
                    if not m_info:
                        return month_param in ["unspecified", "none"]
                    return month_param in m_info or month_param.startswith(m_info[0]) or m_info[1].startswith(month_param)
                filtered = [t for t in filtered if task_matches_month(t)]
            if year_param and year_param not in ["all", ""]:
                def task_matches_year(task):
                    y_info = extract_year_from_tasked_date(task.get("taskedDate"))
                    if not y_info:
                        return year_param in ["unspecified", "none"]
                    return y_info.lower() == year_param
                filtered = [t for t in filtered if task_matches_year(t)]

            sync_users_from_disk()
            self.send_json({
                "total": len(filtered),
                "tasks": filtered,
                "requesterDirectory": build_requester_directory(USERS)
            })
            return


        elif path == "/api/operations/stats":
            user = self.require_permission("operations", "viewer")
            if not user: return
            sync_operations_from_disk()

            for_user = query.get("forUser", [""])[0]
            base_tasks = self.resolve_scoped_operations(for_user, user)

            total = len(base_tasks)
            pending = sum(1 for t in base_tasks if t.get("status") == "Pending")
            in_prog = sum(1 for t in base_tasks if t.get("status") == "In Progress")
            completed = sum(1 for t in base_tasks if t.get("status") == "Completed")
            on_hold = sum(1 for t in base_tasks if t.get("status") == "On Hold")
            pct = round((completed / total * 100), 1) if total else 0

            # Workstream counts
            workstreams = {}
            for t in base_tasks:
                ws = t.get("workstream", "General")
                workstreams[ws] = workstreams.get(ws, 0) + 1

            self.send_json({
                "total": total,
                "pending": pending,
                "inProgress": in_prog,
                "completed": completed,
                "onHold": on_hold,
                "progressPercentage": pct,
                "workstreams": workstreams
            })
            return

        elif path == "/api/operations/report":
            user = self.require_permission("operations", "viewer")
            if not user: return
            sync_operations_from_disk()

            for_user = query.get("forUser", [""])[0]
            base_tasks = self.resolve_scoped_operations(for_user, user)

            period_type = query.get("periodType", ["monthly"])[0]
            date_param = query.get("date", [""])[0]
            start_date_param = query.get("startDate", [""])[0]
            end_date_param = query.get("endDate", [""])[0]
            month_param = query.get("month", [""])[0]
            year_param = query.get("year", [""])[0]
            week_offset = query.get("weekOffset", [0])[0]
            workstream_param = query.get("workstream", [""])[0]
            search_param = query.get("search", [""])[0]

            report_data = build_operations_period_report(
                base_tasks=base_tasks,
                period_type=period_type,
                date_param=date_param,
                start_date_param=start_date_param,
                end_date_param=end_date_param,
                month_param=month_param,
                year_param=year_param,
                week_offset=week_offset,
                workstream_param=workstream_param,
                search_param=search_param
            )

            report_data["userScope"] = for_user if (for_user and user.get("role") in ["director", "admin"]) else "me"
            report_data["generatedByUser"] = {
                "id": user.get("id"),
                "username": user.get("username"),
                "fullName": user.get("fullName", user.get("username")),
                "role": user.get("role")
            }

            self.send_json(report_data)
            return

        # 5. API: Financial Files Database
        elif path == "/api/financial-files":
            user = self.require_permission("financial_files", "viewer")
            if not user: return
            sync_financials_from_disk()

            search = query.get("search", [""])[0].lower()
            category = query.get("category", [""])[0]

            filtered = list(FINANCIAL_RECORDS)
            if search:
                filtered = [r for r in filtered if (
                    search in r.get("entityName", "").lower() or
                    search in r.get("tinNo", "").lower() or
                    search in r.get("directorName", "").lower() or
                    search in r.get("ssid", "").lower() or
                    search in r.get("notes", "").lower() or
                    search in r.get("regNo", "").lower()
                )]
            if category:
                filtered = [r for r in filtered if r.get("category", "").lower() == category.lower()]

            self.send_json({
                "total": len(filtered),
                "records": filtered,
                "categories": list(set(r.get("category", "Corporate") for r in FINANCIAL_RECORDS))
            })
            return

        elif path == "/api/financial-files/export-xlsx":
            user = self.require_permission("financial_files", "viewer")
            if not user: return
            sync_financials_from_disk()

            mask_pwd = query.get("maskPasswords", ["false"])[0].lower() in ("true", "1", "yes")
            assessment_year = query.get("assessmentYear", [""])[0]
            xlsx_bytes = payroll_excel.generate_financial_files_xlsx(
                FINANCIAL_RECORDS,
                customer_records=CUSTOMER_RECORDS,
                options={
                    "maskPasswords": mask_pwd,
                    "assessmentYear": assessment_year,
                    "filterSummary": f"Full Register ({len(FINANCIAL_RECORDS)} profiles)"
                }
            )
            filename = f"Spillburg_Financial_Tax_Register_{time.strftime('%Y-%m-%d')}.xlsx"
            self.send_response(200)
            self.send_header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
            self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
            self.send_header("Content-Length", str(len(xlsx_bytes)))
            self.end_headers()
            self.wfile.write(xlsx_bytes)
            return

        elif path.startswith("/api/financial-files/photos/"):
            photo_raw = path.replace("/api/financial-files/photos/", "")
            photo_name = os.path.basename(urllib.parse.unquote(photo_raw))
            photo_path = os.path.join(FINANCIAL_PHOTOS_DIR, photo_name)

            if not os.path.exists(photo_path):
                # Attempt case-insensitive or partial match
                for f in os.listdir(FINANCIAL_PHOTOS_DIR):
                    if f.lower() == photo_name.lower():
                        photo_path = os.path.join(FINANCIAL_PHOTOS_DIR, f)
                        break

            if os.path.exists(photo_path) and photo_path.lower().endswith(('.jpg', '.jpeg', '.png')):
                with open(photo_path, "rb") as f:
                    content = f.read()
                ext = "png" if photo_path.lower().endswith(".png") else "jpeg"
                self.send_response(200)
                self.send_header("Content-Type", f"image/{ext}")
                self.send_header("Content-Length", str(len(content)))
                self.send_header("Cache-Control", "public, max-age=86400")
                self.end_headers()
                self.wfile.write(content)
                return
            else:
                self.send_json({"error": f"Photo '{photo_name}' not found"}, 404)
                return

        # 6. API: Customer File Database (Connected to Access)
        elif path == "/api/customer-files":
            user = self.require_permission("customer_files", "viewer")
            if not user: return

            search = query.get("search", [""])[0].lower()
            cupboard = query.get("cupboard", [""])[0]
            box = query.get("box", [""])[0]
            file_type = query.get("type", [""])[0]

            filtered = list(CUSTOMER_RECORDS)
            if search:
                filtered = [r for r in filtered if (
                    search in str(r.get("Company Name", "")).lower() or
                    search in str(r.get("Registration No", "")).lower() or
                    search in str(r.get("Box No", "")).lower() or
                    search in str(r.get("No", "")).lower()
                )]
            if cupboard:
                filtered = [r for r in filtered if str(r.get("Cupboard", "")).lower() == cupboard.lower()]
            if box:
                filtered = [r for r in filtered if str(r.get("Box No", "")).lower() == box.lower()]
            if file_type:
                filtered = [r for r in filtered if file_type.lower() in str(r.get("Type", "")).lower()]

            cupboards = sorted(list(set(str(r.get("Cupboard")) for r in CUSTOMER_RECORDS if r.get("Cupboard"))))
            boxes = sorted(list(set(str(r.get("Box No")) for r in CUSTOMER_RECORDS if r.get("Box No"))))

            self.send_json({
                "total": len(filtered),
                "records": filtered,
                "cupboards": cupboards,
                "boxes": boxes
            })
            return

        elif path == "/api/customer-files/stats":
            user = self.require_permission("customer_files", "viewer")
            if not user: return

            orig = sum(1 for r in CUSTOMER_RECORDS if "original" in str(r.get("Type", "")).lower())
            copy = sum(1 for r in CUSTOMER_RECORDS if "copy" in str(r.get("Type", "")).lower() or "customer" in str(r.get("Type", "")).lower())
            unique_comps = len(set(str(r.get("Company Name")) for r in CUSTOMER_RECORDS if r.get("Company Name")))

            # Cupboard breakdown
            cupboard_counts = {}
            for r in CUSTOMER_RECORDS:
                c = r.get("Cupboard", "Unassigned")
                cupboard_counts[c] = cupboard_counts.get(c, 0) + 1

            self.send_json({
                "total": len(CUSTOMER_RECORDS),
                "originalCount": orig,
                "copyCount": copy,
                "uniqueCompanies": unique_comps,
                "cupboards": cupboard_counts
            })
            return

        # 6.5. API: Payroll Management
        elif path == "/api/payroll":
            user = self.require_permission("payroll", "viewer")
            if not user: return
            sync_payroll_from_disk()

            latest_period = get_latest_payroll_period(PAYROLL_RECORDS.get("periods", []))
            active_id = PAYROLL_RECORDS.get("activePeriodId", "")
            period_ids = [p.get("id") for p in PAYROLL_RECORDS.get("periods", [])]
            if not active_id or active_id not in period_ids or (latest_period and active_id != latest_period.get("id")):
                if latest_period:
                    active_id = latest_period.get("id", "")
                    PAYROLL_RECORDS["activePeriodId"] = active_id
                    save_payroll_records()

            periods_list = []
            active_period_enriched = None
            
            for p in PAYROLL_RECORDS.get("periods", []):
                enriched = enrich_payroll_period(p)
                p_totals = enriched.get("totals", {})
                periods_list.append({
                    "id": p.get("id"),
                    "companyId": p.get("companyId"),
                    "month": p.get("month"),
                    "monthCode": p.get("monthCode"),
                    "yearPeriod": p.get("yearPeriod"),
                    "letterDate": p.get("letterDate"),
                    "exchangeRate": p.get("exchangeRate"),
                    "includeDecimals": enriched.get("includeDecimals", False),
                    "status": p.get("status", "Draft"),
                    "createdAt": p.get("createdAt"),
                    "isActive": (p.get("id") == active_id),
                    "employeeCount": len(p.get("employees", [])),
                    "totalNetRemittance": p_totals.get("sumNetSalaryLkr", 0),
                    "totalGrossLkr": p_totals.get("sumLkrGross", p_totals.get("sumGrossSalaryLkr", 0)),
                    "totalEarnedGbp": p_totals.get("sumEarnedGbp", 0),
                    "totalDeductionsLkr": p_totals.get("sumDeductionsLkr", 0),
                    "totals": p_totals,
                    "epfRegNo": p.get("epfRegNo") or next((c.get("epfRegNo") for c in PAYROLL_RECORDS.get("companies", []) if c.get("id") == p.get("companyId")), None),
                    "etfRegNo": p.get("etfRegNo") or next((c.get("etfRegNo") for c in PAYROLL_RECORDS.get("companies", []) if c.get("id") == p.get("companyId")), None),
                    "epfChequeNo": p.get("epfChequeNo"),
                    "etfChequeNo": p.get("etfChequeNo"),
                    "bankName": p.get("bankName"),
                    "bankBranch": p.get("bankBranch"),
                    "debitAccountNo": p.get("debitAccountNo"),
                    "authorizedSignatory": p.get("authorizedSignatory"),
                    "checkedBy": p.get("checkedBy")
                })
                if p.get("id") == active_id:
                    active_period_enriched = enriched
            
            if not active_period_enriched and PAYROLL_RECORDS.get("periods"):
                fallback_p = latest_period or PAYROLL_RECORDS["periods"][-1]
                active_period_enriched = enrich_payroll_period(fallback_p)

            self.send_json({
                "companies": PAYROLL_RECORDS.get("companies", []),
                "periods": periods_list,
                "activePeriod": active_period_enriched,
                "latestPeriodId": latest_period.get("id") if latest_period else None
            })
            return

        elif path == "/api/payroll/period":
            user = self.require_permission("payroll", "viewer")
            if not user: return
            sync_payroll_from_disk()

            pid = query.get("id", [""])[0] or PAYROLL_RECORDS.get("activePeriodId", "")
            target_period = None
            for p in PAYROLL_RECORDS.get("periods", []):
                if p.get("id") == pid:
                    target_period = p
                    break
            
            if not target_period:
                self.send_json({"error": "Payroll period not found"}, 404)
                return

            self.send_json({"period": enrich_payroll_period(target_period)})
            return

        elif path == "/api/payroll/export-csv":
            user = self.require_permission("payroll", "viewer")
            if not user: return
            sync_payroll_from_disk()

            pid = query.get("id", [""])[0] or query.get("periodId", [""])[0] or PAYROLL_RECORDS.get("activePeriodId", "")
            inc_dec_param = query.get("includeDecimals", [None])[0]
            inc_dec_override = (inc_dec_param.lower() in ("true", "1", "yes")) if inc_dec_param is not None else None
            target_period = None
            for p in PAYROLL_RECORDS.get("periods", []):
                if p.get("id") == pid:
                    target_period = p
                    break
            
            if not target_period:
                self.send_json({"error": "Payroll period not found"}, 404)
                return

            comp_id = target_period.get("companyId")
            target_comp = next((c for c in PAYROLL_RECORDS.get("companies", []) if c.get("id") == comp_id), {})

            enriched = enrich_payroll_period(target_period, include_decimals_override=inc_dec_override)
            csv_content = generate_payroll_csv(enriched, target_comp)
            body = csv_content.encode("utf-8")

            raw_comp_code = (target_comp.get("code") or target_comp.get("name", "Payroll")).upper().strip()
            safe_code = "".join(c if c.isalnum() else "_" for c in raw_comp_code).strip("_") or "Payroll"
            raw_month = enriched.get("monthCode") or enriched.get("month", "Period")
            safe_month = "".join(c if c.isalnum() else "_" for c in raw_month).upper().strip("_")
            filename = f"{safe_code}_Salary_Sheet_{safe_month}.csv"

            self.send_response(200)
            self.send_header("Content-Type", "text/csv; charset=utf-8")
            self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        elif path == "/api/payroll/export-xlsx":
            user = self.require_permission("payroll", "viewer")
            if not user: return
            sync_payroll_from_disk()

            pid = query.get("id", [""])[0] or query.get("periodId", [""])[0] or PAYROLL_RECORDS.get("activePeriodId", "")
            inc_dec_param = query.get("includeDecimals", [None])[0]
            inc_dec_override = (inc_dec_param.lower() in ("true", "1", "yes")) if inc_dec_param is not None else None
            target_period = None
            for p in PAYROLL_RECORDS.get("periods", []):
                if p.get("id") == pid:
                    target_period = p
                    break
            
            if not target_period:
                self.send_json({"error": "Payroll period not found"}, 404)
                return

            comp_id = target_period.get("companyId")
            target_comp = next((c for c in PAYROLL_RECORDS.get("companies", []) if c.get("id") == comp_id), {})

            enriched = enrich_payroll_period(target_period, include_decimals_override=inc_dec_override)
            xlsx_bytes = payroll_excel.generate_payroll_xlsx(enriched, target_comp)

            raw_comp_code = (target_comp.get("code") or target_comp.get("name", "Payroll")).upper().strip()
            safe_code = "".join(c if c.isalnum() else "_" for c in raw_comp_code).strip("_") or "Payroll"
            raw_month = enriched.get("monthCode") or enriched.get("month", "Period")
            safe_month = "".join(c if c.isalnum() else "_" for c in raw_month).upper().strip("_")
            filename = f"{safe_code}_Salary_Sheet_{safe_month}.xlsx"

            self.send_response(200)
            self.send_header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
            self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
            self.send_header("Content-Length", str(len(xlsx_bytes)))
            self.end_headers()
            self.wfile.write(xlsx_bytes)
            return

        elif path == "/api/payroll/export-payslips-xlsx":
            user = self.require_permission("payroll", "viewer")
            if not user: return
            sync_payroll_from_disk()

            pid = query.get("id", [""])[0] or query.get("periodId", [""])[0] or PAYROLL_RECORDS.get("activePeriodId", "")
            inc_dec_param = query.get("includeDecimals", [None])[0]
            inc_dec_override = (inc_dec_param.lower() in ("true", "1", "yes")) if inc_dec_param is not None else None
            target_period = None
            for p in PAYROLL_RECORDS.get("periods", []):
                if p.get("id") == pid:
                    target_period = p
                    break
            
            if not target_period:
                self.send_json({"error": "Payroll period not found"}, 404)
                return

            comp_id = target_period.get("companyId")
            target_comp = next((c for c in PAYROLL_RECORDS.get("companies", []) if c.get("id") == comp_id), {})

            emp_id = query.get("empId", [""])[0] or query.get("employeeId", [""])[0] or None
            enriched = enrich_payroll_period(target_period, include_decimals_override=inc_dec_override)
            xlsx_bytes = payroll_excel.generate_payslips_xlsx(enriched, target_comp, single_emp_id=emp_id)

            raw_comp_code = (target_comp.get("code") or target_comp.get("name", "Payroll")).upper().strip()
            safe_code = "".join(c if c.isalnum() else "_" for c in raw_comp_code).strip("_") or "Payroll"
            raw_month = enriched.get("monthCode") or enriched.get("month", "Period")
            safe_month = "".join(c if c.isalnum() else "_" for c in raw_month).upper().strip("_")

            if emp_id:
                emp_obj = next((e for e in enriched.get("employees", []) if str(e.get("id")) == str(emp_id)), None)
                emp_name_str = "".join(c if c.isalnum() else "_" for c in ((emp_obj.get("name") if emp_obj else "") or "Staff")).strip("_")
                filename = f"{safe_code}_Payslip_{emp_name_str}_{safe_month}.xlsx"
            else:
                filename = f"{safe_code}_Payslips_{safe_month}.xlsx"

            self.send_response(200)
            self.send_header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
            self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
            self.send_header("Content-Length", str(len(xlsx_bytes)))
            self.end_headers()
            self.wfile.write(xlsx_bytes)
            return

        # 6.8. API: SpillburgAI Context & Access Profile
        elif path == "/api/ai/context":
            user = self.get_auth_user()
            if not user:
                self.send_json({"error": "Authentication required"}, 401)
                return
            if not spillburg_ai.can_user_access_spillburg_ai(user):
                self.send_json({"error": "Access Denied: SpillburgAI is disabled for your account.", "restricted": True}, 403)
                return
            sync_users_from_disk()
            sync_operations_from_disk()
            sync_financials_from_disk()
            sync_payroll_from_disk()
            is_exec = user.get("role") in ["director", "admin"]
            scoped_ops = self.resolve_scoped_operations("all" if is_exec else "me", user)
            self.send_json({
                "success": True,
                "access": spillburg_ai.get_user_access_summary(user),
                "users": [
                    {
                        "id": u.get("id"),
                        "username": u.get("username"),
                        "fullName": u.get("fullName"),
                        "role": u.get("role"),
                        "title": u.get("title")
                    }
                    for u in USERS
                ],
                "counts": {
                    "operations": len(scoped_ops) if spillburg_ai.can_user_view_module(user, "operations") else 0,
                    "customerFiles": len(CUSTOMER_RECORDS) if spillburg_ai.can_user_view_module(user, "customer_files") else 0,
                    "financialFiles": len(FINANCIAL_RECORDS) if spillburg_ai.can_user_view_module(user, "financial_files") else 0,
                    "payrollCompanies": len(PAYROLL_RECORDS.get("companies", [])) if spillburg_ai.can_user_view_module(user, "payroll") else 0
                }
            })
            return

        elif path == "/api/ai/threads":
            user = self.get_auth_user()
            if not user:
                self.send_json({"error": "Authentication required"}, 401)
                return
            if not spillburg_ai.can_user_access_spillburg_ai(user):
                self.send_json({"error": "Access Denied: SpillburgAI is disabled for your account."}, 403)
                return
            _store, bundle = get_user_ai_threads_bundle(user.get("id"))
            self.send_json({
                "success": True,
                "activeThreadId": bundle.get("activeThreadId") or "",
                "threads": bundle.get("threads") or []
            })
            return

        # 7. Static file serving (SPA)
        if path == "/" or path == "/index.html":
            file_path = os.path.join(PUBLIC_DIR, "index.html")
            self.serve_static_file(file_path, "text/html; charset=utf-8")
            return
        elif path in ["/favicon.ico", "/logo.png"]:
            file_path = os.path.join(PUBLIC_DIR, "logo.png")
            self.serve_static_file(file_path, "image/png")
            return
        elif path == "/manifest.json":
            file_path = os.path.join(PUBLIC_DIR, "manifest.json")
            self.serve_static_file(file_path, "application/manifest+json")
            return
        elif path.startswith("/public/"):
            rel = path[8:]
            file_path = os.path.join(PUBLIC_DIR, rel)
            self.serve_static_file(file_path)
            return

        # Direct file in public dir (e.g. /flatpickr.min.js, /styles.css, /app.js)
        direct_file = os.path.join(PUBLIC_DIR, path.lstrip("/"))
        if os.path.isfile(direct_file):
            self.serve_static_file(direct_file)
            return

        # Fallback for SPA routing
        fallback = os.path.join(PUBLIC_DIR, "index.html")
        if os.path.exists(fallback):
            self.serve_static_file(fallback, "text/html; charset=utf-8")
        else:
            self.send_json({"error": "Not Found"}, 404)

    def serve_static_file(self, file_path, content_type=None):
        if not os.path.exists(file_path):
            self.send_json({"error": "File Not Found"}, 404)
            return

        if not content_type:
            if file_path.endswith(".html"): content_type = "text/html; charset=utf-8"
            elif file_path.endswith(".css"): content_type = "text/css; charset=utf-8"
            elif file_path.endswith(".js"): content_type = "application/javascript; charset=utf-8"
            elif file_path.endswith(".json"): content_type = "application/json; charset=utf-8"
            elif file_path.endswith(".svg"): content_type = "image/svg+xml"
            elif file_path.endswith(".png"): content_type = "image/png"
            elif file_path.endswith(".ico"): content_type = "image/x-icon"
            elif file_path.endswith((".jpg", ".jpeg")): content_type = "image/jpeg"
            else: content_type = "application/octet-stream"

        with open(file_path, "rb") as f:
            content = f.read()

        self.send_response(200)
        self.send_header("Content-Type", content_type)
        if file_path.endswith((".html", ".js")):
            self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
            self.send_header("Pragma", "no-cache")
            self.send_header("Expires", "0")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        query = urllib.parse.parse_qs(parsed.query)
        body = self.parse_body()

        # 1. Register (Public registration disabled - moved to Admin Panel)
        if path == "/api/auth/register":
            self.send_json({
                "success": False,
                "error": "Public registration is disabled. All user accounts must be provisioned by an Administrator in the Access Control panel."
            }, 403)
            return

        # 2. Login
        elif path == "/api/auth/login":
            username = body.get("username", "").strip().lower()
            password = body.get("password", "")
            
            sync_users_from_disk()
            matched = None
            for u in USERS:
                u_user = u.get("username", "").strip().lower()
                u_email = u.get("email", "").strip().lower()
                is_user_match = (
                    u_user == username or
                    (u_email and u_email == username) or
                    (username == "staff" and u_user == "staff_editor")
                )
                pwd_match = (u.get("password") == password) or (password and u.get("password") == password.strip())
                if is_user_match and pwd_match:
                    matched = u
                    break

            if matched:
                token = generate_auth_token(matched["id"])
                SESSIONS[token] = {
                    "userId": matched["id"],
                    "createdAt": time.time()
                }
                save_sessions_to_disk()
                safe_user = dict(matched)
                safe_user.pop("password", None)
                self.send_json({
                    "success": True,
                    "token": token,
                    "user": safe_user
                })
            else:
                self.send_json({"success": False, "error": "Invalid username or password"}, 401)
            return

        # 3. Logout
        elif path == "/api/auth/logout":
            auth_header = self.headers.get("Authorization", "")
            if auth_header.startswith("Bearer "):
                t = auth_header[7:].strip()
                SESSIONS.pop(t, None)
                save_sessions_to_disk()
            self.send_json({"success": True})
            return

        # 3.1 System Restore from Backup (Admin only)
        elif path == "/api/system/restore":
            user = self.get_auth_user()
            if not user or user.get("role") != "admin":
                self.send_json({"error": "Administrator privileges required to restore system data"}, 403)
                return

            if not isinstance(body, dict):
                self.send_json({"error": "Invalid backup payload format"}, 400)
                return

            res_users = body.get("users")
            res_ops = body.get("operations")
            res_payroll = body.get("payroll")
            res_fin = body.get("financial_records")

            if not res_users and not res_ops and not res_payroll:
                self.send_json({"error": "Backup payload must contain at least 'users', 'operations', or 'payroll' data."}, 400)
                return

            # Safety snapshot before applying restore
            pre_ts = time.strftime("%Y%m%d_%H%M%S")
            pre_backup_dir = os.path.join(DATA_DIR, "backups", f"pre_restore_{pre_ts}")
            os.makedirs(pre_backup_dir, exist_ok=True)
            for fname in ["users.json", "operations.json", "payroll_records.json", "financial_records_active.json"]:
                fpath = os.path.join(DATA_DIR, fname)
                if os.path.exists(fpath):
                    shutil.copy2(fpath, os.path.join(pre_backup_dir, fname))

            restored_stats = {}

            if res_users and isinstance(res_users, list) and len(res_users) > 0:
                save_json_file("users.json", res_users)
                sync_users_from_disk()
                restored_stats["users"] = len(res_users)

            if res_ops is not None and isinstance(res_ops, list):
                save_json_file("operations.json", res_ops)
                sync_operations_from_disk()
                restored_stats["operations"] = len(res_ops)

            if res_payroll is not None and isinstance(res_payroll, dict):
                save_json_file("payroll_records.json", res_payroll)
                sync_payroll_from_disk()
                restored_stats["payrollPeriods"] = len(res_payroll.get("periods", []))

            if res_fin is not None and isinstance(res_fin, list):
                save_json_file("financial_records_active.json", res_fin)
                sync_financials_from_disk()
                restored_stats["financialRecords"] = len(res_fin)

            res_cust = body.get("customer_records")
            if res_cust is not None and isinstance(res_cust, list):
                save_json_file("customer_records_cache.json", res_cust)
                global CUSTOMER_RECORDS
                CUSTOMER_RECORDS = res_cust
                restored_stats["customerRecords"] = len(res_cust)

            # Record restore snapshot into backup_files directory
            try:
                repo_backup_dir = os.path.join(BASE_DIR, "backup_files")
                os.makedirs(repo_backup_dir, exist_ok=True)
                iso_ts = time.strftime("%Y-%m-%dT%H-%M-%S")
                repo_backup_file = os.path.join(repo_backup_dir, f"spillburg_portal_backup_{iso_ts}.json")
                snapshot_data = {
                    "portal": "Spillburg Holdings Corporate Portal",
                    "version": "3.0",
                    "exportTimestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    "storageLocation": DATA_DIR,
                    "users": sync_users_from_disk(),
                    "operations": sync_operations_from_disk(),
                    "payroll": sync_payroll_from_disk(),
                    "financial_records": sync_financials_from_disk(),
                    "customer_records": CUSTOMER_RECORDS
                }
                with open(repo_backup_file, "w", encoding="utf-8") as bf:
                    json.dump(snapshot_data, bf, indent=2, ensure_ascii=False)
                with open(os.path.join(repo_backup_dir, "spillburg_portal_backup_latest.json"), "w", encoding="utf-8") as bf:
                    json.dump(snapshot_data, bf, indent=2, ensure_ascii=False)
                # Auto-sync restored state directly back to GitHub
                trigger_github_backup_push(f"spillburg_portal_backup_{iso_ts}.json", json.dumps(snapshot_data, indent=2, ensure_ascii=False).encode("utf-8"))
            except Exception as e:
                print(f"[RESTORE] Notice saving restored backup snapshot: {e}")

            self.send_json({
                "success": True,
                "message": "System data successfully restored from backup.",
                "restored": restored_stats,
                "preRestoreBackup": pre_backup_dir
            })
            return

        # 3.2 System Git / Cloud Sync Trigger (Admin and Director)
        elif path == "/api/system/git-sync":
            user = self.get_auth_user()
            if not user or user.get("role") not in ["admin", "director"]:
                self.send_json({"error": "Admin or Director privileges required to trigger cloud sync"}, 403)
                return

            flush_pending_cloud_sync(force=True)

            backup_data = {
                "portal": "Spillburg Holdings Corporate Portal",
                "version": "3.0",
                "exportTimestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "storageLocation": DATA_DIR,
                "users": sync_users_from_disk(),
                "operations": sync_operations_from_disk(),
                "payroll": sync_payroll_from_disk(),
                "financial_records": sync_financials_from_disk(),
                "customer_records": CUSTOMER_RECORDS if CUSTOMER_RECORDS else load_json_file("customer_records_cache.json", [])
            }
            raw = json.dumps(backup_data, indent=2, ensure_ascii=False).encode("utf-8")
            iso_ts = time.strftime("%Y-%m-%dT%H-%M-%S")
            backup_filename = f"spillburg_portal_backup_{iso_ts}.json"
            try:
                repo_backup_dir = os.path.join(BASE_DIR, "backup_files")
                os.makedirs(repo_backup_dir, exist_ok=True)
                repo_backup_file = os.path.join(repo_backup_dir, backup_filename)
                with open(repo_backup_file, "wb") as bf:
                    bf.write(raw)
                with open(os.path.join(repo_backup_dir, "spillburg_portal_backup_latest.json"), "wb") as bf:
                    bf.write(raw)
            except Exception as e:
                print(f"[GIT_SYNC] Notice saving local backup copy: {e}")

            ok, msg = trigger_github_backup_push(backup_filename, raw)
            self.send_json({
                "success": ok,
                "message": msg,
                "backupFile": backup_filename,
                "status": GITHUB_PUSH_STATUS,
                "lastPush": LAST_GITHUB_PUSH,
                "githubConfigured": bool(os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN"))
            })
            return

        # 4. Users: Create (Admin Panel only)
        elif path == "/api/users":
            user = self.get_auth_user()
            if not user or user.get("role") not in ["admin", "director"]:
                self.send_json({"error": "Admin or Director privileges required to create accounts"}, 403)
                return

            sync_users_from_disk()
            sync_operations_from_disk()

            username = body.get("username", "").strip().lower()
            password = body.get("password", "spillburg123").strip()
            full_name = body.get("fullName", "").strip()
            role = body.get("role", "staff").strip().lower()
            title = body.get("title", "Staff Member").strip()
            email = body.get("email", "").strip().lower()

            if not username or not full_name or not password:
                self.send_json({"error": "Full Name, Username, and Password are all required."}, 400)
                return

            if any(u["username"].lower() == username for u in USERS):
                self.send_json({"error": f"Username '{username}' is already in use. Please choose another."}, 400)
                return

            if role not in ["staff", "director", "admin"]:
                role = "staff"

            new_user_id = f"usr_{uuid.uuid4().hex[:8]}"
            perms = body.get("permissions", {
                "operations": "editor" if role != "staff" else "viewer",
                "customer_files": "viewer",
                "financial_files": "viewer",
                "payroll": "none",
                "user_management": "full" if role == "admin" else "none",
                "spillburg_ai": "allowed"
            })

            new_user = {
                "id": new_user_id,
                "username": username,
                "password": password,
                "fullName": full_name,
                "role": role,
                "title": title or "Staff Associate",
                "email": email or f"{username}@spillburg.com",
                "permissions": perms,
                "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "status": "active"
            }
            USERS.append(new_user)
            save_json_file("users.json", USERS)

            # Auto-create starter task in this new user's personal operations tracker
            onboard_req_name, onboard_req_uid = normalize_requester_info(user.get("fullName", "Administrator"), USERS)
            init_task = {
                "id": f"ops_{uuid.uuid4().hex[:6]}",
                "no": 1,
                "userId": new_user_id,
                "ownerUsername": username,
                "title": f"Spillburg Portal Onboarding - {title or 'Staff'}",
                "requestedBy": onboard_req_name or "Administrator",
                "requestedByUserId": onboard_req_uid,
                "assignedTo": full_name,
                "workstream": "Personal Tasks",
                "type": "Onboarding",
                "taskedDate": time.strftime("%d-%b-%Y"),
                "completedDate": "",
                "status": "In Progress",
                "priority": "Medium",
                "estimatedCost": "",
                "notes": "Welcome to Spillburg Holdings. Review your assigned registers and manage your personal deliverables."
            }
            OPERATIONS.insert(0, init_task)
            save_json_file("operations.json", OPERATIONS)

            safe = dict(new_user)
            safe.pop("password", None)
            self.send_json({"success": True, "user": safe})
            return

        # 4.5. SpillburgAI Chat, SSE Streaming, Persistent Threads & Task Automation
        elif path == "/api/ai/threads":
            user = self.get_auth_user()
            if not user:
                self.send_json({"error": "Authentication required"}, 401)
                return
            if not spillburg_ai.can_user_access_spillburg_ai(user):
                self.send_json({"error": "Access Denied: SpillburgAI is disabled for your account."}, 403)
                return
            store, bundle = get_user_ai_threads_bundle(user.get("id"))
            now_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
            action = (body.get("action") or "create").lower()
            if action == "select":
                tid = (body.get("threadId") or "").strip()
                if any(t.get("id") == tid for t in bundle["threads"]):
                    bundle["activeThreadId"] = tid
                    save_ai_chats_store(store)
                self.send_json({"success": True, "activeThreadId": bundle["activeThreadId"]})
                return
            new_tid = f"thr_{uuid.uuid4().hex[:8]}"
            title = (body.get("title") or "New Conversation").strip()[:60]
            new_thread = {
                "id": new_tid,
                "title": title,
                "createdAt": now_iso,
                "updatedAt": now_iso,
                "messages": []
            }
            bundle["threads"].insert(0, new_thread)
            bundle["threads"] = bundle["threads"][:20]
            bundle["activeThreadId"] = new_tid
            save_ai_chats_store(store)
            self.send_json({"success": True, "thread": new_thread, "activeThreadId": new_tid})
            return

        elif path == "/api/ai/chat-stream":
            user = self.get_auth_user()
            if not user:
                self.send_json({"error": "Authentication required"}, 401)
                return
            if not spillburg_ai.can_user_access_spillburg_ai(user):
                self.send_json({"error": "Access Denied: SpillburgAI is disabled for your account.", "restricted": True}, 403)
                return
            sync_users_from_disk()
            sync_operations_from_disk()
            sync_financials_from_disk()
            sync_payroll_from_disk()
            message = body.get("message", "")
            history = body.get("history", [])
            attachments = body.get("attachments", [])
            thread_id = (body.get("threadId") or "").strip()

            self.close_connection = True
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Cache-Control", "no-cache, no-transform")
            self.send_header("Connection", "close")
            self.send_header("X-Accel-Buffering", "no")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()

            def emit_sse(ev_name, data_obj):
                try:
                    chunk = f"event: {ev_name}\ndata: {json.dumps(data_obj, ensure_ascii=False, default=str)}\n\n".encode("utf-8")
                    self.wfile.write(chunk)
                    self.wfile.flush()
                except Exception as sse_err:
                    print(f"[SpillburgAI][SSE] emit error on {ev_name}: {sse_err}", flush=True)

            try:
                emit_sse("status", {"message": "Connecting to SpillburgAI engine..."})
                resp_data, status_code = spillburg_ai.process_spillburg_ai_message(
                    user=user,
                    message=message,
                    history=history,
                    users=USERS,
                    operations=OPERATIONS,
                    customer_records=CUSTOMER_RECORDS,
                    financial_records=FINANCIAL_RECORDS,
                    payroll_records=PAYROLL_RECORDS,
                    enrich_payroll_fn=enrich_payroll_period,
                    attachments=attachments,
                    on_status=lambda m: emit_sse("status", {"message": m})
                )
                if status_code != 200 or resp_data.get("error"):
                    emit_sse("error", {"error": resp_data.get("error") or "Request failed"})
                    return

                emit_sse("status", {"message": "Preparing response..."})
                full_reply = str(resp_data.get("reply") or "")
                # Stream reply smoothly in chunks so client sees real-time rendering
                step = max(24, min(96, len(full_reply) // 18 or 24))
                for i in range(0, len(full_reply), step):
                    emit_sse("delta", {"text": full_reply[i:i + step]})
                    if i + step < len(full_reply):
                        time.sleep(0.012)

                display_user_msg = message
                if attachments:
                    labels = " ".join(f"[{'Voice Note' if str(a.get('type','')).startswith('audio') else 'Attachment'}: {a.get('name','file')}]" for a in attachments)
                    display_user_msg = f"{message}\n\n{labels}".strip() if message else labels

                saved_tid = append_ai_thread_turn(user.get("id"), thread_id, display_user_msg, resp_data)
                resp_data["threadId"] = saved_tid
                emit_sse("done", resp_data)
            except Exception as ex:
                emit_sse("error", {"error": str(ex)})
            return

        elif path == "/api/ai/chat":
            user = self.get_auth_user()
            if not user:
                self.send_json({"error": "Authentication required"}, 401)
                return
            sync_users_from_disk()
            sync_operations_from_disk()
            sync_financials_from_disk()
            sync_payroll_from_disk()
            message = body.get("message", "")
            history = body.get("history", [])
            attachments = body.get("attachments", [])
            thread_id = (body.get("threadId") or "").strip()
            resp_data, status_code = spillburg_ai.process_spillburg_ai_message(
                user=user,
                message=message,
                history=history,
                users=USERS,
                operations=OPERATIONS,
                customer_records=CUSTOMER_RECORDS,
                financial_records=FINANCIAL_RECORDS,
                payroll_records=PAYROLL_RECORDS,
                enrich_payroll_fn=enrich_payroll_period,
                attachments=attachments
            )
            if status_code == 200 and resp_data.get("success"):
                saved_tid = append_ai_thread_turn(user.get("id"), thread_id, message, resp_data)
                resp_data["threadId"] = saved_tid
            self.send_json(resp_data, status_code)
            return

        elif path == "/api/ai/apply-tasks":
            user = self.get_auth_user()
            if not user:
                self.send_json({"error": "Authentication required"}, 401)
                return
            if not spillburg_ai.can_user_access_spillburg_ai(user):
                self.send_json({"error": "Access Denied: SpillburgAI is disabled for your account."}, 403)
                return
            if not spillburg_ai.can_user_edit_module(user, "operations"):
                self.send_json({"error": "Access Denied: Operations Tracker editor permission is required to approve and apply tasks."}, 403)
                return

            sync_users_from_disk()
            sync_operations_from_disk()

            tasks_payload = body.get("tasks", [])
            default_target_uid = body.get("targetUserId") or user.get("id")
            if not isinstance(tasks_payload, list) or len(tasks_payload) == 0:
                self.send_json({"error": "No tasks provided to apply."}, 400)
                return

            def safe_int_no(v):
                try:
                    return int(v)
                except (ValueError, TypeError):
                    return 0

            created_count = 0
            updated_count = 0
            applied_tasks = []

            is_exec_user = (user.get("role") or "staff").lower() in ["director", "admin"]
            for item in tasks_payload:
                req_uid = (item.get("userId") or default_target_uid) if is_exec_user else user.get("id")
                tu = next((u for u in USERS if u.get("id") == req_uid or (u.get("username") and u.get("username").lower() == str(req_uid).lower())), None)
                if not tu:
                    tu = user
                t_uid = tu.get("id")
                t_uname = tu.get("username")
                t_fname = tu.get("fullName") or t_uname

                action = (item.get("action") or "create").lower()
                existing_id = item.get("existingTaskId")
                target_task = None

                if action == "update" and existing_id:
                    for existing_t in OPERATIONS:
                        if str(existing_t.get("id")) == str(existing_id):
                            if is_exec_user or existing_t.get("userId") == user.get("id"):
                                target_task = existing_t
                            break

                if target_task:
                    target_task["userId"] = t_uid
                    target_task["ownerUsername"] = t_uname
                    target_task["assignedTo"] = item.get("assignedTo") or t_fname
                    for k in ["title", "requestedBy", "workstream", "type", "taskedDate", "completedDate", "status", "priority", "estimatedCost", "notes"]:
                        if k in item and item[k] is not None:
                            target_task[k] = item[k]
                    apply_canonical_requester_to_task(target_task, USERS)
                    updated_count += 1
                    applied_tasks.append({"action": "updated", "task": target_task})
                else:
                    user_tasks = [t for t in OPERATIONS if t.get("userId") == t_uid]
                    new_no = max([safe_int_no(t.get("no", 0)) for t in user_tasks] or [0]) + 1
                    req_canon, req_uid = normalize_requester_info(item.get("requestedBy") or user.get("fullName", "Management"), USERS)
                    new_task = {
                        "id": f"ops_{uuid.uuid4().hex[:6]}",
                        "no": new_no,
                        "userId": t_uid,
                        "ownerUsername": t_uname,
                        "title": item.get("title") or "Operational Task",
                        "requestedBy": req_canon or "Management",
                        "requestedByUserId": req_uid,
                        "assignedTo": item.get("assignedTo") or t_fname,
                        "workstream": item.get("workstream") or "Office Operations",
                        "type": item.get("type") or "Operational Task",
                        "taskedDate": item.get("taskedDate") or time.strftime("%d-%b-%Y"),
                        "completedDate": item.get("completedDate") or ("", time.strftime("%d-%b-%Y"))[item.get("status") == "Completed" and not item.get("completedDate")],
                        "status": item.get("status") or "Pending",
                        "priority": item.get("priority") or "Medium",
                        "estimatedCost": item.get("estimatedCost") or "",
                        "notes": item.get("notes") or ""
                    }
                    OPERATIONS.append(new_task)
                    created_count += 1
                    applied_tasks.append({"action": "created", "task": new_task})

            save_json_file("operations.json", OPERATIONS)
            self.send_json({
                "success": True,
                "createdCount": created_count,
                "updatedCount": updated_count,
                "appliedTasks": applied_tasks
            })
            return

        elif path == "/api/ai/apply-cross-module":
            user = self.get_auth_user()
            if not user:
                self.send_json({"error": "Authentication required"}, 401)
                return
            if not spillburg_ai.can_user_access_spillburg_ai(user):
                self.send_json({"error": "Access Denied: SpillburgAI is disabled for your account."}, 403)
                return
            mod_name = body.get("module", "")
            rec_data = body.get("record") or {}
            if mod_name == "customer_files":
                if not spillburg_ai.can_user_edit_module(user, "customer_files"):
                    self.send_json({"error": "Access Denied: Customer File Register editor permission required."}, 403)
                    return
                res = call_access_bridge("UpdateRecord", rec_data)
                if res.get("success"):
                    sync_customer_records_from_access()
                    self.send_json({"success": True, "module": "customer_files", "record": rec_data})
                else:
                    self.send_json({"success": False, "error": res.get("error", "Failed to update customer file")}, 500)
                return
            elif mod_name == "financial_files":
                if not spillburg_ai.can_user_edit_module(user, "financial_files"):
                    self.send_json({"error": "Access Denied: Financial Register editor permission required."}, 403)
                    return
                sync_financials_from_disk()
                rec_id = rec_data.get("id")
                updated_rec = None
                for r in FINANCIAL_RECORDS:
                    if str(r.get("id")) == str(rec_id):
                        for k in ["entityName", "category", "regNo", "dateOfIncorp", "tinNo", "economicCode", "irdPin", "irdPassword", "irdEmail", "ssid", "ssidPin", "directorName", "directorPassportOrId", "emails", "phones", "filingStatus", "notes"]:
                            if k in rec_data and rec_data[k] is not None:
                                r[k] = rec_data[k]
                        updated_rec = r
                        break
                if not updated_rec:
                    self.send_json({"error": "Financial record not found"}, 404)
                    return
                save_json_file("financial_records_active.json", FINANCIAL_RECORDS)
                save_json_file("financial_records.json", FINANCIAL_RECORDS)
                self.send_json({"success": True, "module": "financial_files", "record": updated_rec})
                return
            self.send_json({"error": f"Unsupported module: {mod_name}"}, 400)
            return

        elif path == "/api/ai/config":
            user = self.get_auth_user()
            if not user or user.get("role") not in ["director", "admin"]:
                self.send_json({"error": "Director or Administrator privileges required"}, 403)
                return
            existing_cfg = spillburg_ai.get_gemini_config()
            keep_existing = bool(body.get("keepExistingKey"))
            api_key = (body.get("geminiApiKey") or "").strip()
            if keep_existing and not api_key:
                api_key = existing_cfg.get("apiKey", "")
            req_model = (body.get("geminiModel") or existing_cfg.get("model") or spillburg_ai.DEFAULT_GEMINI_MODEL).strip()
            if req_model not in spillburg_ai.AVAILABLE_GEMINI_MODELS:
                req_model = spillburg_ai.DEFAULT_GEMINI_MODEL
            cfg_payload = {
                "geminiApiKey": api_key,
                "geminiModel": req_model,
                "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
            }
            for target_dir in {os.path.join(BASE_DIR, "data"), DATA_DIR}:
                try:
                    os.makedirs(target_dir, exist_ok=True)
                    with open(os.path.join(target_dir, "ai_config.json"), "w", encoding="utf-8") as f:
                        json.dump(cfg_payload, f, indent=2)
                except Exception:
                    pass
            self.send_json({
                "success": True,
                "geminiConfigured": bool(api_key),
                "geminiModel": req_model,
                "availableGeminiModels": list(spillburg_ai.AVAILABLE_GEMINI_MODELS)
            })
            return

        elif path == "/api/ai/generate-notes":
            user = self.get_auth_user()
            if not user:
                self.send_json({"error": "Authentication required"}, 401)
                return
            title = (body.get("title") or "").strip()
            workstream = (body.get("workstream") or "").strip()
            requested_by = (body.get("requestedBy") or "").strip()
            existing_notes = (body.get("existingNotes") or "").strip()
            mode = (body.get("mode") or "auto").strip()
            status = (body.get("status") or "").strip()
            priority = (body.get("priority") or "").strip()
            tasked_date = (body.get("taskedDate") or "").strip()
            completed_date = (body.get("completedDate") or "").strip()
            estimated_cost = (body.get("estimatedCost") or "").strip()
            if not title:
                self.send_json({"error": "Task title is required to generate notes"}, 400)
                return
            smart = spillburg_ai.generate_task_smart_fill(
                title=title,
                workstream=workstream,
                requestedBy=requested_by,
                existingNotes=existing_notes,
                mode=mode,
                status=status,
                priority=priority,
                taskedDate=tasked_date,
                completedDate=completed_date,
                estimatedCost=estimated_cost,
                user=user,
                operations=OPERATIONS,
                customer_records=CUSTOMER_RECORDS,
                financial_records=FINANCIAL_RECORDS
            )
            self.send_json({
                "success": True,
                "title": title,
                "notes": smart.get("notes", ""),
                "suggestedWorkstream": smart.get("suggestedWorkstream", workstream or "Office Operations"),
                "suggestedPriority": smart.get("suggestedPriority", priority or "Medium"),
                "detectedClient": smart.get("detectedClient"),
                "estimatedNextStep": smart.get("estimatedNextStep", ""),
                "similarExamplesCount": smart.get("similarExamplesCount", 0),
                "engineUsed": smart.get("engineUsed", "offline"),
                "modelUsed": smart.get("modelUsed", "deterministic")
            })
            return

        elif path == "/api/ai/parse-task-snippet":
            user = self.get_auth_user()
            if not user:
                self.send_json({"error": "Authentication required"}, 401)
                return
            snippet = (body.get("snippet") or "").strip()
            if not snippet:
                self.send_json({"error": "Please paste a WhatsApp message or email snippet first"}, 400)
                return
            sync_users_from_disk()
            parsed = spillburg_ai.parse_task_snippet_for_form(
                snippet=snippet,
                user=user,
                users=USERS,
                operations=OPERATIONS,
                customer_records=CUSTOMER_RECORDS,
                financial_records=FINANCIAL_RECORDS
            )
            if parsed.get("error"):
                self.send_json({"success": False, "error": parsed["error"]}, 400)
                return
            self.send_json({"success": True, **parsed})
            return

        # 5. Operations: Add task (Personalized to user)
        elif path == "/api/operations":
            user = self.require_permission("operations", "editor")
            if not user: return
            sync_operations_from_disk()
            sync_users_from_disk()

            target_user_id = user.get("id")
            target_username = user.get("username")
            target_fullname = user.get("fullName", "Self")

            req_user_id = body.get("userId")
            if req_user_id and user.get("role") in ["director", "admin"]:
                tu = next((u for u in USERS if u.get("id") == req_user_id or u.get("username").lower() == str(req_user_id).lower()), None)
                if tu:
                    target_user_id = tu.get("id")
                    target_username = tu.get("username")
                    target_fullname = tu.get("fullName", target_username)

            user_tasks = [t for t in OPERATIONS if t.get("userId") == target_user_id]
            def safe_int_no(v):
                try: return int(v)
                except (ValueError, TypeError): return 0
            new_no = max([safe_int_no(t.get("no", 0)) for t in user_tasks] or [0]) + 1
            req_canon, req_uid = normalize_requester_info(body.get("requestedBy", user.get("fullName", "Self")), USERS)
            new_task = {
                "id": f"ops_{uuid.uuid4().hex[:6]}",
                "no": new_no,
                "userId": target_user_id,
                "ownerUsername": target_username,
                "title": body.get("title", "Untitled Task"),
                "requestedBy": req_canon or "Self",
                "requestedByUserId": req_uid,
                "assignedTo": body.get("assignedTo", target_fullname),
                "workstream": body.get("workstream", "Office Operations"),
                "type": body.get("type", "Operational Task"),
                "taskedDate": body.get("taskedDate", time.strftime("%d-%b-%Y")),
                "completedDate": body.get("completedDate", ""),
                "status": body.get("status", "Pending"),
                "priority": body.get("priority", "Medium"),
                "estimatedCost": body.get("estimatedCost", ""),
                "notes": body.get("notes", "")
            }
            OPERATIONS.append(new_task)
            save_json_file("operations.json", OPERATIONS)
            self.send_json({"success": True, "task": new_task})
            return

        # 6. Financial Files: Add record (Editor, Admin, Director)
        elif path == "/api/financial-files":
            user = self.require_permission("financial_files", "editor")
            if not user: return
            sync_financials_from_disk()

            rec_id = f"fin_{uuid.uuid4().hex[:6]}"
            new_rec = {
                "id": rec_id,
                "entityName": body.get("entityName", "New Entity"),
                "category": body.get("category", "Corporate"),
                "regNo": body.get("regNo", ""),
                "dateOfIncorp": to_standard_date_format(body.get("dateOfIncorp", "")),
                "tinNo": body.get("tinNo", ""),
                "economicCode": body.get("economicCode", ""),
                "irdPin": body.get("irdPin", ""),
                "irdPassword": body.get("irdPassword", ""),
                "irdEmail": body.get("irdEmail", ""),
                "ssid": body.get("ssid", ""),
                "ssidPin": body.get("ssidPin", ""),
                "directorName": body.get("directorName", ""),
                "directorPassportOrId": body.get("directorPassportOrId", ""),
                "emails": body.get("emails", ""),
                "phones": body.get("phones", ""),
                "filingStatus": body.get("filingStatus", ""),
                "notes": body.get("notes", ""),
                "photoFile": body.get("photoFile", ""),
                "filingChecklist": body.get("filingChecklist", {})
            }
            FINANCIAL_RECORDS.insert(0, new_rec)
            save_json_file("financial_records_active.json", FINANCIAL_RECORDS)
            save_json_file("financial_records.json", FINANCIAL_RECORDS)
            self.send_json({"success": True, "record": new_rec})
            return

        elif path == "/api/financial-files/export-xlsx":
            user = self.require_permission("financial_files", "viewer")
            if not user: return
            sync_financials_from_disk()

            req_ids = body.get("recordIds")
            if isinstance(req_ids, list) and len(req_ids) > 0:
                id_map = {str(r.get("id")): r for r in FINANCIAL_RECORDS}
                export_records = [id_map[str(rid)] for rid in req_ids if str(rid) in id_map]
            else:
                export_records = list(FINANCIAL_RECORDS)

            mask_pwd = bool(body.get("maskPasswords", False))
            assessment_year = str(body.get("assessmentYear") or "")
            filter_summary = str(body.get("filterSummary") or f"Filtered View ({len(export_records)} profiles)")

            xlsx_bytes = payroll_excel.generate_financial_files_xlsx(
                export_records,
                customer_records=CUSTOMER_RECORDS,
                options={
                    "maskPasswords": mask_pwd,
                    "assessmentYear": assessment_year,
                    "filterSummary": filter_summary
                }
            )
            filename = f"Spillburg_Financial_Tax_Register_{time.strftime('%Y-%m-%d')}.xlsx"
            self.send_response(200)
            self.send_header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
            self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
            self.send_header("Content-Length", str(len(xlsx_bytes)))
            self.end_headers()
            self.wfile.write(xlsx_bytes)
            return

        elif path == "/api/financial-files/upload-photo":
            user = self.require_permission("financial_files", "editor")
            if not user: return

            file_name = body.get("name", "register_page.jpg")
            file_data = body.get("data", "")
            if not file_data:
                self.send_json({"error": "No file data provided"}, 400)
                return

            import base64
            if "," in file_data:
                _, base64_str = file_data.split(",", 1)
            else:
                base64_str = file_data

            try:
                raw_bytes = base64.b64decode(base64_str)
            except Exception as e:
                self.send_json({"error": f"Invalid base64 encoding: {e}"}, 400)
                return

            safe_base = "".join(c if c.isalnum() else "_" for c in os.path.splitext(file_name)[0]).strip("_") or "Register_Photo"
            orig_ext = os.path.splitext(file_name)[1].lower()
            if orig_ext not in [".jpg", ".jpeg", ".png"]:
                orig_ext = ".jpg"

            os.makedirs(FINANCIAL_PHOTOS_DIR, exist_ok=True)
            out_filename = f"{safe_base}_{uuid.uuid4().hex[:6]}{orig_ext}"
            out_path = os.path.join(FINANCIAL_PHOTOS_DIR, out_filename)
            with open(out_path, "wb") as f:
                f.write(raw_bytes)

            self.send_json({"success": True, "photoFile": out_filename})
            return

        # 7. Customer Files: Add Single Record (Editor, Admin, Director)
        elif path == "/api/customer-files":
            user = self.require_permission("customer_files", "editor")
            if not user: return

            if "Date of Incorporation" in body and body["Date of Incorporation"]:
                body["Date of Incorporation"] = to_standard_date_format(body["Date of Incorporation"])

            res = call_access_bridge("AddRecord", body)
            if res.get("success"):
                sync_customer_records_from_access()
                self.send_json(res)
            else:
                self.send_json({"success": False, "error": res.get("error", "Access bridge error")}, 500)
            return

        # 7. Customer Files: Dual Onboarding (Editor, Admin, Director)
        elif path == "/api/customer-files/dual":
            user = self.require_permission("customer_files", "editor")
            if not user: return

            if "Date of Incorporation" in body and body["Date of Incorporation"]:
                body["Date of Incorporation"] = to_standard_date_format(body["Date of Incorporation"])
            if "dateOfIncorp" in body and body["dateOfIncorp"]:
                body["dateOfIncorp"] = to_standard_date_format(body["dateOfIncorp"])

            res = call_access_bridge("DualOnboard", body)
            if res.get("success"):
                sync_customer_records_from_access()
                self.send_json(res)
            else:
                self.send_json({"success": False, "error": res.get("error", "Access bridge error")}, 500)
            return

        # 8. Customer Files: Backup (Admin, Director)
        elif path == "/api/customer-files/backup":
            user = self.get_auth_user()
            if not user or user.get("role") not in ["director", "admin"]:
                self.send_json({"error": "Director or Admin privileges required"}, 403)
                return
            res = call_access_bridge("Backup")
            self.send_json(res)
            return

        # 9. Payroll: Create Period
        elif path == "/api/payroll/period":
            user = self.require_permission("payroll", "editor")
            if not user: return
            sync_payroll_from_disk()

            clone_from_id = body.get("cloneFromId") or body.get("cloneFromPeriodId")
            month = body.get("month", "New Month").strip()
            month_code = body.get("monthCode")
            if not month_code:
                parts = month.split()
                if len(parts) >= 2 and len(parts[1]) == 4:
                    month_code = f"{parts[0][:3].capitalize()}-{parts[1][2:]}"
                else:
                    month_code = month[:6]
            year_period = body.get("yearPeriod", "2026-2027")
            exchange_rate = float(body.get("exchangeRate", 440.0))
            letter_date = body.get("letterDate", time.strftime("%d.%m.%Y"))
            status = body.get("status", "Draft")
            company_id = body.get("companyId", "comp_apadmi")
            comp = None
            for c in PAYROLL_RECORDS.get("companies", []):
                if c.get("id") == company_id:
                    comp = c
                    break

            new_period_id = f"period_{uuid.uuid4().hex[:6]}"
            base_employees = []
            if clone_from_id:
                for p in PAYROLL_RECORDS.get("periods", []):
                    if p.get("id") == clone_from_id:
                        for e in p.get("employees", []):
                            emp_copy = copy.deepcopy(e)
                            emp_copy["id"] = f"emp_{uuid.uuid4().hex[:6]}"
                            base_employees.append(emp_copy)
                        break

            new_period = {
                "id": new_period_id,
                "companyId": company_id,
                "month": month,
                "monthCode": month_code,
                "yearPeriod": year_period or (comp.get("payrollYearPeriod") if comp else "2026-2027"),
                "letterDate": letter_date,
                "exchangeRate": exchange_rate,
                "createdAt": datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"),
                "baseCurrency": body.get("baseCurrency") or (comp.get("foreignCurrency") if comp and comp.get("currencyMode") == "dual" else "LKR") or "GBP",
                "localCurrency": "LKR",
                "currencyMode": body.get("currencyMode") or (comp.get("currencyMode") if comp else "dual") or "dual",
                "includeDecimals": bool(body["includeDecimals"]) if "includeDecimals" in body else bool(comp.get("includeDecimals", False) if comp else False),
                "status": status,
                "invoiceNo": body.get("invoiceNo", "SBH001"),
                "bankCharges": float(body.get("bankCharges", 50.0)),
                "epfRegNo": body.get("epfRegNo", (comp.get("epfRegNo") if comp else "")),
                "etfRegNo": body.get("etfRegNo", (comp.get("etfRegNo") if comp else "")),
                "epfChequeNo": body.get("epfChequeNo", "DIRECT DEBIT / SLIPS"),
                "etfChequeNo": body.get("etfChequeNo", "DIRECT DEBIT / SLIPS"),
                "epfSurcharges": body.get("epfSurcharges", "0.00"),
                "etfSurcharge": body.get("etfSurcharge", "0.00"),
                "etfBankCharges": body.get("etfBankCharges", "0.00"),
                "phone": body.get("phone", (comp.get("phone") if comp else "")),
                "email": body.get("email", (comp.get("email") if comp else "")),
                "checkedBy": body.get("checkedBy", (comp.get("checkedBy") if comp else "Hemanthi Basnayake")),
                "checkedTitle": body.get("checkedTitle", (comp.get("checkedTitle") if comp else "Accountant")),
                "authorizedSignatory": body.get("authorizedSignatory", (comp.get("authorizedSignatory") if comp else "Shaameel Mohideen")),
                "authorizedCompany": body.get("authorizedCompany", (comp.get("authorizedCompany") if comp else "Spillburg Holdings (Pvt) Ltd.")),
                "bankName": body.get("bankName", (comp.get("bankName") if comp else "Nations Trust Bank PLC")),
                "bankBranch": body.get("bankBranch", (comp.get("bankBranch") if comp else "Borella Branch")),
                "bankAddress": body.get("bankAddress", (comp.get("bankAddress") if comp else "67 D.S. Senanayake Mawatha,\nColombo 08.")),
                "debitAccountNo": body.get("debitAccountNo", (comp.get("debitAccountNo") if comp else "1001 5000 7554")),
                "debitAccountName": body.get("debitAccountName", (comp.get("debitAccountName") if comp else (comp.get("name") if comp else "Spillburg Holdings (Private) Limited"))),
                "epfExtraMembers": copy.deepcopy(comp.get("epfExtraMembers", [])) if comp else [],
                "etfExtraMembers": copy.deepcopy(comp.get("etfExtraMembers", [])) if comp else [],
                "employees": base_employees
            }
            PAYROLL_RECORDS.setdefault("periods", []).append(new_period)
            if body.get("setActive", True):
                PAYROLL_RECORDS["activePeriodId"] = new_period_id
            save_payroll_records()
            self.send_json({"success": True, "period": enrich_payroll_period(new_period)})
            return

        # 10. Payroll: Add Employee to Period
        elif path == "/api/payroll/employee":
            user = self.require_permission("payroll", "editor")
            if not user: return
            sync_payroll_from_disk()

            period_id = body.get("periodId") or PAYROLL_RECORDS.get("activePeriodId")
            target_period = None
            for p in PAYROLL_RECORDS.get("periods", []):
                if p.get("id") == period_id:
                    target_period = p
                    break
            
            if not target_period:
                self.send_json({"error": "Period not found"}, 404)
                return

            emps = target_period.setdefault("employees", [])
            new_no = max([e.get("no", 0) for e in emps] or [0]) + 1
            raw_name = str(body.get("name", "New Employee")).strip()
            raw_short = str(body.get("shortName") or raw_name).strip()
            new_emp = {
                "id": f"emp_{uuid.uuid4().hex[:6]}",
                "no": new_no,
                "epfNo": body.get("epfNo", f"{new_no:02d}"),
                "name": raw_name.upper(),
                "shortName": raw_short.title() if raw_short.isupper() else raw_short,
                "position": body.get("position", "Software Engineer").strip(),
                "gbpSalary": float(body.get("gbpSalary", 1000.0)),
                "lkrSalary": float(body.get("lkrSalary", body.get("gbpSalary", 0.0))),
                "earnedLkr": float(body.get("earnedLkr", body.get("earnedGbp", body.get("gbpSalary", 0.0)))),
                "workDays": body.get("workDays", ""),
                "earnedGbp": float(body.get("earnedGbp", body.get("gbpSalary", 1000.0))),
                "bankAccountNo": body.get("bankAccountNo", ""),
                "bankCode": body.get("bankCode", ""),
                "bankBranch": body.get("bankBranch", ""),
                "tinNo": body.get("tinNo", ""),
                "idNo": body.get("idNo", ""),
                "dateJoined": body.get("dateJoined", time.strftime("%d/%m/%Y")),
                "fixedAllowance": float(body.get("fixedAllowance", 0.0) or 0.0),
                "specialAllowance": float(body.get("specialAllowance", 0.0) or 0.0),
                "noPayLate": float(body.get("noPayLate", 0.0)),
                "advance": float(body.get("advance", 0.0)),
                "loan": float(body.get("loan", 0.0)),
                "otherDeductions": float(body["otherDeductions"]) if ("otherDeductions" in body and body["otherDeductions"] is not None and str(body["otherDeductions"]).strip() != "") else float(body.get("advance", 0.0) + body.get("loan", 0.0)),
                "apit": float(body["apit"]) if ("apit" in body and body["apit"] is not None and str(body["apit"]).strip() != "") else None
            }
            emps.append(new_emp)
            save_payroll_records()
            enriched_p = enrich_payroll_period(target_period)
            self.send_json({"success": True, "employee": compute_employee_payroll(new_emp, target_period.get("exchangeRate", 440.0), enriched_p.get("currencyMode", "dual"), include_decimals=enriched_p.get("includeDecimals", False)), "period": enriched_p})
            return

        # 11. Payroll: Add or Update Managed Company
        elif path == "/api/payroll/company":
            user = self.require_permission("payroll", "editor")
            if not user: return
            sync_payroll_from_disk()

            comp_id = body.get("id", f"comp_{uuid.uuid4().hex[:6]}")
            comps = PAYROLL_RECORDS.setdefault("companies", [])
            target_comp = None
            for c in comps:
                if c.get("id") == comp_id:
                    target_comp = c
                    break
            if not target_comp:
                target_comp = {"id": comp_id}
                comps.append(target_comp)
            
            for k in ["name", "code", "registrationNo", "address", "bankName", "bankBranch", "bankAddress", "debitAccountNo", "debitAccountName", "authorizedSignatory", "authorizedTitle", "authorizedCompany", "checkedBy", "checkedTitle", "payrollYearPeriod", "currencyMode", "baseCurrency", "foreignCurrency", "defaultExchangeRate", "includeDecimals", "parentGroup", "parentAddress", "epfRegNo", "etfRegNo", "phone", "email", "swiftCode", "letterheadUrl"]:
                if k in body:
                    target_comp[k] = bool(body[k]) if k == "includeDecimals" else body[k]
            
            save_payroll_records()
            self.send_json({"success": True, "company": target_comp})
            return

        # 12. Payroll: Upload Letterhead (image or PDF)
        elif path == "/api/payroll/upload-letterhead":
            user = self.require_permission("payroll", "editor")
            if not user: return
            sync_payroll_from_disk()

            file_name = body.get("name", "custom_letterhead.png")
            file_data = body.get("data", "")
            comp_id = body.get("companyId", "")

            if not file_data:
                self.send_json({"error": "No file data provided"}, 400)
                return

            import base64
            if "," in file_data:
                header, base64_str = file_data.split(",", 1)
            else:
                base64_str = file_data

            try:
                raw_bytes = base64.b64decode(base64_str)
            except Exception as e:
                self.send_json({"error": f"Invalid base64 encoding: {e}"}, 400)
                return

            safe_base = "".join(c if c.isalnum() else "_" for c in os.path.splitext(file_name)[0]).strip("_") or "letterhead"
            orig_ext = os.path.splitext(file_name)[1].lower()

            out_dir = os.path.join(PUBLIC_DIR, "letterheads")
            os.makedirs(out_dir, exist_ok=True)

            out_filename = f"{safe_base}_{uuid.uuid4().hex[:6]}.jpg"
            out_path = os.path.join(out_dir, out_filename)

            if orig_ext == ".pdf":
                try:
                    import fitz
                    pdf_doc = fitz.open(stream=raw_bytes, filetype="pdf")
                    page = pdf_doc[0]
                    pix = page.get_pixmap(dpi=200)
                    pix.save(out_path)
                except Exception as e:
                    self.send_json({"error": f"Failed to process PDF letterhead: {e}"}, 500)
                    return
            else:
                with open(out_path, "wb") as f:
                    f.write(raw_bytes)

            lh_url = f"/public/letterheads/{out_filename}"
            lh_title = body.get("title") or safe_base.replace("_", " ").title()

            lh_list = PAYROLL_RECORDS.setdefault("letterheads", [])
            lh_item = {"id": f"lh_{uuid.uuid4().hex[:6]}", "name": lh_title, "url": lh_url}
            lh_list.append(lh_item)

            if comp_id:
                for c in PAYROLL_RECORDS.get("companies", []):
                    if c.get("id") == comp_id:
                        c["letterheadUrl"] = lh_url
                        break

            save_payroll_records()
            self.send_json({"success": True, "letterhead": lh_item, "url": lh_url})
            return

        self.send_json({"error": "Endpoint not found"}, 404)

    def do_PUT(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        query = urllib.parse.parse_qs(parsed.query)
        body = self.parse_body()

        # 1. Users: Update role & permissions (Admin & Director)
        if path.startswith("/api/users/"):
            user = self.get_auth_user()
            if not user or user.get("role") not in ["admin", "director"]:
                self.send_json({"error": "Admin or Director privileges required"}, 403)
                return

            sync_users_from_disk()
            user_id = path.replace("/api/users/", "")
            target = None
            for u in USERS:
                if u["id"] == user_id:
                    target = u
                    break

            if not target:
                self.send_json({"error": "User not found"}, 404)
                return

            old_full_name = target.get("fullName")
            if "role" in body: target["role"] = body["role"]
            if "fullName" in body: target["fullName"] = body["fullName"]
            if "title" in body: target["title"] = body["title"]
            if "email" in body: target["email"] = body["email"]
            if "permissions" in body:
                if not isinstance(target.get("permissions"), dict):
                    target["permissions"] = {}
                target["permissions"].update(body["permissions"])
            if "status" in body: target["status"] = body["status"]
            if "password" in body and body["password"]: target["password"] = body["password"]

            save_json_file("users.json", USERS)

            # Keep linked operations tasks synchronized when a created user's display name changes
            if "fullName" in body and body["fullName"] and body["fullName"] != old_full_name:
                sync_operations_from_disk()
                new_req_canon, _ = normalize_requester_info(target.get("fullName"), USERS)
                ops_updated = False
                for t in OPERATIONS:
                    if t.get("requestedByUserId") == user_id and new_req_canon and t.get("requestedBy") != new_req_canon:
                        t["requestedBy"] = new_req_canon
                        ops_updated = True
                if ops_updated:
                    save_json_file("operations.json", OPERATIONS)
            safe = dict(target)
            safe.pop("password", None)
            self.send_json({"success": True, "user": safe})
            return

        # 2. Operations: Update Task (Editor, Admin, Director)
        elif path.startswith("/api/operations/"):
            user = self.require_permission("operations", "editor")
            if not user: return
            sync_operations_from_disk()

            task_id = path.replace("/api/operations/", "")
            target = None
            for t in OPERATIONS:
                if str(t.get("id")) == str(task_id) or str(t.get("no")) == str(task_id):
                    target = t
                    break

            if not target:
                self.send_json({"error": "Task not found"}, 404)
                return

            if user.get("role") not in ["director", "admin"] and target.get("userId") != user.get("id"):
                self.send_json({"error": "Access Denied: You can only edit your own tasks"}, 403)
                return

            if user.get("role") in ["director", "admin"] and "userId" in body:
                req_uid = body["userId"]
                sync_users_from_disk()
                matched_u = next((u for u in USERS if u.get("id") == req_uid or u.get("username") == req_uid), None)
                if matched_u:
                    target["userId"] = matched_u.get("id")
                    target["ownerUsername"] = matched_u.get("username")
                    if "assignedTo" not in body or not body.get("assignedTo"):
                        target["assignedTo"] = matched_u.get("fullName") or matched_u.get("username")

            for key in ["title", "requestedBy", "assignedTo", "workstream", "type", "taskedDate", "completedDate", "status", "priority", "estimatedCost", "notes"]:
                if key in body:
                    target[key] = body[key]
            if "requestedBy" in body:
                sync_users_from_disk()
                apply_canonical_requester_to_task(target, USERS)

            save_json_file("operations.json", OPERATIONS)
            self.send_json({"success": True, "task": target})
            return

        # 3. Financial Files: Update Record (Editor, Admin, Director)
        elif path.startswith("/api/financial-files/"):
            user = self.require_permission("financial_files", "editor")
            if not user: return
            sync_financials_from_disk()

            rec_id = path.replace("/api/financial-files/", "")
            target = None
            for r in FINANCIAL_RECORDS:
                if str(r.get("id")) == str(rec_id):
                    target = r
                    break

            if not target:
                self.send_json({"error": "Financial record not found"}, 404)
                return

            if "dateOfIncorp" in body and body["dateOfIncorp"]:
                body["dateOfIncorp"] = to_standard_date_format(body["dateOfIncorp"])

            for key in ["entityName", "category", "regNo", "dateOfIncorp", "tinNo", "economicCode", "irdPin", "irdPassword", "irdEmail", "ssid", "ssidPin", "directorName", "directorPassportOrId", "emails", "phones", "filingStatus", "notes", "photoFile", "filingChecklist"]:
                if key in body:
                    target[key] = body[key]

            save_json_file("financial_records_active.json", FINANCIAL_RECORDS)
            save_json_file("financial_records.json", FINANCIAL_RECORDS)
            self.send_json({"success": True, "record": target})
            return

        # 4. Customer Files: Update Record (Editor, Admin, Director)
        elif path.startswith("/api/customer-files/"):
            user = self.require_permission("customer_files", "editor")
            if not user: return

            rec_no = path.replace("/api/customer-files/", "")
            if "No" not in body or not body.get("No"):
                body["No"] = rec_no

            if "Date of Incorporation" in body and body["Date of Incorporation"]:
                body["Date of Incorporation"] = to_standard_date_format(body["Date of Incorporation"])

            res = call_access_bridge("UpdateRecord", body)
            if res.get("success"):
                sync_customer_records_from_access()
                self.send_json(res)
            else:
                self.send_json({"success": False, "error": res.get("error", "Access bridge update failed")}, 500)
            return

        # 5. Payroll: Update Period (e.g. Exchange Rate, Letter Date, Signatories, Bank Details, Status)
        elif path.startswith("/api/payroll/period"):
            user = self.require_permission("payroll", "editor")
            if not user: return
            sync_payroll_from_disk()

            pid = query.get("id", [""])[0] or body.get("id") or PAYROLL_RECORDS.get("activePeriodId")
            target_period = None
            for p in PAYROLL_RECORDS.get("periods", []):
                if p.get("id") == pid:
                    target_period = p
                    break
            
            if not target_period:
                self.send_json({"error": "Period not found"}, 404)
                return

            for k in ["month", "monthCode", "yearPeriod", "letterDate", "exchangeRate", "includeDecimals", "status", "companyId", "checkedBy", "checkedTitle", "authorizedSignatory", "authorizedCompany", "authorizedTitle", "bankName", "bankBranch", "bankAddress", "debitAccountNo", "debitAccountName", "invoiceNo", "bankCharges", "epfRegNo", "etfRegNo", "epfChequeNo", "etfChequeNo", "epfSurcharges", "etfSurcharge", "etfBankCharges", "epfBankBranchCustom", "etfBankBranchCustom", "epfEmployerCustom", "etfEmployerCustom", "epfStaffOverrides", "etfStaffOverrides", "epfExtraMembers", "etfExtraMembers", "epfHeaderOverrides", "etfHeaderOverrides", "letterheadUrl", "completedDate", "currencyMode", "baseCurrency", "etfClarification", "phone", "email", "notes"]:
                if k in body:
                    if k in ["exchangeRate", "bankCharges"]:
                        target_period[k] = float(body[k])
                    elif k == "includeDecimals":
                        target_period[k] = bool(body[k])
                    else:
                        target_period[k] = body[k]

            # Also sync company-level statutory registration numbers, bank details, contact details & non-staff EPF/ETF members if updated for this period's company
            comp_id = target_period.get("companyId")
            if comp_id:
                for c in PAYROLL_RECORDS.get("companies", []):
                    if c.get("id") == comp_id:
                        for ck in ["epfRegNo", "etfRegNo", "phone", "email", "bankName", "bankBranch", "bankAddress", "debitAccountNo", "debitAccountName", "letterheadUrl", "epfExtraMembers", "etfExtraMembers", "includeDecimals"]:
                            if ck in body and body[ck] is not None:
                                c[ck] = bool(body[ck]) if ck == "includeDecimals" else body[ck]
                        break

            if body.get("setActive"):
                PAYROLL_RECORDS["activePeriodId"] = pid

            save_payroll_records()
            self.send_json({"success": True, "period": enrich_payroll_period(target_period), "activePeriodId": PAYROLL_RECORDS.get("activePeriodId")})
            return

        # 6. Payroll: Update Employee
        elif path.startswith("/api/payroll/employee"):
            user = self.require_permission("payroll", "editor")
            if not user: return
            sync_payroll_from_disk()

            emp_id = query.get("id", [""])[0] or body.get("id")
            period_id = query.get("periodId", [""])[0] or body.get("periodId") or PAYROLL_RECORDS.get("activePeriodId")
            
            target_period = None
            target_emp = None
            for p in PAYROLL_RECORDS.get("periods", []):
                if not period_id or p.get("id") == period_id:
                    for e in p.get("employees", []):
                        if e.get("id") == emp_id:
                            target_emp = e
                            target_period = p
                            break
                    if target_emp: break

            if not target_emp or not target_period:
                self.send_json({"error": "Employee or period not found"}, 404)
                return

            for k in ["no", "epfNo", "name", "shortName", "position", "gbpSalary", "lkrSalary", "earnedLkr", "workDays", "earnedGbp", "bankAccountNo", "bankCode", "bankBranch", "tinNo", "idNo", "dateJoined", "fixedAllowance", "specialAllowance", "noPayLate", "advance", "loan", "otherDeductions", "apit"]:
                if k in body:
                    if k in ["gbpSalary", "lkrSalary", "earnedLkr", "earnedGbp", "fixedAllowance", "specialAllowance", "noPayLate", "advance", "loan", "otherDeductions"]:
                        target_emp[k] = float(body[k]) if (body[k] is not None and str(body[k]).strip() != '') else 0.0
                    elif k == "apit":
                        target_emp[k] = float(body[k]) if (body[k] is not None and str(body[k]).strip() != '') else None
                    elif k == "no":
                        target_emp[k] = int(body[k])
                    elif k == "name":
                        target_emp["name"] = str(body["name"]).strip().upper()
                        # If shortName not provided, synchronize shortName with updated name
                        if "shortName" not in body or not body["shortName"]:
                            target_emp["shortName"] = str(body["name"]).strip().title()
                    elif k == "shortName":
                        raw_s = str(body["shortName"]).strip()
                        target_emp["shortName"] = raw_s.title() if raw_s.isupper() else raw_s
                    else:
                        target_emp[k] = body[k]

            if "lkrSalary" in body and ("earnedLkr" not in body or body.get("earnedLkr") is None or str(body.get("earnedLkr")).strip() == ''):
                target_emp["earnedLkr"] = target_emp.get("lkrSalary", 0.0)
            if "gbpSalary" in body and ("earnedGbp" not in body or body.get("earnedGbp") is None or str(body.get("earnedGbp")).strip() == ''):
                target_emp["earnedGbp"] = target_emp.get("gbpSalary", 0.0)

            save_payroll_records()
            enriched_p = enrich_payroll_period(target_period)
            self.send_json({"success": True, "employee": compute_employee_payroll(target_emp, target_period.get("exchangeRate", 440.0), enriched_p.get("currencyMode", "dual"), include_decimals=enriched_p.get("includeDecimals", False)), "period": enriched_p})
            return

        # 7. Payroll: Update Company
        elif path.startswith("/api/payroll/company"):
            user = self.require_permission("payroll", "editor")
            if not user: return
            sync_payroll_from_disk()

            comp_id = query.get("id", [""])[0] or body.get("id")
            comps = PAYROLL_RECORDS.setdefault("companies", [])
            target_comp = None
            for c in comps:
                if c.get("id") == comp_id:
                    target_comp = c
                    break

            if not target_comp:
                self.send_json({"error": "Company not found"}, 404)
                return

            for k in ["name", "code", "registrationNo", "address", "bankName", "bankBranch", "bankAddress", "debitAccountNo", "debitAccountName", "authorizedSignatory", "authorizedTitle", "authorizedCompany", "checkedBy", "checkedTitle", "payrollYearPeriod", "currencyMode", "baseCurrency", "foreignCurrency", "defaultExchangeRate", "includeDecimals", "parentGroup", "parentAddress", "epfRegNo", "etfRegNo", "phone", "email", "swiftCode", "letterheadUrl"]:
                if k in body:
                    target_comp[k] = bool(body[k]) if k == "includeDecimals" else body[k]

            # Propagate updated company EPF/ETF registration numbers to its periods when explicitly edited on the company profile
            if "epfRegNo" in body or "etfRegNo" in body:
                for p in PAYROLL_RECORDS.get("periods", []):
                    if p.get("companyId") == comp_id:
                        if "epfRegNo" in body:
                            p["epfRegNo"] = body["epfRegNo"]
                        if "etfRegNo" in body:
                            p["etfRegNo"] = body["etfRegNo"]

            save_payroll_records()
            self.send_json({"success": True, "company": target_comp})
            return

        self.send_json({"error": "Endpoint not found"}, 404)

    def do_DELETE(self):
        global USERS, OPERATIONS, FINANCIAL_RECORDS
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        query = urllib.parse.parse_qs(parsed.query)

        # 1. Users: Delete (Admin & Director)
        if path.startswith("/api/users/"):
            user = self.get_auth_user()
            if not user or user.get("role") not in ["admin", "director"]:
                self.send_json({"error": "Admin or Director privileges required"}, 403)
                return

            sync_users_from_disk()
            sync_operations_from_disk()
            user_id = path.replace("/api/users/", "")
            if user.get("id") == user_id:
                self.send_json({"error": "Security Alert: You cannot delete your own active administrator account."}, 400)
                return

            USERS = [u for u in USERS if u["id"] != user_id]
            save_json_file("users.json", USERS)
            OPERATIONS = [t for t in OPERATIONS if t.get("userId") != user_id]
            save_json_file("operations.json", OPERATIONS)
            self.send_json({"success": True, "message": "User access revoked"})
            return

        # 2. Operations: Delete Task (Editor, Admin, Director)
        elif path.startswith("/api/operations/"):
            user = self.require_permission("operations", "editor")
            if not user: return
            sync_operations_from_disk()

            task_id = path.replace("/api/operations/", "")
            target = None
            for t in OPERATIONS:
                if str(t.get("id")) == str(task_id) or str(t.get("no")) == str(task_id):
                    target = t
                    break
            if not target:
                self.send_json({"error": "Task not found"}, 404)
                return

            if user.get("role") not in ["director", "admin"] and target.get("userId") != user.get("id"):
                self.send_json({"error": "Access Denied: You can only delete your own tasks"}, 403)
                return

            OPERATIONS = [t for t in OPERATIONS if str(t.get("id")) != str(task_id) and str(t.get("no")) != str(task_id)]
            save_json_file("operations.json", OPERATIONS)
            self.send_json({"success": True, "message": "Task deleted"})
            return

        # 3. Financial Files: Delete Record (Editor, Admin, Director)
        elif path.startswith("/api/financial-files/"):
            user = self.require_permission("financial_files", "editor")
            if not user: return
            sync_financials_from_disk()

            rec_id = path.replace("/api/financial-files/", "")
            FINANCIAL_RECORDS = [r for r in FINANCIAL_RECORDS if str(r.get("id")) != str(rec_id)]
            save_json_file("financial_records_active.json", FINANCIAL_RECORDS)
            save_json_file("financial_records.json", FINANCIAL_RECORDS)
            self.send_json({"success": True, "message": "Financial record removed"})
            return

        # 4. SpillburgAI Persistent Chat Thread Delete
        elif path.startswith("/api/ai/threads/"):
            user = self.get_auth_user()
            if not user:
                self.send_json({"error": "Authentication required"}, 401)
                return
            if not spillburg_ai.can_user_access_spillburg_ai(user):
                self.send_json({"error": "Access Denied: SpillburgAI is disabled for your account."}, 403)
                return
            tid = path.replace("/api/ai/threads/", "").strip()
            store, bundle = get_user_ai_threads_bundle(user.get("id"))
            if tid == "all":
                bundle["threads"] = []
                bundle["activeThreadId"] = ""
            else:
                bundle["threads"] = [t for t in bundle["threads"] if t.get("id") != tid]
                if bundle.get("activeThreadId") == tid:
                    bundle["activeThreadId"] = bundle["threads"][0]["id"] if bundle["threads"] else ""
            save_ai_chats_store(store)
            self.send_json({"success": True, "activeThreadId": bundle["activeThreadId"], "threads": bundle["threads"]})
            return

        # 4. Customer Files: Delete Record (Editor, Admin, Director)
        elif path.startswith("/api/customer-files/"):
            user = self.require_permission("customer_files", "editor")
            if not user: return

            rec_no = path.replace("/api/customer-files/", "")
            res = call_access_bridge("DeleteRecord", {"No": rec_no})
            if res.get("success"):
                sync_customer_records_from_access()
                self.send_json(res)
            else:
                self.send_json({"success": False, "error": res.get("error", "Access bridge delete failed")}, 500)
            return

        # 5. Payroll: Delete Employee
        elif path.startswith("/api/payroll/employee"):
            user = self.require_permission("payroll", "editor")
            if not user: return
            sync_payroll_from_disk()

            emp_id = query.get("id", [""])[0] or path.replace("/api/payroll/employee/", "")
            period_id = query.get("periodId", [""])[0] or PAYROLL_RECORDS.get("activePeriodId")

            target_period = None
            if period_id:
                for p in PAYROLL_RECORDS.get("periods", []):
                    if p.get("id") == period_id:
                        target_period = p
                        break
            else:
                for p in PAYROLL_RECORDS.get("periods", []):
                    if any(e.get("id") == emp_id for e in p.get("employees", [])):
                        target_period = p
                        break
                if not target_period and PAYROLL_RECORDS.get("periods"):
                    target_period = PAYROLL_RECORDS["periods"][0]

            if not target_period:
                self.send_json({"error": "Period not found"}, 404)
                return

            before_len = len(target_period.get("employees", []))
            target_period["employees"] = [e for e in target_period.get("employees", []) if e.get("id") != emp_id]
            if len(target_period["employees"]) == before_len:
                self.send_json({"error": "Employee not found"}, 404)
                return

            save_payroll_records()
            self.send_json({"success": True, "period": enrich_payroll_period(target_period)})
            return

        # 6. Payroll: Delete Period
        elif path.startswith("/api/payroll/period"):
            user = self.require_permission("payroll", "editor")
            if not user: return
            sync_payroll_from_disk()

            pid = query.get("id", [""])[0] or path.replace("/api/payroll/period/", "").replace("/api/payroll/period", "")
            periods = PAYROLL_RECORDS.get("periods", [])
            if len(periods) <= 1:
                self.send_json({"error": "Cannot delete the only remaining payroll period in the system."}, 400)
                return

            target = None
            for p in periods:
                if p.get("id") == pid:
                    target = p
                    break
            
            if not target:
                self.send_json({"error": "Period not found"}, 404)
                return

            target_company_id = target.get("companyId")
            PAYROLL_RECORDS["periods"] = [p for p in periods if p.get("id") != pid]
            
            if PAYROLL_RECORDS.get("activePeriodId") == pid:
                comp_remaining = [p for p in PAYROLL_RECORDS["periods"] if p.get("companyId") == target_company_id]
                if comp_remaining:
                    PAYROLL_RECORDS["activePeriodId"] = comp_remaining[0]["id"]
                elif PAYROLL_RECORDS["periods"]:
                    PAYROLL_RECORDS["activePeriodId"] = PAYROLL_RECORDS["periods"][0]["id"]
                else:
                    PAYROLL_RECORDS["activePeriodId"] = None

            save_payroll_records()
            self.send_json({
                "success": True,
                "message": f"Period '{target.get('month', pid)}' deleted.",
                "activePeriodId": PAYROLL_RECORDS["activePeriodId"]
            })
            return

        # 7. Payroll: Delete Company
        elif path.startswith("/api/payroll/company"):
            user = self.require_permission("payroll", "editor")
            if not user: return
            sync_payroll_from_disk()

            cid = query.get("id", [""])[0] or path.replace("/api/payroll/company/", "")
            comps = PAYROLL_RECORDS.get("companies", [])
            if len(comps) <= 1:
                self.send_json({"error": "Cannot delete the only remaining company"}, 400)
                return

            PAYROLL_RECORDS["companies"] = [c for c in comps if c.get("id") != cid]
            PAYROLL_RECORDS["periods"] = [p for p in PAYROLL_RECORDS.get("periods", []) if p.get("companyId") != cid]
            if PAYROLL_RECORDS.get("periods"):
                PAYROLL_RECORDS["activePeriodId"] = PAYROLL_RECORDS["periods"][0]["id"]
            else:
                PAYROLL_RECORDS["activePeriodId"] = None

            save_payroll_records()
            self.send_json({"success": True, "companies": PAYROLL_RECORDS["companies"]})
            return

        self.send_json({"error": "Endpoint not found"}, 404)

def run(port=8080):
    try:
        sys.stdout.reconfigure(line_buffering=True)
        sys.stderr.reconfigure(line_buffering=True)
    except Exception:
        pass
    init_data(check_github=False)
    server_address = ("0.0.0.0", port)
    httpd = ThreadedHTTPServer(server_address, PortalRequestHandler)
    print("=" * 65, flush=True)
    print("    SPILLBURG HOLDINGS - MASTER ENTERPRISE COMPANY PORTAL     ", flush=True)
    print("=" * 65, flush=True)
    print(f" Web Server Active:  http://0.0.0.0:{port}", flush=True)
    print(f" Public Folder:      {PUBLIC_DIR}", flush=True)
    print(f" Access DB:          {CUSTOMER_DB_PATH}", flush=True)
    print(f" Financial Photos:   {FINANCIAL_PHOTOS_DIR}", flush=True)
    print("=" * 65, flush=True)
    print(" Default Login Accounts:")
    print("   - Director:  username 'director'  password 'director123' (Full Access)")
    print("   - Admin:     username 'admin'     password 'admin123'    (Full + User Access Control)")
    print("   - Staff (Ed):username 'staff_editor' password 'staff123' (Editor perms)")
    print("   - Staff (Vw):username 'staff_viewer' password 'staff123' (Viewer read-only)")
    print("=" * 65, flush=True)
    # Pull any newer GitHub cloud backup asynchronously AFTER port is bound so Render port-scan never times out
    def _bg_github_sync():
        try:
            auto_sync_latest_backup_to_data(force=False, check_github=True)
        except Exception as e:
            print(f"[DEPLOY_SYNC] Background GitHub sync notice: {e}", flush=True)
    threading.Thread(target=_bg_github_sync, daemon=True).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping portal server...")
        httpd.server_close()

if __name__ == "__main__":
    p = 8080
    if "PORT" in os.environ:
        try:
            p = int(os.environ["PORT"])
        except ValueError:
            pass
    elif len(sys.argv) > 1:
        try:
            p = int(sys.argv[1])
        except ValueError:
            pass
    run(p)
