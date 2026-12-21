"""The Odds API (api.the-odds-api.com) 에서 프리미어리그 피나클 배당을 받는다.

football-data.co.uk 는 2026-27 시즌부터 피나클 배당 열을 주지 않아, 예정 경기의 피나클 배당은 여기서 받는다.
- 키: 환경 변수 ODDS_API_KEY (the-odds-api.com 무료 키, 월 500 크레딧). 없으면 아무것도 하지 않는다.
- 한 번 받을 때 크레딧 3 (승무패·언더오버·핸디캡 3개 시장 × 북메이커 1곳).
- 받은 배당은 data/pinnacle_odds.json 에 경기별로 쌓는다 (킥오프 전 마지막 값). 커밋해서 남기면
  이번 시즌 지난 경기의 검증에도 피나클 배당을 쓸 수 있다.
"""
from __future__ import annotations

import json
import os
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from .teams import normalize

URL = "https://api.the-odds-api.com/v4/sports/soccer_epl/odds"
SCORES_URL = "https://api.the-odds-api.com/v4/sports/soccer_epl/scores"
ARCHIVE = Path(__file__).resolve().parent.parent / "data" / "pinnacle_odds.json"
# 끝난 경기 결과 (football-data.co.uk 가 늦게 갱신될 때 바로 채점하려고). 크레딧 2 (최근 3일).
SCORES = Path(__file__).resolve().parent.parent / "data" / "api_results.json"
UK = ZoneInfo("Europe/London")


