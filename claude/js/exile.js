// 행성 서쪽 바깥에 떠 있는 유배지(감옥 부유섬). 세 번째 거절이면 말이 이 섬의 착륙장으로 끌려온다(exile-scene.js).
// 승급소 섬과 같은 방식(바닥 텍스처 + 절벽 벽면 + 빌보드)으로 그리되, 녹슨 철과 붉은 경고등으로 분위기를 바꾼다.
// 요소: 철창 창문이 박힌 감옥 본채, 탐조등이 도는 감시탑, 쇠창살 울타리, 섬 밑으로 늘어진 쇠사슬과 매달린 철장.
import { renderGrid, gridTools, drawCloud } from './sprites.js';

const ISLE = 224;      // 섬 크기(월드 px)
const TEX = 112;       // 바닥 텍스처 크기 (1텍셀 = 2px)
const K = 2.6;         // 빌보드 도트 배율 (승급소 첨탑과 같음)
const toTex = v => v / 2 + TEX / 2;

// 값: 1 돌, 3 철, 4 붉은 불빛, 5 녹, 6 어두운 안쪽
export const PRISON = {
  hi: '#8f8a97', base: '#5f5b68', shade: '#3a3743', m: '#4b4752', mHi: '#716b78', mDark: '#24212b',
  line: '#07060a', glow: '#ff6a4f', acc: ['#e7a07a', '#b0533a', '#5f2620'], dark: '#120d13', leaf: ['#4a5a3e', '#2e3a28', '#1a2118'],
};

// ---------- 디테일 패스 ----------
// renderGrid는 가장자리 명암만 주므로, 유배지 스프라이트는 한 번 더 칠한다:
// 벽돌 줄눈, 위가 밝고 아래가 어두운 빛(4×4 디더로 계단지게), 오른쪽 측면 그늘, 창에서 번지는 붉은 빛.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const rgbOf = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const keyOf = (r, g, b) => (r << 16) | (g << 8) | b;
const STONE = new Set([PRISON.hi, PRISON.base, PRISON.shade].map(c => keyOf(...rgbOf(c))));
const GLOW = keyOf(...rgbOf(PRISON.glow));
const LINE = keyOf(...rgbOf(PRISON.line));
const HOT = rgbOf('#ffc58a');

export function detail(canvas, { brick = [6, 3], side = null, light = [1.12, 0.7], spill = 4, pal = PRISON } = {}) {
  const stone = pal === PRISON ? STONE : new Set([pal.hi, pal.base, pal.shade].map(c => keyOf(...rgbOf(c))));
  const W = canvas.width, H = canvas.height, ctx = canvas.getContext('2d');
  const img = ctx.getImageData(0, 0, W, H), d = img.data;
  const at = (x, y) => (y * W + x) * 4;
  const kAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= H || !d[at(x, y) + 3]) ? -1 : keyOf(d[at(x, y)], d[at(x, y) + 1], d[at(x, y) + 2]);
  // 붉은 빛 번짐 지도
  const glow = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (kAt(x, y) !== GLOW) continue;
    for (let j = -spill; j <= spill; j++) for (let i = -spill; i <= spill; i++) {
      const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const v = 1 - Math.hypot(i, j) / (spill + 1);
      if (v > glow[Y * W + X]) glow[Y * W + X] = v;
    }
  }
  const src = new Uint8ClampedArray(d);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = at(x, y); if (!src[o + 3]) continue;
    const k = keyOf(src[o], src[o + 1], src[o + 2]);
    if (k === LINE) continue;
    if (k === GLOW) {   // 창 윗줄은 더 뜨거운 색
      if (kAt(x, y - 1) !== GLOW && kAt(x, y + 1) === GLOW) { d[o] = HOT[0]; d[o + 1] = HOT[1]; d[o + 2] = HOT[2]; }
      continue;
    }
    let f = 1;
    if (brick && stone.has(k)) {
      const [bw, bh] = brick, row = (y / bh) | 0, xo = x + (row & 1) * (bw >> 1);
      if (y % bh === bh - 1 || xo % bw === bw - 1) f *= 0.8;
      else f *= [1, 0.93, 1.05, 0.96, 1.02][(((xo / bw) | 0) * 7 + row * 13) % 5];
    }
    if (side && x >= side) f *= 0.74;
    // 위→아래 빛: 디더로 4단계 계단
    const t = y / (H - 1), lv = light[0] + (light[1] - light[0]) * t;
    const q = (lv - 0.6) / 0.6 * 4, base = Math.floor(q), frac = q - base;
    f *= 0.6 + (base + (frac * 16 > BAYER[(y & 3) * 4 + (x & 3)] ? 1 : 0)) * 0.15;
    const gl = glow[y * W + x];
    let r = src[o] * f, g2 = src[o + 1] * f, b = src[o + 2] * f;
    if (gl > 0) { const s = gl * gl * 0.75; r += (255 - r) * s * 0.55; g2 += (95 - g2) * s * 0.35; b += (70 - b) * s * 0.3; }
    d[o] = r; d[o + 1] = g2; d[o + 2] = b;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// 56×84 감옥 본채: 낮은 날개, 총안 흉벽, 가운데 감시 망루, 쇠살문
