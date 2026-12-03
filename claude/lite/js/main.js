import { generateWorld, drawFx, cellLabel, N, C, W, OY, S } from './world.js';
import { drawChecian, spriteURL } from './sprites.js';
import { RANK_KO } from './rules.js';
import { sfx, setSound, soundOn, unlockAudio } from './audio.js';
import { createTiles } from './tiles.js';
import { createInspection } from './inspection.js';
import { createBoardingScreen } from './boarding-screen.js';
import { createWorldEndArt } from './world-end.js';
import { createPromotionScreen } from './promotion-screen.js';
import { rng } from './noise.js';
import { createSpace } from './space.js';
import { createStations } from './station.js';
import { createExile } from './exile.js';
import { createNave } from './nave.js';
import { startIdleReset } from './idle.js';
import { planResidentMoves, pickPursuers, planChase, CHASE_AFTER, CHASE_ESCAPE, EXILE_AFTER, ringFor } from './resident-moves.js';
import { runStages, EXILE_STAGES, RETURN_STAGES } from './exile-scene.js';
import { createWarship } from './warship.js';

const TILT = 42;
const COS = Math.cos((TILT * Math.PI) / 180);
const CELL = C * S;
const SIZE = N * CELL;
const $ = s => document.querySelector(s);
const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};

const state = {
  pos: { x: 9, y: 10 },
  rank: store.get('cbc-rank', 'pawn'),
  mode: 'boot',          // boot | explore | inspect | moving | offer | boarding | promotion | exiled | tribunal
  selected: false,
  target: null,
  hover: null,
  reqNo: 41,
};
if (!RANK_KO[state.rank]) state.rank = 'pawn';

const els = {
  viewport: $('#viewport'), camera: $('#camera'), world: $('#world'), plane: $('#plane'),
  ground: $('#ground'), fx: $('#fx'), hits: $('#hits'), pieces: $('#pieces'),
  cursor: $('#cursor'), targetMark: $('#target-mark'), route: $('#route'), routeLine: $('#route-line'),
  status: $('#status'), rank: $('#rank'), portrait: $('#portrait'), posText: $('#pos-text'), posLabel: $('#pos-label'),
  hoverCoord: $('#hover-coord'), hoverLabel: $('#hover-label'), hoverMeta: $('#hover-meta'),
  dock: $('#dock'), mini: $('#minimap'), zoomText: $('#zoom-text'),
  explore: $('#explore'), modeSelect: $('#inspection-mode'), soundBtn: $('#sound-btn'),
};
document.documentElement.style.setProperty('--tilt', TILT + 'deg');
document.documentElement.style.setProperty('--cell', CELL + 'px');

// ---------- 월드 레이어 크기 ----------
for (const el of [els.world, els.plane]) { el.style.width = SIZE + 'px'; el.style.height = SIZE + 'px'; }
for (const cv of [els.ground, els.fx]) {
  cv.style.width = W * S + 'px';
  cv.style.height = (W + OY) * S + 'px';
  cv.style.top = -OY * S + 'px';
}
els.route.setAttribute('viewBox', `0 0 ${SIZE} ${SIZE}`);
document.querySelectorAll('.cliff').forEach(c => c.style.setProperty('--size', SIZE + 'px'));

// ---------- 카메라 ----------
const cam = { x: (state.pos.x + 0.5) * CELL, y: (state.pos.y + 0.5) * CELL, z: 0.62 };
const camT = { ...cam };
const clampCam = () => {
  camT.x = Math.max(-4 * CELL, Math.min(SIZE, camT.x));   // 서쪽 유배지까지 볼 수 있게
  camT.y = Math.max(-4 * CELL, Math.min(SIZE + 4 * CELL, camT.y)); // 행성 밖 승급소까지 볼 수 있게
};
function zoomBy(f) {
  camT.z = Math.max(0.3, Math.min(1.5, camT.z * f));
  els.zoomText.textContent = Math.round(camT.z * 100) + '%';
}
function focusCell(p) { camT.x = (p.x + 0.5) * CELL; camT.y = (p.y + 0.5) * CELL; clampCam(); }
let camStr = '';
const applyCam = () => {
  // 라이트: 소수점 둘째 자리까지만 쓰고, 값이 같으면 스타일을 건드리지 않는다
  const z = cam.z.toFixed(4);
  const s = `rotateX(${TILT}deg) scale3d(${z}, ${z}, ${z}) translate(${(-cam.x).toFixed(1)}px, ${(-cam.y).toFixed(1)}px)`;
  if (s !== camStr) { camStr = s; els.camera.style.transform = s; }
};

