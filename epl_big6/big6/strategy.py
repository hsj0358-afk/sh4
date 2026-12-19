"""등급(확신·보통·접전)과 단일 픽 조합.

등급은 최종 확률 중 가장 높은 값으로 정한다 (배당 반영 비율이 1.0 이면 곧 시장 1순위 확률).
  확신  ≥ 60%  → 단일 픽
  보통  50~60% → 복수 픽(상위 두 결과)
  접전  < 50%  → 복수 픽, 조합에는 넣지 않는다

과거 성적은 football-data 의 경기 전 평균 배당으로 잰다(모델을 다시 돌리지 않으므로 빠르다).
라운드는 화요일~다음 월요일로 묶는다 (주말 라운드의 월요일 경기를 같은 라운드로).
"""
from __future__ import annotations

import statistics as st
from datetime import date, timedelta

from .data import Match
from .teams import is_big6

TIERS = (("확신", 0.60), ("보통", 0.50), ("접전", 0.0))
ADVICE = {"확신": "단일", "보통": "복수", "접전": "복수"}
COMBO_SIZES = (2, 3, 4)
COMBO_MIN_P = 0.60


def tier(p_top: float) -> str:
    for name, lo in TIERS:
        if p_top >= lo:
            return name
    return TIERS[-1][0]


def round_start(d: date) -> date:
    """그 날짜가 속한 라운드의 화요일."""
    return d - timedelta(days=(d.weekday() - 1) % 7)


def _fav(m: Match) -> tuple[str, float, float]:
    inv = [1 / o for o in m.odds]
    s = sum(inv)
    p = [x / s for x in inv]
    i = max(range(3), key=lambda k: p[k])
    return "HDA"[i], p[i], m.odds[i]


def _history(matches: list[Match], first_season: int) -> list[Match]:
    return [m for m in matches if m.played and m.odds and m.season >= first_season
            and (is_big6(m.home) or is_big6(m.away))]


def tier_history(matches: list[Match], first_season: int = 2016) -> dict:
    """등급별 (경기 수, 시장 1순위 적중률, 상위 두 결과 적중률)."""
    out = {name: {"n": 0, "hit": 0, "hit2": 0} for name, _ in TIERS}
    for m in _history(matches, first_season):
        inv = [1 / o for o in m.odds]
        s = sum(inv)
        p = [x / s for x in inv]
        order = sorted(range(3), key=lambda k: -p[k])
        t = out[tier(p[order[0]])]
        t["n"] += 1
        t["hit"] += "HDA"[order[0]] == m.result
        t["hit2"] += m.result in ("HDA"[order[0]], "HDA"[order[1]])
    for t in out.values():
        n = max(t["n"], 1)
        t["rate"] = round(t["hit"] / n, 3)
        t["rate2"] = round(t["hit2"] / n, 3)
    return out


