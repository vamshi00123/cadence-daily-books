"""
Daily automated book discovery, storytelling summary generation (Gemini API),
local cover caching, and expressive neural MP3 audio synthesis (Edge TTS + Piper fallback + ffmpeg).

Security:
- Reads GEMINI_API_KEY strictly from environment or gitignored .env file.
- Passes API key via x-goog-api-key header (never in URL query parameters).
- Never prints or logs secret values.
"""

from __future__ import annotations

import asyncio
import datetime as dt
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
BOOKS_FILE = DATA_DIR / "books.json"
TODAY_FILE = DATA_DIR / "today.json"
TOPICS_FILE = DATA_DIR / "topics.json"
COVERS_DIR = ROOT / "assets" / "covers"
AUDIO_DIR = ROOT / "assets" / "audio"

sys.path.insert(0, str(Path(__file__).resolve().parent))
from generate_assets import draw_book_cover  # noqa: E402


def load_local_env() -> None:
    env_path = ROOT / ".env"
    if not env_path.exists():
        return
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


def slugify(text: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "-", text.lower()).strip("-")
    return cleaned[:64] or "daily-book"


def http_get_json(url: str, timeout: int = 20) -> dict[str, Any]:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "CadenceDailyBookBot/1.0 (+https://github.com)"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def normalize_book_key(title: str, author: str) -> str:
    t = re.sub(r"[^a-z0-9]", "", title.lower())
    a = re.sub(r"[^a-z0-9]", "", author.lower())
    return f"{t}::{a}"


def load_books_store() -> dict[str, Any]:
    if BOOKS_FILE.exists():
        return json.loads(BOOKS_FILE.read_text(encoding="utf-8"))
    return {"generatedAt": "", "books": []}


def enrich_from_open_library(title: str, author: str) -> dict[str, Any]:
    try:
        q = urllib.parse.quote_plus(f"{title} {author}")
        data = http_get_json(f"https://openlibrary.org/search.json?q={q}&limit=5", timeout=12)
        for doc in data.get("docs", []):
            if doc.get("cover_i") or doc.get("key"):
                return {
                    "publishedYear": str(doc.get("first_publish_year") or ""),
                    "coverId": doc.get("cover_i"),
                    "workKey": doc.get("key") or "",
                    "isbn": (doc.get("isbn") or [""])[0],
                }
    except Exception:
        pass
    return {"publishedYear": "", "coverId": None, "workKey": "", "isbn": ""}


def pick_todays_book(existing_keys: set[str], today_date: dt.date) -> dict[str, Any]:
    topics = json.loads(TOPICS_FILE.read_text(encoding="utf-8"))
    weekday = str(today_date.weekday())
    rotation = topics.get("weeklyRotation", {}).get(weekday, {})
    genre = rotation.get("genre", "Business & Strategy")
    queries = rotation.get("queries", ["business strategy"])
    query = queries[today_date.timetuple().tm_yday % len(queries)]

    # 1. Prioritize curated high-signal Business, Psychology, Money & Startup queue first
    for candidate in topics.get("curatedSeedQueue", []):
        if normalize_book_key(candidate["title"], candidate["author"]) not in existing_keys:
            enriched = enrich_from_open_library(candidate["title"], candidate["author"])
            return {
                "title": candidate["title"],
                "author": candidate["author"],
                "category": candidate.get("category", genre),
                **enriched,
            }

    # 2. Discover fresh top-rated English books via Open Library subject search
    try:
        encoded = urllib.parse.quote_plus(query)
        url = (
            f"https://openlibrary.org/search.json?subject={encoded}"
            "&language=eng&sort=rating&limit=25"
        )
        data = http_get_json(url)
        for doc in data.get("docs", []):
            title = (doc.get("title") or "").strip()
            authors = doc.get("author_name") or []
            author = (authors[0] if authors else "").strip()
            editions = int(doc.get("edition_count") or 0)
            if not title or not author or editions < 10 or not title.isascii():
                continue
            if normalize_book_key(title, author) in existing_keys:
                continue
            return {
                "title": title,
                "author": author,
                "category": genre,
                "publishedYear": str(doc.get("first_publish_year") or ""),
                "coverId": doc.get("cover_i"),
                "workKey": doc.get("key") or "",
                "isbn": (doc.get("isbn") or [""])[0],
            }
    except Exception as exc:
        print(f"Open Library search fallback triggered: {type(exc).__name__}")

    raise RuntimeError("No unread candidate books found in curated queue or Open Library.")


def fetch_wikipedia_context(title: str, author: str) -> str:
    try:
        q = urllib.parse.quote(f"{title} ({author}) book".replace(" ", "_"))
        data = http_get_json(f"https://en.wikipedia.org/api/rest_v1/page/summary/{q}", timeout=10)
        if data.get("extract"):
            return str(data["extract"])[:1200]
    except Exception:
        pass
    try:
        q = urllib.parse.quote(title.replace(" ", "_"))
        data = http_get_json(f"https://en.wikipedia.org/api/rest_v1/page/summary/{q}", timeout=10)
        if data.get("extract"):
            return str(data["extract"])[:1200]
    except Exception:
        pass
    return ""