// ---------- 말 ----------
const SLOTS = [[0.28, 0.36], [0.72, 0.38], [0.3, 0.74], [0.72, 0.76], [0.5, 0.22], [0.5, 0.86]];
const occupancy = new Map();
const residents = [];
function makePiece(rank, color, cls) {
  const el = document.createElement('div');
  el.className = 'piece ' + cls + ' rank-' + rank;
  el.innerHTML = '<div class="shadow"></div><div class="stand"><img alt=""></div>';
  el.querySelector('img').src = spriteURL(rank, color);
  return el;
}
const placeAt = (el, fx, fy) => { el.style.transform = `translate(${fx * CELL}px, ${fy * CELL}px)`; };

const me = makePiece(state.rank, 'white', 'me');
me.insertAdjacentHTML('afterbegin', '<div class="ring"></div>');
me.querySelector('.stand').insertAdjacentHTML('beforeend', '<span class="tag">나</span>');
me.querySelector('.stand').addEventListener('click', e => { e.stopPropagation(); if (state.mode === 'exiled') openTribunal(); else onCell(state.pos.x, state.pos.y); });

// ---------- HUD ----------
function setStatus(text, tone = '') {
  els.status.textContent = text;
  els.status.dataset.tone = tone;
}
function setStep(n) {
  document.querySelectorAll('.steps li').forEach((li, i) => li.classList.toggle('active', i === n));
}
function updateMe() {
  me.classList.toggle('selected', state.selected);
  placeAt(me, state.pos.x + 0.5, state.pos.y + 0.55);
  els.posText.textContent = `(${state.pos.x + 1}, ${state.pos.y + 1})`;
  els.posLabel.textContent = world ? cellLabel(world, state.pos.x, state.pos.y) : '';
}
function drawPortrait() {
  drawChecian(els.portrait, state.rank, 'white');
  me.querySelector('img').src = spriteURL(state.rank, 'white');
  me.className = me.className.replace(/rank-\w+/, 'rank-' + state.rank);
}

function showHover(p) {
  state.hover = p;
  if (!p) { els.cursor.hidden = true; return; }
  els.cursor.hidden = false;
  els.cursor.style.transform = `translate(${p.x * CELL}px, ${p.y * CELL}px)`;
  const mine = p.x === state.pos.x && p.y === state.pos.y;
  els.cursor.classList.toggle('go', state.selected && !mine);
  els.hoverCoord.textContent = `(${p.x + 1}, ${p.y + 1})`;
  els.hoverLabel.textContent = cellLabel(world, p.x, p.y);
  const n = occupancy.get(p.y * N + p.x) || 0;
  els.hoverMeta.textContent = (mine ? '내 위치 · ' : '') + (n ? `주민 ${n}` : '주민 없음');
}

function drawRoute() {
  const t = state.target;
  els.targetMark.hidden = !t;
  els.route.classList.toggle('on', !!t);
  if (!t) return;
  els.targetMark.style.transform = `translate(${t.x * CELL}px, ${t.y * CELL}px)`;
  const a = els.routeLine;
  a.setAttribute('x1', (state.pos.x + 0.5) * CELL); a.setAttribute('y1', (state.pos.y + 0.5) * CELL);
  a.setAttribute('x2', (t.x + 0.5) * CELL); a.setAttribute('y2', (t.y + 0.5) * CELL);
}

function setTarget(t) {
  state.target = t;
  drawRoute();
  els.dock.hidden = !t;
  if (t) {
    $('#dock-from').textContent = `(${state.pos.x + 1}, ${state.pos.y + 1})`;
    $('#dock-to').textContent = `(${t.x + 1}, ${t.y + 1})`;
    $('#dock-label').textContent = cellLabel(world, t.x, t.y);
    $('#dock-rank').textContent = RANK_KO[state.rank];
    els.dock.classList.remove('pop'); void els.dock.offsetWidth; els.dock.classList.add('pop');
    setStatus('신청서를 제출하면 이동관리국 심사로 넘어갑니다.', 'go');
    setStep(2);
  }
}

