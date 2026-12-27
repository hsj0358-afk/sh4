/* 공이 내 것이 되는 순간: 받기 · 막기 · 되찾기에서 공이 몸에서 떨어져 상대에게 넘어가지 않는지 본다
 *   node buildup/tests/catch.js */
'use strict';
const BU = require('./load.js'), { wrap, yawTo, hyp, dist, DEG } = BU, T = BU.T, { styles, scene } = require('./defbot.js');
let pass = 0, fail = 0; const t = (n, ok, d) => { ok ? pass++ : fail++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (d ? '  — ' + d : '')); };
/* 받기를 눌러 두고 way 대로 움직인다. still 가만히 서 있다 · away 공이 가까워지면 압박 반대쪽으로 패드를 민다(첫 터치) */
function receive(n, press, way) {
  const R = { sent: 0, got: 0, near: 0, far: 0, heavy: 0, out: 0, late: 0, gap: [] };       // near·far 남이 가져감(몸에서 2.5m 안을 지났나) · out 밖으로 나감 · late 오는 중에 시퀀스가 끝남
  for (let s = 0; s < n; s++) {
    const W = BU.create({ form: T.FORMS[s % 3], oppForm: T.FORMS[(s / 3 | 0) % 3], side: s % 2 ? 'LCB' : 'RCB', press, seed: s * 7919 + 11, def: false }), inp = BU.emptyInput(); let ps = null, k = 0, t0 = 0;
    while (W.phase !== 'done' && W.phase !== 'ended' && k++ < 3000) {
      const p = W.user, b = W.ball, has = b.owner === p.i; inp.kick = null; inp.face = null; inp.mv = { x: 0, z: 0 };
      if (has) {
        if (ps) { const r = W.inv[W.inv.length - 1].rec; R.got++; R.heavy += r.heavy; ps = null; t0 = W.t; } if (W.t - t0 > 0.35 && W.t - t0 < 0.4 && !W.inv[W.inv.length - 1].rec.heavy) R.gap.push(dist(p, b));
        const o = BU.optionsNow(W, b, false); if (W.t - t0 > 0.75 && !W.kick && o.length) inp.kick = { foot: 'R', kind: 'short', target: o[0].rec, point: { x: 0, z: 0 }, firm: 0 };
      } else {
        const src = yawTo(p, b), open = src + wrap(0 - src) * 0.55, inc = W.pass && W.pass.to === p.i; inp.look = src; inp.face = open; inp.trap = wrap(src - open) < 0 ? 'R' : 'L';
        if (inc) { if (!ps || ps.id !== W.pass.id) { if (ps) R.near++; ps = { id: W.pass.id, min: 99 }; R.sent++; } if (way === 'away' && dist(p, b) < 3.4) { const a = BU.pressInfo(W, p).ang + Math.PI; inp.mv = { x: Math.cos(a), z: Math.sin(a) }; } }
        else if (!ps) { const q = T.attackBase(W, p), d = dist(p, q); if (d > 2) inp.mv = { x: (q.x - p.x) / d, z: (q.z - p.z) / d }; }
        if (ps) ps.min = Math.min(ps.min, dist(p, b));
      }
      BU.step(W, 1 / 60, inp); if (ps && b.owner >= 0 && b.owner !== p.i) { R[ps.min < 2.5 ? 'near' : 'far']++; ps = null; }
    }
    if (ps) R[W.result && W.result.kind === 'out' ? 'out' : 'late']++;
  }
  return R;
}
const pc = (a, b) => (a / b * 100).toFixed(1) + '%', say = R => `온 패스 ${R.sent} · 몸 옆으로 흘림 ${pc(R.near, R.sent)} · 멀리서 끊김 ${pc(R.far, R.sent)} · 밖으로 ${R.out} · 오는 중에 끝남 ${R.late} · 받음 ${R.got} · 길어진 터치 ${pc(R.heavy, R.got)}`, all = R => R.got + R.near + R.far + R.out + R.late === R.sent;
for (const press of [1, 2]) { const a = receive(90, press, 'still'); t(`받기: 가만히 서 있어도 내게 온 패스를 몸 옆으로 흘리지 않는다 (압박 ${press})`, a.sent > 90 && all(a) && a.near + a.out < a.sent * 0.03 && a.far < a.sent * 0.07 && a.late < a.sent * 0.05, say(a)); t(`받기: 받을 발을 정해 두었으면 터치가 거의 길어지지 않는다 (압박 ${press})`, a.heavy < a.got * 0.03, say(a)); const g = a.gap.sort((x, y) => x - y); t(`받기: 받고 0.35초면 공이 발 앞에 있다 (압박 ${press})`, g.length > 80 && g[g.length * 0.95 | 0] < 0.75, `${g.length}번 · 가운데 ${(+g[g.length >> 1]).toFixed(2)}m · 95% ${(+g[g.length * 0.95 | 0]).toFixed(2)}m`); }
{ const a = receive(90, 2, 'away'); t('받기: 첫 터치를 하려고 미리 밀어도 공을 두고 떠나지 않는다', all(a) && a.near + a.out < a.sent * 0.05 && a.got > a.sent * 0.9, say(a)); }
{
  /* 패드를 끝까지 밀고 있으면 0.45초 앞까지는 내 뜻대로 간다: 발 맞추기가 조작을 빼앗지 않는다 */
  const W = BU.create({ form: '4231', oppForm: '442', side: 'LCB', press: 0, seed: 5 }), u = W.user, inp = BU.emptyInput(); W.script = null; W.ball.owner = -1; W.ball.x = u.x + 14; W.ball.z = u.z; W.ball.vx = -9; W.ball.vz = 0; W.pass = { id: 99, from: 0, to: u.i, kind: 'short', t0: W.t, x0: W.ball.x, z0: W.ball.z, tell: W.t, offside: [], next: 0, v0: 9 }; W.phase = 'live'; const z0 = u.z; inp.mv = { x: 0, z: 1 }; for (let i = 0; i < 40; i++) BU.step(W, 1 / 60, inp); t('받기: 공이 멀 때는 미는 대로 움직인다', u.z - z0 > 1.2, (u.z - z0).toFixed(1) + 'm');
}
{
  const R = {}; let bad = 0, n = 0, near = 9, far = 0;
  for (const press of [2, 3]) for (const st of ['good', 'chase']) for (const kind of ['A', 'B']) for (let s = 0; s < 110; s++) {
    const [W, inp] = scene(kind, s, press); let k = 0, hit = 0; while (W.phase !== 'done' && k++ < 900) { styles[st](W, inp); BU.step(W, 1 / 60, inp); const o = W.def.out; if (o && o.me && W.t > o.t + 0.1) { const d = Math.min(...W.oppList.map(q => dist(q, W.ball))), m = dist(W.user, W.ball); near = Math.min(near, d); far = Math.max(far, m); if (d < m) hit++; } }
    const o = W.def.out; if (o && o.me) { n++; R[o.kind] = (R[o.kind] || 0) + 1; if (hit > 2) bad++; }
  }
  t('되찾기: 내가 막거나 뺏은 공은 내 발밑에 있고, 달려오던 상대가 더 가까워지지 않는다', n > 40 && R.block > 8 && R.won > 15 && !bad && far < 0.9 && near > 0.5, `${n}번(${JSON.stringify(R)}) · 상대가 가장 가까이 온 거리 ${near.toFixed(2)}m · 공과 내 몸 ${far.toFixed(2)}m · 상대가 더 가까웠던 판 ${bad}`);
}
{
  /* 뺏긴 뒤 상대의 패스가 내 옆 1.2m 를 지난다: 볼 틈(0.25초)이 있으면 한 발 옮겨 끊고, 코앞에서 준 패스는 못 끊는다 */
  const cut = d => { const [W, inp] = scene('A', 3, 2), u = W.user, b = W.ball; for (const p of W.P) if (p !== u) { p.x = 45; p.z = -30 + p.i * 2.6; } u.x = -30; u.z = 0; u.vx = u.vz = 0; u.yaw = 0; const q = W.oppList[5]; b.owner = -1; b.x = -30 + d; b.z = 1.2; b.vx = -11; b.vz = 0; W.def.pass = { to: q.i, t0: W.t }; for (let i = 0; i < 100 && W.phase === 'def'; i++) { q.x = -48; q.z = 1.2; BU.step(W, 1 / 60, Object.assign(inp, { look: 0, mv: { x: 0, z: 0 }, face: 0 })); } return W.def.out && W.def.out.me; };
  t('뺏긴 뒤: 옆 1.2m 로 지나가는 상대 패스는 볼 틈이 있으면 한 발 옮겨 끊는다. 코앞에서 준 것은 못 끊는다', cut(12) === true && !cut(2), String([cut(12), cut(2)]));
}
void DEG; void hyp; console.log(`\n${pass} 통과 · ${fail} 실패`); process.exit(fail ? 1 : 0);
