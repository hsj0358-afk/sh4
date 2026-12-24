"""네트워크 없이 도는 테스트: python -m unittest discover -s tests"""
import unittest
from datetime import date, timedelta
import random

import numpy as np

from big6 import model as dc
from big6.data import Match, merge, parse_football_data, parse_openfootball, season_of
from big6.elo import Elo
from big6.predictor import Config, Predictor, choose, market_probs
from big6.teams import is_big6, normalize


class TeamNames(unittest.TestCase):
    def test_aliases(self):
        cases = {
            "Manchester United FC": "Man United", "Man United": "Man United", "맨체스U": "Man United",
            "맨유": "Man United", "Manchester City": "Man City", "맨체스C": "Man City",
            "아스널": "Arsenal", "Arsenal FC": "Arsenal", "Tottenham Hotspur FC": "Tottenham",
            "토트넘": "Tottenham", "AFC Bournemouth": "Bournemouth", "Nott'm Forest": "Nott'm Forest",
            "Nottingham Forest FC": "Nott'm Forest", "노팅엄포": "Nott'm Forest",
            "Brighton & Hove Albion FC": "Brighton", "Wolverhampton Wanderers": "Wolves",
        }
        for raw, want in cases.items():
            self.assertEqual(normalize(raw), want, raw)

    def test_big6(self):
        self.assertTrue(is_big6("리버풀"))
        self.assertFalse(is_big6("Everton FC"))


class Parsing(unittest.TestCase):
    def test_openfootball_list_scores(self):
        raw = b'''{"matches":[
          {"date":"2026-09-01","team1":"Arsenal FC","team2":"Chelsea FC","score":{"ft":[2,1]}},
          {"date":"2026-08-21","team1":"Everton FC","team2":"Fulham FC","score":[0,0]},
          {"date":"2026-09-30","team1":"Leeds United FC","team2":"Burnley FC","score":[0,0]},
          {"date":"2026-10-30","team1":"Liverpool FC","team2":"Wolves"}]}'''
        ms = parse_openfootball(raw)
        self.assertEqual((ms[0].hg, ms[0].ag, ms[0].result), (2, 1, "H"))
        self.assertTrue(ms[1].played)          # 확실한 결과 이전의 [0,0] 은 0-0
        self.assertFalse(ms[2].played)         # 이후의 [0,0] 은 자리표시로 본다
        self.assertFalse(ms[3].played)

    def test_football_data(self):
        raw = (b"Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,B365H,B365D,B365A,AvgH,AvgD,AvgA\n"
               b"E0,13/12/2026,Man United,Tottenham,1,3,2.1,3.5,3.4,2.0,3.6,3.5\n"
               b"E0,20/12/2026,Arsenal,Chelsea,,,1.8,3.8,4.5,,,\n")
        ms = parse_football_data(raw)
        self.assertEqual(ms[0].home, "Man United")
        self.assertEqual(ms[0].result, "A")
        self.assertEqual(ms[0].odds, (2.0, 3.6, 3.5))  # 평균 배당 우선
        self.assertFalse(ms[1].played)
        self.assertEqual(ms[1].odds, (1.8, 3.8, 4.5))  # 없으면 bet365

    def test_merge_priority(self):
        d = date(2026, 12, 13)
        a = [Match(d, "Arsenal", "Chelsea", None, None, "openfootball")]
        b = [Match(d + timedelta(days=1), "Arsenal", "Chelsea", 2, 2, "manual")]
        c = [Match(d, "Arsenal", "Chelsea", None, None, "late", odds=(2, 3, 4))]
        m = merge(a, b, c)
        self.assertEqual(len(m), 1)
        self.assertEqual((m[0].hg, m[0].ag), (2, 2))   # 결과 없는 행이 결과를 덮지 않음
        self.assertEqual(m[0].odds, (2, 3, 4))

    def test_season(self):
        self.assertEqual(season_of(date(2026, 12, 19)), 2026)
        self.assertEqual(season_of(date(2027, 3, 1)), 2026)


