"""경기 외 정보(부상·징계·로테이션·전문가 픽·팬 여론) 반영.

정보는 context/*.json 에 경기별로 적는다(클로드가 웹에서 모으거나 사용자가 직접).
FPL(판타지 프리미어리그) 공식 API 의 선수 상태로 결장 정보를 자동으로 채울 수도 있다.

반영 방식 (모두 작게 시작하고, review 로 효과를 확인한 뒤 키운다)
  - 결장(injury/suspension/rotation): 그 팀 기대득점을 impact 만큼 줄인다.
      impact 는 -3(핵심 다수 결장) ~ 0, 1점당 기대득점 × exp(goal_per_point)
  - 전문가 픽(expert_pick): 픽 분포(H/D/A 표 수)를 w_expert 비율로 섞는다.
  - 팬 여론(fan_sentiment): 편향이 커서 기본 가중치 0. 기록만 하고 나중에 효과를 잰다.

과거 시점의 기사·부상 정보는 보관된 것이 없어 백테스트를 할 수 없다.
그래서 반영 전/후 확률을 모두 예측 기록에 남기고 review 로 비교한다.
"""
from __future__ import annotations

import json
import math
import urllib.request
from dataclasses import dataclass, field
from datetime import date, datetime
from pathlib import Path

from .teams import normalize

ROOT = Path(__file__).resolve().parent.parent
CONTEXT_DIR = ROOT / "context"
FPL_URL = "https://fantasy.premierleague.com/api/bootstrap-static/"

ABSENCE_TYPES = {"injury", "suspension", "rotation"}
TYPES = ABSENCE_TYPES | {"expert_pick", "fan_sentiment", "other"}


@dataclass
class Item:
    type: str
    side: str = ""          # "home" / "away" (결장·여론) — 전문가 픽은 비워도 됨
    impact: float = 0.0     # 결장: -3 ~ 0, 팬 여론: -1 ~ +1 (홈팀에 유리하면 +)
    pick: str = ""          # 전문가 픽: H/D/A
    source: str = ""        # 출처 URL (필수)
    note: str = ""
    area: str = ""          # 결장: "att"(공격수) / "def"(수비수·골키퍼) / ""(미드필더·미지정 = 반반)


@dataclass
class MatchContext:
    date: date
    home: str
    away: str
    items: list[Item] = field(default_factory=list)


@dataclass
class ContextWeights:
    goal_per_point: float = 0.06   # 결장 impact 1점당 기대득점 로그 변화 (−1점 ≈ −6%)
    w_expert: float = 0.10         # 전문가 픽 분포의 반영 비율
    w_fan: float = 0.0             # 팬 여론 반영 비율 (기록만)
    max_abs_impact: float = 3.0


def load_context(directory: Path = CONTEXT_DIR) -> list[MatchContext]:
    """context/*.json 을 모두 읽는다. 같은 경기(홈·원정·날짜 ±3일)는 항목을 합친다.
    FPL 자동 파일(source == "FPL")은 가장 최근 파일 하나만 쓴다(같은 부상이 중복 반영되지 않게)."""
    out: list[MatchContext] = []
    if not directory.exists():
        return out
    files = sorted(directory.glob("*.json"))
    fpl = [f for f in files if json.loads(f.read_text(encoding="utf-8")).get("source") == "FPL"]
    for f in files:
        if f in fpl and f != fpl[-1]:
            continue
        data = json.loads(f.read_text(encoding="utf-8"))
        for m in data.get("matches", []):
            home, away = normalize(m["home"]), normalize(m["away"])
            d = datetime.strptime(m["date"], "%Y-%m-%d").date()
            items = []
            for it in m.get("items", []):
                t = it.get("type", "other")
                if t not in TYPES:
                    raise ValueError(f"{f.name}: 알 수 없는 type '{t}' (가능: {sorted(TYPES)})")
                if not it.get("source"):
                    raise ValueError(f"{f.name}: {home}-{away} 항목에 source(출처)가 없습니다")
                area = it.get("area", "")
                if area not in ("", "att", "def"):
                    raise ValueError(f"{f.name}: area 는 att / def / 빈칸 중 하나여야 합니다")
                items.append(Item(t, it.get("side", ""), float(it.get("impact", 0) or 0),
                                  it.get("pick", ""), it["source"], it.get("note", ""), area))
            mc = find(out, d, home, away)
            if mc is None:
                mc = MatchContext(d, home, away)
                out.append(mc)
            mc.items.extend(items)
    return out


