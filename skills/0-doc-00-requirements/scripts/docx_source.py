"""Read a .docx requirement file, and verify its Markdown transcription.

Usage:
  python3 -I docx_source.py dump  <file.docx>
  python3 -I docx_source.py check <file.docx> <file.md>

Standard library only. `check` exits 1 when a paragraph is missing.
"""
import re
import sys
import xml.etree.ElementTree as ET
import zipfile

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
PARTS = re.compile(r"word/(document|comments|footnotes|endnotes|header\d*|footer\d*)\.xml$")
OFF = {"0", "false", "none"}


def parts(path):
    with zipfile.ZipFile(path) as z:
        names = sorted(n for n in z.namelist() if PARTS.match(n))
        names.sort(key=lambda n: n != "word/document.xml")
        media = [n for n in z.namelist() if n.startswith("word/media/")]
        return [(n, ET.fromstring(z.read(n))) for n in names], media


def is_on(rpr, tag):
    e = rpr.find(W + tag) if rpr is not None else None
    return e is not None and e.get(W + "val", "true") not in OFF


def para_text(p, marks=False):
    """Visible text of a paragraph; with marks, flag struck, highlighted and deleted text."""
    out = []
    for r in p.iter(W + "r"):
        text = "".join(
            (c.text or "") if c.tag in (W + "t", W + "delText") else
            {W + "tab": "\t", W + "br": "\n", W + "drawing": "[IMAGE]", W + "pict": "[IMAGE]"}.get(c.tag, "")
            for c in r
        )
        deleted = r.find(W + "delText") is not None
        if deleted and not marks:
            continue
        if marks and text.strip():
            rpr = r.find(W + "rPr")
            if deleted:
                text = f"[DELETED:{text}]"
            if is_on(rpr, "strike"):
                text = f"[STRUCK:{text}]"
            if is_on(rpr, "highlight"):
                text = f"[HL:{text}]"
        out.append(text)
    return "".join(out).replace("][HL:", "")


def list_level(p):
    lvl = p.find(f"{W}pPr/{W}numPr/{W}ilvl")
    return "" if lvl is None else "  " * int(lvl.get(W + "val", "0")) + "- "


def dump_block(parent):
    for el in parent:
        if el.tag == W + "p":
            text = para_text(el, marks=True)
            if text.strip():
                print(list_level(el) + text)
        elif el.tag == W + "tbl":
            print("<table>  (an empty first cell usually means a merged cell above)")
            for row in el.iter(W + "tr"):
                cells = [" // ".join(filter(None, (para_text(p, True) for p in c.iter(W + "p"))))
                         for c in row.findall(W + "tc")]
                print("| " + " | ".join(cells) + " |")
            print("</table>")
        elif el.tag != W + "sectPr":
            dump_block(el)


def dump(path):
    trees, media = parts(path)
    for name, root in trees:
        if any(para_text(p, True).strip() for p in root.iter(W + "p")):
            print(f"===== {name}")
            dump_block(root)
    if media:
        print(f"===== {len(media)} embedded image(s), read them separately: {', '.join(media)}")


def normalize(text):
    """Drop whitespace and Markdown syntax from both sides so that only wording is compared."""
    return re.sub(r"[\s*#<>|\\`~]", "", re.sub(r"<br\s*/?>", "", text))


def check(path, md_path):
    with open(md_path, encoding="utf-8") as f:
        md = normalize(f.read())
    trees, media = parts(path)
    paras = [(n, normalize(para_text(p))) for n, root in trees for p in root.iter(W + "p")]
    paras = [(n, t.replace("[IMAGE]", "")) for n, t in paras]
    paras = [(n, t) for n, t in paras if t]
    missing = [(n, t) for n, t in paras if t not in md]
    for n, t in missing:
        print(f"MISSING [{n}] {t}")
    print(f"{len(paras)} paragraphs, {len(missing)} missing"
          + (f"; {len(media)} image(s) not checked" if media else ""))
    return 1 if missing else 0


if __name__ == "__main__":
    args = sys.argv[1:]
    if len(args) == 2 and args[0] == "dump":
        dump(args[1])
    elif len(args) == 3 and args[0] == "check":
        sys.exit(check(args[1], args[2]))
    else:
        sys.exit(__doc__)
