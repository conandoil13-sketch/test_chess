// 호송 전함: 유배 연출에서 하늘에 나타나 사슬로 말을 끌어 올리고 유배지까지 실어 나른다.
// 말과 같은 지면 지점에 붙는 장치(rig)라서, 전함·사슬·견인 광선이 말 빌보드와 같은 평면에 정확히 겹친다.
// 좌표: 장치 안의 세로 값은 빌보드 기준 px (0 = 지면, 음수 = 위쪽).
import { drawChain } from './exile.js';

export const SHIP_K = 3.2;            // 전함 도트 배율
const SW = 180, SH = 86;             // 전함 도트 크기
const HATCH = 76;                    // 배 밑 격납고 바닥의 도트 y (사슬이 나오는 곳)

// ---------- 전용 도트 화가 ----------
// 재질 지도를 먼저 채운 뒤, 재질마다 다른 명암 규칙으로 칠한다.
// 선체는 위가 밝고 아래가 어두운 원통 명암(계단식), 탑은 왼쪽에서 빛을 받고, 창은 두 톤으로 빛나며 둘레로 번진다.
const M = { HULL: 1, KEEL: 2, TOWER: 3, ROOF: 4, GOLD: 5, WIN: 6, RED: 7, BAN: 8, IRON: 9, HOLE: 10, FIRE: 11, BANX: 12 };
const C = {
  hull: ['#a29fb4', '#7d7a91', '#625e76', '#4b485d', '#363447', '#262433'],
  keel: ['#4a4759', '#363445', '#272533', '#1b1a24'],
  tower: ['#9693a8', '#716d84', '#57536a', '#3f3c4f'],
  roof: ['#6a6681', '#4b4860', '#33313f'],
  gold: ['#f3d27a', '#c99a3f', '#7f5a22'],
  win: ['#fff1c8', '#ffb46a', '#e0553a'],
  red: ['#c8503a', '#8e2f25'],
  ban: ['#b23a32', '#86232a', '#5a1820'],
  iron: ['#5e5a6e', '#3b3849', '#24222e'],
  hole: '#0b0910', fire: ['#fff3c2', '#ffb04a', '#ff6a3a'], line: '#07060a',
};
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));

