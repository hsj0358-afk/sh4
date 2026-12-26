/* 빌드업 시뮬레이터 — 설정 화면의 선수 메뉴(패턴 · 내 정보)와 코치 메뉴(패턴 · 팀 · 선수단 · 보내기), 패턴 그리기
 * h: { cfg, team, rec, esc, names, me(), pick(player), save(), saveRec(), look(), dress(), play(scene, guide, as), show(state), go(role, tab) } — main.js 가 넘겨준다 */
(function (root) {
  'use strict';
  const BU = root.BU, S = BU.Skill, Z = BU.Scene, T = BU.T, Tm = BU.Team, { clamp, dist } = BU, $ = id => document.getElementById(id);
  const ROW = [['R', 'short', '오른발 숏패스'], ['R', 'long', '오른발 롱패스'], ['L', 'short', '왼발 숏패스'], ['L', 'long', '왼발 롱패스']];
  const POS = [...new Set(Object.values(T.ATTACK).flatMap(L => L.map(s => s.k)))];
  const fore = k => !T.FORMS.some(f => T.REAR(f).some(s => s.k === k));
  const pko = k => ({ GK: '골키퍼', CML: '왼쪽 CM', CMR: '오른쪽 CM', STL: '왼쪽 ST', STR: '오른쪽 ST' }[k] || k);

  BU.Coach = function (h) {
    const { team, esc, rec } = h, uid = () => Math.random().toString(36).slice(2, 9);
    const sure = (b, t) => { if (b.dataset.sure) return true; b.dataset.sure = 1; b.textContent = t; return false; };       // 지우기는 두 번 눌러야 한다

    /* ------------------------------------------------ 코드 주고받기 */
    const inbox = (id, t, hint) => `<details class="code"><summary>${t}</summary><textarea rows="3" aria-label="${t}" placeholder="${hint}"></textarea><button type="button" data-a="in">코드 넣기</button><p class="say" role="status"></p></details>`;
    function copy(el, text, done) {                                    // el: 글자 칸이 든 상자. 자동 복사가 막히면 직접 복사하게 둔다
      const a = el.querySelector('textarea'), say = el.querySelector('[role=status]'); a.hidden = false; a.value = text; a.select(); const ok = () => { say.textContent = done; };
      const no = () => { try { if (document.execCommand('copy')) return ok(); } catch (x) { /* 아래 안내로 */ } say.textContent = '위 칸의 글자를 길게 눌러 모두 복사해 주세요.'; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, no); else no();
    }
    /* from: 'coach' 면 코치에게 받은 것, 'player' 면 선수에게 받은 것만. 칸을 헷갈려 팀 설정이 통째로 바뀌는 일을 막는다 */
    function take(el, from) {
      const say = el.querySelector('[role=status]'), r = Tm.decode(el.querySelector('textarea').value), mine = r.kind === 'me'; if (r.err) { say.textContent = r.err; return null; }
      if (from === 'coach' && mine) { say.textContent = '이것은 선수가 코치에게 보내는 코드입니다. 코치의 [보내기]에서 만든 팀 코드를 받아 주세요.'; return null; }
      if (from === 'player' && !mine && r.kind !== 'old') { say.textContent = '이것은 코치가 만든 팀 코드입니다. 선수의 [내 정보] 맨 아래에서 만든 코드를 받아 주세요.'; return null; }
      const was = h.me().pos, t = Tm.apply(team, rec, r), now = h.me(); if (now.pos !== was) as = h.cfg.as = now.pos; h.pick(now); h.dress(); drawAll(); return t;
    }

    /* ------------------------------------------------ 패턴 그림: 공이 가는 순서와 내 길. 자리를 누르면 그 자리로 바뀐다 */
    function pitch(sc, k) {
      const C = h.look(), K = Z.keys(sc.form), n = sc.steps.length, q0 = sc.steps[0], hi = clamp(Math.max(...q0.us.map(p => p[0]), ...sc.steps.map((_, i) => Z.at(sc, i, k).x)) + 5, 0, 52), X = z => (z + 36).toFixed(1), Y = x => (hi - x).toFixed(1), H = (hi + 55).toFixed(1);
      const P = i => Z.at(sc, i, sc.steps[i].b), path = sc.steps.map((_, i) => Z.at(sc, i, k)), mine = i => sc.steps[i].b === k || sc.steps[i - 1].b === k;
      const pass = sc.steps.slice(1).map((q, j) => { const i = j + 1, a = P(i - 1), b = P(i), d = dist(a, b), c = mine(i) ? '#ffe27a' : '#fff'; if (d < 1) return ''; const ux = (b.z - a.z) / d, uy = -(b.x - a.x) / d, x1 = a.z + 36 + ux * 2.8, y1 = hi - a.x + uy * 2.8, x2 = b.z + 36 - ux * 3.2, y2 = hi - b.x - uy * 3.2, m = q.b === sc.steps[i - 1].b; return `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="${c}" stroke-width=".75"${m ? ' stroke-dasharray="1.2 1"' : ''}/><path d="M${(x2 + ux * 1.6).toFixed(1)} ${(y2 + uy * 1.6).toFixed(1)}l${(-ux * 2.4 - uy * 1.2).toFixed(1)} ${(-uy * 2.4 + ux * 1.2).toFixed(1)}l${(uy * 2.4).toFixed(1)} ${(-ux * 2.4).toFixed(1)}z" fill="${c}" stroke="none"/><circle cx="${((x1 + x2) / 2).toFixed(1)}" cy="${((y1 + y2) / 2).toFixed(1)}" r="1.9" fill="${c}" stroke="none"/><text class="n" x="${((x1 + x2) / 2).toFixed(1)}" y="${((y1 + y2) / 2 + 0.95).toFixed(1)}">${i}</text>`; }).join('');
      const dots = K.map((q, j) => { const p = q0.us[j], me = q === k, gk = q === 'GK', done = Tm.got(rec, h.me().id, sc, q), r = me ? 3.3 : 2.7; return `<g data-k="${q}" role="button" tabindex="0" aria-pressed="${me}" aria-label="${pko(q)} 자리"><circle cx="${X(p[1])}" cy="${Y(p[0])}" r="4.6" fill="transparent" stroke="none"/><circle cx="${X(p[1])}" cy="${Y(p[0])}" r="${r}" fill="${me ? C.me : gk ? C.gk : C.shirt}" stroke="${me ? '#fff' : C.line}" stroke-width="${me ? 0.8 : 0.4}"/><text x="${X(p[1])}" y="${(hi - p[0] + 0.85).toFixed(1)}" fill="${me ? C.meInk : gk ? C.gkInk : C.ink}">${Z.label(sc, q)}</text>${done[1] ? `<circle cx="${(p[1] + 36 + r * 0.8).toFixed(1)}" cy="${(hi - p[0] - r * 0.8).toFixed(1)}" r="1.1" fill="#2fd06b" stroke="#fff" stroke-width=".3"/>` : ''}</g>`; }).join('');
      return `<svg viewBox="0 0 72 ${H}" role="group" aria-label="패턴 그림"><g fill="none" stroke="#fff" stroke-opacity=".5" stroke-width=".35"><path d="M2 0V${Y(-52.5)}H70V0M${X(-20.15)} ${Y(-52.5)}V${Y(-36)}H${X(20.15)}V${Y(-52.5)}M${X(-9.15)} ${Y(-52.5)}V${Y(-47)}H${X(9.15)}V${Y(-52.5)}M2 ${Y(0)}H70"/><circle cx="36" cy="${Y(0)}" r="9.15"/></g>
        ${q0.op.map(p => `<circle cx="${X(p[1])}" cy="${Y(p[0])}" r="1.5" fill="#101411" fill-opacity=".45"/>`).join('')}
        <path d="M${path.map(p => X(p.z) + ' ' + Y(p.x)).join('L')}" fill="none" stroke="${C.me}" stroke-width=".9" stroke-dasharray="1.6 1.2"/>${path.slice(1).map((p, i) => dist(p, path[i]) > 1 ? `<circle cx="${X(p.z)}" cy="${Y(p.x)}" r="1.7" fill="none" stroke="#fff" stroke-width=".6"/>` : '').join('')}<g fill="none">${pass}</g>${dots}</svg>`;
    }

    /* ------------------------------------------------ 선수 · 패턴 */
    let as = h.cfg.as || h.me().pos;
    const list = () => Tm.picked(team), chosen = () => list().find(s => s.id === h.cfg.pat) || list()[0];
    function drawPat(note) {
      const L = list(), sc = chosen(), k = sc && Tm.near(sc.form, as), g = sc && Tm.got(rec, h.me().id, sc, k);
      $('tabPat').innerHTML = (sc ? `<div class="pats">${L.map((s, i) => `<button type="button" data-pat="${esc(s.id)}" aria-pressed="${s === sc}"><b>${i + 1}</b><span>${esc(s.name)}</span></button>`).join('')}</div>
        <div class="duo"><div class="pitch">${pitch(sc, k)}</div><div><p class="who1"><b>내 자리 ${pko(k)}</b><span>다른 자리를 누르면 그 자리로 바뀝니다${k === as || pko(k) === pko(as) ? '' : ` (이 패턴에는 ${pko(as)} 자리가 없습니다)`}</span></p>
        <ol class="jobs">${Z.jobs(sc, k).map(j => `<li class="${j.role}"><b>${j.i}</b><div><strong>${j.head}</strong><span>${esc(j.text)}</span></div></li>`).join('')}</ol>
        <p class="say">${g[0] || g[2] ? `이 자리 기록: 익히기 ${g[0]}번, ${g[2] ? `시험 ${g[2]}번 가운데 ${g[1]}번 성공` : '시험은 아직'}` : '익히기는 갈 자리를 흰 원으로 보여 주고, 시험은 표시 없이 합니다.'}</p></div></div>
        <div class="gorow"><button type="button" class="main" data-a="learn">익히기</button><button type="button" data-a="test">시험</button></div>`
        : '<p class="say note">아직 코치가 정한 패턴이 없습니다. 코치에게 받은 팀 코드를 아래에 넣어 주세요.</p>') + inbox('pat', '코치에게 받은 팀 코드 넣기', '받은 코드를 여기에 붙여 넣으세요') + (note ? `<p class="say note" role="status">${note}</p>` : '');
    }
    $('tabPat').addEventListener('click', e => {
      const b = e.target.closest('[data-k],button'); if (!b) return; const d = b.dataset, sc = chosen();
      if (d.k) { as = h.cfg.as = d.k; h.save(); drawPat(); const q = $('tabPat').querySelector(`[data-k="${d.k}"]`); if (q) q.focus({ preventScroll: true }); }
      else if (d.pat) { h.cfg.pat = d.pat; h.save(); drawPat(); }
      else if (d.a === 'learn' || d.a === 'test') h.play(sc, d.a === 'learn', Tm.near(sc.form, as));
      else if (d.a === 'in') { const t = take(b.parentNode, 'coach'); if (t) drawPat(esc(t) + (h.me().name === '나' && team.players.length > 1 ? ' <button type="button" data-a="who">내 이름 고르기</button>' : '')); }
      else if (d.a === 'who') h.go('player', 'me');
    });
    $('tabPat').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset && e.target.dataset.k) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); } });

    /* ------------------------------------------------ 한 선수의 정보와 패스 기술 (선수의 '내 정보', 코치의 '선수단') */
    /* 거리마다 왼발은 왼쪽, 오른발은 오른쪽에. 칸 하나가 '열 번 중 몇 번'이고, 채워진 만큼이 확률이다 */
    const ko = { short: '숏패스', long: '롱패스' }, cell = (p, f, k, i) => { const v = p[f][k][i], n = `${f === 'L' ? '왼발' : '오른발'} ${ko[k]} ${S.DIST[k][i]}m`; return `<span class="lv ${f}" style="--v:${v}%"><button type="button" data-s="${f}.${k}.${i}.-1" aria-label="${n} 낮추기">−</button><output data-k="${f}.${k}.${i}" aria-label="${n}">${v}%</output><button type="button" data-s="${f}.${k}.${i}.1" aria-label="${n} 높이기">＋</button></span>`; };
    const grid = (p, k) => `<h4>${ko[k]} <small>${k === 'long' ? '좌우 2.5m' : '좌우 1m'} 안이면 성공</small></h4><div class="lvs"><b class="L">왼발</b><i></i><b class="R">오른발</b>${S.DIST[k].map((d, i) => cell(p, 'L', k, i) + `<i>${d}m</i>` + cell(p, 'R', k, i)).join('')}</div>`;
    const person = p => `<div class="who"><label>이름<input data-w="name" maxlength="12" value="${esc(p.name)}"></label><label>등번호<input data-w="no" type="number" inputmode="numeric" value="${p.no}"></label><label>포지션<select data-w="pos">${POS.map(k => `<option value="${k}"${k === p.pos ? ' selected' : ''}>${pko(k)}</option>`).join('')}</select></label></div>${fore(p.pos) ? '<p class="say">이 자리는 패턴에서 연습합니다. 자유 연습은 센터백 자리에서 시작합니다.</p>' : ''}
        <h3>패스 기술</h3><p class="say">압박 없이 편한 자세로 열 번 차면 몇 번 제대로 가는지, 거리마다 적습니다. 훈련장에서 콘을 세우고 열 번씩 차 본 결과를 그대로 적으면 됩니다.</p>${p.old ? '<p class="say note">전에 적은 값을 거리별 확률로 옮겨 두었습니다. 맞는지 한 번 봐 주세요. <button type="button" data-a="seen">확인했습니다</button></p>' : ''}
        ${p.bare ? '<p class="say note">아직 기본값입니다. 직접 차 본 결과로 고쳐 주세요.</p>' : ''}${grid(p, 'short')}${grid(p, 'long')}
        <p class="say">먼 거리가 가까운 거리보다 쉬울 수는 없어서, 한 칸을 바꾸면 나머지도 맞춰집니다. 몸의 각도가 나쁘거나 압박이 붙거나 논스톱이면 게임이 여기서 더 낮춥니다.</p>
        <p class="say">참고: 이 게임에서 공을 잡았을 때 ${Object.entries(S.REF).map(([n, d]) => `${n}은 ${d}m`).join(', ')}쯤 떨어져 있습니다.</p>`;
    const chips = on => `<div class="seg wrap">${team.players.map(q => `<button type="button" data-p="${esc(q.id)}" aria-pressed="${q === on}">${esc(q.name)}</button>`).join('')}<button type="button" data-a="add">＋ 선수</button></div>`;
    /* el 안의 입력을 who() 선수에게 잇는다 */
    function wire(el, who, draw, use) {
      const own = p => { h.save(); if (p === h.me()) h.pick(p); };
      el.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return; const d = b.dataset, p = who();
        if (d.p) { use(team.players.find(q => q.id === d.p)); draw(); }
        else if (d.s) { const [f, k, i, n] = d.s.split('.'); p[f][k] = S.put(p[f][k], +i, clamp(p[f][k][i] + n * 10, 0, 100)); delete p.bare; h.save(); p[f][k].forEach((v, j) => { const o = el.querySelector(`[data-k="${f}.${k}.${j}"]`); o.textContent = v + '%'; o.parentNode.style.setProperty('--v', v + '%'); }); }
        else if (d.a === 'add') { const q = S.clean({ id: uid(), name: '선수 ' + (team.players.length + 1), no: 4, pos: 'LCB' }); team.players.push(q); use(q); h.save(); draw(); const i = el.querySelector('[data-w=name]'); i.focus(); i.select(); }
        else if (d.a === 'seen') { delete p.old; h.save(); draw(); }
        else if (d.a === 'del' && sure(b, '한 번 더 누르면 지웁니다')) { const mine = p === h.me(); team.players.splice(team.players.indexOf(p), 1); if (mine) h.pick(team.players[0]); use(team.players[0]); h.save(); drawAll(); }
      });
      el.addEventListener('input', e => { const t = e.target, p = who(); if (t.dataset.w === 'name') { p.name = t.value.slice(0, 12) || '선수'; h.save(); const b = el.querySelector(`[data-p="${CSS.escape(p.id)}"]`); if (b) b.firstChild.textContent = p.name; } else if (t.dataset.w === 'no') { p.no = clamp(Math.round(+t.value) || 4, 1, 99); own(p); } else if (t.dataset.w === 'pos') { p.pos = t.value; if (p === h.me()) as = h.cfg.as = p.pos; own(p); draw(); } });
    }
    function drawMe() {
      const p = h.me();
      $('tabMe').innerHTML = `<p class="say">명단에서 내 이름을 고르세요. 없으면 ＋ 선수로 더합니다.</p>${chips(p)}${person(p)}
        <h3>코치에게 보내기</h3><p class="say">내 정보와 패턴 연습 기록을 한 줄 코드로 만듭니다. 단체방이나 문자로 코치에게 보내 주세요.</p><div class="code"><textarea rows="3" hidden readonly aria-label="내 코드"></textarea><button type="button" data-a="mine">내 코드 만들기</button><p class="say" role="status"></p></div>`;
    }
    wire($('tabMe'), h.me, drawMe, p => { as = h.cfg.as = p.pos; h.pick(p); });
    $('tabMe').addEventListener('click', e => { const b = e.target.closest('[data-a=mine]'); if (!b) return; if (h.me().name === '나') { b.parentNode.querySelector('[role=status]').textContent = '먼저 위에 이름을 적어 주세요. 코치가 누구인지 알 수 있어야 합니다.'; return; } copy(b.parentNode, Tm.encode(team, 'me', rec), `복사했습니다. ${h.me().name} 선수의 정보와 기록이 들어 있습니다.`); });

    /* ------------------------------------------------ 코치 · 패턴 */
    let made = { form: h.cfg.form, opp: '442' };
    const sel = (k, L, v) => `<select data-m="${k}">${L.map(([a, b]) => `<option value="${a}"${a === v ? ' selected' : ''}>${b}</option>`).join('')}</select>`, forms = T.FORMS.map(f => [f, h.names[f]]);
    function drawPlan() {
      const L = list(), rest = team.scenes.filter(s => !team.pick.includes(s.id)), full = L.length >= Tm.MAX, info = s => `${h.names[s.form]} 대 ${h.names[s.opp]} · ${s.steps.length - 1}단계${s.auto ? ' · 상대가 스스로 압박' : ''}`;
      $('tabPlan').innerHTML = `<h3>선수에게 보일 패턴 <small>${L.length} / ${Tm.MAX}</small></h3><p class="say">선수는 이 가운데 하나를 골라 자기 자리에서 연습합니다.</p>
        <ul class="scenes">${L.map((s, i) => `<li><b>${i + 1}. ${esc(s.name)}</b><span>${info(s)}</span><div class="row"><button type="button" data-edit="${esc(s.id)}">고치기</button>${i ? `<button type="button" data-up="${esc(s.id)}">위로</button>` : ''}<button type="button" data-off="${esc(s.id)}">보관함으로</button></div></li>`).join('') || '<li><span>아직 고른 패턴이 없습니다.</span></li>'}</ul>
        <h3>새 패턴</h3><div class="who two"><label>우리 포메이션${sel('form', forms, made.form)}</label><label>상대 포메이션${sel('opp', forms, made.opp)}</label></div><button type="button" class="main wide" data-a="new">새 패턴 그리기</button>
        <h3>보관함 <small>${rest.length}</small></h3><ul class="scenes">${rest.map(s => `<li><b>${esc(s.name)}</b><span>${info(s)}</span><div class="row"><button type="button" data-on="${esc(s.id)}"${full ? ' disabled' : ''}>선수에게 보이기</button><button type="button" data-edit="${esc(s.id)}">고치기</button></div></li>`).join('') || '<li><span>비어 있습니다.</span></li>'}</ul>${full && rest.length ? `<p class="say">선수에게는 ${Tm.MAX}개까지 보입니다. 하나를 보관함으로 옮기면 다른 것을 넣을 수 있습니다.</p>` : ''}`;
    }
    $('tabPlan').addEventListener('change', e => { if (e.target.dataset.m) made[e.target.dataset.m] = e.target.value; });
    $('tabPlan').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset, P = team.pick;
      if (d.edit) return open(team.scenes.find(s => s.id === d.edit));
      if (d.a === 'new') { const L = Z.layout(made.form, made.opp, 'GK', -47, 0), m = L.us[Z.keys(made.form).indexOf('LCB')]; return open({ v: 2, id: uid(), name: '새 패턴', form: made.form, opp: made.opp, me: 'LCB', auto: false, steps: [L, Z.layout(made.form, made.opp, 'LCB', m[0], m[1])] }, true); }
      if (d.up) { const i = P.indexOf(d.up); P.splice(i, 1); P.splice(i - 1, 0, d.up); } else if (d.off) P.splice(P.indexOf(d.off), 1); else if (d.on && P.length < Tm.MAX) P.push(d.on); else return;
      h.save(); drawPlan(); drawPat();
    });

    /* ------------------------------------------------ 코치 · 팀 */
    function drawTeam() {
      const C = h.look(), K = team.kit, R = { red: '빨간색', white: '흰색', black: '검은색' };
      $('tabTeam').innerHTML = `<label class="field">팀 이름<input data-t="name" maxlength="16" value="${esc(team.name)}" placeholder="예: 한강 FC"></label>
        <h3>유니폼</h3><div class="kit"><svg viewBox="0 0 60 84" aria-hidden="true"><path d="M20 4L6 12l5 11 6-3v25h26V20l6 3 5-11L40 4c-3 4-17 4-20 0z" fill="${C.shirt}"/><path d="M17 47h26l2 17H33l-3-8-3 8H15z" fill="${C.shorts}"/><path d="M17 67h9v14h-9zM34 67h9v14h-9z" fill="${C.sock}"/><text x="30" y="36" text-anchor="middle" fill="${C.ink}">${h.me().no}</text></svg>
        <div>${[['shirt', '상의'], ['shorts', '하의'], ['sock', '양말']].map(([k, t]) => `<div class="sw" role="group" aria-label="${t} 색"><b>${t}</b>${Object.entries(Tm.COLORS).map(([c, [n, v]]) => `<button type="button" data-c="${k}.${c}" aria-pressed="${K[k] === c}" aria-label="${n}" title="${n}" style="--s:${v}"></button>`).join('')}</div>`).join('')}</div></div>
        <p class="say">상의·하의·양말이 같은 색이면 상의를 바꿀 때 함께 바뀝니다. 상대는 우리와 헷갈리지 않게 ${C.rivals.map(k => R[k]).join('·')} 가운데 무작위로 나옵니다.</p>
        <p class="say">팀 이름은 첫 화면과 경기장 광고판에 나옵니다. 선수에게도 적용하려면 [보내기]에서 팀 코드를 보내세요.</p>`;
    }
    $('tabTeam').addEventListener('input', e => { if (e.target.dataset.t === 'name') { team.name = e.target.value.slice(0, 16); h.save(); h.dress(); } });
    $('tabTeam').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; const [k, c] = b.dataset.c.split('.'), K = team.kit; if (k === 'shirt' && K.shorts === K.shirt && K.sock === K.shirt) K.shorts = K.sock = c; K[k] = c; h.save(); h.dress(); drawTeam(); $('tabTeam').querySelector(`[data-c="${k}.${c}"]`).focus({ preventScroll: true }); });

    /* ------------------------------------------------ 코치 · 선수단 */
    let who = null; const seen = () => team.players.find(p => p.id === who) || team.players[0];
    const result = p => list().map((s, i) => { const a = rec[p.id] && rec[p.id][Tm.stamp(s)], L = a ? Object.entries(a).filter(([, v]) => v[0] || v[2]).map(([k, v]) => `${pko(k)} ${v[2] ? `시험 ${v[1]}/${v[2]}` : `익히기 ${v[0]}번`}`) : []; return L.length ? `패턴 ${i + 1}: ${L.join(', ')}` : ''; }).filter(Boolean).join(' · ') || '연습 기록 없음';
    function drawRoster(note) {
      const p = seen();
      $('tabRoster').innerHTML = `<ul class="squad">${team.players.map(q => `<li><button type="button" data-p="${esc(q.id)}" aria-pressed="${q === p}"><b>${q.no}</b><span><strong>${esc(q.name)}</strong> ${pko(q.pos)}<em>${esc(result(q))}</em></span></button></li>`).join('')}</ul><div class="row"><button type="button" data-a="add">＋ 선수</button></div>${inbox('roster', '선수에게 받은 코드 넣기', '선수가 보낸 코드를 여기에 붙여 넣으세요')}${note ? `<p class="say note" role="status">${note}</p>` : ''}
        <h3>${esc(p.name)}</h3>${person(p)}${team.players.length > 1 ? '<button type="button" data-a="del">이 선수 지우기</button>' : ''}`;
    }
    wire($('tabRoster'), seen, drawRoster, p => { who = p.id; });
    $('tabRoster').addEventListener('click', e => { const b = e.target.closest('[data-a=in]'); if (b) { const t = take(b.parentNode, 'player'); if (t) drawRoster(esc(t)); } });

    /* ------------------------------------------------ 코치 · 보내기 */
    function drawShare() {
      const L = list(), n = team.players.filter(p => p.name !== '나').length;
      $('tabShare').innerHTML = `<h3>선수에게 보내기</h3><p class="say">${esc(team.name || '팀 이름 없음')} · 패턴 ${L.length}개 · 명단 ${n}명을 한 줄 코드로 만듭니다. 단체방에 붙여 넣고, 선수는 [선수 → 패턴]의 '팀 코드 넣기'에 붙여 넣으면 됩니다.</p><div class="code"><textarea rows="4" hidden readonly aria-label="팀 코드"></textarea><button type="button" class="main wide" data-a="team">팀 코드 만들기</button><p class="say" role="status"></p></div>
        <p class="say">패턴이나 유니폼을 바꾸면 코드를 다시 보내세요. 선수가 적은 패스 기술과 연습 기록은 코드를 받아도 지워지지 않습니다.</p>
        <h3>다른 코치에게 전부 보내기</h3><p class="say">보관함과 선수들의 패스 기술까지 담습니다. 휴대폰을 바꿀 때도 씁니다.</p><div class="code"><textarea rows="4" hidden readonly aria-label="전체 코드"></textarea><button type="button" data-a="all">전체 코드 만들기</button><p class="say" role="status"></p></div>${inbox('share', '받은 코드 넣기', '받은 코드를 여기에 붙여 넣으세요')}`;
    }
    $('tabShare').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a; if (a === 'in') { const box = b.parentNode, t = take(box); if (t) { const d = $('tabShare').querySelector('details'); d.open = true; d.querySelector('[role=status]').textContent = t; } } else if (a === 'team' && !list().length) b.parentNode.querySelector('[role=status]').textContent = '먼저 [패턴]에서 선수에게 보일 패턴을 골라 주세요.'; else if (a === 'team' || a === 'all') copy(b.parentNode, Tm.encode(team, a), `복사했습니다. ${a === 'team' ? `패턴 ${list().length}개` : `패턴 ${team.scenes.length}개와 선수 정보`}가 들어 있습니다. 단체방에 붙여 넣으세요.`); });

    const drawAll = () => { drawPat(); drawMe(); drawPlan(); drawTeam(); drawRoster(); drawShare(); };

    /* ------------------------------------------------ 패턴 그리기 */
    let E = null; const cv = $('plan'), x = cv.getContext('2d'), VIEW = { lo: -54, hi: 32 };
    function open(s, fresh) { E = { s: JSON.parse(JSON.stringify(s)), i: 0, sel: null, fresh: !!fresh, drag: null, at: null }; E.sel = { t: 'us', j: Z.keys(s.form).indexOf(s.me) }; h.show('edit'); tools(); draw(); }
    const cur = () => E.s.steps[E.i], lab = j => Z.label(E.s, Z.keys(E.s.form)[j]);
    function info() {                                                 // 이 그림으로 들어오는 패스
      if (!E.i) return '공을 가진 선수가 시작합니다. 1단계에서 공을 받을 선수를 정하세요.'; const L = Z.lane(E.s, E.i - 1), from = E.s.steps[E.i - 1].b; if (!L) return `${pko(from)}가 공을 몰고 이 자리까지 옵니다.`;
      const p = team.players.find(q => q.pos === from), odds = p ? ' · ' + esc(p.name) + ' 성공 가능성: ' + ROW.filter(r => !(r[1] === 'long' && L.D < 13)).map(([f, k, t]) => `${t} ${Math.round(S.chance(p, f, k, L.D) * 100)}%`).join(', ') : '';
      return `${pko(from)} → ${pko(cur().b)} ${Math.round(L.D)}m · 패스길에서 가장 가까운 상대 ${L.gap.toFixed(1)}m${L.gap < 2.5 ? ' (막힐 수 있습니다)' : ''}${odds}`;
    }
    function tools(say) {
      const q = cur(), us = E.sel && E.sel.t === 'us', k = us ? Z.keys(E.s.form)[E.sel.j] : null, n = E.s.steps.length;
      $('tools').innerHTML = `<label>패턴 이름<input data-e="name" maxlength="30" value="${esc(E.s.name)}"></label>
        <div class="seg">${E.s.steps.map((_, i) => `<button type="button" data-i="${i}" aria-pressed="${i === E.i}">${i || '시작'}</button>`).join('')}${n < Z.MAX ? '<button type="button" data-a="plus">＋</button>' : ''}</div>
        <p class="say" id="eInfo">${info()}</p>
        <div class="row pick"><b>${us ? pko(k) : '상대 선수'}</b>${us ? `<button type="button" data-a="ball"${q.b === k ? ' disabled' : ''}>공 주기</button>` : ''}</div>
        ${us ? `<label>${pko(k)}에게 한마디<input data-e="say" maxlength="60" value="${esc(q.says[k] || '')}" placeholder="${E.i ? esc('비우면: ' + Z.move(E.s, E.i, k)) : '예: 골키퍼가 잡으면 바로 벌린다'}"></label>` : ''}<label>모두에게 한마디<input data-e="all" maxlength="60" value="${esc(q.says['*'] || '')}" placeholder="따로 적지 않은 자리에 보입니다"></label>
        <div class="row"><button type="button" data-a="lay">나머지 자동 배치</button>${n > 2 ? '<button type="button" data-a="cut">이 단계 지우기</button>' : ''}<button type="button" data-a="flip">좌우 뒤집기</button></div>
        <label class="chk"><input type="checkbox" data-e="auto"${E.s.auto ? ' checked' : ''}>상대가 그린 자리 대신 스스로 압박</label>
        <div class="row end"><button type="button" class="main" data-a="try">${us ? pko(k) : pko(E.s.me)}로 해 보기</button><button type="button" data-a="save">저장</button><button type="button" data-a="close">닫기</button>${E.fresh ? '' : '<button type="button" data-a="drop">패턴 지우기</button>'}</div><p class="say" id="eSay" role="status">${say || ''}</p>`;
    }
    const M = () => { const w = cv.width, hh = cv.height, s = Math.min(w / 70, hh / (VIEW.hi - VIEW.lo)); return { s, X: z => w / 2 + z * s, Y: a => hh - (a - VIEW.lo) * s, iz: v => (v - w / 2) / s, ix: v => VIEW.lo + (hh - v) / s }; };
    function draw() {
      if (!E) return; const r = cv.getBoundingClientRect(), d = Math.min(2, root.devicePixelRatio || 1); if (!r.width) return; cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d);
      const { s, X, Y } = M(), q = cur(), K = Z.keys(E.s.form), p = E.i ? E.s.steps[E.i - 1] : null, R = Math.max(12 * d, 1.75 * s), C = h.look(), mj = E.sel && E.sel.t === 'us' ? E.sel.j : -1;
      x.fillStyle = '#3f7a31'; x.fillRect(0, 0, cv.width, cv.height); x.save(); x.beginPath(); x.rect(X(-35), 0, 70 * s, cv.height); x.clip();
      for (let i = 0; i < 18; i++) { x.fillStyle = i % 2 ? '#4f8f3d' : '#589945'; x.fillRect(X(-34), Y(-52.5 + (i + 1) * 105 / 18), 68 * s, 105 / 18 * s + 1); }
      x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = 1.4 * d; const rc = (a, b, c, e) => x.strokeRect(X(a), Y(b), (c - a) * s, (b - e) * s); rc(-34, 52.5, 34, -52.5); rc(-20.15, -36, 20.15, -52.5); rc(-9.15, -47, 9.15, -52.5); x.beginPath(); x.moveTo(X(-34), Y(0)); x.lineTo(X(34), Y(0)); x.moveTo(X(9.15), Y(0)); x.arc(X(0), Y(0), 9.15 * s, 0, 7); x.stroke();
      const line = (a, b, c, w, dash) => { x.strokeStyle = c; x.lineWidth = w * d; x.setLineDash(dash ? [5 * d, 5 * d] : []); x.beginPath(); x.moveTo(X(a[1]), Y(a[0])); x.lineTo(X(b[1]), Y(b[0])); x.stroke(); x.setLineDash([]); };
      if (p) { q.us.forEach((o, j) => { if (Math.hypot(o[0] - p.us[j][0], o[1] - p.us[j][1]) > 1) line(p.us[j], o, j === mj ? '#ffd9a8' : 'rgba(255,255,255,.45)', j === mj ? 3 : 1.6, true); }); }       // 앞 그림에서 움직여 온 길
      x.textAlign = 'center'; x.textBaseline = 'middle';
      const dot = (o, rr, fill, stroke, t, ink, on) => { x.fillStyle = fill; x.beginPath(); x.arc(X(o[1]), Y(o[0]), rr, 0, 7); x.fill(); x.lineWidth = (on ? 4 : 1.4) * d; x.strokeStyle = on ? '#ffe27a' : stroke; x.stroke(); if (t) { x.font = `800 ${rr * (t.length > 2 ? 0.78 : 0.95)}px Archivo,Arial`; x.fillStyle = ink; x.fillText(t, X(o[1]), Y(o[0]) + d * 0.5); } };
      const L = p && Z.lane(E.s, E.i - 1);                             // 이 그림으로 들어온 패스
      if (L) { const a = [L.a.x, L.a.z], b = [L.b.x, L.b.z], g = Math.atan2(X(b[1]) - X(a[1]), Y(a[0]) - Y(b[0])); line(a, b, L.gap < 2.5 ? '#ff9d8a' : '#fff', 3.5); x.save(); x.translate((X(a[1]) + X(b[1])) / 2, (Y(a[0]) + Y(b[0])) / 2); x.rotate(g); x.fillStyle = L.gap < 2.5 ? '#ff9d8a' : '#fff'; x.beginPath(); x.moveTo(0, -11 * d); x.lineTo(-8 * d, 5 * d); x.lineTo(8 * d, 5 * d); x.fill(); x.restore(); }
      q.op.forEach((o, j) => dot(o, R * 0.86, Tm.RIVALS[C.rivals[0]], 'rgba(255,255,255,.8)', '', '', E.sel && E.sel.t === 'op' && E.sel.j === j));
      q.us.forEach((o, j) => { if (j !== mj) dot(o, R, j ? C.shirt : C.gk, C.line, lab(j), j ? C.ink : C.gkInk); }); if (mj >= 0) dot(q.us[mj], R * 1.12, mj ? C.shirt : C.gk, '#fff', lab(mj), mj ? C.ink : C.gkInk, true);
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
    $('tools').addEventListener('input', e => { const k = e.target.dataset.e; if (k === 'name') E.s.name = e.target.value.slice(0, 30); else if (k === 'say' || k === 'all') { const w = k === 'all' ? '*' : Z.keys(E.s.form)[E.sel.j], v = e.target.value.slice(0, 60); if (v.trim()) cur().says[w] = v; else delete cur().says[w]; } else if (k === 'auto') E.s.auto = e.target.checked; });
    /* 새 패턴은 자리가 남아 있으면 선수에게 보일 것에 바로 넣고, 넷이 찼으면 보관함에 둔다 */
    const keep = () => { const c = Z.clean(E.s); if (!c) return null; const i = team.scenes.findIndex(q => q.id === c.id); if (i < 0) { team.scenes.push(c); if (team.pick.length < Tm.MAX) team.pick.push(c.id); } else team.scenes[i] = c; h.save(); E.fresh = false; return c; };
    const close = () => { E = null; drawAll(); h.show('menu'); };
    $('tools').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const q = cur(), K = Z.keys(E.s.form), k = E.sel && E.sel.t === 'us' ? K[E.sel.j] : null; let say = '';
      if (b.dataset.i) E.i = +b.dataset.i;
      else switch (b.dataset.a) {
        case 'plus': E.s.steps.splice(E.i + 1, 0, Object.assign(JSON.parse(JSON.stringify(q)), { says: {} })); E.i++; say = '앞 단계를 베꼈습니다. 공을 받을 선수를 눌러 [공 주기]를 하고 자리를 옮기세요.'; break;
        case 'cut': E.s.steps.splice(E.i, 1); E.i = Math.min(E.i, E.s.steps.length - 1); break;
        case 'ball': q.b = k; break;
        case 'lay': { const j = K.indexOf(q.b), m = k ? K.indexOf(k) : j, L = Z.layout(E.s.form, E.s.opp, q.b, q.us[j][0], q.us[j][1]), mine = q.us[m]; q.us = L.us; q.op = L.op; if (j !== m) q.us[m] = mine; say = '공 가진 선수와 고른 선수는 두고 나머지를 공의 자리에 맞춰 옮겼습니다.'; break; }
        case 'flip': E.s = Z.mirror(E.s); E.sel = { t: 'us', j: K.indexOf(E.s.me) }; break;
        case 'save': { const c = keep(); say = !c ? '저장하지 못했습니다.' : team.pick.includes(c.id) ? '저장했습니다. 선수에게 보이는 패턴입니다.' : `보관함에 저장했습니다. 선수에게는 ${Tm.MAX}개까지 보입니다.`; break; }
        case 'try': { const c = keep(); E = null; drawAll(); h.play(c, true, k || c.me, true); return; }
        case 'drop': if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '한 번 더 누르면 지웁니다'; return; } team.scenes.splice(team.scenes.findIndex(s => s.id === E.s.id), 1); team.pick = team.pick.filter(id => id !== E.s.id); h.save(); close(); return;
        case 'close': close(); return;
      }
      tools(say); draw();
    });
    new ResizeObserver(draw).observe(cv);
    drawAll();
    return { drawAll, drawPat, drawMe, drawRoster, open, get edit() { return E; }, get as() { return as; } };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
