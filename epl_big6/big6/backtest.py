"""워크포워드 백테스트: 과거 시즌의 빅6 경기를 '그 주 이전 데이터만으로' 예측해 채점.

지표
  - 적중률(승무패 단일 픽), 복수 픽 적중률(복수 권장 경기는 두 결과 중 하나면 적중)
  - 로그 손실·브라이어 점수(확률의 품질, 낮을수록 좋음)
  - 정확 스코어 적중률(픽과 일치하는 최빈 스코어)
  - 기준선: 항상 홈승 / Elo 높은 팀 / (배당 있으면) 시장 1순위
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import date, timedelta

from .data import Match, season_label
from .predictor import Config, Predictor, market_probs
from .teams import is_big6


@dataclass
class Score:
    n: int = 0
    hit: int = 0
    hit_double: int = 0
    n_double: int = 0
    logloss: float = 0.0
    brier: float = 0.0
    exact: int = 0
    draws_called: int = 0
    draws_hit: int = 0
    base_home: int = 0
    base_elo: int = 0
    base_market: int = 0
    n_market: int = 0
    rows: list = field(default_factory=list)

    def add(self, m: Match, pred, base_elo_pick: str) -> None:
        r = m.result
        self.n += 1
        self.hit += pred.pick == r
        covered = pred.double if pred.double else pred.pick
        self.hit_double += r in covered
        self.n_double += pred.double is not None
        p = {"H": pred.p_home, "D": pred.p_draw, "A": pred.p_away}
        self.logloss += -math.log(max(p[r], 1e-12))
        self.brier += sum((p[k] - (k == r)) ** 2 for k in "HDA")
        self.exact += pred.score == (m.hg, m.ag)
        self.draws_called += pred.pick == "D"
        self.draws_hit += pred.pick == "D" and r == "D"
        self.base_home += r == "H"
        self.base_elo += base_elo_pick == r
        mk = market_probs(m.odds)
        if mk:
            self.n_market += 1
            self.base_market += "HDA"[max(range(3), key=lambda i: mk[i])] == r
        self.rows.append((m, pred))

    def summary(self) -> dict:
        n = max(self.n, 1)
        out = {
            "경기 수": self.n,
            "적중률(단일)": self.hit / n,
            "적중률(복수 포함)": self.hit_double / n,
            "복수 권장 비율": self.n_double / n,
            "로그 손실": self.logloss / n,
            "브라이어": self.brier / n,
            "정확 스코어": self.exact / n,
            "무 픽 수/적중": f"{self.draws_called}/{self.draws_hit}",
            "기준선: 항상 홈승": self.base_home / n,
            "기준선: Elo 우위팀": self.base_elo / n,
        }
        if self.n_market:
            out["기준선: 배당 1순위"] = self.base_market / self.n_market
        return out


def run(matches: list[Match], seasons: list[int], cfg: Config | None = None,
        big6_only: bool = True, verbose: bool = False) -> Score:
    cfg = cfg or Config.load()
    sc = Score()
    targets = [m for m in matches if m.played and m.season in seasons
               and (not big6_only or is_big6(m.home) or is_big6(m.away))]
    # 주 단위(월요일 시작)로 묶어 한 번 학습 후 그 주 경기를 예측
    weeks: dict[date, list[Match]] = {}
    for m in targets:
        wk = m.date - timedelta(days=m.date.weekday())
        weeks.setdefault(wk, []).append(m)
    for wk in sorted(weeks):
        pr = Predictor(matches, wk, cfg)
        for m in weeks[wk]:
            pred = pr.predict(m.date, m.home, m.away, m.odds)
            pe = pr.elo.probs(m.home, m.away)
            sc.add(m, pred, "HDA"[max(range(3), key=lambda i: pe[i])])
        if verbose:
            print(f"  {wk} {len(weeks[wk])}경기 누적 적중 {sc.hit}/{sc.n}")
    return sc


def format_summary(s: dict, title: str) -> str:
    lines = [f"■ {title}"]
    for k, v in s.items():
        lines.append(f"  {k:<14} {v:.3f}" if isinstance(v, float) else f"  {k:<14} {v}")
    return "\n".join(lines)


def seasons_label(seasons: list[int]) -> str:
    return ", ".join(season_label(s) for s in seasons)
