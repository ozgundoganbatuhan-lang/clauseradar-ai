"""Writes samples/<name>.docx from samples/<name>.txt (requires python-docx)."""
import sys
from docx import Document

for name in sys.argv[1:]:
    doc = Document()
    with open(f"samples/{name}.txt", encoding="utf-8") as fh:
        for line in fh.read().split("\n"):
            doc.add_paragraph(line)
    doc.save(f"samples/{name}.docx")
    print("wrote", f"samples/{name}.docx")
