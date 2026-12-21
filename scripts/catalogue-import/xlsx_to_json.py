"""One-off helper: reads the 'All products' sheet of each xlsx given and writes one JSON array of rows to stdout.
Usage: python xlsx_to_json.py file1.xlsx file2.xlsx > rows.json   (read-only; needs openpyxl)"""
import sys, json
import openpyxl

out = []
for path in sys.argv[1:]:
    ws = openpyxl.load_workbook(path, read_only=True, data_only=True)["All products"]
    for i, r in enumerate(ws.iter_rows(values_only=True)):
        if i == 0:
            continue
        brand, cat, name, mrp, url, note = (list(r) + [None] * 6)[:6]
        out.append({"file": path.replace("\\", "/").split("/")[-1], "row": i + 1, "brand": brand, "category": cat, "name": name, "mrp": mrp, "url": url, "note": note})
sys.stdout.reconfigure(encoding="utf-8")
json.dump(out, sys.stdout, ensure_ascii=False)
