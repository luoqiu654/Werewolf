"""AI 狼人杀平台 —— 后端主应用。

运行：uvicorn backend.main:app --port 21345 --host 127.0.0.1
前端由 FastAPI 直接托管（frontend/ 目录），后端即完整服务。
"""
import json
import time
import os
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, UploadFile, File, Request
from fastapi.responses import StreamingResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import storage
from .models import (SessionCreate, PhaseUpdate, PlayerUpdate, SessionSettingsUpdate,
                     DealRequest, LogEntryCreate, SpeakRequest, ACTION_TYPES)
from .decks import ROLES, DECK_PRESETS, build_deck
from .llm import build_messages, stream_chat, LLMError
from .tts import tts_status

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FRONTEND_DIR = os.path.join(BASE_DIR, "frontend")
SOURCES_DIR = os.path.join(BASE_DIR, "sources")

SOURCE_TYPES = {"avatar", "background", "music"}
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp"}
AUDIO_EXTS = {".mp3", ".wav", ".ogg", ".flac", ".m4a", ".aac", ".opus"}

app = FastAPI(title="AI 狼人杀平台", version="1.2.0")


@app.middleware("http")
async def protect_local_api(request: Request, call_next):
    """Guard local APIs from browser cross-origin requests and DNS rebinding."""
    if request.url.path.startswith("/api/"):
        host = request.headers.get("host", "")
        try:
            parsed_host = urlsplit("http://" + host)
            allowed_host = (parsed_host.hostname in {"localhost", "127.0.0.1", "::1"}
                            and not parsed_host.username and not parsed_host.password
                            and not parsed_host.path and not parsed_host.query
                            and not parsed_host.fragment)
            # Accessing .port also validates a malformed port.
            parsed_host.port
        except ValueError:
            allowed_host = False
        if not allowed_host:
            return JSONResponse({"detail": "仅允许通过本机地址访问 API"}, status_code=403)
        origin = request.headers.get("origin")
        if origin and request.method not in {"GET", "HEAD", "OPTIONS"}:
            expected = f"{request.url.scheme}://{host}"
            if origin.lower() != expected.lower():
                return JSONResponse({"detail": "不允许跨来源修改本机数据"}, status_code=403)
    response = await call_next(request)
    if request.url.path.startswith("/avatars/"):
        # Protect existing uploads too, including SVGs from earlier versions.
        response.headers["Content-Security-Policy"] = "sandbox"
        response.headers["X-Content-Type-Options"] = "nosniff"
    return response


# ---------------------------------------------------------------- 基础
@app.get("/api/health")
def health():
    return {"ok": True, "service": "ai-werewolf", "version": "1.2.0"}


@app.get("/api/decks")
def get_decks():
    return {"roles": ROLES, "presets": DECK_PRESETS}


@app.get("/api/tts/status")
def get_tts_status():
    return tts_status()


# ---------------------------------------------------------------- 资源库（头像/背景/音乐）
@app.get("/api/sources")
def list_sources(type: str):
    """列出 sources/{type}/ 下的媒体文件。type: avatar | background | music"""
    if type not in SOURCE_TYPES:
        raise HTTPException(400, "type 必须是 avatar / background / music")
    d = os.path.join(SOURCES_DIR, type)
    if not os.path.isdir(d):
        return {"files": []}
    exts = IMAGE_EXTS if type in ("avatar", "background") else AUDIO_EXTS
    files = []
    for name in sorted(os.listdir(d)):
        p = os.path.join(d, name)
        if not os.path.isfile(p):
            continue
        ext = os.path.splitext(name)[1].lower()
        if ext not in exts:
            continue
        files.append({
            "name": name,
            "size": os.path.getsize(p),
            "url": f"/sources/{type}/{name}",
        })
    return {"files": files}


# ---------------------------------------------------------------- 会话
@app.get("/api/sessions")
def list_sessions():
    return {"sessions": storage.list_sessions()}


@app.post("/api/sessions")
def create_session(body: SessionCreate):
    try:
        build_deck(body.deck_id)
    except KeyError:
        raise HTTPException(400, f"未知牌组：{body.deck_id}")
    s = storage.create_session(body.name.strip(), body.deck_id)
    return s


@app.get("/api/sessions/{sid}")
def get_session(sid: str):
    s = storage.get_session(sid)
    if not s:
        raise HTTPException(404, "对局不存在")
    return s


