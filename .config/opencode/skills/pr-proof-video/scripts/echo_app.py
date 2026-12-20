# /// script
# requires-python = ">=3.11"
# ///
"""Stand-in upstream: shows the exact path it received and whether it rendered inside an iframe.

Run: uv run echo_app.py [port]   (default 8501)
"""

import sys
from html import escape
from http.server import BaseHTTPRequestHandler, HTTPServer

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8501


class EchoHandler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        body = (
            "<html><body style='font:20px monospace;padding:48px 24px'>"
            "<h2>echo upstream</h2>"
            f"<p>upstream saw: <b>{escape(self.path)}</b></p>"
            "<p id='frame'></p>"
            "<script>document.getElementById('frame').textContent = window.top === window"
            " ? 'rendered top-level' : 'rendered inside an iframe'</script>"
            "</body></html>"
        ).encode()
        self.send_response(200)
        self.send_header("content-type", "text/html")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


HTTPServer(("127.0.0.1", PORT), EchoHandler).serve_forever()
