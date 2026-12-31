/* 요구사항 검증: node buildup/tests/run.js
 * 화면 없이 엔진을 돌려, 사용자가 요구한 일곱 가지가 실제 동작으로 지켜지는지 본다. */
'use strict';
const fs = require('fs'), path = require('path'), { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const BU = require('./load.js'), bot = require('./bot.js'), T = BU.T, { DEG, wrap, dist, yawTo } = BU;

function play(o, style, each) {
  const W = BU.create(o), inp = BU.emptyInput(), B = bot(style); let n = 0;
  while (W.phase !== 'done' && n++ < 3600) { B(W, inp); BU.step(W, 1 / 60, inp); if (each) each(W, n); }
  return W;
}
/* ---- 통계 묶음은 작업 스레드에서 나눠 돌린다 */
const JOBS = {
  skill({ style, press, forms, seeds }) {
    const r = { n: 0, ok: 0, lost: 0, inv: 0, ended: 0, bad: [], txt: [] };
    for (const form of T.FORMS) for (const oppForm of forms) for (let s = 0; s < seeds; s++) {
      const W = play({ form, oppForm, side: s % 2 ? 'LCB' : 'RCB', press, seed: s * 977 + 13 }, bot[style], X => {
        for (const p of X.P) if (!isFinite(p.x + p.z + p.yaw + p.vx) || Math.abs(p.x) > 54 || Math.abs(p.z) > 36) r.bad.push('선수 ' + p.k + ' ' + p.x + ',' + p.z);
        if (!isFinite(X.ball.x + X.ball.z + X.ball.y) || BU.hyp(X.ball.vx, X.ball.vz) > 32) r.bad.push('공');
      });
      r.n++; r.inv += W.inv.length; if (W.phase === 'done' && W.result) r.ended++; if (W.result && W.result.kind === 'success') r.ok++;
      if (W.result && W.result.kind === 'success' && !(W.result.behind >= 6 || (W.result.behind >= 2 && W.result.x > 13))) r.bad.push('성공 기준 ' + JSON.stringify(W.result));
      const l = W.inv[W.inv.length - 1]; if (l && l.res && ['tackled', 'int', 'deflect', 'spill', 'duel', 'out'].includes(l.res.kind) && W.result.kind !== 'success') r.lost++;
      const v = BU.review(W); r.txt.push([W.inv.length, v.good.length, v.bad.length, JSON.stringify(v)]);
    }
    r.bad = r.bad.slice(0, 3); return r;
  },
  def({ kind, style, press, n }) {
    const D = require('./defbot.js'), r = { n: 0, held: 0, bad: 0, err: [], dur: [], txt: [], how: {}, drift: 0, run: 0, off: 0, foot: { L: 0, R: 0 }, score: 0 };
    for (let s = 0; s < n; s++) {
      const [W, inp] = D.scene(kind, s, press); let k = 0;
      while (W.phase !== 'done' && k++ < 900) { if (W.phase === 'def') D.styles[style](W, inp); BU.step(W, 1 / 60, inp); const o = W.phase === 'def' && W.ball.owner >= 0 && W.P[W.ball.owner]; if (o && BU.hyp(o.vx, o.vz) > 3) { r.run++; if (BU.dist(o, W.ball) > 0.55) r.off++; } for (const p of W.P) if (!isFinite(p.x + p.z + p.yaw) || Math.abs(p.x) > 54 || Math.abs(p.z) > 36) r.err.push('선수'); }
      const d = W.def; r.n++; if (!d.out) { r.err.push('끝나지 않음'); continue; }
      if (['won', 'delay', 'block', 'clear'].includes(d.out.kind)) r.held++; if (['shot', 'danger'].includes(d.out.kind)) r.bad++;
      r.dur.push(d.out.t - d.t0); if (d.out.kind === 'shot') r.how[d.out.how] = (r.how[d.out.how] || 0) + 1; else if (W.ball.owner >= 0 && W.P[W.ball.owner].team === 1) r.drift = Math.max(r.drift, BU.hyp(W.ball.x - d.out.x, W.ball.z - d.out.z)); d.lunges.forEach(l => r.foot[l.foot]++); const v = BU.review(W).def; r.score += v.score / n; r.txt.push([v.good.length, v.bad.length, [v.title, v.line].concat(v.good.concat(v.bad).flatMap(g => [g.title, g.text, g.fix || ''])).join(' | ')]);
    } return r;
  },
  shape({ oppForm }) {
    const pr = {}; let n0 = 0, piv = 0, front = 0, cb = 0;
    for (const form of T.FORMS) for (let s = 0; s < 10; s++) play({ form, oppForm, side: s % 2 ? 'LCB' : 'RCB', press: 2, seed: s * 31 + 5 }, { delay: 0.9 }, (W, n) => {
      if (W.phase !== 'live' || W.ball.owner !== W.user.i || n % 6) return; n0++;
      const q = W.P[W.presser]; if (q) pr[q.g] = (pr[q.g] || 0) + 1;
      const pv = W.usList.filter(p => p.g === 'PIV').sort((a, b) => dist(a, W.ball) - dist(b, W.ball))[0]; piv += BU.nearest(W.oppList, pv).d;
      cb += BU.nearest(W.oppList, W.usList.find(p => p.g === 'CB' && !p.user)).d; front += W.oppList.filter(q => q.g !== 'GK' && q.x < W.ball.x + 14).length;
    });
    for (const k in pr) pr[k] /= n0; return { pr, piv: piv / n0, front: front / n0, cb: cb / n0 };
  }
};
if (!isMainThread) { parentPort.postMessage(JOBS[workerData.job](workerData.arg)); return; }
const run = (job, arg) => new Promise((ok, no) => { const w = new Worker(__filename, { workerData: { job, arg } }); w.on('message', ok); w.on('error', no); });

let pass = 0, fail = 0;
const t = (name, cond, info) => { if (cond) pass++; else fail++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (info ? '  — ' + info : '')); };
const src = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const LABELS = ['ST', 'LW', 'RW', 'AM', 'CM', 'DM', 'LB', 'LCB', 'RCB', 'RB', 'GK'];

