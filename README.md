# Photo Overlay Studio (Multi-Ratio Campaign Edition)

A high-performance photo overlay and campaign framing engine with dual 4:5 / 9:16 / 1:1 / 16:9 support, frosted blur extension, custom overlay management, faint bottom-left serial watermarks, and batch export (single ZIP or individual).

---

## What's New

1. **Discreet Bottom-Left Serial Watermarks**:
   - **Preset 1**: `YENOH-RS-SM-{DATE}-{SNO}` (Sonia Maan Super Woman) &rarr; e.g. `YENOH-RS-SM-271126-001`
   - **Preset 2**: `YENOH-SL-BL-{DATE}-{SNO}` (Samrala - Barjinder Lopon) &rarr; e.g. `YENOH-SL-BL-271126-001`
   - **Custom Preset**: Define your own campaign prefix code.
   - **Auto-Incrementing SNO**: Set your starting serial number (e.g. `1`), and in batch mode every photo automatically gets the next serial number (`001`, `002`, `003`...) embedded discreetly in the bottom-left and in the export filename!
   - Adjustable faint opacity (15%–90%, default 45%) and crisp monospace font with drop shadow for legibility on all photos.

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
```