function drawKeep(canvas) {
  const W = 56, H = 84;
  const { g, rect, set } = gridTools(W, H);
  const merlons = (x0, x1, y, v = 1) => { for (let x = x0; x <= x1; x += 4) rect(x, y, 2, 3, v); };
  // 날개
  rect(3, 48, 50, 30, 1);
  merlons(3, 51, 45);
  // 본체
  rect(10, 28, 36, 50, 1);
  merlons(10, 44, 25);
  // 망루
  rect(20, 9, 16, 20, 1);
  merlons(20, 34, 6);
  rect(27, 1, 2, 5, 3); rect(26, 2, 4, 2, 4);              // 경고등
  // 기단과 쇠띠
  rect(1, 77, 54, 5, 3);
  for (const y of [42, 58]) rect(10, y, 36, 1, 3);
  rect(3, 62, 7, 1, 3); rect(46, 62, 7, 1, 3);
  // 쇠살문
  rect(23, 63, 10, 14, 6);
  rect(24, 61, 8, 2, 6); rect(25, 60, 6, 1, 6);
  for (let x = 24; x <= 31; x += 2) rect(x, 61, 1, 16, 3);
  rect(23, 67, 10, 1, 3);
  // 철창 창문 (붉은 불빛 + 가운데 창살)
  const win = (x, y, h = 5) => { rect(x, y, 3, h, 4); rect(x + 1, y, 1, h, 3); set(x, y - 1, 3); set(x + 2, y - 1, 3); };
  for (const x of [14, 20, 33, 39]) { win(x, 33); win(x, 47); }
  for (const x of [14, 39]) win(x, 63, 4);
  for (const x of [6, 48]) win(x, 52, 4);
  win(23, 14); win(30, 14);
  // 녹물 자국
  for (const [x, y, h] of [[15, 39, 3], [40, 39, 2], [21, 53, 4], [34, 53, 2], [7, 57, 3], [49, 57, 2], [24, 20, 2]]) rect(x, y, 1, h, 5);
  // 쇠살문 위 녹슨 깃발 (끝이 갈라진 휘장, 가운데 검은 X)
  rect(25, 29, 6, 9, 5); set(25, 38, 5); set(26, 39, 5); set(30, 38, 5); set(29, 39, 5);
  set(27, 32, 6); set(28, 33, 6); set(27, 34, 6); set(28, 32, 6); set(27, 33, 6); set(28, 34, 6);
  rect(24, 28, 8, 1, 3);
  // 망루 아래 돌출 받침
  for (let x = 19; x <= 36; x += 3) set(x, 29, 3);
  // 기단을 타고 오르는 이끼
  for (const [x, y, h] of [[2, 74, 3], [4, 71, 6], [5, 73, 4], [11, 72, 5], [12, 75, 2], [44, 73, 4], [51, 70, 7], [52, 74, 3], [36, 75, 2]]) rect(x, y, 1, h, 9);
  renderGrid(canvas, g, W, H, PRISON);
  return detail(canvas, { side: 43, light: [1.15, 0.72] });
}