def cache_book_cover(slug: str, meta: dict[str, Any]) -> str:
    COVERS_DIR.mkdir(parents=True, exist_ok=True)
    cover_id = meta.get("coverId")
    if cover_id:
        jpg_path = COVERS_DIR / f"{slug}.jpg"
        try:
            url = f"https://covers.openlibrary.org/b/id/{int(cover_id)}-L.jpg"
            req = urllib.request.Request(url, headers={"User-Agent": "CadenceDailyBookBot/1.0"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                img_bytes = resp.read()
            if len(img_bytes) > 4000:
                jpg_path.write_bytes(img_bytes)
                return f"assets/covers/{slug}.jpg"
        except Exception:
            pass

    draw_book_cover(
        slug=slug,
        title=meta["title"],
        author=meta["author"],
        category=meta["category"],
        bg_hex="#151411",
        accent_hex="#E0B038",
    )
    return f"assets/covers/{slug}.png"


def build_buy_links(meta: dict[str, Any]) -> list[dict[str, str]]:
    query = urllib.parse.quote_plus(f"{meta['title']} {meta['author']}")
    amazon_tag = os.environ.get("AMAZON_AFFILIATE_TAG", "").strip()
    bookshop_tag = os.environ.get("BOOKSHOP_AFFILIATE_TAG", "").strip()
    bookshop_url = f"https://bookshop.org/beta-search?keywords={query}"
    if bookshop_tag:
        bookshop_url += f"&affiliate={urllib.parse.quote_plus(bookshop_tag)}"
    amazon_url = f"https://www.amazon.com/s?k={query}"
    if amazon_tag:
        amazon_url += f"&tag={urllib.parse.quote_plus(amazon_tag)}"
    links = [
        {
            "label": "Buy on Bookshop.org",
            "url": bookshop_url,
        },
        {
            "label": "Find on Amazon",
            "url": amazon_url,
        },
    ]
    work_key = meta.get("workKey") or ""
    if work_key.startswith("/works/"):
        links.append(
            {
                "label": "View on Open Library",
                "url": f"https://openlibrary.org{work_key}",
            }
        )
    return links


def discover_gemini_models(api_key: str) -> list[str]:
    preferred = [
        os.environ.get("GEMINI_MODEL", "").strip(),
        "gemini-3.8-flash",
        "gemini-3.5-flash-lite",
        "gemini-3-flash-preview",
        "gemini-flash-latest",
        "gemini-flash-lite-latest",
    ]
    ordered = [m for m in preferred if m]
    try:
        req = urllib.request.Request(
            "https://generativelanguage.googleapis.com/v1beta/models",
            headers={"x-goog-api-key": api_key},
        )
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        discovered = []
        for item in data.get("models", []):
            methods = item.get("supportedGenerationMethods") or []
            name = (item.get("name") or "").replace("models/", "")
            if (
                "generateContent" in methods
                and "gemini" in name
                and "flash" in name
                and "tts" not in name
                and "image" not in name
                and "embedding" not in name
            ):
                discovered.append(name)
        combined = []
        for m in ordered + sorted(discovered, reverse=True):
            if m and m not in combined:
                combined.append(m)
        print(f"Candidate Gemini models: {', '.join(combined[:6])}", flush=True)
        return combined
    except urllib.error.HTTPError as err:
        print(f"Model list check returned HTTP {err.code}.")
    except Exception as exc:
        print(f"Model list check skipped: {type(exc).__name__}")
    return ordered


def _extract_safe_error(err: urllib.error.HTTPError) -> str:
    try:
        body = json.loads(err.read().decode("utf-8", errors="replace"))
        msg = body.get("error", {}).get("message") or str(body)
        return str(msg)[:220]
    except Exception:
        return f"HTTP {err.code}"


def generate_summary_with_gemini(meta: dict[str, Any], wiki_context: str) -> dict[str, Any]:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY environment variable is missing.")

    prompt = f"""
You are a master audio-storyteller and book curator writing for a minimalist daily listening app.
Create a deeply engaging, accurate, story-driven audio breakdown of the book:
Title: {meta['title']}
Author: {meta['author']}
Category: {meta['category']}
Context: {wiki_context or 'Use verified literary knowledge of this well-known book.'}

Rules:
1. Frame this explicitly as an independent Book Review & Personal Learning Reflection (transformative commentary, NOT replacing the book).
2. Hook the listener in the first two sentences with a vivid story, paradox, or human dilemma.
3. Write in warm, natural spoken English (like an unforgettable podcast narrator)—easy to understand, never robotic, zero emojis, and NEVER use LaTeX $math$ symbols (write "1 to n" in plain text, never "$n$").
4. Give a respectful shout-out to the author ({meta['author']}) and make clear listeners should buy the full book.
5. Provide 6 rich narrative review beats (~220-280 words per beat so the total audio runs ~10-12 minutes).
6. Include a strong "whatILearned" section summarizing honest review takeaways in first-person voice.
7. Return ONLY valid JSON matching this exact schema:
{{
  "subtitle": "concise intriguing 1-line subtitle",
  "authorShoutout": "2-sentence warm tribute to {meta['author']} and why owning the full book matters",
  "hook": "2-sentence gripping narrative opener",
  "coreThesis": "1 crisp paragraph stating the central thesis",
  "beats": [
    {{
      "id": "beat-1",
      "phaseLabel": "01 · THE HOOK",
      "title": "engaging beat title",
      "estimatedSeconds": 110,
      "keyInsight": "1 punchy takeaway sentence",
      "narrative": "220-280 words of captivating spoken storytelling"
    }}
  ],
  "takeaways": [
    {{ "title": "Mental Model Name", "explanation": "clear 2-sentence explanation" }}
  ],
  "learnAndApply": [
    {{ "action": "Concrete habit to try today", "whyItWorks": "1-2 sentence explanation" }}
  ],
  "mentalModels": ["First Principles", "Compounding", "Decision Making"],
  "whatILearned": {{
    "reviewVerdict": "2-sentence honest editorial review of what the book gets right and where to stay thoughtful",
    "personalLessons": [
      "First-person lesson 1 starting with 'I learned that...' or 'What stood out to me...'",
      "First-person lesson 2",
      "First-person lesson 3"
    ],
    "whoShouldRead": "1-2 sentences explaining who will get the most from buying and reading the full book"
  }},
  "flashcards": [
    {{ "prompt": "Thought-provoking question", "answer": "Crisp memorable answer" }}
  ]
}}
"""

    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.7,
            "responseMimeType": "application/json",
        },
    }

    last_err = "Unknown Gemini API error"
    for model in discover_gemini_models(api_key):
        endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        for attempt in range(2):
            print(f"Trying model: {model} (attempt {attempt + 1})", flush=True)
            req = urllib.request.Request(
                endpoint,
                data=json.dumps(payload).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "x-goog-api-key": api_key,
                },
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=150) as resp:
                    raw = json.loads(resp.read().decode("utf-8"))
                text_out = raw["candidates"][0]["content"]["parts"][0]["text"]
                parsed = json.loads(text_out)
                if not isinstance(parsed.get("beats"), list) or len(parsed["beats"]) < 3:
                    raise RuntimeError("Gemini response missing required story beats.")
                print(f"Generated summary via model: {model}", flush=True)
                return parsed
            except urllib.error.HTTPError as err:
                last_err = f"{model} -> HTTP {err.code}: {_extract_safe_error(err)}"
                print(last_err, flush=True)
                if err.code in (429, 503) and attempt == 0:
                    time.sleep(5)
                    continue
                break
            except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, KeyError, RuntimeError) as exc:
                last_err = f"{model} -> {type(exc).__name__}: {exc}"
                print(last_err, flush=True)
                break

    raise RuntimeError(f"Gemini API failed across candidate models. Last error: {last_err}")


