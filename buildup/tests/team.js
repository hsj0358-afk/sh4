/* 팀 기능 검증: node buildup/tests/team.js
 * 선수 능력표가 실제 공의 오차로 나오는가 · 누른 시간이 세기로 나오는가 · 코치 장면이 그린 대로 굴러가는가 · 어느 자리든 할 수 있는가 */
'use strict';
const BU = require('./load.js'), bot = require('./bot.js'), T = BU.T, S = BU.Skill, Z = BU.Scene, { DEG, wrap, dist, yawTo } = BU; let pass = 0, fail = 0;
const t = (n, ok, info) => { ok ? pass++ : fail++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (info != null ? '  — ' + info : '')); }, pc = v => Math.round(v * 100) + '%';
const EX = S.clean({ R: { short: { d: 5, a: 70 }, long: { d: 25, a: 40 } }, L: { short: { d: 3, a: 50 }, long: { d: 15, a: 10 } }, v: 2 });

/* 상대가 멀리 있고 몸이 정면일 때 D 미터 앞 동료에게 찬다 */
function kick(skill, foot, kind, D, seed, power, step) {
  const W = BU.create({ form: '4231', oppForm: '442', side: 'LCB', press: 0, seed, skill }), u = W.user, inp = BU.emptyInput(), m = W.usList.find(p => p.k === 'CM'); W.script = null; W.pass = null; u.x = -30; u.z = 0; u.vx = u.vz = 0; u.yaw = 0;
  W.P.forEach((p, i) => { if (p !== u && p !== m) { p.x = 40 + i % 5; p.z = -30 + i * 2.5; p.vx = p.vz = 0; } }); W.ball.owner = u.i; W.ball.x = u.x + 0.5; W.ball.z = 0; W.ctrl = { p: u.i, foot, t0: 0, settle: 0, state: 'feet', heavy: false }; m.run = null; m.vx = m.vz = 0;
  inp.hips = true; let n = 0; const side = BU.FOOT[foot].side * 0.22; while (W.ball.owner === u.i && n++ < 90) { m.x = u.x + 0.5 + D; m.z = side; m.vx = m.vz = 0; m.think = 9; inp.kick = W.kick ? null : { foot, kind, target: m.i, point: m, firm: 0, power }; u.x = -30; u.z = 0; BU.step(W, 1 / 60, inp); }
  const v = W.pass, a = wrap(Math.atan2(W.ball.vz, W.ball.vx)), aim = Math.atan2(v.z1 - v.z0, v.x1 - v.x0); if (step) step(W, m); return { lat: W.inv[W.inv.length - 1].kick.mis ? 99 : Math.abs(Math.sin(wrap(a - aim))) * D, W, m, v0: v.v0 };
}
{
  const row = [];
  for (const [sk, nm] of [[EX, '예'], [S.BASE, '기본']]) for (const [f, k] of S.KINDS) { const q = sk[f][k], N = 400; let in1 = 0, lim = S.TOL[k]; for (let i = 0; i < N; i++) if (kick(sk, f, k, q.d, i * 31 + 7).lat < lim) in1++; row.push([`${nm} ${f} ${k} ${q.d}m`, in1 / N, q.a / 100]); }
  t('능력표: 적은 거리에서 적은 정확도만큼 실제로 맞는다', row.every(r => Math.abs(r[1] - r[2]) < 0.07), row.map(r => `${r[0]} ${pc(r[1])}(${pc(r[2])})`).join(' · '));
  const down = L => L.every((v, i) => !i || v <= L[i - 1] + 1e-9); t('능력표: 멀수록 낮아지고, 정확도를 올리면 높아진다', S.KINDS.every(([f, k]) => down([3, 5, 10, 15, 20, 30, 40].map(D => S.chance(EX, f, k, D)))) && S.chance(S.clean({ R: { short: { d: 5, a: 90 } }, v: 2 }), 'R', 'short', 12) > S.chance(EX, 'R', 'short', 12) + 0.1);
  t('능력표: 이상한 값은 쓸 수 있는 값으로 고친다', [null, 7, { R: 5 }, { R: { short: { d: 'x', a: -4 } }, no: 1e9, pos: '<b>' }, { name: 'ㅁ'.repeat(99) }].every(o => { const c = S.clean(o); return S.KINDS.every(([f, k]) => c[f][k].d >= 2 && c[f][k].d <= 60 && c[f][k].a >= 3 && c[f][k].a <= 99) && c.no >= 1 && c.no <= 99 && c.name.length <= 12 && /^[A-Z]+$/.test(c.pos); }));
  { const c = S.clean({ R: { short: { d: 5, a: 70 }, long: { d: 25, a: 40 } }, L: { short: { d: 3, a: 50 }, long: { d: 15, a: 10 } } }), z = S.clean(JSON.parse(JSON.stringify(c)));
    t('능력표: 예전에 5m 로 적은 값은 옆 센터백 거리로 읽고 알려 준다', c.R.short.d === 16 && c.R.short.a === 70 && c.R.long.d === 25 && c.L.short.d === 16 && c.L.long.d === 22 && c.old === 1 && z.old === 1 && !S.clean({}).old && (o => !o.old && S.KINDS.every(([f, k]) => o[f][k].d === S.BASE[f][k].d && o[f][k].a === S.BASE[f][k].a))(S.clean({ R: { short: { d: 20, a: 90 }, long: { d: 40, a: 60 } }, L: { short: { d: 12, a: 80 }, long: { d: 20, a: 35 } } })) && Math.abs(S.chance(c, 'R', 'short', 16) - 0.7) < 0.02, pc(S.chance(c, 'R', 'short', 16)));
    const q = {}; for (let s = 0; s < 45; s++) { const W = BU.create({ form: T.FORMS[s % 3], oppForm: T.FORMS[(s / 3 | 0) % 3], side: s % 2 ? 'LCB' : 'RCB', press: 1 + s % 2, seed: s * 977 + 13, skill: S.BASE }), inp = BU.emptyInput(), b = bot(bot.GOOD); let i = 0, had = false; while (W.phase !== 'done' && i++ < 2400) { b(W, inp); BU.step(W, 1 / 60, inp); const has = W.ball.owner === W.user.i; if (has && !had) for (const m of W.usList) if (!m.user) { const k = m.g === 'CB' ? '옆 센터백' : m.g === 'FB' ? (Math.sign(m.z) === Math.sign(W.user.z) ? '가까운 풀백' : '반대쪽 풀백') : ''; if (k) (q[k] = q[k] || []).push(dist(m, W.user)); } had = has; } }
    const mid = k => q[k].sort((a, b) => a - b)[q[k].length >> 1], say = k => (S.WHO.short.concat(S.WHO.long).find(o => o[1] === k) || [])[0]; t('능력표: 이름 붙인 거리가 경기의 실제 거리와 맞는다', ['옆 센터백', '가까운 풀백', '반대쪽 풀백'].every(k => Math.abs(mid(k) - say(k)) < 3) && S.chance(S.BASE, 'R', 'short', mid('옆 센터백')) > 0.9, Object.keys(q).map(k => `${k} ${mid(k).toFixed(0)}m(${say(k)})`).join(' · ')); }
  const go = p => { let far = 0; const r = kick(S.BASE, 'R', 'short', 20, 5, p, (W, m) => { const x0 = W.ball.x; for (let i = 0; i < 300; i++) { m.x = 60; for (const q of W.P) if (q !== W.user) q.busy = 1e9; W.user.busy = 1e9; BU.step(W, 1 / 60, BU.emptyInput()); if (W.ball.owner >= 0 || W.phase !== 'live') break; far = Math.max(far, W.ball.x - x0); } }); return [r.v0, far]; }, a = go(6), b = go(20), c = go(30);
  t('세기: 짧게 누르면 못 미치고, 오래 누르면 지나친다', a[0] < b[0] - 1.5 && b[0] < c[0] - 1 && a[1] < 14 && b[1] > 20, [a, b, c].map(v => `${v[0].toFixed(1)}m/s ${v[1].toFixed(0)}m`).join(' < '));
  t('세기: 누르는 시간과 거리는 서로 되돌릴 수 있고, 알맞은 때를 놓치지 않을 만큼 폭이 있다', S.KINDS.every(([f, k]) => [14, 18, 22].every(D => { const h = S.holdFor(S.BASE, f, k, D), lo = S.holdFor(S.BASE, f, k, D - S.slack(D)), hi = S.holdFor(S.BASE, f, k, D + S.slack(D)); return Math.abs(S.power(S.BASE, f, k, h) - Math.min(D, S.reach(S.BASE, f, k))) < 0.1 && (hi - lo > 0.12 || D >= S.reach(S.BASE, f, k) - 1); })));
}