function onCell(x, y) {
  if (state.mode === 'exiled') {
    sfx.error();
    setStatus('유배 중에는 이동 신청을 할 수 없습니다. 섬 위의 내 캐릭터를 누르면 귀환을 요청합니다.', 'warn');
    return;
  }
  if (state.mode !== 'explore') return;
  const mine = x === state.pos.x && y === state.pos.y;
  if (mine) {
    state.selected = !state.selected;
    setTarget(null);
    updateMe();
    if (state.selected) { sfx.select(); setStatus('가고 싶은 구역을 고르세요. 어디든 선택할 수 있습니다.', 'go'); setStep(1); }
    else { sfx.deselect(); setStatus('내 캐릭터를 눌러 선택하세요.'); setStep(0); }
    if (state.hover) showHover(state.hover);
    return;
  }
  if (!state.selected) {
    sfx.error();
    setStatus('먼저 내 캐릭터(‘나’)를 선택하세요.', 'warn');
    me.classList.remove('nudge'); void me.offsetWidth; me.classList.add('nudge');
    return;
  }
  sfx.target();
  setTarget({ x, y });
}

// ---------- 이동관리국 흐름 ----------
let tiles, insp;
async function submit() {
  if (state.mode !== 'explore' || !state.target) return;
  state.mode = 'inspect';
  const t = state.target;
  sfx.confirm();
  els.dock.hidden = true;
  setTimeout(() => sfx.door(), 120);
  await tiles.cover();
  els.explore.inert = true;
  insp.prepare({
    no: ++state.reqNo, rank: state.rank, mode: els.modeSelect.value,
    from: { ...state.pos }, to: { ...t },
    fromLabel: cellLabel(world, state.pos.x, state.pos.y), toLabel: cellLabel(world, t.x, t.y),
  });
  await tiles.uncover();
  const result = await insp.enter();
  sfx.door();
  await tiles.cover();
  insp.hide();
  els.explore.inert = false;
  state.selected = false;
  setTarget(null);
  updateMe();
  focusCell(state.pos);
  cam.x = camT.x; cam.y = camT.y;
  if (result === false) chase.log.push({ from: { ...state.pos }, to: { ...t }, rank: state.rank, toLabel: cellLabel(world, t.x, t.y) });
  const note = result === true || result === false ? moveResidents(result ? t : null) : '';
  await tiles.uncover();
  if (result === true) {
    state.mode = 'moving';
    await hopTo(t);
    setStatus(`통행 허가 — (${t.x + 1}, ${t.y + 1}) ${cellLabel(world, t.x, t.y)}에 도착했습니다.${note}`, 'ok');
  } else if (result === false) {
    me.classList.remove('denied'); void me.offsetWidth; me.classList.add('denied');
    setStatus(`통행 불가 — 현재 위치에 남았습니다.${note}`, 'bad');
    if (chase.denials >= EXILE_AFTER) { setStep(0); return sendToExile(); }
  } else {
    setStatus('신청을 취소했습니다.');
  }
  setStep(0);
  state.mode = 'explore';
  if (result === true && atWorldEnd()) offerTower();
}

// 심사를 받는 동안 주민 몇몇도 자기 계급의 규칙대로 자리를 옮긴다 (화면이 가려진 사이에)
// 거절이 CHASE_AFTER번 쌓이면 흑색 룩·비숍·나이트가 쫓아오기 시작하고, 연속 승인 CHASE_ESCAPE번이면 흩어진다.
// 돌려주는 문장은 상태줄 끝에 붙는다.
const chase = { denials: 0, streak: 0, ring: ringFor(CHASE_AFTER), pursuers: [], log: [] };   // log: 거절된 신청 (사면 심사소 판결문의 죄목)
function moveResidents(dest) {
  const blocked = (x, y) => world.cells[y][x].b === 'lake';
  const target = dest || state.pos;
  let note = '';
  if (dest) chase.streak++; else { chase.denials++; chase.streak = 0; }
  if (chase.pursuers.length && chase.streak >= CHASE_ESCAPE) {
    for (const r of chase.pursuers) r.el.classList.remove('pursuer');
    chase.pursuers = []; chase.denials = 0; chase.log = [];
    note = ' 쫓아오던 말들이 흩어졌습니다.';
  } else if (!chase.pursuers.length && chase.denials >= CHASE_AFTER) {
    chase.pursuers = pickPursuers(residents, target, 'black');
    for (const r of chase.pursuers) r.el.classList.add('pursuer');
    if (chase.pursuers.length) {
      const names = chase.pursuers.map(r => RANK_KO[r.rank]).join('·');
      const jong = (names.charCodeAt(names.length - 1) - 0xac00) % 28;
      note = ` 흑색 ${names}${jong ? '이' : '가'} 당신을 쫓기 시작했습니다.`;
    }
  } else if (chase.pursuers.length) {
    note = dest ? ' 쫓아오던 말들이 뒤따라옵니다.' : ' 쫓아오던 말들이 한 걸음 더 다가왔습니다.';
  }
  if (!dest && chase.denials === EXILE_AFTER - 1) note += ' 한 번 더 거절되면 유배지로 보내집니다.';
  if (!dest) chase.ring = ringFor(chase.denials);
  const calm = residents.filter(r => !chase.pursuers.includes(r));
  apply(planResidentMoves(calm, { N, occupancy, blocked, avoid: [state.pos, dest] }));
  if (chase.pursuers.length) {
    apply(planChase(chase.pursuers, { N, occupancy, blocked, target, ring: chase.ring, avoid: [state.pos] }));
  }
  return note;
}

