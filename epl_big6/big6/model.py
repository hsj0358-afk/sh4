"""Dixon-Coles 포아송 모델 (시간 가중).

각 팀의 공격력(att)·수비력(def)과 홈 이점을 추정해
  홈 기대득점 λ = exp(μ + home + att[홈] − def[원정])
  원정 기대득점 ν = exp(μ + att[원정] − def[홈])
로 본다. 최근 경기일수록 가중치가 크다(weight = exp(−xi × 경과일수)).
저득점(0-0, 1-0, 0-1, 1-1) 보정 계수 rho 는 Dixon & Coles(1997) 방식.

scipy 없이 numpy 만으로 뉴턴법(IRLS)으로 푼다. 팀 수가 적어(30~40) 충분히 빠르다.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date

import numpy as np

from .data import Match, season_of

MAX_GOALS = 10


@dataclass
class DCParams:
    teams: list[str]
    mu: float
    home: float
    att: np.ndarray
    dfn: np.ndarray
    rho: float

    def index(self, team: str) -> int | None:
        try:
            return self.teams.index(team)
        except ValueError:
            return None

    def rates(self, home: str, away: str) -> tuple[float, float]:
        """두 팀의 기대득점. 학습 데이터에 없던 팀은 공격·수비 0(리그 평균)에서
        약간 낮춘 값(승격팀 가정)을 쓴다."""
        ih, ia = self.index(home), self.index(away)
        promoted_att, promoted_def = -0.25, -0.25
        ah = self.att[ih] if ih is not None else promoted_att
        dh = self.dfn[ih] if ih is not None else promoted_def
        aa = self.att[ia] if ia is not None else promoted_att
        da = self.dfn[ia] if ia is not None else promoted_def
        lam = float(np.exp(self.mu + self.home + ah - da))
        nu = float(np.exp(self.mu + aa - dh))
        return lam, nu


def _tau(x: np.ndarray, y: np.ndarray, lam, nu, rho: float) -> np.ndarray:
    t = np.ones_like(lam, dtype=float)
    t = np.where((x == 0) & (y == 0), 1 - lam * nu * rho, t)
    t = np.where((x == 0) & (y == 1), 1 + lam * rho, t)
    t = np.where((x == 1) & (y == 0), 1 + nu * rho, t)
    t = np.where((x == 1) & (y == 1), 1 - rho, t)
    return t


PROMOTED_PRIOR = -0.2  # 승격팀 공격·수비의 사전 평균(리그 평균보다 약함)


def fit(matches: list[Match], as_of: date, xi: float = 0.0019, ridge: float = 1.0,
        max_years: float = 4.0, iters: int = 25, promoted_prior: float = PROMOTED_PRIOR) -> DCParams:
    """as_of 이전에 끝난 경기만으로 학습한다(미래 정보 누출 방지).

    벌점(ridge)은 능력치를 사전 평균 쪽으로 당긴다. 사전 평균은 보통 0(리그 평균)이지만,
    as_of 가 속한 시즌 직전 시즌에 1부 경기가 없던 팀(승격팀)은 promoted_prior 를 쓴다.
    경기 수가 적은 승격팀이 리그 평균으로 과대평가되는 것을 막기 위해서다.
    """
    rows = [m for m in matches if m.played and m.date < as_of
            and (as_of - m.date).days <= max_years * 365.25]
    if not rows:
        raise ValueError("학습할 경기가 없습니다")
    teams = sorted({m.home for m in rows} | {m.away for m in rows})
    idx = {t: i for i, t in enumerate(teams)}
    T = len(teams)
    n = len(rows)
    age = np.array([(as_of - m.date).days for m in rows], dtype=float)
    w = np.exp(-xi * age)
    hi = np.array([idx[m.home] for m in rows])
    ai = np.array([idx[m.away] for m in rows])
    hg = np.array([m.hg for m in rows], dtype=float)
    ag = np.array([m.ag for m in rows], dtype=float)

    # 설계 행렬: [mu, home, att(T), def(T)]  — 행 2n개 (홈 득점, 원정 득점)
    p = 2 + 2 * T
    X = np.zeros((2 * n, p))
    r = np.arange(n)
    X[:n, 0] = 1
    X[:n, 1] = 1
    X[r, 2 + hi] = 1
    X[r, 2 + T + ai] = -1
    X[n + r, 0] = 1
    X[n + r, 2 + ai] = 1
    X[n + r, 2 + T + hi] = -1
    y = np.concatenate([hg, ag])
    ww = np.concatenate([w, w])

    pen = np.full(p, ridge)
    pen[:2] = 0.0  # 절편·홈 이점에는 벌점 없음
    cur = season_of(as_of)
    in_prev = {m.home for m in rows if season_of(m.date) == cur - 1}
    prior = np.zeros(p)
    for t, i in idx.items():
        if t not in in_prev:
            prior[2 + i] = prior[2 + T + i] = promoted_prior
    beta = prior.copy()
    beta[0] = np.log(max(y @ ww / ww.sum(), 0.1))
    for _ in range(iters):
        eta = np.clip(X @ beta, -10, 10)
        mu_ = np.exp(eta)
        grad = X.T @ (ww * (y - mu_)) - pen * (beta - prior)
        H = (X * (ww * mu_)[:, None]).T @ X + np.diag(pen)
        step = np.linalg.solve(H + 1e-9 * np.eye(p), grad)
        beta += step
        if np.max(np.abs(step)) < 1e-7:
            break

    mu, home = beta[0], beta[1]
    att, dfn = beta[2:2 + T], beta[2 + T:]
    lam = np.exp(mu + home + att[hi] - dfn[ai])
    nu = np.exp(mu + att[ai] - dfn[hi])
    # rho: 1차원 격자 탐색 (가중 로그우도 최대)
    best_rho, best_ll = 0.0, -np.inf
    for rho in np.linspace(-0.2, 0.15, 71):
        t = _tau(hg, ag, lam, nu, rho)
        if np.any(t <= 0):
            continue
        ll = float(np.sum(w * np.log(t)))
        if ll > best_ll:
            best_rho, best_ll = float(rho), ll
    return DCParams(teams, float(mu), float(home), att.copy(), dfn.copy(), best_rho)


def score_matrix(lam: float, nu: float, rho: float, max_goals: int = MAX_GOALS) -> np.ndarray:
    """M[i, j] = P(홈 i골, 원정 j골)"""
    g = np.arange(max_goals + 1)
    from math import factorial
    fact = np.array([factorial(k) for k in g], dtype=float)
    ph = np.exp(-lam) * lam ** g / fact
    pa = np.exp(-nu) * nu ** g / fact
    M = np.outer(ph, pa)
    xs, ys = np.meshgrid(g, g, indexing="ij")
    M = M * _tau(xs, ys, np.full_like(M, lam), np.full_like(M, nu), rho)
    M = np.clip(M, 0, None)
    return M / M.sum()


def outcome_probs(M: np.ndarray) -> tuple[float, float, float]:
    ph = float(np.tril(M, -1).sum())
    pd = float(np.trace(M))
    pa = float(np.triu(M, 1).sum())
    return ph, pd, pa


def rescale(M: np.ndarray, target: tuple[float, float, float]) -> np.ndarray:
    """스코어 행렬의 홈승·무·원정승 영역 합이 target(최종 확률)과 같아지도록
    영역별로 비율을 맞춘다. 영역 안의 스코어 분포 모양은 그대로 둔다."""
    cur = outcome_probs(M)
    out = M.copy()
    low = np.tril(np.ones_like(M, dtype=bool), -1)
    up = np.triu(np.ones_like(M, dtype=bool), 1)
    diag = np.eye(M.shape[0], dtype=bool)
    for mask, c, t in ((low, cur[0], target[0]), (diag, cur[1], target[1]), (up, cur[2], target[2])):
        if c > 0:
            out[mask] *= t / c
    return out / out.sum()


def tilt_margin(M: np.ndarray, k: float) -> np.ndarray:
    """이긴 쪽의 점수 차 분포를 조인다: 2골 차부터 한 골 늘 때마다 exp(-k) 배를 곱하고,
    홈승·원정승 영역 합은 그대로 둔다 (승무패 확률 불변). 포아송 행렬은 큰 점수 차 승을 과대,
    1골 차 승을 과소 추정한다 (빅6 1832경기: 4골 차 이상 예측 9.4% / 실제 8.3%, 1골 차 22.7% / 24.7%)."""
    if not k:
        return M
    g = np.arange(M.shape[0])
    d = g[:, None] - g[None, :]
    W = M * np.exp(-k * np.clip(np.abs(d) - 1, 0, None))
    out = M.copy()
    for mask in (d > 0, d < 0):
        t = W[mask].sum()
        if t > 0:
            out[mask] = W[mask] * (M[mask].sum() / t)
    return out / out.sum()


def expected_goals(M: np.ndarray) -> tuple[float, float]:
    g = np.arange(M.shape[0])
    return float(M.sum(axis=1) @ g), float(M.sum(axis=0) @ g)


def top_scores(M: np.ndarray, k: int = 3, result: str | None = None) -> list[tuple[int, int, float]]:
    """확률 높은 스코어 k개. result 를 주면 그 결과(H/D/A)에 맞는 스코어만."""
    cells = []
    for i in range(M.shape[0]):
        for j in range(M.shape[1]):
            r = "H" if i > j else ("A" if i < j else "D")
            if result is None or r == result:
                cells.append((i, j, float(M[i, j])))
    cells.sort(key=lambda c: -c[2])
    return cells[:k]
