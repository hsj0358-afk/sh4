/* 두 엄지 점검: 실제 화면(main.js·touch.js)에 손가락 이벤트를 넣어, 받기 전후의 짧은 시간 안에
 * 확인 → 몸 열기 → 발 고르기 → 첫 터치 → 겨냥 → 강도 → 패스가 다 되는지 잰다.
 *   node buildup/tests/thumbs.js [배속 0.6] [시퀀스 수 24] [압박 2] [수비 1] [조작 easy|full] [손 good|clumsy]     (수비가 0 이면 뺏긴 뒤 손을 놓는다)
 * 공을 뺏기면: 빈 곳을 톡 눌러 공을 보고, 왼손으로 공과 골문 사이로 간 뒤, 버튼 테두리가 켜지면 그 발을 뻗는다.
 * 시간은 가상 시계로 흐르고 그리기는 생략한다. 가상 엄지는 동작마다 반응·이동 시간을 쓴다(아래 HAND). 사람을 잰 값이 아니다. */
'use strict';
const open = require('./screen.js'), SPEED = +process.argv[2] || 0.6, N = +process.argv[3] || 24, PRESS = +(process.argv[4] || 2), DEF = process.argv[5] !== '0', CTL = process.argv[6] || 'easy', SKILL = process.argv[7] || 'good';