// ---------- 유배 ----------
// 세 번째 거절이면 포위된 말이 서쪽 유배지 섬으로 끌려간다. 섬 위의 내 캐릭터를 누르면 원래 칸으로 돌아온다.
// 연출 단계는 exile-scene.js에 있다.
let warship = null;
const sceneCtx = () => ({
  me, exile, pursuers: [...chase.pursuers], camT, sfx, setStatus,
  ship: warship ||= createWarship({ parent: els.pieces }),
  zoom0: camT.z, zoomTo: z => { camT.z = z; zoomBy(1); },
  home: { x: (state.pos.x + 0.5) * CELL, y: (state.pos.y + 0.55) * CELL },
  placeHome: () => { els.pieces.append(me); updateMe(); },
  toPieces: (x, y, z) => { els.pieces.append(me); me.style.transform = `translate3d(${x}px, ${y}px, ${z}px)`; },
});
async function sendToExile() {
  state.mode = 'moving';
  state.selected = false;
  updateMe();
  await runStages(EXILE_STAGES, sceneCtx());
  for (const r of chase.pursuers) r.el.classList.remove('pursuer');
  exiled = { charges: chase.log.slice(-EXILE_AFTER), count: ++exileCount, no: ++state.reqNo };
  chase.pursuers = []; chase.denials = 0; chase.streak = 0; chase.log = [];
  els.posText.textContent = '유배지';
  els.posLabel.textContent = '서쪽 부유섬 · 감옥';
  state.mode = 'exiled';
}
let exiled = null, exileCount = 0;

// 섬 위의 내 캐릭터를 누르면 사면 심사소로 들어간다 (이동관리국 심사 화면을 붉은 경보 상태로 쓴다: inspection.js)
async function openTribunal() {
  state.mode = 'tribunal';
  sfx.door();
  await tiles.cover();
  els.explore.inert = true;
  insp.prepareTribunal({ rank: state.rank, ...exiled });
  await tiles.uncover();
  const ok = await insp.enterTribunal();
  sfx.door();
  await tiles.cover();
  insp.hide();
  els.explore.inert = false;
  const p = exile.padWorld();
  cam.x = camT.x = p.x; cam.y = camT.y = p.y;
  await tiles.uncover();
  if (ok) return returnFromExile();
  state.mode = 'exiled';
  setStatus('감방으로 돌아왔습니다. 준비되면 내 캐릭터를 눌러 다시 사면 심사를 받으세요.', 'bad');
}

// 사면되면 처음부터 다시: 내 승급소(백, 북쪽 끝)에서 가장 먼 남쪽 끝 줄로 내려 준다.
// 원래 서 있던 열에서 가장 가까운, 호수가 아닌 칸을 고른다.
function startLine(x0) {
  const y = N - 1;
  for (let d = 0; d < N; d++) for (const x of [x0 - d, x0 + d])
    if (x >= 0 && x < N && world.cells[y][x].b !== 'lake') return { x, y };
  return { x: x0, y };
}
async function returnFromExile() {
  state.mode = 'moving';
  state.pos = startLine(state.pos.x);
  await runStages(RETURN_STAGES, sceneCtx());
  exiled = null;
  setStatus(`사면 — 승급소에서 가장 먼 출발선 (${state.pos.x + 1}, ${state.pos.y + 1}) ${cellLabel(world, state.pos.x, state.pos.y)}에서 다시 시작합니다.`, 'ok');
  setStep(0);
  state.mode = 'explore';
}
const focusMe = () => {
  if (state.mode === 'exiled') { const p = exile.padWorld(); camT.x = p.x; camT.y = p.y; }
  else focusCell(state.pos);
};
function apply(moves) {
  for (const { r, to } of moves) {
    const from = r.y * N + r.x, k = to.y * N + to.x;
    occupancy.set(from, occupancy.get(from) - 1);
    const n = occupancy.get(k) || 0;
    occupancy.set(k, n + 1);
    r.x = to.x; r.y = to.y;
    const [sx, sy] = SLOTS[(n + Math.floor(Math.random() * 6)) % SLOTS.length];
    placeAt(r.el, to.x + sx, to.y + sy);
  }
}

