@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================
echo   AI 狼人杀 · 法官舞台  启动中...
echo   浏览器将打开 http://127.0.0.1:21345
echo   关闭本窗口即停止服务
echo ============================================
start "" http://127.0.0.1:21345
python -m uvicorn backend.main:app --host 127.0.0.1 --port 21345
pause
