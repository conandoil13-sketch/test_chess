// 도킹 컷씬의 거대한 승급 타워 (아트만). 지도 위 승급소 첨탑(tower-grid.js promoTowerGrid, 52×170 칸)을
// 그대로 4배로 키워, 칸마다 재질에 맞는 디테일과 명암을 새로 그린다. 로켓과 같은 도트 크기라 로켓보다 4배 넘게 크다.
//   돌(1)  : 원통 명암(왼쪽 위 빛, 오른쪽 가장자리로 어두워짐) + 엇갈린 돌 줄눈 + 돌마다 조금씩 다른 톤 + 띠 아래 그늘
//   띠(3)  : 처마 몰딩(위 하이라이트 → 톱니 장식 → 아래 그늘)
//   창(4)  : 위가 밝은 빛 유리, 멀리언·가로 창살, 깊이 들어간 창틀(왼쪽 밝고 오른쪽 어두움), 밝은 창턱
//   문(6)  : 깊은 어둠 + 아치 테
//   장미창 : 원형 꽃잎 창살을 새로 그린다
// 명암은 모두 램프 단계 + 4×4 Bayer 디더 (알파 없음).
//   const T = paintGrandTower();  // { w, h, d: Uint32Array, cx, deckY, deckX0, deckX1, armX0, pylonX, glows }
import { promoTowerGrid } from './tower-grid.js';
import { hash } from './noise.js';

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const dith = (x, y, k) => k * 16 > BAYER[(y & 3) * 4 + (x & 3)];
const rgb = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
const pack = c => c[0] | (c[1] << 8) | (c[2] << 16) | 0xff000000;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

const K = 4;                       // 지도 첨탑 한 칸 = 4×4 도트
const OX = 46;                     // 첨탑 가운데가 x≈150 에 오게
export const TW = 480;

const INK = pack([18, 16, 26]);
const STONE = ['#fbfaff', '#eceaf3', '#d9d7e2', '#c2c0cd', '#a8a6b4', '#8d8b9a', '#706e7e', '#535162', '#3a3848'].map(rgb).map(pack);
const GLASS = ['#f4fdff', '#c8f0ff', '#8ad8ff', '#4eaeea', '#2e74ba', '#1c4580'].map(rgb).map(pack);
const LEAD = pack([36, 46, 74]), REVEAL = pack([40, 44, 66]);
const DOOR = ['#4a4e6a', '#363a52', '#262a3e', '#181b2a'].map(rgb).map(pack);
const ramp = (R, f, x, y) => { f = clamp(f, 0, R.length - 1); const i = Math.floor(f); return R[Math.min(R.length - 1, i + (dith(x, y, f - i) ? 1 : 0))]; };