// 7×14 쇠화로: 다리 셋 달린 화로와 위로 흔들리는 불꽃 (frame 0·1)
function drawBrazier(canvas, frame = 0) {
  const W = 9, H = 16;
  const { g, rect, set } = gridTools(W, H);
  rect(2, 8, 5, 2, 3); rect(3, 10, 3, 1, 3);
  set(2, 11, 3); set(6, 11, 3); set(2, 12, 3); set(6, 12, 3); rect(4, 11, 1, 3, 3);
  rect(3, 5, 3, 3, 4); set(4, 4, 4);
  if (frame) { set(3, 3, 4); set(5, 4, 4); set(2, 6, 4); } else { set(5, 2, 4); set(4, 3, 4); set(6, 6, 4); }
  renderGrid(canvas, g, W, H, PRISON);
  return detail(canvas, { brick: null, spill: 2 });
}

// 20×64 감시탑: 돌 기둥 위 철제 감시실과 탐조등
function drawWatch(canvas) {
  const W = 20, H = 64, cx = 9.5;
  const { g, rect, set } = gridTools(W, H);
  for (let y = 20; y < 59; y++) { const h = 3 + (y - 20) / 39 * 1.5; rect(Math.round(cx - h), y, Math.round(h * 2), 1, 1); }
  for (const y of [28, 40, 52]) rect(6, y, 8, 1, 3);
  rect(3, 58, 14, 4, 1);
  rect(2, 17, 16, 3, 3);                       // 발코니
  rect(4, 9, 12, 8, 3);                        // 감시실
  rect(6, 11, 8, 4, 4); rect(9, 11, 2, 4, 3);
  for (let y = 3; y < 9; y++) { const h = (y - 2) * 1.2; rect(Math.round(cx - h), y, Math.round(h * 2), 1, 3); }
  rect(9, 1, 2, 2, 5);
  // 지붕 끝 녹슨 삼각 깃발
  rect(10, 0, 1, 1, 3); set(11, 1, 5); set(12, 1, 5); set(11, 2, 5);
  // 기둥 아래 이끼
  for (const [x, h] of [[5, 4], [6, 2], [13, 3]]) rect(x, 58 - h, 1, h, 9);
  renderGrid(canvas, g, W, H, PRISON);
  return detail(canvas, { brick: [4, 3], side: 12, light: [1.15, 0.7], spill: 3 });
}

// W×16 쇠창살 울타리 한 토막
function drawFence(canvas, W = 40) {
  const H = 16;
  const { g, rect, set } = gridTools(W, H);
  for (let x = 2; x < W - 2; x += 3) { rect(x, 4, 1, 11, 3); set(x, 3, 5); }
  rect(1, 6, W - 2, 1, 3); rect(1, 12, W - 2, 1, 3);
  for (const x of [1, W - 3]) { rect(x, 2, 2, 13, 1); set(x, 1, 1); }
  renderGrid(canvas, g, W, H, PRISON);
  return detail(canvas, { brick: null, light: [1.1, 0.75] });
}

// 7×H 쇠사슬
export function drawChain(canvas, H = 48) {
  const W = 7;
  const { g, rect } = gridTools(W, H);
  for (let y = 1; y < H - 1; y += 6) { rect(2, y, 3, 1, 3); rect(2, y + 3, 3, 1, 3); rect(2, y, 1, 4, 3); rect(4, y, 1, 4, 3); rect(3, y + 4, 1, 2, 3); if ((y / 6 | 0) % 3 === 1) rect(2, y + 3, 1, 1, 5); }
  renderGrid(canvas, g, W, H, PRISON);
  return detail(canvas, { brick: null, light: [1.05, 0.65] });
}

