# Werewolf V1.2 审计记录

## 范围和方法

对 V1.1 本地源码的后端、前端、依赖、测试、文档和发布配置进行静态审阅，并针对发现的问题实施 V1.2 修复。验证包括隔离 API 冒烟测试、后端回归测试、Node 前端逻辑测试，以及 Chrome 中的 9 人局创建、发牌、菜单、弹窗和窄屏布局检查。此记录不是渗透测试或完整规则正确性证明；真实模型服务、完整浏览器自动化和真实移动设备未在这些测试中覆盖。

## V1.2 已处理

| 问题 | 处理及证据 |
| --- | --- |
| 夜间行动记录会进入其他玩家的模型上下文 | 只向行动者提供对应夜间行动，过滤后取最近 14 条；法官公告、备注及普通发言仍共享。见 [`backend/llm.py`](backend/llm.py) 和 [`tests/test_backend_regressions.py`](tests/test_backend_regressions.py)。 |
| 配置其他玩家服务地址时可能沿用全局 Key | 只有未单独设置地址或地址与全局服务一致时才继承全局 Key，前后端逻辑一致。见 [`backend/storage.py`](backend/storage.py)、[`frontend/js/store.js`](frontend/js/store.js) 和两套回归测试。 |
| 本地 API 缺少基本浏览器来源防护；SVG 上传可引入主动内容 | API 检查本机 Host，写请求携带 Origin 时检查同源；新头像限制为指定图片扩展名并限制大小，旧头像响应增加沙箱和类型嗅探防护。见 [`backend/main.py`](backend/main.py) 和后端回归测试。这些措施不构成用户认证。 |
| 流式响应结束时覆盖期间更新的会话，写入失败可能损坏文件 | 流结束后重新读取最新会话再追加；同进程会话修改加锁，写文件采用临时文件替换。见 [`backend/storage.py`](backend/storage.py)、[`backend/main.py`](backend/main.py) 和后端回归测试。 |
| 9 人牌组仍按 12 人座位处理 | 新建会话按牌组人数创建座位并校验座位范围，前端也兼容旧存档。见 [`backend/storage.py`](backend/storage.py)、[`backend/main.py`](backend/main.py)、[`frontend/js/views.js`](frontend/js/views.js)。 |
| 模型接口地址中的末尾字符可能被错误删除 | 使用明确的 `/v1` 后缀处理，保留其他路径和端口。见 [`backend/llm.py`](backend/llm.py) 和后端回归测试。 |
| 牌堆余量、座位操作和房间切换存在交互错误 | 修复余量与用尽状态、菜单点击误触发发牌、旧请求覆盖当前页面等问题，并调整移动端交互。见 [`frontend/js/views.js`](frontend/js/views.js)、[`frontend/js/store.js`](frontend/js/store.js) 和 [`tests/frontend_test.js`](tests/frontend_test.js)。 |
| SSE 中断或错误可能被误认为完成 | 前端显式处理错误、未完成中断及不同换行形式。见 [`frontend/js/api.js`](frontend/js/api.js) 和前端回归测试。 |
| 弹窗缺乏足够键盘支持；嵌套资源选择影响原弹窗 | 增加焦点管理、Escape 关闭和关联标签，保留嵌套弹窗状态。见 [`frontend/js/ui.js`](frontend/js/ui.js)、[`frontend/js/views.js`](frontend/js/views.js)。 |
| 旧冒烟测试可能修改用户正在使用的服务 | 默认入口改用临时应用副本和独立端口；直接运行旧测试需显式指定地址。见 [`tests/run_smoke.py`](tests/run_smoke.py)、[`tests/smoke_test.py`](tests/smoke_test.py)。 |
| 缺少持续集成及版本信息不一致 | 增加 Windows/Linux 测试矩阵，服务版本更新为 1.2.1。见 [`.github/workflows/test.yml`](.github/workflows/test.yml)、[`backend/main.py`](backend/main.py)。 |

## 剩余限制及建议

1. **本地安全边界**：服务没有用户认证，本机其他进程仍可访问 API；密钥在会话 JSON 中明文存储。应保持仅绑定回环地址并保护数据目录；若将来需要多用户或远程访问，需重新设计认证、授权和密钥存储。见 [`backend/main.py`](backend/main.py)、[`backend/storage.py`](backend/storage.py)。
2. **模型隐私**：身份、法官指示和可见的近期记录会发送给所配置的模型服务。法官的公告与备注对各玩家共享；主持者应避免把需要保密的信息写入这些记录。见 [`backend/llm.py`](backend/llm.py)。
3. **并发和数据管理**：锁仅覆盖单个 Python 进程，不适合多个服务进程同时修改同一目录；删除对局不删除头像。头像上传只检查扩展名、大小和非空，没有验证图片内容。见 [`backend/storage.py`](backend/storage.py)、[`backend/main.py`](backend/main.py)。
4. **游戏能力**：阶段、行动和胜负仍由法官管理，模型输出不是自动规则裁判；TTS 是占位实现。见 [`backend/tts.py`](backend/tts.py)、[`README.md`](README.md)。
5. **前端验证**：Node 测试使用模拟环境，不能代替完整浏览器、屏幕阅读器和真实移动设备测试。玩家配置弹窗中上传头像会立即保存，即使随后取消配置仍保留头像。
6. **供应链和许可**：[`requirements.txt`](requirements.txt) 只列依赖最低版本，没有锁定解析结果；应定期复核升级与兼容性。仓库未附许可证文件，需权利人明确版权和授权后再添加。

V1.2.1 补丁修复了 Windows 英文系统中测试输出中文时的编码错误。

## 本机验证

2026-12-05 在 Windows、Python 3.12 隔离虚拟环境和 Node 24 下执行：

```text
python tests/run_smoke.py                                      15 项通过
python -m unittest discover -s tests -p "test_backend_regressions.py" -v   8 项通过
node tests/frontend_test.js                                   通过
Chrome 隔离浏览器检查（9 人局和窄屏布局）                     通过
```

当前安装的测试依赖提示 Starlette TestClient 使用 `httpx` 已弃用，后续升级应复核兼容性。GitHub Actions 已配置，但本机执行结果不代表远端矩阵已经通过。
