/* 빌드업 시뮬레이터 — 시퀀스 리뷰 (화면을 모른다)
 *
 * sim.js 가 남긴 관여 기록(W.inv)만 읽는다. 잰 것만 말한다:
 *   주변 확인 횟수 · 받을 때 몸 각도 · 잡은 발 · 첫 터치 방향 · 찬 발과 각도 · 줄 동료를 정한 때 · 그 순간의 다른 선택지.
 * 상대 포메이션 이름은 여기서 말하지 않는다 (요구사항 4).
 */
(function (root) {
  'use strict';
  const BU = root.BU = root.BU || {};
  const { DEG, wrap, clamp, yawTo, FOOT, kickPlan } = BU;

  /* 받침에 맞는 조사 — 영문 포지션 이름은 읽는 소리로 정한다 */
  const LAST = { GK: 0, LB: 0, RB: 0, LCB: 0, RCB: 0, DM: 1, CM: 1, AM: 1, LW: 0, RW: 0, ST: 0 };
  const has = w => { if (w in LAST) return LAST[w]; const c = w.charCodeAt(w.length - 1); return c >= 0xAC00 && c <= 0xD7A3 ? (c - 0xAC00) % 28 > 0 : 0; };
  const J = (w, a, b) => w + (has(w) ? a : b);
  const eun = w => J(w, '은', '는'), i = w => J(w, '이', '가'), eul = w => J(w, '을', '를');
  const f1 = v => (Math.round(v * 10) / 10).toFixed(1), pct = v => Math.round(v * 100) + '%';
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const sideKo = a => Math.abs(a) < 25 * DEG ? '정면' : Math.abs(a) > 140 * DEG ? '등 뒤' : (a < 0 ? '왼쪽' : '오른쪽') + (Math.abs(a) > 95 * DEG ? ' 뒤' : '');

  function review(W) {
    const good = [], bad = [], S = { scan: [], body: [], touch: [], foot: [], choice: [], exec: [] }, moments = [], leads = [];
    const nm = k => k >= 0 ? W.P[k].lab : '', H = BU.HINT;
    const G = (cat, w, t, title, text) => good.push({ cat, w, t, title, text });
    const B = (cat, w, t, title, text, fix) => bad.push({ cat, w, t, title, text, fix });

    /* 끝난 뒤의 여운에 받고 찬 것은 평가하지 않는다 */
    const T1 = W.result ? W.result.t + 0.02 : 1e9, inv = W.inv.filter(v => (v.rec ? v.rec.t : v.kick ? v.kick.t : v.t0) <= T1).map(v => v.kick && v.kick.t > T1 ? Object.assign({}, v, { kick: null, res: null }) : v);
    inv.forEach((v, n) => {
      const r = v.rec, k = v.kick, e = v.res;
      if (r) {
        moments.push({ t: r.t, kind: 'rec', n, label: (n + 1) + '번째 받기' + (v.called ? ' (불러서)' : '') });
        const pr = r.press, near = pr.d < 11, up = Math.abs(wrap(r.yaw)) / DEG;
        /* 1. 받기 전 확인 */
        S.scan.push(clamp(v.scans * 32 + (pr.seen < 2 ? 25 : near ? -10 : 15), 5, 100));
        if (v.scans >= 2 && (!near || pr.seen < 2)) G('scan', 1.1 + (near ? 0.4 : 0), r.t, '받기 전에 주변을 봤습니다', `공을 받기 전 5초 동안 ${v.scans}번 고개를 돌렸고` + (near ? `, 압박 오는 상대(${f1(pr.d)}m)를 ${f1(pr.seen)}초 전에 눈에 담았습니다.` : ' 받을 때 주변 상황을 알고 있었습니다.'));
        else if (v.scans === 0) B('scan', 1.5 + (near && pr.seen > 2 ? 0.8 : 0), r.t, '주변을 보지 않고 받았습니다', `받기 전 5초 동안 공만 봤습니다.` + (near && pr.seen > 2 ? ` ${sideKo(wrap(pr.ang - r.look))}에서 오는 압박(${f1(pr.d)}m)이 시야에 없었습니다.` : ''), '패스가 나에게 오기 전, 공이 굴러오는 동안 한 번씩 어깨 너머를 보세요(' + H.scan + ').');
        else if (near && pr.seen > 3) B('scan', 1.3, r.t, '압박이 오는 쪽을 놓쳤습니다', `고개는 돌렸지만 가장 가까운 압박(${f1(pr.d)}m, ${sideKo(wrap(pr.ang - r.look))})은 보지 못한 채 받았습니다.`, '반대쪽 어깨도 한 번 더 확인하세요.');
        /* 2. 몸의 방향 */
        const ahead = W.usList.filter(p => !p.user && p.g !== 'GK'), fr = frameAt(W, r.t);
        const hid = fr ? ahead.filter(p => fr.a[p.i * 3] > r.x - 2 && Math.abs(wrap(Math.atan2(fr.a[p.i * 3 + 1] - r.z, fr.a[p.i * 3] - r.x) - r.yaw)) > 100 * DEG).length : 0;
        /* 패턴에서는 다음 패스가 뒤로 갈 수도 있다. 공과 다음에 줄 동료를 함께 보는 방향이면 골문을 등져도 맞게 받은 것이다. 받고 끝나는 차례에는 몸 방향을 안내하지 않으므로 지적하지도 않는다 */
        const off = r.open == null ? null : Math.abs(wrap(r.yaw - r.open)) / DEG;
        if (r.one) { /* 논스톱은 찬 각도로 본다 */ }
        else if (W.scene) {
          if (off != null) S.body.push(clamp(110 - off, 5, 100));
          if (off != null && off < 40) G('body', 1.3, r.t, '다음 패스에 맞게 몸을 열고 받았습니다', '공과 다음에 줄 동료를 함께 볼 수 있는 방향이었습니다.');
          else if (off != null && off > 60) B('body', 1.7, r.t, '다음 동료를 볼 수 없는 몸으로 받았습니다', `공과 다음에 줄 동료를 함께 보는 방향에서 ${Math.round(off)}° 돌아가 있었습니다.`, '패스가 오기 전에 ' + H.trap + ' 골반을 공과 다음 동료의 가운데로 돌려 두세요.');
        }
        else {
          S.body.push(clamp(100 - Math.max(0, up - 65) * 1.15 - (Math.abs(r.src) > 105 * DEG ? 25 : 0), 5, 100));
          if (up <= 78 && Math.abs(r.src) <= 105 * DEG && Math.abs(r.src) > 20 * DEG) G('body', 1.3, r.t, '몸을 열고 받았습니다', `골반이 앞쪽으로 ${Math.round(90 - Math.min(90, up)) > 60 ? '활짝' : '반쯤'} 열려 있어 공과 앞쪽 동료를 함께 볼 수 있었습니다.`);
          else if (up > 95) B('body', 1.7 + hid * 0.12, r.t, '몸이 닫힌 채로 받았습니다', `${Math.abs(r.src) < 35 * DEG ? '공이 온 쪽을 정면으로 보고 받아' : '골반이 우리 골문 쪽으로 돌아간 채 받아'}(앞쪽에서 ${Math.round(up)}° 돌아선 자세)` + (hid ? ` 앞쪽 동료 ${hid}명이 등 뒤에 있었습니다.` : ' 앞으로 이어 가려면 한 번 더 돌아야 했습니다.') + ' 상대는 이 자세를 압박 신호로 삼습니다.', '패스가 오기 전에 ' + H.trap + ' 골반을 미리 돌려, 공과 앞쪽이 함께 보이는 반쯤 열린 자세를 만드세요.');
        }
        /* 3. 잡은 발과 첫 터치 */
        if (!r.one) {
          const ko = FOOT[r.foot].ko, oth = FOOT[r.foot === 'R' ? 'L' : 'R'].ko, from = r.src < 0 ? '왼쪽' : '오른쪽';
          let sc = r.q * 80 + (r.far === true ? 20 : r.far === false ? 0 : 12);
          const toPress = r.touch == null ? null : Math.abs(wrap(r.touch - pr.ang)) / DEG;
          if (toPress != null && pr.d < 9 && toPress < 50) { sc -= 30; B('touch', 1.6, r.t, '첫 터치가 압박 쪽으로 갔습니다', `${f1(pr.d)}m 앞에서 달려오는 상대 쪽으로 공을 밀어 놓았습니다.`, '첫 터치는 압박의 반대쪽, 다음 패스를 할 쪽으로 보내세요.'); }
          else if (toPress != null && pr.d < 11 && toPress > 85) G('touch', 1.4, r.t, '첫 터치로 압박을 벗겼습니다', `${ko}로 상대 반대쪽에 공을 놓아 다음 패스를 할 시간을 벌었습니다.`);
          if (r.heavy) { sc -= 30; B('touch', 1.9, r.t, '첫 터치가 길었습니다', `${ko} 터치가 몸에서 멀리 튀었습니다. ` + (Math.abs(r.src) > 100 * DEG ? '등 뒤에서 오는 공이라 컨트롤이 어려운 자세였습니다.' : r.speed > 13 ? '빠른 패스라 부드럽게 받아야 했습니다.' : '몸과 공의 각도가 맞지 않았습니다.'), '공이 오는 길을 몸의 옆이나 앞에 두고 받으세요.'); }
          else if (!k && !e && v === W.inv[W.inv.length - 1] && W.result && W.result.kind === 'out') { sc -= 30; B('touch', 1.9, r.t, '첫 터치한 공이 밖으로 나갔습니다', '라인 쪽으로 공을 밀어 놓았습니다.', '라인 가까이에서는 안쪽으로 밀거나, 원을 밀지 말고 발밑에 세우세요.'); }
          else if (r.far === false && r.away) B('touch', 1.5, r.t, `가까운 발(${ko})로 잡아 늦어졌습니다`, `${from}에서 온 공을 ${from} 발로 잡고 반대쪽으로 나가려 해서, 공이 몸 앞을 한 번 가로질러야 했습니다(다음 동작까지 ${f1(r.settle)}초).`, `${from}에서 온 공은 먼 발(${oth})로 받으면 몸이 바로 열립니다.`);
          else if (r.far === true && (r.away || up < 80) && !(toPress != null && pr.d < 9 && toPress < 50)) G('touch', 1.25, r.t, `먼 발(${ko})로 받았습니다`, `${from}에서 온 공을 ${ko}로 흘려 받아 ${from === '왼쪽' ? '오른쪽' : '왼쪽'}으로 바로 전개할 수 있었습니다.`);
          if (r.auto) B('touch', 0.7, r.t, '받을 발을 정하지 않았습니다', `발을 고르지 않아 공에서 가까운 ${ko}로 잡혔습니다.`, '공이 오기 전에 ' + H.trap + ' 잡을 발을 정해 두세요.');
          S.touch.push(clamp(sc, 5, 100));
        } else S.touch.push(clamp(r.q * 90, 20, 100));
      }
      if (k) {
        moments.push({ t: k.t, kind: 'kick', n, label: (n + 1) + '번째 ' + what0(k) + (k.target >= 0 ? ' → ' + nm(k.target) : '') });
        const ko = FOOT[k.foot].ko, phi = Math.round(k.phi / DEG);
        const what = k.kind === 'long' ? '롱킥' : '패스';
        const dir = Math.abs(phi) < 15 ? '정면' : (phi < 0 ? '왼쪽' : '오른쪽') + ` ${Math.abs(phi)}°`;
        const altD = k.target >= 0 ? BU.hyp(k.aim.x - k.x, k.aim.z - k.z) : 0;
        /* 같은 순간에 고를 수 있던 다른 발·다른 면. 거리가 닿는 것만 견준다 */
        const alts = k.kind === 'long' ? [] : [['L', 'short', '왼발'], ['R', 'short', '오른발']]
          .filter(a => !(a[0] === k.foot && a[1] === k.kind) && altD <= FOOT[a[0]][a[1]].range)
          .map(a => ({ name: a[2], p: kickPlan(a[0], a[1], k.phi, { ballFoot: k.ballFoot, pressDist: k.press.d }) })).sort((a, b) => a.p.wind - b.p.wind);
        const alt = alts.find(a => a.p.fit > k.fit + 0.2 && a.p.wind < k.wind);
        /* 4. 찬 발 */
        S.foot.push(clamp(k.fit * 78 + 22 - (k.shift ? 14 : 0) - (Math.abs(k.turn) > 4 ? 25 : 0), 5, 100));
        if (k.fit < 0.7) B('foot', 1.5 + (e && e.kind !== 'ok' ? 0.9 : 0), k.t, `${ko}로 차기 어려운 각도였습니다`, k.one ? `몸 기준 ${dir}로 ${ko} 논스톱 ${eul(what)} 해서 공이 느리고 부정확해졌습니다.` : `몸 기준 ${dir}로 ${ko} ${eul(what)} 해서 준비에 ${f1(k.wind)}초가 걸리고 공도 느려졌습니다.`, alt ? `이 각도는 ${J(alt.name, '이면', '면')} 준비 시간이 ${f1(alt.p.wind)}초로 줄고 더 정확합니다.` : '차기 전에 첫 터치로, 또는 ' + H.turn + ' 골반을 받는 동료 쪽으로 먼저 돌려 두세요.');
        else if (k.shift && k.press.d < 5) B('foot', 1.1, k.t, '공을 다른 발로 옮기느라 늦었습니다', `공은 ${FOOT[k.ballFoot].ko} 앞에 있었는데 ${ko}로 찼습니다. 옮기는 0.3초 동안 압박이 ${f1(k.press.d)}m 까지 붙었습니다.`, `다음 패스를 ${ko}로 할 생각이라면 첫 터치부터 ${ko} 앞에 놓으세요.`);
        else if (k.fit > 0.95 && !k.shift && Math.abs(phi) >= 18) G('foot', k.foot === 'L' ? 1.35 : 1, k.t, `각도에 맞는 발(${ko})을 썼습니다`, `몸 기준 ${dir}의 동료에게 ${ko}로 바로 연결했습니다. 준비 시간은 ${f1(k.wind)}초였습니다.`);
        /* 5. 선택 */
        const best = k.opts[0], mine = k.mine;
        if (mine && best) {
          const gap = best.score - mine.score, same = best.rec === mine.rec;
          S.choice.push(clamp(100 - gap * 190, 5, 100));
          if (!same && gap > 0.13) {
            const lateSee = W.P[best.rec].lab, why = [];
            if (best.packed > mine.packed) why.push(`상대 ${best.packed}명을 뒤에 남기는 길`);
            if (best.p > mine.p + 0.12) why.push(`더 안전한 길(예상 성공 ${pct(best.p)} 대 ${pct(mine.p)})`);
            if (best.space > mine.space + 2) why.push(`받은 뒤 ${f1(best.space)}m 의 여유`);
            /* 고를 수 없었던 것과 고르지 않은 것은 다르다. 정한 순간 3초 안에 보지 못한 동료였으면 선택이 아니라 확인의 문제다 */
            const to = W.P[best.rec], side = best.to ? sideKo(wrap(Math.atan2(best.to.z - k.z, best.to.x - k.x) - k.yaw)) : '';
            if (!W.scene && k.miss.includes(best.rec)) B('scan', 1.6 + gap * 2, k.t, '못 본 더 좋은 동료가 있었습니다', `${eun(lateSee)} ${side ? side + '에서 ' : ''}${why.length ? why[0] + (has(why[0].slice(-1)) ? '이' : '가') + ' 있는' : '더 나은'} 선택이었는데, 줄 곳을 정하기 전 3초 동안 그쪽을 보지 않았습니다.`, `공이 오는 동안 그쪽 어깨 너머를 한 번 보세요(${H.scan}). 본 동료만 패스 안내에 나옵니다.`);
            else B('choice', 1.4 + gap * 2, k.t, `${i(lateSee)} 더 좋은 선택이었습니다`, `${nm(k.target)}에게 준 순간 ${eun(lateSee)} ${why.length ? why.join(', ') + (has(why[why.length - 1].slice(-1)) ? '이' : '가') + ' 있었습니다.' : best.prog > mine.prog + 3 ? '더 앞쪽에서 열려 있었습니다.' : '성공 가능성과 받은 뒤 여유를 함께 보면 조금 더 나은 길이었습니다.'}`, best.kind === 'long' ? '오른발 롱킥으로 닿을 수 있는 거리였습니다.' : '받기 전에 이 동료의 위치를 미리 확인해 두세요.');
          } else if (gap < 0.05 && e && e.kind === 'ok') G('choice', 1.05 + mine.packed * 0.12, k.t, '좋은 선택이었습니다', `그 순간의 선택지 ${k.opts.length}개 가운데 ${same ? '가장 좋은' : '가장 좋은 길에 가까운'} ${nm(k.target)} 쪽을 골랐습니다.`);
          /* 막혔을 때 뒤나 옆으로 돌린 것도 좋은 판단이다 */
          const fwdBest = k.opts.filter(o => o.packed >= 1 && o.p > 0.62).length;
          if (e && e.kind === 'ok' && k.press.d < 7 && mine.packed === 0 && mine.prog < 4 && mine.p > 0.75 && !fwdBest) G('choice', 1.5, k.t, '무리하지 않고 돌렸습니다', `앞으로 가는 길이 모두 막힌 순간에 ${nm(k.target)}에게 돌려 공을 지켰습니다. 앞이 막혔을 때 다시 시작하는 것도 빌드업입니다.`);
          if (k.miss.includes(k.target)) B('scan', 1.2, k.t, '보지 않고 준 패스', k.seen > k.t ? `${eul(nm(k.target))} 한 번도 보지 않고 찼습니다.` : `${eul(nm(k.target))} 마지막으로 본 것이 ${f1(k.seen)}초 전이었습니다.`, '차기 직전에 받는 동료를 한 번 더 보세요.');
        }
        /* 줄 동료를 정한 때. 공이 닿기 전에 정하면 압박이 붙기 전에 나간다 */
        if (k.lead != null) {
          leads.push(k.lead); if (k.lead > 0.3 && e && e.kind === 'ok') G('choice', 1.15 + Math.min(0.4, k.lead * 0.25), k.t, '받기 전에 줄 곳을 정했습니다', `공이 닿기 ${f1(k.lead)}초 전에 ${nm(k.target)} 쪽으로 정해 두었습니다.`);
          else if (k.lead < -1.2 && k.press.d < 7) B('choice', 1.25, k.t, '받고 나서야 줄 곳을 정했습니다', `받은 지 ${f1(-k.lead)}초 뒤에 정했고, 그때 압박이 ${f1(k.press.d)}m 까지 와 있었습니다.`, '공이 오는 동안 본 동료 가운데 하나를 미리 정해 두세요. 패스를 미리 눌러 두면 받자마자 나갑니다.');
        }
        /* 6. 결과 */
        if (e) {
          if (e.kind === 'ok') {
            S.exec.push(clamp(78 + e.packed * 6 - (e.space < 2 ? 25 : 0), 10, 100));
            if (e.packed >= 3) G('exec', 1.8 + e.packed * 0.15, k.t, `상대 ${e.packed}명을 뒤에 남긴 패스`, `${nm(e.p)}에게 연결한 ${ko} ${what} 하나로 공보다 앞에 있던 상대 ${e.packed}명이 공 뒤로 밀려났습니다.`);
            else if (e.packed >= 1) G('exec', 1.0 + e.packed * 0.15, k.t, '앞으로 나가는 패스를 연결했습니다', `${nm(e.p)}에게 준 패스로 상대 ${e.packed}명이 공보다 뒤에 남았습니다.`);
            if (e.space < 2.2 && W.result && W.result.kind === 'turnover' && W.result.t - e.t < 3) B('exec', 1.6, k.t, '압박받는 동료에게 준 패스', `${eun(nm(e.p))} 받는 순간 상대가 ${f1(e.space)}m 옆에 있었고 곧 공을 잃었습니다.`, '받는 동료 옆의 상대까지 보고, 붙어 있으면 다른 길을 고르세요.');
          } else if (['int', 'deflect', 'duel', 'spill', 'out', 'offside', 'none'].includes(e.kind)) {
            S.exec.push(e.kind === 'duel' || e.kind === 'spill' ? 40 : 15);
            const m = mine ? mine.margin : 0;
            /* 갈 곳이 없을 때 멀리 걷어낸 것은 센터백의 맞는 판단이다 */
            const clear = k.kind === 'long' && k.press.d < 3.2 && e.x > -5 && !k.opts.some(o => o.kind !== 'long' && o.p > 0.6);
            if (clear) G('choice', 1.7, k.t, '걷어낸 것도 맞는 판단이었습니다', `압박이 ${f1(k.press.d)}m 까지 붙었고 짧게 줄 안전한 길이 없었습니다. 공은 넘겨줬지만 우리 골문에서 멀리 보냈습니다.`);
            const w = clear ? 0.8 : 2.3;
            if (e.kind === 'out') B('exec', w, k.t, '패스가 밖으로 나갔습니다', `${ko} ${J(what, '이', '가')} 라인을 넘었습니다.`, '터치라인 쪽 동료에게는 발 앞이 아니라 안쪽 발에 맞춰 주세요.');
            else if (e.kind === 'offside') B('exec', w, k.t, '오프사이드', `차는 순간 ${i(nm(e.p))} 상대 뒷줄보다 앞서 있었습니다.`, '침투하는 동료가 출발하는 순간에 맞춰 차거나, 한 박자 먼저 차세요.');
            else if (e.kind === 'spill') B('exec', 1.7, k.t, '받는 동료가 몸싸움에서 밀렸습니다', `${eun(nm(k.target))} 상대가 ${f1(e.space)}m 에 붙은 채 공을 받았습니다.`, '상대가 등 뒤에 붙은 동료에게는 상대의 반대쪽 발로 주거나 다른 길을 고르세요.');
            else if (e.kind === 'duel') B('exec', 1.5, k.t, '공중볼 경합이 됐습니다', '떨어지는 자리에 상대가 함께 있었습니다.', '롱킥은 상대와 거리가 있는 쪽, 달려 들어갈 수 있는 앞 공간을 노리세요.');
            else {
              const why = k.fit < 0.6 ? `몸과 ${ko}의 각도가 맞지 않아 패스가 느리고 부정확했습니다.` : k.wind > 0.5 ? `차기까지 ${f1(k.wind)}초가 걸려 상대가 방향을 읽었습니다.` : mine && mine.p < 0.6 ? `차는 순간 이미 패스길에 상대가 있었습니다(예상 성공 ${pct(mine.p)}).` : k.kind === 'long' ? '떨어지는 자리에 상대가 먼저 도착했습니다.' : m < 0.35 ? '상대가 한두 걸음이면 닿는 길이었습니다.' : '패스 방향이 조금 벗어나며 상대에게 걸렸습니다.';
              B('exec', w, k.t, k.target >= 0 ? `${nm(k.target)}에게 준 패스가 끊겼습니다` : '공간으로 준 패스가 끊겼습니다', why, best && mine && best.rec !== mine.rec ? `이때 ${eun(nm(best.rec))} 예상 성공 ${pct(best.p)}로 열려 있었습니다.` : '한 박자 빨리 차거나, 상대를 한쪽으로 끌어낸 뒤 반대로 보내세요.');
            }
          }
        }
        /* 능력표: 내 능력으로 될 거리였나 */
        if (k.mis) B('exec', 2.1, k.t, '빗맞았습니다', `${ko} ${what}의 능력표 정확도에서 나온 실수입니다. 공이 짧고 엉뚱한 쪽으로 갔습니다.`, '정확도가 낮은 패스는 압박이 없고 받을 동료 둘레가 비었을 때만 쓰세요.');
        if (k.chance != null && k.chance < 0.4 && e && e.kind !== 'ok') B('choice', 1.7, k.t, '내 능력으로는 먼 패스였습니다', `${ko} ${what} ${Math.round(k.dist)}m 는 능력표로 ${pct(k.chance)}짜리입니다.`, '더 가까운 동료에게 주거나, 받기 전에 한두 걸음 다가가 거리를 줄이세요.');
        /* 7. 패스한 뒤 다시 도와줄 자리로 */
        if (v.after != null && v.after >= 0) {
          if (v.after > 8) B('after', 0.95, k.t + 2.6 < (W.result ? W.result.t : 99) ? k.t + 2.6 : k.t, '패스하고 멈춰 있었습니다', `패스한 지 2.6초 뒤에도 뒤를 받칠 자리에서 ${f1(v.after)}m 떨어져 있었습니다.`, '주고 나면 바로 움직여, 다시 받을 수 있고 뒤도 지킬 수 있는 자리로 가세요.');
          else if (v.after < 4 && k.kind !== 'long') G('after', 0.6, k.t, '패스한 뒤 다시 자리를 잡았습니다', '주고 나서 바로 뒤를 받칠 자리로 돌아가, 막히면 다시 받을 수 있었습니다.');
        }
        if (k.hold > 3 && k.press.d < 5) B('choice', 1.2, k.t, '공을 오래 가지고 있었습니다', `받고 나서 ${f1(k.hold)}초 동안 갖고 있는 사이 압박이 ${f1(k.press.d)}m 까지 왔습니다.`, '앞이 비면 몰고 나가 상대를 끌어내고, 압박이 다가오면 닿기 전에 열린 길로 내주세요. 터치 수보다 압박이 닿는 시간이 기준입니다.');
      } else if (e && e.kind === 'tackled') {
        const h = r ? e.t - r.t : 0, ps = e.side < 0 ? 'L' : 'R';
        S.exec.push(5); S.choice.push(20);
        const why = r && r.heavy ? '길어진 첫 터치를 상대가 먼저 건드렸습니다.' : e.wind && e.turn > 4 ? `${FOOT[e.windFoot].ko}로 차려고 몸을 돌리는 사이에 뺏겼습니다.` : e.wind && e.shift ? `공을 ${FOOT[e.windFoot].ko}로 옮기는 사이에 뺏겼습니다.` : e.ballFoot === ps && Math.abs(e.side) < 110 * DEG ? `상대가 ${sideKo(e.side)}에서 왔는데 공도 그쪽 발(${FOOT[ps].ko}) 앞에 있었습니다.` : r && r.press.t < 0.8 ? '받는 순간 이미 압박이 거의 도착해 있었습니다.' : '압박이 올 때까지 공을 가지고 있었습니다.';
        B('touch', 2.6, e.t, '공을 뺏겼습니다', `받은 지 ${f1(h)}초 만이었습니다. ${why}`, r && r.press.t < 0.9 ? '압박이 가까우면 ' + H.one + ' 한 번에 내주는 것도 방법입니다.' : '공을 상대에게서 먼 발에 두고, 몸을 상대와 공 사이에 넣으세요.');
      }
      if (!r && !k) {
        const cut = W.result && W.result.kind === 'turnover';
        B('touch', 1.8, W.result ? W.result.t : v.t0, '나에게 오던 패스가 닿지 못했습니다', cut ? '공이 굴러오는 동안 상대가 먼저 닿았습니다.' : '공이 오는 길에 있지 않아 받지 못했습니다.', '패스가 출발하면 제자리에서 기다리지 말고 공 쪽으로 한두 걸음 마중 나가세요.');
      }
      if (e) moments.push({ t: e.t, kind: 'res', n, label: e.kind === 'ok' ? (n + 1) + '번째 연결' : (n + 1) + '번째 ' + ({ int: '차단', deflect: '굴절', tackled: '뺏김', out: '아웃', duel: '경합', spill: '놓침', offside: '오프사이드' }[e.kind] || '결과') });
    });

    const res = W.result || { kind: 'hold', by: -1, t: W.t }, last = inv[inv.length - 1];
    const lk = last && last.kick, lr = last && last.res;
    let title, line, tone = 'mid';
    if (res.kind === 'success') { title = '빌드업 성공'; tone = 'good'; const who = res.by === W.user.i ? '내가' : i(nm(res.by) || '동료'); line = res.behind >= 6 ? `${who} 상대 앞줄과 중간 줄(${res.behind}명)을 지나온 자리에서 공을 잡았습니다.` : `${who} 상대 진영 ${Math.round(res.x)}m 지점까지 나아가 공을 잡았습니다. 상대 ${res.behind}명이 공보다 뒤에 있습니다.`; }
    else if (res.kind === 'turnover') {
      tone = 'bad'; title = '공을 잃었습니다';
      if (!last) line = '내가 공을 받기 전에 끝난 시퀀스입니다.';
      else if (lr && lr.kind === 'tackled') line = '내가 공을 가진 상태에서 뺏겼습니다.';
      else if (lk && lr && lr.kind !== 'ok') line = '내 패스가 상대에게 넘어갔습니다.';
      else line = `내 패스는 연결됐고, ${lr ? f1(res.t - lr.t) + '초 뒤 ' : ''}동료가 공을 잃었습니다.`;
      const gd = Math.round(BU.hyp(res.x + 52.5, res.z));
      line += res.x < -20 && Math.abs(res.z) < 24 ? ` 우리 골문까지 ${gd}m, 바로 실점으로 이어질 수 있는 자리였습니다.` : res.x > 0 ? ' 상대 진영이라 수비로 돌아설 시간은 있는 자리였습니다.' : '';
    } else if (res.kind === 'out') { title = '공이 나갔습니다'; tone = 'bad'; line = '라인을 벗어나 시퀀스가 끝났습니다.'; }
    else if (res.kind === 'offside') { title = '오프사이드'; tone = 'bad'; line = '뒷공간을 노렸지만 출발이 빨랐습니다.'; }
    else { title = '점유 유지'; line = '공은 지켰지만 상대 진영으로 나아가지는 못했습니다.'; }

    const scene = W.scene ? reviewScene(W) : null;
    if (scene) {
      for (const L of [good, bad]) for (let q = L.length - 1; q >= 0; q--) if (L[q].cat === 'choice' || L[q].cat === 'after') L.splice(q, 1);       // 누구에게 줄지, 어디로 갈지는 코치가 정했다
      const ok = scene.filter(x => x.ok).length; tone = res.kind === 'success' ? 'good' : 'bad'; title = res.kind === 'success' ? (ok === scene.length ? '패턴 완성' : '끝까지 갔지만 어긋난 곳이 있습니다') : '패턴이 끊겼습니다'; line = `확인한 ${scene.length}가지 가운데 ${ok}가지를 감독/코치가 그린 대로 했습니다.`; }
    if (leads.length) line += ` 줄 곳을 정한 때는 ${leads.map(v => v > 0.05 ? `공이 닿기 ${f1(v)}초 전` : v > -0.05 ? '공이 닿는 순간' : `받고 ${f1(-v)}초 뒤`).join(', ')}입니다.`;
    const pick = (L, n) => { const seen = {}, out = []; L.sort((a, b) => b.w - a.w); for (const x of L) { const key = x.title; if (seen[key] || (seen['c' + x.cat] || 0) >= 2) continue; seen[key] = 1; seen['c' + x.cat] = (seen['c' + x.cat] || 0) + 1; out.push(x); if (out.length === n) break; } return out; };
    const scores = {}; for (const k in S) scores[k] = S[k].length ? Math.round(avg(S[k])) : null;
    const foot = { L: { trap: 0, pass: 0, ok: 0 }, R: { trap: 0, pass: 0, ok: 0 } };
    let scans = 0, recs = 0;
    for (const v of inv) {
      if (v.rec) { recs++; scans += v.scans; if (!v.rec.one) foot[v.rec.foot].trap++; }
      if (v.kick) { foot[v.kick.foot].pass++; if (v.res && v.res.kind === 'ok') foot[v.kick.foot].ok++; }
    }
    if (res.t) moments.push({ t: res.t, kind: 'end', n: -1, label: title });
    const def = reviewDef(W);
    if (W.scene) scores.choice = null; if (def) { scores.def = def.score; def.lunges.forEach(l => moments.push({ t: l.t, kind: 'def', n: -1, label: FOOT[l.foot].ko + (l.ok ? ' 뻗기 성공' : ' 뻗기') })); moments.push({ t: def.t1, kind: 'def', n: -1, label: def.title }); } else scores.def = null;
    moments.sort((a, b) => a.t - b.t);
    return { title, line, tone, kind: res.kind, mates: !!W.scene && BU.Scene.mates(W), good: pick(good, 3), bad: pick(bad, 3), scores, moments, def, scene, stats: { foot, scans, recs, leads, inv: W.inv.length, time: res.t } };
  }

  /* 뺏긴 직후 3~4초. 결과보다 내가 한 일(반응·자리·거리·몸·발 뻗기)을 먼저 본다 */
  function reviewDef(W) {
    const D = W.def; if (!D || !D.out) return null;
    const o = D.out, S = D.S, dur = o.t - D.t0, good = [], bad = [], G = (w, t, title, text) => good.push({ w, t, title, text }), B = (w, t, title, text, fix) => bad.push({ w, t, title, text, fix });
    const late = S.filter(s => s.t > 0.8), part = (L, f) => L.length ? L.filter(f).length / L.length : 0, side = part(late, s => s.gs), up = part(late, s => s.ahead < 0);
    const mine = part(S.filter(s => s.t < 0.75), s => s.role === 'press') > 0.5, hold = S.filter(s => s.gs && s.d > 0.9 && s.d < 3.4 && s.t > 0.5), held = hold.length * 0.1;
    const miss = D.lunges.filter(l => !l.ok), hit = D.lunges.find(l => l.ok), gain = Math.max(0, D.x0 - o.x), H = BU.HINT, r = D.react, base = D.robbed ? 0.3 : 0;
    const inpos = part(S.filter(s => s.t < 1), s => s.dp < 2.2) > 0.6, lag = r == null ? 9 : r - base, late0 = lag > 1.7 && !inpos;

    /* 전환 */
    if (inpos) G(1.1, D.t0 + 0.4, '이미 막을 자리에 있었습니다', '공을 잃는 순간 공과 우리 골문 사이, 막아서거나 받칠 자리에 서 있었습니다.');
    else if (lag <= 1.0) G(1.2, D.t0 + r, '바로 수비로 바꿨습니다', `공을 잃은 지 ${f1(r)}초 만에 막을 자리로 움직였습니다.`);
    else if (late0) B(r == null ? 2.2 : 1.7, D.t0 + 0.8, '뺏긴 뒤 멈춰 있었습니다', r == null ? '수비가 끝날 때까지 막을 자리로 움직이지 않았습니다.' : `막을 자리로 움직이기까지 ${f1(r)}초가 걸렸습니다.`, '잃는 순간에는 아쉬워할 틈이 없습니다. 공과 우리 골문을 잇는 선 위로 먼저 뛰세요.');
    /* 자리: 공과 골문 사이 */
    if (side > 0.6) G(1.5, D.t0 + 1.2, '공과 골문 사이에 섰습니다', `0.8초 뒤부터 ${pct(side)}의 시간을 공과 우리 골문 사이에서 버텼습니다.`);
    else if (up > 0.6 && r != null && dur > 1.6 && !(D.robbed && dur < 2)) B(1.9, D.t0 + 1.2, '상대 뒤를 쫓아갔습니다', `대부분의 시간(${pct(up)})을 공보다 상대 진영 쪽에 있어서, 막는 것이 아니라 따라가는 수비가 됐습니다.`, '공을 향해 뛰지 말고, 공이 갈 곳보다 우리 골문 쪽으로 먼저 뛰어 앞을 막으세요.');
    /* 발 뻗기 */
    if (hit) G(2.2, hit.t, `${FOOT[hit.foot].ko}로 뺏었습니다`, hit.gap >= 0.55 ? `상대가 공을 ${Math.round(hit.gap * 100)}cm 앞으로 쳐 놓은 순간에 뻗어 닿았습니다.` : `공은 아직 상대 발밑에 있었지만, ${f1(hit.d)}m 까지 붙어 발끝이 정확히 닿았습니다.`);
    else if (o.me && o.kind === 'won') G(2, o.t, o.how === 'body' ? '몸으로 막아 뺏었습니다' : '패스길을 읽고 끊었습니다', o.how === 'body' ? '골문 쪽에서 버티고 서 있어 상대가 친 공이 나에게 걸렸습니다.' : '상대가 주려던 길 위에 먼저 서 있었습니다.');
    if (o.me && o.kind === 'block') G(2.2, o.t, '슛을 몸으로 막았습니다', '슛하는 길 위에 서 있었습니다.');
    if (miss.length) {
      const l = miss.slice().sort((a, b) => b.d - a.d)[0], why = l.hid ? '상대 몸이 공을 가린 등 뒤 쪽이었습니다' : l.d > 1.6 ? `공까지 ${f1(l.d)}m 여서 발이 닿지 않는 거리였습니다` : l.ang > 45 ? `공이 몸 정면에서 ${Math.round(l.ang)}° 벗어나 있었습니다` : l.gap < 0.55 ? '공이 아직 상대 발밑에 붙어 있었습니다' : '닿기 직전에 상대가 방향을 바꿨습니다';
      B(1.8 + miss.length * 0.2, l.t, miss.length > 1 ? `발을 ${miss.length}번 헛뻗었습니다` : '성급하게 발을 뻗었습니다', `${why}. 빗나가면 0.6초쯤 묶여 그대로 제쳐집니다.`, '1.4m 안에서 공이 상대 발을 떠날 때만 뻗으세요. 확신이 없으면 늦추기만 해도 동료가 돌아옵니다.');
    } else if (D.cuts > 0 && part(S.filter(s => s.t > D.cutT + 0.3), s => s.gs) < 0.4) B(1.7, D.t0 + D.cutT, '달려들다 제쳐졌습니다', '빠르게 다가가다 상대가 옆으로 치자 멈추지 못했습니다.', '3m 앞에서 속도를 줄이고, 상대가 다가오면 같은 빠르기로 물러나세요.');
    /* 늦추기 */
    if (!hit && held >= 1.2) G(1.7, D.t0 + 1.5, '달려들지 않고 늦췄습니다', `골문 쪽에서 3m 안을 지키며 ${f1(held)}초 동안 막아 세웠습니다.` + (o.back > D.mates0 ? ` 그사이 동료 ${o.back - D.mates0}명이 더 돌아왔습니다.` : ''));
    /* 역할 */
    if (part(late, s => s.two) > 0.3 && !mine) B(1.6, D.t0 + 1.2, '동료와 함께 공으로 갔습니다', '동료가 이미 막고 있는데 나도 공에 붙어 골문 앞이 비었습니다.', '동료가 붙으면 나는 그 뒤 5~10m, 공과 골문 사이를 지키세요.');
    else if (!mine && side > 0.5 && part(late, s => s.dp < 5) > 0.5) G(1.3, D.t0 + 1.5, '동료 뒤를 받쳤습니다', '동료가 공을 막는 동안 그 뒤에서 골문으로 가는 길을 닫았습니다.');

    const who = o.me ? '내가' : o.by >= 0 && W.P[o.by].team === 0 ? i(W.P[o.by].lab) : '우리 팀이', sh = D.shot;
    const T = { won: ['공을 되찾았습니다', `${who} ${f1(dur)}초 만에 다시 가져왔습니다.`], block: ['슛을 막아냈습니다', `${who} 상대의 슛을 막았습니다.`], clear: ['위험이 지나갔습니다', '공이 밖으로 나가 다시 자리를 잡을 수 있게 됐습니다.'], delay: ['상대를 늦췄습니다', `${f1(dur)}초 동안 ${Math.round(gain)}m 만 내주고 앞을 막아 세웠습니다.`], drive: ['밀고 들어왔습니다', `슛은 없었지만 ${f1(dur)}초 동안 ${Math.round(gain)}m 를 내줬습니다.`], danger: ['골문 앞이 열렸습니다', `우리 골문까지 ${Math.round(BU.hyp(o.x + 52.5, o.z))}m, 앞을 막는 사람이 없었습니다.`], shot: [o.how === 'goal' ? '골을 내줬습니다' : '슛을 내줬습니다', sh ? `${f1(sh.t - D.t0)}초 만에 ${Math.round(sh.d)}m 거리에서 슛을 허용했` + (o.how === 'goal' ? '고 골이 됐습니다.' : o.how === 'save' ? '고 골키퍼가 막아 줬습니다.' : '고 빗나갔습니다.') : ''] }[o.kind];
    let sc = 55 + (inpos || lag <= 1.0 ? 12 : late0 ? -18 : 0) + (side - 0.4) * 30 - miss.length * 9 - (D.cuts && !hit ? 6 : 0) + (o.me ? 22 : 0) + clamp(held, 0, 2.5) * 5 + ({ won: 8, block: 4, delay: 10, clear: 3, drive: 0, danger: -8, shot: -10 })[o.kind];
    const top = (L, n) => L.sort((x, y) => y.w - x.w).slice(0, n);
    return { title: T[0], line: T[1] + (mine ? ' 내가 가장 가까운 수비수였습니다.' : ' 동료가 먼저 막아서는 상황이었습니다.'), kind: o.kind, mine, good: top(good, 2), bad: top(bad, 2), score: Math.round(clamp(sc, 5, 100)), t0: D.t0, t1: o.t, lunges: D.lunges };
  }

  /* 코치 패턴: 그림마다 자리를 지켰나, 약속한 동료에게 줬나 */
  function reviewScene(W) {
    const Z = W.scene, L = W.scene.log, K = Z.s, lab = k => BU.Scene.label(K, k), out = [];
    for (const e of L) {
      const n = e.i + '단계: ';
      if (e.kind === 'place') { const ok = !e.late, tip = BU.Scene.say(K, e.back ? e.i - 1 : e.i, W.user.k); out.push({ ok, t: e.t, title: n + (!ok ? '자리에 늦었습니다' : e.d < BU.Scene.IN ? '제때 자리에 있었습니다' : '자리로 제때 가고 있었습니다'), text: (ok && e.d >= BU.Scene.IN ? `공이 떠나는 순간 자리까지 ${f1(e.d)}m 남아 있었지만, 동료가 빨리 준 것이라 늦은 것은 아닙니다.` : `공이 떠나는 순간 감독/코치가 정한 자리에서 ${f1(e.d)}m 떨어져 있었습니다.`) + (tip ? ` “${tip}”` : '') }); }
      else if (e.kind === 'pass') out.push({ ok: e.ok, t: e.t, title: n + (e.ok ? `${lab(e.to)}에게 연결했습니다` : e.want === W.user.k ? `몰고 갈 차례에 ${lab(e.to)}에게 줬습니다` : `${lab(e.want)} 대신 ${lab(e.to)}에게 갔습니다`), text: e.ok ? '약속한 동료가 공을 잡았습니다.' : e.want === W.user.k ? '이 패턴에서는 공을 몰고 가는 것으로 끝납니다.' : `이 패턴에서는 ${lab(e.want)}에게 주기로 했습니다.` });
      else if (e.left > 1.5) { const go = Math.max(0, e.far - e.left), ok = go > e.far / 3; out.push({ ok, t: e.t, title: n + (ok ? `${Math.round(go)}m 몰고 나가다 줬습니다` : '몰고 나가기 전에 줬습니다'), text: ok ? '상대가 나오면 자리에 닿기 전이라도 바로 주는 것이 맞습니다.' : `이 패턴은 ${Math.round(e.far)}m 쯤 몰고 나가 상대를 끌어낸 뒤에 줍니다. 조금 더 몰아 보세요.` }); }
      else out.push({ ok: true, t: e.t, title: n + '공을 몰고 자리까지 갔습니다', text: '약속한 자리까지 공을 가지고 갔습니다.' });
    }
    const R = W.result, F = Z.fail, no = (title, text) => out.push({ ok: false, t: F ? F.t : R.t, title: `${F ? F.i : Z.i + 1}단계: ${title}`, text });
    if (R && R.kind !== 'success' && !(F && F.kind === 'pass')) {
      const n = BU.Scene.next(Z), me = W.user, h = W.P[Z.holder], free = BU.Scene.mates(W) ? ' 동료끼리 주고받던 중이라 기록에는 넣지 않습니다.' : '';
      if (F) no(F.to === me.k ? `${lab(F.want)}에게 가는 공을 내가 잡았습니다` : `${lab(F.want)} 대신 ${lab(F.to)}에게 갔습니다`, F.to === me.k ? '동료끼리 주고받을 차례입니다. 패스길에서 비켜 서세요.' : '동료의 패스가 다른 동료에게 갔습니다.' + free);
      else if (!n) out.push({ ok: false, t: R.t, title: `마지막에 받은 공을 잃었습니다`, text: `${i(h.user ? '내' : lab(h.k))} 받았지만 바로 ${R.kind === 'turnover' ? '뺏겼습니다' : '놓쳤습니다'}.` + free });
      else if (R.kind === 'hold' && R.by === me.i) no('공을 너무 오래 갖고 있었습니다', n.b === me.k ? '흰 원까지 몰고 나갔어야 합니다.' : `${lab(n.b)}에게 줄 차례였습니다.`);
      else no('여기서 끊겼습니다', `${n.b === me.k ? h.user ? '몰고 가는 중에 공을 잃었습니다.' : '나에게 공이 닿지 못했습니다.' : `${lab(n.b)}에게 공이 닿지 못했습니다.`}` + free);
    }
    return out;
  }
  function what0(k) { return k.kind === 'long' ? '롱킥' : '패스'; }
  function frameAt(W, t) { let b = null; for (const f of W.frames) { if (f.t > t + 0.05) break; b = f; } return b || W.frames[0]; }

  /* 조작 안내 문구. 컴퓨터에서는 main.js 가 글쇠 이름으로 바꾼다 */
  BU.HINT = { scan: '원을 휙 쓸기, 움직이는 중이면 오른손 [보기] 버튼', turn: '[돌기]를 눌러', trap: '[터치]를 눌러', one: '공이 오기 전에 패스 버튼을 눌러' };
  BU.review = review; BU.reviewDef = reviewDef; BU.josaI = i; BU.frameAt = frameAt; BU.CATS = { scan: '주변 확인', body: '몸의 방향', touch: '첫 터치', foot: '발 선택', choice: '판단', exec: '패스 결과', def: '뺏긴 뒤 수비' };
  if (typeof module !== 'undefined') module.exports = BU;
})(typeof globalThis !== 'undefined' ? globalThis : this);