function drawWarship(canvas, frame = 0) {
  const W = SW, H = SH, m = new Uint8Array(W * H);
  const ok = (x, y) => x >= 1 && y >= 1 && x < W - 1 && y < H - 1;
  const set = (x, y, v) => { if (ok(x, y)) m[y * W + x] = v; };
  const rect = (x, y, w, h, v) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) set(i, j, v); };
  const at = (x, y) => (ok(x, y) ? m[y * W + x] : 0);
  const top = new Int16Array(W).fill(-1), bot = new Int16Array(W).fill(-1);

  // 선체 윤곽: 쐐기형 뱃머리, 납작한 배 밑, 각진 선미
  for (let x = 2; x < 172; x++) {
    let t = 34, b = 58;
    if (x < 44) { const k = (x - 2) / 42; t = Math.round(44 - 10 * k); b = Math.round(47 + 11 * k); }
    if (x > 150) b = Math.round(58 - (x - 150) * 0.38);
    if (x > 160) t = Math.round(34 - (x - 160) * 0.3);
    top[x] = t; bot[x] = b;
    rect(x, t, 1, b - t, M.HULL);
  }
  // 장갑 용골
  for (let x = 26; x < 156; x++) { const k = Math.min(1, (x - 26) / 14, (156 - x) / 10); rect(x, 58, 1, Math.round(4 + 8 * k), M.KEEL); }
  // 충각
  rect(1, 44, 14, 3, M.IRON); for (let x = 0; x < 10; x++) set(x + 1, 47 + (x >> 2), M.IRON);
  rect(2, 45, 10, 1, M.GOLD);

  // 갑판 위 고딕 대성당
  rect(54, 26, 86, 8, M.TOWER);
  const spire = (cx, w, y0, tip) => {
    rect(cx - (w >> 1), y0, w, 34 - y0, M.TOWER);
    for (let y = tip; y < y0; y++) { const h = Math.max(1, Math.round((y - tip) / (y0 - tip) * ((w >> 1) + 1))); rect(cx - h, y, h * 2, 1, M.ROOF); }
    rect(cx - (w >> 1) - 1, y0, w + 2, 1, M.GOLD);             // 처마 금장
    set(cx - 1, tip - 1, M.GOLD); set(cx, tip - 1, M.GOLD); set(cx - 1, tip - 2, M.GOLD); set(cx - 1, tip - 3, M.GOLD);
  };
  spire(97, 18, 12, 1);
  spire(72, 10, 18, 7); spire(122, 10, 18, 7);
  spire(60, 6, 22, 14); spire(134, 6, 22, 14);
  // 버팀벽
  for (let i = 0; i < 7; i++) { rect(78 + i, 26 - i, 2, 1, M.TOWER); rect(115 - i, 26 - i, 2, 1, M.TOWER); }
  // 장미창: 금테 원 + 붉은 유리 + 십자 창살
  for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) {
    const d = Math.hypot(x, y);
    if (d <= 5.3) set(96 + x, 19 + y, d > 4.2 ? M.GOLD : (x === 0 || y === 0 || Math.abs(x) === Math.abs(y)) && d > 1 ? M.IRON : M.WIN);
  }
  // 첨두창 (뾰족한 고딕 창)
  const arch = (x, y, h) => { set(x, y, M.WIN); rect(x - 1, y + 1, 3, h, M.WIN); };
  for (const x of [91, 102]) arch(x, 26, 5);
  for (const x of [71, 123]) arch(x, 21, 5);
  for (const x of [60, 134]) arch(x, 24, 3);
  for (let x = 58; x < 138; x += 7) if (x < 86 || x > 108) arch(x, 28, 3);
  // 갑판 금장 난간
  rect(50, 33, 92, 1, M.GOLD);
  for (let x = 50; x < 142; x += 4) set(x, 32, M.GOLD);

  // 포탑 넷: 쌍열 포신, 금장 테
  for (const [x, y] of [[28, 31], [42, 29], [146, 29], [158, 30]]) {
    rect(x, y, 10, 5, M.IRON); rect(x + 2, y - 2, 6, 2, M.IRON); rect(x + 1, y + 4, 8, 1, M.GOLD);
    rect(x - 11, y + 1, 11, 1, M.IRON); rect(x - 11, y + 3, 11, 1, M.IRON);
    set(x - 12, y + 1, M.RED); set(x - 12, y + 3, M.RED);
  }
  // 등지느러미 안테나
  for (const x of [150, 156, 162]) { rect(x, 20 + (x - 150) / 2, 1, 10 - (x - 150) / 2, M.IRON); set(x, 19 + (x - 150) / 2, M.RED); }

  // 현창: 위 줄은 작은 등, 가운데 줄은 첨두창, 띄엄띄엄 불 꺼진 창
  for (let x = 24; x < 160; x += 5) set(x, 37, (x * 7) % 11 === 3 ? M.HOLE : M.WIN);
  for (let x = 46; x < 150; x += 8) { if ((x * 5) % 13 === 1) { rect(x, 44, 2, 3, M.HOLE); continue; } set(x, 43, M.WIN); rect(x - 1, 44, 3, 3, M.WIN); }
  // 붉은 장식 띠
  rect(14, 40, 156, 1, M.RED);
  for (let x = 40; x < 146; x += 9) rect(x, 63, 2, 1, M.WIN);

  // 뱃머리 옆 유배 문장: 금테 방패에 검은 X
  for (let y = 0; y < 13; y++) for (let x = 0; x < 11; x++) {
    const w2 = y < 8 ? 5 : 5 - (y - 7);
    if (Math.abs(x - 5) > w2) continue;
    const edge = Math.abs(x - 5) === w2 || y === 0 || y === 12 - (5 - w2);
    const xx = (x === y - 1 || x === 11 - y) && y > 1 && y < 10;
    set(15 + x, 41 + y, edge ? M.GOLD : xx ? M.BANX : M.RED);
  }
  // 배 옆에 늘어진 진홍 깃발 셋 (금테, 끝이 갈라짐, 가운데 X)
  for (const bx of [64, 96, 128]) {
    rect(bx, 52, 9, 1, M.GOLD);
    rect(bx + 1, 53, 7, 13, M.BAN);
    for (let i = 0; i < 3; i++) { set(bx + 1 + i, 66 + i, M.BAN); set(bx + 7 - i, 66 + i, M.BAN); }
    for (let i = 0; i < 4; i++) { set(bx + 2 + i, 56 + i, M.BANX); set(bx + 5 - i, 56 + i, M.BANX); }
    rect(bx + 1, 53, 1, 13, M.GOLD); rect(bx + 7, 53, 1, 13, M.GOLD);
  }
  // 배 밑 격납고와 집게
  rect(72, 66, 38, HATCH - 66, M.KEEL);
  rect(77, HATCH - 4, 28, 4, M.HOLE);
  for (let x = 77; x < 105; x += 3) set(x, HATCH - 1, M.WIN);
  rect(72, 66, 38, 1, M.GOLD);
  for (const x of [70, 108]) { rect(x, 66, 4, HATCH - 62, M.IRON); rect(x + (x < 90 ? 2 : -1), HATCH + 4, 3, 3, M.IRON); set(x + 1, HATCH + 2, M.RED); }
  for (const x of [36, 56, 126, 146]) { rect(x, 68, 1, 5, M.IRON); set(x, 73, M.RED); }

  // 선미 엔진: 쇠고리 노즐 안의 불꽃
  for (const y of [34, 40, 46, 52]) {
    rect(166, y - 1, 9, 6, M.IRON);
    rect(170, y, 5, 4, M.HOLE);
    const len = frame ? 5 : 3;
    rect(172, y + 1, 3 + len, 2, M.FIRE);
    if (frame) set(178, y + 1, M.FIRE);
  }

  // ---------- 칠하기 ----------
  const img = canvas.getContext('2d');
  canvas.width = W; canvas.height = H;
  const out = img.createImageData(W, H), d = out.data;
  const put = (x, y, c) => { const [r, g, b] = hex(c), o = (y * W + x) * 4; d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255; };
  const runL = (x, y, v) => { let n = 0; while (at(x - n - 1, y) === v) n++; return n; };
  const runR = (x, y, v) => { let n = 0; while (at(x + n + 1, y) === v) n++; return n; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = at(x, y);
    if (!v) {
      if (at(x + 1, y) || at(x - 1, y) || at(x, y + 1) || at(x, y - 1)) {
        const nb = [at(x + 1, y), at(x - 1, y), at(x, y + 1), at(x, y - 1)];
        if (!nb.every(n => !n || n === M.FIRE)) put(x, y, C.line);
      }
      continue;
    }
    const up = at(x, y - 1) !== v;
    let c;
    switch (v) {
      case M.HULL: {
        const k = (y - top[x]) / Math.max(1, bot[x] - top[x]);
        let i = k < 0.07 ? 0 : k < 0.3 ? 1 : k < 0.55 ? 2 : k < 0.78 ? 3 : 4;
        if (y === 49 || y === 54) i = Math.min(5, i + 1);                   // 판 이음매 (어둡게)
        else if (y === 50 || y === 55) i = Math.max(0, i - 1);              // 이음매 아래 반사광
        if (x % 14 === 0 && y > 41 && y < bot[x] - 1) i = Math.min(5, i + 1); // 세로 이음매
        if (x % 14 === 2 && (y === 43 || y === 52)) i = Math.max(0, i - 2);   // 리벳
        if (x > 160) i = Math.min(5, i + 1);                                 // 선미는 그늘
        c = C.hull[i]; break;
      }
      case M.KEEL: { const k = (y - 58) / 12; c = C.keel[up ? 0 : Math.min(3, 1 + Math.floor(k * 3))]; if (x % 14 === 0) c = C.keel[3]; break; }
      case M.TOWER: { const l = runL(x, y, v), r = runR(x, y, v); c = C.tower[up ? 0 : l < 1 ? 1 : r < 2 ? 3 : 2]; if (!up && y % 4 === 3 && l > 0 && r > 1) c = C.tower[3]; break; }
      case M.ROOF: { const l = runL(x, y, v), r = runR(x, y, v); c = C.roof[l <= r ? (l < 1 ? 0 : 1) : 2]; break; }
      case M.GOLD: c = C.gold[up ? 0 : at(x, y + 1) === v ? 2 : 1]; break;
      case M.WIN: c = C.win[at(x, y - 1) !== v ? 0 : at(x, y + 1) !== v ? 2 : 1]; break;
      case M.RED: c = C.red[up ? 0 : 1]; break;
      case M.BAN: { const l = runL(x, y, v); c = C.ban[l < 1 ? 0 : runR(x, y, v) < 1 ? 2 : 1]; break; }
      case M.BANX: c = C.line; break;
      case M.IRON: c = C.iron[up ? 0 : at(x, y + 1) !== v ? 2 : 1]; break;
      case M.HOLE: c = C.hole; break;
      case M.FIRE: { const k = x - 172; c = C.fire[k < 2 ? 0 : k < 4 ? 1 : 2]; break; }
    }
    put(x, y, c);
  }
  // 창·불꽃 둘레로 번지는 따뜻한 빛
  const src = new Uint8ClampedArray(d);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = at(x, y);
    if (!v || v === M.WIN || v === M.FIRE || v === M.GOLD) continue;
    let g = 0;
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const n = at(x + i, y + j); if (n === M.WIN || n === M.FIRE) g = Math.max(g, 1 - Math.hypot(i, j) / 4); }
    if (!g) continue;
    const o = (y * W + x) * 4, s2 = g * g * 0.5;
    d[o] = src[o] + (255 - src[o]) * s2 * 0.6; d[o + 1] = src[o + 1] + (120 - src[o + 1]) * s2 * 0.35; d[o + 2] = src[o + 2] + (80 - src[o + 2]) * s2 * 0.25;
  }
  img.putImageData(out, 0, 0);
  return canvas;
}

