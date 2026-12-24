"""Flag text in a design doc that is too long for an easy read.

Usage: python3 check_reading.py page.html

Checks text outside <details> and <svg>:
  - any block (p, li, td, dd, div) over 25 words
  - any sentence over 20 words
Checks text inside <svg>:
  - any font-size under 12
  - any label over 6 words
Exits 1 when it finds a problem.
"""

import re
import sys
from html.parser import HTMLParser

BLOCKS = {
    "p",
    "li",
    "td",
    "dd",
    "dt",
    "th",
    "h1",
    "h2",
    "h3",
    "h4",
    "summary",
    "figcaption",
}
MAX_BLOCK_WORDS = 25
MAX_SENTENCE_WORDS = 20
MAX_LABEL_WORDS = 6
MIN_SVG_FONT = 12.0


class Reader(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.details = 0
        self.svg = 0
        self.stack: list[list[str]] = []
        self.svg_text: list[str] | None = None
        self.problems: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "details":
            self.details += 1
        if tag == "svg":
            self.svg += 1
        if self.svg and tag in {"text", "tspan"}:
            size = dict(attrs).get("font-size")
            if size and float(size) < MIN_SVG_FONT:
                self.problems.append(f"svg font-size {size} is under {MIN_SVG_FONT:g}")
            if tag == "text":
                self.svg_text = []
        if not self.svg and not self.details and tag in BLOCKS:
            self.stack.append([])

    def handle_endtag(self, tag: str) -> None:
        if tag == "details":
            self.details -= 1
        if self.svg and tag == "text" and self.svg_text is not None:
            label = " ".join("".join(self.svg_text).split())
            if len(label.split()) > MAX_LABEL_WORDS and not label.startswith(
                ("{", '"')
            ):
                self.problems.append(
                    f"svg label over {MAX_LABEL_WORDS} words: {label[:70]}"
                )
            self.svg_text = None
        if tag == "svg":
            self.svg -= 1
        if not self.svg and not self.details and tag in BLOCKS and self.stack:
            check_block(" ".join("".join(self.stack.pop()).split()), self.problems)

    def handle_data(self, data: str) -> None:
        if self.svg_text is not None:
            self.svg_text.append(data)
        elif self.stack and not self.svg and not self.details:
            self.stack[-1].append(data)


def check_block(text: str, problems: list[str]) -> None:
    if not text:
        return
    if len(text.split()) > MAX_BLOCK_WORDS:
        problems.append(f"block over {MAX_BLOCK_WORDS} words: {text[:70]}")
    for sentence in re.split(r"(?<=[.!?])\s+", text):
        if len(sentence.split()) > MAX_SENTENCE_WORDS:
            problems.append(
                f"sentence over {MAX_SENTENCE_WORDS} words: {sentence[:70]}"
            )


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    reader = Reader()
    with open(sys.argv[1], encoding="utf-8") as handle:
        reader.feed(handle.read())
    for problem in reader.problems:
        print(problem)
    print(f"{len(reader.problems)} problem(s)")
    return 1 if reader.problems else 0


if __name__ == "__main__":
    sys.exit(main())
