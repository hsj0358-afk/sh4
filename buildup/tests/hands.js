/* 양손 조작 점검: 실제 화면(main.js·touch.js)에 왼손·오른손 엄지 이벤트를 따로 넣어
 * 자리 잡기 → 확인(쓸기) → [터치](발과 몸) → 패스를 누르고 원으로 줄 동료를 가리키고 떼기까지, 받기 전후의 시간 안에 되는지 잰다.
 *   node buildup/tests/hands.js [배속 1] [시퀀스 수 24] [압박 2] [손 good|clumsy] [선수 base|user] [방법 mix|pre|open|one|mv] [씨앗]
 *   mix: 압박이 9m 안이면 논스톱, 15m 안이면 받자마자, 아니면 몰다가 · pre: 공이 오는 동안 패스를 미리 누른다 · open: 받은 뒤에 누른다 · one: [터치] 없이 논스톱 · mv: 왼손으로 움직이면서 미리 누른다
 *   EYE=L|B|M|R 이면 공이 없을 때 움직이는 동안(1.7초마다)과 공을 몰 때에도 어깨 너머를 본다. L 언제나 왼손 쓸기 · B 언제나 [보기] · M 원을 밀고 있으면 [보기], 놓고 있으면 쓸기(앱이 권하는 방법) · R 언제나 오른쪽 빈 곳 쓸기. 없으면 공이 올 때 한 번만 왼손으로 본다
 *   HUM=0 이면 실수하지 않는 손 · SCAN=0 이면 어깨 너머를 보지 않는다 · STICK=1 이면 공이 오는 동안 원을 공 쪽으로 계속 민다(마중 나가는 버릇)
 * 왼손 엄지는 원, 오른손 엄지는 단추 다섯을 맡는다. 엄지마다 할 일이 줄을 서고, 동작마다 반응 시간과 옮겨 가는 거리만큼의 시간을 쓴다(HAND). 누르는 자리는 err px 쯤 흔들리고, 가리키는 방향은 10도(서툰 손 18도)쯤 빗나가고, 안내에 뜬 이름을 읽은 뒤에 떼거나 고친다.
 * 사람다운 실수(HU): 3초 안에 본 동료에게만 주고, 상대도 본 자리에 있는 것으로 치고, 가끔 겨누기를 깜빡한다. 시간은 가상 시계다. 사람을 잰 값이 아니다.
 * 선수 user = 사용자가 예로 든 능력표(오른발 숏 5m 70% · 롱 25m 40%, 왼발 숏 3m 50% · 롱 15m 10%) */
