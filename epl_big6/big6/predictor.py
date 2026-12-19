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

from . import elo as elo_mod
from . import model as dc
from .data import Match
from .teams import is_big6

CONFIG_PATH = Path(__file__).resolve().parent.parent / "config.json"
LABEL = {"H": "승", "D": "무", "A": "패"}  # 홈팀 기준 (베트맨 승무패 표기)


@dataclass
class Config:
    xi: float = 0.0019          # 시간 가중 감쇠(1/일). 0.0019 ≈ 반감기 1년
    ridge: float = 1.0          # 팀 능력치 L2 벌점
    w_dc: float = 0.6           # Dixon-Coles 가중
    w_elo: float = 0.4          # Elo 가중
    w_market: float = 0.0       # 시장 배당 가중 (배당이 있을 때만)
    draw_min: float = 0.30      # '무' 픽을 고려할 최소 무승부 확률
    draw_gap: float = 0.06      # 승·패 확률 차이가 이보다 작으면 '무' 픽
    double_below: float = 0.50  # 최고 확률이 이보다 낮으면 복수 픽 추천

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
    confidence: str              # 상/중/하
    score: tuple[int, int]       # 픽과 일치하는 최빈 스코어
    top_scores: list[tuple[int, int, float]] = field(default_factory=list)
    parts: dict = field(default_factory=dict)  # 모델별 확률 (분석용)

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
    conf = "상" if top >= 0.60 else ("중" if top >= 0.48 else "하")
    return pick, double, conf


class Predictor:
    """as_of 시점까지의 데이터로 학습한 예측기."""

    def __init__(self, matches: list[Match], as_of: date, cfg: Config | None = None):
        self.cfg = cfg or Config.load()
        self.as_of = as_of
        self.dc = dc.fit(matches, as_of, xi=self.cfg.xi, ridge=self.cfg.ridge)
        self.elo = elo_mod.build(matches, as_of)

    def predict(self, d: date, home: str, away: str,
                odds: tuple[float, float, float] | None = None) -> Prediction:
        cfg = self.cfg
        lam, nu = self.dc.rates(home, away)
        M = dc.score_matrix(lam, nu, self.dc.rho)
        p_dc = dc.outcome_probs(M)
        p_elo = self.elo.probs(home, away)
        p_mk = market_probs(odds)
        parts = {"dc": p_dc, "elo": p_elo}
        comps = [(cfg.w_dc, p_dc), (cfg.w_elo, p_elo)]
        if p_mk and cfg.w_market > 0:
            parts["market"] = p_mk
            comps.append((cfg.w_market, p_mk))
        wsum = sum(w for w, _ in comps) or 1.0
        ph, pd, pa = (sum(w * p[i] for w, p in comps) / wsum for i in range(3))
        pick, double, conf = choose(ph, pd, pa, cfg)
        best = dc.top_scores(M, 1, result=pick)[0]
        return Prediction(d, home, away, ph, pd, pa, lam, nu, pick, double, conf,
                          (best[0], best[1]), dc.top_scores(M, 3), parts)


def big6_fixtures(matches: list[Match], start: date, end: date) -> list[Match]:
    return [m for m in matches if start <= m.date <= end and (is_big6(m.home) or is_big6(m.away))]
