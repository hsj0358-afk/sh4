"""리그 테이블과 팀 상세 지표 (앱 '전력' 탭).

football-data 경기 기록(xG·슈팅·유효슈팅·코너·카드)으로 이번 시즌 지표를 만든다.
"""
from __future__ import annotations

from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

from .data import Match

RES = {"W": "승", "D": "무", "L": "패"}


def _rows(m: Match, team: str):
    """팀 관점의 (득점, 실점, 홈 여부, 상대, 기록 dict(팀/상대))."""
    st = m.extra.get("st", {})
    home = m.home == team
    gf, ga = (m.hg, m.ag) if home else (m.ag, m.hg)
    a, b = ("H", "A") if home else ("A", "H")
    rec = {}
    for k, ka, kb in (("xg", f"{a}xG", f"{b}xG"), ("sh", f"{a}S", f"{b}S"), ("sot", f"{a}ST", f"{b}ST"),
                      ("cor", f"{a}C", f"{b}C"), ("yel", f"{a}Y", f"{b}Y"), ("red", f"{a}R", f"{b}R")):
        if ka in st and kb in st:
            rec[k] = st[ka]
            rec[k + "_a"] = st[kb]
    return gf, ga, home, (m.away if home else m.home), rec


def kickoff_utc(m: Match) -> str | None:
    """football-data 의 영국 시각(extra["t"])으로 만든 경기 시작 시각(UTC ISO). 모르면 None."""
    try:
        h, mi = map(int, m.extra["t"].split(":"))
        ko = datetime(m.date.year, m.date.month, m.date.day, h, mi, tzinfo=ZoneInfo("Europe/London"))
    except (KeyError, ValueError, OSError):  # ZoneInfoNotFoundError 는 KeyError
        return None
    return ko.astimezone(timezone.utc).isoformat()


def recent_kickoffs(matches: list[Match], today: date, days: int = 120) -> dict[str, str]:
    """앱이 끝난 경기를 한국 날짜로 보여 주는 데 쓰는 시작 시각 {날짜|홈|원정: UTC}."""
    out = {}
    for m in matches:
        if m.played and 0 <= (today - m.date).days <= days and (ko := kickoff_utc(m)):
            out[f"{m.date.isoformat()}|{m.home}|{m.away}"] = ko
    return out


def _res(gf, ga):
    return "W" if gf > ga else "D" if gf == ga else "L"


