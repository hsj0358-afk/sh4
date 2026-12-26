/* 코너킥 봇: 흰 원을 따라가고, 공이 닿기 직전에 누른다. o 로 일부러 틀리게 할 수 있다 */
'use strict';
const BU = require('./load.js'), CK = BU.CK, { yawTo, dist, hyp } = BU;
function play(o) {
  const c = o.c || CK.clean({}), t = typeof o.t === 'string' ? CK.find(c, o.t) : o.t, skill = BU.Skill.clean({});
  const W = BU.CK.create({ t, c, role: o.role, side: o.side || 'R', calm: !!o.calm, who: o.who, skill, kit: 'red', seed: o.seed || 1, no: 4 }), inp = BU.emptyInput(); let pressed = -9, n = 0, key = '', at = 0, held = null;       // react: 갈 곳이 바뀐 것을 그만큼 늦게 알아챈다
  while (W.phase !== 'done' && n++ < 60 * 70) {
    const u = W.user, C = W.ck; let s = o.idle ? null : o.early && C.st === 'sign' ? endOf(W) : CK.spot(W); const k0 = s ? Math.round(s.x / 2) + ',' + Math.round(s.z / 2) : ''; if (o.react) { if (k0 !== key) { key = k0; at = W.t; } if (W.t - at < o.react) s = held; else held = s; } inp.mv.x = inp.mv.z = 0; inp.look = yawTo(u, CK.gaze(W));
    if (s) { const d = dist(s, u); if (d > 0.35) { const k = Math.min(1, d / 1.2); inp.mv.x = (s.x - u.x) / d * k; inp.mv.z = (s.z - u.z) / d * k; } }
    if (u.k === 'K' && C.st === 'set' && W.t > 1) { const q = C.t.seq[0].at, D = hyp(q[0] - 52.2, q[1] - 33.7); const foot = o.foot || 'R'; inp.kick = { foot, power: o.power || D }; }
    const left = CK.mineIn(W), lead = o.lead == null ? 0.22 : o.lead; if (left != null && !o.idle && !o.mute && left < lead && W.t - pressed > 1) { pressed = W.t; inp.act = { side: 'L' }; }
    BU.step(W, 1 / 60, inp); if (o.watch) o.watch(W);
  }
  return { W, r: CK.review(W) };
}
const endOf = W => { const L = CK.path(W.ck.c, W.ck.t, W.user.k), p = L[L.length - 1]; return { x: p[0], z: p[1] * W.ck.m }; };
module.exports = { BU, CK, play };
