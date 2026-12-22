"""Generate crisp local PWA icons and fallback editorial book cover artwork using Pillow."""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT / "assets" / "icons"
COVERS_DIR = ROOT / "assets" / "covers"


def ensure_dirs() -> None:
    ICONS_DIR.mkdir(parents=True, exist_ok=True)
    COVERS_DIR.mkdir(parents=True, exist_ok=True)


def draw_app_icon(size: int, output_path: Path) -> None:
    img = Image.new("RGB", (size, size), "#0D0D0B")
    draw = ImageDraw.Draw(img)

    # Subtle rounded border frame
    pad = int(size * 0.08)
    draw.rounded_rectangle(
        [pad, pad, size - pad, size - pad],
        radius=int(size * 0.22),
        fill="#151411",
        outline="#27251E",
        width=max(2, size // 96),
    )

    # Acoustic / page-turn concentric arcs in warm yellow-gold
    cx, cy = size // 2, size // 2
    for idx, radius_ratio in enumerate([0.31, 0.22, 0.13]):
        r = int(size * radius_ratio)
        stroke = max(3, int(size * (0.045 - idx * 0.008)))
        color = "#E0B038" if idx == 0 else ("#F2C94C" if idx == 1 else "#F7F5EE")
        draw.arc(
            [cx - r, cy - r, cx + r, cy + r],
            start=210,
            end=30,
            fill=color,
            width=stroke,
        )

    # Center bookmark spine dot
    dot_r = max(4, int(size * 0.045))
    draw.ellipse([cx - dot_r, cy - dot_r, cx + dot_r, cy + dot_r], fill="#E0B038")

    img.save(output_path, format="PNG", optimize=True)


def _load_font(size: int, serif: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = (
        ["georgia.ttf", "times.ttf", "DejaVuSerif.ttf"]
        if serif
        else ["segoeui.ttf", "arial.ttf", "DejaVuSans.ttf"]
    )
    for name in candidates:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def _wrap_text(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.ImageFont, max_width: int) -> list[str]:
    words = text.split()
    lines: list[str] = []
    current = ""
    for word in words:
        candidate = f"{current} {word}".strip()
        bbox = draw.textbbox((0, 0), candidate, font=font)
        if bbox[2] - bbox[0] <= max_width or not current:
            current = candidate
        else:
            lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def draw_book_cover(
    slug: str,
    title: str,
    author: str,
    category: str,
    bg_hex: str,
    accent_hex: str,
) -> Path:
    width, height = 600, 860
    img = Image.new("RGB", (width, height), bg_hex)
    draw = ImageDraw.Draw(img)

    # Spine shadow & editorial frame
    draw.rectangle([0, 0, 28, height], fill="#090B0F")
    draw.line([(28, 0), (28, height)], fill=accent_hex, width=3)
    draw.rectangle([48, 44, width - 44, height - 44], outline=accent_hex, width=2)

    # Subtle geometric motif in center
    cx, cy = width // 2 + 12, int(height * 0.54)
    for r, w in [(155, 2), (110, 2), (65, 3)]:
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], outline=accent_hex, width=w)
    draw.line([(76, cy), (width - 72, cy)], fill=accent_hex, width=1)

    cat_font = _load_font(22, serif=False)
    title_font = _load_font(54, serif=True)
    author_font = _load_font(28, serif=False)

    draw.text((76, 86), category.upper(), fill=accent_hex, font=cat_font)

    y = 148
    for line in _wrap_text(draw, title, title_font, width - 150)[:4]:
        draw.text((76, y), line, fill="#F4F0E8", font=title_font)
        y += 66

    draw.text((76, height - 118), "BY " + author.upper(), fill="#D4CFC4", font=author_font)
    draw.text((76, height - 80), "VK SUMMERY AUDIO EDITION", fill=accent_hex, font=_load_font(18))

    out = COVERS_DIR / f"{slug}.png"
    img.save(out, format="PNG", optimize=True)
    return out


if __name__ == "__main__":
    ensure_dirs()
    draw_app_icon(192, ICONS_DIR / "icon-192.png")
    draw_app_icon(512, ICONS_DIR / "icon-512.png")
    draw_book_cover(
        "meditations-marcus-aurelius",
        "Meditations",
        "Marcus Aurelius",
        "Philosophy & Stoicism",
        "#151411",
        "#E0B038",
    )
    draw_book_cover(
        "psychology-of-money-morgan-housel",
        "The Psychology of Money",
        "Morgan Housel",
        "Psychology & Mindset",
        "#141310",
        "#E0B038",
    )
    draw_book_cover(
        "four-thousand-weeks-oliver-burkeman",
        "Four Thousand Weeks",
        "Oliver Burkeman",
        "Philosophy & Time",
        "#171511",
        "#E0B038",
    )
    print("Generated icons and starter book covers.")
