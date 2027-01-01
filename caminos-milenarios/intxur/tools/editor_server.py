# -*- coding: utf-8 -*-
"""Servidor local del editor de trazados de Intxur.

Uso (desde la carpeta intxur, o desde cualquier sitio con la ruta a este archivo):
    python tools/editor_server.py            -> http://127.0.0.1:8770/editor.html  (abre el navegador)
    python tools/editor_server.py 8800       -> otro puerto

Sirve la carpeta intxur/ (editor.html, data/, index.html...) y atiende POST /guardar:
guarda el JSON que envía el editor en data/edicion_trazado.json y las máscaras pintadas en
data/edicion_muros.png y data/edicion_fosos.png. Solo biblioteca estándar de Python.
"""
import base64
import http.server
import json
import os
import sys
import webbrowser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # carpeta intxur/
DATA = os.path.join(ROOT, 'data')


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def log_message(self, fmt, *args):
        pass

    def _json(self, code, obj):
        raw = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(raw)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(raw)

    def do_POST(self):
        path = self.path.split('?')[0]
        if path != '/guardar':
            self._json(404, {'ok': False, 'error': 'ruta desconocida'})
            return
        try:
            n = int(self.headers.get('Content-Length', '0'))
            data = json.loads(self.rfile.read(n).decode('utf-8'))
            os.makedirs(DATA, exist_ok=True)
            out_json = os.path.join(DATA, 'edicion_trazado.json')
            with open(out_json, 'w', encoding='utf-8') as f:
                json.dump(data, f, ensure_ascii=False)
            written = {}
            for key, fname in (('muros', 'edicion_muros.png'), ('fosos', 'edicion_fosos.png')):
                url = (data.get('capas') or {}).get(key, '')
                if url.startswith('data:image/png;base64,'):
                    raw = base64.b64decode(url.split(',', 1)[1])
                    with open(os.path.join(DATA, fname), 'wb') as f:
                        f.write(raw)
                    written[fname] = len(raw)
            print('Guardado:', out_json, written)
            self._json(200, {'ok': True, 'archivo': 'data/edicion_trazado.json', 'pngs': written})
        except Exception as e:                                    # noqa: BLE001
            print('ERROR al guardar:', e)
            self._json(500, {'ok': False, 'error': str(e)})


class Server(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8770
    srv = Server(('127.0.0.1', port), Handler)
    url = f'http://127.0.0.1:{port}/editor.html'
    print('Editor de trazados de Intxur: ' + url)
    print('(Ctrl+C para parar; lo que pintes se guarda en data/edicion_trazado.json)')
    try:
        webbrowser.open(url)
    except Exception:
        pass
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print('\nparado')


if __name__ == '__main__':
    main()