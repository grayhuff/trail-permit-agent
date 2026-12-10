import http.client
import json
import threading
import unittest
from http.server import ThreadingHTTPServer
from unittest.mock import patch
from io import BytesIO
from local_agent import Handler, KEYS

class LocalPreferenceTests(unittest.TestCase):
    def setUp(self):
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.model = "test-model"
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def post(self, data, origin="http://127.0.0.1:8765"):
        conn = http.client.HTTPConnection(*self.server.server_address)
        conn.request("POST", "/api/preferences", json.dumps(data), {"Host":"127.0.0.1:8765","Origin":origin})
        resp = conn.getresponse()
        result = resp.status, json.loads(resp.read())
        conn.close()
        return result

    def test_extracts_only_valid_boolean_slots(self):
        tags = {k:k=="morning" for k in KEYS}
        reply = {"message":{"content":json.dumps(tags)}}
        with patch("local_agent.urlopen", return_value=BytesIO(json.dumps(reply).encode())):
            self.assertEqual(self.post({"notes":"First light"}), (200, {"tags":tags}))

    def test_invalid_model_output_falls_back(self):
        with patch("local_agent.urlopen", return_value=BytesIO(b'{"message":{"content":"invalid"}}')):
            self.assertEqual(self.post({"notes":"sunrise"}), (200, {"tags":None}))

    def test_other_origins_and_oversize_requests(self):
        self.assertEqual(self.post({"notes":"x"}, "https://example.org")[0], 403)
        self.assertEqual(self.post({"notes":"x"*700})[0], 400)
