# SD PNGInfo LAN Gallery

A lightweight **LAN-only gallery** for browsing Stable Diffusion–generated images and **viewing / copying embedded PNG metadata** (prompt, negative prompt, and generation parameters) directly from your browser.

This project is inspired by tools like *sd-pnginfo-viewer*, but is designed to be **self-hosted, fast, and dependency-light**, using only Node.js + Express.

---

## Screenshots

> 📸 The screenshots below assume a typical desktop browser view.

### Gallery View

![Gallery View](./screenshots/gallery.png)

* Thumbnail grid sorted by latest images
* Folder navigation (txt2img / img2img / subfolders)
* Click to open image in a modal viewer (previously opened in a new tab)

### PNG Info Panel

![PNG Info Panel](./screenshots/pnginfo.png)

* Prompt (multi-line supported, auto-resizable)
* Negative prompt (multi-line supported, auto-resizable)
* **Core parameters** (Steps, Sampler, CFG, Seed, Size, Model, etc.)
* Other parameters as a key/value table
* One-click copy buttons

---

## Features

* 🖼️ Thumbnail-based image gallery
  * Selected image is highlighted
  * Keyboard navigation (ArrowLeft/Right)
* 📁 Folder navigation
* 🧠 Reads PNG metadata from `tEXt / iTXt / zTXt` chunks
* ✂️ Copy-friendly UI for prompts and parameters
* 🧩 Parameters are **cleanly separated**:
  * **Core**: commonly edited / reused fields
  * **Other KV**: remaining parameters in a readable table
* ♻️ Hot reload: browser auto-refreshes when files/folders under `ROOT_DIR` change
* 🚀 Zero database, zero build step
* 🔒 LAN-only usage (no external tunnels)

### Modal Image Viewer

* Click any image thumbnail to open a large preview in a modal dialog.
* Keyboard navigation:
  * `Esc` to close the modal (also by clicking outside the image).
  * `Enter` to open the modal for the currently selected grid item.
  * `ArrowLeft` / `ArrowRight` to navigate between images within the modal.
* Navigation buttons (`<` / `>`) also available in the modal.

### UI/UX Improvements

* Auto-resizable textareas for Prompt and Negative Prompt.
* Overall refreshed modern design (spacing, colors, shadows, hover effects).

---

## Requirements

* Node.js **18+** (recommended)
* Stable Diffusion–generated **PNG images with embedded metadata**

⚠️ If images are re-saved, compressed, or sent via chat/SNS, PNG metadata may be stripped.

---

## Installation

```bash
mkdir sd-pnginfo-lan && cd sd-pnginfo-lan
npm init -y
npm install express
```

Create `server.js` and paste the server code from this repository.

---

## Usage

```bash
ROOT_DIR="/path/to/stable-diffusion/outputs" PORT=8080 node server.js
```

### Environment Variables

| Name       | Description                           |
| ---------- | ------------------------------------- |
| `ROOT_DIR` | Directory containing generated images |
| `PORT`     | HTTP port (default: 8080)             |

### Example Paths

* **A1111 / Forge / reForge**
  `outputs/txt2img-images`

* **ComfyUI**
  `output`

Open in browser:

```
http://<SERVER_LAN_IP>:8080
```

---

## PNG Info Details

### Supported

* PNG images
* Metadata stored in:

  * `tEXt`
  * `iTXt`
  * `zTXt`
* `parameters` key (A1111 / Forge / reForge format)

### Displayed Fields

#### Prompt

* Original prompt (multi-line preserved, auto-resizable textarea)

#### Negative Prompt

* Extracted from `Negative prompt:` section (auto-resizable textarea)

#### Core Parameters

Displayed as editable input fields (only if present):

* Steps
* Sampler
* CFG scale
* Seed
* Size
* Model / Model name / Model hash
* VAE / VAE name / VAE hash
* Clip skip
* Denoising strength
* Hires upscale / Hires upscaler

#### Other Parameters

* Remaining parameters shown as a Key / Value table

---

## Copy Options

* Copy Prompt
* Copy Negative Prompt
* **Copy Core Parameters** (`Key: Value` per line)
* Copy Other Parameters
* Copy Raw (original A1111-style line)
* Copy All (Prompt + Negative + Parameters)

---

## Troubleshooting

### "No parameters found"

This usually means the PNG has **no embedded metadata**.

Check:

1. Metadata saving is enabled in your SD UI
2. The image is the original generated PNG
3. The image was not re-saved by another app

### Verify PNG chunks manually

```bash
python3 - <<'PY'
import struct, sys
b=open(sys.argv[1],'rb').read(); o=8; s=set()
while o+8<=len(b):
 l=struct.unpack('>I',b[o:o+4])[0]; t=b[o+4:o+8].decode(); s.add(t); o=o+8+l+4
 if t=='IEND': break
print(sorted(s))
PY your.png
```

If `tEXt / iTXt / zTXt` are missing, metadata is not present.

---

## Security Notes

* Designed for **LAN-only usage**
* Do NOT expose directly to the internet
* No authentication by default
* Use OS-level firewall rules if needed

---

## License

MIT License

---

## Notes for Developers

* Node.js + Express only
* Custom PNG chunk parser (no heavy dependencies)
* Heuristic parsing of A1111-style `parameters`
* Optimized for readability and copy-paste workflows
* Enhanced UI/UX for better browsing and interaction