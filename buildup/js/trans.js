/* 빌드업 시뮬레이터 — 공을 뺏긴 직후 3~4초의 수비
 *
 * 시퀀스가 '공을 잃음'으로 끝나는 순간 sim.js 가 TR.start 를 부르고, 그 뒤로는 TR.step 이 한 걸음씩 굴린다.
 * 상대: 공 가진 선수는 골문 쪽 빈 곳으로 몰고, 막히면 앞으로 뛰는 동료에게 주고, 길이 열리면 슛한다.
 *       전속력으로 달려드는 수비수는 멈추지 못하는 쪽으로 제친다.
 * 우리: 공에 가장 가까운 한 명이 막아서고 나머지는 골문 쪽으로 돌아와 뛰어드는 상대를 맡는다.
 *       그 한 명이 나(사용자)면 동료는 대신 달려들지 않는다.
 * 나:   공과 우리 골문 사이로 들어가 늦추고, 공이 상대 발에서 떨어질 때 왼발·오른발을 뻗는다.
 *       발이 공에 닿느냐는 거리와 때로만 정해진다. 빗나가면 0.65초 동안 거의 움직이지 못한다.
 */
(function (root) {
  'use strict';
  const BU = root.BU, { clamp, lerp, hyp, wrap, dist, yawTo, DEG, FOOT, groundSpeed, timeToReach, RUN, stepBall, trajectory } = BU, T = BU.T;
  const GOAL = { x: -52.5, z: 0 }, LIMIT = 3.8, PACE = [0.8, 0.88, 0.95, 1];       // 상대가 몰고 오는 빠르기는 압박 단계를 따라간다
  const REACH = { fwd: 0.85, side: 0.26, r: 0.6, hit: 0.13, slow: 0.65 };          // 발 뻗기: 앞으로·옆으로·닿는 반지름(m), 닿기까지·빗나간 뒤(초)

  const toGoal = b => { const d = dist(b, GOAL) || 1; return { d, x: (GOAL.x - b.x) / d, z: (GOAL.z - b.z) / d }; };
  const along = (b, g, m) => ({ x: clamp(b.x + g.x * m, -51, 50), z: b.z + g.z * m });
  const nearOf = (L, p) => { let q = null, d = 1e9; for (const o of L) { const k = dist(o, p); if (k < d) { d = k; q = o; } } return { q, d }; };
  /* 돌아가는 길목: 공과 골문을 잇는 선 위에서, 공이 오기 전에 내가 먼저 닿을 수 있는 가장 앞쪽.
     멀리 있을수록 공이 아니라 골문 쪽으로 먼저 뛰게 된다 */
  function recover(p, b, g, v, min) {
    const max = Math.max(min, g.d - 8); for (let m = min; m < max; m += 1) { const q = along(b, g, m); if (timeToReach(p, q, 0.6, RUN.plan) < (m - 1) / v) return q; }
    return along(b, g, max);
  }
  /* 공과 골문을 잇는 선에서 얼마나 벗어나 있나, 그리고 공보다 골문에 가까운가 */
  function sideOf(p, b) { const g = toGoal(b), s = (p.x - b.x) * g.x + (p.z - b.z) * g.z; return { ahead: s, off: Math.abs((p.x - b.x) * -g.z + (p.z - b.z) * g.x) }; }
  const goalSide = (p, b) => { const s = sideOf(p, b); return s.ahead > 0.6 && s.off < Math.min(1.2 + s.ahead * 0.4, 3.6); };
  const footAt = (p, foot) => ({ x: p.x + Math.cos(p.yaw) * REACH.fwd - Math.sin(p.yaw) * FOOT[foot].side * REACH.side, z: p.z + Math.sin(p.yaw) * REACH.fwd + Math.cos(p.yaw) * FOOT[foot].side * REACH.side });

  function start(W, by) {
    const b = W.ball, u = W.user;
    for (const p of W.P) { p.run = null; p.icpt = null; p.tk = 0; p.wantYaw = null; p.busy = 0; }
    b.owner = by; b.vx = b.vz = b.vy = 0; b.y = 0; W.pass = null; W.kick = null; W.ctrl = null; W.presser = -1; W.script = null;
    W.def = {
      t0: W.t, x0: b.x, z0: b.z, by, d0: dist(u, b), limit: LIMIT, next: 0, role: '', role0: '', spot: null, minX: b.x, hold: W.t + 0.5, wind: null, cuts: 0,
      pass: null, shot: null, lg: null, slow: 0, lunges: [], S: [], sampleAt: 0, react: null, out: null, mates0: W.usList.filter(p => !p.user && p.g !== 'GK' && goalSide(p, b)).length
    };
    /* 나한테서 뺏었으면 상대는 공을 옆으로 한 번 쳐 놓고 잡는다(0.6초). 나는 잠깐 균형을 잃지만 아직 골문 쪽에 있다 */
    const q = W.P[by], D = W.def;
    if (D.d0 < 1.6) {
      const y = yawTo(u, q), g = yawTo(q, GOAL); let bs = -9;
      for (const a of [-95, -60, 0, 60, 95]) { const w = wrap(y + a * DEG), z = q.z + Math.sin(w) * 4, s = Math.cos(wrap(w - g)) * 0.25 - (Math.abs(z) > 32 ? 2 : 0) + W.rng() * 0.5; if (s > bs) { bs = s; q.go = w; } }
      q.pace = 3.2; q.yaw = q.go; q.vx = Math.cos(q.go) * 2.4; q.vz = Math.sin(q.go) * 2.4; b.x = q.x + Math.cos(q.go) * 0.8; b.z = q.z + Math.sin(q.go) * 0.8; D.hold = W.t; q.decide = W.t + 0.6; q.cutAt = W.t + 0.9; D.slow = W.t + 0.3; D.robbed = true;
    }
    W.phase = 'def'; W.note('lost', { by });
    think(W); W.def.role0 = W.def.role;
  }

  /* ------------------------------------------------ 누가 무엇을 하나 (0.1초마다) */
  function think(W) {
    const D = W.def, b = W.ball, u = W.user, c = b.owner >= 0 ? W.P[b.owner] : null, k = PACE[W.press], g = toGoal(b), t = W.t - D.t0;
    const lead = { x: b.x + (c ? c.vx : b.vx) * 0.35, z: b.z + (c ? c.vz : b.vz) * 0.35 };
    const F = W.usList.filter(p => p.g !== 'GK'); for (const p of F) p.tt = timeToReach(p, lead, 0.9, RUN.top);
    const mates = F.filter(p => !p.user).sort((a, q) => a.tt - q.tt), du = dist(u, b);
    const beaten = (D.slow > W.t && t > 0.35) || (dist(u, GOAL) > g.d + 1.5 && du > 2.5), idle = t > 1.4 && du > 5;
    const mine = !beaten && !idle && u.tt < mates[0].tt + 0.12 && du < 11;
    D.role = mine ? 'press' : 'cover';
    const vb = Math.max(3, (c ? c.vx : b.vx) * g.x + (c ? c.vz : b.vz) * g.z); D.spot = du < 3 ? along(b, g, mine ? 1.9 : 5) : recover(u, b, g, vb, mine ? 1.9 : clamp(g.d * 0.4, 4.5, 11));

    /* 우리 팀 */
    const free = new Set(mates), go = (p, q, spd) => { p.tx = q.x; p.tz = clamp(q.z, -33, 33); p.spd = spd; free.delete(p); };
    const pr = mine ? null : mates[0]; D.presser = pr ? pr.i : -1;
    if (pr) {                                                        // 동료도 달려들지 않는다: 다가오면 물러서고, 느려지면 붙는다
      const d = dist(pr, b), v = hyp(b.vx, b.vz), at = along(b, g, v > 3 ? 1.9 : 0.75); at.x += b.vx * 0.3; at.z += b.vz * 0.3; go(pr, at, d > 4 ? RUN.top : 4.4);
    }
    const cov = along(b, g, clamp(g.d * 0.45, 5.5, 12)), helped = !mine && dist(u, cov) < 5;
    if (!helped) { let q = null, bt = 9; for (const p of free) { if (p.g !== 'CB' && p.g !== 'PIV' && p.g !== 'FB') continue; const s = timeToReach(p, cov, 0.5, RUN.plan) - (p.g === 'CB' ? 0.5 : 0); if (s < bt) { bt = s; q = p; } } if (q) go(q, cov, 6.2); }
    const runners = W.oppList.filter(q => q.g !== 'GK' && q.i !== b.owner && q.g !== 'CB').sort((a, q) => dist(a, GOAL) - dist(q, GOAL)).slice(0, 5);
    for (const r of runners) {
      const gr = toGoal(r), at = along(r, gr, 1.6); let q = null, bt = 3.2;
      for (const p of free) { const s = timeToReach(p, at, 0.4, RUN.plan); if (s < bt) { bt = s; q = p; } }
      if (q) go(q, at, 6.8);
    }
    for (const p of free) { p.tx = Math.max(p.x - 7, b.x - 6); p.tz = p.z * 0.85; p.spd = 5; }
    for (const p of W.usList) if (p.g === 'GK') { p.tx = -50.2 + clamp((30 - g.d) / 30, 0, 1) * 1.5; p.tz = clamp(D.shot ? D.shot.cz : b.z * 0.2, -3.4, 3.4); p.spd = D.shot ? RUN.top : 4.2; }

    /* 상대: 앞선 몇 명은 뒷줄에 맞춰 뛰어든다 (오프사이드가 되지 않게) */
    const xs = W.usList.map(p => p.x).sort((a, q) => a - q), line = Math.min(xs[1], b.x, 0); D.line = line;
    W.oppList.forEach(q => {
      if (q.i === b.owner) return; const n = runners.indexOf(q);
      if (q.g === 'GK') { q.tx = Math.max(q.x - 3, 38); q.tz = q.z * 0.9; q.spd = 2; return; }
      if (n < 0 || n > 3) { q.tx = Math.max(q.x - 6, b.x + 6); q.tz = q.z; q.spd = 3.6; return; }
      const wide = Math.abs(q.z) > 11;
      q.tx = Math.max(line + 0.7, b.x - 13 - n, -46); q.tz = wide ? Math.sign(q.z) * clamp(Math.abs(q.z) * 0.8, 10, 20) : clamp(q.z, -7, 7); q.spd = 5.5 * k;
    });
    if (D.pass) { const r = W.P[D.pass.to]; const e = { x: b.x + b.vx * 0.45, z: b.z + b.vz * 0.45 }; const far = dist(r, b); r.tx = far < 5 ? b.x + b.vx * 0.2 : lerp(r.x, e.x, 0.7); r.tz = far < 5 ? b.z + b.vz * 0.2 : lerp(r.z, e.z, 0.7); r.spd = 6.1; }
  }

  /* ------------------------------------------------ 공 가진 상대 */
  function carry(W, c) {
    const D = W.def, b = W.ball, g = toGoal(b), k = PACE[W.press], ours = W.usList.filter(p => p.g !== 'GK'), near = nearOf(ours, b);
    if (D.wind) {                                                    // 슛 준비 0.32초: 이때 발을 뻗거나 막아설 수 있다
      c.tx = c.x + g.x * 0.8; c.tz = c.z + g.z * 0.8; c.spd = 2; if (W.t >= D.wind.t) { const w = D.wind; D.wind = null; shoot(W, c, w.wall); } return;
    }
    if (W.t < D.hold) { c.tx = c.x + g.x; c.tz = c.z + g.z; c.spd = 1.6; return; }
    /* 달려드는 수비수 제치기: 빠르게 다가오는 사람은 방향을 바꾸지 못하므로, 그가 돌기 어려운 쪽으로 친다 */
    if (near.d < 2.7 && W.t > (c.cutAt || 0)) {
      const p = near.q, y = yawTo(p, b), rush = (p.vx - c.vx) * Math.cos(y) + (p.vz - c.vz) * Math.sin(y), own = p.vx * Math.cos(y) + p.vz * Math.sin(y);
      if (rush > 4.4 && own > 3.2) {
        let by = 0, sc = -9; for (const a of [-100, -72, 72, 100]) { const q = y + a * DEG, t = { x: c.x + Math.cos(q) * 3, z: c.z + Math.sin(q) * 3 }; if (Math.abs(t.z) > 32.5 || Math.abs(t.x) > 51.5) continue; const v = Math.cos(wrap(q - yawTo(c, GOAL))) * 0.7 + Math.abs(wrap(q - p.yaw)) * 0.25 + clamp(nearOf(ours.filter(o => o !== p), t).d / 5, 0, 1) * 0.8; if (v > sc) { sc = v; by = q; } }
        c.go = by; c.pace = 5.8 * k; c.cutAt = W.t + 1.1; c.decide = W.t + 0.42; if (p.user) { D.cuts++; D.cutT = W.t - D.t0; } b.x += Math.cos(by) * 0.5; b.z += Math.sin(by) * 0.5; c.yaw = by;
      }
    }
    if (W.t >= (c.decide || 0)) {
      c.decide = W.t + 0.14;
      /* 슛: 골문까지 가깝고, 앞 9m 에 막아선 사람이 없을 때 */
      if (g.d < (near.d > 2.5 && W.t - D.t0 > 1.4 ? 22 : 17.5) && Math.abs(b.z) < 16 && W.t - D.t0 < D.limit - 0.45) {
        const m = Math.min(9, g.d - 2), wall = ours.filter(p => { const s = sideOf(p, b); return s.ahead > 0.2 && s.ahead < m && s.off < 1.1; }).length;
        if (!wall || g.d < 11) { D.wind = { t: W.t + 0.32, wall }; return; }
      }
      /* 패스: 막히면 바로, 아니어도 훨씬 좋은 자리가 있으면 */
      const wall = near.d < 3 && goalSide(near.q, b); let best = null, bs = wall ? 1.1 : 1.95;
      for (const m of W.oppList) {
        if (m === c || m.g === 'GK') continue; const d = dist(m, b); if (d < 6 || d > 28 || (m.x < 0 && m.x < Math.min(D.line, b.x) - 0.1)) continue;
        const open = T.laneOpen(W.usList, b, m); if (open < 0.4) continue;
        const s = open * 0.8 + clamp((dist(b, GOAL) - dist(m, GOAL)) / 14, -0.6, 1.2) + clamp(nearOf(ours, m).d / 8, 0, 0.8); if (s > bs) { bs = s; best = m; }
      }
      if (best) return give(W, c, best);
      /* 몰기: 골문 쪽이면서 앞이 빈 방향 */
      const y0 = yawTo(c, GOAL); let by = y0, sc = -9;
      for (let a = -90; a <= 90; a += 18) {
        const y = y0 + a * DEG, q = { x: c.x + Math.cos(y) * 3.4, z: c.z + Math.sin(y) * 3.4 }; if (Math.abs(q.z) > 33 || q.x < -51.5) continue;
        let cl = 6; for (const p of ours) cl = Math.min(cl, dist(p, q), hyp(p.x - (c.x + q.x) / 2, p.z - (c.z + q.z) / 2) + 0.6);
        const s = Math.cos(a * DEG) * 0.9 + clamp(cl / 4, 0, 1) * 1.35 - Math.abs(wrap(y - c.yaw)) * 0.12; if (s > sc) { sc = s; by = y; }
      }
      c.go = by; let f = 9; for (const p of ours) if (Math.abs(wrap(yawTo(c, p) - by)) < 50 * DEG) f = Math.min(f, dist(p, c));
      c.pace = lerp(2.3, 5.2, clamp((f - 1.4) / 5.6, 0, 1)) * k;
      if (near.d < 3.4 && sideOf(near.q, b).ahead > 0) c.pace = Math.min(c.pace, lerp(2.4, 4, clamp((near.d - 1.2) / 2.2, 0, 1)) * k);       // 앞을 막아선 사람이 있으면 공을 다루느라 느려진다
    }
    c.tx = c.x + Math.cos(c.go) * 4; c.tz = c.z + Math.sin(c.go) * 4; c.spd = c.pace;
  }
  function give(W, c, m) {
    const D = W.def, b = W.ball, to = { x: clamp(m.x + m.vx * 0.55, -50, 50), z: clamp(m.z + m.vz * 0.55, -33, 33) }, d = dist(b, to), y = yawTo(b, to) + W.rng.gauss() * 1.6 * DEG, v = Math.min(groundSpeed(d, 8), 19);
    c.yaw = y; b.vx = Math.cos(y) * v; b.vz = Math.sin(y) * v; b.vy = 0; b.y = 0; b.owner = -1; D.pass = { to: m.i, t0: W.t }; c.busy = W.t + 0.4;
    W.note('pass', { from: c.i, to: m.i, kind: 'short', foot: 'R', user: false });
  }
  function shoot(W, c, wall) {
    const D = W.def, b = W.ball, g = toGoal(b), y = yawTo(b, { x: GOAL.x, z: W.rng.range(-4, 4) }) + W.rng.gauss() * 4 * DEG, cz = b.z + Math.tan(y) * (GOAL.x - b.x);
    c.yaw = y; b.vx = Math.cos(y) * 23; b.vz = Math.sin(y) * 23; b.vy = W.rng.range(0.5, 2.6); b.y = 0.02; b.owner = -1;
    D.shot = { t: W.t, d: g.d, cz, wall, near: dist(W.user, b), side: goalSide(W.user, b), back: W.usList.filter(q => !q.user && q.g !== 'GK' && goalSide(q, b)).length }; D.pass = null; c.busy = W.t + 1;
    W.note('pass', { from: c.i, to: -1, kind: 'long', foot: 'R', user: false, shot: true });
  }

  /* ------------------------------------------------ 내 발 뻗기 */
  /* 발이 닿으려면 상대 몸이 사이에 없어야 하고(등 뒤에서는 못 건드린다), 발밑에 붙은 공은 발끝이 정확히 닿아야 한다.
     몰면서 공이 발에서 떨어진 순간에는 닿는 폭이 넓어진다 — '떨어질 때 뻗는다'가 이득이 되는 까닭이다 */
  const gapOf = W => W.ball.owner >= 0 ? dist(W.P[W.ball.owner], W.ball) : 1;
  function canReach(W, foot) {
    const b = W.ball, c = b.owner >= 0 ? W.P[b.owner] : null; if (b.y >= 0.7) return false;
    if (c && Math.abs(wrap(yawTo(c, b) - yawTo(c, W.user))) > 115 * DEG) return false;
    return dist(footAt(W.user, foot), b) < lerp(0.36, REACH.r, clamp((gapOf(W) - 0.45) / 0.25, 0, 1));
  }
  function lunge(W, inp) {
    const D = W.def, u = W.user, b = W.ball;
    if (inp.tackle && !D.lg && D.slow < W.t) { const s = sideOf(u, b); D.lg = { foot: inp.tackle, t: W.t, d: dist(u, b), ang: Math.abs(wrap(yawTo(u, b) - u.yaw)) / DEG, gs: s.ahead > 0.3 }; W.note('lunge', { foot: inp.tackle }); }
    inp.tackle = null;
    if (D.lg && W.t >= D.lg.t + REACH.hit) {
      const l = D.lg, c = b.owner >= 0 ? W.P[b.owner] : null; D.lg = null; l.ok = canReach(W, l.foot); l.gap = gapOf(W); l.hid = !!c && Math.abs(wrap(yawTo(c, b) - yawTo(c, u))) > 115 * DEG; D.lunges.push(l);
      if (l.ok) return end(W, 'won', u, 'foot');
      D.slow = W.t + REACH.slow; W.note('miss', { foot: l.foot });
    }
  }

  /* ------------------------------------------------ 공 다툼과 끝 */
  function contest(W, dt) {
    const D = W.def, b = W.ball;
    if (b.owner >= 0) {
      const c = W.P[b.owner], u = W.user, so = sideOf(u, b), du = dist(u, b);
      /* 내 몸에 걸린 공은 내 것이다: 골문 쪽에서 막아섰을 때, 그리고 공이 상대 발보다 내 발에 더 가까울 때(보고 있어야 한다) */
      if (W.t - D.t0 > 0.7 && D.slow < W.t && ((du < 0.55 && so.ahead > 0.15 && hyp(u.vx, u.vz) < 5) || (du < 0.85 && du < dist(c, b) - 0.05 && Math.abs(wrap(yawTo(u, b) - u.yaw)) < 100 * DEG))) return end(W, 'won', u, 'body');
      for (const p of W.usList) {
        if (p.user) continue; const d = dist(p, b); if (d > 1.1) { p.tk = Math.max(0, p.tk - dt); continue; }
        p.tk += dt * (Math.abs(wrap(yawTo(c, b) - yawTo(c, p))) > 100 * DEG ? 0.35 : 1); if (p.tk > 0.5) return end(W, 'won', p, 'tackle');
      }
      return;
    }
    if (b.y > 1.9) return; let w = null, br = 1;
    for (const p of W.P) {
      if (p.busy > W.t || (D.shot && (p.team === 1 || p.g === 'GK'))) continue;
      if (p.team === 0 && !p.user && D.pass && W.t < D.pass.t0 + 0.22) continue;
      const r = dist(p, b) / (p.user ? (D.shot ? 0.6 : 0.85) : p.team === 0 ? (D.shot ? 0.45 : 0.75) : D.pass && D.pass.to === p.i ? 0.9 : 0.5); if (r < br) { br = r; w = p; }
    }
    if (!w) return;
    if (w.team === 0) return end(W, D.shot ? 'block' : 'won', w, D.pass ? 'int' : 'loose');
    b.owner = w.i; b.vx = b.vz = b.vy = 0; b.y = 0; D.pass = null; D.wind = null; D.hold = W.t + 0.45; w.go = yawTo(w, GOAL); w.decide = 0;
  }
  function end(W, kind, p, how) {
    const D = W.def, b = W.ball; if (D.out) return;
    D.out = { kind, by: p ? p.i : -1, me: !!(p && p.user), how: how || '', t: W.t, x: b.x, z: b.z, back: D.shot ? D.shot.back : W.usList.filter(q => !q.user && q.g !== 'GK' && goalSide(q, b)).length };
    if (kind === 'won') { b.owner = p.i; b.vx = b.vz = b.vy = 0; b.y = 0; W.ctrl = { p: p.i, foot: 'R', t0: W.t, settle: W.t + 9, state: 'feet', heavy: false }; }
    if (kind === 'block') { b.owner = p.i; b.vx = b.vz = b.vy = 0; b.y = 0; W.ctrl = { p: p.i, foot: 'R', t0: W.t, settle: W.t + 9, state: 'feet', heavy: false }; }       // 막은 공은 막은 사람의 발밑에 떨어진다. 예전에는 앞으로 0.8~3m 튀어, 네 번에 세 번은 상대가 더 가까웠다
    W.phase = 'ended'; W.endAt = W.t + (kind === 'shot' ? 0.7 : 1); W.note('end', { kind: 'turnover', def: kind, how: how || '' });
  }

  /* 0.1초마다 내가 어디서 무엇을 했는지 적는다 (리뷰의 원재료) */
  function sample(W) {
    const D = W.def, b = W.ball, u = W.user, t = W.t - D.t0, d = dist(u, b), P = D.spot, dp = dist(u, P), v = dp > 0.1 ? (u.vx * (P.x - u.x) + u.vz * (P.z - u.z)) / dp : 0;
    if (D.react == null && t > 0.08 && D.go && v > 1.4) D.react = t;          // 관성이 아니라 내가 움직이려 했을 때만 센다
    D.S.push({ t, d, gs: goalSide(u, b), ahead: sideOf(u, b).ahead, ang: Math.abs(wrap(yawTo(u, b) - u.yaw)) / DEG, see: Math.abs(wrap(yawTo(u, b) - u.head)) < 50 * DEG, role: D.role, dp, two: D.presser >= 0 && dist(W.P[D.presser], b) < 3 && d < 3, vb: b.owner >= 0 ? hyp(W.P[b.owner].vx, W.P[b.owner].vz) : 0 });
    D.minX = Math.min(D.minX, b.x);
  }

  /* 휘슬이 울린 뒤 1초: 새 판단도 다툼도 없이 모두 속도를 줄인다. 기록한 결과와 화면이 어긋나지 않게 한다 */
  function after(W, dt, inp, api) {
    const b = W.ball, c = b.owner >= 0 ? W.P[b.owner] : null; api.stepUser(W, dt, Object.assign({}, inp, { mv: { x: 0, z: 0 }, face: null, run: false, tackle: null, kick: null }));       // 나도 멈춘다. 계속 달리면 멈춘 상대를 밀어 낸다
    for (const p of W.P) if (!p.user) {
      /* 우리가 되찾았으면 달려오던 상대는 공 쪽으로 더 들어오지 못한다. 그대로 두면 관성으로 공을 밟고 지나가 다시 뺏긴 것처럼 보인다 */
      if (c && c.team === 0 && p.team === 1) { const d = dist(p, b), k = d < 2.6 && d > 0.01 ? Math.max(0, (p.vx * (b.x - p.x) + p.vz * (b.z - p.z)) / d) * (1 - Math.exp(-dt * 14)) / d : 0; p.vx -= (b.x - p.x) * k; p.vz -= (b.z - p.z) * k; if (d < 0.95) { p.x += (p.x - b.x) / d * dt * 2.2; p.z += (p.z - b.z) / d * dt * 2.2; } }
      p.tx = p.x + p.vx * 0.2; p.tz = p.z + p.vz * 0.2; p.spd = Math.min(p.spd, 1.6); api.stepAI(W, p, dt);
    }
    if (c) {                                                         // 우리 공이면 가까운 상대의 반대쪽 발 앞에 둔다(몸으로 가린다)
      let y = c.yaw; if (c.team === 0) { const n = nearOf(W.oppList, c); if (n.d < 3) y += clamp(wrap(yawTo(n.q, c) - c.yaw), -60 * DEG, 60 * DEG); }
      const r = 1 - Math.exp(-dt * 13); b.x += (c.x + Math.cos(y) * 0.5 - b.x) * r; b.z += (c.z + Math.sin(y) * 0.5 - b.z) * r; b.vx = c.vx; b.vz = c.vz;
    }
    else { stepBall(b, dt); if (W.def.out.how === 'goal') { const k = Math.exp(-dt * 14); b.vx *= k; b.vz *= k; } }       // 그물에 걸린다
    if (W.t > W.endAt) W.phase = 'done';
  }

  function step(W, dt, inp, api) {
    const D = W.def, b = W.ball; W.t += dt; W.focus.x = b.x; W.focus.z = b.z; D.go = hyp(inp.mv.x, inp.mv.z) > 0.2;
    if (W.phase === 'ended') { after(W, dt, inp, api); if (W.t >= W.frameAt) { W.frameAt = W.t + 1 / 12; api.snap(W); } return; }
    if (W.t >= D.next) { D.next = W.t + 0.1; think(W); sample(W); }
    /* 상대의 패스가 내 옆 1.5m 안을 지나면 한 발 옮겨 끊는다(보고 움직이기까지 0.25초) */
    W.step = b.owner < 0 && D.pass && !D.shot && W.t > D.pass.t0 + 0.25 && D.slow < W.t ? api.stepTo(W.user, trajectory(b, 1.2, 0.05), 1.5, true) : null; W.stepAt = W.t;
    api.stepUser(W, dt, inp); lunge(W, inp);
    if (W.phase === 'def') {
      const c = b.owner >= 0 ? W.P[b.owner] : null; if (c) carry(W, c);
      for (const p of W.P) if (!p.user) api.stepAI(W, p, dt);
      if (b.owner >= 0) {                                            // 몰고 갈 때 공은 발에서 떨어졌다 붙었다 한다. 뻗을 때를 여기서 읽는다
        const o = W.P[b.owner], v = hyp(o.vx, o.vz), l = 0.42 + clamp(v / 6, 0, 1) * 0.5 * (0.5 + 0.5 * Math.sin(W.t * 8.4)), r = 1 - Math.exp(-dt * 13);
        b.x += o.vx * dt; b.z += o.vz * dt; b.x += (o.x + Math.cos(o.yaw) * l - b.x) * r; b.z += (o.z + Math.sin(o.yaw) * l - b.z) * r; b.y = 0; b.vx = o.vx; b.vz = o.vz;
      } else stepBall(b, dt);
      contest(W, dt);
    }
    if (W.phase === 'def') {
      const t = W.t - D.t0, g = toGoal(b);
      if (D.shot) {                                                  // 골키퍼 · 골 · 빗나감
        const k = W.usList.find(p => p.g === 'GK');
        if (!D.shot.past && b.x < k.x + 0.5) { D.shot.past = true; if (Math.abs(b.z - k.z) < 1.1) { b.vx = Math.abs(b.vx) * 0.12; b.vz *= 0.3; end(W, 'shot', k, 'save'); } }
        if (b.x < -52.4) end(W, 'shot', null, Math.abs(b.z) < 3.6 && b.y < 2.4 ? 'goal' : 'wide'); else if (W.t > D.shot.t + 1.5) end(W, 'shot', null, 'wide');
      } else if (Math.abs(b.z) > 34.1 || Math.abs(b.x) > 52.6) end(W, 'clear');
      else if (t >= D.limit && (!D.pass || t > D.limit + 0.8)) {
        /* 막아선 사람이 있고 뒤에 셋 이상 돌아왔거나 거의 못 나아갔으면 '늦췄다'. 골문 앞에 막는 사람이 없으면 '위험' */
        const F = W.usList.filter(q => q.g !== 'GK' && goalSide(q, b)), held = F.some(q => dist(q, b) < 3.6);
        end(W, held && (F.length >= 3 || D.x0 - b.x < 9) ? 'delay' : g.d < 24 && Math.abs(b.z) < 22 && !F.some(q => dist(q, b) < 9) ? 'danger' : held || F.length >= 4 ? 'delay' : 'drive');
      }
    }
    if (W.t >= W.frameAt) { W.frameAt = W.t + 1 / 12; api.snap(W); }
  }

  BU.TR = { start, step, goalSide, sideOf, canReach, GOAL, LIMIT, REACH };
  if (typeof module !== 'undefined') module.exports = BU;
})(typeof globalThis !== 'undefined' ? globalThis : this);
