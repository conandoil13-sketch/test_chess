// 이동관리국 통행 심사 장면.
import { scanPiece, preloadRecognizer } from '../../assets/recognition/recognize.js';
import { canMove, RANK_KO, RANK_EN, RULE_TEXT } from './rules.js';
import { createOfficer } from './officer.js';
import { createBooth, createCounter, createSign } from './booth.js';
import { N } from './world.js';
import { createNave } from './nave.js';
import { createLanterns } from './lanterns.js';
import { createTerminal } from './terminal.js';
import { spriteURL } from './sprites.js';

const coord = p => `(${p.x + 1}, ${p.y + 1})`;
const vec = (a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y;
  const parts = [];
  if (dx) parts.push(`${dx > 0 ? '→' : '←'}${Math.abs(dx)}`);
  if (dy) parts.push(`${dy < 0 ? '↑' : '↓'}${Math.abs(dy)}`);
  return parts.join('  ') || '—';
};

export function createInspection({ sfx }) {
  const root = document.querySelector('#inspection');
  const $ = s => root.querySelector(s);
  const paper = $('#paper'), stamp = $('#stamp'), log = $('#scan-log'), video = $('#cam-video');
  const camBtn = $('#cam-btn'), checkBtn = $('#check-btn'), cancelBtn = $('#cancel-btn');
  const lineEl = $('#officer-line'), state = $('#screen-state'), verdictEl = $('#screen-verdict');
  const banner = $('#banner'), inner = $('.insp-inner');
  // 홀 배경: 평소엔 하늘인 척하는 스테인드글라스, 판정에 따라 초록/빨강으로 켜진다
  const hallState = () => root.classList.contains('approved') ? 'approved' : root.classList.contains('denied') || root.classList.contains('exile') ? 'denied' : root.classList.contains('scanning') ? 'scanning' : 'idle';
  let hall = null, lanterns = null;
  // 라이트: 3배 해상도, 30fps, 김 효과 끔
  // 홀 배경과 같은 도트 격자(화면 px/도트, 정수)
  const hallScale = () => { const c = $('#hall-nave'); const k = c.width ? parseFloat(c.style.width) / c.width : 0; return k || Math.max(2, Math.round(innerHeight / 235)); };
  const shown = () => !root.hidden;
  createOfficer($('#officer'), { theme: 'black', zoom: hallScale, isActive: shown, getMood: hallState, fps: 30, vapor: false });
  createBooth($('.booth'), { getMood: hallState, isActive: shown, getScale: hallScale, officer: $('#officer') });
  createCounter($('.counter'), { getScale: hallScale, isActive: shown, getMood: hallState });
  createSign($('.sign'), { getScale: hallScale, isActive: shown, getMood: hallState, booth: $('.booth') });
  createTerminal($('.device'), { root, getScale: hallScale, isActive: shown });

  let req = null, resolve = null, busy = false, stream = null, camReq = 0, timers = [], typing = null;
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));

  function say(text) {
    clearInterval(typing);
    let i = 0;
    lineEl.textContent = '';
    typing = setInterval(() => {
      lineEl.textContent = text.slice(0, ++i);
      if (i % 2) sfx.tick();
      if (i >= text.length) clearInterval(typing);
    }, 32);
  }

  function stopCam() {
    camReq++;
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
    video.srcObject = null;
    video.hidden = true;
    root.classList.remove('cam-live');
  }

  async function startCam() {
    if (!resolve || busy || stream || req.mode !== 'camera') return;
    const id = ++camReq;
    if (!navigator.mediaDevices?.getUserMedia) { state.textContent = '이 브라우저에서는 카메라를 쓸 수 없습니다'; return; }
    camBtn.disabled = true;
    preloadRecognizer();
    state.textContent = '카메라 권한을 확인해 주세요';
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false })   // 라이트: 모델 입력이 224px라 낮은 해상도로 충분하다;
      if (id !== camReq || !resolve) { s.getTracks().forEach(t => t.stop()); return; }
      stream = s;
      video.srcObject = s;
      video.hidden = false;
      root.classList.add('cam-live');
      await video.play();
      if (id !== camReq) return;
      checkBtn.disabled = false;
      state.textContent = '말 하나의 전체 윤곽을 테두리에 맞춰 주세요';
    } catch (e) {
      if (id !== camReq) return;
      stopCam();
      camBtn.disabled = false;
      state.textContent = e.name === 'NotAllowedError' ? '카메라 권한이 거부되었습니다 · 다시 연결해 주세요' : '카메라 연결 실패 · 다시 연결해 주세요';
    } finally {
      if (id === camReq) camBtn.disabled = false;
    }
  }

  function drawMap(from, to) {
    const cv = $('#p-map'), c = cv.getContext('2d'), k = cv.width / N;
    c.fillStyle = '#e6dcc2'; c.fillRect(0, 0, cv.width, cv.height);
    c.fillStyle = 'rgba(60,45,30,.16)';
    for (let i = 0; i <= N; i++) { c.fillRect(i * k, 0, 1, cv.height); c.fillRect(0, i * k, cv.width, 1); }
    c.strokeStyle = '#2b241a'; c.lineWidth = 2; c.setLineDash([4, 3]);
    c.beginPath(); c.moveTo((from.x + 0.5) * k, (from.y + 0.5) * k); c.lineTo((to.x + 0.5) * k, (to.y + 0.5) * k); c.stroke();
    c.setLineDash([]);
    c.fillStyle = '#2b241a'; c.fillRect(from.x * k + 1, from.y * k + 1, k - 2, k - 2);
    c.strokeStyle = '#b3242f'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(to.x * k + 1, to.y * k + 1); c.lineTo(to.x * k + k - 1, to.y * k + k - 1);
    c.moveTo(to.x * k + k - 1, to.y * k + 1); c.lineTo(to.x * k + 1, to.y * k + k - 1); c.stroke();
  }

  function prepare(r) {
    restoreTexts();
    req = r;
    camBtn.disabled = false;
    $('.device-note').textContent = r.mode === 'camera' ? '인식한 말의 행마법으로 이번 이동을 심사합니다.' : 'NFC 태그 시뮬레이션';
    root.dataset.mode = r.mode;
    root.classList.remove('scanning', 'approved', 'denied', 'done', 'cam-live', 'identified');
    paper.classList.remove('fly');
    stamp.className = 'stamp';
    stamp.innerHTML = '';
    banner.className = 'banner';
    verdictEl.textContent = '';
    log.textContent = '';
    lineEl.textContent = '';
    $('#queue-no').textContent = String(r.no).padStart(3, '0');
    $('#paper-no').textContent = 'No. ' + String(r.no).padStart(4, '0');
    $('#p-rank').textContent = r.mode === 'camera' ? '말 인식 대기' : `${RANK_KO[r.rank]} · ${RANK_EN[r.rank]}`;
    $('#p-mode').textContent = r.mode === 'camera' ? '카메라 이미지 인식' : 'NFC 통행증';
    $('#p-from').textContent = `${coord(r.from)} ${r.fromLabel}`;
    $('#p-to').textContent = `${coord(r.to)} ${r.toLabel}`;
    $('#p-vec').textContent = vec(r.from, r.to);
    drawMap(r.from, r.to);
    state.textContent = r.mode === 'camera' ? '카메라를 연결해 주세요' : '통행증을 장치에 대 주세요';
    checkBtn.textContent = r.mode === 'camera' ? '인식 실행' : '태그 · 검사 실행';
    checkBtn.disabled = true;
    cancelBtn.disabled = true;
    root.hidden = false;
    if (!hall) { hall = createNave($('#hall-nave'), { scene: 'hall', getState: hallState }); lanterns = createLanterns($('#hall-lanterns'), hallState); }
    else { hall.start(); lanterns.start(); }
  }

  function enter() {
    paper.classList.add('fly');
    later(() => sfx.paper(), 120);
    later(() => say('다음 분. 통행증을 확인하겠습니다.'), 500);
    later(() => { checkBtn.disabled = req.mode === 'camera' && !stream; cancelBtn.disabled = false; (checkBtn.disabled ? camBtn : checkBtn).focus(); }, 900);
    return new Promise(res => { resolve = res; });
  }

  async function check() {
    if (busy || !resolve || (req.mode === 'camera' && !stream)) return;
    busy = true;
    checkBtn.disabled = true;
    cancelBtn.disabled = true;
    root.classList.add('scanning');
    if (req.mode === 'camera') {
      cancelBtn.disabled = false;
      state.textContent = '말 인식 중 · 움직이지 마세요';
      const id = camReq;
      try {
        const r = await scanPiece(video, $('.reticle'));
        if (id !== camReq) return;
        req.rank = r.rank;
        cancelBtn.disabled = true;
        $('#p-rank').textContent = RANK_KO[r.rank] + ' · ' + RANK_EN[r.rank];
        // 판정 전에 인식 결과를 한 번 크게 보여 준다
        root.classList.remove('scanning');
        root.classList.add('identified');
        $('.screen-id b').textContent = RANK_KO[r.rank];
        $('.screen-id span').textContent = `${RANK_EN[r.rank]} · 인식 ${Math.round(r.p * 100)}%`;
        state.textContent = RANK_KO[r.rank] + ' 인식';
        sfx.scan();
        say(`인식 결과, ${RANK_KO[r.rank]}입니다.`);
        await new Promise(res => later(res, 1600));
        if (id !== camReq) return;
        root.classList.remove('identified');
        root.classList.add('scanning');
      } catch (error) {
        if (id !== camReq) return;
        // 인식이 확실하지 않으면 판정하지 않고 다시 찍게 한다 (거절로 세지 않음)
        state.textContent = error.retry ? '재검사 · ' + error.message : error.message;
        if (error.retry) say('잘 보이지 않습니다. 다시 비춰 주십시오.');
        busy = false;
        root.classList.remove('scanning');
        checkBtn.disabled = false;
        return;
      }
    }
    say(req.mode === 'camera' ? '인식한 말의 이동 규정을 확인합니다.' : '통행증 신호를 읽고 있습니다.');
    const id = Math.floor(Math.random() * 0xffff).toString(16).toUpperCase().padStart(4, '0');
    const lines = req.mode === 'camera'
      ? ['> 영상 프레임 수집 ...', '> 기물 윤곽 확인 ...', `> 계급 분류: ${RANK_EN[req.rank]}`, `> 이동 벡터 ${vec(req.from, req.to)}`, `> 규정 대조: ${RULE_TEXT[req.rank]}`, '> 판정 산출 ...']
      : ['> 통행증 신호 감지', `> 태그 ID 0x${id}`, `> 신원 대조: ${RANK_EN[req.rank]}`, `> 이동 벡터 ${vec(req.from, req.to)}`, `> 규정 대조: ${RULE_TEXT[req.rank]}`, '> 판정 산출 ...'];
    log.textContent = '';
    lines.forEach((l, i) => later(() => { log.textContent += l + '\n'; sfx.scan(); }, 260 + i * 330));
    later(() => verdict(canMove(req.rank, req.from, req.to)), 260 + lines.length * 330 + 300);
  }

  function verdict(ok) {
    root.classList.remove('scanning');
    root.classList.add('done', ok ? 'approved' : 'denied');
    stopCam();
    camBtn.disabled = true;
    verdictEl.textContent = ok ? '승인' : '거절';
    state.textContent = ok ? 'PASSAGE GRANTED' : 'PASSAGE DENIED';
    stamp.className = 'stamp ' + (ok ? 'ok' : 'no');
    stamp.innerHTML = ok ? '통행 허가<small>APPROVED</small>' : '통행 불가<small>DENIED</small>';
    void stamp.offsetWidth;
    stamp.classList.add('hit');
    later(() => { sfx.stamp(); inner.classList.remove('shake'); void inner.offsetWidth; inner.classList.add('shake'); }, 150);
    later(() => (ok ? sfx.approve() : sfx.deny()), 320);
    banner.querySelector('b').textContent = ok ? '이동 승인' : '이동 거절';
    banner.querySelector('span').textContent = ok
      ? `${coord(req.to)} 으로 통행을 허가합니다`
      : `${RANK_KO[req.rank]}의 이동 규정(${RULE_TEXT[req.rank]})을 벗어납니다 · 현재 위치에 남습니다`;
    banner.classList.add('show', ok ? 'ok' : 'no');
    say(ok ? '확인되었습니다. 통과하십시오.' : '통행할 수 없습니다. 원위치로 돌아가십시오.');
    later(() => finish(ok), 2600);
  }

  function cancel() {
    if (cancelBtn.disabled || !resolve || root.classList.contains('approved')) return;
    finish(null);
  }

  function finish(v) {
    stopCam();
    timers.forEach(clearTimeout);
    timers = [];
    clearInterval(typing);
    busy = false;
    const r = resolve;
    resolve = null;
    r?.(v);
  }

  function hide() {
    root.hidden = true;
    root.classList.remove('exile');
    restoreTexts();
    hall?.stop();
    lanterns?.stop();
    root.classList.remove('scanning', 'approved', 'denied', 'done');
    inner.classList.remove('shake');
  }

  // ---------- 유배지 사면 심사 ----------
  // 같은 심사 화면을 붉은 경보 상태로 쓴다: 창구에는 간수, 화면에는 규칙 확인 심문, 서류는 유배 판결문.
  // 판결문에는 거절당한 신청이 죄목으로 찍히고, 내 계급이 갈 수 있는 칸을 맞히면 사면 도장이 찍힌다. 재범이면 두 문제.
  const TEXT_SEL = ['.sign b', '.sign span', '.booth-tag', '.officer-line span', '.device-head span:first-child', '.device-note', '#cancel-btn', '.queue span', '.counter-front span',
    '.paper header span', '.paper header b', '.paper footer span', '.paper-map p', ...[0, 1, 2, 3, 4].map(i => `.paper dl > div:nth-child(${i + 1}) dt`)];
  const originals = TEXT_SEL.map(sel => [sel, $(sel)?.innerHTML]);
  const setText = (sel, html) => { const el = $(sel); if (el) el.innerHTML = html; };
  function restoreTexts() { if (root.classList.contains('exile')) return; for (const [sel, html] of originals) setText(sel, html); }
  const quiz = $('#quiz');
  const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c < 11172 && c % 28 ? a : b); };
  let trial = null;

  function drawCharges(list) {
    const cv = $('#p-map'), c = cv.getContext('2d'), k = cv.width / N;
    c.fillStyle = '#d9d3c6'; c.fillRect(0, 0, cv.width, cv.height);
    c.fillStyle = 'rgba(60,40,40,.16)';
    for (let i = 0; i <= N; i++) { c.fillRect(i * k, 0, 1, cv.height); c.fillRect(0, i * k, cv.width, 1); }
    c.strokeStyle = '#8e1f25'; c.lineWidth = 2;
    for (const { from, to } of list) {
      c.setLineDash([4, 3]); c.beginPath(); c.moveTo((from.x + 0.5) * k, (from.y + 0.5) * k); c.lineTo((to.x + 0.5) * k, (to.y + 0.5) * k); c.stroke(); c.setLineDash([]);
      c.fillStyle = '#2b241a'; c.fillRect(from.x * k + 1, from.y * k + 1, k - 2, k - 2);
      c.beginPath(); c.moveTo(to.x * k + 1, to.y * k + 1); c.lineTo(to.x * k + k - 1, to.y * k + k - 1);
      c.moveTo(to.x * k + k - 1, to.y * k + 1); c.lineTo(to.x * k + 1, to.y * k + k - 1); c.stroke();
    }
  }

  function ask() {
    const r = trial.rank, B = 7;
    trial.origin = r === 'pawn' ? { x: 1 + Math.floor(Math.random() * 5), y: 3 + Math.floor(Math.random() * 3) }
      : { x: 2 + Math.floor(Math.random() * 3), y: 2 + Math.floor(Math.random() * 3) };
    quiz.innerHTML = '';
    for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'q' + ((x + y) & 1 ? ' dk' : '');
      b.dataset.x = x; b.dataset.y = y;
      b.setAttribute('aria-label', `(${x + 1}, ${y + 1})`);
      if (x === trial.origin.x && y === trial.origin.y) { b.classList.add('me'); b.disabled = true; b.innerHTML = `<img alt="" src="${spriteURL(r, 'white')}">`; }
      quiz.append(b);
    }
    state.textContent = `${josa(RANK_KO[r], '이', '가')} 갈 수 있는 칸을 고르시오 · ${trial.solved + 1}/${trial.need}`;
    trial.locked = false;
  }

  quiz.addEventListener('click', e => {
    const b = e.target.closest('.q');
    if (!b || b.disabled || !trial || trial.locked || !resolve) return;
    const to = { x: +b.dataset.x, y: +b.dataset.y };
    trial.locked = true;
    if (canMove(trial.rank, trial.origin, to)) {
      b.classList.add('right');
      sfx.approve();
      trial.solved++;
      if (trial.solved >= trial.need) return pardon();
      say('맞았다. 한 문제 더.');
      later(ask, 1100);
    } else {
      b.classList.add('wrong');
      sfx.deny();
      inner.classList.remove('shake'); void inner.offsetWidth; inner.classList.add('shake');
      for (const c of quiz.querySelectorAll('.q')) if (canMove(trial.rank, trial.origin, { x: +c.dataset.x, y: +c.dataset.y })) c.classList.add('hint');
      state.textContent = `규정: ${josa(RANK_KO[trial.rank], '은', '는')} ${RULE_TEXT[trial.rank]}`;
      say('틀렸다. 규정을 다시 읽고 답하라.');
      later(ask, 2400);
    }
  });

  function pardon() {
    root.classList.add('done', 'approved');
    verdictEl.textContent = '사면';
    stamp.className = 'stamp ok';
    stamp.innerHTML = '사면<small>PARDONED</small>';
    void stamp.offsetWidth;
    stamp.classList.add('hit');
    later(() => { sfx.stamp(); inner.classList.remove('shake'); void inner.offsetWidth; inner.classList.add('shake'); }, 150);
    banner.querySelector('b').textContent = '사면 허가';
    banner.querySelector('span').textContent = '승급소에서 가장 먼 출발선에서 처음부터 다시 오릅니다';
    banner.classList.add('show', 'ok');
    say('사면을 허가한다. 출발선으로 돌아가 처음부터 다시 오르라.');
    later(() => finish(true), 2800);
  }

  // rec: { rank, charges: [{ from, to, rank, toLabel }], count, no }
  function prepareTribunal(rec) {
    prepare({ no: rec.no, rank: rec.rank, mode: 'nfc', from: rec.charges[0]?.from || { x: 0, y: 0 }, to: rec.charges[0]?.to || { x: 0, y: 0 }, fromLabel: '', toLabel: '' });
    root.classList.add('exile');
    trial = { rank: rec.rank, need: rec.count > 1 ? 2 : 1, solved: 0, count: rec.count };
    setText('.sign b', '사면 심사소');
    setText('.sign span', 'EXILE TRIBUNAL · CELL BLOCK 03');
    setText('.booth-tag', '간수 · 흑색 룩');
    setText('.officer-line span', '간수');
    setText('.queue span', rec.count > 1 ? 'REPEAT OFFENDER' : 'NOW JUDGING');
    setText('.counter-front span', 'CB-120 / 사면 심사대');
    setText('.device-head span:first-child', '규칙 확인 심문');
    setText('.device-note', '틀리면 규정을 보여 준 뒤 다시 묻습니다');
    setText('#cancel-btn', '감방으로 돌아가기');
    setText('.paper header span', '유배 판결문');
    setText('.paper header b', 'EXILE WRIT');
    setText('.paper footer span', '간수 확인');
    setText('.paper-map p', '무단 이동 기록<small>■ 출발 &nbsp;✕ 도착</small>');
    setText('.paper dl > div:nth-child(1) dt', '유배 대상');
    setText('.paper dl > div:nth-child(2) dt', '판결');
    $('#p-rank').textContent = `${RANK_KO[rec.rank]} · ${RANK_EN[rec.rank]}`;
    $('#p-mode').textContent = rec.count > 1 ? `재범 ${rec.count}회 · 서쪽 부유섬 유배` : '초범 · 서쪽 부유섬 유배';
    const rows = ['#p-from', '#p-to', '#p-vec'];
    rows.forEach((id, i) => {
      const c = rec.charges[i];
      setText(`.paper dl > div:nth-child(${i + 3}) dt`, `죄목 ${i + 1}`);
      $(id).textContent = c ? `${c.from.x + 1},${c.from.y + 1} → ${c.to.x + 1},${c.to.y + 1} 위반` : '—';
    });
    drawCharges(rec.charges);
    state.textContent = '';
    ask();
  }

  function enterTribunal() {
    paper.classList.add('fly');
    later(() => sfx.paper(), 120);
    later(() => say(trial.count > 1 ? '또 왔군. 이번엔 두 문제다. 규정을 증명하면 풀어 주지.' : '판결문을 확인했다. 규정을 증명하면 풀어 주지.'), 500);
    later(() => { cancelBtn.disabled = false; }, 900);
    return new Promise(res => { resolve = res; });
  }

  checkBtn.addEventListener('click', check);
  cancelBtn.addEventListener('click', cancel);
  camBtn.addEventListener('click', startCam);
  window.addEventListener('pagehide', stopCam);

  return { prepare, enter, hide, cancel, prepareTribunal, enterTribunal, isOpen: () => !!resolve, isBusy: () => busy };
}
