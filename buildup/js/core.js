/* 빌드업 시뮬레이터 — 물리·몸·발 모델 (화면을 모른다. node 에서도 돈다)
 *
 * 좌표: x = 공격 방향(+x 가 상대 골문), z = 좌우(+z 가 오른쪽). 단위는 m, s.
 * yaw: 0 이면 +x 를 본다. 양수면 오른쪽(시계 방향)으로 돈다.
 */
(function (root) {
  'use strict';
  const BU = root.BU = root.BU || {};

  const PITCH = { L: 105, W: 68, hx: 52.5, hz: 34 };
  const DEG = Math.PI / 180;

  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const hyp = Math.hypot;
  const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
  const dist = (a, b) => hyp(a.x - b.x, a.z - b.z);
  const yawTo = (a, b) => Math.atan2(b.z - a.z, b.x - a.x);
  const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  /* 같은 시드면 같은 장면이 나온다 — '같은 장면 다시' 와 테스트가 여기에 기댄다. */
  function RNG(seed) {
    let s = (seed >>> 0) || 1;
    const r = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    r.range = (a, b) => a + (b - a) * r();
    r.gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += r(); return (u - 3) / 0.7071; };
    r.pick = a => a[Math.floor(r() * a.length)];
    r.weighted = pairs => { let t = 0; for (const p of pairs) t += p[1]; let v = r() * t; for (const p of pairs) { v -= p[1]; if (v <= 0) return p[0]; } return pairs[pairs.length - 1][0]; };
    return r;
  }

  /* ---------------------------------------------------------------- 공 */
  const ROLL_A = 1.0, ROLL_B = 0.21;      // 잔디 감속: a = A + B·v
  const G = 9.81;

  /* 처음 속도 v0 로 굴린 공이 t 초 뒤 간 거리와 속도 (닫힌 식) */
  function rollAt(v0, t) {
    const k = ROLL_B, c = ROLL_A / k;
    const tStop = Math.log((v0 + c) / c) / k;
    if (t > tStop) t = tStop;
    const e = Math.exp(-k * t);
    return { d: (v0 + c) / k * (1 - e) - c * t, v: (v0 + c) * e - c, tStop };
  }
  /* d 만큼 굴러 도착할 때 속도가 vEnd 가 되는 처음 속도 */
  function speedForRoll(d, vEnd) {
    let lo = vEnd, hi = 40;
    for (let i = 0; i < 30; i++) {
      const v = (lo + hi) / 2;
      let x = 0, u = v, n = 0; const dt = 0.02;
      while (x < d && u > vEnd && n++ < 600) { x += u * dt; u -= (ROLL_A + ROLL_B * u) * dt; }
      if (x >= d) hi = v; else lo = v;
    }
    return hi;
  }
  const _spd = {};
  function groundSpeed(d, vEnd) {           // 0.5 m 단위로 외워 둔다
    const k = Math.round(d * 2) + '|' + Math.round(vEnd * 4);
    return _spd[k] || (_spd[k] = speedForRoll(Math.round(d * 2) / 2, vEnd));
  }
  function timeForRoll(v0, d) {
    const end = rollAt(v0, 99);
    if (end.d < d) return Infinity;
    let lo = 0, hi = end.tStop;
    for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (rollAt(v0, m).d < d) lo = m; else hi = m; }
    return hi;
  }
  /* 뜬 공: 거리 d 를 각도 a 로 보낼 때의 수평·수직 속도와 체공 시간 */
  function lofted(d, angDeg) {
    const a = angDeg * DEG, v = Math.sqrt(d * G / Math.sin(2 * a));
    return { vh: v * Math.cos(a), vy: v * Math.sin(a), T: 2 * v * Math.sin(a) / G };
  }

  function stepBall(b, dt) {
    if (b.y > 0.001 || b.vy > 0.01) {
      b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt; b.vy -= G * dt;
      if (b.y <= 0) {
        b.y = 0;
        if (b.vy < -2.2) { b.vy = -b.vy * 0.46; b.vx *= 0.68; b.vz *= 0.68; b.bounced = (b.bounced || 0) + 1; }
        else { b.vy = 0; b.vx *= 0.8; b.vz *= 0.8; b.bounced = (b.bounced || 0) + 1; }
      }
      return;
    }
    const v = hyp(b.vx, b.vz);
    if (v < 0.05) { b.vx = b.vz = 0; return; }
    const nv = Math.max(0, v - (ROLL_A + ROLL_B * v) * dt), m = (v + nv) / 2 / v;
    b.x += b.vx * m * dt; b.z += b.vz * m * dt;
    b.vx *= nv / v; b.vz *= nv / v;
  }

  /* 앞으로의 공 자리. 가로채기·마중 계산이 모두 이 표를 읽는다. */
  function trajectory(b, tMax, dt) {
    const c = { x: b.x, z: b.z, y: b.y, vx: b.vx, vz: b.vz, vy: b.vy, bounced: 0 }, out = [];
    const n = Math.ceil(tMax / dt);
    for (let i = 0; i <= n; i++) {
      out.push({ t: i * dt, x: c.x, z: c.z, y: c.y, v: hyp(c.vx, c.vz), b: c.bounced });
      for (let k = 0; k < 3; k++) stepBall(c, dt / 3);
    }
    return out;
  }

  /* 서 있는 선수가 p 까지 가는 데 걸리는 시간 (지금 속도를 반영한 근사) */
  /* 달리기(m/s): 조기축구 선수 수준. 최고 시속 24km, 압박하러 갈 때 시속 13~21km. 근거는 README '속도'
   * top 최고 · plan 남이 몇 초에 닿을지 어림할 때 · acc 가속(m/s²) · press 압박 세기 0~1 · me 나: [앞, 전력 질주, 옆, 뒤, 공 몰기] · ck 코너킥에서 문전으로 뛰어드는 나 */
  const RUN = { top: 6.6, plan: 6.3, acc: 4.6, press: [3.7, 5.7], me: [5, 6.4, 3.8, 3.3, 4.4], ck: [5.4, 6.4, 4.1, 3.5, 4.7] };
  function timeToReach(pl, p, reach, vmax) {
    const dx = p.x - pl.x, dz = p.z - pl.z, d = hyp(dx, dz) - (reach || 0);
    if (d <= 0) return 0;
    const ux = dx / (d + (reach || 0)), uz = dz / (d + (reach || 0));
    const v0 = clamp(pl.vx * ux + pl.vz * uz, -3, vmax || pl.vmax), V = vmax || pl.vmax, A = pl.acc || RUN.acc;
    const tA = Math.max(0, (V - v0) / A), dA = v0 * tA + A * tA * tA / 2;
    if (dA >= d) return (-v0 + Math.sqrt(v0 * v0 + 2 * A * d)) / A;
    return tA + (d - dA) / V;
  }

  /* ---------------------------------------------------------------- 발
   *
   * phi = 패스 방향 − 몸(골반) 방향. 양수면 몸의 오른쪽이다.
   * 오른발 인사이드는 정면에서 왼쪽(몸을 가로지르는 쪽)이 편하고, 왼발은 거울이다.
   * 편한 범위 밖이면 정확도·세기가 떨어지고, 더 밖이면 몸을 먼저 돌려야 한다.
   */
  const FOOT = {
    R: {
      side: 1, ko: '오른발',
      short: { lo: -65, hi: 18, LO: -100, HI: 52, vmax: 22, sigma: 1.1, wind: 0.17, range: 34 },
      long: { lo: -48, hi: 14, LO: -72, HI: 34, sigma: 2.1, wind: 0.46, min: 20, range: 62 },
    },
    L: {
      side: -1, ko: '왼발',
      short: { lo: -18, hi: 65, LO: -52, HI: 100, vmax: 18.5, sigma: 1.8, wind: 0.21, range: 24 },
      long: { lo: -14, hi: 48, LO: -34, HI: 72, sigma: 4.2, wind: 0.5, min: 12, range: 40 }
    }
  };

  /* 패스 강도: 약 −1 · 보통 0 · 강 1. 값은 받는 사람에게 닿을 때의 공 빠르기(m/s)다.
   * 강하면 길목의 상대보다 먼저 지나가지만 덜 정확하고, 받는 동료가 잡기 어렵다. 약하면 그 반대다. */
  const POWER = { '-1': 7, 0: 9, 1: 11.5 }, arrive = pw => POWER[Math.sign(+pw || 0)];

  /* 0(불가)~1(편함) 과, 차기 전에 더 돌아야 하는 각도(도, 부호 있음) */
  function footFit(foot, kind, phi) {
    const k = FOOT[foot][kind];
    if (!k) return { ok: false, fit: 0, turn: 0 };
    const d = phi / DEG;
    if (d >= k.lo && d <= k.hi) return { ok: true, fit: 1, turn: 0 };
    if (d > k.hi) {
      if (d <= k.HI) return { ok: true, fit: 1 - 0.65 * (d - k.hi) / (k.HI - k.hi), turn: 0 };
      return { ok: true, fit: 0.35, turn: d - k.HI };
    }
    if (d >= k.LO) return { ok: true, fit: 1 - 0.65 * (k.lo - d) / (k.lo - k.LO), turn: 0 };
    return { ok: true, fit: 0.35, turn: d - k.LO };
  }

  /* 차기까지 걸리는 시간과 오차.
   * ballFoot: 공이 지금 어느 발 앞에 있나. 반대발로 차려면 한 번 옮겨야 한다. */
  function kickPlan(foot, kind, phi, o) {
    const k = FOOT[foot][kind];
    if (!k) return null;
    const f = footFit(foot, kind, phi);
    const shift = o.ballFoot && o.ballFoot !== foot ? 0.26 : 0;
    const turnT = Math.abs(f.turn) > 4 ? 0.1 + Math.abs(f.turn) / 210 : 0;      // 몸을 돌리려면 공을 한 번 더 건드려야 한다
    const wind = k.wind + (1 - f.fit) * 0.18 + shift + turnT;
    const press = clamp((2.6 - (o.pressDist == null ? 9 : o.pressDist)) / 2.6, 0, 1);
    const sigma = k.sigma * (1 + (1 - f.fit) * 2.8 + press * 0.8 + (o.moving || 0) * 0.35 + (o.firm > 0 ? 0.35 : 0) + (o.oneTouch ? 0.9 : 0));
    return { wind, shift, turn: f.turn, turnT, sigma, fit: f.fit, vmax: (k.vmax || 99) * (0.66 + 0.34 * f.fit), pace: 0.8 + 0.2 * f.fit };
  }

  /* 첫 터치.
   * src   = 공이 온 쪽(몸 기준 각도, 라디안). 음수면 왼쪽에서 왔다.
   * touch = 공을 보낼 쪽(몸 기준 각도) 또는 null(발밑에 세움)
   * 먼 발(공이 온 쪽의 반대발)로 받으면 몸이 열려 반대쪽으로 바로 나갈 수 있고,
   * 가까운 발로 받으면 공이 온 쪽으로 되돌리기는 쉽지만 반대쪽으로는 늦다. */
  function touchPlan(foot, src, touch, speed) {
    const side = FOOT[foot].side, sd = src / DEG;
    const far = Math.abs(sd) > 12 ? Math.sign(sd) !== side : null;     // null = 정면에서 온 공
    let settle = 0.24, sigma = 7, turnRate = 330, q = 1;
    if (Math.abs(sd) > 105) { q -= 0.45; settle += 0.28; sigma += 14; turnRate = 180; }  // 등 뒤에서 온 공
    else if (Math.abs(sd) > 80) { q -= 0.15; settle += 0.08; sigma += 5; }
    const away = touch != null && Math.abs(sd) > 12 && Math.sign(Math.sin(touch)) === -Math.sign(sd) && Math.abs(touch) > 20 * DEG;
    const back = touch != null && Math.abs(touch) > 115 * DEG;
    if (far === true) { if (away) q += 0.05; else if (touch != null && !away && Math.abs(touch) > 20 * DEG) { q -= 0.1; settle += 0.08; } }
    if (far === false) {
      turnRate = 190;
      if (away) { q -= 0.28; settle += 0.24; sigma += 8; }
      else settle += 0.05;
    }
    if (back) { q -= 0.12; settle += 0.12; sigma += 5; }
    if (foot === 'L') { q -= 0.06; sigma += 2; }
    const hot = clamp((speed - 10.5) / 9, 0, 1);
    q -= hot * 0.22; sigma += hot * 8; settle += hot * 0.08;
    return { far, away, settle, sigma, turnRate, q: clamp(q, 0.1, 1) };
  }

  Object.assign(BU, {
    PITCH, DEG, clamp, lerp, hyp, wrap, dist, yawTo, smooth, RNG, G,
    rollAt, groundSpeed, timeForRoll, lofted, stepBall, trajectory, timeToReach,
    FOOT, POWER, RUN, arrive, footFit, kickPlan, touchPlan
  });
  if (typeof module !== 'undefined') module.exports = BU;
})(typeof globalThis !== 'undefined' ? globalThis : this);