def build_spoken_script(book: dict[str, Any]) -> str:
    parts = [
        f"Welcome to VK Summary. Reviewed and narrated by VK. Today we are exploring {book['title']}, originally written by {book['author']}.",
        book.get("authorShoutout", ""),
        book.get("hook", ""),
        f"Here is the central idea. {book.get('coreThesis', '')}",
    ]
    for beat in book.get("beats", []):
        parts.append(f"{beat['title']}. {beat['narrative']} Key spark: {beat['keyInsight']}")
    parts.append("Here are practical habits you can test today.")
    for item in book.get("learnAndApply", []):
        parts.append(f"{item['action']}. {item['whyItWorks']}")

    review = book.get("whatILearned") or {}
    parts.append("Before we wrap up, here is my honest review and what I personally learned from this book.")
    if review.get("reviewVerdict"):
        parts.append(review["reviewVerdict"])
    for lesson in review.get("personalLessons", []):
        parts.append(lesson)

    parts.append(
        f"Remember, this is my review of the book by VK—an independent personal learning reflection, not a replacement for the original work. "
        f"All credit belongs to {book['author']}. If these lessons helped you think sharper today, support the author by purchasing the full book using the direct link on this page."
    )
    return "\n\n".join(p.strip() for p in parts if p and p.strip())


