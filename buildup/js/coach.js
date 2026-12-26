/* 빌드업 시뮬레이터 — 첫 화면의 선수 메뉴(패턴 · 내 정보)와 코치 메뉴(팀 · 선수단 · 패턴 · 보내기), 패턴 그리기
 * h: { cfg, team, rec, esc, names, me(), pick(player), form(f), save(), saveRec(), look(), dress(), play(scene, guide, as, trial), playCk(전술, 할 일), show(state), go(role, tab) } — main.js 가 넘겨준다 */
(function (root) {
  'use strict';
  const BU = root.BU, S = BU.Skill, Z = BU.Scene, T = BU.T, Tm = BU.Team, { clamp, dist } = BU, $ = id => document.getElementById(id);
  const ROW = [['R', 'short', '오른발 숏패스'], ['R', 'long', '오른발 롱패스'], ['L', 'short', '왼발 숏패스'], ['L', 'long', '왼발 롱패스']];
  const POS = [...new Set(Object.values(T.ATTACK).flatMap(L => L.map(s => s.k)))];
  const fore = k => !T.FORMS.some(f => T.REAR(f).some(s => s.k === k));
  const pko = k => ({ GK: '골키퍼', CML: '왼쪽 CM', CMR: '오른쪽 CM', STL: '왼쪽 ST', STR: '오른쪽 ST' }[k] || k);

  BU.Coach = function (h) {
    const { team, esc, rec } = h, uid = () => Math.random().toString(36).slice(2, 9), named = () => team.players.filter(p => p.name !== '나');
    const sure = (b, t) => { if (b.dataset.sure) return true; b.dataset.sure = 1; b.textContent = t; return false; };       // 지우기는 두 번 눌러야 한다

    /* ------------------------------------------------ 코드 주고받기 */
    const inbox = (t, hint) => `<details class="code"><summary>${t}</summary><textarea rows="3" aria-label="${t}" placeholder="${hint}"></textarea><button type="button" data-a="in">코드 넣기</button><p class="say" role="status"></p></details>`;
    /* 만든 코드를 보이고 복사한다. 휴대폰의 공유 창을 쓸 수 있으면 단체방으로 바로 보내는 단추도 낸다. 자동 복사가 막히면 직접 복사하게 둔다 */
    function copy(el, text, done) {
      const a = el.querySelector('textarea'), say = el.querySelector('[role=status]'), send = el.querySelector('[data-a=send]'); a.hidden = false; a.value = text; a.select(); const ok = () => { say.innerHTML = `<b>복사했습니다.</b> ${done}`; };
      const no = () => { try { if (document.execCommand('copy')) return ok(); } catch (x) { /* 아래 안내로 */ } say.textContent = '위 칸의 글자를 길게 눌러 모두 복사해 주세요.'; };
      if (send && navigator.share) { send.hidden = false; send.onclick = () => navigator.share({ text }).catch(e => { if (e && e.name !== 'AbortError') { send.hidden = true; say.textContent = '여기서는 공유 창을 열 수 없습니다. 복사한 코드를 단체방에 붙여 넣으세요.'; } }); }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, no); else no();
    }
    const codeBox = (a, t, main) => `<div class="code"><textarea rows="3" hidden readonly aria-label="${t}"></textarea><button type="button" class="${main ? 'main ' : ''}wide" data-a="${a}">${t} 만들기</button><button type="button" class="wide" data-a="send" hidden>단체방으로 보내기</button><p class="say" role="status"></p></div>`;
    /* from: 'coach' 면 코치에게 받은 것, 'player' 면 선수에게 받은 것만. 칸을 헷갈려 팀 설정이 통째로 바뀌는 일을 막는다 */
    function take(el, from) {
      const many = from === 'player' ? Tm.split(el.querySelector('textarea').value) : []; if (many.length > 1) {                       // 단체방에서 여러 사람의 말을 한꺼번에 복사했을 때
        const R = many.map(Tm.decode), ok = R.filter(r => r.kind === 'me'), bad = R.length - ok.length; if (!ok.length) { el.querySelector('[role=status]').textContent = '선수가 만든 코드가 없습니다. 선수의 [내 정보]에서 만든 코드를 받아 주세요.'; return null; }
        ok.forEach(r => Tm.apply(team, rec, r)); h.pick(h.me()); drawAll(); return `${ok.length}명의 정보와 연습 기록을 넣었습니다: ${ok.map(r => r.players[0].name).join(', ')}.${bad ? ` 읽지 못한 코드가 ${bad}개 있습니다. 다시 받아 주세요.` : ''}`;
      }
      const say = el.querySelector('[role=status]'), r = Tm.decode(el.querySelector('textarea').value), mine = r.kind === 'me'; if (r.err) { say.textContent = r.err; return null; }
      if (from === 'coach' && mine) { say.textContent = '이것은 선수가 만든 코드입니다. [감독/코치 → 보내기]에서 만든 팀 코드를 받아 주세요.'; return null; }
      if (from === 'player' && !mine && r.kind !== 'old') { say.textContent = '이것은 감독/코치가 만든 코드입니다. 선수의 [내 정보]에서 만든 코드를 받아 주세요.'; return null; }
      const was = h.me().pos, t = Tm.apply(team, rec, r), now = h.me(); if (now.pos !== was) as = h.cfg.as = now.pos; if (!mine && r.kind !== 'ck') { h.form(team.form); if (from !== 'coach' || named().length) h.cfg.ready = true; } h.pick(now); h.dress(); drawAll(); return t;
    }

    const corner = BU.CornerUI(Object.assign({}, h, { take, inbox, codeBox, copy, sure, named, uid, drawAll: () => drawAll(), be: p => { as = h.cfg.as = p.pos; h.cfg.pat = ''; h.pick(p); drawAll(); } }));       // 코너킥 메뉴 (cornerui.js)

    /* ------------------------------------------------ 패턴 그림: 공이 가는 순서와 내 길. 자리를 누르면 그 자리로 바뀐다 */
    function pitch(sc, k) {
      const C = h.look(), K = Z.keys(sc.form), n = sc.steps.length, q0 = sc.steps[0], hi = clamp(Math.max(...q0.us.map(p => p[0]), ...sc.steps.map((q, i) => Z.at(sc, i, k || q.b).x)) + 5, 0, 52), X = z => (z + 36).toFixed(1), Y = x => (hi - x).toFixed(1), H = (hi + 55).toFixed(1);
      const P = i => Z.at(sc, i, sc.steps[i].b), path = k ? sc.steps.map((_, i) => Z.at(sc, i, k)) : [], mine = i => sc.steps[i].b === k || sc.steps[i - 1].b === k;
      const pass = sc.steps.slice(1).map((q, j) => { const i = j + 1, a = P(i - 1), b = P(i), d = dist(a, b), c = mine(i) ? '#ffe27a' : '#fff'; if (d < 1) return ''; const ux = (b.z - a.z) / d, uy = -(b.x - a.x) / d, x1 = a.z + 36 + ux * 2.8, y1 = hi - a.x + uy * 2.8, x2 = b.z + 36 - ux * 3.2, y2 = hi - b.x - uy * 3.2, m = q.b === sc.steps[i - 1].b; return `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="${c}" stroke-width=".75"${m ? ' stroke-dasharray="1.2 1"' : ''}/><path d="M${(x2 + ux * 1.6).toFixed(1)} ${(y2 + uy * 1.6).toFixed(1)}l${(-ux * 2.4 - uy * 1.2).toFixed(1)} ${(-uy * 2.4 + ux * 1.2).toFixed(1)}l${(uy * 2.4).toFixed(1)} ${(-ux * 2.4).toFixed(1)}z" fill="${c}" stroke="none"/><circle cx="${((x1 + x2) / 2).toFixed(1)}" cy="${((y1 + y2) / 2).toFixed(1)}" r="1.9" fill="${c}" stroke="none"/><text class="n" x="${((x1 + x2) / 2).toFixed(1)}" y="${((y1 + y2) / 2 + 0.95).toFixed(1)}">${i}</text>`; }).join('');
      const dots = K.map((q, j) => { const p = q0.us[j], me = q === k, gk = q === 'GK', done = Tm.got(rec, h.me().id, sc, q), r = me ? 3.3 : 2.7; return `<g${k ? ` data-k="${q}" data-x="${X(p[1])}" data-y="${Y(p[0])}" role="button" tabindex="0" aria-pressed="${me}" aria-label="${pko(q)} 자리"` : ''}><circle cx="${X(p[1])}" cy="${Y(p[0])}" r="4.6" fill="transparent" stroke="none"/><circle cx="${X(p[1])}" cy="${Y(p[0])}" r="${r}" fill="${me ? C.me : gk ? C.gk : C.kit}" stroke="${me ? '#fff' : C.line}" stroke-width="${me ? 0.8 : 0.4}"/><text x="${X(p[1])}" y="${(hi - p[0] + 0.85).toFixed(1)}" fill="${me ? C.meInk : gk ? C.gkInk : C.ink}">${Z.label(sc, q)}</text>${done[1] ? `<circle cx="${(p[1] + 36 + r * 0.8).toFixed(1)}" cy="${(hi - p[0] - r * 0.8).toFixed(1)}" r="1.1" fill="#2fd06b" stroke="#fff" stroke-width=".3"/>` : ''}</g>`; }).join('');
      return `<svg viewBox="0 0 72 ${H}" role="group" aria-label="패턴 그림"><g fill="none" stroke="#fff" stroke-opacity=".5" stroke-width=".35"><path d="M2 0V${Y(-52.5)}H70V0M${X(-20.15)} ${Y(-52.5)}V${Y(-36)}H${X(20.15)}V${Y(-52.5)}M${X(-9.15)} ${Y(-52.5)}V${Y(-47)}H${X(9.15)}V${Y(-52.5)}M2 ${Y(0)}H70"/><circle cx="36" cy="${Y(0)}" r="9.15"/></g>
        ${q0.op.map(p => `<circle cx="${X(p[1])}" cy="${Y(p[0])}" r="1.5" fill="#101411" fill-opacity=".45"/>`).join('')}
        ${k ? `<path d="M${path.map(p => X(p.z) + ' ' + Y(p.x)).join('L')}" fill="none" stroke="${C.me}" stroke-width=".9" stroke-dasharray="1.6 1.2"/>` : ''}${path.slice(1).map((p, i) => dist(p, path[i]) > 1 ? `<circle cx="${X(p.z)}" cy="${Y(p.x)}" r="1.7" fill="none" stroke="#fff" stroke-width=".6"/>` : '').join('')}<g fill="none">${pass}</g>${dots}</svg>`;
    }

    /* ------------------------------------------------ 선수 · 패턴 */
    let as = h.cfg.as || h.me().pos;
    const list = () => Tm.patterns(team, h.me().pos), chosen = () => { const L = list(); return L.find(s => s.id === h.cfg.pat) || L[0]; }, passed = (s, k) => Tm.got(rec, h.me().id, s, k)[1] > 0;
    /* 처음 한 번: 어느 자리에서 뛰나. 자동으로 고를 패턴이 여기에 달려 있다 */
    function asker(note) {
      const C = h.look(), L = T.ATTACK[team.form], Y = s => (44 - s.m[0] * 0.92).toFixed(1), X = s => (s.m[1] * (s.g === 'CB' ? 1.3 : 1) + 36).toFixed(1);
      return `<div class="top">${note ? `<div class="say note" role="status">${note}</div>` : ''}</div>${note ? '' : inbox('감독/코치에게 코드를 받았다면 여기에', '받은 코드를 여기에 붙여 넣으세요').replace('class="code"', 'class="code first"')}<h3>어느 자리에서 뛰나요?</h3><p class="say">내 자리를 누르면, 그 자리에서 공을 많이 만지는 패턴 ${Tm.MAX}개를 골라 드립니다. 나중에 바꿀 수 있습니다.</p>
        <div class="pitch eleven"><svg viewBox="0 5 72 87" role="group" aria-label="자리 고르기"><g fill="none" stroke="#fff" stroke-opacity=".5" stroke-width=".35"><path d="M2 0V90H70V0M15.85 90V73.5H56.15V90M26.85 90V84.5H45.15V90M2 42H70"/><circle cx="36" cy="42" r="9.15"/></g>${L.map(s => `<g data-k="${s.k}" data-x="${X(s)}" data-y="${Y(s)}" role="button" tabindex="0" aria-label="${pko(s.k)} 자리"><circle cx="${X(s)}" cy="${Y(s)}" r="4.4" fill="${s.g === 'GK' ? C.gk : C.kit}" stroke="${C.line}" stroke-width=".5"/><text x="${X(s)}" y="${(+Y(s) + 1).toFixed(1)}" fill="${s.g === 'GK' ? C.gkInk : C.ink}" style="font-size:2.7px">${s.lab}</text></g>`).join('')}</svg></div>`;
    }
    const two = s => { const [a, b] = s.name.split(' · '); return Tm.own(s.id) && b ? `${esc(a)} <small>${esc(b)}</small>` : esc(s.name); };       // 기본 패턴의 '왼쪽·오른쪽'은 작게
    function drawPat(note) {
      if (!h.cfg.ready) { $('tabPat').innerHTML = asker(note); return; }
      const L = list(), sc = chosen(), k = Tm.near(sc.form, as), g = Tm.got(rec, h.me().id, sc, k), own = h.me().pos, mine = Tm.picked(team).length > 0, A = Z.about(sc.id);
      $('tabPat').innerHTML = `<div class="top">${note ? `<div class="say note" role="status">${note}</div>` : ''}</div><p class="say src"><b>약속된 순서를 외우는 연습입니다.</b> ${mine ? `감독/코치가 정한 패턴 ${L.length}개입니다.` : `${pko(Tm.near(team.form, own))} 자리에 맞춰 자동으로 고른 패턴입니다. 감독/코치가 정해 주면 그것으로 바뀝니다.`}</p>
        <div class="pats">${L.map((s, i) => `<button type="button" data-pat="${esc(s.id)}" aria-pressed="${s.id === sc.id}"><b>${passed(s, Tm.near(s.form, as)) ? '✓' : i + 1}</b><span>${two(s)}</span></button>`).join('')}</div>
        <div class="pitch">${pitch(sc, k)}</div>
        <p class="who1"><b>내 자리 ${pko(k)}</b><span>${as !== own && Tm.near(sc.form, own) !== k ? `<button type="button" data-a="own">앞으로도 ${pko(as)}로</button>` : `다른 자리도 눌러 보세요${pko(k) === pko(as) ? '' : ` (이 패턴에는 ${pko(as)} 자리가 없습니다)`}`}</span></p>
        <ol class="jobs">${Z.jobs(sc, k).map(j => `<li class="${j.role}"><b>${j.i}</b><div><strong>${j.head}</strong><span>${esc(j.text)}</span></div></li>`).join('')}</ol>
        ${A ? `<p class="say why"><b>이럴 때</b> ${A.when}.${A.why ? ` <b>${A.team} 방식</b> ${A.why}` : ''}</p>` : ''}
        <p class="say rec">${g[0] || g[2] ? `이 자리 기록: 익히기 ${g[0]}번, ${g[2] ? `시험 ${g[2]}번 가운데 ${g[1]}번 성공` : '시험은 아직'}${L.some(s => Z.keys(s.form).some(q => passed(s, q))) ? '. 초록 점은 시험에 성공한 자리입니다' : ''}` : '<b>익히기</b> 상대는 뺏지 않고, 동료는 기다려 줍니다. <b>시험</b> 표시가 없고 상대가 실제로 끊습니다.'}</p>
        <div class="gorow"><button type="button" class="main" data-a="learn">익히기</button><button type="button" data-a="test">시험</button></div>${inbox('감독/코치에게 받은 코드 넣기', '받은 코드를 여기에 붙여 넣으세요')}`;
    }
    /* 작은 그림에서는 자리들이 붙어 있어, 누른 점에서 가장 가까운 자리를 고른다 */
    function nearest(e) {
      const svg = e.target.closest('#tabPat svg'); if (!svg) return null; const own = e.target.closest('[data-k]'), m = svg.getScreenCTM(); if (!e.clientX || !m) return own && own.dataset.k;
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); let best = null, bd = 9; svg.querySelectorAll('[data-k]').forEach(q => { const d = Math.hypot(q.dataset.x - p.x, q.dataset.y - p.y); if (d < bd) { bd = d; best = q.dataset.k; } }); return best;
    }
    const iAm = k => { const p = h.me(); p.pos = k; as = h.cfg.as = k; h.cfg.ready = true; h.cfg.pat = ''; h.pick(p); };
    $('tabPat').addEventListener('click', e => {
      const spot = nearest(e); if (spot) { if (!h.cfg.ready) { iAm(spot); drawPat(); $('menu').scrollTop = 0; return; } as = h.cfg.as = spot; h.save(); drawPat(); const q = $('tabPat').querySelector(`[data-k="${spot}"]`); if (q) q.focus({ preventScroll: true }); return; }
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset, sc = chosen();
      if (d.pat) { h.cfg.pat = d.pat; h.save(); drawPat(); }
      else if (d.a === 'own') { iAm(as); drawPat(); }
      else if (d.a === 'learn' || d.a === 'test') h.play(sc, d.a === 'learn', Tm.near(sc.form, as));
      else if (d.a === 'in') { const t = take(b.parentNode, 'coach'); if (t) { drawPat(esc(t) + (h.me().name === '나' && named().length ? `<p><b>나는 누구인가요?</b></p><div class="row">${named().map(p => `<button type="button" data-me="${esc(p.id)}">${esc(p.name)}</button>`).join('')}<button type="button" data-a="none">명단에 없어요</button></div>` : '')); $('menu').scrollTop = 0; } }
      else if (d.a === 'none') { h.cfg.ready = false; h.save(); drawPat('팀 설정은 받아 두었습니다. 자리를 고르고, 이름은 [내 정보]에 적어 주세요.'); $('menu').scrollTop = 0; }
      else if (d.me) { const p = team.players.find(q => q.id === d.me); as = h.cfg.as = p.pos; h.cfg.pat = ''; h.pick(p); drawAll(); drawPat(`${esc(p.name)} 선수로 연습합니다. 자리는 ${pko(p.pos)}입니다.`); $('menu').scrollTop = 0; }
    });
    $('tabPat').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset && e.target.dataset.k) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); } });
    /* 시험에 성공한 다음에 할 것: 이 자리에서 아직 성공하지 못한 패턴 */
    const following = sc => { const L = list(), i = L.findIndex(s => s.id === sc.id); return i < 0 ? null : L.slice(i + 1).concat(L.slice(0, i)).find(s => !passed(s, Tm.near(s.form, as))) || null; };

    /* ------------------------------------------------ 한 선수의 정보와 패스 기술 (선수의 '내 정보', 코치의 '선수단') */
    /* 거리마다 왼발은 왼쪽, 오른발은 오른쪽에. 칸 하나가 '열 번 중 몇 번'이고, 채워진 만큼이 확률이다 */
    const ko = { short: '숏패스', long: '롱패스' }, cell = (p, f, k, i) => { const v = p[f][k][i], n = `${f === 'L' ? '왼발' : '오른발'} ${ko[k]} ${S.DIST[k][i]}m`; return `<span class="lv ${f}" style="--v:${v}%"><button type="button" data-s="${f}.${k}.${i}.-1" aria-label="${n} 낮추기">−</button><output data-k="${f}.${k}.${i}" aria-label="${n}">${v}%</output><button type="button" data-s="${f}.${k}.${i}.1" aria-label="${n} 높이기">＋</button></span>`; };
    const grid = (p, k) => `<h4>${ko[k]} <small>${k === 'long' ? '좌우 2.5m' : '좌우 1m'} 안이면 성공</small></h4><div class="lvs"><b class="L">왼발</b><i></i><b class="R">오른발</b>${S.DIST[k].map((d, i) => cell(p, 'L', k, i) + `<i>${d}m</i>` + cell(p, 'R', k, i)).join('')}</div>`;
    const ident = p => `<div class="who"><label>이름<input data-w="name" maxlength="12" value="${p.name === '나' ? '' : esc(p.name)}" placeholder="이름"></label><label>등번호<input data-w="no" type="number" inputmode="numeric" value="${p.no}"></label><label>포지션<select data-w="pos">${POS.map(k => `<option value="${k}"${k === p.pos ? ' selected' : ''}>${pko(k)}</option>`).join('')}</select></label></div>`;
    const tech = p => `<p class="say">압박 없이 편한 자세로 열 번 차면 몇 번 제대로 가는지, 거리마다 적습니다. 훈련장에서 콘을 세우고 열 번씩 차 본 결과를 그대로 적으면 됩니다.</p>${p.old ? '<p class="say note">전에 적은 값을 거리별 확률로 옮겨 두었습니다. 맞는지 한 번 봐 주세요. <button type="button" data-a="seen">확인했습니다</button></p>' : ''}
        ${p.bare ? '<p class="say note">아직 기본값입니다. 직접 차 본 결과로 고쳐 주세요.</p>' : ''}${grid(p, 'short')}${grid(p, 'long')}
        <p class="say">먼 거리가 가까운 거리보다 쉬울 수는 없어서, 한 칸을 바꾸면 나머지도 맞춰집니다. 몸의 각도가 나쁘거나 압박이 붙거나 논스톱이면 게임이 여기서 더 낮춥니다.</p>
        <p class="say">참고: 이 게임에서 공을 잡았을 때 ${Object.entries(S.REF).map(([n, d]) => `${n}은 ${d}m`).join(', ')}쯤 떨어져 있습니다.</p>`;
    /* el 안의 입력을 who() 선수에게 잇는다 */
    function wire(el, who, draw) {
      const own = p => { h.save(); if (p === h.me()) h.pick(p); };
      el.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return; const d = b.dataset, p = who();
        if (d.s && p) { const [f, k, i, n] = d.s.split('.'); p[f][k] = S.put(p[f][k], +i, clamp(p[f][k][i] + n * 10, 0, 100)); delete p.bare; h.save(); p[f][k].forEach((v, j) => { const o = el.querySelector(`[data-k="${f}.${k}.${j}"]`); o.textContent = v + '%'; o.parentNode.style.setProperty('--v', v + '%'); }); }
        else if (d.a === 'seen') { delete p.old; h.save(); draw(); }
      });
      el.addEventListener('input', e => {
        const t = e.target, p = who(); if (!p) return;
        if (t.dataset.w === 'name') { p.name = t.value.trim().slice(0, 12) || (p === h.me() ? '나' : '선수'); h.save(); const b = el.querySelector(`[data-p="${CSS.escape(p.id)}"] .nm`); if (b) b.textContent = p.name; }
        else if (t.dataset.w === 'no') { p.no = clamp(Math.round(+t.value) || 4, 1, 99); own(p); const b = el.querySelector(`[data-p="${CSS.escape(p.id)}"] .no`); if (b) b.textContent = p.no; }
        else if (t.dataset.w === 'pos') { p.pos = t.value; if (p === h.me()) { as = h.cfg.as = p.pos; h.cfg.pat = ''; h.cfg.ready = true; } own(p); draw(); }
      });
    }
    function drawMe() {
      const p = h.me(), more = team.players.length > 1;
      $('tabMe').innerHTML = `${more ? `<p class="say">명단에서 내 이름을 고르세요.</p><div class="seg wrap">${team.players.map(q => `<button type="button" data-p="${esc(q.id)}" aria-pressed="${q === p}"><span class="nm">${esc(q.name)}</span></button>`).join('')}</div>` : ''}${ident(p)}${fore(p.pos) || p.pos === 'GK' ? '<p class="say">이 자리는 [빌드업 → 패턴 연습]에서 연습합니다. 자유 연습은 센터백 자리에서 시작합니다.</p>' : ''}
        <h3>감독/코치에게 보내기</h3><p class="say">연습 기록(빌드업·코너킥)과 아래의 패스 기술을 한 줄 코드로 만듭니다.</p>${codeBox('mine', '내 코드')}
        <h3>패스 기술</h3>${tech(p)}`;
    }
    wire($('tabMe'), h.me, drawMe);
    $('tabMe').addEventListener('click', e => {
      const b = e.target.closest('[data-a=mine],[data-p]'); if (!b) return; if (b.dataset.p) { const p = team.players.find(q => q.id === b.dataset.p); as = h.cfg.as = p.pos; h.cfg.pat = ''; h.cfg.ready = true; h.pick(p); drawMe(); return; }
      if (h.me().name === '나') { b.parentNode.querySelector('[role=status]').textContent = '먼저 맨 위에 이름을 적어 주세요. 감독/코치가 누구인지 알 수 있어야 합니다.'; return; } copy(b.parentNode, Tm.encode(team, 'me', rec), `${esc(h.me().name)} 선수의 정보와 기록이 들어 있습니다.`);
    });

    /* ------------------------------------------------ 코치 1 · 팀 */
    function drawTeam() {
      const C = h.look(), R = { red: '빨간색', white: '흰색', black: '검은색' };
      $('tabTeam').innerHTML = `<label class="field">팀 이름<input data-t="name" maxlength="16" value="${esc(team.name)}" placeholder="예: 한강 FC"></label>
        <h3>우리 포메이션</h3><div class="seg">${T.FORMS.map(f => `<button type="button" data-f="${f}" aria-pressed="${f === team.form}">${h.names[f]}</button>`).join('')}</div>
        <h3>유니폼</h3><div class="kit"><svg viewBox="0 0 60 84" aria-hidden="true"><g fill="${C.kit}"><path d="M20 4L6 12l5 11 6-3v25h26V20l6 3 5-11L40 4c-3 4-17 4-20 0z"/><path d="M17 47h26l2 17H33l-3-8-3 8H15z"/><path d="M17 67h9v14h-9zM34 67h9v14h-9z"/></g><text x="30" y="36" text-anchor="middle" fill="${C.ink}">${h.me().no}</text></svg>
        <div class="sw" role="group" aria-label="유니폼 색">${Object.entries(Tm.COLORS).map(([c, [n, v]]) => `<button type="button" data-c="${c}" aria-pressed="${team.color === c}" aria-label="${n}" title="${n}" style="--s:${v}"></button>`).join('')}</div></div>
        <p class="say">상의·하의·양말이 모두 ${Tm.COLORS[team.color][0]}입니다. 상대는 헷갈리지 않게 ${C.rivals.map(k => R[k]).join('·')} 가운데 무작위로 나옵니다.</p>
        <p class="say">팀 이름은 첫 화면과 경기장 광고판에 나옵니다.</p><button type="button" class="wide" data-go="roster">다음: 선수단</button>`;
    }
    $('tabTeam').addEventListener('input', e => { if (e.target.dataset.t === 'name') { team.name = e.target.value.slice(0, 16); h.save(); h.dress(); } });
    $('tabTeam').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const { c, f, go } = b.dataset; if (go) return h.go('coach', go); if (f) { team.form = f; h.form(f); } else if (c) team.color = c; else return; h.save(); h.dress(); drawTeam(); $('tabTeam').querySelector(f ? `[data-f="${f}"]` : `[data-c="${c}"]`).focus({ preventScroll: true }); });

    /* ------------------------------------------------ 코치 2 · 선수단. 누른 선수의 칸이 그 자리에서 펼쳐진다 */
    let who = null; const seen = () => team.players.find(p => p.id === who) || null;
    const result = p => { const all = Tm.patterns(team, p.pos); return all.map(s => { const a = rec[p.id] && rec[p.id][Tm.stamp(s)], M = a ? Object.entries(a).filter(([, v]) => v[0] || v[2]).map(([k, v]) => `${k === Tm.near(s.form, p.pos) ? '' : pko(k) + ' '}${v[2] ? `시험 ${v[1]}/${v[2]}` : `익히기 ${v[0]}번`}`) : []; return M.length ? `${s.name}: ${M.join(', ')}` : ''; }).filter(Boolean).concat(corner.result(p) || []); };
    /* 누가 기록을 보냈고 누가 아직인지 한 줄로 */
    const heard = () => { const P = named().filter(p => p !== h.me()), L = P.filter(p => result(p).length), no = P.filter(p => !L.includes(p)); return L.length ? `<p class="say">연습 기록이 온 선수 ${L.length} / ${P.length}명${no.length ? ` · 아직: ${no.map(p => esc(p.name)).join(', ')}` : ''}</p>` : ''; };
    function drawRoster(note) {
      const P = team.players, twin = p => p.name !== '나' && P.some(q => q !== p && q.name !== '나' && q.no === p.no);
      $('tabRoster').innerHTML = `${note ? `<p class="say note" role="status">${note}</p>` : ''}${named().length ? '' : '<p class="say">선수를 넣어 두면 팀 코드에 명단이 함께 가고, 선수는 자기 이름만 고르면 됩니다.</p>'}
        <details class="code"${named().length ? '' : ' open'}><summary>여러 명 한꺼번에 넣기</summary><textarea rows="5" data-bulk aria-label="명단" placeholder="한 줄에 한 명씩&#10;민수 23 LB&#10;준호 1 골키퍼&#10;영호 5 센터백"></textarea><button type="button" class="main" data-a="bulk">명단에 넣기</button><p class="say">이름만 적어도 됩니다. 번호와 자리는 비어 있는 것으로 채웁니다.</p></details>
        ${inbox('선수에게 받은 코드 넣기', '선수가 보낸 코드를 붙여 넣으세요. 여러 명 것을 한꺼번에 넣어도 됩니다')}${heard()}
        <ul class="squad">${P.map(q => `<li><button type="button" data-p="${esc(q.id)}" aria-expanded="${q.id === who}"><b class="no">${q.no}</b><span><strong class="nm">${esc(q.name)}</strong> ${pko(q.pos)}${q === h.me() ? ' <i>이 폰</i>' : ''}<em>${twin(q) ? '등번호가 겹칩니다 · ' : ''}${result(q).map(esc).join('<br>') || '연습 기록 없음'}</em></span></button>${q.id === who ? `<div class="one">${ident(q)}<details><summary>패스 기술</summary>${tech(q)}</details>${P.length > 1 ? '<button type="button" data-a="del">이 선수 지우기</button>' : ''}</div>` : ''}</li>`).join('')}</ul><div class="row"><button type="button" data-a="add">＋ 한 명 더하기</button><button type="button" data-go="plan">다음: 빌드업</button></div>`;
    }
    wire($('tabRoster'), seen, drawRoster);
    $('tabRoster').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      if (d.go) return h.go('coach', d.go);
      if (d.p) { who = who === d.p ? null : d.p; drawRoster(); }
      else if (d.a === 'add') { const v = Tm.vacant(team), q = Object.assign(S.clean({ id: uid(), name: '선수 ' + (named().length + 1), no: v.no, pos: v.pos }), { bare: 1 }); team.players.push(q); who = q.id; h.save(); drawRoster(); const i = $('tabRoster').querySelector('[data-w=name]'); i.focus(); i.select(); i.scrollIntoView({ block: 'center' }); }
      else if (d.a === 'bulk') { const r = Tm.enroll(team, $('tabRoster').querySelector('[data-bulk]').value, uid); if (!r.add && !r.fix) return; h.pick(h.me()); drawRoster(`${r.add}명을 넣었습니다.${r.fix ? ` 이미 있던 ${r.fix}명은 번호와 자리를 고쳤습니다.` : ''}${r.bad.length ? ` 읽지 못한 줄: ${esc(r.bad.join(' / '))}` : ''} 이름을 누르면 고칠 수 있습니다.`); $('menu').scrollTop = 0; }
      else if (d.a === 'del' && sure(b, '한 번 더 누르면 지웁니다')) { const p = seen(), mine = p === h.me(); team.players.splice(team.players.indexOf(p), 1); who = null; if (mine) h.pick(team.players[0]); h.save(); drawRoster(); }
      else if (d.a === 'in') { const t = take(b.parentNode, 'player'); if (t) { drawRoster(esc(t)); $('menu').scrollTop = 0; } }
    });

    /* ------------------------------------------------ 코치 3 · 패턴 */
    let look1 = '';                                                   // 목록에서 펼쳐 본 패턴
    function drawPlan() {
      const L = Tm.picked(team), full = L.length >= Tm.MAX, mine = team.scenes.filter(s => !team.pick.includes(s.id)), B = Z.library(team.form), info = s => { const c = s.steps.map(q => Z.label(s, q.b)).join(' → '); return h.names[s.form] + (c.startsWith(s.name) ? '' : ' · ' + c); };
      $('tabPlan').innerHTML = `<h3>선수에게 보일 패턴 <small>${L.length ? `${L.length} / ${Tm.MAX}` : '자동'}</small></h3>${L.length ? `<ul class="scenes">${L.map((s, i) => `<li><b>${i + 1}. ${esc(s.name)}</b><span>${info(s)}</span><div class="row"><button type="button" data-edit="${esc(s.id)}">고치기</button>${i ? `<button type="button" data-up="${esc(s.id)}">위로</button>` : ''}<button type="button" data-off="${esc(s.id)}">빼기</button></div></li>`).join('')}</ul><p class="say">모두 빼면 자동으로 돌아갑니다.</p>`
        : `<p class="say note">정하지 않아도 됩니다. 선수마다 자기 자리에서 공을 많이 만지는 기본 패턴 ${Tm.MAX}개가 자동으로 나갑니다. 아래 목록에서 고르거나 새로 그리면 그것만 보입니다.</p>`}
        <h3>패턴 목록</h3><p class="say">공을 어느 쪽으로 빼낼지 [왼쪽]이나 [오른쪽]을 누르면 선수에게 보입니다. 이름을 누르면 그림과 설명이 나오고, 직접 해 볼 수도 있습니다.</p><ul class="basic lib">${B.filter(s => !s.id.endsWith('m')).map(s => { const m = B.find(q => q.id === s.id + 'm'), A = Z.about(s.id), F = Z.facts(s), on = look1 === s.id, one = q => { const on = team.pick.includes(q.id), w = q.name.split(' · ')[1]; return `<button type="button" data-tog="${q.id}" aria-label="${esc(q.name)} 보이기" aria-pressed="${on}"${full && !on ? ' disabled' : ''}>${w}</button>`; }, L2 = [s, m].sort((a, b) => (a.name < b.name ? 1 : -1)); return `<li${on ? ' class="on"' : ''}><button type="button" class="nm" data-see="${s.id}" aria-expanded="${on}"><b>${esc(s.name.split(' · ')[0])}</b><small>${A.level} · ${A.when}</small></button>${one(L2[0])}${one(L2[1])}${on ? `<div class="more"><div class="pitch">${pitch(s, '')}</div><p class="chain">${s.steps.map(q => Z.label(s, q.b)).join(' → ')}</p><p class="say">${A.why || A.line + '입니다.'} 패스 ${F.n}번, 가장 긴 패스는 ${F.far}m입니다.</p><div class="row"><button type="button" data-try="${s.id}">직접 해 보기</button><button type="button" data-copy="${s.id}">이것을 바탕으로 새 패턴 만들기</button></div></div>` : ''}</li>`; }).join('')}</ul>${full ? `<p class="say">선수에게는 ${Tm.MAX}개까지 보입니다. 하나를 빼면 다른 것을 넣을 수 있습니다.</p>` : ''}
        <h3>목록에 없다면</h3><button type="button" class="wide" data-a="new">새 패턴 만들기</button>
        ${mine.length ? `<h3>내가 그린 패턴 <small>선수에게 보이지 않는 것</small></h3><ul class="scenes">${mine.map(s => `<li><b>${esc(s.name)}</b><span>${info(s)}</span><div class="row"><button type="button" data-tog="${esc(s.id)}"${full ? ' disabled' : ''}>선수에게 보이기</button><button type="button" data-edit="${esc(s.id)}">고치기</button></div></li>`).join('')}</ul>` : ''}<button type="button" class="wide" data-go="ckplan">다음: 코너킥</button>`;
    }
    $('tabPlan').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset, P = team.pick; if (d.go) return h.go('coach', d.go);
      if (d.edit) { const s = team.scenes.find(q => q.id === d.edit); return s ? open(s) : open(Object.assign(Tm.built(team.form, d.edit), { id: uid() }), { from: d.edit }); }       // 기본 패턴은 베낀 것을 고친다
      if (d.see) { look1 = look1 === d.see ? '' : d.see; const at = b.getBoundingClientRect().top; drawPlan(); const q = $('tabPlan').querySelector(`[data-see="${d.see}"]`); $('menu').scrollTop += q.getBoundingClientRect().top - at; q.focus({ preventScroll: true }); return; }
      if (d.copy) { const s = Tm.built(team.form, d.copy); return open(Object.assign(s, { id: uid(), name: s.name.split(' · ')[0] + ' 변형' }), { copy: true }); }       // 기본 패턴은 그대로 두고 하나 더 만든다
      if (d.try) { const s = Tm.built(team.form, d.try), k = s.steps[1].b; return h.play(s, true, k === 'GK' ? s.steps[0].b : k, 'see'); }       // 받아서 내주는 첫 번째 사람으로 해 보고, 끝나면 이 목록으로 돌아온다
      if (d.a === 'new') return open({ v: 2, id: uid(), name: '', form: team.form, opp: '442', me: 'LCB', auto: false, steps: [Z.layout(team.form, '442', 'GK', -47, 0)] }, { fresh: true });
      const put = d.tog && !P.includes(d.tog) ? P.length < Tm.MAX && P.push(d.tog) : 0; if (d.up) { const i = P.indexOf(d.up); P.splice(i, 1); P.splice(i - 1, 0, d.up); } else if (d.off || (d.tog && !put)) { const i = P.indexOf(d.off || d.tog); if (i >= 0) P.splice(i, 1); } else if (!put) return;
      const top = $('menu').scrollTop, H = $('tabPlan').offsetHeight; h.save(); drawPlan(); $('menu').scrollTop = d.tog ? top + $('tabPlan').offsetHeight - H : top;       // 위 목록이 늘거나 줄어도 누르던 단추가 손가락 밑에 남게
    });

    /* ------------------------------------------------ 코치 4 · 보내기 */
    const mark = () => { const s = Tm.encode(team, 'team'); let v = 5381; for (let i = 0; i < s.length; i++) v = (v * 33 ^ s.charCodeAt(i)) >>> 0; return v; };       // 보낸 뒤 바뀐 것이 있는지 알아보는 지문
    function drawShare() {
      const n = team.pick.length, m = named().length, L = [`<b>${esc(team.name || '팀 이름 없음')}</b>`, `유니폼 ${Tm.COLORS[team.color][0]}`, h.names[team.form], n ? `빌드업 ${n}개` : '빌드업 자동', team.ck.on.length ? `코너킥 ${team.ck.on.length}개` : '코너킥 자동', m ? `명단 ${m}명` : '명단 없음'];
      $('tabShare').innerHTML = `<h3>선수에게 보내기</h3><p class="say pack">${L.join(' · ')}</p>${h.cfg.sent && h.cfg.sent !== mark() ? '<p class="say note">마지막으로 코드를 만든 뒤에 팀 설정이 바뀌었습니다. 새 코드를 만들어 다시 보내 주세요.</p>' : ''}${codeBox('team', '팀 코드', true)}
        <ol class="how"><li>위 코드를 단체방에 붙여 넣습니다.</li><li>선수는 첫 화면의 <b>코드를 받았다면 여기에</b> 칸에 붙여 넣고, 자기 이름을 누릅니다. 전에 받은 적이 있으면 [빌드업] 맨 아래에 있습니다.</li><li>선수가 연습한 뒤 [내 정보]에서 만든 코드를 보내 오면, [선수단]에 붙여 넣습니다.</li></ol><p class="say">선수가 적은 패스 기술과 연습 기록은 코드를 받아도 지워지지 않습니다.</p>
        <h3>다른 감독/코치에게 전부 보내기</h3><p class="say">내가 그린 패턴과 선수들의 패스 기술까지 담습니다. 휴대폰을 바꿀 때도 씁니다.</p>${codeBox('all', '전체 코드')}${inbox('받은 전체 코드 넣기', '받은 코드를 여기에 붙여 넣으세요')}`;
    }
    $('tabShare').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a; if (a === 'in') { const t = take(b.parentNode); if (t) { const d = $('tabShare').querySelector('details'); d.open = true; d.querySelector('[role=status]').textContent = t; } } else if (a === 'team' || a === 'all') { if (a === 'team') { h.cfg.sent = mark(); h.save(); const w = $('tabShare').querySelector('.note'); if (w) w.remove(); } copy(b.parentNode, Tm.encode(team, a), '단체방에 붙여 넣으세요.'); } });

    const drawAll = () => { drawPat(); corner.draw(); drawMe(); drawTeam(); drawRoster(); drawPlan(); corner.plan(); drawShare(); };

    /* ------------------------------------------------ 패턴 그리기 */
    /* 두 가지 일을 나눈다. 패스 잇기(link): 받을 선수를 차례로 누르면 단계가 생기고 나머지는 저절로 선다. 자리 고치기(move): 단계마다 끌어 옮기고 한마디를 적는다 */
    let E = null; const cv = $('plan'), x = cv.getContext('2d'), VIEW = { lo: -54, hi: 32 };
    function open(s, o) { o = o || {}; const c = JSON.parse(JSON.stringify(s)); E = { s: c, i: 0, sel: { t: 'us', j: Z.keys(s.form).indexOf(o.fresh ? c.steps[0].b : s.me) }, fresh: !!(o.fresh || o.from || o.copy), from: o.from || '', mode: o.fresh ? 'link' : 'move', first: false, drag: null, was: JSON.stringify(c) }; h.show('edit'); tools(); $('tools').scrollTop = 0; draw(); }
    const chain = () => E.s.steps.map(q => Z.label(E.s, q.b)).join(' → ');
    const cur = () => E.s.steps[E.i], lab = j => Z.label(E.s, Z.keys(E.s.form)[j]);
    function info() {                                                 // 이 그림으로 들어오는 패스
      if (!E.i) return '공을 가진 선수가 시작합니다. 1단계에서 공을 받을 선수를 정하세요.'; const L = Z.lane(E.s, E.i - 1), from = E.s.steps[E.i - 1].b; if (!L) return `${pko(from)}가 공을 몰고 이 자리까지 옵니다.`;
      const p = team.players.find(q => q.pos === from), odds = p ? ' · ' + esc(p.name) + ' 성공 가능성: ' + ROW.filter(r => !(r[1] === 'long' && L.D < 13)).map(([f, k, t]) => `${t} ${Math.round(S.chance(p, f, k, L.D) * 100)}%`).join(', ') : '';
      return `${pko(from)} → ${pko(cur().b)} ${Math.round(L.D)}m · 패스길에서 가장 가까운 상대 ${L.gap.toFixed(1)}m${L.gap < 2.5 ? ' (막힐 수 있습니다)' : ''}${odds}`;
    }
    function tools(say) {
      const q = cur(), us = E.sel && E.sel.t === 'us', k = us ? Z.keys(E.s.form)[E.sel.j] : null, n = E.s.steps.length, link = E.mode === 'link', open = $('tools').querySelector('details[open]');
      $('tools').innerHTML = `<div class="seg"><button type="button" data-mode="link" aria-pressed="${link}">패스 잇기</button><button type="button" data-mode="move" aria-pressed="${!link}"${n < 2 ? ' disabled' : ''}>자리 고치기</button></div>
        ${link ? `<p class="ask">${E.first ? '공을 갖고 시작할 선수를 누르세요.' : n >= Z.MAX ? `${Z.MAX - 1}단계까지 이을 수 있습니다.` : n < 2 ? `${pko(q.b)}부터 시작합니다. 첫 패스를 받을 선수를 누르세요.` : '다음에 받을 선수를 누르세요. 다 이었으면 저장합니다.'}</p>
        <p class="chain">${chain()}</p><p class="say" id="eInfo">${n > 1 ? info() : '누를 때마다 나머지 선수와 상대가 알맞은 자리로 옮겨 섭니다. 공 가진 선수를 다시 누르면 몰고 나갑니다.'}</p>
        <div class="row">${n > 1 ? '<button type="button" data-a="undo">방금 것 지우기</button>' : `<button type="button" data-a="first" aria-pressed="${E.first}">다른 선수로 시작</button>`}</div>`
        : `<div class="seg">${E.s.steps.map((_, i) => `<button type="button" data-i="${i}" aria-pressed="${i === E.i}">${i || '시작'}</button>`).join('')}</div>
        <p class="ask">선수나 상대를 끌어 옮기세요.</p><p class="say" id="eInfo">${info()}</p>
        <div class="row pick"><b>${us ? pko(k) : '상대 선수'}</b>${us && q.b !== k ? `<button type="button" data-a="ball">${pko(k)}에게 공 주기</button>` : us ? '<span>공을 가진 선수</span>' : ''}</div>
        ${us ? `<label>${pko(k)}에게 한마디<input data-e="say" maxlength="60" value="${esc(q.says[k] || '')}" placeholder="${E.i ? esc('비우면: ' + Z.move(E.s, E.i, k)) : '예: 골키퍼가 잡으면 바로 벌린다'}"></label>` : ''}<label>모두에게 한마디<input data-e="all" maxlength="60" value="${esc(q.says['*'] || '')}" placeholder="따로 적지 않은 자리에 보입니다"></label>`}
        <label>패턴 이름<input data-e="name" maxlength="30" value="${esc(E.s.name)}" placeholder="예: 맨시티 반대로 돌리기"></label>${E.s.name.trim() ? '' : '<p class="say">참고한 팀 이름을 넣으면 기억하기 쉽습니다. 비우면 공이 가는 순서가 이름이 됩니다.</p>'}
        <details${open ? ' open' : ''}><summary>더 고치기</summary><label>상대 포메이션<select data-e="opp">${T.FORMS.map(f => `<option value="${f}"${f === E.s.opp ? ' selected' : ''}>${h.names[f]}</option>`).join('')}</select></label>
        <div class="row"><button type="button" data-a="flip">좌우 뒤집기</button>${link ? '' : `<button type="button" data-a="lay">나머지 자동 배치</button>${n > 2 ? '<button type="button" data-a="cut">이 단계 지우기</button>' : ''}`}</div>
        <label class="chk"><input type="checkbox" data-e="auto"${E.s.auto ? ' checked' : ''}>시험에서 상대가 그린 자리 대신 스스로 압박</label>${E.fresh ? '' : '<button type="button" data-a="drop">패턴 지우기</button>'}</details>
        <div class="row end"><button type="button" class="main" data-a="save"${n < 2 ? ' disabled' : ''}>저장하고 닫기</button><button type="button" data-a="try"${n < 2 ? ' disabled' : ''}>${pko(k && !link ? k : Z.busy(E.s))}로 해 보기</button><button type="button" data-a="close">${dirty() ? '저장 안 함' : '닫기'}</button></div><p class="say" id="eSay" role="status">${say || ''}</p>`;
    }
    const dirty = () => JSON.stringify(E.s) !== E.was;
    const M = () => { const w = cv.width, hh = cv.height, s = Math.min(w / 70, hh / (VIEW.hi - VIEW.lo)); return { s, X: z => w / 2 + z * s, Y: a => hh - (a - VIEW.lo) * s, iz: v => (v - w / 2) / s, ix: v => VIEW.lo + (hh - v) / s }; };
    function draw() {
      if (!E) return; const r = cv.getBoundingClientRect(), d = Math.min(2, root.devicePixelRatio || 1); if (!r.width) return; cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d);
      const { s, X, Y } = M(), q = cur(), K = Z.keys(E.s.form), p = E.i ? E.s.steps[E.i - 1] : null, R = Math.max(12 * d, 1.75 * s), C = h.look(), link = E.mode === 'link', mj = !link && E.sel && E.sel.t === 'us' ? E.sel.j : -1;
      x.fillStyle = '#3f7a31'; x.fillRect(0, 0, cv.width, cv.height); x.save(); x.beginPath(); x.rect(X(-35), 0, 70 * s, cv.height); x.clip();
      for (let i = 0; i < 18; i++) { x.fillStyle = i % 2 ? '#4f8f3d' : '#589945'; x.fillRect(X(-34), Y(-52.5 + (i + 1) * 105 / 18), 68 * s, 105 / 18 * s + 1); }
      x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = 1.4 * d; const rc = (a, b, c, e) => x.strokeRect(X(a), Y(b), (c - a) * s, (b - e) * s); rc(-34, 52.5, 34, -52.5); rc(-20.15, -36, 20.15, -52.5); rc(-9.15, -47, 9.15, -52.5); x.beginPath(); x.moveTo(X(-34), Y(0)); x.lineTo(X(34), Y(0)); x.moveTo(X(9.15), Y(0)); x.arc(X(0), Y(0), 9.15 * s, 0, 7); x.stroke();
      const line = (a, b, c, w, dash) => { x.strokeStyle = c; x.lineWidth = w * d; x.setLineDash(dash ? [5 * d, 5 * d] : []); x.beginPath(); x.moveTo(X(a[1]), Y(a[0])); x.lineTo(X(b[1]), Y(b[0])); x.stroke(); x.setLineDash([]); };
      if (link) for (let i = 1; i < E.i; i++) { const a = Z.at(E.s, i - 1, E.s.steps[i - 1].b), b = Z.at(E.s, i, E.s.steps[i].b); line([a.x, a.z], [b.x, b.z], 'rgba(255,255,255,.45)', 3); }       // 지금까지 이은 길
      if (p && !link) { q.us.forEach((o, j) => { if (Math.hypot(o[0] - p.us[j][0], o[1] - p.us[j][1]) > 1) line(p.us[j], o, j === mj ? '#ffd9a8' : 'rgba(255,255,255,.45)', j === mj ? 3 : 1.6, true); }); }       // 앞 그림에서 움직여 온 길
      x.textAlign = 'center'; x.textBaseline = 'middle';
      const dot = (o, rr, fill, stroke, t, ink, on) => { x.fillStyle = fill; x.beginPath(); x.arc(X(o[1]), Y(o[0]), rr, 0, 7); x.fill(); x.lineWidth = (on ? 4 : 1.4) * d; x.strokeStyle = on ? '#ffe27a' : stroke; x.stroke(); if (t) { x.font = `800 ${rr * (t.length > 2 ? 0.78 : 0.95)}px Archivo,Arial`; x.fillStyle = ink; x.fillText(t, X(o[1]), Y(o[0]) + d * 0.5); } };
      const L = p && Z.lane(E.s, E.i - 1);                             // 이 그림으로 들어온 패스
      if (L) { const a = [L.a.x, L.a.z], b = [L.b.x, L.b.z], g = Math.atan2(X(b[1]) - X(a[1]), Y(a[0]) - Y(b[0])); line(a, b, L.gap < 2.5 ? '#ff9d8a' : '#fff', 3.5); x.save(); x.translate((X(a[1]) + X(b[1])) / 2, (Y(a[0]) + Y(b[0])) / 2); x.rotate(g); x.fillStyle = L.gap < 2.5 ? '#ff9d8a' : '#fff'; x.beginPath(); x.moveTo(0, -11 * d); x.lineTo(-8 * d, 5 * d); x.lineTo(8 * d, 5 * d); x.fill(); x.restore(); }
      q.op.forEach((o, j) => dot(o, R * 0.86, Tm.RIVALS[C.rivals[0]], 'rgba(255,255,255,.8)', '', '', E.sel && E.sel.t === 'op' && E.sel.j === j));
      q.us.forEach((o, j) => { if (j !== mj) dot(o, R, j ? C.kit : C.gk, C.line, lab(j), j ? C.ink : C.gkInk); }); if (mj >= 0) dot(q.us[mj], R * 1.12, mj ? C.kit : C.gk, '#fff', lab(mj), mj ? C.ink : C.gkInk, true);
      const bj = K.indexOf(q.b);
      x.fillStyle = '#fff'; x.strokeStyle = '#111'; x.lineWidth = 1.5 * d; x.beginPath(); x.arc(X(q.us[bj][1]) + R * 0.95, Y(q.us[bj][0]) - R * 0.95, 6 * d, 0, 7); x.fill(); x.stroke(); x.restore();
    }
    const pos = e => { const r = cv.getBoundingClientRect(), k = cv.width / r.width; return [(e.clientX - r.left) * k, (e.clientY - r.top) * k, k]; };
    cv.addEventListener('pointerdown', e => {
      if (!E) return; e.preventDefault(); const [a, b, k] = pos(e), { X, Y } = M(); let best = null, bd = 30 * k; for (const t of E.mode === 'link' ? ['us'] : ['us', 'op']) cur()[t].forEach((o, j) => { const g = Math.hypot(X(o[1]) - a, Y(o[0]) - b); if (g < bd) { bd = g; best = { t, j, ox: X(o[1]) - a, oy: Y(o[0]) - b, a, b, k }; } });
      if (!best) return; try { cv.setPointerCapture(e.pointerId); } catch (z) { /* 무시 */ } E.drag = best; if (E.mode === 'move') { E.sel = { t: best.t, j: best.j }; tools(); draw(); }
    });
    /* 8px 넘게 끌면 옮기기, 아니면 누른 것이다 */
    cv.addEventListener('pointermove', e => { const g = E && E.drag; if (!g) return; const [a, b] = pos(e), { ix, iz } = M(); if (!g.on && Math.hypot(a - g.a, b - g.b) < 8 * g.k) return; g.on = true; cur()[g.t][g.j] = [Math.round(clamp(ix(b + g.oy), -52, 52) * 2) / 2, Math.round(clamp(iz(a + g.ox), -34, 34) * 2) / 2]; draw(); if (E.i) $('eInfo').innerHTML = info(); });
    cv.addEventListener('pointerup', () => { if (!E) return; const g = E.drag; E.drag = null; if (g && g.on) tools(); else if (g && E.mode === 'link') join(Z.keys(E.s.form)[g.j]); });
    cv.addEventListener('pointercancel', () => { if (E) E.drag = null; });
    function join(k) {
      if (E.first) { const p = Z.at(E.s, 0, k); E.s.steps = [Z.layout(E.s.form, E.s.opp, k, p.x, p.z)]; E.first = false; E.i = 0; } else if (E.s.steps.length < Z.MAX) { Z.extend(E.s, k); E.i = E.s.steps.length - 1; }
      E.sel = { t: 'us', j: Z.keys(E.s.form).indexOf(k) }; tools(); draw();
    }
    $('tools').addEventListener('input', e => { const k = e.target.dataset.e; if (k === 'name') E.s.name = e.target.value.slice(0, 30); else if (k === 'say' || k === 'all') { const w = k === 'all' ? '*' : Z.keys(E.s.form)[E.sel.j], v = e.target.value.slice(0, 60); if (v.trim()) cur().says[w] = v; else delete cur().says[w]; } else if (k === 'auto') E.s.auto = e.target.checked; else if (k === 'opp') { Z.against(E.s, e.target.value); draw(); if (E.i) $('eInfo').innerHTML = info(); } const c = $('tools').querySelector('[data-a=close]'); if (c) c.textContent = dirty() ? '저장 안 함' : '닫기'; });
    /* 새 패턴은 자리가 남아 있으면 선수에게 보일 것에 바로 넣고, 넷이 찼으면 아래 목록에 둔다. 기본 패턴을 고친 것이면 그 자리를 이어받는다 */
    function keep() {
      if (!E.s.name.trim()) E.s.name = chain().slice(0, 30); E.s.me = Z.busy(E.s); const c = Z.clean(E.s); if (!c) return null; const i = team.scenes.findIndex(q => q.id === c.id), at = team.pick.indexOf(E.from);
      if (i >= 0) team.scenes[i] = c; else { team.scenes.push(c); if (at >= 0) team.pick[at] = c.id; else if (team.pick.length < Tm.MAX) team.pick.push(c.id); } h.save(); return c;
    }
    const close = () => { E = null; drawAll(); h.show('menu'); };
    $('tools').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const q = cur(), K = Z.keys(E.s.form), k = E.sel && E.sel.t === 'us' ? K[E.sel.j] : null, last = () => { E.i = E.s.steps.length - 1; E.sel = { t: 'us', j: K.indexOf(cur().b) }; }; let say = '';
      if (b.dataset.i) E.i = +b.dataset.i;
      else if (b.dataset.mode) { E.mode = b.dataset.mode; E.first = false; last(); }
      else switch (b.dataset.a) {
        case 'undo': E.s.steps.pop(); last(); break;
        case 'first': E.first = !E.first; break;
        case 'cut': E.s.steps.splice(E.i, 1); E.i = Math.min(E.i, E.s.steps.length - 1); break;
        case 'ball': q.b = k; break;
        case 'lay': { const j = K.indexOf(q.b), m = k ? K.indexOf(k) : j, L = Z.layout(E.s.form, E.s.opp, q.b, q.us[j][0], q.us[j][1]), mine = q.us[m]; q.us = L.us; q.op = L.op; if (j !== m) q.us[m] = mine; say = '공 가진 선수와 고른 선수는 두고 나머지를 공의 자리에 맞춰 옮겼습니다.'; break; }
        case 'flip': E.s = Z.mirror(Object.assign(E.s, { name: E.s.name || ' ' })); E.s.name = E.s.name.trim(); E.sel = { t: 'us', j: K.indexOf(cur().b) }; break;
        case 'save': if (!keep()) { say = '저장하지 못했습니다. 패스를 하나 이상 이어 주세요.'; break; } close(); return;
        case 'try': { const at = k && E.mode === 'move' ? k : Z.busy(E.s), c = keep(); E = null; drawAll(); h.play(c, true, at, true); return; }
        case 'drop': if (!sure(b, '한 번 더 누르면 지웁니다')) return; team.scenes.splice(team.scenes.findIndex(s => s.id === E.s.id), 1); team.pick = team.pick.filter(id => id !== E.s.id); h.save(); close(); return;
        case 'close': if (dirty() && !sure(b, '한 번 더 누르면 버립니다')) return; close(); return;
      }
      tools(say); draw();
    });
    new ResizeObserver(draw).observe(cv);
    drawAll();
    return { corner, drawAll, drawPat, drawMe, drawRoster, open, following, back: () => { if (E) { if (dirty()) keep(); close(); } }, get edit() { return E; }, get as() { return as; } };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
