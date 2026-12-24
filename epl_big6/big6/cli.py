"""명령줄 진입점.

  python -m big6 update                     최신 결과 받기
  python -m big6 predict                    앞으로 7일간 빅6 경기 예측
  python -m big6 predict --fixtures fixtures/round.csv   베트맨 회차 경기 직접 입력
  python -m big6 backtest                   과거 시즌 적중률
  python -m big6 tune                       가중치·무승부 기준 조정 후 config.json 저장
  python -m big6 review                     저장한 예측과 실제 결과 비교
  python -m big6 ratings                    빅6 전력 지표
  python -m big6 export                     모바일 앱 데이터(app/data.json) 만들기
"""
from __future__ import annotations

import argparse
import csv
import itertools
import math
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from . import backtest as bt
from . import context as ctx
from . import simulate, strategy, teamstats
from .data import DATA_DIR, Match, current_season, load_all, season_label
from .predictor import LABEL, Config, Predictor, big6_fixtures, blend, choose
from .teams import BIG6, TEAM_KO, is_big6, label, normalize, team_aliases

JOURNAL_DIR = DATA_DIR / "predictions"


def _d(s: str) -> date:
    return datetime.strptime(s, "%Y-%m-%d").date()


def _today(args) -> date:
    return _d(args.today) if getattr(args, "today", None) else date.today()


def _load(args) -> list[Match]:
    return load_all(refresh=getattr(args, "refresh", False), offline=getattr(args, "offline", False),
                    today=_today(args))


# ---------------------------------------------------------------- update
def cmd_update(args) -> None:
    from . import oddsapi
    print(oddsapi.refresh())
    print(oddsapi.refresh_scores())
    ms = load_all(refresh=True, today=_today(args))
    cur = current_season(_today(args))
    played = [m for m in ms if m.season == cur and m.played]
    print(f"{season_label(cur)} 시즌 결과 {len(played)}경기 보유")
    for src in ("openfootball", "football-data", "manual"):
        ds = [m.date for m in played if m.source == src]
        if ds:
            print(f"  {src:<14} 마지막 결과 {max(ds)} ({len(ds)}경기)")
    if played:
        last = max(m.date for m in played)
        gap = (_today(args) - last).days
        if gap > 10:
            print(f"  [주의] 마지막 결과가 {gap}일 전입니다. 최근 결과가 빠져 있으면 예측이 부정확합니다.")
            print("         data/manual_results.csv 에 최근 결과를 넣거나 football-data.co.uk 접속을 허용하세요.")


# ---------------------------------------------------------------- predict
def read_fixtures(path: Path) -> list[Match]:
    """회차 CSV. 배당 열(odds_h/d/a)은 실제로 받는 배당(베트맨 등)으로만 쓴다: extra['payout'].
    확률 계산용 시장 배당은 _with_market 이 해외 평균 배당에서 채운다."""
    out = []
    with path.open(encoding="utf-8-sig") as f:
        for r in csv.DictReader(line for line in f if not line.lstrip().startswith("#")):
            if not r.get("home"):
                continue
            extra = {}
            try:
                extra["payout"] = (float(r["odds_h"]), float(r["odds_d"]), float(r["odds_a"]))
            except (KeyError, TypeError, ValueError):
                pass
            if r.get("no"):
                extra["no"] = r["no"].strip()
            out.append(Match(_d(r["date"].strip()), normalize(r["home"]), normalize(r["away"]),
                             source="fixtures", extra=extra))
    return out


def read_markets(path: Path) -> dict:
    """회차 부가 유형 CSV -> {(홈, 원정): [(번호, 유형, 기준점, 배당들)]}."""
    out: dict = {}
    if not path.exists():
        return out
    with path.open(encoding="utf-8-sig") as f:
        for r in csv.DictReader(line for line in f if not line.lstrip().startswith("#")):
            if not r.get("home") or r.get("market") not in ("H", "U", "S"):
                continue
            odds = tuple(_float(r.get(k)) for k in ("odds_1", "odds_2", "odds_3"))
            if r["market"] != "H":
                odds = odds[:2]
            line = _float(r.get("line"))
            out.setdefault((normalize(r["home"]), normalize(r["away"])), []).append(
                (r.get("no", "").strip(), r["market"], line, odds))
    return out


def latest_fixtures(today, folder: Path | None = None, ms: list[Match] | None = None) -> str | None:
    """아직 끝나지 않은 경기가 든 가장 최근 회차 파일. ms(결과 포함 경기 목록)를 주면
    모든 경기의 결과가 들어온 회차는 고르지 않는다 (날짜만 보면 한국 시각 때문에 하루 더 남는다)."""
    folder = folder or DATA_DIR.parent / "fixtures"
    best = None
    for f in sorted(folder.glob("*.csv")):
        if f.stem.endswith("_markets") or f.stem.startswith("example"):
            continue
        try:
            fx = read_fixtures(f)
        except Exception:
            continue
        ds = [m.date for m in fx]
        if ms is not None and fx and all(_played_twin(m, ms) for m in fx):
            continue
        if ds and max(ds) >= today - timedelta(days=1) and (best is None or max(ds) > best[0]):
            best = (max(ds), str(f))
    return best[1] if best else None


