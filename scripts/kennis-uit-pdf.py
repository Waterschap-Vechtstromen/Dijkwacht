"""Builds kennis/handboek.md from the STOWA handbook (STOWA 2018-20.pdf, kept local, not in the repository).

Usage:  python scripts/kennis-uit-pdf.py "STOWA 2018-20.pdf"
Needs PyMuPDF (pip install pymupdf). The result is checked by hand against the PDF before it is committed.
"""

import re
import sys
from pathlib import Path

import fitz  # PyMuPDF

# (first page, category, title, observation form the handbook points to) - from the contents on p. 4-5.
OBSERVATIONS = [
    (12, "Beschadigingen", "Beschadiging grasbekleding"),
    (14, "Beschadigingen", "Beschadiging harde bekleding"),
    (16, "Beschadigingen", "Erosie"),
    (18, "Beschadigingen", "Omgevallen boom"),
    (20, "Beschadigingen", "Verdroogde of verbrande grasmat"),
    (22, "Beschadigingen", "Beschadiging door mensen (werkzaamheden)"),
    (24, "Beschadigingen", "Beschadiging door dieren"),
    (26, "Kunstwerken", "Lekkage of uittredend water rondom kunstwerk"),
    (28, "Kunstwerken", "Vervorming grond rondom kunstwerk"),
    (30, "Kunstwerken", "Schade aan kunstwerk"),
    (32, "Kunstwerken", "Verzakking van kunstwerk"),
    (34, "Drijvende objecten", "Drijfvuil"),
    (36, "Drijvende objecten", "IJsgang en kruiend ijs"),
    (38, "Drijvende objecten", "Aanvaring"),
    (40, "Overloop en overslag", "Overloop"),
    (42, "Overloop en overslag", "Overslag"),
    (44, "Scheuren", "Langsscheuren"),
    (46, "Scheuren", "Dwarsscheuren"),
    (48, "Scheuren", "Craquelé (droogtescheuren)"),
    (50, "Vervormingen", "Opbarsten deklaag of opbolling"),
    (52, "Vervormingen", "Verzakking"),
    (54, "Vervormingen", "Afschuiving binnentalud"),
    (56, "Vervormingen", "Afschuiving buitentalud"),
    (58, "Vervormingen", "Horizontale verplaatsing"),
    (60, "Vervormingen", "Verweking"),
    (62, "Uittredend water", "Kwel"),
    (64, "Uittredend water", "Wel en zandmeevoerende wel"),
]

MEASURES = [
    (68, "Belasting beperken", "Waterstand verhogende maatregel"),
    (70, "Belasting beperken", "Scheepvaartmaatregel"),
    (72, "Belasting beperken", "Verkeersmaatregel"),
    (74, "Belasting beperken", "Afdichting buitentalud"),
    (76, "Belasting beperken", "Opkisten"),
    (78, "Belasting beperken", "Kwelkade"),
    (80, "Stabiliteit verhogen", "Herstelde afschuiving"),
    (82, "Stabiliteit verhogen", "Steunberm"),
    (84, "Erosie remmen", "Zandzakken (erosie remmen)"),
    (86, "Erosie remmen", "Taludafdekking"),
    (88, "Waterkering verhogen", "Zandzakken, big-bags of strobalen (kruin verhogen)"),
    (90, "Waterkering verhogen", "Zandophoging"),
    (92, "Waterkering verhogen", "Kunstmatige ophoging"),
    (94, "Waterkering verhogen", "Noodkering"),
    (96, "Monitoring", "Monitoring"),
]

LABELS = [
    (re.compile(r"^Wat zie ik", re.I), "Wat zie ik"),
    (re.compile(r"^Wat (is|zijn) oorzaak", re.I), "Oorzaak en gevolg"),
    (re.compile(r"^Wat (registreer ik|moet ik registreren)", re.I), "Registreren"),
    (re.compile(r"^Bijzonderheden", re.I), "Bijzonderheden"),
]


