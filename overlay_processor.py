"""
Photo & Video Overlay Processor (CLI & Python Batch Engine)
Applies 4:5, 9:16, 1:1, or 16:9 overlays to single files or folders of photos & videos.
Features:
- Universal image support: JPG, PNG, WEBP, BMP, TIFF, AVIF, GIF, and iPhone HEIC/HEIF
- Universal video support: MP4, MOV, MKV, AVI, WEBM, M4V, 3GP, WMV, FLV (preserves audio)
- Faint bottom-left serial watermarks (YENOH-RS-SM-DDMMYY-SNO, YENOH-SL-BL-..., Custom)
- Auto-incrementing SNO in batch
- Frosted blur extension & smart dynamic photo gradients
- Custom overlay support via --overlay
"""

import os
import re
import subprocess
import sys
import argparse
import tempfile
import zipfile
from datetime import datetime
from pathlib import Path
from PIL import Image, ImageFilter, ImageOps, ImageEnhance, ImageDraw, ImageFont

try:
    import pillow_heif
    pillow_heif.register_heif_opener()
    HEIF_AVAILABLE = True
except ImportError:
    HEIF_AVAILABLE = False

IMAGE_EXTENSIONS = {
    ".jpg", ".jpeg", ".png", ".webp", ".bmp", ".heic", ".heif",
    ".tif", ".tiff", ".avif", ".gif", ".jfif"
}
VIDEO_EXTENSIONS = {
    ".mp4", ".mov", ".m4v", ".webm", ".mkv", ".avi", ".wmv",
    ".flv", ".3gp", ".3g2", ".ts", ".mts", ".ogv", ".mpg", ".mpeg"
}

SCRIPT_DIR = Path(__file__).parent.resolve()

OVERLAY_MAP = {
    "4:5": {
        "filename": "rajasansi-superwomen-overlay-4x5.png",
        "size": (1080, 1350),
        "suffix": "4x5"
    },
    "9:16": {
        "filename": "rajasansi-superwomen-overlay-9x16.png",
        "size": (1080, 1920),
        "suffix": "9x16"
    },
    "1:1": {
        "filename": "",
        "size": (1080, 1080),
        "suffix": "1x1"
    },
    "16:9": {
        "filename": "",
        "size": (1920, 1080),
        "suffix": "16x9"
    }
}


def get_today_ddmmyy() -> str:
    return datetime.now().strftime("%d%m%y")


def natural_sort_key(text: str):
    return [int(c) if c.isdigit() else c.lower() for c in re.split(r"(\d+)", text)]


def extract_zip_media(zip_path: Path, dest_dir: Path, all_exts: set) -> list:
    extracted = []
    with zipfile.ZipFile(zip_path, "r") as zf:
        infos = sorted(zf.infolist(), key=lambda i: natural_sort_key(i.filename))
        for idx, info in enumerate(infos):
            if info.is_dir():
                continue
            norm = info.filename.replace("\\", "/")
            if norm.startswith("__MACOSX/"):
                continue
            leaf = Path(norm).name
            if not leaf or leaf.startswith("._") or leaf.lower() in {"thumbs.db", "desktop.ini", ".ds_store"}:
                continue
            if Path(leaf).suffix.lower() not in all_exts:
                continue
            # Safe write avoiding Zip-Slip and collisions across subdirectories
            safe_out = dest_dir / leaf
            if safe_out.exists():
                safe_out = dest_dir / f"{Path(leaf).stem}_{idx}{Path(leaf).suffix}"
            with zf.open(info, "r") as src, open(safe_out, "wb") as dst:
                dst.write(src.read())
            extracted.append(safe_out)
    return extracted


def load_overlay(ratio_key: str, custom_overlay_path: str = None) -> Image.Image:
    cfg = OVERLAY_MAP[ratio_key]
    
    if custom_overlay_path:
        p = Path(custom_overlay_path)
        if not p.exists():
            raise FileNotFoundError(f"Custom overlay file not found: {p}")
        overlay = Image.open(p).convert("RGBA")
    else:
        if not cfg["filename"]:
            return None # No default overlay for 1:1 or 16:9 unless supplied
        overlay_path = SCRIPT_DIR / cfg["filename"]
        if not overlay_path.exists():
            return None
        overlay = Image.open(overlay_path).convert("RGBA")
    
    if overlay and overlay.size != cfg["size"]:
        overlay = overlay.resize(cfg["size"], Image.Resampling.LANCZOS)
    return overlay


