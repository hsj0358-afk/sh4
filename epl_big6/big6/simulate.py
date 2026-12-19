"""베팅 방법 시뮬레이션: 과거 빅6 경기에 여러 방법으로 1단위씩 걸었다면.

베트맨 과거 배당은 없으므로, 해외 평균 배당의 내재확률에 베트맨 배당 수준
(확률 합 1.15 = 환급률 약 87%, 언더오버 1.136 — 2026-12 프로토 승부식 실측. 별도 수수료는 없고
배당 자체에 들어 있는 몫)을 적용해 '베트맨 수준 배당'을 만든다.
  베트맨 배당 ≈ 1 / (시장 확률 × 1.15)
같은 결과를 해외 평균 배당(환급률 약 94%)으로도 계산해, 환급률 차이가 얼마나 먹는지 보여 준다.

'모델 가치' 방법만 모델을 다시 돌린다(매주 그 주 이전 결과로 학습, 미래 정보 없음).
신뢰구간은 라운드 단위 부트스트랩.
"""
from __future__ import annotations

import random
import statistics as st
from datetime import date, timedelta

from .data import Match
from .predictor import Config, Predictor, blend, market_probs, market_under
from .strategy import round_start
from .teams import is_big6

BETMAN_1X2 = 1.15
BETMAN_OU = 1.136
ODDS_BANDS = ((1.0, 1.3), (1.3, 1.6), (1.6, 2.0), (2.0, 3.0), (3.0, 5.0), (5.0, 99.0))


def _bet(p_mkt: float, won: bool, mkt_odds: float, over: float = BETMAN_1X2) -> tuple[float, float]:
    """(베트맨 수준 손익, 해외 평균 배당 손익) — 1단위 걸었을 때."""
    b = 1 / (p_mkt * over)
    return (b - 1 if won else -1.0), (mkt_odds - 1 if won else -1.0)


def _rows(matches: list[Match], first: date) -> list[Match]:
    return [m for m in matches if m.played and m.odds and m.date >= first
            and (is_big6(m.home) or is_big6(m.away))]


def market_strategies(matches: list[Match], first: date = date(2020, 8, 1)) -> dict[str, list]:
    """방법 이름 -> [(라운드, 베트맨 손익, 해외 손익, 적중)] (조합은 라운드당 한 건)."""
    out: dict[str, list] = {}

    def add(name, rd, bm, mk, hit):
        out.setdefault(name, []).append((rd, bm, mk, hit))

    rounds: dict[date, list] = {}
    for m in _rows(matches, first):
        rd = round_start(m.date)
        p = market_probs(m.odds)
        order = sorted(range(3), key=lambda k: -p[k])
        f = order[0]
        won = "HDA"[f] == m.result
        bm, mk = _bet(p[f], won, m.odds[f])
        add("단일 · 모든 경기 1순위", rd, bm, mk, won)
        if p[f] >= 0.60:
            add("단일 · 확신(60%↑) 1순위", rd, bm, mk, won)
        if p[f] >= 0.75:
            add("단일 · 아주 강한 우세(75%↑)", rd, bm, mk, won)
        if p[f] < 0.50:
            won_d = m.result == "D"
            add("단일 · 접전 경기 무승부", rd, *_bet(p[1], won_d, m.odds[1]), won_d)
        for k in range(3):
            o = m.odds[k]
            for lo, hi in ODDS_BANDS:
                if lo <= o < hi:
                    w = "HDA"[k] == m.result
                    add(f"배당 구간 {lo:.1f}~{hi if hi < 99 else '':}", rd, *_bet(p[k], w, o), w)
        ou = m.extra.get("ou25")
        u = market_under(ou)
        if u is not None:
            t = (m.hg or 0) + (m.ag or 0)
            add("언더 2.5", rd, *_bet(u, t < 2.5, ou[1], BETMAN_OU), t < 2.5)
            add("오버 2.5", rd, *_bet(1 - u, t > 2.5, ou[0], BETMAN_OU), t > 2.5)
        rounds.setdefault(rd, []).append((p[f], won, m.odds[f]))
    for k in (2, 3, 4):
        for rd, legs in rounds.items():
            if len(legs) < k:
                continue
            s = sorted(legs, key=lambda x: -x[0])[:k]
            _combo(out, f"조합 · 상위 {k}경기", rd, s)
    for rd, legs in rounds.items():
        s = sorted((x for x in legs if x[0] >= 0.60), key=lambda x: -x[0])[:4]
        if len(s) >= 2:
            _combo(out, "조합 · 확신 경기만(2~4)", rd, s)
    return out


