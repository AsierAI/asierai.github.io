#!/usr/bin/env python
"""Sirve el visor compilado (viewer/dist) en local y abre el navegador.

Uso:  .venv\\Scripts\\python scripts\\serve_viewer.py [puerto]
No necesita Internet: todos los datos (MDT, LiDAR, edificios, CAD, GLB) son locales.
"""
from __future__ import annotations

import functools
import http.server
import socket
import sys
import threading
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "viewer" / "dist"


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".json": "application/json; charset=utf-8",
        ".glb": "model/gltf-binary",
        ".gltf": "model/gltf+json",
        ".dxf": "application/dxf",
        ".asc": "text/plain; charset=utf-8",
        ".3dm": "application/octet-stream",
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".jpg": "image/jpeg",
        ".png": "image/png",
    }

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass


def pick_port(preferred: int) -> int:
    for port in [preferred] + list(range(preferred + 1, preferred + 12)):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", port)) != 0:
                return port
    return preferred


def main() -> int:
    if not (DIST / "index.html").exists():
        print("No existe viewer/dist. Ejecuta primero: cd viewer && npm run build")
        return 1
    preferred = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 8018
    no_browser = "--no-browser" in sys.argv
    port = pick_port(preferred)
    url = f"http://localhost:{port}/"
    handler = functools.partial(Handler, directory=str(DIST))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    print(f"Miramar 3D -> {url}")
    print("Pulsa Ctrl+C para detener el servidor.")
    if not no_browser:
        threading.Timer(0.7, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor detenido.")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