// 16×24 매달린 철장 (안에 희미한 붉은 불빛)
function drawCage(canvas) {
  const W = 16, H = 24;
  const { g, rect, set } = gridTools(W, H);
  rect(7, 1, 2, 3, 3);
  for (let y = 4; y < 7; y++) { const h = (y - 3) * 2; rect(8 - h, y, h * 2, 1, 3); }
  rect(2, 7, 12, 1, 3); rect(2, 19, 12, 2, 3);
  // 갇힌 폰: 붉게 달아오른 안쪽을 등지고 선 어두운 실루엣, 창살 뒤
  rect(3, 8, 10, 11, 5); rect(5, 9, 6, 4, 4);
  rect(6, 10, 4, 4, 6); rect(5, 14, 6, 1, 6); rect(6, 15, 4, 2, 6); rect(4, 17, 8, 2, 6);
  set(7, 11, 4);                      // 눈빛 하나
  for (let x = 2; x < 14; x += 3) rect(x, 8, 1, 11, 3);
  rect(5, 21, 6, 1, 3); rect(7, 22, 2, 1, 5);
  renderGrid(canvas, g, W, H, PRISON);
  return detail(canvas, { brick: null, spill: 3 });
}

// 112×112 바닥: 깨진 판석, 자갈 마당, 균열과 이끼, 붉은 착륙 표시, 낮은 담
function drawFloor(canvas, lay) {
  const W = TEX;
  canvas.width = W; canvas.height = W;
  const c = canvas.getContext('2d');
  const px = (x, y, col) => { c.fillStyle = col; c.fillRect(x, y, 1, 1); };
  const T = { t: ['#4b4753', '#44404c', '#524d5a', '#3f3b47'], grout: '#2a2731', gravel: ['#3a3640', '#332f39', '#423d48'], moss: ['#34402f', '#2a3426'], crack: '#1c1a21', wall: '#5c5866', wallDk: '#26232c', red: '#ff6a4f', redDk: '#7a2a22' };
  const hsh = (a, b) => (((a * 73856093) ^ (b * 19349663)) >>> 0);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const row = y >> 3, off = (row & 1) * 5;
    const bx = (x + off) >> 3;
    const grout = (y & 7) === 7 || ((x + off) & 7) === 7;
    const h = hsh(bx, row);
    let col = grout ? T.grout : T.t[h % 4];
    if (!grout && h % 11 === 0 && ((x + y) & 1)) col = T.grout;   // 깨진 판석
    px(x, y, col);
  }
  // 자갈 마당 (본채 앞): 가장자리는 판석과 섞이며 흩어진다
  const [kx, ky] = lay.keep;
  for (let y = ky - 2; y < ky + 30; y++) for (let x = kx - 30; x < kx + 30; x++) {
    const e = Math.min(x - (kx - 30), kx + 29 - x, ky + 29 - y);
    if (e < 3 && hsh(x, y) % 3 >= e) continue;
    px(x, y, T.gravel[(hsh(x, y) >> 3) % 3 === 0 ? 2 : hsh(x >> 1, y >> 1) % 2]);
  }
  // 본채 그림자 (오른쪽 아래로 드리운다)
  c.fillStyle = 'rgba(8,6,12,.45)';
  c.fillRect(kx - 27, ky - 4, 58, 6);
  c.fillStyle = 'rgba(8,6,12,.25)';
  c.fillRect(kx - 24, ky + 2, 56, 3);
  // 쇠살문에서 착륙장까지 이어지는 디딤돌 길
  const [px1, py1] = lay.pad;
  for (let i = 0; i <= 10; i++) {
    const t = i / 10, x = Math.round(kx + (px1 - kx) * t * t), y = Math.round(ky + 2 + (py1 - 12 - ky) * t);
    c.fillStyle = '#5f5a68'; c.fillRect(x - 2, y, 4, 2);
    c.fillStyle = '#6f6a78'; c.fillRect(x - 2, y, 3, 1);
    c.fillStyle = '#2a2731'; c.fillRect(x - 2, y + 2, 4, 1);
  }
  // 붉은 빛이 비친 물웅덩이
  for (const [x0, y0, r] of [[kx - 20, ky + 34, 4], [kx + 34, ky + 12, 3]]) for (let y = -r; y <= r; y++) for (let x = -r * 2; x <= r * 2; x++) {
    const v = (x / 2) ** 2 + y * y; if (v > r * r) continue;
    px(x0 + x, y0 + y, v < r * r * 0.25 && x < 0 ? '#7a3a34' : (x + y) & 1 ? '#1d1b24' : '#25222c');
  }
  // 균열
  let s = 77;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 9; i++) {
    let x = 8 + rnd() * 96, y = 8 + rnd() * 96;
    for (let j = 0; j < 14; j++) { px(x | 0, y | 0, T.crack); x += rnd() * 2 - 0.6; y += rnd() * 2 - 1; }
  }
  // 이끼
  for (let i = 0; i < 140; i++) { const x = (rnd() * W) | 0, y = (rnd() * W) | 0; if (x < 6 || y < 6 || x > W - 7 || y > W - 7) px(x, y, T.moss[i & 1]); }
  // 착륙 표시 (붉은 원과 X)
  const [px0, py0] = lay.pad;
  for (let y = -12; y <= 12; y++) for (let x = -12; x <= 12; x++) {
    const d = Math.hypot(x, y);
    if (d > 12) continue;
    let col = d > 10.6 ? T.red : d > 9.4 ? T.redDk : '#26222b';
    if (d < 8 && (Math.abs(x - y) < 1.2 || Math.abs(x + y) < 1.2)) col = T.redDk;
    px(px0 + x, py0 + y, col);
  }
  // 낮은 담
  c.fillStyle = T.wallDk; c.fillRect(0, 0, W, 5); c.fillRect(0, W - 5, W, 5); c.fillRect(0, 0, 5, W); c.fillRect(W - 5, 0, 5, W);
  c.fillStyle = T.wall; c.fillRect(1, 1, W - 2, 2); c.fillRect(1, W - 4, W - 2, 2); c.fillRect(1, 1, 2, W - 2); c.fillRect(W - 4, 1, 2, W - 2);
  c.fillStyle = T.red;
  for (const [x, y] of [[2, 2], [W - 4, 2], [2, W - 4], [W - 4, W - 4]]) c.fillRect(x, y, 2, 2);   // 모서리 경고등
  // 담 안쪽 그늘 (담 높이만큼 바닥이 어둡다)
  c.fillStyle = 'rgba(8,6,12,.35)'; c.fillRect(5, 5, W - 10, 2); c.fillRect(5, 5, 2, W - 10);
  c.fillStyle = 'rgba(8,6,12,.18)'; c.fillRect(5, 7, W - 10, 1); c.fillRect(7, 5, 1, W - 10);
  // 담 위 돌 이음매
  c.fillStyle = T.wallDk;
  for (let i = 8; i < W - 6; i += 7) { c.fillRect(i, 1, 1, 2); c.fillRect(i, W - 4, 1, 2); c.fillRect(1, i, 2, 1); c.fillRect(W - 4, i, 2, 1); }
  return canvas;
}

