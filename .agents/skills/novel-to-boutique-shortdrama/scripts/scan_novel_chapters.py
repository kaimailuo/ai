#!/usr/bin/env python3
"""扫描长篇小说 TXT 的章节目录、行号、字数及首尾预览，供精品短剧立项与季纲划分使用。"""

import argparse
import json
import os
import re
import sys

CHAPTER_PATTERNS = [
    re.compile(r"^\s*第([0-9一二三四五六七八九十百千万零两]+)章[\s　：:·\-]*(.*)$"),
    re.compile(r"^\s*Chapter\s+(\d+)[\s:.\-]*(.*)$", re.IGNORECASE),
]


def read_novel_lines(path: str) -> list[str]:
    for enc in ("utf-8", "utf-8-sig", "gb18030", "gbk"):
        try:
            with open(path, "r", encoding=enc) as f:
                return f.readlines()
        except UnicodeDecodeError:
            continue
    raise ValueError(f"无法识别文件编码：{path}")


def parse_chapters(lines: list[str]) -> list[dict]:
    hits = []
    for idx, raw in enumerate(lines, 1):
        stripped = raw.strip()
        if not stripped or len(stripped) > 80:
            continue
        for pat in CHAPTER_PATTERNS:
            m = pat.match(stripped)
            if m:
                hits.append((idx, stripped, m.group(1), m.group(2).strip()))
                break

    chapters = []
    for i, (start_line, heading, raw_num, title) in enumerate(hits):
        end_line = hits[i + 1][0] - 1 if i + 1 < len(hits) else len(lines)
        body_lines = lines[start_line:end_line]
        body_clean = re.sub(r"\s+", " ", "".join(body_lines)).strip()
        char_count = len(re.sub(r"\s+", "", "".join(body_lines)))
        chapters.append(
            {
                "index": i + 1,
                "chapter_label": raw_num,
                "heading": heading,
                "title": title,
                "start_line": start_line,
                "end_line": end_line,
                "char_count": char_count,
                "opening": body_clean[:90],
                "ending": body_clean[-90:] if len(body_clean) > 90 else "",
            }
        )
    return chapters


def main() -> int:
    parser = argparse.ArgumentParser(description="扫描小说 TXT 章节并输出立项索引")
    parser.add_argument("novel_path", help="小说 TXT 绝对或相对路径")
    parser.add_argument("--start", type=int, default=1, help="起始章节序号（从1开始）")
    parser.add_argument("--end", type=int, default=60, help="结束章节序号（含）")
    parser.add_argument("--json", action="store_true", help="以 JSON 格式输出")
    args = parser.parse_args()

    if not os.path.isfile(args.novel_path):
        print(f"错误：文件不存在 -> {args.novel_path}", file=sys.stderr)
        return 1

    lines = read_novel_lines(args.novel_path)
    chapters = parse_chapters(lines)
    selected = [c for c in chapters if args.start <= c["index"] <= args.end]
    total_chars = sum(c["char_count"] for c in selected)

    if args.json:
        print(
            json.dumps(
                {
                    "novel_path": os.path.abspath(args.novel_path),
                    "total_chapters": len(chapters),
                    "selected_range": [args.start, args.end],
                    "selected_count": len(selected),
                    "selected_chars": total_chars,
                    "chapters": selected,
                },
                ensure_ascii=False,
                indent=2,
            )
        )
        return 0

    print(
        f"总章数: {len(chapters)} | 当前范围: 第{args.start}–{args.end}章 "
        f"({len(selected)}章, 约 {total_chars:,} 字)"
    )
    print("-" * 80)
    for c in selected:
        print(
            f"[{c['index']:03d}] {c['heading']} | L{c['start_line']}-{c['end_line']} "
            f"| {c['char_count']}字"
        )
        print(f"      开: {c['opening']}")
        if c["ending"]:
            print(f"      尾: {c['ending']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
