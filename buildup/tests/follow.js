'use strict';
const BU = require('./load.js'), S = BU.Skill, Z = BU.Scene, { wrap, dist, yawTo } = BU;
/* 패턴을 따라 하는 가상 선수: 원으로 가고, 약속한 동료에게 맞는 발로 준다(롱패스는 자신 있는 발). 18m 가 넘으면 강하게 */
function act(scene, seed, o) {
  o = o || {}; const W = BU.create({ scene, as: o.as, press: 2, seed, skill: S.BASE, calm: !!o.calm }), inp = BU.emptyInput(); let n = 0;
  while (W.phase !== 'done' && n++ < 3600) {
    const u = W.user, sp = Z.spot(W), m = Z.want(W), y = m && m !== u ? yawTo(u, m) : 0; inp.kick = null; inp.mv = { x: 0, z: 0 }; inp.look = yawTo(u, W.ball); const fc = W.ball.owner === u.i ? null : Z.face(W); inp.face = fc != null ? fc : y * (W.ball.owner === u.i ? 0.7 : 0.5);
    const to = (p, e) => { const d = dist(u, p); if (d > e) inp.mv = { x: (p.x - u.x) / d, z: (p.z - u.z) / d }; }; if (W.pass && W.pass.to === u.i && W.pass.meet) { to(W.pass.meet, 0.3); } else if (sp && !o.still) to(sp, 0.4);
    const nx = Z.next(W.scene), at = m && nx.us[W.usList.indexOf(m)], there = m && (Math.hypot(m.x - at[0], m.z - at[1]) < 2.5 || !W.ctrl || W.t - W.ctrl.t0 > 3 || BU.nearest(W.oppList, u).d < 5);       // 받을 동료가 자리에 온 뒤에, 상대가 붙으면 바로 준다
    if (W.ball.owner === u.i && !W.kick && W.t - W.ctrl.t0 > 0.6 && m && m !== u && there) { const g = o.wrong ? W.usList.find(p => p !== u && p !== m && p.g !== 'GK' && dist(p, u) < 26) || m : m, K = dist(u, g) > 27 ? 'long' : 'short', ph = wrap(yawTo(W.ball, g) - u.yaw), cost = f => BU.kickPlan(f, K, ph, { ballFoot: W.ctrl.foot }).wind - (K === 'long' ? S.chance(S.BASE, f, K, dist(u, g)) : 0), f = cost('R') <= cost('L') ? 'R' : 'L'; inp.kick = { foot: f, kind: K, target: g.i, point: g, firm: K === 'short' && dist(u, g) > 18 ? 0.8 : 0 }; }
    /* early: 몰고 갈 차례에 그만큼(m)만 가다가 그다음 동료에게, 또는 o.to 에게 준다 */
    if (o.early != null && m === u && W.ball.owner === u.i && !W.kick) { const a = Z.at(scene, W.scene.i, u.k), q = scene.steps.find((s, i) => i > W.scene.i && s.b !== u.k), g = o.to || q ? W.usList.find(p => p.k === (o.to || q.b)) : null; if (g) { inp.look = yawTo(u, g); inp.face = yawTo(u, g) * 0.7; if (dist(u, a) >= o.early) inp.kick = { foot: 'R', kind: 'short', target: g.i, point: g, firm: dist(u, g) > 18 ? 0.8 : 0 }; } }
    BU.step(W, 1 / 60, inp); if (o.watch) o.watch(W);
  } return W;
}
module.exports = act;
