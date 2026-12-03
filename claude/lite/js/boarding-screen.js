// 승급소 탑승장 관문 심사 장면. 이동관리국(inspection.js)과 같은 흐름을 따른다:
//   prepare(req) → enter() → (검사 실행) → 승인 / 거절 → Promise 가 true | false | null 로 끝난다.
// 판정은 boarding-gate.js 의 폰 전용 규칙만 쓰고, 그 상태(idle/checking/granted/denied)가 그대로 아트를 움직인다.
// 카메라 모드(기본)에서는 비춘 말을 이미지 모델로 인식한 계급으로 심사하고, NFC 모드에서는 고른 통행증 계급을 쓴다.
import { scanPiece, preloadRecognizer } from '../../assets/recognition/recognize.js';
import { createBoarding, W, H } from './boarding.js';
import { createBoardingGate, GATE } from './boarding-gate.js';
import { RANK_KO, RANK_EN } from './rules.js';
import { createTerminal } from './terminal.js';

export function createBoardingScreen({ sfx }) {
  const root = document.querySelector('#boarding');
  const $ = s => root.querySelector(s);
  const canvas = $('#boarding-art'), log = $('#bd-log'), lineEl = $('#bd-line');
  const stateEl = $('#bd-state'), verdictEl = $('#bd-verdict'), banner = $('#bd-banner');
  const checkBtn = $('#bd-check'), cancelBtn = $('#bd-cancel'), rankSel = $('#bd-rank');
  const video = $('#bd-video'), camBtn = $('#bd-cam');
  const shown = () => !root.hidden;
  // 이동관리국과 같은 도트 단말 (홀과 비슷한 도트 크기)
  createTerminal($('.device'), { root, getScale: () => Math.max(2, Math.round(innerHeight / 290)), isActive: shown });

  let req = null, resolve = null, busy = false, lastOk = false, timers = [], typing = null;
  let stream = null, camReq = 0, recog = false;
  const camMode = () => req?.mode === 'camera';
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const LOG_MS = 330, LINES = 6;

  // 화면을 빈틈없이 덮는 정수 배율 (가운데 정렬, 넘치는 부분은 잘린다)
  const zoom = () => Math.max(1, Math.ceil(Math.max(innerWidth / W, innerHeight / H)));
  let art = null;

  const gate = createBoardingGate({
    checkMs: 260 + LINES * LOG_MS + 300, holdMs: 2600,
    onChange: (s, r) => {
      if (s === GATE.GRANTED || s === GATE.DENIED) verdict(r);
      else if (s === GATE.IDLE && busy) finish(lastOk);
    },
  });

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
    if (!resolve || busy || stream || !camMode()) return;
    const id = ++camReq;
    if (!navigator.mediaDevices?.getUserMedia) { stateEl.textContent = '이 브라우저에서는 카메라를 쓸 수 없습니다'; return; }
    camBtn.disabled = true;
    preloadRecognizer();
    stateEl.textContent = '카메라 권한을 확인해 주세요';
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });   // 라이트: 모델 입력이 224px라 낮은 해상도로 충분하다
      if (id !== camReq || !resolve) { s.getTracks().forEach(t => t.stop()); return; }
      stream = s;
      video.srcObject = s;
      video.hidden = false;
      root.classList.add('cam-live');
      await video.play();
      if (id !== camReq) return;
      checkBtn.disabled = false;
      checkBtn.focus();
      stateEl.textContent = '탑승할 말을 테두리에 맞춰 주세요';
    } catch (e) {
      if (id !== camReq) return;
      stopCam();
      stateEl.textContent = e.name === 'NotAllowedError' ? '카메라 권한이 거부되었습니다 · 다시 연결해 주세요' : '카메라 연결 실패 · 다시 연결해 주세요';
    } finally {
      if (id === camReq) camBtn.disabled = false;
    }
  }

  function prepare(r) {
    req = r;
    stopCam();
    gate.reset();
    root.dataset.mode = r.mode === 'nfc' ? 'nfc' : 'camera';
    camBtn.disabled = false;
    root.classList.remove('scanning', 'approved', 'denied', 'done', 'cam-live', 'identified');
    banner.className = 'banner';
    verdictEl.textContent = '';
    log.textContent = '';
    lineEl.textContent = '';
    $('#bd-no').textContent = 'No. ' + String(r.no).padStart(4, '0');
    rankSel.value = r.rank;   // 시험용: 다른 계급의 통행증을 내밀어 거절도 볼 수 있다
    rankSel.disabled = false;
    stateEl.textContent = camMode() ? '카메라를 연결해 주세요' : '탑승권을 관문 장치에 대 주세요';
    checkBtn.textContent = camMode() ? '인식 · 탑승 심사' : '탑승 심사';
    $('.device-note').textContent = camMode() ? '승인 조건 · 카메라에 비친 말이 폰(PAWN)이어야 합니다' : '승인 조건 · 폰(PAWN)만 탑승할 수 있습니다';
    checkBtn.disabled = true;
    cancelBtn.disabled = true;
    root.hidden = false;
    if (!art) art = createBoarding(canvas, { theme: r.theme || 'white', zoom, getState: () => gate.state, isActive: shown });
    else art.setTheme(r.theme || 'white');
  }

  function enter() {
    later(() => say('정지. 승급소 탑승 자격을 확인하겠습니다.'), 400);
    later(() => { checkBtn.disabled = camMode() && !stream; cancelBtn.disabled = false; (checkBtn.disabled ? camBtn : checkBtn).focus(); }, 800);
    return new Promise(res => { resolve = res; });
  }

  async function check() {
    if (busy || !resolve || (camMode() && !stream)) return;
    let rank = rankSel.value;
    if (camMode()) {
      busy = recog = true;
      checkBtn.disabled = true;
      root.classList.add('scanning');
      stateEl.textContent = '말 인식 중 · 움직이지 마세요';
      const id = camReq;
      let r;
      try {
        r = await scanPiece(video, $('.reticle'));
      } catch (error) {
        if (id !== camReq) return;
        // 인식이 확실하지 않으면 판정하지 않고 다시 찍게 한다
        stateEl.textContent = error.retry ? '재검사 · ' + error.message : error.message;
        if (error.retry) say('잘 보이지 않습니다. 다시 비춰 주십시오.');
        root.classList.remove('scanning');
        busy = recog = false;
        checkBtn.disabled = false;
        return;
      }
      if (id !== camReq) return;
      rank = r.rank;
      // 판정 전에 인식 결과를 한 번 크게 보여 준다
      recog = false;
      cancelBtn.disabled = true;
      root.classList.remove('scanning');
      root.classList.add('identified');
      $('.screen-id b').textContent = RANK_KO[rank];
      $('.screen-id span').textContent = `${RANK_EN[rank]} · 인식 ${Math.round(r.p * 100)}%`;
      stateEl.textContent = RANK_KO[rank] + ' 인식';
      sfx.scan();
      say(`인식 결과, ${RANK_KO[rank]}입니다.`);
      await new Promise(res => later(res, 1600));
      if (id !== camReq) return;
      root.classList.remove('identified');
      busy = false;
    }
    if (!gate.request({ rank })) return;
    busy = true;
    rankSel.disabled = true;
    stateEl.textContent = '판독 중 ...';
    checkBtn.disabled = true;
    cancelBtn.disabled = true;
    root.classList.add('scanning');
    say(camMode() ? '탑승 자격을 확인합니다.' : '관문을 지나가십시오. 계급을 판독합니다.');
    const id = Math.floor(Math.random() * 0xffff).toString(16).toUpperCase().padStart(4, '0');
    const lines = camMode()
      ? ['> 영상 프레임 수집 ...', '> 기물 윤곽 확인 ...', `> 계급 분류: ${RANK_EN[rank]}`, '> 위치 확인: 세계의 끝', '> 승인 조건: PAWN ONLY', '> 판정 산출 ...']
      : ['> 탑승권 신호 감지', `> 태그 ID 0x${id}`, `> 신원 대조: ${RANK_EN[rank]}`, '> 위치 확인: 세계의 끝', '> 승인 조건: PAWN ONLY', '> 판정 산출 ...'];
    log.textContent = '';
    lines.forEach((l, i) => later(() => { log.textContent += l + '\n'; sfx.scan(); }, 260 + i * LOG_MS));
  }

  function verdict(r) {
    const ok = r.ok;
    lastOk = ok;
    root.classList.remove('scanning');
    root.classList.add('done', ok ? 'approved' : 'denied');
    stopCam();
    verdictEl.textContent = ok ? '승인' : '거절';
    stateEl.textContent = ok ? 'BOARDING GRANTED' : 'BOARDING DENIED';
    later(() => (ok ? sfx.approve() : sfx.deny()), 200);
    banner.querySelector('b').textContent = ok ? '탑승 승인' : '탑승 거절';
    banner.querySelector('span').textContent = r.message;
    banner.classList.add('show', ok ? 'ok' : 'no');
    say(ok ? '폰 확인. 승급소 로켓에 탑승하십시오.' : `${RANK_KO[r.rank]}${camMode() ? '' : ' 통행증'}입니다. 폰만 지나갈 수 있습니다.`);
  }

  function cancel() {
    if ((busy && !recog) || !resolve) return;
    finish(null);
  }

  function finish(v) {
    timers.forEach(clearTimeout);
    timers = [];
    clearInterval(typing);
    stopCam();
    busy = recog = false;
    const r = resolve;
    resolve = null;
    r?.(v);
  }

  function hide() {
    root.hidden = true;
    stopCam();
    gate.reset();
    root.classList.remove('scanning', 'approved', 'denied', 'done');
  }

  checkBtn.addEventListener('click', check);
  cancelBtn.addEventListener('click', cancel);
  camBtn.addEventListener('click', startCam);

  return { prepare, enter, hide, cancel, isOpen: () => !!resolve, isBusy: () => busy && !recog };
}