def synthetic(seed=1, seasons=(2022, 2023, 2024)):
    """강한 팀/약한 팀이 분명한 가짜 리그."""
    rng = np.random.default_rng(seed)
    teams = [f"T{i}" for i in range(10)]
    strength = {t: 0.5 - i * 0.1 for i, t in enumerate(teams)}
    out = []
    for s in seasons:
        d = date(s, 8, 10)
        pairs = [(h, a) for h in teams for a in teams if h != a]
        random.Random(s).shuffle(pairs)
        for k, (h, a) in enumerate(pairs):
            dt = d + timedelta(days=k * 3)
            lam = np.exp(0.2 + 0.25 + strength[h] - strength[a] * 0.5)
            nu = np.exp(0.2 + strength[a] - strength[h] * 0.5)
            out.append(Match(dt, h, a, int(rng.poisson(lam)), int(rng.poisson(nu)), "syn"))
    return out, teams


class Models(unittest.TestCase):
    def test_score_matrix(self):
        M = dc.score_matrix(1.5, 1.1, -0.1)
        self.assertAlmostEqual(M.sum(), 1.0, places=9)
        self.assertAlmostEqual(sum(dc.outcome_probs(M)), 1.0, places=9)
        self.assertGreater(dc.outcome_probs(M)[0], dc.outcome_probs(M)[2])
        for i, j, _ in dc.top_scores(M, 3, result="A"):
            self.assertLess(i, j)

    def test_rescale(self):
        M = dc.score_matrix(1.2, 1.2, -0.1)
        Mf = dc.rescale(M, (0.7, 0.2, 0.1))
        for a, b in zip(dc.outcome_probs(Mf), (0.7, 0.2, 0.1)):
            self.assertAlmostEqual(a, b, places=9)
        self.assertGreater(dc.expected_goals(Mf)[0], dc.expected_goals(Mf)[1])

    def test_fit_recovers_order_without_leak(self):
        ms, teams = synthetic()
        cut = date(2025, 6, 1)
        p = dc.fit(ms, cut)
        strength = [p.att[p.index(t)] + p.dfn[p.index(t)] for t in teams]
        self.assertGreater(strength[0], strength[-1])
        self.assertGreater(p.home, 0)
        # 미래 경기를 넣어도 as_of 이전만 쓰므로 결과가 같아야 한다
        fut = ms + [Match(date(2025, 7, 1), "T9", "T0", 9, 0)]
        p2 = dc.fit(fut, cut)
        self.assertTrue(np.allclose(p.att, p2.att))

    def test_elo_and_predictor(self):
        ms, teams = synthetic()
        e = Elo()
        for m in ms:
            e.update(m)
        self.assertGreater(e.get("T0"), e.get("T9"))
        ph, pd, pa = e.probs("T0", "T9")
        self.assertAlmostEqual(ph + pd + pa, 1.0, places=9)
        self.assertGreater(ph, pa)
        pr = Predictor(ms, date(2025, 6, 1), Config())
        pred = pr.predict(date(2025, 6, 2), "T0", "T9")
        self.assertEqual(pred.pick, "H")
        self.assertAlmostEqual(sum(pred.probs), 1.0, places=6)
        self.assertGreater(pred.score[0], pred.score[1])  # 픽과 스코어가 일치

    def test_choose(self):
        cfg = Config(draw_min=0.30, draw_gap=0.06, double_below=0.6)
        self.assertEqual(choose(0.62, 0.23, 0.15, cfg), ("H", None, "확신"))
        self.assertEqual(choose(0.34, 0.32, 0.34, cfg)[0], "D")   # 팽팽하고 무 확률 높음
        self.assertEqual(choose(0.55, 0.25, 0.20, cfg), ("H", "HD", "보통"))
        self.assertEqual(choose(0.42, 0.30, 0.28, cfg), ("H", "HD", "접전"))

    def test_market(self):
        p = market_probs((2.0, 3.5, 4.0))
        self.assertAlmostEqual(sum(p), 1.0)
        self.assertIsNone(market_probs(None))


