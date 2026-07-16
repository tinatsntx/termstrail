from __future__ import annotations

import hashlib
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from reportlab import __file__ as reportlab_file
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import letter
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas


ROOT = Path(__file__).resolve().parents[1]
FIXTURE_DIR = ROOT / "evals" / "live" / "fixtures"
DEFINITIONS_PATH = FIXTURE_DIR / "qualification-fixtures.json"
REPORTLAB_FONT_DIR = Path(reportlab_file).resolve().parent / "fonts"
REGULAR_FONT_PATH = REPORTLAB_FONT_DIR / "Vera.ttf"
BOLD_FONT_PATH = REPORTLAB_FONT_DIR / "VeraBd.ttf"

# The byte-level fixture hashes are reproducible with the exact package versions
# recorded in requirements-live-fixtures.txt. Keep those pins in sync whenever
# the generator or committed binary fixtures are deliberately regenerated.


def load_definitions() -> dict:
    return json.loads(DEFINITIONS_PATH.read_text(encoding="utf-8"))


def fixture_by_id(definitions: dict, fixture_id: str) -> dict:
    return next(
        fixture
        for fixture in definitions["fixtures"]
        if fixture["id"] == fixture_id
    )


def wrap_pillow_text(
    drawing: ImageDraw.ImageDraw,
    text: str,
    font: ImageFont.FreeTypeFont,
    maximum_width: int,
) -> list[str]:
    words = text.split()
    lines: list[str] = []
    current = ""
    for word in words:
        candidate = word if not current else f"{current} {word}"
        if drawing.textlength(candidate, font=font) <= maximum_width:
            current = candidate
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines or [""]


def draw_card(lines: list[str], destination: Path, accent: str) -> None:
    width, height = 1200, 760
    image = Image.new("RGB", (width, height), "#F6F1E7")
    drawing = ImageDraw.Draw(image)
    regular = ImageFont.truetype(str(REGULAR_FONT_PATH), 34)
    small = ImageFont.truetype(str(REGULAR_FONT_PATH), 28)
    bold = ImageFont.truetype(str(BOLD_FONT_PATH), 44)
    banner = ImageFont.truetype(str(BOLD_FONT_PATH), 27)

    drawing.rounded_rectangle(
        (36, 36, width - 36, height - 36),
        radius=30,
        fill="#FFFFFF",
        outline="#19324A",
        width=5,
    )
    drawing.rounded_rectangle(
        (36, 36, width - 36, 128),
        radius=30,
        fill=accent,
    )
    drawing.rectangle((36, 92, width - 36, 128), fill=accent)
    drawing.text((74, 66), lines[0], font=banner, fill="#FFFFFF")

    y = 168
    for index, line in enumerate(lines[1:]):
        font = bold if index < 2 else regular
        if len(line) > 72:
            font = small
        wrapped = wrap_pillow_text(drawing, line, font, width - 150)
        for wrapped_line in wrapped:
            drawing.text((76, y), wrapped_line, font=font, fill="#17222D")
            y += font.size + 18
        y += 8

    image.save(
        destination,
        format="JPEG",
        quality=91,
        optimize=False,
        progressive=False,
        subsampling=0,
    )


def wrap_pdf_text(text: str, font_name: str, font_size: float, width: float) -> list[str]:
    words = text.split()
    lines: list[str] = []
    current = ""
    for word in words:
        candidate = word if not current else f"{current} {word}"
        if pdfmetrics.stringWidth(candidate, font_name, font_size) <= width:
            current = candidate
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines or [""]