@app.delete("/api/sessions/{sid}")
@storage.locked_session
def delete_session(sid: str):
    if not storage.get_session(sid):
        raise HTTPException(404, "对局不存在")
    storage.delete_session(sid)
    return {"ok": True}


@app.put("/api/sessions/{sid}")
@storage.locked_session
def update_session(sid: str, body: dict):
    """更新会话级信息：阶段 / 名称 / 会话默认 LLM 与语音配置。"""
    s = storage.get_session(sid)
    if not s:
        raise HTTPException(404, "对局不存在")
    if "phase" in body:
        ph = body["phase"] or {}
        label = ph.get("label", s["phase"]["label"])
        if label not in ["休会", "夜晚", "天亮", "警长竞选", "白天发言", "投票", "放逐", "遗言", "游戏结束"]:
            raise HTTPException(400, "非法阶段")
        s["phase"] = {"label": label, "note": ph.get("note", "")[:200]}
    if "name" in body and body["name"]:
        s["name"] = body["name"].strip()[:40]
    st = body.get("settings")
    if isinstance(st, dict):
        for k in ("llm_base", "llm_key", "llm_model", "voice_api", "voice_key", "voice_name"):
            if k in st and st[k] is not None:
                s["settings"][k] = str(st[k])[:500]
    storage.save_session(s)
    return s


# ---------------------------------------------------------------- 玩家配置
@app.put("/api/sessions/{sid}/players/{seat}")
@storage.locked_session
def update_player(sid: str, seat: int, body: PlayerUpdate):
    s = storage.get_session(sid)
    if not s:
        raise HTTPException(404, "对局不存在")
    p = next((x for x in s["players"] if x["seat"] == seat and seat <= len(build_deck(s["deck_id"]))), None)
    if not p:
        raise HTTPException(404, "座位不存在")
    upd = body.model_dump(exclude_unset=True)
    for k, v in upd.items():
        if v is not None:
            p[k] = str(v)[:500]
    storage.save_session(s)
    return s


@app.post("/api/sessions/{sid}/players/{seat}/avatar")
async def upload_avatar(sid: str, seat: int, file: UploadFile = File(...)):
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in {".png", ".jpg", ".jpeg", ".gif", ".webp"}:
        raise HTTPException(400, "头像仅支持 PNG、JPEG、GIF 和 WebP")
    data = await file.read(2 * 1024 * 1024 + 1)
    if len(data) > 2 * 1024 * 1024:
        raise HTTPException(400, "头像文件不能超过 2MB")
    if not data:
        raise HTTPException(400, "空文件")
    with storage.session_lock(sid):
        s = storage.get_session(sid)
        if not s:
            raise HTTPException(404, "对局不存在")
        p = next((x for x in s["players"] if x["seat"] == seat and seat <= len(build_deck(s["deck_id"]))), None)
        if not p:
            raise HTTPException(404, "座位不存在")
        url = storage.save_avatar(sid, seat, file.filename or "avatar.png", data)
        p["avatar"] = url
        storage.save_session(s)
    return {"avatar": url}


# ---------------------------------------------------------------- 发牌
@app.post("/api/sessions/{sid}/deal")
@storage.locked_session
def deal(sid: str, body: DealRequest):
    s = storage.get_session(sid)
    if not s:
        raise HTTPException(404, "对局不存在")
    seat = body.seat
    if not (1 <= seat <= len(build_deck(s["deck_id"]))):
        raise HTTPException(400, "座位号非法")
    dealt = s["dealt"]  # seat(str) -> role_id
    if body.role_id is None:
        dealt.pop(str(seat), None)
        storage.save_session(s)
        return s
    role_id = body.role_id
    deck = build_deck(s["deck_id"])
    if role_id not in deck:
        raise HTTPException(400, f"该身份不在当前牌组中：{role_id}")
    # 校验该身份是否还有余量（统计当前已发数量）
    max_count = deck.count(role_id)
    current_count = sum(1 for r in dealt.values() if r == role_id)
    if current_count >= max_count and dealt.get(str(seat)) != role_id:
        raise HTTPException(409, f"「{ROLES[role_id]['name']}」已全部发完")
    dealt[str(seat)] = role_id
    storage.save_session(s)
    return s