class Strategy(unittest.TestCase):
    def test_round_tue_to_mon(self):
        from big6.strategy import round_start, tier
        sat, sun, mon, tue = date(2026, 12, 19), date(2026, 12, 20), date(2026, 12, 21), date(2026, 12, 22)
        self.assertEqual(round_start(sat), round_start(mon))   # 월요일 경기는 주말 라운드
        self.assertEqual(round_start(sun), date(2026, 12, 15))
        self.assertNotEqual(round_start(mon), round_start(tue))
        self.assertEqual([tier(x) for x in (0.6, 0.59, 0.5, 0.49)], ["확신", "보통", "보통", "접전"])

    def test_combos(self):
        from big6.strategy import combos
        from big6.predictor import Prediction
        mk = lambda d, h, ph: Prediction(d, h, "X", ph, (1 - ph) / 2, (1 - ph) / 2, 1, 1, "H", None,
                                         "확신", (1, 0))
        ps = [mk(date(2026, 12, 19), "A", 0.7), mk(date(2026, 12, 20), "B", 0.65), mk(date(2026, 12, 21), "C", 0.5)]
        r = combos(ps, lambda p: {"A": 1.4, "B": 1.5}.get(p.home))
        self.assertEqual(len(r), 1)
        self.assertEqual((r[0]["n_sure"], len(r[0]["options"])), (2, 1))
        o = r[0]["options"][0]
        self.assertAlmostEqual(o["prob"], 0.455, places=3)
        self.assertAlmostEqual(o["odds"], 2.1)
        self.assertFalse(o["fair_odds"])