/* 장면을 따라 하는 가상 선수: 원으로 가고, 약속한 동료에게 맞는 발로 준다 */
function act(scene, seed, o) {
  o = o || {}; const W = BU.create({ scene, press: 2, seed, skill: S.BASE }), inp = BU.emptyInput(); let n = 0; inp.hips = true;
  while (W.phase !== 'done' && n++ < 3600) {
    const u = W.user, sp = Z.spot(W), m = Z.want(W), y = m && m !== u ? yawTo(u, m) : 0; inp.kick = null; inp.mv = { x: 0, z: 0 }; inp.look = yawTo(u, W.ball); inp.stop = false; inp.face = y * (W.ball.owner === u.i ? 0.7 : 0.5);
    const to = (p, e) => { const d = dist(u, p); if (d > e) inp.mv = { x: (p.x - u.x) / d, z: (p.z - u.z) / d }; }; if (W.pass && W.pass.to === u.i && W.pass.meet) { to(W.pass.meet, 0.3); inp.stop = true; } else if (sp && !o.still) to(sp, 0.4);
    if (W.ball.owner === u.i && !W.kick && W.t - W.ctrl.t0 > 0.6 && m && m !== u) { const g = o.wrong ? W.usList.find(p => p !== u && p !== m && p.g !== 'GK' && dist(p, u) < 26) || m : m, K = dist(u, g) > 27 ? 'long' : 'short', ph = wrap(yawTo(W.ball, g) - u.yaw), f = ['R', 'L'].sort((a, b) => BU.kickPlan(a, K, ph, { ballFoot: W.ctrl.foot }).wind - BU.kickPlan(b, K, ph, { ballFoot: W.ctrl.foot }).wind)[0]; inp.kick = { foot: f, kind: K, target: g.i, point: g, firm: 0 }; }
    BU.step(W, 1 / 60, inp);
  } return W;
}
{
  const L = Z.samples(), R = L.map(Z.mirror), rate = []; t('장면: 본보기 넷과 좌우를 뒤집은 넷이 모두 쓸 수 있는 모양이다', L.concat(R).every(s => { const c = Z.clean(s); return c && JSON.stringify(c.steps) === JSON.stringify(s.steps); }) && R.every(s => s.me === 'RCB') && JSON.stringify(Z.mirror(R[0]).steps) === JSON.stringify(L[0].steps));
  let odd = 0, quit = 0; for (const s of L.concat(R)) { let ok = 0; for (let k = 0; k < 10; k++) { const W = act(s, k * 7 + 1); if (W.result && W.result.kind === 'success') ok++; if (W.phase !== 'done') quit++; for (const p of W.P) if (!isFinite(p.x + p.z)) odd++; const v = BU.review(W); if (!v.scene.length || /undefined|NaN|null/.test(JSON.stringify([v.title, v.line, v.scene]))) odd++; } rate.push(ok / 10); }
  t('장면: 원을 따라가고 약속한 동료에게 주면 대부분 끝까지 간다', rate.every(r => r >= 0.5) && rate.reduce((a, b) => a + b) / rate.length > 0.7 && !odd && !quit, rate.map(pc).join(' '));
  const W = act(L[0], 3, { still: true }), v = BU.review(W); t('장면: 자리로 가지 않으면 늦었다고 알려 주고, 장면은 멈추지 않는다', W.phase === 'done' && v.scene[0].ok === false && /늦었습니다/.test(v.scene[0].title), v.scene.map(x => x.title).join(' · '));
  let bad = 0, seen = 0; for (let k = 0; k < 10; k++) { const X = act(L[0], k * 5 + 2, { wrong: true }); if (X.scene.fail) { seen++; if (X.result.kind === 'success') bad++; } } t('장면: 다른 동료에게 주면 거기서 끝나고 누구에게 가야 했는지 말한다', seen > 4 && !bad, seen + '번');
  const mv = act(L[1], 9), q = L[1].steps; void q; t('장면: 상대가 끼어드는 것은 내 공과 내 패스뿐이다 (그린 대로일 때)', L.concat(R).every(s => { for (let k = 0; k < 4; k++) { const X = act(s, k + 40); if (X.result.kind === 'turnover' && !X.inv.some(i => i.kick || i.res || i.rec)) return false; } return true; }) && mv.phase === 'done');
  { const X = BU.create({ scene: L[0], press: 2, seed: 4, skill: S.BASE }), inp = BU.emptyInput(); X.scene.i = 2; X.scene.endAt = X.t + 0.2; X.P.forEach(p => { p.busy = 1e9; }); X.ball.owner = -1; X.ctrl = null; X.pass = null; X.ball.vx = 1; for (let i = 0; i < 60; i++) BU.step(X, 1 / 60, inp); const free = X.phase; const q = X.usList[1]; X.ball.owner = q.i; X.ctrl = { p: q.i, foot: 'R', t0: X.t, settle: X.t, state: 'feet' }; BU.step(X, 1 / 60, inp); t('장면: 마지막 그림에서 공이 풀려 있으면 성공이 아니고, 우리가 가지면 성공이다', free === 'live' && X.result && X.result.kind === 'success', free); }
  const team = { players: [S.clean({ name: '민수 <b>', no: 23, pos: 'RB' }), EX], scenes: L }, code = Z.encode(team), back = Z.decode('받으세요:\n' + code.replace(/(.{70})/g, '$1\n') + '\n');
  t('팀 코드: 줄이 나뉘어 붙어도 그대로 돌아온다', !back.err && JSON.stringify(back.players) === JSON.stringify(team.players) && JSON.stringify(back.scenes) === JSON.stringify(L.map(Z.clean)), code.length + '글자');
  const mess = ['', null, 'BU1.5.!!!!!', 'BU1.' + 'A'.repeat(400000), code.slice(0, 500), 'BU1.4.AAAA', 'BU1.8.' + Buffer.from('{"s":1}').toString('base64url'), 'BU1.999999.' + 'A'.repeat(50), 'BU1.' + Buffer.from('{"p":[[]],"s":[[1,2,"4231","x","GK",1,[["ZZ",0,[],[]]]]]}').toString('base64url').length + '.' + Buffer.from('{"p":[[]],"s":[[1,2,"4231","x","GK",1,[["ZZ",0,[],[]]]]]}').toString('base64url')]; t('팀 코드: 깨진 코드는 이유를 말하고 멈추지 않는다', mess.every(c => { const d = Z.decode(c); return d.err || (d.scenes.length === 0 && d.players.every(p => p.R.short.d >= 2)); }), mess.slice(0, 4).map(c => (Z.decode(c).err || '').slice(0, 14)).join(' · '));
  t('장면: 자동 배치가 어느 자리의 공에도 22명을 겹치지 않게 놓는다', T.FORMS.every(f => T.FORMS.every(o => Z.keys(f).every(k => { const s = T.ATTACK[f].find(p => p.k === k), y = Z.layout(f, o, k, s.d[0], s.d[1]), b = y.us[Z.keys(f).indexOf(k)]; return y.us.concat(y.op).every(p => Math.abs(p[0]) <= 52.5 && Math.abs(p[1]) <= 34.5) && y.op.every(p => Math.hypot(p[0] - b[0], p[1] - b[1]) > 3); }))));
}

