# 🏰 AI 狼人杀 · 法官舞台

> 纯本地运行的 AI 狼人杀对局平台——**法官（你）发牌、主持**，12 个 AI 玩家通过各自配置的 LLM API 发言。
> 深色牌桌环形布局，原生 SPA 前端，FastAPI 后端，零构建、零外部依赖（除 Python 标准库 + FastAPI）。

![Python](https://img.shields.io/badge/Python-3.10+-blue)
![FastAPI](https://img.shields.io/badge/FastAPI-0.110+-teal)
![License](https://img.shields.io/badge/license-MIT-green)

---

## ✨ 功能特性

- **法官手动发牌**：拖拽牌堆到座位 / 点牌再点座位 / 随机发牌，发牌结果仅法官可见
- **12 个 AI 玩家独立配置**：每个座位可单独设置 API 地址、Key、模型名、头像、备注；未配置时继承会话默认
- **六类 AI 行动**：发言 / 警长竞选 / 投票 / 夜间行动 / 自爆 / 遗言，流式输出到底部记录
- **多板子支持**：镜隐迷踪（魔镜少女）、标准 12 人预女猎守、12 人白狼王守卫、标准 9 人新手局；可自行扩展
- **阶段主持**：休会 / 夜晚 / 天亮 / 警长竞选 / 白天发言 / 投票 / 放逐 / 遗言 / 游戏结束，支持阶段备注
- **外观与氛围**：自由选择背景图片（支持 gif 动图）和背景音乐（循环播放 + 音量调节）
- **资源库**：头像 / 背景 / 音乐从本地 `sources/` 目录读取，前端直接选取
- **对局隔离**：每个 session 独立 JSON 文件，互不影响；记录可导出为 txt
- **纯本地运行**：LLM 兼容任何 OpenAI 格式接口（Ollama / LM Studio / 中转 / 官方），数据不出本机

---

## 🚀 快速开始

### 环境要求

- Python 3.10+
- （可选）本地 LLM 服务，如 [Ollama](https://ollama.com/)

### 安装与启动

```bash
# 1. 克隆项目
git clone https://github.com/luoqiu654/Werewolf.git
cd Werewolf

# 2. 安装依赖
pip install -r requirements.txt

# 3. 启动服务
python -m uvicorn backend.main:app --host 127.0.0.1 --port 21345
```

Windows 用户可直接双击 `start.bat`。

浏览器打开 **http://127.0.0.1:21345** 即可。

---

## 🎮 使用流程

1. **开新对局**：首页填名字、选牌组，点「开新对局」
2. **全局设置**（房间顶栏）：填一次默认 LLM 地址与模型，12 个座位即可共用发言能力
   - 本地 Ollama 示例：地址 `http://localhost:11434`，Key 留空，模型 `qwen2.5:7b`
3. **发牌**：把右侧牌堆的牌拖到座位，或先点一张牌再点座位；也可「随机发牌」一键全发
4. **配置玩家**：点击座位头像 → 修改 AI 头像（12 预设 / 从资源库选 / 上传 / URL）、API、模型名、备注
5. **主持**：顶栏切换阶段并备注；悬停座位 → 点「发言 / 竞选 / 投票 / 夜间 / 自爆 / 遗言」让 AI 生成发言
6. **外观**：首页或房间顶栏点「外观」→ 选择背景图片和背景音乐
7. **记录**：底部对局记录实时流式更新，可导出为 txt

---

## 📁 目录结构

```
Werewolf/
├── backend/
│   ├── main.py        # FastAPI 路由 + 静态托管 + 资源目录 API
│   ├── storage.py     # 对局持久化（data/sessions/<id>.json）
│   ├── decks.py       # 角色注册表 + 预设牌组（加板子改这里）
│   ├── models.py      # Pydantic 请求模型
│   ├── llm.py         # OpenAI 兼容流式发言代理
│   ├── tts.py         # 语音朗读占位适配器（待接入）
│   └── __init__.py
├── frontend/
│   ├── index.html     # SPA 入口
│   ├── css/style.css  # 设计系统（深色牌桌 / 鎏金 / 暗红）
│   └── js/
│       ├── api.js       # fetch 封装 + SSE 流式解析
│       ├── store.js     # 全局状态 + 牌组计算 + 配置继承
│       ├── resources.js # 背景图 / 背景音乐管理（localStorage 持久化）
│       ├── ui.js        # Toast / 弹窗 / 12 个预设 SVG 头像
│       ├── views.js     # 首页 + 对局房间（环形牌桌 / 拖动发牌 / 配置弹窗）
│       └── main.js      # 入口 + hash 路由
├── sources/           # 手动放置资源（前端可直接选取）
│   ├── avatar/        #   AI 玩家头像（jpg/png/gif/webp）
│   ├── background/    #   背景图片（jpg/png/gif/webp，gif 可为动图）
│   └── music/         #   背景音乐（mp3/wav/ogg/flac/m4a/aac）
├── data/              # 运行时生成（已 gitignore）
│   ├── sessions/      #   对局 JSON
│   └── avatars/       #   上传的头像
├── tests/
│   └── smoke_test.py  # 端到端冒烟测试（15 项）
├── requirements.txt
├── start.bat          # Windows 一键启动
└── README.md
```

---

## ⚙️ 配置说明

### LLM 接入

兼容任何 OpenAI 格式接口，在「全局设置」或玩家配置中填写：

| 服务 | API 地址 | 模型名示例 | Key |
|------|---------|-----------|-----|
| Ollama | `http://localhost:11434` | `qwen2.5:7b` | 留空 |
| LM Studio | `http://localhost:1234/v1` | 按需 | 留空 |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` | `sk-...` |
| 兼容中转 | 中转站给的 base_url | 按需 | 中转站 Key |

座位自配优先，否则继承会话默认。

### 语音朗读（预留）

语音与 LLM 完全解耦。`backend/tts.py` 是占位适配器，前端「语音朗读」字段（玩家配置 / 全局设置）已留好：
语音 API 地址、Key、音色名（如 edge-tts 的 `zh-CN-XiaoxiaoNeural`）。接入时实现 `synthesize(seat, text) -> audio_url` 并暴露路由即可。

### 资源目录

把文件手动放进 `sources/` 对应子目录，前端即可选取：

- `sources/avatar/` — AI 玩家头像
- `sources/background/` — 背景图（放 gif 就是动态背景）
- `sources/music/` — 背景音乐

空目录时前端会提示完整路径，方便确认。

---

## 🃏 预设牌组

| 牌组 ID | 名称 | 配置 |
|---------|------|------|
| `mirror_mystery` | 镜隐迷踪（12人） | 魔镜少女 / 女巫 / 猎人 / 守卫 / 4 平民 / 3 狼人 / 觉醒隐狼 |
| `standard12` | 标准12人·预女猎守 | 预言家 / 女巫 / 猎人 / 守卫 / 4 平民 / 4 狼人 |
| `wolfking12` | 12人·白狼王守卫 | 预言家 / 女巫 / 猎人 / 守卫 / 4 平民 / 3 狼人 / 白狼王 |
| `standard9` | 标准9人·新手局 | 预言家 / 女巫 / 猎人 / 3 平民 / 3 狼人 |

### 加新牌组

编辑 `backend/decks.py` 的 `DECK_PRESETS`，按现有格式加一条即可。新角色需先在 `ROLES` 中定义。

---

## 🧪 测试

```bash
python tests/smoke_test.py
```

覆盖：健康检查、牌组列表、创建/删除对局、玩家配置、会话设置、单张发牌、同身份超发拦截、随机发牌、公告、未配置 API 拦截、未发牌拦截、头像上传、阶段更新、清空记录。

---

## 🛠️ 技术栈

| 层 | 技术 | 说明 |
|----|------|------|
| 后端 | FastAPI + Uvicorn | 异步 SSE 流式发言 |
| 前端 | 原生 HTML/CSS/JS | 零构建，无框架依赖 |
| 存储 | JSON 文件 | 每对局独立文件，无需数据库 |
| LLM | OpenAI 兼容 API | 本地 / 云端 / 中转均可 |
| TTS | 占位适配器 | 多后端可插拔（预留） |

---

## 📄 License

MIT