// 절벽 벽면: 위는 철창이 박힌 석벽, 아래는 거친 바위
function drawWall(canvas, w = 112, h = 64, seed = 3) {
  canvas.width = w; canvas.height = h;
  const c = canvas.getContext('2d');
  const T = { s: ['#4d4956', '#433f4c', '#38353f'], mortar: '#24212a', rock: ['#3b3742', '#2d2a33', '#211e26', '#16141a'], glow: '#ff6a4f', glow2: '#8e2f25', bar: '#1a171d' };
  const wallH = Math.round(h * 0.4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let col;
    if (y < wallH) {
      const row = y >> 2, off = (row & 1) * 4;
      col = (y & 3) === 3 || ((x + off) & 7) === 7 ? T.mortar : T.s[(((x + off) >> 3) * 7 + row * 3) % 3];
    } else {
      const n = Math.sin(x * 0.41 + seed) * Math.cos(y * 0.27 + x * 0.05) + Math.sin(x * 0.13 - y * 0.33 + seed * 2);
      const k = (y - wallH) / (h - wallH);
      col = T.rock[Math.min(3, Math.max(0, Math.floor(k * 2.4 + n * 0.55 + 0.4)))];
    }
    c.fillStyle = col; c.fillRect(x, y, 1, 1);
  }
  // 작은 철창 감방 창
  for (let x = 8; x < w - 8; x += 18) {
    // 창 둘레로 번지는 빛과 창턱, 아래로 흐른 녹물
    c.fillStyle = 'rgba(255,90,60,.16)'; c.fillRect(x - 3, 3, 11, 15);
    c.fillStyle = 'rgba(255,90,60,.12)'; c.fillRect(x - 4, 2, 13, 18);
    c.fillStyle = '#6a6574'; c.fillRect(x - 2, 16, 9, 1);
    c.fillStyle = '#7a3a2c'; c.fillRect(x + 1, 17, 1, 4); c.fillRect(x + 4, 17, 1, 2);
    c.fillStyle = T.glow2; c.fillRect(x - 1, 5, 7, 11);
    c.fillStyle = T.glow; c.fillRect(x, 6, 5, 9);
    c.fillStyle = T.bar; c.fillRect(x + 1, 6, 1, 9); c.fillRect(x + 3, 6, 1, 9);
  }
  return canvas;
}

