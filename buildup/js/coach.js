/* 빌드업 시뮬레이터 — 선수 능력표 · 코치 장면 만들기 · 팀 코드 (설정 화면의 '선수'와 '코치 장면' 칸)
 * h: { cfg, team, esc, names, kits, me, pick(player), save, play(scene, guide), show(state), coarse } — main.js 가 넘겨준다 */
(function (root) {
  'use strict';
  const BU = root.BU, S = BU.Skill, Z = BU.Scene, T = BU.T, { clamp, dist } = BU, $ = id => document.getElementById(id);
  const ROW = [['R', 'short', '오른발 숏패스'], ['R', 'long', '오른발 롱패스'], ['L', 'short', '왼발 숏패스'], ['L', 'long', '왼발 롱패스']], FAR = [[16, '옆 센터백'], [23, '가까운 풀백'], [30, '앞선 미드필더'], [38, '반대쪽 풀백'], [45, '최전방']];
  const POS = [...new Set(Object.values(T.ATTACK).flatMap(L => L.map(s => s.k)))].filter(k => k !== 'GK');
  const fore = k => !T.FORMS.some(f => T.REAR(f).some(s => s.k === k));
  const pko = k => ({ CML: '왼쪽 CM', CMR: '오른쪽 CM', STL: '왼쪽 ST', STR: '오른쪽 ST' }[k] || k);

  BU.Coach = function (h) {
    const { team, esc } = h;

    /* ------------------------------------------------ 선수 */
    const pct = p => `<td class="${p >= 0.6 ? 'hi' : p < 0.25 ? 'lo' : ''}">${p <= 0 ? '–' : Math.round(p * 100) + '%'}</td>`;
    const table = p => `<table><thead><tr><th></th>${FAR.map(([d, n]) => `<th>${n.replace(' ', '<br>')}<br>${d}m</th>`).join('')}</tr></thead><tbody>${ROW.map(([f, k, t]) => `<tr><th>${t}</th>${FAR.map(([d]) => k === 'long' && d < 20 ? '<td class="lo">–</td>' : pct(S.chance(p, f, k, d))).join('')}</tr>`).join('')}</tbody></table>`;
    const who = (f, k, v) => { const L = S.WHO[k].some(o => o[0] === v) ? S.WHO[k] : [[v, '']].concat(S.WHO[k]).sort((a, b) => a[0] - b[0]); return `<select data-k="${f}.${k}.d" aria-label="누구에게">${L.map(([d, n]) => `<option value="${d}"${d === v ? ' selected' : ''}>${n ? n + ' ' : ''}${d}m</option>`).join('')}</select>`; };
    const step = (f, k, w, v, u) => `<span class="step"><button type="button" data-s="${f}.${k}.${w}.-1" aria-label="줄이기">−</button><input type="number" inputmode="numeric" data-k="${f}.${k}.${w}" value="${v}" aria-label="정확도(퍼센트)"><em>${u}</em><button type="button" data-s="${f}.${k}.${w}.1" aria-label="늘리기">＋</button></span>`;
    function drawMe() {
      const p = h.me();
      $('tabMe').innerHTML = `<div class="seg wrap">${team.players.map(q => `<button type="button" data-p="${esc(q.id)}" aria-pressed="${q === p}">${esc(q.name)}</button>`).join('')}<button type="button" data-a="add">＋ 선수</button></div>
        <div class="who"><label>이름<input data-w="name" maxlength="12" value="${esc(p.name)}"></label><label>등번호<input data-w="no" type="number" inputmode="numeric" value="${p.no}"></label><label>포지션<select data-w="pos">${POS.map(k => `<option value="${k}"${k === p.pos ? ' selected' : ''}>${pko(k)}</option>`).join('')}</select></label></div>${fore(p.pos) ? '<p class="say">앞쪽 자리는 코치 장면에서 연습합니다. 자유 연습은 센터백 자리에서 시작합니다.</p>' : ''}
        <h3>패스 능력</h3><p class="say">압박 없이 편한 자세일 때, 누구에게 차면 몇 %나 제대로 가는지 적습니다. 열 번 가운데 아홉 번이면 90%입니다.</p>${p.old ? '<p class="say note">예전에 5m처럼 짧게 적은 값은 실제 경기에서 가장 가까운 동료 거리로 바꿔 두었습니다. 맞는지 한 번 봐 주세요. <button type="button" data-a="seen">확인했습니다</button></p>' : ''}
        <div class="abil"><b></b><b>누구에게</b><b>정확도</b>${ROW.map(([f, k, t]) => `<b class="${f}">${t}</b>${who(f, k, p[f][k].d)}${step(f, k, 'a', p[f][k].a, '%')}`).join('')}</div>
        <h3>경기에서는 이렇게 나옵니다</h3><div class="tab" id="pTab">${table(p)}</div>
        <p class="say">이 게임에서 공을 잡았을 때 그 동료까지의 보통 거리입니다. 적은 거리보다 멀면 힘보다 방향이 먼저 흔들립니다. 몸의 각도가 나쁘거나 압박이 붙거나 논스톱이면 더 낮아집니다. 상대가 끊는 것은 빼고 센 값입니다.</p>
        ${team.players.length > 1 ? '<button type="button" data-a="del">이 선수 지우기</button>' : ''}`;
    }
    const setNum = (key, v) => { const [f, k, w] = key.split('.'), p = h.me(), o = JSON.parse(JSON.stringify(p)); o[f][k][w] = v; const c = S.clean(o); p[f][k][w] = c[f][k][w]; h.save(); const el = $('tabMe').querySelector(`[data-k="${key}"]`); if (el && document.activeElement !== el) el.value = p[f][k][w]; $('pTab').innerHTML = table(p); };
    $('tabMe').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.p) { team.me = b.dataset.p; h.pick(h.me()); drawMe(); }
      else if (b.dataset.s) { const [f, k, w, d] = b.dataset.s.split('.'); setNum(`${f}.${k}.${w}`, h.me()[f][k][w] + d * (w === 'a' ? 5 : k === 'long' ? 5 : 1)); }
      else if (b.dataset.a === 'add') { const p = S.clean({ name: '선수 ' + (team.players.length + 1), no: 4, pos: h.cfg.side }); team.players.push(p); team.me = p.id; h.pick(p); drawMe(); const i = $('tabMe').querySelector('[data-w=name]'); i.focus(); i.select(); }
      else if (b.dataset.a === 'seen') { delete h.me().old; h.save(); drawMe(); }
      else if (b.dataset.a === 'del') { if (b.dataset.sure) { team.players = team.players.filter(q => q !== h.me()); team.me = team.players[0].id; h.pick(h.me()); drawMe(); } else { b.dataset.sure = 1; b.textContent = '한 번 더 누르면 지웁니다'; } }
    });
    $('tabMe').addEventListener('input', e => { const t = e.target, p = h.me(); if (t.dataset.k) { if (t.value !== '') setNum(t.dataset.k, +t.value); } else if (t.dataset.w === 'name') { p.name = t.value.slice(0, 12) || '선수'; h.save(); const b = $('tabMe').querySelector(`[data-p="${CSS.escape(p.id)}"]`); if (b) b.textContent = p.name; } else if (t.dataset.w === 'no') { p.no = clamp(Math.round(+t.value) || 4, 1, 99); h.pick(p); } else if (t.dataset.w === 'pos') { p.pos = t.value; h.pick(p); drawMe(); } });
    $('tabMe').addEventListener('change', e => { const k = e.target.dataset.k; if (k) { const [f, kd, w] = k.split('.'); e.target.value = h.me()[f][kd][w]; } });       // 범위를 벗어난 값은 칸을 떠날 때 고쳐 보여 준다

    /* ------------------------------------------------ 장면 목록 */
    let made = { form: h.cfg.form, opp: '442' };
    const sel = (k, L, v) => `<select data-m="${k}">${L.map(([a, b]) => `<option value="${a}"${a === v ? ' selected' : ''}>${b}</option>`).join('')}</select>`, forms = T.FORMS.map(f => [f, h.names[f]]);
    function drawScenes(note) {
      $('tabScene').innerHTML = `<p class="say">코치가 그린 상황을 그대로 해 봅니다. 익히기는 갈 자리를 흰 원으로 보여 주고, 시험은 표시 없이 합니다.</p>
        <ul class="scenes">${team.scenes.map((s, i) => `<li><b>${esc(s.name)}</b><span>${h.names[s.form]} · 나는 ${pko(s.me)} · 그림 ${s.steps.length}장${s.auto ? ' · 상대가 스스로 압박' : ''}</span><div class="row"><button type="button" class="main" data-go="${i}">익히기</button><button type="button" data-test="${i}">시험</button><button type="button" data-edit="${i}">고치기</button></div></li>`).join('') || '<li><span>아직 장면이 없습니다.</span></li>'}</ul>
        <h3>새 장면</h3><div class="who two"><label>우리 포메이션${sel('form', forms, made.form)}</label><label>상대 포메이션${sel('opp', forms, made.opp)}</label></div><button type="button" class="main wide" data-a="new">새 장면 그리기</button>
        <h3>팀원과 나누기</h3><p class="say">장면과 선수 능력표를 한 줄 코드로 만들어 단체방에 보내고, 받은 사람은 여기에 붙여 넣습니다. 같은 장면은 새 것으로 바뀝니다.</p>
        <textarea id="code" rows="3" aria-label="팀 코드" placeholder="받은 팀 코드를 여기에 붙여 넣으세요"></textarea><div class="row"><button type="button" data-a="out">우리 팀 코드 만들기</button><button type="button" data-a="in">코드 가져오기</button></div><p id="codeSay" class="say" role="status">${note || ''}</p>`;
    }
    const merge = (L, add) => { for (const x of add) { const i = L.findIndex(q => q.id === x.id); if (i < 0) L.push(x); else L[i] = x; } };
    $('tabScene').addEventListener('change', e => { if (e.target.dataset.m) made[e.target.dataset.m] = e.target.value; });
    $('tabScene').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      if (d.go != null) h.play(team.scenes[+d.go], true); else if (d.test != null) h.play(team.scenes[+d.test], false); else if (d.edit != null) open(team.scenes[+d.edit]);
      else if (d.a === 'new') { const me = T.ATTACK[made.form].some(s => s.k === h.cfg.side) ? h.cfg.side : 'LCB', L = Z.layout(made.form, made.opp, 'GK', -47, 0), m = L.us[Z.keys(made.form).indexOf(me)]; open({ v: 1, id: Math.random().toString(36).slice(2, 9), name: '새 장면', form: made.form, opp: made.opp, me, auto: false, steps: [L, Z.layout(made.form, made.opp, me, m[0], m[1])] }, true); }
      else if (d.a === 'out') { const t = Z.encode(team); $('code').value = t; $('code').select(); const ok = () => { $('codeSay').textContent = `복사했습니다. 선수 ${team.players.length}명과 장면 ${team.scenes.length}개가 들어 있습니다.`; }, no = () => { try { if (document.execCommand('copy')) return ok(); } catch (x) { /* 아래 안내로 */ } $('codeSay').textContent = '위 칸의 글자를 길게 눌러 모두 복사해 주세요.'; }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, no); else no(); }
      else if (d.a === 'in') { const r = Z.decode($('code').value); if (r.err) { $('codeSay').textContent = r.err; return; } merge(team.players, r.players); merge(team.scenes, r.scenes); h.save(); drawScenes(`선수 ${r.players.length}명과 장면 ${r.scenes.length}개를 가져왔습니다.`); drawMe(); }
    });

    /* ------------------------------------------------ 장면 그리기 */
    let E = null; const cv = $('plan'), x = cv.getContext('2d'), VIEW = { lo: -54, hi: 32 };
    function open(s, fresh) { E = { s: JSON.parse(JSON.stringify(s)), i: 0, sel: null, fresh: !!fresh, drag: null, at: null }; E.sel = { t: 'us', j: Z.keys(s.form).indexOf(s.me) }; h.show('edit'); tools(); draw(); }
    const cur = () => E.s.steps[E.i], lab = j => Z.label(E.s, Z.keys(E.s.form)[j]);
    function info() {                                                 // 이 그림으로 들어오는 패스
      if (!E.i) return '공을 가진 선수가 시작합니다. 다음 그림에서 공을 받을 선수를 정하세요.'; const L = Z.lane(E.s, E.i - 1), from = E.s.steps[E.i - 1].b; if (!L) return `${pko(from)}가 공을 몰고 이 자리까지 옵니다.`;
      const p = h.me(), odds = from === E.s.me ? ' · ' + esc(p.name) + ' 성공 가능성: ' + ROW.filter(r => !(r[1] === 'long' && L.D < 13)).map(([f, k, t]) => `${t} ${Math.round(S.chance(p, f, k, L.D) * 100)}%`).join(', ') : '';
      return `${pko(from)} → ${pko(cur().b)} ${Math.round(L.D)}m · 패스길에서 가장 가까운 상대 ${L.gap.toFixed(1)}m${L.gap < 2.5 ? ' (막힐 수 있습니다)' : ''}${odds}`;
    }
    function tools(say) {
      const q = cur(), us = E.sel && E.sel.t === 'us', k = us ? Z.keys(E.s.form)[E.sel.j] : null, n = E.s.steps.length;
      $('tools').innerHTML = `<label>장면 이름<input data-e="name" maxlength="30" value="${esc(E.s.name)}"></label>
        <div class="seg">${E.s.steps.map((_, i) => `<button type="button" data-i="${i}" aria-pressed="${i === E.i}">그림 ${i + 1}</button>`).join('')}${n < Z.MAX ? '<button type="button" data-a="plus">＋</button>' : ''}</div>
        <p class="say" id="eInfo">${info()}</p>
        <div class="row pick"><b>${us ? pko(k) : '상대 선수'}</b>${us ? `<button type="button" data-a="ball"${q.b === k ? ' disabled' : ''}>공 주기</button>${k === 'GK' ? '' : `<button type="button" data-a="me"${E.s.me === k ? ' disabled' : ''}>나로 정하기</button>`}` : ''}</div>
        <label>선수에게 보여 줄 한마디<input data-e="say" maxlength="60" value="${esc(q.say)}" placeholder="예: 박스 모서리 밖으로 벌려 받는다"></label>
        <div class="row"><button type="button" data-a="lay">나머지 자동 배치</button>${n > 2 ? '<button type="button" data-a="cut">이 그림 지우기</button>' : ''}<button type="button" data-a="flip">좌우 뒤집기</button></div>
        <label class="chk"><input type="checkbox" data-e="auto"${E.s.auto ? ' checked' : ''}>상대가 그린 자리 대신 스스로 압박</label>
        <div class="row end"><button type="button" class="main" data-a="try">저장하고 해 보기</button><button type="button" data-a="save">저장</button><button type="button" data-a="close">닫기</button>${E.fresh ? '' : '<button type="button" data-a="drop">장면 지우기</button>'}</div><p class="say" id="eSay" role="status">${say || ''}</p>`;
    }
    const M = () => { const w = cv.width, hh = cv.height, s = Math.min(w / 70, hh / (VIEW.hi - VIEW.lo)); return { s, X: z => w / 2 + z * s, Y: a => hh - (a - VIEW.lo) * s, iz: v => (v - w / 2) / s, ix: v => VIEW.lo + (hh - v) / s }; };
    function draw() {
      if (!E) return; const r = cv.getBoundingClientRect(), d = Math.min(2, root.devicePixelRatio || 1); if (!r.width) return; cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d);
      const { s, X, Y } = M(), q = cur(), K = Z.keys(E.s.form), p = E.i ? E.s.steps[E.i - 1] : null, R = Math.max(12 * d, 1.75 * s), mj = K.indexOf(E.s.me);
      x.fillStyle = '#3f7a31'; x.fillRect(0, 0, cv.width, cv.height); x.save(); x.beginPath(); x.rect(X(-35), 0, 70 * s, cv.height); x.clip();
      for (let i = 0; i < 18; i++) { x.fillStyle = i % 2 ? '#4f8f3d' : '#589945'; x.fillRect(X(-34), Y(-52.5 + (i + 1) * 105 / 18), 68 * s, 105 / 18 * s + 1); }
      x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = 1.4 * d; const rc = (a, b, c, e) => x.strokeRect(X(a), Y(b), (c - a) * s, (b - e) * s); rc(-34, 52.5, 34, -52.5); rc(-20.15, -36, 20.15, -52.5); rc(-9.15, -47, 9.15, -52.5); x.beginPath(); x.moveTo(X(-34), Y(0)); x.lineTo(X(34), Y(0)); x.moveTo(X(9.15), Y(0)); x.arc(X(0), Y(0), 9.15 * s, 0, 7); x.stroke();
      const line = (a, b, c, w, dash) => { x.strokeStyle = c; x.lineWidth = w * d; x.setLineDash(dash ? [5 * d, 5 * d] : []); x.beginPath(); x.moveTo(X(a[1]), Y(a[0])); x.lineTo(X(b[1]), Y(b[0])); x.stroke(); x.setLineDash([]); };
      if (p) { q.us.forEach((o, j) => { if (Math.hypot(o[0] - p.us[j][0], o[1] - p.us[j][1]) > 1) line(p.us[j], o, j === mj ? '#ffd9a8' : 'rgba(255,255,255,.45)', j === mj ? 3 : 1.6, true); }); }       // 앞 그림에서 움직여 온 길
      x.textAlign = 'center'; x.textBaseline = 'middle';
      const dot = (o, rr, fill, stroke, t, ink, on) => { x.fillStyle = fill; x.beginPath(); x.arc(X(o[1]), Y(o[0]), rr, 0, 7); x.fill(); x.lineWidth = (on ? 4 : 1.4) * d; x.strokeStyle = on ? '#ffe27a' : stroke; x.stroke(); if (t) { x.font = `800 ${rr * (t.length > 2 ? 0.78 : 0.95)}px Archivo,Arial`; x.fillStyle = ink; x.fillText(t, X(o[1]), Y(o[0]) + d * 0.5); } };
      const L = p && Z.lane(E.s, E.i - 1);                             // 이 그림으로 들어온 패스
      if (L) { const a = [L.a.x, L.a.z], b = [L.b.x, L.b.z], g = Math.atan2(X(b[1]) - X(a[1]), Y(a[0]) - Y(b[0])); line(a, b, L.gap < 2.5 ? '#ff9d8a' : '#fff', 3.5); x.save(); x.translate((X(a[1]) + X(b[1])) / 2, (Y(a[0]) + Y(b[0])) / 2); x.rotate(g); x.fillStyle = L.gap < 2.5 ? '#ff9d8a' : '#fff'; x.beginPath(); x.moveTo(0, -11 * d); x.lineTo(-8 * d, 5 * d); x.lineTo(8 * d, 5 * d); x.fill(); x.restore(); }
      q.op.forEach((o, j) => dot(o, R * 0.86, '#c7262d', 'rgba(255,255,255,.8)', '', '', E.sel && E.sel.t === 'op' && E.sel.j === j));
      q.us.forEach((o, j) => { if (j !== mj) dot(o, R, j ? '#2a63d6' : '#f2c230', '#fff', lab(j), j ? '#fff' : '#2b2410', E.sel && E.sel.t === 'us' && E.sel.j === j); });
      dot(q.us[mj], R * 1.12, '#f0792a', '#fff', '나', '#231104', E.sel && E.sel.t === 'us' && E.sel.j === mj);
      const bj = K.indexOf(q.b);
      x.fillStyle = '#fff'; x.strokeStyle = '#111'; x.lineWidth = 1.5 * d; x.beginPath(); x.arc(X(q.us[bj][1]) + R * 0.95, Y(q.us[bj][0]) - R * 0.95, 6 * d, 0, 7); x.fill(); x.stroke(); x.restore();
    }
    const pos = e => { const r = cv.getBoundingClientRect(), k = cv.width / r.width; return [(e.clientX - r.left) * k, (e.clientY - r.top) * k, k]; };
    cv.addEventListener('pointerdown', e => {
      if (!E) return; e.preventDefault(); const [a, b, k] = pos(e), { X, Y } = M(); let best = null, bd = 30 * k; for (const t of ['us', 'op']) cur()[t].forEach((o, j) => { const g = Math.hypot(X(o[1]) - a, Y(o[0]) - b); if (g < bd) { bd = g; best = { t, j, ox: X(o[1]) - a, oy: Y(o[0]) - b }; } });
      if (!best) return; try { cv.setPointerCapture(e.pointerId); } catch (z) { /* 무시 */ } E.sel = { t: best.t, j: best.j }; E.drag = best; tools(); draw();
    });
    cv.addEventListener('pointermove', e => { if (!E || !E.drag) return; const [a, b] = pos(e), { ix, iz } = M(), g = E.drag; cur()[g.t][g.j] = [Math.round(clamp(ix(b + g.oy), -52, 52) * 2) / 2, Math.round(clamp(iz(a + g.ox), -34, 34) * 2) / 2]; draw(); $('eInfo').textContent = ''; $('eInfo').innerHTML = info(); });
    for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, () => { if (E) E.drag = null; });
    $('tools').addEventListener('input', e => { const k = e.target.dataset.e; if (k === 'name') E.s.name = e.target.value.slice(0, 30); else if (k === 'say') cur().say = e.target.value.slice(0, 60); else if (k === 'auto') E.s.auto = e.target.checked; });
    const keep = () => { const c = Z.clean(E.s); if (!c) return null; merge(team.scenes, [c]); h.save(); E.fresh = false; return c; };
    const close = () => { E = null; drawScenes(); h.show('menu'); };
    $('tools').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const q = cur(), K = Z.keys(E.s.form), k = E.sel && E.sel.t === 'us' ? K[E.sel.j] : null; let say = '';
      if (b.dataset.i) E.i = +b.dataset.i;
      else switch (b.dataset.a) {
        case 'plus': E.s.steps.splice(E.i + 1, 0, Object.assign(JSON.parse(JSON.stringify(q)), { say: '' })); E.i++; say = '앞 그림을 베꼈습니다. 공을 받을 선수를 눌러 [공 주기]를 하고 자리를 옮기세요.'; break;
        case 'cut': E.s.steps.splice(E.i, 1); E.i = Math.min(E.i, E.s.steps.length - 1); break;
        case 'ball': q.b = k; break;
        case 'me': E.s.me = k; break;
        case 'lay': { const j = K.indexOf(q.b), m = K.indexOf(E.s.me), L = Z.layout(E.s.form, E.s.opp, q.b, q.us[j][0], q.us[j][1]), mine = q.us[m]; q.us = L.us; q.op = L.op; if (j !== m) q.us[m] = mine; say = '공의 자리에 맞춰 나와 공 가진 선수를 뺀 나머지를 옮겼습니다.'; break; }
        case 'flip': E.s = Z.mirror(E.s); E.sel = { t: 'us', j: K.indexOf(E.s.me) }; break;
        case 'save': keep(); say = '저장했습니다.'; break;
        case 'try': { const c = keep(); E = null; drawScenes(); h.play(c, true); return; }
        case 'drop': if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '한 번 더 누르면 지웁니다'; return; } team.scenes = team.scenes.filter(s => s.id !== E.s.id); h.save(); close(); return;
        case 'close': close(); return;
      }
      tools(say); draw();
    });
    new ResizeObserver(draw).observe(cv);
    drawMe(); drawScenes();
    return { drawMe, drawScenes, open, get edit() { return E; } };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
