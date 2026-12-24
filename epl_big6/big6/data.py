"""경기 데이터 수집·병합.

출처(우선순위 낮은 것 -> 높은 것, 같은 경기면 뒤의 것이 이긴다):
  1. openfootball (깃허브 공개 JSON) — 2015-16 시즌부터 결과·일정. 갱신이 늦을 수 있다.
  2. football-data.co.uk CSV — 결과 + 배당률. 보통 경기 다음 날 갱신.
  3. data/api_results.json — The Odds API 에서 받은 끝난 경기 결과 (경기 몇 시간 뒤).
  4. data/manual_results.csv — 사용자가 직접 넣는 결과(가장 우선).

같은 경기 판정: 프리미어리그는 한 시즌에 같은 홈·원정 조합이 한 번뿐이므로
(시즌, 홈, 원정) 을 키로 쓴다. 출처마다 날짜가 하루 어긋나도 중복되지 않는다.
"""
from __future__ import annotations

import csv
import io
import json
import urllib.request
from dataclasses import dataclass, field
from datetime import date, datetime
from pathlib import Path

from .teams import normalize

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
CACHE_DIR = DATA_DIR / "cache"
MANUAL_RESULTS = DATA_DIR / "manual_results.csv"

OPENFOOTBALL_URL = "https://raw.githubusercontent.com/openfootball/football.json/master/{season}/en.1.json"
FOOTBALL_DATA_URL = "https://www.football-data.co.uk/mmz4281/{code}/E0.csv"
# 앞으로 열릴 경기와 배당 (여러 리그가 섞여 있어 Div == E0 만 쓴다)
FOOTBALL_DATA_FIXTURES_URL = "https://www.football-data.co.uk/fixtures.csv"

FIRST_SEASON = 2015  # 2015-16


@dataclass
class Match:
    date: date
    home: str
    away: str
    hg: int | None = None  # 홈 득점 (None 이면 아직 안 한 경기)
    ag: int | None = None
    source: str = ""
    odds: tuple[float, float, float] | None = None  # 홈승/무/원정승 소수 배당
    extra: dict = field(default_factory=dict)

    @property
    def played(self) -> bool:
        return self.hg is not None and self.ag is not None

    @property
    def result(self) -> str | None:
        """'H'(홈승) / 'D'(무) / 'A'(원정승)"""
        if not self.played:
            return None
        return "H" if self.hg > self.ag else ("A" if self.hg < self.ag else "D")

    @property
    def season(self) -> int:
        return season_of(self.date)

    @property
    def key(self) -> tuple[int, str, str]:
        return (self.season, self.home, self.away)


def season_of(d: date) -> int:
    """시즌 시작 연도. 2026-12-19 -> 2026 (2026-27 시즌)."""
    return d.year if d.month >= 7 else d.year - 1


def season_label(start: int) -> str:
    return f"{start}-{str(start + 1)[-2:]}"


def current_season(today: date | None = None) -> int:
    return season_of(today or date.today())


# ---------------------------------------------------------------- 다운로드

_FAILED_HOSTS: set[str] = set()


def _fetch(url: str, timeout: int = 30) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "big6-predictor/0.1"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def _cached(url: str, path: Path, refresh: bool, offline: bool) -> bytes | None:
    """refresh=True 면 새로 받고, 실패하면 캐시를 쓴다. offline=True 면 캐시만."""
    if path.exists() and (offline or not refresh):
        return path.read_bytes()
    if offline:
        return None
    host = url.split("/")[2]
    if host in _FAILED_HOSTS:  # 같은 실행에서 이미 막힌 곳은 다시 시도하지 않는다
        return path.read_bytes() if path.exists() else None
    try:
        data = _fetch(url)
    except Exception as e:  # 네트워크 차단·404 등
        if getattr(e, "code", None) != 404:
            _FAILED_HOSTS.add(host)
            print(f"  [경고] {host} 에서 받지 못함 ({e.__class__.__name__}: {e}) — 캐시·다른 출처로 진행")
        if path.exists():
            return path.read_bytes()
        return None
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return data


