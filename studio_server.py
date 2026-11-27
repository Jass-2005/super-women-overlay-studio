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
ROOT_DIR = Path(__file__).parent.resolve()


class StudioRequestHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT_DIR), **kwargs)

    def end_headers(self):
        # Prevent aggressive browser caching during active updates
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/health":
            self._send_json({
                "ok": True,
                "heif": HEIF_AVAILABLE,
                "ffmpeg": FFMPEG_AVAILABLE,
            })
            return
        super().do_GET()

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
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return b""
        return self.rfile.read(length)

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

            with Image.open(io.BytesIO(raw_bytes)) as img:
                img = ImageOps.exif_transpose(img)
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

        suffix = Path(filename).suffix or ".mp4"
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
    server = ThreadingHTTPServer(("", PORT), StudioRequestHandler)
    print(f"Photo & Video Overlay Studio Server listening on http://localhost:{PORT}/")
    print(f"HEIC/HEIF Backend: {'ENABLED (pillow-heif)' if HEIF_AVAILABLE else 'Browser-only (heic2any)'}")
    print(f"Video Transcode Backend: {'ENABLED (FFmpeg)' if FFMPEG_AVAILABLE else 'Disabled'}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        server.server_close()


if __name__ == "__main__":
    main()
