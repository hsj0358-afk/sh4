/* 휴대폰 조작 점검: node buildup/tests/touch-check.js
 * 손짓 하나마다 엔진에 무엇이 들어가는지 본다. 기울기는 크롬의 센서 흉내로 넣는다. */
'use strict';
const open = require('./screen.js'); let pass = 0, fail = 0;
const t = (n, ok, info) => { ok ? pass++ : fail++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (info != null ? '  — ' + info : '')); };
const D = 180 / Math.PI;

async function gestures() {
  const { page: p, errs, close } = await open({ cfg: { press: 1, speed: 0.8 } });
  const r = await p.evaluate(() => {
    const A = BU.app, D = 180 / Math.PI, o = {}, mid = s => { const q = document.querySelector(s).getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; };
    const btn = (f, k) => mid(`#acts [data-foot=${f}][data-kind=${k}]`), Z = document.getElementById('zone');
    const start = () => { if (A.state === 'review') document.getElementById('again').click(); else document.getElementById('go').click(); __tick(20); if (A.W.script) A.W.script = { at: 1e9, dead: 1e9 }; };
    const give = foot => { const W = A.W, u = W.user; W.script = null; W.pass = null; W.kick = null; W.ball.owner = u.i; W.ball.x = u.x + 0.5; W.ball.z = u.z; W.ball.vx = W.ball.vz = W.ball.y = W.ball.vy = 0; W.ctrl = { p: u.i, foot: foot || 'R', t0: W.t, settle: 0, state: 'feet', heavy: false }; for (const q of W.oppList) { q.x = 30; q.tk = 0; } };
    start(); const z = Z.getBoundingClientRect(), sx = z.left + 90, sy = z.bottom - 120, u = () => A.W.user, vx = 560, vy = 300;
    /* 왼손 */
    A.eye.look = 0; u().yaw = 0; let x0 = u().x; __pt('pointerdown', 1, sx, sy); __pt('pointermove', 1, sx + 26, sy); __tick(40); o.inner = [u().yaw * D, Math.hypot(u().x - x0, 0)]; __pt('pointerup', 1, sx + 26, sy);
    x0 = u().x; u().yaw = 50 / D; __pt('pointerdown', 1, sx, sy); __pt('pointermove', 1, sx, sy + 20); __tick(1); __pt('pointermove', 1, sx, sy + 70); __tick(50); o.back = [u().yaw * D, u().x - x0]; __pt('pointerup', 1, sx, sy + 70); __tick(20);
    A.eye.look = -1; u().yaw = 0; __pt('pointerdown', 1, sx, sy); __tick(3); __pt('pointerup', 1, sx, sy); __tick(40); o.align = u().yaw * D;
    /* 오른손: 끌기·쓸기·톡 */
    A.eye.look = 0; const p0 = A.eye.pitch; __pt('pointerdown', 2, vx, vy); for (let i = 1; i <= 20; i++) { __pt('pointermove', 2, vx - i * 8, vy + i * 2.4); __tick(1); } __pt('pointerup', 2, vx - 160, vy + 48); o.drag = [A.eye.look * D, (A.eye.pitch - p0) * D];
    A.eye.look = 0; const drag = n => { A.eye.look = 0; __pt('pointerdown', 2, vx, vy); __tick(1); for (let i = 1; i <= 8 * n; i++) { __pt('pointermove', 2, vx - i * 24 / n, vy); if (i % n === 0) __tick(1); } const v = A.eye.look; __tick(20); __pt('pointerup', 2, vx - 192, vy); return v * D; }; o.same = [drag(1)]; __tick(5);
    A.eye.look = 0; u().yaw = 0; __pt('pointerdown', 2, vx, vy); __tick(2); __pt('pointermove', 2, vx + 45, vy + 6); __tick(2); __pt('pointermove', 2, vx + 80, vy + 9); __pt('pointerup', 2, vx + 80, vy + 9); let mx = 0; for (let i = 0; i < 80; i++) { __tick(1); mx = Math.max(mx, BU.wrap(A.eye.yaw) * D); } o.flick = [mx, BU.wrap(A.eye.yaw) * D];
    A.eye.look = 2; __pt('pointerdown', 2, vx, 150); __tick(2); __pt('pointerup', 2, vx, 150); __tick(30); o.tap = Math.abs(BU.wrap(A.eye.look - BU.yawTo(u(), A.W.ball))) * D;
    /* 받기 전: 톡 = 받을 발, 버튼 위 쓸기 = 확인(발은 그대로), 누르고 있기 = 논스톱 */
    let [bx, by] = btn('L', 'short'); __pt('pointerdown', 2, bx, by); __tick(4); __pt('pointerup', 2, bx, by); o.trap = A.trap;
    [bx, by] = btn('R', 'short'); __pt('pointerdown', 2, bx, by); __tick(2); __pt('pointermove', 2, bx - 80, by); __pt('pointerup', 2, bx - 80, by); __tick(8); o.over = [A.trap, BU.wrap(A.eye.yaw - A.eye.look) * D]; __tick(60);
    [bx, by] = btn('R', 'out'); __pt('pointerdown', 2, bx, by); __tick(20); o.hold = A.oneKick && [A.oneKick.foot, A.oneKick.kind]; __pt('pointerup', 2, bx, by); o.holdUp = A.oneKick;
    /* 받은 뒤: 강도 · 취소 · 발과 면 */
    const kick = (f, k, dy, back) => { if (A.state !== 'play' || A.W.phase !== 'live') start(); give(f); __tick(1); A.eye.look = 0.2; const [x, y] = btn(f, k); __pt('pointerdown', 2, x, y); __tick(2); if (dy) __pt('pointermove', 2, x, y - dy); if (back) __pt('pointermove', 2, x, y - back); __tick(2); const lab = document.getElementById('aim').textContent; __pt('pointerup', 2, x, y - (back || dy || 0)); const t0 = A.W.t; __tick(50); const v = A.W.inv[A.W.inv.length - 1]; return v && v.kick && v.kick.t >= t0 ? [v.kick.foot, v.kick.kind, v.kick.firm, lab] : [null, null, null, lab]; };
    o.k = { 보통: kick('R', 'short', 0), 강: kick('R', 'short', 50), 약: kick('L', 'short', -45), 취소: kick('R', 'short', -100), 취소떨림: kick('R', 'short', -100, -70), 바깥발: kick('R', 'out', 0), 롱: kick('R', 'long', 0) };
    o.gone = document.querySelectorAll('[data-foot=L][data-kind=long],[data-foot=L][data-kind=out]').length; return o;
  });
  t('왼손 살짝: 제자리에서 골반만 90도로 돈다', Math.abs(r.inner[0] - 90) < 4 && r.inner[1] < 0.15, r.inner.map(v => v.toFixed(2)).join('도, 이동 ') + 'm');
  t('왼손 끝까지 뒤로: 반쯤 연 자세 그대로 물러난다', Math.abs(r.back[0] - 50) < 5 && r.back[1] < -1, `골반 ${r.back[0].toFixed(0)}도 · ${r.back[1].toFixed(1)}m`);
  t('왼쪽 톡: 골반이 보는 쪽으로 돈다', Math.abs(r.align + 57.3) < 4, r.align.toFixed(0) + '도');
  t('화면을 비스듬히 끌어도 옆으로만 돈다', Math.abs(r.drag[0]) > 40 && Math.abs(r.drag[1]) < 0.1, r.drag.map(v => v.toFixed(1)).join(' / '));
  t('쓸기: 어깨 너머를 보고 돌아온다', r.flick[0] > 95 && Math.abs(r.flick[1]) < 3, r.flick.map(v => v.toFixed(0)).join(' → '));
  t('빈 곳 톡: 공을 본다', r.tap < 4, r.tap.toFixed(1) + '도 차이');
  t('받기 전 톡: 받을 발', r.trap === 'L'); t('받기 전 버튼 위 쓸기: 확인만 하고 받을 발은 그대로', r.over[0] === 'L' && r.over[1] < -30, r.over.join());
  t('받기 전 누르고 있기: 그 발 그 면으로 논스톱, 떼면 풀림', String(r.hold) === 'R,out' && !r.holdUp);
  const k = r.k; t('강도 세 단계', k.보통[2] === 0 && k.강[2] === 1 && k.약[2] === -1, [k.약, k.보통, k.강].map(v => v.join(' ')).join(' | '));
  t('아래로 많이 내리면 취소, 경계에서 떨려도 취소 유지', k.취소[0] === null && k.취소떨림[0] === null, k.취소떨림[3]);
  t('바깥발·롱킥은 오른발로만', k.바깥발[1] === 'out' && k.롱[1] === 'long' && r.gone === 0);
  t('손짓 점검 중 오류 없음', !errs.length, errs[0]); await close();
}
async function defend() {
  const { page: p, errs, close } = await open({ cfg: { press: 2, speed: 0.8, tipDef: 9 } });
  const r = await p.evaluate(() => {
    const A = BU.app, D = 180 / Math.PI, o = {}, mid = s => { const q = document.querySelector(s).getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; }, vis = s => getComputedStyle(document.querySelector(s)).visibility;
    const start = () => { const id = A.state === 'review' ? 'again' : 'go'; document.getElementById(id).click(); __tick(20); }, z = () => document.getElementById('zone').getBoundingClientRect();
    /* 상대가 내 앞 6m 에서 공을 끊은 장면 */
    const lose = d => { const W = A.W, u = W.user; W.script = null; u.x = -30; u.yaw = 0; A.eye.look = 0; const q = W.oppList.find(x => x.g === 'ST'); q.x = u.x + d; q.z = u.z; W.ball.x = q.x - 0.5; W.ball.z = q.z; W.ball.owner = -1; W.pass = null; W.ctrl = null; for (const m of W.usList) if (!m.user && m.g !== 'GK') { m.x = 25; } W.result = { kind: 'turnover', t: W.t, by: q.i, on: -1, x: q.x, z: q.z, behind: 0 }; BU.TR.start(W, q.i); __tick(2); return q; };
    start(); const sx = z().left + 90, sy = z().bottom - 120; lose(6); o.lab = [...document.querySelectorAll('#acts [data-kind=short]')].map(b => b.textContent.replace('\n', ' ')); o.hide = [vis('#acts [data-kind=long]'), vis('#acts [data-kind=out]')]; o.state = document.getElementById('state').textContent;
    /* 중간까지 뒤로 밀기: 몸은 그대로 물러난다 */
    let u = A.W.user, x0 = u.x; __pt('pointerdown', 1, sx, sy); __pt("pointermove", 1, sx, sy + 58); __tick(55); o.jog = [u.x - x0, u.yaw * D]; __pt('pointerup', 1, sx, sy + 58); __tick(3);
    start(); lose(9); u = A.W.user; x0 = u.x; __pt('pointerdown', 1, sx, sy); __pt("pointermove", 1, sx, sy + 95); __tick(80); o.run = [u.x - x0, Math.abs(u.yaw * D), Math.hypot(u.vx, u.vz)]; __pt('pointerup', 1, sx, sy + 95); __tick(3);
    /* 발 뻗기: 닿지 않으면 헛발, 닿으면 뺏는다 */
    start(); let q = lose(6); let [bx, by] = mid('#acts [data-foot=L][data-kind=short]'); __pt('pointerdown', 2, bx, by); __pt('pointerup', 2, bx, by); __tick(14); o.miss = A.W.def.lunges.map(l => [l.foot, l.ok]); o.stuck = A.W.def.slow > A.W.t;
    start(); q = lose(3); { const W = A.W; W.def.hold = W.t + 9; q.x = W.user.x + 1.45; q.z = W.user.z + 0.26; q.vx = q.vz = 0; W.ball.x = W.user.x + 0.9; W.ball.z = W.user.z + 0.26; } __tick(1); o.good = document.querySelector('#acts [data-foot=R][data-kind=short]').classList.contains('good'); [bx, by] = mid('#acts [data-foot=R][data-kind=short]'); __pt('pointerdown', 2, bx, by); __pt('pointerup', 2, bx, by); __tick(14); o.hit = A.W.def.out && [A.W.def.out.kind, A.W.def.out.me, A.W.def.out.how];
    for (let i = 0; i < 400 && A.state === 'play'; i++) __tick(1); o.rev = [A.state, document.getElementById('rDef').offsetParent !== null, document.getElementById('rDefLine').textContent, document.querySelectorAll('#rDef li').length, document.querySelectorAll('#rBars > div').length]; document.querySelector('#rDef li button').click(); o.note = document.getElementById('note').textContent;
    document.getElementById('again').click(); __tick(5); o.back = [...document.querySelectorAll('#acts [data-kind=short]')].map(b => b.textContent).join(); o.vis = vis('#acts [data-kind=long]'); return o;
  });
  t('뺏기면 패스 버튼은 숨고 발 뻗기 둘만 남는다', r.lab.join() === '왼발 뻗기,오른발 뻗기' && r.hide.every(v => v === 'hidden') && /수비/.test(r.state), r.state);
  t('수비 중 왼손 중간까지 뒤로: 상대를 본 채 물러난다', r.jog[0] < -1 && Math.abs(r.jog[1]) < 20, r.jog.map(v => v.toFixed(1)).join('m, 골반 ') + '도');
  t('수비 중 왼손 끝까지 뒤로: 돌아서 전력 질주한다', r.run[0] < -3 && r.run[1] > 150 && r.run[2] > 5.5, r.run.map(v => v.toFixed(1)).join(' / '));
  t('멀리서 뻗으면 헛발이고 잠시 묶인다', String(r.miss) === 'L,false' && r.stuck);
  t('닿을 때 버튼에 테두리가 켜지고, 누르면 그 발로 뺏는다', r.good && String(r.hit) === 'won,true,foot', String(r.hit));
  t('리뷰에 뺏긴 뒤 수비가 따로 나온다', r.rev[0] === 'review' && r.rev[1] && r.rev[3] > 0 && r.rev[4] === 7 && r.note.length > 5, r.rev[2]);
  t('다음 장면에서는 버튼이 원래대로 돌아온다', r.back === '왼발,오른발' && r.vis === 'visible'); t('수비 점검 중 오류 없음', !errs.length, errs[0]); await close();
}
const mids = `const mid = s => { const q = document.querySelector(s).getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; }, key = (f, a) => mid('#hands [data-foot=' + f + '][data-act=' + a + ']'), ring = s => mid('.pad[data-side=' + s + '] .ring'), w = BU.wrap, D = 180 / Math.PI, A = BU.app, u = () => A.W.user;
  const pad = (s, dx, dy, n) => { const [x, y] = ring(s), id = s === 'L' ? 1 : 2; __pt('pointerdown', id, x, y); __tick(1); for (let k = 1; k <= 4; k++) { __pt('pointermove', id, x + dx * k / 4, y + dy * k / 4); __tick(1); } __tick(Math.max(0, n - 5)); __pt('pointerup', id, x + dx, y + dy); };
  const tap = s => { const [x, y] = ring(s), id = s === 'L' ? 1 : 2; __pt('pointerdown', id, x, y); __tick(4); __pt('pointerup', id, x + 2, y); };
  const down = (f, a) => { const [x, y] = key(f, a); __pt('pointerdown', 5, x, y); return [x, y]; }, up = (x, y) => __pt('pointerup', 5, x, y), push = (f, a, n) => { const [x, y] = down(f, a); __tick(n || 4); up(x, y); };
  const start = () => { if (A.state === 'play') document.getElementById('btnPause').click(); if (A.state !== 'menu') document.getElementById('toMenu').click(); document.getElementById('go').click(); __tick(5); A.W.script = { at: 1e9, dead: 1e9 }; };
  const give = (foot, far) => { const W = A.W, q = u(); W.script = null; W.pass = null; W.kick = null; q.yaw = 0; W.ball.owner = q.i; W.ball.x = q.x + 0.5; W.ball.z = q.z; W.ball.vx = W.ball.vz = W.ball.y = W.ball.vy = 0; W.ctrl = { p: q.i, foot, t0: W.t - 2, settle: W.t - 1, state: 'feet', heavy: false, shiftT: 0 }; W.cur = null; if (far !== false) for (const m of W.oppList) { m.x = 45; } };
  const feed = () => { const W = A.W, q = u(); W.script = null; W.scans.length = 0; for (const m of W.oppList) m.x = 45; q.yaw = -0.6; W.ball.owner = -1; W.ctrl = null; W.ball.x = q.x + 1; W.ball.z = q.z - 10; W.ball.vx = -1; W.ball.vz = 9.5; W.ball.y = W.ball.vy = 0; W.pass = { id: 99, to: q.i, from: 0, t0: W.t, x0: W.ball.x, z0: W.ball.z, offside: [], next: W.t + 9, tell: W.t, kind: 'short' }; };
  const arrive = () => { let k = 0; while (A.W.ball.owner !== u().i && !(A.W.pass && A.W.pass.byUser) && k++ < 260) __tick(1); const v = A.W.inv[A.W.inv.length - 1]; return v; };`;
