/* 빌드업 시뮬레이터 — 우리 팀: 이름 · 유니폼 · 코치가 고른 패턴 · 기록 · 팀 코드 (화면을 모른다)
 *
 * team = { v:5, name, form:'4231', color:'blue', players:[…], scenes:[…], pick:[패턴 id 최대 4개], me:'내 선수 id' }
 *   scenes 는 코치가 직접 그린 것(보관함). pick 은 선수에게 보일 것이고, 기본 패턴(scene.js 의 library)의 id 도 들어간다.
 *   pick 이 비어 있으면 자동이다: 선수마다 자기 자리에서 공을 많이 만지는 기본 패턴 넷이 나간다 (patterns).
 *   ck = 코너킥 설정(역할 · 시작 자리 · 고른 전술 · 그린 전술). 모양은 corner.js 에 있다.
 * rec  = { 선수 id: { 패턴 도장: { 위치: [익힌 횟수, 시험 성공, 시험 횟수] } } }.  도장에는 그림의 지문이 들어 있어, 코치가 그림을 고치면 새로 센다.
 * 코드는 방향이 둘이다: 코치 → 선수(team: 팀·패턴·명단), 선수 → 코치(me: 내 정보와 기록). 'all' 은 코치끼리 전부 옮길 때.
 */
(function (root) {
  'use strict';
  const BU = root.BU, T = BU.T, S = BU.Skill, Z = BU.Scene, CK = BU.CK, MAX = 4;

  /* ------------------------------------------------ 색 */
  const COLORS = { blue: ['파랑', '#1f57c8'], sky: ['하늘', '#62b5ea'], navy: ['남색', '#15274f'], green: ['초록', '#1f7a45'], red: ['빨강', '#c7262d'], orange: ['주황', '#e8692a'], yellow: ['노랑', '#f2c230'], purple: ['보라', '#6b3fa0'], white: ['흰색', '#f5f6f2'], black: ['검정', '#1c1d21'] };
  const RIVALS = { red: '#c7262d', white: '#f5f6f2', black: '#1c1d21' };
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), lum = h => { const [r, g, b] = rgb(h); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
  const gap = (a, b) => { const [p, q, s] = rgb(a), [u, v, w] = rgb(b), m = (p + u) / 2; return Math.sqrt((2 + m / 256) * (p - u) ** 2 + 4 * (q - v) ** 2 + (2 + (255 - m) / 256) * (s - w) ** 2); };       // 눈에 보이는 차이에 가까운 거리
  const ink = h => lum(h) > 0.5 ? '#17181b' : '#ffffff', far = (L, a, d) => L.find(c => gap(c, a) > d) || L.slice().sort((x, y) => gap(y, a) - gap(x, a))[0];
  /* 유니폼은 상의·하의·양말이 한 가지 색이다. 그 색에서 화면에 쓸 색을 모두 정한다. 상대는 우리와 헷갈리지 않는 색에서만 뽑고, '나'와 골키퍼도 겹치지 않는 색으로 */
  function look(color) {
    const us = COLORS[color][1], gk = far(['#f2c230', '#8ed14f', '#d84fb0'], us, 200), me = ['#f0792a', '#ffe27a', '#19c3d6'].find(m => gap(m, us) > 200 && gap(m, gk) > 100) || '#19c3d6';
    return { kit: us, ink: ink(us), line: lum(us) > 0.75 ? '#17181b' : '#ffffff', gk, gkInk: ink(gk), me, meInk: ink(me), rivals: Object.keys(RIVALS).filter(k => gap(RIVALS[k], us) > 170) };
  }
  const colorOf = v => { const c = v && typeof v === 'object' ? v.shirt : v; return typeof c === 'string' && Object.prototype.hasOwnProperty.call(COLORS, c) ? c : 'blue'; };       // 상의·하의·양말을 따로 고르던 때의 값은 상의 색으로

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
  /* 예전에는 본보기 넷(s1~s4)을 코치의 것처럼 저장했다. 손대지 않은 것은 기본 패턴이 대신하므로 빼고, 고친 것은 새 id 를 주어 코치의 것으로 남긴다 */
  const PLAIN = ['s1~qsdo1u', 's2~x8ufeh', 's3~t7jidd', 's4~7281ea', 's1~1grncwh', 's2~15d2oai', 's3~1jtqd4z', 's4~19jufty'], own = id => /^s\d+m?$/.test(id);
  function adopt(scenes, pick) { const to = {}, L = []; for (const s of scenes) { if (own(s.id)) { if (PLAIN.includes(stamp(s))) continue; to[s.id] = 'c' + stamp(s).split('~')[1]; s.id = to[s.id]; } L.push(s); } return { scenes: L, pick: pick.map(id => to[id] || id) }; }
  const built = (form, id) => Z.library(form).find(s => s.id === id);
  const usable = (t, L) => L.filter((id, i) => L.indexOf(id) === i && (t.scenes.some(s => s.id === id) || (own(id) && built(t.form, id)))).slice(0, MAX);
  function clean(o) {
    o = o && typeof o === 'object' ? o : {}; const arr = v => Array.isArray(v) ? v : [], fresh = o.v === 5, A = adopt(arr(o.scenes).map(Z.clean).filter(Boolean), arr(o.pick).map(String));
    const t = { v: 5, name: String(o.name || '').slice(0, 16), form: T.ATTACK[o.form] ? o.form : '4231', color: colorOf(o.color || o.kit), players: arr(o.players).map(p => { const c = S.clean(p); if (p && p.bare) c.bare = 1; return c; }), scenes: A.scenes, pick: [], me: String(o.me || ''), ck: CK.clean(o.ck) };
    /* 예전 저장값: 고른 것이 없거나 본보기 넷 그대로면 자동으로 본다. 직접 그린 것이 있으면 그것을 보인다 */
    t.pick = usable(t, fresh || (Array.isArray(o.pick) && A.pick.join() !== 's1,s2,s3,s4') ? A.pick : A.scenes.map(s => s.id)); return t;
  }
  const picked = t => t.pick.map(id => t.scenes.find(s => s.id === id) || built(t.form, id)).filter(Boolean);
  /* 이 자리의 선수에게 보일 패턴. 코치가 정한 것이 하나라도 있으면 그것만, 없으면 자동 */
  const patterns = (t, k) => { const L = picked(t); return L.length ? L : Z.auto(t.form, near(t.form, k)); };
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
  const stamp = sc => { if (sc.key) return sc.key; const s = JSON.stringify([sc.form, sc.opp, sc.auto, sc.steps.map(q => [q.b, q.us, q.op])]); let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return sc.id + '~' + h.toString(36); };
  const got = (rec, id, sc, k) => { const a = rec[id] && rec[id][stamp(sc)]; return (a && a[k]) || [0, 0, 0]; };
  function mark(rec, id, sc, k, guide, ok) { const a = rec[id] = rec[id] || {}, b = a[stamp(sc)] = a[stamp(sc)] || {}, c = b[k] = b[k] || [0, 0, 0]; if (guide) { if (ok) c[0]++; } else { c[2]++; if (ok) c[1]++; } return c; }
  const cleanRec = o => { const r = {}; if (!o || typeof o !== 'object') return r; for (const id of Object.keys(o).slice(0, 80)) { const a = {}; if (!o[id] || typeof o[id] !== 'object') continue; for (const st of Object.keys(o[id]).slice(0, 80)) { const b = {}; if (!o[id][st] || typeof o[id][st] !== 'object') continue; for (const k of Object.keys(o[id][st])) { const v = o[id][st][k]; if ((slot(k) || CK.PLAY.includes(k)) && Array.isArray(v)) b[k] = [0, 1, 2].map(i => Math.max(0, Math.min(9999, Math.round(+v[i]) || 0))); } a[st.slice(0, 40)] = b; } r[id.slice(0, 16)] = a; } return r; };

  /* ------------------------------------------------ 팀 코드: 서버 없이 붙여넣기로 나눈다 */
  const b64 = s => { const u = new TextEncoder().encode(s); let t = ''; for (const c of u) t += String.fromCharCode(c); return btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const un64 = s => new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
  /* 자리는 0.5m 단위라 한 값이 한 바이트에 들어간다. 단체방에 붙이기 좋게 짧게 줄인다. 예전 코드는 숫자 배열이었다 */
  const flat = L => btoa(String.fromCharCode(...L.flat().map(v => Math.round(v * 2) + 110))), pairs = v => { const L = typeof v === 'string' ? [...atob(v)].map(c => c.charCodeAt(0) - 110) : Array.isArray(v) ? v : [], o = []; for (let i = 0; i + 1 < L.length; i += 2) o.push([L[i] / 2, L[i + 1] / 2]); return o; };
  const person = (p, full) => [p.id, p.name, p.no, p.pos].concat(full ? S.KINDS.map(([f, k]) => p[f][k].map(v => v / 10)) : []), draw = s => [s.id, s.name, s.form, s.opp, s.me, s.auto ? 1 : 0, s.steps.map(q => [q.b, q.says, flat(q.us), flat(q.op)])];
  /* 코너킥 설정. 선수에게는 고른 전술만 보낸다. 역할은 명단에 있는 사람만 */
  function corner(team, all) { const c = team.ck, o = { on: c.on, own: c.own.filter(t => all || c.on.includes(t.id)), who: {}, calls: c.calls, base: c.base }; for (const r in c.who) if (team.players.some(p => p.id === c.who[r] && p.name !== '나')) o.who[r] = c.who[r]; for (const k in o) if (!(Array.isArray(o[k]) ? o[k] : Object.keys(o[k])).length) delete o[k]; return o; }
  function encode(team, kind, rec) {
    const me = team.players.find(p => p.id === team.me) || team.players[0], o = { v: 5, k: kind };
    if (kind === 'me') { o.p = [person(me, true)]; o.r = (rec && rec[me.id]) || {}; }
    else if (kind === 'ck') { o.c = corner(team, false); o.p = team.players.filter(p => p.name !== '나' && Object.values(team.ck.who).includes(p.id)).map(p => person(p, false)); }       // 코너킥만: 팀 이름·색·빌드업 패턴은 건드리지 않는다
    else { const L = team.scenes.filter(s => kind === 'all' || team.pick.includes(s.id)); o.t = [team.name, team.color, team.color, team.color, team.pick, team.form]; o.s = L.map(draw); o.p = team.players.filter(p => p.name !== '나').map(p => person(p, kind === 'all')); o.c = corner(team, kind === 'all'); }       // 기본 패턴은 id 만 보내므로 짧다. 선수에게는 명단만 보낸다. 패스 기술은 본인 것이 옳다
    const body = b64(JSON.stringify(o)); return `BU1.${body.length}.${body}`;
  }
  /* 붙여 넣은 글에 든 코드를 하나씩 꺼낸다. 단체방에서 여러 사람의 말을 한꺼번에 복사해도 된다 */
  function split(text) {
    const s = String(text || '').slice(0, 300000).replace(/\s+/g, ''), re = /BU1\.(\d+)\./g, out = []; let m;
    while (out.length < 40 && (m = re.exec(s))) { const a = re.lastIndex, b = /^[\w-]*/.exec(s.slice(a, a + +m[1] + 1))[0], n = b.length >= +m[1] ? +m[1] : b.replace(s[a + b.length] === '.' ? /BU1$/ : /$^/, '').length; out.push(s.slice(m.index, a + n)); re.lastIndex = a + n; } return out;
  }
  /* 돌려주는 값: { kind, name, color, form, pick, players, scenes, ck, rec } 또는 { err } */
  function decode(text) {
    if (String(text || '').length > 300000) return { err: '코드가 너무 깁니다. 패턴 수를 줄여 다시 받아 주세요.' };
    const m = /BU1\.(\d+)\.([\w-]+)/.exec(String(text || '').replace(/\s+/g, '')); if (!m) return { err: '팀 코드가 아닙니다. BU1 으로 시작하는 글자를 통째로 붙여 넣어 주세요.' };
    if (m[2].length < +m[1]) return { err: '코드가 중간에서 잘렸습니다. 처음부터 끝까지 다시 복사해 주세요.' };
    try {
      const o = JSON.parse(un64(m[2].slice(0, +m[1]))), arr = v => Array.isArray(v) ? v : [], t = arr(o.t), kind = ['team', 'me', 'all', 'ck'].includes(o.k) ? o.k : 'old';
      const players = arr(o.p).slice(0, 40).map(a => { const q = { id: a[0], name: a[1], no: a[2], pos: a[3], R: {}, L: {}, v: o.v }; if (a.length > 4) S.KINDS.forEach(([f, k], i) => { q[f][k] = Array.isArray(a[4]) ? arr(a[4 + i]).map(v => v * 10) : { d: a[4 + i * 2], a: a[5 + i * 2] }; }); const c = S.clean(q); if (a.length <= 4) c.bare = 1; return c; });
      const scenes = arr(o.s).slice(0, 60).map(a => Z.clean({ id: a[0], name: a[1], form: a[2], opp: a[3], me: a[4], auto: a[5], steps: arr(a[6]).map(q => ({ b: q[0], [typeof q[1] === 'string' ? 'say' : 'says']: q[1], us: pairs(q[2]), op: pairs(q[3]) })) })).filter(Boolean);
      if (kind === 'ck' && !o.c) return { err: '코드 안에 코너킥 전술이 없습니다.' };
      if (!(players.length + scenes.length) && kind !== 'team' && kind !== 'ck') return { err: '코드 안에 선수도 패턴도 없습니다.' };
      const A = adopt(scenes, arr(t[4]).map(String)); if (o.v === 4 && A.pick.join() === 's1,s2,s3,s4') A.pick = [];
      return { kind, name: String(t[0] || '').slice(0, 16), color: colorOf(t[1]), form: T.ATTACK[t[5]] ? t[5] : '', pick: A.pick, players, scenes: A.scenes, ck: o.c && kind !== 'me' ? CK.clean(o.c) : null, rec: kind === 'me' && players[0] ? cleanRec({ [players[0].id]: o.r })[players[0].id] || {} : {} };
    } catch (e) { return { err: '코드를 읽지 못했습니다. 다시 복사해 주세요.' }; }
  }
  /* 받은 것을 우리 팀에 합친다. 이 기기에 있는 '내 정보'와 기록은 덮지 않는다. 돌려주는 값은 알려 줄 말 */
  function apply(team, rec, r) {
    const put = (L, x) => { const i = L.findIndex(q => q.id === x.id); if (i < 0) L.push(x); else L[i] = x; };
    if (r.kind === 'me') {                                            // 선수의 코드: 그 선수 한 명과 그 선수의 기록만. 코치 쪽 id 를 지켜, 다음에 보내는 팀 코드와도 이어지게 한다
      const p = r.players[0], i = find(team.players, p, []); if (i < 0) team.players.push(p); else { p.id = team.players[i].id; team.players[i] = p; } rec[p.id] = r.rec;
      return `${p.name} 선수의 정보와 연습 기록을 넣었습니다.`;
    }
    r.scenes.forEach(s => put(team.scenes, s)); const to = {};       // 받은 id → 이 폰의 id
    for (const p of r.players) {
      const i = find(team.players, p, r.players), was = p.id; to[was] = was; if (i < 0) { team.players.push(p); continue; } const q = team.players[i];
      if (r.kind === 'ck') { rename(team, rec, q.id, p.id); Object.assign(q, { id: p.id, name: p.name, no: p.no }); }
      else if (r.kind === 'team') { rename(team, rec, q.id, p.id); Object.assign(q, { id: p.id, name: p.name, no: p.no, pos: p.pos }); }       // 이름·번호·자리는 코치가 정한 대로, 패스 기술은 이 폰의 것 그대로
      else if (q.id !== team.me) { p.id = q.id; team.players[i] = p; to[was] = q.id; } else to[was] = q.id;
    }
    /* 코너킥: 고른 전술·역할·시작 자리는 받은 대로, 이 폰에서 그린 전술은 남긴다. 코너킥이 없던 때의 코드면 그대로 둔다 */
    if (r.ck) { const who = {}; for (const k in r.ck.who) if (to[r.ck.who[k]]) who[k] = to[r.ck.who[k]]; team.ck = CK.clean(Object.assign({}, r.ck, { who, own: r.ck.own.concat(team.ck.own.filter(t => !r.ck.own.some(q => q.id === t.id))) })); }
    if (r.kind === 'ck') { const n = CK.list(team.ck).length, m = Object.keys(team.ck.who).length; return `코너킥 전술 ${n}개${m ? `와 역할 ${m}명을` : '를'} 받았습니다. 빌드업 패턴과 팀 설정은 그대로입니다.`; }
    if (r.kind === 'old') { for (const s of r.scenes) if (team.pick.length < MAX && !team.pick.includes(s.id)) team.pick.push(s.id); return `선수 ${r.players.length}명과 패턴 ${r.scenes.length}개를 가져왔습니다.`; }
    team.name = r.name; team.color = r.color; if (r.form) team.form = r.form; team.pick = usable(team, r.pick);
    return `${team.name || '우리 팀'}의 ${team.pick.length ? `패턴 ${team.pick.length}개` : '팀 설정'}${r.players.length ? `${team.pick.length ? '와' : '과'} 명단 ${r.players.length}명을` : team.pick.length ? '를' : '을'} 받았습니다.` + (team.pick.length ? '' : ' 패턴은 자리에 맞춰 자동으로 나옵니다.') + (r.ck && r.ck.on.length ? ` 코너킥 전술 ${r.ck.on.length}개도 들어 있습니다.` : '');
  }

  /* ------------------------------------------------ 명단 한꺼번에: 한 줄에 한 명 '민수 23 LB'. 순서가 바뀌거나 자리를 한글로 적어도 읽는다 */
  const KO = { 골키퍼: 'GK', 키퍼: 'GK', 왼쪽풀백: 'LB', 왼풀백: 'LB', 레프트백: 'LB', 오른쪽풀백: 'RB', 오른풀백: 'RB', 라이트백: 'RB', 왼쪽센터백: 'LCB', 오른쪽센터백: 'RCB', 수비형미드필더: 'DM', 수미: 'DM', 공격형미드필더: 'AM', 공미: 'AM', 왼쪽윙: 'LW', 왼윙: 'LW', 오른쪽윙: 'RW', 오른윙: 'RW', 공격수: 'ST', 스트라이커: 'ST', 원톱: 'ST', 센터백: 'CB', 풀백: 'FB', 미드필더: 'CM', 윙: 'W', 윙어: 'W' };
  /* 자리가 겹치면 비어 있는 같은 줄의 자리로: 센터백 둘은 LCB·RCB */
  function seat(form, w, used) {
    const K = Z.keys(form), up = String(w || '').toUpperCase().replace(/\s/g, ''), k = KO[up] || KO[w] || up, L = { CB: ['LCB', 'RCB'], FB: ['LB', 'RB'], W: ['LW', 'RW'], CM: ['CM', 'CML', 'CMR'], MF: ['CM', 'CML', 'CMR', 'DM'], DF: ['LCB', 'RCB', 'LB', 'RB'], ST: ['ST', 'STL', 'STR'], FW: ['ST', 'STL', 'STR', 'LW', 'RW'] }[k] || (slot(k) ? [near(form, k)] : null);
    if (!L) return null; const M = L.filter(q => K.includes(q)); return M.find(q => !used.includes(q)) || M[0] || near(form, 'CM');
  }
  function lines(team, text, uid) {
    const out = [], bad = [], used = team.players.filter(p => p.name !== '나').map(p => p.pos);
    for (const line of String(text || '').split(/[\n;]+/)) {
      const w = line.replace(/[,\/·|()\[\].:]+/g, ' ').trim().split(/\s+/).filter(Boolean); if (!w.length) continue; let no = 0, pos = null; const name = [];
      for (let i = 0; i < w.length; i++) { const n = /^#?(\d{1,2})번?$/.exec(w[i]), two = w[i + 1] && /^(왼쪽|오른쪽|수비형|공격형)$/.test(w[i]) ? w[i] + w[i + 1] : ''; if (n && !no) no = +n[1]; else if (!pos && two && (pos = seat(team.form, two, used))) i++; else if (!pos && (name.length || w.length > 1) && (pos = seat(team.form, w[i], used))) { /* 자리로 읽었다 */ } else name.push(w[i]); }
      if (!name.length || out.length >= 40) { bad.push(line.trim().slice(0, 20)); continue; }
      out.push({ name: name.join(' ').slice(0, 12), no, pos }); if (pos) used.push(pos);
    }
    return { out, bad };
  }
  /* 비어 있는 자리와 번호 */
  function vacant(team) { const L = team.players.filter(p => p.name !== '나'), s = T.ATTACK[team.form].find(q => !L.some(p => p.pos === q.k)); let no = s ? s.no : 12; while (L.some(p => p.no === no)) no = no < 12 ? 12 : no + 1; return { pos: s ? s.k : 'LCB', no: Math.min(99, no) }; }
  /* 여러 줄을 명단에 넣는다. 이미 있는 이름은 번호와 자리만 고친다. 이름이 같은 사람이 여럿이면 등번호로 가리고, 한 번에 두 줄이면 두 사람이다. 가릴 수 없으면 건드리지 않고 알린다 */
  function enroll(team, text, uid) {
    const { out, bad } = lines(team, text), was = team.players.slice(), done = new Set(); let add = 0, fix = 0;
    for (const q of out) { const same = was.filter(p => p.name === q.name && !done.has(p)), p = same.find(p => p.no === q.no) || (same.length < 2 ? same[0] : null); if (!p && same.length) { bad.push(q.name + ' (같은 이름이 여럿)'); continue; } if (p) { done.add(p); if (q.no) p.no = q.no; if (q.pos) p.pos = q.pos; fix++; continue; } const v = vacant(team); team.players.push(Object.assign(S.clean({ id: uid(), name: q.name, no: q.no || v.no, pos: q.pos || v.pos }), { bare: 1 })); add++; }
    return { add, fix, bad };
  }

  BU.Team = { MAX, COLORS, RIVALS, look, ink, gap, lum, near, numbers, be, clean, picked, patterns, built, own, enroll, vacant, stamp, got, mark, cleanRec, encode, split, decode, apply };
  if (typeof module !== 'undefined') module.exports = BU;
})(typeof globalThis !== 'undefined' ? globalThis : this);