'use strict';
const open = require('./screen.js'), SPEED = +process.argv[2] || 1, N = +process.argv[3] || 24, PRESS = +(process.argv[4] || 2), SKILL = process.argv[5] || 'good', WHO = process.argv[6] || 'base', WAY = process.argv[7] || 'mix', SEED = +(process.argv[8] || 4242), HUM = process.env.HUM !== '0', MEM = 3, SCAN = process.env.SCAN !== '0', STICK = process.env.STICK === '1', EYE = process.env.EYE || '';
(async () => {
  const init = WHO === 'user' ? () => { if (!localStorage.getItem('bu4t')) localStorage.setItem('bu4t', JSON.stringify({ players: [{ id: 'u', name: '나', no: 4, pos: 'LCB', R: { short: { d: 5, a: 70 }, long: { d: 25, a: 40 } }, L: { short: { d: 3, a: 50 }, long: { d: 15, a: 10 } } }], me: 'u' })); } : null;
  const { page: p, errs, close } = await open({ cfg: { speed: SPEED, press: PRESS, len: 8 }, init });
  const r = await p.evaluate(([N, SKILL, WAY, SEED, HUM, MEM, SCAN, STICK, EYE]) => {
    let MV = WAY === 'mv', ONE = WAY === 'one', PRE = WAY === 'pre', DRV = false, nth = 0; const A = BU.app, { DEG, wrap, yawTo, dist, clamp } = BU, BAD = SKILL === 'clumsy', HAND = BAD ? { react: 420, gap: 300, tap: 130, flick: 170, off: 18, err: 19 } : { react: 250, gap: 170, tap: 80, flick: 120, off: 10, err: 10 }; let miss = 0;
    /* 사람다운 실수. slip 겨누기를 깜빡함 · fix 엉뚱한 이름이 뜬 것을 알아채고 고침 · think 고르는 시간(ms) */
    const HU = !HUM ? null : BAD ? { slip: 0.25, fix: 0.5, think: 350 } : { slip: 0.1, fix: 0.8, think: 180 };
    /* 상대도 본 것만 안다: 3초 안에 본 상대는 마지막으로 본 자리에, 보지 않은 상대는 없는 것으로 치고 판단한다 */
    const know = f => { const W = A.W, K = W.oppList.map(q => [q, q.x, q.z]); if (HU) for (const q of W.oppList) if (W.t - q.seen > MEM) q.x = 300; else { q.x = q.sx; q.z = q.sz; } try { return f(); } finally { for (const [q, x, z] of K) { q.x = x; q.z = z; } } };
    let sd = SEED; const rnd = () => (sd = sd * 48271 % 2147483647) / 2147483647, gs = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2832 * rnd()), sl = v => BAD ? gs() * v : 0, T = () => performance.now(), out = []; let touches = 0, pushes = 0, lookAt = 0, lookD = 1, ran = 0, ranT = 0; const slipV = [0, 0];
    const mid = s => { const q = document.querySelector(s).getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; }, key = (f, a) => mid(a === 'long' ? '#hands [data-act=long]' : `#hands [data-foot=${f}][data-act=${a}]`), ok = (x, y, f, a) => { let b = null, d = 1e9; for (const k of document.querySelectorAll('#hands .keys button')) { const r = k.getBoundingClientRect(), e = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)); if (e < Math.min(d, r.width * 0.35)) { b = k; d = e; } } if (!(b && b.dataset.act === a && (a === 'long' || b.dataset.foot === f))) { miss++; if (a === 'view') slipV[0]++; } if (a === 'view') slipV[1]++; };       // 엉뚱한 단추를 눌렀나
    for (let i = 0; i < SEED * 7 % 9973; i++) Math.random();       // 장면이 씨앗마다 달라야 한다(화면 검사는 Math.random 도 고정한다)
    document.getElementById('go').click();
    for (let n = 0; n < N; n++) {
      if (A.state === 'review') document.getElementById('next').click(); if (A.state === 'summary') document.getElementById('newSet').click();
      /* 엄지 하나: 할 일 줄, 다음에 손이 비는 때, 지금 원을 밀고 있나 */
      const H = {}; for (const s of ['L', 'R']) { const [cx, cy] = s === 'R' ? key('R', 'short') : mid('.ring'); H[s] = { s, id: s === 'L' ? 1 : 2, cx, cy, R: document.querySelector('.ring').offsetWidth / 2, q: [], free: 0, on: false, lx: cx, ly: cy }; }
      const up = h => { if (h.on) { __pt('pointerup', h.id, h.x, h.y); h.on = false; } }, at = (h, ms, f) => { h.q.push([ms, f]); };
      const drag = (ang, m) => { ang += sl(0.22); const h = H.L; if (h.q.length || T() < h.free) return; h.lx = h.cx; h.ly = h.cy; if (!h.on) { __pt('pointerdown', h.id, h.cx, h.cy); h.on = true; h.x = h.cx; h.y = h.cy; } h.x = h.cx + Math.sin(ang) * m * h.R; h.y = h.cy - Math.cos(ang) * m * h.R; __pt('pointermove', h.id, h.x, h.y); };
      const idle = () => { up(H.L); up(H.R); };
      const act = (h, delay, ms, down, move, end, x, y, wd) => { up(h); touches++; const go = HAND.gap * (0.5 + 0.5 * Math.log2(Math.hypot(x - h.lx, y - h.ly) / wd + 1)); h.lx = x; h.ly = y; const t0 = Math.max(T() + delay, h.free + go); at(h, t0, down); if (move) for (let k = 1; k <= 4; k++) at(h, t0 + ms * k / 5, () => move(k / 4)); at(h, t0 + ms, end); h.free = t0 + ms; return t0 + ms; };
      const flick = (d, delay) => { const h = H.L; return act(h, delay, HAND.flick, () => __pt('pointerdown', h.id, h.cx, h.cy), k => __pt('pointermove', h.id, h.cx + d * 80 * k, h.cy + 6 * k), () => __pt('pointerup', h.id, h.cx + d * 80, h.cy + 6), h.cx, h.cy, h.R * 2); };
      /* 오른손으로 보기: 단추를 톡, 또는 빈 곳을 쓸기 */
      const look = (d, delay, moving = H.L.on) => { if (!EYE || EYE === 'L' || EYE === 'M' && !moving) return flick(d, delay); const h = H.R, id = h.id + 4; let [x, y] = key(d < 0 ? 'L' : 'R', 'view'); if (EYE === 'R') { x = key('L', 'view')[0] + 50; y -= 90; return act(h, delay, HAND.flick, () => __pt('pointerdown', id, x, y), k => __pt('pointermove', id, x + d * 80 * k, y + 6 * k), () => __pt('pointerup', id, x + d * 80, y + 6), x, y, 200); }
        x += gs() * HAND.err; y += gs() * HAND.err; return act(h, delay, HAND.tap, () => { ok(x, y, d < 0 ? 'L' : 'R', 'view'); __pt('pointerdown', id, x, y); }, null, () => __pt('pointerup', id, x, y), x, y, 90); };
      const press = (f, a, delay, ms, done) => { const h = H.R; let [x, y] = key(f, a); x += gs() * HAND.err; y += gs() * HAND.err; return act(h, delay, ms, () => { ok(x, y, f, a); __pt('pointerdown', h.id + 4, x, y); }, null, () => { __pt('pointerup', h.id + 4, x + sl(5), y + sl(7)); if (done) done(); }, x, y, 90); };
      /* 몸을 k 번(45도) 더: 받을 발 쪽이면 [터치]를 한 번 더, 공을 받은 뒤에는 그 자리의 [돌기] */
      const more = (k, want) => { const s = Math.sign(k), f = s > 0 ? 'R' : 'L', own = A.W.ball.owner === A.W.user.i; for (let i = 0; i < Math.abs(k); i++) if (own || f === want) press(f, 'trap', 0, HAND.tap); };
      const pick = (at0, yaw, foot, own, want) => { const W = A.W, sk = A.team.players[0]; let best = null;
        for (const O of know(() => BU.optionsNow(W, at0, true)).slice(0, 12)) { const m = W.P[O.rec]; if (HU && W.t - m.seen > MEM) continue; const turn = wrap(yawTo(at0, m) - yaw), K = Math.round(turn / (45 * DEG)); const can = own || want && (K > 0) === (want === 'R'); for (const k of K && can && !ONE ? [0, K] : [0]) { let left = turn - k * 45 * DEG; if (ONE) { const s0 = wrap(yawTo(at0, W.ball) - yaw), e0 = wrap(turn - s0); left = wrap(e0 - clamp(e0, -80 * DEG, 80 * DEG)); } if (Math.abs(left) > 140 * DEG) continue; for (const f of ['L', 'R']) { const kd = O.kind; if (f === 'L' && kd === 'long') continue; if (O.D > BU.Skill.reach(sk, f, kd) * 1.05) continue; const pl = BU.kickPlan(f, kd, left, { ballFoot: foot, pressDist: 6, oneTouch: ONE }), c = BU.Skill.chance(sk, f, kd, O.D, pl.sigma / BU.FOOT[f][kd].sigma), s = O.score - (1 - c) * (ONE ? 0.5 : 0.2) - Math.abs(k) * 0.03; if (!best || s > best.s) best = { s, m, f, kd, k, D: O.D, c, left }; } } }
        return best; };
      /* 누른 뒤: 원으로 가리키고, 이름을 읽고, 맞으면 뗀다. 다른 동료면 고친다. 뗐으면 true */
      /* 왼손 엄지로 줄 동료를 가리킨다(원은 눈앞 화면이 기준) */
      const point = (o, look) => { const h = H.L; if (h.q.length || T() < h.free) return false; const a = wrap(yawTo(A.W.user, o.m) - look) + gs() * HAND.off * DEG; if (!h.on) { __pt('pointerdown', h.id, h.cx, h.cy); h.on = true; } h.x = h.cx + Math.sin(a) * 0.9 * h.R; h.y = h.cy - Math.cos(a) * 0.9 * h.R; __pt('pointermove', h.id, h.x, h.y); pushes++; return true; };
      const drive = (o, t, rec) => { const id = H.R.id + 4, hit = A.aim.target === o.m.i; if (t < o.next) return false; if (HU && !o.chk) { o.chk = true; if (rec.slip) { if (!hit && rec.fix) { o.n = 0; o.aimed = false; o.next = t + HAND.react; return false; } rec.bf = o.f + ',' + o.kd; __pt('pointerup', id, o.x, o.y); if (!DRV) up(H.L); return true; } }
        if (o.n && (hit || o.n > 3)) { rec.bf = o.f + ',' + o.kd; __pt('pointerup', id, o.x, o.y); up(H.L); return true; } if (!o.n && o.aimed) { o.n = 1; o.next = Math.max(t, o.dn + HAND.react); return false; } if (point(o, A.hold ? A.hold.look : A.eye.look)) { o.n++; o.next = t + HAND.react; } return false; };
      let kicked = null; const start = (o, t) => { const h = H.R; let [x, y] = key(o.f, o.kd === 'long' ? 'long' : 'short'); h.lx = x; h.ly = y; x += gs() * HAND.err; y += gs() * HAND.err; ok(x, y, o.f, o.kd === 'long' ? 'long' : 'short'); Object.assign(rec, { mi: o.m.i, k: Math.abs(o.k), pt: t }); { const W = A.W, Q = BU.optionsNow(W, W.pass && W.pass.meet || W.user, true), b = Q[0], kb = Q.find(x => W.t - W.P[x.rec].seen < 3); rec.gap = b && kb ? +(b.score - kb.score).toFixed(3) : null; rec.bu = b && W.t - W.P[b.rec].seen > 3 ? 1 : 0; } up(h); touches++; __pt('pointerdown', h.id + 4, x, y); Object.assign(o, { x, y, dn: t, sent: true, n: 0, next: t + 60 }); };
      const log = []; let pre = null, stage = 0, rec = null, tgt = null, guard = 0, df = null, mvAt = 0;
      while (A.state === 'play' && guard++ < 9000) {
        const W = A.W, u = W.user, t = T(), has = W.ball.owner === u.i, inc = W.pass && W.pass.to === u.i && W.ball.owner < 0;
        { const v = W.inv[W.inv.length - 1]; if (v && v.kick && v !== kicked) { kicked = v; if (rec && rec.mi != null) { rec.sent = true; rec.hit = v.kick.target === rec.mi; rec.one = !!v.kick.one; rec.v = v; } } }
        if (W.phase === 'def') {
          if (!df) { H.L.q = []; H.R.q = []; idle(); df = { at: t + HAND.react + 60, H: [], press: 0 }; }
          df.H.push([t, W.ball.x, W.ball.z, W.ball.vx, W.ball.vz]); while (df.H.length > 1 && df.H[1][0] <= t - 200) df.H.shift(); const [, bx, bz, vx, vz] = df.H[0];
          if (t > df.at) { df.at = t + 120; const g = Math.hypot(-52.5 - bx, bz), ux = (-52.5 - bx) / g, uz = -bz / g, vb = Math.hypot(vx, vz), mine = W.def.role === 'press', S = !mine && W.def.spot, m = vb > 3 ? 2.1 : 1.3, px = S ? S.x : bx + ux * m + vx * 0.3, pz = S ? S.z : bz + uz * m + vz * 0.3, ex = (px - u.x) * 2.2 + vx * 0.85, ez = (pz - u.z) * 2.2 + vz * 0.85, v = Math.hypot(ex, ez); if (v < 0.8) idle(); else drag(wrap(Math.atan2(ez, ex) - A.eye.look), Math.hypot(px - u.x, pz - u.z) > 2.6 && v > 4 ? 1 : clamp(0.55 + v / 14, 0.55, 0.9)); }
          const G = document.querySelector(`#hands [data-act=trap].good`); if (G && !df.press) { df.press = t + 200; df.foot = G.dataset.foot; } if (df.press && t > df.press) { if (G) press(df.foot, 'trap', 0, 60); df.press = t + 500; if (!G) df.press = 0; }
        } else if (W.phase === 'live') {
          if (!has && !inc && stage === 0) { const s = A.spot; if (s && t > mvAt) { mvAt = t + 150; drag(wrap(yawTo(u, s) - A.eye.look), 0.85); } else if (!s) idle(); if (EYE && SCAN && t > lookAt && H.L.on) { lookAt = t + 1700; lookD = -lookD; look(lookD, 0); } if (s || H.L.on) { ranT++; ran += Math.hypot(u.vx, u.vz); } }
          if (inc && stage === 0) {
            stage = 1; idle(); if (WAY === 'mix') { const P = know(() => BU.pressInfo(W, u)), k = P.d < 9 ? 'one' : P.d < 15 ? 'pre' : 'drv'; ONE = k === 'one'; PRE = k === 'pre'; DRV = k === 'drv'; MV = false; } nth++; const src = wrap(yawTo(u, W.ball)), t0 = t, far = src < 0 ? 1 : -1; rec = { t0, way: ONE ? 'one' : DRV ? 'drv' : MV ? 'mv' : 'pre', slip: HU && rnd() < HU.slip, fix: HU && rnd() < HU.fix }; log.push(rec); if (SCAN) look(far, HAND.react);
            
            const f = src < 0 ? 'R' : 'L'; rec.want = f; if (ONE) { const b = pick(W.pass.meet || u, u.yaw, null); if (b) { pre = b; rec.pre = 1; pre.ready = Math.max(H.L.free, H.R.free, t + HAND.react) + 60 + (HU ? HU.think : 0); } } else press(f, 'trap', HAND.react, HAND.tap, () => { rec.foot = T() - t0; rec.ft = T(); });
          }
          if ((PRE || MV) && inc && stage && stage < 3 && rec.ft && !pre && t > rec.ft + HAND.react * 0.6 + (HU ? HU.think : 0)) {
            const at0 = W.pass.meet || u, best = pick(at0, A.hip != null ? A.hip : u.yaw, rec.want, false, rec.want);
            if (best) { pre = best; pre.rec = rec; rec.pre = 1; more(best.k, rec.want); { const h = H.R, [kx, ky] = key(best.f, best.kd === 'long' ? 'long' : 'short'); pre.ready = Math.max(h.free, best.k ? Math.max(H.L.free, H.R.free) : t) + HAND.gap * (0.5 + 0.5 * Math.log2(Math.hypot(kx - h.lx, ky - h.ly) / 90 + 1)); } }
          }
          for (const o of [pre, stage === 4 && has ? tgt : null]) if (o && !o.sent && !o.aimed && !(rec && rec.slip) && t > o.ready - 260 && (inc || has)) { if (point(o, A.eye.look)) o.aimed = true; }
          if (HU && pre && pre.done && inc && !rec.chg && dist(W.ball, u) < 6.5) { rec.chg = 1; const q = know(() => BU.optionsNow(W, W.pass.meet || u, true)), mine = q.find(o => o.rec === pre.m.i); if (!mine || mine.p < 0.45) { const nw = pick(W.pass.meet || u, A.hip != null ? A.hip : u.yaw, ONE ? null : rec.want, false, ONE ? null : rec.want); if (nw && nw.m !== pre.m) { rec.chg = 2; rec.mi = nw.m.i; pre = nw; rec.slip = false; pre.ready = t + HAND.react + HU.think; } } }
          if (STICK && inc && stage === 1 && !(pre && (pre.aimed || pre.sent && !rec.slip))) drag(wrap(yawTo(u, W.ball) - A.eye.look), 0.7);
          if (pre && !pre.sent && (inc || has) && t > pre.ready) { start(pre, t); }
          if (pre && pre.sent && !pre.done && drive(pre, t, rec)) { pre.done = t; rec.early = !has; }
          if (inc && stage === 1 && !rec.scan && W.scans.some(s => s.t > W.t - 0.3)) rec.scan = t - rec.t0;
          if (inc && stage === 1 && dist(W.ball, u) < 3.4) { const pi = know(() => BU.pressInfo(W, u)); stage = 2; if (pi.d < 9) { const away = wrap(pi.ang + Math.PI), fw = Math.abs(away) > 110 * DEG ? Math.sign(away) * 90 * DEG : away; touches++; rec.push = fw; } }
          if ((stage === 2 && inc || MV && stage === 5 && has && t < rec.recv + 500) && rec.push != null && (!pre || MV && pre.done)) drag(wrap(rec.push - A.eye.look), 0.95);
          if (has && stage && stage < 3 && pre) { stage = 5; rec.recv = t; rec.fly = t - rec.t0; rec.r = W.inv[W.inv.length - 1].rec; }
          if (has && stage && stage < 3) { stage = 3; idle(); rec.recv = t; rec.fly = t - rec.t0; rec.r = W.inv[W.inv.length - 1].rec; H.L.q = []; H.R.q = []; H.L.free = H.R.free = t + HAND.react + HAND.gap * 0.6; }
          if (has && stage === 3 && DRV && EYE && SCAN && !rec.look && t > rec.recv + 200) { rec.look = 1; look(u.z > 0 ? -1 : 1, 0, true); }
          if (has && stage === 3 && DRV && t < rec.recv + 1100) drag(wrap(0 - A.eye.look), 0.9);
          if (has && stage === 3 && (!DRV || t > rec.recv + 1100) && t > H.L.free && W.ctrl && W.ctrl.state === 'feet') {
            /* 줄 동료와 발을 정하고, 몸을 그쪽으로 돌린 뒤 누르고 밀고 뗀다 */
            const best = pick(W.ball, u.yaw, W.ctrl.foot, true);
            if (best) { stage = 4; tgt = best; rec.dec = t; rec.bf = best.f + ',' + best.kd; rec.c = best.c; more(best.k); { const h = H.R, [kx, ky] = key(best.f, best.kd === 'long' ? 'long' : 'short'); h.free = Math.max(H.L.free, H.R.free, t); tgt.ready = h.free + HAND.gap * (0.5 + 0.5 * Math.log2(Math.hypot(kx - h.lx, ky - h.ly) / 90 + 1)); } }
          }
          if (stage === 4 && has && tgt && !tgt.sent && t > tgt.ready) start(tgt, t);
          if (stage === 4 && tgt && tgt.sent && has && drive(tgt, t, rec)) { rec.kick = t - rec.recv; stage = 5; }
          if (stage >= 3 && !has && rec && rec.recv && !rec.out) { rec.out = t - rec.recv; if (W.pass && W.pass.byUser) rec.kick = rec.kick || rec.out; }
          if (pre && !has && !inc) { if (pre.sent && !pre.done) __pt('pointerup', H.R.id + 4, pre.x, pre.y); pre = null; }
          if (stage >= 3 && !has) { if (stage === 4 && tgt.sent) __pt('pointerup', H.R.id + 4, tgt.x, tgt.y); stage = 0; H.L.q = []; H.R.q = []; tgt = null; }
          if (stage > 0 && stage < 3 && !inc && !has) stage = 0;
        }
        for (const h of [H.L, H.R]) { const due = h.q.filter(e => e[0] <= T()); h.q = h.q.filter(e => e[0] > T()); due.forEach(e => e[1]()); }
        __tick();
      }
      for (const m of log) { const v = m.r && A.W.inv.find(q => q.rec === m.r); m.rk = v && v.res && v.res.kind; m.res = m.v && m.v.res && m.v.res.kind; delete m.v; } idle(); if (A.state === 'review') out.push({ log, kind: A.rev.kind, sc: A.rev.scores, def: A.rev.def && { kind: A.rev.def.kind, me: A.W.def.out.me }, res: A.W.inv.map(v => v.res && v.res.kind) });
    }
    return { out, touches, pushes, miss, run: ranT ? ran / ranT : 0, slipV };
  }, [N, SKILL, WAY, SEED, HUM, MEM, SCAN, STICK, EYE]);
  const OPT = `${HUM ? '사람다운 실수' : '실수 없음'}${SCAN ? '' : ' · 어깨 너머를 안 봄'}${STICK ? ' · 공 쪽으로 계속 밂' : ''}${EYE ? ' · 움직이며 보기 ' + EYE : ''}`, L = r.out.flatMap(x => x.log).filter(m => m.recv), q = (a, k) => { a = a.filter(v => v > 0).sort((x, y) => x - y); return a.length ? (a[Math.floor((a.length - 1) * k)] / 1000).toFixed(2) + '초' : '-'; }, pc = (a, n) => n ? (a / n * 100).toFixed(0) + '%' : '-', K = L.filter(m => m.kick), V = r.out.map(x => x.def).filter(Boolean), G = r.out.flatMap(x => x.log), P = G.filter(m => m.sent), w = a => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
  console.log(`양손 조작 · ${{ mix: '상황에 맞춰', pre: '공이 오는 동안 미리 누르기', open: '받은 뒤에 누르기', one: '논스톱', mv: '움직이면서 누르기' }[WAY]} · ${SKILL === 'clumsy' ? '서툰 손' : '익숙한 손'}(${OPT}) · 선수 ${WHO} · 배속 ${SPEED} · 압박 ${PRESS} · 시퀀스 ${r.out.length} · 받기 ${L.length} · 받기 한 번에 손짓 ${(r.touches / Math.max(1, L.length)).toFixed(1)}번`);
  console.log(`  공이 오는 시간 ${q(L.map(m => m.fly), 0.5)} · 받기 전에: 확인 ${pc(L.filter(m => m.scan).length, L.length)} · 몸 열기 ${pc(L.filter(m => w(m.r.yaw) < 1.4).length, L.length)} · 고른 발로 받기 ${pc(L.filter(m => m.r.foot === m.want && !m.r.auto).length, L.length)}`);
  console.log(`  받고 공이 떠나기까지 ${q(L.map(m => m.out), 0.5)} · 받고 손을 떼기까지 ${q(K.map(m => m.kick), 0.5)} · 미리 누른 비율 ${pc(L.filter(m => m.pre).length, L.length)} · 찬 비율 ${pc(K.length, L.length)} · 버튼 ${JSON.stringify(L.reduce((a, m) => (m.bf && (a[m.bf] = (a[m.bf] || 0) + 1), a), {}))}`);
  console.log(`  패스 ${P.length}번: 뜻한 동료에게 ${pc(P.filter(m => m.hit).length, P.length)} · 그중 논스톱 ${P.filter(m => m.one).length}번(뜻한 동료 ${pc(P.filter(m => m.one && m.hit).length, P.filter(m => m.one).length)}) · 한 번에 가리킨 횟수 ${(r.pushes / Math.max(1, P.length)).toFixed(2)} · 더 돈 횟수 ${(P.reduce((v, m) => v + (m.k || 0), 0) / Math.max(1, P.length)).toFixed(2)}`);
  console.log(`  성공 ${r.out.filter(x => x.kind === 'success').length}/${r.out.length} · 내 패스 연결 ${pc(r.out.flatMap(x => x.res).filter(x => x === 'ok').length, r.out.flatMap(x => x.res).filter(Boolean).length)} · 항목 ${JSON.stringify(['scan', 'body', 'touch', 'foot', 'choice', 'exec', 'def'].reduce((a, k) => { const v = r.out.map(x => x.sc[k]).filter(x => x != null); a[k] = Math.round(v.reduce((x, y) => x + y, 0) / Math.max(1, v.length)); return a; }, {}))} · 뺏긴 뒤 ${V.length}번 슛·위험 ${pc(V.filter(v => ['shot', 'danger'].includes(v.kind)).length, V.length)} · 오류 ${errs.length} ${errs[0] || ''}`);
  if (EYE) console.log(`  공 없이 움직인 속도 ${r.run.toFixed(2)}m/s · [보기]를 누르다 빗나감 ${r.slipV[0]}/${r.slipV[1]}`);
  const md = a => { a = a.filter(v => v != null).sort((x, y) => x - y); return a.length ? (a[a.length >> 1] / 1000).toFixed(2) : '-'; };
  for (const [n, g] of [['미리 누름', L.filter(m => m.pre)], ['못 누름', L.filter(m => !m.pre)]]) console.log(`  ${n} ${g.length}: 받을 발을 누른 때 ${md(g.map(m => m.foot))} · 공이 온 때 ${md(g.map(m => m.fly))} · 받기 전에 손을 뗌 ${g.filter(m => m.early).length} · 받고 떠나기까지 ${md(g.map(m => m.out))} · 터치 길어짐 ${g.filter(m => m.r && m.r.heavy).length} · 몸 각도 ${g.slice(0, 12).map(m => Math.round(m.r.yaw * 57.3)).join(' ')}`);
  await close(); process.exitCode = errs.length ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
