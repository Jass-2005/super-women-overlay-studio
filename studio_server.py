"""
Photo & Video Overlay Studio - Local Smart Media Server
Serves static assets on port 8080 and provides fast local endpoints for:
- /api/health          : Checks available media backends (HEIC, FFmpeg)
- /api/convert-image   : Converts HEIC/HEIF, TIFF, RAW, BMP, WEBP, AVIF -> PNG/JPEG with auto EXIF rotation
- /api/transcode-video : Converts MKV, AVI, MOV, 3GP, WMV, FLV, HEVC -> browser-playable H.264 MP4
"""

import io
import json
import os
import subprocess
import sys
import tempfile
import urllib.parse
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from PIL import Image, ImageOps

try:
    import pillow_heif
    pillow_heif.register_heif_opener()
    HEIF_AVAILABLE = True
except ImportError:
    HEIF_AVAILABLE = False

try:
    import imageio_ffmpeg
    FFMPEG_EXE = imageio_ffmpeg.get_ffmpeg_exe()
    FFMPEG_AVAILABLE = bool(FFMPEG_EXE and Path(FFMPEG_EXE).exists())
except Exception:
    FFMPEG_EXE = None
    FFMPEG_AVAILABLE = False

PORT = int(os.environ.get("PORT", "8080"))
# Bind to localhost only by default. The project folder also holds private
# documents, so it must not be reachable from the LAN unless you opt in with
# HOST=0.0.0.0 (e.g. to open the studio from a phone on the same Wi-Fi).
HOST = os.environ.get("HOST", "127.0.0.1")
ROOT_DIR = Path(__file__).parent.resolve()

# Only these app files are served — nothing else in the folder (PDFs, ZIPs,
# WhatsApp exports, source .py files) is ever exposed over HTTP.
STATIC_ALLOWLIST = {
    "index.html", "app.js", "style.css", "overlay_data.js",
    "jszip.min.js", "heic2any.min.js",
    "rajasansi-superwomen-overlay-4x5.png", "rajasansi-superwomen-overlay-9x16.png",
    "Ubuntu-Regular.ttf", "Ubuntu-Bold.ttf",
}

MAX_UPLOAD_BYTES = int(os.environ.get("MAX_UPLOAD_MB", "2048")) * 1024 * 1024


class StudioRequestHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT_DIR), **kwargs)

    def end_headers(self):
        # Prevent aggressive browser caching during active updates
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def log_message(self, format, *args):
        # Keep the console readable: only log API calls and errors
        try:
            msg = format % args
        except Exception:
            msg = format
        if "/api/" in msg or " 4" in msg or " 5" in msg:
            sys.stderr.write(f"[{self.log_date_time_string()}] {msg}\n")

    def _is_allowed_static(self, url_path: str) -> bool:
        rel = urllib.parse.unquote(url_path).lstrip("/")
        if rel == "":
            return True  # "/" -> index.html
        return rel in STATIC_ALLOWLIST

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/health":
            self._send_json({
                "ok": True,
                "heif": HEIF_AVAILABLE,
                "ffmpeg": FFMPEG_AVAILABLE,
            })
            return
        if parsed.path == "/favicon.ico":
            self.send_response(HTTPStatus.NO_CONTENT)
            self.end_headers()
            return
        if not self._is_allowed_static(parsed.path):
            self.send_error(HTTPStatus.NOT_FOUND, "Not found")
            return
        super().do_GET()

    def do_HEAD(self):
        parsed = urllib.parse.urlparse(self.path)
        if not self._is_allowed_static(parsed.path):
            self.send_error(HTTPStatus.NOT_FOUND, "Not found")
            return
        super().do_HEAD()

    def list_directory(self, path):
        # Never expose directory listings
        self.send_error(HTTPStatus.NOT_FOUND, "Not found")
        return None

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        params = urllib.parse.parse_qs(parsed.query)
        filename = params.get("filename", ["upload.bin"])[0]

        if parsed.path == "/api/convert-image":
            self._handle_convert_image(filename)
            return
        if parsed.path == "/api/transcode-video":
            self._handle_transcode_video(filename)
            return

        self.send_error(HTTPStatus.NOT_FOUND, "Unknown API endpoint")

    def _read_request_body(self) -> bytes:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ValueError("Invalid Content-Length header")
        if length <= 0:
            return b""
        if length > MAX_UPLOAD_BYTES:
            raise ValueError(f"Upload too large ({length // (1024 * 1024)} MB)")
        # rfile.read may return fewer bytes than asked; loop until complete
        chunks = []
        remaining = length
        while remaining > 0:
            chunk = self.rfile.read(min(remaining, 1024 * 1024))
            if not chunk:
                break
            chunks.append(chunk)
            remaining -= len(chunk)
        return b"".join(chunks)

    def _send_json(self, payload: dict, status: int = 200):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _handle_convert_image(self, filename: str):
        try:
            raw_bytes = self._read_request_body()
            if not raw_bytes:
                self._send_json({"error": "Empty request body"}, 400)
                return

            with Image.open(io.BytesIO(raw_bytes)) as src:
                img = ImageOps.exif_transpose(src)
                if img.mode in ("I;16", "I;16B", "I;16L", "I", "F"):
                    # 16-bit / float TIFFs: scale down to 8-bit before saving
                    img = img.convert("I").point(lambda v: v * (1 / 256.0)).convert("L")
                has_alpha = img.mode in ("RGBA", "LA", "PA") or (
                    img.mode == "P" and "transparency" in img.info
                )
                out_buf = io.BytesIO()
                if has_alpha:
                    img.convert("RGBA").save(out_buf, format="PNG")
                    mime = "image/png"
                else:
                    img.convert("RGB").save(out_buf, format="JPEG", quality=95)
                    mime = "image/jpeg"

            data = out_buf.getvalue()
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        except Exception as exc:
            self._send_json({"error": f"Image conversion failed ({filename}): {exc}"}, 500)

    def _handle_transcode_video(self, filename: str):
        if not FFMPEG_AVAILABLE:
            self._send_json({"error": "FFmpeg is not available on server"}, 501)
            return

        # Only keep a plain extension from the client-supplied name
        suffix = Path(filename).suffix.lower()
        if not suffix or len(suffix) > 6 or not suffix[1:].isalnum():
            suffix = ".bin"
        in_path = None
        out_path = None
        try:
            raw_bytes = self._read_request_body()
            if not raw_bytes:
                self._send_json({"error": "Empty request body"}, 400)
                return

            with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tf_in:
                tf_in.write(raw_bytes)
                in_path = tf_in.name

            with tempfile.NamedTemporaryFile(delete=False, suffix=".mp4") as tf_out:
                out_path = tf_out.name

            cmd = [
                FFMPEG_EXE,
                "-y",
                "-i", in_path,
                "-map", "0:v:0",
                "-map", "0:a:0?",
                # libx264 + yuv420p requires even dimensions (odd phone/screen
                # recordings used to fail to transcode)
                "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
                "-c:v", "libx264",
                "-preset", "veryfast",
                "-crf", "20",
                "-pix_fmt", "yuv420p",
                "-c:a", "aac",
                "-b:a", "128k",
                "-movflags", "+faststart",
                out_path,
            ]
            proc = subprocess.run(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=300,
            )
            if proc.returncode != 0:
                err_msg = proc.stderr.decode("utf-8", errors="replace")[-400:]
                self._send_json({"error": f"FFmpeg transcode failed: {err_msg}"}, 500)
                return

            data = Path(out_path).read_bytes()
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "video/mp4")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        except Exception as exc:
            self._send_json({"error": f"Video transcode failed ({filename}): {exc}"}, 500)
        finally:
            for p in (in_path, out_path):
                if p and os.path.exists(p):
                    try:
                        os.remove(p)
                    except OSError:
                        pass


def main():
    ThreadingHTTPServer.allow_reuse_address = True
    try:
        server = ThreadingHTTPServer((HOST, PORT), StudioRequestHandler)
    except OSError as exc:
        print(f"Could not start server on {HOST}:{PORT} ({exc}).")
        print("Is the studio already running? Close the other window or set PORT=8081.")
        sys.exit(1)
    server.daemon_threads = True
    print(f"Photo & Video Overlay Studio Server listening on http://localhost:{PORT}/")
    if HOST not in ("127.0.0.1", "localhost"):
        print(f"WARNING: bound to {HOST} - the studio is reachable from other devices on your network.")
    print(f"HEIC/HEIF Backend: {'ENABLED (pillow-heif)' if HEIF_AVAILABLE else 'Browser-only (heic2any)'}")
    print(f"Video Transcode Backend: {'ENABLED (FFmpeg)' if FFMPEG_AVAILABLE else 'Disabled'}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        server.server_close()


if __name__ == "__main__":
    main()
