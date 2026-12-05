"""Regression tests for model privacy, session consistency, and deck size."""
import tempfile
import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend import llm, main, storage


class BackendRegressions(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.data_dir = patch.object(storage, "SESSIONS_DIR", self.tmp.name)
        self.data_dir.start()
        self.client = TestClient(main.app, base_url="http://localhost")

    def tearDown(self):
        self.client.close()
        self.data_dir.stop()
        self.tmp.cleanup()

    def create(self, deck="standard12"):
        return self.client.post("/api/sessions", json={"name": "test", "deck_id": deck}).json()

    def test_chat_url_preserves_port_and_non_v1_suffix(self):
        self.assertEqual(llm.chat_url("http://localhost:11431"), "http://localhost:11431/v1/chat/completions")
        self.assertEqual(llm.chat_url("https://example.test/proxy/v1/"), "https://example.test/proxy/v1/chat/completions")
        self.assertEqual(llm.chat_url("https://example.test/proxy1"), "https://example.test/proxy1/v1/chat/completions")

    def test_night_actions_only_visible_to_actor(self):
        session = storage._new_session("test", "standard12")
        session["dealt"] = {"1": "seer", "2": "witch"}
        session["log"] = [
            {"seat": 1, "seat_name": "1号", "action_type": "night", "text": "private-seer"},
            {"seat": 2, "seat_name": "2号", "action_type": "night", "text": "private-witch"},
            {"seat": 2, "seat_name": "2号", "action_type": "speak", "text": "public-speech"},
        ]
        context = llm.build_messages(session, 1, "speak", None)[1]["content"]
        self.assertIn("private-seer", context)
        self.assertNotIn("private-witch", context)
        self.assertIn("public-speech", context)

    def test_nine_player_deck_rejects_out_of_range_seats(self):
        session = self.create("standard9")
        sid = session["id"]
        self.assertEqual(len(session["players"]), 9)
        self.assertEqual(self.client.get("/api/sessions").json()["sessions"][0]["player_count"], 9)
        response = self.client.post(f"/api/sessions/{sid}/deal", json={"seat": 10, "role_id": "seer"})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.client.put(f"/api/sessions/{sid}/players/10", json={"name": "invalid"}).status_code, 404)

    def test_stream_keeps_changes_made_while_model_responds(self):
        session = self.create()
        sid = session["id"]
        self.client.put(f"/api/sessions/{sid}", json={"settings": {"llm_base": "http://localhost:1234"}})
        self.client.post(f"/api/sessions/{sid}/deal", json={"seat": 1, "role_id": "seer"})

        async def fake_stream(*args):
            yield "hello"
            main.update_session(sid, {"name": "changed during stream"})
            main.add_log(sid, main.LogEntryCreate(text="judge update"))
            yield " world"

        with patch.object(main, "stream_chat", fake_stream):
            response = self.client.post(f"/api/sessions/{sid}/speak", json={"seat": 1})
        self.assertEqual(response.status_code, 200)
        saved = self.client.get(f"/api/sessions/{sid}").json()
        self.assertEqual(saved["name"], "changed during stream")
        self.assertEqual([entry["text"] for entry in saved["log"]], ["judge update", "hello world"])

    def test_failed_write_does_not_destroy_previous_session(self):
        session = self.create()
        session["name"] = "new name"
        with patch.object(storage.json, "dump", side_effect=OSError("disk error")):
            with self.assertRaises(OSError):
                storage.save_session(session)
        self.assertEqual(storage.get_session(session["id"])["name"], "test")

    def test_local_host_and_origin_guards(self):
        body = {"name": "test", "deck_id": "standard12"}
        self.assertEqual(self.client.post("/api/sessions", json=body, headers={"Origin": "https://attacker.test"}).status_code, 403)
        self.assertEqual(self.client.post("/api/sessions", json=body, headers={"Origin": "http://localhost"}).status_code, 200)
        self.assertEqual(self.client.post("/api/sessions", json=body).status_code, 200)
        self.assertEqual(self.client.get("/api/sessions", headers={"Host": "attacker.test"}).status_code, 403)

    def test_svg_upload_rejected_and_existing_svg_sandboxed(self):
        sid = self.create()["id"]
        files = {"file": ("avatar.svg", b"<svg xmlns='http://www.w3.org/2000/svg'/>", "image/svg+xml")}
        self.assertEqual(self.client.post(f"/api/sessions/{sid}/players/1/avatar", files=files).status_code, 400)
        with tempfile.NamedTemporaryFile(dir=storage.AVATARS_DIR, suffix=".svg", delete=False) as f:
            f.write(b"<svg xmlns='http://www.w3.org/2000/svg'/>")
            path = f.name
        try:
            response = self.client.get("/avatars/" + os.path.basename(path))
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.headers["content-security-policy"], "sandbox")
            self.assertEqual(response.headers["x-content-type-options"], "nosniff")
        finally:
            os.remove(path)

    def test_global_key_not_sent_to_different_player_service(self):
        session = storage._new_session("test", "standard12")
        session["settings"].update(llm_base="http://localhost:11434/v1", llm_key="global-secret")
        player = session["players"][0]
        self.assertEqual(storage.effective_llm(session, 1)["key"], "global-secret")
        player["api_base"] = "http://localhost:11434/"
        self.assertEqual(storage.effective_llm(session, 1)["key"], "global-secret")
        player["api_base"] = "https://other.example/v1"
        self.assertEqual(storage.effective_llm(session, 1)["key"], "")
        player["api_key"] = "seat-secret"
        self.assertEqual(storage.effective_llm(session, 1)["key"], "seat-secret")


if __name__ == "__main__":
    unittest.main()