(async () => {
  const { page: p, errs, close } = await open({ cfg: { speed: SPEED, press: PRESS, len: 8, ctl: CTL, drill: true } });
  const r0 = await p.evaluate(([N, DEF, CTL, SKILL]) => {
    const A = BU.app, { DEG, wrap, yawTo, dist, clamp } = BU, EASY = CTL === 'easy', BAD = SKILL === 'clumsy',
      /* 서툰 손(가정): 반응과 이동이 느리고, 스틱을 미는 세기·방향이 흔들리고, 버튼을 누르는 동안 엄지가 밀린다 */
      HAND = BAD ? { react: 420, gap: 300, tap: 130, flick: 160, press: 180, move: 400 } : { react: 250, gap: 170, tap: 80, flick: 120, press: 110, move: 260 };
    let sd = 4242; const rnd = () => (sd = sd * 48271 % 2147483647) / 2147483647, gs = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2832 * rnd()), sl = v => BAD ? gs() * v : 0; let touches = 0;
    const mid = s => { const q = document.querySelector(s).getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; };
    const btn = (f, k) => mid(`#acts [data-foot=${f}][data-kind=${k}]`), T = () => performance.now(), out = [];
    document.getElementById('go').click();
    for (let n = 0; n < N; n++) {
      if (A.state === 'review') document.getElementById('next').click(); if (A.state === 'summary') document.getElementById('newSet').click();
      let R = [], L = null, freeR = 0, freeL = 0, st = null, stage = 0, rec = null, tgt = null, guard = 0, df = null;
      const log = []; const zone = document.getElementById('zone').getBoundingClientRect(), sx = zone.left + 90, sy = zone.bottom - 110, rad = document.getElementById('stick').offsetWidth / 2;
      const later = (ms, f) => R.push([T() + ms, f]);
      const stickTo = (ang, m) => { ang += sl(0.26); m = clamp(m + sl(0.17), 0.05, 1); if (!st) { __pt('pointerdown', 1, sx, sy); st = 1; } __pt('pointermove', 1, sx + Math.sin(ang) * m * rad, sy - Math.cos(ang) * m * rad); }, stickUp = () => { if (st) { __pt('pointerup', 1, sx, sy); st = null; } };
      while (A.state === 'play' && guard++ < 9000) {
        const W = A.W, u = W.user, t = T(), has = W.ball.owner === u.i, inc = W.pass && W.pass.to === u.i && W.ball.owner < 0;
        if (W.phase === 'def' && !df) { R = []; stickUp(); df = { t, seen: t + HAND.react, at: t + HAND.react + 60, press: 0, H: [] }; stage = 9; if (DEF) { later(HAND.react, () => __pt('pointerdown', 2, 500, 96)); later(HAND.react + HAND.tap, () => __pt('pointerup', 2, 500, 96)); } }
        if (W.phase === 'def' && DEF) {
          /* 사람처럼 0.2초(실제 시간) 늦은 공을 보고, 0.12초마다 엄지를 고쳐 놓는다 */
          df.H.push([t, W.ball.x, W.ball.z, W.ball.vx, W.ball.vz]); while (df.H.length > 1 && df.H[1][0] <= t - 200) df.H.shift(); const [, bx, bz, vx, vz] = df.H[0];
          if (t > df.at) {
            df.at = t + 120; const g = Math.hypot(-52.5 - bx, bz), ux = (-52.5 - bx) / g, uz = -bz / g, vb = Math.hypot(vx, vz), mine = W.def.role === 'press', m = mine ? (vb > 3 ? 2.1 : 1.3) : clamp(g * 0.4, 5, 11);
            const S = !mine && W.def.spot, px = S ? S.x : bx + ux * m + vx * 0.3, pz = S ? S.z : bz + uz * m + vz * 0.3, ex = (px - u.x) * 2.2 + vx * 0.85, ez = (pz - u.z) * 2.2 + vz * 0.85, v = Math.hypot(ex, ez), far = Math.hypot(px - u.x, pz - u.z);       // 동료가 막을 때는 화면의 안내 고리로 간다
            if (v < 0.8) stickUp(); else stickTo(wrap(Math.atan2(ez, ex) - A.eye.look), far > 2.6 && v > 4 ? 1 : clamp(0.55 + v / 14, 0.55, 0.9));
          }
          if (t > (df.look || df.seen + 900) && !R.length) { df.look = t + 900; later(0, () => __pt('pointerdown', 2, 500, 96)); later(HAND.tap, () => __pt('pointerup', 2, 500, 96)); }
          const G = [...document.querySelectorAll('#acts .good')][0]; if (G && !df.press) { df.press = t + 200; df.foot = G.dataset.foot; } if (df.press && t > df.press) { if (G) { const q = G.getBoundingClientRect(); __pt('pointerdown', 3, q.left + 40, q.top + 40); __pt('pointerup', 3, q.left + 40, q.top + 40); } df.press = 0; }
        }
        if (W.phase === 'live') {
          if (inc && stage === 0) {
            /* 공이 나에게 출발했다: 왼손은 몸을 열고, 오른손은 확인 → 발 고르기 */
            stage = 1; const src = wrap(yawTo(u, W.ball)), t0 = t, side = src < 0 ? 1 : -1, m = { t0, scan: 0, body: 0, foot: 0 }; log.push(m); rec = m; const [vx, vy] = [560, 330];
            if (!EASY) { touches++; later(HAND.react, () => { stickTo(wrap(clamp(src * 0.45, -70 * DEG, 70 * DEG) - A.eye.look), 0.4); }); }
            const fl = HAND.flick + Math.max(-60, sl(35)); touches++; later(HAND.react, () => __pt('pointerdown', 2, vx, vy)); for (let k = 1; k <= 4; k++) later(HAND.react + fl * k / 5, () => __pt('pointermove', 2, vx + side * 22 * k, vy + 4 * k)); later(HAND.react + fl, () => { __pt('pointerup', 2, vx + side * 90, vy + 18); });
            const f = src < 0 ? 'R' : 'L', a = HAND.react + HAND.flick + HAND.gap; const hold = HAND.tap + Math.abs(sl(60)), [bx, by] = btn(f, 'short'), qx = bx + sl(9), qy = by + sl(16); touches++; later(a, () => __pt('pointerdown', 2, bx, by)); later(a + hold * 0.7, () => __pt('pointermove', 2, qx, qy)); later(a + hold, () => { __pt('pointerup', 2, qx, qy); m.foot = T() - t0; m.want = f; });
          }
          if (rec && !rec.scan && W.scans.some(s => s.t > W.t - 0.3) && stage === 1) rec.scan = t - rec.t0;
          if (rec && !rec.body && stage === 1 && Math.abs(wrap(u.yaw)) < 78 * DEG) rec.body = t - rec.t0;
          if (inc && stage === 1 && dist(W.ball, u) < 3.2) { const pi = BU.pressInfo(W, u); stage = 2; if (pi.d < 9) { const away = wrap(pi.ang + Math.PI), fw = Math.abs(away) > 110 * DEG ? Math.sign(away) * 90 * DEG : away; touches++; stickTo(wrap(fw - A.eye.look), 0.95); } }
          if (has && (stage === 1 || stage === 2)) { stage = 3; rec.recv = t; rec.fly = t - rec.t0; const v = W.inv[W.inv.length - 1]; rec.r = v.rec; tgt = null; later(HAND.react * 0.6, () => stickUp()); freeR = t + HAND.react + HAND.gap; }
          if (has && stage === 3 && t > freeR && W.ctrl && W.ctrl.state === 'feet') {
            /* 고를 동료를 정하고 톡 눌러 보고, 맞는 발 버튼을 눌렀다 뗀다 */
            const O = BU.optionsNow(W, W.ball, true)[0]; if (O) {
              const m = W.P[O.rec], kd = O.kind, phi = wrap(yawTo(W.ball, m) - u.yaw); let bf = ['R', kd], bw = 9;
              for (const [f, k] of kd === 'long' ? [['R', 'long']] : [['R', 'short'], ['L', 'short'], ['R', 'out']]) { if (O.D > BU.FOOT[f][k].range) continue; const w = BU.kickPlan(f, k, phi, { ballFoot: W.ctrl.foot, pressDist: 5 }).wind; if (w < bw) { bw = w; bf = [f, k]; } }
              const s = __V.project(m.x, 1.1, m.z); stage = 4; rec.on = s.in; rec.dec = t; let d = 0;
              if (s.in && s.x > 0.02 && s.x < 0.98) { __pt('pointerdown', 2, clamp(s.x * innerWidth, 5, innerWidth - 5), s.y * innerHeight); later(HAND.tap, () => __pt('pointerup', 2, clamp(s.x * innerWidth, 5, innerWidth - 5), s.y * innerHeight)); d = HAND.tap + HAND.gap; touches++; }
              else if (EASY) { /* 화면 밖이면 보면서 끌어 그쪽을 본다 */ touches++; __pt('pointerdown', 2, 450, 300); rec.drag = { m, x: 450, bf, firm: O.p < 0.8 && kd !== 'long' }; }
              touches++; const [bx, by] = btn(...bf), firm = O.p < 0.8 && kd !== 'long'; rec.firm = firm; rec.bf = bf.join();
              if (!rec.drag) later(d, () => { __pt('pointerdown', 2, bx, by); tgt = m; if (firm) { __pt('pointermove', 2, bx, by - 24); __pt('pointermove', 2, bx, by - 44); } rec.x = bx + sl(9); rec.y = (firm ? by - 44 : by) + sl(16); __pt('pointermove', 2, rec.x, rec.y); rec.dn = T(); });
            }
          }
          if (stage === 4 && rec.drag && has) {
            const g = rec.drag, er = wrap(yawTo(u, g.m) - A.eye.yaw);
            if (Math.abs(er) > 9 * DEG) { g.x += clamp(er * 60, -11, 11); __pt('pointermove', 2, g.x, 300); }
            else { __pt('pointerup', 2, g.x, 300); rec.drag = null; const [bx, by] = btn(...g.bf); later(HAND.gap, () => { __pt('pointerdown', 2, bx, by); tgt = g.m; rec.x = bx + sl(9); rec.y = (g.firm ? by - 44 : by) + sl(16); __pt('pointermove', 2, rec.x, rec.y); rec.dn = T(); }); }
          }
          if (stage === 4 && tgt && has) {
            /* 누른 채 끌어 겨냥을 맞추고, 겨냥점에 들어오면 뗀다 */
            const er = wrap(yawTo(u, tgt) - A.eye.yaw);
            if ((A.aim.target === tgt.i || EASY && T() - rec.dn > 350) && T() - rec.dn > HAND.press) { __pt('pointerup', 2, rec.x, rec.y); rec.kick = T() - rec.recv; rec.hit = A.aim.target === tgt.i; stage = 5; }
            else if (!EASY && Math.abs(er) > 3 * DEG) { rec.x += clamp(er * 60, -9, 9); __pt('pointermove', 2, rec.x, rec.y); }
          }
          if (stage >= 4 && !has) { if (stage === 4) __pt('pointerup', 2, rec.x || 600, rec.y || 330); stage = 0; stickUp(); R = []; }
          if (stage > 0 && stage < 3 && !inc && !has) { stage = 0; stickUp(); }
        }
        const due = R.filter(e => e[0] <= T()); R = R.filter(e => e[0] > T()); due.forEach(e => e[1]());
        __tick();
      }
      stickUp(); if (A.state === 'review') out.push({ log, kind: A.rev.kind, sc: A.rev.scores, def: A.rev.def && { kind: A.rev.def.kind, score: A.rev.def.score, mine: A.rev.def.mine, react: A.W.def.react, gs: A.W.def.S.filter(s => s.t > 0.8 && s.gs).length / Math.max(1, A.W.def.S.filter(s => s.t > 0.8).length), me: A.W.def.out.me, miss: A.W.def.lunges.filter(l => !l.ok).length, len: A.W.def.out.t - A.W.def.t0 }, res: A.W.inv.map(v => v.res && v.res.kind), kicks: A.W.inv.filter(v => v.kick).map(v => [v.kick.kind, v.kick.firm]) });
    }
    return { out, touches };
  }, [N, DEF, CTL, SKILL]);
  const touches = r0.touches, r = r0.out, L = r.flatMap(x => x.log).filter(m => m.recv), q = (a, k) => { a = a.filter(v => v > 0).sort((x, y) => x - y); return a.length ? (a[Math.floor((a.length - 1) * k)] / 1000).toFixed(2) + '초' : '-'; }, pc = (a, n) => (a / n * 100).toFixed(0) + '%';
  console.log(`${CTL === 'easy' ? '쉬운' : '전체'} 조작 · ${SKILL === 'clumsy' ? '서툰 손' : '익숙한 손'} · 받기 한 번에 손짓 ${(touches / Math.max(1, L.length)).toFixed(1)}번 · 배속 ${SPEED} · 압박 ${PRESS} · 시퀀스 ${r.length} · 받기 ${L.length}`);
  console.log(`  공이 오는 시간 중앙값 ${q(L.map(m => m.fly), 0.5)} (빠른 10% ${q(L.map(m => m.fly), 0.1)})`);
  console.log(`  받기 전에 끝낸 비율: 어깨 너머 확인 ${pc(L.filter(m => m.r.press && m.scan && m.scan < m.fly).length, L.length)} · 몸 열기 ${pc(L.filter(m => Math.abs(BU_wrap(m.r.yaw)) < 1.4).length, L.length)} · 고른 발로 받기 ${pc(L.filter(m => m.r.foot === m.want && !m.r.auto).length, L.length)}`);
  console.log(`  받고 차기까지 중앙값 ${q(L.map(m => m.kick || 0), 0.5)} · 찬 비율 ${pc(L.filter(m => m.kick).length, L.length)} · 고른 동료를 겨눔 ${pc(L.filter(m => m.hit).length, L.filter(m => m.kick).length)} · 강하게 ${L.filter(m => m.firm).length}번 · 버튼 ${JSON.stringify(L.reduce((a, m) => (m.bf && (a[m.bf] = (a[m.bf] || 0) + 1), a), {}))}`);
  console.log(`  성공 ${r.filter(x => x.kind === 'success').length}/${r.length} · 항목 평균 ${JSON.stringify(['scan', 'body', 'touch', 'foot', 'choice', 'exec', 'def'].reduce((a, k) => { const v = r.map(x => x.sc[k]).filter(x => x != null); a[k] = Math.round(v.reduce((x, y) => x + y, 0) / v.length); return a; }, {}))} · 오류 ${errs.length} ${errs[0] || ''}`);
  const V = r.map(x => x.def).filter(Boolean), m = f => V.length ? (V.reduce((a, v) => a + f(v), 0) / V.length) : 0;
  console.log(`  뺏긴 뒤 ${V.length}번 (${DEF ? '두 엄지로 수비' : '손을 놓음'}): 막음 ${pc(V.filter(v => ['won', 'delay', 'block', 'clear'].includes(v.kind)).length, V.length)} · 슛·위험 ${pc(V.filter(v => ['shot', 'danger'].includes(v.kind)).length, V.length)} · 공과 골문 사이 ${(m(v => v.gs) * 100).toFixed(0)}% · 내가 끝냄 ${V.filter(v => v.me).length} · 헛발 ${V.reduce((a, v) => a + v.miss, 0)} · 평균 ${m(v => v.len).toFixed(1)}초(경기 시간) · 점수 ${m(v => v.score).toFixed(0)}`);
  await close();
})().catch(e => { console.error(e); process.exit(1); });
function BU_wrap(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
