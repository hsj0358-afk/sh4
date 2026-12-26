/* 빌드업 시뮬레이터 — 선수별 패스 능력 (화면을 모른다)
 *
 * 선수마다 네 가지 패스(오른발 숏·롱, 왼발 숏·롱)의 '가능 거리 d(m)'와 '정확도 a(%)'를 적는다.
 * 뜻: 상대가 붙지 않고 몸이 편한 각도일 때, d 미터 앞 동료에게 찼을 때 a% 가 제자리에서 받을 수 있는 곳
 *     (숏은 좌우 1m, 롱은 좌우 2.5m 안)으로 간다.
 * 이것을 좌우 각도 오차의 표준편차로 바꾼다:  a = P(|오차| < 폭)  →  σ = 폭 / (d · z)
 * 방향만으로는 그만큼 나빠질 수 없을 때(아주 낮은 정확도)는 나머지를 '빗맞음'으로 친다: 공이 짧고 엉뚱하게 간다.
 * 가까우면 같은 각도로도 성공이 많아지고, 가능 거리를 넘으면 오차가 더 커지고 공이 닿는 거리에도 끝이 있다.
 * 거리는 숫자 대신 '누구에게'로 고른다(WHO). 5m 처럼 경기에 없는 거리로 적으면 옆 센터백에게도 못 주는 선수가 되기 때문이다.
 * 압박 · 몸의 각도 · 이동 · 논스톱은 core.js 의 kickPlan 이 여기에 곱한다.
 */
(function (root) {
  'use strict';
  const BU = root.BU, { clamp, lerp, DEG } = BU;
  const TOL = { short: 1, long: 2.5 }, CAP = 22 * DEG, KINDS = [['R', 'short'], ['R', 'long'], ['L', 'short'], ['L', 'long']];
  const BASE = { R: { short: { d: 16, a: 95 }, long: { d: 38, a: 60 } }, L: { short: { d: 16, a: 70 }, long: { d: 22, a: 35 } } };
  const WAS = { R: { short: [20, 90], long: [40, 60] }, L: { short: [12, 80], long: [20, 35] } };       // 예전 기본값. 손대지 않았으면 새 기본값으로 읽는다(능력은 거의 같다)
  /* 공을 가졌을 때 그 동료까지의 거리(이 게임에서 잰 중앙값) */
  const WHO = { short: [[8, '바로 앞 동료'], [16, '옆 센터백'], [23, '가까운 풀백'], [28, '공격형 미드필더']], long: [[22, '가까운 풀백'], [30, '앞선 미드필더'], [38, '반대쪽 풀백'], [45, '최전방']] };

  /* 정규분포에서 |오차| < z 일 확률 */
  const within = z => { const t = 1 / (1 + 0.3275911 * z / Math.SQRT2), x = z / Math.SQRT2; return 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); };
  const zOf = a => { let lo = 0, hi = 4; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (within(m) < a) lo = m; else hi = m; } return (lo + hi) / 2; };
  const of = (s, foot, kind) => (s && s[foot] && s[foot][kind === 'long' ? 'long' : 'short']) || BASE[foot][kind === 'long' ? 'long' : 'short'];

  /* 빗맞을 확률 */
  function mishit(s, foot, kind) { const k = of(s, foot, kind), w = TOL[kind === 'long' ? 'long' : 'short']; return clamp(1 - k.a / 100 / within(w / (k.d * CAP)), 0, 0.95); }
  /* 각도 오차(라디안). D 가 가능 거리를 넘으면 넘은 만큼 커진다 */
  function sigma(s, foot, kind, D) {
    const k = of(s, foot, kind), base = TOL[kind === 'long' ? 'long' : 'short'] / (k.d * Math.max(0.06, zOf(clamp(k.a, 3, 99) / 100)));
    return Math.min(CAP, base * (1 + 0.15 * Math.max(0, D / k.d - 1)) * (kind === 'out' ? 1.4 : 1));
  }
  /* D 미터 앞 동료에게 좋은 자세로 찼을 때의 성공 비율. 상대가 끊는 것은 넣지 않는다 */
  const chance = (s, foot, kind, D, more) => D > reach(s, foot, kind) * 1.15 ? 0 : (1 - mishit(s, foot, kind)) * within(TOL[kind === 'long' ? 'long' : 'short'] / (Math.max(1, D) * Math.min(CAP, sigma(s, foot, kind, D) * (more || 1))));       // more: 자세·압박으로 커진 비율
  /* 있는 힘껏 찼을 때 닿는 거리. 숏 28m · 롱 30m 는 누구나 찰 수 있다고 본다 — 가능 거리를 넘으면 힘이 아니라 정확도가 먼저 무너진다 */
  const reach = (s, foot, kind) => clamp(of(s, foot, kind).d * (kind === 'long' ? 1.25 : 1.5), kind === 'long' ? 30 : 28, kind === 'long' ? 62 : 36);

  /* 누르고 있는 시간(초) ↔ 공이 가는 거리(m). 짧게 누르면 약하게, 오래 누르면 세게 */
  const HOLD = { t0: 0.08, short: { lo: 4, t: 0.95 }, long: { lo: 12, t: 1.1 } };
  function power(s, foot, kind, hold) { const h = HOLD[kind === 'long' ? 'long' : 'short']; return lerp(h.lo, reach(s, foot, kind), clamp((hold - HOLD.t0) / h.t, 0, 1)); }
  function holdFor(s, foot, kind, D) { const h = HOLD[kind === 'long' ? 'long' : 'short']; return HOLD.t0 + h.t * clamp((D - h.lo) / (reach(s, foot, kind) - h.lo), 0, 1); }
  /* 알맞은 세기로 치는 폭: 동료까지 거리의 ±18% (적어도 2m). 이 안이면 동료 발밑에 맞춰 준다 */
  const slack = D => Math.max(2, D * 0.18), matched = (pow, D) => Math.abs(pow - D) <= slack(D);

  const num = (v, lo, hi, d) => { v = Math.round(+v); return isFinite(v) ? clamp(v, lo, hi) : d; };
  /* 밖에서 들어온 값(저장된 값·공유 코드)을 쓸 수 있는 모양으로 고친다 */
  function clean(o) {
    o = o && typeof o === 'object' ? o : {}; const r = { id: String(o.id || Math.random().toString(36).slice(2, 9)).slice(0, 16), name: String(o.name || '선수').slice(0, 12), no: num(o.no, 1, 99, 4), pos: /^[A-Z]{2,3}$/.test(o.pos) ? o.pos : 'LCB', R: {}, L: {}, v: 2 };
    for (const [f, k] of KINDS) { const q = o[f] && o[f][k] || {}, b = BASE[f][k]; r[f][k] = { d: num(q.d, 2, k === 'long' ? 60 : 30, b.d), a: num(q.a, 3, 99, b.a) };
      if (o.v !== 2 && r[f][k].d === WAS[f][k][0] && r[f][k].a === WAS[f][k][1]) Object.assign(r[f][k], b);
      else if (o.v !== 2 && r[f][k].d < (k === 'long' ? 20 : 12)) { r[f][k].d = k === 'long' ? 22 : 16; r.old = 1; }       // 예전에 m 로 적은 값: 경기에 없는 짧은 거리는 가장 가까운 동료로 읽고, 다시 봐 달라고 알린다
    } if (o.old) r.old = 1; return r;
  }
  BU.Skill = { BASE, WHO, KINDS, TOL, sigma, mishit, chance, reach, power, holdFor, slack, matched, within, clean, HOLD };
  if (typeof module !== 'undefined') module.exports = BU;
})(typeof globalThis !== 'undefined' ? globalThis : this);