# ---------------------------------------------------------------- openfootball

def parse_openfootball(raw: bytes) -> list[Match]:
    d = json.loads(raw)
    rows = d.get("matches", [])
    # 'score' 가 dict 면 확실한 결과. list([0,0]) 는 0-0 으로 보이지만 미래 경기
    # 자리표시와 구분이 안 되므로, dict 결과가 있는 마지막 날짜 이전 것만 인정한다.
    dict_dates = [r["date"] for r in rows if isinstance(r.get("score"), dict) and r["score"].get("ft")]
    last_sure = max(dict_dates) if dict_dates else ""
    out = []
    for r in rows:
        dt = datetime.strptime(r["date"], "%Y-%m-%d").date()
        hg = ag = None
        s = r.get("score")
        if isinstance(s, dict) and s.get("ft"):
            hg, ag = s["ft"][0], s["ft"][1]
        elif isinstance(s, list) and len(s) == 2 and r["date"] <= last_sure:
            hg, ag = s
        out.append(Match(dt, normalize(r["team1"]), normalize(r["team2"]), hg, ag, "openfootball",
                         extra={"round": r.get("round", "")}))
    return out


def load_openfootball(season: int, refresh: bool = False, offline: bool = False) -> list[Match]:
    lab = season_label(season)
    url = OPENFOOTBALL_URL.format(season=lab)
    # 지난 시즌은 바뀌지 않으므로 캐시를 그대로 쓰고, 진행 중 시즌만 새로 받는다
    raw = _cached(url, CACHE_DIR / f"openfootball_{lab}.json", refresh, offline)
    return parse_openfootball(raw) if raw else []


# ---------------------------------------------------------------- football-data.co.uk

def _line(x: str) -> float | None:
    """핸디캡 기준점 (음수·0 허용, 0.25 단위)."""
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    return v if abs(v * 4 - round(v * 4)) < 1e-9 and abs(v) <= 6 else None


def _f(x: str) -> float | None:
    try:
        v = float(x)
        return v if v > 1.0 else None
    except (TypeError, ValueError):
        return None


def parse_football_data(raw: bytes) -> list[Match]:
    text = raw.decode("utf-8-sig", errors="replace")
    out = []
    for r in csv.DictReader(io.StringIO(text)):
        if not r.get("HomeTeam") or not r.get("Date"):
            continue
        if r.get("Div", "E0").strip() != "E0":  # 프리미어리그만
            continue
        ds = r["Date"].strip()
        dt = None
        for fmt in ("%d/%m/%Y", "%d/%m/%y"):
            try:
                dt = datetime.strptime(ds, fmt).date()
                break
            except ValueError:
                pass
        if dt is None:
            continue
        try:
            hg, ag = int(r["FTHG"]), int(r["FTAG"])
        except (KeyError, TypeError, ValueError):
            hg = ag = None
        odds = None
        # 피나클 -> 평균 배당 -> bet365 순으로 있는 것을 쓴다 (경기 전 배당). 피나클은 마진이 작고 가장 정확한 편
        for h, d_, a in (("PSH", "PSD", "PSA"), ("AvgH", "AvgD", "AvgA"), ("B365H", "B365D", "B365A")):
            trio = (_f(r.get(h)), _f(r.get(d_)), _f(r.get(a)))
            if all(trio):
                odds = trio  # type: ignore[assignment]
                break
        extra = {}
        st = {}
        for k in ("HxG", "AxG", "HS", "AS", "HST", "AST", "HC", "AC", "HY", "AY", "HR", "AR", "HTHG", "HTAG"):
            try:
                st[k] = float(r[k])
            except (KeyError, TypeError, ValueError):
                pass
        if (r.get("Time") or "").strip():
            extra["t"] = r["Time"].strip()  # 경기 시작 (영국 시각)
        if st:
            extra["st"] = st  # 경기 기록 (xG·슈팅·유효슈팅·코너·카드·전반 득점)
        for o, u in (("P>2.5", "P<2.5"), ("Avg>2.5", "Avg<2.5"), ("B365>2.5", "B365<2.5")):
            pair = (_f(r.get(o)), _f(r.get(u)))
            if all(pair):
                extra["ou25"] = pair  # (오버, 언더) 2.5골 배당
                break
        for hh, oh, oa in (("AHh", "PAHH", "PAHA"), ("AHh", "AvgAHH", "AvgAHA"), ("AHh", "B365AHH", "B365AHA")):
            trio = (_line(r.get(hh)), _f(r.get(oh)), _f(r.get(oa)))
            if trio[1] and trio[2] and trio[0] is not None:
                extra["ah"] = trio  # (홈 핸디캡, 홈 배당, 원정 배당) — 검증용. 행렬을 여기에 맞추면 과거 핸디캡 예측이 나빠져 쓰지 않는다
                break
        out.append(Match(dt, normalize(r["HomeTeam"]), normalize(r["AwayTeam"]), hg, ag,
                         "football-data", odds=odds, extra=extra))
    return out


