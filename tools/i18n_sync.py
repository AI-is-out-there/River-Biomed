#!/usr/bin/env python3
"""Check and sync translations for index.html.

The source of truth for every text on the page is assets/data/i18n.json.
main.js applies it at runtime. This script is an optional authoring helper:

  python3 tools/i18n_sync.py          # check only: every key exists in every language
  python3 tools/i18n_sync.py --write  # also copy the ru texts into index.html
                                      # as the no-JS / search-engine fallback

Rules for markup:
  data-i18n="a.b"        -> element text (escaped)
  data-i18n-html="a.b"   -> element inner HTML (for <em>, <a>)
  data-i18n-attr="aria-label:a.b;content:c.d" -> attributes
Elements with data-i18n / data-i18n-html must not contain a nested element
with the same tag name.
"""
import html
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGE = ROOT / "index.html"
I18N = ROOT / "assets" / "data" / "i18n.json"

ELEM_RE = re.compile(
    r'(<(?P<tag>[a-zA-Z][a-zA-Z0-9]*)\b[^>]*?\sdata-i18n(?P<kind>-html)?="(?P<key>[^"]+)"[^>]*>)'
    r'(?P<body>.*?)(</(?P=tag)>)',
    re.S,
)
ATTR_RE = re.compile(r'<[a-zA-Z][^>]*?\sdata-i18n-attr="([^"]+)"[^>]*>', re.S)


def lookup(tree, key):
    node = tree
    for part in key.split("."):
        if not isinstance(node, dict) or part not in node:
            return None
        node = node[part]
    return node if isinstance(node, str) else None


def flatten(tree, prefix=""):
    out = set()
    for k, v in tree.items():
        path = f"{prefix}{k}"
        if isinstance(v, dict):
            out |= flatten(v, path + ".")
        else:
            out.add(path)
    return out


def main():
    write = "--write" in sys.argv
    data = json.loads(I18N.read_text(encoding="utf-8"))
    ru = data["ru"]
    langs = list(data.keys())
    src = PAGE.read_text(encoding="utf-8")
    problems = []

    used = set(m.group("key") for m in ELEM_RE.finditer(src))
    for m in ATTR_RE.finditer(src):
        for pair in m.group(1).split(";"):
            used.add(pair.split(":", 1)[1].strip())

    for key in sorted(used):
        for lang in langs:
            if lookup(data[lang], key) is None:
                problems.append(f"missing {lang}: {key}")

    ref = flatten(ru)
    for lang in langs:
        for k in sorted(ref ^ flatten(data[lang])):
            problems.append(f"{lang}: key differs from ru: {k}")

    if write:
        def fill(m):
            value = lookup(ru, m.group("key"))
            if value is None:
                return m.group(0)
            body = value if m.group("kind") else html.escape(value, quote=False)
            return m.group(1) + body + m.group(6)

        out = ELEM_RE.sub(fill, src)

        def fill_attrs(m):
            tag = m.group(0)
            for pair in m.group(1).split(";"):
                attr, key = (s.strip() for s in pair.split(":", 1))
                value = lookup(ru, key)
                if value is None:
                    continue
                esc = html.escape(value, quote=True)
                if re.search(rf'\s{attr}="[^"]*"', tag):
                    tag = re.sub(rf'(\s{attr}=")[^"]*(")', lambda mm: mm.group(1) + esc + mm.group(2), tag, count=1)
                else:
                    tag = tag[:-1].rstrip("/") + f' {attr}="{esc}">'
            return tag

        out = ATTR_RE.sub(fill_attrs, out)
        if out != src:
            PAGE.write_text(out, encoding="utf-8")
            print("index.html updated with ru fallback texts")

    for p in problems:
        print("ERROR", p)
    print(f"{len(used)} keys used, {len(problems)} problems")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
