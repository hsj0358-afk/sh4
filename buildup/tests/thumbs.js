/* 두 엄지 점검: 실제 화면(main.js·touch.js)에 손가락 이벤트를 넣어, 받기 전후의 짧은 시간 안에
 * 확인 → 몸 열기 → 발 고르기 → 첫 터치 → 겨냥 → 강도 → 패스가 다 되는지 잰다.
 *   node buildup/tests/thumbs.js [배속 0.6] [시퀀스 수 24] [압박 2]
 * 시간은 가상 시계로 흐르고 그리기는 생략한다. 가상 엄지는 동작마다 반응·이동 시간을 쓴다(아래 HAND). 사람을 잰 값이 아니다. */
'use strict';
const open = require('./screen.js'), SPEED = +process.argv[2] || 0.6, N = +process.argv[3] || 24, PRESS = +(process.argv[4] || 2);

(async () => {
  const { page: p, errs, close } = await open({ cfg: { speed: SPEED, press: PRESS, len: 8 } });
  const r = await p.evaluate(N => {
    const A = BU.app, { DEG, wrap, yawTo, dist, clamp } = BU, HAND = { react: 250, gap: 170, tap: 80, flick: 120, press: 110, move: 260 };
    const mid = s => { const q = document.querySelector(s).getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; };
    const btn = (f, k) => mid(`#acts [data-foot=${f}][data-kind=${k}]`), T = () => performance.now(), out = [];
    document.getElementById('go').click();
    for (let n = 0; n < N; n++) {
      if (A.state === 'review') document.getElementById('next').click(); if (A.state === 'summary') document.getElementById('newSet').click();
      let R = [], L = null, freeR = 0, freeL = 0, st = null, stage = 0, rec = null, tgt = null, guard = 0;
      const log = []; const zone = document.getElementById('zone').getBoundingClientRect(), sx = zone.left + 90, sy = zone.bottom - 110, rad = document.getElementById('stick').offsetWidth / 2;
      const later = (ms, f) => R.push([T() + ms, f]);
      const stickTo = (ang, m) => { if (!st) { __pt('pointerdown', 1, sx, sy); st = 1; } __pt('pointermove', 1, sx + Math.sin(ang) * m * rad, sy - Math.cos(ang) * m * rad); }, stickUp = () => { if (st) { __pt('pointerup', 1, sx, sy); st = null; } };
      while (A.state === 'play' && guard++ < 9000) {
        const W = A.W, u = W.user, t = T(), has = W.ball.owner === u.i, inc = W.pass && W.pass.to === u.i && W.ball.owner < 0;
        if (W.phase === 'live') {
          if (inc && stage === 0) {
            /* 공이 나에게 출발했다: 왼손은 몸을 열고, 오른손은 확인 → 발 고르기 */
            stage = 1; const src = wrap(yawTo(u, W.ball)), t0 = t, side = src < 0 ? 1 : -1, m = { t0, scan: 0, body: 0, foot: 0 }; log.push(m); rec = m; const [vx, vy] = [560, 330];
            later(HAND.react, () => { stickTo(wrap(clamp(src * 0.45, -70 * DEG, 70 * DEG) - A.eye.look), 0.4); });
            later(HAND.react, () => __pt('pointerdown', 2, vx, vy)); for (let k = 1; k <= 4; k++) later(HAND.react + HAND.flick * k / 5, () => __pt('pointermove', 2, vx + side * 22 * k, vy + 4 * k)); later(HAND.react + HAND.flick, () => { __pt('pointerup', 2, vx + side * 90, vy + 18); });
            const f = src < 0 ? 'R' : 'L', a = HAND.react + HAND.flick + HAND.gap; later(a, () => __pt('pointerdown', 2, ...btn(f, 'short'))); later(a + HAND.tap, () => { __pt('pointerup', 2, ...btn(f, 'short')); m.foot = T() - t0; m.want = f; });
          }
          if (rec && !rec.scan && W.scans.some(s => s.t > W.t - 0.3) && stage === 1) rec.scan = t - rec.t0;
          if (rec && !rec.body && stage === 1 && Math.abs(wrap(u.yaw)) < 78 * DEG) rec.body = t - rec.t0;
          if (inc && stage === 1 && dist(W.ball, u) < 3.2) { const pi = BU.pressInfo(W, u); stage = 2; if (pi.d < 9) { const away = wrap(pi.ang + Math.PI), fw = Math.abs(away) > 110 * DEG ? Math.sign(away) * 90 * DEG : away; stickTo(wrap(fw - A.eye.look), 0.95); } }
          if (has && (stage === 1 || stage === 2)) { stage = 3; rec.recv = t; rec.fly = t - rec.t0; const v = W.inv[W.inv.length - 1]; rec.r = v.rec; tgt = null; later(HAND.react * 0.6, () => stickUp()); freeR = t + HAND.react + HAND.gap; }
          if (has && stage === 3 && t > freeR && W.ctrl && W.ctrl.state === 'feet') {
            /* 고를 동료를 정하고 톡 눌러 보고, 맞는 발 버튼을 눌렀다 뗀다 */
            const O = BU.optionsNow(W, W.ball, true)[0]; if (O) {
              const m = W.P[O.rec], kd = O.kind, phi = wrap(yawTo(W.ball, m) - u.yaw); let bf = ['R', kd], bw = 9;
              for (const [f, k] of kd === 'long' ? [['R', 'long']] : [['R', 'short'], ['L', 'short'], ['R', 'out']]) { if (O.D > BU.FOOT[f][k].range) continue; const w = BU.kickPlan(f, k, phi, { ballFoot: W.ctrl.foot, pressDist: 5 }).wind; if (w < bw) { bw = w; bf = [f, k]; } }
              const s = __V.project(m.x, 1.1, m.z); stage = 4; rec.on = s.in; rec.dec = t; let d = 0;
              if (s.in && s.x > 0.02 && s.x < 0.98) { __pt('pointerdown', 2, clamp(s.x * innerWidth, 5, innerWidth - 5), s.y * innerHeight); later(HAND.tap, () => __pt('pointerup', 2, clamp(s.x * innerWidth, 5, innerWidth - 5), s.y * innerHeight)); d = HAND.tap + HAND.gap; }
              const [bx, by] = btn(...bf), firm = O.p < 0.8 && kd !== 'long'; rec.firm = firm; rec.bf = bf.join();
              later(d, () => { __pt('pointerdown', 2, bx, by); tgt = m; if (firm) { __pt('pointermove', 2, bx, by - 24); __pt('pointermove', 2, bx, by - 44); } rec.x = bx; rec.y = firm ? by - 44 : by; rec.dn = T(); });
            }
          }
          if (stage === 4 && tgt && has) {
            /* 누른 채 끌어 겨냥을 맞추고, 겨냥점에 들어오면 뗀다 */
            const er = wrap(yawTo(u, tgt) - A.eye.yaw);
            if (A.aim.target === tgt.i && T() - rec.dn > HAND.press) { __pt('pointerup', 2, rec.x, rec.y); rec.kick = T() - rec.recv; stage = 5; }
            else if (Math.abs(er) > 3 * DEG) { rec.x += clamp(er * 60, -9, 9); __pt('pointermove', 2, rec.x, rec.y); }
          }
          if (stage >= 4 && !has) { if (stage === 4) __pt('pointerup', 2, rec.x || 600, rec.y || 330); stage = 0; stickUp(); R = []; }
          if (stage > 0 && stage < 3 && !inc && !has) { stage = 0; stickUp(); }
        }
        const due = R.filter(e => e[0] <= T()); R = R.filter(e => e[0] > T()); due.forEach(e => e[1]());
        __tick();
      }
      stickUp(); if (A.state === 'review') out.push({ log, kind: A.rev.kind, sc: A.rev.scores, res: A.W.inv.map(v => v.res && v.res.kind), kicks: A.W.inv.filter(v => v.kick).map(v => [v.kick.kind, v.kick.firm]) });
    }
    return out;
  }, N);
  const L = r.flatMap(x => x.log).filter(m => m.recv), q = (a, k) => { a = a.filter(v => v > 0).sort((x, y) => x - y); return a.length ? (a[Math.floor((a.length - 1) * k)] / 1000).toFixed(2) + '초' : '-'; }, pc = (a, n) => (a / n * 100).toFixed(0) + '%';
  console.log(`배속 ${SPEED} · 압박 ${PRESS} · 시퀀스 ${r.length} · 받기 ${L.length}`);
  console.log(`  공이 오는 시간 중앙값 ${q(L.map(m => m.fly), 0.5)} (빠른 10% ${q(L.map(m => m.fly), 0.1)})`);
  console.log(`  받기 전에 끝낸 비율: 어깨 너머 확인 ${pc(L.filter(m => m.r.press && m.scan && m.scan < m.fly).length, L.length)} · 몸 열기 ${pc(L.filter(m => Math.abs(BU_wrap(m.r.yaw)) < 1.4).length, L.length)} · 고른 발로 받기 ${pc(L.filter(m => m.r.foot === m.want && !m.r.auto).length, L.length)}`);
  console.log(`  받고 차기까지 중앙값 ${q(L.map(m => m.kick || 0), 0.5)} · 찬 비율 ${pc(L.filter(m => m.kick).length, L.length)} · 강하게 ${L.filter(m => m.firm).length}번 · 버튼 ${JSON.stringify(L.reduce((a, m) => (m.bf && (a[m.bf] = (a[m.bf] || 0) + 1), a), {}))}`);
  console.log(`  성공 ${r.filter(x => x.kind === 'success').length}/${r.length} · 항목 평균 ${JSON.stringify(['scan', 'body', 'touch', 'foot', 'choice', 'exec'].reduce((a, k) => { const v = r.map(x => x.sc[k]).filter(x => x != null); a[k] = Math.round(v.reduce((x, y) => x + y, 0) / v.length); return a; }, {}))} · 오류 ${errs.length} ${errs[0] || ''}`);
  await close();
})().catch(e => { console.error(e); process.exit(1); });
function BU_wrap(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