def build_spoken_segments(book: dict[str, Any]) -> list[dict[str, Any]]:
    """Structure spoken script into expressive sections with natural pauses and Key Spark gravity."""
    main_voice = os.environ.get("EDGE_TTS_VOICE", "en-US-GuyNeural").strip()
    spark_voice = os.environ.get("EDGE_TTS_SPARK_VOICE", main_voice).strip()
    segments: list[dict[str, Any]] = []

    def add_seg(
        text: str,
        *,
        voice: str = main_voice,
        rate: str = "+0%",
        pitch: str = "+0Hz",
        pause_ms: int = 450,
        section: str = "intro",
        beat_index: int | None = None,
        title_chars: int = 0,
    ) -> None:
        cleaned = " ".join(str(text or "").split()).strip()
        if cleaned:
            segments.append({
                "text": cleaned,
                "voice": voice,
                "rate": rate,
                "pitch": pitch,
                "pause_ms": max(0, int(pause_ms)),
                "section": section,
                "beatIndex": beat_index,
                "titleChars": title_chars,
            })

    add_seg(
        f"Welcome to VK Summary. Reviewed and narrated by VK. Today we are exploring {book['title']}, originally written by {book['author']}.",
        pause_ms=650,
        section="intro",
    )
    add_seg(book.get("authorShoutout", ""), pause_ms=550, section="intro")
    add_seg(book.get("hook", ""), pause_ms=650, section="intro")
    add_seg(f"Here is the central idea. {book.get('coreThesis', '')}", pause_ms=750, section="intro")

    for beat_idx, beat in enumerate(book.get("beats", [])):
        title_prefix = f"{beat['title']}."
        add_seg(
            f"{title_prefix} {beat['narrative']}",
            pause_ms=550,
            section="beat_narrative",
            beat_index=beat_idx,
            title_chars=len(title_prefix) + 1,
        )
        add_seg(
            f"Key spark: {beat['keyInsight']}",
            voice=spark_voice,
            rate="-6%",
            pitch="-2Hz",
            pause_ms=800,
            section="beat_spark",
            beat_index=beat_idx,
        )

    add_seg("Here are practical habits you can test today.", pause_ms=450, section="outro")
    for item in book.get("learnAndApply", []):
        add_seg(f"{item['action']}. {item['whyItWorks']}", pause_ms=550, section="outro")

    review = book.get("whatILearned") or {}
    add_seg("Before we wrap up, here is my honest review and what I personally learned from this book.", rate="-3%", pause_ms=500, section="outro")
    if review.get("reviewVerdict"):
        add_seg(review["reviewVerdict"], rate="-2%", pause_ms=550, section="outro")
    for lesson in review.get("personalLessons", []):
        add_seg(lesson, pause_ms=450, section="outro")

    add_seg(
        f"Remember, this is my review of the book by VK, an independent personal learning reflection, not a replacement for the original work. "
        f"All credit belongs to {book['author']}. If these lessons helped you think sharper today, support the author by purchasing the full book using the direct link on this page.",
        rate="-3%",
        pause_ms=300,
        section="outro",
    )
    return segments


async def _synthesize_edge_segment(text: str, voice: str, rate: str, pitch: str, out_path: Path) -> None:
    import edge_tts

    last_err: Exception | None = None
    for attempt in range(3):
        try:
            comm = edge_tts.Communicate(text=text, voice=voice, rate=rate, pitch=pitch)
            await asyncio.wait_for(comm.save(str(out_path)), timeout=40)
            if out_path.exists() and out_path.stat().st_size > 256:
                return
        except Exception as err:  # pragma: no cover - network retry
            last_err = err
            if out_path.exists():
                out_path.unlink(missing_ok=True)
            await asyncio.sleep(1.0 * (attempt + 1))
    raise RuntimeError(f"edge-tts failed after retries: {last_err}")


async def _synthesize_all_edge_segments(segments: list[dict[str, Any]], tmp_dir: Path) -> list[tuple[Path, int]]:
    out_files: list[tuple[Path, int]] = []
    for idx, seg in enumerate(segments):
        seg_mp3 = tmp_dir / f"seg_{idx:03d}.mp3"
        await _synthesize_edge_segment(seg["text"], seg["voice"], seg["rate"], seg["pitch"], seg_mp3)
        out_files.append((seg_mp3, seg["pause_ms"]))
    return out_files


STUDIO_MASTER_FILTER = (
    "highpass=f=85,"
    "equalizer=f=145:t=q:w=1.0:g=1.8,"
    "equalizer=f=320:t=q:w=1.2:g=-1.8,"
    "equalizer=f=3600:t=q:w=1.2:g=2.2,"
    "acompressor=threshold=-18dB:ratio=2.4:attack=10:release=120:makeup=2,"
    "loudnorm=I=-16:TP=-1.5:LRA=9"
)


def _split_narrative_sentences(text: str) -> list[str]:
    """Mirror app.js splitNarrativeSentences() so sentence counts align 1:1 with DOM karaoke spans."""
    chunks: list[str] = []
    buf = ""
    i = 0
    n = len(text)
    abbrev_re = re.compile(r"(?:^|\s)(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|No|Fig|Ch|Vol|[A-Z]|U\.S|U\.K|D\.C|e\.g|i\.e)\.$", re.I)
    while i < n:
        ch = text[i]
        buf += ch
        if ch in ".!?" and (i + 1 >= n or text[i + 1].isspace()):
            while i + 1 < n and text[i + 1].isspace():
                i += 1
                buf += text[i]
            if not abbrev_re.search(buf.strip()):
                chunks.append(buf)
                buf = ""
        i += 1
    if buf.strip():
        chunks.append(buf)
    return [c.strip() for c in chunks if c.strip()]


