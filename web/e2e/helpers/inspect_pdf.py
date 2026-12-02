import json
import os
import re
import sys

import pdfplumber
from pypdf import PdfReader


def normalize_text(text: str) -> str:
    if not text:
        return ""
    return (
        text.replace("\u00a0", " ")
        .replace("\u202f", " ")
        .replace("\r\n", "\n")
    )


def classify_rgb(color):
    if not isinstance(color, (list, tuple)) or len(color) != 3:
        return None
    r, g, b = [float(x) for x in color]
    # Exclure blanc, noir et gris/ardoise neutres (ex. #f8fafc, #e2e8f0)
    if max(r, g, b) - min(r, g, b) < 0.06:
        return None
    # Exclure bleu foncé d'en-tête NOCIBE (#0F3D6E -> 0.059, 0.239, 0.431)
    if r < 0.14 and g < 0.30 and 0.32 < b < 0.52:
        return None
    # Couleurs saturées
    if r > 0.65 and g < 0.35 and b < 0.35:
        return "red"
    if r > 0.72 and g > 0.58 and b < 0.38:
        return "yellow"
    if b > 0.55 and r < 0.35:
        return "blue"
    if g > 0.45 and r < 0.55:
        return "green"
    # Couleurs pastel Gantt (ex. Tailwind #fee2e2, #fef3c7, #dbeafe, #dcfce7)
    if r > 0.85 and g < 0.92 and b < 0.92 and (r - g) > 0.06 and (r - b) > 0.06:
        return "red"
    if r > 0.88 and g > 0.80 and b < 0.85 and (r - b) > 0.08:
        return "yellow"
    if b > 0.85 and (b - r) > 0.08 and b >= g:
        return "blue"
    if g > 0.85 and (g - r) > 0.06 and g >= b:
        return "green"
    return "other"


def is_suspicious_raw_gamme_line(line: str) -> bool:
    if re.search(r"\b81\s*k\b", line, re.IGNORECASE):
        return True

    raw_hours_re = re.compile(r"\b\d{1,3}[\s\u00a0\u202f]?\d{3}\s*h\b", re.IGNORECASE)
    raw_k_re = re.compile(r"\b\d+\s*k\b", re.IGNORECASE)
    gamme_context_re = re.compile(r"\b(?:Gamme|Maint(?:enance)?)\b", re.IGNORECASE)
    valid_gamme_re = re.compile(
        r"(?:Entretien|R[eé]vision|Remplacement|Contr[oô]le|Nettoyage|Vidange)",
        re.IGNORECASE,
    )
    counter_clause_re = re.compile(
        r"(?:Cumul|Compteur(?:\s*cible)?|Total|Heures\s+actuelles)\s*:?\s*\d[\d\s\u00a0\u202f.,]*h?",
        re.IGNORECASE,
    )
    explicit_counter_label_re = re.compile(
        r"\b(?:Cumul|Compteur|Total|Heures\s+actuelles|cible)\b",
        re.IGNORECASE,
    )
    eq_sep_raw_counter_re = re.compile(
        r"\b(?:GTG|SDMO|HFO|LO|TURBO(?:\s+GTG)?|COMP|CENT)(?:\s+[A-Z0-9]+){0,2}\s*[:|]\s*"
        r"(?!(?:Cumul|Compteur|Total|Heures\s+actuelles|cible)\b)"
        r"(?:Gamme\s*[:\-]?\s*)?"
        r"(?:\d{1,3}[\s\u00a0\u202f]\d{3}\s*h|\d+\s*k)\b",
        re.IGNORECASE,
    )

    line_has_gamme_context = bool(gamme_context_re.search(line))
    if eq_sep_raw_counter_re.search(line) and not valid_gamme_re.search(line):
        return True

    segments = [seg.strip() for seg in re.split(r"\s*\|\s*", line) if seg.strip()]
    for seg in segments:
        if raw_k_re.search(seg) and not re.search(
            r"(?:Entretien|R[eé]vision|Remplacement)", seg, re.IGNORECASE
        ):
            return True
        without_counter = counter_clause_re.sub("", seg)
        has_raw_in_seg = bool(raw_hours_re.search(without_counter) or raw_k_re.search(without_counter))
        if (
            (gamme_context_re.search(without_counter) or line_has_gamme_context)
            and has_raw_in_seg
            and not valid_gamme_re.search(without_counter)
            and not explicit_counter_label_re.search(without_counter)
        ):
            return True
    return False


def build_error_payload(pdf_path: str, size_bytes: int, header_valid: bool, error: str) -> dict:
    return {
        "filePath": pdf_path,
        "sizeBytes": size_bytes,
        "headerValid": header_valid,
        "pageCount": 0,
        "pagesText": [],
        "fullText": "",
        "coloredRectCount": 0,
        "colorCounts": {"red": 0, "yellow": 0, "blue": 0, "green": 0, "other": 0},
        "distinctNonNeutralColors": [],
        "coloredRectSample": [],
        "checks": {
            "hasNocibeHeader": False,
            "hasFamilyAvailability": False,
            "hasGammeKeywords": False,
            "hasCumulOrCounterLabel": False,
            "hasOrdersOrDa": False,
            "hasSignatories": False,
            "hasDiffusion": False,
            "suspiciousRawGammeLines": [],
            "forbiddenCrossGroupKpi": False,
        },
        "error": error,
    }


