/* 빌드업 시뮬레이터 — 코치가 그린 빌드업 패턴 (화면을 모른다)
 *
 * 패턴 하나 = 그림 여러 장. 그림마다 '누가 공을 가졌나'와 22명의 자리가 있다. 선수는 열한 자리 가운데 어느 자리로나 연습한다.
 *   { v:2, id, name, form:'4231', opp:'442', me:'LCB', auto:false, steps:[ { b:'GK', us:[[x,z]×11], op:[[x,z]×11], says:{ '*':'모두에게', LCB:'이 자리에게' } }, … ] }
 *   me 는 자리를 고르지 않았을 때의 자리. says 가 비어 있으면 그림에서 읽은 할 일(move)을 보여 준다
 *   us 는 T.ATTACK[form], op 는 T.DEFEND[opp] 의 순서. 좌표는 미터 (x: 상대 골문 쪽 +, z: 오른쪽 +)
 * 진행: 모두 다음 그림의 자리로 움직이고, 내가 가야 할 자리는 흰 원이다. 다음 그림의 주인이 공을 잡으면 한 장 넘어간다.
 *   동료 차례면 내가 원 안에 들어왔을 때 동료가 찬다. 내가 받을 차례면 4.5초까지, 아니면 뛰어서 갈 만큼(1초~)만 기다린다.
 *   공 뒤를 받치는 사람은 공이 떠날 때까지 뒤에 남고(hold), 준 사람은 곧바로 다음 자리로 뛴다(gave). 내 차례면 내가 그 동료에게 줘야 한다.
 *   auto:false 면 상대는 그린 자리로만 움직이고 내 패스만 끊는다. true 면 평소처럼 스스로 압박한다.
 *   W.opt.calm(익히기) 이면 상대는 그린 자리에 서 있기만 하고, 동료는 내가 자리에 와서 몸을 열 때까지 기다린다. 순서와 자리부터 외우는 단계다
 */
