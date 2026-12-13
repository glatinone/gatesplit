"""Serve two independent loopback origins. No remote calls or writes."""
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread

ROOT = Path(__file__).resolve().parent


class Static(SimpleHTTPRequestHandler):
    def end_headers(self):
        if self.path.split("?")[0].endswith(".json"):
            self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        super().end_headers()


def site(port, folder):
    handler = partial(Static, directory=str(ROOT / folder))
    return ThreadingHTTPServer(("127.0.0.1", port), handler)


if __name__ == "__main__":
    with site(8080, "dist") as desk, site(8081, "peer") as partner:
        print("Open http://127.0.0.1:8080/  |  Venue data: 127.0.0.1:8081  |  Ctrl+C to stop", flush=True)
        Thread(target=partner.serve_forever, daemon=True).start()
        try:
            desk.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            partner.shutdown()