function rotated(src) {
  const c = document.createElement('canvas');
  c.width = src.height; c.height = src.width;
  const x = c.getContext('2d');
  x.translate(0, src.width);
  x.rotate(-Math.PI / 2);
  x.drawImage(src, 0, 0);
  return c;
}

export function createExile({ worldEl, CELL, SIZE }) {
  const st = { x: -3 * CELL, y: SIZE / 2 + 0.4 * CELL, z: 40, ph: 4.2 };
  const lay = { keep: [0, -40], watch: [-70, 58], pad: [48, 52] };
  const g = document.createElement('div');
  g.className = 'station station-exile';
  g.innerHTML = `
    <div class="isle" style="width:${ISLE}px;height:${ISLE}px;left:${-ISLE / 2}px;top:${-ISLE / 2}px">
      <canvas class="isle-floor"></canvas>
      <div class="isle-face s"></div><div class="isle-face w"></div><div class="isle-face e"></div>
    </div>`;
  drawFloor(g.querySelector('.isle-floor'), { keep: lay.keep.map(toTex), pad: lay.pad.map(toTex) });
  g.querySelector('.isle-face.s').append(drawWall(document.createElement('canvas'), 112, 64, 3));
  for (const [k, seed] of [['w', 5], ['e', 8]]) g.querySelector('.isle-face.' + k).append(rotated(drawWall(document.createElement('canvas'), 112, 64, seed)));

  const bbs = [];
  const add = (cls, x, y, w, h, canvas, z = 0, extra = '') => {
    const el = document.createElement('div');
    el.className = 'bb ' + cls;
    el.style.transform = `translate3d(${x}px, ${y}px, ${z}px)`;
    el.innerHTML = `<div class="stand" style="width:${w}px;height:${h}px">${extra}</div>`;
    if (canvas) el.querySelector('.stand').append(canvas);
    bbs.push({ el, y });
    return el;
  };
  const mk = () => document.createElement('canvas');
  add('keep', lay.keep[0], lay.keep[1], 56 * K, 84 * K, drawKeep(mk()), 0,
    '<span class="tower-tag">유배지 · EXILE</span><div class="alarm-glow"></div>');
  add('watch', lay.watch[0], lay.watch[1], 20 * K, 64 * K, drawWatch(mk()), 0, '<div class="searchlight"></div>');
  // 쇠살문 양옆 화로 (두 장면을 번갈아 보여 불꽃이 흔들린다)
  const braziers = [-24, 24].map(dx => {
    const el = add('brazier', lay.keep[0] + dx, lay.keep[1] + 4, 9 * K, 16 * K, drawBrazier(mk(), 0), 0, '<div class="fire-glow"></div>');
    const alt = drawBrazier(mk(), 1); alt.style.display = 'none';
    el.querySelector('.stand').append(alt);
    return el.querySelectorAll('.stand canvas');
  });
  // 앞·옆 울타리
  for (const x of [-84, -32, 20, 72]) add('fence', x, 104, 40 * K * 0.9, 16 * K * 0.9, drawFence(mk()));
  for (const y of [-60, 0, 52]) for (const x of [-98, 98]) add('fence', x, y, 14 * K * 0.9, 16 * K * 0.9, drawFence(mk(), 14));
  bbs.sort((a, b) => a.y - b.y).forEach(b => g.append(b.el));

  // 섬 밑으로 늘어진 쇠사슬과 매달린 철장 (z가 음수라 섬 아래 허공에 걸린다)
  // 빌보드는 기울어 서 있으므로 높이 h는 화면 위쪽(y -cos)과 위(z +sin)로 나뉜다
  const UPY = Math.cos(42 * Math.PI / 180), UPZ = Math.sin(42 * Math.PI / 180);
  const hang = (cls, x, y0, z0, w, h, canvas) => { g.append(add(cls, x, y0 + h * UPY, w, h, canvas, z0 - h * UPZ)); return { y: y0 + h * UPY, z: z0 - h * UPZ }; };
  let cage;
  for (const [x, len] of [[-92, 40], [-40, 60], [30, 52], [88, 34]]) {
    const end = hang('chain', x, ISLE / 2, 0, 7 * K, len * K, drawChain(mk(), len));
    if (x === -40) { hang('cage', x, end.y - 4 * K * UPY, end.z + 4 * K * UPZ, 16 * K, 24 * K, drawCage(mk())); cage = g.lastChild; }
  }

  // 구름
  const clouds = [];
  [[-150, -40, -40], [150, 30, -50], [-110, 150, -90], [120, 140, -80], [0, -150, -110], [-190, 80, -140]].forEach(([x, y, z], i) => {
    const w = 200 * (0.75 + (i % 3) * 0.2);
    const el = add('cloud', x, y, w, w * 32 / 72, drawCloud(mk(), 'black', i + 31), z);
    g.append(el);
    clouds.push({ el, x, y, z, ph: i * 1.9, amp: 10 + (i % 4) * 5 });
  });

  worldEl.append(g);
  g.style.transform = `translate3d(${st.x}px, ${st.y}px, ${st.z}px)`;

  const [padX, padY] = lay.pad;
  const frontFence = bbs.find(b => b.el.classList.contains('fence') && b.y > padY).el;
  return {
    // 착륙장의 월드 좌표 (카메라를 맞출 때)
    padWorld: () => ({ x: st.x + padX, y: st.y + padY, z: st.z }),
    // 말을 섬 위 착륙장에 내려놓는다. 섬과 함께 떠다니고, 앞 울타리에 가려진다.
    dock(el) { el.style.transform = `translate(${padX}px, ${padY}px)`; g.insertBefore(el, frontFence); },
    alarm(on) { g.classList.toggle('alerted', on); },
    update(t) {
      st.z = 40 + Math.sin(t * 0.0008 + st.ph) * 11;
      g.style.transform = `translate3d(${st.x}px, ${st.y}px, ${st.z.toFixed(1)}px)`;
      const fr = Math.floor(t / 170) & 1;
      braziers.forEach(([a, b], i) => { const f = fr ^ i; a.style.display = f ? 'none' : ''; b.style.display = f ? '' : 'none'; });
      cage.querySelector('.stand canvas').style.transform = `rotate(${(Math.sin(t * 0.0011) * 4).toFixed(2)}deg)`;
      for (const c of clouds) {
        const ox = Math.sin(t * 0.00012 + c.ph) * c.amp;
        c.el.style.transform = `translate3d(${(c.x + ox).toFixed(1)}px, ${c.y}px, ${(c.z - (st.z - 40)).toFixed(1)}px)`;
      }
    },
  };
}