// ---------- 세계의 끝 → 승급소 탑승장 ----------
// 폰이 마지막 줄(y = 0)에 서 있을 때만 묻는다.
const atWorldEnd = () => state.rank === 'pawn' && state.pos.y === 0;
const offer = $('#world-end');
const offerArt = createWorldEndArt($('#we-art'));
let board, promo, offerDone = null;
function offerTower() {
  if (state.mode !== 'explore') return;
  state.mode = 'offer';
  state.selected = false;
  setTarget(null);
  els.explore.inert = true;
  offer.hidden = false;
  offerArt.start();
  offer.classList.remove('pop'); void offer.offsetWidth; offer.classList.add('pop');
  sfx.target();
  setTimeout(() => $('#we-yes').focus(), 60);
  offerDone = yes => {
    offerDone = null;
    offer.hidden = true;
    offerArt.stop();
    els.explore.inert = false;
    state.mode = 'explore';
    if (yes) goBoarding();
    else { setStatus('세계의 끝에 머뭅니다. 계급을 폰으로 두면 다시 물어봅니다.'); setStep(0); }
  };
}
$('#we-yes').addEventListener('click', () => offerDone?.(true));
$('#we-no').addEventListener('click', () => offerDone?.(false));

async function goBoarding() {
  if (state.mode !== 'explore') return;
  state.mode = 'boarding';
  sfx.confirm();
  setTimeout(() => sfx.door(), 120);
  tiles.label('CB-120', 'PROMOTION TOWER', '승급소 탑승장 연결 중');
  await tiles.cover();
  els.explore.inert = true;
  board.prepare({ no: ++state.reqNo, rank: state.rank, theme: 'white', mode: els.modeSelect.value });
  await tiles.uncover();
  const result = await board.enter();
  sfx.door();
  if (result === true) { await goPromotion(); return; }
  tiles.label('CB-120', 'SURFACE MAP', '지표면으로 돌아가는 중');
  await tiles.cover();
  board.hide();
  els.explore.inert = false;
  updateMe();
  focusCell(state.pos);
  cam.x = camT.x; cam.y = camT.y;
  await tiles.uncover();
  tiles.label();
  if (result === false) {
    me.classList.remove('denied'); void me.offsetWidth; me.classList.add('denied');
    setStatus('탑승 거절 — 폰만 승급소에 갈 수 있습니다.', 'bad');
  } else setStatus('탑승장에서 돌아왔습니다.');
  setStep(0);
  state.mode = 'explore';
}

// 탑승 승인 → 로켓 컷씬 → 승급소에서 비숍과 계급 고르기 → 지표면 귀환
async function goPromotion() {
  state.mode = 'promotion';
  tiles.label('CB-120', 'PROMOTION TOWER', '로켓 발사 준비');
  await tiles.cover();
  board.hide();
  promo.open(state.rank);
  await tiles.uncover();
  const rank = await promo.play();
  sfx.door();
  tiles.label('CB-120', 'SURFACE MAP', '지표면으로 귀환 중');
  await tiles.cover();
  promo.hide();
  if (rank) {
    state.rank = rank;
    store.set('cbc-rank', rank);
    els.rank.value = rank;
    drawPortrait();
  }
  els.explore.inert = false;
  state.selected = false;
  updateMe();
  focusCell(state.pos);
  cam.x = camT.x; cam.y = camT.y;
  await tiles.uncover();
  tiles.label();
  if (rank) {
    me.classList.remove('landed'); void me.offsetWidth; me.classList.add('landed');
    setStatus(`승급 완료 — 이제 ${RANK_KO[rank]}입니다. 새 행마법으로 움직일 수 있습니다.`, 'ok');
  } else setStatus('승급하지 않고 지표면으로 돌아왔습니다.');
  setStep(0);
  state.mode = 'explore';
}