def _round_info(path) -> dict | None:
    """회차 파일 이름(260150.csv = 26년 150회차)으로 앱 상단에 보일 회차를 만든다."""
    stem = Path(path).stem if path else ""
    if len(stem) == 6 and stem.isdigit():
        return {"id": stem, "label": f"{int(stem[2:])}회차"}
    return None


def load_proto_round(path: Path | None = None) -> dict | None:
    """기사로 확인한 프로토 승부식 회차 {no, open, close, source}. 앱이 다음 회차를 셀 때 기준으로 쓴다.
    주 3회차 규칙(월~화·수~목·금~일)에 맞지 않거나 잘못 적힌 값은 쓰지 않는다."""
    import json as _json
    path = path or DATA_DIR / "proto_round.json"
    try:
        r = _json.loads(path.read_text(encoding="utf-8"))
        no, o, c = int(r["no"]), date.fromisoformat(r["open"]), date.fromisoformat(r["close"])
    except (OSError, ValueError, KeyError, TypeError):
        return None
    if no < 1 or {0: 1, 2: 1, 4: 2}.get(o.weekday()) != (c - o).days:
        print(f"프로토 회차 파일이 주 3회차 규칙과 달라 쓰지 않음: {r}")
        return None
    return {"no": no, "open": o.isoformat(), "source": r.get("source", "")}