@app.post("/api/sessions/{sid}/deal/random")
@storage.locked_session
def deal_random(sid: str):
    s = storage.get_session(sid)
    if not s:
        raise HTTPException(404, "对局不存在")
    import random
    deck = build_deck(s["deck_id"])
    random.shuffle(deck)
    s["dealt"] = {str(i + 1): r for i, r in enumerate(deck)}
    storage.save_session(s)
    return s


@app.post("/api/sessions/{sid}/deal/reset")
@storage.locked_session
def deal_reset(sid: str):
    s = storage.get_session(sid)
    if not s:
        raise HTTPException(404, "对局不存在")
    s["dealt"] = {}
    storage.save_session(s)
    return s


# ---------------------------------------------------------------- 记录
@app.post("/api/sessions/{sid}/log")
@storage.locked_session
def add_log(sid: str, body: LogEntryCreate):
    s = storage.get_session(sid)
    if not s:
        raise HTTPException(404, "对局不存在")
    entry = {
        "t": time.time(), "type": body.type, "seat": None, "seat_name": "法官",
        "badge": "公告" if body.type == "announce" else "备注",
        "text": body.text.strip()[:2000],
    }
    if entry["text"]:
        storage.append_log(s, entry)
    return s


@app.delete("/api/sessions/{sid}/log")
@storage.locked_session
def clear_log(sid: str):
    s = storage.get_session(sid)
    if not s:
        raise HTTPException(404, "对局不存在")
    s["log"] = []
    storage.save_session(s)
    return s


# ---------------------------------------------------------------- AI 发言（SSE 流式）
@app.post("/api/sessions/{sid}/speak")
async def speak(sid: str, body: SpeakRequest):
    s = storage.get_session(sid)
    if not s:
        raise HTTPException(404, "对局不存在")
    if not (1 <= body.seat <= len(build_deck(s["deck_id"]))):
        raise HTTPException(400, "座位号非法")
    if body.action_type not in ACTION_TYPES:
        raise HTTPException(400, f"非法行动类型：{body.action_type}")
    if str(body.seat) not in s["dealt"]:
        raise HTTPException(400, "该座位还没发到身份牌，请先在牌堆发牌")

    from .decks import ROLES
    cfg = storage.effective_llm(s, body.seat)
    if not cfg["base"]:
        raise HTTPException(400, "该玩家未配置 API 地址：请点击玩家头像填写 API 地址（本地模型如 http://localhost:11434），API Key 可为空")

    role = ROLES.get(s["dealt"][str(body.seat)], {})
    player = next((x for x in s["players"] if x["seat"] == body.seat), {})
    badge_map = {"speak": "发言", "sheriff": "警长竞选", "vote": "投票",
                 "night": "夜间行动", "self_destruct": "自爆", "last_words": "遗言"}
    badge = badge_map.get(body.action_type, "发言")
    messages = build_messages(s, body.seat, body.action_type, body.instruction)

    async def gen():
        acc = []
        try:
            async for delta in stream_chat(cfg["base"], cfg["key"], cfg["model"], messages):
                acc.append(delta)
                yield f"data: {json.dumps({'delta': delta}, ensure_ascii=False)}\n\n"
            text = "".join(acc).strip()
            entry = {
                "t": time.time(), "type": "ai", "seat": body.seat,
                "seat_name": player.get("name", f"{body.seat}号"),
                "action_type": body.action_type, "badge": badge,
                "text": text,
            }
            storage.append_log_current(sid, entry)
            yield f"data: {json.dumps({'done': True, 'text': text}, ensure_ascii=False)}\n\n"
        except LLMError as e:
            yield f"data: {json.dumps({'error': str(e)}, ensure_ascii=False)}\n\n"
            yield f"data: {json.dumps({'done': True, 'text': ''}, ensure_ascii=False)}\n\n"
        except Exception as e:  # 兜底，避免 SSE 中断无提示
            yield f"data: {json.dumps({'error': f'服务异常：{e}'}, ensure_ascii=False)}\n\n"
            yield f"data: {json.dumps({'done': True, 'text': ''}, ensure_ascii=False)}\n\n"

    return StreamingResponse(gen(), media_type="text/event-stream")


# ---------------------------------------------------------------- 静态托管
app.mount("/avatars", StaticFiles(directory=storage.AVATARS_DIR), name="avatars")
app.mount("/sources", StaticFiles(directory=SOURCES_DIR), name="sources")
app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
