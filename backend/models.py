"""Pydantic 请求/响应模型。"""
from typing import Optional, Literal
from pydantic import BaseModel, Field

ACTION_TYPES = ["speak", "sheriff", "vote", "night", "self_destruct", "last_words"]
PHASE_LABELS = ["休会", "夜晚", "天亮", "警长竞选", "白天发言", "投票", "放逐", "遗言", "游戏结束"]


class SessionCreate(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    deck_id: str


class PhaseUpdate(BaseModel):
    label: str = "白天发言"
    note: str = ""


class PlayerUpdate(BaseModel):
    """玩家（座位）配置更新：只更新传入的字段。"""
    name: Optional[str] = None
    api_base: Optional[str] = None
    api_key: Optional[str] = None
    model: Optional[str] = None
    note: Optional[str] = None
    voice_api: Optional[str] = None
    voice_key: Optional[str] = None
    voice_name: Optional[str] = None


class SessionSettingsUpdate(BaseModel):
    """会话级默认 LLM / 语音配置（玩家未单独配置时继承）。"""
    llm_base: Optional[str] = None
    llm_key: Optional[str] = None
    llm_model: Optional[str] = None
    voice_api: Optional[str] = None
    voice_key: Optional[str] = None
    voice_name: Optional[str] = None


class DealRequest(BaseModel):
    seat: int
    role_id: Optional[str] = None  # None 表示收回该座位已发的牌


class LogEntryCreate(BaseModel):
    """法官手动添加的记录（公告 / 补充信息）。"""
    type: Literal["announce", "note"] = "announce"
    text: str


class SpeakRequest(BaseModel):
    seat: int
    action_type: str = "speak"  # speak/sheriff/vote/night/self_destruct/last_words
    instruction: Optional[str] = None  # 法官给该 AI 的额外指令
