/* 패턴의 판정이 사실과 맞는지:  node tests/judge.js 4231|4141|442
 * 앱의 판정과 따로 '누가 공을 만졌나'만 적어 견준다. 사람이 실제로 할 법한 행동(논스톱, 받자마자, 끌다가, 몰다가, 늦게 반응)을 하는 가상 선수를 쓴다. */
'use strict';
const BU = require('./load.js'), Z = BU.Scene, S = BU.Skill, { dist, yawTo, wrap } = BU, f = process.argv[2] || '4231', K = Z.keys(f), L = Z.library(f);
let ok = 0, bad = 0; const t = (n, c, info) => { c ? ok++ : bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${f}: ${n}${info ? '  — ' + info : ''}`); };
function play(sc, as, seed, o) {
  const W = BU.create({ scene: sc, as, press: 2, seed, skill: S.BASE, calm: !!o.calm }), inp = BU.emptyInput(), u = W.user, T = [], want = sc.steps.map(q => q.b).filter((b, i, a) => !i || b !== a[i - 1]);
  let n = 0, last = -9, lost = false, key = '', at = 0, sp = null, x0 = null; const touch = k => { if (T[T.length - 1] !== k) T.push(k); }, kicks = () => W.inv.filter(v => v.kick);
  while (W.phase !== 'done' && n++ < 10000) {
    const s = Z.spot(W), k = s ? Math.round(s.x) + ',' + Math.round(s.z) : ''; if (k !== key) { key = k; at = W.t; } if (W.t - at >= (o.react || 0)) sp = s;
    const own = W.ball.owner === u.i, nx = Z.next(W.scene), fc = own ? null : Z.face(W); let j = W.scene.i + 1; while (sc.steps[j] && sc.steps[j].b === as) j++;
    const tk = sc.steps[j] && (own || nx && nx.b === as) ? sc.steps[j].b : null, g = tk && W.usList.find(p => p.k === tk), carry = own && nx && nx.b === as;
    inp.kick = null; inp.mv = { x: 0, z: 0 }; inp.look = yawTo(u, W.ball); inp.face = fc != null ? fc : yawTo(u, g || W.ball) * (own ? 0.7 : 0.5);
    const to = (p, e) => { const d = dist(u, p); if (d > e) inp.mv = { x: (p.x - u.x) / d, z: (p.z - u.z) / d }; };
    if (!o.still) { if (W.pass && W.pass.to === u.i && W.pass.meet) to(W.pass.meet, 0.3); else if (sp) to(sp, 0.4); }
    const kick = (q, one) => { const kd = dist(u, q) > 27 ? 'long' : 'short', ph = wrap(yawTo(W.ball, q) - u.yaw), cost = x => BU.kickPlan(x, kd, ph, { ballFoot: W.ctrl && W.ctrl.p === u.i ? W.ctrl.foot : 'R' }).wind; inp.kick = { foot: cost('R') <= cost('L') ? 'R' : 'L', kind: kd, target: q.i, point: { x: q.x, z: q.z }, firm: kd === 'short' && dist(u, q) > 18 ? 0.8 : 0 }; if (one) inp.kick.one = true; };
    if (own && !x0) x0 = { x: u.x, z: u.z }; if (!own) x0 = null;
    if (o.one && !own && g && W.pass && W.pass.to === u.i) kick(g, true);
    if (own && !W.kick && W.phase === 'live') {
      const held = W.t - W.ctrl.t0; let q = g, go = g && !carry && held > (o.held || 0.6); if (go && !o.held && !o.wrong) { const w = sc.steps[j].us[Z.keys(sc.form).indexOf(g.k)]; go = Math.hypot(g.x - w[0], g.z - w[1]) < 2.5 || held > 3 || BU.nearest(W.oppList, u).d < 5; }
      if (o.early && carry && g) go = dist(u, x0) > o.early; if (o.wrong && go) q = W.usList.find(p => p !== u && p !== g && p.g !== 'GK' && dist(p, u) < 26) || g;
      if (o.again && !nx) { q = W.usList.filter(p => p !== u && p.g !== 'GK').sort((a, b) => dist(a, u) - dist(b, u))[0]; go = held > 0.15; }
      if (go) { inp.look = yawTo(u, q); kick(q); }
    }
    const c = kicks().length, live = W.phase === 'live'; BU.step(W, 1 / 60, inp); const d = kicks(); if (live && d.length > c && d[d.length - 1].kick.one) { touch(as); last = -9; }
    if (live && W.ball.owner >= 0 && W.ball.owner !== last) { last = W.ball.owner; const p = W.P[last]; if (p.team) lost = true; else if (!lost) touch(p.k); }
  }
  return { W, T, done: want.every((k, i) => T[i] === k), win: W.result && W.result.kind === 'success', v: BU.review(W), place: W.scene.log.filter(e => e.kind === 'place') };
}
const ACTS = { '그대로': {}, '논스톱': { one: 1 }, '받자마자': { held: 0.05 }, '3초 끌다가': { held: 3 }, '몰다가 일찍': { early: 4 }, '다른 동료에게': { wrong: 1 }, '마지막에 받고 또': { again: 1 }, '늦게 반응': { react: 0.7 }, '안 움직임': { still: 1 }, '익히기': { calm: 1 } };
const R = {}; for (const a in ACTS) { const o = ACTS[a], q = R[a] = []; for (const s of L) for (const as of K) if (o.react || o.still || s.steps.some(x => x.b === as)) q.push(Object.assign(play(s, as, 7, o), { id: `${a} ${s.id} ${as}` })); }
const all = Object.values(R).flat(), list = q => q.slice(0, 4).map(r => `${r.id} ${r.W.result && r.W.result.kind} ${r.T.join('>')}`).join(' / '), rate = (q, g) => q.filter(g).length / q.length, pc = x => Math.round(x * 100) + '%';
{ const a = all.filter(r => r.win && !r.done), c = all.filter(r => r.done && !r.win), b = c.filter(r => !r.v.scene.some(x => /마지막에 받은 공을 잃/.test(x.title)) && r.W.result.kind !== 'out'); t('약속대로 공이 돌았을 때만, 그리고 그때는 꼭 성공이다', !a.length && !b.length && c.length < all.length * 0.03, list(a.concat(b)) || `${all.length}판 · 받자마자 잃은 판 ${c.length}`); }
{ const a = all.filter(r => !r.win && r.v.scene.every(x => x.ok)), b = all.filter(r => r.win && r.v.scene.some(x => /끊겼|대신|잃었/.test(x.title))); t('실패에는 늘 이유가 있고, 성공에 끊겼다는 말이 붙지 않는다', !a.length && !b.length, list(a.concat(b))); }
t('논스톱으로 이어도 완성이다', rate(R['논스톱'], r => r.win) > 0.85, pc(rate(R['논스톱'], r => r.win)));
t('마지막에 받고 바로 다시 차도 완성이다', rate(R['마지막에 받고 또'].filter(r => r.done), r => r.win) > 0.95, pc(rate(R['마지막에 받고 또'].filter(r => r.done), r => r.win)));
{ const P = a => R[a].flatMap(r => r.place), l = a => rate(P(a), e => e.late); t('사람만큼 늦게 반응해도 늦었다고 하지 않고, 서 있으면 늦었다고 한다', l('늦게 반응') < 0.08 && l('안 움직임') > 0.85 && l('익히기') === 0, `반응 0.7초 ${pc(l('늦게 반응'))} · 서 있기 ${pc(l('안 움직임'))}`); }
{ const a = R['그대로'].concat(R['익히기'], R['논스톱']), q = a.filter(r => r.v.bad.some(x => x.cat === 'body')), n = a.filter(r => r.v.bad.some(x => /나에게 오던 패스가/.test(x.title)) && r.T.includes(r.W.user.k)); t('안내대로 연 몸을 닫혔다고 하지 않고, 받은 공을 못 받았다고 하지 않는다', !q.length && !n.length, list(q.concat(n))); }
{ const a = R['안 움직임'].filter(r => r.W.result.kind === 'hold' && !r.W.scene.fail); t('끝까지 공을 갖고만 있으면 그렇게 말한다', a.length > 0 && a.every(r => r.v.scene.some(x => /너무 오래/.test(x.title)))); }
{ const a = all.filter(r => !r.win && r.v.mates), b = a.filter(r => r.W.scene.fail ? r.W.scene.fail.kind === 'pass' : r.W.P[r.W.scene.holder].user); t('내가 준 공이 끊긴 것을 동료 탓으로 돌리지 않는다', !b.length, `동료끼리 끊긴 판 ${a.length}` + list(b)); }
/* 감독이 그린 것처럼 무작위로 이은 패턴: 되돌려 받기, 연달아 갖기, 마지막에 받기가 섞인다 */
{ let r = 4242 + BU.T.FORMS.indexOf(f) * 97, n = 0; const rnd = () => (r = r * 16807 % 2147483647) / 2147483647, no = [];
  for (let c = 0; c < 24; c++) {
    const b = ['GK', 'LCB', 'RCB'][c % 3], me = K[1 + Math.floor(rnd() * 10)], s = { v: 2, id: 'r' + c, name: 'r', form: f, opp: BU.T.FORMS[c % 3], me: 'LCB', auto: c % 5 === 0, steps: [Z.layout(f, '442', b, [-47, -37, -37][c % 3], [0, -12, 12][c % 3])] };
    for (let i = 0, N = 2 + Math.floor(rnd() * 4); i < N; i++) { const h = s.steps[s.steps.length - 1].b, x = rnd(); let k = x < 0.45 && h !== me ? me : x < 0.55 ? h : null; while (!k || k === h && x >= 0.55) k = K[Math.floor(rnd() * 11)]; Z.extend(s, k); }
    const q = Z.clean(s); if (!q) continue;
    for (const a of ['그대로', '논스톱', '마지막에 받고 또', '몰다가 일찍']) { const w = play(q, me, c * 7 + 3, ACTS[a]), x = Z.next(w.W.scene), id = `${a} 나=${me} ${q.steps.map(y => y.b).join('>')} → ${w.T.join('>')} ${w.W.result && w.W.result.kind}`; n++;
      if (!w.W.result || w.win && !w.done || !w.win && w.v.scene.every(y => y.ok) || w.done && !w.win && w.W.result.kind !== 'out' && !(x && x.b === me) && !w.v.scene.some(y => /마지막에 받은 공을 잃/.test(y.title))) no.push(id); }
  }
  t('감독이 그린 패턴에서도 같은 잣대로 맞다', n > 60 && !no.length, no.slice(0, 3).join(' / ') || n + '판'); }
console.log(`\n${ok} 통과 · ${bad} 실패`); process.exit(bad ? 1 : 0);