/* 어느 자리든 내가 될 수 있다 */
{
  const bad = [], got = {}; let n = 0; for (const form of T.FORMS) for (const s of T.ATTACK[form]) { if (s.k === 'GK') continue; for (let k = 0; k < 4; k++) { const W = BU.create({ form, oppForm: T.FORMS[k % 3], side: s.k, press: 1, seed: k * 977 + 13, skill: S.BASE, no: 23, def: true }), inp = BU.emptyInput(), B = bot(bot.GOOD); let i = 0; n++; while (W.phase !== 'done' && i++ < 3900) { B(W, inp); if (W.phase === 'live' && W.ball.owner !== W.user.i && !(W.pass && W.pass.to === W.user.i)) { const q = T.userSpot(W), d = dist(q, W.user); inp.mv = d > 1 ? { x: (q.x - W.user.x) / d, z: (q.z - W.user.z) / d } : { x: 0, z: 0 }; } BU.step(W, 1 / 60, inp); } if (W.phase !== 'done' || W.P.some(p => !isFinite(p.x + p.z)) || W.user.no !== 23 || W.usList.filter(p => p.no === 4).length !== (s.g === 'CB' ? 0 : 1)) bad.push(form + s.k); got[s.g] = got[s.g] || [0, 0]; got[s.g][0]++; if (W.inv.some(v => v.rec)) got[s.g][1]++; BU.review(W); } }
  t('자리: 열 자리 모두에서 시퀀스가 끝까지 가고, 대부분 공을 받는다', !bad.length && ['CB', 'FB', 'PIV'].every(g => got[g][1] / got[g][0] > 0.6), n + '개 · ' + Object.entries(got).map(([k, v]) => k + ' ' + pc(v[1] / v[0])).join(' ') + (bad[0] ? ' · ' + bad.slice(0, 4) : ''));
}
/* 갈 자리 안내 */
{
  let same = true, out = 0, open = 0, base = 0, n = 0; for (let s = 0; s < 24; s++) { const go = ask => { const W = BU.create({ form: T.FORMS[s % 3], oppForm: '442', side: s % 2 ? 'LCB' : 'RCB', press: 2, seed: s * 31 + 5 }), inp = BU.emptyInput(); for (let i = 0; i < 420; i++) { if (ask) { const q = T.userSpot(W); if (Math.abs(q.x) > 52 || Math.abs(q.z) > 34) out++; if (i % 60 === 59) { n++; open += T.laneOpen(W.oppList, W.focus, q); base += T.laneOpen(W.oppList, W.focus, T.attackBase(W, W.user)); } } BU.step(W, 1 / 60, inp); } return JSON.stringify(W.P.map(p => [p.x, p.z])); }; if (go(true) !== go(false)) same = false; }
  t('자리 안내: 켜고 꺼도 경기는 같고, 기준 자리보다 패스길이 열린 곳을 가리킨다', same && !out && open / n > base / n + 0.02, `열림 ${(open / n).toFixed(2)} 대 ${(base / n).toFixed(2)}`);
}
void DEG; console.log(`\n${pass} 통과 · ${fail} 실패`); process.exit(fail ? 1 : 0);