def inspect_pdf(pdf_path: str) -> dict:
    if not os.path.exists(pdf_path):
        return build_error_payload(pdf_path, 0, False, f"PDF introuvable: {pdf_path}")

    size_bytes = os.path.getsize(pdf_path)
    with open(pdf_path, "rb") as f:
        header_valid = f.read(5) == b"%PDF-"

    if size_bytes == 0:
        return build_error_payload(pdf_path, 0, False, "EmptyFileError: fichier PDF vide (0 octet)")
    if not header_valid:
        return build_error_payload(pdf_path, size_bytes, False, "InvalidHeader: en-tête %PDF- absent")

    try:
        reader = PdfReader(pdf_path)
        pypdf_page_count = len(reader.pages)

        pages_text = []
        colored_gantt_rects = []
        color_counts = {"red": 0, "yellow": 0, "blue": 0, "green": 0, "other": 0}

        with pdfplumber.open(pdf_path) as pdf:
            for idx, page in enumerate(pdf.pages):
                txt = normalize_text(page.extract_text() or "")
                pages_text.append(txt)

                for rect in page.rects:
                    w = float(rect.get("width", 0) or 0)
                    h = float(rect.get("height", 0) or 0)
                    if w < 6 or h < 4:
                        continue
                    fill = rect.get("non_stroking_color")
                    cls = classify_rgb(fill)
                    if cls:
                        color_counts[cls] = color_counts.get(cls, 0) + 1
                        if len(colored_gantt_rects) < 250:
                            colored_gantt_rects.append(
                                {
                                    "page": idx + 1,
                                    "class": cls,
                                    "rgb": [round(float(c), 3) for c in fill],
                                    "width": round(w, 2),
                                    "height": round(h, 2),
                                }
                            )
    except Exception as exc:
        return build_error_payload(
            pdf_path,
            size_bytes,
            False,
            f"{type(exc).__name__}: {exc}",
        )

    full_text = "\n".join(pages_text)
    lines = [ln.strip() for ln in full_text.splitlines() if ln.strip()]

    suspicious_raw_gamme = [ln for ln in lines if is_suspicious_raw_gamme_line(ln)]

    forbidden_cross_group_kpi = bool(
        re.search(
            r"(Total\s+Heures\s+Actuelles|Cumul\s+GTG\s*\+\s*SDMO|534\s*007\s*h)",
            full_text,
            re.IGNORECASE,
        )
    )

    distinct_non_neutral_colors = [
        k for k, v in color_counts.items() if v > 0 and k != "other"
    ]
    if not distinct_non_neutral_colors and color_counts["other"] > 0:
        distinct_non_neutral_colors = ["other"]

    result = {
        "filePath": pdf_path,
        "sizeBytes": size_bytes,
        "headerValid": header_valid,
        "pageCount": pypdf_page_count,
        "pagesText": pages_text,
        "fullText": full_text,
        "coloredRectCount": sum(color_counts.values()),
        "colorCounts": color_counts,
        "distinctNonNeutralColors": distinct_non_neutral_colors,
        "coloredRectSample": colored_gantt_rects[:20],
        "checks": {
            "hasNocibeHeader": bool(re.search(r"NOCIBE", full_text, re.IGNORECASE)),
            "hasFamilyAvailability": bool(
                re.search(r"\b\d+\s*/\s*\d+\b", full_text)
            ),
            "hasGammeKeywords": bool(
                re.search(
                    r"(Entretien\s+\d|R[eé]vision\s+\d|Remplacement\s+cartouche)",
                    full_text,
                    re.IGNORECASE,
                )
            ),
            "hasCumulOrCounterLabel": bool(
                re.search(r"(Cumul|Compteur)", full_text, re.IGNORECASE)
            ),
            "hasOrdersOrDa": bool(
                re.search(r"\b(DA|LC)\s*\d+", full_text, re.IGNORECASE)
            ),
            "hasSignatories": bool(
                re.search(r"(FAKEYE|BOSSA|SEYIKPE|MAGNON|AGOSSADOU|Signataire)", full_text, re.IGNORECASE)
            ),
            "hasDiffusion": bool(
                re.search(r"(DGA|PRODUCTION|MECANIQUE|Diffusion)", full_text, re.IGNORECASE)
            ),
            "suspiciousRawGammeLines": suspicious_raw_gamme,
            "forbiddenCrossGroupKpi": forbidden_cross_group_kpi,
        },
    }
    return result


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(json.dumps({"headerValid": False, "error": "Usage: inspect_pdf.py <pdf_path>"}))
        sys.exit(2)
    payload = inspect_pdf(sys.argv[1])
    print(json.dumps(payload, ensure_ascii=False))
    if payload.get("error"):
        sys.exit(1)
