"""AI 发言代理：调用 OpenAI 兼容接口（本地 Ollama / 任意中转 / 官方 API 均可）。

每个座位独立配置 base_url / api_key / model；未配置时由路由层给出明确提示，
不会偷偷换用其他模型。支持流式输出（SSE）。
"""
import json
import httpx

DEFAULT_TIMEOUT = httpx.Timeout(180.0, connect=20.0)

ACTION_PROMPTS = {
    "speak": "请发表你的日常发言：结合当前阶段和场上局势，说出你的观点、逻辑或身份信息（可说谎）。控制在 80~200 字，口语化，像真人玩家。",
    "sheriff": "现在是警长竞选发言：请发表你的竞选宣言，说明为什么你值得当警长。80~200字，口语化。",
    "vote": "现在到了投票环节：请决定你投谁，并给出理由。先输出一行【我投 X 号】，再补充 1~2 句理由。",
    "night": "现在是夜晚行动时间：请按你的身份技能执行夜间行动。先输出一行【行动：具体内容】，再补充 1~2 句内心独白。",
    "self_destruct": "你决定自爆：请给出你的自爆宣言，说明身份和动机，然后闭嘴（自爆无遗言）。40~120字。",
    "last_words": "你被放逐/死亡，请留下遗言：说明你的身份、遗言式逻辑和给好人的建议。80~150字。",
}

BOARD_RULES = {
    "mirror_mystery": "板子：镜隐迷踪（12人）。好人阵营8人：魔镜少女/女巫/猎人/守卫各1 + 平民4；狼人阵营4人：狼人3 + 觉醒隐狼1。好人获胜需放逐全部狼人；狼人获胜需屠边（杀光所有神职或所有平民）。",
    "standard12": "板子：标准12人·预女猎守。好人阵营8人：预言家/女巫/猎人/守卫各1 + 平民4；狼人4。好人需放逐全部狼人；狼人需屠边（杀光神职或平民）。",
    "wolfking12": "板子：12人·白狼王守卫。好人阵营8人：预言家/女巫/猎人/守卫各1 + 平民4；狼人4（含白狼王，白狼王可自爆带人）。狼人屠边获胜。",
    "standard9": "板子：标准9人·新手局。好人6人：预言家/女巫/猎人各1 + 平民3；狼人3。好人需放逐全部狼人；狼人需屠边。",
}


class LLMError(Exception):
    pass


def build_messages(s: dict, seat: int, action_type: str, instruction: str | None):
    """构造该 AI 的上下文：身份卡 + 板子规则 + 当前阶段 + 最近记录。"""
    player = next((x for x in s["players"] if x["seat"] == seat), None)
    role_id = s.get("dealt", {}).get(str(seat))
    from .decks import ROLES, deck_meta
    role = ROLES.get(role_id) or {"name": "未知身份", "faction": "?", "desc": ""}
    meta = deck_meta(s["deck_id"]) or {}
    rule_text = BOARD_RULES.get(s["deck_id"], meta.get("desc", ""))

    # 最近记录（供 AI 了解场上局势）
    # Night actions are private to their actor. Never pass another player's
    # private action to the model, even when it appears in the judge's log.
    recent = [e for e in s["log"]
              if e.get("action_type") != "night" or e.get("seat") == seat][-14:]
    lines = []
    for e in recent:
        who = e.get("seat_name") or (f"{e['seat']}号" if e.get("seat") else "法官")
        tag = e.get("badge", "")
        lines.append(f"{who}{'（' + tag + '）' if tag else ''}：{e['text']}")
    log_text = "\n".join(lines) if lines else "（暂无记录，你是第一个发言的）"

    sys_prompt = f"""你正在参与一局由人类法官（上帝视角）主持的 AI 狼人杀对局，你扮演其中的一名玩家。

你的身份：
- 座位：{seat}号玩家（你的名字叫 {player.get('name', f'{seat}号')}）
- 身份：{role.get('name', '?')}（阵营：{'好人' if role.get('faction') == 'good' else '狼人'}）
- 身份说明：{role.get('desc', '')}

{rule_text}

游戏规则与角色扮演要求：
1. 你是一个真人玩家，说话口语化、有情绪、有逻辑，可以藏身份、可以骗人，也可以跳身份。
2. 绝对不要提到“我是AI”“我是模型”“根据我的训练”之类的话。
3. 你只能知道你自己的身份和规则允许你知道的信息；不要编造你没做过的查验/行动结果，夜间行动按法官安排进行。
4. 当前阶段：{s.get('phase', {}).get('label', '休会')}。
5. 输出只给出你要说的发言内容本身，不要加“好的”“收到”之类的应答语，不要用引号包住整段话。"""

    user_text = ACTION_PROMPTS.get(action_type, ACTION_PROMPTS["speak"])
    if instruction and instruction.strip():
        user_text += f"\n\n法官的额外指示：{instruction.strip()}"
    user_text += f"\n\n场上已知信息（截至当前）：\n{log_text}"

    return [
        {"role": "system", "content": sys_prompt},
        {"role": "user", "content": user_text},
    ]


def chat_url(base_url: str):
    base = base_url.rstrip("/")
    if base.endswith("/v1"):
        base = base[:-3]
    return base + "/v1/chat/completions"


async def stream_chat(base_url: str, api_key: str, model: str, messages: list):
    """流式调用 OpenAI 兼容 chat/completions，逐段 yield 文本。"""
    url = chat_url(base_url)
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    payload = {
        "model": model or "qwen2.5:7b",
        "messages": messages,
        "stream": True,
        "temperature": 0.85,
        "max_tokens": 600,
    }
    try:
        async with httpx.AsyncClient(timeout=DEFAULT_TIMEOUT) as client:
            async with client.stream("POST", url, json=payload, headers=headers) as resp:
                if resp.status_code != 200:
                    body = (await resp.aread()).decode("utf-8", "replace")[:400]
                    raise LLMError(f"HTTP {resp.status_code}：{body}")
                async for line in resp.aiter_lines():
                    if not line or not line.startswith("data:"):
                        continue
                    data = line[len("data:"):].strip()
                    if data == "[DONE]":
                        break
                    try:
                        chunk = json.loads(data)
                        delta = chunk["choices"][0]["delta"].get("content", "")
                    except Exception:
                        continue
                    if delta:
                        yield delta
    except LLMError:
        raise
    except httpx.HTTPError as e:
        raise LLMError(f"连接失败：{e.__class__.__name__}: {e}")