(function (root) {
  'use strict';
  const BU = root.BU, { clamp, dist, yawTo } = BU, T = BU.T, MAX = 8, WAIT = 4.5, SLOW = 14, IN = 2.2;
  const h5 = v => Math.round(v * 2) / 2, pt = (p, d) => { const x = p && +p[0], z = p && +p[1]; return isFinite(x) && isFinite(z) ? [h5(clamp(x, -52, 52)), h5(clamp(z, -34, 34))] : d; };
  const keys = f => T.ATTACK[f].map(s => s.k), at = (sc, i, k) => { const q = sc.steps[i].us[keys(sc.form).indexOf(k)]; return { x: q[0], z: q[1] }; };
  const label = (sc, k) => (T.ATTACK[sc.form].find(s => s.k === k) || { lab: k }).lab;

  /* 점 q 와 선분 ab 의 거리, 그리고 q 를 그 선분에서 m 미터 밖으로 밀어내기 */
  function off(q, a, b) { const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz, t = L ? clamp(((q.x - a.x) * dx + (q.z - a.z) * dz) / L, 0, 1) : 0, c = { x: a.x + dx * t, z: a.z + dz * t }; return { d: dist(q, c), c }; }
  function push(q, a, b, m) { const o = off(q, a, b); if (o.d >= m) return; let ux = q.x - o.c.x, uz = q.z - o.c.z, l = Math.hypot(ux, uz); if (l < 0.3) { ux = 1; uz = 0; l = 1; } q.x = o.c.x + ux / l * m; q.z = o.c.z + uz / l * m; }
  /* 그림 i 의 공 주인이 다음 그림의 주인에게 줄 때 패스길에서 가장 가까운 상대까지의 거리 */
  function lane(sc, i) { const n = sc.steps[i + 1]; if (!n || n.b === sc.steps[i].b) return null; const a = at(sc, i, sc.steps[i].b), b = at(sc, i + 1, n.b); return { a, b, D: dist(a, b), gap: Math.min(...n.op.slice(1).map(q => off({ x: q[0], z: q[1] }, a, b).d)) }; }

  /* 뒤를 받치는 자리. 공이 두 센터백 앞으로 나가면 센터백은 공보다 뒤, 같은 쪽 풀백보다 뒤에 선다. 공 쪽 센터백은 풀백이 비운 옆을, 다른 센터백은 가운데를 맡고,
   * 공이 옆에 있으면 반대쪽 풀백은 가운데로 좁히고, 6번은 공 가까이에서 받을 각을 주다가, 공이 윙이나 줄 사이까지 가면 그 뒤에 남는다. 공이 멀리 갈수록 줄도 따라 올라간다 (공이 -25m 면 줄은 -35m, -7m 면 -24m) */
  function cover(L, k, x, z) {
    const P = q => L.find(p => p.k === q), sg = z < 0 ? -1 : 1, near = sg < 0 ? 'L' : 'R', far = sg < 0 ? 'R' : 'L'; if (x < -33 || /^(LCB|RCB|GK)$/.test(k)) return;
    const X = x - (6 + 0.42 * (x + 34)), zc = Math.abs(z) > 20 ? 17 : clamp(Math.abs(z), 7, 12), put = (q, a, b) => { const p = P(q); if (p && q !== k) { p.x = a; p.z = b; } };
    put(near + 'CB', X, sg * zc); put(far + 'CB', X, sg * (zc - 15)); const fb = P(near + 'B'), of = P(far + 'B'); if (near + 'B' !== k) fb.x = Math.max(Math.abs(z) < 10 ? Math.min(fb.x, x + 2) : fb.x, X + 9);
    if (Math.abs(z) < 10) put(far + 'B', Math.min(of.x, x - 1), of.z); else put(far + 'B', X + 7, sg * (zc - 31.5));
    const six = P('DM') || P('CML'); if (six && six.k !== k) six.x = clamp(six.x, X + 6, x > -18 ? x - 7 : x + 2);
  }
  /* 공이 k 선수의 (x,z) 에 있을 때 22명의 자연스러운 자리. 새 그림을 그릴 때의 밑그림 */
  function layout(form, opp, k, x, z) {
    const W = BU.create({ form, oppForm: opp, side: 'LCB', press: 2, seed: 11, source: 'GK' }), h = W.usList.find(p => p.k === k); W.plan = {}; W.script = null; W.pass = null; W.focus = { x, z }; Object.assign(W.ball, { x, z, owner: h.i }); W.ctrl = { p: h.i, t0: 0, settle: 0 };
    for (const p of W.usList) { const b = p === h ? { x, z } : T.attackBase(W, p); p.x = p.tx = b.x; p.z = p.tz = b.z; }
    cover(W.usList, k, x, z);
    const L = W.usList.filter(p => p !== h && p.g !== 'GK').sort((a, b) => dist(a, h) - dist(b, h)); for (let n = 0; n < 3; n++) L.forEach((p, i) => { for (const q of [h].concat(L.slice(0, i))) push(p, q, q, 6); p.tx = p.x = clamp(p.x, -50, 48); p.tz = p.z = clamp(p.z, -32.5, 32.5); });       // 동료끼리 겹쳐 서지 않게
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

  /* 처음부터 들어 있는 기본 패턴. 우리 포메이션에 맞춰 그때 만든다. 왼쪽으로 푸는 것과 그 거울 */
  /* 약속한 패스길은 열려 있어야 한다: 공이 떠날 때와 닿을 때 그 길목의 상대를 비켜 세운다 (먼 패스일수록 넓게) */
  function clear(s, i, list) {
    const w = lane(s, i), K = keys(s.form), two = w && [s.steps[i].b, s.steps[i + 1].b]; if (!w) return;
    for (const st of list) st.us = st.us.map((o, j) => { const p = { x: o[0], z: o[1] }; if (j && !two.includes(K[j])) push(p, w.a, w.b, 3); return [h5(p.x), h5(p.z)]; });       // 우리 동료도 길을 비킨다
    const part = L => { for (const st of L) st.op = st.op.map((o, j) => { const p = { x: o[0], z: o[1] }; if (j) push(p, w.a, w.b, clamp(w.D * 0.36, 4, 9)); return [h5(p.x), h5(p.z)]; }); }; part(list);
    /* 상대가 다음 자리로 뛰다가 패스길을 가로질러 우연히 끊지 않게, 길 앞에서 멈춰 세운다 */
    const ux = w.b.x - w.a.x, uz = w.b.z - w.a.z, side = q => ux * (q[1] - w.a.z) - uz * (q[0] - w.a.x), A = s.steps[i].op, to = s.steps[i + 1];
    to.op = to.op.map((q, j) => { const p = A[j], a = side(p), b = side(q); if (!j || a * b >= 0) return q; const t = a / (a - b), x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t, u = ((x - w.a.x) * ux + (z - w.a.z) * uz) / (ux * ux + uz * uz); return u < -0.05 || u > 1.05 ? q : [h5(p[0] + (q[0] - p[0]) * t * 0.6), h5(p[1] + (q[1] - p[1]) * t * 0.6)]; });
    part([to]);
  }
  /* 그리기: 마지막 그림에서 k 에게 패스를 잇는다. k 는 서 있던 자리에서 받고(24m 넘게 멀면 10m 까지 내려와서), 나머지 21명은 공의 자리에 맞춰 옮긴다. 공 가진 선수 자신이면 8m 몰고 나간다 */
  function extend(s, k, keep) {
    const i = s.steps.length - 1, b = s.steps[i].b, p = at(s, i, k), c = at(s, i, b), D = dist(p, c), t = D > 24 ? Math.max(22, D - 10) / D : 1, go = k === b ? { x: clamp(p.x + 8, -52, 28), z: p.z } : { x: h5(c.x + (p.x - c.x) * t), z: h5(c.z + (p.z - c.z) * t) }; s.steps.push(layout(s.form, s.opp, k, go.x, go.z)); clear(s, i, keep ? [s.steps[i + 1]] : [s.steps[i], s.steps[i + 1]]); return s;
  }
  /* 상대 포메이션을 바꾸면 그림마다 상대만 다시 세운다 */
  function against(s, opp) { s.opp = opp; s.steps.forEach((q, i) => { const p = at(s, i, q.b); q.op = layout(s.form, opp, q.b, p.x, p.z).op; }); s.steps.forEach((q, i) => clear(s, i, [q, s.steps[i + 1]])); return s; }
  function make(id, name, form, opp, list) {
    const K = keys(form);
    const s = { v: 2, id, name, form, opp, me: 'LCB', auto: false, steps: list.map(([b, x, z, say, set]) => { const q = layout(form, opp, b, x, z); q.says = typeof say === 'string' ? { LCB: say } : say; for (const k in set || {}) if (k[0] === 'o') q.op[+k.slice(1)] = set[k]; else q.us[K.indexOf(k)] = set[k]; return q; }) };
    s.steps.forEach((q, i) => clear(s, i, [q, s.steps[i + 1]])); return clean(s);
  }
  /* 포메이션마다 같은 일을 하는 자리: 뒤에서 받는 6번 · 줄 사이의 동료 · 최전방 · 반대편 안쪽 */
  const WHO = { 4231: ['DM', 'AM', 'ST', 'CM'], 4141: ['DM', 'CML', 'ST', 'CMR'], 442: ['CML', 'STL', 'STR', 'CMR'] };
  const base = form => { const [six, mid, top, far] = WHO[form]; return [
    make('s1', '골키퍼에게 받아 옆으로', form, '442', [
      ['GK', -47, 0, { '*': '골키퍼가 잡으면 바로 벌린다' }, { LCB: [-38, -10] }],
      ['LCB', -39.5, -19, { LCB: '박스 모서리 밖, 몸을 열고 받는다', GK: '압박이 오기 전에 옆으로 정확하게', LB: '옆줄까지 벌려 다음 패스를 기다린다', RCB: '골문 쪽에서 뒤를 받친다', [six]: '상대 앞줄 사이로 얼굴을 보여 준다' }, { LB: [-28, -30.5], GK: [-47, -6] }],
      ['LB', -25, -30.5, { LCB: '주고 나서 안쪽 뒤에서 받쳐 준다', LB: '옆줄을 등지고 앞을 보며 받는다', [six]: 'LB 가 줄 수 있는 안쪽에 선다', LW: '높이 올라가 상대 풀백을 묶는다' }, { LCB: [-35, -15] }]]),
    make('s2', '맨시티 반대로 돌리기', form, '442', [
      ['RB', -26, 29, { '*': '공이 반대쪽이면 가운데로 좁힌다' }, { LCB: [-37, -2], RCB: [-34, 12] }],
      ['RCB', -36, 13, { LCB: '옆 센터백보다 두세 걸음 뒤로', RCB: 'RB 뒤에서 받아 고개를 반대로', RB: '뒤로 주고 바로 옆줄 앞으로 빠져 상대를 묶는다', LB: '아직 좁게, 다음에 벌릴 준비' }, { LCB: [-39, -8], RB: [-20, 30.5] }],
      ['LCB', -39, -11, { LCB: '뒤에서 받아 몸을 왼쪽으로 연다', RCB: '한 박자에 옆으로, 주고 가운데로 좁힌다', LB: '공이 넘어오는 동안 옆줄로 벌린다', RB: '공이 넘어가면 다시 좁혀 내려온다', GK: '막히면 받을 수 있게 가운데 뒤에' }, { LB: [-31, -29], RCB: [-39, 5] }],
      ['LB', -30, -29.5, { LCB: '한 박자에 반대쪽으로, 주고 뒤를 받친다', LB: '앞을 보며 받아 비어 있는 앞으로', LW: '안쪽으로 들어가 LB 의 앞을 비운다' }, { LCB: [-38, -16], o5: [-24, -23] }]]),
    make('s3', '바르셀로나 셋 만들기', form, '442', [
      ['GK', -47, 0, { '*': '6번이 두 센터백 사이로 내려온다' }, { LCB: [-38, -10] }],
      [six, -39, 0, { LCB: '6번이 받으면 옆줄 쪽으로 넓게', RCB: '6번이 받으면 옆줄 쪽으로 넓게', [six]: '두 센터백 사이로 내려와 몸을 반쯤 열고', LB: '센터백이 벌리면 더 높이 올라간다', RB: '센터백이 벌리면 더 높이 올라간다' }, { LCB: [-34, -20], RCB: [-34, 20], LB: [-23, -30], RB: [-23, 30], [mid]: [-10, -11] }],
      ['LCB', -32, -21, { LCB: '앞으로 한 걸음 나가며 받는다', [six]: '벌린 쪽으로 주고 그 뒤로 따라가 받친다', RCB: '가운데로 좁혀 6번과 함께 뒤를 지킨다', [mid]: '상대 미드필더 사이로 움직여 몸을 연다' }, { RCB: [-36, 11], [six]: [-39, -8], LB: [-19, -31], [mid]: [-11, -12] }],
      [mid, -12, -13, { LCB: '줄 사이의 동료에게 강하게, 주고 따라 올라간다', [six]: '센터백이 나간 자리를 채운다', [mid]: '돌아설 수 있게 반쯤 연 몸으로', LB: '바깥으로 뛰어 올라간다', LW: '상대 풀백을 끌고 안쪽이나 뒤로' }, { LCB: [-25, -16], RCB: [-31, 8], [six]: [-31, -4], LB: [-9, -31] }]]),
    make('s4', '리버풀 골키퍼 끼우기', form, '4231', [
      ['LCB', -34, -13, { LCB: '내가 공을 갖고 상대를 끌어낸다' }],
      ['GK', -45, -1, { LCB: '붙으면 골키퍼에게 주고 옆으로 빠진다', GK: '두 센터백 사이로 올라와 반대발 쪽으로 받는다', RCB: '반대쪽으로 넓게 벌린다', RB: '옆줄에서 다음을 준비한다' }, { LCB: [-40, -18], RCB: [-39, 15], RB: [-30, 29.5] }],
      ['RCB', -38, 17, { LCB: '반대쪽으로 풀린다. 나는 가운데 뒤를 채운다', GK: '한 번에 반대쪽으로, 주고 골문 쪽으로 물러난다', RCB: '앞을 보며 받는다', RB: 'RCB 가 받으면 앞으로 올라간다', [far]: '상대 앞줄 뒤에서 받을 자리로' }, { LCB: [-41, -6], RB: [-24, 30.5], [six]: [-25, -3], [far]: [-22, 9], o10: [-39, 5], o8: [-28, 0] }],
      [far, -20, 9, { RCB: '안쪽의 동료에게 바로, 주고 뒤를 받친다', LCB: '줄을 맞춰 함께 올라간다', [far]: '반쯤 연 몸으로 받아 앞을 본다', RB: '옆줄로 높이 올라간다' }, { RCB: [-32, 13], LCB: [-33, -3], RB: [-13, 31], [six]: [-26, -2], o10: [-33, 3], o8: [-23, 0] }]]),
    make('s5', '옆줄 따라 전진해 안으로', form, '4231', [
      ['LCB', -36, -14, { '*': 'LCB 가 앞을 보면 LB 가 벌린다' }, { LB: [-27, -29] }],
      ['LB', -25, -30, { LCB: 'LB 의 앞발에 주고 뒤를 받친다', LB: '앞을 보며 받아 바로 LW 를 본다', LW: '내려오는 척하다 옆줄에서 기다린다', [mid]: 'LW 가 안쪽으로 줄 자리에 선다' }, { LCB: [-35, -18], LW: [-7, -28], [mid]: [-6, -14], o1: [4, -26], o10: [-28, -9] }],
      ['LW', -7, -28, { LB: '한두 번에 LW 의 앞발에, 주고 바로 바깥으로 뛰어 올라간다', LW: '상대를 등지지 말고 옆으로 서서 받는다', [mid]: '상대 줄 사이로 들어간다', [six]: '공을 잃을 때를 대비해 뒤에 남는다', LCB: 'LB 가 올라간 자리로 따라 올라가 받친다' }, { LB: [-14, -32], LCB: [-25, -18], [mid]: [-5, -13], o1: [1, -26], o10: [-21, -9] }],
      [mid, -9, -14, { LW: '안쪽의 동료에게 한 박자에, 주고 안쪽 앞으로 뛴다', [mid]: '받으면 앞을 본다', LB: '멈추지 말고 LW 바깥을 돌아 앞지른다', LCB: '공 뒤에서 가운데로 좁힌다', [top]: '상대 센터백을 뒤로 끌고 간다' }, { LB: [-2, -32], LW: [7, -20], LCB: [-26, -13], o1: [4, -23], o10: [-19, -7] }]]),
    make('s6', '인터밀란 찌르고 되받기', form, '442', [
      ['LCB', -34, -12, { '*': '앞줄 사이가 열리면 최전방을 본다' }, { [top]: [-7, -3], [far]: [-20, 6], [six]: [-27, 2], [mid]: [-3, -14] }],
      [top, -14, -5, { LCB: '강하고 낮게 최전방의 발밑으로, 주고 줄을 올린다', [top]: '상대를 등지고 내려와 받는다', [far]: '최전방이 받을 때 그 앞으로 뛴다', [six]: '공을 잃을 때를 대비해 뒤에 남는다' }, { [far]: [-19, 6], [six]: [-25, 1], [mid]: [-6, -14], o9: [-25, -15], o10: [-26, 2] }],       // o9·o10: 한 번에 지나친 상대 앞줄 둘
      [far, -17, 6, { [top]: '원터치로 앞을 보는 동료에게, 주고 돌아서 뒷공간으로', [far]: '앞을 보며 받는다', LW: '뒷공간으로 뛴다', RW: '뒷공간으로 뛴다', LCB: '줄을 맞춰 가운데를 지킨다', [six]: '뒤에서 가운데를 지킨다' }, { [top]: [-4, -4], [six]: [-24, -2], o9: [-24, -11], o10: [-23, 1] }]]),
    make('s7', '브라이턴 6번 벽 패스', form, '4231', [
      ['LCB', -37, -14, { '*': '한쪽에 몰리면 6번을 거쳐 반대로' }, { [six]: [-26, -4], RCB: [-36, 8] }],
      [six, -26, -3, { LCB: '6번의 먼 발로 주고 가운데로 좁힌다', [six]: '상대 앞줄 뒤에서 옆으로 선 몸으로', RCB: '6번이 받으면 옆으로 벌려 받을 준비', RB: '옆줄에서 높이를 맞춘다' }, { LCB: [-37, -8], RCB: [-36, 14], RB: [-27, 29], o10: [-36, -4] }],
      ['RCB', -36, 15, { [six]: '한두 번 터치로 반대쪽 센터백에게, 주고 앞에서 다시 얼굴을 보인다', RCB: '앞으로 나가며 받는다', LCB: '가운데로 좁혀 뒤를 받친다', RB: '더 높이 벌린다' }, { [six]: [-20, 3], LCB: [-40, -2], RB: [-24, 30], o9: [-13, 21], o10: [-36, 3] }],
      ['RB', -23, 30.5, { RCB: '비어 있는 옆줄로 주고 뒤를 받친다', RB: '앞을 보며 받아 몰고 나간다', LCB: '줄을 맞춰 함께 올라간다', RW: '안쪽으로 들어가 앞을 비운다' }, { RCB: [-32, 18], o9: [-14, 26], o10: [-29, 8] }]]),
    make('s8', '브라이턴 몰고 나가기', form, '4231', [
      ['LCB', -37, -12, { '*': 'LCB 가 공을 세워 두고 상대를 기다린다' }, { RCB: [-38, 8], [six]: [-30, 6], o8: [-19, 0], o10: [-26, 1] }],       // o10·o8: 나오지 않고 기다리는 상대 최전방과 그 뒤
      ['LCB', -26, -12, { LCB: '앞으로 몰고 간다. 상대가 나오면 바로 그 뒤의 동료에게', [six]: '몰고 갈 길을 비우고 뒤에 남는다', RCB: '가운데로 좁혀 빈자리를 채운다', LB: '옆줄에서 높이 올라간다', [mid]: '나오는 상대의 등 뒤에 선다' }, { RCB: [-36, 3], [six]: [-29, 7], LB: [-14, -30], [mid]: [-9, -9], o10: [-25, -3] }],
      [mid, -9, -10, { LCB: '상대가 나오는 순간 그 뒤의 동료에게, 주고 두세 걸음 따라간다', [mid]: '반쯤 연 몸으로 받아 앞을 본다', LB: '바깥으로 뛰어 올라간다', LW: '안쪽으로 들어가 상대 풀백을 끌고 간다', RCB: '가운데 뒤에 남아 지킨다', [six]: 'LCB 가 나온 자리를 지킨다' }, { LCB: [-21, -12], RCB: [-32, 3], [six]: [-28, -5], LB: [-7, -31] }]]),
    make('s9', '애스턴빌라 옆줄 삼각형', form, '442', [
      ['LCB', -37, -14, { '*': 'LCB · LB · 6번이 삼각형으로 선다' }, { LB: [-30, -29], [six]: [-26, -12] }],
      ['LB', -29, -30, { LCB: 'LB 의 앞발에 주고 뒤를 받친다', LB: '받기 전에 안쪽을 먼저 본다', [six]: 'LB 와 비스듬히, 상대 두 명 사이로', LW: '높이 서서 상대 풀백을 묶는다' }, { LCB: [-38, -18], [six]: [-24, -14], o9: [-30, -13], o10: [-29, -5] }],
      [six, -23, -14, { LB: '붙은 상대를 지나 안쪽 6번에게, 주고 옆줄 앞으로 뛴다', [six]: '반쯤 연 몸으로 받아 앞을 본다', LCB: '막히면 되받을 자리를 지킨다', [mid]: '6번이 받으면 앞에서 보여 준다' }, { LCB: [-35, -15], LB: [-18, -32], [mid]: [-6, -8], o9: [-31, -20], o10: [-30, -5], o6: [-15, -2] }],       // o9·o10: 안쪽으로 빠지며 지나친 상대 앞줄 둘
      [mid, -6, -13, { [six]: '앞의 동료에게 한 박자에, 주고 뒤에서 받친다', [mid]: '줄 사이에서 돌아선다', LB: '멈추지 말고 바깥으로 뛰어 올라간다', LCB: '공을 따라 줄을 올린다', [top]: '상대 센터백을 뒤로 끌고 간다' }, { LB: [-5, -32], LCB: [-27, -14], [six]: [-16, -9], o9: [-25, -20], o10: [-25, -6], o6: [-10, 0] }]]),
    make('s10', '광주 길게 한 방', form, '442', [
      ['LCB', -37, -12, { '*': '상대가 다 올라오면 짧게 고집하지 않는다' }, { RW: [-8, 27], [far]: [-20, 9] }],
      ['GK', -47, -2, { LCB: '앞이 모두 막히면 골키퍼에게, 주고 옆으로 벌린다', GK: '받으면서 반대쪽 앞을 본다', RW: '옆줄에서 떨어져 뜬 공을 준비한다', [far]: 'RW 앞으로 뛰어들 준비', RB: 'RW 뒤에서 흘러나올 공을 본다' }, { LCB: [-40, -18], RCB: [-41, 12], RW: [-22, 23], [far]: [-21, 8], RB: [-29, 25] }],
      ['RW', -24, 22, { GK: '반대쪽 RW 에게 길게 띄운다', RW: '내려오며 공을 잡아 지킨다', [far]: 'RW 가 줄 수 있는 앞에 선다', LCB: '공이 뜨면 줄을 함께 올린다', RCB: '공이 뜨면 줄을 함께 올린다' }, { LCB: [-33, -9], RCB: [-33, 6], [six]: [-25, 1], [far]: [-23, 12], RB: [-31, 27] }],
      [far, -20, 12, { RW: '안쪽으로 뛰어든 동료에게 짧게, 주고 앞으로 돈다', [far]: '앞을 보며 받는다', [top]: '뒷공간으로 뛴다', LCB: '줄을 맞춰 더 올라간다', RB: 'RW 바깥으로 뛰어 올라간다' }, { LCB: [-29, -8], RCB: [-29, 7], [six]: [-24, 1], RW: [-7, 24], RB: [-15, 30], o7: [-27, 15], o10: [-14, 3] }]])
  ]; };
  /* 어느 팀에서 무엇을 가져왔나: [이름, 한 줄, 그 팀이 하는 것과 우리가 줄인 것]. 출처는 README */
  const SRC = {
    base: ['기본', '어느 팀이나 쓰는 길', ''],
    mci: ['맨시티', '한쪽으로 끌고 반대로 나간다', '맨시티는 한쪽으로 상대의 압박을 불러들인 뒤 한두 번의 빠른 패스로 반대쪽으로 빠져나갑니다. 풀백이 미드필더 자리로 들어가는 움직임은 어려워서 뺐습니다.'],
    bar: ['바르셀로나', '6번이 내려와 뒤가 셋이 된다', '과르디올라의 바르셀로나가 널리 알린 방법입니다. 6번이 두 센터백 사이로 내려와 셋이 되면, 앞에서 둘이 눌러도 한 명이 비기 쉽습니다. 상대 미드필더까지 따라 나오면 무리하지 말고 옆이나 뒤로 돌리세요.'],
    liv: ['리버풀', '골키퍼가 센터백 사이로 들어온다', '리버풀은 골키퍼가 두 센터백 사이로 올라와 한 명을 더합니다. 골키퍼가 발로 짧게 찰 수 있을 때만 고르세요.'],
    int: ['인터밀란', '최전방이 내려와 받아 주고, 옆이 뛰어든다', '인터밀란은 공격수 한 명이 내려와 받고, 그 빈 곳으로 다른 선수가 뛰어듭니다. 센터백이 상대 진영까지 올라가는 움직임은 뺐습니다.'],
    bha: ['브라이턴', '세워 두고 기다려서 상대를 끌어낸다', '데 제르비의 브라이턴은 센터백이 공을 세워 두고 상대가 나오기를 기다립니다. 나오지 않으면 몰고 가고, 나오면 그 뒤나 반대쪽으로 줍니다. 우리 골문 앞에서 짧게 주고받으며 끌어들이는 부분은 위험해서 뺐습니다.'],
    avl: ['애스턴빌라', '센터백 · 풀백 · 6번이 삼각형', '에메리의 애스턴빌라는 양쪽마다 센터백, 풀백, 6번이 깊은 곳에서 삼각형을 만듭니다. 옆줄에 갇혀도 안쪽에 줄 곳이 늘 하나 있습니다.'],
    gwj: ['광주', '안 풀리면 골키퍼가 윙에게 길게', '이정효의 광주가 울산의 강한 압박을 상대로 준비했다고 알려진 방법입니다. 짧게 풀리지 않으면 골키퍼가 측면 공격수에게 길게 찹니다. 뒤에서 막혔을 때 모두가 아는 출구를 하나 정해 두는 것입니다.']
  };
  /* 패턴마다: 어느 팀 · 이럴 때 · 어려운 정도 */
  const ABOUT = {
    s1: ['base', '골킥이나 골키퍼가 공을 잡았을 때', '쉬움'], s5: ['base', '상대 측면이 늦게 나올 때', '쉬움'],
    s2: ['mci', '한쪽에 상대가 몰렸을 때', '쉬움'], s3: ['bar', '상대 공격수가 둘일 때', '쉬움'], s8: ['bha', '상대가 나오지 않고 기다릴 때', '쉬움'], s9: ['avl', '옆줄에서 상대가 붙을 때', '쉬움'],
    s10: ['gwj', '짧은 길이 모두 막혔을 때', '보통'], s7: ['bha', '한 명이 옆에서 눌러 반대 센터백을 막을 때', '보통'], s4: ['liv', '센터백이 눌릴 때. 골키퍼가 발로 찰 수 있어야 합니다', '보통'], s6: ['int', '상대 앞줄 사이가 벌어졌을 때', '보통']
  }, ORDER = Object.keys(ABOUT);
  const about = id => { const q = ABOUT[String(id).replace(/m$/, '')]; return q ? { src: q[0], team: SRC[q[0]][0], line: SRC[q[0]][1], why: SRC[q[0]][2], when: q[1], level: q[2] } : null; };
  /* 그림에서 잰 것: 패스 수와 가장 긴 패스 */
  const facts = s => { const D = s.steps.map((_, i) => lane(s, i)).filter(Boolean).map(q => q.D); return { n: D.length, far: Math.round(Math.max(0, ...D)) }; };
  /* 기본 패턴 스물: 열 가지와 그 거울. 거울의 id 는 뒤에 m. 쉬운 것이 앞에 온다 */
  const shelf = {}; function library(form) {
    if (!shelf[form]) shelf[form] = base(form).sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id)).flatMap(s => { const m = mirror(s); m.id = s.id + 'm'; const side = q => { const p = q.steps[q.steps.length - 1], z = at(q, q.steps.length - 1, p.b).z; return z < 0 ? '왼쪽' : '오른쪽'; }; const L = [s, m], w = L.map(side), nm = s.name; L.forEach((q, i) => { q.name = `${nm} · ${w[i]}`; }); return L; });
    return shelf[form].map(s => JSON.parse(JSON.stringify(s)));
  }
  /* 코치가 정한 것이 없을 때: 그 자리에서 공을 많이 만지는 것부터 넷. 같은 패턴의 좌우가 겹치지 않게 고르고, 모자라면 거울로 채운다 */
  function auto(form, k, n) {
    const L = library(form).map((s, i) => { const c = s.steps.filter(q => q.b === k).length; return { s, i, kind: s.id.replace('m', ''), w: c ? 1 : 0, c }; }).sort((a, b) => b.c - a.c || a.i - b.i), out = [];
    for (const w of [1, 0]) for (const same of [false, true]) for (const q of L) if (out.length < (n || 4) && q.w === w && !out.includes(q) && (same || !out.some(o => o.kind === q.kind))) out.push(q);
    return out.sort((a, b) => b.c - a.c || a.i - b.i).map(q => q.s);
  }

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
    W.scene = { s: sc, i: 0, t0: 0, holder: h.i, log: [], fail: null, endAt: 0, gave: -1, d0: 0 }; W.scene.d0 = far(W); pace(W); return W;
  }
  function pace(W) {
    const S = W.scene, q = next(S) || cur(S);
    W.usList.forEach((p, i) => { p.tx = q.us[i][0]; p.tz = q.us[i][1]; p.sv = clamp(dist(p, { x: p.tx, z: p.tz }) / 2.4, 1.6, 6.6); }); W.oppList.forEach((p, i) => { if (S.s.auto && !W.opt.calm) return; p.tx = q.op[i][0]; p.tz = q.op[i][1]; p.sv = clamp(dist(p, { x: p.tx, z: p.tz }) / 2.4, 1.6, 6.6); });
  }
  /* 지금 갈 자리. 앞으로 나가 받을 사람은 다음 그림으로 먼저 움직이고, 공 뒤를 받치는 사람은 공이 떠날 때까지 뒤에 남았다가 공을 따라 올라간다.
   * 그러지 않으면 풀백이 공을 갖고 있는 동안 센터백이 풀백을 앞질러 간다 */
  function hold(W, p) {
    const S = W.scene, n = next(S), c = cur(S), o = W.ball.owner; if (!n || o < 0 || o !== S.holder || o === p.i || p.k === n.b || p.i === S.gave && p.g !== 'CB') return false;       // 센터백 말고는, 주고 나서 멈추지 않고 올라간다
    const j = W.usList.indexOf(p), hx = c.us[W.usList.indexOf(W.P[o])][0]; return c.us[j][0] <= hx - 3 && n.us[j][0] > hx - 6;
  }
  const post = (W, p) => (hold(W, p) ? cur(W.scene) : next(W.scene) || cur(W.scene)).us[W.usList.indexOf(p)];
  const goTo = (p, a) => { p.tx = a[0]; p.tz = a[1]; p.spd = p.sv || 3; p.run = null; };
  function mate(W, p) {
    goTo(p, post(W, p)); const d = dist(p, { x: p.tx, z: p.tz }); if (p.i === W.scene.gave) p.spd = clamp(d / 1.5, p.spd, BU.RUN.plan);       // 주고 나면 바로 뛴다
    /* 자리에 와서도 굳어 있지 않고 한두 걸음씩 각을 다시 맞춘다 */
    if (d < 1.6 && p.g !== 'GK') { const a = W.t * 0.8 + p.i * 1.9; p.tx += Math.cos(a) * 0.8; p.tz += Math.sin(a * 0.7) * 0.8; p.spd = 1.3; }
  }
  function opp(W) { const S = W.scene, q = next(S) || cur(S); W.presser = -1; W.pi = 0; W.oppList.forEach((p, i) => goTo(p, q.op[i])); }
  /* 내가 가야 할 자리. 내가 공을 갖고 있으면, 다음 그림에서도 내가 공 주인일 때(몰고 가기)만 */
  function spot(W) { const n = next(W.scene); if (W.ball.owner === W.user.i && (!n || n.b !== W.user.k)) return null; const p = post(W, W.user); return { x: p[0], z: p[1] }; }
  const want = W => { const n = next(W.scene); return n ? W.usList.find(p => p.k === n.b) : null; };
  /* 받기 전에 서 있으면 좋은 몸의 방향: 공과 다음에 줄 동료의 가운데. 둘 다 보인다. 내가 받을 차례가 아니면 null */
  function face(W) {
    const S = W.scene, n = next(S), nn = S.s.steps[S.i + 2], me = W.user; if (!n || n.b !== me.k || !nn || nn.b === me.k) return null; if (W.ball.owner < 0 && S.open != null) return S.open;       // 공이 오는 동안은 패스가 떠날 때 정한 방향 그대로
    const p = at(S.s, S.i + 1, me.k), q = at(S.s, S.i + 2, nn.b), a = yawTo(p, W.ball);
    const h = BU.wrap(yawTo(p, q) - a) / 2, f = a + h, o = Math.abs(BU.wrap(f)), Q = Math.PI / 2;
    /* 공과 다음 동료가 거의 맞은편이면 어느 쪽 어깨를 열어도 둘 다 보인다. 상대 골문 쪽을 보는 어깨로 연다. 둘이 비슷하면 지금 몸에서 가까운 쪽 */
    return Math.abs(h) > 1.3 && (Math.abs(o - Q) < 0.26 ? Math.abs(BU.wrap(f - me.yaw)) > Q : o > Q) ? f + Math.PI : f;
  }
  const far = W => { const a = spot(W); return a ? dist(W.user, a) : 0; };
  function advance(W) { const S = W.scene; S.i++; S.t0 = W.t; S.inAt = 0; S.open = null; S.d0 = far(W); if (!next(S)) S.endAt = W.t + 0.9; pace(W); W.note('scene', { i: S.i }); }
  /* 공이 떠난 순간 자리에 있었나. 자리가 정해진 뒤로 알아보고(0.9초) 공을 보며 옆걸음·뒷걸음으로(초당 3.2m) 갈 시간이 모자랐다면, 그만큼 다가와 있으면 늦은 것이 아니다 */
  function place(W, d) {
    const S = W.scene, p = S.sp, left = p ? p.d - Math.max(0, W.t - p.t - 0.9) * 3.2 : 0;
    if (W.phase === 'live') S.log.push({ i: S.i + 1, kind: 'place', d, t: W.t, late: d >= IN && d > left + 0.8, back: hold(W, W.user) });
  }
  /* 동료가 공을 가졌을 때 */
  function carry(W, p, kick) {
    const S = W.scene, n = next(S), me = W.user, i = W.usList.indexOf(p), calm = !!W.opt.calm, wait = calm ? SLOW : WAIT; p.wantYaw = null; p.run = null; if (!n) { p.tx = p.x; p.tz = p.z; return; }
    const held = W.t - Math.max(W.ctrl.settle, S.t0);
    if (n.b === p.k) { goTo(p, n.us[i]); if (dist(p, { x: p.tx, z: p.tz }) < 1 || held > 5) { const a = spot(W), d = dist(me, a); if (d >= IN && held < wait + 0.5) return; place(W, d); advance(W); } return; }
    p.tx = p.x; p.tz = p.z; p.spd = 1.5; const m = want(W), a = spot(W), d = dist(me, a), j = W.usList.indexOf(m); p.wantYaw = yawTo(p, m);
    const nd = BU.nearest(W.oppList, p).d, there = m === me || dist(m, { x: n.us[j][0], z: n.us[j][1] }) < 3;
    /* 내가 받을 차례가 아니면 시험에서는 오래 기다리지 않는다. 뛰어서 자리에 갈 만큼만 주고 바로 찬다 */
    const set = there && (d < IN || !calm && m !== me && held > clamp(S.d0 / 4.8 + 0.5, 1, WAIT));
    if (d < IN) S.inAt = S.inAt || W.t; else S.inAt = 0;
    /* 익히기: 자리에 온 뒤 읽을 시간을 주고, 받을 차례면 몸을 열 때까지(길어도 5초) 기다린다 */
    const f = calm && m === me ? face(W) : null, open = f == null || Math.abs(BU.wrap(f - me.yaw)) < 0.75, rest = W.t - (S.inAt || W.t), ask = W.call && m === me, ready = ask ? set && held > 0.25 && W.t > W.call.t + 0.2 : calm ? set && held > 1 && (open ? rest > 1.3 : rest > 5) : set && held > (nd < 3.5 ? 0.25 : 1);
    if (ask && !ready && d >= IN && !W.call.why && W.t > W.call.t + 0.4) { W.call.why = 'place'; W.note('deaf', { p: p.i, why: 'place' }); }       // 부르기: 흰 원에 있으면 기다리지 않고 바로 준다
    if (ready || held > wait || (S.s.auto && !calm && nd < 3 && held > 0.25)) { place(W, d); S.open = m === me ? face(W) : null; kick(W, p, m, dist(p, m) > 32 ? 'long' : 'short'); S.gave = p.i; p.think = 0; }
  }
  /* 한 장 넘어갔나, 끊겼나. 끝났으면 { kind, by } */
  function judge(W) {
    const S = W.scene, b = W.ball, o = b.owner, me = W.user, sp = spot(W);
    if (!sp) S.sp = null; else if (!S.sp || dist(sp, S.sp) > 0.5) S.sp = { x: sp.x, z: sp.z, t: W.t, d: dist(me, sp) };       // 흰 원이 옮겨 간 때
    /* 논스톱: 공을 갖지 않고 바로 내보내므로 주인으로 잡히지 않는다. 내가 받은 것으로 친다 */
    const k = W.cur && W.cur.kick; if (o < 0 && k && k.one && k.t !== S.one) { S.one = k.t; const r = S.holder !== me.i && took(W, me); if (r) return r; }
    const n = next(S);
    /* 내가 마지막으로 받고 다시 내보냈다: 약속은 거기서 끝났다 */
    if (!n && o < 0 && S.holder === me.i && W.pass && W.pass.from === me.i) return { kind: 'success', by: me.i };
    /* 몰고 가던 중에 줬다: 상대가 나오면 자리에 닿기 전이라도 주는 것이 맞다. 몰고 가기는 거기서 끝난 것으로 치고, 그다음에 받기로 한 동료에게 갔는지를 본다 */
    if (o < 0 && n && n.b === me.k && S.holder === me.i && W.pass && W.pass.from === me.i) {
      const j = S.s.steps.findIndex((q, i) => i > S.i && q.b !== n.b); if (j > 0) { const a = at(S.s, S.i, n.b), z = at(S.s, S.i + 1, n.b); S.log.push({ i: S.i + 1, kind: 'carry', t: W.t, d: dist(me, a), left: dist(me, z), far: dist(a, z) }); while (S.i < j - 1) advance(W); }
      return null;
    }
    if (o < 0) return null; if (!n) return W.t > S.endAt && !W.P[o].team ? { kind: 'success', by: o } : null;       // 공이 우리 발에 있을 때만 끝까지 간 것이다
    const p = W.P[o]; if (p.team) return null;
    if (o === S.holder) { if (p.user && n.b === p.k && dist(p, spot(W)) < 1.5) { S.log.push({ i: S.i + 1, kind: 'carry', t: W.t, left: 0 }); advance(W); } return null; }
    return took(W, p);
  }
  /* 우리 선수 p 가 새로 공을 만졌다. 약속한 사람이면 다음 그림으로, 아니면 끊긴 것 */
  function took(W, p) {
    const S = W.scene, n = next(S), mine = W.P[S.holder].user; if (!n) return null; S.gave = S.holder; S.holder = p.i;
    if (p.k === n.b) { if (mine) S.log.push({ i: S.i + 1, kind: 'pass', to: p.k, ok: true, t: W.t }); advance(W); return null; }
    S.fail = { i: S.i + 1, kind: mine ? 'pass' : 'stray', to: p.k, want: n.b, t: W.t }; if (mine) S.log.push({ i: S.i + 1, kind: 'pass', to: p.k, want: n.b, ok: false, t: W.t }); return { kind: 'hold', by: p.i };
  }
  /* 끊긴 것이 동료들끼리의 일이었나: 내가 준 것도, 내가 받을 차례도, 내가 끼어든 것도 아니었다. 그런 판은 기록에 넣지 않는다 */
  function mates(W) { const S = W.scene, me = W.user, n = next(S); return !!W.result && W.result.kind !== 'success' && !(S.fail ? S.fail.kind === 'pass' || S.fail.to === me.k : S.holder === me.i || (n ? n.b === me.k : S.gave === me.i)); }

  BU.Scene = { MAX, IN, SRC, about, facts, keys, at, label, layout, extend, against, clean, mirror, library, auto, face, say, move, role, jobs, busy, start, mate, opp, carry, judge, mates, spot, hold, want, next, cur, lane };
  if (typeof module !== 'undefined') module.exports = BU;
})(typeof globalThis !== 'undefined' ? globalThis : this);