class Context(unittest.TestCase):
    def setUp(self):
        from big6 import context as ctx
        self.ctx = ctx
        self.w = ctx.ContextWeights(goal_per_point=0.1, w_expert=0.2, w_fan=0.0)

    def mc(self, *items):
        return self.ctx.MatchContext(date(2026, 12, 19), "Liverpool", "Tottenham", list(items))

    def test_absence_direction(self):
        I = self.ctx.Item
        lam, nu = 1.5, 1.0
        # 홈 공격수 결장 -> 홈 득점만 감소
        l2, n2 = self.ctx.adjust_rates(lam, nu, self.mc(I("injury", "home", -1, area="att", source="x")), self.w)
        self.assertLess(l2, lam)
        self.assertAlmostEqual(n2, nu)
        # 홈 수비수 결장 -> 원정 득점만 증가
        l2, n2 = self.ctx.adjust_rates(lam, nu, self.mc(I("injury", "home", -1, area="def", source="x")), self.w)
        self.assertAlmostEqual(l2, lam)
        self.assertGreater(n2, nu)
        # 상한
        big = self.mc(*[I("injury", "away", -2, source="x") for _ in range(5)])
        self.assertEqual(self.ctx.absence_impact(big, "away", 3.0), (-1.5, -1.5))

    def test_expert_blend(self):
        I = self.ctx.Item
        mc = self.mc(*[I("expert_pick", pick="H", source="x") for _ in range(3)])
        p = self.ctx.apply_opinions((0.5, 0.25, 0.25), mc, self.w)
        self.assertAlmostEqual(sum(p), 1.0)
        self.assertGreater(p[0], 0.5)
        self.assertEqual(self.ctx.apply_opinions((0.5, 0.25, 0.25), None, self.w), (0.5, 0.25, 0.25))

    def test_context_skipped_when_market_odds(self):
        # 배당이 있으면 결장·전문가 정보를 더하지 않는다 (배당에 이미 반영). 배당이 없으면 더한다.
        from big6.data import Match
        from big6.predictor import Config, Predictor
        I = self.ctx.Item
        ms = [Match(date(2026, 8, 1) + timedelta(days=7 * i), h, a, hg, ag, "t")
              for i, (h, a, hg, ag) in enumerate([("Liverpool", "Tottenham", 2, 1), ("Tottenham", "Liverpool", 1, 1),
                                                   ("Liverpool", "Arsenal", 1, 0), ("Arsenal", "Tottenham", 2, 2)] * 3)]
        pr = Predictor(ms, date(2026, 12, 1), Config(market_share=1.0))
        mc = self.mc(*[I("expert_pick", pick="H", source="x") for _ in range(4)],
                     I("injury", "away", -2, source="x"))
        odds = (2.0, 3.5, 3.8)
        with_odds = pr.predict(date(2026, 12, 19), "Liverpool", "Tottenham", odds, mc)
        plain = pr.predict(date(2026, 12, 19), "Liverpool", "Tottenham", odds, None)
        self.assertEqual(with_odds.probs, plain.probs)
        self.assertTrue(with_odds.notes)  # 근거 표시는 남긴다
        no_odds = pr.predict(date(2026, 12, 19), "Liverpool", "Tottenham", None, mc)
        self.assertGreater(no_odds.p_home, pr.predict(date(2026, 12, 19), "Liverpool", "Tottenham", None, None).p_home)

    def test_back_date(self):
        t = date(2026, 12, 19)
        self.assertEqual(self.ctx.back_date("Thigh injury - Expected back 27 Dec", t), date(2026, 12, 27))
        self.assertEqual(self.ctx.back_date("Suspended until 02 Jan", t), date(2027, 1, 2))
        self.assertIsNone(self.ctx.back_date("Knee injury - 25% chance of playing", t))
        self.assertEqual(self.ctx.back_date("Expected back 01 Dec", t), date(2026, 12, 1))  # 지난 날짜는 과거로

    def test_journal_upgrade(self):
        import csv, tempfile
        from pathlib import Path
        from big6.cli import JOURNAL_FIELDS, save_journal
        from big6.predictor import Prediction
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "j.csv"
            path.write_text("made_on,date,home,away,p_home,p_draw,p_away,pick,double,confidence,score,"
                            "xg_home,xg_away\n2026-12-01,2026-12-02,Arsenal,Chelsea,0.5,0.3,0.2,H,,중,1-0,1.5,0.9\n",
                            encoding="utf-8")
            pr = Prediction(date(2026, 12, 20), "Liverpool", "Tottenham", 0.6, 0.2, 0.2, 1.8, 1.0, "H", None,
                            "상", (2, 0), [], {}, (0.55, 0.25, 0.2), ["x"])
            save_journal([pr], path)
            rows = list(csv.DictReader(path.open(encoding="utf-8")))
            self.assertEqual(list(rows[0].keys()), JOURNAL_FIELDS)
            self.assertEqual(rows[0]["home"], "Arsenal")
            self.assertEqual((rows[1]["base_home"], rows[1]["n_context"]), ("0.5500", "1"))

    def test_fpl_context_rules(self):
        data = {"teams": [{"id": 1, "name": "Liverpool"}, {"id": 2, "name": "Spurs"}],
                "elements": [
                    {"id": 1, "team": 1, "web_name": "Star", "element_type": 4, "minutes": 1000,
                     "total_points": 80, "status": "i", "chance_of_playing_next_round": 0,
                     "news": "Thigh injury - Expected back 27 Dec"},
                    {"id": 2, "team": 2, "web_name": "Doubt", "element_type": 2, "minutes": 1000,
                     "total_points": 60, "status": "d", "chance_of_playing_next_round": 50, "news": "Knock"},
                    {"id": 3, "team": 1, "web_name": "Fit", "element_type": 3, "minutes": 1000,
                     "total_points": 70, "status": "a", "chance_of_playing_next_round": None, "news": ""},
                    {"id": 4, "team": 2, "web_name": "Fit2", "element_type": 3, "minutes": 1000,
                     "total_points": 70, "status": "a", "chance_of_playing_next_round": None, "news": ""}]}
        fx = [(date(2026, 12, 20), "Liverpool", "Tottenham"), (date(2026, 12, 28), "Tottenham", "Liverpool")]
        out = self.ctx.fpl_context(fx, data, date(2026, 12, 19))
        by = {(m["home"], m["date"]): m["items"] for m in out["matches"]}
        first = by[("Liverpool", "2026-12-20")]
        self.assertEqual({i["note"].split()[0] for i in first}, {"Star", "Doubt"})
        self.assertEqual([i["area"] for i in first if i["note"].startswith("Star")], ["att"])
        # 복귀일 이후 경기, 날짜 없는 '다음 라운드' 정보는 다음 경기에만
        self.assertNotIn(("Tottenham", "2026-12-28"), by)


