# Photo Overlay Studio (Multi-Ratio Campaign Edition)

A high-performance photo overlay and campaign framing engine with dual 4:5 / 9:16 / 1:1 / 16:9 support, frosted blur extension, custom overlay management, faint bottom-left serial watermarks, and batch export (single ZIP or individual).

---

## What's New

1. **Non-Repeating Serial Watermarks & Custom Placement**:
   - **Preset 1**: `YENOH-RS-SM-{DATE}-{SNO}` (Sonia Maan Super Woman) &rarr; e.g. `YENOH-RS-SM-031226-001`
   - **Preset 2**: `YENOH-SL-BL-{DATE}-{SNO}` (Samrala - Barjinder Lopon) &rarr; e.g. `YENOH-SL-BL-031226-001`
   - **Preset 3**: `YENOH-PB-GEN-{DATE}-{SNO}` (Punjab General Campaign)
   - **Custom Preset**: Define your own campaign prefix code.
   - **Persistent Auto-Incrementing SNO**: Every uploaded post gets its own sequential serial number (`001`, `002`, `003`...) saved per campaign & date in browser storage so new posts added later (or after reloads/deletions) **never repeat** earlier SNOs. Includes **Renumber Queue** and **Reset Counter (1)** actions.
   - **Watermark Placement**: Choose **Bottom Left**, **Bottom Center**, **Bottom Right**, **Top Left**, **Top Center**, or **Top Right**, plus adjustable faint opacity (15%–90%).

2. **Expanded Aspect Ratios**:
   - **4:5 Feed Post** (`1080 × 1350 px`)
   - **9:16 Story / Reel** (`1080 × 1920 px`)
   - **1:1 Square Post / DP** (`1080 × 1080 px`)
   - **16:9 Landscape / Banner** (`1920 × 1080 px`)

3. **Smart Dynamic Color Gradients**:
   - Extracts dominant color tones from the photo to generate a smooth, cinematic multi-stop background gradient as an alternative to frosted blur.

4. **Campaign Caption / Name Badge Layer**:
   - Customizable name badge (e.g., leader name, village/ward, designation) with Dark Glass, Gold & Navy, or Clean text styling.

5. **Copy to Clipboard (Instant WhatsApp / Social Sharing)**:
   - Click **"Copy Image"** in the top bar to copy the full composed image directly to your clipboard. Paste immediately with `Ctrl + V` into WhatsApp Web, Telegram, or Twitter without downloading files.

6. **Batch Export: Single ZIP or Direct Downloads**:
   - Choose between **Single ZIP Archive** (powered by local `jszip.min.js`) to download all processed photos in one organized file, or **Direct Individual Downloads**.

---

7. **Quality-of-life, Universal Media & Shortcuts**:
   - Supports **ALL photos (JPG, PNG, iPhone HEIC/HEIF, WEBP, TIFF)**, **videos (MP4, MOV, MKV, AVI, WEBM)**, and **Windows `.ZIP` archives** (`📦 Upload .ZIP` or drag-and-drop).
   - Export filenames follow **`{DATE}_{TIME}_{OVERLAY_NAME}`** (e.g., `03-12-2026_01-35-00_Super_Women_4x5_Official_YENOH-RS-SM-031226-001.png`).
   - Your settings (watermark preset, non-repeating SNO counters, placement, caption, overlay, export format, ratio, theme) are saved between visits.
   - Keyboard shortcuts: **`Arrow` keys** scroll between photos/videos, **`Shift + Arrows`** reposition/move the active media, **`+`/`-`** zoom, **`Ctrl + Z` / `Ctrl + Y`** undo/redo, **`Ctrl + Shift + D`** download all, **`Space`** plays/pauses video.

---

## Server & Privacy

`studio_server.py` only listens on `127.0.0.1` and only serves the studio's own files — other files in this folder (PDFs, ZIPs, WhatsApp exports) are never exposed. To open the studio from a phone on the same Wi-Fi, start it with `HOST=0.0.0.0` (PowerShell: `$env:HOST="0.0.0.0"; python studio_server.py`). Use `PORT=8081` if 8080 is busy.

---

## How to Use the Web Studio

1. Open **[http://localhost:8080/](http://localhost:8080/)** in your browser (or run `start_studio.bat`).
2. Select your ratio: **4:5**, **9:16**, **1:1**, or **16:9**.
3. Choose your watermark preset under **Section 3: Bottom-Left Watermark**:
   - Select `Sonia Maan Super Woman` or `Samrala - Barjinder Lopon` or `Custom`.
   - Set the date in `DDMMYY` format (defaults to current date, e.g. `271126`).
   - Set your starting serial number (e.g. `1`).
4. Drop in your photos.
5. Click **Copy Image** (to paste into WhatsApp Web), **Download Photo**, or **Export All** (ZIP bundle).

---

## CLI Usage (Python Script)

```bash
# Process single photo with Sonia Maan watermark
python overlay_processor.py --ratio 4:5 --input my_photo.jpg --watermark-preset sm_superwoman --start-sno 1 --output ./output

# Process folder of photos with auto-incrementing serial numbers into 9:16
python overlay_processor.py --ratio 9:16 --input ./photos --watermark-preset sm_superwoman --start-sno 1 --output ./processed

# Process with Samrala - Barjinder Lopon watermark into 1:1 Square
python overlay_processor.py --ratio 1:1 --input ./photos --watermark-preset sl_bl --start-sno 1 --output ./processed_square

# JPEG output, dark frosted glass, stronger blur, fainter watermark
python overlay_processor.py --input ./photos --format jpg --frosted-style dark --blur 70 --watermark-opacity 0.3
```

Other options: `--bg-mode frosted|gradient|dark|white|transparent`, `--framing fit-width|contain|fit-height|cover`, `--overlay path.png`, `--no-watermark`, `--date DDMMYY`. Video processing needs `pip install opencv-python numpy imageio-ffmpeg`.
