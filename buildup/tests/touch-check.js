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
async function easy() {
  const { page: p, errs, close } = await open({ cfg: { press: 1, speed: 0.8, ctl: 'easy', tipDef: 9 } });
  const r = await p.evaluate(() => {
    const A = BU.app, D = 180 / Math.PI, o = {}, mid = s => { const q = document.querySelector(s).getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; }, w = BU.wrap;
    const start = () => { if (A.state === 'play') { document.getElementById('btnPause').click(); } if (A.state !== 'menu') document.getElementById('toMenu').click(); document.getElementById('go').click(); __tick(5); A.W.script = { at: 1e9, dead: 1e9 }; }, u = () => A.W.user;
    const give = foot => { const W = A.W, q = u(); W.script = null; W.pass = null; W.kick = null; W.ball.owner = q.i; W.ball.x = q.x + 0.5; W.ball.z = q.z; W.ball.vx = W.ball.vz = W.ball.y = W.ball.vy = 0; W.ctrl = { p: q.i, foot, t0: W.t - 2, settle: W.t - 1, state: 'feet', heavy: false, shiftT: 0 }; W.cur = null; for (const m of W.oppList) { m.x = 45; } };
    const swipe = d => { __pt('pointerdown', 2, 560, 300); for (let i = 1; i <= 5; i++) { __pt('pointermove', 2, 560 + d * 18 * i, 302); __tick(1); } __pt('pointerup', 2, 560 + d * 90, 302); };
    start(); const z = document.getElementById('zone').getBoundingClientRect(), sx = z.left + 90, sy = z.bottom - 120;
    /* 왼손: 조금만 밀어도 이동. 몸은 돌지 않는다 */
    A.eye.look = 0; u().yaw = 0; let x0 = u().x, y0 = u().yaw; __pt('pointerdown', 1, sx, sy); __pt('pointermove', 1, sx, sy + 26); __tick(50); o.left = [u().x - x0, w(u().yaw - y0) * D]; __pt('pointerup', 1, sx, sy + 26); __tick(20);
    /* 쓸기: 어깨 너머를 보고 몸이 그쪽으로 반쯤 열린다. 우리 골문 쪽으로 돌게 되는 쪽이면 몸은 그대로 */
    const at = (bx, bz) => { const W = A.W; W.ball.x = u().x + bx; W.ball.z = u().z + bz; const q = W.P[W.ball.owner]; q.x = W.ball.x; q.z = W.ball.z; u().yaw = A.eye.look = BU.yawTo(u(), W.ball); __tick(2); };
    u().z = 0; u().x = -30; at(-1, -12); swipe(1); let mx = 0; for (let i = 0; i < 20; i++) { __tick(1); mx = Math.max(mx, Math.abs(w(A.eye.yaw - A.eye.look)) * D); } __tick(60); o.open = [mx, u().yaw * D, w(A.eye.yaw - BU.yawTo(u(), A.W.ball)) * D];
    start(); u().z = 0; u().x = -30; at(-1, -12); y0 = u().yaw; swipe(-1); __tick(60); o.shut = w(u().yaw - y0) * D;
    /* 받기 전: 길게 눌러도 논스톱이 되지 않는다. 안 밀고 받으면 발밑에 선다 */
    let [bx, by] = mid('#acts [data-foot=L][data-kind=short]'); __pt('pointerdown', 3, bx, by); __tick(50); o.hold = [A.trap, A.oneKick]; __pt('pointerup', 3, bx, by);
    { const W = A.W; W.script = null; for (const m of W.oppList) m.x = 45; u().yaw = -0.6; W.ball.owner = -1; W.ball.x = u().x + 1; W.ball.z = u().z - 9; W.ball.vx = -1; W.ball.vz = 9; W.pass = { to: u().i, from: 0, t0: W.t, x0: W.ball.x, offside: [], next: W.t + 9 }; o.tempo = [A.tempo]; __tick(20); o.tempo.push(A.tempo); for (let i = 0; i < 160 && W.ball.owner !== u().i; i++) __tick(1); const v = W.inv[W.inv.length - 1]; o.recv = v && v.rec && [v.rec.foot, v.rec.auto, v.rec.touch]; __tick(150); o.tempo.push(A.tempo); }
    /* 공이 있을 때: 빨리 끌어도 시선이 되돌아가지 않는다 */
    start(); give('R'); A.eye.look = 0; __tick(1); swipe(1); __tick(30); o.stay = w(A.eye.yaw) * D;
    /* 톡 눌러 고른 동료는 조금 돌려 봐도 그대로고, 크게 돌리면 풀린다 */
    start(); give('R'); { const W = A.W, m = W.usList.find(q => q.lab === 'DM'), n = W.usList.find(q => q.lab === 'RW'); m.x = u().x + 14; m.z = u().z - 1; n.x = u().x + 20; n.z = u().z + 5; A.eye.look = 0; A.eye.pitch = -0.07; __tick(1); const q = __V.project(m.x, 1.1, m.z), vw = document.getElementById('view').getBoundingClientRect(); __pt('pointerdown', 2, q.x * vw.width, q.y * vw.height); __tick(3); __pt('pointerup', 2, q.x * vw.width, q.y * vw.height); __tick(20); A.eye.look = BU.yawTo(u(), n); __tick(2); o.lock = [A.lock === m.i, A.aim.target === m.i];
      __pt('pointerdown', 2, 430, 200); for (let i = 1; i < 30; i++) { __pt('pointermove', 2, 430 + i * 8, 200); __tick(1); } o.free = A.lock; __pt('pointerup', 2, 670, 200); }
    /* 강도: 엄지가 25px 밀려도 보통, 위 50 강, 아래 100 약(취소 없음). 옆으로 밀려도 겨냥은 그대로 */
    const kick = (dx, dy) => { if (A.state !== 'play' || A.W.phase !== 'live') start(); start(); give('R'); A.eye.look = 0.2; __tick(1); const [x, y] = mid('#acts [data-foot=R][data-kind=short]'); __pt('pointerdown', 3, x, y); __tick(2); __pt('pointermove', 3, x + dx, y - dy); __tick(2); const lk = A.eye.look; __pt('pointerup', 3, x + dx, y - dy); __tick(1); const k = A.W.kick; return k ? [k.firm || 0, Math.abs(lk - 0.2) < 0.02] : null; };
    o.pw = [kick(25, 25), kick(0, 50), kick(0, -100)];
    /* 뺏긴 뒤: 오른손을 쓰지 않아도 고개가 공을 따라가고 몸은 반쯤 열린다 */
    start(); { const W = A.W, q = W.oppList.find(m => m.g === 'ST'); W.script = null; u().x = -30; u().yaw = 0; A.eye.look = 1.4; q.x = u().x + 7; q.z = u().z - 2; W.ball.x = q.x - 0.5; W.ball.z = q.z; W.ball.owner = -1; W.pass = null; W.ctrl = null; W.result = { kind: 'turnover', t: W.t, by: q.i, on: -1, x: q.x, z: q.z, behind: 0 }; BU.TR.start(W, q.i); __tick(45); o.def = [w(A.eye.yaw - BU.yawTo(u(), W.ball)) * D, Math.abs(w(u().yaw - BU.yawTo(u(), W.ball))) * D]; }
    return o;
  });
  const n = v => v.map(x => typeof x === 'number' ? x.toFixed(1) : String(x)).join(' / ');
  t('쉬운 조작 · 왼손: 조금만 밀어도 움직이고 몸은 돌지 않는다', r.left[0] < -0.6 && Math.abs(r.left[1]) < 6, n(r.left));
  t('쉬운 조작 · 쓸기: 어깨 너머를 보고, 몸이 그쪽으로 반쯤 열리고, 시선은 공으로 돌아온다', r.open[0] > 80 && r.open[1] > -60 && r.open[1] < -15 && Math.abs(r.open[2]) < 6, n(r.open));
  t('쉬운 조작 · 우리 골문 쪽으로 쓸면 확인만 하고 몸은 열지 않는다', Math.abs(r.shut) < 4, r.shut.toFixed(1)); t('쉬운 조작 · 발 버튼을 길게 눌러도 받을 발일 뿐이다', r.hold[0] === 'L' && r.hold[1] === null);
  t('쉬운 조작 · 고른 발로 받고, 밀지 않으면 발밑에 세운다', r.recv && r.recv[0] === 'L' && r.recv[1] === false && r.recv[2] === null, String(r.recv)); t('쉬운 조작 · 공이 올 때 느려졌다가 돌아온다', r.tempo[1] < 0.75 && r.tempo[2] > 0.95, n(r.tempo));
  t('쉬운 조작 · 공이 있을 때는 빨리 끌어도 본 쪽에 머문다', r.stay > 25, r.stay.toFixed(0)); t('쉬운 조작 · 톡 누른 동료가 고정되고 크게 돌리면 풀린다', r.lock[0] && r.lock[1] && r.free === -1);
  t('쉬운 조작 · 강도: 밀림은 무시, 위 강, 아래 약, 취소 없음', JSON.stringify(r.pw) === '[[0,true],[1,true],[-1,true]]', JSON.stringify(r.pw)); t('쉬운 조작 · 뺏긴 뒤 고개는 공을 따라가고 몸은 반쯤 열린다', Math.abs(r.def[0]) < 12 && r.def[1] > 22 && r.def[1] < 60, n(r.def)); t('쉬운 조작 점검 중 오류 없음', !errs.length, errs[0]); await close();
}
async function drill() {
  const L = await Promise.all([[750, 756], [908, 359], [411, 846]].map(async size => {
    const { page: p, errs, close } = await open({ size, cfg: { ctl: 'easy', drill: false, tilt: null, speed: 0.8, len: 1 } });
    const r = await p.evaluate(() => {
      const A = BU.app, o = { say: [] }, w = BU.wrap, mid = s => { const q = document.querySelector(s).getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; }, vis = s => document.querySelector(s).getBoundingClientRect().width > 0;
      document.getElementById('go').click(); __tick(3); o.ask = !document.getElementById('ask').hidden; o.on = !!A.drill && vis('#coach');
      const R = s => { const q = document.querySelector(s).getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; }, C = R('#coach'); o.hit = ['#seq', '#btnPause', '#map', '#body', '#stick', '#acts'].filter(s => { const q = R(s); return C[0] < q[2] && C[2] > q[0] && C[1] < q[3] && C[3] > q[1]; }); o.fit = C[0] >= 0 && C[2] <= innerWidth;
      const step = () => { const i = A.drill ? A.drill.i : 9; o.say.push(document.getElementById('coachSay').textContent); return i; }, wait = f => { let k = 0; while (!f() && k++ < 1500) __tick(1); return k < 1500; }, z = document.getElementById('zone').getBoundingClientRect(), sx = z.left + 90, sy = z.bottom - 100, vx = innerWidth * 0.6, vy = innerHeight * 0.55;
      step(); __pt('pointerdown', 1, sx, sy); let k = 0; while (A.drill.i === 0 && !A.drill.ok && k++ < 600) { const u = A.W.user, a = w(BU.yawTo(u, A.drill.ring) - A.eye.look); __pt('pointermove', 1, sx + Math.sin(a) * 60, sy - Math.cos(a) * 60); __tick(1); } __pt('pointerup', 1, sx, sy); o.s0 = wait(() => A.drill.i === 1); step();
      __pt('pointerdown', 2, vx, vy); for (let i = 1; i < 36; i++) { __pt('pointermove', 2, vx + i * 4, vy); __tick(1); } __pt('pointerup', 2, vx + 140, vy); o.s1 = wait(() => A.drill.i === 2); step();
      __pt('pointerdown', 2, vx, vy); for (let i = 1; i < 6; i++) { __pt('pointermove', 2, vx + i * 18, vy); __tick(1); } __pt('pointerup', 2, vx + 90, vy); o.s2 = wait(() => A.drill.i === 3); step();
      __tick(120); o.hold = A.W.ball.owner >= 0; for (let n = 0; n < 4 && A.drill && A.drill.i === 3; n++) { const [x, y] = mid('#acts [data-foot=R][data-kind=short]'); __pt('pointerdown', 3, x, y); __tick(4); __pt('pointerup', 3, x, y); o.s3 = wait(() => A.drill.i === 4 || (!A.drill.sent && !A.drill.ok && A.drill.i === 3)); } o.s3 = A.drill.i === 4; step();
      const m = A.W.usList.filter(q => !q.user && q.g !== 'GK').sort((a, b) => BU.dist(a, A.W.user) - BU.dist(b, A.W.user))[0]; for (let i = 0; i < 200 && A.drill && A.drill.i === 4 && !A.drill.ok; i++) { A.eye.look = BU.yawTo(A.W.user, m); if (i % 40 === 10) { const [x, y] = mid('#acts [data-foot=R][data-kind=short]'); __pt('pointerdown', 3, x, y); __tick(3); __pt('pointerup', 3, x, y); } __tick(1); }
      o.s4 = wait(() => !A.drill); __tick(3); o.after = [A.state, document.getElementById('coach').hidden, document.getElementById('seq').textContent, JSON.parse(localStorage.getItem('bu4')).drill, A.W.press];
      document.getElementById('btnPause').click(); document.getElementById('toMenu').click(); document.getElementById('go').click(); __tick(2); o.again = !A.drill && A.state === 'play';
      document.getElementById('btnPause').click(); document.getElementById('toMenu').click(); document.getElementById('goDrill').click(); __tick(2); o.menu = !!A.drill; document.getElementById('skip').click(); __tick(2); o.skip = !A.drill && A.state === 'play' && A.W.opt.easy; return o;
    }); await close(); return Object.assign(r, { size, errs });
  }));
  t('조작 연습: 처음 시작하면 기울기를 묻지 않고 바로 열린다', L.every(r => !r.ask && r.on)); t('조작 연습: 손짓을 해낼 때마다 다섯 단계를 지나간다', L.every(r => r.s0 && r.s1 && r.s2 && r.hold && r.s3 && r.s4), JSON.stringify(L.map(r => [r.s0, r.s1, r.s2, r.hold, r.s3, r.s4].map(Number).join(''))));
  t('조작 연습: 끝나면 고른 압박으로 경기가 시작되고, 다음에는 다시 나오지 않는다', L.every(r => r.after[0] === 'play' && r.after[1] && /시퀀스 1/.test(r.after[2]) && r.after[3] === true && r.again), JSON.stringify(L[0].after)); t('조작 연습: 메뉴에서 다시 할 수 있고 건너뛸 수 있다', L.every(r => r.menu && r.skip));
  t('조작 연습: 안내가 다른 표시와 겹치지 않고 화면 안에 있다', L.every(r => !r.hit.length && r.fit), JSON.stringify(L.map(r => r.hit))); t('조작 연습 중 오류 없음', L.every(r => !r.errs.length), (L.find(r => r.errs.length) || { errs: [] }).errs[0]);
}
async function minimap() {
  const L = await Promise.all([[750, 756], [908, 359], [411, 846], [984, 760]].map(async size => {
    const { page: p, errs, close } = await open({ size, cfg: { press: 2, speed: 1, tipDef: 9, len: 8 } });
    const r = await p.evaluate(() => {
      const A = BU.app, o = { lo: 1, hi: 0, labs: new Set(), def: 0 }, cv = document.getElementById('map'), R = s => { const q = document.querySelector(s).getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; };
      document.getElementById('go').click();
      for (let n = 0; n < 8; n++) { for (let i = 0; i < 1500 && A.state === 'play'; i++) { __tick(1); if (A.state !== 'play') break; o.labs.add(A.mapPts.map(q => q.lab + q.n).sort().join()); if (A.W.def) o.def++; for (const q of A.mapPts) { o.lo = Math.min(o.lo, q.x, q.y); o.hi = Math.max(o.hi, q.x, q.y); } } if (A.state === 'review' && n < 7) document.getElementById('next').click(); }
      if (A.state !== 'play') document.getElementById('again').click(); __tick(30); const W = A.W, M = R('#map');
      o.hit = ['#seq', '#btnPause', '#toast', '#body', '#state', '#stick', '#acts', '#callL', '#callR'].filter(s => { const q = R(s); return M[0] < q[2] && M[2] > q[0] && M[1] < q[3] && M[3] > q[1]; });
      const shot = () => { A.drawMap(0); return cv.toDataURL(); }, a = shot(); for (const q of W.oppList) { q.x += 9; q.z = -q.z; } o.opp = shot() === a;
      for (const q of W.usList) if (q.g !== 'CB' && q.g !== 'FB') { q.x += 5; } o.others = shot() === a; W.usList.find(q => q.lab === 'RB').x -= 4; o.line = shot() !== a;
      A.cfg.map = false; __tick(1); o.off = getComputedStyle(cv).display === 'none'; o.labs = [...o.labs]; return o;
    }); await close(); return Object.assign(r, { size, errs });
  }));
  t('미니맵에 포백 네 명이 등번호로 언제나 다 들어온다', L.every(r => r.labs.length === 1 && r.labs[0] === 'LB3,LCB4,RB2,RCB5' && r.lo > 0.03 && r.hi < 0.97) && L.some(r => r.def > 20), L.map(r => `${r.size.join('x')} ${r.lo.toFixed(2)}~${r.hi.toFixed(2)}`).join(' · '));
  t('미니맵은 상대 자리에 따라 달라지지 않는다 (포메이션 비공개)', L.every(r => r.opp && r.others && r.line)); t('미니맵이 버튼·알림·몸 그림과 겹치지 않는다', L.every(r => !r.hit.length), JSON.stringify(L.map(r => r.hit)));
  t('미니맵을 끌 수 있고 오류가 없다', L.every(r => r.off && !r.errs.length), (L.find(r => r.errs.length) || { errs: [] }).errs[0]);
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
  await Promise.all([gestures(), defend(), easy(), drill(), minimap(), tilt('', null, 'ok'), tilt('센서 없음', null, '기울기 값이 들어오지 않습니다'), tilt('허용 안 함', null, '허용되지 않았습니다', false), tilt('클로드 앱', () => { window.claude = { use: async n => n === 'permissions' ? { state: async () => 'unavailable', request: async () => {} } : null }; }, '클로드 앱 안에서는'), fold()]);
  console.log(`\n${pass} 통과 · ${fail} 실패`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); }); void D;