if __name__ == "__main__":
    unittest.main()


def test_markets_sum_to_one_and_handicap_logic():
    import numpy as np
    from big6.strategy import markets
    M = np.zeros((6, 6))
    M[2, 0] = 0.5   # 2-0
    M[1, 0] = 0.3   # 1-0
    M[1, 1] = 0.2   # 1-1
    mk = markets(M)
    assert mk["handicap"]["-1.0"] == [0.5, 0.3, 0.2]
    assert mk["handicap"]["-3.5"][0] == 0.0
    assert mk["total"]["2.5"] == [1.0, 0.0]
    assert abs(sum(mk["sum"]) - 1) < 1e-9 and mk["sum"][0] == 0.3


def test_fixture_odds_are_payout_only(tmp_path):
    import datetime as dt
    from big6.cli import read_fixtures, _with_market
    from big6.data import Match
    f = tmp_path / "r.csv"
    f.write_text("no,date,home,away,odds_h,odds_d,odds_a\n9704,2026-12-20,리버풀,토트넘,1.72,3.65,3.40\n",
                 encoding="utf-8")
    fx = read_fixtures(f)
    assert fx[0].odds is None and fx[0].extra["payout"] == (1.72, 3.65, 3.40)
    ms = [Match(dt.date(2026, 12, 19), "Liverpool", "Tottenham", None, None, odds=(1.84, 3.79, 3.9))]
    m = _with_market(fx, ms)[0]
    assert m.date == dt.date(2026, 12, 19) and m.odds == (1.84, 3.79, 3.9)
    assert m.extra["payout"] == (1.72, 3.65, 3.40) and m.extra["no"] == "9704"


def test_match_under_hits_market_and_keeps_1x2():
    from big6.predictor import match_under, market_under, _under25
    from big6 import model as dc
    probs = (0.75, 0.15, 0.10)
    target = market_under((1.39, 2.88))
    M = match_under((1.8, 0.6), -0.05, probs, target)
    assert M is not None and abs(_under25(M) - target) < 1e-4
    assert all(abs(a - b) < 1e-6 for a, b in zip(dc.outcome_probs(M), probs))


def test_simulate_market_strategies_fair_odds_roi():
    import datetime as dt
    from big6.data import Match
    from big6 import simulate as sim
    ms = []
    d = dt.date(2021, 8, 3)
    for w in range(40):  # 홈 정배 2.0/3.5/4.0, 홈이 짝수 주에 이긴다
        hg, ag = (1, 0) if w % 2 == 0 else (0, 1)
        ms.append(Match(d + dt.timedelta(days=7 * w), "Arsenal", "Everton", hg, ag, odds=(2.0, 3.5, 4.0)))
    g = sim.market_strategies(ms)
    rows = g["단일 · 모든 경기 1순위"]
    assert len(rows) == 40
    s = sim.summarize(rows, n_boot=200)
    assert s["hit"] == 0.5 and abs(s["roi_market"]) < 1e-9   # 배당 2.0 반반 적중 = 본전
    assert s["roi"] < 0                                     # 베트맨 수수료면 손해