function hopTo(t) {
  return new Promise(done => {
    const from = { ...state.pos };
    const dist = Math.hypot(t.x - from.x, t.y - from.y);
    const dur = Math.min(1600, 420 + dist * 90);
    const stand = me.querySelector('.stand');
    const start = performance.now();
    sfx.hop();
    const step = now => {
      const k = Math.min(1, (now - start) / dur);
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      const fx = from.x + (t.x - from.x) * e, fy = from.y + (t.y - from.y) * e;
      placeAt(me, fx + 0.5, fy + 0.55);
      stand.style.setProperty('--hop', `${-Math.sin(Math.PI * k) * Math.min(160, 50 + dist * 14)}px`);
      camT.x = (fx + 0.5) * CELL; camT.y = (fy + 0.5) * CELL;
      if (k < 1) requestAnimationFrame(step);
      else {
        stand.style.setProperty('--hop', '0px');
        state.pos = { ...t };
        updateMe();
        sfx.land();
        me.classList.remove('landed'); void me.offsetWidth; me.classList.add('landed');
        done();
      }
    };
    requestAnimationFrame(step);
  });
}

// ---------- 입력 ----------
const keys = new Set();
const isField = el => el && (el.tagName === 'SELECT' || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');
document.addEventListener('keydown', e => {
  if (state.mode === 'offer' && offerDone) {
    if (e.key === 'Escape') { e.preventDefault(); offerDone(false); }
    else if (e.key === 'Enter' && !e.repeat && document.activeElement?.id !== 'we-no') { e.preventDefault(); offerDone(true); }
    return;
  }
  if (e.key === 'Escape') {
    if (state.mode === 'boarding' && board.isOpen() && !board.isBusy()) { board.cancel(); return; }
    if ((state.mode === 'inspect' || state.mode === 'tribunal') && insp.isOpen() && !insp.isBusy()) insp.cancel();
    else if (state.mode === 'explore' && state.target) { setTarget(null); setStatus('가고 싶은 구역을 고르세요.', 'go'); setStep(1); }
    else if (state.mode === 'explore' && state.selected) onCell(state.pos.x, state.pos.y);
    return;
  }
  if (e.key === 'Enter' && state.mode === 'explore' && state.target && !isField(e.target)) { e.preventDefault(); submit(); return; }
  if (state.mode !== 'explore' && state.mode !== 'moving' && state.mode !== 'exiled') return;
  if (isField(e.target) || e.metaKey || e.ctrlKey) return;
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE'].includes(e.code)) { keys.add(e.code); e.preventDefault(); }
  if (e.code === 'KeyF') focusMe();
});
document.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

let drag = null, suppressClick = false;
els.viewport.addEventListener('pointerdown', e => {
  if (e.button !== 0 || state.mode === 'boot') return;
  drag = { x: e.clientX, y: e.clientY, cx: camT.x, cy: camT.y, moved: false };
});
window.addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) > 5) { drag.moved = true; els.viewport.classList.add('dragging'); }
  if (drag.moved) {
    camT.x = drag.cx - dx / camT.z;
    camT.y = drag.cy - dy / (camT.z * COS);
    clampCam();
    cam.x = camT.x; cam.y = camT.y;
  }
});
window.addEventListener('pointerup', () => {
  if (drag?.moved) { suppressClick = true; setTimeout(() => { suppressClick = false; }, 0); }
  drag = null;
  els.viewport.classList.remove('dragging');
});
els.viewport.addEventListener('click', e => { if (suppressClick) { e.stopPropagation(); e.preventDefault(); } }, true);
els.viewport.addEventListener('wheel', e => {
  e.preventDefault();
  if (e.ctrlKey) zoomBy(Math.exp(-e.deltaY * 0.01));
  else { camT.x += e.deltaX / camT.z; camT.y += e.deltaY / (camT.z * COS); clampCam(); }
}, { passive: false });

$('#zoom-in').addEventListener('click', () => zoomBy(1.18));
$('#zoom-out').addEventListener('click', () => zoomBy(1 / 1.18));
$('#focus-me').addEventListener('click', focusMe);
$('#dock-submit').addEventListener('click', submit);
$('#dock-cancel').addEventListener('click', () => { setTarget(null); setStatus('가고 싶은 구역을 고르세요.', 'go'); setStep(1); });

