# Security & Privacy Architecture

This project is designed for **zero data leaks** and **zero exposed API keys**.

## 1. API Key Isolation
- `GEMINI_API_KEY` is **never** placed in any frontend file (`index.html`, `app.js`, `sw.js`, or `data/*.json`).
- **In GitHub Actions:** Stored exclusively in **Settings → Secrets and variables → Actions** (`GEMINI_API_KEY`).
- **Locally:** Stored only in a `.env` file (excluded by `.gitignore`). Copy `.env.example` to `.env` for local generation tests.
- The frontend is 100% static and never communicates with Gemini or any AI endpoint.

## 2. Zero Tracking & Zero Third-Party Leaks
- No analytics scripts, no cookies, no third-party CDNs, no tracking pixels.
- Book covers are downloaded and cached locally (`assets/covers/`) during the daily build so visitors' browsers make zero external requests while reading/listening.
- All user progress, listening streaks, and saved sparks stay exclusively in browser `localStorage`.

## 3. Frontend Hardening
- Strict Content Security Policy (`default-src 'self'`).
- Zero `innerHTML` with dynamic data — all book text is rendered safely with `textContent`.
- All external bookstore links are validated (`https:` only) and opened with `rel="noopener noreferrer nofollow"`.

## 4. Keeping Your Site & Code Private
- **Option A (Free Private Repo + Private/Public Site):** Host via **Cloudflare Pages** (Free tier) connected to a **Private** GitHub repository. Your automation scripts stay private, and you can optionally enable **Cloudflare Access** (free up to 50 users) so only invited people with an email OTP can open the site.
- **Option B (Free Public GitHub Pages):** Host via GitHub Pages from a public repo. Still 100% safe for your `GEMINI_API_KEY` because GitHub Secrets are never exposed to the repo or site.