def find(ctxs: list[MatchContext], d: date, home: str, away: str, days: int = 3) -> MatchContext | None:
    for mc in ctxs:
        if mc.home == home and mc.away == away and abs((mc.date - d).days) <= days:
            return mc
    return None


def template(fixtures: list[tuple[date, str, str]]) -> dict:
    """클로드·사용자가 채울 빈 양식."""
    return {
        "made_on": date.today().isoformat(),
        "source": "manual",
        "guide": "type: injury|suspension|rotation|expert_pick|fan_sentiment|other. "
                 "결장 impact 는 -3~0 (핵심 1명 확실 결장 ≈ -1~-1.5), 팬 여론 impact 는 -1~+1 (홈 유리 +). "
                 "expert_pick 은 pick 에 H/D/A. 모든 항목에 source(URL) 필수.",
        "matches": [{"date": d.isoformat(), "home": h, "away": a, "items": []} for d, h, a in fixtures],
    }


def absence_impact(mc: MatchContext | None, side: str, cap: float = 3.0) -> tuple[float, float]:
    """(공격 손실, 수비 손실) — 둘 다 0 이하. 미드필더·미지정은 반씩 나눈다."""
    if not mc:
        return 0.0, 0.0
    att = dfn = 0.0
    for it in mc.items:
        if it.type not in ABSENCE_TYPES or it.side != side:
            continue
        if it.area == "att":
            att += it.impact
        elif it.area == "def":
            dfn += it.impact
        else:
            att += it.impact / 2
            dfn += it.impact / 2
    att, dfn = min(0.0, att), min(0.0, dfn)
    total = -(att + dfn)
    if total > cap:  # 팀 전체 손실이 상한을 넘으면 공·수 비율을 유지한 채 줄인다
        att, dfn = att * cap / total, dfn * cap / total
    return att, dfn


def adjust_rates(lam: float, nu: float, mc: MatchContext | None, w: ContextWeights) -> tuple[float, float]:
    """결장 정보로 기대득점 조정.
    공격 손실은 그 팀 득점을 줄이고, 수비 손실은 상대 득점을 늘린다."""
    ah, dh = absence_impact(mc, "home", w.max_abs_impact)
    aa, da = absence_impact(mc, "away", w.max_abs_impact)
    g = w.goal_per_point
    lam2 = lam * math.exp(g * ah - g * da)
    nu2 = nu * math.exp(g * aa - g * dh)
    return lam2, nu2


def expert_dist(mc: MatchContext | None) -> tuple[float, float, float] | None:
    if not mc:
        return None
    votes = [it.pick for it in mc.items if it.type == "expert_pick" and it.pick in ("H", "D", "A")]
    if not votes:
        return None
    # 표가 적을 때 한 표가 지나치게 세지 않도록 각 결과에 0.5표씩 깔아 둔다
    c = {k: votes.count(k) + 0.5 for k in "HDA"}
    s = sum(c.values())
    return c["H"] / s, c["D"] / s, c["A"] / s


def fan_shift(mc: MatchContext | None) -> float:
    if not mc:
        return 0.0
    xs = [max(-1.0, min(1.0, it.impact)) for it in mc.items if it.type == "fan_sentiment"]
    return sum(xs) / len(xs) if xs else 0.0


def apply_opinions(p: tuple[float, float, float], mc: MatchContext | None,
                   w: ContextWeights) -> tuple[float, float, float]:
    ph, pd, pa = p
    ex = expert_dist(mc)
    if ex and w.w_expert > 0:
        ph, pd, pa = ((1 - w.w_expert) * a + w.w_expert * b for a, b in zip((ph, pd, pa), ex))
    sh = fan_shift(mc) * w.w_fan
    if sh:
        move = sh * min(ph, pa)
        ph, pa = ph + move, pa - move
    s = ph + pd + pa
    return ph / s, pd / s, pa / s


def summary(mc: MatchContext | None) -> list[str]:
    if not mc or not mc.items:
        return []
    lines = []
    for it in mc.items:
        who = {"home": "홈", "away": "원정"}.get(it.side, "")
        extra = f" 픽 {it.pick}" if it.pick else (f" {it.impact:+g}" if it.impact else "")
        lines.append(f"[{it.type}{'·' + who if who else ''}{extra}] {it.note}  ({it.source})")
    return lines


# ---------------------------------------------------------------- FPL 자동 결장 정보

FPL_POS = {1: "GK", 2: "DEF", 3: "MID", 4: "FWD"}


