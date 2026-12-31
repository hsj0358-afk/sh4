/* 빌드업 시뮬레이터 — 코너킥 (화면을 모른다)
 *
 * 감독이 나눠 주던 전술 그림의 구조를 그대로 자료로 쓴다: 역할 표 + 모든 전술이 함께 쓰는 시작 자리 + 신호로 부르는 전술.
 * 시작 자리가 같으면 상대는 어느 전술인지 미리 알 수 없고, 선수는 자리 하나만 외우면 된다.
 *
 * 전술 = { id, name, call:'3번', src, start:{역할:[x,z]}, seq:[{ w:역할|'-', a:'shot|back|flick|cross|clear', at:[x,z] }], run:{역할:[[x,z],…]}, say:{역할:말} }
 *   seq  공이 닿는 차례. at 은 그 접촉이 일어날 자리다. w 가 '-' 면 수비가 걷어낸다.
 *   run  시작 자리 다음에 지나는 점들. 마지막 점이 도착할 자리다. 언제 뛸지는 공이 닿을 시각에서 거꾸로 센다 (plan).
 *   좌표는 모두 오른쪽 코너 기준이다. 왼쪽 코너는 z 를 뒤집어 쓴다 (W.ck.m).
 * 팀 설정 = { on:[고른 전술 id 최대 4], own:[감독이 그린 전술], who:{역할: 선수 id}, base:{역할:[x,z]} }
 *
 * 프로팀 전술(아스날 · 브렌트포드 · 리즈)은 공개된 분석 글에서 원리만 가져와 조기축구에 맞게 줄였다. 출처는 README 에 있다.
 */
