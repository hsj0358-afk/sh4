"""Elo 레이팅 + 순서형 로짓으로 승/무/패 확률.

- 득점차 가중(World Football Elo 방식), 시즌이 바뀌면 평균 쪽으로 일부 회귀.
- 처음 보는 팀(승격팀)은 리그 평균보다 낮은 점수에서 시작.
- 레이팅 차이 -> (홈승, 무, 원정승) 변환은 순서형 로짓 계수를 과거 데이터로 맞춘다.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import date

import numpy as np

from .data import Match, season_of

BASE = 1500.0
NEW_TEAM = 1420.0


@dataclass
class Elo:
    k: float = 20.0
    home_adv: float = 55.0
    season_regress: float = 0.2
    ratings: dict[str, float] = field(default_factory=dict)
    last_season: int | None = None
    played_in: dict[str, int] = field(default_factory=dict)  # 팀별 마지막으로 뛴 시즌
    # 순서형 로짓 계수 (fit_outcome 으로 갱신)
    b: float = 1.0
    c1: float = -0.45  # 원정승 경계
    c2: float = 0.45   # 홈승 경계
    history: list[tuple[float, str]] = field(default_factory=list)  # (레이팅차, 결과) — 경기 전 기준

    def get(self, team: str) -> float:
        """현재 시즌 기준 레이팅. 직전 시즌에 1부에 없던 팀(승격팀)은 옛 점수 대신
        승격팀 기본값과 옛 점수 중 낮은 쪽을 쓴다."""
        r = self.ratings.get(team, NEW_TEAM)
        last = self.played_in.get(team)
        if self.last_season is not None and last is not None and last < self.last_season - 1:
            r = min(r, NEW_TEAM)
        return r

    def diff(self, home: str, away: str) -> float:
        return self.get(home) + self.home_adv - self.get(away)

    def _new_season(self, s: int) -> None:
        if self.last_season is not None and s != self.last_season:
            for t in self.ratings:
                self.ratings[t] = BASE + (self.ratings[t] - BASE) * (1 - self.season_regress)
        self.last_season = s

    def update(self, m: Match) -> None:
        if not m.played:
            return
        self._new_season(season_of(m.date))
        rh, ra = self.get(m.home), self.get(m.away)
        s = season_of(m.date)
        self.played_in[m.home] = self.played_in[m.away] = s
        dr = rh + self.home_adv - ra
        self.history.append((dr, m.result))
        exp_h = 1 / (1 + 10 ** (-dr / 400))
        score = 1.0 if m.hg > m.ag else (0.5 if m.hg == m.ag else 0.0)
        gd = abs(m.hg - m.ag)
        mult = 1.0 if gd <= 1 else (1.5 if gd == 2 else (11 + gd) / 8)
        delta = self.k * mult * (score - exp_h)
        self.ratings[m.home] = rh + delta
        self.ratings[m.away] = ra - delta

    # ---------------------------------------------- 확률 변환
    def probs_from_diff(self, dr: float) -> tuple[float, float, float]:
        z = self.b * dr / 100
        pa = _sig(self.c1 - z)
        ph = 1 - _sig(self.c2 - z)
        pd = max(1 - ph - pa, 1e-6)
        s = ph + pd + pa
        return ph / s, pd / s, pa / s

    def probs(self, home: str, away: str) -> tuple[float, float, float]:
        return self.probs_from_diff(self.diff(home, away))

    def fit_outcome(self, recent: int = 2000) -> None:
        """최근 경기들의 (경기 전 레이팅차, 결과) 로 순서형 로짓 계수를 맞춘다."""
        hist = self.history[-recent:]
        if len(hist) < 200:
            return
        dr = np.array([h[0] for h in hist]) / 100
        res = np.array([h[1] for h in hist])
        theta = np.array([self.b, self.c1, self.c2])

        def nll(t):
            b, c1, c2 = t
            if c2 <= c1:
                return 1e9
            z = b * dr
            pa = _sigv(c1 - z)
            ph = 1 - _sigv(c2 - z)
            pd = np.clip(1 - ph - pa, 1e-9, 1)
            p = np.where(res == "H", ph, np.where(res == "A", pa, pd))
            return -float(np.sum(np.log(np.clip(p, 1e-9, 1))))

        # 작은 문제라 수치 미분 경사하강으로 충분
        lr = 0.002
        cur = nll(theta)
        for _ in range(400):
            g = np.zeros(3)
            for i in range(3):
                e = np.zeros(3)
                e[i] = 1e-4
                g[i] = (nll(theta + e) - nll(theta - e)) / 2e-4
            cand = theta - lr * g / max(1.0, len(hist) / 1000)
            val = nll(cand)
            if val < cur:
                theta, cur = cand, val
                lr *= 1.1
            else:
                lr *= 0.5
                if lr < 1e-7:
                    break
        self.b, self.c1, self.c2 = map(float, theta)


def _sig(x: float) -> float:
    return 1 / (1 + math.exp(-x))


def _sigv(x):
    return 1 / (1 + np.exp(-x))


def build(matches: list[Match], as_of: date) -> Elo:
    """as_of 이전 경기로 레이팅을 쌓고 확률 변환 계수까지 맞춘 Elo."""
    e = Elo()
    for m in matches:
        if m.played and m.date < as_of:
            e.update(m)
    e._new_season(season_of(as_of))
    e.fit_outcome()
    return e