def test_bet_options_and_read_markets(tmp_path):
    import numpy as np
    from types import SimpleNamespace
    from big6.cli import read_markets
    from big6.strategy import bet_options
    f = tmp_path / "m.csv"
    f.write_text("no,home,away,market,line,odds_1,odds_2,odds_3\n"
                 "9687,맨체스C,헐시티,H,-1.0,1.62,3.80,3.70\n9691,맨체스C,헐시티,S,,1.80,1.80,\n",
                 encoding="utf-8")
    side = read_markets(f)[("Man City", "Hull")]
    M = np.zeros((6, 6)); M[2, 0] = 0.5; M[1, 0] = 0.3; M[1, 1] = 0.2
    pred = SimpleNamespace(probs=(0.8, 0.2, 0.0), matrix=M)
    opts = bet_options(pred, (1.16, 5.7, 8.9), side)
    hd = [o for o in opts if o["type"] == "핸디캡 -1.0"]
    assert [o["prob"] for o in hd] == [0.5, 0.3, 0.2] and hd[1]["ev"] == round(0.3 * 3.8, 3)
    assert [o["sel"] for o in opts if o["type"] == "SUM"] == ["홀", "짝"]


def test_teamstats_table_and_detail():
    import datetime as dt
    from big6.data import Match
    from big6 import teamstats
    st = {"HxG": 2.0, "AxG": 0.5, "HS": 15, "AS": 5, "HST": 6, "AST": 2, "HC": 7, "AC": 2,
          "HY": 1, "AY": 3, "HR": 0, "AR": 0}
    ms = [Match(dt.date(2026, 9, 1), "Arsenal", "Chelsea", 2, 0, extra={"st": st}),
          Match(dt.date(2026, 9, 8), "Chelsea", "Liverpool", 1, 1, extra={"st": st}),
          Match(dt.date(2026, 9, 15), "Liverpool", "Arsenal", None, None)]
    out = teamstats.build(ms, 2026, dt.date(2026, 9, 10))
    t = {r["team"]: r for r in out["table"]}
    assert t["Arsenal"]["pts"] == 3 and t["Arsenal"]["rank"] == 1 and t["Chelsea"]["form"] == ["패", "무"]
    a = out["detail"]["Arsenal"]
    assert a["per"]["xg"] == 2.0 and a["per"]["xg_a"] == 0.5 and a["cs"] == 1.0
    assert a["sched"]["next"] == "2026-09-15" and a["sched"]["next_venue"] == "A" and a["sched"]["rest"] == 14
    assert out["detail"]["Chelsea"]["per"]["sh"] == 10.0  # 원정 5개 + 홈 15개 평균


def test_latest_fixtures_picks_current_round(tmp_path):
    import datetime as dt
    from big6.cli import latest_fixtures
    (tmp_path / "old.csv").write_text("date,home,away\n2026-11-01,리버풀,토트넘\n", encoding="utf-8")
    (tmp_path / "260150.csv").write_text("date,home,away\n2026-12-20,리버풀,토트넘\n", encoding="utf-8")
    (tmp_path / "260150_markets.csv").write_text("no,home,away,market,line,odds_1,odds_2,odds_3\n", encoding="utf-8")
    assert latest_fixtures(dt.date(2026, 12, 19), tmp_path).endswith("260150.csv")
    assert latest_fixtures(dt.date(2027, 1, 5), tmp_path) is None


def test_round_info_from_file_name():
    from big6.cli import _round_info
    assert _round_info("fixtures/260150.csv") == {"id": "260150", "label": "150회차"}
    assert _round_info("fixtures/example.csv") is None
    assert _round_info(None) is None


def test_tilt_margin_keeps_1x2_and_shrinks_big_wins():
    M = dc.rescale(dc.score_matrix(2.6, 0.7, -0.05), (0.76, 0.15, 0.09))
    T = dc.tilt_margin(M, 0.07)
    for a, b in zip(dc.outcome_probs(M), dc.outcome_probs(T)):
        assert abs(a - b) < 1e-9
    g = np.arange(M.shape[0]); d = g[:, None] - g[None, :]
    assert T[d >= 4].sum() < M[d >= 4].sum()
    assert T[d == 1].sum() > M[d == 1].sum()
    assert dc.tilt_margin(M, 0) is M


