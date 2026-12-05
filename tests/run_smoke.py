"""Run the API smoke test against a disposable copy, never the user's data."""
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import time

import httpx

ROOT = Path(__file__).resolve().parents[1]


def main():
    with tempfile.TemporaryDirectory(prefix="werewolf-smoke-") as tmp:
        isolated = Path(tmp)
        for directory in ("backend", "frontend"):
            shutil.copytree(ROOT / directory, isolated / directory,
                            ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
        (isolated / "sources").mkdir()

        # Ask the OS for an available local port. Uvicorn starts immediately after.
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        base = f"http://127.0.0.1:{port}"
        server = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", str(port)],
            cwd=isolated, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        try:
            deadline = time.monotonic() + 20
            while time.monotonic() < deadline:
                if server.poll() is not None:
                    raise RuntimeError("测试服务启动失败")
                try:
                    if httpx.get(f"{base}/api/health", timeout=1).status_code == 200:
                        break
                except httpx.HTTPError:
                    pass
                time.sleep(0.1)
            else:
                raise RuntimeError("等待测试服务启动超时")
            return subprocess.run([sys.executable, str(ROOT / "tests" / "smoke_test.py"), base],
                                  cwd=isolated, check=False).returncode
        finally:
            server.terminate()
            try:
                server.wait(timeout=5)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait()


if __name__ == "__main__":
    sys.exit(main())
