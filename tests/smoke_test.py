"""对指定的测试服务执行 API 冒烟测试；推荐使用 run_smoke.py 隔离运行。"""
import base64
import sys
import httpx

# CI on Windows may default to a legacy code page even when output is redirected.
sys.stdout.reconfigure(encoding="utf-8")
sys.stderr.reconfigure(encoding="utf-8")

if len(sys.argv) != 2:
    raise SystemExit("请使用 python tests/run_smoke.py，或显式提供测试服务地址。")
BASE = sys.argv[1]
c = httpx.Client(base_url=BASE, timeout=30)


def check(name, cond, extra=""):
    mark = "PASS" if cond else "FAIL"
    print(f"[{mark}] {name} {extra}")
    if not cond:
        raise SystemExit(1)


# 1. 健康检查
r = c.get("/api/health")
check("health", r.status_code == 200 and r.json()["ok"])

# 2. 牌组
r = c.get("/api/decks")
d = r.json()
check("decks", r.status_code == 200 and len(d["presets"]) == 4 and len(d["roles"]) == 9)

# 3. 创建对局
r = c.post("/api/sessions", json={"name": "冒烟测试·镜隐迷踪", "deck_id": "mirror_mystery"})
s = r.json()
check("create session", r.status_code == 200 and len(s["players"]) == 12, s.get("id", ""))

# 4. 配置玩家 1 号
r = c.put(f"/api/sessions/{s['id']}/players/1",
          json={"api_base": "http://localhost:11434", "model": "qwen2.5:7b", "note": "测试"})
s = r.json()
check("update player", r.status_code == 200 and s["players"][0]["api_base"] == "http://localhost:11434")

# 5. 会话默认 LLM
r = c.put(f"/api/sessions/{s['id']}", json={"settings": {"llm_base": "http://localhost:11434", "llm_model": "qwen2.5:7b"}})
s = r.json()
check("session settings", r.status_code == 200 and s["settings"]["llm_base"] == "http://localhost:11434")

# 6. 单张发牌 + 同身份超发拦截（镜隐迷踪：魔镜少女只有 1 张）
r = c.post(f"/api/sessions/{s['id']}/deal", json={"seat": 1, "role_id": "mirror_maiden"})
s = r.json()
check("deal seat1", r.status_code == 200 and s["dealt"]["1"] == "mirror_maiden")
r = c.post(f"/api/sessions/{s['id']}/deal", json={"seat": 2, "role_id": "mirror_maiden"})
check("deal duplicate mirror_maiden blocked", r.status_code == 409)

# 7. 随机发牌
r = c.post(f"/api/sessions/{s['id']}/deal/random", json={})
s = r.json()
dealt_count = len(s["dealt"])
check("deal random", r.status_code == 200 and dealt_count == 12, f"dealt={dealt_count}")

# 8. 公告
r = c.post(f"/api/sessions/{s['id']}/log", json={"type": "announce", "text": "天黑请闭眼"})
s = r.json()
check("announce", r.status_code == 200 and len(s["log"]) == 1)

# 9. 未配置 API 的发言 → 明确 400
s2 = c.post("/api/sessions", json={"name": "临时局", "deck_id": "standard9"}).json()
c.post(f"/api/sessions/{s2['id']}/deal/random", json={})
r = c.post(f"/api/sessions/{s2['id']}/speak", json={"seat": 1, "action_type": "speak"})
check("speak without api -> 400", r.status_code == 400, r.text[:80])

# 10. 未发牌座位发言 → 400
# 新建尚未发牌的对局，避免调用外部 LLM。
s2b = c.post("/api/sessions", json={"name": "临时局2", "deck_id": "standard9"}).json()
r = c.post(f"/api/sessions/{s2b['id']}/speak", json={"seat": 1, "action_type": "speak"})
check("speak without deal -> 400", r.status_code == 400 and "发牌" in r.text)

# 11. 头像上传
png = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aWQAAAAASUVORK5CYII=")
files = {"file": ("avatar.png", png, "image/png")}
r = c.post(f"/api/sessions/{s['id']}/players/3/avatar", files=files)
check("avatar upload", r.status_code == 200 and r.json()["avatar"].startswith("/avatars/"))

# 12. 阶段更新
r = c.put(f"/api/sessions/{s['id']}", json={"phase": {"label": "夜晚", "note": "首夜"}})
s = r.json()
check("phase update", r.status_code == 200 and s["phase"]["label"] == "夜晚")

# 13. 清空记录 + 列表 + 删除
c.delete(f"/api/sessions/{s['id']}/log")
r = c.get(f"/api/sessions/{s['id']}")
check("clear log", len(r.json()["log"]) == 0)
r = c.get("/api/sessions")
before = len(r.json()["sessions"])
c.delete(f"/api/sessions/{s['id']}")
c.delete(f"/api/sessions/{s2['id']}")
c.delete(f"/api/sessions/{s2b['id']}")
r = c.get("/api/sessions")
check("delete sessions", len(r.json()["sessions"]) == before - 3)

print("\n全部冒烟测试通过 ✅")