export function paintGrandTower() {
  const { g, W: GW, H: GH } = promoTowerGrid();
  const TH = GH * K;
  const d = new Uint32Array(TW * TH);
  const cell = (x, y) => (x < 0 || y < 0 || x >= GW || y >= GH ? 0 : g[y * GW + x]);
  const put = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < TW && y < TH) d[y * TW + x] = c; };

  // 칸이 속한 가로 덩어리(빈칸 전까지)와 같은 값의 세로·가로 범위
  const spanX = (sx, sy) => { let a = sx, b = sx; while (cell(a - 1, sy)) a--; while (cell(b + 1, sy)) b++; return [a, b]; };
  const runX = (sx, sy, v) => { let a = sx, b = sx; while (cell(a - 1, sy) === v) a--; while (cell(b + 1, sy) === v) b++; return [a, b]; };
  const runY = (sx, sy, v) => { let a = sy, b = sy; while (cell(sx, a - 1) === v) a--; while (cell(sx, b + 1) === v) b++; return [a, b]; };
  const isOpen = v => v === 4 || v === 6;
  const colTop = (sx, sy) => { let t = sy; while (cell(sx, t - 1)) t--; return t; };
  // 창의 뾰족 아치: 맨 아래 줄 폭으로 두 원호를 그려 안쪽만 유리로 남긴다
  const archInfo = (sx, sy, v) => {
    const [t0, t1] = runY(sx, sy, v), [l, r] = runX(sx, t1, v);
    return { t0, t1, l, r, ww: (r - l + 1) * K, wh: (t1 - t0 + 1) * K };
  };
  const inArch = (A, X, Y) => {
    const wx = X - A.l * K + 0.5, wy = Y - A.t0 * K + 0.5, base = Math.min(A.wh * 0.5, A.ww * 0.9);
    if (wx < 0 || wx > A.ww) return false;
    if (wy >= base) return true;
    return Math.hypot(wx - A.ww, wy - base) <= A.ww && Math.hypot(wx, wy - base) <= A.ww;
  };
  const bumps = [];

  // 장미창: 지도 첨탑의 작은 원을 큰 꽃잎 창으로 바꿔 그린다
  const RX = 26 * K, RY = 142 * K + 2, RR = 15;
  const inRose = (sx, sy) => sx >= 22 && sx <= 29 && sy >= 138 && sy <= 146;

  for (let Y = 0; Y < TH; Y++) for (let X = 0; X < GW * K; X++) {
    const sx = Math.floor(X / K), sy = Math.floor(Y / K), v = cell(sx, sy);
    if (!v) continue;
    const PX = X + OX;
    const [a, b] = spanX(sx, sy);
    const half = (b - a + 1) * K / 2, nx = (X + 0.5 - (a * K + half)) / half;   // 덩어리 안에서 -1(왼쪽) ~ 1(오른쪽)
    const down = Y / TH;

    if (inRose(sx, sy) && (isOpen(v) || Math.hypot(X + 0.5 - RX, Y + 0.5 - RY) < RR + 3)) {
      const dx = X + 0.5 - RX, dy = Y + 0.5 - RY, r = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
      if (r < RR + 3) {
        const petal = Math.cos(ang * 8) * 0.5 + 0.5, k = r / RR;
        let c;
        if (k > 1.13) c = ramp(STONE, 1 + nx * 2 + (dy > 0 ? 1.2 : 0), PX, Y);        // 바깥 돌 테
        else if (k > 1.0) c = REVEAL;
        else if (k < 0.16) c = GLASS[0];
        else if ((k > 0.34 && k < 0.42) || (k > 0.42 && Math.abs(Math.sin(ang * 8)) < 0.18) || (k > 0.72 && k < 0.78)) c = LEAD;
        else c = ramp(GLASS, 0.6 + k * 2.6 - petal * 1.2 + (dx + dy) / RR * 0.5, PX, Y);
        put(PX, Y, c);
        continue;
      }
    }

    // 창·문 칸이지만 뾰족 아치 바깥이면 돌로 칠한다
    let mat = v;
    if (isOpen(v) && !inArch(archInfo(sx, sy, v), X, Y)) mat = 1;
    const wpx = (b - a + 1) * K;                       // 이 덩어리의 폭(px)
    // 작은 첨탑·바늘 첨탑: 꼭대기 세 칸은 뾰족하게, 옆으로 크로켓
    if (mat === 1 && wpx <= 12 || sy < 23) {
      const top = colTop(sx, sy) * K, k = (Y - top) / 14;
      if (wpx <= 12 && k < 1 && Math.abs(nx) > k + 0.08) continue;
      if (Y % 7 === 3 && (X === a * K || X === (b + 1) * K - 1)) bumps.push([PX + (X === a * K ? -1 : 1), Y, X === a * K]);
    }
    if (mat === 1) {
      // 돌: 원통 명암(코어 그늘 + 오른쪽 끝 반사광) + 세로 골 + 줄눈 + 돌 톤 + 띠 아래 그늘 + 창틀
      const row = Math.floor(Y / 6), bx = Math.floor((X + (row & 1) * 5) / 10);
      let f = 1.9 + nx * 3.2 + Math.max(0, nx) * 1.3 + down * 0.9 + (hash(bx, row, 7) - 0.5) * 0.9 - Math.max(0, nx - 0.8) * 6;
      if (half > 26) { const m = ((Math.round(X + 0.5 - (a * K + half)) % 14) + 14) % 14; if (m === 0) f -= 1.1; else if (m === 1) f += 1.4; else if (m === 2) f += 0.5; }
      if (isOpen(v)) f += 1.2;                                                    // 아치 어깨 안쪽은 그늘
      // 블라인드 아케이드: 창이 없는 넓은 벽에 파인 뾰족 아치 판 (안쪽 왼벽은 그늘, 오른벽은 빛)
      if (half > 26 && v === 1 && ![-1, 0, 1].some(o => isOpen(cell(sx + o, sy)) || isOpen(cell(sx + o, sy - 1)) || isOpen(cell(sx + o, sy + 1)))) {
        const rel = Math.round(X + 0.5 - (a * K + half)), m = ((rel + 8) % 16 + 16) % 16;
        const [s0, s1] = runY(sx, sy, 1), top = s0 * K + 9, bot = s1 * K + K - 5;
        if (bot - top > 22 && m >= 4 && m <= 11 && Y >= top && Y <= bot) {
          const px_ = m - 4 + 0.5, py = Y - top + 0.5, sp = 7;   // 폭 8, 어깨 높이 7
          const inside = py >= sp || (Math.hypot(px_ - 8, py - sp) <= 8 && Math.hypot(px_, py - sp) <= 8);
          if (inside) {
            f += 1.1;
            if (m === 4 || (py < sp && Math.hypot(px_, py - sp) > 7)) f += 1.6;          // 왼쪽 안벽·아치 아래 그늘
            else if (m === 11) f -= 1.2;                                                  // 오른쪽 안벽은 빛
            if (Y === bot) f -= 1.4;                                                      // 판 아래 턱
          }
        }
      }
      if (Y % 6 === 5 || (X + (row & 1) * 5) % 10 === 0) f += 1.0;
      const lc = Y % K;
      if (cell(sx, sy - 1) === 3 && lc < 3) f += 1.6 - lc * 0.5;                 // 처마 아래 그늘
      if (isOpen(cell(sx + 1, sy)) && X % K === K - 1) f -= 1.4;                // 창 왼쪽 틀 (빛 받음)
      if (isOpen(cell(sx - 1, sy)) && X % K === 0) f += 1.6;                    // 창 오른쪽 틀 (그늘)
      if (isOpen(cell(sx, sy - 1)) && lc === 0) f -= 1.8;                       // 창턱
      put(PX, Y, ramp(STONE, f, PX, Y));
    } else if (mat === 3) {
      // 띠: 위 하이라이트 → 톱니 장식 → 아래 그늘
      const [t0, t1] = runY(sx, sy, 3), p = (Y - t0 * K) / ((t1 - t0 + 1) * K);
      let f = 1.6 + nx * 3.0 + Math.max(0, nx) * 1.2 + down * 0.6;
      if (p < 0.2) f -= 1.4;
      else if (p > 0.45 && p < 0.7) f += X % 4 < 2 ? 0 : 1.8;
      else if (p >= 0.7) f += 2.2;
      put(PX, Y, ramp(STONE, f, PX, Y));
    } else if (mat === 4) {
      // 빛 유리: 아치 테두리 안쪽 한 겹은 깊은 창틀 그늘
      const A = archInfo(sx, sy, 4);
      const wx = X - A.l * K, ww = A.ww, wy = Y - A.t0 * K, wh = A.wh;
      let c;
      if (wx >= ww - 1 || !inArch(A, X, Y - 1) || !inArch(A, X + 1, Y) || !inArch(A, X - 1, Y)) c = REVEAL;
      else if (ww >= 12 && wx === Math.floor(ww / 2)) c = LEAD;                                                 // 멀리언
      else if (wh > 10 && wy > 3 && wy % 7 === 3) c = LEAD;                                                     // 가로 창살
      else c = ramp(GLASS, (wy / wh) * 3.6 + (wx / ww) * 1.1 - 0.3, PX, Y);
      put(PX, Y, c);
    } else if (mat === 6) {
      // 문 안쪽: 깊은 어둠 + 아치 테 두 겹(밝은 돌, 그늘)
      const A = archInfo(sx, sy, 6);
      const edge = !inArch(A, X, Y - 2) || !inArch(A, X + 2, Y) || !inArch(A, X - 2, Y);
      const edge1 = !inArch(A, X, Y - 1) || !inArch(A, X + 1, Y) || !inArch(A, X - 1, Y);
      // 문짝 두 장: 세로 판자, 쇠띠 둘, 가운데 틈, 징
      const dx = X - A.l * K, mid = Math.floor(A.ww / 2), dy = Y - A.t0 * K;
      let c;
      if (edge1) c = STONE[2];
      else if (edge) c = REVEAL;
      else if (dx === mid) c = INK;
      else if (dy % 12 === 7 || dy % 12 === 8) c = dy % 12 === 7 ? pack([92, 98, 124]) : pack([30, 32, 48]);
      else if (Math.abs(dx - mid) === 3 && dy % 6 === 2) c = pack([150, 156, 180]);
      else c = ramp(DOOR, 0.6 + nx * 1.2 + (dx % 3 === 0 ? 0.9 : 0), PX, Y);
      put(PX, Y, c);
    }
  }
  // 크로켓: 첨탑 옆구리에 붙은 작은 돌 잎 (왼쪽은 빛, 오른쪽은 그늘)
  for (const [x, y, left] of bumps) if (!d[y * TW + x]) { put(x, y, left ? STONE[1] : STONE[6]); put(x + (left ? -1 : 1), y - 1, left ? STONE[2] : STONE[7]); }
  // 먹선: 빈칸이 칠해진 칸과 닿으면
  const filled = d.slice();
  for (let Y = 0; Y < TH; Y++) for (let X = 0; X < TW; X++) {
    if (filled[Y * TW + X]) continue;
    const n = (x, y) => x >= 0 && y >= 0 && x < TW && y < TH && filled[y * TW + x];
    if (n(X + 1, Y) || n(X - 1, Y) || n(X, Y + 1) || n(X, Y - 1)) d[Y * TW + X] = INK;
  }

  const cx = OX + 26 * K;
  const glows = [
    [OX + RX, RY, 30, '#5ad8ff', 0.45],               // 장미창
    [cx, 155 * K, 26, '#3a90c0', 0.3],                // 정문 안
    [cx, 3 * K, 12, '#c8f6ff', 0.75],                 // 꼭대기 빛
    [cx, 10 * K, 6, '#9ae8ff', 0.4],
    [cx, 33 * K, 14, '#5ad8ff', 0.25],
    [cx, 60 * K, 18, '#5ad8ff', 0.22],
    [cx, 88 * K, 22, '#5ad8ff', 0.2],
    [cx, 120 * K, 24, '#5ad8ff', 0.2],
  ];

  // ---- 계류대: 4단 오른쪽(바깥 작은 첨탑 너머)에서 뻗은 돌 단 + 까치발 + 끝 기둥 ----
  const deckY = 128 * K, deckX0 = OX + 47 * K, deckX1 = deckX0 + 150;
  const armX0 = OX + 43 * K;      // 집게 팔이 나오는 곳: 4단 바깥 작은 첨탑의 오른쪽 면
  const ST = STONE;
  for (let y = deckY; y <= deckY + 9; y++) for (let x = deckX0; x <= deckX1; x++) {
    const e = x === deckX1 || y === deckY + 9 || y === deckY;
    put(x, y, e ? INK : y < deckY + 3 ? ramp(ST, 1 + (x - deckX0) / 150 * 2, x, y) : (x & 7) === 0 ? ST[7] : y < deckY + 6 ? ST[4] : ST[6]);
  }
  for (let x = deckX0 + 8; x < deckX1 - 4; x += 24) put(x, deckY + 2, pack([90, 210, 255]));   // 유도등
  for (let k = 0; k < 4; k++) {   // 까치발: 단 밑에서 벽 쪽으로 비스듬히
    const x0 = deckX0 + 14 + k * 38;
    for (let j = 0; j < 24 - k * 3; j++) for (let i = 0; i < 5; i++) put(x0 - j * 0.6 + i, deckY + 10 + j, i === 0 || i === 4 ? INK : ST[i < 2 ? 4 : 6]);
  }
  const PY = deckX1 - 8;          // 끝 기둥 (집게 팔이 달린다)
  for (let y = deckY - 150; y <= deckY; y++) for (let x = -6; x <= 6; x++) put(PY + x, y, Math.abs(x) === 6 || y === deckY - 150 ? INK : ramp(ST, 2.4 + (x / 6) * 2.4 + ((y % 6 === 5) ? 1 : 0), PY + x, y));
  for (let y = deckY - 196; y < deckY - 150; y++) {   // 기둥 꼭대기 작은 첨탑
    const t = (y - (deckY - 196)) / 46, hw = Math.round(t * 5);
    for (let x = -hw - 1; x <= hw + 1; x++) put(PY + x, y, Math.abs(x) > hw ? INK : ramp(ST, 2 + (x / Math.max(1, hw)) * 2.2, PY + x, y));
  }

  return { w: TW, h: TH, d, cx, deckY, deckX0, deckX1, armX0, pylonX: PY, glows };
}