async function hands() {
  const { page: p, errs, close } = await open({ cfg: { press: 1, speed: 0.8, ctl: 'hands', tipDef: 9 } });
  const r = await p.evaluate(`(() => { ${mids} const o = {};
    /* 이동: 그쪽 반원만. 몸은 돌지 않는다 */
    const go = f => { start(); u().x = -30; u().z = 0; A.W.ball.x = u().x + 14; A.W.ball.z = 0; const q = A.W.P[A.W.ball.owner]; q.x = A.W.ball.x; q.z = 0; u().yaw = 0; A.eye.look = 0; __tick(2); const x0 = u().x, z0 = u().z; f(); return [u().x - x0, u().z - z0, w(u().yaw) * D]; };
    o.left = go(() => pad('L', -60, 0, 50)); o.right = go(() => pad('R', 60, 0, 50)); o.wrong = go(() => pad('L', 60, 0, 50)); o.fwd = go(() => pad('L', 0, -60, 50)); o.back = go(() => pad('R', 0, 60, 50));
    o.both = go(() => { const [a, b] = ring('L'), [c, d] = ring('R'); __pt('pointerdown', 1, a, b); __pt('pointerdown', 2, c, d); __pt('pointermove', 1, a - 50, b - 50); __pt('pointermove', 2, c + 50, d - 50); __tick(50); __pt('pointerup', 1, a - 50, b - 50); __pt('pointerup', 2, c + 50, d - 50); });
    /* 쓸기: 그쪽 어깨 너머만, 이동으로 새지 않는다. 방향이 비뚤어도 패드 쪽을 본다 */
    const flick = (s, dx, dy) => { let mx = 0; const m = go(() => { pad(s, dx, dy, 6); for (let i = 0; i < 60; i++) { __tick(1); const v = w(A.eye.yaw - A.eye.look) * D; if (Math.abs(v) > Math.abs(mx)) mx = v; } }); __tick(20); return [mx, Math.hypot(m[0], m[1]), w(A.eye.yaw - A.eye.look) * D]; };
    o.fl = flick('L', -80, 8); o.fr = flick('R', 80, -10); o.odd = flick('L', 70, 30);
    /* 톡: 45도씩, 쌓인다. 공이 있어도 된다 */
    o.t1 = go(() => { tap('R'); __tick(40); })[2]; o.t2 = go(() => { tap('L'); __tick(6); tap('L'); __tick(60); })[2]; start(); give('R'); tap('R'); __tick(50); o.t3 = w(u().yaw) * D;
    /* 받기 버튼 = 받는 발. 밀지 않으면 발밑에 */
    start(); push('L', 'trap'); o.trap = A.trap; feed(); let v = arrive(); o.recv = v.rec && [v.rec.foot, v.rec.auto, v.rec.touch, !!v.rec.one];
    /* 시야: 공이 오면 내려가고, 있는 동안 발밑, 주고 나면 올라온다. 발밑을 볼 때는 먼 상대를 본 것으로 치지 않는다 */
    start(); __tick(30); o.gz = [A.eye.p * D]; feed(); __tick(10); o.gz.push(A.eye.p * D); arrive(); __tick(40); o.gz.push(A.eye.p * D); o.sight = A.inp.sight; { const q = A.W.oppList[5], n = A.W.oppList[6]; q.x = u().x + 34 * Math.cos(A.eye.look); q.z = u().z + 34 * Math.sin(A.eye.look); n.x = u().x + 4 * Math.cos(A.eye.look); n.z = u().z + 4 * Math.sin(A.eye.look); q.seen = n.seen = -99; __tick(2); o.seen = [q.seen < 0, n.seen > 0]; n.x = 45; } pad('L', 0, -80, 6); __tick(16); o.gz.push(A.eye.p * D); __tick(80); o.gz.push(A.eye.p * D);
    { const m = A.W.usList.filter(q => !q.user).sort((a, b) => BU.dist(a, u()) - BU.dist(b, u()))[1]; u().yaw = BU.yawTo(u(), m); __tick(3); push('R', 'short', 26); __tick(110); o.gz.push(A.eye.p * D); } A.cfg.gaze = 'front'; start(); give('R'); __tick(60); o.front = A.eye.p * D; A.cfg.gaze = 'feet';
    /* 세기 = 누른 시간. 초록 칸이면 동료 발밑. 옆으로 밀면 다음 동료, 멀리 밀면 취소 */
    const set = d => { start(); give('R'); const W = A.W, L = W.usList.filter(q => !q.user); L.forEach((q, i) => { q.x = -45; q.z = 30; q.run = null; }); L[2].x = u().x + d; L[2].z = u().z; L[3].x = u().x + d; L[3].z = u().z + d * 0.45; for (const q of L) { q.tx = q.x; q.tz = q.z; q.think = 9; } __tick(1); return [L[2].i, L[3].i]; };
    const pass = (d, f, a, n, mv) => { const T = set(d), [x, y] = down(f, a); __tick(1); const t0 = A.aim.target; if (mv) { __pt('pointermove', 5, x + mv[0], y + mv[1]); } __tick(Math.max(1, n - 1)); const g = document.getElementById('gauge'), txt = document.getElementById('gText').textContent, vis = !g.hidden; up(x + (mv ? mv[0] : 0), y + (mv ? mv[1] : 0)); __tick(2); const W = A.W, k = W.kick || (W.inv.length && W.inv[W.inv.length - 1].kick); return { t: k ? T.indexOf(k.target) : null, foot: k && k.foot, kind: k && k.kind, pw: k && k.power, vis, txt, t0: T.indexOf(t0) }; };
    o.weak = pass(18, 'R', 'short', 6); o.good = pass(18, 'R', 'short', Math.round(BU.Skill.holdFor(BU.Skill.BASE, 'R', 'short', 18) * 60)); o.hard = pass(18, 'R', 'short', 80); o.ll = pass(20, 'L', 'long', 40); o.slide = pass(18, 'R', 'short', 30, [44, 0]); o.can = pass(18, 'R', 'short', 30, [0, 110]);
    /* 논스톱: 공이 오기 전에 눌렀다 뗀 것, 누른 채 기다린 것. 받기를 누르면 거둔다 */
    const one = f => { start(); const m = A.W.usList.find(q => q.lab === 'DM'); feed(); f(); return arrive(); };
    v = one(() => { push('R', 'short', 30); }); o.one = [!!(v.kick && v.kick.one), v.kick && v.kick.foot, A.armed === null && A.hold === null]; v = one(() => { o.dn = down('L', 'short'); }); up(...o.dn); o.held = [!!(v.kick && v.kick.one), v.kick && v.kick.foot, A.hold === null]; v = one(() => { push('R', 'short', 30); push('L', 'trap'); }); o.undo = [!!(v.kick), v.rec && v.rec.foot];
    /* 톡을 언제 하든, 받은 뒤에는 돌아간 몸의 방향으로 발밑을 본다 (닿기 직전에 톡 해도 끝까지 돈다) */
    const turnAt = (m, k) => { start(); feed(); u().yaw = -Math.PI / 2; A.eye.look = u().yaw; A.W.ball.x = u().x; A.W.ball.vx = 0; const y0 = u().yaw; let done = false, n = 0; while (n++ < 400) { const W = A.W, has = W.ball.owner === u().i; if (!done && (m > 0 ? BU.dist(W.ball, u()) < m : has && W.t - W.ctrl.t0 > -m)) { for (let i = 0; i < k; i++) { tap('R'); __tick(1); } done = true; } __tick(1); if (has && W.t - W.ctrl.t0 > 1.4) break; } return [w(u().yaw - y0) * D, w(A.eye.yaw - y0) * D, A.eye.p * D]; };
    o.turn = [[9, 1], [3, 1], [1.8, 1], [1.4, 1], [-0.1, 1], [-0.5, 1], [9, 2], [1.8, 2]].map(q => q.concat(turnAt(q[0], q[1])));
    /* 논스톱 방향: 패스를 걸어 둔 뒤에 톡 해도, 누른 채 톡 해도 새 정면의 동료로. 옆으로 밀어 고르면 그대로. 받을 동료는 공이 오는 동안 이름으로 보인다 */
    const spread = () => { start(); feed(); u().yaw = -1.2; A.eye.look = -1.2; const L = A.W.usList.filter(q => !q.user); L.forEach((q, i) => { q.x = -45; q.z = 30; q.run = null; }); [[-1.2, 14], [-0.415, 20]].forEach(([a, d], i) => { const q = L[i + 2]; q.x = u().x + Math.cos(a) * d; q.z = u().z + Math.sin(a) * d; }); for (const q of L) { q.tx = q.x; q.tz = q.z; q.think = 9; } __tick(2); return [L[2].i, L[3].i]; };
    const aimAt = f => { const T = spread(); f(); const v = arrive(); return v.kick ? [T.indexOf(v.kick.target), Math.round(v.kick.power), !!v.kick.one] : null; }, green = d => Math.round(BU.Skill.holdFor(BU.Skill.BASE, 'R', 'short', d) * 60);
    o.dir = { plain: aimAt(() => push('R', 'short', green(14))), before: aimAt(() => { tap('R'); __tick(2); push('R', 'short', green(20)); }), after: aimAt(() => { push('R', 'short', green(14)); tap('R'); }), during: aimAt(() => { const q = down('R', 'short'); __tick(8); tap('L'); tap('R'); tap('R'); __tick(green(20) - 20); up(...q); }), slid: aimAt(() => { const [x, y] = down('R', 'short'); __pt('pointermove', 5, x + 44, y); __tick(1); o.side = [document.getElementById('gL').textContent, document.getElementById('gR').textContent]; __tick(green(20)); up(x + 44, y); tap('L'); }) };
    { spread(); __tick(3); const T = A.W.P[A.aim.target]; o.tag = [document.getElementById('tag').textContent, '다음 ' + T.lab + ' 14m']; }
    /* 자리 안내: 받기 전에만, 내 자리에서 떨어져 있을 때만 */
    start(); u().x = -20; u().z = 20; __tick(20); o.spot = [!!A.spot]; give('R'); __tick(5); o.spot.push(!!A.spot); A.cfg.spot = false; start(); u().x = -20; u().z = 20; __tick(20); o.spot.push(!!A.spot); A.cfg.spot = true;
    /* 화면에서 동료를 누르면 몸이 그쪽으로 */
    start(); give('R'); A.cfg.gaze = 'front'; __tick(60); { const m = A.W.usList.find(q => q.lab === 'DM'); m.x = u().x + 14; m.z = u().z - 6; m.tx = m.x; m.tz = m.z; m.think = 9; __tick(1); const q = __V.project(m.x, 1.1, m.z), vw = document.getElementById('view').getBoundingClientRect(); __pt('pointerdown', 6, q.x * vw.width, q.y * vw.height); __tick(3); __pt('pointerup', 6, q.x * vw.width, q.y * vw.height); __tick(40); o.pick = [A.aim.target === m.i, w(u().yaw - BU.yawTo(u(), m)) * D]; } A.cfg.gaze = 'feet';
    /* 뺏긴 뒤: 고개는 공을 따라가고, 숏패스 자리가 발 뻗기, 롱·받기는 사라진다 */
    start(); { const W = A.W, q = W.oppList.find(m => m.g === 'ST'); W.script = null; u().x = -30; u().yaw = 0; q.x = u().x + 7; q.z = u().z - 2; W.ball.x = q.x - 0.5; W.ball.z = q.z; W.ball.owner = -1; W.pass = null; W.ctrl = null; W.result = { kind: 'turnover', t: W.t, by: q.i, on: -1, x: q.x, z: q.z, behind: 0 }; BU.TR.start(W, q.i); __tick(45); o.def = [w(A.eye.yaw - BU.yawTo(u(), W.ball)) * D, Math.abs(w(u().yaw - BU.yawTo(u(), W.ball))) * D, document.querySelector('#hands [data-act=short]').textContent, getComputedStyle(document.querySelector('#hands [data-act=long]')).visibility]; const n0 = W.def.lunges.length; push('R', 'short'); __tick(30); o.lunge = W.def.lunges.length - n0; }
    return o; })()`);
  const n = v => v.map(x => typeof x === 'number' ? x.toFixed(1) : String(x)).join(' / ');
  t('양손 · 왼쪽 원은 왼쪽, 오른쪽 원은 오른쪽으로 움직이고 몸은 그대로다', r.left[1] < -1 && Math.abs(r.left[0]) < 0.3 && r.right[1] > 1 && Math.abs(r.left[2]) < 3 && Math.abs(r.right[2]) < 3, n(r.left) + ' | ' + n(r.right));
  t('양손 · 왼쪽 원을 오른쪽으로 끌면 가지 않는다', Math.hypot(r.wrong[0], r.wrong[1]) < 0.1); t('양손 · 어느 원이든 위는 앞, 아래는 뒤. 둘 다 밀면 더해진다', r.fwd[0] > 1 && r.back[0] < -0.8 && r.both[0] > 1 && Math.abs(r.both[1]) < 0.3, n(r.fwd) + ' | ' + n(r.back) + ' | ' + n(r.both));
  t('양손 · 쓸기: 그쪽 어깨 너머를 보고 돌아온다. 이동으로 새지 않는다', r.fl[0] < -95 && r.fr[0] > 95 && r.odd[0] < -95 && Math.max(r.fl[1], r.fr[1], r.odd[1]) < 0.15 && Math.abs(r.fl[2]) < 3, [r.fl, r.fr, r.odd].map(n).join(' | '));
  t('양손 · 톡: 45도씩 돌고 쌓인다 (공이 있을 때도)', Math.abs(r.t1 - 45) < 3 && Math.abs(r.t2 + 90) < 4 && Math.abs(r.t3 - 45) < 4, n([r.t1, r.t2, r.t3])); t('양손 · [받기]를 누른 발로 받고, 밀지 않으면 발밑에 세운다', r.trap === 'L' && String(r.recv) === 'L,false,,false', String(r.recv));
  t('양손 · 시야: 공이 오면 내려가고 받으면 발밑, 위로 쓸면 들고, 주고 나면 올라온다', r.gz[0] > -8 && r.gz[2] < -30 && r.gz[3] > -12 && r.gz[4] < -30 && r.gz[5] > -12 && r.front > -12, n(r.gz) + ' · 앞을 봄 ' + r.front.toFixed(0)); t('양손 · 발밑을 보는 동안 먼 상대는 본 것이 아니다', r.sight > 4 && r.sight < 30 && r.seen[0] && r.seen[1], r.sight.toFixed(0) + 'm 까지 보임');
  t('양손 · 누른 시간이 세기다', r.weak.pw < 9 && r.weak.pw < r.good.pw && r.good.pw < r.hard.pw && Math.abs(r.good.pw - 18) < 2.5 && r.good.t === 0 && r.good.vis, [r.weak, r.good, r.hard].map(x => x.pw.toFixed(0)).join(' < ') + ' · ' + r.good.txt); t('양손 · 왼발 롱패스가 된다', r.ll.foot === 'L' && r.ll.kind === 'long' && r.ll.t >= 0);
  t('양손 · 누른 채 옆으로 밀면 다음 동료, 멀리 밀면 취소', r.slide.t0 === 0 && r.slide.t === 1 && r.can.t === null, JSON.stringify([r.slide.t0, r.slide.t, r.can.t, r.can.txt])); t('양손 · 논스톱: 미리 눌렀다 떼도, 누른 채 기다려도 바로 찬다. [받기]가 거둔다', String(r.one) === 'true,R,true' && String(r.held) === 'true,L,true' && String(r.undo) === 'false,L', [r.one, r.held, r.undo].map(String).join(' | '));
  t('양손 · 톡과 시야: 언제 톡 해도 받은 뒤 45도(두 번이면 90도) 돌아간 방향으로 발밑을 본다', r.turn.every(q => Math.abs(q[2] - q[1] * 45) < 3 && Math.abs(q[3] - q[1] * 45) < 3 && q[4] < -30), r.turn.map(q => (q[0] > 0 ? q[0] + 'm 앞' : '받고 ' + -q[0] + '초') + ' ' + q[1] + '번 ' + q[2].toFixed(0) + '/' + q[3].toFixed(0)).join(' · '));
  t('양손 · 논스톱 방향: 톡을 먼저 하든 나중에 하든 누른 채 하든 몸이 향한 동료에게, 밀어 고르면 그 동료에게', r.dir.plain[0] === 0 && r.dir.before[0] === 1 && r.dir.after[0] === 1 && Math.abs(r.dir.after[1] - 20) < 3 && r.dir.during[0] === 1 && r.dir.slid[0] === 1 && Object.values(r.dir).every(v => v[2]), JSON.stringify(r.dir)); t('양손 · 공이 오는 동안 다음 동료의 이름이, 누르는 동안 양옆 동료가 보인다', r.tag[0] === r.tag[1] && /^◀ /.test(r.side[0]), JSON.stringify([r.tag, r.side]));
  t('양손 · 갈 자리 원은 공이 없고 자리에서 떨어졌을 때만', String(r.spot) === 'true,false,false', String(r.spot)); t('양손 · 화면의 동료를 누르면 몸이 그쪽으로 돈다', r.pick[0] && Math.abs(r.pick[1]) < 5, n(r.pick)); t('양손 · 뺏긴 뒤: 고개는 공, 몸은 반쯤 열고, 숏패스 자리가 발 뻗기다', Math.abs(r.def[0]) < 12 && r.def[1] > 22 && r.def[1] < 60 && /뻗기/.test(r.def[2]) && r.def[3] === 'hidden' && r.lunge === 1, n(r.def)); t('양손 점검 중 오류 없음', !errs.length, errs[0]); await close();
}
/* 네 화면에서 패드·버튼·표시가 겹치지 않고 엄지가 누를 만한 크기인가 */
async function layout() {
  const L = await Promise.all([[750, 756], [984, 760], [908, 359], [411, 846]].map(async size => { const { page: p, errs, close } = await open({ size, cfg: { ctl: 'hands', press: 1 } });
    const r = await p.evaluate(`(() => { ${mids} start(); const R = e => { const q = (typeof e === 'string' ? document.querySelector(e) : e).getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; }, hit = (a, b) => a[0] < b[2] - 1 && a[2] > b[0] + 1 && a[1] < b[3] - 1 && a[3] > b[1] + 1, o = { bad: [], small: [] }, B = [...document.querySelectorAll('#hands button, #hands .ring')], C = ['#map', '#seq', '#btnPause', '#body', '#callL', '#callR'];
      B.forEach((b, i) => { const q = R(b); if (q[0] < 0 || q[2] > innerWidth || q[3] > innerHeight) o.bad.push('밖 ' + b.textContent); if (b.tagName === 'BUTTON' && Math.min(q[2] - q[0], q[3] - q[1]) < 40) o.small.push(b.textContent + (q[3] - q[1])); B.slice(i + 1).forEach(c => { if (hit(q, R(c))) o.bad.push(b.className + b.textContent + '×' + c.className + c.textContent); }); C.forEach(c => { if (!(c === '#body' && b.className === 'ring') && hit(q, R(c))) o.bad.push(b.textContent + b.className + '×' + c); }); });
      give('R'); down('R', 'short'); __tick(20); const g = R('#gauge'); B.concat([document.getElementById('map')]).forEach(b => { if (hit(g, R(b))) o.bad.push('눈금×' + (b.textContent || b.id || b.className)); }); const c = document.querySelector('#hands .keys button'); o.fit = [...document.querySelectorAll('#hands button')].every(b => b.scrollHeight <= b.clientHeight + 1 && b.scrollWidth <= b.clientWidth + 1); return o; })()`); await close(); return Object.assign(r, { size, errs }); }));
  t('양손 배치: 네 화면에서 버튼·패드·지도·눈금이 겹치지 않는다', L.every(r => !r.bad.length), JSON.stringify(L.map(r => r.bad))); t('양손 배치: 버튼은 40px 이상이고 글자가 넘치지 않는다', L.every(r => !r.small.length && r.fit), JSON.stringify(L.map(r => [r.small, r.fit])));
}
async function drill() {
  const L = await Promise.all([[750, 756], [908, 359], [411, 846]].map(async size => {
    const { page: p, errs, close } = await open({ size, cfg: { ctl: 'hands', drill: false, tilt: null, speed: 0.8, len: 1 } });
    const r = await p.evaluate(`(() => { ${mids} const o = { say: [], s: [] }, vis = s => document.querySelector(s).getBoundingClientRect().width > 0;
      document.getElementById('go').click(); __tick(3); o.ask = !document.getElementById('ask').hidden; o.on = !!A.drill && vis('#coach');
      const R = s => { const q = document.querySelector(s).getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; }, C = R('#coach'); o.hit = ['#seq', '#btnPause', '#map', '#body', '.pad .ring', '#hands .keys'].filter(s => { const q = R(s); return C[0] < q[2] && C[2] > q[0] && C[1] < q[3] && C[3] > q[1]; }); o.fit = C[0] >= 0 && C[2] <= innerWidth;
      const wait = f => { let k = 0; while (!f() && k++ < 1500) __tick(1); return k < 1500; }, next = i => { o.say.push(document.getElementById('coachSay').textContent); return wait(() => !A.drill || A.drill.i >= i); };
      for (const [i, s] of [[0, 'L'], [1, 'R']]) { const [x, y] = ring(s), id = i + 1; __pt('pointerdown', id, x, y); let k = 0; while (A.drill.i === i && !A.drill.ok && k++ < 700) { const a = w(BU.yawTo(u(), A.drill.ring) - A.eye.look); __pt('pointermove', id, x + Math.sin(a) * 60, y - Math.cos(a) * 60); __tick(1); } __pt('pointerup', id, x, y); o.s.push(next(i + 1)); }
      tap('R'); o.s.push(next(3)); pad('L', -80, 5, 6); o.s.push(next(4)); __tick(100); o.hold = A.W.ball.owner >= 0;
      for (let n = 0; n < 4 && A.drill && A.drill.i === 4; n++) { push('R', 'trap'); wait(() => A.drill.i === 5 || (!A.drill.sent && !A.drill.ok && A.drill.i === 4)); } o.s.push(A.drill.i === 5);
      __tick(40); push('R', 'short', 30); o.s.push(next(6));
      { wait(() => A.W.ball.owner === u().i); push('R', 'short', 20); __tick(150); o.redo = A.drill.i === 6 && !A.drill.kick; } for (let n = 0; n < 4 && A.drill && A.drill.i === 6; n++) { wait(() => A.W.ball.owner === u().i); __tick(20); const [x, y] = down('R', 'short'); __tick(6); __pt('pointermove', 5, x + 44, y); __tick(24); up(x + 44, y); __tick(120); } o.s.push(next(7));
      __tick(60); o.wait = !A.W.pass && A.W.ball.owner !== u().i; push('R', 'short', 24); o.s.push(wait(() => !A.drill)); __tick(3); o.after = [A.state, document.getElementById('coach').hidden, document.getElementById('seq').textContent, JSON.parse(localStorage.getItem('bu4')).drill, A.W.press];
      document.getElementById('btnPause').click(); document.getElementById('toMenu').click(); document.getElementById('go').click(); __tick(2); o.again = !A.drill && A.state === 'play';
      document.getElementById('btnPause').click(); document.getElementById('toMenu').click(); document.getElementById('goDrill').click(); __tick(2); o.menu = !!A.drill; document.getElementById('skip').click(); __tick(2); o.skip = !A.drill && A.state === 'play' && A.W.opt.easy; return o; })()`); await close(); return Object.assign(r, { size, errs });
  }));
  t('조작 연습: 처음 시작하면 기울기를 묻지 않고 바로 열린다', L.every(r => !r.ask && r.on)); t('조작 연습: 손짓을 해낼 때마다 여덟 단계를 지나간다 (다르게 차면 다시)', L.every(r => r.s.length === 8 && r.s.every(Boolean) && r.hold && r.redo && r.wait), JSON.stringify(L.map(r => r.s.map(Number).join(''))));
  t('조작 연습: 끝나면 고른 압박으로 경기가 시작되고, 다음에는 다시 나오지 않는다', L.every(r => r.after[0] === 'play' && r.after[1] && /시퀀스 1/.test(r.after[2]) && r.after[3] === true && r.again), JSON.stringify(L[0].after)); t('조작 연습: 메뉴에서 다시 할 수 있고 건너뛸 수 있다', L.every(r => r.menu && r.skip));
  t('조작 연습: 안내가 다른 표시와 겹치지 않고 화면 안에 있다', L.every(r => !r.hit.length && r.fit), JSON.stringify(L.map(r => r.hit))); t('조작 연습 중 오류 없음', L.every(r => !r.errs.length), (L.find(r => r.errs.length) || { errs: [] }).errs[0]);
}
async function minimap() {
  const L = await Promise.all([[750, 756], [908, 359], [411, 846], [984, 760]].map(async size => {
    const { page: p, errs, close } = await open({ size, cfg: { press: 2, speed: 1, tipDef: 9, len: 8 } });
    const r = await p.evaluate(() => {
      const A = BU.app, o = { dflt: BU.app.cfg.seeOpp && BU.app.cfg.seeUs, lo: 1, hi: 0, labs: new Set(), def: 0, miss: 0, me: [1, 0], n: 0 }, cv = document.getElementById('map'), R = s => { const q = document.querySelector(s).getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; };
      A.cfg.seeOpp = A.cfg.seeUs = false; document.getElementById('go').click();
      for (let n = 0; n < 8; n++) { for (let i = 0; i < 1500 && A.state === 'play'; i++) { __tick(1); if (A.state !== 'play') break; const P = A.mapPts, F = P.filter(q => !q.team && /^(LB|LCB|RCB|RB)$/.test(q.lab)), u = A.W.user; o.labs.add(F.map(q => q.lab + q.n).sort().join()); if (A.W.def) o.def++; for (const q of F) { o.lo = Math.min(o.lo, q.x, q.y); o.hi = Math.max(o.hi, q.x, q.y); }
        if (Math.abs(u.x) < 34) { const y = P[P.length - 1].y; o.me = [Math.min(o.me[0], y), Math.max(o.me[1], y)]; } const near = A.W.oppList.filter(q => Math.abs(q.x - u.x) < 17 && Math.abs(q.z) < 34).length, drawn = P.filter(q => q.team).length; if (drawn < near) o.miss++; o.n = Math.max(o.n, drawn); } if (A.state === 'review' && n < 7) document.getElementById('next').click(); }
      if (A.state !== 'play') document.getElementById('again').click(); __tick(30); const M = R('#map');
      o.hit = ['#seq', '#btnPause', '#toast', '#body', '#state', '#stick', '#acts', '#callL', '#callR'].filter(s => { const q = R(s); return M[0] < q[2] && M[2] > q[0] && M[1] < q[3] && M[3] > q[1]; });
      /* 기본: 고개를 돌려 본 선수만, 본 자리에 3초. 포백은 흐리게 남는다 */
      { A.cfg.seeOpp = A.cfg.seeUs = true; const W = A.W, u = W.user; for (const q of W.P) q.seen = -99; A.drawMap(0); const four = P => P.filter(q => !q.team && /^(LB|LCB|RCB|RB)$/.test(q.lab)); o.unseen = [A.mapPts.filter(q => q.team).length, A.mapPts.filter(q => !q.team).length, four(A.mapPts).length, Math.max(...four(A.mapPts).filter(q => q.lab !== u.lab).map(q => q.al))];
        const near = L => L.filter(q => !q.user && !/^(LB|LCB|RCB|RB)$/.test(q.team ? '' : q.lab)).sort((a, b) => Math.abs(a.x - u.x) - Math.abs(b.x - u.x))[0], a = near(W.oppList), b = near(W.usList); for (const q of [a, b]) { q.x = u.x + 6; q.z = 8; q.sx = q.x; q.sz = q.z; q.seen = W.t; q.x += 9; } A.drawMap(0); const f = () => [A.mapPts.filter(q => q.team), A.mapPts.filter(q => !q.team && !/^(LB|LCB|RCB|RB)$/.test(q.lab))]; let v = f(); o.seen = [v[0].length, v[1].length, v[0][0].al, Math.abs(v[0][0].y - v[1][0].y) < 0.01]; const y0 = v[0][0].y; a.x += 5; a.seen = b.seen = W.t - 2.4; A.drawMap(0); v = f(); o.fade = [v[0].length, v[0][0].al, Math.abs(v[0][0].y - y0) < 0.01]; a.seen = b.seen = W.t - 3.1; A.drawMap(0); v = f(); o.gone = [v[0].length, v[1].length]; }
      A.cfg.map = false; __tick(1); o.off = getComputedStyle(cv).display === 'none'; o.labs = [...o.labs]; return o;
    }); await close(); return Object.assign(r, { size, errs });
  }));
  t('미니맵: 내가 가운데이고 앞뒤 20m 의 양 팀이 다 나온다', L.every(r => r.miss === 0 && r.n > 2 && r.me[0] > 0.35 && r.me[1] < 0.65), L.map(r => `나 ${r.me.map(v => v.toFixed(2)).join('~')} · 상대 최대 ${r.n}명`).join(' · '));
  t('미니맵: 우리 포백 네 명은 창 밖이어도 가장자리에 남는다', L.every(r => r.labs.length === 1 && r.labs[0] === 'LB3,LCB4,RB2,RCB5' && r.lo > 0.02 && r.hi < 0.98) && L.some(r => r.def > 20), L.map(r => `${r.size.join('x')} ${r.lo.toFixed(2)}~${r.hi.toFixed(2)}`).join(' · '));
  t('미니맵: 처음부터 본 선수만 나온다. 본 자리에 남았다가 3초면 사라지고, 우리 포백만 흐리게 남는다', L.every(r => r.dflt && String(r.unseen) === '0,4,4,0.4' && String(r.seen) === '1,1,1,true' && r.fade[0] === 1 && r.fade[1] < 0.6 && r.fade[2] && String(r.gone) === '0,0'), JSON.stringify([L[0].unseen, L[0].seen, L[0].fade, L[0].gone])); t('미니맵이 버튼·알림·몸 그림과 겹치지 않는다', L.every(r => !r.hit.length), JSON.stringify(L.map(r => r.hit)));
  t('미니맵을 끌 수 있고 오류가 없다', L.every(r => r.off && !r.errs.length), (L.find(r => r.errs.length) || { errs: [] }).errs[0]);
}
/* 선수 메뉴와 코치 메뉴: 패스 기술 · 패턴 그리기 · 자리별 연습 · 팀 이름과 유니폼 · 코드 */
async function coach() {
  const { page: p, errs, close } = await open({ cfg: { ctl: 'hands', press: 1, speed: 1 } });
  const r = await p.evaluate(`(() => { ${mids} const o = {}, $ = s => document.querySelector(s), click = s => { const b = $(s); if (!b) throw Error('없음 ' + s); b.click(); }, put = (s, v, ev) => { const e = $(s); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); if (ev) e.dispatchEvent(new Event('change', { bubbles: true })); }, saved = () => JSON.parse(localStorage.getItem('bu4t'));
    click('#fTab [data-v=me]'); const get = k => $('[data-k="' + k + '"]').textContent, row = (f, k) => BU.Skill.DIST[k].map((_, i) => get([f, k, i].join('.'))).join(), hit = (k, d, n) => { for (let i = 0; i < n; i++) click('[data-s="' + k + '.' + d + '"]'); }; o.sides = [...document.querySelectorAll('#fSide button')].map(b => b.dataset.v).join(); o.r0 = row('R', 'short'); o.n = document.querySelectorAll('#tabMe .lv').length; hit('R.short.2', '-1', 4); o.r1 = row('R', 'short'); hit('L.long.2', '1', 5); o.r2 = row('L', 'long'); hit('R.short.0', '1', 3); hit('L.long.3', '-1', 3); o.r3 = [get('R.short.0'), get('L.long.3')]; o.sv = saved().players[0].R.short; { const B = [...document.querySelectorAll('#tabMe .lv button')].map(b => b.getBoundingClientRect()), g = $('#tabMe').getBoundingClientRect(); o.size = Math.min(...B.map(q => Math.min(q.width, q.height))) >= 40 && B.every(q => q.left >= g.left - 1 && q.right <= g.right + 1); } hit('R.short.2', '1', 4);
    click('#tabMe [data-a=add]'); put('[data-w=name]', '<b>민수'); put('[data-w=pos]', 'RB'); put('[data-w=no]', 23); o.two = [saved().players.length, $('#tabMe .seg [aria-pressed=true]').textContent, A.cfg.side]; click('#fTab [data-v=play]'); click('#go'); __tick(3); o.play = [A.W.user.k, A.W.user.no, A.W.opt.skill.name, A.W.P.filter(q => !q.team && q.no === 4).length]; click('#btnPause'); click('#toMenu');
    click('#fTab [data-v=me]'); click('#tabMe .seg [data-p]'); o.back = [A.cfg.side, A.team.me === A.team.players[0].id]; put('[data-w=pos]', 'STL'); o.fore = [A.cfg.side, /패턴에서 연습/.test($('#tabMe').textContent)]; put('[data-w=pos]', 'LCB');
    /* 코치: 새 패턴을 그리고, 끌어 옮기고, 공 주인을 바꾸고, 자리마다 한마디를 적고, 저장. 넷이 찼으니 보관함으로 간다 */
    const vis = () => [...document.querySelectorAll('#menu > div[id^=tab]')].filter(q => !q.hidden).map(q => q.id).join(); o.menus = [vis()]; click('#fRole [data-v=coach]'); o.menus.push(vis(), [...document.querySelectorAll('#fTab button')].map(b => b.textContent).join('/'));
    const n0 = A.team.scenes.length; click('#tabPlan [data-a=new]'); __tick(1); o.edit = A.state; const E = () => A.coach.edit; put('[data-e=name]', '왼쪽 풀기'); click('#tools [data-i="1"]');
    const cv = $('#plan').getBoundingClientRect(), K = BU.Scene.keys(E().s.form), j = K.indexOf('LCB'), a = E().s.steps[1].us[j].slice(), s = Math.min(cv.width / 70, cv.height / 86), X = z => cv.left + cv.width / 2 + z * s, Y = v => cv.bottom - (v + 54) * s;
    __pt('pointerdown', 1, X(a[1]), Y(a[0])); __pt('pointermove', 1, X(a[1]) - 4 * s, Y(a[0]) - 3 * s); __pt('pointerup', 1, X(a[1]) - 4 * s, Y(a[0]) - 3 * s); const b = E().s.steps[1].us[j]; o.drag = [b[1] - a[1], b[0] - a[0]]; put('[data-e=say]', '센터백 말');
    click('#tools [data-a=plus]'); const lb = K.indexOf('LB'), l = E().s.steps[2].us[lb]; __pt('pointerdown', 1, X(l[1]), Y(l[0])); __pt('pointerup', 1, X(l[1]), Y(l[0])); click('#tools [data-a=ball]'); o.ball = [E().s.steps[2].b, $('#eInfo').textContent]; put('[data-e=say]', '벌려 받기'); put('[data-e=all]', '다 같이'); click('#tools [data-a=save]'); const N = saved().scenes[n0]; o.saved = [saved().scenes.length - n0, N.name, N.steps.length, JSON.stringify(N.steps[2].says), N.steps[1].says.LCB, saved().pick.length, /보관함에 저장/.test($('#eSay').textContent)]; click('#tools [data-a=flip]'); o.flip = E().s.me; click('#tools [data-a=close]');
    /* 보관함에서 꺼내기: 넷이 차면 막히고, 하나를 빼면 들어간다 */
    o.full = $('#tabPlan [data-on]').disabled; click('#tabPlan [data-off]'); click('#tabPlan [data-on="' + N.id + '"]'); click('#tabPlan [data-up="' + N.id + '"]'); o.pick = [saved().pick.length, saved().pick.indexOf(N.id), saved().scenes.length];
    /* 팀: 이름과 유니폼 */
    click('#fTab [data-v=team]'); put('[data-t=name]', '한강 <FC>'); click('#tabTeam [data-c="shirt.white"]'); o.kit = [Object.values(saved().kit).join(), $('#club').textContent, /빨간색·검은색/.test($('#tabTeam').textContent)]; click('#tabTeam [data-c="shorts.black"]'); o.kit.push(Object.values(saved().kit).join()); { const B = [...document.querySelectorAll('#tabTeam .sw button')].map(q => q.getBoundingClientRect()); o.swatch = Math.min(...B.map(q => Math.min(q.width, q.height))) >= 40; }
    /* 보내기 → 다른 폰에서 받기 */
    click('#fTab [data-v=share]'); click('#tabShare [data-a=team]'); const code = $('#tabShare textarea').value; o.code = code.length; click('#tabShare [data-a=all]'); const all = [...document.querySelectorAll('#tabShare .code textarea')][1].value, keepS = JSON.stringify(A.team.scenes);
    A.team.scenes.length = 0; A.team.pick.length = 0; A.team.players.splice(0, 9, BU.Skill.clean({ id: 'zz', name: '나', no: 9, pos: 'LCB' })); A.team.me = 'zz'; A.team.name = ''; click('#fRole [data-v=player]'); click('#fTab [data-v=pat]'); o.empty = [/아직 코치가 정한 패턴이 없습니다/.test($('#tabPat').textContent), !$('#tabPat [data-a=learn]')];
    const box = '#tabPat textarea'; $(box).value = code.slice(0, 200); click('#tabPat [data-a=in]'); o.cut = $('#tabPat [role=status]').textContent; $(box).value = code; click('#tabPat [data-a=in]'); o.in = [A.team.pick.length, A.team.name, A.team.players.map(q => q.name).join(), $('#tabPat').innerHTML.includes('<b>민수'), !!$('#tabPat [data-a=who]')];
    click('#tabPat [data-a=who]'); o.who = vis(); const min = A.team.players.find(q => q.name === '<b>민수'); click('#tabMe [data-p="' + min.id + '"]'); o.me = [A.team.players.map(q => q.name).join(), A.coach.as, A.cfg.side]; click('#tabMe [data-a=mine]'); const mine = $('#tabMe .code textarea').value; o.mine = BU.Team.decode(mine).players[0].name;
    /* 자리를 바꿔 익히기: 원과 말풍선이 나오고 시험에는 없다. 끝나면 기록이 남는다 */
    const hitOn = q => $('#tabPat ' + q).dispatchEvent(new MouseEvent('click', { bubbles: true })), run = () => { let k = 0; while (A.state === 'play' && k++ < 4000) { const W = A.W, sp = BU.Scene.spot(W), q = u(); if (sp && !(W.pass && W.pass.to === q.i)) { const d = BU.dist(q, sp); q.x += (sp.x - q.x) * Math.min(1, 0.08 / d); q.z += (sp.z - q.z) * Math.min(1, 0.08 / d); }
      if (W.ball.owner === q.i && !W.kick && W.t - W.ctrl.t0 > 0.7) { const m = BU.Scene.want(W); if (m) A.inp.kick = { foot: 'L', kind: 'short', target: m.i, point: m, firm: 0 }; } __tick(1); } };
    click('#fTab [data-v=pat]'); const s1 = A.team.scenes.find(q => q.id === 's2'); click('#tabPat [data-pat=s2]'); hitOn('[data-k=GK]'); o.gk = [$('#tabPat .who1 b').textContent, document.querySelectorAll('#tabPat .jobs li').length, document.querySelectorAll('#tabPat .pitch [data-k]').length]; click('#tabPat [data-a=learn]'); __tick(10); o.go = [A.state, A.W.user.k, A.W.user.no, !!A.spot || BU.dist(A.W.user, BU.Scene.spot(A.W)) < 0.9, $('#coach').hidden, $('#coachSay').textContent, $('#seq').textContent]; run();
    o.rev = [A.state, A.rev.scene && A.rev.scene.length, $('#rScene').hidden, $('#next').textContent, $('#again').textContent, $('#rTitle').textContent, $('#rNote').textContent, getComputedStyle($('#rGood').parentNode).display]; click('#rSteps button'); click('#next'); __tick(10); o.test = [A.state, A.W.user.k, !!A.spot, $('#coach').hidden, $('#seq').textContent]; run(); o.rec = [BU.Team.got(JSON.parse(localStorage.getItem('bu4r')), min.id, s1, 'GK').join(), $('#next').textContent, $('#again').textContent]; click('#rMenu'); o.back2 = [vis(), /시험 1번 가운데 1번 성공/.test($('#tabPat').textContent), $('#tabPat [data-k=GK]').children.length];
    /* 코치가 해 보는 것은 기록에 남지 않고, 선수의 코드를 넣으면 기록이 보인다 */
    const r0 = localStorage.getItem('bu4r'); click('#fRole [data-v=coach]'); click('#fTab [data-v=plan]'); click('#tabPlan [data-edit]'); click('#tools [data-a=try]'); __tick(5); o.trial = [A.state, A.set.trial]; run(); o.trial.push(/남기지 않습니다/.test($('#rNote').textContent), localStorage.getItem('bu4r') === r0); click('#rMenu'); o.trial.push(vis());
    click('#fTab [data-v=roster]'); const n9 = JSON.stringify([A.team.name, A.team.pick]); A.team.name = '다른'; $('#tabRoster textarea').value = code; click('#tabRoster [data-a=in]'); o.wrong = [/코치가 만든 팀 코드/.test($('#tabRoster [role=status]').textContent), A.team.name]; A.team.name = JSON.parse(n9)[0]; $('#tabPat textarea').value = mine; click('#tabPat [data-a=in]'); o.wrong.push(/선수가 코치에게 보내는 코드/.test($('#tabPat [role=status]').textContent)); $('#tabRoster textarea').value = mine; click('#tabRoster [data-a=in]'); o.roster = [/민수 선수의 정보와 연습 기록/.test($('#tabRoster').textContent), A.team.players.length, $('#tabRoster').innerHTML.includes('<b>민수')]; click('#fTab [data-v=share]'); const T2 = $('#tabShare details textarea'); T2.value = all; click('#tabShare details [data-a=in]'); o.all = [JSON.stringify(A.team.scenes.map(q => q.id).sort()) === JSON.stringify(JSON.parse(keepS).map(q => q.id).sort())];
    click('#fRole [data-v=player]'); click('#fTab [data-v=play]'); click('#go'); __tick(3); o.normal = [!!A.W.scene, $('#coach').hidden, ['red', 'black'].includes(A.W.opt.kit)]; return o; })()`);
  t('선수: 거리마다 10%씩 적고, 한 칸을 바꾸면 나머지가 맞춰지고, 0~100%를 넘지 않는다', r.n === 18 && r.r0 === '100%,100%,90%,80%,70%' && r.r1 === '100%,100%,50%,50%,50%' && r.r2 === '60%,60%,60%,0%' && String(r.r3) === '100%,0%' && String(r.sv) === '100,100,50,50,50' && r.size, JSON.stringify([r.r0, r.r1, r.r2, r.r3]));
  t('자리: 자유 연습은 포백과 중앙 미드필더만. 앞쪽 선수는 센터백 자리에서 시작하고 안내한다', r.sides === 'LB,LCB,RCB,RB,DM,CM' && String(r.fore) === 'LCB,true', r.sides + ' · ' + r.fore); t('선수: 여러 명을 두고, 고른 선수의 자리·번호·능력으로 경기한다', String(r.two) === '2,<b>민수,RB' && String(r.play) === 'RB,23,<b>민수,1' && String(r.back) === 'LCB,true', JSON.stringify([r.two, r.play, r.back]));
  t('메뉴: 선수와 코치가 따로 나뉘고, 한 번에 한 칸만 보인다', String(r.menus) === 'tabMe,tabPlan,패턴/팀/선수단/보내기', r.menus.join(' · '));
  t('패턴 그리기: 끌어서 옮기고, 공 주인을 바꾸고, 자리마다 한마디를 적고, 저장된다', r.edit === 'edit' && Math.abs(r.drag[0] + 4) < 0.6 && Math.abs(r.drag[1] - 3) < 0.6 && r.ball[0] === 'LB' && /LCB → LB/.test(r.ball[1]) && String(r.saved) === '1,왼쪽 풀기,3,{"*":"다 같이","LB":"벌려 받기"},센터백 말,4,true' && r.flip === 'RCB', JSON.stringify([r.drag, r.ball, r.saved]));
  t('패턴 고르기: 넷이 차면 막히고, 하나를 보관함으로 옮기면 다른 것이 들어간다. 지워지지 않는다', r.full && String(r.pick) === '4,2,5', JSON.stringify(r.pick));
  t('팀: 이름과 유니폼을 고르면 저장되고, 상대는 겹치지 않는 색에서만 나온다', String(r.kit) === 'white,white,white,한강 <FC>,true,white,black,white' && r.swatch && r.normal[2], JSON.stringify(r.kit));
  t('팀 코드: 잘린 코드는 이유를 말하고, 온전하면 패턴·팀·명단이 들어온다', r.empty.every(Boolean) && /잘렸습니다/.test(r.cut) && String(r.in) === '4,한강 <FC>,나,<b>민수,false,true', r.code + '글자 · ' + JSON.stringify(r.in)); t('내 이름 고르기: 쓰던 정보가 내 이름으로 옮겨지고 자리도 따라온다', r.who === 'tabMe' && String(r.me) === '<b>민수,RB,RB' && r.mine === '<b>민수', JSON.stringify(r.me));
  t('자리별 연습: 골키퍼 자리로 익히기, 원과 말풍선이 나오고 시험에는 없다', String(r.gk) === '내 자리 골키퍼,3,11' && String(r.go.slice(0, 5)) === 'play,GK,23,true,false' && /옆으로|→/.test(r.go[5]) && /익히기 · GK/.test(r.go[6]) && String(r.test) === 'play,GK,false,true,시험 · GK', JSON.stringify([r.gk, r.go, r.test]));
  t('자리별 연습: 끝나면 그림마다 돌아보고, 익히기 다음은 시험으로, 기록은 그 자리에 남는다', r.rev[0] === 'review' && r.rev[1] === 3 && !r.rev[2] && r.rev[3] === '시험 보기' && r.rev[4] === '한 번 더 익히기' && r.rev[5] === '패턴 완성' && /공을 만지지 않은 자리/.test(r.rev[6]) && r.rev[7] === 'none' && String(r.rec) === '1,1,1,한 번 더 시험,익히기로' && String(r.back2) === 'tabPat,true,4', JSON.stringify([r.rev, r.rec, r.back2]));
  t('코치: 해 본 것은 기록에 남지 않고 코치 메뉴로 돌아온다. 선수의 코드와 전체 코드를 받고, 방향이 다른 코드는 받지 않는다', String(r.trial) === 'play,true,true,true,tabPlan' && String(r.roster) === 'true,1,false' && r.all[0] && String(r.wrong) === 'true,다른,true', JSON.stringify([r.trial, r.roster, r.all, r.wrong])); t('패턴을 하고 나서도 자유 연습은 그대로다', !r.normal[0] && r.normal[1]); t('선수·코치 메뉴 점검 중 오류 없음', !errs.length, errs[0]); await close();
}
async function tilt(name, init, want, motion) {
  const { page: p, cdp, errs, close } = await open({ cfg: { tilt: null, press: 1 }, init, motion });
  const set = (b, g) => cdp.send('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta: b, gamma: g }); if (want === 'ok') await set(48, 0);
  await p.tap('#go'); const asked = await p.isVisible('#ask'); await p.tap('#askOn'); await p.waitForTimeout(1700);
  const st = await p.evaluate(() => [BU.app.state, BU.app.cfg.tilt, document.getElementById('askSay').textContent]);
  if (want !== 'ok') { t(`기울기를 못 쓰는 곳(${name})에서는 이유를 말하고 화면 끌기로 넘어간다`, asked && st[0] === 'menu' && st[1] === false && st[2].includes(want), st[2]); await p.tap('#askOff'); t('  그대로 시작된다', await p.evaluate(() => BU.app.state) === 'play'); return close(); }
  t('처음 한 번 묻고, 켜면 바로 시작한다', asked && st[0] === 'play' && st[1] === true);
  const at = async (b, g) => { await set(b, g); await p.waitForTimeout(250); return p.evaluate(() => { __tick(24); return [BU.app.eye.p * 180 / Math.PI, BU.app.eye.look * 180 / Math.PI]; }); };
  const base = await at(48, 0), flat = await at(28, 0), up = await at(62, 0), jit = await at(49.5, 0);
  t('눕히면 발밑, 세우면 앞쪽, 좌우는 그대로', flat[0] < base[0] - 20 && up[0] > base[0] + 7 && Math.abs(flat[1] - base[1]) < 0.5, `기준 ${base[0].toFixed(0)} · 눕힘 ${flat[0].toFixed(0)} · 세움 ${up[0].toFixed(0)}도`);
  t('2도 안쪽 손떨림에는 움직이지 않는다', Math.abs(jit[0] - base[0]) < 0.3, (jit[0] - base[0]).toFixed(2) + '도');
  await at(30, 0); await p.evaluate(() => { document.getElementById('btnPause').click(); document.getElementById('resume').click(); __tick(2); }); const re = await p.evaluate(() => BU.app.eye.p * 180 / Math.PI);
  t('자세를 바꾸고 이어서 하면 그 각도가 새 기준이 된다', Math.abs(re - base[0]) < 1.5, re.toFixed(1) + '도');
  await p.reload(); await p.waitForFunction(() => { window.__tick(); return window.BU && BU.app && document.getElementById('boot').hidden; }); await set(50, 0); await p.tap('#go'); await p.waitForTimeout(1600);
  t('다시 열어도 켜 둔 기울기로 바로 시작한다', await p.evaluate(() => BU.app.state === 'play' && BU.app.TC.tilt.live && !document.getElementById('ask').offsetParent));
  t('기울기 점검 중 오류 없음', !errs.length, errs[0]); await close();
}
async function fold() {
  const { page: p, errs, cdp, close } = await open({ cfg: { press: 1, full: true }, size: [411, 884] }); await p.tap('#go'); await p.waitForTimeout(250); const full = await p.evaluate(() => !!document.fullscreenElement);
  const size = (width, height) => cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
  await size(908, 359); await p.waitForTimeout(150); await p.evaluate(() => __tick(5)); t('전체 화면으로 시작하고, 가로로 고정되며 크기가 바뀌어도 멈추지 않는다', full && await p.evaluate(() => BU.app.state) === 'play');
  await p.evaluate(() => __tick(170));
  await size(411, 884); await p.waitForTimeout(150); const s = await p.evaluate(() => BU.app.state); await p.tap('#resume'); await p.evaluate(() => __tick(10));
  t('접으면 멈추고, 이어서 하면 접은 화면에서 계속된다', s === 'pause' && await p.evaluate(() => BU.app.state) === 'play' && !errs.length); 
  const kits = await p.evaluate(() => { const c = {}; for (let i = 0; i < 90; i++) { document.getElementById('toMenu').click(); document.getElementById('go').click(); const s = BU.app.set, k = s.kit; c[k] = c[k] || {}; c[k][s.opp] = (c[k][s.opp] || 0) + 1; } return c; });
  t('상대 유니폼은 빨강·흰색·검정이 고루 나오고 포메이션과 무관하다', Object.keys(kits).length === 3 && Object.values(kits).every(v => Object.keys(v).length === 3), JSON.stringify(kits)); await close();
}
(async () => {
  const app = () => { window.claude = { use: async n => n === 'permissions' ? { state: async () => 'unavailable', request: async () => {} } : null }; };
  const ALL = { gestures, defend, hands, layout, drill, minimap, coach, tilt: () => tilt('', null, 'ok'), none: () => tilt('센서 없음', null, '기울기 값이 들어오지 않습니다'), denied: () => tilt('허용 안 함', null, '허용되지 않았습니다', false), app: () => tilt('클로드 앱', app, '클로드 앱 안에서는'), fold }, only = process.argv.slice(2);       // 이름을 주면 그것만
  await Promise.all(Object.keys(ALL).filter(k => !only.length || only.includes(k)).map(k => ALL[k]()));
  console.log(`\n${pass} 통과 · ${fail} 실패`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); }); void D;
