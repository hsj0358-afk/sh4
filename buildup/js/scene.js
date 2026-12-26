/* 빌드업 시뮬레이터 — 코치가 그린 빌드업 패턴 (화면을 모른다)
 *
 * 패턴 하나 = 그림 여러 장. 그림마다 '누가 공을 가졌나'와 22명의 자리가 있다. 선수는 열한 자리 가운데 어느 자리로나 연습한다.
 *   { v:2, id, name, form:'4231', opp:'442', me:'LCB', auto:false, steps:[ { b:'GK', us:[[x,z]×11], op:[[x,z]×11], says:{ '*':'모두에게', LCB:'이 자리에게' } }, … ] }
 *   me 는 자리를 고르지 않았을 때의 자리. says 가 비어 있으면 그림에서 읽은 할 일(move)을 보여 준다
 *   us 는 T.ATTACK[form], op 는 T.DEFEND[opp] 의 순서. 좌표는 미터 (x: 상대 골문 쪽 +, z: 오른쪽 +)
 * 진행: 모두 다음 그림의 자리로 움직이고, 내가 가야 할 자리는 흰 원이다. 다음 그림의 주인이 공을 잡으면 한 장 넘어간다.
 *   동료 차례면 내가 원 안에 들어왔을 때(늦어도 4.5초 뒤) 동료가 차고, 내 차례면 내가 그 동료에게 줘야 한다.
 *   auto:false 면 상대는 그린 자리로만 움직이고 내 패스만 끊는다. true 면 평소처럼 스스로 압박한다.
 */