def fetch(key: str, timeout: int = 30) -> tuple[list, dict]:
    """(경기 목록 JSON, 남은 크레딧 등 응답 헤더 일부). 키는 주소에만 쓰고 기록하지 않는다."""
    q = urllib.parse.urlencode({"apiKey": key, "bookmakers": "pinnacle", "markets": "h2h,totals,spreads",
                                "oddsFormat": "decimal", "dateFormat": "iso"})
    req = urllib.request.Request(f"{URL}?{q}", headers={"User-Agent": "big6-predictor"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        info = {k: r.headers.get(k) for k in ("x-requests-remaining", "x-requests-used", "x-requests-last")}
        return json.loads(r.read().decode("utf-8")), info


def parse(events: list) -> dict[str, dict]:
    """경기 키 'YYYY-MM-DD|홈|원정'(영국 날짜, 표준 팀 이름) -> 피나클 배당."""
    out = {}
    for ev in events:
        home, away = normalize(ev.get("home_team", "")), normalize(ev.get("away_team", ""))
        try:
            ko = datetime.fromisoformat(ev["commence_time"].replace("Z", "+00:00"))
        except (KeyError, ValueError):
            continue
        bk = next((b for b in ev.get("bookmakers", []) if b.get("key") == "pinnacle"), None)
        if not bk:
            continue
        rec = {"kickoff": ko.astimezone(timezone.utc).isoformat(), "updated": bk.get("last_update")}
        side = {home: "H", away: "A", "Draw": "D"}  # 결과 이름도 표준 이름으로 맞춰 비교한다

        def names_get(name):
            return side.get("Draw" if name == "Draw" else normalize(name or ""))
        for mk in bk.get("markets", []):
            oc = mk.get("outcomes", [])
            if mk.get("key") == "h2h":
                p = {names_get(o.get("name")): o.get("price") for o in oc}
                if all(p.get(k) for k in "HDA"):
                    rec["odds"] = [p["H"], p["D"], p["A"]]
            elif mk.get("key") == "totals":
                p = {o.get("name"): o.get("price") for o in oc if o.get("point") == 2.5}
                if p.get("Over") and p.get("Under"):
                    rec["ou25"] = [p["Over"], p["Under"]]
            elif mk.get("key") == "spreads":
                h = next((o for o in oc if names_get(o.get("name")) == "H"), None)
                a = next((o for o in oc if names_get(o.get("name")) == "A"), None)
                if h and a and h.get("point") is not None:
                    rec["ah"] = [h["point"], h["price"], a["price"]]
        if "odds" in rec:
            out[f"{ko.astimezone(UK).date().isoformat()}|{home}|{away}"] = rec
    return out


def load_archive(path: Path = ARCHIVE) -> dict[str, dict]:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def update_archive(new: dict[str, dict], now: datetime | None = None, path: Path = ARCHIVE) -> int:
    """킥오프 전에 받은 값만 덮어쓴다 (시작한 경기의 배당은 바꾸지 않는다). 바뀐 경기 수."""
    now = now or datetime.now(timezone.utc)
    arc = load_archive(path)
    n = 0
    for k, v in new.items():
        if datetime.fromisoformat(v["kickoff"]) > now:
            arc[k] = v
            n += 1
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(dict(sorted(arc.items())), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return n


def refresh(timeout: int = 30) -> str:
    """ODDS_API_KEY 가 있으면 받아서 보관함을 갱신하고 한 줄 요약을 돌려준다."""
    key = os.environ.get("ODDS_API_KEY", "").strip()
    if not key:
        return "피나클 배당: ODDS_API_KEY 가 없어 건너뜀 (해외 평균 배당 사용)"
    try:
        events, info = fetch(key, timeout)
    except Exception as e:  # 네트워크·키 오류는 예측을 막지 않는다
        msg = str(e).replace(key, "***")
        return f"피나클 배당: 받지 못함 ({msg}) — 해외 평균 배당 사용"
    got = parse(events)
    n = update_archive(got)
    return f"피나클 배당: {len(got)}경기 받음, {n}경기 갱신 (남은 크레딧 {info.get('x-requests-remaining')})"


def apply(matches, archive: dict[str, dict] | None = None) -> int:
    """보관함의 피나클 배당을 경기에 덮어쓴다 (승무패·2.5골·핸디캡). 덮어쓴 경기 수."""
    arc = load_archive() if archive is None else archive
    n = 0
    for m in matches:
        v = arc.get(f"{m.date.isoformat()}|{m.home}|{m.away}")
        if not v:
            continue
        m.odds = tuple(v["odds"])
        if v.get("ou25"):
            m.extra["ou25"] = tuple(v["ou25"])
        if v.get("ah"):
            m.extra["ah"] = tuple(v["ah"])
        m.extra["odds_src"] = "pinnacle"
        n += 1
    return n


# ---------------------------------------------------------------- 끝난 경기 결과

def fetch_scores(key: str, days: int = 3, timeout: int = 30) -> tuple[list, dict]:
    q = urllib.parse.urlencode({"apiKey": key, "daysFrom": days, "dateFormat": "iso"})
    req = urllib.request.Request(f"{SCORES_URL}?{q}", headers={"User-Agent": "big6-predictor"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        info = {k: r.headers.get(k) for k in ("x-requests-remaining", "x-requests-used", "x-requests-last")}
        return json.loads(r.read().decode("utf-8")), info


def parse_scores(events: list) -> dict[str, list[int]]:
    """끝난 경기만: 'YYYY-MM-DD|홈|원정'(영국 날짜) -> [홈 골, 원정 골]."""
    out = {}
    for ev in events:
        if not ev.get("completed"):
            continue
        home, away = normalize(ev.get("home_team", "")), normalize(ev.get("away_team", ""))
        try:
            ko = datetime.fromisoformat(ev["commence_time"].replace("Z", "+00:00"))
            sc = {normalize(x.get("name", "")): int(x["score"]) for x in ev.get("scores") or []}
        except (KeyError, ValueError, TypeError):
            continue
        if home in sc and away in sc:
            out[f"{ko.astimezone(UK).date().isoformat()}|{home}|{away}"] = [sc[home], sc[away]]
    return out


def load_scores(path: Path = SCORES) -> dict[str, list[int]]:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def pending_results(now: datetime | None = None) -> list[str]:
    """배당 보관함에 있는 경기 중 킥오프 2시간 이후~3일 안이고 결과가 아직 없는 경기 키."""
    now = now or datetime.now(timezone.utc)
    done = load_scores()
    out = []
    for k, v in load_archive().items():
        try:
            age = (now - datetime.fromisoformat(v["kickoff"])).total_seconds() / 3600
        except (KeyError, ValueError):
            continue
        if 2 <= age <= 72 and k not in done:
            out.append(k)
    return out


def refresh_scores(timeout: int = 30) -> str:
    key = os.environ.get("ODDS_API_KEY", "").strip()
    if not key:
        return "경기 결과(API): ODDS_API_KEY 가 없어 건너뜀"
    if not pending_results():
        return "경기 결과(API): 최근 3일 안에 끝나고 결과가 빈 경기가 없어 건너뜀 (크레딧 아낌)"
    try:
        events, info = fetch_scores(key, timeout=timeout)
    except Exception as e:
        return f"경기 결과(API): 받지 못함 ({str(e).replace(key, '***')})"
    got = parse_scores(events)
    arc = load_scores()
    n = sum(1 for k, v in got.items() if arc.get(k) != v)
    arc.update(got)
    SCORES.parent.mkdir(parents=True, exist_ok=True)
    SCORES.write_text(json.dumps(dict(sorted(arc.items())), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return f"경기 결과(API): 끝난 경기 {len(got)}개, 새로 {n}개 (남은 크레딧 {info.get('x-requests-remaining')})"


def score_matches(arc: dict[str, list[int]] | None = None):
    """보관한 API 결과를 Match 목록으로 (data.merge 의 한 출처)."""
    from .data import Match
    from datetime import date as _d
    arc = load_scores() if arc is None else arc
    out = []
    for k, (hg, ag) in arc.items():
        d, h, a = k.split("|")
        out.append(Match(_d.fromisoformat(d), h, a, hg, ag, "oddsapi"))
    return out
