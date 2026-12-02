#!/usr/bin/env python3
"""Fill MYLINK proforma + Honic technical proposal (TZS, RFQ quantities)."""
from __future__ import annotations

import re
import shutil
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
NS = {"w": W}

CLIENT = {
    "name": "MYLINK COMPANY LIMITED",
    "location": "Namtumbo, Tanzania",
    "contact": "0653886699",
    "email": "mylinkcompanyltd@gmail.com",
    "tin": "105-158-750",
    "rfq": "MYLINK/RFQ/2026/001",
}

HONIC = {
    "name": "Honic Company Limited",
    "tagline": "Innovations and Research",
    "address": "42 Bibi Titi Mohamed Road, DIT CEITT Building, 3rd Floor",
    "city": "P.O. Box 2958, Dar es Salaam, Tanzania",
    "phone": "+255 786 957 939",
    "email": "support@honiccompany.com",
    "web": "www.honiccompanystore.com",
    "signatory": "Abdulaziz Gift Halekwa",
    "title": "Technical Procurement & Engineering",
}

RATE_USD_TZS = 2700

# MYLINK RFQ quantities + DDP Dar unit prices (TZS) from proforma
LINES = [
    {
        "no": "1",
        "proforma_desc": (
            "ABM Cranes 5T Hydraulic Mobile Floor Crane (Model ABM-MH-6264 – Custom: folding "
            "support legs, hydraulic overload relief valve, swivel safety-hook, factory 125% proof-load certificate)"
        ),
        "tech_desc": (
            "ABM Cranes 5T Hydraulic Mobile Floor Crane (Model ABM-MH-6264 – Custom-built with "
            "Folding Support Legs, Overload Relief Valve & Proof-Load Test Certificate)"
        ),
        "qty": 1,
        "unit": 11_435_272,
    },
    {
        "no": "2",
        "proforma_desc": (
            "Free-standing welding curtain booth 3.0 m × 1.8 m – powder-coated tubular steel frame "
            "(mobile castors) + EN 25980 & UL 94VTM dark green vinyl curtain"
        ),
        "tech_desc": (
            "Free-Standing Welding Curtain Booth (3.0 m × 1.8 m) (Upgraded Powder-Coated Tubular "
            "Steel Frame + EN 25980 & UL 94VTM Dark Green Vinyl Curtain)"
        ),
        "qty": 2,
        "unit": 2_890_040,
    },
    {
        "no": "3",
        "proforma_desc": "ENERPAC RR5020 double-acting hydraulic cylinder (50 t, 511 mm stroke, 700 bar, CR400 couplers)",
        "tech_desc": (
            "ENERPAC RR5020 Double-Acting Hydraulic Cylinder (50-Ton Capacity, 511 mm Stroke, 700 Bar, CR400 Couplers)"
        ),
        "qty": 2,
        "unit": 45_575_676,
    },
    {
        "no": "4",
        "proforma_desc": (
            "ENERPAC SCR256H set – RC256 25 t cylinder (158 mm stroke), P392 two-speed hand pump, hose, gauge, couplers"
        ),
        "tech_desc": (
            "ENERPAC SCR256H Hydraulic Cylinder & Hand Pump Set (25-Ton RC256 Cylinder, 158 mm Stroke, "
            "P392 2-Speed Pump, Hose & Gauge)"
        ),
        "qty": 1,
        "unit": 13_415_544,
    },
    {
        "no": "5",
        "proforma_desc": "ENERPAC RSM200 low-height hydraulic cylinder (20 t, 51 mm collapsed height, 11 mm stroke, 700 bar)",
        "tech_desc": (
            "ENERPAC RSM200 Low-Height Hydraulic Cylinder (20-Ton Capacity, 51 mm Collapsed Height, 11 mm Stroke, 700 Bar)"
        ),
        "qty": 2,
        "unit": 6_211_236,
    },
]


def money_tzs(n: int) -> str:
    return f"TZS {n:,}"


def money_usd(tzs: int) -> str:
    return f"${tzs / RATE_USD_TZS:,.2f}"


def grand_total() -> int:
    return sum(l["qty"] * l["unit"] for l in LINES)


def total_qty() -> int:
    return sum(l["qty"] for l in LINES)