def generate_watermark_code(preset: str, date_str: str, sno: int, custom_prefix: str = None) -> str:
    if preset == "sl_bl":
        prefix = "YENOH-SL-BL"
    elif preset == "pb_gen":
        prefix = "YENOH-PB-GEN"
    elif preset == "custom":
        prefix = custom_prefix or "YENOH-CUSTOM"
    else:
        prefix = "YENOH-RS-SM" # sm_superwoman
    
    return f"{prefix}-{date_str}-{sno:03d}"


def build_watermark_layer(
    target_w: int,
    target_h: int,
    watermark_code: str,
    watermark_opacity: float,
    position: str = "bottom-left",
) -> Image.Image:
    wm_layer = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    if not watermark_code:
        return wm_layer
    alpha_int = int(255 * watermark_opacity)
    font_size = max(12, int(round(target_w * 0.0125)))

    font = _load_watermark_font(font_size)
    margin_x = int(round(target_w * 0.032))
    margin_y = int(round(target_h * 0.024))

    if position == "bottom-center":
        pos_x, pos_y, anchor = target_w // 2, target_h - margin_y, "ms"
    elif position == "bottom-right":
        pos_x, pos_y, anchor = target_w - margin_x, target_h - margin_y, "rs"
    elif position == "top-left":
        pos_x, pos_y, anchor = margin_x, margin_y, "lt"
    elif position == "top-center":
        pos_x, pos_y, anchor = target_w // 2, margin_y, "mt"
    elif position == "top-right":
        pos_x, pos_y, anchor = target_w - margin_x, margin_y, "rt"
    else:  # bottom-left
        pos_x, pos_y, anchor = margin_x, target_h - margin_y, "ls"

    shadow = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).text((pos_x + 1, pos_y + 1), watermark_code, font=font,
                                fill=(0, 0, 0, int(alpha_int * 0.85)), anchor=anchor)
    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=1.5))
    wm_layer = Image.alpha_composite(wm_layer, shadow)
    ImageDraw.Draw(wm_layer).text((pos_x, pos_y), watermark_code, font=font,
                                  fill=(255, 255, 255, alpha_int), anchor=anchor)
    return wm_layer


_FONT_CACHE = {}


def _load_watermark_font(font_size: int):
    if font_size in _FONT_CACHE:
        return _FONT_CACHE[font_size]
    candidates = [
        "consola.ttf",                           # Windows monospace
        "DejaVuSansMono.ttf",                    # Linux
        "Menlo.ttc",                             # macOS
        str(SCRIPT_DIR / "Ubuntu-Regular.ttf"),  # bundled fallback (works from any CWD)
    ]
    font = None
    for name in candidates:
        try:
            font = ImageFont.truetype(name, font_size)
            break
        except Exception:
            continue
    if font is None:
        try:
            font = ImageFont.load_default(size=font_size)
        except TypeError:  # older Pillow
            font = ImageFont.load_default()
    _FONT_CACHE[font_size] = font
    return font


