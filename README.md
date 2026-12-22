# Cadence — Daily Book Audio Sanctuary (₹0 Architecture)

One curated book distilled every morning into a gripping spoken narrative, synced visual story beats, recall flashcards, and direct author buy links.

## Features
- **Background & Lock-Screen Listening:** Built as an installable PWA (`manifest.webmanifest` + `sw.js`) using native `<audio>` + `MediaSession` API controls for lock-screen artwork, seek, and speed (`0.85x`–`1.75x`). Includes an automatic browser-voice fallback when no MP3 is attached.
- **Engaging Visual Mode on Mobile:** Live canvas audio waveform, 6-stage interactive story timeline, synced beat highlighting with auto-follow, one-tap **Save Spark** bookmarks, and tap-to-flip retention flashcards.
- **Author Attribution & Direct Buy Links:** Credits the original author prominently and includes direct `https://` links to purchase or read the original book.
- **Zero-Leak Security & Privacy:**
  - `GEMINI_API_KEY` stays strictly in **GitHub Actions Encrypted Secrets** (never in frontend code).
  - Zero analytics, zero cookies, zero external font/image tracking requests.
  - Strict Content Security Policy (`default-src 'self'`) and XSS-safe DOM rendering (`textContent` only).

## Setup (₹0)

### 1. Run Locally Right Now
From `d:\Book reading Web`:
```powershell
python -m http.server 8080
```
Open `http://localhost:8080` in your browser.

### 2. Keep Your Google Gemini API Key 100% Secure
- **Never paste your API key into frontend files or commit it to Git.**
- Create a free API key in [Google AI Studio](https://aistudio.google.com/).
- To deploy automatically on GitHub:
  1. Push this folder to a **Private** GitHub repository (recommended for privacy).
  2. Go to **Repository Settings → Secrets and variables → Actions → New repository secret**.
  3. Name: `GEMINI_API_KEY`, Value: your Google AI Studio key.
  4. Go to **Actions → Daily Book Audio Edition → Run workflow** to generate your first live MP3 + summary immediately.

### 3. Host for ₹0 (Private Repo Supported)
- **Recommended (Keeps Source Code Private):** Connect your **Private** GitHub repository to **Cloudflare Pages** (Free tier). Every daily commit from GitHub Actions automatically updates your live HTTPS website. You can also turn on **Cloudflare Access** (Free for up to 50 users) if you only want invited friends/family to access the site.
- **Alternative (GitHub Pages):** Enable GitHub Pages from your `main` branch (`/` root). Your `GEMINI_API_KEY` remains completely hidden inside GitHub Secrets.