def test_implied_matrix_matches_market():
    from big6.predictor import implied_with_under, _under25
    probs = (0.7567, 0.145, 0.0983)
    M = implied_with_under(probs, -0.05, 0.326, 0.07)
    assert M is not None
    for a, b in zip(dc.outcome_probs(M), probs):
        assert abs(a - b) < 1e-6
    assert abs(_under25(M) - 0.326) < 1e-3
    from big6.predictor import implied_matrix
    assert implied_matrix((0.95, 0.04, 0.01), -0.05, 0.8) is None  # 총 득점 0.8로는 95% 승을 못 만든다
    assert implied_with_under((0.95, 0.04, 0.01), -0.05, 0.2, 0.07) is not None


def test_oddsapi_parse_and_apply(tmp_path):
    from datetime import datetime, timezone
    from big6 import oddsapi
    ev = [{"home_team": "Manchester City", "away_team": "Hull City", "commence_time": "2026-12-19T15:00:00Z",
           "bookmakers": [{"key": "pinnacle", "last_update": "2026-12-19T10:00:00Z", "markets": [
               {"key": "h2h", "outcomes": [{"name": "Manchester City", "price": 1.25}, {"name": "Hull City", "price": 11.5},
                                           {"name": "Draw", "price": 6.8}]},
               {"key": "totals", "outcomes": [{"name": "Over", "point": 2.5, "price": 1.45}, {"name": "Under", "point": 2.5, "price": 2.85}]},
               {"key": "spreads", "outcomes": [{"name": "Manchester City", "point": -1.75, "price": 1.95},
                                               {"name": "Hull City", "point": 1.75, "price": 1.93}]}]}]}]
    got = oddsapi.parse(ev)
    k = "2026-12-19|Man City|Hull"
    assert got[k]["odds"] == [1.25, 6.8, 11.5] and got[k]["ou25"] == [1.45, 2.85] and got[k]["ah"][0] == -1.75
    p = tmp_path / "a.json"
    assert oddsapi.update_archive(got, datetime(2026, 12, 19, 9, tzinfo=timezone.utc), p) == 1
    assert oddsapi.update_archive(got, datetime(2026, 12, 19, 16, tzinfo=timezone.utc), p) == 0  # 시작 뒤엔 안 바꿈
    m = Match(date(2026, 12, 19), "Man City", "Hull", None, None, "t", odds=(1.2, 7.0, 12.0))
    assert oddsapi.apply([m], oddsapi.load_archive(p)) == 1
    assert m.odds == (1.25, 6.8, 11.5) and m.extra["odds_src"] == "pinnacle"


def test_oddsapi_scores_parse_and_merge():
    from big6 import oddsapi
    from big6.data import Match, merge
    from datetime import date
    ev = [{"completed": True, "commence_time": "2026-12-20T16:30:00Z", "home_team": "Arsenal",
           "away_team": "Manchester United", "scores": [{"name": "Manchester United", "score": "1"},
                                                        {"name": "Arsenal", "score": "3"}]},
          {"completed": False, "commence_time": "2026-12-21T16:30:00Z", "home_team": "Chelsea",
           "away_team": "Aston Villa", "scores": None}]
    got = oddsapi.parse_scores(ev)
    assert got == {"2026-12-20|Arsenal|Man United": [3, 1]}
    upcoming = [Match(date(2026, 12, 20), "Arsenal", "Man United", odds=(1.4, 5.0, 8.0))]
    ms = merge(upcoming, oddsapi.score_matches(got))
    assert (ms[0].hg, ms[0].ag, ms[0].odds) == (3, 1, (1.4, 5.0, 8.0))