def compose_rgba_frame(
    img: Image.Image,
    target_w: int,
    target_h: int,
    framing: str = "fit-width",
    bg_mode: str = "frosted",
    frosted_style: str = "glass",
    blur_radius: int = 45,
    overlay_img: Image.Image = None,
    wm_layer: Image.Image = None
) -> Image.Image:
    if img.mode != "RGBA":
        img = img.convert("RGBA")

    img_w, img_h = img.size
    canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))

    # 1. Background Fill (Frosted Blur, Smart Gradient, or Solid)
    if bg_mode == "frosted":
        # Blur at 1/4 resolution then upscale: visually identical for a heavy
        # blur and ~16x faster (matters a lot for video frames).
        f = 0.25
        small_w, small_h = max(16, int(target_w * f)), max(16, int(target_h * f))
        bg_scale = max(small_w / img_w, small_h / img_h) * 1.10
        bg_w, bg_h = max(1, int(img_w * bg_scale)), max(1, int(img_h * bg_scale))
        bg_img = img.resize((bg_w, bg_h), Image.Resampling.BILINEAR)

        bg_crop_x = (bg_w - small_w) // 2
        bg_crop_y = (bg_h - small_h) // 2
        bg_cropped = bg_img.crop((bg_crop_x, bg_crop_y, bg_crop_x + small_w, bg_crop_y + small_h))

        blurred_small = bg_cropped.filter(ImageFilter.GaussianBlur(radius=max(1.0, blur_radius * f)))
        blurred_bg = blurred_small.resize((target_w, target_h), Image.Resampling.BICUBIC)

        if frosted_style == "bright":
            blurred_bg = ImageEnhance.Brightness(blurred_bg).enhance(1.05)
            sheen = Image.new("RGBA", (target_w, target_h), (255, 255, 255, 30))
            blurred_bg = Image.alpha_composite(blurred_bg, sheen)
        elif frosted_style == "dark":
            blurred_bg = ImageEnhance.Brightness(blurred_bg).enhance(0.70)
            sheen = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 60))
            blurred_bg = Image.alpha_composite(blurred_bg, sheen)
        elif frosted_style == "vibrant":
            blurred_bg = ImageEnhance.Color(blurred_bg).enhance(1.4)
            blurred_bg = ImageEnhance.Brightness(blurred_bg).enhance(0.92)
        else:  # "glass"
            blurred_bg = ImageEnhance.Brightness(blurred_bg).enhance(0.92)
            sheen = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 25))
            blurred_bg = Image.alpha_composite(blurred_bg, sheen)

        canvas.paste(blurred_bg, (0, 0))
    elif bg_mode == "gradient":
        thumb = img.convert("RGB").resize((1, 3), Image.Resampling.BOX)
        top_c = thumb.getpixel((0, 0))[:3]
        mid_c = thumb.getpixel((0, 1))[:3]
        bot_c = thumb.getpixel((0, 2))[:3]

        # 3-stop vertical gradient via a bilinear stretch of a 1x3 strip
        strip = Image.new("RGBA", (1, 3))
        strip.putdata([(*top_c, 255), (*mid_c, 255), (*bot_c, 255)])
        grad_img = strip.resize((1, target_h), Image.Resampling.BILINEAR).resize(
            (target_w, target_h), Image.Resampling.NEAREST
        )
        # Same subtle dark wash the web studio applies
        grad_img = Image.alpha_composite(grad_img, Image.new("RGBA", (target_w, target_h), (0, 0, 0, 64)))
        canvas.paste(grad_img, (0, 0))
    elif bg_mode == "white":
        canvas.paste(Image.new("RGBA", (target_w, target_h), (255, 255, 255, 255)), (0, 0))
    elif bg_mode == "transparent":
        pass  # leave alpha = 0
    else:  # "dark"
        canvas.paste(Image.new("RGBA", (target_w, target_h), (24, 24, 27, 255)), (0, 0))

    # 2. Sharp Foreground Layer (Zero Crop by default)
    if framing == "fit-width":
        scale = target_w / img_w
    elif framing == "fit-height":
        scale = target_h / img_h
    elif framing == "cover":
        scale = max(target_w / img_w, target_h / img_h)
    else:  # contain
        scale = min(target_w / img_w, target_h / img_h)

    new_w, new_h = max(1, int(round(img_w * scale))), max(1, int(round(img_h * scale)))
    resized_photo = img.resize((new_w, new_h), Image.Resampling.LANCZOS)
    offset_x = (target_w - new_w) // 2
    offset_y = (target_h - new_h) // 2
    canvas.paste(resized_photo, (offset_x, offset_y), resized_photo)

    # 3. Campaign Overlay Layer
    if overlay_img:
        canvas = Image.alpha_composite(canvas, overlay_img)

    # 4. Faint Bottom-Left Serial Watermark Layer
    if wm_layer:
        canvas = Image.alpha_composite(canvas, wm_layer)

    return canvas