els.rank.value = state.rank;
els.rank.addEventListener('change', () => {
  state.rank = els.rank.value;
  store.set('cbc-rank', state.rank);
  state.selected = false;
  setTarget(null);
  drawPortrait();
  updateMe();
  setStatus(`${RANK_KO[state.rank]}로 계급을 바꿨습니다. 내 캐릭터를 눌러 선택하세요.`);
  setStep(0);
  if (atWorldEnd()) offerTower();
});
els.modeSelect.value = store.get('cbc-mode', 'camera') === 'nfc' ? 'nfc' : 'camera';   // 기본은 카메라 말 인식
els.modeSelect.addEventListener('change', () => store.set('cbc-mode', els.modeSelect.value));
const syncSound = () => { els.soundBtn.textContent = soundOn() ? '♪ ON' : '♪ OFF'; els.soundBtn.setAttribute('aria-pressed', soundOn()); };
els.soundBtn.addEventListener('click', () => { setSound(!soundOn()); syncSound(); });
syncSound();

// ---------- 미니맵 ----------
const miniBase = document.createElement('canvas');
const miniCtx = els.mini.getContext('2d');
function buildMini() {
  miniBase.width = els.mini.width; miniBase.height = els.mini.height;
  const c = miniBase.getContext('2d');
  c.imageSmoothingEnabled = true;
  c.drawImage(els.ground, 0, OY, W, W, 0, 0, miniBase.width, miniBase.height);
}
function drawMini(t) {
  const m = els.mini.width, k = m / N;
  miniCtx.drawImage(miniBase, 0, 0);
  miniCtx.fillStyle = 'rgba(8,10,16,.25)';
  miniCtx.fillRect(0, 0, m, m);
  if (state.target) {
    miniCtx.strokeStyle = '#4fe3ff'; miniCtx.lineWidth = 2;
    miniCtx.strokeRect(state.target.x * k + 1, state.target.y * k + 1, k - 2, k - 2);
  }
  const blink = Math.floor(t / 400) % 2;
  miniCtx.fillStyle = blink ? '#f2c14e' : '#fff3c8';
  miniCtx.fillRect(state.pos.x * k + 2, state.pos.y * k + 2, k - 4, k - 4);
  const vw = innerWidth / cam.z / SIZE * m, vh = innerHeight * 0.75 / (cam.z * COS) / SIZE * m;
  const cx = cam.x / SIZE * m, cy = cam.y / SIZE * m;
  miniCtx.strokeStyle = 'rgba(255,255,255,.75)'; miniCtx.lineWidth = 1;
  miniCtx.strokeRect(Math.round(cx - vw / 2) + 0.5, Math.round(cy - vh * 0.62) + 0.5, Math.round(vw), Math.round(vh));
}
els.mini.addEventListener('click', e => {
  const r = els.mini.getBoundingClientRect();
  camT.x = (e.clientX - r.left) / r.width * SIZE;
  camT.y = (e.clientY - r.top) / r.height * SIZE;
  clampCam();
});

// ---------- 루프 ----------
const covered = () => state.mode === 'inspect' || state.mode === 'boarding' || state.mode === 'promotion' || state.mode === 'tribunal';
let world = null, stations = null, exile = null, fxCtx = null, last = performance.now(), fxLast = 0, spaceLast = 0;
const space = createSpace($('#space'));
let bootDone = false;
function frame(t) {
  if (!bootDone) { last = t; requestAnimationFrame(frame); return; }
  const dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  let kx = 0, ky = 0;
  if (keys.has('KeyA')) kx--; if (keys.has('KeyD')) kx++;
  if (keys.has('KeyW')) ky--; if (keys.has('KeyS')) ky++;
  if (kx || ky) {
    const sp = (900 * dt) / camT.z / Math.hypot(kx, ky);
    camT.x += kx * sp; camT.y += (ky * sp) / COS;
    clampCam();
  }
  if (keys.has('KeyQ')) zoomBy(Math.exp(-1.3 * dt));
  if (keys.has('KeyE')) zoomBy(Math.exp(1.3 * dt));
  const k = 1 - Math.exp(-dt * 11);
  cam.x += (camT.x - cam.x) * k;
  cam.y += (camT.y - cam.y) * k;
  cam.z += (camT.z - cam.z) * k;
  applyCam();
  if (stations && !covered()) { stations.update(t); exile.update(t); }
  if (t - spaceLast > 50 && !covered()) {
    spaceLast = t;
    space.draw(t, cam.x - SIZE / 2, cam.y - SIZE / 2, cam.z);
  }
  if (t - fxLast > 100 && world && !covered()) {
    fxLast = t;
    drawFx(fxCtx, world, t);
    drawMini(t);
  }
  requestAnimationFrame(frame);
}