def test_played_fixture_keeps_market_odds_and_result(tmp_path):
    from big6.cli import _with_market, latest_fixtures
    from big6.data import Match
    from datetime import date
    ms = [Match(date(2026, 12, 19), "Man City", "Hull", 2, 1, "t", odds=(1.2, 7.0, 12.0))]
    fx = [Match(date(2026, 12, 20), "Man City", "Hull", source="fixtures", extra={"no": "1"})]
    out = _with_market(fx, ms)
    assert out[0].date == date(2026, 12, 19) and out[0].odds == (1.2, 7.0, 12.0)
    assert out[0].extra["result"] == (2, 1) and out[0].extra["no"] == "1"
    (tmp_path / "260150.csv").write_text("no,date,home,away\n1,2026-12-20,Man City,Hull\n", encoding="utf-8")
    assert latest_fixtures(date(2026, 12, 21), tmp_path) is not None
    assert latest_fixtures(date(2026, 12, 21), tmp_path, ms=ms) is None


def test_proto_round_file_checked(tmp_path):
    import json
    from big6.cli import load_proto_round
    f = tmp_path / "p.json"
    assert load_proto_round(f) is None
    f.write_text(json.dumps({"no": 152, "open": "2026-12-23", "close": "2026-12-24"}))
    assert load_proto_round(f)["no"] == 152
    f.write_text(json.dumps({"no": 153, "open": "2026-12-25", "close": "2026-12-26"}))  # 금요일 회차는 일요일까지
    assert load_proto_round(f) is None
    f.write_text(json.dumps({"no": 153, "open": "2026-12-24", "close": "2026-12-25"}))  # 목요일 시작은 규칙 밖
    assert load_proto_round(f) is None


def test_teamstats_xg_sample_ties_and_kickoff():
    import datetime as dt
    from big6 import teamstats
    from big6.data import Match, parse_football_data
    st = {"HxG": 1.0, "AxG": 1.0}
    ms = [Match(dt.date(2026, 9, 1), "Arsenal", "Chelsea", 1, 1, extra={"st": st, "t": "20:00"}),
          Match(dt.date(2026, 12, 8), "Arsenal", "Chelsea", 5, 0, extra={"t": "20:00"})]  # 점수만 먼저 들어온 경기
    out = teamstats.build(ms, 2026, dt.date(2026, 12, 9))["detail"]["Arsenal"]
    assert out["per"]["gf"] == 3.0 and out["per"]["gf_x"] == 1.0 and out["per"]["n_x"] == 1
    d = teamstats.build(ms[:1], 2026, dt.date(2026, 9, 2))["detail"]
    assert d["Arsenal"]["rk"]["gf"] == d["Chelsea"]["rk"]["gf"] == 1  # 공동 순위
    ko = teamstats.recent_kickoffs(ms, dt.date(2026, 12, 9))
    assert ko["2026-09-01|Arsenal|Chelsea"].startswith("2026-09-01T19:00")  # 서머타임
    assert ko["2026-12-08|Arsenal|Chelsea"].startswith("2026-12-08T20:00")
    m = parse_football_data(b"Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG\nE0,20/12/2026,16:30,Arsenal,Man United,3,2\n")[0]
    assert teamstats.kickoff_utc(m) == "2026-12-20T16:30:00+00:00"
    for bad in ("TBD", "24:00", "", "20:00:00"):  # 이상한 시각은 모르는 것으로 (내보내기가 멈추지 않게)
        assert teamstats.kickoff_utc(Match(dt.date(2026, 9, 1), "Arsenal", "Chelsea", 1, 1, extra={"t": bad})) is None


def test_matchdays_from_openfootball_round():
    import datetime as dt
    from big6.cli import matchdays
    from big6.data import Match
    ms = [Match(dt.date(2026, 12, 29), "Tottenham", "Brighton", extra={"round": "Matchday 18"}),
          Match(dt.date(2025, 12, 29), "Tottenham", "Chelsea", extra={"round": "Matchday 18"}),  # 지난 시즌
          Match(dt.date(2027, 1, 2), "Arsenal", "Ipswich")]  # 라운드 정보 없음
    assert matchdays(ms, 2026) == {("Tottenham", "Brighton"): 18}