def process_image(
    input_path: Path,
    output_path: Path,
    ratio_key: str,
    framing: str = "fit-width",
    bg_mode: str = "frosted",
    frosted_style: str = "glass",
    blur_radius: int = 45,
    overlay_img: Image.Image = None,
    watermark_code: str = None,
    watermark_opacity: float = 0.45,
    watermark_position: str = "bottom-left",
) -> bool:
    try:
        cfg = OVERLAY_MAP[ratio_key]
        target_w, target_h = cfg["size"]

        with Image.open(input_path) as raw_img:
            img = ImageOps.exif_transpose(raw_img).convert("RGBA")

        wm_layer = build_watermark_layer(
            target_w, target_h, watermark_code, watermark_opacity, watermark_position
        ) if watermark_code else None
        canvas = compose_rgba_frame(
            img=img,
            target_w=target_w,
            target_h=target_h,
            framing=framing,
            bg_mode=bg_mode,
            frosted_style=frosted_style,
            blur_radius=blur_radius,
            overlay_img=overlay_img,
            wm_layer=wm_layer,
        )

        output_path.parent.mkdir(parents=True, exist_ok=True)
        suffix = output_path.suffix.lower()
        if suffix in (".jpg", ".jpeg"):
            # JPEG has no alpha: flatten transparent areas onto white (not black)
            flat = Image.new("RGB", canvas.size, (255, 255, 255))
            flat.paste(canvas, (0, 0), canvas)
            flat.save(output_path, "JPEG", quality=95)
        elif suffix == ".webp":
            canvas.save(output_path, "WEBP", quality=92)
        else:
            canvas.save(output_path, "PNG")

        print(f"[OK] Image -> {output_path.name}")
        return True

    except Exception as e:
        print(f"[ERROR] Failed image {input_path.name}: {e}", file=sys.stderr)
        return False


def process_video(
    input_path: Path,
    output_path: Path,
    ratio_key: str,
    framing: str = "fit-width",
    bg_mode: str = "frosted",
    frosted_style: str = "glass",
    blur_radius: int = 45,
    overlay_img: Image.Image = None,
    watermark_code: str = None,
    watermark_opacity: float = 0.45,
    watermark_position: str = "bottom-left",
) -> bool:
    tmp_raw_vid = None
    try:
        import cv2
        import numpy as np
        import imageio_ffmpeg

        ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
        cfg = OVERLAY_MAP[ratio_key]
        target_w, target_h = cfg["size"]

        cap = cv2.VideoCapture(str(input_path))
        if not cap.isOpened():
            raise RuntimeError("Could not open video stream")

        fps = cap.get(cv2.CAP_PROP_FPS)
        if not fps or fps != fps or fps <= 0 or fps > 240:  # 0 / NaN / bogus
            fps = 30.0
        with tempfile.NamedTemporaryFile(delete=False, suffix=".mp4") as tf:
            tmp_raw_vid = tf.name

        fourcc = cv2.VideoWriter_fourcc(*"mp4v")
        writer = cv2.VideoWriter(tmp_raw_vid, fourcc, fps, (target_w, target_h))
        if not writer.isOpened():
            cap.release()
            raise RuntimeError("Could not open temporary video writer")
        wm_layer = build_watermark_layer(
            target_w, target_h, watermark_code, watermark_opacity, watermark_position
        ) if watermark_code else None

        frame_idx = 0
        while True:
            ret, bgr_frame = cap.read()
            if not ret:
                break
            rgb_frame = cv2.cvtColor(bgr_frame, cv2.COLOR_BGR2RGB)
            pil_frame = Image.fromarray(rgb_frame).convert("RGBA")
            composed = compose_rgba_frame(
                img=pil_frame,
                target_w=target_w,
                target_h=target_h,
                framing=framing,
                bg_mode=bg_mode,
                frosted_style=frosted_style,
                blur_radius=blur_radius,
                overlay_img=overlay_img,
                wm_layer=wm_layer,
            )
            out_bgr = cv2.cvtColor(np.array(composed.convert("RGB")), cv2.COLOR_RGB2BGR)
            writer.write(out_bgr)
            frame_idx += 1

        cap.release()
        writer.release()

        if frame_idx == 0:
            raise RuntimeError("No frames decoded from video")

        output_path.parent.mkdir(parents=True, exist_ok=True)
        # Re-encode to H.264 + copy/encode original audio track
        cmd = [
            ffmpeg_exe,
            "-y",
            "-i", tmp_raw_vid,
            "-i", str(input_path),
            "-map", "0:v:0",
            "-map", "1:a?",
            "-c:v", "libx264",
            "-preset", "veryfast",
            "-crf", "20",
            "-pix_fmt", "yuv420p",
            "-c:a", "aac",
            "-b:a", "128k",
            "-shortest",
            "-movflags", "+faststart",
            str(output_path),
        ]
        proc = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        if proc.returncode != 0:
            err = proc.stderr.decode("utf-8", errors="replace")[-300:]
            raise RuntimeError(f"FFmpeg muxing error: {err}")

        print(f"[OK] Video ({frame_idx} frames) -> {output_path.name}")
        return True
    except ImportError as e:
        print(f"[ERROR] Video support needs extra packages (pip install opencv-python numpy imageio-ffmpeg): {e}",
              file=sys.stderr)
        return False
    except Exception as e:
        print(f"[ERROR] Failed video {input_path.name}: {e}", file=sys.stderr)
        return False
    finally:
        if tmp_raw_vid and os.path.exists(tmp_raw_vid):
            try:
                os.remove(tmp_raw_vid)
            except OSError:
                pass


