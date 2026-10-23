"""语音朗读（TTS）适配器——占位接口。

用户后续自行选择语音 API 后，在这里补一个实现即可（edge-tts / 火山 / OpenAI / Azure 都行）。
当前所有座位语音配置留空，前端「朗读」按钮会提示未配置。
"""


class TTSNotConfigured(Exception):
    pass


def tts_status() -> dict:
    return {
        "configured": False,
        "message": "语音 API 尚未接入：在玩家配置或会话设置中填写语音 API 后即可使用。",
        "backends": ["edge-tts(免费,待接入)", "火山引擎TTS", "OpenAI TTS", "Azure TTS"],
    }