(function (root) {
  'use strict';
  const BU = root.BU, { clamp, dist, yawTo } = BU, T = BU.T, MAX = 8, WAIT = 4.5, IN = 2.2;
  const h5 = v => Math.round(v * 2) / 2, pt = (p, d) => { const x = p && +p[0], z = p && +p[1]; return isFinite(x) && isFinite(z) ? [h5(clamp(x, -52, 52)), h5(clamp(z, -34, 34))] : d; };
  const keys = f => T.ATTACK[f].map(s => s.k), at = (sc, i, k) => { const q = sc.steps[i].us[keys(sc.form).indexOf(k)]; return { x: q[0], z: q[1] }; };
  const label = (sc, k) => (T.ATTACK[sc.form].find(s => s.k === k) || { lab: k }).lab;

  /* 점 q 와 선분 ab 의 거리, 그리고 q 를 그 선분에서 m 미터 밖으로 밀어내기 */
  function off(q, a, b) { const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz, t = L ? clamp(((q.x - a.x) * dx + (q.z - a.z) * dz) / L, 0, 1) : 0, c = { x: a.x + dx * t, z: a.z + dz * t }; return { d: dist(q, c), c }; }
  function push(q, a, b, m) { const o = off(q, a, b); if (o.d >= m) return; let ux = q.x - o.c.x, uz = q.z - o.c.z, l = Math.hypot(ux, uz); if (l < 0.3) { ux = 1; uz = 0; l = 1; } q.x = o.c.x + ux / l * m; q.z = o.c.z + uz / l * m; }
  /* 그림 i 의 공 주인이 다음 그림의 주인에게 줄 때 패스길에서 가장 가까운 상대까지의 거리 */
  function lane(sc, i) { const n = sc.steps[i + 1]; if (!n || n.b === sc.steps[i].b) return null; const a = at(sc, i, sc.steps[i].b), b = at(sc, i + 1, n.b); return { a, b, D: dist(a, b), gap: Math.min(...n.op.slice(1).map(q => off({ x: q[0], z: q[1] }, a, b).d)) }; }

  /* 공이 k 선수의 (x,z) 에 있을 때 22명의 자연스러운 자리. 새 그림을 그릴 때의 밑그림 */
  function layout(form, opp, k, x, z) {
    const W = BU.create({ form, oppForm: opp, side: 'LCB', press: 2, seed: 11, source: 'GK' }), h = W.usList.find(p => p.k === k); W.plan = {}; W.script = null; W.pass = null; W.focus = { x, z }; Object.assign(W.ball, { x, z, owner: h.i }); W.ctrl = { p: h.i, t0: 0, settle: 0 };
    for (const p of W.usList) { const b = p === h ? { x, z } : T.attackBase(W, p); p.x = p.tx = b.x; p.z = p.tz = b.z; }
    for (let n = 0; n < 8; n++) { T.defendThink(W); for (const q of W.oppList) { q.x = q.tx; q.z = q.tz; } }
    for (const q of W.oppList) push(q, { x, z }, { x, z }, 4.5);               // 압박하러 온 상대가 공 위에 겹쳐 서지 않게
    return { b: k, us: W.usList.map(p => [h5(p.x), h5(p.z)]), op: W.oppList.map(p => [h5(p.x), h5(p.z)]), says: {} };
  }

  /* 밖에서 들어온 장면(저장된 것·공유 코드)을 쓸 수 있는 모양으로 고친다. 못 쓰면 null */
  function clean(s) {
    if (!s || typeof s !== 'object' || !T.ATTACK[s.form] || !Array.isArray(s.steps)) return null;
    const opp = T.DEFEND[s.opp] ? s.opp : '442', K = keys(s.form), me = K.includes(s.me) ? s.me : 'LCB', txt = v => String(v || '').slice(0, 60);
    const says = q => { const o = {}; if (q.says && typeof q.says === 'object') { for (const k of ['*'].concat(K)) if (txt(q.says[k]).trim()) o[k] = txt(q.says[k]); } else if (txt(q.say).trim()) o[me] = txt(q.say); return o; };       // 예전에는 한 자리에게만 하는 말이었다
    const steps = s.steps.slice(0, MAX).map(q => { if (!q || !K.includes(q.b) || !Array.isArray(q.us) || !Array.isArray(q.op)) return null; const us = K.map((k, i) => pt(q.us[i])), op = T.DEFEND[opp].map((k, i) => pt(q.op[i])); return us.concat(op).every(Boolean) ? { b: q.b, us, op, says: says(q) } : null; }).filter(Boolean);
    return steps.length < 2 ? null : { v: 2, id: String(s.id || Math.random().toString(36).slice(2, 9)).slice(0, 16), name: String(s.name || '이름 없는 패턴').slice(0, 30), form: s.form, opp, me, auto: !!s.auto, steps };
  }

  /* 좌우 뒤집기: 왼쪽으로 푸는 패턴을 오른쪽으로 */
  const flipK = k => k === 'STL' ? 'STR' : k === 'STR' ? 'STL' : /^L/.test(k) ? 'R' + k.slice(1) : /^R/.test(k) ? 'L' + k.slice(1) : /L$/.test(k) ? k.slice(0, -1) + 'R' : /R$/.test(k) ? k.slice(0, -1) + 'L' : k;
  function mirror(s) {
    const K = keys(s.form), D = T.DEFEND[s.opp].map(q => q.k), f = (L, ks) => ks.map(k => { const p = L[ks.indexOf(flipK(k))]; return [p[0], -p[1]]; });
    return clean(Object.assign({}, s, { me: flipK(s.me), steps: s.steps.map(q => ({ b: flipK(q.b), us: f(q.us, K), op: f(q.op, D), says: Object.fromEntries(Object.entries(q.says).map(([k, t]) => [flipK(k), t.replace(/왼쪽|오른쪽|왼발|오른발|\b[LR](?:C?B|W)\b/g, w => ({ 왼쪽: '오른쪽', 오른쪽: '왼쪽', 왼발: '오른발', 오른발: '왼발' }[w] || flipK(w)))])) })) }));
  }

  /* 처음부터 들어 있는 본보기 넷 (왼쪽 센터백 기준) */
  function make(id, name, form, opp, list) {
    const K = keys(form);
    const s = { v: 2, id, name, form, opp, me: 'LCB', auto: false, steps: list.map(([b, x, z, say, set]) => { const q = layout(form, opp, b, x, z); q.says = typeof say === 'string' ? { LCB: say } : say; for (const k in set || {}) q.us[K.indexOf(k)] = set[k]; return q; }) };
    /* 본보기의 정답 길은 열려 있어야 한다: 공이 떠날 때와 닿을 때 그 길목의 상대를 비켜 세운다 (먼 패스일수록 넓게) */
    s.steps.forEach((q, i) => { const w = lane(s, i); if (w) for (const st of [q, s.steps[i + 1]]) st.op = st.op.map((o, j) => { const p = { x: o[0], z: o[1] }; if (j) push(p, w.a, w.b, clamp(w.D * 0.36, 4, 9)); return [h5(p.x), h5(p.z)]; }); }); return clean(s);
  }
  const samples = () => [
    make('s1', '골키퍼에게 받아 옆으로 풀기', '4231', '442', [
      ['GK', -47, 0, { '*': '골키퍼가 잡으면 바로 벌린다' }, { LCB: [-38, -10] }],
      ['LCB', -39.5, -19, { LCB: '박스 모서리 밖, 몸을 열고 받는다', GK: '압박이 오기 전에 옆으로 정확하게', LB: '옆줄까지 벌려 다음 패스를 기다린다', RCB: '골문 쪽에서 뒤를 받친다', DM: '상대 앞줄 사이로 얼굴을 보여 준다' }, { LB: [-28, -30.5] }],
      ['LB', -25, -30.5, { LCB: '주고 나서 안쪽 뒤에서 받쳐 준다', LB: '옆줄을 등지고 앞을 보며 받는다', DM: 'LB 가 줄 수 있는 안쪽에 선다', LW: '높이 올라가 상대 풀백을 묶는다' }, { LCB: [-36, -15] }]]),
    make('s2', '반대쪽이 막히면 받쳐서 방향 바꾸기', '4231', '442', [
      ['RB', -26, 29, { '*': '공이 반대쪽이면 가운데로 좁힌다' }, { LCB: [-37, -2] }],
      ['RCB', -36, 13, { LCB: '옆 센터백보다 두세 걸음 뒤로', RCB: 'RB 뒤에서 받아 고개를 반대로', RB: '앞이 막히면 서두르지 말고 뒤로', LB: '아직 좁게, 다음에 벌릴 준비' }, { LCB: [-39, -8] }],
      ['LCB', -39, -11, { LCB: '뒤에서 받아 몸을 왼쪽으로 연다', RCB: '한 박자에 옆으로, 약하지 않게', LB: '공이 넘어오는 동안 옆줄로 벌린다', GK: '막히면 받을 수 있게 가운데 뒤에' }, { LB: [-31, -29] }],
      ['LB', -30, -29.5, { LCB: '한 박자에 반대쪽으로', LB: '앞을 보며 받아 비어 있는 앞으로', LW: '안쪽으로 들어가 LB 의 앞을 비운다' }, { LCB: [-37, -15] }]]),
    make('s3', '미드필더가 내려오면 더 넓게 올라가기', '4141', '442', [
      ['GK', -47, 0, { '*': '6번이 두 센터백 사이로 내려온다' }, { LCB: [-38, -10] }],
      ['DM', -39, 0, { LCB: '6번이 받으면 옆줄 쪽으로 넓게', RCB: '6번이 받으면 옆줄 쪽으로 넓게', DM: '두 센터백 사이로 내려와 몸을 반쯤 열고', LB: '센터백이 벌리면 더 높이 올라간다', RB: '센터백이 벌리면 더 높이 올라간다' }, { LCB: [-34, -20], RCB: [-34, 20] }],
      ['LCB', -32, -21, { LCB: '앞으로 한 걸음 나가며 받는다', DM: '벌린 쪽으로 주고 그 자리에서 받쳐 준다', CML: '상대 미드필더 사이로 움직여 몸을 연다' }, { RCB: [-34, 18] }],
      ['CML', -12, -13, { LCB: '줄 사이의 동료에게 찔러 준다', CML: '돌아설 수 있게 반쯤 연 몸으로', LW: '상대 풀백을 끌고 안쪽이나 뒤로' }, { LCB: [-28, -17] }]]),
    make('s4', '끌어낸 뒤 골키퍼로 돌려 반대로', '442', '4231', [
      ['LCB', -34, -13, { LCB: '내가 공을 갖고 상대를 끌어낸다' }],
      ['GK', -48, -2, { LCB: '붙으면 골키퍼에게 주고 옆으로 빠진다', GK: '골문 옆으로 비켜서서 반대발 쪽으로 받는다', RCB: '반대쪽으로 넓게 벌린다', RB: '옆줄에서 다음을 준비한다' }, { LCB: [-40, -17] }],
      ['RCB', -38, 17, { LCB: '반대쪽으로 풀린다. 나는 가운데 뒤를 채운다', GK: '한 번에 반대쪽으로', RCB: '앞을 보며 받는다', RB: 'RCB 가 받으면 앞으로 올라간다' }, { LCB: [-41, -6] }]])
  ];

  /* ------------------------------------------------ 이 자리는 무엇을 하나 */
  /* 코치가 적은 말. 그 자리에게 한 말이 먼저고, 없으면 모두에게 한 말 */
  const say = (sc, i, k) => { const w = sc.steps[i].says; return w[k] || w['*'] || ''; };
  /* 앞 그림에서 이 그림까지의 움직임을 말로: '왼쪽 앞으로 6m' */
  function move(sc, i, k) {
    const a = at(sc, i - 1, k), b = at(sc, i, k), dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); if (d < 1.5) return '제자리에서';
    const side = Math.abs(dz) > d * 0.38 ? (dz < 0 ? '왼쪽' : '오른쪽') : '', fore = Math.abs(dx) > d * 0.38 ? (dx > 0 ? '앞' : '뒤') : ''; return `${[side, fore].filter(Boolean).join(' ')}으로 ${Math.round(d)}m`.replace('뒤으로', '뒤로');
  }
  /* 그림 i 에서 k 의 역할: give 주기 · take 받기 · carry 몰고 가기 · run 공 없이 */
  const role = (sc, i, k) => { const p = sc.steps[i - 1].b, n = sc.steps[i].b; return p === k ? (n === k ? 'carry' : 'give') : n === k ? 'take' : 'run'; };
  /* 자리마다 그림을 따라 할 일. 처음 보는 선수가 시작하기 전에 읽는다 */
  const jobs = (sc, k) => sc.steps.slice(1).map((q, j) => { const i = j + 1, r = role(sc, i, k), p = label(sc, sc.steps[i - 1].b), n = label(sc, q.b), m = move(sc, i, k), w = say(sc, i, k); return { i, role: r, head: r === 'give' ? `${n}에게 주기` : r === 'take' ? `${p}에게 받기` : r === 'carry' ? '공 몰고 가기' : p === n ? '공을 몰고 가는 동안' : `${p} → ${n}`, text: [m === '제자리에서' && w ? '' : m + (m === '제자리에서' ? ' 기다리기' : ' 움직이기'), w].filter(Boolean).join('. ') }; });
  /* 공을 가장 많이 만지는 필드 자리 */
  const busy = sc => { const c = {}; sc.steps.forEach(q => { if (q.b !== 'GK') c[q.b] = (c[q.b] || 0) + 1; }); return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || sc.me; };

  /* ------------------------------------------------ 진행 */
  const cur = S => S.s.steps[S.i], next = S => S.s.steps[S.i + 1] || null;
  function start(W, sc) {
    const q = sc.steps[0], h = W.usList.find(p => p.k === q.b);
    W.usList.forEach((p, i) => { p.x = p.tx = q.us[i][0]; p.z = p.tz = q.us[i][1]; }); W.oppList.forEach((p, i) => { p.x = p.tx = q.op[i][0]; p.z = p.tz = q.op[i][1]; });
    W.ball.x = h.x + 0.5; W.ball.z = h.z; W.ball.owner = h.i; W.focus = { x: h.x, z: h.z }; W.script = null; W.nextRun = 1e9; W.plan = {};
    W.ctrl = { p: h.i, foot: 'R', t0: 0, settle: 0.3, state: 'feet', heavy: false }; W.phase = 'live';
    for (const p of W.P) p.yaw = p.head = p === h ? 0 : yawTo(p, W.ball);
    W.scene = { s: sc, i: 0, t0: 0, holder: h.i, log: [], fail: null, endAt: 0 }; pace(W); return W;
  }
  function pace(W) {
    const S = W.scene, q = next(S) || cur(S);
    W.usList.forEach((p, i) => { p.tx = q.us[i][0]; p.tz = q.us[i][1]; p.sv = clamp(dist(p, { x: p.tx, z: p.tz }) / 2.4, 1.6, 6.6); }); W.oppList.forEach((p, i) => { if (S.s.auto) return; p.tx = q.op[i][0]; p.tz = q.op[i][1]; p.sv = clamp(dist(p, { x: p.tx, z: p.tz }) / 2.4, 1.6, 6.6); });
  }
  const goTo = (p, a) => { p.tx = a[0]; p.tz = a[1]; p.spd = p.sv || 3; p.run = null; };
  function mate(W, p) { const S = W.scene; goTo(p, (next(S) || cur(S)).us[W.usList.indexOf(p)]); }
  function opp(W) { const S = W.scene, q = next(S) || cur(S); W.presser = -1; W.pi = 0; W.oppList.forEach((p, i) => goTo(p, q.op[i])); }
  /* 내가 가야 할 자리. 내가 공을 갖고 있으면, 다음 그림에서도 내가 공 주인일 때(몰고 가기)만 */
  function spot(W) { const S = W.scene, n = next(S), q = n || cur(S); if (W.ball.owner === W.user.i && (!n || n.b !== W.user.k)) return null; const p = q.us[W.usList.indexOf(W.user)]; return { x: p[0], z: p[1] }; }
  const want = W => { const n = next(W.scene); return n ? W.usList.find(p => p.k === n.b) : null; };
  function advance(W) { const S = W.scene; S.i++; S.t0 = W.t; if (!next(S)) S.endAt = W.t + 0.9; pace(W); W.note('scene', { i: S.i }); }
  /* 동료가 공을 가졌을 때 */
  function carry(W, p, kick) {
    const S = W.scene, n = next(S), me = W.user, i = W.usList.indexOf(p); p.wantYaw = null; p.run = null; if (!n) { p.tx = p.x; p.tz = p.z; return; }
    const held = W.t - Math.max(W.ctrl.settle, S.t0);
    if (n.b === p.k) { goTo(p, n.us[i]); if (dist(p, { x: p.tx, z: p.tz }) < 1 || held > 5) { const a = spot(W), d = dist(me, a); if (d >= IN && held < WAIT + 0.5) return; S.log.push({ i: S.i + 1, kind: 'place', d, t: W.t, late: d >= IN }); advance(W); } return; }
    p.tx = p.x; p.tz = p.z; p.spd = 1.5; const m = want(W), a = spot(W), d = dist(me, a), j = W.usList.indexOf(m); p.wantYaw = yawTo(p, m);
    const nd = BU.nearest(W.oppList, p).d, set = d < IN && (m === me || dist(m, { x: n.us[j][0], z: n.us[j][1] }) < 3);
    if ((set && held > (nd < 3.5 ? 0.25 : 1)) || held > WAIT || (S.s.auto && nd < 3 && held > 0.25)) { S.log.push({ i: S.i + 1, kind: 'place', d, t: W.t, late: d >= IN }); kick(W, p, m, dist(p, m) > 32 ? 'long' : 'short'); }
  }
  /* 한 장 넘어갔나, 끊겼나. 끝났으면 { kind, by } */
  function judge(W) {
    const S = W.scene, b = W.ball, n = next(S), o = b.owner;
    if (o < 0) return null; if (!n) return W.t > S.endAt && !W.P[o].team ? { kind: 'success', by: o } : null;       // 공이 우리 발에 있을 때만 끝까지 간 것이다
    const p = W.P[o]; if (p.team) return null;
    if (o === S.holder) { if (p.user && n.b === p.k && dist(p, spot(W)) < 1.5) { S.log.push({ i: S.i + 1, kind: 'carry', t: W.t }); advance(W); } return null; }
    const mine = W.P[S.holder].user; S.holder = o;
    if (p.k === n.b) { if (mine) S.log.push({ i: S.i + 1, kind: 'pass', to: p.k, ok: true, t: W.t }); advance(W); return null; }
    S.fail = { i: S.i + 1, kind: mine ? 'pass' : 'stray', to: p.k, want: n.b }; if (mine) S.log.push({ i: S.i + 1, kind: 'pass', to: p.k, want: n.b, ok: false, t: W.t }); return { kind: 'hold', by: o };
  }

  BU.Scene = { MAX, IN, keys, at, label, layout, clean, mirror, samples, say, move, role, jobs, busy, start, mate, opp, carry, judge, spot, want, next, cur, lane };
  if (typeof module !== 'undefined') module.exports = BU;
})(typeof globalThis !== 'undefined' ? globalThis : this);