def clean_lines(text: str) -> list[str]:
    """Drops page numbers, photo numbers, running heads and the '!' marker; joins words broken by a soft hyphen."""
    text = text.replace("­\n", "").replace("­", "")
    lines = []
    for raw in text.splitlines():
        line = raw.replace("\t", " ").strip()
        if not line or line == "!" or line.isdigit() or " > " in line:
            continue
        lines.append(line)
    return lines


def tidy(paragraph: str) -> str:
    """One paragraph: no photo numbers ('door vee 1 ,'), single spaces, no space before punctuation."""
    paragraph = re.sub(r"\s+[1-4]\s*\|", "", paragraph)  # 'verdwenen 2 |.'
    paragraph = re.sub(r"\s+[1-4]\s*(?=[,.;)])", "", paragraph)
    paragraph = re.sub(r"\s+[1-4]\s{2,}", " ", paragraph)
    paragraph = re.sub(r"\s+", " ", paragraph)
    paragraph = re.sub(r"\s+([,.;:])", r"\1", paragraph)
    return paragraph.strip()


def section(doc, page: int) -> dict[str, str]:
    """The four parts of one description; it runs over a text page and the photo page next to it."""
    lines = clean_lines(doc[page - 1].get_text()) + clean_lines(doc[page].get_text())
    parts: dict[str, list[str]] = {}
    current = None
    for line in lines:
        for pattern, name in LABELS:
            if pattern.match(line):
                current = name
                rest = re.sub(r"^[^?:]*[?:]?", "", line, count=1).strip() if name != "Bijzonderheden" else line[len("Bijzonderheden"):].lstrip(": ").strip()
                parts.setdefault(current, [])
                if rest:
                    parts[current].append(rest)
                break
        else:
            if current:  # lines before 'Wat zie ik?' are the title
                parts[current].append(line)
    return {name: tidy(" ".join(body)) for name, body in parts.items()}


def render(doc, items, heading: str, intro: str) -> list[str]:
    out = [f"## {heading}", "", intro, ""]
    for page, category, title in items:
        parts = section(doc, page)
        if "Wat zie ik" not in parts:
            raise SystemExit(f"p. {page} ({title}): 'Wat zie ik?' niet gevonden; controleer de paginanummers")
        out.append(f"### {title}")
        out.append(f"- Categorie: {category}. Handboek p. {page}-{page + 1}.")
        for _, name in LABELS:
            if parts.get(name):
                out.append(f"- **{name}:** {parts[name]}")
        out.append("")
    return out


def main() -> None:
    pdf = Path(sys.argv[1] if len(sys.argv) > 1 else "STOWA 2018-20.pdf")
    doc = fitz.open(pdf)
    out = [
        "# Handboek dijkbewaking - Waarnemen 2018 (STOWA 2018-20)",
        "",
        "Tekst uit het handboek van STOWA en de waterschappen, per schadebeeld. Automatisch uit de PDF gehaald met",
        "`scripts/kennis-uit-pdf.py` en daarna nagekeken. De foto's uit het handboek staan hier niet in.",
        "Bron: https://www.stowa.nl/publicaties/handboek-dijkbewaking-waarnemen-2018",
        "",
    ]
    out += render(
        doc, OBSERVATIONS, "Waarnemingen (schadebeelden)",
        "De 27 schadebeelden die een dijkwacht kan waarnemen, in de indeling van het handboek.",
    )
    out += render(
        doc, MEASURES, "Noodmaatregelen en monitoring",
        "Het handboek beschrijft hier wat een dijkwacht ziet als een noodmaatregel die er al ligt niet meer werkt. "
        "Het zegt niet welke maatregel bij welk schadebeeld hoort; dat staat in de volgende sectie, uit de Wiki Noodmaatregelen.",
    )
    target = Path(__file__).resolve().parent.parent / "kennis" / "handboek.md"
    target.write_text("\n".join(out).rstrip() + "\n", encoding="utf-8")
    print(f"{target}: {len(OBSERVATIONS)} schadebeelden, {len(MEASURES)} noodmaatregelen, {target.stat().st_size} bytes")


if __name__ == "__main__":
    main()
