"""
Photo Overlay Processor (CLI & Python Batch Engine)
Applies 4:5, 9:16, 1:1, or 16:9 overlays to single photos or folders of photos.
Features:
- Faint bottom-left serial watermarks (YENOH-RS-SM-DDMMYY-SNO, YENOH-SL-BL-..., Custom)
- Auto-incrementing SNO in batch
- Frosted blur extension & smart dynamic photo gradients
- Custom overlay support via --overlay
"""

import os
import sys
import argparse
from datetime import datetime
from pathlib import Path
from PIL import Image, ImageFilter, ImageOps, ImageEnhance, ImageDraw, ImageFont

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
    now = datetime.now()
    return now.strftime("%d%m%y")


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
    watermark_opacity: float = 0.45
) -> bool:
    try:
        cfg = OVERLAY_MAP[ratio_key]
        target_w, target_h = cfg["size"]

        with Image.open(input_path) as raw_img:
            img = ImageOps.exif_transpose(raw_img)
            img = img.convert("RGBA")

        img_w, img_h = img.size
        canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))

        # --------------------------------------------------------------------
        # 1. Background Fill (Frosted Blur, Smart Gradient, or Solid)
        # --------------------------------------------------------------------
        if bg_mode == "frosted":
            bg_scale = max(target_w / img_w, target_h / img_h) * 1.10
            bg_w, bg_h = int(img_w * bg_scale), int(img_h * bg_scale)
            bg_img = img.resize((bg_w, bg_h), Image.Resampling.BILINEAR)
            
            bg_crop_x = (bg_w - target_w) // 2
            bg_crop_y = (bg_h - target_h) // 2
            bg_cropped = bg_img.crop((bg_crop_x, bg_crop_y, bg_crop_x + target_w, bg_crop_y + target_h))
            
            blurred_bg = bg_cropped.filter(ImageFilter.GaussianBlur(radius=blur_radius))
            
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
            else: # "glass"
                blurred_bg = ImageEnhance.Brightness(blurred_bg).enhance(0.92)
                sheen = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 25))
                blurred_bg = Image.alpha_composite(blurred_bg, sheen)

            canvas.paste(blurred_bg, (0, 0))
        elif bg_mode == "gradient":
            # Smart dynamic gradient
            thumb = img.resize((1, 3), Image.Resampling.BILINEAR)
            top_c = thumb.getpixel((0, 0))[:3]
            mid_c = thumb.getpixel((0, 1))[:3]
            bot_c = thumb.getpixel((0, 2))[:3]
            
            grad_img = Image.new("RGBA", (target_w, target_h))
            draw = ImageDraw.Draw(grad_img)
            for y in range(target_h):
                t = y / target_h
                if t < 0.5:
                    f = t / 0.5
                    r = int(top_c[0] * (1 - f) + mid_c[0] * f)
                    g = int(top_c[1] * (1 - f) + mid_c[1] * f)
                    b = int(top_c[2] * (1 - f) + mid_c[2] * f)
                else:
                    f = (t - 0.5) / 0.5
                    r = int(mid_c[0] * (1 - f) + bot_c[0] * f)
                    g = int(mid_c[1] * (1 - f) + bot_c[1] * f)
                    b = int(mid_c[2] * (1 - f) + bot_c[2] * f)
                draw.line([(0, y), (target_w, y)], fill=(r, g, b, 255))
            canvas.paste(grad_img, (0, 0))
        else:
            canvas.paste(Image.new("RGBA", (target_w, target_h), (24, 24, 27, 255)), (0, 0))

        # --------------------------------------------------------------------
        # 2. Sharp Foreground Photo Layer
        # --------------------------------------------------------------------
        if framing == "fit-width":
            scale = target_w / img_w
        elif framing == "fit-height":
            scale = target_h / img_h
        elif framing == "cover":
            scale = max(target_w / img_w, target_h / img_h)
        else: # contain
            scale = min(target_w / img_w, target_h / img_h)

        new_w, new_h = int(img_w * scale), int(img_h * scale)
        resized_photo = img.resize((new_w, new_h), Image.Resampling.LANCZOS)
        offset_x = (target_w - new_w) // 2
        offset_y = (target_h - new_h) // 2

        canvas.paste(resized_photo, (offset_x, offset_y), resized_photo)

        # --------------------------------------------------------------------
        # 3. Campaign Overlay Layer
        # --------------------------------------------------------------------
        if overlay_img:
            canvas = Image.alpha_composite(canvas, overlay_img)

        # --------------------------------------------------------------------
        # 4. Faint Bottom-Left Serial Watermark Layer
        # --------------------------------------------------------------------
        if watermark_code:
            wm_layer = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
            wm_draw = ImageDraw.Draw(wm_layer)
            alpha_int = int(255 * watermark_opacity)
            
            try:
                # Try monospace or default font
                font = ImageFont.truetype("consola.ttf", 13)
            except Exception:
                try:
                    font = ImageFont.truetype("Ubuntu-Regular.ttf", 13)
                except Exception:
                    font = ImageFont.load_default()

            pos_x = 32
            pos_y = target_h - 28

            # Shadow for legibility
            wm_draw.text((pos_x + 1, pos_y + 1), watermark_code, font=font, fill=(0, 0, 0, int(alpha_int * 0.9)))
            # Text fill
            wm_draw.text((pos_x, pos_y), watermark_code, font=font, fill=(255, 255, 255, alpha_int))

            canvas = Image.alpha_composite(canvas, wm_layer)

        # Save destination
        output_path.parent.mkdir(parents=True, exist_ok=True)
        if output_path.suffix.lower() in [".jpg", ".jpeg"]:
            canvas.convert("RGB").save(output_path, "JPEG", quality=95)
        else:
            canvas.save(output_path, "PNG")

        print(f"[OK] Processed -> {output_path.name}")
        return True

    except Exception as e:
        print(f"[ERROR] Failed to process {input_path.name}: {e}", file=sys.stderr)
        return False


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
        help="Input image file path or directory containing images"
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
        choices=["frosted", "gradient", "dark"],
        default="frosted",
        help="Backdrop fill mode: 'frosted' (default), 'gradient' (smart photo gradient), or 'dark'"
    )
    parser.add_argument(
        "--framing",
        choices=["fit-width", "contain", "fit-height", "cover"],
        default="fit-width",
        help="Framing mode: 'fit-width' (default), 'contain', 'fit-height', 'cover'"
    )

    args = parser.parse_args()

    input_path = Path(args.input)
    output_dir = Path(args.output)
    ratio_key = args.ratio
    overlay_img = load_overlay(ratio_key, args.overlay)
    date_str = args.date or get_today_ddmmyy()

    valid_extensions = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}

    if input_path.is_file():
        suffix = OVERLAY_MAP[ratio_key]["suffix"]
        wm_code = None if args.no_watermark else generate_watermark_code(args.watermark_preset, date_str, args.start_sno, args.custom_prefix)
        wm_tag = f"_{wm_code}" if wm_code else ""
        out_name = f"{input_path.stem}_{suffix}{wm_tag}.png"
        out_file = output_dir / out_name
        process_image(
            input_path=input_path,
            output_path=out_file,
            ratio_key=ratio_key,
            framing=args.framing,
            bg_mode=args.bg_mode,
            overlay_img=overlay_img,
            watermark_code=wm_code
        )
    elif input_path.is_dir():
        files = [p for p in input_path.iterdir() if p.suffix.lower() in valid_extensions]
        if not files:
            print(f"No image files found in {input_path}")
            return
        
        print(f"Processing {len(files)} images for {ratio_key} (watermark: {args.watermark_preset}, start SNO: {args.start_sno})...")
        count = 0
        suffix = OVERLAY_MAP[ratio_key]["suffix"]
        for idx, f in enumerate(files):
            current_sno = args.start_sno + idx
            wm_code = None if args.no_watermark else generate_watermark_code(args.watermark_preset, date_str, current_sno, args.custom_prefix)
            wm_tag = f"_{wm_code}" if wm_code else ""
            out_name = f"{f.stem}_{suffix}{wm_tag}.png"
            out_file = output_dir / out_name
            if process_image(
                input_path=f,
                output_path=out_file,
                ratio_key=ratio_key,
                framing=args.framing,
                bg_mode=args.bg_mode,
                overlay_img=overlay_img,
                watermark_code=wm_code
            ):
                count += 1
        print(f"\nDone! Successfully processed {count}/{len(files)} images into: {output_dir.resolve()}")
    else:
        print(f"Input path not found: {input_path}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
