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
        cfg = Config(draw_min=0.30, draw_gap=0.06, double_below=0.5)
        self.assertEqual(choose(0.6, 0.25, 0.15, cfg)[0], "H")
        self.assertEqual(choose(0.34, 0.32, 0.34, cfg)[0], "D")   # 팽팽하고 무 확률 높음
        pick, double, conf = choose(0.42, 0.30, 0.28, cfg)
        self.assertEqual((pick, double, conf), ("H", "HD", "하"))

    def test_market(self):
        p = market_probs((2.0, 3.5, 4.0))
        self.assertAlmostEqual(sum(p), 1.0)
        self.assertIsNone(market_probs(None))


if __name__ == "__main__":
    unittest.main()
