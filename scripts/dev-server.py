#!/usr/bin/env python3
"""خادم تطوير بسيط لتطبيق «مُحاضرة».

يُستخدم من scripts/dev.mjs عند توفر Python، ويوفّر أنواع MIME الصحيحة
لملفات .mjs و .webmanifest حتى تعمل وحدات ES و Service Worker محلياً.
"""

import argparse
import functools
import http.server
import os
import socketserver


EXTRA_TYPES = {
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".webm": "video/webm",
    ".mp3": "audio/mpeg",
}


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        self.send_header("Service-Worker-Allowed", "/")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def log_message(self, fmt, *args):
        # إخراج هادئ؛ الرسائل المهمة تظهر في المتصفح.
        return


def main():
    parser = argparse.ArgumentParser(description="Muhadara static dev server")
    parser.add_argument("--root", default="dist", help="المجلد المراد خدمته")
    parser.add_argument("--port", type=int, default=5173, help="رقم المنفذ")
    parser.add_argument("--host", default="127.0.0.1", help="عنوان الاستماع")
    args = parser.parse_args()

    root = os.path.abspath(args.root)
    if not os.path.isdir(root):
        raise SystemExit(f"المجلد غير موجود: {root}")

    Handler.extensions_map.update(EXTRA_TYPES)
    handler = functools.partial(Handler, directory=root)

    class Server(socketserver.ThreadingTCPServer):
        allow_reuse_address = True
        daemon_threads = True

    with Server((args.host, args.port), handler) as server:
        print(f"muhadara server ready: http://{args.host}:{args.port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