def draw_text_page(
    document: canvas.Canvas,
    lines: list[str],
    page_number: int,
) -> None:
    width, height = letter
    margin = 54
    document.setFillColor(HexColor("#F6F1E7"))
    document.rect(0, 0, width, height, fill=1, stroke=0)
    document.setFillColor(HexColor("#19324A"))
    document.roundRect(
        margin,
        height - 124,
        width - (margin * 2),
        70,
        14,
        fill=1,
        stroke=0,
    )
    document.setFillColor(white)
    document.setFont("TermsTrail-Bold", 12)
    document.drawString(margin + 20, height - 82, lines[0])

    y = height - 164
    for index, line in enumerate(lines[1:]):
        font_name = "TermsTrail-Bold" if index < 2 else "TermsTrail-Regular"
        font_size = 16 if index < 2 else 12
        if ": $" in line or "total: $" in line:
            document.setFillColor(HexColor("#EAF1F4"))
            document.roundRect(
                margin,
                y - 13,
                width - (margin * 2),
                30,
                5,
                fill=1,
                stroke=0,
            )
        document.setFillColor(HexColor("#17222D"))
        for wrapped_line in wrap_pdf_text(
            line, font_name, font_size, width - (margin * 2) - 28
        ):
            document.setFont(font_name, font_size)
            document.drawString(margin + 14, y, wrapped_line)
            y -= font_size + 8
        y -= 10

    document.setFillColor(HexColor("#52616D"))
    document.setFont("TermsTrail-Regular", 9)
    document.drawRightString(width - margin, 30, f"Synthetic fixture | Page {page_number}")


def draw_image_page(
    document: canvas.Canvas,
    image_path: Path,
    page_number: int,
) -> None:
    width, height = letter
    document.setFillColor(HexColor("#F6F1E7"))
    document.rect(0, 0, width, height, fill=1, stroke=0)
    image = Image.open(image_path)
    image_width, image_height = image.size
    maximum_width, maximum_height = width - 72, height - 110
    scale = min(maximum_width / image_width, maximum_height / image_height)
    drawn_width = image_width * scale
    drawn_height = image_height * scale
    x = (width - drawn_width) / 2
    y = (height - drawn_height) / 2 + 12
    document.drawImage(
        ImageReader(image),
        x,
        y,
        width=drawn_width,
        height=drawn_height,
        preserveAspectRatio=True,
        mask="auto",
    )
    document.setFillColor(HexColor("#52616D"))
    document.setFont("TermsTrail-Regular", 9)
    document.drawRightString(width - 36, 30, f"Synthetic fixture | Page {page_number}")


def create_pdf(destination: Path, pages: list[dict]) -> None:
    document = canvas.Canvas(
        str(destination),
        pagesize=letter,
        pageCompression=1,
        invariant=1,
    )
    document.setTitle(destination.stem)
    document.setAuthor("TermsTrail synthetic qualification fixture")
    document.setCreator("TermsTrail fixture generator")
    for page_number, page in enumerate(pages, start=1):
        if page["kind"] == "image":
            draw_image_page(document, page["path"], page_number)
        else:
            draw_text_page(document, page["lines"], page_number)
        document.showPage()
    document.save()


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    digest.update(path.read_bytes())
    return digest.hexdigest()


def main() -> None:
    FIXTURE_DIR.mkdir(parents=True, exist_ok=True)
    pdfmetrics.registerFont(TTFont("TermsTrail-Regular", str(REGULAR_FONT_PATH)))
    pdfmetrics.registerFont(TTFont("TermsTrail-Bold", str(BOLD_FONT_PATH)))

    definitions = load_definitions()
    hero = fixture_by_id(definitions, "hero-composite")
    conditional = fixture_by_id(definitions, "conditional-incentive-image")
    complete = fixture_by_id(definitions, "complete-worksheet")

    hero_ad_path = FIXTURE_DIR / "termstrail-live-hero-ad.jpg"
    conditional_path = FIXTURE_DIR / conditional["assetFile"]
    draw_card(hero["source"]["contentPages"][0], hero_ad_path, "#19324A")
    draw_card(conditional["source"]["contentLines"], conditional_path, "#8B3E2F")

    hero_pdf_path = FIXTURE_DIR / hero["assetFile"]
    create_pdf(
        hero_pdf_path,
        [
            {"kind": "image", "path": hero_ad_path},
            {"kind": "text", "lines": hero["source"]["contentPages"][1]},
            {"kind": "text", "lines": hero["source"]["contentPages"][2]},
        ],
    )

    complete_pdf_path = FIXTURE_DIR / complete["assetFile"]
    create_pdf(
        complete_pdf_path,
        [
            {
                "kind": "text",
                "lines": complete["source"]["contentPages"][0],
            }
        ],
    )

    generated = [
        hero_ad_path,
        hero_pdf_path,
        complete_pdf_path,
        conditional_path,
    ]
    for path in generated:
        print(f"{path.relative_to(ROOT)} | {path.stat().st_size} bytes | {sha256(path)}")


if __name__ == "__main__":
    main()
