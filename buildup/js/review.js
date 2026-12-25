/* 빌드업 시뮬레이터 — 시퀀스 리뷰 (화면을 모른다)
 *
 * sim.js 가 남긴 관여 기록(W.inv)만 읽는다. 잰 것만 말한다:
 *   주변 확인 횟수 · 받을 때 몸 각도 · 잡은 발 · 첫 터치 방향 · 찬 발과 각도 · 그 순간의 다른 선택지.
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
    const good = [], bad = [], S = { scan: [], body: [], touch: [], foot: [], choice: [], exec: [] }, moments = [];
    const nm = k => k >= 0 ? W.P[k].lab : '', H = BU.HINT;
    const G = (cat, w, t, title, text) => good.push({ cat, w, t, title, text });
    const B = (cat, w, t, title, text, fix) => bad.push({ cat, w, t, title, text, fix });

    W.inv.forEach((v, n) => {
      const r = v.rec, k = v.kick, e = v.res;
      if (r) {
        moments.push({ t: r.t, kind: 'rec', n, label: (n + 1) + '번째 받기' });
        const pr = r.press, near = pr.d < 11, up = Math.abs(wrap(r.yaw)) / DEG;
        /* 1. 받기 전 확인 */
        S.scan.push(clamp(v.scans * 32 + (pr.seen < 2 ? 25 : near ? -10 : 15), 5, 100));
        if (v.scans >= 2 && (!near || pr.seen < 2)) G('scan', 1.1 + (near ? 0.4 : 0), r.t, '받기 전에 주변을 봤습니다', `공을 받기 전 5초 동안 ${v.scans}번 고개를 돌렸고` + (near ? `, 압박 오는 상대(${f1(pr.d)}m)를 ${f1(pr.seen)}초 전에 눈에 담았습니다.` : ' 받을 때 주변 상황을 알고 있었습니다.'));
        else if (v.scans === 0) B('scan', 1.5 + (near && pr.seen > 2 ? 0.8 : 0), r.t, '주변을 보지 않고 받았습니다', `받기 전 5초 동안 공만 봤습니다.` + (near && pr.seen > 2 ? ` ${sideKo(wrap(pr.ang - r.look))}에서 오는 압박(${f1(pr.d)}m)이 시야에 없었습니다.` : ''), '패스가 나에게 오기 전, 공이 굴러오는 동안 한 번씩 어깨 너머를 보세요(' + H.scan + ').');
        else if (near && pr.seen > 3) B('scan', 1.3, r.t, '압박이 오는 쪽을 놓쳤습니다', `고개는 돌렸지만 가장 가까운 압박(${f1(pr.d)}m, ${sideKo(wrap(pr.ang - r.look))})은 보지 못한 채 받았습니다.`, '반대쪽 어깨도 한 번 더 확인하세요.');
        /* 2. 몸의 방향 */
        const ahead = W.usList.filter(p => !p.user && p.g !== 'GK'), fr = frameAt(W, r.t);
        const hid = fr ? ahead.filter(p => fr.a[p.i * 3] > r.x - 2 && Math.abs(wrap(Math.atan2(fr.a[p.i * 3 + 1] - r.z, fr.a[p.i * 3] - r.x) - r.yaw)) > 100 * DEG).length : 0;
        if (!r.one) {
          S.body.push(clamp(100 - Math.max(0, up - 65) * 1.15 - (Math.abs(r.src) > 105 * DEG ? 25 : 0), 5, 100));
          if (up <= 78 && Math.abs(r.src) <= 105 * DEG && Math.abs(r.src) > 20 * DEG) G('body', 1.3, r.t, '몸을 열고 받았습니다', `골반이 앞쪽으로 ${Math.round(90 - Math.min(90, up)) > 60 ? '활짝' : '반쯤'} 열려 있어 공과 앞쪽 동료를 함께 볼 수 있었습니다.`);
          else if (up > 95) B('body', 1.7 + hid * 0.12, r.t, '몸이 닫힌 채로 받았습니다', `${Math.abs(r.src) < 35 * DEG ? '공이 온 쪽을 정면으로 보고 받아' : '골반이 우리 골문 쪽으로 돌아간 채 받아'}(앞쪽에서 ${Math.round(up)}° 돌아선 자세)` + (hid ? ` 앞쪽 동료 ${hid}명이 등 뒤에 있었습니다.` : ' 앞으로 이어 가려면 한 번 더 돌아야 했습니다.') + ' 상대는 이 자세를 압박 신호로 삼습니다.', '패스가 오는 동안 ' + H.turn + ' 골반을 미리 돌려, 공과 앞쪽이 함께 보이는 반쯤 열린 자세를 만드세요.');
        }
        /* 3. 잡은 발과 첫 터치 */
        if (!r.one) {
          const ko = FOOT[r.foot].ko, oth = FOOT[r.foot === 'R' ? 'L' : 'R'].ko, from = r.src < 0 ? '왼쪽' : '오른쪽';
          let sc = r.q * 80 + (r.far === true ? 20 : r.far === false ? 0 : 12);
          const toPress = r.touch == null ? null : Math.abs(wrap(r.touch - pr.ang)) / DEG;
          if (toPress != null && pr.d < 9 && toPress < 50) { sc -= 30; B('touch', 1.6, r.t, '첫 터치가 압박 쪽으로 갔습니다', `${f1(pr.d)}m 앞에서 달려오는 상대 쪽으로 공을 밀어 놓았습니다.`, '첫 터치는 압박의 반대쪽, 다음 패스를 할 쪽으로 보내세요.'); }
          else if (toPress != null && pr.d < 11 && toPress > 85) G('touch', 1.4, r.t, '첫 터치로 압박을 벗겼습니다', `${ko}로 상대 반대쪽에 공을 놓아 다음 패스를 할 시간을 벌었습니다.`);
          if (r.heavy) { sc -= 30; B('touch', 1.9, r.t, '첫 터치가 길었습니다', `${ko} 터치가 몸에서 멀리 튀었습니다. ` + (Math.abs(r.src) > 100 * DEG ? '등 뒤에서 오는 공이라 컨트롤이 어려운 자세였습니다.' : r.speed > 13 ? '빠른 패스라 부드럽게 받아야 했습니다.' : '몸과 공의 각도가 맞지 않았습니다.'), '공이 오는 길을 몸의 옆이나 앞에 두고 받으세요.'); }
          else if (r.far === false && r.away) B('touch', 1.5, r.t, `가까운 발(${ko})로 잡아 늦어졌습니다`, `${from}에서 온 공을 ${from} 발로 잡고 반대쪽으로 나가려 해서, 공이 몸 앞을 한 번 가로질러야 했습니다(다음 동작까지 ${f1(r.settle)}초).`, `${from}에서 온 공은 먼 발(${oth})로 받으면 몸이 바로 열립니다.`);
          else if (r.far === true && (r.away || up < 80) && !(toPress != null && pr.d < 9 && toPress < 50)) G('touch', 1.25, r.t, `먼 발(${ko})로 받았습니다`, `${from}에서 온 공을 ${ko}로 흘려 받아 ${from === '왼쪽' ? '오른쪽' : '왼쪽'}으로 바로 전개할 수 있었습니다.`);
          if (r.auto) B('touch', 0.7, r.t, '받을 발을 정하지 않았습니다', `발을 고르지 않아 공에서 가까운 ${ko}로 잡혔습니다.`, '공이 오기 전에 ' + H.trap + ' 잡을 발을 정해 두세요.');
          S.touch.push(clamp(sc, 5, 100));
        } else S.touch.push(clamp(r.q * 90, 20, 100));
      }
      if (k) {
        moments.push({ t: k.t, kind: 'kick', n, label: (n + 1) + '번째 ' + what0(k) + (k.target >= 0 ? ' → ' + nm(k.target) : '') });
        const ko = FOOT[k.foot].ko, phi = Math.round(k.phi / DEG);
        const what = k.kind === 'long' ? '롱킥' : k.kind === 'out' ? '아웃사이드 패스' : '패스';
        const dir = Math.abs(phi) < 15 ? '정면' : (phi < 0 ? '왼쪽' : '오른쪽') + ` ${Math.abs(phi)}°`;
        const altD = k.target >= 0 ? BU.hyp(k.aim.x - k.x, k.aim.z - k.z) : 0;
        /* 같은 순간에 고를 수 있던 다른 발·다른 면. 거리가 닿는 것만 견준다 */
        const alts = k.kind === 'long' ? [] : [['L', 'short', '왼발'], ['R', 'short', '오른발 인사이드'], ['R', 'out', '오른발 아웃사이드']]
          .filter(a => !(a[0] === k.foot && a[1] === k.kind) && altD <= FOOT[a[0]][a[1]].range)
          .map(a => ({ name: a[2], p: kickPlan(a[0], a[1], k.phi, { ballFoot: k.ballFoot, pressDist: k.press.d }) })).sort((a, b) => a.p.wind - b.p.wind);
        const alt = alts.find(a => a.p.fit > k.fit + 0.2 && a.p.wind < k.wind);
        /* 4. 찬 발 */
        S.foot.push(clamp(k.fit * 78 + 22 - (k.shift ? 14 : 0) - (Math.abs(k.turn) > 4 ? 25 : 0), 5, 100));
        if (k.fit < 0.7) B('foot', 1.5 + (e && e.kind !== 'ok' ? 0.9 : 0), k.t, `${ko}로 차기 어려운 각도였습니다`, `몸 기준 ${dir}로 ${ko} ${eul(what)} 해서 준비에 ${f1(k.wind)}초가 걸리고 공도 느려졌습니다.`, alt ? `이 각도는 ${J(alt.name, '이면', '면')} 준비 시간이 ${f1(alt.p.wind)}초로 줄고 더 정확합니다.` : '차기 전에 첫 터치로, 또는 ' + H.turn + ' 골반을 받는 동료 쪽으로 먼저 돌려 두세요.');
        else if (k.shift && k.press.d < 5) B('foot', 1.1, k.t, '공을 다른 발로 옮기느라 늦었습니다', `공은 ${FOOT[k.ballFoot].ko} 앞에 있었는데 ${ko}로 찼습니다. 옮기는 0.3초 동안 압박이 ${f1(k.press.d)}m 까지 붙었습니다.`, `다음 패스를 ${ko}로 할 생각이라면 첫 터치부터 ${ko} 앞에 놓으세요.`);
        else if (k.kind === 'out' && k.fit > 0.95) G('foot', 1.45, k.t, '아웃사이드로 빠르게 연결했습니다', `몸 기준 ${dir}의 동료에게 몸을 돌리지 않고 오른발 바깥쪽으로 줬습니다. 준비 시간은 ${f1(k.wind)}초였습니다.`);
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
            B('choice', 1.4 + gap * 2, k.t, `${i(lateSee)} 더 좋은 선택이었습니다`, `${nm(k.target)}에게 준 순간 ${eun(lateSee)} ${why.length ? why.join(', ') + (has(why[why.length - 1].slice(-1)) ? '이' : '가') + ' 있었습니다.' : best.prog > mine.prog + 3 ? '더 앞쪽에서 열려 있었습니다.' : '성공 가능성과 받은 뒤 여유를 함께 보면 조금 더 나은 길이었습니다.'}`, best.kind === 'long' ? '오른발 롱킥으로 닿을 수 있는 거리였습니다.' : '받기 전에 이 동료의 위치를 미리 확인해 두세요.');
          } else if (gap < 0.05 && e && e.kind === 'ok') G('choice', 1.05 + mine.packed * 0.12, k.t, '좋은 선택이었습니다', `그 순간의 선택지 ${k.opts.length}개 가운데 ${same ? '가장 좋은' : '가장 좋은 길에 가까운'} ${nm(k.target)} 쪽을 골랐습니다.`);
          /* 막혔을 때 뒤나 옆으로 돌린 것도 좋은 판단이다 */
          const fwdBest = k.opts.filter(o => o.packed >= 1 && o.p > 0.62).length;
          if (e && e.kind === 'ok' && k.press.d < 7 && mine.packed === 0 && mine.prog < 4 && mine.p > 0.75 && !fwdBest) G('choice', 1.5, k.t, '무리하지 않고 돌렸습니다', `앞으로 가는 길이 모두 막힌 순간에 ${nm(k.target)}에게 돌려 공을 지켰습니다. 앞이 막혔을 때 다시 시작하는 것도 빌드업입니다.`);
          if (k.seen > 2.5) B('scan', 0.9, k.t, '보지 않고 준 패스', `${eul(nm(k.target))} 마지막으로 본 것이 ${f1(k.seen)}초 전이었습니다.`, '차기 직전에 받는 동료를 한 번 더 보세요.');
        }
        /* 6. 결과 */
        if (e) {
          if (e.kind === 'ok') {
            S.exec.push(clamp(78 + e.packed * 6 - (e.space < 2 ? 25 : 0), 10, 100));
            if (k.firm > 0 && k.pows && k.pows[1] > k.pows[0] + 0.15) G('exec', 2.0, k.t, '강하게 차서 좁은 길을 통과시켰습니다', `보통 세기였다면 예상 성공이 ${pct(k.pows[0])}였던 길을 강한 패스로 ${pct(k.pows[1])}까지 올렸습니다.`);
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
            else if (e.kind === 'spill' && k.firm > 0 && e.space > 2.4) B('exec', 1.8, k.t, '가까운 동료에게 너무 강했습니다', `${eun(nm(k.target))} 빠른 공을 한 번에 잡지 못했습니다. 상대가 붙어 있지도 않았습니다.`, '강한 패스는 먼 동료나 상대 사이를 지날 때 쓰고, 가깝고 열린 동료에게는 보통 세기로 주세요.');
            else if (e.kind === 'spill') B('exec', 1.7, k.t, '받는 동료가 몸싸움에서 밀렸습니다', `${eun(nm(k.target))} 상대가 ${f1(e.space)}m 에 붙은 채 공을 받았습니다.` + (k.firm > 0 ? ' 패스가 강해 한 번에 잡기도 어려웠습니다.' : ''), '상대가 등 뒤에 붙은 동료에게는 상대의 반대쪽 발로 주거나 다른 길을 고르세요.');
            else if (e.kind === 'duel') B('exec', 1.5, k.t, '공중볼 경합이 됐습니다', '떨어지는 자리에 상대가 함께 있었습니다.', '롱킥은 상대와 거리가 있는 쪽, 달려 들어갈 수 있는 앞 공간을 노리세요.');
            else {
              const why = k.fit < 0.6 ? `몸과 ${ko}의 각도가 맞지 않아 패스가 느리고 부정확했습니다.` : k.wind > 0.5 ? `차기까지 ${f1(k.wind)}초가 걸려 상대가 방향을 읽었습니다.` : mine && mine.p < 0.6 ? `차는 순간 이미 패스길에 상대가 있었습니다(예상 성공 ${pct(mine.p)}).` : k.kind === 'long' ? '떨어지는 자리에 상대가 먼저 도착했습니다.' : m < 0.35 ? '상대가 한두 걸음이면 닿는 길이었습니다.' : '패스 방향이 조금 벗어나며 상대에게 걸렸습니다.';
              B('exec', w, k.t, k.target >= 0 ? `${nm(k.target)}에게 준 패스가 끊겼습니다` : '공간으로 준 패스가 끊겼습니다', why, k.pows && k.firm < 1 && k.pows[1] > k.pows[k.firm] + 0.2 ? `같은 길도 ${H.power} 강하게 찼다면 상대보다 먼저 지나갈 수 있었습니다(예상 성공 ${pct(k.pows[k.firm])} → ${pct(k.pows[1])}).` : best && mine && best.rec !== mine.rec ? `이때 ${eun(nm(best.rec))} 예상 성공 ${pct(best.p)}로 열려 있었습니다.` : '한 박자 빨리 차거나, 상대를 한쪽으로 끌어낸 뒤 반대로 보내세요.');
            }
          }
        }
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

    const res = W.result || { kind: 'hold', by: -1, t: W.t }, last = W.inv[W.inv.length - 1];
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

    const pick = (L, n) => { const seen = {}, out = []; L.sort((a, b) => b.w - a.w); for (const x of L) { const key = x.title; if (seen[key] || (seen['c' + x.cat] || 0) >= 2) continue; seen[key] = 1; seen['c' + x.cat] = (seen['c' + x.cat] || 0) + 1; out.push(x); if (out.length === n) break; } return out; };
    const scores = {}; for (const k in S) scores[k] = S[k].length ? Math.round(avg(S[k])) : null;
    const foot = { L: { trap: 0, pass: 0, ok: 0, out: 0 }, R: { trap: 0, pass: 0, ok: 0, out: 0 } };
    let scans = 0, recs = 0;
    for (const v of W.inv) {
      if (v.rec) { recs++; scans += v.scans; if (!v.rec.one) foot[v.rec.foot].trap++; }
      if (v.kick) { foot[v.kick.foot].pass++; if (v.kick.kind === 'out') foot.R.out++; if (v.res && v.res.kind === 'ok') foot[v.kick.foot].ok++; }
    }
    if (res.t) moments.push({ t: res.t, kind: 'end', n: -1, label: title });
    moments.sort((a, b) => a.t - b.t);
    return { title, line, tone, kind: res.kind, good: pick(good, 3), bad: pick(bad, 3), scores, moments, stats: { foot, scans, recs, inv: W.inv.length, time: res.t } };
  }

  function what0(k) { return k.kind === 'long' ? '롱킥' : k.kind === 'out' ? '아웃사이드' : '패스'; }
  function frameAt(W, t) { let b = null; for (const f of W.frames) { if (f.t > t + 0.05) break; b = f; } return b || W.frames[0]; }

  /* 조작 안내 문구. 휴대폰에서는 main.js 가 손가락 조작 문구로 바꾼다 */
  BU.HINT = { scan: 'Z·C 키', turn: 'Q·E 로', trap: '마우스 왼쪽(왼발)·오른쪽(오른발) 버튼으로', one: 'F 를 누른 채 차서', power: '버튼을 길게 눌러' };
  BU.review = review; BU.josaI = i; BU.frameAt = frameAt; BU.CATS = { scan: '주변 확인', body: '몸의 방향', touch: '첫 터치', foot: '발 선택', choice: '판단', exec: '패스 결과' };
  if (typeof module !== 'undefined') module.exports = BU;
})(typeof globalThis !== 'undefined' ? globalThis : this);