(async () => {
  /* 1. 11대11 · 모두 움직인다 */
  let ok = true, lab = true, num = true, blank = true, four = true;
  for (const form of T.FORMS) for (const oppForm of T.FORMS) for (const side of ['LCB', 'RCB']) {
    const W = BU.create({ form, oppForm, side, press: 2, seed: 5 });
    if (W.usList.length !== 11 || W.oppList.length !== 11) ok = false;
    if (W.usList.some(p => !LABELS.includes(p.lab))) lab = false;
    if (new Set(W.usList.map(p => p.no)).size !== 11 || new Set(W.oppList.map(p => p.no)).size !== 11) num = false;
    if (W.oppList.some(p => p.lab)) blank = false;
    if (W.user.no !== 4 || W.user.k !== side || W.user.lab !== side) four = false;
  }
  t('1  포메이션 9조합 모두 11대11', ok);
  t('5  이름표는 요청한 11종만 쓴다', lab); t('5  등번호가 팀 안에서 겹치지 않는다', num); t('5  나는 4번이고 고른 쪽 센터백이다', four);
  t('4  상대 선수에게는 포지션 이름표가 없다', blank);
  for (const form of T.FORMS) {
    const zs = side => { const W = BU.create({ form, oppForm: '442', side: 'LCB', press: 2, seed: 9, source: 'RCB' }); W.ball.owner = -1; W.script = null; const z = side * 24; const inp = BU.emptyInput(); W.pass = null; for (let i = 0; i < 240; i++) { W.ball.x = -20; W.ball.z = z; W.ball.vx = W.ball.vz = 0; W.focus.x = -20; W.focus.z = z; if (i % 6 === 0) T.defendThink(W); if (i % 15 === 0) W.usList.forEach(p => { if (!p.user) { p.run = null; T.attackThink(W, p); } }); W.P.forEach(p => { if (p.user) return; p.x += (p.tx - p.x) * 0.05; p.z += (p.tz - p.z) * 0.05; }); } return W.P.map(p => p.z); };
    const L = zs(-1), R = zs(1), d = R.map((v, i) => v - L[i]), us = d.slice(0, 11).filter((_, i) => T.ATTACK[form][i].k !== 'LCB' && T.ATTACK[form][i].g !== 'FB' && T.ATTACK[form][i].g !== 'W' && T.ATTACK[form][i].g !== 'GK'), op = d.slice(12);
    t(`1  ${form}: 공이 왼쪽→오른쪽이면 우리 중앙 선수도 상대 10명도 따라 옮긴다`, us.every(v => v > 1) && op.filter(v => v > 3).length >= 9, `우리 평균 ${(us.reduce((a, b) => a + b) / us.length).toFixed(1)}m · 상대 평균 ${(op.reduce((a, b) => a + b) / op.length).toFixed(1)}m`);
  }

  /* 3. 발과 몸 */
  const fit = (f, d) => BU.footFit(f, 'short', d * DEG); let mir = true; for (let d = -180; d <= 180; d += 5) if (Math.abs(fit('R', d).fit - fit('L', -d).fit) > 0.02) mir = false;
  t('3  왼발과 오른발의 각도 범위는 서로 거울이다', mir);
  t('3  오른발은 왼쪽(몸을 가로지르는 쪽), 왼발은 오른쪽이 편하다', fit('R', -45).fit === 1 && fit('L', 45).fit === 1 && fit('R', 45).fit < 0.6 && fit('L', -45).fit < 0.6);
  const far = BU.touchPlan('R', -60 * DEG, 50 * DEG, 11), near = BU.touchPlan('L', -60 * DEG, 50 * DEG, 11);
  t('3  왼쪽에서 온 공: 오른발이 먼 발이고 반대쪽으로 더 빨리 나간다', far.far === true && near.far === false && near.settle > far.settle + 0.15, `${far.settle.toFixed(2)}초 대 ${near.settle.toFixed(2)}초`);
  const good = BU.kickPlan('L', 'short', 50 * DEG, { ballFoot: 'L', pressDist: 5 }), poor = BU.kickPlan('R', 'short', 90 * DEG, { ballFoot: 'L', pressDist: 5 });
  t('3  맞지 않는 발은 준비가 길고 부정확하다', poor.wind > good.wind + 0.3 && poor.sigma > good.sigma, `${good.wind.toFixed(2)}초 대 ${poor.wind.toFixed(2)}초`);

  /* 6. 왼발 롱패스는 있지만 오른발보다 짧고 부정확하다 (요구가 바뀌었다) */
  { const l = BU.kickPlan('L', 'long', 0, {}), r = BU.kickPlan('R', 'long', 0, {}); t('6  왼발 롱패스는 오른발보다 준비가 길고 부정확하고 짧다', l && l.sigma > r.sigma * 1.5 && l.wind > r.wind && BU.FOOT.L.long.range < BU.FOOT.R.long.range, `오차 ${l.sigma.toFixed(1)}도 대 ${r.sigma.toFixed(1)}도`); }
  {
    const W = BU.create({ form: '4231', oppForm: '442', side: 'LCB', press: 1, seed: 21 }), inp = BU.emptyInput(); W.script = null; W.ball.owner = W.user.i; W.ctrl = { p: W.user.i, foot: 'L', t0: 0, settle: 0, state: 'feet', heavy: false };
    inp.look = 0;
    inp.kick = { foot: 'R', kind: 'long', target: 10, point: { x: 0, z: 0 }, firm: false }; for (let i = 0; i < 90 && W.ball.owner === W.user.i; i++) BU.step(W, 1 / 60, inp);
    t('6  오른발 롱킥은 공이 뜬다', W.ball.owner < 0 && W.pass && W.pass.kind === 'long' && W.ball.vy > 3);
  }

  /* 공 속도: 숏패스는 받는 발에 초속 9m 안팎으로 닿는다 */
  { const D = [10, 16, 22], q = D.map(d => { const v = BU.groundSpeed(d, BU.arrive(0)); return [v, BU.timeForRoll(v, d)]; }); t('숏패스는 굴러서 10m 를 1초 안에, 16m 를 1.5초 안에 간다', q[0][1] < 1 && q[1][1] < 1.5 && q.every(v => v[0] < BU.FOOT.R.short.vmax), D.map((d, i) => `${d}m ${(q[i][0] * 3.6).toFixed(0)}km/h ${q[i][1].toFixed(2)}초`).join(' · ')); }
  /* 달리기: 조기축구 수준. 누구도 시속 24.5km 를 넘지 않고, 상대가 압박하러 갈 때는 시속 17~22km 를 낸다 */
  { let mx = 0; const pk = []; for (let s2 = 0; s2 < 12; s2++) { let cur = -1, p = 0; play({ form: T.FORMS[s2 % 3], oppForm: T.FORMS[(s2 / 3 | 0) % 3], side: 'LCB', press: 2, seed: s2 * 977 + 13 }, bot.GOOD, X => { for (const q of X.P) if (!q.user) mx = Math.max(mx, BU.hyp(q.vx, q.vz)); const q = X.P[X.presser], on = X.phase === 'live' && q && q.go; if (!on || q.i !== cur) { if (p > 3) pk.push(p); p = 0; cur = on ? q.i : -1; } if (on) p = Math.max(p, BU.hyp(q.vx, q.vz)); }); }
    const mid = pk.sort((a, b) => a - b)[pk.length >> 1] * 3.6; t('상대와 동료의 달리기는 조기축구 수준이다', mx * 3.6 < 24.5 && mid > 17 && mid < 22, `최고 ${(mx * 3.6).toFixed(1)}km/h · 압박 한 번의 최고(가운데 값) ${mid.toFixed(1)}km/h`); }
  /* 공 달라고 부르기 */
  {
    /* 동료 하나가 공을 갖고 있고, 스스로는 아직 줄 생각이 없다(decide). 나는 14m 옆. near = 내게 붙은 상대까지의 거리, block = 길목의 상대 */
    const ask = ({ call = 1, near = 0, block = 0, after, tap }) => {
      const W = BU.create({ form: '4231', oppForm: '442', side: 'LCB', press: 2, seed: 5 }), inp = BU.emptyInput(), u = W.user, m = W.usList.find(p => p.k === 'RCB'); W.script = null; W.pass = null; u.x = -32; u.z = -8; m.x = -32; m.z = 6; m.yaw = 0; W.ball.owner = m.i; W.ball.x = m.x + 0.5; W.ball.z = m.z; W.ctrl = { p: m.i, foot: 'R', t0: W.t, settle: W.t, state: 'feet', heavy: false };
      const hold = () => { for (const p of W.P) if (p !== u && p !== m) { p.x = p.team ? 30 : 34; p.z = -30 + p.i * 2.6; p.vx = p.vz = 0; p.think = 9; } const L = W.oppList; if (near) { L[9].x = u.x + near; L[9].z = u.z + 0.2; } if (block) { L[8].x = -32; L[8].z = -1; } u.x = m.x = -32; u.z = -8; m.z = 6; m.decide = W.t + 9; };
      hold(); let t0 = null; if (call) inp.call = true; for (let i = 0; i < 260 && !W.pass; i++) { if (tap && i % 6 === 0) inp.call = true; if (after && W.t > 1.2) after(W, () => { near = block = 0; }); W.nextDef = W.t + 9; BU.step(W, 1 / 60, inp); hold(); if (i === 0) t0 = W.t; }
      return { W, at: W.pass && W.pass.to === u.i ? W.t - t0 : null, to: W.pass && W.P[W.pass.to].k, called: W.pass && W.pass.called, why: W.log.filter(e => e.type === 'deaf').map(e => e.why).join() };
    };
    const go = ask({}), quiet = ask({ call: 0 }), lane = ask({ block: 1 }), mark = ask({ near: 1.2 }), later = ask({ block: 1, after: (W, free) => free() }), tapped = ask({ tap: 1 });
    t('부르기: 길이 열려 있으면 1초 안에 나에게 준다. 부르지 않으면 그대로 들고 있다', go.at != null && go.at < 1 && go.called && !quiet.to && tapped.at != null && tapped.at < 1, `부르면 ${go.at && go.at.toFixed(2)}초`);
    t('부르기: 길이 막히거나 상대가 붙어 있으면 주지 않고 까닭을 한 번 알린다', lane.at == null && lane.why === 'lane' && mark.at == null && mark.why === 'mark', JSON.stringify([lane.why, mark.why]));
    t('부르기: 3초 안에 길이 열리면 그때 준다', later.at != null && later.at > 1.1 && later.at < 3 && later.why === 'lane', later.at && later.at.toFixed(2) + '초');
    const W = go.W, own = BU.create({ form: '4231', oppForm: '442', side: 'LCB', press: 1, seed: 21 }); own.script = null; own.ball.owner = own.user.i; own.ctrl = { p: own.user.i, foot: 'L', t0: 0, settle: 0, state: 'feet', heavy: false }; const mine = BU.canCall(own), i2 = BU.emptyInput(); i2.call = true; BU.step(own, 1 / 60, i2);
    t('부르기: 공이 이미 내게 오고 있거나 내가 가졌을 때는 부를 수 없다', !BU.canCall(W) && !mine && !own.call && !i2.call);
    const Z = BU.Scene, sc = Z.library('4231')[0], me = sc.steps[1].b, turn = as => { const X = BU.create({ scene: sc, as, press: 2, seed: 7, skill: BU.Skill.BASE, calm: true }), inp = BU.emptyInput(), r = { can: BU.canCall(X), at: null }; const q = Z.spot(X); X.user.x = q.x; X.user.z = q.z; for (let i = 0; i < 400 && r.at == null; i++) { if (i === 30 && r.can) inp.call = true; X.user.x = q.x; X.user.z = q.z; BU.step(X, 1 / 60, inp); if (X.pass) r.at = X.t; } return r; };
    const mineT = turn(me), other = turn(sc.steps.find(s => s.b !== me && s.b !== sc.steps[0].b).b); t('부르기: 패턴에서는 내가 받을 차례에만 되고, 흰 원에 있으면 기다리지 않고 바로 준다', mineT.can && mineT.at < 1.1 && !other.can, JSON.stringify([mineT, other]));
  }

  /* 강도 · 몸 방향 */
  {
    const go = (k, seed) => { const W = BU.create({ form: '4231', oppForm: '442', side: 'LCB', press: 1, seed }), inp = BU.emptyInput(); W.script = null; W.ball.owner = W.user.i; W.ctrl = { p: W.user.i, foot: k.foot, t0: 0, settle: 0, state: 'feet', heavy: false }; for (const q of W.oppList) q.x = 40; const m = W.P.find(p => p.k === 'RCB'); inp.look = 0; inp.kick = Object.assign({ kind: 'short', target: m.i, point: { x: 0, z: 0 }, firm: 0 }, k); for (let i = 0; i < 80 && W.ball.owner === W.user.i; i++) BU.step(W, 1 / 60, inp); return W; };
    const v = [-1, 0, 1].map(f => go({ foot: 'R', firm: f }, 21).pass.v0); t('강도: 약하게 < 보통 < 강하게 로 공이 빨라진다', v[0] < v[1] - 1 && v[1] < v[2] - 1, v.map(x => x.toFixed(1)).join(' < ') + ' m/s');
    const W = BU.create({ form: '4231', oppForm: '442', side: 'LCB', press: 1, seed: 21 }), inp = BU.emptyInput(); W.script = { at: 1e9, dead: 1e9 }; W.user.yaw = 50 * DEG; inp.look = 0; inp.mv = { x: -1, z: 0 }; const x0 = W.user.x; for (let i = 0; i < 60; i++) BU.step(W, 1 / 60, inp);
    t('3  반쯤 연 자세 그대로 뒷걸음할 수 있다', Math.abs(W.user.yaw / DEG - 50) < 3 && W.user.x < x0 - 2, `${(W.user.yaw / DEG).toFixed(0)}도 · ${(W.user.x - x0).toFixed(1)}m`);
    let n = 0, lost = 0; for (const press of [0, 1, 2, 3]) for (let s2 = 0; s2 < 120; s2++) { const X = BU.create({ form: T.FORMS[s2 % 3], oppForm: T.FORMS[(s2 / 3 | 0) % 3], side: s2 % 2 ? 'LCB' : 'RCB', press, seed: s2 * 977 + 13 }), q = X.P[X.ball.owner]; n++; if (!q || q.team || q.user) lost++; }
    t('시퀀스는 언제나 동료가 공을 가진 채 시작한다', !lost, n + '개');
    let tk = 0; for (let s2 = 0; s2 < 20; s2++) { const X = play({ form: '4231', oppForm: T.FORMS[s2 % 3], side: 'LCB', press: 0, seed: s2 * 31 + 5 }, { delay: 2.5 }); if (X.log.some(e => e.type === 'tackle')) tk++; } t('압박 없음에서는 뺏으러 오지 않는다', !tk);
    { const L = new Function(src('vendor/three.min.js') + ';return THREE;')(), need = [...new Set(src('js/render.js').match(/THREE\.[A-Z]\w*/g))].map(n => n.slice(6)), no = need.filter(n => L[n] === undefined); t('3D 라이브러리 묶음에 화면이 쓰는 부품이 모두 있다', need.length > 20 && !no.length, no.join() || need.length + '개'); }
    { const bad = fs.readdirSync(path.join(__dirname, '../js')).filter(f => /deviceorientation|devicemotion|DeviceOrientation|geolocation|getUserMedia|permissions|requestPointerLock/i.test(src('js/' + f))); t('폰의 센서나 권한을 쓰는 코드가 없다', !bad.length, bad.join()); }
    const kit = src('js/render.js').match(/us: \{ shirt: (0x\w+), trim: \w+, shorts: (0x\w+), sock: (0x\w+)/); t('유니폼: 우리 팀은 상의·하의·양말이 같은 파랑이다', kit && kit[1] === kit[2] && kit[2] === kit[3], kit && kit[1]);
  }

  /* 같은 시드 = 같은 장면 */
  const a = play({ form: '442', oppForm: '4141', side: 'LCB', press: 2, seed: 77 }, bot.GOOD), b = play({ form: '442', oppForm: '4141', side: 'LCB', press: 2, seed: 77 }, bot.GOOD);
  t('같은 시드와 같은 입력이면 같은 결과다', a.t === b.t && a.result.kind === b.result.kind && a.ball.x === b.ball.x);

  /* 4. 상대 포메이션을 화면에 쓰지 않는다 */
  const main = src('js/main.js'), uses = main.split('\n').filter(l => /set\.opp|oppForm/.test(l));
  t('4  화면 코드에서 상대 포메이션은 경기 만들기와 세트 끝 정답 확인에만 쓰인다', uses.every(l => /BU\.create|newSet|quiz/.test(l)), uses.length + '줄');
  /* 줄 곳을 정한 때와 그때 보지 못한 동료: 화면(main.js)이 at 과 miss 를 붙여 주면 리뷰가 그대로 말한다 */
  { const say = { early: 0, late: 0, miss: 0, saw: 0, line: 0, n: 0 }, all = blind => { for (let s = 0; s < 24; s++) { const W = BU.create({ form: '4231', side: 'LCB', oppForm: T.FORMS[s % 3], press: 1, seed: 900 + s, def: false }), inp = BU.emptyInput(), B = bot(bot.GOOD); let n = 0, at = null; while (W.phase !== 'done' && n++ < 3600) { B(W, inp); if (W.pass && W.pass.to === W.user.i && at == null) at = W.t; if (inp.kick && inp.kick.at == null) { inp.kick.at = blind ? W.t : at; inp.kick.miss = blind ? W.usList.filter(m => !m.user && m.i !== inp.kick.target).map(m => m.i) : []; } BU.step(W, 1 / 60, inp); if (W.ball.owner >= 0 && W.ball.owner !== W.user.i) at = null; }
        const v = BU.review(W), L = v.good.concat(v.bad).map(q => q.title).join(), K = W.inv.filter(q => q.kick); say.n += K.length; if (/줄 곳을 정한 때는/.test(v.line)) say.line++; if (blind) { say.late += K.filter(q => q.kick.lead != null && q.kick.lead <= 0.01).length; say.miss += /못 본 더 좋은 동료/.test(L); } else { say.early += K.filter(q => q.kick.lead > 0.3).length; say.saw += /못 본 더 좋은 동료/.test(L); } } }; all(false); all(true);
    t('리뷰: 줄 곳을 공이 닿기 전에 정했는지, 못 본 더 좋은 동료가 있었는지를 말한다. 다 보고 정했으면 못 봤다고 하지 않는다', say.early > 5 && say.late > 5 && say.miss > 0 && say.saw === 0 && say.line > 10, JSON.stringify(say)); }
  t('4  리뷰 코드는 상대 포메이션 값을 읽지 않는다', !/oppForm/.test(src('js/review.js')) && !/oppForm/.test(src('js/render.js')));

  /* 통계 */
  const [g1, g2a, g2b, p2, g3, s442, s4231, s4141] = await Promise.all([
    run('skill', { style: 'GOOD', press: 1, forms: T.FORMS, seeds: 8 }), run('skill', { style: 'GOOD', press: 2, forms: ['442', '4231'], seeds: 8 }), run('skill', { style: 'GOOD', press: 2, forms: ['4141'], seeds: 8 }),
    run('skill', { style: 'POOR', press: 2, forms: T.FORMS, seeds: 8 }), run('skill', { style: 'GOOD', press: 3, forms: T.FORMS, seeds: 8 }), run('shape', { oppForm: '442' }), run('shape', { oppForm: '4231' }), run('shape', { oppForm: '4141' })]);
  const g2 = {}; for (const k of ['n', 'ok', 'lost', 'inv', 'ended']) g2[k] = g2a[k] + g2b[k]; g2.bad = g2a.bad.concat(g2b.bad); g2.txt = g2a.txt.concat(g2b.txt);
  const rate = r => r.lost / r.inv, pc = v => (v * 100).toFixed(0) + '%', all = [g1, g2, p2, g3];
  t('3  발과 몸을 잘 쓰면 덜 뺏긴다 (보통 압박, 관여당 손실)', rate(p2) > rate(g2) * 1.5, `좋은 자세 ${pc(rate(g2))} 대 나쁜 자세 ${pc(rate(p2))} · 성공 ${pc(g2.ok / g2.n)} 대 ${pc(p2.ok / p2.n)}`);
  t('압박이 셀수록 어렵다', rate(g1) < rate(g2) && rate(g2) < rate(g3), all.filter(r => r !== p2).map(r => pc(rate(r))).join(' → '));
  t('모든 시퀀스가 끝까지 끝난다', all.every(r => r.ended === r.n), all.reduce((x, r) => x + r.n, 0) + '개');
  t('선수와 공이 튀지 않고, 성공은 정해 둔 기준에서만 나온다', all.every(r => !r.bad.length), all.flatMap(r => r.bad)[0] || '');
  const inf = s => `압박 ${Object.entries(s.pr).sort((x, y) => y[1] - x[1]).map(([k, v]) => k + ' ' + pc(v)).join(' ')} · 앞줄 ${s.front.toFixed(1)}명 · 수미 간격 ${s.piv.toFixed(1)}m · 반대 센터백 간격 ${s.cb.toFixed(1)}m`;
  console.log('     4-4-2   ' + inf(s442) + '\n     4-2-3-1 ' + inf(s4231) + '\n     4-1-4-1 ' + inf(s4141));
  t('1  4-1-4-1 은 미드필더가 튀어나와 압박하고 앞줄이 얇다', (s4141.pr.CM || 0) > 0.15 && (s442.pr.CM || 0) < 0.05 && s4141.front < s442.front - 0.5);
  t('1  4-2-3-1 은 수비형 미드필더를 가장 가까이 붙잡는다', s4231.piv < s442.piv && s4231.piv < s4141.piv);
  t('1  4-4-2 는 앞줄 둘이 함께 나와, 4-1-4-1 보다 반대쪽 센터백을 가까이 견제한다', s442.cb < s4141.cb && s442.front > s4141.front + 0.5);       // 4-2-3-1 은 공격수가 두 센터백 사이 길에 서서 막으므로 거리로는 견줄 수 없다

  /* 뺏긴 직후 3~4초 수비 */
  {
    const K = ['A', 'B'], S = ['good', 'watch', 'chase'], R = {}; await Promise.all(K.flatMap(k => S.map(async s => { R[k + s] = await run('def', { kind: k, style: s, press: 2, n: 90 }); })));
    const h = r => pc(r.held / r.n), q = r => pc(r.bad / r.n), A = Object.values(R);
    t('수비: 내가 막아야 할 때 제대로 막으면 구경·달려들기보다 잘 막는다', R.Agood.held > R.Awatch.held * 1.5 && R.Agood.held > R.Achase.held * 1.4 && R.Agood.bad < R.Achase.bad * 0.6, `막음 ${h(R.Agood)} 대 구경 ${h(R.Awatch)} 대 달려들기 ${h(R.Achase)} · 슛·위험 ${q(R.Agood)} / ${q(R.Awatch)} / ${q(R.Achase)}`);
    t('수비: 동료가 막을 때 뒤를 받치면 덜 뚫린다', R.Bgood.held > R.Bwatch.held && R.Bgood.bad < R.Bwatch.bad, `막음 ${h(R.Bgood)} 대 구경 ${h(R.Bwatch)} · 슛·위험 ${q(R.Bgood)} / ${q(R.Bwatch)}`);
    const du = A.flatMap(r => r.dur); t('수비: 4.8초 안에 언제나 끝나고 튀지 않는다', A.every(r => !r.err.length) && Math.max(...du) < 4.8, `${du.length}개 · 가장 긴 것 ${Math.max(...du).toFixed(1)}초`);
    t('수비: 두 발을 모두 쓸 수 있다', R.Achase.foot.L > 5 && R.Achase.foot.R > 5);
    const hw = {}; A.forEach(r => Object.keys(r.how).forEach(k => { hw[k] = (hw[k] || 0) + r.how[k]; })); t('수비: 허용한 슛은 골·선방·빗나감으로 갈린다', ['goal', 'save', 'wide'].every(k => hw[k] > 3) && Object.keys(hw).length === 3, JSON.stringify(hw));
    t('수비: 휘슬 뒤에는 상대가 멈춰 결과와 마지막 장면이 어긋나지 않는다', Math.max(...A.map(r => r.drift)) < 3.5, `상대가 가진 공이 가장 많이 움직인 거리 ${Math.max(...A.map(r => r.drift)).toFixed(1)}m`);
    {
      /* 발 뻗기: 같은 거리라도 상대 몸이 가리면 못 닿고, 발밑에 붙은 공은 정확해야 한다 */
      const [W] = require('./defbot.js').scene('A', 4, 2), u = W.user, q = W.P[W.ball.owner]; u.x = -30; u.z = 0; u.yaw = 0; const put = (bx, bz, ox) => { W.ball.x = u.x + bx; W.ball.z = bz; q.x = u.x + bx + ox; q.z = bz; return BU.TR.canReach(W, 'R'); };
      t('수비: 떨어진 공은 닿고, 발밑 공은 정확해야 닿고, 등 뒤에서는 못 건드린다', put(1.3, 0.26, 0.85) && !put(1.3, 0.26, 0.3) && put(1.05, 0.26, 0.3) && !put(1.0, 0.26, -0.7));
    }
    const off = A.reduce((a, r) => a + r.off, 0) / A.reduce((a, r) => a + r.run, 0); t('수비: 몰고 올 때 공이 발에서 떨어지는 때가 실제로 있다 (발을 뻗을 때)', off > 0.35 && off < 0.85, pc(off));
    t('수비 리뷰: 막아서면 점수가 높고, 달려들기와 구경은 둘 다 낮다', R.Agood.score > Math.max(R.Achase.score, R.Awatch.score) + 25, S.map(s => R['A' + s].score.toFixed(0)).join(' / '));
    const tx = A.flatMap(r => r.txt); t('수비 리뷰: 빈 값이 없고 포메이션 이름이 없고 각각 2개 이하다', tx.every(x => x[0] <= 2 && x[1] <= 2 && !/undefined|NaN|Infinity|null초|nullm|4-?2-?3-?1|4-?1-?4-?1|4-?4-?2/.test(x[2])));
    let same = true, had = 0; for (let s = 0; s < 14; s++) { const o = { form: T.FORMS[s % 3], oppForm: T.FORMS[(s / 3 | 0) % 3], side: 'LCB', press: 3, seed: s * 977 + 13 }, x = play(o, bot.POOR), y = play(Object.assign({ def: true }, o), bot.POOR); if (JSON.stringify(x.result) !== JSON.stringify(y.result) || x.inv.length !== y.inv.length) same = false; if (y.def) had++; if (x.def) same = false; if (y.result.kind !== 'turnover' && y.def) same = false; }
    t('수비를 켜도 뺏기기 전까지의 빌드업은 그대로고, 뺏겼을 때만 이어진다', same && had > 3, `${had}번 이어짐`);
  }

  /* 7. 리뷰 */
  const tx = all.flatMap(r => r.txt), withInv = tx.filter(x => x[0]);
  t('7  내가 관여한 모든 시퀀스에 지적이나 칭찬이 있다', withInv.every(x => x[1] + x[2] > 0), withInv.length + '개');
  t('7  잘된 점·아쉬운 점은 각각 3개 이하다', tx.every(x => x[1] <= 3 && x[2] <= 3));
  t('7  리뷰 문장에 빈 값이 없다', tx.every(x => !/undefined|NaN|Infinity|null초|nullm/.test(x[3])));
  t('4  리뷰 문장에 포메이션 이름이 없다', tx.every(x => !/4-?2-?3-?1|4-?1-?4-?1|4-?4-?2/.test(JSON.parse(x[3]).good.concat(JSON.parse(x[3]).bad).map(q => q.title + q.text + q.fix).join())));
  void wrap; void yawTo;
  console.log(`\n${pass} 통과 · ${fail} 실패`); process.exit(fail ? 1 : 0);
})();
