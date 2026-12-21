#!/usr/bin/env python3
"""주간 브리핑 덱 발행 전 검사.

사용: python3 briefing/tools/check_deck.py briefing/archive/YYYY-MM-DD.html
통과하면 '문제 장 수: 0'을 출력하고 0으로 끝난다. 문제가 있으면 1로 끝난다.

검사 기준 (briefing/PROMPT.md 3-(1) 글쓰기 규칙):
- 장당 본문 600자 이내 (공백 제외, 제목·eyebrow·출처·발표자 노트 제외, 참고자료 장 제외)
- 장당 굵게(<b>) 4개 이하 (발표자 노트·라벨 제외)
- 헤드라인 25자 이내 (표지 제외), 불릿 32자 이내
- 시사점 문단 80자 이내, 국내 적용·고려할 점·기대효과 칸 45자 이내
- 모든 장에 발표자 노트(<aside class="notes">)
- <head>에 외부 리소스 없음
"""
import html
import re
import sys


def text(s):
    return re.sub(r"\s", "", html.unescape(re.sub(r"<[^>]+>", "", s)))


def body_text(s):
    s = re.sub(r"<aside[^>]*>.*?</aside>", "", s, flags=re.S)
    s = re.sub(r'<p class="src">.*?</p>', "", s, flags=re.S)
    s = re.sub(r'<div class="eyebrow">.*?</div>', "", s, flags=re.S)
    s = re.sub(r"<h[12]>.*?</h[12]>", "", s, flags=re.S)
    return text(s)


def main(path):
    src = open(path, encoding="utf-8").read()
    slides = re.findall(r'<section class="slide[^"]*">(.*?)</section>', src, re.S)
    if not slides:
        print("슬라이드(<section class=\"slide\">)를 찾지 못했습니다. 템플릿 구조를 바꾸지 마세요.")
        return 1
    bad = 0
    for i, s in enumerate(slides, 1):
        is_refs = 'class="refs"' in s
        n = len(body_text(s))
        b = len(re.findall(r"<b>", re.sub(r"<aside.*?</aside>|<p class=\"ask\"><b>|<div class=\"check\"><b>", "", s, flags=re.S)))
        h = re.search(r"<h[12]>(.*?)</h[12]>", s, re.S)
        ht = text(h.group(1)) if h else ""
        issues = []
        if n > 600 and not is_refs:
            issues.append(f"본문 {n}자 > 600")
        if b > 4:
            issues.append(f"굵게 {b}개 > 4")
        if i > 1 and len(ht) > 25:
            issues.append(f"헤드라인 {len(ht)}자 > 25")
        if 'class="notes"' not in s:
            issues.append("발표자 노트 없음")
        if not is_refs:
            for li in re.findall(r"<li>(.*?)</li>", s, re.S):
                t = text(re.sub(r'<span class="chip[^"]*">.*?</span>', "", li))
                if len(t) > 32:
                    issues.append(f"불릿 {len(t)}자 > 32: {t}")
        for t in re.findall(r'<div class="imp"><h3>.*?</h3><p>(.*?)</p></div>', s, re.S):
            t = text(t)
            if len(t) > 80:
                issues.append(f"시사점 {len(t)}자 > 80: {t}")
        for t in re.findall(r'<div class="col"><h3>.*?</h3><p>(.*?)</p></div>', s, re.S):
            t = text(t)
            if len(t) > 45:
                issues.append(f"칸 {len(t)}자 > 45: {t}")
        bad += bool(issues)
        print(f"{i:2d}장 본문 {n:4d}자 굵게 {b} 헤드라인 {len(ht):2d}자  " + ("; ".join(issues) or "OK"))
    head = src.split("<body", 1)[0]
    ext = re.findall(r'(?:src|href)="(https?:[^"]+)"', head)
    if ext:
        print("외부 리소스:", ext)
        bad += 1
    print("문제 장 수:", bad)
    return 1 if bad else 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(2)
    sys.exit(main(sys.argv[1]))