def load_football_data(season: int, refresh: bool = False, offline: bool = False) -> list[Match]:
    code = f"{str(season)[-2:]}{str(season + 1)[-2:]}"
    raw = _cached(FOOTBALL_DATA_URL.format(code=code), CACHE_DIR / f"football-data_{code}.csv",
                  refresh, offline)
    return parse_football_data(raw) if raw else []


# ---------------------------------------------------------------- 수동 입력

def load_manual(path: Path = MANUAL_RESULTS) -> list[Match]:
    """date,home,away,hg,ag 형식. 팀 이름은 한글·영문 아무거나."""
    if not path.exists():
        return []
    out = []
    with path.open(encoding="utf-8-sig") as f:
        for r in csv.DictReader(line for line in f if not line.lstrip().startswith("#")):
            if not r.get("date"):
                continue
            hg = r.get("hg", "").strip()
            ag = r.get("ag", "").strip()
            out.append(Match(datetime.strptime(r["date"].strip(), "%Y-%m-%d").date(),
                             normalize(r["home"]), normalize(r["away"]),
                             int(hg) if hg else None, int(ag) if ag else None, "manual"))
    return out


# ---------------------------------------------------------------- 병합

def merge(*sources: list[Match]) -> list[Match]:
    """뒤에 오는 출처가 우선. 단, 결과 없는 행이 결과 있는 행을 덮지는 않는다."""
    table: dict[tuple, Match] = {}
    for src in sources:
        for m in src:
            old = table.get(m.key)
            if old is None:
                table[m.key] = m
                continue
            new = Match(m.date, m.home, m.away,
                        m.hg if m.played else old.hg, m.ag if m.played else old.ag,
                        m.source if m.played else old.source,
                        m.odds or old.odds, {**old.extra, **m.extra})
            table[m.key] = new
    return sorted(table.values(), key=lambda x: (x.date, x.home))


def load_all(first_season: int = FIRST_SEASON, refresh: bool = False, offline: bool = False,
             today: date | None = None, use_football_data: bool = True) -> list[Match]:
    cur = current_season(today)
    of, fd = [], []
    for s in range(first_season, cur + 1):
        live = s == cur  # 진행 중 시즌만 새로 받는다
        of += load_openfootball(s, refresh=refresh and live, offline=offline)
        if use_football_data:
            fd += load_football_data(s, refresh=refresh and live, offline=offline)
    upcoming = []
    if use_football_data:
        raw = _cached(FOOTBALL_DATA_FIXTURES_URL, CACHE_DIR / "football-data_fixtures.csv",
                      refresh=True, offline=offline)
        # 결과가 없는 행만 '배당이 붙은 예정 경기'로 쓴다
        upcoming = [m for m in parse_football_data(raw) if not m.played] if raw else []
    from . import oddsapi  # 받아 둔 피나클 배당(data/pinnacle_odds.json)이 있으면 그것을 쓴다
    # API 결과(data/api_results.json)는 football-data 보다 빠르다. 직접 넣은 결과가 가장 우선.
    ms = merge(of, fd, upcoming, oddsapi.score_matches(), load_manual())
    oddsapi.apply(ms)
    return ms
