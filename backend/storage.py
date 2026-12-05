"""对局会话持久化：每个对局独立一个 JSON 文件。"""
import json
import os
import time
import uuid
import shutil
import tempfile
import threading
from functools import wraps

from .decks import build_deck, deck_meta

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
SESSIONS_DIR = os.path.join(DATA_DIR, "sessions")
AVATARS_DIR = os.path.join(DATA_DIR, "avatars")
os.makedirs(SESSIONS_DIR, exist_ok=True)
os.makedirs(AVATARS_DIR, exist_ok=True)

SEAT_COUNT = 12
_session_locks = {}
_session_locks_guard = threading.Lock()


def session_lock(session_id: str):
    """Serialize read-modify-write operations within this server process."""
    with _session_locks_guard:
        return _session_locks.setdefault(session_id, threading.RLock())


def locked_session(fn):
    @wraps(fn)
    def wrapped(sid, *args, **kwargs):
        with session_lock(sid):
            return fn(sid, *args, **kwargs)
    return wrapped


def _default_player(seat: int):
    return {
        "seat": seat,
        "name": f"{seat}号",
        "avatar": f"preset:{seat % 12}",  # 预设头像，可用 preset:{0-11}
        "api_base": "",
        "api_key": "",
        "model": "",
        "note": "",
        "voice_api": "",
        "voice_key": "",
        "voice_name": "",
    }


def _new_session(name: str, deck_id: str):
    now = time.time()
    return {
        "id": "s_" + uuid.uuid4().hex[:10],
        "name": name,
        "deck_id": deck_id,
        "deck_name": (deck_meta(deck_id) or {}).get("name", deck_id),
        "created_at": now,
        "updated_at": now,
        "phase": {"label": "休会", "note": ""},
        "settings": {"llm_base": "", "llm_key": "", "llm_model": "",
                     "voice_api": "", "voice_key": "", "voice_name": ""},
        "players": [_default_player(i) for i in range(1, len(build_deck(deck_id)) + 1)],
        "dealt": {},  # seat(str) -> role_id
        "log": [],
    }


def _path(session_id: str):
    return os.path.join(SESSIONS_DIR, f"{session_id}.json")


def list_sessions():
    items = []
    for fn in sorted(os.listdir(SESSIONS_DIR)):
        if not fn.endswith(".json"):
            continue
        try:
            with open(os.path.join(SESSIONS_DIR, fn), "r", encoding="utf-8") as f:
                s = json.load(f)
            items.append({
                "id": s["id"], "name": s["name"], "deck_id": s["deck_id"],
                "deck_name": s.get("deck_name", s["deck_id"]),
                "updated_at": s.get("updated_at", 0),
                "player_count": len(build_deck(s["deck_id"])),
                "phase": s.get("phase", {}).get("label", "休会"),
                "dealt_count": len(s.get("dealt", {})),
            })
        except Exception:
            continue
    items.sort(key=lambda x: x["updated_at"], reverse=True)
    return items


def create_session(name: str, deck_id: str):
    s = _new_session(name, deck_id)
    save_session(s)
    return s


def get_session(session_id: str):
    p = _path(session_id)
    if not os.path.exists(p):
        return None
    with open(p, "r", encoding="utf-8") as f:
        return json.load(f)


def save_session(s: dict):
    s["updated_at"] = time.time()
    # Write beside the destination, then replace it atomically. A failed write
    # must not truncate the previous session file.
    fd, temp_path = tempfile.mkstemp(prefix=".session-", suffix=".tmp", dir=SESSIONS_DIR)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(s, f, ensure_ascii=False, indent=2)
        os.replace(temp_path, _path(s["id"]))
    finally:
        if os.path.exists(temp_path):
            os.remove(temp_path)


def delete_session(session_id: str):
    p = _path(session_id)
    if os.path.exists(p):
        os.remove(p)


def save_avatar(session_id: str, seat: int, filename: str, data: bytes):
    """保存上传的头像文件，返回可访问的相对 URL。"""
    ext = os.path.splitext(filename)[1].lower() or ".png"
    if ext not in (".png", ".jpg", ".jpeg", ".gif", ".webp"):
        ext = ".png"
    fname = f"{session_id}_seat{seat}_{int(time.time())}{ext}"
    dest = os.path.join(AVATARS_DIR, fname)
    with open(dest, "wb") as f:
        f.write(data)
    return f"/avatars/{fname}"


def effective_llm(s: dict, seat: int):
    """解析座位的实际 LLM 配置：座位自配优先，否则继承会话默认。"""
    p = next((x for x in s["players"] if x["seat"] == seat), None) or {}
    st = s.get("settings", {})
    player_base = p.get("api_base") or ""
    default_base = st.get("llm_base") or ""
    def comparable_base(value):
        value = value.rstrip("/")
        return value[:-3] if value.endswith("/v1") else value
    may_inherit_key = not player_base or comparable_base(player_base) == comparable_base(default_base)
    return {
        "base": player_base or default_base,
        "key": p.get("api_key") or (st.get("llm_key") if may_inherit_key else "") or "",
        "model": p.get("model") or st.get("llm_model") or "",
    }


def effective_voice(s: dict, seat: int):
    p = next((x for x in s["players"] if x["seat"] == seat), None) or {}
    st = s.get("settings", {})
    return {
        "api": p.get("voice_api") or st.get("voice_api") or "",
        "key": p.get("voice_key") or st.get("voice_key") or "",
        "voice": p.get("voice_name") or st.get("voice_name") or "",
    }


def append_log(s: dict, entry: dict):
    s["log"].append(entry)
    if len(s["log"]) > 400:  # 防止记录无限增长
        s["log"] = s["log"][-400:]
    save_session(s)


def append_log_current(session_id: str, entry: dict):
    """Append to the latest version after a potentially long model request."""
    with session_lock(session_id):
        session = get_session(session_id)
        if session is None:
            return False
        append_log(session, entry)
        return True