// ---------- 부팅 ----------
async function boot() {
  const bootStatus = $('#boot-status');
  const bar = $('#boot-bar');
  const planet = createNave($('#boot-nave'), { scene: 'boot' });
  const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
  bar.style.width = '18%';
  await nextFrame();
  bootStatus.textContent = '지형 · 성벽 · 구역 생성 중…';
  await nextFrame();
  world = generateWorld(els.ground);
  planet.setTexture(els.ground, OY, W);
  bar.style.width = '72%';
  bootStatus.textContent = '주민 위치 수신 중…';
  await nextFrame();

  els.fx.width = els.ground.width;
  els.fx.height = els.ground.height;
  fxCtx = els.fx.getContext('2d');

  // 클릭 영역
  const frag = document.createDocumentFragment();
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = document.createElement('div');
    d.className = 'hit';
    d.dataset.x = x; d.dataset.y = y;
    frag.append(d);
  }
  els.hits.append(frag);
  els.hits.addEventListener('pointerover', e => {
    const h = e.target.closest('.hit');
    if (!h) return;
    const p = { x: +h.dataset.x, y: +h.dataset.y };
    if (!state.hover || state.hover.x !== p.x || state.hover.y !== p.y) { showHover(p); if (state.mode === 'explore') sfx.tick(); }
  });
  els.hits.addEventListener('pointerleave', () => showHover(null));
  els.hits.addEventListener('click', e => {
    const h = e.target.closest('.hit');
    if (h) onCell(+h.dataset.x, +h.dataset.y);
  });

  // 테스트용 고정 주민 (한 구역에 여러 말이 함께 있을 수 있다)
  const r = rng(120);
  const ranks = ['pawn', 'pawn', 'pawn', 'pawn', 'knight', 'knight', 'rook', 'rook', 'bishop', 'bishop', 'queen'];
  let guard = 0;
  while (residents.length < 74 && guard++ < 2000) {
    const x = Math.floor(r() * N), y = Math.floor(r() * N);
    if (world.cells[y][x].b === 'lake') continue;
    const key = y * N + x;
    const n = occupancy.get(key) || 0;
    if (n >= 4) continue;
    const rank = ranks[Math.floor(r() * ranks.length)], color = r() < 0.5 ? 'white' : 'black';
    const el = makePiece(rank, color, 'resident');
    const [sx, sy] = SLOTS[(n + Math.floor(r() * 6)) % SLOTS.length];
    placeAt(el, x + sx, y + sy);
    el.style.setProperty('--d', (-r() * 2.4).toFixed(2) + 's');
    els.pieces.append(el);
    residents.push({ el, rank, color, x, y });
    occupancy.set(key, n + 1);
  }
  els.pieces.append(me);
  stations = createStations({ worldEl: els.world, piecesEl: els.pieces, CELL, SIZE, S, pads: world.pads });
  exile = createExile({ worldEl: els.world, CELL, SIZE });

  buildMini();
  drawPortrait();
  updateMe();
  setStatus('내 캐릭터를 눌러 선택하세요.');
  setStep(0);
  zoomBy(1);
  tiles = createTiles($('#tiles'));
  insp = createInspection({ sfx });
  board = createBoardingScreen({ sfx });
  promo = createPromotionScreen({ sfx });

  bar.style.width = '100%';
  bootStatus.textContent = '관측 준비 완료';
  const startBtn = $('#boot-start');
  startBtn.hidden = false;
  startBtn.focus();
  requestAnimationFrame(frame);
  startBtn.addEventListener('click', () => {
    unlockAudio();
    sfx.confirm();
    bootDone = true;
    $('#boot').classList.add('gone');
    setTimeout(() => { planet.stop(); $('#boot').remove(); }, 900);
    state.mode = 'explore';
    camT.z = 0.9;
    zoomBy(1);
  }, { once: true });
}
boot();

// 오래 조작이 없으면 계급을 폰으로 되돌리고 부팅 화면부터 다시 시작한다
startIdleReset({
  isHome: () => state.mode === 'boot',
  reset: () => { try { localStorage.removeItem('cbc-rank'); } catch {} location.reload(); },
});
