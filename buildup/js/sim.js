/* 빌드업 시뮬레이터 — 한 시퀀스를 굴리는 엔진 (화면을 모른다)
 *
 *   const W = BU.create({ form:'4231', side:'LCB', oppForm:'442', press:2, seed:7 });
 *   BU.step(W, 1/60, input);          // input 은 아래 emptyInput() 모양
 *
 * 사용자는 공을 받기 전에 발(input.trap)과 이동 방향(input.mv)을 정해 두고, 공이 닿는 순간 그 값으로
 * 첫 터치가 나간다. 찬 뒤의 모든 일은 거리·시간으로만 정해진다 — 성공률을 미리 정해 두지 않는다.
 */
(function (root) {
  'use strict';
  const BU = root.BU = root.BU || {};
  const { clamp, lerp, hyp, wrap, dist, yawTo, DEG, RNG, PITCH, FOOT, kickPlan, touchPlan, footFit,
    groundSpeed, timeForRoll, lofted, stepBall, trajectory, timeToReach, RUN } = BU;
  const T = BU.T;

  /* fov: 화면에 실제로 보이는 좌우 폭의 절반(라디안). 없으면 46도 */
  /* mv: 움직일 쪽 · face: 골반을 돌릴 쪽(없으면 그대로. 움직인다고 몸이 따라 돌지 않는다) · look: 고개 · sight: 화면에 들어오는 가장 먼 바닥까지의 거리(m), 발밑을 보면 짧다 */
  const emptyInput = () => ({ mv: { x: 0, z: 0 }, face: null, sight: 0, fov: 0, look: 0, trap: null, kick: null, run: false, tackle: null, call: false });       // call 은 동료에게 공을 달라고 부르기 · run·tackle 은 뺏긴 뒤 수비에서만 쓴다

  function create(o) {
    if (o.scene) o = Object.assign({}, o, { form: o.scene.form, oppForm: o.scene.opp, side: BU.Scene.keys(o.scene.form).includes(o.as) ? o.as : o.scene.me, def: false });
    const rng = RNG(o.seed);
    const W = {
      opt: o, seed: o.seed, rng, t: 0, form: o.form, side: o.side, oppForm: o.oppForm, press: o.press == null ? 2 : o.press,
      phase: 'pre', ball: { x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, owner: -1 }, focus: { x: -40, z: 0 },
      pass: null, ctrl: null, kick: null, plan: {}, nextRun: 1.5, nextDef: 0, pi: null, trigger: [], presser: -1,
      log: [], frames: [], inv: [], cur: null, result: null, endAt: 0, scans: [], away: null, newAt: -9, lastUser: -9, frameAt: 0, passId: 0, liveT: 0, bestX: -99
    };
    W.note = (type, d) => { if (W.phase !== 'pre') W.log.push(Object.assign({ t: W.t, type }, d)); };
    W.P = T.buildTeams(W, o.side);
    W.usList = W.P.filter(p => p.team === 0);
    W.oppList = W.P.filter(p => p.team === 1);
    W.user = W.P.find(p => p.user);
    if (o.scene) return BU.Scene.start(W, o.scene);
    const cb = W.user.g === 'CB', near = o.side === 'LCB' ? 'L' : 'R', other = o.side === 'LCB' ? 'RCB' : 'LCB';
    const piv = W.usList.filter(p => p.g === 'PIV').sort((a, b) => Math.abs(a.slot.d[1] - W.user.slot.d[1]) - Math.abs(b.slot.d[1] - W.user.slot.d[1]))[0];
    /* 첫 패스는 가까운 동료가 준다. 센터백이 아니면 내 기준 자리 둘레의 뒤쪽 동료들 가운데서 고른다 */
    const around = () => W.usList.filter(p => !p.user && 'GK CB PIV FB'.includes(p.g)).map(p => [p.k, 1 / Math.max(8, hyp(p.slot.d[0] - W.user.slot.d[0], p.slot.d[1] - W.user.slot.d[1])) ** 2]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const srcK = o.source || rng.weighted(cb ? [['GK', 3], [other, 3.4], [near + 'B', 1.8], [piv.k, 1.6]] : around());
    const src = W.P.find(p => p.k === srcK && p.team === 0);
    W.source = srcK;

    /* 자리 잡기: 기준 자리에 놓고 화면에 나오기 전에 몇 초 굴려 간격이 자연스럽게 잡히게 한다 */
    const x0 = src.g === 'GK' ? -47 : src.g === 'PIV' ? -25 : src.g === 'FB' ? -30 : rng.range(-39, -31);
    W.focus = { x: x0, z: src.slot.d[1] };
    W.ball.x = x0; W.ball.z = src.slot.d[1];
    T.rollPlan(W);
    for (const p of W.usList) { const b = T.attackBase(W, p); p.x = p.tx = b.x + rng.range(-1, 1); p.z = p.tz = b.z + rng.range(-1, 1); p.yaw = 0; }
    T.defendThink(W);
    for (const q of W.oppList) { q.x = q.tx; q.z = q.tz; }
    W.ball.owner = src.i; W.ctrl = { p: src.i, foot: 'R', t0: 0, settle: 0, state: 'feet', heavy: false };
    src.x = W.ball.x; src.z = W.ball.z;
    W.script = { at: 1e9, dead: 1e9 };                             // 화면에 나오기 전에는 패스하지 않는다
    const idle = emptyInput(); idle.look = yawTo(W.user, W.ball); W.user.yaw = idle.look;
    for (let i = 0; i < 150; i++) step(W, 1 / 60, idle);
    W.user.x = clamp(W.user.x, -46, cb ? 20 : 34);
    W.user.yaw = W.user.head = yawTo(W.user, W.ball);
    W.phase = 'live'; W.t = 0; W.log.length = 0; W.frames.length = 0; W.scans.length = 0; W.newAt = -9; W.frameAt = 0; W.nextDef = 0; W.nextRun = 2.5;
    for (const p of W.P) { p.think = rng() * 0.28; p.seen = -99; p.run = null; p.tk = 0; }
    W.ctrl = { p: src.i, foot: 'R', t0: 0, settle: 0, state: 'feet', heavy: false };
    W.script = { at: rng.range(2.4, 3.6), dead: 0 }; W.script.dead = W.script.at + (cb ? 0.9 : 4);        // 앞자리일수록 길이 자주 막히니 더 기다려 준다
    W.kick = null; W.pass = null;
    return W;
  }

  const fwd = (y, d) => ({ x: Math.cos(y) * d, z: Math.sin(y) * d });
  const right = (y, d) => ({ x: -Math.sin(y) * d, z: Math.cos(y) * d });
  const nearest = (list, p, skip) => { let b = null, d = 1e9; for (const q of list) { if (q === skip) continue; const k = dist(q, p); if (k < d) { d = k; b = q; } } return { q: b, d }; };

  /* ------------------------------------------------------------ 차기 */
  function release(W, p, foot, kind, o) {
    const b = W.ball, fw = fwd(p.yaw, 0.5), rt = right(p.yaw, FOOT[foot].side * 0.22);
    if (p.user) { b.x = p.x + fw.x + rt.x; b.z = p.z + fw.z + rt.z; }
    let aim = { x: o.point.x, z: o.point.z };
    const rec = o.target >= 0 ? W.P[o.target] : null;
    const vEnd = BU.arrive(o.firm);
    if (rec) {
      const D0 = dist(b, rec), T0 = kind === 'long' ? lofted(clamp(D0, 14, 62), 36).T : timeForRoll(groundSpeed(D0, vEnd), D0);
      const lead = rec.run && rec.run.type !== '내려받기' ? 0.92 : 0.5, tt = Math.min(T0, 2.4);
      aim = { x: rec.x + clamp(rec.vx * tt * lead, -9, 14), z: clamp(rec.z + rec.vz * tt * lead, -33.2, 33.2) };
      if (kind === 'long' && rec.run && rec.run.type === '침투') aim.x = Math.min(aim.x + 2, 46);
    }
    const Dt = Math.max(1.5, dist(b, aim)), g1 = W.rng.gauss(), g2 = W.rng.gauss();
    const D = Math.min(o.cap || 99, (o.power || Dt)) * (1 + g2 * (o.slip || 0));             // power: 빗맞아 짧아진 공. 힘껏 차도 닿는 거리에는 끝이 있다
    const yaw = yawTo(b, aim) + g1 * o.sigma * DEG;
    if (kind === 'long') {
      const max = FOOT.R.long.range, L = lofted(clamp(D * (1 + g2 * 0.028 * Math.min(2, o.sigma / 2)), 12, max), D > 40 ? 36 : 32);
      b.vx = Math.cos(yaw) * L.vh; b.vz = Math.sin(yaw) * L.vh; b.vy = L.vy; b.y = 0.02;
    } else {
      const v = Math.min(groundSpeed(D, rec ? (o.power && o.power < Dt ? 4.5 : vEnd) : 4.4 + 1.6 * (+o.firm || 0)) * (o.pace || 1), o.vmax) * (1 + g2 * 0.03 * Math.min(2, o.sigma / 1.4));
      b.vx = Math.cos(yaw) * v; b.vz = Math.sin(yaw) * v; b.vy = 0; b.y = 0;
    }
    b.owner = -1; b.bounced = 0; W.ctrl = null;
    const off = T.offsideLine(W);
    W.pass = {
      id: ++W.passId, from: p.i, to: rec ? rec.i : -1, kind, foot, t0: W.t, x0: b.x, z0: b.z, x1: aim.x, z1: aim.z,
      tell: W.t - Math.max(0, (o.wind || 0.2) - 0.24), firm: +o.firm || 0, byUser: !!p.user, meet: null, next: 0,
      offside: W.usList.filter(q => q !== p && q.x > off + 0.15 && q.x > 0).map(q => q.i), v0: hyp(b.vx, b.vz)
    };
    if (!rec) {
      const tr = trajectory(b, 4.5, 0.12); let bt = 1e9, bi = -1;
      for (const q of W.usList) if (q !== p) for (const pt of tr) { if (pt.y > 1.8) continue; const m = Math.max(timeToReach(q, pt, 0.5), pt.t); if (m < bt) { bt = m; bi = q.i; } }
      W.pass.to = bi; W.pass.free = true;
    }
    p.busy = W.t + 0.45;
    for (const q of W.P) { q.tried = 0; q.icpt = null; q.tk = 0; }
    planPass(W);
    W.note('pass', { from: p.i, to: W.pass.to, kind, foot, user: !!p.user });
    if (W.pass.to === W.user.i) openInv(W);
  }

  /* 내가 발을 맞춰 공에 닿을 자리. 옆걸음 빠르기로 lim 미터 안에서 제때 닿는 곳만 본다. 급하면(hurry) 그중 가장 먼저 닿는 곳, 아니면 가장 덜 움직이는 곳 */
  function stepTo(p, tr, lim, hurry) {
    let a = null, ad = 1e9;
    for (const pt of tr) {
      const d = dist(p, pt); if (pt.y > 1.1 || d > lim || timeToReach(p, pt, 0.45, RUN.me[2]) > pt.t + 0.03) continue;
      if (hurry) return pt; if (d < ad && (pt.v > 1 || !a)) { ad = d; a = pt; }
    }
    return a;
  }
  /* 공이 자유로울 때: 받는 선수는 마중 나갈 자리를, 상대는 끊을 자리를 다시 계산한다 */
  function planPass(W) {
    const b = W.ball, ps = W.pass, tr = trajectory(b, 4.6, 0.06), react = T.PRESS[W.press].react;
    W.step = null; W.stepAt = W.t;
    if (ps) {
      ps.next = W.t + 0.16; ps.traj = tr;
      const r = W.P[ps.to];
      if (r) {
        const tight = nearest(W.oppList, r).d < 4.5;
        let first = null, close = null, cd = 1e9;
        for (const pt of tr) {
          if (pt.y > 1.1) continue;
          const tt = timeToReach(r, pt, 0.35, RUN.top);
          if (tt <= pt.t + 0.02) { if (!first) first = pt; const d = dist(r, pt); if (d < cd && (pt.v > 1.6 || !close)) { cd = d; close = pt; } }
        }
        ps.meet = tight || ps.kind === 'long' ? first || close : close || first;
        if (!ps.meet) ps.meet = tr[tr.length - 1];
        if (r.user) W.step = stepTo(r, tr, 4.5, tight);
      }
    }
    const L = [], lag = ps ? Math.max(0, ps.tell + react - W.t) : 0, mt = ps && ps.meet && !W.P[ps.to].user ? ps.meet.t : 9;
    for (const q of W.oppList) {
      q.icpt = null;
      if (q.g === 'GK' || calm(W) || (ps && !ps.byUser && drawn(W))) continue;
      for (const pt of tr) {
        if (pt.y > 1.5 || pt.t > mt + 0.15) continue;
        if (timeToReach(q, pt, 0.55, RUN.top) + lag <= pt.t) { L.push({ q, pt }); break; }
      }
    }
    L.sort((a, c) => a.pt.t - c.pt.t);
    L.slice(0, 2).forEach(k => { k.q.icpt = k.pt; });
    if (!ps) {                                                       // 주인 없는 공: 양 팀에서 둘씩 달려든다
      for (const team of calm(W) ? [W.usList] : [W.usList, W.oppList]) {
        const c = team.filter(q => q.g !== 'GK' || dist(q, b) < 10).map(q => {
          for (const pt of tr) if (pt.y < 1.3 && timeToReach(q, pt, 0.4, RUN.top) <= pt.t) return { q, pt, t: pt.t };
          const e = tr[tr.length - 1]; return { q, pt: e, t: timeToReach(q, e, 0.4, RUN.top) };
        }).sort((a, d) => a.t - d.t);
        c.slice(0, 2).forEach(k => { if (!k.q.user) k.q.icpt = k.pt; });
        if (c.length && c[0].q.user) W.step = stepTo(W.user, tr, 2.5, true);       // 우리 가운데 내가 가장 가깝다
      }
      W.loosePlan = W.t + 0.12;
    }
  }

  /* ------------------------------------------------------------ 사용자 관여 기록 (리뷰의 원재료) */
  function openInv(W) {
    W.cur = { n: W.inv.length + 1, t0: W.t, from: W.P[W.pass.from].i, scans: 0, rec: null, kick: null, res: null };
    W.inv.push(W.cur);
  }
  function optionsNow(W, from, long) {
    const L = [];
    for (const m of W.usList) {
      if (m.user) continue;
      const D = dist(from, m);
      if (D < 3) continue;
      const s = T.passOption(W, from, m, 'short', FOOT.R.short.vmax);
      s.score = T.optionScore(s, from.x); s.reachL = groundSpeed(D, 7) <= FOOT.L.short.vmax && D <= FOOT.L.short.range; L.push(s);
      if (long && D > 22 && D < 62) { const l = T.passOption(W, from, m, 'long'); l.score = T.optionScore(l, from.x) - 0.07; l.reachL = false; L.push(l); }
    }
    L.sort((a, b) => b.score - a.score);
    return L;
  }
  function pressInfo(W, p) {
    let b = null, bt = 1e9;
    for (const q of W.oppList) { if (q.g === 'GK') continue; const t = timeToReach(q, p, 0.9, RUN.plan); if (t < bt) { bt = t; b = q; } }
    return { i: b.i, d: dist(b, p), t: bt, seen: W.t - b.seen, ang: yawTo(p, b) };
  }

  /* 공이 놓이는 발 앞의 자리 */
  const atFeet = (p, foot, lead) => { const s = FOOT[foot].side * 0.2; return { x: p.x + Math.cos(p.yaw) * lead - Math.sin(p.yaw) * s, z: p.z + Math.sin(p.yaw) * lead + Math.cos(p.yaw) * s }; };

  /* ------------------------------------------------------------ 받기 */
  function userReceive(W, p, inp) {
    const b = W.ball, sp = hyp(b.vx, b.vz), inYaw = Math.atan2(b.vz, b.vx);
    const src = sp > 0.6 ? wrap(inYaw + Math.PI - p.yaw) : 0;
    const mv = hyp(inp.mv.x, inp.mv.z) > 0.3 ? Math.atan2(inp.mv.z, inp.mv.x) : null;
    const auto = !inp.trap;
    const lat = -Math.sin(p.yaw) * (b.x - p.x) + Math.cos(p.yaw) * (b.z - p.z);
    const foot = inp.trap || (Math.abs(src) > 15 * DEG ? (src > 0 ? 'R' : 'L') : lat >= 0 ? 'R' : 'L');   // 정하지 않으면 가까운 발로 받는다
    const rel = mv == null ? null : wrap(mv - p.yaw);
    if (!W.cur || W.cur.rec) { W.cur = { n: W.inv.length + 1, t0: W.t - 0.5, from: -1, scans: 0, rec: null, kick: null, res: null }; W.inv.push(W.cur); }
    const pi = pressInfo(W, p), c = W.cur;
    const recent = W.scans.filter(s => s.t > W.t - 5 && s.t <= W.t);
    c.scans = recent.length; c.called = !!(W.pass && W.pass.called); W.call = null;

    if (inp.kick && inp.kick.one) {                                  // 논스톱 패스
      const k = inp.kick, ph = wrap(yawTo(b, k.target >= 0 ? W.P[k.target] : k.point) - p.yaw);
      const kd = FOOT[k.foot][k.kind] ? k.kind : 'short', pl = kickPlan(k.foot, kd, ph, { pressDist: pi.d, moving: 0.4, firm: k.firm, oneTouch: true });
      const wild = Math.abs(pl.turn) > 20 ? 2.4 : 1;
      c.rec = { t: W.t, foot: k.foot, one: true, auto: false, src, far: null, yaw: p.yaw, look: p.head, touch: null, q: pl.fit, heavy: false, settle: 0, press: pi, speed: sp, x: p.x, z: p.z, opts: optionsNow(W, b, false) };
      inp.kick = null;
      finishKick(W, p, { foot: k.foot, kind: kd, target: k.target, point: k.point, firm: k.firm, plan: Object.assign(pl, { sigma: pl.sigma * wild, wind: 0.1 }), phi: ph, one: true, at: k.at, miss: k.miss });
      return;
    }
    const pl = touchPlan(foot, src, rel, sp);
    if (b.y > 0.5) pl.q = Math.max(0.1, pl.q - 0.2);
    const ready = inp.trap && Math.abs(src) < 105 * DEG ? 0.3 : 1, heavy = W.rng() < Math.pow(1 - pl.q, 1.25) * 0.75 * ready;       // 받을 발을 미리 정하고 몸을 열어 두었으면 잘 튀지 않는다
    const err = W.rng.gauss() * pl.sigma * DEG;
    let ty = mv == null ? p.yaw : mv + err, v = mv == null ? 0.5 : W.rng.range(2.9, 3.6);
    if (heavy) { const mix = mv == null ? inYaw : ty + wrap(inYaw - ty) * 0.35; ty = mix + err; v = W.rng.range(5, 6.6); }
    b.vx = Math.cos(ty) * v; b.vz = Math.sin(ty) * v; b.y = 0; b.vy = 0; b.owner = p.i;
    if (mv == null && !heavy) { const g = atFeet(p, foot, 0.5), e = dist(b, g), w = Math.min(4.5, e / 0.2) / (e || 1); b.vx = (g.x - b.x) * w; b.vz = (g.z - b.z) * w; }       // 몸에서 떨어진 채로 두지 않고 발 앞으로 끌어온다
    W.ctrl = { p: p.i, foot, t0: W.t, settle: W.t + pl.settle, state: 'touch', heavy, plan: pl, turnTo: mv, shiftT: 0 };
    W.pass = null; W.lastUser = W.t;
    c.rec = {
      t: W.t, foot, auto, src, far: pl.far, away: pl.away, yaw: p.yaw, look: p.head, touch: mv, rel, q: pl.q, heavy, settle: pl.settle, press: pi, speed: sp, x: p.x, z: p.z, open: W.scene ? W.scene.open : null,
      opts: optionsNow(W, p, true)
    };
    W.note('trap', { foot, heavy, q: pl.q });
  }

  function aiReceive(W, p) {
    const b = W.ball, ps = W.pass, near = nearest(p.team ? W.usList : W.oppList, p), sp = hyp(b.vx, b.vz);
    if (p.team === 0) {
      if (ps && ps.offside.includes(p.i)) return finish(W, 'offside', p.i);
      /* 몸싸움: 상대가 바로 붙어 있으면 지키지 못할 수 있다 */
      let keep = near.d > 2.4 ? 1 : clamp(0.5 + near.d * 0.24, 0.5, 0.99);
      if (near.d < 4) keep -= clamp((sp - 11) / 5, 0, 1) * 0.1;         // 빠른 공은 붙은 상대 앞에서 잡기 어렵다
      if (ps && ps.firm > 0 && W.t - ps.t0 < 0.95) keep -= 0.13;         // 가까운 동료에게 너무 강하면 튄다
      if (W.rng() > keep) { const a = W.rng.range(-1, 1) + yawTo(near.q, p); b.vx = Math.cos(a) * 3.2; b.vz = Math.sin(a) * 3.2; W.note('spill', { p: p.i }); settleRes(W, 'spill', p, near.d); W.pass = null; p.busy = W.t + 0.35; planPass(W); return; }
    }
    b.owner = p.i; b.vx = b.vz = b.vy = 0; b.y = 0;
    W.ctrl = { p: p.i, foot: 'R', t0: W.t, settle: W.t + (p.team ? 0.3 : 0.24 + clamp((2.5 - near.d) / 2.5, 0, 1) * 0.14 + clamp((sp - 10.5) / 5, -0.4, 1) * 0.16), state: 'feet', heavy: false };
    W.note('ctrl', { p: p.i });
    if (p.team === 0) settleRes(W, 'ok', p, near.d); else { settleRes(W, 'int', p, near.d); finish(W, 'turnover', p.i); }
    W.pass = null; p.run = null; p.decide = W.t;
  }

  /* 내 패스가 어떻게 끝났나를 관여 기록에 적는다 */
  function settleRes(W, kind, p, space) {
    const ps = W.pass; if (!ps || !ps.byUser || !W.cur || !W.cur.kick || W.cur.res) return;
    let packed = 0; for (const q of W.oppList) if (q.g !== 'GK' && W.cur.kick.oppX[q.i] > ps.x0 + 0.5 && W.cur.kick.oppX[q.i] < p.x - 0.5) packed++;
    W.cur.res = { kind, t: W.t, p: p ? p.i : -1, x: p ? p.x : W.ball.x, z: p ? p.z : W.ball.z, space, packed: kind === 'ok' ? packed : 0, intended: ps.free ? null : ps.to === (p && p.i) };
  }

  /* ------------------------------------------------------------ 사용자 */
  function startKick(W, p, k) {
    const tgt = k.target >= 0 ? W.P[k.target] : k.point, phi = wrap(yawTo(W.ball, tgt) - p.yaw), pi = pressInfo(W, p);
    const plan = kickPlan(k.foot, k.kind, phi, { ballFoot: W.ctrl.foot, pressDist: pi.d, moving: clamp(hyp(p.vx, p.vz) / 4.5, 0, 1), firm: k.firm });
    if (k.prep) plan.wind = Math.max(0.09, plan.wind - Math.min(0.3, k.prep));             // 버튼을 누르고 있는 동안 이미 발을 뒤로 빼고 있다
    W.kick = { foot: k.foot, kind: k.kind, target: k.target, point: k.point, firm: k.firm, t0: W.t, tk: W.t + plan.wind, plan, phi, at: k.at, miss: k.miss };
    W.note('wind', { foot: k.foot, kind: k.kind });
  }
  function finishKick(W, p, k) {
    const b = W.ball, tgt = k.target >= 0 ? W.P[k.target] : k.point;
    if (!W.cur || W.cur.kick) { W.cur = { n: W.inv.length + 1, t0: W.t, from: -1, scans: 0, rec: null, kick: null, res: null }; W.inv.push(W.cur); }
    const oppX = {}; for (const q of W.oppList) oppX[q.i] = q.x;
    /* 선수의 능력을 적어 두었으면 오차와 힘이 거기서 나온다. 자세·압박에 따라 커지는 비율은 kickPlan 의 것을 그대로 곱한다 */
    const S = W.opt.skill, D0 = dist(b, tgt); let slip = 0, cap = null;
    if (S) { const F = FOOT[k.foot][k.kind]; k.plan.sigma = Math.min(40, BU.Skill.sigma(S, k.foot, k.kind, D0) / DEG * k.plan.sigma / F.sigma); slip = (1 - BU.Skill.pct(S, k.foot, k.kind, D0)) * 0.16; cap = BU.Skill.reach(S, k.foot, k.kind); }
    let power = null, mis = false;
    if (S && W.rng() < BU.Skill.mishit(S, k.foot, k.kind, D0)) { mis = true; power = D0 * W.rng.range(0.25, 0.6); k.plan.sigma = Math.max(k.plan.sigma, 18); }       // 빗맞았다
    const opts = optionsNow(W, b, true);
    const at = pw => T.passOption(W, b, W.P[k.target], k.kind === 'long' ? 'long' : 'short', k.plan.vmax, { vEnd: BU.arrive(pw), pace: k.plan.pace });
    const mine = k.target >= 0 ? at(k.firm) : null;
    if (mine) mine.score = T.optionScore(mine, b.x);
    W.cur.kick = {
      t: W.t, foot: k.foot, kind: k.kind, firm: +k.firm || 0, phi: k.phi, fit: k.plan.fit, wind: k.plan.wind, shift: k.plan.shift, turn: k.plan.turn, sigma: k.plan.sigma,
      target: k.target, aim: { x: tgt.x, z: tgt.z }, dist: D0, mis, chance: S ? BU.Skill.chance(S, k.foot, k.kind, D0) : null, yaw: p.yaw, x: b.x, z: b.z, press: pressInfo(W, p), opts, mine, oppX, one: !!k.one, hold: W.cur.rec ? W.t - W.cur.rec.t : 0, ballFoot: W.ctrl ? W.ctrl.foot : k.foot,
      seen: k.target >= 0 ? W.t - W.P[k.target].seen : 0,
      /* lead: 줄 동료를 공이 닿기 몇 초 전에 정했나(음수면 받은 뒤. 모르면 null) · miss: 정한 순간, 3초 안에 보지 못한 동료들 */
      lead: k.at != null && W.cur.rec ? W.cur.rec.t - k.at : null, miss: k.miss || W.usList.filter(m => !m.user && W.t - m.seen >= 3).map(m => m.i)
    };
    release(W, p, k.foot, k.kind, { target: k.target, point: k.point, sigma: k.plan.sigma, vmax: k.plan.vmax, pace: k.plan.pace, firm: k.firm, wind: k.plan.wind, power, slip, cap });
    W.kick = null; W.lastUser = W.t;
  }

  /* 공이 올 때의 발 맞추기: 실제로는 공이 조금 옆으로 와도 발이 저절로 잔걸음을 친다. 원을 밀지 않고 있으면 공이 지나갈 자리로 가고,
     밀고 있으면 닿기 0.55초 전부터만(공이 지나갈 쪽으로 밀고 있으면 1.2초 전부터) 맞춘다. 그때부터 원은 첫 터치의 방향이다. 이것이 없을 때는 서서 기다린 패스의 11~16%가 몸 옆 1~3m 로 지나가 상대에게 갔다 */
  function footwork(W, p, mx, mz) {
    const q = W.step; if (!q || W.ball.owner >= 0 || W.ck) return null;
    const left = q.t - (W.t - W.stepAt), d = dist(p, q), ml = hyp(mx, mz); if (left < -0.25 || d < 0.12 || (ml > 0.2 && left > ((mx * (q.x - p.x) + mz * (q.z - p.z)) / ml / d > 0.5 ? 1.2 : 0.55))) return null;
    return { x: (q.x - p.x) / d, z: (q.z - p.z) / d, v: clamp(d / Math.max(0.1, left) * 1.25, 0.6, RUN.me[1]) };
  }
  function stepUser(W, dt, inp) {
    const p = W.user, b = W.ball, has = b.owner === p.i;
    p.head = inp.look;
    /* 주변 확인(스캔): 공에서 50도 넘게 눈을 떼고, 1.2초 넘게 못 본 선수가 실제로 눈에 들어왔을 때만 한 번으로 센다.
     * 몸을 열어 이미 공에서 눈을 뗀 채로도, 고개를 50도 넘게 다시 돌려 새 선수를 보면 또 한 번이다 */
    const away = Math.abs(wrap(yawTo(p, b) - p.head)) > 50 * DEG, half = inp.fov || 46 * DEG, far = inp.sight || 999; let fresh = false;
    for (const q of W.P) if (q !== p && dist(p, q) < far && Math.abs(wrap(yawTo(p, q) - p.head)) < half) { if (W.t - q.seen > 1.2) fresh = true; q.seen = W.t; q.sx = q.x; q.sz = q.z; }
    const swing = W.scans.length && W.t - W.scans[W.scans.length - 1].t < 0.5;       // 한 번 돌아보고 오는 동안은 한 번으로만 센다
    if (fresh) W.newAt = W.t; if (!away) W.away = null; else if (W.away != null && swing) W.away = p.head;
    else if ((W.away == null || Math.abs(wrap(p.head - W.away)) > 50 * DEG) && W.t - W.newAt < 0.25) { W.away = p.head; W.scans.push({ t: W.t, yaw: p.head }); }

    /* 몸 돌리기 · 목이 돌아가는 한계(115도)를 넘으면 몸이 끌려간다 */
    let turn = inp.face == null ? 0 : clamp(wrap(inp.face - p.yaw), -260 * DEG * dt, 260 * DEG * dt);
    const over = wrap(p.head - (p.yaw + turn)), lim = 115 * DEG;
    if (Math.abs(over) > lim) turn += over - Math.sign(over) * lim;
    let mx = inp.mv.x, mz = inp.mv.z, ml = hyp(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    const fw = has ? null : footwork(W, p, mx, mz); if (fw) { mx = fw.x; mz = fw.z; ml = 1; }
    const mvYaw = ml > 0.2 ? Math.atan2(mz, mx) : null, rel = mvYaw == null ? 0 : Math.abs(wrap(mvYaw - p.yaw)) / DEG;
    const V = RUN.me; let vmax = has ? V[4] : rel < 60 ? (inp.run === true && !fw ? V[1] : !fw && inp.run || V[0]) : rel < 120 ? V[2] : V[3];

    if (W.phase === 'def') {                                          // 전력 질주는 몸을 돌려 뛴다. 발을 뻗어 빗나가면 잠시 묶인다
      if (inp.run && !fw && mvYaw != null) turn = clamp(wrap(mvYaw - p.yaw), -430 * DEG * dt, 430 * DEG * dt);
      else if (rel >= 60) vmax = rel < 120 ? 4.5 : 4;               // 막아설 때의 옆걸음·뒷걸음
      if (W.def.slow > W.t || W.def.lg) vmax *= 0.25;
    }
    if (fw) vmax = Math.min(vmax, fw.v);
    if (W.kick) {
      const k = W.kick;
      if (!has) W.kick = null;
      else {
        vmax = 1.3;
        const left = Math.max(dt, k.tk - W.t);
        if (Math.abs(k.plan.turn) > 0) { const d = clamp(k.plan.turn * DEG, -240 * DEG * dt, 240 * DEG * dt); turn = d; k.plan.turn -= d / DEG; if (Math.abs(k.plan.turn) < 0.5) k.plan.turn = 0; }
        W.ctrl.foot = k.foot; W.ctrl.state = 'feet';
        if (W.t >= k.tk) { p.yaw = wrap(p.yaw + turn); k.plan.turn = wrap(k.phi) / DEG && footFit(k.foot, k.kind, k.phi).turn; finishKick(W, p, k); return; }
        void left;
      }
    }
    if (has && W.ctrl.state === 'touch') {                           // 첫 터치를 따라간다
      const c = W.ctrl, d = dist(p, b), a = yawTo(p, b);
      if (c.turnTo != null) { const w = wrap(c.turnTo - p.yaw); turn = clamp(w, -c.plan.turnRate * DEG * dt, c.plan.turnRate * DEG * dt); }
      const s = clamp((d - 0.35) * 5, 0, RUN.me[1]); mx = Math.cos(a); mz = Math.sin(a); vmax = s; 
      if (W.t >= c.settle && d < 0.95) { c.state = 'feet'; b.vx = b.vz = 0; }
      else if (d > 2.9) { b.owner = -1; W.ctrl = null; W.note('lose', {}); planPass(W); }
      if (inp.kick && !inp.kick.one) { c.buf = inp.kick; inp.kick = null; }
      drive(p, mx * vmax, mz * vmax, 7.5, dt); p.x = clamp(p.x, -52, 52); p.z = clamp(p.z, -34, 34);
      p.yaw = wrap(p.yaw + turn);
      return;
    }
    if (has) {
      const c = W.ctrl, k = inp.kick || c.buf; inp.kick = null; c.buf = null;
      if (k && !W.kick) startKick(W, p, Object.assign({}, k));
      if (mvYaw != null && !W.kick) {
        const r = wrap(mvYaw - p.yaw), s = Math.abs(r) / DEG;
        if (s > 32 && s < 150) { c.shiftT = (c.shiftT || 0) + dt; if (c.shiftT > 0.22) c.foot = r > 0 ? 'R' : 'L'; } else c.shiftT = 0;
      }
    }
    p.yaw = wrap(p.yaw + turn);
    drive(p, mx * vmax, mz * vmax, has ? 5.8 : 6.4, dt);
    p.x = clamp(p.x, -52, 52); p.z = clamp(p.z, -34, 34);
  }

  function drive(p, vx, vz, acc, dt) {
    const dx = vx - p.vx, dz = vz - p.vz, d = hyp(dx, dz), m = acc * dt * (hyp(vx, vz) < 0.2 ? 1.5 : 1);
    if (d <= m) { p.vx = vx; p.vz = vz; } else { p.vx += dx / d * m; p.vz += dz / d * m; }
    p.x += p.vx * dt; p.z += p.vz * dt;
  }

  /* ------------------------------------------------------------ 공 달라고 부르기 */
  /* 부를 수 있을 때: 동료가 공을 갖고 있거나, 동료끼리(또는 내가 동료에게) 주는 공이 구르는 동안. 패턴에서는 내가 받을 차례일 때만 */
  function canCall(W) {
    const o = W.ball.owner, ps = W.pass; if (W.phase !== 'live' || W.ck || W.def) return false;
    if (o >= 0) return !W.P[o].user && !W.P[o].team && (!W.scene || BU.Scene.want(W) === W.user);
    return !W.scene && !!ps && ps.to >= 0 && !W.P[ps.to].user && !W.P[ps.to].team;
  }
  const CALL = 3, SLACK = [0, 0.6, 0.4, 0.25];                       // 부름이 남는 시간(초), 받은 뒤 있어야 하는 여유(압박 세기별)
  /* 부르면 0.2초 뒤에 듣는다. 길이 열려 있고 내게 붙은 상대가 없으면 바로 주고, 아니면 까닭을 한 번 알린다. 그 사이에 비켜서면 준다 */
  function answer(W, p) {
    const c = W.call, u = W.user, t0 = Math.max(c.t, W.ctrl.settle); if (W.t < t0 + 0.2) return false;
    const D = dist(p, u), o = T.passOption(W, W.ball, u, 'short', 21, { react: T.PRESS[W.press].react });
    let kind = null, why = o.off ? 'off' : D > 30 ? 'far' : o.p < 0.55 ? (nearest(W.oppList, u).d < 3 ? 'mark' : 'lane') : o.slack < SLACK[W.press] ? 'mark' : ''; if (!why) kind = 'short';
    else if (!o.off && D > 26 && D < 48) { const l = T.passOption(W, W.ball, u, 'long'); if (l.p > 0.55) kind = 'long'; }
    if (!kind) { if (!c.why && W.t > t0 + 0.4) { c.why = why; W.note('deaf', { p: p.i, why }); } return false; }
    const y = yawTo(p, u); if (Math.abs(wrap(y - p.yaw)) > 1 && W.t < t0 + 0.6) { p.wantYaw = y; p.spd = 1; return true; }       // 먼저 내 쪽으로 돌아선다
    W.script = null; aiKick(W, p, u, kind); return true;
  }

  /* ------------------------------------------------------------ 동료가 공을 가졌을 때 */
  function aiCarry(W, p, dt) {
    const c = W.ctrl, near = nearest(W.oppList, p);
    p.tx = p.x; p.tz = p.z; p.spd = 2;
    if (W.scene) return BU.Scene.carry(W, p, aiKick);
    if (W.call && answer(W, p)) return;
    const script = W.script;
    if (script) {                                                    // 첫 패스는 나에게 온다
      p.wantYaw = yawTo(p, W.user);
      if (p.g !== 'GK' && near.d > 11 && W.t < script.at - 0.7) { p.tx = p.x + 2.2; p.spd = 1.6; }
      if (near.d < 5 && W.t > 1.2 && W.phase !== 'pre') script.at = Math.min(script.at, W.t);
      if (W.t < script.at) return;
      const o = T.passOption(W, W.ball, W.user, 'short', 21, { react: T.PRESS[W.press].react });
      const up = !'CB FB'.includes(W.user.g);                          // 앞자리는 늘 상대가 붙어 있다. 조금 좁아도 준다
      if (o.p > (up ? 0.5 : 0.72) && o.slack > (up ? 0.1 : [0, 1, 0.7, 0.45][W.press])) { W.script = null; return aiKick(W, p, W.user, 'short'); }
      if (W.t > script.dead) W.script = null;                          // 나에게 오는 길이 막혔으면 다른 동료를 거쳐 온다
      return;
    }
    if (W.t < c.settle) { p.wantYaw = clamp(yawTo(p, { x: 40, z: p.z * 0.4 }), -1.6, 1.6); return; }
    if (W.t < (p.decide || 0)) { carryOn(W, p, near); return; }
    p.decide = W.t + 0.1;
    const held = W.t - c.settle, L = [];
    for (const m of W.usList) {
      if (m === p) continue;
      const D = dist(p, m);
      if (D > 5) { const o = T.passOption(W, W.ball, m, 'short', 21, { react: T.PRESS[W.press].react }); if (o.D < 38 && !o.off) L.push(o); }
      if (D > 26 && D < 52 && p.g !== 'ST' && held > 0.4) { const o = T.passOption(W, W.ball, m, 'long'); o.pen = 0.1; if (!o.off) L.push(o); }
    }
    let best = null, bs = -9;
    for (const o of L) {
      const m = W.P[o.rec];
      let s = T.optionScore(o, p.x) - (1 - o.p) * 0.75 - (o.pen || 0) - Math.abs(wrap(yawTo(p, m) - p.yaw)) * 0.03;
      s -= clamp(0.8 - o.slack, 0, 1) * (m.user ? 0.32 : 0.16);         // 곧 압박당할 동료에게는 덜 준다
      if (m.i === c.prev) s -= 0.05;
      if (m.user) s += clamp((W.t - W.lastUser - 1.5) / 4, 0, 1) * 0.2 + (o.space > 5 ? 0.06 : -0.05);
      if (m.g === 'GK') s -= near.d > 4 ? 0.14 : 0.02;
      if (W.P[o.rec].run) s += 0.04;
      if (s > bs) { bs = s; best = o; }
    }
    const thr = near.d < 2.3 ? -0.6 : lerp(0.45, 0.16, clamp(held / 2.2, 0, 1)) - (near.d < 3.4 ? 0.22 : near.d < 4.8 ? 0.1 : 0);
    if (best && bs > thr) return aiKick(W, p, W.P[best.rec], best.kind);
    carryOn(W, p, near);
  }
  function carryOn(W, p, near) {
    /* 앞이 비었으면 몰고 나가고, 막히면 상대 반대쪽으로 공을 지킨다 */
    let bx = 0, bz = 0, bs = -9;
    for (let a = -120; a <= 120; a += 30) {
      const y = a * DEG, tx = p.x + Math.cos(y) * 5, tz = p.z + Math.sin(y) * 5;
      if (Math.abs(tz) > 32.5 || Math.abs(tx) > 50) continue;
      let d = 12; for (const q of W.oppList) d = Math.min(d, hyp(q.x - tx, q.z - tz));
      const s = d / 6 + Math.cos(y) * 0.5; if (s > bs) { bs = s; bx = tx; bz = tz; }
    }
    p.tx = bx; p.tz = bz; p.spd = near.d < 3 ? 4.4 : p.g === 'GK' ? 1 : 3.6; p.wantYaw = null;
    if (p.g === 'CB' && near.d > 9) p.spd = 3.2;
  }
  function aiKick(W, p, m, kind) {
    const near = nearest(W.oppList, p).d, pr = clamp((2.4 - near) / 2.4, 0, 1);
    p.yaw = yawTo(p, m);
    const prev = p.i;
    release(W, p, 'R', kind, { target: m.i, point: m, sigma: (kind === 'long' ? 2 : 1.15) * (1 + pr * 0.8), vmax: 22, firm: 0, wind: 0.24 });
    W.pass.prev = prev; if (m.user) { W.pass.called = !!W.call; W.call = null; }
  }

  /* ------------------------------------------------------------ 움직임 */
  function stepAI(W, p, dt) {
    let tx = p.tx, tz = p.tz, spd = p.spd;
    const b = W.ball, ps = W.pass;
    if (p.icpt && b.owner < 0) { tx = p.icpt.x; tz = p.icpt.z; spd = RUN.top; }
    else if (ps && ps.to === p.i && ps.meet && b.owner < 0) {
      tx = ps.meet.x; tz = ps.meet.z;
      const d = hyp(tx - p.x, tz - p.z); spd = clamp(d / Math.max(0.12, ps.meet.t) * 1.25, 1, RUN.top);
    }
    if (p.team === 1 && W.presser === p.i && b.owner >= 0) {          // 붙으면 속도를 줄이고 발을 넣을 때를 본다
      const c = W.P[b.owner], d = dist(p, b), hot = W.ctrl && (W.ctrl.heavy || W.ctrl.state === 'touch');
      if (d < 3.2) { tx = b.x; tz = b.z; if (!hot && d < 2.3) spd = Math.min(spd, 2.4 + W.pi * 2.4 + hyp(c.vx, c.vz) * 0.5); }
    }
    const dx = tx - p.x, dz = tz - p.z, d = hyp(dx, dz), v = d < 0.15 ? 0 : Math.min(spd, d * 2.6 + 0.3);
    drive(p, d ? dx / d * v : 0, d ? dz / d * v : 0, p.acc, dt);
    /* 서로 겹치지 않게 */
    for (const q of W.P) if (q !== p && Math.abs(q.x - p.x) < 0.7 && Math.abs(q.z - p.z) < 0.7) { const e = dist(p, q) || 0.01; if (e < 0.7) { const s = (0.7 - e) * 0.5 / e; p.x += (p.x - q.x) * s; p.z += (p.z - q.z) * s; } }
    p.x = clamp(p.x, -52.3, 52.3); p.z = clamp(p.z, -34.5, 34.5);
    /* 몸 방향: 뛰면 뛰는 쪽, 서 있으면 공을 보되 우리 팀은 앞을 함께 볼 수 있게 반쯤 연다 */
    const sp = hyp(p.vx, p.vz); let want;
    const toBall = yawTo(p, b);
    if (p.wantYaw != null && b.owner === p.i) want = p.wantYaw;
    else if (sp > 3.6) want = Math.atan2(p.vz, p.vx);
    else if (p.team === 0 && b.owner !== p.i) want = toBall + clamp(wrap(0 - toBall) * 0.35, -0.7, 0.7);
    else if (b.owner === p.i) want = sp > 0.8 ? Math.atan2(p.vz, p.vx) : p.yaw;
    else want = toBall;
    p.yaw = wrap(p.yaw + clamp(wrap(want - p.yaw), -320 * DEG * dt, 320 * DEG * dt));
    p.head = wrap(p.yaw + clamp(wrap(toBall - p.yaw), -1.2, 1.2));
  }

  /* ------------------------------------------------------------ 공이 자유로울 때 누가 닿나 */
  function contest(W, inp) {
    const b = W.ball, ps = W.pass, v = hyp(b.vx, b.vz), react = T.PRESS[W.press].react;
    if (b.y > 2.15) return;
    const falling = b.vy < 0, C = [];
    for (const p of W.P) {
      if (p.busy > W.t) continue;
      const d = dist(p, b), isRec = ps && ps.to === p.i;
      const reach = p.user ? 0.9 : isRec ? 0.85 : 0.72;
      if (d > (b.y > 0.9 ? 1.1 : reach)) continue;
      if (p.user && b.y > 1.0 && !falling) continue;
      if (p.team === 1 && (calm(W) || (ps && !ps.byUser && drawn(W)))) continue;
      if (p.team === 1 && ps) {
        if (p.tried === ps.id) continue;
        if (W.t < ps.tell + react * 0.8 && d > 0.42) continue;       // 아직 반응하지 못했다
      }
      if (p.team === 0 && ps && !isRec && !p.user && ps.kind === 'short' && !ps.free && v > 6) continue;    // 동료 몸에 맞고 끊기지 않는다
      C.push({ p, r: d / reach, d });
    }
    if (!C.length) return;
    C.sort((a, c) => a.r - c.r);
    const us = C.find(c => c.p.team === 0), op = C.find(c => c.p.team === 1);
    if (b.y > 0.9) {                                                  // 공중볼
      if (!falling) return;
      if (us && !op && b.y > 1.5) return;                             // 여유 있으면 떨어뜨려 잡는다
      if (us && op) {
        const mine = W.rng() < 0.42 + (op.d - us.d) * 0.3;
        const h = mine ? us.p : op.p, a = mine ? W.rng.range(-0.9, 0.9) : Math.PI + W.rng.range(-0.8, 0.8);
        if (W.rng() < 0.45) { settleRes(W, mine ? 'ok' : 'int', h, 0.8); if (!mine) W.note('aerial', { p: h.i, us: 0 }); else W.note('aerial', { p: h.i, us: 1 }); return aiReceive(W, h); }
        settleRes(W, 'duel', h, 0.8); W.note('aerial', { p: h.i, us: mine ? 1 : 0, loose: 1 });
        const s = W.rng.range(4.5, 8); b.vx = Math.cos(a) * s; b.vz = Math.sin(a) * s; b.vy = 1.5; W.pass = null; h.busy = W.t + 0.5; planPass(W); return;
      }
      if (op) { if (W.rng() < 0.55) return aiReceive(W, op.p); settleRes(W, 'int', op.p, 2); const s = W.rng.range(7, 11); b.vx = -s; b.vz = W.rng.range(-4, 4); b.vy = 3; W.pass = null; op.p.busy = W.t + 0.5; planPass(W); return; }
    }
    const w = C[0];
    if (w.p.team === 1) {
      if (us && us.r < w.r + 0.12 && us.p === W.P[ps ? ps.to : -1]) return take(W, us.p, inp);
      w.p.tried = ps ? ps.id : -1;
      const ok = clamp(1.12 - v / 26 - w.d * 0.45, 0.25, 1);
      if (!ps || W.rng() < ok) { W.note('intercept', { p: w.p.i }); return aiReceive(W, w.p); }
      if (W.rng() < 0.55) {                                           // 발끝에 스친 공
        const a = Math.atan2(b.vz, b.vx) + W.rng.range(-0.9, 0.9), s = v * 0.35;
        b.vx = Math.cos(a) * s; b.vz = Math.sin(a) * s; W.note('deflect', { p: w.p.i }); settleRes(W, 'deflect', w.p, 0); W.pass = null; planPass(W);
      }
      return;
    }
    take(W, w.p, inp);
  }
  function take(W, p, inp) { if (p.user) userReceive(W, p, inp); else aiReceive(W, p); }

  /* ------------------------------------------------------------ 태클 */
  function tackles(W, dt) {
    const b = W.ball, c = W.P[b.owner]; if (!c || c.team !== 0) return;
    const Pr = T.PRESS[W.press], touch = W.ctrl && W.ctrl.state === 'touch';
    for (const q of W.oppList) {
      const d = dist(q, b);
      if (d > 1.15) { q.tk = Math.max(0, q.tk - dt * 0.8); continue; }
      const dc = dist(c, b);
      if (touch && d < 0.8 && d < dc - 0.1 && (W.ctrl.heavy || dc > 0.95)) return steal(W, q, c);    // 길어진 터치를 먼저 낚아챈다
      const shield = Math.abs(wrap(yawTo(c, b) - yawTo(c, q))) > 95 * DEG;
      q.tk += dt * (shield ? 0.22 : 1) * (d < 0.8 ? 1.2 : 0.7);
      if (q.tk > Pr.tackle * (c.user ? 1 : 1.7)) return steal(W, q, c);
    }
  }
  function steal(W, q, c) {
    W.note('tackle', { p: q.i, on: c.i });
    if (c.user && W.cur && !W.cur.kick) W.cur.res = { kind: 'tackled', t: W.t, p: q.i, x: W.ball.x, z: W.ball.z, space: 0, packed: 0, wind: !!W.kick, windFoot: W.kick ? W.kick.foot : null, shift: W.kick ? W.kick.plan.shift : 0, turn: W.kick ? Math.abs(footFit(W.kick.foot, W.kick.kind, W.kick.phi).turn) : 0, ballFoot: W.ctrl ? W.ctrl.foot : null, side: wrap(yawTo(c, q) - c.yaw) };
    W.kick = null; W.ball.owner = q.i; W.ctrl = { p: q.i, foot: 'R', t0: W.t, settle: W.t, state: 'feet', heavy: false }; W.pass = null;
    c.busy = W.t + 0.6;
    finish(W, 'turnover', q.i, c.i);
  }

  function finish(W, kind, by, on) {
    if (W.phase !== 'live') return;
    W.phase = 'ended'; W.endAt = W.t + (kind === 'success' ? 1.5 : 1.2);
    const last = W.inv[W.inv.length - 1];
    if (last && last.kick && !last.res) last.res = { kind: kind === 'out' ? 'out' : kind === 'offside' ? 'offside' : 'none', t: W.t, p: by, x: W.ball.x, z: W.ball.z, space: 0, packed: 0 };
    W.result = { kind, t: W.t, behind: W.behind || 0, by: by == null ? -1 : by, on: on == null ? -1 : on, x: W.ball.x, z: W.ball.z };
    if (kind === 'turnover' && W.opt.def && by >= 0 && W.P[by].team === 1) { BU.TR.start(W, by); return; }       // 뺏긴 뒤 3~4초 수비로 이어진다
    W.note('end', { kind, by });
  }

  /* ------------------------------------------------------------ 한 걸음 */
  /* 코치가 그린 대로 움직이는 상대인가. 이때 상대는 내 공과 내 패스만 건드린다 */
  const calm = W => !!W.opt.calm && !!W.scene, drawn = W => W.scene && (calm(W) || !W.scene.s.auto);       // calm: 익히기. 상대는 서 있기만 한다
  function step(W, dt, inp) {
    if (W.phase === 'done') return;
    if (inp.call) {
      inp.call = false; if (canCall(W)) { W.call = { t: W.call ? W.call.t : W.t, end: W.t + CALL, why: '' }; W.note('call', {}); }       // 여러 번 두드려도 처음 부른 때부터 센다
    }
    if (W.call) { if (W.ball.owner < 0) W.call.end = Math.max(W.call.end, W.t + CALL * 0.6); if (W.t > W.call.end || !canCall(W)) W.call = null; }
    if (W.ck) { BU.CK.step(W, dt, inp, { stepUser, stepAI, snap }); return; }         // 코너킥 (corner.js)
    if (W.phase === 'def' || (W.def && W.phase === 'ended')) { BU.TR.step(W, dt, inp, { stepUser, stepAI, snap, stepTo }); return; }
    W.t += dt;
    const b = W.ball, ps = W.pass;
    /* 전술이 바라보는 공의 자리: 패스가 나가면 도착할 곳까지 미리 반쯤 옮겨 간다 */
    const f = ps && ps.meet && b.owner < 0 ? { x: lerp(b.x, ps.meet.x, 0.6), z: lerp(b.z, ps.meet.z, 0.6) } : b;
    const k = 1 - Math.exp(-dt * 5); W.focus.x += (f.x - W.focus.x) * k; W.focus.z += (f.z - W.focus.z) * k;

    if (W.t >= W.nextDef) { W.nextDef = W.t + 0.1; if (drawn(W)) BU.Scene.opp(W); else T.defendThink(W); }
    if (b.owner < 0) {
      if (ps && b.y < 0.01 && hyp(b.vx, b.vz) < 0.7) { W.pass = null; planPass(W); }      // 멈춘 공은 주인 없는 공이다
      else if (ps && W.t > ps.next) planPass(W);
      if (!ps && W.t > (W.loosePlan || 0)) planPass(W);
    } else for (const p of W.P) p.icpt = null;
    if (W.phase !== 'pre') T.scheduleRuns(W);

    stepUser(W, dt, inp);
    const owner = b.owner >= 0 ? W.P[b.owner] : null;
    for (const p of W.P) {
      if (p.user) continue;
      if (p.team === 0) {
        if (owner === p) aiCarry(W, p, dt);
        else if ((p.think -= dt) <= 0) { p.think = 0.26; p.wantYaw = null; if (W.scene) BU.Scene.mate(W, p); else T.attackThink(W, p); }
      } else if (owner === p) { p.tx = -50; p.tz = p.z * 0.6; p.spd = 5.2; }
      stepAI(W, p, dt);
    }

    if (b.owner >= 0) {
      const p = W.P[b.owner], c = W.ctrl;
      if (p.user && c && c.state === 'touch') stepBall(b, dt);
      else {
        const lead = 0.5 + Math.min(0.35, hyp(p.vx, p.vz) * 0.07), y = p.yaw, side = p.user && c ? FOOT[c.foot].side * 0.2 : 0.12;
        const gx = p.x + Math.cos(y) * lead - Math.sin(y) * side, gz = p.z + Math.sin(y) * lead + Math.cos(y) * side, r = 1 - Math.exp(-dt * 14);
        b.x += (gx - b.x) * r; b.z += (gz - b.z) * r; b.y = 0; b.vx = p.vx; b.vz = p.vz;
      }
      if (W.phase === 'live' && !W.script && !calm(W) && !(drawn(W) && !p.user)) tackles(W, dt);
    } else {
      stepBall(b, dt);
      if (W.phase !== 'pre') contest(W, inp);
    }
    /* 패스하고 나서 다시 도와줄 자리로 갔나 (리뷰용) */
    const aft = W.inv[W.inv.length - 1];
    if (W.phase === 'live' && aft && aft.kick && aft.after == null && W.t > aft.kick.t + 2.6) aft.after = b.owner >= 0 && W.P[b.owner].team === 0 && b.owner !== W.user.i ? dist(W.user, W.scene ? BU.Scene.spot(W) || W.user : T.attackBase(W, W.user)) : -1;
    /* 끝났나 */
    if (W.phase === 'live') {
      if (Math.abs(b.z) > PITCH.hz + 0.11 || Math.abs(b.x) > PITCH.hx + 0.11) finish(W, 'out', -1);
      else if (W.scene) { const r = BU.Scene.judge(W); if (r) finish(W, r.kind, r.by); }
      else if (b.owner >= 0 && W.P[b.owner].team === 0) {
        const p = W.P[b.owner]; let behind = 0; for (const q of W.oppList) if (q.g !== 'GK' && q.x < b.x - 0.5) behind++;
        W.behind = behind; W.bestX = Math.max(W.bestX, b.x);
        /* 성공은 둘 중 하나: 상대 앞줄·중간 줄(6명)을 지나왔거나, 앞줄을 지나 상대 진영 14m 안까지 나아갔거나 */
        const good = (behind >= 6 && b.x > -14) || (behind >= 2 && b.x > 14);
        W.liveT = good && !(W.ctrl && W.ctrl.state === 'touch') ? W.liveT + dt : 0;
        if (W.liveT > 0.75) finish(W, 'success', p.i);
      }
      if (W.t > (W.scene && W.opt.calm ? 150 : 48) && b.owner >= 0) finish(W, 'hold', b.owner);
    } else if (W.phase === 'ended' && W.t > W.endAt) W.phase = 'done';

    if (W.phase !== 'pre' && W.t >= W.frameAt) { W.frameAt = W.t + 1 / 12; snap(W); }
  }

  function snap(W) {
    const a = new Float32Array(22 * 3);
    W.P.forEach((p, i) => { a[i * 3] = p.x; a[i * 3 + 1] = p.z; a[i * 3 + 2] = p.yaw; });
    W.frames.push({ t: W.t, a, b: [W.ball.x, W.ball.z, W.ball.y], o: W.ball.owner, h: W.user.head, pr: W.presser });
  }

  BU.create = create; BU.step = step; BU.emptyInput = emptyInput; BU.canCall = canCall; BU.optionsNow = optionsNow; BU.pressInfo = pressInfo; BU.nearest = nearest;
  if (typeof module !== 'undefined') module.exports = BU;
})(typeof globalThis !== 'undefined' ? globalThis : this);