def main():
    parser = argparse.ArgumentParser(
        description="Batch overlay processor with Frosted Blur, Smart Gradients, and Bottom-Left Serial Watermark"
    )
    parser.add_argument(
        "--ratio",
        choices=["4:5", "9:16", "1:1", "16:9"],
        default="4:5",
        help="Target aspect ratio: 4:5, 9:16, 1:1, or 16:9. Default: 4:5"
    )
    parser.add_argument(
        "--input",
        "-i",
        required=True,
        help="Input photo, video, Windows .zip archive, or folder containing media"
    )
    parser.add_argument(
        "--output",
        "-o",
        default="output",
        help="Output directory (default: 'output')"
    )
    parser.add_argument(
        "--overlay",
        default=None,
        help="Path to custom overlay PNG file (optional)"
    )
    parser.add_argument(
        "--watermark-preset",
        choices=["sm_superwoman", "sl_bl", "pb_gen", "custom"],
        default="sm_superwoman",
        help="Watermark format preset: 'sm_superwoman' (YENOH-RS-SM-...), 'sl_bl' (YENOH-SL-BL-...), 'pb_gen' (YENOH-PB-GEN-...), or 'custom'"
    )
    parser.add_argument(
        "--custom-prefix",
        default="YENOH-CUSTOM",
        help="Custom watermark prefix code if using 'custom' preset"
    )
    parser.add_argument(
        "--date",
        default=None,
        help="Date string in DDMMYY format (defaults to current date, e.g. 271126)"
    )
    parser.add_argument(
        "--start-sno",
        type=int,
        default=1,
        help="Starting serial number (defaults to 1, e.g. 001, 002...)"
    )
    parser.add_argument(
        "--no-watermark",
        action="store_true",
        help="Disable bottom-left watermark"
    )
    parser.add_argument(
        "--bg-mode",
        choices=["frosted", "gradient", "dark", "white", "transparent"],
        default="frosted",
        help="Backdrop fill mode (default: frosted)"
    )
    parser.add_argument(
        "--frosted-style",
        choices=["glass", "bright", "dark", "vibrant"],
        default="glass",
        help="Frosted glass appearance (default: glass)"
    )
    parser.add_argument(
        "--blur",
        type=int,
        default=45,
        help="Frosted blur strength 10-90 (default: 45)"
    )
    parser.add_argument(
        "--framing",
        choices=["fit-width", "contain", "fit-height", "cover"],
        default="fit-width",
        help="Framing mode: 'fit-width' (default), 'contain', 'fit-height', 'cover'"
    )
    parser.add_argument(
        "--format",
        choices=["png", "jpg", "webp"],
        default="png",
        help="Image output format (default: png). Videos are always MP4."
    )
    parser.add_argument(
        "--watermark-opacity",
        type=float,
        default=0.45,
        help="Watermark opacity 0.15-0.9 (default: 0.45)"
    )
    parser.add_argument(
        "--watermark-position",
        choices=["bottom-left", "bottom-center", "bottom-right", "top-left", "top-center", "top-right"],
        default="bottom-left",
        help="Watermark corner/center placement (default: bottom-left)"
    )

    args = parser.parse_args()

    input_path = Path(args.input)
    output_dir = Path(args.output)
    ratio_key = args.ratio
    try:
        overlay_img = load_overlay(ratio_key, args.overlay)
    except Exception as e:
        print(f"[ERROR] Could not load overlay: {e}", file=sys.stderr)
        sys.exit(1)
    date_str = args.date or get_today_ddmmyy()
    blur = max(1, min(200, args.blur))
    wm_opacity = max(0.0, min(1.0, args.watermark_opacity))
    suffix = OVERLAY_MAP[ratio_key]["suffix"]
    all_exts = IMAGE_EXTENSIONS | VIDEO_EXTENSIONS

    tmp_zip_ctx = None
    try:
        if input_path.is_file() and input_path.suffix.lower() == ".zip":
            tmp_zip_ctx = tempfile.TemporaryDirectory()
            files = extract_zip_media(input_path, Path(tmp_zip_ctx.name), all_exts)
            if not files:
                print(f"No supported image or video files found inside {input_path}")
                return
        elif input_path.is_file():
            files = [input_path]
        elif input_path.is_dir():
            files = sorted(
                [p for p in input_path.iterdir() if p.is_file() and p.suffix.lower() in all_exts],
                key=lambda p: natural_sort_key(p.name),
            )
            if not files:
                print(f"No supported image or video files found in {input_path}")
                return
        else:
            print(f"Input path not found: {input_path}", file=sys.stderr)
            sys.exit(1)

        if len(files) > 1:
            print(f"Processing {len(files)} media files for {ratio_key} "
                  f"(watermark: {'off' if args.no_watermark else args.watermark_preset}, start SNO: {args.start_sno})...")

        overlay_name_raw = Path(args.overlay).stem if args.overlay else (
            Path(OVERLAY_MAP[ratio_key]["filename"]).stem if OVERLAY_MAP[ratio_key]["filename"] else f"Overlay_{suffix}"
        )
        overlay_tag = re.sub(r"[^A-Za-z0-9._-]+", "_", overlay_name_raw).strip("_") or "Overlay"

        count = 0
        used_names = set()
        for idx, f in enumerate(files):
            current_sno = args.start_sno + idx
            wm_code = None if args.no_watermark else generate_watermark_code(
                args.watermark_preset, date_str, current_sno, args.custom_prefix)
            wm_tag = f"_{wm_code}" if wm_code else ""
            is_vid = f.suffix.lower() in VIDEO_EXTENSIONS
            ext = "mp4" if is_vid else args.format
            now_dt = datetime.now()
            date_tag = now_dt.strftime("%d-%m-%Y")
            time_tag = now_dt.strftime("%H-%M-%S")
            out_name = f"{date_tag}_{time_tag}_{overlay_tag}{wm_tag}.{ext}"
            # Avoid overwriting when two inputs export within the same second
            n = 2
            while out_name.lower() in used_names:
                out_name = f"{date_tag}_{time_tag}_{overlay_tag}{wm_tag} ({n}).{ext}"
                n += 1
            used_names.add(out_name.lower())
            out_file = output_dir / out_name

            common = dict(
                input_path=f,
                output_path=out_file,
                ratio_key=ratio_key,
                framing=args.framing,
                bg_mode=args.bg_mode,
                frosted_style=args.frosted_style,
                blur_radius=blur,
                overlay_img=overlay_img,
                watermark_code=wm_code,
                watermark_opacity=wm_opacity,
                watermark_position=args.watermark_position,
            )
            ok = process_video(**common) if is_vid else process_image(**common)
            if ok:
                count += 1

        if len(files) > 1:
            print(f"\nDone! Successfully processed {count}/{len(files)} media files into: {output_dir.resolve()}")
        if count < len(files):
            sys.exit(1)
    finally:
        if tmp_zip_ctx is not None:
            tmp_zip_ctx.cleanup()


if __name__ == "__main__":
    main()
