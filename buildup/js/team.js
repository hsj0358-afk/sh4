/* 빌드업 시뮬레이터 — 우리 팀: 이름 · 유니폼 · 코치가 고른 패턴 · 기록 · 팀 코드 (화면을 모른다)
 *
 * team = { name, kit:{shirt,shorts,sock}, players:[…], scenes:[…], pick:[패턴 id 최대 4개], me:'내 선수 id' }
 *   scenes 는 코치가 그린 것 전부(보관함), pick 은 그 가운데 선수에게 보일 것.
 * rec  = { 선수 id: { 패턴 도장: { 위치: [익힌 횟수, 시험 성공, 시험 횟수] } } }.  도장에는 그림의 지문이 들어 있어, 코치가 그림을 고치면 새로 센다.
 * 코드는 방향이 둘이다: 코치 → 선수(team: 팀·패턴·명단), 선수 → 코치(me: 내 정보와 기록). 'all' 은 코치끼리 전부 옮길 때.
 */
(function (root) {
  'use strict';
  const BU = root.BU, T = BU.T, S = BU.Skill, Z = BU.Scene, MAX = 4;

  /* ------------------------------------------------ 색 */
  const COLORS = { blue: ['파랑', '#1f57c8'], sky: ['하늘', '#62b5ea'], navy: ['남색', '#15274f'], green: ['초록', '#1f7a45'], red: ['빨강', '#c7262d'], orange: ['주황', '#e8692a'], yellow: ['노랑', '#f2c230'], purple: ['보라', '#6b3fa0'], white: ['흰색', '#f5f6f2'], black: ['검정', '#1c1d21'] };
  const RIVALS = { red: '#c7262d', white: '#f5f6f2', black: '#1c1d21' };
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), lum = h => { const [r, g, b] = rgb(h); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
  const gap = (a, b) => { const [p, q, s] = rgb(a), [u, v, w] = rgb(b), m = (p + u) / 2; return Math.sqrt((2 + m / 256) * (p - u) ** 2 + 4 * (q - v) ** 2 + (2 + (255 - m) / 256) * (s - w) ** 2); };       // 눈에 보이는 차이에 가까운 거리
  const ink = h => lum(h) > 0.5 ? '#17181b' : '#ffffff', far = (L, a, d) => L.find(c => gap(c, a) > d) || L.slice().sort((x, y) => gap(y, a) - gap(x, a))[0];
  /* 유니폼 하나에서 화면에 쓸 색을 모두 정한다. 상대는 우리와 헷갈리지 않는 색에서만 뽑고, '나'와 골키퍼도 상의와 겹치지 않는 색으로 */
  function look(kit) {
    const c = k => COLORS[kit[k]][1], us = c('shirt'), gk = far(['#f2c230', '#8ed14f', '#d84fb0'], us, 200), me = ['#f0792a', '#ffe27a', '#19c3d6'].find(m => gap(m, us) > 200 && gap(m, gk) > 100) || '#19c3d6';
    const rivals = Object.keys(RIVALS).filter(k => gap(RIVALS[k], us) > 170);
    return { shirt: us, shorts: c('shorts'), sock: c('sock'), ink: ink(us), line: lum(us) > 0.75 ? '#17181b' : '#ffffff', gk, gkInk: ink(gk), me, meInk: ink(me), rivals };
  }
  const BLUE = { shirt: 'blue', shorts: 'blue', sock: 'blue' };
  const kitOf = o => { const r = {}; for (const k in BLUE) r[k] = o && Object.prototype.hasOwnProperty.call(COLORS, o[k]) ? o[k] : BLUE[k]; return r; };

  /* ------------------------------------------------ 자리 */
  const slot = k => { for (const f of T.FORMS) { const s = T.ATTACK[f].find(q => q.k === k); if (s) return s; } return null; };
  /* 그 포메이션에 없는 자리면 가장 가까운 자리로 (AM 인 선수가 4-4-2 패턴을 할 때처럼) */
  function near(form, k) {
    const L = T.ATTACK[form]; if (L.some(s => s.k === k)) return k; const a = slot(k) || slot('LCB');
    return L.filter(s => s.k !== 'GK').sort((p, q) => Math.hypot(p.m[0] - a.m[0], p.m[1] - a.m[1]) - Math.hypot(q.m[0] - a.m[0], q.m[1] - a.m[1]))[0].k;
  }
  /* 명단에서 자리마다 한 명의 등번호. 경기장의 동료가 진짜 우리 팀 번호를 단다 */
  function numbers(team, mine) { const o = {}, used = new Set([mine]); for (const p of team.players) if (p.id !== team.me && p.name !== '나' && !(p.pos in o) && !used.has(p.no)) { o[p.pos] = p.no; used.add(p.no); } return o; }

  /* ------------------------------------------------ 팀 */
  /* 예전에 저장된 본보기는 센터백에게 하는 말만 있었다. 그림을 고치지 않았으면 자리마다 말이 있는 새것으로 */
  const OLD = ['s1~qsdo1u', 's2~x8ufeh', 's3~t7jidd', 's4~7281ea'], fresh = s => OLD.includes(stamp(s)) ? Object.assign(Z.samples().find(q => q.id === s.id), { name: s.name }) : s;       // 이름만 바꾼 것은 이름을 지킨다
  function clean(o) {
    o = o && typeof o === 'object' ? o : {}; const arr = v => Array.isArray(v) ? v : [];
    const t = { name: String(o.name || '').slice(0, 16), kit: kitOf(o.kit), players: arr(o.players).map(p => { const c = S.clean(p); if (p && p.bare) c.bare = 1; return c; }), scenes: o.scenes ? arr(o.scenes).map(Z.clean).filter(Boolean).map(fresh) : Z.samples(), pick: [], me: String(o.me || '') };
    t.pick = (Array.isArray(o.pick) ? o.pick : t.scenes.map(s => s.id)).filter((id, i, L) => L.indexOf(id) === i && t.scenes.some(s => s.id === id)).slice(0, MAX); return t;       // 예전 저장값에는 고른 것이 없다: 앞의 넷을 보인다
  }
  const picked = t => t.pick.map(id => t.scenes.find(s => s.id === id)).filter(Boolean);
  /* 받은 선수 p 가 우리 명단의 누구인가: 같은 id, 아니면 이름. 이름이 같은 사람이 여럿이면 등번호까지 본다 */
  function find(L, p, all) { const i = L.findIndex(q => q.id === p.id); if (i >= 0 || p.name === '나') return i; const c = L.filter(q => q.name === p.name && !all.some(r => r.id === q.id)), many = c.length > 1 || all.filter(r => r.name === p.name).length > 1, q = many ? c.find(q => q.no === p.no) : c[0]; return q ? L.indexOf(q) : -1; }
  /* a 의 기록을 b 로 옮긴다. b 에 이미 있으면 더한다 */
  function move(rec, a, b) { const f = rec[a]; if (a === b || !f) return; const t = rec[b] = rec[b] || {}; for (const s in f) { const q = t[s] = t[s] || {}; for (const k in f[s]) q[k] = f[s][k].map((v, i) => v + ((q[k] || [])[i] || 0)); } delete rec[a]; }
  const rename = (team, rec, a, b) => { move(rec, a, b); if (team.me === a) team.me = b; };
  /* 명단에서 '이 사람이 나'라고 고를 때. 이 폰에서 '나'로 쓰던 패스 기술과 기록을 그 이름으로 옮긴다. 코치가 이름만 보낸 선수(bare)일 때만 */
  function be(team, rec, p) {
    const m = team.players.find(q => q.id === team.me) || team.players[0]; team.me = p.id; if (!p.bare || m === p || m.name !== '나') return;
    p.R = m.R; p.L = m.L; if (m.old) p.old = m.old; delete p.bare; move(rec, m.id, p.id); team.players.splice(team.players.indexOf(m), 1);
  }

  /* ------------------------------------------------ 기록 */
  const stamp = sc => { const s = JSON.stringify([sc.form, sc.opp, sc.auto, sc.steps.map(q => [q.b, q.us, q.op])]); let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return sc.id + '~' + h.toString(36); };
  const got = (rec, id, sc, k) => { const a = rec[id] && rec[id][stamp(sc)]; return (a && a[k]) || [0, 0, 0]; };
  function mark(rec, id, sc, k, guide, ok) { const a = rec[id] = rec[id] || {}, b = a[stamp(sc)] = a[stamp(sc)] || {}, c = b[k] = b[k] || [0, 0, 0]; if (guide) { if (ok) c[0]++; } else { c[2]++; if (ok) c[1]++; } return c; }
  const cleanRec = o => { const r = {}; if (!o || typeof o !== 'object') return r; for (const id of Object.keys(o).slice(0, 80)) { const a = {}; if (!o[id] || typeof o[id] !== 'object') continue; for (const st of Object.keys(o[id]).slice(0, 80)) { const b = {}; if (!o[id][st] || typeof o[id][st] !== 'object') continue; for (const k of Object.keys(o[id][st])) { const v = o[id][st][k]; if (slot(k) && Array.isArray(v)) b[k] = [0, 1, 2].map(i => Math.max(0, Math.min(9999, Math.round(+v[i]) || 0))); } a[st.slice(0, 40)] = b; } r[id.slice(0, 16)] = a; } return r; };

  /* ------------------------------------------------ 팀 코드: 서버 없이 붙여넣기로 나눈다 */
  const b64 = s => { const u = new TextEncoder().encode(s); let t = ''; for (const c of u) t += String.fromCharCode(c); return btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const un64 = s => new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
  /* 자리는 0.5m 단위라 한 값이 한 바이트에 들어간다. 단체방에 붙이기 좋게 짧게 줄인다. 예전 코드는 숫자 배열이었다 */
  const flat = L => btoa(String.fromCharCode(...L.flat().map(v => Math.round(v * 2) + 110))), pairs = v => { const L = typeof v === 'string' ? [...atob(v)].map(c => c.charCodeAt(0) - 110) : Array.isArray(v) ? v : [], o = []; for (let i = 0; i + 1 < L.length; i += 2) o.push([L[i] / 2, L[i + 1] / 2]); return o; };
  const person = (p, full) => [p.id, p.name, p.no, p.pos].concat(full ? S.KINDS.map(([f, k]) => p[f][k].map(v => v / 10)) : []), scene = s => [s.id, s.name, s.form, s.opp, s.me, s.auto ? 1 : 0, s.steps.map(q => [q.b, q.says, flat(q.us), flat(q.op)])];
  function encode(team, kind, rec) {
    const me = team.players.find(p => p.id === team.me) || team.players[0], o = { v: 4, k: kind };
    if (kind === 'me') { o.p = [person(me, true)]; o.r = (rec && rec[me.id]) || {}; }
    else { const L = kind === 'all' ? team.scenes : picked(team); o.t = [team.name, team.kit.shirt, team.kit.shorts, team.kit.sock, team.pick]; o.s = L.map(scene); o.p = team.players.filter(p => p.name !== '나').map(p => person(p, kind === 'all')); }       // 선수에게는 명단만 보낸다. 패스 기술은 본인 것이 옳다
    const body = b64(JSON.stringify(o)); return `BU1.${body.length}.${body}`;
  }
  /* 돌려주는 값: { kind, name, kit, pick, players, scenes, rec } 또는 { err } */
  function decode(text) {
    if (String(text || '').length > 300000) return { err: '코드가 너무 깁니다. 패턴 수를 줄여 다시 받아 주세요.' };
    const m = /BU1\.(\d+)\.([\w-]+)/.exec(String(text || '').replace(/\s+/g, '')); if (!m) return { err: '팀 코드가 아닙니다. BU1 으로 시작하는 글자를 통째로 붙여 넣어 주세요.' };
    if (m[2].length < +m[1]) return { err: '코드가 중간에서 잘렸습니다. 처음부터 끝까지 다시 복사해 주세요.' };
    try {
      const o = JSON.parse(un64(m[2].slice(0, +m[1]))), arr = v => Array.isArray(v) ? v : [], t = arr(o.t), kind = ['team', 'me', 'all'].includes(o.k) ? o.k : 'old';
      const players = arr(o.p).slice(0, 40).map(a => { const q = { id: a[0], name: a[1], no: a[2], pos: a[3], R: {}, L: {}, v: o.v }; if (a.length > 4) S.KINDS.forEach(([f, k], i) => { q[f][k] = Array.isArray(a[4]) ? arr(a[4 + i]).map(v => v * 10) : { d: a[4 + i * 2], a: a[5 + i * 2] }; }); const c = S.clean(q); if (a.length <= 4) c.bare = 1; return c; });
      const scenes = arr(o.s).slice(0, 60).map(a => Z.clean({ id: a[0], name: a[1], form: a[2], opp: a[3], me: a[4], auto: a[5], steps: arr(a[6]).map(q => ({ b: q[0], [typeof q[1] === 'string' ? 'say' : 'says']: q[1], us: pairs(q[2]), op: pairs(q[3]) })) })).filter(Boolean);
      if (!(players.length + scenes.length) && kind !== 'team') return { err: '코드 안에 선수도 패턴도 없습니다.' };
      return { kind, name: String(t[0] || '').slice(0, 16), kit: kitOf({ shirt: t[1], shorts: t[2], sock: t[3] }), pick: arr(t[4]).map(String), players, scenes, rec: kind === 'me' && players[0] ? cleanRec({ [players[0].id]: o.r })[players[0].id] || {} : {} };
    } catch (e) { return { err: '코드를 읽지 못했습니다. 다시 복사해 주세요.' }; }
  }
  /* 받은 것을 우리 팀에 합친다. 이 기기에 있는 '내 정보'와 기록은 덮지 않는다. 돌려주는 값은 알려 줄 말 */
  function apply(team, rec, r) {
    const put = (L, x) => { const i = L.findIndex(q => q.id === x.id); if (i < 0) L.push(x); else L[i] = x; };
    if (r.kind === 'me') {                                            // 선수의 코드: 그 선수 한 명과 그 선수의 기록만. 코치 쪽 id 를 지켜, 다음에 보내는 팀 코드와도 이어지게 한다
      const p = r.players[0], i = find(team.players, p, []); if (i < 0) team.players.push(p); else { p.id = team.players[i].id; team.players[i] = p; } rec[p.id] = r.rec;
      return `${p.name} 선수의 정보와 연습 기록을 넣었습니다.`;
    }
    r.scenes.forEach(s => put(team.scenes, s));
    for (const p of r.players) {
      const i = find(team.players, p, r.players); if (i < 0) { team.players.push(p); continue; } const q = team.players[i];
      if (r.kind === 'team') { rename(team, rec, q.id, p.id); Object.assign(q, { id: p.id, name: p.name, no: p.no, pos: p.pos }); }       // 이름·번호·자리는 코치가 정한 대로, 패스 기술은 이 폰의 것 그대로
      else if (q.id !== team.me) { p.id = q.id; team.players[i] = p; }
    }
    if (r.kind === 'old') { for (const s of r.scenes) if (team.pick.length < MAX && !team.pick.includes(s.id)) team.pick.push(s.id); return `선수 ${r.players.length}명과 패턴 ${r.scenes.length}개를 가져왔습니다.`; }
    team.name = r.name; team.kit = r.kit; team.pick = r.pick.filter(id => team.scenes.some(s => s.id === id)).slice(0, MAX);
    return `${team.name || '우리 팀'}의 패턴 ${team.pick.length}개${r.players.length ? `와 선수 ${r.players.length}명을` : '를'} 받았습니다.`;
  }

  BU.Team = { MAX, COLORS, RIVALS, look, ink, gap, lum, near, numbers, be, clean, picked, stamp, got, mark, cleanRec, encode, decode, apply };
  if (typeof module !== 'undefined') module.exports = BU;
})(typeof globalThis !== 'undefined' ? globalThis : this);
