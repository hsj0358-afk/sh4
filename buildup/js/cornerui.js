/* 빌드업 시뮬레이터 — 코너킥 메뉴: 선수의 [코너킥], 감독/코치의 [코너킥](역할 맡기기 · 전술 고르기 · 전술 그리기)
 * h: coach.js 가 넘겨주는 것(cfg, team, rec, esc, me(), pick(), save(), look(), show(), go(), playCk(), take, inbox, codeBox, copy, sure, named, uid) */
(function (root) {
  'use strict';
  const BU = root.BU, CK = BU.CK, Tm = BU.Team, { clamp, hyp } = BU, $ = id => document.getElementById(id);
  const LIKE = { LCB: 'T1', RCB: 'T1', ST: 'T1', STL: 'T1', STR: 'T2', CM: 'T2', CML: 'T2', CMR: 'T2', DM: 'S', AM: 'B', LW: 'K', RW: 'V', LB: 'S', RB: 'S' };
  /* 그림: 위가 골문. 박스는 그대로, 코너 깃발 쪽은 접어서 좁은 화면에서도 사람이 겹치지 않게 한다 */
  const LEFT = 14, WING = 12, SQ = 0.4, TOP = 54.6, W = 36.8, H = 23.6, fold = z => z <= WING ? z : WING + (z - WING) * SQ, open = v => v <= WING ? v : WING + (v - WING) / SQ;
  const proj = m => ({ X: z => { const v = fold(z) + LEFT; return m > 0 ? v : W - v; }, Y: x => TOP - x, iz: v => open((m > 0 ? v : W - v) - LEFT), ix: v => TOP - v });
  const f1 = v => v.toFixed(2);

  BU.CornerUI = function (h) {
    const { team, esc, rec, cfg } = h, ck = () => team.ck, who = r => team.players.find(p => p.id === ck().who[r] && p.name !== '나') || null, coachs = () => cfg.role === 'coach', no = r => CK.numbers(Object.fromEntries(CK.ALL.map(q => [q, who(q)]).filter(q => q[1])), coachs() ? '' : role(), coachs() ? 0 : h.me().no)[r], key = t => ({ key: CK.stamp(ck(), t) }), got = (t, r, id) => Tm.got(rec, id || h.me().id, key(t), r);
    /* 내 역할: 방금 누른 것 → 감독이 맡긴 것 → 빌드업 자리와 비슷한 것 */
    const given = () => CK.roleOf(ck(), h.me().id), role = () => CK.PLAY.includes(cfg.ckRole) ? cfg.ckRole : CK.PLAY.includes(given()) ? given() : LIKE[h.me().pos] || 'T1';
    const list = () => CK.list(ck()), chosen = () => CK.find(ck(), cfg.ckPat) || list()[0], passed = (t, r) => got(t, r)[1] > 0, m = () => cfg.ckSide === 'L' ? -1 : 1;

    /* ------------------------------------------------ 전술 그림 */
    /* o: { m 코너 쪽, me 강조할 역할, edit 그리기 화면이면 상태 } */
    function board(t, o) {
      const C = h.look(), { X, Y } = proj(o.m), c = ck(), p = a => f1(X(a[1])) + ' ' + f1(Y(a[0])), E = o.edit, K = CK.start(c, t, 'K'), R = 1.22;
      const arrow = (a, b, col, w) => { const dx = X(b[1]) - X(a[1]), dy = Y(b[0]) - Y(a[0]), l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, x = X(b[1]), y = Y(b[0]); return `<path d="M${f1(x)} ${f1(y)}l${f1(-ux * 1.1 - uy * 0.55 * w)} ${f1(-uy * 1.1 + ux * 0.55 * w)}l${f1(uy * 1.1 * w)} ${f1(-ux * 1.1 * w)}z" fill="${col}"/>`; };
      const way = r => { const L = CK.path(c, t, r); if (CK.len(L) < 0.6) return ''; const on = r === o.me, col = on ? C.me : '#ffffff', a = L[L.length - 2], b = L[L.length - 1]; return `<g opacity="${on ? 1 : 0.62}"><path d="M${L.map(p).join('L')}" fill="none" stroke="${on ? '#fff' : 'none'}" stroke-width="${on ? 0.62 : 0}" stroke-linejoin="round"/><path d="M${L.map(p).join('L')}" fill="none" stroke="${col}" stroke-width="${on ? 0.4 : 0.26}" stroke-dasharray="${on ? 'none' : '.8 .5'}" stroke-linejoin="round"/>${arrow(a, b, col, on ? 1.25 : 1)}</g>`; };
      /* 공길: 코너에서 감아 오는 노란 선, 이어지는 접촉, 마지막은 골문으로 */
      const Q = t.seq, first = Q[0].at, mid = [(K[0] + first[0]) / 2 - 2.6, (K[1] + first[1]) / 2]; let ball = `<path d="M${p(K)}Q${p(mid)} ${p(first)}" fill="none" stroke="#ffe27a" stroke-width=".42"/>${arrow(mid, first, '#ffe27a', 1.1)}`;
      Q.slice(1).forEach((q, i) => { ball += `<path d="M${p(Q[i].at)}L${p(q.at)}" fill="none" stroke="#ffe27a" stroke-width=".36" stroke-dasharray="${Q[i].a === 'clear' ? '.5 .45' : 'none'}"/>${arrow(Q[i].at, q.at, '#ffe27a', 1)}`; });
      const last = Q[Q.length - 1], goal = [52.5, last.at[1] > 0.5 ? -1.6 : 1.6]; ball += `<path d="M${p(last.at)}L${p(goal)}" fill="none" stroke="#ff7a6b" stroke-width=".4"/>${arrow(last.at, goal, '#ff7a6b', 1)}` + Q.map((q, i) => `<circle cx="${f1(X(q.at[1]))}" cy="${f1(Y(q.at[0]))}" r=".78" fill="#ffe27a"/><text class="q" x="${f1(X(q.at[1]))}" y="${f1(Y(q.at[0]) + 0.38)}">${i + 1}</text>`).join('');
      const foe = [[51.7, 0.8], [51.3, 3.7], [48.3, 0.6], [43.2, 1.6], [48.4, -3]].concat(['T1', 'T2', 'S'].map(r => { const s = CK.start(c, t, r); return [Math.min(51.8, s[0] + 0.7), s[1] + 1.1]; }));
      const dot = r => { const s = CK.start(c, t, r), on = r === o.me, q = E && E.drag && E.drag.r === r && E.drag.at ? E.drag.at : s, ok = !E && passed(t, r); return `<g${o.me ? ` data-r="${r}" data-x="${f1(X(q[1]))}" data-y="${f1(Y(q[0]))}" role="button" tabindex="0" aria-pressed="${on}" aria-label="${CK.ko(r)} 역할"` : ''}><circle cx="${f1(X(q[1]))}" cy="${f1(Y(q[0]))}" r="${on ? R * 1.12 : R}" fill="${on ? C.me : C.kit}" stroke="${on ? '#fff' : C.line}" stroke-width="${on ? 0.34 : 0.18}"/><text x="${f1(X(q[1]))}" y="${f1(Y(q[0]) + 0.56)}" fill="${on ? C.meInk : C.ink}">${no(r)}</text>${ok ? `<circle cx="${f1(X(q[1]) + R * 0.8)}" cy="${f1(Y(q[0]) - R * 0.8)}" r=".5" fill="#2fd06b" stroke="#fff" stroke-width=".14"/>` : ''}</g>`; };
      const order = CK.PLAY.filter(r => r !== o.me).concat(CK.PLAY.includes(o.me) ? o.me : []);
      return `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="코너킥 전술 그림"><g fill="none" stroke="#fff" stroke-opacity=".6" stroke-width=".18"><path d="M0 ${f1(Y(52.5))}H${W}M${p([52.5, -20])}M${p([36, -14])}L${p([36, 20.16])}L${p([52.5, 20.16])}M${p([52.5, -9.16])}L${p([47, -9.16])}L${p([47, 9.16])}L${p([52.5, 9.16])}M${p([52.5, 34])}V${H}"/><path d="M${p([36, -7.3])}Q${p([28.9, 0])} ${p([36, 7.3])}"/><rect x="${f1(Math.min(X(-3.66), X(3.66)))}" y="${f1(Y(54.1))}" width="7.32" height="1.6" fill="#fff" fill-opacity=".22" stroke-opacity="1" stroke-width=".26"/></g>
        ${foe.map(q => `<circle cx="${f1(X(q[1]))}" cy="${f1(Y(q[0]))}" r=".72" fill="#101411" fill-opacity=".5"/>`).join('')}${CK.BOX.concat('B').filter(r => r !== o.me).map(way).join('')}${o.me ? way(o.me) : ''}${ball}${E && E.trace ? `<path d="M${E.trace.map(p).join('L')}" fill="none" stroke="#fff" stroke-width=".5" stroke-linecap="round"/>` : ''}${order.map(dot).join('')}</svg>`;
    }
    const chips = (t, sel, more) => `<div class="roles" role="group" aria-label="역할">${CK.PLAY.map(r => { const p = who(r); return `<button type="button" data-r="${r}" aria-pressed="${r === sel}"><b>${no(r)}</b><span>${CK.ko(r)}${p ? `<small>${esc(p.name)}</small>` : ''}</span>${more ? more(r) : ''}</button>`; }).join('')}</div>`;

    /* ------------------------------------------------ 선수 · 코너킥 */
    const pat = (t, i) => `<button type="button" data-t="${esc(t.id)}" aria-pressed="${t.id === chosen().id}"><b>${passed(t, role()) ? '✓' : ''}</b><span>${esc(t.name)} <small>신호 ${esc(t.call)}</small></span></button>`;
    let folded = {};
    function draw(note) {
      const el = $('tabCk'), t = chosen(), r = role(), L = list(), set = CK.picked(ck()).length > 0, g = got(t, r), mine = given(), back = mine && !CK.PLAY.includes(mine), S = CK.SRC[t.src];
      el.innerHTML = `<div class="top">${note ? `<div class="say note" role="status">${note}</div>` : ''}</div><p class="say src">${set ? `감독/코치가 정한 전술 ${L.length}개입니다.` : `${CK.SRC.base[0]} 전술 세 가지입니다. 감독/코치가 정해 주면 그것으로 바뀝니다.`}</p>
        <div class="pats">${L.map(pat).join('')}${L.some(q => q.id === t.id) ? '' : `<p class="say note">고른 전술: <b>${esc(t.name)}</b> <small>신호 ${esc(t.call)}</small></p>`}</div>
        <div class="pitch ck">${board(t, { m: m(), me: r })}</div>
        <div class="seg side" role="group" aria-label="코너 쪽"><button type="button" data-side="L" aria-pressed="${m() < 0}">왼쪽 코너</button><button type="button" data-side="R" aria-pressed="${m() > 0}">오른쪽 코너</button></div>
        ${chips(t, r)}
        <p class="who1"><b>내 역할 ${CK.ko(r)}</b><span>${back ? '원래는 뒤에 남는 역할입니다. 다른 역할도 해 볼 수 있습니다' : mine ? (mine === r ? '감독/코치가 맡긴 역할입니다' : `맡은 역할은 ${CK.ko(mine)}입니다 <button type="button" data-a="mine">돌아가기</button>`) : '위에서 내 역할을 고르세요'}</span></p>
        <ol class="jobs">${CK.jobs(ck(), t, r).map((j, i) => `<li><b>${i + 1}</b><div><strong>${esc(j.head)}</strong><span>${esc(j.text)}</span></div></li>`).join('')}</ol>
        ${S[2] ? `<p class="say why"><b>이럴 때</b> ${t.when}. <b>${S[0]} 방식</b> ${t.tip || S[2]}</p>` : ''}
        <p class="say rec">${g[0] || g[2] ? `이 역할 기록: 익히기 ${g[0]}번, ${g[2] ? `시험 ${g[2]}번 가운데 ${g[1]}번 성공` : '시험은 아직'}` : '<b>익히기</b> 갈 곳과 뛸 때를 알려 줍니다. 상대는 다투지 않습니다. <b>시험</b> 표시가 없고 상대가 다툽니다.'}</p>
        <div class="gorow"><button type="button" class="main" data-a="learn">익히기</button><button type="button" data-a="test">시험</button></div>
        ${L.length > 1 ? `<button type="button" class="wide" data-a="mix">섞어서 시험 <small>신호만 듣고 어느 전술인지 알아맞히기</small></button>` : ''}
        <h3>다른 전술도 해 보기</h3><p class="say">시작 자리가 거의 같아서, 지금 전술에 익숙해지면 움직임만 바꿔 익힐 수 있습니다.</p>${(set ? ['base'] : []).concat(['ars', 'bre', 'lee']).map(s => `<details class="club" data-s="${s}"${folded[s] || (t.src === s && !L.some(q => q.id === t.id)) ? ' open' : ''}><summary>${CK.SRC[s][0]}<small>${CK.SRC[s][1]}</small></summary><p class="say">${CK.SRC[s][2]}</p><div class="pats">${CK.LIB.filter(q => q.src === s).map(q => pat(CK.find(ck(), q.id))).join('')}</div></details>`).join('')}
        ${h.inbox('감독/코치에게 받은 코드 넣기', '팀 코드나 코너킥 코드를 붙여 넣으세요')}`;
    }
    /* 점이 붙어 있어 손가락에서 가장 가까운 역할을 고른다 */
    function nearest(e, el, lim) { const svg = e.target.closest(el + ' svg'), k = e.target.closest('[data-r]'); if (!svg) return null; const M = svg.getScreenCTM(); if (!e.clientX || !M) return k && k.dataset.r; const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(M.inverse()); let best = null, bd = lim; svg.querySelectorAll('[data-r]').forEach(q => { const d = Math.hypot(q.dataset.x - p.x, q.dataset.y - p.y); if (d < bd) { bd = d; best = q.dataset.r; } }); return best; }
    $('tabCk').addEventListener('click', e => {
      const s = e.target.closest('summary'); if (s) { const d = s.parentNode; if (d.dataset.s) folded[d.dataset.s] = !d.open; return; }
      const b = e.target.closest('button'), top = $('menu').scrollTop, r = nearest(e, '#tabCk', 3) || (b && b.dataset.r); if (r) { cfg.ckRole = r === given() ? '' : r; h.save(); draw(); $('menu').scrollTop = top; const q = $('tabCk').querySelector(`.roles [data-r="${r}"]`); if (q) q.focus({ preventScroll: true }); return; }
      if (!b) return; const d = b.dataset, t = chosen();
      if (d.t) { cfg.ckPat = d.t; h.save(); const far = b.closest('details'); draw(); if (far) $('tabCk').querySelector('.pitch').scrollIntoView({ block: 'center' }); else $('menu').scrollTop = top; }
      else if (d.side) { cfg.ckSide = d.side; h.save(); draw(); $('menu').scrollTop = top; }
      else if (d.a === 'mine') { cfg.ckRole = ''; h.save(); draw(); $('menu').scrollTop = top; }
      else if (d.a === 'learn' || d.a === 'test') h.playCk(t, { role: role(), side: cfg.ckSide, guide: d.a === 'learn' });
      else if (d.a === 'mix') h.playCk(null, { role: role(), side: cfg.ckSide, guide: false, mix: list() });
      else if (d.a === 'in') { const say = h.take(b.parentNode, 'coach'); if (say) { draw(esc(say) + (h.me().name === '나' && h.named().length ? `<p><b>나는 누구인가요?</b></p><div class="row">${h.named().map(p => `<button type="button" data-me="${esc(p.id)}">${esc(p.name)}</button>`).join('')}</div>` : '')); $('menu').scrollTop = 0; } }
      else if (d.me) { const p = team.players.find(q => q.id === d.me); cfg.ckRole = ''; h.be(p); const g = given(); draw(`${esc(p.name)} 선수로 연습합니다. ${g ? `코너킥 역할은 ${CK.ko(g)}입니다.` : '코너킥 역할은 아직 정해지지 않았습니다.'}`); $('menu').scrollTop = 0; }
    });
    $('tabCk').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('g[data-r]')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); } });
    /* 시험에 성공한 다음: 이 역할로 아직 성공하지 못한 전술 */
    const following = t => { const L = list(), i = L.findIndex(q => q.id === t.id); return i < 0 ? null : L.slice(i + 1).concat(L.slice(0, i)).find(q => !passed(q, role())) || null; };
    /* 선수단에서 볼 기록 */
    const result = p => list().map(t => { const L = CK.PLAY.map(r => [r, got(t, r, p.id)]).filter(([, v]) => v[0] || v[2]).map(([r, v]) => `${CK.ko(r)} ${v[2] ? `시험 ${v[1]}/${v[2]}` : `익히기 ${v[0]}번`}`); return L.length ? `코너킥 ${t.call}: ${L.join(', ')}` : ''; }).filter(Boolean).join(' · ');

    /* ------------------------------------------------ 감독/코치 · 코너킥 */
    let seen = '';                                                    // 목록에서 펼쳐 본 전술
    /* 아직 쓰지 않은 신호 번호. 새 전술에 미리 넣어, 신호가 비거나 겹치지 않게 한다 */
    const spare = () => { const used = new Set(CK.LIB.map(t => CK.find(ck(), t.id)).concat(ck().own).map(t => t.call)); let n = 1; while (used.has(n + '번')) n++; return n + '번'; };
    function plan(note) {
      const c = ck(), L = CK.picked(c), full = L.length >= CK.MAX, mine = c.own.filter(t => !c.on.includes(t.id)), P = h.named(), hits = t => t.seq.map(q => q.w === '-' ? '수비가 걷어냄' : CK.ko(q.w)).join(' → '), info = t => `신호 ${esc(t.call)} · ${hits(t)}`, tog = t => { const on = c.on.includes(t.id); return `<button type="button" data-tog="${esc(t.id)}" aria-pressed="${on}"${full && !on ? ' disabled' : ''}>${on ? '보임' : '넣기'}</button>`; };
      $('tabCkPlan').innerHTML = `${note ? `<p class="say note" role="status">${note}</p>` : ''}<h3>역할 맡기기</h3>${P.length ? `<ul class="casts">${CK.PLAY.map(r => `<li><label><span><b>${CK.ko(r)}</b><small>${CK.ROLES[r][2]}</small></span><select data-who="${r}"><option value="">정하지 않음</option>${P.map(p => `<option value="${esc(p.id)}"${c.who[r] === p.id ? ' selected' : ''}>${p.no} ${esc(p.name)}</option>`).join('')}</select></label></li>`).join('')}</ul><p class="say">나머지는 뒤에 남아 역습을 막습니다. 선수가 자기 이름을 고르면 맡은 역할이 바로 나옵니다.</p>` : '<p class="say note">선수단에 이름을 넣으면 여기서 역할을 맡길 수 있습니다. 비워 두면 선수가 직접 고릅니다. <button type="button" data-go="roster">선수단으로</button></p>'}
        <h3>선수에게 보일 전술 <small>${L.length ? `${L.length} / ${CK.MAX}` : '자동'}</small></h3>${L.length ? `<ul class="scenes">${L.map((t, i) => `<li><b>${esc(t.name)}</b><span>${info(t)}</span><div class="row"><button type="button" data-edit="${esc(t.id)}">고치기</button>${i ? `<button type="button" data-up="${esc(t.id)}">위로</button>` : ''}<button type="button" data-tog="${esc(t.id)}">빼기</button></div></li>`).join('')}</ul>` : `<p class="say note">정하지 않아도 됩니다. ${CK.SRC.base[0]} 전술 세 가지가 나갑니다. 아래 목록에서 고르거나 새로 그리면 그것만 보입니다.</p>`}
        <p class="say">전술은 두세 개면 충분합니다. 여러 개를 어설프게 아는 것보다 두 개를 몸에 익힌 팀이 낫습니다.</p>
        <h3>전술 목록</h3><p class="say">[넣기]를 누르면 선수에게 보입니다. 이름을 누르면 그림과 설명이 나오고, 직접 해 볼 수도 있습니다.</p><ul class="basic lib">${CK.LIB.map(t => CK.find(c, t.id)).map(t => { const on = seen === t.id, S = CK.SRC[t.src]; return `<li${on ? ' class="on"' : ''}><button type="button" class="nm" data-see="${t.id}" aria-expanded="${on}"><b>${esc(t.name)}</b><small>신호 ${esc(t.call)} · ${t.when}</small></button>${tog(t)}${on ? `<div class="more"><div class="pitch ck">${board(t, { m: m(), me: '' })}</div><p class="chain">${hits(t)}</p><p class="say">${t.tip ? t.tip + ' ' : ''}${S[2]}</p><div class="row"><button type="button" data-try="${t.id}">직접 해 보기</button><button type="button" data-copy="${t.id}">이것을 바탕으로 새 전술 만들기</button></div></div>` : ''}</li>`; }).join('')}</ul>${full ? `<p class="say">선수에게는 ${CK.MAX}개까지 보입니다. 하나를 빼면 다른 것을 넣을 수 있습니다.</p>` : ''}
        <h3>목록에 없다면</h3><button type="button" class="wide" data-a="new">새 전술 만들기</button><button type="button" class="wide" data-a="base">함께 쓰는 시작 자리 바꾸기</button>
        ${mine.length ? `<h3>내가 그린 전술 <small>선수에게 보이지 않는 것</small></h3><ul class="scenes">${mine.map(t => `<li><b>${esc(t.name)}</b><span>${info(t)}</span><div class="row"><button type="button" data-tog="${esc(t.id)}"${full ? ' disabled' : ''}>선수에게 보이기</button><button type="button" data-edit="${esc(t.id)}">고치기</button></div></li>`).join('')}</ul>` : ''}
        <h3>코너킥만 보내기</h3><p class="say">전술과 역할만 담습니다. 받아도 팀 이름·유니폼·빌드업 패턴은 바뀌지 않습니다.</p>${h.codeBox('ck', '코너킥 코드')}<button type="button" class="wide" data-go="share">다음: 팀 코드로 모두 보내기</button>`;
    }
    $('tabCkPlan').addEventListener('change', e => { const r = e.target.dataset.who; if (!r) return; const w = ck().who, v = e.target.value; for (const k in w) if (w[k] === v || k === r) delete w[k]; if (v) w[r] = v; h.save(); const top = $('menu').scrollTop; plan(); $('menu').scrollTop = top; $('tabCkPlan').querySelector(`[data-who="${r}"]`).focus({ preventScroll: true }); });
    $('tabCkPlan').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset, c = ck(), O = c.on; if (d.go) return h.go('coach', d.go);
      if (d.a === 'ck') return h.copy(b.parentNode, Tm.encode(team, 'ck'), '단체방에 붙여 넣으세요. 선수는 [코너킥]의 받은 코드 넣기에 붙여 넣습니다.');
      if (d.a === 'new') return edit({ id: h.uid(), src: 'own', name: '', call: spare(), start: {}, seq: [{ w: 'T1', a: 'shot', at: [49.6, -3.6] }], run: {}, say: {} }, { fresh: true });
      if (d.a === 'base') return edit(CK.lib('b1'), { base: true }); if (d.try) { const t = CK.find(c, d.try); return h.playCk(t, { role: t.seq[t.seq.length - 1].w, side: 'R', guide: true, trial: 'see' }); }       // 해 보고 나면 이 목록으로 돌아온다. 기록에는 남지 않는다
      if (d.see) { seen = seen === d.see ? '' : d.see; const at = b.getBoundingClientRect().top; plan(); const q = $('tabCkPlan').querySelector(`[data-see="${d.see}"]`); $('menu').scrollTop += q.getBoundingClientRect().top - at; q.focus({ preventScroll: true }); return; }
      if (d.copy) { const t = CK.lib(d.copy); return edit(Object.assign({}, t, { id: h.uid(), src: 'own', name: t.name + ' 변형', call: spare() }), { copy: true }); }       // 가져온 전술은 그대로 두고 하나 더 만든다
      if (d.edit) { const t = CK.find(c, d.edit); return edit(CK.lib(d.edit) ? Object.assign({}, t, { id: h.uid(), src: 'own' }) : t, { from: CK.lib(d.edit) ? d.edit : '' }); }       // 가져온 전술은 베낀 것을 고친다
      if (d.up) { const i = O.indexOf(d.up); O.splice(i, 1); O.splice(i - 1, 0, d.up); } else if (d.tog) { const i = O.indexOf(d.tog); if (i >= 0) O.splice(i, 1); else if (O.length < CK.MAX) O.push(d.tog); else return; } else return;
      const top = $('menu').scrollTop, H0 = $('tabCkPlan').offsetHeight; h.save(); plan(); $('menu').scrollTop = b.closest('.lib') ? top + $('tabCkPlan').offsetHeight - H0 : top;
    });

    /* ------------------------------------------------ 전술 그리기 */
    /* 공(어디로, 누가 맞히나) → 길(손가락으로 그대로 그린다) → 자리(이 전술만의 시작 자리) → 말(이름·신호·한마디) */
    let E = null; const pic = $('ckPic'), tools = $('ckTools');
    const kind = t => t.seq[0].w === '-' ? 'second' : t.seq.length > 1 ? 'pass' : 'shot', snapshot = () => JSON.stringify(E.base ? E.spots : E.t), dirty = () => E && snapshot() !== E.was;
    function edit(t, o) { E = { t: JSON.parse(JSON.stringify(t)), mode: o.base ? 'start' : o.fresh ? 'ball' : 'run', r: t.seq[t.seq.length - 1].w, p: 0, base: !!o.base, fresh: !!(o.fresh || o.copy), from: o.from || '', spots: JSON.parse(JSON.stringify(ck().base)), drag: null, trace: null }; if (!E.base) tie(); E.was = snapshot(); h.show('ckedit'); tools.scrollTop = 0; paint(); }
    /* 공을 맞히는 사람의 길은 늘 공이 닿는 자리에서 끝난다 */
    function tie() { for (const q of E.t.seq) if (q.w !== '-') { const L = E.t.run[q.w] = E.t.run[q.w] || []; if (L.length) L[L.length - 1] = q.at.slice(); else L.push(q.at.slice()); } }
    const shown = () => { if (!E.base) return E.t; const t = JSON.parse(JSON.stringify(CK.lib('b1'))); t.start = Object.assign({}, E.spots); return t; };
    const pictures = () => { pic.innerHTML = board(shown(), { m: 1, me: E.r, edit: E }); };
    function runInfo() { const t = E.t, c = ck(), L = CK.path(c, t, E.r), P = CK.plan(c, t), d = CK.len(L); if (E.r === 'K') return ''; if (d < 0.6) return '이 역할은 자리를 지킵니다.'; const g = P.go[E.r]; return `${Math.round(d)}m · ${g > P.at[0] - 0.1 ? '걷어내면' : g < -0.45 ? '키커가 달려오기 시작하면' : g < 0.35 ? '공을 차는 순간' : '공이 뜬 뒤에'} 출발합니다.${g <= -1.69 ? ' 길이 너무 길어 공보다 늦습니다. 줄여 주세요.' : ''}`; }
    function paint(say) {
      if (!E) return; pictures(); const t = E.t, k = kind(t), seg = (name, L, v, dis) => `<div class="seg" role="group" aria-label="${name}">${L.map(([a, s]) => `<button type="button" data-${dis || 'v'}="${a}" aria-pressed="${a === v}">${s}</button>`).join('')}</div>`, W3 = ['T1', 'T2', 'S'].map(r => [r, CK.ko(r)]);
      const bar = `<div class="row end"><button type="button" class="main" data-a="save">저장하고 닫기</button>${E.base ? '<button type="button" data-a="reset">처음 자리로</button>' : `<button type="button" data-a="try">${CK.ko(CK.PLAY.includes(E.r) ? E.r : 'T1')} 역할로 해 보기</button>`}<button type="button" data-a="close">${dirty() ? '저장 안 함' : '닫기'}</button></div><p class="say" role="status">${say || ''}</p>`;
      if (E.base) { tools.innerHTML = `<p class="ask">선수를 끌어 시작 자리를 정하세요.</p><p class="say">모든 전술이 이 자리에서 시작합니다. 시작이 같아야 상대가 어느 전술인지 미리 알 수 없습니다. 그림은 오른쪽 코너이고, 왼쪽 코너는 좌우를 뒤집어 씁니다.</p>${bar}`; return; }
      const body = { ball: `<p class="ask">어떻게 끝낼까요?</p>${seg('끝내는 방법', [['shot', '바로 슛'], ['pass', '한 번 더 잇기'], ['second', '세컨볼']], k, 'kind')}
          ${k === 'second' ? '<p class="say">첫 볼은 수비가 걷어내고, 세컨볼 역할이 때립니다.</p>' : `<p class="ask">${k === 'pass' ? '먼저 맞히는 사람' : '맞히는 사람'}</p>${seg('맞히는 사람', W3, t.seq[0].w, 'w0')}`}${k === 'pass' ? `<p class="ask">이어받아 끝내는 사람</p>${seg('끝내는 사람', W3.filter(q => q[0] !== t.seq[0].w).concat([['B', '세컨볼']]), t.seq[1].w, 'w1')}` : ''}
          <p class="ask">${k === 'shot' ? '그림에서 공이 올 곳을 누르세요.' : '자리를 고르고, 그림에서 누르세요.'}</p>${k === 'shot' ? '' : seg('옮길 자리', [['0', k === 'second' ? '1 걷어내는 곳' : '1 첫 볼'], ['1', k === 'second' ? '2 떨어지는 곳' : '2 이어받는 곳']], String(E.p), 'p')}`,
        run: `<p class="ask">선수를 누른 채 달릴 길을 손가락으로 그리세요.</p>${chips(t, E.r)}<p class="say">${runInfo()}</p>${t.run[E.r] && !t.seq.some(q => q.w === E.r) ? '<div class="row"><button type="button" data-a="wipe">이 길 지우기</button></div>' : ''}`,
        start: `<p class="ask">이 전술만 다른 자리에서 시작하게 하려면 끌어 옮기세요.</p><p class="say">시작 자리가 다르면 상대가 알아챌 수 있습니다. 꼭 필요할 때만 바꾸세요.</p>${Object.keys(t.start).length ? '<div class="row"><button type="button" data-a="same">함께 쓰는 자리로 되돌리기</button></div>' : ''}`,
        say: `<label>전술 이름<input data-e="name" maxlength="30" value="${esc(t.name)}" placeholder="예: 아스날 먼 쪽 비우기"></label><label>신호 <input data-e="call" maxlength="6" value="${esc(t.call)}" placeholder="예: 1번"></label>${chips(t, E.r)}<label>${CK.ko(E.r)}에게 한마디<input data-e="say" maxlength="60" value="${esc(t.say[E.r] || '')}" placeholder="비우면 자동으로 적습니다"></label>` }[E.mode];
      tools.innerHTML = `${seg('그리는 순서', [['ball', '① 공'], ['run', '② 길'], ['start', '③ 자리'], ['say', '④ 말']], E.mode, 'mode')}${body}${bar}${E.fresh || E.from ? '' : '<button type="button" data-a="drop">이 전술 지우기</button>'}`;
    }
    const where = e => { const svg = pic.querySelector('svg'), M = svg.getScreenCTM(); if (!M) return null; const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(M.inverse()), q = proj(1), r = v => Math.round(v * 10) / 10; return { at: [r(clamp(q.ix(p.y), 31.5, 52)), r(clamp(q.iz(p.x), -13.5, 33))], p }; };
    pic.addEventListener('pointerdown', e => {
      if (!E) return; e.preventDefault(); const w = where(e); if (!w) return; if (E.mode === 'ball') { const q = E.t.seq[Math.min(E.p, E.t.seq.length - 1)]; q.at = [clamp(w.at[0], 33, 51.6), clamp(w.at[1], -13, 13)]; tie(); paint(); return; }
      let r = null, bd = 3.2; pic.querySelectorAll('[data-r]').forEach(q => { const d = Math.hypot(q.dataset.x - w.p.x, q.dataset.y - w.p.y) - (q.dataset.r === E.r ? 0.4 : 0); if (d < bd) { bd = d; r = q.dataset.r; } }); if (!r) return; E.r = r; if (E.mode === 'say' || r === 'K') { paint(r === 'K' && E.mode !== 'say' ? '키커는 코너에서 움직이지 않습니다.' : ''); return; }
      try { pic.setPointerCapture(e.pointerId); } catch (x) { /* 무시 */ } E.drag = { r, x: e.clientX, y: e.clientY, on: false }; paint();
    });
    pic.addEventListener('pointermove', e => {
      const g = E && E.drag; if (!g) return; const w = where(e); if (!w) return; if (!g.on && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 8) return; g.on = true;
      if (E.mode === 'start') { (E.base ? E.spots : E.t.start)[g.r] = w.at; pictures(); } else { E.trace = E.trace || [CK.start(ck(), E.t, g.r)]; const l = E.trace[E.trace.length - 1]; if (hyp(w.at[0] - l[0], w.at[1] - l[1]) > 0.35) { E.trace.push(w.at); pictures(); } }
    });
    pic.addEventListener('pointerup', () => { const g = E && E.drag; if (!g) return; E.drag = null; if (g.on && E.trace) { const L = thin(E.trace); if (L.length > 1 && CK.len(L) > 0.8) { E.t.run[g.r] = L.slice(1); tie(); } } E.trace = null; paint(); });
    pic.addEventListener('pointercancel', () => { if (E) { E.drag = E.trace = null; paint(); } });
    /* 손으로 그린 길을 꺾이는 점 몇 개로 줄인다 */
    function thin(P) {
      const cut = (a, b, eps) => { let k = -1, m = eps; const A = P[a], B = P[b], l = hyp(B[0] - A[0], B[1] - A[1]) || 1; for (let i = a + 1; i < b; i++) { const d = Math.abs((B[0] - A[0]) * (A[1] - P[i][1]) - (A[0] - P[i][0]) * (B[1] - A[1])) / l; if (d > m) { m = d; k = i; } } return k < 0 ? [a] : cut(a, k, eps).concat(cut(k, b, eps)); };
      let L = P; for (let eps = 0.6; eps < 6; eps += 0.3) { L = cut(0, P.length - 1, eps).map(i => P[i]).concat([P[P.length - 1]]); if (L.length <= 4) break; } return L;
    }
    tools.addEventListener('input', e => { const k = e.target.dataset.e, v = e.target.value; if (!E || !k) return; if (k === 'name') E.t.name = v.slice(0, 30); else if (k === 'call') E.t.call = v.slice(0, 6); else if (v.trim()) E.t.say[E.r] = v.slice(0, 60); else delete E.t.say[E.r]; const c = tools.querySelector('[data-a=close]'); if (c) c.textContent = dirty() ? '저장 안 함' : '닫기'; });
    /* 새 전술은 자리가 남아 있으면 선수에게 보일 것에 바로 넣는다. 가져온 전술을 고친 것이면 그 자리를 이어받는다 */
    function keep() {
      if (E.base) { ck().base = CK.clean({ base: E.spots }).base; h.save(); return true; } const c = ck(), t = E.t; tie(); if (!t.name.trim()) t.name = { shot: '바로 슛', pass: '한 번 더 잇기', second: '세컨볼' }[kind(t)] + ' · 우리 전술'; if (!t.call.trim()) t.call = nextCall();
      const q = CK.cleanT(t); if (!q) return null; const i = c.own.findIndex(o => o.id === q.id), at = c.on.indexOf(E.from); if (i >= 0) c.own[i] = q; else { c.own.push(q); if (at >= 0) c.on[at] = q.id; else if (c.on.length < CK.MAX) c.on.push(q.id); } h.save(); return q;
    }
    function nextCall() { const used = list().concat(ck().own).map(t => t.call); for (let i = 1; i < 30; i++) if (!used.includes(i + '번')) return i + '번'; return '신호'; }
    const close = () => { E = null; h.drawAll(); h.show('menu'); };
    tools.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || !E) return; const d = b.dataset, t = E.t; let say = '';
      if (d.mode) { E.mode = d.mode; if (!CK.PLAY.includes(E.r)) E.r = 'T1'; tools.scrollTop = 0; } else if (d.r) E.r = d.r; else if (d.p) E.p = +d.p;
      else if (d.kind && d.kind !== kind(t)) { const f = t.seq.find(q => q.w !== '-' && q.w !== 'B'), a = f ? f.w : 'T1', at = t.seq[0].at; for (const q of t.seq) if (q.w !== '-') delete t.run[q.w]; t.seq = d.kind === 'shot' ? [{ w: a, a: 'shot', at }] : d.kind === 'pass' ? [{ w: a, a: 'back', at }, { w: a === 'T2' ? 'T1' : 'T2', a: 'shot', at: [49.8, -0.8] }] : [{ w: '-', a: 'clear', at: [47.4, 0.6] }, { w: 'B', a: 'shot', at: [40.3, 1.6] }]; E.p = 0; E.r = t.seq[t.seq.length - 1].w; tie(); }
      else if (d.w0 && d.w0 !== t.seq[0].w) { delete t.run[t.seq[0].w]; if (t.seq[1] && t.seq[1].w === d.w0) { t.seq[1].w = t.seq[0].w; delete t.run[d.w0]; } t.seq[0].w = E.r = d.w0; delete t.run[d.w0]; tie(); } else if (d.w1 && d.w1 !== t.seq[1].w) { delete t.run[t.seq[1].w]; t.seq[1].w = E.r = d.w1; delete t.run[d.w1]; tie(); }
      else switch (d.a) {
        case 'wipe': delete t.run[E.r]; break; case 'same': t.start = {}; break; case 'reset': E.spots = {}; break;
        case 'save': if (!keep()) { say = '저장하지 못했습니다. 공이 닿을 자리를 다시 눌러 주세요.'; break; } close(); return;
        case 'try': { const q = keep(), r = CK.PLAY.includes(E.r) ? E.r : 'T1'; if (!q) { say = '저장하지 못했습니다.'; break; } E = null; h.drawAll(); h.playCk(q, { role: r, side: 'R', guide: true, trial: true }); return; }
        case 'drop': if (!h.sure(b, '한 번 더 누르면 지웁니다')) return; ck().own = ck().own.filter(q => q.id !== t.id); ck().on = ck().on.filter(id => id !== t.id); h.save(); close(); return;
        case 'close': if (dirty() && !h.sure(b, '한 번 더 누르면 버립니다')) return; close(); return;
      }
      if (t.seq[0].w !== '-' && t.seq.length > 1) t.seq[0].a = t.seq[0].at[1] > 1 ? 'flick' : 'back';       // 니어에서는 흘리기, 먼 쪽에서는 되돌려 주기
      paint(say);
    });
    return { draw, plan, edit: t => edit(t, {}), following, result, role, chosen, list, key, back: () => { if (E) { if (dirty()) keep(); close(); } }, get state() { return E; } };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