def _combo(out, name, rd, legs):
    pb = pm = 1.0
    hit = True
    for p, won, o in legs:
        pb *= 1 / (p * BETMAN_1X2)
        pm *= o
        hit &= won
    out.setdefault(name, []).append((rd, pb - 1 if hit else -1.0, pm - 1 if hit else -1.0, hit))


def model_value(matches: list[Match], first: date = date(2022, 8, 1), cfg: Config | None = None,
                edges=(0.0, 0.05, 0.10)) -> dict[str, list]:
    """모델(배당을 섞지 않은 Dixon-Coles+Elo)이 시장보다 높게 보는 결과에만 건다.
    조건: 모델 확률 × 베트맨 수준 배당 > 1 + edge."""
    cfg = cfg or Config.load()
    rows = _rows(matches, first)
    weeks: dict[date, list] = {}
    for m in rows:
        weeks.setdefault(m.date - timedelta(days=m.date.weekday()), []).append(m)
    out: dict[str, list] = {}
    for wk in sorted(weeks):
        pr = Predictor(matches, wk, cfg)
        for m in weeks[wk]:
            lam, nu = pr.dc.rates(m.home, m.away)
            from . import model as dc
            p_dc = dc.outcome_probs(dc.score_matrix(lam, nu, pr.dc.rho))
            q = blend(p_dc, pr.elo.probs(m.home, m.away), None, cfg.w_dc, cfg.w_elo, 0.0)
            p = market_probs(m.odds)
            rd = round_start(m.date)
            for e in edges:
                for k in range(3):
                    b = 1 / (p[k] * BETMAN_1X2)
                    if q[k] * b > 1 + e:
                        w = "HDA"[k] == m.result
                        out.setdefault(f"모델 가치 · 차이 {int(e * 100)}%↑", []).append(
                            (rd, *_bet(p[k], w, m.odds[k]), w))
    return out


def summarize(bets: list, n_boot: int = 2000, seed: int = 7) -> dict:
    n = len(bets)
    bm = [b for _, b, _, _ in bets]
    mk = [x for _, _, x, _ in bets]
    by_round: dict[date, list] = {}
    for rd, b, _, _ in bets:
        by_round.setdefault(rd, []).append(b)
    keys = list(by_round)
    rnd = random.Random(seed)
    boots = []
    for _ in range(n_boot):
        tot = cnt = 0.0
        for _ in keys:
            v = by_round[keys[rnd.randrange(len(keys))]]
            tot += sum(v)
            cnt += len(v)
        boots.append(tot / cnt)
    boots.sort()
    # 시즌별 회수율, 최대 낙폭, 최장 연패 (1단위 균등 베팅, 시간순)
    seasons: dict[str, list] = {}
    for rd, b, _, _ in bets:
        s = rd.year if rd.month >= 7 else rd.year - 1
        seasons.setdefault(f"{s}-{str(s + 1)[-2:]}", []).append(b)
    run = peak = dd = 0.0
    streak = worst = 0
    for _, b, _, h in sorted(bets, key=lambda x: x[0]):
        run += b
        peak = max(peak, run)
        dd = max(dd, peak - run)
        streak = 0 if h else streak + 1
        worst = max(worst, streak)
    return {
        "n": n, "rounds": len(keys), "hit": round(sum(h for *_, h in bets) / n, 3),
        "roi": round(sum(bm) / n, 4), "roi_market": round(sum(mk) / n, 4),
        "ci": [round(boots[int(0.05 * n_boot)], 4), round(boots[int(0.95 * n_boot)], 4)],
        "p_profit": round(sum(x > 0 for x in boots) / n_boot, 3),
        "seasons": {k: round(sum(v) / len(v), 3) for k, v in sorted(seasons.items())},
        "seasons_up": sum(sum(v) > 0 for v in seasons.values()), "n_seasons": len(seasons),
        "max_drawdown": round(dd, 1), "worst_streak": worst,
        "median_odds": round(st.median([b + 1 for b, (_, _, _, h) in zip(bm, bets) if h] or [0]), 2),
    }


def run(matches: list[Match], with_model: bool = True) -> list[dict]:
    groups = market_strategies(matches)
    if with_model:
        groups.update(model_value(matches))
    rows = []
    for name, bets in groups.items():
        if len(bets) >= 30:
            rows.append({"name": name, **summarize(bets)})
    rows.sort(key=lambda r: -r["roi"])
    return rows
