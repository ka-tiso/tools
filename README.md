# File Converter

Turns a file into another format for real: it reads the file and writes a new one, instead of renaming the extension. It only offers formats your file can actually become, rates each one, and shows a preview before you download.

This branch started as a PowerPoint → PDF converter (`new-ppt-pdf`). It now handles images, documents, data, audio and video. Everything runs in your browser, so files aren't uploaded. The one exception is Office files, which use a small LibreOffice server you can run yourself.

The same converter is the **Convert** tool in the Tools web app (`main`). In the web app its results can also go straight to Video → AI or QR codes.

## What it converts

| Your file | Can become | Quality |
|---|---|---|
| **Images:** PNG, JPG, WebP, GIF, BMP, AVIF, SVG, ICO | PNG, JPG, WebP, ICO (256 px app/web icon), PDF | great (ICO: good) |
| **PDF** | PNG or JPG, one image per page (zipped if more than one); TXT | great; TXT good (scanned pages have no text) |
| **Word (.docx)** | HTML, Markdown, TXT; PDF | TXT great; HTML and MD good; PDF basic (text and headings) or exact with the server |
| **Markdown** | HTML, TXT, PDF | great; PDF basic |
| **Text** | PDF, HTML, Markdown | great; PDF good |
| **HTML** | TXT, Markdown, PDF | good; PDF basic |
| **CSV / TSV** | JSON, TSV/CSV, HTML table | great (quoted commas handled) |
| **JSON** (a list of records) | CSV | good |
| **Audio:** MP3, WAV, OGG, M4A, AAC, FLAC, Opus, WMA, AIFF | MP3, WAV, M4A, OGG, FLAC | great |
| **Video:** MP4, MOV, MKV, WebM, AVI, M4V, WMV, FLV, 3GP, MPG | MP4 (H.264, plays everywhere), WebM, GIF (first 15 s), MP3 or WAV (just the sound) | great; WebM and GIF good |
| **Video that won't play** (e.g. HEVC phone clips) | MP4 re-encode | great |
| **Office:** PPTX, PPT, PPS(X), XLSX, XLS, DOC, ODP, ODS, ODT, RTF | PDF | great, exact layout (needs the server) |

**Quality key:**
- **great:** matches the original
- **good:** small differences
- **basic:** text only

**Also:**
- **Drop anywhere.** Drag a file onto any part of the page, or pick one. On phones you get the normal file picker.
- **Preview first.** Images, audio and video players, rendered PDF pages, a sandboxed HTML preview, or the text itself.
- **Download or share.** On phones the Web Share API sends the result straight to another app.
- **"Done this session" list.** Re-download anything you converted, or convert a result again.
- **Recent files** you've opened, to reuse them.
- **Cancel** any long conversion.

## How it works

| Part | Engine |
|---|---|
| Images | The browser's own decoder (`createImageBitmap`) and canvas; PDF via `pdf-lib` |
| PDF reading | `pdfjs-dist` (renders pages, extracts text) |
| Word | `mammoth` (docx → HTML), then the app's own HTML → Markdown / text / PDF |
| Markdown | `marked` |
| Audio & video | `ffmpeg.wasm` (single-thread core, served from this site, about 32 MB, loaded only when needed) |
| ZIP files | `fflate` |
| Office → PDF | LibreOffice, on the server in `server/` |

## Run it

```bash
npm install      # also copies the ffmpeg core into public/ffmpeg
npm run dev      # http://localhost:5173
npm run build    # static site in dist/ (deploys to Vercel as is)
```

To turn on Office files, set `VITE_OFFICE_API` to your server's address before building, for example `VITE_OFFICE_API=https://office.example.com npm run build`.

## The Office server (`server/`)

This replaces the old `server.js` and `converter.js`. The old code put the uploaded file's name into a shell command, so a crafted filename could run commands on the server.

- **Safe with any upload.** It's saved as `input.<ext>` in a fresh temp folder. The extension must be on an allow-list. LibreOffice is started with `execFile` (no shell), with its own profile per job.
- **Limits:** upload size, a time limit per job, and a queue (2 conversions at a time by default). Temp files are deleted after every job.
- **Only sites you list can call it** (`ALLOWED_ORIGINS`).
- **No npm packages:** it uses only Node 20's built-in modules.

LibreOffice is too large for Vercel, so host the server on Render, Railway, Fly.io or Google Cloud Run:

```bash
cd server
docker build -t office-converter .
docker run -p 3000:3000 -e ALLOWED_ORIGINS=https://your-site.vercel.app office-converter
```

| Env var | Default | Meaning |
|---|---|---|
| `ALLOWED_ORIGINS` | (none) | Comma-separated sites allowed to call it |
| `MAX_UPLOAD_MB` | 200 | Largest upload |
| `CONVERT_TIMEOUT_MS` | 180000 | Stop LibreOffice after this long |
| `MAX_JOBS` | 2 | Conversions at the same time |

API: `POST /api/convert?to=pdf&ext=pptx` with the raw file as the body; it returns the PDF. `GET /health` returns `ok`.

## Limits

- **Memory.** Audio and video use the device's memory: files over 1.5 GB are refused, and long 4K videos can be too much for a phone.
- **Speed.** WebM is slow to make in a browser. MP4 is much faster.
- **Word → PDF without the server** keeps text and headings, not the exact layout.
- **Scanned PDFs** have no text to extract, because there's no OCR.