def _float(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _played_twin(m: Match, ms: list[Match], days: int = 2):
    """같은 대진(±days 일)의 끝난 경기."""
    return next((x for x in ms if x.home == m.home and x.away == m.away and x.played
                 and abs((x.date - m.date).days) <= days), None)


def _with_market(fx: list[Match], ms: list[Match], days: int = 2) -> list[Match]:
    """회차 경기에 같은 대진(±days 일)의 시장 배당과 영국 날짜를 붙인다.
    베트맨 날짜는 한국 시각이라 하루 늦을 수 있다. 이미 끝난 경기도 붙이고(킥오프 전 배당 그대로)
    결과를 extra["result"] 에 남긴다 — 예전에는 끝난 경기를 못 찾아 시장 배당 없이 모델 확률만 썼다."""
    out = []
    for m in fx:
        cand = [x for x in ms if x.home == m.home and x.away == m.away
                and abs((x.date - m.date).days) <= days]
        if cand:
            x = min(cand, key=lambda x: (x.played, abs((x.date - m.date).days)))
            extra = {**x.extra, **m.extra}
            if x.played:
                extra["result"] = (x.hg, x.ag)
            out.append(Match(x.date, m.home, m.away, odds=x.odds, source="fixtures", extra=extra))
        else:
            out.append(m)
    return out


def _pct(p: float) -> str:
    return f"{p * 100:4.0f}%"


def print_predictions(preds) -> None:
    for p in preds:
        dbl = f" / 복수: {'+'.join(LABEL[k] for k in p.double)}" if p.double else ""
        changed = p.base and max(abs(a - b) for a, b in zip(p.base, p.probs)) > 0.005
        tops = ", ".join(f"{i}-{j}({q * 100:.0f}%)" for i, j, q in p.top_scores)
        print(f"\n{p.date}  {label(p.home)}  vs  {label(p.away)}")
        print(f"  확률  승 {_pct(p.p_home)} | 무 {_pct(p.p_draw)} | 패 {_pct(p.p_away)}   "
              f"기대득점 {p.xg_home:.2f} : {p.xg_away:.2f}")
        print(f"  [{p.confidence}] 권장 {strategy.ADVICE[p.confidence]} 마킹 · 추천 {LABEL[p.pick]}{dbl}   "
              f"추천 스코어 {p.score[0]}-{p.score[1]}")
        if changed:
            print(f"  정보 반영 전  승 {_pct(p.base[0])} | 무 {_pct(p.base[1])} | 패 {_pct(p.base[2])}")
        print(f"  상위 스코어  {tops}")
        parts = "  ".join(f"{k}=" + "/".join(f"{x * 100:.0f}" for x in v) for k, v in p.parts.items())
        print(f"  모델별(승/무/패 %)  {parts}")
        for n in p.notes:
            print(f"  · {n}")


def _odds_lookup(fx: list[Match]):
    """픽 결과의 배당: 회차 CSV 의 실제 배당(베트맨)이 있으면 그것, 없으면 시장 평균 배당."""
    table = {(m.date, m.home, m.away): (m.extra.get("payout") or m.odds) for m in fx}

    def odds_of(p):
        o = table.get((p.date, p.home, p.away))
        return o["HDA".index(p.pick)] if o else None
    return odds_of


def print_combos(rounds: list[dict]) -> None:
    for r in rounds:
        print(f"\n■ {r['round']} 라운드 단일 픽 조합 (빅6 {r['n_matches']}경기 중 확신 {r['n_sure']}경기)")
        if not r["options"]:
            print("  확신 등급 경기가 2개 미만이라 조합을 만들지 않습니다.")
        for o in r["options"]:
            legs = " + ".join(f"{label(l['home'])}-{label(l['away'])} {LABEL[l['pick']]}" for l in o["legs"])
            fair = " (일부 공정 배당)" if o["fair_odds"] else ""
            print(f"  {o['k']}경기: 적중 확률 {o['prob'] * 100:.0f}% · 조합 배당 {o['odds']:.2f}{fair} "
                  f"· 기대 회수 {o['prob'] * o['odds'] * 100:.0f}%  {legs}")


JOURNAL_FIELDS = ["made_on", "date", "home", "away", "p_home", "p_draw", "p_away",
                  "pick", "double", "confidence", "score", "xg_home", "xg_away",
                  "base_home", "base_draw", "base_away", "n_context"]


def save_journal(preds, path: Path) -> None:
    """예측을 날짜별 CSV 에 덧붙인다. 기존 파일의 열이 다르면(예전 형식) 새 열로 다시 쓴다."""
    path.parent.mkdir(parents=True, exist_ok=True)
    old_rows: list[dict] = []
    rewrite = False
    if path.exists():
        with path.open(encoding="utf-8") as f:
            rd = csv.DictReader(f)
            if rd.fieldnames != JOURNAL_FIELDS:
                rewrite = True
                old_rows = list(rd)
    new_rows = [{
        "made_on": date.today().isoformat(), "date": p.date.isoformat(), "home": p.home, "away": p.away,
        "p_home": f"{p.p_home:.4f}", "p_draw": f"{p.p_draw:.4f}", "p_away": f"{p.p_away:.4f}",
        "pick": p.pick, "double": p.double or "", "confidence": p.confidence,
        "score": f"{p.score[0]}-{p.score[1]}", "xg_home": f"{p.xg_home:.2f}", "xg_away": f"{p.xg_away:.2f}",
        "base_home": f"{(p.base or p.probs)[0]:.4f}", "base_draw": f"{(p.base or p.probs)[1]:.4f}",
        "base_away": f"{(p.base or p.probs)[2]:.4f}", "n_context": len(p.notes),
    } for p in preds]
    mode = "w" if (rewrite or not path.exists()) else "a"
    with path.open(mode, encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=JOURNAL_FIELDS, restval="")
        if mode == "w":
            w.writeheader()
            for r in old_rows:  # 예전 행: 없는 열은 빈칸 (review 는 빈 base 를 반영 후 확률로 본다)
                w.writerow({k: r.get(k, "") for k in JOURNAL_FIELDS})
        w.writerows(new_rows)


def cmd_predict(args) -> None:
    ms = _load(args)
    today = _today(args)
    if args.fixtures:
        fx = _with_market([m for m in read_fixtures(Path(args.fixtures))
                           if args.all or is_big6(m.home) or is_big6(m.away)], ms)
    else:
        start = _d(args.start) if args.start else today
        end = _d(args.end) if args.end else start + timedelta(days=args.days)
        fx = [m for m in big6_fixtures(ms, start, end) if not m.played]
    if not fx:
        print("예측할 빅6 경기가 없습니다. --fixtures 로 회차 경기를 넣거나 기간(--days)을 늘려 보세요.")
        return
    last = max((m.date for m in ms if m.played), default=None)
    if last and (today - last).days > 10:
        print(f"[주의] 학습 데이터의 마지막 결과가 {last} 입니다({(today - last).days}일 전). "
              "최근 결과를 넣으면 더 정확해집니다 (python -m big6 update / data/manual_results.csv).")
    # 오늘 이전 결과로 학습. 이미 지난 날짜의 경기를 넣었으면 그 날짜 이전 결과만 쓴다(정보 누출 방지)
    pr = Predictor(ms, min(today, min(m.date for m in fx)))
    known = set(pr.dc.teams)
    for t in sorted({m.home for m in fx} | {m.away for m in fx}):
        if t not in known:
            print(f"[주의] '{t}' 는 최근 4년 데이터에 없는 팀입니다. 승격팀이 아니라면 이름을 확인하세요 "
                  "(big6/teams.py 별칭 목록).")
    ctxs = [] if args.no_context else ctx.load_context()
    preds = [pr.predict(m.date, m.home, m.away, m.odds, ctx.find(ctxs, m.date, m.home, m.away),
                        m.extra.get("ou25"))
             for m in fx]
    print_predictions(preds)
    print_combos(strategy.combos(preds, _odds_lookup(fx)))
    if not args.no_save:
        path = JOURNAL_DIR / f"{today.isoformat()}.csv"
        save_journal(preds, path)
        print(f"\n예측 기록 저장: {path.relative_to(DATA_DIR.parent)}")


# ---------------------------------------------------------------- backtest / tune
def _seasons(arg: list[int] | None, default: list[int]) -> list[int]:
    if not arg:
        return default
    return list(range(arg[0], arg[1] + 1)) if len(arg) == 2 else arg


def cmd_backtest(args) -> None:
    ms = _load(args)
    cur = current_season(_today(args))
    seasons = _seasons(args.seasons, [cur - 5, cur - 4, cur - 3, cur - 2, cur - 1])
    cfg = Config.load()
    sc = bt.run(ms, seasons, cfg, big6_only=not args.all, verbose=args.verbose)
    print(bt.format_summary(sc.summary(), f"백테스트 {bt.seasons_label(seasons)} "
                            f"({'전체' if args.all else '빅6'} 경기)"))


def _eval_rows(rows, w_dc, w_elo, share, draw_min, draw_gap, cfg) -> tuple[float, float]:
    ll = hit = 0.0
    c = Config(**{**cfg.__dict__, "draw_min": draw_min, "draw_gap": draw_gap})
    for m, p in rows:
        q = blend(p.parts["dc"], p.parts["elo"], p.parts.get("market"), w_dc, w_elo, share)
        r = "HDA".index(m.result)
        ll += -math.log(max(q[r], 1e-12))
        hit += choose(*q, c)[0] == m.result
    return ll / len(rows), hit / len(rows)


def cmd_tune(args) -> None:
    """학습 구간에서 고르고, 검증 구간에서 따로 확인한다(과적합 점검).

    1단계: 시간 감쇠 xi, Dixon-Coles·Elo 가중 — 배당 없이 로그 손실 기준
    2단계: 배당 반영 비율 market_share — 배당 있는 경기의 로그 손실 기준
    3단계: 무승부 픽 기준 — 적중률 기준
    """
    ms = _load(args)
    cur = current_season(_today(args))
    tune_s = _seasons(args.tune_seasons, [cur - 5, cur - 4, cur - 3])
    test_s = _seasons(args.test_seasons, [cur - 2, cur - 1])
    overlap = sorted(set(tune_s) & set(test_s))
    if overlap:
        print(f"학습 구간과 검증 구간이 겹칩니다({bt.seasons_label(overlap)}). "
              "같은 경기로 고르고 채점하면 검증이 의미가 없으므로 중단합니다.")
        return
    base = Config.load()
    best = None
    for xi in args.xi_grid:
        sc = bt.run(ms, tune_s, Config(**{**base.__dict__, "xi": xi}))
        for w_dc, w_elo in itertools.product([0.2, 0.4, 0.6, 0.8, 1.0], [0.0, 0.2, 0.4, 0.6, 0.8]):
            ll, _ = _eval_rows(sc.rows, w_dc, w_elo, 0.0, 1.0, 0.0, base)
            if best is None or ll < best[0]:
                best = (ll, xi, w_dc, w_elo, sc.rows)
        print(f"  xi={xi}: 현재 최선 로그손실(배당 제외) {best[0]:.4f}")
    _, xi, w_dc, w_elo, rows = best
    mk_rows = [(m, p) for m, p in rows if "market" in p.parts]
    share = 0.0
    if mk_rows:
        share = min((round(s_ / 10, 1) for s_ in range(11)),
                    key=lambda s_: _eval_rows(mk_rows, w_dc, w_elo, s_, 1.0, 0.0, base)[0])
        print(f"  배당 있는 경기 {len(mk_rows)}개로 market_share={share} 선택")
    best_d = None
    for dm, dg in itertools.product([0.26, 0.28, 0.30, 0.32, 1.0], [0.0, 0.04, 0.08, 0.12, 0.16]):
        _, acc = _eval_rows(rows, w_dc, w_elo, share, dm, dg, base)
        if best_d is None or acc > best_d[0] + 1e-9:
            best_d = (acc, dm, dg)
    new = Config(**{**base.__dict__, "xi": xi, "w_dc": w_dc, "w_elo": w_elo, "market_share": share,
                    "draw_min": best_d[1], "draw_gap": best_d[2]})
    print(f"\n학습 구간({bt.seasons_label(tune_s)}) 선택: xi={xi} w_dc={w_dc} w_elo={w_elo} "
          f"market_share={share} draw_min={best_d[1]} draw_gap={best_d[2]}")
    old_sc = bt.run(ms, test_s, base)
    new_sc = bt.run(ms, test_s, new)
    print(bt.format_summary(old_sc.summary(), f"검증 {bt.seasons_label(test_s)} — 기존 설정"))
    print(bt.format_summary(new_sc.summary(), f"검증 {bt.seasons_label(test_s)} — 새 설정"))
    better = new_sc.logloss < old_sc.logloss
    if args.dry_run:
        print("\n(--dry-run: 저장하지 않음)")
    elif better or args.force:
        new.save()
        print("\nconfig.json 에 저장했습니다.")
    else:
        print("\n검증 구간에서 나아지지 않아 저장하지 않았습니다 (--force 로 강제 저장).")


# ---------------------------------------------------------------- review
def grade_journal(ms: list[Match]) -> tuple[list[dict], dict]:
    """예측 기록을 실제 결과와 맞춰 본다. 같은 경기를 여러 번 예측했으면 처음 기록만 채점.
    돌려주는 것: (경기별 행, 합계)."""
    by_pair = {(m.season, m.home, m.away): m for m in ms if m.played}
    rows: list[dict] = []
    t = dict(n=0, hit=0, hit2=0, exact=0, ll=0.0, ll_base=0.0,
             n_ctx=0, hit_ctx=0, hit_ctx_base=0, ll_ctx=0.0, ll_ctx_base=0.0, tiers={})
    seen = set()
    for f in sorted(JOURNAL_DIR.glob("*.csv")):
        with f.open(encoding="utf-8") as fh:
            for r in csv.DictReader(fh):
                d = _d(r["date"])
                key = (d, r["home"], r["away"])
                if key in seen:
                    continue
                m = by_pair.get((d.year if d.month >= 7 else d.year - 1, r["home"], r["away"]))
                if not m:
                    continue
                seen.add(key)
                q = {"H": float(r["p_home"]), "D": float(r["p_draw"]), "A": float(r["p_away"])}
                qb = {k: float(r.get(c) or q[k]) for k, c in (("H", "base_home"), ("D", "base_draw"),
                                                              ("A", "base_away"))}
                t["n"] += 1
                t["hit"] += r["pick"] == m.result
                t["hit2"] += m.result in (r["double"] or r["pick"])
                t["exact"] += r["score"] == f"{m.hg}-{m.ag}"
                t["ll"] += -math.log(max(q[m.result], 1e-12))
                t["ll_base"] += -math.log(max(qb[m.result], 1e-12))
                if int(r.get("n_context") or 0) > 0:
                    t["n_ctx"] += 1
                    t["hit_ctx"] += max(q, key=q.get) == m.result
                    t["hit_ctx_base"] += max(qb, key=qb.get) == m.result
                    t["ll_ctx"] += -math.log(max(q[m.result], 1e-12))
                    t["ll_ctx_base"] += -math.log(max(qb[m.result], 1e-12))
                tr = strategy.tier(max(q.values()))  # 예전 기록(상/중/하)도 확률로 다시 매긴다
                tt = t["tiers"].setdefault(tr, {"n": 0, "hit": 0, "hit_adv": 0})
                tt["n"] += 1
                tt["hit"] += r["pick"] == m.result
                # 권장 마킹 기준 적중: 확신은 단일, 나머지는 상위 두 결과
                cover = r["pick"] if tr == "확신" else "".join(sorted(q, key=q.get, reverse=True)[:2])
                tt["hit_adv"] += m.result in cover
                rows.append({"date": d.isoformat(), "home": r["home"], "away": r["away"],
                             "hg": m.hg, "ag": m.ag, "result": m.result, "pick": r["pick"],
                             "double": r["double"], "score": r["score"], "tier": tr,
                             "p": [q["H"], q["D"], q["A"]]})
    return rows, t


def cmd_review(args) -> None:
    ms = _load(args)
    if not list(JOURNAL_DIR.glob("*.csv")):
        print("저장된 예측이 없습니다. 먼저 predict 를 실행하세요.")
        return
    rows, t = grade_journal(ms)
    for r in rows:
        mark = "O" if r["pick"] == r["result"] else "X"
        print(f"{r['date']} {label(r['home'])} {r['hg']}-{r['ag']} {label(r['away'])}  "
              f"픽 {LABEL[r['pick']]} {mark}  예상 {r['score']}")
    n = t["n"]
    if not n:
        print("아직 결과가 나온 예측이 없습니다.")
        return
    print(f"\n채점 {n}경기: 단일 적중 {t['hit']}/{n} ({t['hit'] / n:.0%}), 복수 포함 {t['hit2']}/{n}, "
          f"정확 스코어 {t['exact']}/{n}, 로그 손실 {t['ll'] / n:.3f}")
    for name, _ in strategy.TIERS:
        tt = t["tiers"].get(name)
        if tt:
            print(f"  [{name}] {tt['n']}경기: 추천 픽 적중 {tt['hit']}/{tt['n']} ({tt['hit'] / tt['n']:.0%}), "
                  f"권장 마킹({strategy.ADVICE[name]}) 적중 {tt['hit_adv']}/{tt['n']}")
    k = t["n_ctx"]
    if k:
        print(f"경기 외 정보를 반영한 {k}경기: 반영 전 적중 {t['hit_ctx_base']}/{k}·로그 손실 "
              f"{t['ll_ctx_base'] / k:.3f} → 반영 후 적중 {t['hit_ctx']}/{k}·로그 손실 {t['ll_ctx'] / k:.3f}")
        if k < 30:
            print("  (30경기 미만이라 우연의 영향이 큽니다. 가중치 조정은 더 쌓인 뒤에 하세요.)")


# ---------------------------------------------------------------- export (모바일 앱 데이터)
APP_DIR = DATA_DIR.parent / "app"


def matchdays(ms: list[Match], season: int) -> dict[tuple[str, str], int]:
    """(홈, 원정) -> 그 시즌 PL 라운드 번호. openfootball 의 'Matchday 17' 에서 읽는다."""
    out = {}
    for m in ms:
        no = str(m.extra.get("round", "")).removeprefix("Matchday ").strip()
        if m.season == season and no.isdigit():
            out[(m.home, m.away)] = int(no)
    return out


def cmd_export(args) -> None:
    """모바일 앱(app/index.html)이 읽는 app/data.json 을 만든다."""
    import json as _json
    from .teams import BIG6_KO
    ms = _load(args)
    today = _today(args)
    fx = [m for m in big6_fixtures(ms, today, today + timedelta(days=args.days)) if not m.played]
    if not args.fixtures:  # 자동 갱신용: 아직 끝나지 않은 경기가 든 가장 최근 회차 파일을 쓴다
        args.fixtures = latest_fixtures(today, ms=ms)
        if args.fixtures:
            print(f"회차 파일 자동 사용: {args.fixtures}")
    if args.fixtures:  # 회차 파일의 베트맨 배당을 붙이고, 일정에 없던 경기는 더한다
        given = _with_market([m for m in read_fixtures(Path(args.fixtures)) if is_big6(m.home) or is_big6(m.away)], ms)
        keys = {(m.date, m.home, m.away) for m in given}
        fx = given + [m for m in fx if (m.date, m.home, m.away) not in keys]
    side = read_markets(Path(args.fixtures).with_name(Path(args.fixtures).stem + "_markets.csv")) \
        if args.fixtures else {}
    pr = Predictor(ms, min([today] + [m.date for m in fx]))
    ctxs = ctx.load_context()
    from . import oddsapi
    kickoffs = {k: v.get("kickoff") for k, v in oddsapi.load_archive().items()}
    rounds = matchdays(ms, current_season(today))
    matches = []
    preds = []
    for m in sorted(fx, key=lambda m: m.date):
        mc = ctx.find(ctxs, m.date, m.home, m.away)
        p = pr.predict(m.date, m.home, m.away, m.odds, mc, m.extra.get("ou25"))
        preds.append(p)
        items = [{"type": it.type, "side": it.side, "impact": it.impact, "pick": it.pick,
                  "area": it.area, "note": it.note, "source": it.source} for it in (mc.items if mc else [])]
        matches.append({
            "date": p.date.isoformat(), "home": p.home, "away": p.away,
            "home_ko": BIG6_KO.get(p.home, ""), "away_ko": BIG6_KO.get(p.away, ""),
            "p": [round(x, 4) for x in p.probs], "base": [round(x, 4) for x in (p.base or p.probs)],
            "xg": [round(p.xg_home, 2), round(p.xg_away, 2)],
            "pick": p.pick, "double": p.double or "", "confidence": p.confidence,
            "advice": strategy.ADVICE[p.confidence], "round": strategy.round_start(p.date).isoformat(),
            "score": list(p.score), "top": [[i, j, round(q, 4)] for i, j, q in p.top_scores],
            "parts": {k: [round(x, 4) for x in v] for k, v in p.parts.items()},
            "odds": list(m.odds) if m.odds else None,
            "result": list(m.extra["result"]) if m.extra.get("result") else None,
            "md": rounds.get((p.home, p.away)),  # PL 라운드 번호 (예측 탭이 라운드 전체를 묶는 기준)
            "kickoff": kickoffs.get(f"{p.date.isoformat()}|{p.home}|{p.away}"),  # UTC, 모르면 None
            "payout": list(m.extra["payout"]) if m.extra.get("payout") else None,
            "no": m.extra.get("no", ""),
            "markets": strategy.markets(p.matrix) if p.matrix is not None else None,
            "options": strategy.bet_options(p, m.extra.get("payout"), side.get((m.home, m.away), ())),
            # 앱이 붙여넣은 베트맨 배당으로 직접 계산하도록: 스코어 행렬(0~7골)과 회차 파일 배당
            "mx": [[round(float(x), 6) for x in row] for row in p.matrix] if p.matrix is not None else None,  # 0~10골 전체 (잘라 다시 나누면 큰 점수 차 확률이 틀어진다)
            "betman": ([{"no": m.extra.get("no", ""), "market": "1X2", "line": None,
                         "odds": list(m.extra["payout"])}] if m.extra.get("payout") else [])
                      + [{"no": no, "market": mk, "line": ln, "odds": list(od)}
                         for no, mk, ln, od in side.get((m.home, m.away), ())],
            "items": items,
        })
    graded, t = grade_journal(ms)
    ratings = []
    for team in BIG6:
        i = pr.dc.index(team)
        ratings.append({"team": team, "ko": BIG6_KO[team], "elo": round(pr.elo.get(team)),
                        "att": round(float(pr.dc.att[i]), 3) if i is not None else None,
                        "def": round(float(pr.dc.dfn[i]), 3) if i is not None else None})
    ratings.sort(key=lambda r: -r["elo"])
    league = teamstats.build(ms, current_season(today), today, pr.elo)
    for team, d in league["detail"].items():  # 두 팀 비교용: 빅6 밖의 팀도 같은 모델 지표를 넣는다
        i = pr.dc.index(team)
        d["att"] = round(float(pr.dc.att[i]), 3) if i is not None else None
        d["def"] = round(float(pr.dc.dfn[i]), 3) if i is not None else None
    last = max((m.date for m in ms if m.played), default=None)
    data = {
        "generated": datetime.now(ZoneInfo("Asia/Seoul")).strftime("%Y-%m-%d %H:%M"),
        "as_of": today.isoformat(),
        "last_result": last.isoformat() if last else None,
        "season": season_label(current_season(today)),
        "round": _round_info(args.fixtures),
        "proto": load_proto_round(),
        "matches": matches,
        "graded": graded[::-1],
        "totals": t,
        "ratings": ratings,
        "home_adv": round(float(pr.dc.home), 3),
        "combos": strategy.combos(preds, _odds_lookup(fx)),
        "tier_history": strategy.tier_history(ms),
        "combo_history": strategy.combo_history(ms),
        "aliases": team_aliases(),
        "league": league,
        "results": teamstats.recent_results(ms, today),
        # 끝난 경기의 한국 날짜 표시용 (피나클 보관함에 있으면 그것이 우선)
        "kickoffs": {**teamstats.recent_kickoffs(ms, today), **{k: v for k, v in kickoffs.items() if v}},
        "ko": TEAM_KO,
        "simulation": {"betman_overround": simulate.BETMAN_1X2, "rows": simulate.run(ms, with_model=not args.quick)},
        # README 의 검증 성적 (tune 의 검증 구간). 바뀌면 여기와 README 를 함께 고친다.
        "validation": {"label": "2024-25~2025-26 빅6 396경기", "acc": 0.556, "acc2": 0.662,
                       "exact": 0.106, "market": 0.556, "home": 0.439, "model_only": 0.525},
    }
    APP_DIR.mkdir(exist_ok=True)
    out = APP_DIR / "data.json"
    out.write_text(_json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{out.relative_to(DATA_DIR.parent)} 저장: 예측 {len(matches)}경기, 채점 {len(graded)}경기")


# ---------------------------------------------------------------- simulate
def cmd_simulate(args) -> None:
    ms = _load(args)
    rows = simulate.run(ms, with_model=not args.quick)
    print(f"과거 빅6 경기 베팅 방법별 성적 (1단위 균등, 베트맨 수준 배당 = 시장 확률 확률 합 {simulate.BETMAN_1X2}, 환급률 약 {100 / simulate.BETMAN_1X2:.0f}%)")
    print(f"{'방법':<22} {'건수':>5} {'적중':>5} {'베트맨':>6} {'해외':>6} {'90% 구간':>13} {'이익시즌':>7}")
    for r in rows:
        print(f"{r['name']:<22} {r['n']:>5} {r['hit'] * 100:>4.0f}% {100 + r['roi'] * 100:>5.0f}% "
              f"{100 + r['roi_market'] * 100:>5.0f}% "
              f"{f"{100 + r['ci'][0] * 100:.0f}~{100 + r['ci'][1] * 100:.0f}%":>13} "
              f"{r['seasons_up']:>3}/{r['n_seasons']}")
    print("회수율 100% = 본전. 베트맨 과거 배당이 없어 해외 평균 배당의 확률에 베트맨 배당 수준을 적용한 추정입니다.")


# ---------------------------------------------------------------- context
def cmd_context(args) -> None:
    ms = _load(args)
    today = _today(args)
    if args.fixtures:
        fx = _with_market([m for m in read_fixtures(Path(args.fixtures)) if is_big6(m.home) or is_big6(m.away)], ms)
    else:
        fx = [m for m in big6_fixtures(ms, today, today + timedelta(days=args.days)) if not m.played]
    rows = [(m.date, m.home, m.away) for m in fx]
    if not rows:
        print("대상 빅6 경기가 없습니다.")
        return
    ctx.CONTEXT_DIR.mkdir(exist_ok=True)
    if args.fpl:
        try:
            data = ctx.fetch_fpl()
        except Exception as e:
            print(f"FPL 정보를 받지 못했습니다 ({e.__class__.__name__}: {e}). "
                  "fantasy.premierleague.com 접속이 허용돼 있는지 확인하세요.")
            return
        nxt: dict = {}
        for m in sorted((m for m in ms if not m.played and m.date >= today), key=lambda m: m.date):
            nxt.setdefault(m.home, m.date)
            nxt.setdefault(m.away, m.date)
        out = ctx.fpl_context(rows, data, today, nxt)
        path = ctx.CONTEXT_DIR / f"fpl_{today.isoformat()}.json"
    else:
        out = ctx.template(rows)
        path = ctx.CONTEXT_DIR / f"manual_{today.isoformat()}.json"
        if path.exists():
            print(f"{path.name} 이 이미 있어 덮어쓰지 않았습니다.")
            return
    import json as _json
    path.write_text(_json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    n_items = sum(len(m["items"]) for m in out["matches"])
    print(f"{path.relative_to(DATA_DIR.parent)} 저장 ({len(out['matches'])}경기, 항목 {n_items}개)")
    for m in out["matches"]:
        for it in m["items"]:
            print(f"  {m['date']} {m['home']} vs {m['away']}  [{it['type']}·{it.get('side', '')}"
                  f"·{it.get('area') or '공수'} {it.get('impact', '')}] "
                  f"{it.get('note', '')}")


# ---------------------------------------------------------------- ratings
def cmd_ratings(args) -> None:
    ms = _load(args)
    today = _today(args)
    pr = Predictor(ms, today)
    print(f"{today} 기준 (최근 경기 가중)  공격>0 이면 평균보다 득점력 높음, 수비>0 이면 실점 적음")
    rows = []
    for t in BIG6:
        i = pr.dc.index(t)
        a = pr.dc.att[i] if i is not None else float("nan")
        d = pr.dc.dfn[i] if i is not None else float("nan")
        rows.append((pr.elo.get(t), t, a, d))
    for e, t, a, d in sorted(rows, reverse=True):
        print(f"  {label(t):<20} Elo {e:6.0f}  공격 {a:+.2f}  수비 {d:+.2f}")
    print(f"  홈 이점 {pr.dc.home:+.2f} (기대득점 ×{math.exp(pr.dc.home):.2f}), rho {pr.dc.rho:+.3f}")


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(prog="big6", description="프리미어리그 빅6 승무패·스코어 예측")
    ap.add_argument("--offline", action="store_true", help="네트워크 없이 캐시만 사용")
    ap.add_argument("--today", help="기준일 YYYY-MM-DD (테스트용)")
    sub = ap.add_subparsers(dest="cmd", required=True)

    sub.add_parser("update", help="최신 결과 받기").set_defaults(fn=cmd_update)

    p = sub.add_parser("predict", help="빅6 경기 예측")
    p.add_argument("--fixtures", help="회차 경기 CSV (date,home,away[,odds_h,odds_d,odds_a])")
    p.add_argument("--start")
    p.add_argument("--end")
    p.add_argument("--days", type=int, default=7)
    p.add_argument("--all", action="store_true", help="빅6가 아닌 경기도 예측")
    p.add_argument("--refresh", action="store_true", help="예측 전에 최신 결과 받기")
    p.add_argument("--no-save", action="store_true", help="예측 기록을 저장하지 않음")
    p.add_argument("--no-context", action="store_true", help="context/ 의 경기 외 정보를 반영하지 않음")
    p.set_defaults(fn=cmd_predict)

    p = sub.add_parser("backtest", help="과거 시즌 적중률")
    p.add_argument("--seasons", type=int, nargs="+", help="시작 연도. 두 개면 범위 (예: 2021 2025)")
    p.add_argument("--all", action="store_true", help="빅6 외 경기 포함")
    p.add_argument("--verbose", action="store_true")
    p.set_defaults(fn=cmd_backtest)

    p = sub.add_parser("tune", help="설정 조정")
    p.add_argument("--tune-seasons", type=int, nargs="+")
    p.add_argument("--test-seasons", type=int, nargs="+")
    p.add_argument("--xi-grid", type=float, nargs="+", default=[0.0010, 0.0019, 0.0030])
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--force", action="store_true")
    p.set_defaults(fn=cmd_tune)

    sub.add_parser("review", help="예측 기록 채점").set_defaults(fn=cmd_review)

    p = sub.add_parser("context", help="경기 외 정보 파일 만들기 (빈 양식 / FPL 자동)")
    p.add_argument("--fpl", action="store_true", help="FPL 공식 API 의 부상·결장 정보로 자동 작성")
    p.add_argument("--fixtures", help="회차 경기 CSV")
    p.add_argument("--days", type=int, default=7)
    p.set_defaults(fn=cmd_context)
    sub.add_parser("ratings", help="빅6 전력 지표").set_defaults(fn=cmd_ratings)

    p = sub.add_parser("simulate", help="과거 빅6 경기로 베팅 방법별 회수율 시뮬레이션")
    p.add_argument("--quick", action="store_true", help="모델 가치 방법(느림) 빼기")
    p.set_defaults(fn=cmd_simulate)

    p = sub.add_parser("export", help="모바일 앱 데이터(app/data.json) 만들기")
    p.add_argument("--fixtures", help="회차 경기 CSV")
    p.add_argument("--days", type=int, default=9)
    p.add_argument("--quick", action="store_true", help="시뮬레이션에서 모델 가치 방법(느림) 빼기")
    p.set_defaults(fn=cmd_export)

    args = ap.parse_args(argv)
    args.fn(args)