def combo_history(matches: list[Match], first_season: int = 2020) -> list[dict]:
    """매 라운드 빅6 경기 중 시장 1순위 확률이 높은 k경기를 단일 픽으로 묶었을 때."""
    rounds: dict[date, list[Match]] = {}
    for m in _history(matches, first_season):
        rounds.setdefault(round_start(m.date), []).append(m)
    rows = []
    for k in COMBO_SIZES + ("60%↑",):
        res = []
        for v in rounds.values():
            s = sorted(v, key=lambda m: -_fav(m)[1])
            if k == "60%↑":
                s = [m for m in s if _fav(m)[1] >= COMBO_MIN_P][:max(COMBO_SIZES)]
                if len(s) < 2:
                    continue
            else:
                if len(v) < k:
                    continue
                s = s[:k]
            odds, hit = 1.0, True
            for m in s:
                r, _, o = _fav(m)
                odds *= o
                hit &= r == m.result
            res.append((odds, hit))
        if not res:
            continue
        n = len(res)
        od = sorted(o for o, _ in res)
        rows.append({"k": k, "rounds": n, "odds_median": round(st.median(od), 2),
                     "odds_q1": round(od[n // 4], 2), "odds_q3": round(od[(3 * n) // 4], 2),
                     "hit_rate": round(sum(h for _, h in res) / n, 3),
                     "return": round(sum(o for o, h in res if h) / n, 3)})
    return rows


def combos(preds, odds_of=None) -> list[dict]:
    """다가오는 라운드별로 단일 픽 조합을 만든다.

    preds: Prediction 목록. odds_of(pred) -> 픽 결과의 배당(없으면 None).
    배당이 없으면 공정 배당(1/확률)을 쓰고 표시한다.
    """
    rounds: dict[date, list] = {}
    for p in preds:
        rounds.setdefault(round_start(p.date), []).append(p)
    out = []
    for start in sorted(rounds):
        ps = sorted(rounds[start], key=lambda p: -max(p.probs))
        sure = [p for p in ps if max(p.probs) >= COMBO_MIN_P]
        options = []
        for k in COMBO_SIZES:
            if len(sure) < k:
                break
            sel = sure[:k]
            prob, odds, fair = 1.0, 1.0, False
            for p in sel:
                q = {"H": p.p_home, "D": p.p_draw, "A": p.p_away}[p.pick]
                prob *= q
                o = odds_of(p) if odds_of else None
                if not o:
                    o, fair = 1 / q, True
                odds *= o
            options.append({"k": k, "prob": round(prob, 4), "odds": round(odds, 2), "fair_odds": fair,
                            "legs": [{"date": p.date.isoformat(), "home": p.home, "away": p.away,
                                      "pick": p.pick} for p in sel]})
        out.append({"round": start.isoformat(), "n_matches": len(ps), "n_sure": len(sure), "options": options})
    return out


# ---------------------------------------------------------------- 부가 유형 (핸디캡·언더오버·SUM)
def markets(M, handicaps=(-1.0, -2.0), half_handicaps=(-3.5,), totals=(2.5, 3.5)) -> dict:
    """스코어 행렬로 베트맨 부가 유형의 확률을 낸다.

    가정: 핸디캡은 홈팀 득점에 더한다. 정수 핸디캡은 (홈+h) 와 원정이 같으면 무.
    SUM 은 두 팀 득점 합의 홀/짝.
    """
    n = len(M)
    cells = [(i, j, float(M[i][j])) for i in range(n) for j in range(n)]
    tot = sum(q for _, _, q in cells) or 1.0
    out: dict = {"handicap": {}, "total": {}, "sum": {}}
    for h in list(handicaps) + list(half_handicaps):
        w = sum(q for i, j, q in cells if i + h > j) / tot
        d = sum(q for i, j, q in cells if i + h == j) / tot
        out["handicap"][f"{h:+.1f}"] = [round(w, 4), round(d, 4), round(1 - w - d, 4)]
    for t in totals:
        u = sum(q for i, j, q in cells if i + j < t) / tot
        out["total"][f"{t}"] = [round(u, 4), round(1 - u, 4)]
    odd = sum(q for i, j, q in cells if (i + j) % 2) / tot
    out["sum"] = [round(odd, 4), round(1 - odd, 4)]
    return out


def line_probs(M, market: str, line: float | None) -> list[float]:
    """한 부가 유형의 결과별 확률. H: 승/무/패(반 핸디캡은 무=0), U: 언더/오버, S: 홀/짝."""
    n = len(M)
    cells = [(i, j, float(M[i][j])) for i in range(n) for j in range(n)]
    tot = sum(q for _, _, q in cells) or 1.0
    if market == "H":
        w = sum(q for i, j, q in cells if i + line > j) / tot
        d = sum(q for i, j, q in cells if i + line == j) / tot
        return [w, d, 1 - w - d]
    if market == "U":
        u = sum(q for i, j, q in cells if i + j < line) / tot
        return [u, 1 - u]
    odd = sum(q for i, j, q in cells if (i + j) % 2) / tot
    return [odd, 1 - odd]


SEL = {"1X2": ("승", "무", "패"), "H": ("승", "무", "패"), "U": ("언더", "오버"), "S": ("홀", "짝")}


def bet_options(pred, payout=None, side=()) -> list[dict]:
    """한 경기에서 고를 수 있는 베트맨 선택지 (확률·배당·기대 회수). 배당 없는 유형은 뺀다."""
    out = []
    if payout:
        for k, (q, o) in enumerate(zip(pred.probs, payout)):
            if not o or o <= 1:
                continue
            out.append({"no": "", "type": "승무패", "sel": SEL["1X2"][k], "prob": round(q, 4), "odds": o})
    for no, market, line, odds in side:
        if pred.matrix is None:
            break
        ps = line_probs(pred.matrix, market, line)
        name = "SUM" if market == "S" else (f"핸디캡 {line:+.1f}" if market == "H" else f"언더오버 {line}")
        for k, (q, o) in enumerate(zip(ps, odds)):
            if o and o > 1:
                out.append({"no": no, "type": name, "sel": SEL[market][k], "prob": round(q, 4), "odds": o})
    for o in out:
        o["ev"] = round(o["prob"] * o["odds"], 3)
    return out


def margin_table(matches, first_season: int = 2015, width: float = 0.05) -> dict:
    """정배 승률 구간별 '정배 기준 점수 차' 분포 (과거 실제 빈도). 앱이 핸디캡 확률을 과거 빈도로 확인하는 데 쓴다.
    키: 구간 아래 경계(예 0.70), 값: {"n": 경기 수, "d": {점수 차(-5~5, 양끝은 이하/이상 묶음): 비율}}."""
    from collections import Counter
    bins: dict[float, Counter] = {}
    for m in matches:
        if not (m.played and m.odds and m.season >= first_season):
            continue
        inv = [1 / o for o in m.odds]
        t = sum(inv)
        ph, pa = inv[0] / t, inv[2] / t
        fav, g = (ph, m.hg - m.ag) if ph >= pa else (pa, m.ag - m.hg)
        lo = round(int(fav / width) * width, 2)
        bins.setdefault(lo, Counter())[max(-5, min(5, g))] += 1
    return {f"{lo:.2f}": {"n": sum(c.values()), "d": {str(k): round(v / sum(c.values()), 4) for k, v in sorted(c.items())}}
            for lo, c in sorted(bins.items())}
