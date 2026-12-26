/* 빌드업 시뮬레이터 — 포메이션과 전술 (화면을 모른다)
 *
 * 공격(우리 팀): 포메이션별 기준 자리를 공 위치로 밀어 두고, 그 둘레에서 '패스가 들어올 수 있는 자리'를
 *   스스로 찾는다. 여기에 침투·내려받기·오버랩 같은 약속된 움직임이 얹힌다.
 * 수비(상대 팀): 세 줄(앞·중간·뒤)을 공에 맞춰 옮기는 지역방어가 기본이고, 공 가진 선수마다
 *   누가 튀어나가 압박할지는 포메이션별 비용표가 정한다. 나머지는 자기 구역의 공격수 패스길을 막는다.
 */
(function (root) {
  'use strict';
  const BU = root.BU = root.BU || {};
  const { clamp, lerp, hyp, wrap, dist, yawTo, DEG, rollAt, groundSpeed, timeToReach, lofted, arrive, RUN } = BU;

  /* ------------------------------------------------ 우리 팀 포메이션
   * d = 공이 우리 진영 깊숙이(x≈-40) 있을 때, m = 공이 하프라인(x≈0)에 있을 때의 자리 [x, z]
   * kz = 공을 따라 좌우로 움직이는 비율, R = 스스로 자리를 고르는 반경, g = 역할 묶음 */
  const BACK = [
    { k: 'GK', lab: 'GK', no: 1, g: 'GK', d: [-49, 0], m: [-36, 0], kz: 0.14, R: 2 },
    { k: 'LB', lab: 'LB', no: 3, g: 'FB', d: [-30, -29], m: [1, -29], kz: 0.05, R: 4.5 },
    { k: 'LCB', lab: 'LCB', no: 5, g: 'CB', d: [-37.5, -8], m: [-14, -7], kz: 0.2, R: 3 },
    { k: 'RCB', lab: 'RCB', no: 5, g: 'CB', d: [-37.5, 8], m: [-14, 7], kz: 0.2, R: 3 },
    { k: 'RB', lab: 'RB', no: 2, g: 'FB', d: [-30, 29], m: [1, 29], kz: 0.05, R: 4.5 }
  ];
  const ATTACK = {
    '4231': BACK.concat([
      { k: 'DM', lab: 'DM', no: 6, g: 'PIV', d: [-26, -4.5], m: [-4, -5], kz: 0.38, R: 6 },
      { k: 'CM', lab: 'CM', no: 8, g: 'PIV', d: [-20.5, 6.5], m: [2, 7], kz: 0.36, R: 6.5 },
      { k: 'AM', lab: 'AM', no: 10, g: 'AM', d: [-7, 0], m: [14, 0], kz: 0.42, R: 8 },
      { k: 'LW', lab: 'LW', no: 11, g: 'W', d: [0, -25], m: [21, -26], kz: 0.12, R: 6.5 },
      { k: 'RW', lab: 'RW', no: 7, g: 'W', d: [0, 25], m: [21, 26], kz: 0.12, R: 6.5 },
      { k: 'ST', lab: 'ST', no: 9, g: 'ST', d: [6, 0], m: [30, 0], kz: 0.22, R: 6 }
    ]),
    '4141': BACK.concat([
      { k: 'DM', lab: 'DM', no: 6, g: 'PIV', d: [-26, 0], m: [-5, 0], kz: 0.4, R: 7 },
      { k: 'CML', lab: 'CM', no: 10, g: 'IM', d: [-11, -10], m: [11, -10], kz: 0.3, R: 7.5 },
      { k: 'CMR', lab: 'CM', no: 8, g: 'IM', d: [-11, 10], m: [11, 10], kz: 0.3, R: 7.5 },
      { k: 'LW', lab: 'LW', no: 11, g: 'W', d: [1, -29], m: [23, -29], kz: 0.06, R: 4.5 },
      { k: 'RW', lab: 'RW', no: 7, g: 'W', d: [1, 29], m: [23, 29], kz: 0.06, R: 4.5 },
      { k: 'ST', lab: 'ST', no: 9, g: 'ST', d: [6, 0], m: [30, 0], kz: 0.22, R: 6 }
    ]),
    '442': BACK.concat([
      { k: 'CML', lab: 'CM', no: 6, g: 'PIV', d: [-25, -6], m: [-3, -6], kz: 0.38, R: 6.5 },
      { k: 'CMR', lab: 'CM', no: 8, g: 'PIV', d: [-20.5, 6.5], m: [2, 6.5], kz: 0.38, R: 6.5 },
      { k: 'LW', lab: 'LW', no: 11, g: 'W', d: [-6, -25], m: [15, -26], kz: 0.14, R: 6 },
      { k: 'RW', lab: 'RW', no: 7, g: 'W', d: [-6, 25], m: [15, 26], kz: 0.14, R: 6 },
      { k: 'STL', lab: 'ST', no: 10, g: 'SS', d: [0, -5], m: [23, -5], kz: 0.3, R: 7.5 },
      { k: 'STR', lab: 'ST', no: 9, g: 'ST', d: [6, 5], m: [30, 5], kz: 0.22, R: 6 }
    ])
  };

  /* ------------------------------------------------ 상대 팀 포메이션 (수비 블록)
   * ln = 줄(F 앞, M 중간, B 뒤), dx = 그 줄에서의 앞뒤 차이, z = 좌우 간격 */
  const DBACK = [
    { k: 'GK', no: 1, g: 'GK', ln: 'G', dx: 0, z: 0 },
    { k: 'RB', no: 2, g: 'FB', ln: 'B', dx: -1, z: -19 },
    { k: 'RCB', no: 4, g: 'CB', ln: 'B', dx: 0, z: -6.5 },
    { k: 'LCB', no: 5, g: 'CB', ln: 'B', dx: 0, z: 6.5 },
    { k: 'LB', no: 3, g: 'FB', ln: 'B', dx: -1, z: 19 }
  ];
  const DEFEND = {
    '442': DBACK.concat([
      { k: 'RM', no: 7, g: 'WM', ln: 'M', dx: -1, z: -21 },
      { k: 'CMR', no: 8, g: 'CM', ln: 'M', dx: 0.5, z: -6.5 },
      { k: 'CML', no: 6, g: 'CM', ln: 'M', dx: 0.5, z: 6.5 },
      { k: 'LM', no: 11, g: 'WM', ln: 'M', dx: -1, z: 21 },
      { k: 'STR', no: 9, g: 'ST', ln: 'F', dx: 0, z: -6 },
      { k: 'STL', no: 10, g: 'ST', ln: 'F', dx: 0, z: 6 }
    ]),
    '4231': DBACK.concat([
      { k: 'DMR', no: 6, g: 'CM', ln: 'M', dx: 2, z: -6 },
      { k: 'DML', no: 8, g: 'CM', ln: 'M', dx: 2, z: 6 },
      { k: 'RW', no: 7, g: 'WM', ln: 'M', dx: -4, z: -20 },
      { k: 'AM', no: 10, g: 'AM', ln: 'F', dx: 6, z: 0 },
      { k: 'LW', no: 11, g: 'WM', ln: 'M', dx: -4, z: 20 },
      { k: 'ST', no: 9, g: 'ST', ln: 'F', dx: 0, z: 0 }
    ]),
    '4141': DBACK.concat([
      { k: 'DM', no: 6, g: 'DM', ln: 'M', dx: 7, z: 0 },
      { k: 'RW', no: 7, g: 'WM', ln: 'M', dx: -1, z: -21 },
      { k: 'CMR', no: 8, g: 'CM', ln: 'M', dx: -2, z: -7.5 },
      { k: 'CML', no: 10, g: 'CM', ln: 'M', dx: -2, z: 7.5 },
      { k: 'LW', no: 11, g: 'WM', ln: 'M', dx: -1, z: 21 },
      { k: 'ST', no: 9, g: 'ST', ln: 'F', dx: 0, z: 0 }
    ])
  };

  /* 공 가진 선수의 역할(열쇠)에 누가 나가나 — 값은 '몇 초 늦은 것으로 치나' (작을수록 먼저 나간다) */
  const PRESS_COST = {
    '442': {
      GK: { ST: 0 }, CB: { ST: 0, WM: 2.6, CM: 3.2 }, FB: { WM: 0, ST: 1.6, CM: 1.3, FB: 1.7 },
      PIV: { CM: 0, ST: 0.35, WM: 1.3 }, IM: { CM: 0, CB: 1.1, WM: 0.8, FB: 1.4 }, AM: { CM: 0, CB: 0.6, WM: 1 },
      W: { FB: 0, WM: 0.4, CM: 1 }, SS: { CB: 0.2, CM: 0 }, ST: { CB: 0, CM: 0.6, FB: 0.9 }
    },
    '4231': {
      GK: { ST: 0 }, CB: { ST: 0, AM: 0.9, WM: 2.0, CM: 3.6 }, FB: { WM: 0, AM: 1.6, CM: 1.6, FB: 1.6 },
      PIV: { AM: 0, CM: 0.5, ST: 0.9, WM: 1.5 }, IM: { CM: 0, AM: 0.8, CB: 1.2, WM: 1 }, AM: { CM: 0, CB: 0.7, WM: 1.2 },
      W: { FB: 0, WM: 0.5, CM: 1 }, SS: { CM: 0, CB: 0.3 }, ST: { CB: 0, CM: 0.5, FB: 0.9 }
    },
    '4141': {
      GK: { ST: 0.6 }, CB: { ST: 0.1, CM: 0.9, WM: 2.4 }, FB: { WM: 0, CM: 0.9, FB: 1.6 },
      PIV: { CM: 0, ST: 0.7, DM: 1.0, WM: 1.6 }, IM: { DM: 0, CM: 0.3, CB: 1, WM: 1 }, AM: { DM: 0, CM: 0.4, CB: 0.8 },
      W: { FB: 0, WM: 0.4, DM: 1.4, CM: 1.2 }, SS: { DM: 0, CB: 0.3 }, ST: { CB: 0, DM: 0.3, FB: 0.9 }
    }
  };
  /* 센터백을 압박할 때 등 뒤로 지우는 상대: 442 는 가운데 미드필더, 4231 은 반대쪽 센터백, 4141 은 안쪽 미드필더 */
  const DENY = { '442': 'PIV', '4231': 'CB', '4141': 'PIV' };

  const PRESS = [
    { name: '없음', gap: 20, minF: -12, minB: 17, base: 0.1, mark: 0.2, react: 0.5, tackle: 99, engage: 60, hold: 10, still: true },   // 조작 익히기: 자리만 지킨다
    { name: '낮음', gap: 17, minF: -21, minB: 13, base: 0.2, mark: 0.3, react: 0.4, tackle: 0.55, engage: -27, hold: 8.5 },
    { name: '보통', gap: 12, minF: -29, minB: 5, base: 0.36, mark: 0.46, react: 0.33, tackle: 0.47, engage: -36, hold: 5 },
    { name: '높음', gap: 8.5, minF: -36, minB: -1, base: 0.56, mark: 0.62, react: 0.27, tackle: 0.35, engage: -60, hold: 0 }
  ];

  /* ------------------------------------------------ 패스길 계산 */
  /* 공이 a 에서 rec 까지 갈 때 상대가 먼저 닿을 여유(초). 양수면 안전. */
  function passOption(W, a, rec, kind, vmax, o) {
    o = o || {};
    const opp = W.P.filter(p => p.team !== rec.team), react = o.react == null ? 0.24 : o.react;
    const lead = 0.35;
    const to = { x: rec.x + rec.vx * lead, z: rec.z + rec.vz * lead };
    if (o.to) { to.x = o.to.x; to.z = o.to.z; }
    const D = hyp(to.x - a.x, to.z - a.z), ux = (to.x - a.x) / (D || 1), uz = (to.z - a.z) / (D || 1);
    let near = 99, nearP = null;
    for (const q of opp) { const d = dist(q, to); if (d < near) { near = d; nearP = q; } }
    let packed = 0;
    for (const q of opp) if (q.g !== 'GK' && q.x > a.x + 0.5 && q.x < to.x - 0.5) packed++;
    const res = { rec: rec.i, kind, D, to, space: near, spaceBy: nearP ? nearP.i : -1, packed, prog: to.x - a.x, margin: 9, by: -1, p: 0, T: 0, off: false, slack: 9 };
    if (rec.x > 0.1 && rec.x > offsideLine(W) + 0.15) { res.off = true; res.margin = -1; return res; }      // 오프사이드 자리에는 주지 않는다
    if (kind === 'long') {
      const L = lofted(clamp(D, 14, 62), D > 40 ? 36 : 32);
      res.T = L.T;
      const tr = timeToReach(rec, to, 0.5);
      let td = 9, by = -1;
      for (const q of opp) { const t = timeToReach(q, to, 0.7, RUN.plan) + react + 0.1; if (t < td) { td = t; by = q.i; } }
      // 떨어지는 자리에 누가 먼저 자리를 잡나. 상대는 공을 마주 보므로 조금 유리하다.
      res.margin = td - Math.max(tr, L.T * 0.55) - 0.55;
      res.by = by;
      res.p = 1 / (1 + Math.exp(-2.6 * res.margin)) * clamp(0.93 - (D - 20) / 130, 0.45, 0.9);
      if (tr > L.T + 0.35) res.p *= 0.35;
      return res;
    }
    let v0 = Math.min(groundSpeed(D, o.vEnd || arrive(0)) * (o.pace || 1), vmax || 22);
    const total = rollAt(v0, 99);
    if (total.d < D) { res.p = 0.12; res.margin = -1; res.T = 9; return res; }
    for (let t = 0.05; t < 6; t += 0.07) {
      const s = rollAt(v0, t).d;
      res.T = t;
      if (s >= D) break;
      const pt = { x: a.x + ux * s, z: a.z + uz * s }, left = D - s;
      for (const q of opp) {
        const dq = hyp(q.x - pt.x, q.z - pt.z);
        if (dq > RUN.top * t + 1.5) continue;       // 이 시간 안에 올 수 없는 거리
        let m = timeToReach(q, pt, 0.62, RUN.plan) + (dq < 0.7 ? 0 : react) - t;
        if (left < 1.2) m += 0.22;       // 받는 선수가 몸으로 지킬 수 있는 마지막 구간
        if (m < res.margin) { res.margin = m; res.by = q.i; }
      }
    }
    res.p = 1 / (1 + Math.exp(-7.2 * (res.margin - 0.02)));
    res.slack = slackAt(opp, to, res.T, react);
    return res;
  }

  /* 받은 뒤 압박이 닿기까지 남는 시간(초) */
  function slackAt(opp, to, t, react) { let m = 9; for (const q of opp) if (q.g !== 'GK') m = Math.min(m, timeToReach(q, to, 0.9, RUN.plan) + react - t); return m; }

  /* 빠른 근사: a→b 직선에서 가장 가까운 상대가 얼마나 비켜 있나 (0 막힘 ~ 1 열림) */
  function laneOpen(opp, a, b) {
    const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1, L = Math.sqrt(L2);
    let best = 1;
    for (const q of opp) {
      const s = clamp(((q.x - a.x) * dx + (q.z - a.z) * dz) / L2, 0, 1), along = s * L;
      if (along < 0.8) continue;
      const off = hyp(a.x + dx * s - q.x, a.z + dz * s - q.z), need = 0.8 + along * 0.11;
      best = Math.min(best, clamp((off - need * 0.55) / (need + 1.1), 0, 1));
    }
    return best;
  }

  /* 선택지의 값어치: 상대를 몇 명 지나치나 · 전진 · 받은 뒤 여유. 0~1 근처. */
  function optionValue(o) {
    return 0.26 + clamp(o.prog, -14, 30) * 0.011 + Math.min(o.packed, 8) * 0.055 + clamp((o.space - 1.5) / 7, 0, 1) * 0.24 - clamp((o.D - 24) / 20, 0, 1) * 0.14;
  }
  function optionScore(o, fromX) {
    const risk = 0.34 + clamp((-fromX - 5) / 45, 0, 1) * 0.42;       // 우리 골문에 가까울수록 뺏기면 비싸다
    return o.p * optionValue(o) - (1 - o.p) * risk;
  }

  /* ------------------------------------------------ 공격 (우리 팀) */
  function offsideLine(W) {
    const xs = W.P.filter(p => p.team === 1).map(p => p.x).sort((a, b) => b - a);
    return Math.max(0, xs[1], W.ball.x);
  }
  function attackBase(W, p) {
    const b = W.focus, s = p.slot, t = clamp((b.x + 40) / 40, -0.15, 1.45);
    let x = lerp(s.d[0], s.m[0], t), z = lerp(s.d[1], s.m[1], t) + s.kz * b.z;
    if (s.g === 'FB' && Math.sign(b.z) !== Math.sign(s.d[1]) && Math.abs(b.z) > 6) { z *= 0.86; x += 2; }
    if (s.g === 'FB' && W.plan.fbHigh === s.k) x += 9;
    if (s.g === 'W' && W.plan.tuck === s.k) z *= 0.55;
    if (W.plan.drop && b.x < -20) {                                 // 수비형 미드필더가 두 센터백 사이로 내려온다
      if (s.k === 'DM') { x = Math.min(-38, b.x + 1); z = b.z * 0.12; }
      if (s.g === 'CB') z = Math.sign(s.d[1]) * 16.5 + b.z * 0.1;
      if (s.g === 'FB') x += 7;
    }
    if (s.g === 'CB' && W.ball.owner >= 0 && W.P[W.ball.owner].g === 'CB' && W.ball.owner !== p.i) x = Math.min(x, W.P[W.ball.owner].x + 0.5);
    return { x: clamp(x, -50, 50), z: clamp(z, -32.5, 32.5) };
  }

  function attackThink(W, p) {
    const rng = W.rng, ball = W.ball, opp = W.oppList, off = offsideLine(W);
    const base = attackBase(W, p);
    p.base = base;
    if (p.run && (W.t > p.run.until || (W.pass && W.pass.to === p.i))) p.run = null;
    if (p.run) {
      p.tx = p.run.x; p.tz = p.run.z; p.spd = p.run.spd;
      if (p.run.hold && p.x > off - 0.6) { p.tx = Math.min(p.tx, off - 0.5); }
      p.lookBall = true; return;
    }
    if (p.g === 'GK') { p.tx = base.x; p.tz = base.z; p.spd = 3.5; return; }
    const c = seek(W, p, base, rng, [p.tx, p.tz]);
    p.tx = c.x; p.tz = c.z;
    const d = hyp(p.x - c.x, p.z - c.z);
    p.spd = clamp(1.6 + d * 0.75, 1.6, p.g === 'CB' ? 4.9 : 5.8);
  }

  /* 기준 자리 둘레에서 패스길이 열리고 상대와 동료에게서 떨어진 자리를 고른다 */
  function seek(W, p, base, rng, keep) {
    const opp = W.oppList, off = offsideLine(W), from = W.focus, R = p.slot.R;
    let best = -1e9, bx = base.x, bz = base.z;
    const cand = [keep, [base.x, base.z]];
    for (let i = 0; i < 9; i++) { const a = rng() * 6.283, r = R * Math.sqrt(rng()); cand.push([base.x + Math.cos(a) * r, base.z + Math.sin(a) * r]); }
    const support = p.g === 'PIV' || p.g === 'FB' || p.g === 'CB';
    for (let i = 0; i < cand.length; i++) {
      const c = { x: clamp(cand[i][0], -50, Math.min(50, off - 0.6)), z: clamp(cand[i][1], -33, 33) };
      const d0 = hyp(c.x - base.x, c.z - base.z);
      if (d0 > R * 1.25) continue;
      let near = 9, mate = 12;
      for (const q of opp) { const d = hyp(q.x - c.x, q.z - c.z); if (d < near) near = d; }
      for (const q of W.usList) if (q !== p) { const d = hyp((q === p ? q.x : (q.tx == null || q.user ? q.x : q.tx)) - c.x, (q.tz == null || q.user ? q.z : q.tz) - c.z); if (d < mate) mate = d; }
      let s = laneOpen(opp, from, c) * (support ? 1.5 : 1.15);
      s += clamp(near / 7, 0, 1) * 0.95;
      s -= d0 / R * 0.55;
      s -= clamp((8 - mate) / 8, 0, 1) * 0.9;
      const db = hyp(c.x - from.x, c.z - from.z);
      s -= clamp((8 - db) / 8, 0, 1) * 0.8;                         // 공 가진 동료에게 너무 붙지 않는다
      if (i === 0) s += 0.32;                                       // 자리를 자꾸 바꾸지 않는다
      if (s > best) { best = s; bx = c.x; bz = c.z; }
    }
    return { x: bx, z: bz };
  }
  /* 내가 가면 좋은 자리 (0.4초마다). 동료를 움직이는 난수와 따로 굴려, 안내를 켜고 꺼도 경기가 달라지지 않는다 */
  function userSpot(W) {
    const u = W.user, S = W.uspot || (W.uspot = { at: -9, x: u.x, z: u.z, rng: BU.RNG(W.seed + 7) });
    if (W.t >= S.at) { S.at = W.t + 0.4; const q = seek(W, u, attackBase(W, u), S.rng, [S.x, S.z]); S.x = q.x; S.z = q.z; }
    return S;
  }

  /* 약속된 움직임: 공 가진 선수가 앞을 보고 여유가 있을 때 하나씩 튀어나온다 */
  function scheduleRuns(W) {
    if (W.t < W.nextRun) return;
    W.nextRun = W.t + W.rng.range(1.7, 3.2);
    const o = W.ball.owner; if (o < 0) return;
    const c = W.P[o]; if (c.team !== 0 || W.phase !== 'live') return;
    let near = 99; for (const q of W.oppList) near = Math.min(near, dist(q, c));
    const facing = Math.abs(wrap(c.yaw)) < 75 * DEG, free = near > 3.2 && facing;
    const F = W.form, off = offsideLine(W), by = k => W.usList.find(p => p.k === k), side = Math.sign(c.z || 1);
    const L = [];
    const add = (p, w, type, x, z, spd, dur, hold) => { if (p && !p.user && !p.run && p.i !== o) L.push([{ p, type, x, z, spd, dur, hold }, w]); };
    const st = by('ST') || by('STR'), st2 = by('STL'), w = by(side < 0 ? 'LW' : 'RW'), fw = by(side < 0 ? 'RW' : 'LW');
    const fb = by(side < 0 ? 'LB' : 'RB');
    if (free && c.x > -44) {
      add(st, 1.1, '침투', Math.min(off + 13, 47), clamp(st.z + side * 8, -26, 26), RUN.top, 2.6, true);
      if (w) add(w, F === '4141' ? 0.7 : 1, '침투', Math.min(off + 11, 47), w.z * 0.72, RUN.top, 2.4, true);
      if (fb && c.g === 'CB') add(fb, F === '442' ? 1.1 : 0.7, '오버랩', fb.x + 13, Math.sign(fb.z) * 31, 5.9, 2.4, false);
    }
    if (F === '4231') {
      const am = by('AM');
      add(am, 1.6, '내려받기', clamp(c.x + 17, -30, 20), c.z * 0.45 + side * 4, 5.2, 2, false);
      add(w, 0.7, '안쪽으로', w.x - 5, w.z * 0.5, 5, 2, false);
      const cm = by('CM'); add(cm, 0.7, '내려받기', clamp(c.x + 9, -36, 10), side * 11, 4.8, 1.8, false);
    } else if (F === '4141') {
      const im = by(side < 0 ? 'CML' : 'CMR'), im2 = by(side < 0 ? 'CMR' : 'CML');
      add(im, 1.8, '내려받기', clamp(c.x + 13, -30, 18), side * 13, 5.2, 2, false);
      add(im2, 0.8, '침투', Math.min(off + 6, 40), im2.z * 0.7, 6.1, 2.2, true);
      add(w, 0.7, '내려받기', w.x - 9, w.z, 5.3, 1.8, false);
    } else {
      add(st2, 1.7, '내려받기', clamp(c.x + 19, -26, 22), c.z * 0.4, 5.2, 2, false);
      add(w, 1, '안쪽으로', w.x - 4, w.z * 0.48, 5, 2, false);
      add(fw, 0.5, '안쪽으로', fw.x, fw.z * 0.6, 4.8, 2, false);
    }
    if (!L.length) return;
    const r = W.rng.weighted(L);
    r.p.run = { type: r.type, x: clamp(r.x, -46, 48), z: clamp(r.z, -32.5, 32.5), spd: r.spd, until: W.t + r.dur, hold: r.hold };
    W.note('run', { p: r.p.i, run: r.type });
  }

  /* 상대 앞줄이 몇 명인지 보고 우리도 바꾼다: 둘이 압박하면 수비형 미드필더가 내려와 3대2 를 만든다 */
  function rollPlan(W) {
    const front = W.oppList.filter(q => q.x < W.focus.x + 16 && Math.abs(q.z) < 17 && q.g !== 'WM').length;
    const hasDM = W.form !== '442';
    W.plan = {
      drop: hasDM && W.rng() < (front >= 2 ? 0.5 : 0.12),
      fbHigh: W.rng() < 0.35 ? (W.rng() < 0.5 ? 'LB' : 'RB') : null,
      tuck: W.form === '4141' ? null : (W.rng() < 0.45 ? (W.rng() < 0.5 ? 'LW' : 'RW') : null)
    };
    if (W.plan.fbHigh && !W.plan.tuck && W.form !== '4141') W.plan.tuck = W.plan.fbHigh === 'LB' ? 'LW' : 'RW';
  }

  /* ------------------------------------------------ 수비 (상대 팀) */
  function lines(W) {
    const L = PRESS[W.press], bx = W.focus.x;
    const F = clamp(bx + L.gap, L.minF, 26);
    const M = clamp(F + 11.5, -40, 34);
    const B = clamp(M + 13, L.minB, 42);
    return { F, M: Math.min(M, B - 8), B, G: clamp(B + 34, 40, 50) };
  }

  function pressLevel(W) {
    const L = PRESS[W.press]; let v = L.base; const why = [];
    const o = W.ball.owner, tgt = o >= 0 ? W.P[o] : W.pass ? W.P[W.pass.to] : null;
    if (tgt && tgt.team === 0) {
      if (Math.abs(wrap(tgt.yaw)) > 105 * DEG && tgt.g !== 'GK') { v += 0.3; why.push('등짐'); }
      if (W.pass && o < 0 && W.pass.x1 < W.pass.x0 - 2) { v += 0.16; why.push('백패스'); }
      if (W.pass && o < 0 && W.pass.kind === 'short' && W.pass.v0 < 11 && hyp(W.pass.x1 - W.pass.x0, W.pass.z1 - W.pass.z0) > 12) { v += 0.12; why.push('느린 패스'); }
      if (Math.abs(W.focus.z) > 25) { v += 0.18; why.push('측면'); }
      if (o >= 0 && W.ctrl && W.ctrl.p === o) {
        if (W.ctrl.heavy) { v += 0.4; why.push('긴 터치'); }
        if (W.t - W.ctrl.t0 > 2.8) { v += 0.14; why.push('오래 끌기'); }
      }
    }
    W.trigger = why;
    return clamp(v, 0, 1);
  }

  function defendThink(W) {
    const L = lines(W), Pr = PRESS[W.press], f = W.oppForm, ball = W.focus, opp = W.oppList, us = W.usList;
    W.lines = L;
    W.pi = lerp(W.pi == null ? Pr.base : W.pi, pressLevel(W), 0.5);
    const shift = clamp(ball.z * 0.6, -15, 15), comp = 0.88 - clamp(Math.abs(ball.z) / 34, 0, 1) * 0.12;
    for (const q of opp) {
      const s = q.slot, wide = Math.abs(s.z) > 14;
      let x = L[s.ln] + s.dx, z = shift + s.z * comp;
      if (wide && Math.sign(s.z) !== Math.sign(ball.z) && Math.abs(ball.z) > 6) z = shift + s.z * comp * 0.84;    // 반대쪽은 안으로 좁힌다
      if (s.ln === 'F' && s.g === 'ST' && f !== '442') z = clamp(ball.z * 0.55, -13, 13);
      if (s.ln === 'F' && s.g === 'AM') z = clamp(ball.z * 0.45, -11, 11);
      if (s.g === 'GK') z = ball.z * 0.15;
      q.bx = x; q.bz = clamp(z, -32, 32);
      q.tx = q.bx; q.tz = q.bz; q.job = '지역';
    }
    /* 구역 안 공격수의 패스길을 막는다 (뒷줄은 골문 쪽에서 붙는다) */
    const taken = new Set();
    const threats = us.filter(p => p.g !== 'GK' && p.g !== 'CB' && p.i !== W.ball.owner).sort((a, b) => dist(a, ball) - dist(b, ball));
    for (const a of threats) {
      let bq = null, bd = 1e9;
      for (const q of opp) {
        if (q.g === 'GK' || q.g === 'ST' || taken.has(q.i)) continue;
        if (a.g === 'FB' && q.g !== 'WM') continue;
        const lim = q.slot.ln === 'B' ? 11 : 10;
        const d = hyp(q.bx - a.x, q.bz - a.z);
        if (d < lim && d < bd) { bd = d; bq = q; }
      }
      if (!bq) continue;
      taken.add(bq.i); bq.mark = a.i;
      const back = bq.slot.ln === 'B', dBall = dist(a, ball);
      const ux = (ball.x - a.x) / (dBall || 1), uz = (ball.z - a.z) / (dBall || 1);
      let gx = back ? a.x + 1.4 + ux * 0.4 : a.x + ux * 2.1, gz = back ? a.z * 0.97 + uz * 0.7 : a.z + uz * 2.1;
      if (a.g === 'FB') { gx = a.x + 5; gz = a.z * 0.82; }           // 풀백에게는 튀어나갈 거리만 두고 안쪽 길을 막는다
      let w = Pr.mark * clamp(1.25 - bd / 14, 0.25, 1);
      if (bq.g === 'AM') w = Math.max(w, 0.72);
      if (back && a.run && a.run.type === '침투') w = 0.95;
      bq.tx = lerp(bq.bx, gx, w); bq.tz = lerp(bq.bz, gz, w); bq.job = '대인';
    }
    /* 압박 담당 */
    const ownerI = W.ball.owner, tgtI = ownerI >= 0 ? ownerI : W.pass ? W.pass.to : -1;
    const c = tgtI >= 0 ? W.P[tgtI] : null;
    let presser = null;
    if (c && c.team === 0) {
      const table = PRESS_COST[f][c.g] || {};
      const at = ownerI >= 0 ? W.ball : (W.pass && W.pass.meet) || c;
      let bc = 1e9;
      for (const q of opp) {
        if (table[q.g] == null) { if (q.g === 'GK' || dist(q, at) > 7) continue; }
        let extra = table[q.g] == null ? 0.8 : table[q.g];
        /* 4-1-4-1 의 최전방은 혼자라 오래 쫓지 않는다. 센터백이 공을 끌거나 몰고 나오면 안쪽 미드필더가 튀어나간다 */
        if (f === '4141' && c.g === 'CB' && q.g === 'ST' && (at.x > -31 || (W.ctrl && W.ctrl.p === c.i && W.t - W.ctrl.t0 > 1.3))) extra += 2.4;
        const cost = timeToReach(q, at, 0.8, RUN.plan) + extra - (W.presser === q.i ? 0.35 : 0);
        if (cost < bc) { bc = cost; presser = q; }
      }
      if (presser) {
        /* 첫 패스가 나오기 전에는 거리를 두고 노린다. 그 뒤로는 신호·위치·거리로 달려들지 정한다 */
        const d = dist(presser, at), go = !W.script && !Pr.still && (W.pi > 0.52 || at.x > Pr.engage || d < 4);
        presser.job = '압박';
        /* 등 뒤로 지울 패스길 쪽에서 휘어 들어간다 */
        let deny = null, dd = 1e9;
        const want = c.g === 'CB' || c.g === 'GK' ? (W.script ? 'PIV' : DENY[f]) : null;
        for (const a of us) {
          if (a === c || a.g === 'GK') continue;
          if (want ? a.g !== want && !(want === 'PIV' && a.g === 'IM') : Math.abs(a.z) > Math.abs(at.z)) continue;
          const k = dist(a, at); if (k < dd) { dd = k; deny = a; }
        }
        const off = clamp(d * 0.42, 0.5, 4.2), y = deny ? yawTo(at, deny) : 0;
        if (go) { presser.tx = at.x + Math.cos(y) * off; presser.tz = at.z + Math.sin(y) * off; }
        else { const r = Math.max(Pr.hold, 7); presser.tx = at.x + Math.cos(y) * r; presser.tz = at.z + Math.sin(y) * r; }
        presser.go = go; presser.deny = deny ? deny.i : -1;
        /* 두 번째 앞선 선수: 가까운 미드필더를 지우면서 반대쪽 센터백까지 노린다 */
        for (const q of opp) {
          if (q === presser || q.slot.ln !== 'F') continue;
          const piv = us.filter(a => a.g === 'PIV' && a !== c).sort((a, b) => dist(a, at) - dist(b, at))[0];
          if (!piv) continue;
          const k = f === '4231' ? 0.82 : 0.55; let px = lerp(at.x, piv.x, k), pz = lerp(at.z, piv.z, k);
          if (f === '442' && c.g === 'CB') {                       // 두 번째 공격수는 미드필더 길과 반대쪽 센터백 사이에 선다
            const o = us.find(a => a.g === 'CB' && a !== c); if (o) { px = Math.max(lerp(px, o.x, 0.45), o.x + 5); pz = lerp(pz, o.z, 0.68); }
          }
          q.tx = lerp(q.bx, px + 0.5, 0.8); q.tz = lerp(q.bz, pz, 0.8); q.job = '커버';
        }
        /* 앞으로 나간 자리는 옆 선수가 메운다 */
        if (go && (presser.g === 'CM' || presser.g === 'WM')) {
          let fill = null, fd = 1e9;
          for (const q of opp) if (q !== presser && (q.g === 'CM' || q.g === 'DM')) { const d2 = hyp(q.x - presser.bx, q.z - presser.bz); if (d2 < fd) { fd = d2; fill = q; } }
          if (fill && fd < 16) { fill.tz = lerp(fill.tz, presser.bz, 0.35); fill.job = '커버'; }
        }
        /* 몰아넣기: 강한 신호가 나오면 한 명 더 붙는다 */
        if (W.pi > 0.78) {
          let s2 = null, sd = 1e9;
          for (const q of opp) if (q !== presser && q.g !== 'GK' && q.g !== 'CB' && q.slot.ln !== 'B') { const d2 = dist(q, at); if (d2 < sd) { sd = d2; s2 = q; } }
          if (s2 && sd < 11) { s2.tx = at.x + 1.2; s2.tz = lerp(at.z, s2.z, 0.25); s2.job = '협공'; s2.go = true; }
        }
      }
    }
    W.presser = presser ? presser.i : -1;
    for (const q of opp) {
      const d = hyp(q.x - q.tx, q.z - q.tz);
      if (q.job === '압박' || q.job === '협공') q.spd = q.go ? lerp(RUN.press[0], RUN.press[1], W.pi) : 3.4;
      else q.spd = clamp(1.4 + d * (0.7 + W.pi * 0.45), 1.4, 6);
    }
  }

  function buildTeams(W, userSide) {
    const P = [];
    ATTACK[W.form].forEach(s => {
      const u = s.k === userSide, cb = userSide === 'LCB' || userSide === 'RCB';                 // 4번은 센터백인 나. 내가 다른 자리면 왼쪽 센터백이 4번이다
      const own = W.opt.nos && W.opt.nos[s.k];       // 명단에 그 자리의 선수가 있으면 그 번호
      P.push({ team: 0, k: s.k, lab: s.lab, no: u ? W.opt.no || (cb ? 4 : s.no) : own || (!cb && s.k === 'LCB' ? 4 : s.no), g: s.g, slot: s, user: u });
    });
    /* 명단의 번호와 겹치는 기본 번호는 비어 있는 번호로 */
    const taken = new Set(P.filter(p => p.user || (W.opt.nos && W.opt.nos[p.k])).map(p => p.no)); if (W.opt.nos) for (const p of P) if (!p.user && !W.opt.nos[p.k]) { let n = p.no; while (taken.has(n) || (n !== p.no && P.some(q => q.no === n))) n = n < 11 ? 12 : n + 1; taken.add(p.no = n); }
    DEFEND[W.oppForm].forEach(s => P.push({ team: 1, k: s.k, lab: '', no: s.no, g: s.g, slot: s, user: false }));
    P.forEach((p, i) => Object.assign(p, {
      i, x: 0, z: 0, vx: 0, vz: 0, yaw: p.team ? Math.PI : 0, head: p.team ? Math.PI : 0, vmax: RUN.top, acc: RUN.acc,
      tx: 0, tz: 0, spd: 3, run: null, phase: W.rng() * 6, think: W.rng() * 0.3, job: '', busy: 0, tk: 0, seen: -99
    }));
    return P;
  }

  /* 후방 빌드업을 연습할 자리: 포백과 중앙 미드필더. 골키퍼와 앞쪽 자리는 코치 장면에서만 다룬다 */
  const REAR = f => ATTACK[f].filter(s => ['CB', 'FB', 'PIV', 'IM'].includes(s.g));
  BU.T = { REAR, ATTACK, DEFEND, PRESS_COST, PRESS, DENY, buildTeams, passOption, optionValue, optionScore, laneOpen, attackBase, attackThink, userSpot, scheduleRuns, rollPlan, defendThink, lines, offsideLine, FORMS: ['4231', '4141', '442'] };
  if (typeof module !== 'undefined') module.exports = BU;
})(typeof globalThis !== 'undefined' ? globalThis : this);