def cell_text(tc: ET.Element) -> str:
    parts: list[str] = []
    for t in tc.iter(f"{{{W}}}t"):
        if t.text:
            parts.append(t.text)
        if t.tail:
            parts.append(t.tail)
    return "".join(parts)


def set_cell_text(tc: ET.Element, text: str) -> None:
    for p in list(tc.findall("w:p", NS)):
        tc.remove(p)
    p = ET.SubElement(tc, f"{{{W}}}p")
    r = ET.SubElement(p, f"{{{W}}}r")
    t = ET.SubElement(r, f"{{{W}}}t")
    t.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
    t.text = text


def replace_in_all_t_nodes(root: ET.Element, mapping: list[tuple[str, str]]) -> None:
    for t in root.iter(f"{{{W}}}t"):
        if t.text:
            for old, new in mapping:
                if old in t.text:
                    t.text = t.text.replace(old, new)
        if t.tail:
            for old, new in mapping:
                if old in t.tail:
                    t.tail = t.tail.replace(old, new)


def replace_exact_t_nodes(root: ET.Element, mapping: list[tuple[str, str]]) -> None:
    """Replace when a single run's text equals old (Word often splits labels across runs)."""
    for t in root.iter(f"{{{W}}}t"):
        if not t.text:
            continue
        stripped = t.text.strip()
        for old, new in mapping:
            if stripped == old or t.text == old:
                t.text = new


def fill_line_table(tbl: ET.Element, *, use_tech_desc: bool) -> None:
    rows = tbl.findall("w:tr", NS)
    if len(rows) < 6:
        return
    for i, line in enumerate(LINES):
        tr = rows[i + 1]
        cells = tr.findall("w:tc", NS)
        if len(cells) < 5:
            continue
        desc = line["tech_desc"] if use_tech_desc else line["proforma_desc"]
        total = line["qty"] * line["unit"]
        set_cell_text(cells[0], line["no"])
        set_cell_text(cells[1], desc)
        set_cell_text(cells[2], str(line["qty"]))
        set_cell_text(cells[3], money_tzs(line["unit"]))
        set_cell_text(cells[4], money_tzs(total))

    # technical doc has a footer total row
    if len(rows) >= 7:
        tr_last = rows[6]
        cells = tr_last.findall("w:tc", NS)
        if cells and "GRAND TOTAL" in cell_text(cells[0]):
            if len(cells) > 2:
                set_cell_text(cells[2], str(total_qty()))
            if len(cells) > 4:
                set_cell_text(cells[4], money_tzs(grand_total()))


def fill_summary_table(tbl: ET.Element) -> None:
    gt = grand_total()
    for tr in tbl.findall("w:tr", NS):
        cells = tr.findall("w:tc", NS)
        if len(cells) < 2:
            continue
        label = cell_text(cells[0]).strip()
        if label == "Total Quantity":
            set_cell_text(cells[1], f"{total_qty()} pcs")
        elif label == "Grand Total (USD)":
            set_cell_text(cells[1], money_usd(gt))
        elif label == "Grand Total (TZS)":
            set_cell_text(cells[1], money_tzs(gt))