export function createWarship({ parent, ALT = 380 }) {
  const K = SHIP_K, w = SW * K, h = SH * K;
  const hatchY = -ALT - (SH - HATCH) * K;          // 해치 바닥의 세로 값 (기본 고도 기준)
  const rig = document.createElement('div');
  rig.className = 'warship-rig';
  rig.hidden = true;
  const chainTile = drawChain(document.createElement('canvas'), 13).toDataURL();
  rig.innerHTML = `
    <div class="ws-shadow"></div>
    <div class="ws-stand">
      <div class="ws-beam"></div>
      ${[-26, 0, 26].map(x => `<div class="ws-chain" style="left:${x - 3.5 * 2.6}px;width:${7 * 2.6}px;background-image:url(${chainTile});background-size:${7 * 2.6}px ${13 * 2.6}px"></div>`).join('')}
      <div class="ws-ship" style="width:${w}px;height:${h}px;left:${-w / 2}px"><div class="ws-body"></div></div>
    </div>`;
  const body = rig.querySelector('.ws-body');
  body.append(drawWarship(document.createElement('canvas'), 0), drawWarship(document.createElement('canvas'), 1));
  // 엔진 불꽃 빛무리와 깜빡이는 항해등 (도트 좌표를 비율로 옮긴다)
  const pct = (x, y) => `left:${(x / SW * 100).toFixed(2)}%;top:${(y / SH * 100).toFixed(2)}%`;
  body.insertAdjacentHTML('beforeend',
    [36, 42, 48, 54].map((y, i) => `<i class="ws-plume" style="${pct(176, y)};animation-delay:${-i * 0.13}s"></i>`).join('') +
    [[1, 45, 'r'], [96, 1, 'w'], [150, 19, 'r'], [162, 24, 'r'], [71, 74, 'w'], [111, 74, 'w']]
      .map(([x, y, c], i) => `<i class="ws-light ${c}" style="${pct(x, y)};animation-delay:${-i * 0.37}s"></i>`).join(''));
  const ship = rig.querySelector('.ws-ship'), beam = rig.querySelector('.ws-beam'), shadow = rig.querySelector('.ws-shadow');
  const chains = [...rig.querySelectorAll('.ws-chain')];
  parent.append(rig);

  let alt = ALT;
  const api = {
    ALT,
    // 해치 바닥 세로 값 (지금 고도 기준)
    hatch: () => hatchY - (alt - ALT),
    show() { rig.hidden = false; return api; },
    hide() { rig.hidden = true; return api; },
    // 지면 기준점
    place(x, y, z = 0) { rig.style.transform = `translate3d(${x}px, ${y}px, ${z}px)`; return api; },
    // 고도, 가로 어긋남, 불투명도
    ship(a, dx = 0, op = 1) {
      alt = a;
      ship.style.top = `${-a - h}px`;
      ship.style.transform = `translateX(${dx}px)`;
      ship.style.opacity = op;
      return api;
    },
    face(dir) { rig.classList.toggle('east', dir === 'east'); return api; },
    // 사슬 끝의 세로 값 (null이면 감춤)
    chains(bottom) {
      const top = api.hatch();
      for (const c of chains) {
        const len = bottom == null ? 0 : Math.max(0, bottom - top);
        c.style.top = `${top}px`;
        c.style.height = `${len}px`;
        c.hidden = !len;
      }
      return api;
    },
    beam(v) {
      const top = api.hatch();
      beam.style.top = `${top}px`;
      beam.style.height = `${-top}px`;
      beam.style.opacity = v;
      return api;
    },
    shadow(v) { shadow.style.opacity = v; return api; },
  };
  api.ship(ALT + 900, 0, 0).chains(null).beam(0).shadow(0);
  return api;
}
