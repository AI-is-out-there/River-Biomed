#!/usr/bin/env python3
"""Wrap left-to-right runs inside Arabic strings in Unicode isolates (U+2066 … U+2069),
so ranges, citations and Latin codes keep their order in right-to-left text.
Safe to re-run: already isolated runs are left alone.

  python3 tools/ar_isolate.py
"""
import json
import pathlib
import re

DATA = pathlib.Path(__file__).resolve().parent.parent / "assets" / "data"
LRI, PDI = "⁦", "⁩"
RUN = re.compile(
    r"ANVISA: RDC \d+/\d+"                       # regulator + document
    r"|\d+\(\d+\):\d+[–-]\d+"                    # volume(issue):pages
    r"|510\(k\)"                                  # FDA pathway
    r"|(?:[$≈]\s?)?\d[\d.,]*\s?[–-]\s?\d[\d.,]*"  # numeric ranges
)


def isolate(s, whole=False):
    if LRI in s:
        return s
    if whole:
        return LRI + s + PDI
    return RUN.sub(lambda m: LRI + m.group(0) + PDI, s)


def walk(node, key=""):
    if isinstance(node, dict):
        for k, v in node.items():
            if k == "ar":
                node[k] = walk_ar(v)
            else:
                walk(v, k)
    elif isinstance(node, list):
        for v in node:
            walk(v)


def walk_ar(v, key=""):
    if isinstance(v, str):
        return isolate(v)
    if isinstance(v, dict):
        return {k: (isolate(x, whole=(k == "label")) if isinstance(x, str) else walk_ar(x, k)) for k, x in v.items()}
    return v


def main():
    for path in sorted(DATA.glob("*.json")):
        if path.name == "fda_graph.json":
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        before = json.dumps(data, ensure_ascii=False)
        if "ar" in data and path.name == "i18n.json":
            data["ar"] = walk_ar(data["ar"])
        else:
            walk(data)
        after = json.dumps(data, ensure_ascii=False)
        if after != before:
            path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            print("updated", path.name, after.count(LRI) - before.count(LRI), "runs")


if __name__ == "__main__":
    main()
