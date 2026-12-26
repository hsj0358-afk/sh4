/* 기본 패턴 검증: node buildup/tests/patterns.js [4231|4141|442]   (포메이션을 주지 않으면 셋 다)
 * 코치가 정하지 않았을 때 자동으로 나가는 패턴이 세 포메이션 · 열한 자리 모두에서 굴러가는가 · 익히기에서는 상대가 뺏지 않는가 */
'use strict';
const BU = require('./load.js'), act = require('./follow.js'), T = BU.T, Z = BU.Scene; let pass = 0, fail = 0;
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), t = (n, ok, info) => { ok ? pass++ : fail++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (info != null ? '  — ' + info : '')); };

for (const f of process.argv[2] ? [process.argv[2]] : T.FORMS) {
  const L = Z.library(f), base = L.filter(s => !s.id.endsWith('m')), K = Z.keys(f), bad = [], row = [], odd = [], N = 8;
  t(`${f}: 기본 패턴은 열 가지와 그 거울이고, 이름과 그림이 모두 다르다`, L.length === 20 && new Set(L.map(s => s.name)).size === 20 && L.every(s => { const c = Z.clean(s); return c && JSON.stringify(c.steps) === JSON.stringify(s.steps) && (s.name.match(/ · /g) || []).length === 1; }), L.map(s => s.name).slice(0, 2).join(' / '));
  /* 조기축구에서 할 수 있는 것만: 짧은 패스는 25m 안, 긴 킥은 골키퍼가 한 번, 네 번 안에 끝난다. '쉬움'은 골키퍼에게 되돌리는 패스가 없다. 우리 골문 앞(16m)에서 등지고 받지 않는다 */
  { const hard = []; for (const s of base) { const A = Z.about(s.id), F = Z.facts(s); if (!A || !A.when || !['쉬움', '보통'].includes(A.level)) hard.push(s.id + ' 설명 없음'); s.steps.forEach((q, i) => { const w = Z.lane(s, i); if (w && w.D > 25 && !(q.b === 'GK' && w.D <= 36)) hard.push(s.id + ' ' + w.D.toFixed(0) + 'm'); if (w && w.gap < 3.5) hard.push(s.id + ' 길이 좁다 ' + w.gap.toFixed(1)); if (i && q.b === 'GK' && A.level === '쉬움') hard.push(s.id + ' 골키퍼에게'); }); if (F.n > 3 || F.n < 1 || A.src !== 'base' && !s.name.startsWith(A.team)) hard.push(s.id + ' ' + s.name); }
    t(`${f}: 패턴이 모두 조기축구에서 할 만한 거리와 순서이고, 가져온 것은 팀 이름으로 시작한다`, !hard.length, hard.join(', ') || base.map(s => Z.facts(s).far + 'm').join(' ')); }
  /* 동료의 움직임: 센터백은 늘 같은 쪽 풀백보다 뒤, 준 사람은 그 자리에 서 있지 않는다, 상대는 약속한 패스길을 가로질러 뛰지 않는다 */
  { const no = []; for (const s of L) s.steps.forEach((q, i) => { const P = k => Z.at(s, i, k); for (const d of ['L', 'R']) if (P(d + 'B').x - P(d + 'CB').x < 2) no.push(`${s.id}#${i} ${d}CB 가 ${d}B 앞`); if (!i) return; const p = s.steps[i - 1].b, a = Z.at(s, i - 1, p); if (p !== q.b && p !== 'GK' && BU.dist(a, P(p)) < 3.5) no.push(`${s.id}#${i} ${p} 가 주고 서 있다`);
      const w = Z.lane(s, i - 1); if (w) q.op.forEach((o, j) => { if (!j) return; const side = r => (w.b.x - w.a.x) * (r[1] - w.a.z) - (w.b.z - w.a.z) * (r[0] - w.a.x), e = s.steps[i - 1].op[j], u = side(e), v = side(o); if (u * v < 0) { const t = u / (u - v), x = e[0] + (o[0] - e[0]) * t, z = e[1] + (o[1] - e[1]) * t, D = w.D * w.D, c = ((x - w.a.x) * (w.b.x - w.a.x) + (z - w.a.z) * (w.b.z - w.a.z)) / D; if (c > 0 && c < 1) no.push(`${s.id}#${i} 상대${j} 가 길을 가로지른다`); } }); });
    t(`${f}: 센터백은 풀백 뒤에서 받치고, 준 동료는 움직이고, 상대는 패스길을 가로지르지 않는다`, !no.length, no.slice(0, 6).join(', ')); }
  { const s = base.find(q => q.id === 's5'), R = [false, true].map(calm => { let over = 0, gave = null, run = 0, got = 0, held = 0; act(s, 7, { as: 'LCB', calm, watch: W => { const p = k => W.usList[K.indexOf(k)], b = p('LB'); if (p('LCB').x > b.x) over++; if (W.ball.owner === b.i) got = got || W.t; else if (got && !gave) { gave = { x: b.x, z: b.z, t: W.t }; held = W.t - got; } if (gave && W.t < gave.t + 2) run = dist2(b, gave); } }); return { over, run, held }; });
    t(`${f}: 옆줄 따라 전진해 안으로. LB 는 오래 끌지 않고 LW 에게 주고 바로 올라가며, LCB 가 LB 를 앞지르지 않는다`, R.every(r => !r.over && r.run > 6) && R[0].held < 1.6, R.map(r => `앞지름 ${r.over} · 준 뒤 2초 동안 ${r.run.toFixed(1)}m · 공 잡은 시간 ${r.held.toFixed(1)}초`).join(' / ')); }
  /* 몰고 나가기: 자리에 닿기 전에 약속한 동료에게 주어도 맞는 것이다. 거의 몰지 않았거나 다른 동료에게 주면 그렇게 말한다 */
  { const say = [], no = []; for (const id of ['s8', 's8m']) { const s = L.find(q => q.id === id), as = s.steps[0].b, who = Z.label(s, s.steps[2].b), go = (early, to) => { const R = [1, 2, 3, 4, 5, 6].map(n => { const W = act(s, n * 17, { as, early, to }); return { k: W.result && W.result.kind, v: BU.review(W) }; }); return R; };
      const A = go(6), ok = A.filter(r => r.k === 'success' && r.v.scene.every(x => x.ok)).length; if (ok < 4) no.push(id + ' 6m ' + ok + '/6'); say.push(`${id} 6m 몰고 ${who}에게 ${ok}/6 완성`);
      if (A.concat(go(6, as === 'LCB' ? 'LB' : 'RB')).some(r => r.v.scene.some(x => new RegExp(as + ' 대신').test(x.title)))) no.push(id + ' 자기에게 주지 않았다고 한다');
      if (!go(0).every(r => /몰고 나가기 전에/.test(r.v.scene[0].title) && !r.v.scene[0].ok)) no.push(id + ' 몰지 않은 것을 말하지 않는다'); if (!go(6, as === 'LCB' ? 'LB' : 'RB').some(r => r.v.scene.some(x => !x.ok && x.title.includes(who + ' 대신')))) no.push(id + ' 다른 동료에게 준 것을 말하지 않는다'); }
    const s = Z.clean({ v: 2, id: 'x', name: 'x', form: f, opp: '442', me: 'LCB', steps: [Z.layout(f, '442', 'LCB', -36, -12), Z.layout(f, '442', 'LCB', -26, -12)] }), W = act(s, 5, { as: 'LCB', early: 5, to: 'LB' }), v = BU.review(W); if (!v.scene.some(x => /몰고 갈 차례에/.test(x.title))) no.push('몰고 끝나는 패턴: ' + v.scene.map(x => x.title).join());
    t(`${f}: 몰고 나가다가 자리에 닿기 전에 약속한 동료에게 주어도 완성이다`, !no.length, no.join(', ') || say.join(' · ')); }
  const pick = K.map(k => { const A = Z.auto(f, k); if (A.length !== 4 || new Set(A.map(s => s.id)).size !== 4) bad.push(k + ' 넷이 아니다'); if (new Set(A.map(s => s.id.replace('m', ''))).size < 2) bad.push(k + ' 같은 패턴의 좌우뿐'); return [k, A.filter(s => s.steps.some(q => q.b === k)).length]; });
  t(`${f}: 어느 자리든 네 개를 자동으로 고르고, 그 자리가 공을 만지는 것부터 고른다`, !bad.length && pick.every(q => q[1] >= (/^(LW|RW|ST|STL|STR|AM|CM|CML|CMR|RB|LB)$/.test(q[0]) ? 1 : 3)), pick.map(q => q.join(' ')).join(', ') + (bad[0] ? ' · ' + bad.join(', ') : ''));
  let calm = 0, all = 0; for (const s of base) for (const k of K) {
    const touch = s.steps.some(q => q.b === k); let ok = 0; if (Z.jobs(s, k).length !== s.steps.length - 1 || Z.jobs(s, k).some(j => !j.head || !j.text || /undefined|NaN/.test(j.head + j.text))) odd.push('할 일 ' + s.id + k);
    for (let i = 0; i < (touch ? N : 2); i++) { const W = act(s, i * 13 + 3, { as: k }), v = BU.review(W); if (W.user.k !== k || W.phase !== 'done' || !v.scene.length || /undefined|NaN|null/.test(JSON.stringify([v.title, v.line, v.scene]))) odd.push(s.id + k); if (W.result && W.result.kind === 'success') ok++; } if (touch) row.push([s.id + ' ' + k, ok]); else if (!ok) odd.push('공 없는 자리 ' + s.id + k);
    if (touch) { all++; const kick = s.steps.some((q, i) => q.b === k && (Z.lane(s, i) || { D: 0 }).D > 30), R = (kick ? [7, 8, 9] : [7]).map(n => act(s, n, { as: k, calm: true }));       // 30m 넘는 킥은 내 롱패스 확률만큼 빗나간다. 세 번 가운데 한 번은 되어야 하고, 상대가 뺏는 일은 없어야 한다
      if (R.some(W => W.result && W.result.kind === 'success') && !R.some(W => W.log.some(e => e.type === 'intercept' && W.P[e.p].team))) calm++; else odd.push('익히기 ' + s.id + k); }
  }
  const mean = row.reduce((a, q) => a + q[1], 0) / row.length; t(`${f}: 시험. 공을 만지는 모든 자리에서 약속대로 하면 끝까지 갈 수 있다`, !odd.filter(x => !/익히기/.test(x)).length && row.every(q => q[1] >= N / 2) && mean > N * 0.85, `자리 ${row.length}곳 · 여덟 번 가운데 평균 ${mean.toFixed(1)}번 · 어려운 곳 ${row.sort((a, b) => a[1] - b[1]).slice(0, 3).map(q => q.join(' ')).join(', ')} ${odd.slice(0, 3).join(', ')}`);
  t(`${f}: 익히기. 상대가 공을 뺏지 않아 모든 자리에서 끝까지 간다`, calm === all, `${calm}/${all}`);
}
{
  const s = Z.library('4231')[0], slow = (calm, wait) => { const W = BU.create({ scene: s, as: 'LCB', press: 2, seed: 3, calm }), inp = BU.emptyInput(); let n = 0; while (W.phase !== 'done' && n++ < wait * 60) BU.step(W, 1 / 60, inp); return W; };
  const a = slow(true, 9), b = slow(false, 9), first = W => (W.log.find(e => e.type === 'pass') || { t: 99 }).t; t('익히기는 내가 자리에 갈 때까지 동료가 기다려 준다. 시험은 기다리지 않는다', first(a) > 8 && first(b) < 5, `가만히 있을 때 첫 패스: 익히기 ${first(a) > 8 ? '9초 안에 없음' : first(a).toFixed(1) + '초'}, 시험 ${first(b).toFixed(1)}초`);
  const W = slow(true, 30); t('익히기에서 끝까지 가지 않아도 장면이 멈춰 있지는 않는다', first(W) < 20, first(W).toFixed(1) + '초에 줌');
}
console.log(`\n${pass} 통과 · ${fail} 실패`); process.exit(fail ? 1 : 0);