def _detect_silences(audio_path: Path, min_dur: float = 0.40, noise_db: str = "-45dB") -> list[tuple[float, float]]:
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin or not audio_path.exists():
        return []
    try:
        proc = subprocess.run(
            [ffmpeg_bin, "-i", str(audio_path), "-af", f"silencedetect=noise={noise_db}:d={min_dur:.2f}", "-f", "null", "-"],
            capture_output=True,
            text=True,
            timeout=60,
        )
        raw = (proc.stdout or "") + "\n" + (proc.stderr or "")
        return [(float(a), float(b)) for a, b in re.findall(r"silence_start:\s*([\d.]+).*?silence_end:\s*([\d.]+)", raw, re.S)]
    except Exception:
        return []


def extract_audio_timings_from_mp3(book: dict[str, Any], mp3_path: Path) -> dict[str, Any] | None:
    """Measure exact per-beat and per-sentence spoken timestamps from an existing mastered MP3."""
    if not mp3_path.exists():
        return None
    segments = build_spoken_segments(book)
    if not segments:
        return None

    gaps_major = _detect_silences(mp3_path, min_dur=1.20)
    # Ignore any leading/trailing boundary silence very close to 0 or EOF
    total_sec = _probe_audio_duration_sec(mp3_path)
    gaps_major = [g for g in gaps_major if g[0] > 0.4 and (total_sec <= 0 or g[1] < total_sec - 0.3)]
    if len(gaps_major) != len(segments) - 1:
        return None

    gaps_inner = _detect_silences(mp3_path, min_dur=0.40)
    beats = book.get("beats") or []

    intro_end = 0.0
    outro_start = total_sec
    beat_timings: list[dict[str, Any]] = []

    seg_bounds: list[tuple[float, float]] = []
    for idx in range(len(segments)):
        s_start = 0.0 if idx == 0 else gaps_major[idx - 1][1]
        s_end = total_sec if idx == len(segments) - 1 else gaps_major[idx][0]
        seg_bounds.append((s_start, s_end))

    beat_narr_map: dict[int, tuple[float, float]] = {}
    beat_spark_map: dict[int, tuple[float, float]] = {}
    for idx, seg in enumerate(segments):
        sec_name = seg.get("section", "")
        b_idx = seg.get("beatIndex")
        if sec_name == "intro" and idx < len(gaps_major):
            intro_end = gaps_major[idx][1]
        elif sec_name == "beat_narrative" and isinstance(b_idx, int):
            beat_narr_map[b_idx] = seg_bounds[idx]
        elif sec_name == "beat_spark" and isinstance(b_idx, int):
            next_end = gaps_major[idx][1] if idx < len(gaps_major) else seg_bounds[idx][1]
            beat_spark_map[b_idx] = (seg_bounds[idx][0], next_end)
            if idx + 1 < len(segments) and segments[idx + 1].get("section") == "outro":
                outro_start = next_end

    for b_idx, beat in enumerate(beats):
        if b_idx not in beat_narr_map:
            continue
        start_t, narr_end_t = beat_narr_map[b_idx]
        spark_start_t, spark_end_t = beat_spark_map.get(b_idx, (narr_end_t, narr_end_t))
        inner = [g for g in gaps_inner if g[0] > start_t + 0.15 and g[1] < narr_end_t - 0.15]

        sents = _split_narrative_sentences(beat.get("narrative") or "")
        if inner:
            title_end_t = inner[0][1]
            sent_pauses = inner[1:]
        else:
            title_ratio = min(0.25, (len(beat.get("title") or "") + 2) / max(1, len(beat.get("narrative") or "")))
            title_end_t = start_t + (narr_end_t - start_t) * title_ratio
            sent_pauses = []

        entry: dict[str, Any] = {
            "startSec": round(start_t, 2),
            "titleEndSec": round(title_end_t, 2),
            "narrEndSec": round(narr_end_t, 2),
            "sparkStartSec": round(spark_start_t, 2),
            "sparkEndSec": round(spark_end_t, 2),
        }
        # Record exact start time of each sentence when silence pauses match sentence count 1:1
        if len(sents) > 0 and len(sent_pauses) == len(sents) - 1:
            entry["sentenceStartsSec"] = [round(title_end_t, 2)] + [round(p[1], 2) for p in sent_pauses]

        beat_timings.append(entry)

    if len(beat_timings) != len(beats):
        return None

    return {
        "totalSec": round(total_sec, 2),
        "introEndSec": round(intro_end, 2),
        "outroStartSec": round(outro_start, 2),
        "beats": beat_timings,
    }


