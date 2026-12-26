/* 빌드업 시뮬레이터 — 선수별 패스 기술 (화면을 모른다)
 *
 * 누구에게 주느냐가 아니라 패스 기술을 적는다: 네 가지 패스(오른발 숏·롱, 왼발 숏·롱)마다, 거리별로 열 번 차서 몇 번 제대로 가는가(10% 단위).
 * 뜻: 상대가 붙지 않고 몸이 편한 각도일 때, 숏은 좌우 1m, 롱은 좌우 2.5m 안으로 간 비율.
 * 적힌 거리 사이는 곧은 선으로 잇고, 그 확률 p 를 좌우 각도 오차의 표준편차로 바꾼다:  p = P(|오차| < 폭)  →  σ = 폭 / (D · z(p))
 * 방향만으로는 그만큼 나빠질 수 없을 때(아주 낮은 확률)는 나머지를 '빗맞음'으로 친다: 공이 짧고 엉뚱하게 간다.
 * 압박 · 몸의 각도 · 이동 · 논스톱은 core.js 의 kickPlan 이 여기에 곱한다.
 */
(function (root) {
  'use strict';
  const BU = root.BU, { clamp, lerp, DEG } = BU;
  const TOL = { short: 1, long: 2.5 }, CAP = 22 * DEG, KINDS = [['R', 'short'], ['R', 'long'], ['L', 'short'], ['L', 'long']];
  /* 적는 거리(m)와 기본값(%) */
  const DIST = { short: [5, 10, 15, 20, 25], long: [20, 30, 40, 50] };
  const BASE = { R: { short: [100, 100, 90, 80, 70], long: [90, 70, 60, 40] }, L: { short: [100, 90, 70, 60, 50], long: [40, 30, 10, 0] } };
  /* 참고: 공을 잡은 순간 그 동료까지의 거리(이 게임에서 잰 중앙값) */
  const REF = { '옆 센터백': 16, '가까운 풀백': 23, '반대쪽 풀백': 38 };

  /* 정규분포에서 |오차| < z 일 확률 */
  const within = z => { const t = 1 / (1 + 0.3275911 * z / Math.SQRT2), x = z / Math.SQRT2; return 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); };
  const zOf = a => { let lo = 0, hi = 4; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (within(m) < a) lo = m; else hi = m; } return (lo + hi) / 2; };
  const kd = kind => kind === 'long' ? 'long' : 'short', of = (s, foot, kind) => (s && s[foot] && s[foot][kd(kind)]) || BASE[foot][kd(kind)];

  /* D 미터에서의 확률(0~1). 적힌 거리 사이는 곧은 선, 마지막 거리 뒤로는 그 기울기로(적어도 1m 에 1.5%) 떨어진다. 첫 거리보다 가까우면 첫 거리의 기술 그대로다 */
  function pct(s, foot, kind, D) {
    const P = of(s, foot, kind), X = DIST[kd(kind)], n = X.length - 1; if (D <= X[0]) return P[0] / 100;
    for (let i = 1; i <= n; i++) if (D <= X[i]) return lerp(P[i - 1], P[i], (D - X[i - 1]) / (X[i] - X[i - 1])) / 100;
    return Math.max(0, P[n] - Math.max(1.5, (P[n - 1] - P[n]) / (X[n] - X[n - 1])) * (D - X[n])) / 100;
  }
  const near = (kind, D) => Math.max(D, DIST[kd(kind)][0]), FULL = 0.97;
  /* 열 번 다 맞는 거리에서는 그 거리로 실력의 끝을 알 수 없다. 그렇게 맞는 가장 먼 거리에서 잰다 */
  function edge(s, foot, kind) { let lo = DIST[kd(kind)][0], hi = 80; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (pct(s, foot, kind, m) >= FULL) lo = m; else hi = m; } return lo; }
  /* 빗맞을 확률 */
  function mishit(s, foot, kind, D) { D = near(kind, D); return clamp(1 - pct(s, foot, kind, D) / within(TOL[kd(kind)] / (D * CAP)), 0, 0.95); }
  /* 각도 오차(라디안) */
  function sigma(s, foot, kind, D) {
    D = near(kind, D); const p = pct(s, foot, kind, D), full = p >= FULL;
    return Math.min(CAP, TOL[kd(kind)] / ((full ? edge(s, foot, kind) : D) * zOf(clamp(p, 0.03, FULL))) * (kind === 'out' ? 1.4 : 1));
  }
  /* D 미터 앞 동료에게 좋은 자세로 찼을 때의 성공 비율. 상대가 끊는 것은 넣지 않는다 */
  const chance = (s, foot, kind, D, more) => D > reach(s, foot, kind) * 1.15 || pct(s, foot, kind, D) <= 0 ? 0 : (1 - mishit(s, foot, kind, D)) * within(TOL[kd(kind)] / (Math.max(1, D) * Math.min(CAP, sigma(s, foot, kind, D) * (more || 1))));       // more: 자세·압박으로 커진 비율
  /* 있는 힘껏 찼을 때 닿는 거리: 한 번이라도 맞는 가장 먼 거리의 조금 뒤. 숏 28m · 롱 30m 는 누구나 찰 수 있다고 본다 — 힘이 아니라 정확도가 먼저 무너진다 */
  const reach = (s, foot, kind) => { const P = of(s, foot, kind), X = DIST[kd(kind)]; let far = 0; P.forEach((v, i) => { if (v > 0) far = X[i]; }); return clamp(far * 1.1, kind === 'long' ? 30 : 28, 62); };

  /* 누르고 있는 시간(초) ↔ 공이 가는 거리(m). 짧게 누르면 약하게, 오래 누르면 세게 */
  const HOLD = { t0: 0.08, short: { lo: 4, t: 0.95 }, long: { lo: 12, t: 1.25 } };
  function power(s, foot, kind, hold) { const h = HOLD[kind === 'long' ? 'long' : 'short']; return lerp(h.lo, reach(s, foot, kind), clamp((hold - HOLD.t0) / h.t, 0, 1)); }
  function holdFor(s, foot, kind, D) { const h = HOLD[kind === 'long' ? 'long' : 'short']; return HOLD.t0 + h.t * clamp((D - h.lo) / (reach(s, foot, kind) - h.lo), 0, 1); }
  /* 알맞은 세기로 치는 폭: 동료까지 거리의 ±18% (적어도 2m). 이 안이면 동료 발밑에 맞춰 준다 */
  const slack = D => Math.max(2, D * 0.18), matched = (pow, D) => Math.abs(pow - D) <= slack(D);

  const num = (v, lo, hi, d) => { v = Math.round(+v); return isFinite(v) ? clamp(v, lo, hi) : d; };
  /* 거리별 확률 한 줄을 고친다: 10% 단위, 0~100, 멀수록 높아지지 않게 */
  const line = (P, k, b) => { let top = 100; return DIST[k].map((_, i) => (top = Math.min(top, Math.round(num(P[i], 0, 100, b[i]) / 10) * 10))); };
  /* 한 칸을 바꾼다. 가까운 거리가 먼 거리보다 어려울 수는 없으므로 나머지를 맞춘다 */
  const put = (P, i, v) => P.map((q, j) => j === i ? v : j < i ? Math.max(q, v) : Math.min(q, v));
  /* 예전 방식('d 미터에 a%' 하나)을 거리별 확률로 옮긴다. 손대지 않은 기본값은 새 기본값으로, 5m 처럼 짧게 적은 값은 옆 센터백·가까운 풀백 거리로 읽는다 */
  const WAS = [{ R: { short: [20, 90], long: [40, 60] }, L: { short: [12, 80], long: [20, 35] } }, { R: { short: [16, 95], long: [38, 60] }, L: { short: [16, 70], long: [22, 35] } }];
  function older(q, f, k, v) {
    let d = num(q.d, 2, 60, 0); const a = num(q.a, 3, 99, 0), w = WAS[v === 2 ? 1 : 0][f][k]; if (!d || !a || (d === w[0] && a === w[1])) return null;
    if (v !== 2 && d < (k === 'long' ? 20 : 12)) d = k === 'long' ? 22 : 16;
    const sg = TOL[k] / (d * zOf(a / 100)); return DIST[k].map(D => 100 * within(TOL[k] / (D * sg * (1 + 0.15 * Math.max(0, D / d - 1)))));
  }
  /* 밖에서 들어온 값(저장된 값·공유 코드)을 쓸 수 있는 모양으로 고친다 */
  function clean(o) {
    o = o && typeof o === 'object' ? o : {}; const r = { id: String(o.id || Math.random().toString(36).slice(2, 9)).slice(0, 16), name: String(o.name || '선수').slice(0, 12), no: num(o.no, 1, 99, 4), pos: /^[A-Z]{2,3}$/.test(o.pos) ? o.pos : 'LCB', R: {}, L: {}, v: 3 };
    for (const [f, k] of KINDS) { const q = o[f] && o[f][k]; let P = Array.isArray(q) ? q : null; if (!P && q && typeof q === 'object' && (P = older(q, f, k, o.v))) r.old = 1; r[f][k] = line(P || BASE[f][k], k, BASE[f][k]); }
    if (o.old) r.old = 1; return r;
  }
  BU.Skill = { BASE, DIST, REF, KINDS, TOL, pct, put, sigma, mishit, chance, reach, power, holdFor, slack, matched, within, clean, HOLD };
  if (typeof module !== 'undefined') module.exports = BU;
})(typeof globalThis !== 'undefined' ? globalThis : this);
