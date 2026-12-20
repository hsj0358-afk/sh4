"""모델 결합과 승무패 추천.

확률 = Dixon-Coles·Elo·(있으면) 시장 배당 내재확률의 가중 평균.
추천:
  - 단일 픽: 가장 높은 결과. 단, 무승부 확률이 충분히 높고 승·패가 팽팽하면 '무'.
  - 복수 픽: 최고 확률이 낮으면 두 결과를 함께 추천(베트맨 승무패의 복수 마킹용).
  - 스코어: 단일 픽과 같은 결과 안에서 가장 그럴듯한 스코어 + 전체 상위 스코어.
"""
from __future__ import annotations

from dataclasses import dataclass, field, asdict
from datetime import date
import json
from pathlib import Path

import numpy as np

from . import elo as elo_mod
from . import context as ctx
from . import model as dc
from . import strategy
from .data import Match
from .teams import is_big6

CONFIG_PATH = Path(__file__).resolve().parent.parent / "config.json"
LABEL = {"H": "승", "D": "무", "A": "패"}  # 홈팀 기준 (베트맨 승무패 표기)


@dataclass
class Config:
    xi: float = 0.0019          # 시간 가중 감쇠(1/일). 0.0019 ≈ 반감기 1년
    ridge: float = 1.0          # 팀 능력치 L2 벌점
    w_dc: float = 0.6           # Dixon-Coles 가중 (모델끼리 결합)
    w_elo: float = 0.4          # Elo 가중
    market_share: float = 0.0   # 배당이 있을 때 최종 확률에서 시장 배당이 차지하는 비율(0~1)
    draw_min: float = 0.30      # '무' 픽을 고려할 최소 무승부 확률
    draw_gap: float = 0.06      # 승·패 확률 차이가 이보다 작으면 '무' 픽
    double_below: float = 0.60  # 최고 확률이 이보다 낮으면 복수 픽 추천 (= '확신' 등급 경계)
    match_totals: bool = True   # 시장 2.5골 배당이 있으면 스코어 행렬 골 수준을 맞춘다 (부가 유형용)
    margin_tilt: float = 0.07   # 큰 점수 차 승 확률을 줄이는 정도 (model.tilt_margin). 0 이면 끔
    # 스코어 행렬의 두 팀 득점률을 최종 확률·시장 2.5골에 직접 맞춘다 (끄면 팀 능력치 모델의 득점률 모양을 씀).
    # 빅6 1832경기(2017-18~): 점수 차 로그 손실 1.6727 → 1.6679, 회차 부트스트랩 95% 구간 [0.0007, 0.0091]
    market_rates: bool = True
    # 경기 외 정보(context/*.json) 반영 — 백테스트 불가, review 로 효과 확인 후 조정
    goal_per_point: float = 0.06  # 결장 impact 1점당 기대득점 로그 변화
    w_expert: float = 0.10        # 전문가 픽 분포 반영 비율
    w_fan: float = 0.0            # 팬 여론 반영 비율 (기본은 기록만)
    # 시장 배당이 있는 경기에도 결장·전문가 정보를 더할지. 배당은 공개된 결장 소식을 이미 담고,
    # 전문가 픽은 거의 늘 정배 쪽이라 더하면 정배 확률을 이중으로 올린다. 시장 확률을 날카롭게
    # 하는 보정은 시즌별 외표본 검증(빅6 1662경기)에서 나아지지 않았다 → 기본은 끔.
    context_with_market: bool = False

    @classmethod
    def load(cls, path: Path = CONFIG_PATH) -> "Config":
        if path.exists():
            d = json.loads(path.read_text(encoding="utf-8"))
            return cls(**{k: v for k, v in d.items() if k in cls.__dataclass_fields__})
        return cls()

    def save(self, path: Path = CONFIG_PATH) -> None:
        path.write_text(json.dumps(asdict(self), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


@dataclass
class Prediction:
    date: date
    home: str
    away: str
    p_home: float
    p_draw: float
    p_away: float
    xg_home: float
    xg_away: float
    pick: str                    # H/D/A
    double: str | None           # 예: "HD" (복수 픽 권장 시)
    confidence: str              # 등급: 확신/보통/접전 (strategy.tier)
    score: tuple[int, int]       # 픽과 일치하는 최빈 스코어
    top_scores: list[tuple[int, int, float]] = field(default_factory=list)
    parts: dict = field(default_factory=dict)  # 모델별 확률 (분석용)
    base: tuple[float, float, float] | None = None  # 경기 외 정보 반영 전 확률
    notes: list[str] = field(default_factory=list)  # 반영한 정보 요약
    matrix: object = field(default=None, repr=False)  # 최종 확률에 맞춘 스코어 행렬 (부가 유형 계산용)

    @property
    def probs(self) -> tuple[float, float, float]:
        return self.p_home, self.p_draw, self.p_away


def market_probs(odds: tuple[float, float, float] | None) -> tuple[float, float, float] | None:
    """배당 -> 내재확률 (마진 제거, 단순 정규화)."""
    if not odds:
        return None
    inv = [1 / o for o in odds]
    s = sum(inv)
    return tuple(x / s for x in inv)  # type: ignore[return-value]


def blend(p_dc, p_elo, p_mk, w_dc: float, w_elo: float, market_share: float) -> tuple[float, float, float]:
    """모델 확률 = Dixon-Coles·Elo 가중 평균. 배당이 있으면 그 결과와 시장 확률을
    market_share 비율로 섞는다. 배당이 없는 경기는 모델 확률만 쓴다."""
    ws = (w_dc + w_elo) or 1.0
    model = [(w_dc * p_dc[i] + w_elo * p_elo[i]) / ws for i in range(3)]
    if p_mk and market_share > 0:
        model = [(1 - market_share) * model[i] + market_share * p_mk[i] for i in range(3)]
    return model[0], model[1], model[2]


def choose(ph: float, pd: float, pa: float, cfg: Config) -> tuple[str, str | None, str]:
    probs = {"H": ph, "D": pd, "A": pa}
    pick = max(probs, key=probs.get)
    if pick != "D" and pd >= cfg.draw_min and abs(ph - pa) < cfg.draw_gap:
        pick = "D"
    ordered = sorted(probs, key=probs.get, reverse=True)
    top = probs[ordered[0]]
    double = None
    if top < cfg.double_below:
        pair = {pick, ordered[0] if ordered[0] != pick else ordered[1]}
        double = "".join(k for k in "HDA" if k in pair)
    conf = strategy.tier(top)
    return pick, double, conf


def market_under(ou25) -> float | None:
    """(오버, 언더) 배당 -> 마진을 뺀 2.5골 이하 확률."""
    if not ou25 or not all(ou25):
        return None
    o, u = 1 / ou25[0], 1 / ou25[1]
    return u / (o + u)


def _under25(M) -> float:
    n = len(M)
    return float(sum(M[i][j] for i in range(n) for j in range(n) if i + j <= 2) / M.sum())


def match_under(rates, rho, probs, target: float, lo: float = 0.4, hi: float = 2.5, tilt: float = 0.0):
    """두 팀 득점률에 같은 배수를 곱해, 승무패 확률에 맞춘 뒤의 2.5골 이하 확률이 시장과 같아지게 한다."""
    lam, nu = rates

    def mat(s):
        return dc.tilt_margin(dc.rescale(dc.score_matrix(lam * s, nu * s, rho), probs), tilt)
    if not (_under25(mat(hi)) <= target <= _under25(mat(lo))):
        return None
    for _ in range(40):
        mid = (lo + hi) / 2
        if _under25(mat(mid)) > target:
            lo = mid
        else:
            hi = mid
    return mat((lo + hi) / 2)


def implied_matrix(probs, rho: float, total: float, tilt: float = 0.0):
    """총 득점률 total 에서 두 팀 득점률 차이를 '홈승 - 원정승' 확률 차에 맞춘 행렬.
    점수 분포 모양을 팀 능력치 모델이 아니라 최종(시장) 확률에서 직접 만든다."""
    target = probs[0] - probs[2]

    def sup(M):
        return float(np.tril(M, -1).sum() - np.triu(M, 1).sum())
    lo, hi = -total + 1e-3, total - 1e-3
    if not (sup(dc.score_matrix((total + lo) / 2, (total - lo) / 2, rho)) <= target
            <= sup(dc.score_matrix((total + hi) / 2, (total - hi) / 2, rho))):
        return None  # 이 총 득점으로는 승-패 차를 맞출 수 없다 (총 득점이 너무 낮음)
    for _ in range(36):
        s = (lo + hi) / 2
        if sup(dc.score_matrix((total + s) / 2, (total - s) / 2, rho)) < target:
            lo = s
        else:
            hi = s
    s = (lo + hi) / 2
    return dc.tilt_margin(dc.rescale(dc.score_matrix((total + s) / 2, (total - s) / 2, rho), probs), tilt)


def implied_with_under(probs, rho: float, target: float, tilt: float = 0.0, lo: float = 1.0, hi: float = 5.0):
    """implied_matrix 의 총 득점률을 2.5골 이하 확률이 시장(target)과 같아지게 고른다. 못 맞추면 None."""
    while lo < hi and implied_matrix(probs, rho, lo, tilt) is None:  # 승-패 차를 맞출 수 있는 가장 낮은 총 득점부터
        lo += 0.25
    if implied_matrix(probs, rho, hi, tilt) is None or lo >= hi:
        return None
    if not (_under25(implied_matrix(probs, rho, hi, tilt)) <= target <= _under25(implied_matrix(probs, rho, lo, tilt))):
        return None
    for _ in range(30):
        mid = (lo + hi) / 2
        if _under25(implied_matrix(probs, rho, mid, tilt)) > target:
            lo = mid
        else:
            hi = mid
    return implied_matrix(probs, rho, (lo + hi) / 2, tilt)


class Predictor:
    """as_of 시점까지의 데이터로 학습한 예측기."""

    def __init__(self, matches: list[Match], as_of: date, cfg: Config | None = None):
        self.cfg = cfg or Config.load()
        self.as_of = as_of
        self.dc = dc.fit(matches, as_of, xi=self.cfg.xi, ridge=self.cfg.ridge)
        self.elo = elo_mod.build(matches, as_of)

    def predict(self, d: date, home: str, away: str,
                odds: tuple[float, float, float] | None = None, mc=None,
                ou25: tuple[float, float] | None = None) -> Prediction:
        """mc: context.MatchContext (경기 외 정보). 없으면 반영 전 = 반영 후.
        ou25: 시장의 2.5골 (오버, 언더) 배당. 있으면 스코어 행렬의 골 수준을 시장에 맞춘다
        (승무패 확률은 그대로, 핸디캡·언더오버 확률이 바뀐다)."""
        cfg = self.cfg
        lam, nu = self.dc.rates(home, away)
        M = dc.score_matrix(lam, nu, self.dc.rho)
        p_dc = dc.outcome_probs(M)
        p_elo = self.elo.probs(home, away)
        p_mk = market_probs(odds)
        parts = {"dc": p_dc, "elo": p_elo}
        if p_mk:
            parts["market"] = p_mk
        base = blend(p_dc, p_elo, p_mk, cfg.w_dc, cfg.w_elo, cfg.market_share)
        ph, pd, pa = base
        notes: list[str] = []
        use_ctx = mc is not None and mc.items and (p_mk is None or cfg.context_with_market)
        if mc is not None and mc.items:
            notes = ctx.summary(mc)
        if use_ctx:
            w = ctx.ContextWeights(cfg.goal_per_point, cfg.w_expert, cfg.w_fan)
            lam2, nu2 = ctx.adjust_rates(lam, nu, mc, w)
            M = dc.score_matrix(lam2, nu2, self.dc.rho)
            p_adj = dc.outcome_probs(M)
            # 결장 효과를 '우리 모델 확률이 변한 비율'로 최종 확률에도 적용 (배당 비중이 커도 반영되게)
            q = [base[i] * p_adj[i] / max(p_dc[i], 1e-9) for i in range(3)]
            s = sum(q)
            ph, pd, pa = ctx.apply_opinions((q[0] / s, q[1] / s, q[2] / s), mc, w)
        pick, double, conf = choose(ph, pd, pa, cfg)
        # 스코어는 최종 확률에 맞춘 행렬에서 고른다 (배당을 섞었을 때도 확률과 스코어가 어긋나지 않게)
        rates = (lam2, nu2) if use_ctx else (lam, nu)
        P = (ph, pd, pa)
        u_mk = market_under(ou25)
        if cfg.market_rates:
            # 득점률을 최종 확률(승-패 차)과 시장 2.5골 배당에 직접 맞춘다. 2.5골 배당이 없으면 총 득점은 팀 모델 값.
            Mf = implied_matrix(P, self.dc.rho, rates[0] + rates[1], cfg.margin_tilt)
            if Mf is None:  # 맞출 수 없으면 예전 방식 (팀 모델 모양)
                Mf = dc.tilt_margin(dc.rescale(M, P), cfg.margin_tilt)
            if u_mk is not None and cfg.match_totals:
                Mt = implied_with_under(P, self.dc.rho, u_mk, cfg.margin_tilt)
                if Mt is not None:
                    Mf = Mt
        else:
            Mf = dc.tilt_margin(dc.rescale(M, P), cfg.margin_tilt)
            if u_mk is not None and cfg.match_totals:
                Mt = match_under(rates, self.dc.rho, P, u_mk, tilt=cfg.margin_tilt)
                if Mt is not None:
                    Mf = Mt
        xh, xa = dc.expected_goals(Mf)
        best = dc.top_scores(Mf, 1, result=pick)[0]
        return Prediction(d, home, away, ph, pd, pa, xh, xa, pick, double, conf,
                          (best[0], best[1]), dc.top_scores(Mf, 3), parts, base, notes, Mf)


def big6_fixtures(matches: list[Match], start: date, end: date) -> list[Match]:
    return [m for m in matches if start <= m.date <= end and (is_big6(m.home) or is_big6(m.away))]
