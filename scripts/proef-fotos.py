"""Takes the example photos out of the handbook, for the trial (scripts/proef.mjs). Each damage pattern has two to
four photos on the page next to its text, so the right answer is known. The photos stay local (proef/ is not in the
repository): the handbook is from STOWA, the photos from Rijkswaterstaat and Waterschap Rivierenland.

Usage:  python scripts/proef-fotos.py "STOWA 2018-20.pdf"
"""

import importlib.util
import json
import sys
from pathlib import Path

import fitz  # PyMuPDF

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("kennis_uit_pdf", HERE / "kennis-uit-pdf.py")
kennis = importlib.util.module_from_spec(spec)
spec.loader.exec_module(kennis)


def main() -> None:
    doc = fitz.open(sys.argv[1] if len(sys.argv) > 1 else "STOWA 2018-20.pdf")
    target = HERE.parent / "proef" / "fotos"
    target.mkdir(parents=True, exist_ok=True)
    index = []
    for page, _category, title in kennis.OBSERVATIONS:
        seen = set()
        # The photos are on the page of the text and on the page next to it.
        for number in (page, page + 1):
            for info in doc[number - 1].get_image_info(xrefs=True):
                xref = info["xref"]
                if not xref or xref in seen or min(info["width"], info["height"]) < 150:
                    continue
                seen.add(xref)
                pixmap = fitz.Pixmap(doc, xref)
                if pixmap.n - pixmap.alpha >= 4:
                    pixmap = fitz.Pixmap(fitz.csRGB, pixmap)
                name = f"p{page:02d}-{len(seen)}.jpg"
                pixmap.save(target / name)
                index.append({"bestand": name, "schadebeeld": title, "pagina": page, "breedte": pixmap.width, "hoogte": pixmap.height})
    (target / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"{target}: {len(index)} foto's van {len(kennis.OBSERVATIONS)} schadebeelden")


if __name__ == "__main__":
    main()