def _probe_audio_duration_sec(audio_path: Path) -> float:
    ffprobe_bin = shutil.which("ffprobe")
    if not ffprobe_bin or not audio_path.exists():
        return 0.0
    try:
        out = subprocess.check_output(
            [ffprobe_bin, "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(audio_path)],
            timeout=20,
        ).decode("utf-8", errors="ignore").strip()
        return max(0.0, float(out))
    except Exception:
        return 0.0


def synthesize_mp3_with_edge_tts(segments: list[dict[str, Any]], out_mp3_path: Path, book: dict[str, Any] | None = None) -> dict[str, Any] | None:
    try:
        import edge_tts  # noqa: F401
    except ImportError:
        print("edge-tts package not installed; falling back to Piper TTS.")
        return None

    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin or not segments:
        return None

    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    try:
        with tempfile.TemporaryDirectory(prefix="vk_edge_tts_") as tmp_str:
            tmp_dir = Path(tmp_str)
            part_tuples = asyncio.run(_synthesize_all_edge_segments(segments, tmp_dir))

            cmd: list[str] = [ffmpeg_bin, "-y"]
            filter_prep: list[str] = []
            concat_refs: list[str] = []
            stream_idx = 0
            seg_durs: list[float] = []

            for idx, (mp3_part, pause_ms) in enumerate(part_tuples):
                seg_durs.append(_probe_audio_duration_sec(mp3_part))
                cmd.extend(["-i", str(mp3_part)])
                label = f"s{idx}"
                filter_prep.append(
                    f"[{stream_idx}:a]aresample=48000,aformat=channel_layouts=mono,"
                    f"afade=t=in:d=0.005[{label}]"
                )
                concat_refs.append(f"[{label}]")
                stream_idx += 1
                if pause_ms > 0 and idx < len(part_tuples) - 1:
                    dur_sec = pause_ms / 1000.0
                    cmd.extend(["-f", "lavfi", "-t", f"{dur_sec:.3f}", "-i", "anullsrc=r=48000:cl=mono"])
                    concat_refs.append(f"[{stream_idx}:a]")
                    stream_idx += 1

            concat_filter = (
                ";".join(filter_prep)
                + ";"
                + "".join(concat_refs)
                + f"concat=n={len(concat_refs)}:v=0:a=1[raw];[raw]{STUDIO_MASTER_FILTER}[out]"
            )
            cmd.extend([
                "-filter_complex",
                concat_filter,
                "-map",
                "[out]",
                "-ac",
                "1",
                "-ar",
                "48000",
                "-b:a",
                "128k",
                str(out_mp3_path),
            ])
            subprocess.run(
                cmd,
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=240,
            )
            if not out_mp3_path.exists() or out_mp3_path.stat().st_size <= 1024:
                return None

            cursor = 0.0
            beat_map: dict[int, dict[str, float]] = {}
            intro_end = 0.0
            outro_start = 0.0
            for idx, (seg, dur) in enumerate(zip(segments, seg_durs)):
                start_t = cursor
                end_t = start_t + dur
                pause_sec = (seg["pause_ms"] / 1000.0) if (seg["pause_ms"] > 0 and idx < len(segments) - 1) else 0.0
                sec_name = seg.get("section", "")
                b_idx = seg.get("beatIndex")
                if sec_name == "intro":
                    intro_end = end_t + pause_sec
                elif sec_name == "beat_narrative" and isinstance(b_idx, int):
                    title_ratio = min(0.25, (seg.get("titleChars", 0) or 0) / max(1, len(seg.get("text", ""))))
                    beat_map[b_idx] = {
                        "startSec": round(start_t, 2),
                        "titleEndSec": round(start_t + dur * title_ratio, 2),
                        "narrEndSec": round(end_t, 2),
                        "sparkStartSec": round(end_t + pause_sec, 2),
                        "sparkEndSec": round(end_t + pause_sec, 2),
                    }
                    outro_start = end_t + pause_sec
                elif sec_name == "beat_spark" and isinstance(b_idx, int) and b_idx in beat_map:
                    beat_map[b_idx]["sparkStartSec"] = round(start_t, 2)
                    beat_map[b_idx]["sparkEndSec"] = round(end_t + pause_sec, 2)
                    outro_start = end_t + pause_sec
                cursor = end_t + pause_sec

            final_total = _probe_audio_duration_sec(out_mp3_path) or cursor
            if book is not None:
                measured = extract_audio_timings_from_mp3(book, out_mp3_path)
                if measured:
                    return measured
            beats_timings = [beat_map[i] for i in sorted(beat_map)]
            return {
                "totalSec": round(final_total, 2),
                "introEndSec": round(intro_end, 2),
                "outroStartSec": round(outro_start or final_total, 2),
                "beats": beats_timings,
            }
    except Exception as err:
        print(f"Edge TTS synthesis failed ({err}); falling back to Piper TTS.")
        return None


def synthesize_mp3_with_piper(script_text: str, out_mp3_path: Path) -> bool:
    piper_bin = shutil.which("piper")
    model_path = os.environ.get("PIPER_MODEL_PATH", str(ROOT / "models" / "piper" / "en_US-ryan-high.onnx"))
    ffmpeg_bin = shutil.which("ffmpeg")

    if not piper_bin or not ffmpeg_bin or not Path(model_path).exists():
        print("Piper TTS or ffmpeg or voice model not present; skipping MP3 generation (browser voice fallback active).")
        return False

    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    temp_wav = out_mp3_path.with_suffix(".wav")
    try:
        subprocess.run(
            [piper_bin, "--model", model_path, "--output_file", str(temp_wav)],
            input=script_text.encode("utf-8"),
            check=True,
            timeout=240,
        )
        subprocess.run(
            [
                ffmpeg_bin,
                "-y",
                "-i",
                str(temp_wav),
                "-af",
                STUDIO_MASTER_FILTER,
                "-ac",
                "1",
                "-ar",
                "48000",
                "-b:a",
                "128k",
                str(out_mp3_path),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=150,
        )
        return out_mp3_path.exists()
    finally:
        if temp_wav.exists():
            temp_wav.unlink()


def prune_old_audio(keep_days: int = 45) -> None:
    if not AUDIO_DIR.exists():
        return
    cutoff = dt.date.today() - dt.timedelta(days=keep_days)
    for mp3 in AUDIO_DIR.glob("*.mp3"):
        match = re.match(r"^(\d{4}-\d{2}-\d{2})-", mp3.name)
        if match:
            try:
                file_date = dt.date.fromisoformat(match.group(1))
                if file_date < cutoff:
                    mp3.unlink()
            except ValueError:
                pass


def remaster_existing_audio(limit: int | None = None) -> int:
    """Re-synthesize existing MP3 editions with Studio Male Edge Neural voice + FFmpeg mastering."""
    load_local_env()
    store = load_books_store()
    books = store.get("books", [])
    updated_count = 0

    for book in books:
        old_audio_rel = book.get("audioUrl")
        if not old_audio_rel:
            continue
        if limit is not None and updated_count >= limit:
            break

        date_str = str(book.get("date") or "2026-01-01")
        slug = str(book.get("slug") or slugify(f"{book.get('title', '')}-{book.get('author', '')}"))
        new_audio_rel = f"assets/audio/{date_str}-{slug[:32]}-studio.mp3"
        new_audio_abs = ROOT / new_audio_rel
        old_audio_abs = ROOT / old_audio_rel

        if old_audio_rel == new_audio_rel and new_audio_abs.exists():
            continue

        print(f"Remastering {book.get('id')} -> {new_audio_rel} ...", flush=True)
        segments = build_spoken_segments(book)
        timings = synthesize_mp3_with_edge_tts(segments, new_audio_abs, book=book)
        if not timings:
            print(f"  Skipped {book.get('id')} (Edge TTS failed).", flush=True)
            continue

        if old_audio_abs.exists() and old_audio_abs.resolve() != new_audio_abs.resolve():
            old_audio_abs.unlink()

        book["audioUrl"] = new_audio_rel
        book["audioTimings"] = timings
        updated_count += 1
        now_iso = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=5, minutes=30)).isoformat(timespec="seconds")
        BOOKS_FILE.write_text(
            json.dumps({"generatedAt": now_iso, "books": books}, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        generate_rss_feed(books)
        print(f"  OK ({new_audio_abs.stat().st_size} bytes)", flush=True)

    print(f"Remastered {updated_count} editions cleanly.", flush=True)
    return 0


def sync_existing_audio_timings() -> int:
    """Measure and store exact beat/sentence audioTimings into data/books.json for existing MP3s."""
    store = load_books_store()
    books = store.get("books", [])
    updated = 0
    for book in books:
        rel = book.get("audioUrl")
        if not rel:
            continue
        abs_path = ROOT / rel
        timings = extract_audio_timings_from_mp3(book, abs_path)
        if timings:
            exact_sent_beats = sum(1 for bt in timings["beats"] if "sentenceStartsSec" in bt)
            book["audioTimings"] = timings
            updated += 1
            print(f"  Synced {book.get('id')}: {len(timings['beats'])} beats ({exact_sent_beats} sentence-locked), introEnd={timings['introEndSec']}s", flush=True)
    if updated > 0:
        now_iso = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=5, minutes=30)).isoformat(timespec="seconds")
        BOOKS_FILE.write_text(
            json.dumps({"generatedAt": now_iso, "books": books}, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
    print(f"Updated audioTimings for {updated} books.", flush=True)
    return 0


def main() -> int:
    if "--sync-timings" in sys.argv:
        return sync_existing_audio_timings()
    if "--remaster-existing" in sys.argv:
        limit = None
        for idx, arg in enumerate(sys.argv):
            if arg == "--limit" and idx + 1 < len(sys.argv):
                limit = int(sys.argv[idx + 1])
        return remaster_existing_audio(limit=limit)

    load_local_env()
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    today_ist = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=5, minutes=30)).date()
    today_str = today_ist.isoformat()

    store = load_books_store()
    books = store.get("books", [])
    if any(b.get("date") == today_str for b in books):
        print(f"Edition for {today_str} already exists. Nothing to do.")
        return 0

    existing_keys = {normalize_book_key(b.get("title", ""), b.get("author", "")) for b in books}
    meta = pick_todays_book(existing_keys, today_ist)
    print(f"Selected book for {today_str}: {meta['title']} by {meta['author']}")

    wiki_context = fetch_wikipedia_context(meta["title"], meta["author"])
    ai_content = generate_summary_with_gemini(meta, wiki_context)

    slug = slugify(f"{meta['title']}-{meta['author']}")
    cover_path = cache_book_cover(slug, meta)
    total_sec = sum(int(b.get("estimatedSeconds") or 100) for b in ai_content["beats"])

    book_entry: dict[str, Any] = {
        "id": f"{today_str}-{slug[:28]}",
        "date": today_str,
        "slug": slug,
        "title": meta["title"],
        "subtitle": ai_content["subtitle"],
        "author": meta["author"],
        "authorShoutout": ai_content["authorShoutout"],
        "category": meta["category"],
        "publishedYear": meta.get("publishedYear") or "Classic",
        "coverPath": cover_path,
        "listenMinutes": max(6, round(total_sec / 60)),
        "audioUrl": None,
        "copyrightNotice": f"Independent book review & personal learning reflection. Original work and all credit belong to {meta['author']}.",
        "buyLinks": build_buy_links(meta),
        "hook": ai_content["hook"],
        "coreThesis": ai_content["coreThesis"],
        "beats": ai_content["beats"],
        "takeaways": ai_content["takeaways"],
        "learnAndApply": ai_content["learnAndApply"],
        "whatILearned": ai_content.get("whatILearned"),
        "mentalModels": ai_content.get("mentalModels") or [meta["category"], "Mental Models"],
        "flashcards": ai_content["flashcards"],
    }

    mp3_rel = f"assets/audio/{today_str}-{slug[:32]}-studio.mp3"
    mp3_abs = ROOT / mp3_rel
    segments = build_spoken_segments(book_entry)
    script_text = build_spoken_script(book_entry)
    timings = synthesize_mp3_with_edge_tts(segments, mp3_abs, book=book_entry)
    if timings:
        book_entry["audioUrl"] = mp3_rel
        book_entry["audioTimings"] = timings
    elif synthesize_mp3_with_piper(script_text, mp3_abs):
        book_entry["audioUrl"] = mp3_rel

    books.insert(0, book_entry)
    now_iso = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=5, minutes=30)).isoformat(timespec="seconds")

    BOOKS_FILE.write_text(
        json.dumps({"generatedAt": now_iso, "books": books}, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    TODAY_FILE.write_text(
        json.dumps({"generatedAt": now_iso, "bookId": book_entry["id"]}, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    generate_rss_feed(books)

    prune_old_audio(keep_days=45)
    print(f"Published edition {book_entry['id']} successfully.")
    return 0


def generate_rss_feed(books: list[dict[str, Any]]) -> None:
    """Generate a static podcast RSS feed (feed.xml) for Spotify / Apple Podcasts."""
    import xml.sax.saxutils as sax

    site_url = os.environ.get("SITE_URL", "https://vk-summery.vercel.app").rstrip("/")
    items_xml: list[str] = []
    for b in books[:1]:
        title = sax.escape(f"{b.get('title', 'Book Review')} — {b.get('author', 'Unknown')}")
        desc = sax.escape(b.get("hook") or b.get("coreThesis") or "")
        guid = sax.escape(b.get("id", ""))
        date_str = b.get("date", "2026-01-01")
        try:
            pub_dt = dt.datetime.strptime(date_str, "%Y-%m-%d").replace(
                hour=5, minute=0, tzinfo=dt.timezone(dt.timedelta(hours=5, minutes=30))
            )
            pub_rfc = pub_dt.strftime("%a, %d %b %Y %H:%M:%S %z")
        except ValueError:
            pub_rfc = ""
        audio_url = b.get("audioUrl")
        enclosure = (
            f'      <enclosure url="{sax.escape(site_url + "/" + audio_url)}" type="audio/mpeg" length="0" />\n'
            if audio_url
            else ""
        )
        items_xml.append(
            "    <item>\n"
            f"      <title>{title}</title>\n"
            f"      <description>{desc}</description>\n"
            f"      <link>{site_url}/#{guid}</link>\n"
            f"      <guid isPermaLink=\"false\">{guid}</guid>\n"
            + (f"      <pubDate>{pub_rfc}</pubDate>\n" if pub_rfc else "")
            + enclosure
            + "    </item>"
        )

    rss = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<?xml-stylesheet type="text/xsl" href="/feed-style.xsl"?>\n'
        '<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">\n'
        "  <channel>\n"
        "    <title>VK Summary</title>\n"
        f"    <link>{site_url}</link>\n"
        "    <description>Daily 5-minute book reviews &amp; key takeaways, reviewed &amp; narrated by VK.</description>\n"
        "    <language>en-us</language>\n"
        "    <itunes:author>VK</itunes:author>\n"
        + "\n".join(items_xml)
        + "\n  </channel>\n"
        "</rss>\n"
    )
    (ROOT / "feed.xml").write_text(rss, encoding="utf-8")


if __name__ == "__main__":
    raise SystemExit(main())