def fetch_fpl(timeout: int = 30) -> dict:
    req = urllib.request.Request(FPL_URL, headers={"User-Agent": "big6-predictor/0.1"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read())


_MONTHS = {m: i for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}


def back_date(news: str, today: date) -> date | None:
    """'Expected back 27 Dec' / 'Suspended until 27 Dec' -> 복귀 날짜 (올해 또는 내년)."""
    import re
    m = re.search(r"(?:expected back|until)\s+(\d{1,2})\s+([a-z]{3})", news.lower())
    if not m or m.group(2) not in _MONTHS:
        return None
    day, mon = int(m.group(1)), _MONTHS[m.group(2)]
    # 연도가 없으므로 작년·올해·내년 중 오늘과 가장 가까운 날짜를 고른다.
    # 지난 날짜면 그대로 돌려준다(이미 복귀 → 이후 경기에는 반영되지 않음).
    cands = []
    for y in (today.year - 1, today.year, today.year + 1):
        try:
            cands.append(date(y, mon, day))
        except ValueError:
            pass
    return min(cands, key=lambda d: abs((d - today).days)) if cands else None


def fpl_absences(data: dict, today: date | None = None,
                 min_share: float = 0.04) -> dict[str, list[dict]]:
    """팀 -> [{name, impact, area, reason, back}] . 출전 확률이 낮은 선수의 팀 내 비중을 impact 로 바꾼다.

    선수 비중 = (출전 시간 × 0.5 + 총점 × 30) 의 팀 내 몫. 비중이 min_share 미만이면 무시.
    impact = −비중 × 10 × (결장 확률). 예) 팀 기여 15% 선수가 확실히 결장하면 −1.5.
    back: 뉴스에 복귀·징계 해제 날짜가 있으면 그 날짜(그날부터는 반영하지 않음).
    """
    today = today or date.today()
    teams = {t["id"]: normalize(t["name"]) for t in data.get("teams", [])}
    players = data.get("elements", [])
    weight: dict[int, float] = {}
    team_total: dict[str, float] = {}
    for p in players:
        mins = float(p.get("minutes") or 0)
        pts = max(float(p.get("total_points") or 0), 0.0)
        v = mins * 0.5 + pts * 30  # 출전 시간과 성과를 함께 본다
        weight[p["id"]] = v
        t = teams.get(p["team"], "")
        team_total[t] = team_total.get(t, 0.0) + v
    out: dict[str, list[dict]] = {}
    for p in players:
        t = teams.get(p["team"], "")
        chance = p.get("chance_of_playing_next_round")
        status = p.get("status", "a")
        if status == "a" and chance in (None, 100):
            continue
        miss = 1.0 - (chance if chance is not None else (0 if status in ("i", "s", "u", "n") else 50)) / 100
        if miss <= 0 or not team_total.get(t):
            continue
        share = weight[p["id"]] / team_total[t]
        if share < min_share:
            continue
        pos = FPL_POS.get(p.get("element_type"), "")
        news = p.get("news", "") or status
        out.setdefault(t, []).append({
            "name": p.get("web_name", str(p["id"])),
            "impact": round(-share * 10 * miss, 2),
            "area": {"GK": "def", "DEF": "def", "FWD": "att"}.get(pos, ""),
            "reason": f"{pos} {news}".strip(),
            "back": back_date(news, today),
        })
    return out


def fpl_context(fixtures: list[tuple[date, str, str]], data: dict, today: date | None = None,
                next_match: dict[str, date] | None = None) -> dict:
    """예측할 경기들에 FPL 결장 정보를 붙인 context JSON(dict) 을 만든다.

    복귀 날짜가 있으면 그 전 경기에만, 없으면 FPL 의 '다음 라운드' 정보이므로
    각 팀의 가장 가까운 경기에만 반영한다.
    """
    today = today or date.today()
    ab = fpl_absences(data, today)
    # 팀별 다음 경기 날짜: 리그 전체 일정(next_match)이 있으면 그것을, 없으면 넘겨받은 경기 목록을 쓴다
    first = dict(next_match or {})
    for d, home, away in sorted(fixtures):
        first.setdefault(home, d)
        first.setdefault(away, d)
    matches = []
    for d, home, away in fixtures:
        items = []
        for side, team in (("home", home), ("away", away)):
            for a in ab.get(team, []):
                if a["back"] is not None:
                    if d >= a["back"]:
                        continue
                elif d != first.get(team):
                    continue
                items.append({"type": "injury", "side": side, "impact": a["impact"], "area": a["area"],
                              "source": FPL_URL, "note": f"{a['name']} ({a['reason']})"})
        if items:
            matches.append({"date": d.isoformat(), "home": home, "away": away, "items": items})
    return {"made_on": today.isoformat(), "source": "FPL", "matches": matches}