(function (root) {
  'use strict';
  const BU = root.BU, S = BU.Skill, { DEG, clamp, lerp, wrap, dist, hyp, yawTo, RNG, RUN } = BU, G = 9.8, MAX = 4;

  /* ------------------------------------------------ 역할 */
  const ROLES = {
    K: ['키커', '키커', '공을 약속한 곳으로 보냅니다'], V: ['골키퍼 앞', 'GK 앞', '골키퍼가 나오는 길을 먼저 차지합니다'], T1: ['주 타깃', '주타깃', '첫 번째로 노리는 사람입니다'], T2: ['서브 타깃', '서브', '다른 쪽을 노리거나 수비를 끌어냅니다'],
    S: ['스크린', '스크린', '타깃을 맡은 수비 앞에 먼저 가서 섭니다'], B: ['세컨볼', '세컨볼', '걷어낸 공을 받아 끝냅니다'], R1: ['뒤 수비 1', '뒤'], R2: ['뒤 수비 2', '뒤'], R3: ['뒤 수비 3', '뒤'], R4: ['뒤 수비 4', '뒤']
  };
  const ALL = Object.keys(ROLES), PLAY = ['K', 'V', 'T1', 'T2', 'S', 'B'], BOX = ['V', 'T1', 'T2', 'S'], ko = r => ROLES[r][0];
  /* 함께 쓰는 시작 자리: 먼 포스트 바깥에 셋이 모이고, 한 명은 골키퍼 앞, 한 명은 박스 앞, 넷은 뒤에 남는다 */
  const BASE = { K: [52.3, 33.8], V: [50.9, 0.3], T1: [50.9, -6.4], T2: [48.4, -6.9], S: [45.9, -7.3], B: [34.6, 0.5], R1: [27, 13], R2: [24, -10], R3: [4, 6], R4: [4, -6] };
  const SRC = {
    base: ['YMBA FC', '한자리에서 셋으로 갈라진다', '세 전술 모두 셋이 먼 포스트 뒤에 포개 서서 시작하므로, 상대는 뛰기 전까지 어느 것인지 알 수 없습니다. 감독님이 그림으로 나눠 준 전술입니다.'],
    ars: ['아스날', '여럿이 끌고, 한 명이 빈다', '먼 포스트 뒤에 모여 있다가 여럿이 함께 앞으로 뛰어 수비를 끌고 가고, 한 사람만 그 빈자리로 들어갑니다. 공은 골문 쪽으로 감아 찹니다. 프로는 대여섯 명이 들어가지만 네 명으로 줄였습니다.'],
    bre: ['브렌트포드', '한 번 더 이어서 끝낸다', '첫 번째로 맞히는 사람이 바로 넣으려 하지 않고, 골문 앞으로 한 번 더 이어 줍니다. 수비와 골키퍼가 고개를 두 번 돌려야 합니다. 복잡한 짧은 코너는 빼고 두 번의 접촉만 남겼습니다.'],
    lee: ['리즈', '첫 볼과 세컨볼을 따낸다', '속임수보다 첫 볼을 따내는 힘과, 걷어낸 뒤에도 계속 몰아붙이는 두 번째 공격입니다. 동작이 단순해서 연습 시간이 짧은 팀에 맞습니다.'],
    own: ['우리 팀', '', '']
  };
  const LIB = [
    { id: 'b1', src: 'base', name: 'YMBA 먼 쪽 덮치기', call: '3번', when: '헤더가 좋은 사람이 있을 때', tip: '먼 포스트 헤더입니다. 포개 선 셋 가운데 주 타깃이 두 걸음에 덮치듯 들어가 머리로 끝냅니다. 움직임이 가장 적어 먼저 익히기 좋습니다.', seq: [['T1', 'shot', 49.8, -4.2]], run: { T1: [[49.8, -4.2]], S: [[48.5, -4.1]] },
      say: { T1: '공이 뜨면 두 걸음에 들어가며 머리로', T2: '먼 포스트 뒤를 지키세요. 길게 넘어온 공은 내 것입니다' } },
    { id: 'b2', src: 'base', name: 'YMBA 니어 돌아 뛰기', call: '2번', when: '수비가 먼 쪽 헤더만 신경 쓸 때', tip: '니어 포스트 침투입니다. 서브 타깃이 수비 바깥으로 둥글게 돌아 니어 포스트에서 먼저 맞힙니다. 주 타깃은 먼 포스트에 남아 수비를 붙잡아 둡니다.', seq: [['T2', 'shot', 49.7, 3.2]], run: { T2: [[45.2, -4], [45.8, 0.2], [49.7, 3.2]], S: [[47.4, -3.4]] },
      say: { T2: '수비 바깥으로 돌아 니어 포스트로 끊어 들어가세요', T1: '먼 포스트에 남아 수비를 붙잡아 두세요' } },
    { id: 'b3', src: 'base', name: 'YMBA 세컨볼 때리기', call: '세컨볼', when: '수비가 모두 골문 앞으로 몰릴 때', tip: '걷어낸 공을 노리는 전술입니다. 둘이 첫 볼에 같이 떠서 멀리 걷어내지 못하게 하고, 박스 앞에 남은 사람이 떨어지는 공을 곧바로 때립니다.', seq: [['-', 'clear', 47.4, 0.6], ['B', 'shot', 40.3, 1.6]], run: { T1: [[48.8, -2.4]], T2: [[47.6, -1.8]], B: [[40.3, 1.6]] },
      say: { B: '걷어낸 공이 떨어지는 곳으로 들어가며 낮게 때리세요', T1: '첫 볼에 같이 떠서 멀리 걷어내지 못하게 하세요' } },
    { id: 'a1', src: 'ars', name: '아스날 먼 쪽 비우기', call: '4번', when: '수비가 사람을 따라다닐 때', seq: [['T1', 'shot', 49.3, -3.4]], run: { T1: [[48.4, -8.8], [49.3, -3.4]], T2: [[49.8, 2.8]], S: [[48.3, 0.9]], V: [[49.7, 1.6], [50.9, 0.4]] },
      say: { T1: '한 걸음 물러섰다가, 모두 앞으로 뛸 때 혼자 먼 쪽으로', T2: '골문 앞을 가로질러 니어로. 내 수비를 데리고 갑니다', S: '가운데까지 뛰어 존 수비 앞에 서세요', V: '살짝 떨어졌다가 공과 함께 골키퍼 앞에 도착하세요' } },
    { id: 'a2', src: 'ars', name: '아스날 니어 돌진', call: '5번', when: '니어 포스트 앞 수비가 느릴 때', seq: [['T1', 'shot', 49.6, 3.6]], run: { T1: [[47.2, -2.4], [49.6, 3.6]], T2: [[48.7, 1]], S: [[48.8, -4.2]], V: [[49.7, 1.6], [50.9, 0.4]] },
      say: { T1: '니어 포스트의 첫 번째 수비 앞으로 먼저 들어가세요', T2: '가운데 존 수비 앞에 서서 길을 열어 주세요', S: '먼 포스트에 남아 넘어온 공을 노리세요' } },
    { id: 'f1', src: 'bre', name: '브렌트포드 되돌려 넣기', call: '6번', when: '수비와 골키퍼가 공만 볼 때', seq: [['T1', 'back', 48.9, -7.6], ['T2', 'shot', 49.8, -0.9]], run: { T1: [[48.9, -7.6]], T2: [[46.3, -4.6], [49.8, -0.9]], S: [[50, 2.2]] },
      say: { K: '먼 포스트를 넘기도록 길게 보내세요', T1: '직접 넣지 말고 골문 앞으로 되돌려 주세요', T2: '되돌아오는 공에 맞춰 골문 앞으로', S: '반대쪽 골문 앞까지 들어가 흐른 공을 노리세요' } },
    { id: 'f2', src: 'bre', name: '브렌트포드 니어 흘리기', call: '7번', when: '높은 공으로는 이기기 어려울 때', seq: [['T2', 'flick', 49.4, 4.4], ['T1', 'shot', 50.3, -2.4]], run: { T2: [[46.2, -1.6], [49.4, 4.4]], S: [[49.3, 2.7]], T1: [[48.2, -6], [50.3, -2.4]] },
      say: { K: '니어 포스트로 빠르고 낮게 보내세요', T2: '살짝만 스쳐 뒤로 흘리세요', S: '니어 쪽 존 수비의 길을 막으세요', T1: '흘러오는 공에 맞춰 먼 포스트로' } },
    { id: 'l1', src: 'lee', name: '리즈 한 줄 서기', call: '8번', when: '수비가 한 명씩 바짝 붙을 때', start: { S: [45.2, 3.2], T1: [44, 3], T2: [42.8, 2.8] }, seq: [['T1', 'shot', 49.4, 3]], run: { S: [[48.9, 1.6]], T1: [[49.4, 3]], T2: [[46.4, -2.4], [49.4, -4]] },
      say: { S: '맨 앞에서 골문 앞 가운데로. 존 수비가 나오는 길을 막으세요', T1: '막아 준 바깥으로 곧장 니어로. 첫 볼은 무조건 내 것', T2: '반대로 돌아 먼 포스트로' } },
    { id: 'l2', src: 'lee', name: '리즈 다시 넣기', call: '9번', when: '걷어낸 뒤 수비가 늦게 올라올 때', seq: [['-', 'clear', 47.4, 0.8], ['B', 'cross', 39, 3.4], ['T1', 'shot', 48, -3.8]], run: { T1: [[47.2, -6.8], [48, -3.8]], T2: [[45.6, -4.2], [48.2, 0.8]], S: [[44.4, -8.4]], B: [[39, 3.4]] },
      say: { B: '때리지 말고 곧바로 먼 쪽으로 다시 띄워 주세요', T1: '걷어내면 수비와 함께 나왔다가, 다시 띄우는 순간 들어가세요. 먼저 가면 오프사이드입니다', T2: '걷어내면 한 번 나왔다가, 다시 띄우는 순간 니어 쪽으로' } }
  ].map(t => Object.assign({ start: {} }, t, { seq: t.seq.map(([w, a, x, z]) => ({ w, a, at: [x, z] })) }));
  const AUTO = ['b1', 'b2', 'b3'], lib = id => LIB.find(t => t.id === id);

  /* ------------------------------------------------ 자료 다듬기 */
  const num = (v, lo, hi) => { v = Math.round(+v * 10) / 10; return isFinite(v) ? clamp(v, lo, hi) : null; }, pt = p => { const a = Array.isArray(p) ? [num(p[0], 0, 52.4), num(p[1], -34, 34)] : [null]; return a.includes(null) ? null : a; };
  const obj = o => o && typeof o === 'object' && !Array.isArray(o) ? o : {}, spots = (o, L) => { const r = {}; for (const k of L) { const p = pt(obj(o)[k]); if (p) r[k] = p; } return r; };
  function cleanT(o) {
    o = obj(o); const seq = (Array.isArray(o.seq) ? o.seq : []).slice(0, 3).map(q => ({ w: q && (q.w === '-' || PLAY.includes(q.w)) ? q.w : null, a: q && ['shot', 'back', 'flick', 'cross', 'clear'].includes(q.a) ? q.a : 'shot', at: pt(q && q.at) })), id = String(o.id || '').slice(0, 14);
    if (!id || lib(id) || !seq.length || seq.some(q => !q.w || !q.at || q.w === 'K')) return null; const run = {}, say = {};
    seq.forEach((q, i) => { q.a = q.w === '-' ? 'clear' : i === seq.length - 1 ? 'shot' : q.a === 'shot' || q.a === 'clear' ? 'back' : q.a; }); if (seq[seq.length - 1].w === '-') return null;
    for (const k of PLAY) { const L = (Array.isArray(obj(o.run)[k]) ? o.run[k] : []).slice(0, 4).map(pt).filter(Boolean); if (L.length && k !== 'K') run[k] = L; const s = obj(o.say)[k]; if (typeof s === 'string' && s.trim()) say[k] = s.trim().slice(0, 60); }
    return { id, src: 'own', name: String(o.name || '').slice(0, 30) || '우리 전술', call: String(o.call || '').trim().slice(0, 6) || '신호', start: spots(o.start, ALL.filter(k => k !== 'K')), seq, run, say };
  }
  function clean(o) {
    o = obj(o); const own = (Array.isArray(o.own) ? o.own : []).slice(0, 20).map(cleanT).filter(Boolean), who = {}, calls = {}, used = new Set(); for (const k of ALL) { const v = obj(o.who)[k]; if (typeof v === 'string' && v && !used.has(v)) { who[k] = v.slice(0, 16); used.add(v); } }
    for (const t of LIB) { const c = obj(o.calls)[t.id]; if (typeof c === 'string' && c.trim() && c.trim() !== t.call) calls[t.id] = c.trim().slice(0, 6); }
    const on = (Array.isArray(o.on) ? o.on : []).map(String).filter((id, i, L) => L.indexOf(id) === i && (lib(id) || own.some(t => t.id === id))).slice(0, MAX); return { on, own, who, calls, base: spots(o.base, ALL.filter(k => k !== 'K')) };
  }
  /* 신호는 감독이 바꿀 수 있다 (우리 팀이 이미 쓰는 번호가 있을 때) */
  const named = (c, t) => t && c.calls && c.calls[t.id] ? Object.assign({}, t, { call: c.calls[t.id] }) : t;
  const find = (c, id) => c.own.find(t => t.id === id) || named(c, lib(id)) || null, picked = c => c.on.map(id => find(c, id)).filter(Boolean), list = c => { const L = picked(c); return L.length ? L : AUTO.map(id => find(c, id)); };
  const start = (c, t, r) => (t.start && t.start[r]) || (c.base && c.base[r]) || BASE[r], roleOf = (c, id) => ALL.find(r => c.who[r] === id) || null;
  const path = (c, t, r) => [start(c, t, r)].concat(t.run[r] || []), len = L => L.slice(1).reduce((s, p, i) => s + hyp(p[0] - L[i][0], p[1] - L[i][1]), 0);
  /* 그림의 지문: 자리나 순서를 고치면 연습 기록을 새로 센다 (말과 이름은 상관없다) */
  function stamp(c, t) { const s = JSON.stringify([t.seq.map(q => [q.w, q.a, q.at]), ALL.map(r => path(c, t, r))]); let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return `ck-${t.id}~${h.toString(36)}`; }

  /* ------------------------------------------------ 시간표: 공이 닿을 시각에서 거꾸로 센다 */
  const HEAD = 1.72, LOW = 0.25, fly = D => 0.45 + D / 22.5, HOP = { back: 0.85, flick: 0.8, cross: 1.4, clear: 1.3 };
  const hi = (t, i) => i && t.seq[i - 1].a === 'clear' ? LOW : i && t.seq[i - 1].a === 'back' ? 1.15 : HEAD;                       // 공이 닿을 높이
  /* 뛰는 데 걸리는 시간. 꺾이는 곳에서는 멈췄다 다시 나가야 한다 */
  const bend = (a, b, c) => { const p = Math.atan2(b[1] - a[1], b[0] - a[0]), q = Math.atan2(c[1] - b[1], c[0] - b[0]); return 0.28 * (1 - Math.cos(q - p)); };
  const need = L => { const d = len(L); return d < 0.6 ? 0 : 0.7 + d / 4.7 + L.slice(2).reduce((s, p, i) => s + bend(L[i], L[i + 1], p), 0); };
  /* 킥을 0초로 둔 시각들: at[i] = i 번째 접촉, go[역할] = 출발, by[역할] = 도착 */
  function plan(c, t) {
    const K = start(c, t, 'K'), at = [fly(hyp(t.seq[0].at[0] - K[0], t.seq[0].at[1] - K[1]))]; for (let i = 1; i < t.seq.length; i++) at.push(at[i - 1] + HOP[t.seq[i - 1].a] + (t.seq[i].a === 'cross' ? 0.1 : 0));
    const go = {}, by = {}; for (const r of ALL) { const i = t.seq.findIndex(q => q.w === r), L = path(c, t, r), last = L.length > 2 && t.seq.length > 1 && t.seq[0].w === '-' && i !== 0 && BOX.includes(r) ? at[at.length - 1] : at[0]; by[r] = i >= 0 ? at[i] : last - (r === 'V' ? 0.35 : 0.1); go[r] = r === 'K' ? 0 : Math.max(-1.95, by[r] - need(L)); if (t.seq[0].w === '-' && go[r] > at[0] - 0.1 && len(L) > 0.6) go[r] = at[0] + 0.15; }       // 걷어내면 곧바로
    return { at, go, by };
  }

  /* 걷어낸 공을 동료가 다시 띄우는 전술인가. 코너킥을 바로 받을 때와 달리, 동료가 찬 공에는 오프사이드가 있다 */
  const again = t => t.seq.some((q, i) => i && q.a === 'cross'), OUT = [45.4, 1.6], leave = C => again(C.t) && C.i > 0 && C.st === 'air';
  /* 오프사이드 자리: 뒤에서 두 번째 상대와 공 가운데 골문에 가까운 쪽보다 앞 */
  const beyond = (W, p) => p.x > Math.max(W.oppList.map(q => q.x).sort((a, b) => b - a)[1], W.ball.x, 0) + 0.3;

  /* ------------------------------------------------ 말 */
  const zone = p => {
    const [x, z] = p, near = z > 0; if (x > 49.9 && Math.abs(z) < 1.8) return '골키퍼 앞'; if (x >= 46.4) return Math.abs(z) < 2 ? '골문 앞 가운데' : Math.abs(z) < 5.4 ? (near ? '니어 포스트' : '먼 포스트') : near ? '니어 포스트 바깥' : '먼 포스트 뒤';
    if (x >= 36) return Math.abs(z) < 4.5 ? (x > 39.5 ? '페널티 지점 앞' : '박스 앞쪽 가운데') : near ? '박스 안 공 쪽' : '박스 안 먼 쪽'; return x > 30 ? '박스 바로 앞' : x > 14 ? '상대 진영 중간' : '하프라인 근처';
  };
  /* 키커가 고르는 곳. 코너에서 실제로 보면 어디든 4~8도 안에 겹쳐 방향으로 가를 수 없으므로, 전술 그림과 같은 지도(위 = 골문) 위에서 박스 앞 한가운데를 중심으로 고른다.
     e 는 그 중심에서 본 각도(오른쪽이 +). 약속한 곳(ok)은 전술의 자리 그대로이고, 거기서 20도 안에 겹치거나 이름이 같은 다른 곳은 뺀다 */
  const DROP = [[47.5, 0.5], [49.6, 3.4], [49.6, -3.8], [48.6, -8]], brief = ([x, z]) => x < 46.4 ? (Math.abs(z) < 4.5 ? '박스 앞' : z > 0 ? '공 쪽' : '먼 쪽 밖') : Math.abs(z) < 2 ? '가운데' : Math.abs(z) < 5.4 ? (z > 0 ? '니어' : '먼 쪽') : z > 0 ? '니어 밖' : '먼 쪽 뒤';
  function drops(W) {
    const C = W.ck, q = C.t.seq[0].at, x0 = Math.min(44, q[0] - 3), one = (at, ok) => ({ at, ok, lab: brief(at), e: Math.atan2(at[1] * C.m, at[0] - x0), d: hyp(52.2 - at[0], 33.7 - at[1]), x0 }), mine = one(q, true);
    return [mine].concat(DROP.map(p => one(p, false)).filter(p => p.lab !== mine.lab && Math.abs(wrap(p.e - mine.e)) > 20 * DEG)).sort((a, b) => a.e - b.e);
  }
  /* 원이 가리키는 쪽 a(위가 0)의 45도 안에서 가장 가까운 곳. 원을 놓고 있으면(null) 정면, 곧 골문 앞 */
  function pick(W, a) { let b = null, bc = a == null ? 9 : 45 * DEG; for (const p of drops(W)) { const c = Math.abs(wrap(p.e - (a || 0))); if (c < bc) { bc = c; b = p; } } return b; }
  const push = W => { const m = drops(W).find(p => p.ok), a = Math.abs(m.e) / DEG; return pick(W, null).ok ? '그대로 떼세요' : `원을 ${m.e < 0 ? '왼쪽' : '오른쪽'}${a < 65 ? ' 위로' : a < 115 ? '으로' : ' 아래로'} 밀고 떼세요`; };
  const when = (P, r, t) => { const g = P.go[r]; return g > P.at[0] - 0.1 ? '수비가 걷어내면' : g < -0.45 ? '키커가 달려오기 시작하면' : g < 0.35 ? '공을 차는 순간' : '공이 뜬 것을 보고'; };
  const act = (t, r) => { const i = t.seq.findIndex(q => q.w === r), q = t.seq[i]; if (!q) return ''; const low = hi(t, i) < 1; return q.a === 'shot' ? (low ? '발로 낮게 슛' : hi(t, i) < 1.3 ? '골문으로 밀어 넣기' : '머리로 마무리') : q.a === 'back' ? '머리로 골문 앞에 되돌려 주기' : q.a === 'flick' ? '머리로 스쳐 뒤로 흘리기' : '바로 다시 띄워 주기'; };
  /* 이 역할이 할 일을 차례대로: [{ head, text }] */
  function jobs(c, t, r) {
    const L = path(c, t, r), P = plan(c, t), out = [], end = L[L.length - 1], far = len(L), say = t.say[r];
    if (r === 'K') {
      const q = t.seq[0]; return [{ head: `${t.call} 신호를 보냅니다`, text: '두 손을 들면 모두가 준비합니다' }, { head: `${zone(q.at)}로 보냅니다`, text: say || (q.w === '-' ? '첫 볼에서 수비가 멀리 걷어내지 못할 높이로' : `${ko(q.w)}의 머리 높이로`) }, { head: '감는 방향을 고릅니다', text: '오른쪽 코너는 왼발이 골문 쪽(인스윙), 오른발이 바깥쪽(아웃스윙)입니다. 왼쪽 코너는 반대입니다' }];
    }
    out.push({ head: `${zone(L[0])}에서 시작`, text: r === 'V' ? '골키퍼를 밀지 말고, 나올 길에 먼저 섭니다' : far > 0.6 ? `신호가 나도 아직 서 있습니다` : '자리를 지킵니다' });
    if (far > 0.6) out.push({ head: `${when(P, r, t)} ${zone(end)}로`, text: say || (r === 'S' ? '타깃을 맡은 수비가 갈 길에 먼저 섭니다' : r === 'V' ? '공과 함께 골키퍼 앞에 도착합니다' : t.seq.some(q => q.w === r) ? '공과 같은 때에 도착합니다' : '내 수비를 데리고 갑니다') }); else if (say) out.push({ head: '할 일', text: say });
    const a = act(t, r); if (a) out.push({ head: a, text: r === 'B' ? '떠오르지 않게 몸을 앞으로' : t.seq.find(q => q.w === r).a === 'shot' ? '골키퍼가 있는 반대쪽으로' : `${ko(t.seq[t.seq.findIndex(q => q.w === r) + 1].w)}에게 이어집니다` });
    else if (r === 'V' && again(t)) out.push({ head: '걷어내면 곧바로 수비와 함께 나옵니다', text: '다시 띄우는 순간 골키퍼 앞에 남아 있으면 오프사이드가 될 수 있습니다' });
    else if (r === 'V') out.push({ head: '동료가 슛할 때는 옆으로 비킵니다', text: '그 순간 골키퍼 눈앞에 서 있으면 오프사이드가 될 수 있습니다' });
    else if (r === 'S') out.push({ head: '먼저 가서 서 있기만', text: '내가 선 자리는 지켜도 되지만, 수비를 따라 움직이며 막거나 밀고 잡으면 반칙입니다' });
    else if (r === 'B') out.push({ head: '걷어낸 공을 기다립니다', text: '떨어지면 바로 슛, 아니면 다시 넣기' });
    return out;
  }

  /* 역할마다의 등번호: 맡은 선수의 번호, 내 역할은 내 번호, 나머지는 겹치지 않게 */
  const NO = { K: 11, V: 7, T1: 4, T2: 8, S: 5, B: 10, R1: 2, R2: 3, R3: 6, R4: 9 };
  function numbers(who, mine, my) { const o = {}, taken = new Set([1]); who = who || {}; if (my) { o[mine] = my; taken.add(my); } for (const r of ALL) if (!o[r] && who[r] && !taken.has(who[r].no)) { o[r] = who[r].no; taken.add(o[r]); } for (const r of ALL) if (!o[r]) { let n = NO[r]; while (taken.has(n)) n = n < 12 ? 12 : n + 1; o[r] = n; taken.add(n); } return o; }

  /* ------------------------------------------------ 시작 */
  /* o: { t, c(팀 코너킥 설정), role, side:'R'|'L', calm(익히기), who:{역할:{no,name}}, skill, kit, seed } */
  const FOE = [['GK', 51.8, 0], ['N', 51.3, 3.7], ['M1'], ['M2'], ['M3'], ['C', 48.3, 0.6], ['P', 43.2, 1.6], ['E', 37.8, 2.6], ['Q', 46.6, 25], ['F', 48.4, -3], ['U', 9, 1]], MAN = { M1: 'T1', M2: 'T2', M3: 'S' };
  function create(o) {
    const rng = RNG(o.seed), t = o.t, c = o.c, m = o.side === 'L' ? -1 : 1, W = {
      opt: o, seed: o.seed, rng, t: 0, form: '4231', side: o.role, press: 1, phase: 'ck', ball: { x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, ax: 0, owner: -1 }, focus: { x: 45, z: 0 }, pass: null, ctrl: null, kick: null, plan: {}, trigger: [], presser: -1,
      log: [], frames: [], inv: [], cur: null, result: null, endAt: 0, scans: [], away: false, lastUser: -9, frameAt: 0, passId: 0, liveT: 0, bestX: 40, nextDef: 0
    };
    W.note = (type, d) => W.log.push(Object.assign({ t: W.t, type }, d));
    const mk = (team, k, lab, no, g, p) => ({ team, k, lab, no, g, slot: null, user: false, i: 0, x: p[0], z: p[1] * m, vx: 0, vz: 0, yaw: 0, head: 0, vmax: RUN.top, acc: RUN.acc, tx: p[0], tz: p[1] * m, spd: 0, run: null, phase: rng() * 6, think: 0, job: null, busy: 0, tk: 0, seen: -99, hop: 0, hopT: -9 });
    const n = numbers(o.who, o.role, o.no), us = [mk(0, 'GK', 'GK', 1, 'GK', [-44, 0])].concat(ALL.map(r => mk(0, r, ROLES[r][1], n[r], 'CK', start(c, t, r))));
    const nos = [1, 2, 4, 5, 15, 6, 8, 10, 7, 3, 9], foe = FOE.map(([k, x, z], j) => mk(1, k, k, nos[j], k === 'GK' ? 'GK' : 'CK', MAN[k] ? [0, 0] : [x + rng.range(-0.3, 0.3), z + rng.range(-0.3, 0.3)]));
    W.P = us.concat(foe); W.P.forEach((p, i) => { p.i = i; }); W.usList = us; W.oppList = foe; const u = W.user = us.find(p => p.k === o.role); u.user = true;
    const C = W.ck = { t, c, m, st: 'set', role: o.role, at0: 0, T0: null, i: 0, seq: t.seq.map(q => Object.assign({}, q)), P: plan(c, t), wp: 0, near: 0, act: null, J: {}, log: {}, sw: o.sw || (t.id === 'l1' ? (rng() < 0.5 ? 'in' : 'out') : 'in'), shot: null, out: null, lost: false };
    const k = at(W, 'K'), b = W.ball; b.x = 52.2; b.z = 33.7 * m; k.x = 52.2 - 1.9; k.z = 33.7 * m + 0.9 * m; if (Math.abs(k.z) > 34) k.z = 34.6 * m; k.tx = k.x; k.tz = k.z;
    for (const q of foe) if (MAN[q.k]) { const p = at(W, MAN[q.k]); Object.assign(q, mark(W, p)); q.x = q.tx; q.z = q.tz; }
    /* 나는 자리에서 몇 걸음 떨어져 시작한다: 시작 자리를 찾아가는 것부터 연습이다 */
    if (o.role !== 'K') { u.x -= u.k === 'B' ? 5 : 6.5; u.z += (u.k === 'V' ? -3 : u.k === 'B' ? -3 : 3) * m; }
    for (const p of W.P) p.yaw = p.head = yawTo(p, b); u.yaw = u.head = o.role === 'K' ? yawTo(u, w(W, t.seq[0].at)) : yawTo(u, home(W, u)); return W;
  }
  const at = (W, r) => W.usList.find(p => p.k === r), w = (W, p) => ({ x: p[0], z: p[1] * W.ck.m }), gk = W => W.oppList[0];
  /* 골키퍼 앞 역할의 자리는 골키퍼를 따라 움직인다: 공 쪽 반걸음 앞 */
  const front = W => { const g = gk(W); return { x: g.x - 0.85, z: g.z + 0.3 * W.ck.m }; }, home = (W, p) => p.k === 'V' && Math.abs(start(W.ck.c, W.ck.t, 'V')[1]) < 2.5 ? front(W) : w(W, start(W.ck.c, W.ck.t, p.k));
  /* 사람을 맡은 수비는 골문과 공 쪽으로 반걸음 안에 선다 */
  const mark = (W, p) => { const a = yawTo(p, { x: 52.5, z: 0.6 * W.ck.m }), d = calm(W) ? 1.6 : 0.95; return { tx: Math.min(51.8, p.x + Math.cos(a) * d), tz: p.z + Math.sin(a) * d }; };
  const me = W => W.user.k, calm = W => !!W.opt.calm, cur = W => W.ck.seq[W.ck.i], target = W => { const q = cur(W); return q && q.w !== '-' ? at(W, q.w) : null; };

  /* ------------------------------------------------ 공 */
  /* 지금 자리에서 T 초 뒤에 (x, z, y) 를 지나게 띄운다. ax 는 감아 찬 공이 골문 쪽(+)이나 바깥쪽(−)으로 휘는 힘 */
  function send(b, p, y, T, ax) { b.ax = ax || 0; b.vx = (p.x - b.x) / T - b.ax * T / 2; b.vz = (p.z - b.z) / T; b.vy = (y - b.y) / T + G * T / 2; }
  function roll(b, dt) {
    if (b.y > 0.001 || b.vy > 0.01) { b.x += b.vx * dt + b.ax * dt * dt / 2; b.z += b.vz * dt; b.y += b.vy * dt; b.vx += b.ax * dt; b.vy -= G * dt; if (b.y <= 0) { b.y = 0; b.ax = 0; b.vy = b.vy < -2 ? -b.vy * 0.45 : 0; b.vx *= 0.66; b.vz *= 0.66; } return; }
    const k = Math.exp(-dt * 0.9); b.x += b.vx * dt; b.z += b.vz * dt; b.vx *= k; b.vz *= k;
  }
  /* 공이 닿을 만한 때와 곳: 약속한 자리에 가장 가까이 지나면서 사람이 닿는 높이인 순간 */
  function meet(W, q) {
    const b = Object.assign({}, W.ball), p = w(W, q.at); let best = null, bc = 1e9;
    for (let t = 0; t < 3; t += 1 / 60) { if (b.y < 2.35 && b.x < 52.4) { const d = dist(b, p), c = d + t * 0.35 + (b.y > 2.05 ? 0.4 : 0); if (c < bc) { bc = c; best = { x: b.x, z: b.z, y: b.y, t: W.t + t, d }; } } roll(b, 1 / 60); }
    return best || { x: p.x, z: p.z, y: 0, t: W.t + 1.5, d: 9 };
  }

  /* ------------------------------------------------ 한 걸음 */
  function step(W, dt, inp, lib) {
    const C = W.ck, u = W.user, b = W.ball; W.t += dt; const t = W.t;
    if (C.st === 'set') {
      const d = u.k === 'K' ? 0 : dist(u, home(W, u)); C.near = d < 1.3 && hyp(u.vx, u.vz) < 2 ? C.near + dt : 0;
      if (u.k !== 'K' && (calm(W) ? C.near > 0.5 || t > 45 : (C.near > 0.9 && t > 2.4) || t > 7.5)) { C.J.d0 = d; sign(W, t + 2.2); }
    }
    if (u.k === 'K' && C.st === 'set' && inp.kick) { const k = inp.kick; inp.kick = null; C.J.d0 = 0; C.kick = k; sign(W, t + 0.75); }
    if (C.st === 'sign' && t >= C.T0) kick(W);
    if (inp.act) { C.act = { t, side: inp.act.side }; inp.act = null; if (C.st === 'air' && b.y > 1.2 && dist(u, b) < 9) u.hopT = t; }

    /* 나: 뛰면 몸이 뛰는 쪽으로, 서면 공 쪽으로 돈다 */
    const mv = hyp(inp.mv.x, inp.mv.z), mine = Object.assign({}, inp, { run: mv > 0.6 ? 6 : false, face: mv > 0.35 ? Math.atan2(inp.mv.z, inp.mv.x) : C.st === 'set' && u.k === 'K' ? null : yawTo(u, b), kick: null });
    lib.stepUser(W, dt, mine); if (mv < 0.2) { const k = Math.exp(-dt * 7); u.vx *= k; u.vz *= k; }
    if (calm(W) && C.meet && !C.shot && cur(W) && cur(W).w === u.k && C.meet.t - t < 0.7 && t < C.meet.t && dist(u, C.meet) < 1.8) { const k = 1 - Math.exp(-dt * 2.5); u.x += (C.meet.x - u.x) * k; u.z += (C.meet.z - u.z) * k; }       // 익히기: 마지막 한 걸음은 맞춰 준다
    if (u.k === 'K' && C.st !== 'air' && C.st !== 'end') runup(W, u, dt);
    watch(W); if (C.J.arr == null && C.T0 != null && lateBy(W) && t > C.T0 + C.P.by[u.k]) arrive(W);
    if (t >= W.nextDef) { W.nextDef = t + 0.1; defend(W); }
    for (const p of W.usList) if (!p.user) { mate(W, p); if (p.k === 'K' && C.st !== 'air' && C.st !== 'end') runup(W, p, dt); else if (p.fast) glide(W, p, dt); else lib.stepAI(W, p, dt); }
    for (const p of W.oppList) lib.stepAI(W, p, dt);
    for (const p of W.P) { const s = (t - p.hopT) / 0.62; p.hop = s > 0 && s < 1 ? Math.sin(s * Math.PI) * 0.5 : 0; }

    if (C.st === 'air' || C.st === 'end') { if (!C.held) roll(b, dt); if (C.st === 'air') contact(W); }
    if (C.st === 'end') { if (C.out.kind === 'goal' && b.x > 52.6) { const k = Math.exp(-dt * 12); b.vx *= k; b.vz *= k; } if (C.held) { b.x = C.held.x - 0.3; b.z = C.held.z; b.y = 1; } if (t > W.endAt) W.phase = 'done'; }
    if (t >= W.frameAt) { W.frameAt = t + 1 / 15; lib.snap(W); }
  }
  /* 신호: 두 손을 들고 전술을 부른다. 이때부터 모두의 출발 시각이 정해진다 */
  function sign(W, T0) { const C = W.ck; C.st = 'sign'; C.ts = W.t; C.T0 = T0; at(W, 'K').sign = true; W.note('sign', { call: C.t.call }); }
  function runup(W, k, dt) { const C = W.ck, b = W.ball, s = C.st === 'sign' ? clamp(1 - (C.T0 - W.t) / 0.75, 0, 1) : 0, a = w(W, [50.3, 34.4]), q = { x: b.x - 0.45, z: b.z + 0.35 * C.m }; if (C.st === 'sign') { k.sign = W.t < C.T0 - 0.8; k.x = lerp(a.x, q.x, s); k.z = lerp(a.z, q.z, s); k.vx = s && s < 1 ? 2 : 0; k.vz = 0; } else { k.x = a.x; k.z = a.z; k.vx = k.vz = 0; } if (!k.user) { k.yaw = yawTo(k, w(W, C.t.seq[0].at)); k.head = yawTo(k, w(W, [48, 0])); } void dt; }

  /* 킥: 감는 방향은 발과 코너 쪽이 정한다. 오른쪽 코너의 왼발은 골문 쪽으로 휜다 */
  function kick(W) {
    const C = W.ck, b = W.ball, k = at(W, 'K'), q = C.seq[0], to = k.user && C.kick.at || q.at, p = w(W, to), D = dist(b, p), easy = calm(W), r = W.rng, sk = W.opt.skill; let foot = C.m > 0 ? (C.sw === 'in' ? 'L' : 'R') : C.sw === 'in' ? 'R' : 'L', gx, far = 0;
    if (k.user) {                                                     // 내 롱패스 확률이 그대로 쓰인다. 멈춘 공이라 자세 때문에 더 나빠지지는 않는다
      foot = C.kick.foot; C.sw = (foot === 'L') === C.m > 0 ? 'in' : 'out'; const mis = r() < S.mishit(sk, foot, 'long', D) * (easy ? 0.4 : 1), sg = S.sigma(sk, foot, 'long', D) * D * 0.7 * (easy ? 0.5 : 1);
      gx = clamp(r.gauss() * sg, -5, 3); C.J.cap = S.reach(sk, foot, 'long'); far = r.gauss() * 0.5 + (C.J.cap < D * 0.82 ? C.J.cap - D : 0); if (mis) { far = -D * r.range(0.25, 0.5); C.J.mis = true; } C.J.foot = foot; C.J.D = D; C.J.to = to; C.J.off = hyp(to[0] - q.at[0], to[1] - q.at[1]) > 2.6;
    } else { gx = r.gauss() * (easy ? 0.12 : 0.4); far = r.gauss() * (easy ? 0.15 : 0.7); }
    const a = yawTo(b, p), land = { x: clamp(p.x + gx + Math.cos(a) * far, 36, 52.2), z: p.z + Math.sin(a) * far }, T = fly(dist(b, land)), bow = C.sw === 'in' ? 2 : -0.8, y = far < -6 ? 0.1 : HEAD - 0.12;
    send(b, land, y, T, 8 * bow / (T * T)); b.y = 0.01; C.st = 'air'; C.J.land = Math.hypot(land.x - p.x, land.z - p.z); C.J.landAt = land; C.log.kick = W.t; k.sign = false; C.meet = meet(W, q); W.note('pass', { from: k.i, foot, kind: 'long', user: k.user });
  }

  /* ------------------------------------------------ 동료 */
  /* 시각 t 에 길 위 어디쯤 있어야 하나 */
  function along(L, f) { let d = len(L) * clamp(f, 0, 1); for (let i = 1; i < L.length; i++) { const s = hyp(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]); if (d <= s || i === L.length - 1) { const k = s ? Math.min(1, d / s) : 1; return [lerp(L[i - 1][0], L[i][0], k), lerp(L[i - 1][1], L[i][1], k)]; } d -= s; } return L[0]; }
  /* 약속된 길을 뛰는 동료는 늦지 않게 그 길에 바짝 붙어 간다 */
  function glide(W, p, dt) {
    const dx = p.tx - p.x, dz = p.tz - p.z, v = Math.min(RUN.top, hyp(dx, dz) / 0.2), d = hyp(dx, dz) || 1, ax = dx / d * v - p.vx, az = dz / d * v - p.vz, a = hyp(ax, az), k = Math.min(1, 10 * dt / (a || 1)); p.vx += ax * k; p.vz += az * k; p.x += p.vx * dt; p.z += p.vz * dt;
    const sp = hyp(p.vx, p.vz), want = sp > 2.6 ? Math.atan2(p.vz, p.vx) : yawTo(p, W.ball); p.yaw = wrap(p.yaw + clamp(wrap(want - p.yaw), -480 * DEG * dt, 480 * DEG * dt)); p.head = wrap(p.yaw + clamp(wrap(yawTo(p, W.ball) - p.yaw), -1.2, 1.2));
  }
  function mate(W, p) {
    const C = W.ck, t = W.t; p.spd = 3.5; p.fast = false; if (p.k === 'GK') { p.tx = -30; p.tz = 0; return; }
    const L = path(C.c, C.t, p.k); let q = L[0]; if (p.k === 'K' && C.st === 'air') q = [46, 27]; else if (C.T0 != null) { const go = C.T0 + C.P.go[p.k], by = C.T0 + C.P.by[p.k]; if (t > go) { q = along(L, Math.pow((t + 0.2 - go) / Math.max(0.3, by - go), 1.15)); p.fast = true; } }
    let g = w(W, q); const c = cur(W); if (p.k === 'V' && (q === L[0] || C.T0 != null && t > C.T0 + C.P.by.V - 0.15)) g = home(W, p);
    if (C.st === 'air' && c && c.w === p.k && C.meet && !C.shot && C.meet.d < 3.4 && t > C.meet.t - (C.i ? 1.15 : 0.75)) { const f = clamp((t - C.meet.t + (C.i ? 1.15 : 0.75)) / (C.i ? 0.75 : 0.6), 0, 1); g = { x: lerp(g.x, C.meet.x, f), z: lerp(g.z, C.meet.z, f) }; p.fast = true; if (C.meet.y > 1.3 && t > C.meet.t - 0.22 && t - p.hopT > 1) p.hopT = t - 0.08; }
    if (p.k === 'V' && leave(C)) { g = w(W, OUT); p.spd = 5; p.fast = false; } else if (p.k === 'V' && C.shot) { g = { x: 50.4, z: (C.shot.z0 > 0 ? -1 : 1) * 2.6 }; p.spd = 4.6; p.fast = false; }       // 슛하는 순간 골키퍼의 눈앞에서 비킨다
    p.tx = g.x; p.tz = g.z;
  }

  /* ------------------------------------------------ 상대 */
  /* 스크린: 우리 선수가 공이 올 곳과의 사이에 서 있으면 못 나온다. 골키퍼 말고는 몸이 붙어 있기만 해도 제대로 뜨지 못한다 */
  const screened = (W, q, to) => W.usList.some(p => p.k !== 'K' && p !== target(W) && (dist(p, q) < 1.35 && dist(p, to) < dist(q, to) + 0.25 || q.g !== 'GK' && dist(p, q) < 1.15));
  function defend(W) {
    const C = W.ck, t = W.t, M = C.st === 'air' && !C.shot ? C.meet : null, g = gk(W);
    for (const q of W.oppList) {
      if (q === g) { const bz = W.ball.z, z = clamp(C.shot ? C.shot.zc : Math.abs(bz) > 12 ? bz * 0.02 : bz * 0.3, -3, 3); q.tx = 51.7; q.tz = z; q.spd = C.shot ? 4.6 : 2.3; if (M && central(W, M) && !screened(W, q, M) && t > C.log.kick + 0.5) { q.tx = M.x; q.tz = M.z; q.spd = calm(W) ? 1 : 4.6; } continue; }
      const man = MAN[q.k] && at(W, MAN[q.k]); if (man) { const a = mark(W, man); q.tx = a.tx; q.tz = a.tz; q.spd = calm(W) ? 4.8 : 5.4; } else { const f = FOE.find(f => f[0] === q.k); q.tx = f[1]; q.tz = f[2] * C.m; q.spd = 3; }
      if (q.k === 'E' && C.st !== 'air') { q.tx = 38.6; }
      if (M && !calm(W) && t > (C.meet.from || C.log.kick) + 0.4 && dist(q, M) < 3.4) { q.tx = M.x + 0.3; q.tz = M.z; q.spd = screened(W, q, M) ? 1.5 : 4.6; if (M.y > 1.3 && t > M.t - 0.2 && dist(q, M) < 1.4 && t - q.hopT > 1) q.hopT = t - 0.05; }
      if (C.st === 'air' && C.i && C.t.seq[0].w === '-' && !man && q.x > 44) q.tx = Math.min(q.tx, 46.5);        // 걷어낸 뒤에는 줄을 올린다
    }
  }
  const central = (W, M) => M.x > 47.4 && Math.abs(M.z) < 2.9 && M.y > 0.8;

  /* ------------------------------------------------ 접촉 */
  function contact(W) {
    const C = W.ck, b = W.ball, u = W.user, t = W.t, easy = calm(W), q = cur(W);
    if (C.shot) return flying(W);
    if (Math.abs(b.z) > 34.5 || b.x > 52.7 || b.x < 20) return finish(W, 'miss');
    if (!q) return finish(W, 'cleared');
    if (q.w === '-') { if (t >= C.meet.t - 0.02) clear(W, true); return; }
    const p = at(W, q.w), M = C.meet, d = dist(p, b);
    if (p.user) {
      const R = easy ? 1.45 : 1.15, a = C.act, was = C.dp == null ? 9 : C.dp; C.dp = d; if (a && t - a.t > 0.95) { if (!C.J.early && t < M.t) C.J.early = M.t - a.t; C.act = null; }
      if (d < R) C.J.reach = Math.min(C.J.reach == null ? 9 : C.J.reach, d);
      if (a && d < R && b.y < (t - u.hopT < 0.62 ? 2.5 : 1.95) && (d < 0.5 || d >= was || t >= M.t)) {
        const lead = t - a.t; let ql = lead < 0.5 ? 1 : clamp(1.35 - lead * 0.8, 0.45, 1); if (a.t > M.t) ql = 0.55; ql *= clamp(1.18 - d * 0.35, 0.6, 1); C.J.q = ql; C.J.lead = lead; return duel(W, p, ql, a.side);
      }
      if (t > M.t + 0.4 && d > R) { C.J.missed = C.J.reach != null ? 'late' : 'far'; return finish(W, 'miss'); }
      if (t > M.t + 1.1) { C.J.missed = 'late'; return finish(W, 'miss'); }
      return;
    }
    if (t >= M.t - 0.015) { if (d < 1.35) duel(W, p, easy ? 1 : W.rng.range(0.6, 1)); else if (t > M.t + 0.3) { C.away = d; finish(W, 'miss'); } }
  }
  /* 누가 먼저 닿나. 가까이 있는 수비마다 따로 겨룬다. 스크린에 걸렸거나 우리가 달려 들어오면 불리하다 */
  function duel(W, p, ql, side) {
    const C = W.ck, b = W.ball, q = cur(W), easy = calm(W), M = { x: b.x, z: b.z, y: b.y }, run = hyp(p.vx, p.vz) > 1.6 ? 0.6 : 1; C.log.touch = C.log.touch || W.t; if (C.J.block == null) C.J.block = blockers(W); if (C.J.arr == null && !lateBy(W)) arrive(W);
    if (easy && me(W) === 'B' && !C.lost && C.t.seq[C.i].w !== 'B' && !C.t.seq.some(s => s.w === 'B')) return clear(W);          // 세컨볼 역할의 익히기: 첫 볼은 늘 걷어낸다
    if (!easy) {
      const g = gk(W); if (C.i === 0 && central(W, M) && dist(g, M) < 2.2 && W.rng() < (screened(W, g, M) ? 0.1 : 0.6)) { C.held = g; return finish(W, 'caught', g); }
      for (const o of W.oppList.filter(o => o !== g && dist(o, M) < 1.7).sort((a, z) => dist(a, M) - dist(z, M)).slice(0, 2)) { const pr = (q.extra ? 0.6 : 0.42) * (1.15 - dist(o, M) / 2.2) * run * (screened(W, o, M) ? 0.2 : 1) * (1.6 - 0.6 * ql); if (W.rng() < pr) { C.J.beat = o.k; return clear(W); } }
    }
    W.note('pass', { from: p.i, foot: side || 'R', kind: 'short', user: p.user, head: b.y > 1.2 }); C.log['t' + C.i] = W.t;
    if (q.a === 'shot') return shoot(W, p, ql, side);
    const n = C.seq[C.i + 1], v = W.user; if (me(W) === 'V' && q.a === 'cross') C.J.stay = beyond(W, v) && dist(v, gk(W)) < 3;
    if (beyond(W, at(W, n.w))) return finish(W, 'offside', at(W, n.w));
    const to = w(W, n.at), e = (easy ? 0.22 : 0.6) * (1.8 - ql); to.x = clamp(to.x + W.rng.gauss() * e, 36, 51.6); to.z += W.rng.gauss() * e; next(W, to, hi(C.t, C.i + 1) - 0.1, HOP[q.a]);
  }
  function next(W, to, y, T) { const C = W.ck, b = W.ball; b.y = Math.max(0.05, b.y); send(b, to, y, T, 0); C.i++; C.act = null; C.dp = null; C.J.reach = null; C.meet = meet(W, C.seq[C.i]); C.meet.from = W.t; }
  /* 수비가 걷어낸다. 전술에 있으면 약속한 자리로, 아니면 박스 앞으로 떨어지고 세컨볼을 다툰다 */
  function clear(W, scripted) {
    const C = W.ck, b = W.ball, r = W.rng, easy = calm(W), o = W.oppList.slice(1).sort((a, q) => dist(a, b) - dist(q, b))[0]; o.hopT = W.t - 0.15; if (C.J.arr == null && !lateBy(W)) arrive(W); if (C.J.block == null) C.J.block = blockers(W); C.log.touch = C.log.touch || W.t; W.note('pass', { from: o.i, foot: 'R', kind: 'short', head: true });
    if (scripted) { const n = w(W, C.seq[C.i + 1].at); n.x += r.gauss() * (easy ? 0.25 : 0.9); n.z += r.gauss() * (easy ? 0.3 : 1.2); return next(W, n, LOW - 0.15, HOP.clear); }
    if (C.lost) return finish(W, 'cleared', o); C.lost = true; const n = [clamp(40 + r.gauss() * (easy ? 0.4 : 1.3), 37, 43), clamp(1.5 + r.gauss() * (easy ? 0.8 : 3), -7, 8)]; C.seq = C.seq.slice(0, C.i + 1).concat({ w: 'B', a: 'shot', at: n, extra: true }); next(W, w(W, n), LOW - 0.15, HOP.clear);
  }
  /* 슛: 사람은 누른 쪽으로, 컴퓨터는 골키퍼 반대쪽으로. 공이 닿을 때의 정확도가 방향 오차가 된다 */
  function shoot(W, p, ql, side) {
    const C = W.ck, b = W.ball, r = W.rng, g = gk(W), head = b.y > 1.2, D = dist(b, { x: 52.5, z: 0 }), v = head ? 12.3 : D > 9 ? 19 : 14, s = side ? (side === 'L' ? -1 : 1) : g.z > b.z * 0.1 ? -1 : 1, aim = p.user && !head ? (g.z >= 0 ? -1 : 1) : s, sg = (head ? 5 : 3.6) * DEG * (1 + 2.2 * (1 - ql)) * (calm(W) ? 0.6 : 1.4), a = yawTo(b, { x: 52.5, z: aim * (D > 9 ? 1.9 : 2.3) }) + r.gauss() * sg, T = (52.5 - b.x) / Math.max(0.25, Math.cos(a)) / v, y1 = Math.max(0.15, (head ? 0.9 : 0.8) + r.gauss() * (0.35 + 0.7 * (1 - ql)));
    const zc = b.z + Math.tan(a) * (52.5 - b.x), dg = Math.abs(zc - g.z), on = Math.abs(zc) < 3.55 && y1 < 2.35, V = at(W, 'V'), sight = !!V && offline(V, b, g) < 0.9 && dist(V, g) < 4; C.J.aimed = Math.sign(zc - g.z);
    const cover = 0.75 + Math.max(0, T - (calm(W) ? 0.42 : 0.29) - (sight ? 0.1 : 0)) * (calm(W) ? 4 : 4.9); let how = !on ? 'wide' : dg < cover ? 'saved' : 'goal', by = null;
    if (!calm(W)) for (const o of W.oppList) if (o !== g && dist(o, b) < 7 && o.x > b.x - 0.2 && offline(o, b, { x: 52.5, z: zc }) < 0.5 && r() < 0.4) { how = 'blocked'; by = o; break; }
    b.y = Math.max(0.08, b.y); send(b, { x: 52.5, z: zc }, y1, T, 0); C.shot = { how, by, zc, z0: b.z, t: W.t, user: p.user, p: p.i, head }; C.log.shot = W.t;
  }
  /* 점 p 가 선 a–c 에서 떨어진 거리 (선 밖이면 끝점까지) */
  function offline(p, a, c) { const dx = c.x - a.x, dz = c.z - a.z, l = dx * dx + dz * dz || 1, k = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / l, 0, 1); return hyp(p.x - a.x - dx * k, p.z - a.z - dz * k); }
  function flying(W) {
    const C = W.ck, s = C.shot, b = W.ball, g = gk(W), V = at(W, 'V'); if (V && C.J.sight !== false) C.J.sight = offline(V, b, g) < 0.8 && !(hyp(V.vx, V.vz) > 1.2);      // 슛한 뒤 곧바로 비키면 된다
    if (s.how === 'blocked' && (dist(b, s.by) < 0.8 || b.x > s.by.x)) { b.vx = -4; b.vz *= -0.3; b.vy = 2; return finish(W, 'blocked', s.by); }
    if (s.how === 'saved' && b.x > g.x - 0.35) { g.x = Math.min(52, b.x); g.z = b.z; g.hopT = W.t - 0.25; C.held = g; return finish(W, 'saved', g); }
    if (b.x >= 52.45 || W.t > s.t + 2.5) finish(W, s.how === 'goal' ? 'goal' : 'wide');
  }
  function finish(W, kind, by) { const C = W.ck; if (C.out) return; if (C.J.arr == null) arrive(W); if (C.J.block == null) C.J.block = blockers(W); C.st = 'end'; C.out = { kind, by: by ? by.i : -1, t: W.t }; W.result = { kind, t: W.t, x: W.ball.x }; W.endAt = W.t + (kind === 'goal' ? 1.9 : 1.4); W.note('end', { ck: kind }); }

  /* ------------------------------------------------ 내 움직임 재기 */
  const mypath = W => { const L = path(W.ck.c, W.ck.t, me(W)).map(p => w(W, p)); L[0] = home(W, W.user); if (me(W) === 'V' && L.length > 1) L[L.length - 1] = front(W); return L; }, goAt = W => W.ck.T0 == null ? 1e9 : W.ck.T0 + W.ck.P.go[me(W)];
  function watch(W) {
    const C = W.ck, u = W.user, J = C.J, L = mypath(W); if (C.st === 'set' || u.k === 'K') return;
    /* 출발한 때는 자리를 벗어난 것을 알아챈 때가 아니라 몸이 움직이기 시작한 때다 */
    if (hyp(u.vx, u.vz) < 0.6) J.rest = W.t; if (J.left == null && dist(u, L[0]) > 1.4 && hyp(u.vx, u.vz) > 1.5) J.left = Math.max(J.rest || 0, W.t - 0.8);
    if (W.t > goAt(W) && C.wp < L.length - 1) { const i = Math.max(1, C.wp || 1); C.wp = i; if (dist(u, L[i]) < 1.5) C.wp = i + 1; }
  }
  /* 첫 접촉 때 약속한 자리에 있었나 */
  const lateBy = W => { const P = W.ck.P, r = me(W); return P.by[r] > P.at[0] + 0.3; };
  function arrive(W) { const C = W.ck, L = mypath(W), q = C.t.seq.findIndex(s => s.w === me(W)); C.J.arr = q > 0 ? null : dist(W.user, L[L.length - 1]); if (q > 0) C.J.arr = -1; C.J.gk = dist(W.user, gk(W)); }
  /* 우리 스크린에 걸린 수비와 거리 */
  function blockers(W) { const C = W.ck, M = C.meet || W.ball, o = W.oppList.slice(1).map(q => ({ k: q.k, d: dist(q, W.user) })).sort((a, b) => a.d - b.d)[0]; return { k: o.k, d: o.d, gk: screened(W, gk(W), M) }; }

  /* ------------------------------------------------ 화면이 묻는 것 */
  /* 바닥의 흰 원: 지금 갈 곳 */
  function spot(W) {
    const C = W.ck, L = mypath(W), u = W.user; if (u.k === 'K' || C.st === 'end') return null; if (C.st === 'set' || W.t < goAt(W) - 0.1) return L[0];
    if (u.k === 'V' && leave(C)) return w(W, OUT); const q = cur(W); if (C.st === 'air' && q && q.w === u.k && C.meet && !C.shot && C.meet.d < 4 && (C.wp >= L.length - 1 || C.meet.t - W.t < 0.9 || q.extra)) return C.meet; if (C.shot) return u.k === 'V' ? { x: 50.4, z: (C.shot.z0 > 0 ? -1 : 1) * 2.6 } : null; return L[Math.min(L.length - 1, Math.max(1, C.wp))] || L[0];
  }
  /* 어디를 볼까: 자리를 찾아갈 때는 그 자리, 그 뒤로는 공. 뛰는 동안에는 갈 곳과 공이 함께 보이도록 그 사이를 본다. half 는 화면 반쪽의 각도 */
  function look(W, half, guide) {
    const C = W.ck, u = W.user, o = gaze(W), a = yawTo(u, o), left = mineIn(W); if (u.k === 'K' || o !== W.ball || C.st === 'end' || C.shot || W.t < goAt(W) - 0.1) return a; const s = guide ? spot(W) : null, v = hyp(u.vx, u.vz), to = s ? (dist(s, u) > 1.3 ? yawTo(u, s) : null) : !guide && v > 2.5 ? Math.atan2(u.vz, u.vx) : null; if (to == null || left != null && left < 0.7) return a;
    const e = wrap(to - a); return wrap(a + Math.sign(e) * Math.min(Math.abs(e) / 2, half * (left == null || left > 1.1 ? 1.1 : 0.7)));
  }
  function gaze(W) { const C = W.ck, u = W.user, b = W.ball; if (u.k === 'K') return C.st === 'air' || C.st === 'end' ? b : w(W, [48.5, 0]); if (C.st === 'set') { const h = home(W, u); if (dist(h, u) > 1.8) return h; } return b; }
  /* 내가 맞힐 차례인가, 몇 초 남았나 */
  const mineIn = W => { const C = W.ck, q = cur(W); return C.st === 'air' && !C.shot && q && q.w === me(W) && C.meet ? C.meet.t - W.t : null; };
  /* 단추에 적을 것 */
  function keys(W) { const C = W.ck, u = W.user, i = C.seq.findIndex((q, j) => j >= C.i && q.w === u.k), q = C.seq[i]; if (u.k === 'K') return 'kick'; if (!q) return ''; const y = q.extra ? LOW : hi(C.t, i); return q.a === 'shot' ? (y > 1.2 ? 'head' : 'foot') : q.a; }
  /* 익히기의 안내: [지금 할 일, 감독의 말] */
  function say(W) {
    const C = W.ck, u = W.user, r = u.k, t = W.t, L = mypath(W), end = C.t.run[r] ? C.t.run[r][C.t.run[r].length - 1] : null, note = C.t.say[r] || '', left = mineIn(W), g = goAt(W);
    if (r === 'K') return C.st === 'set' ? [`${zone(C.t.seq[0].at)}로 — 발 단추를 누른 채 ${push(W)}`, note || '왼발과 오른발은 감기는 방향이 반대입니다'] : C.st === 'sign' ? ['찹니다', ''] : C.st === 'end' ? [ENDS[C.out.kind][0], ''] : ['공이 어디로 가는지 보세요', ''];
    if (C.st === 'set') return dist(u, L[0]) > 1.3 ? [`흰 원으로 — 시작 자리는 ${zone(start(C.c, C.t, r))}`, ROLES[r][2] || ''] : ['그대로 신호를 기다리세요', note];
    if (C.st === 'end') return [ENDS[C.out.kind][0], '']; if (r === 'V' && leave(C)) return ['걷어냈습니다 — 수비와 함께 나오세요', '골키퍼 앞에 남아 있으면 오프사이드가 될 수 있습니다']; if (C.shot) return [r === 'V' ? '옆으로 비키세요' : '슛!', r === 'V' ? '골키퍼 눈앞에 서 있으면 오프사이드가 될 수 있습니다' : ''];
    if (left != null && left < 0.75) return [{ head: '지금 [헤더]!', foot: '지금 [슛]!', back: '지금 [되돌려 주기]!', flick: '지금 [흘리기]!', cross: '지금 [띄우기]!' }[keys(W)], note];
    if (C.seq[C.i] && C.seq[C.i].extra && r === 'B') return ['걷어냈습니다 — 흰 원으로 가서 슛', note];
    if (r === 'V' && C.st === 'air' && C.meet && cur(W) && cur(W).a === 'shot' && C.meet.t - t < 0.7) return ['곧 옆으로 비킬 준비', '동료가 맞히는 순간 골키퍼 눈앞에 서 있으면 오프사이드가 될 수 있습니다'];
    if (len(path(C.c, C.t, r)) < 0.6) return [r === 'V' ? '골키퍼 앞을 지키세요' : r === 'B' ? '걷어낸 공을 기다리세요' : '자리를 지키세요', note]; if (t < g - 0.05) return [`${C.t.call}! 아직 서 있으세요`, note]; if (t < g + 0.8) return [`지금! ${zone(end)}로 뛰세요`, note];
    return [left != null ? '공을 보며 들어가세요' : `${zone(end)}까지`, note];
  }

  /* ------------------------------------------------ 리뷰 */
  const ENDS = { offside: ['오프사이드', '동료가 공을 보내는 순간, 받을 사람이 수비보다 골문에 가까웠습니다.'], goal: ['골!', '약속한 대로 끝까지 이어졌습니다.'], saved: ['골키퍼가 막았습니다', '슛까지는 만들었습니다.'], wide: ['골문을 벗어났습니다', '슛까지는 만들었습니다.'], blocked: ['수비 몸에 맞았습니다', '슛 길에 수비가 있었습니다.'], cleared: ['수비가 걷어냈습니다', '첫 볼과 세컨볼을 모두 내줬습니다.'], caught: ['골키퍼가 잡았습니다', '골키퍼가 자유롭게 나왔습니다.'], miss: ['공이 지나갔습니다', '약속한 곳에서 아무도 공을 건드리지 못했습니다.'] };
  function review(W) {
    const C = W.ck, J = C.J, r = me(W), L = mypath(W), P = C.P, out = C.out || { kind: 'miss', t: W.t }, T = ENDS[out.kind], scene = [], add = (t, title, ok, text) => scene.push({ t: clamp(t, 0, W.t), title, ok, text }), far = len(path(C.c, C.t, r)), kt = C.log.kick || W.t, tc = C.log.touch || out.t, m1 = v => v.toFixed(1), end = path(C.c, C.t, r).pop();
    if (r === 'K') {
      const e = J.land, D = J.D || 0, goal = zone(C.t.seq[0].at), short = J.cap < D * 0.82, good = !J.off && e < 2.6;
      add(kt, J.off ? '약속과 다른 곳으로 찼습니다' : good ? '약속한 곳에 보냈습니다' : J.mis ? '빗맞았습니다' : `${m1(e)}m 벗어났습니다`, good, J.off ? `이 전술은 ${goal}입니다. ${zone(J.to)}로 보내면 약속한 동료가 닿지 못합니다.` : J.mis ? '정확히 맞지 않아 짧게 떨어졌습니다. 이 거리에서 내 롱패스 확률이 낮다면 다른 발을 써 보세요.' : good ? `${goal}까지 ${Math.round(D)}m 입니다.` : short ? `${Math.round(D)}m 인데 이 발로는 ${Math.round(J.cap)}m 쯤까지 닿습니다. 다른 발을 써 보세요.` : '방향이 어긋났습니다. 그 발의 롱패스 확률만큼 일어나는 일입니다.');
      add(kt, `${J.foot === 'L' ? '왼발' : '오른발'} · ${C.sw === 'in' ? '골문 쪽으로 감기는 공(인스윙)' : '바깥으로 감기는 공(아웃스윙)'}`, true, C.sw === 'in' ? '살짝만 닿아도 골문으로 갑니다. 대신 골키퍼와도 가까워집니다.' : '골키퍼에게서 멀어져 달려오는 동료가 세게 맞히기 좋습니다.');
    } else {
      add(C.ts || 0, J.d0 < 1.6 ? '시작 자리에 섰습니다' : '시작 자리에서 벗어나 있었습니다', J.d0 < 1.6, J.d0 < 1.6 ? `${zone(start(C.c, C.t, r))}. 어느 전술이든 같은 곳에서 시작해야 상대가 읽지 못합니다.` : `신호 때 ${m1(J.d0)}m 떨어져 있었습니다. 시작 자리는 ${zone(start(C.c, C.t, r))}입니다.`);
      const q = C.t.seq.findIndex(s => s.w === r), g = (C.T0 || 0) + P.go[r], later = P.go[r] > P.at[0] - 0.1;
      if (far > 3 && r !== 'V' && !(later && out.kind === 'miss')) { const d = J.left == null ? 9 : J.left - g, made = q >= 0 ? C.log['t' + q] != null : J.arr >= 0 && J.arr < 1.8, slow = d >= 0.65 && d < 1.4 && made, ok = d > -0.5 && d < 0.65 || slow; add(Math.min(g, W.t), slow ? '조금 늦었지만 제때 닿았습니다' : ok ? '제때 출발했습니다' : d >= 9 ? '출발하지 않았습니다' : d < 0 ? '너무 일찍 뛰었습니다' : '늦게 뛰었습니다', ok, d >= 9 ? `${when(P, r, C.t)} 뛰어야 합니다.` : slow ? `${m1(d)}초 늦게 출발했습니다. ${when(P, r, C.t)} 바로 뛰면 여유가 생깁니다.` : ok ? `${when(P, r, C.t)} 뛰는 약속대로였습니다.` : d < 0 ? `${m1(-d)}초 빨랐습니다. 먼저 뛰면 수비가 자리를 잡고 기다립니다. ${when(P, r, C.t)} 뛰세요.` : `${m1(d)}초 늦었습니다. ${when(P, r, C.t)} 바로 뛰세요.`); }
      if (q < 0 && far > 0.6 && J.arr >= 0) add(tc, J.arr < 1.8 ? '약속한 곳에 도착했습니다' : '약속한 곳까지 가지 못했습니다', J.arr < 1.8, J.arr < 1.8 ? `공이 닿을 때 ${zone(end)}에 있었습니다.` : `공이 닿을 때 ${m1(J.arr)}m 모자랐습니다. ${zone(end)}가 비면 그쪽 수비가 자유로워집니다.`);
      if (r === 'V') { const ok = J.block && J.block.gk; add(tc, ok ? '골키퍼가 나오는 길을 막았습니다' : '골키퍼 앞이 비었습니다', !!ok, ok ? '골키퍼와 공 사이에 서 있었습니다.' : `골키퍼와 ${m1(J.gk || 0)}m 떨어져 있었습니다. 팔을 쓰지 말고, 나올 길에 먼저 서세요.`); if (J.stay != null) add(C.log.t1 || tc, J.stay ? '골키퍼 앞에 남아 있었습니다' : '수비와 함께 나왔습니다', !J.stay, J.stay ? '동료가 다시 띄우는 순간 골키퍼 앞에 남아 있으면 오프사이드가 될 수 있습니다. 걷어내면 바로 나오세요.' : '다시 띄울 때 오프사이드 걱정이 없습니다.'); else if (C.shot && C.shot.how !== 'blocked') if (J.sight && out.t - C.shot.t < 0.75) add(C.shot.t, '슛이 빨라 비킬 틈이 없었습니다', true, '동료가 맞히기 직전에 반걸음 옆으로 서면 골키퍼의 시야를 가리지 않아, 오프사이드로 골이 취소될 걱정이 없습니다.');       // 사람이 보고 움직이는 데 드는 시간보다 짧은 슛
        else add(C.shot.t, J.sight ? '슛 순간 골키퍼 눈앞에 있었습니다' : '슛 순간 비켜 있었습니다', !J.sight, J.sight ? '동료가 슛하는 순간 골키퍼의 시야를 가리면 오프사이드로 골이 취소될 수 있습니다. 동료가 맞히는 순간 옆으로 한 걸음 비키세요.' : '골이 취소될 걱정이 없습니다.'); }
      else if (r === 'S' && C.t.seq.some(s => hyp(s.at[0] - end[0], s.at[1] - end[1]) < 2.6)) { const ok = J.block && J.block.d < 1.9; add(tc, ok ? '수비 한 명을 붙잡아 두었습니다' : '막은 수비가 없었습니다', !!ok, ok ? `공이 닿을 때 수비와 ${m1(J.block.d)}m 였습니다.` : `가장 가까운 수비가 ${m1(J.block ? J.block.d : 9)}m 떨어져 있었습니다. 타깃을 맡은 수비 바로 앞에 서세요.`); }
      const mine = q >= 0 ? C.log['t' + q] != null : null;
      if (q >= 0 || C.lost && r === 'B') {
        const did = mine || (C.shot && C.shot.user), i = C.seq.findIndex(s => s.w === r), came = C.i >= i; if (!came) { if (q >= 0) add(out.t, '내 차례까지 오지 않았습니다', !(q === 0), `${T[0]}. 앞에서 끊겼습니다.`); }
        else add(did ? (C.log['t' + i] || out.t) : out.t, did ? keysOf(C, r) + (J.q > 0.85 ? ' 정확히 했습니다' : ' 했습니다') : J.beat ? '수비가 먼저 닿았습니다' : J.missed === 'far' ? '공이 온 곳에 닿지 못했습니다' : J.early ? '너무 일찍 눌렀습니다' : '누르는 때를 놓쳤습니다', !!did, did ? (J.q > 0.85 ? '공이 닿기 직전에 눌렀습니다.' : J.lead > 0.5 ? `${m1(J.lead)}초 먼저 눌러 힘이 빠졌습니다. 공이 머리에 오기 반 박자 전에 누르세요.` : '공이 몸에서 조금 떨어져 있었습니다. 흰 원 한가운데로 들어가세요.') : J.beat ? '멈춰 서서 받으면 집니다. 달려 들어가며 수비 앞을 먼저 차지하세요.' : J.missed === 'far' ? '공이 뜨면 흰 원으로 끝까지 들어가세요.' : '공이 머리에 닿기 반 박자 전에 누르세요.');
      } else if (r === 'B') add(tc, J.arr < 3 ? '세컨볼 자리를 지켰습니다' : '세컨볼 자리를 비웠습니다', J.arr < 3, J.arr < 3 ? '걷어낸 공이 가장 자주 떨어지는 곳입니다.' : '박스 바로 앞 가운데를 비우면 걷어낸 공이 그대로 역습이 됩니다.');
    }
    const ok = scene.every(x => x.ok), M = [[C.ts, '신호'], [C.log.kick, '킥'], [C.log.touch, '첫 접촉'], [C.log.shot, '슛'], [out.t, '결과']].filter(q => q[0] != null).map(([t, label]) => ({ t: clamp(t, 0, W.t), label }));
    return { ck: true, title: T[0], line: `${C.t.call} · ${C.t.name}. ${ok ? '내 역할은 모두 해냈습니다.' : '내 역할에서 고칠 것이 있습니다.'}${out.kind === 'goal' ? '' : ' ' + T[1]}`, tone: out.kind === 'goal' ? 'good' : '', kind: ok ? 'success' : 'fail', out: out.kind, good: [], bad: [], scores: {}, moments: M, def: null, scene, stats: { foot: { L: { trap: 0, pass: 0, ok: 0, out: 0 }, R: { trap: 0, pass: 0, ok: 0, out: 0 } }, scans: 0, recs: 0, inv: 0, time: W.t } };
  }
  const keysOf = (C, r) => { const i = C.t.seq.findIndex(s => s.w === r), q = C.t.seq[i] || { a: 'shot', extra: true }, low = q.extra || hi(C.t, i) < 1.2; return { back: '되돌려 주기를', flick: '흘리기를', cross: '다시 띄우기를' }[q.a] || (low ? '슛을' : '헤더를'); };

  BU.CK = { ROLES, ALL, PLAY, BOX, BASE, SRC, LIB, AUTO, MAX, ko, lib, cleanT, clean, find, picked, list, start, path, len, plan, roleOf, stamp, zone, jobs, act, create, step, spot, gaze, look, mineIn, keys, say, review, cur, numbers, drops, pick };
  if (typeof module !== 'undefined') module.exports = BU;
})(typeof globalThis !== 'undefined' ? globalThis : this);