def build(matches: list[Match], season: int, today: date, elo=None) -> dict:
    played = sorted((m for m in matches if m.played and m.season == season and m.date <= today), key=lambda m: m.date)
    upcoming = sorted((m for m in matches if not m.played and m.season == season and m.date >= today), key=lambda m: m.date)
    teams = sorted({m.home for m in played} | {m.away for m in played} | {m.home for m in upcoming} | {m.away for m in upcoming})
    by = {t: [] for t in teams}
    for m in played:
        by[m.home].append(m)
        by[m.away].append(m)
    # 리그 테이블
    table = []
    for t in teams:
        w = d = l = gf = ga = 0
        for m in by[t]:
            f, a, *_ = _rows(m, t)
            gf += f
            ga += a
            r = _res(f, a)
            w += r == "W"
            d += r == "D"
            l += r == "L"
        form = [RES[_res(*_rows(m, t)[:2])] for m in by[t][-5:]]
        table.append({"team": t, "p": len(by[t]), "w": w, "d": d, "l": l, "gf": gf, "ga": ga,
                      "gd": gf - ga, "pts": 3 * w + d, "form": form})
    table.sort(key=lambda r: (-r["pts"], -r["gd"], -r["gf"], r["team"]))
    for i, r in enumerate(table, 1):
        r["rank"] = i
    rank = {r["team"]: r["rank"] for r in table}
    # 팀 상세
    detail = {}
    for t in teams:
        ms = by[t]
        n = len(ms) or 1
        agg: dict[str, float] = {}
        cnt: dict[str, int] = {}
        cs = btts = o25 = 0
        xgf = xga = nx = 0  # xG 가 있는 경기만의 득점·실점 (xG 와 같은 경기끼리 비교)
        split = {"home": [0, 0, 0, 0, 0, 0], "away": [0, 0, 0, 0, 0, 0]}  # 경기 승 무 패 득 실
        for m in ms:
            f, a, home, _, rec = _rows(m, t)
            for k, v in rec.items():
                agg[k] = agg.get(k, 0) + v
                cnt[k] = cnt.get(k, 0) + 1
            if "xg" in rec:
                nx, xgf, xga = nx + 1, xgf + f, xga + a
            cs += a == 0
            btts += f > 0 and a > 0
            o25 += f + a > 2.5
            sp = split["home" if home else "away"]
            r = _res(f, a)
            sp[0] += 1
            sp[1 + "WDL".index(r)] += 1
            sp[4] += f
            sp[5] += a
        per = {k: round(agg[k] / cnt[k], 2) for k in agg}
        per["gf"] = round(sum(_rows(m, t)[0] for m in ms) / n, 2)
        per["ga"] = round(sum(_rows(m, t)[1] for m in ms) / n, 2)
        if nx:
            per["gf_x"], per["ga_x"], per["n_x"] = round(xgf / nx, 2), round(xga / nx, 2), nx
        last = []
        for m in ms[-10:][::-1]:
            f, a, home, opp, rec = _rows(m, t)
            last.append({"date": m.date.isoformat(), "opp": opp, "venue": "H" if home else "A", "gf": f, "ga": a,
                         "res": RES[_res(f, a)], "xg": rec.get("xg"), "xga": rec.get("xg_a"),
                         "opp_rank": rank.get(opp)})
        nxt = next((m for m in upcoming if t in (m.home, m.away)), None)
        last_date = ms[-1].date if ms else None
        sched = {
            "last": last_date.isoformat() if last_date else None,
            "next": nxt.date.isoformat() if nxt else None,
            "next_opp": (nxt.away if nxt.home == t else nxt.home) if nxt else None,
            "next_venue": ("H" if nxt.home == t else "A") if nxt else None,
            "rest": (nxt.date - last_date).days if nxt and last_date else None,
            "n14": sum(1 for m in ms if 0 <= (today - m.date).days <= 14),
        }
        opp5 = [(_rows(m, t)[3]) for m in ms[-5:]]
        detail[t] = {
            "rank": rank.get(t), "per": per, "cs": round(cs / n, 3), "btts": round(btts / n, 3),
            "o25": round(o25 / n, 3), "home": split["home"], "away": split["away"], "last": last, "sched": sched,
            "opp5_rank": round(sum(rank.get(o, 10) for o in opp5) / len(opp5), 1) if opp5 else None,
            "elo": round(elo.get(t)) if elo else None,
        }
    # 지표별 리그 순위 (1 = 가장 좋음)
    keys = {"gf": True, "ga": False, "xg": True, "xg_a": False, "sh": True, "sh_a": False, "sot": True,
            "sot_a": False, "cor": True}
    for k, high in keys.items():
        vals = sorted(((d["per"].get(k), t) for t, d in detail.items() if d["per"].get(k) is not None),
                      key=lambda x: -x[0] if high else x[0])
        for i, (v, t) in enumerate(vals, 1):  # 같은 값은 공동 순위 (1, 1, 3 …)
            pos = i if i == 1 or v != vals[i - 2][0] else pos
            detail[t].setdefault("rk", {})[k] = pos
    return {"table": table, "detail": detail, "n_teams": len(teams)}


def recent_results(matches: list[Match], today: date, days: int = 120) -> list[dict]:
    """앱이 내 베팅을 채점하는 데 쓰는 최근 결과."""
    return [{"date": m.date.isoformat(), "home": m.home, "away": m.away, "hg": m.hg, "ag": m.ag}
            for m in sorted(matches, key=lambda m: m.date)
            if m.played and 0 <= (today - m.date).days <= days]