def patch_docx(src: Path, dst: Path, *, kind: str) -> None:
    tmp = dst.parent / f".tmp_{dst.name}"
    shutil.copy2(src, tmp)

    with zipfile.ZipFile(tmp, "r") as zin:
        xml = zin.read("word/document.xml")
    root = ET.fromstring(xml)
    tables = root.findall(".//w:tbl", NS)

    if kind == "proforma":
        if tables:
            fill_line_table(tables[0], use_tech_desc=False)
        if len(tables) > 1:
            fill_summary_table(tables[1])
        mapping = [
            (
                "CIF Dar es Salaam (Includes International Freight, Insurance, and TRA Customs Clearance & Taxes)",
                "DDP Dar es Salaam (landed — international freight, insurance, TRA customs clearance and import taxes included)",
            ),
        ]
        exact: list[tuple[str, str]] = []
        # Second Person run is contact — only replace after name pass by locating contact paragraph; use second Person replacement
        person_hits = [t for t in root.iter(f"{{{W}}}t") if (t.text or "").strip() == "Person"]
        if len(person_hits) >= 2:
            person_hits[0].text = CLIENT["name"]
            person_hits[1].text = f"{CLIENT['contact']} | {CLIENT['email']}"
        elif len(person_hits) == 1:
            person_hits[0].text = CLIENT["name"]
        for t in root.iter(f"{{{W}}}t"):
            if (t.text or "").strip() == "Dar es Salaam, Tanzania":
                t.text = f"{CLIENT['location']} (TIN {CLIENT['tin']})"
    else:
        if tables:
            fill_line_table(tables[0], use_tech_desc=True)
        mapping = [
            ("511 mm Collapsed Height", "51 mm Collapsed Height"),
            ("TZS 170,053,780", money_tzs(grand_total())),
            ("Technical Procurement & Engineering Consultancy", HONIC["name"]),
            (
                "From: Technical Procurement & Engineering Consultancy",
                f"From: {HONIC['name']} — {HONIC['city']}",
            ),
        ]
        exact = [
            ("Person", CLIENT["name"]),
            ("[Client Company / Institution Name]", CLIENT["name"]),
            ("Place", CLIENT["location"]),
            ("Abdulazizi Gift Halekwa", HONIC["signatory"]),
        ]
        # Add RFQ reference if we can find Subject line
        replace_in_all_t_nodes(
            root,
            [
                (
                    "Subject: Technical Specification Review",
                    f"Client RFQ Ref: {CLIENT['rfq']} (1 December 2026)\nSubject: Technical Specification Review",
                ),
                (
                    "Date: December 2, 2026",
                    f"Date: December 2, 2026\nClient RFQ: {CLIENT['rfq']}",
                ),
            ],
        )

    replace_in_all_t_nodes(root, mapping)
    if kind == "proforma":
        replace_exact_t_nodes(root, exact if kind == "proforma" else [])
    if kind == "technical":
        replace_exact_t_nodes(root, exact)

    if kind == "proforma":
        # Insert supplier block after PROFORMA INVOICE title area via text append on Bill To
        replace_in_all_t_nodes(
            root,
            [
                (
                    "Bill To",
                    f"Supplier (Proforma issued by)\n{HONIC['name']}\n{HONIC['address']}\n{HONIC['city']}\n"
                    f"Tel: {HONIC['phone']} | {HONIC['email']}\nClient RFQ: {CLIENT['rfq']}\n\nBill To",
                ),
            ],
        )

    if kind == "technical":
        replace_in_all_t_nodes(
            root,
            [
                (
                    "Respectfully submitted,",
                    f"For and on behalf of {HONIC['name']}\n{HONIC['tagline']}\nTel: {HONIC['phone']} | {HONIC['email']} | {HONIC['web']}\n\nRespectfully submitted,",
                ),
                (
                    "Technical Procurement & Engineering Consultant",
                    f"{HONIC['title']}, {HONIC['name']}",
                ),
            ],
        )

    out_xml = ET.tostring(root, encoding="utf-8", xml_declaration=True)

    with zipfile.ZipFile(tmp, "r") as zin, zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if item.filename == "word/document.xml":
                data = out_xml
            zout.writestr(item, data)

    tmp.unlink()


def main() -> None:
    downloads = Path(r"C:\Users\sieme\Downloads")
    work = Path(__file__).resolve().parent / "docx-work"
    work.mkdir(exist_ok=True)

    proforma_src = downloads / "Proforma Invoice - PFI-2026-1202.docx"
    tech_src = downloads / "Technical Compliance Evaluation & Procurement Consultancy Proposal.docx"

    proforma_dst = downloads / "Proforma Invoice - PFI-2026-1202 - MYLINK (Honic).docx"
    tech_dst = (
        downloads
        / "Technical Compliance Evaluation - Honic Company Limited - MYLINK.docx"
    )

    patch_docx(proforma_src, proforma_dst, kind="proforma")
    patch_docx(tech_src, tech_dst, kind="technical")

    gt = grand_total()
    print("Wrote:", proforma_dst)
    print("Wrote:", tech_dst)
    print(f"Grand total: {money_tzs(gt)} ({money_usd(gt)} @ {RATE_USD_TZS} TZS/USD)")
    print(f"Total quantity: {total_qty()} pcs (MYLINK RFQ qty)")


if __name__ == "__main__":
    main()