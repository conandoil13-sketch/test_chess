// 로켓 비행 컷씬 (아트만). promotion.js 의 CUTSCENE 네 장면을 장면 id 로 받아 한 컷씩 그린다.
//   ignite  : 탑승장 정면. 분사구에 하늘빛 불꽃이 붙고 증기가 갑판을 덮는다 (점화 순간 3-2-1 흔들림)
//   liftoff : 로켓을 따라 정수 픽셀로 고개를 든다. 갑판·구름 바다가 아래로 빠지고 연기 기둥이 남는다
//   orbit   : 옆으로 흐르는 시차 스크롤. 누운 로켓 뒤로 별이 끌리고, 구름 바다 너머로 승급 타워 섬이 들어온다
//   dock    : 거대한 승급 타워(로켓의 다섯 배) 옆 계류대에 로켓이 내려앉아 집게가 물리면, 로켓을 두고
//             타워를 따라 꼭대기 빛까지 고개를 든 뒤 4단계로 어두워진다
// 그림: 탑승장 배경·로켓(boarding.js), 거대한 승급 타워(grand-tower.js, 지도 첨탑과 같은 생김새).
// 문법은 Lemo-Opuscar pixel-rpg: 12fps 계단 움직임, 정수 카메라, Bayer 디더, 알파 대신 팔레트 단계 페이드.
import { createFrame, clearFrame, composite, painterFor, hex } from './vendor/pixelfx/core/index.js';
import { bakeDeck, paintRocket, ROCKET_BASE, ROCKET_CX, W, H } from './boarding.js';
import { paintGrandTower } from './grand-tower.js';
import { hash, fbm } from './noise.js';

const FPS = 12, STEP = 1 / FPS;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const dith = (x, y, k) => k * 16 > BAYER[(y & 3) * 4 + (x & 3)];
const rgb = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
const pack = c => c[0] | (c[1] << 8) | (c[2] << 16) | 0xff000000;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = { out3: t => 1 - (1 - t) ** 3, in2: t => t * t, io: t => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2 };
const INK = pack([18, 16, 26]);

// 하늘빛 성화(聖火) 불꽃: 탑승장 로켓의 창빛과 같은 색 계열
const FLAME = ['#ffffff', '#d8f8ff', '#8ae4ff', '#3cb8f0', '#1a78b8', '#0e3a66'].map(rgb).map(pack);
const SPACE = ['#030208', '#06050d', '#0a0918', '#100e24'].map(rgb);

// 투명(0) 칸이 있는 작은 그림
const layer = (w, h) => ({ w, h, d: new Uint32Array(w * h) });
// 시계 방향 90도: 위(첨탑)가 오른쪽을 본다
function rotCW(L) {
  const R = layer(L.h, L.w);
  for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) R.d[x * R.w + (L.h - 1 - y)] = L.d[y * L.w + x];
  return R;
}
function blit(dst, L, ox, oy) {
  ox |= 0; oy |= 0;
  const y0 = Math.max(0, -oy), y1 = Math.min(L.h, H - oy), x0 = Math.max(0, -ox), x1 = Math.min(L.w, W - ox);
  for (let y = y0; y < y1; y++) {
    const s = y * L.w, d = (y + oy) * W + ox;
    for (let x = x0; x < x1; x++) { const v = L.d[s + x]; if (v) dst[d + x] = v; }
  }
}
// 넓은 띠(가로로 감기는 그림)를 dx 만큼 밀어서 깐다
function blitWrap(dst, L, dx, oy) {
  const sh = ((Math.round(dx) % L.w) + L.w) % L.w;
  for (let y = 0; y < L.h; y++) {
    const yy = y + oy; if (yy < 0 || yy >= H) continue;
    for (let x = 0; x < W; x++) { const v = L.d[y * L.w + ((x + sh) % L.w)]; if (v) dst[yy * W + x] = v; }
  }
}

// zoom: 정수 배율(또는 그것을 돌려주는 함수). 주지 않으면 캔버스 부모 폭에 맞춘다
export function createRocketFlight(canvas, { theme = 'white', zoom = null, isActive = () => true } = {}) {
  const low = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const lc = low.getContext('2d');
  const img = new ImageData(W, H), fr = createFrame(W, H);
  const bg = new Uint32Array(W * H);
  let shot = 'ignite', t = 0, acc = 0, last = 0, raf = 0, ctx = null, Z = 0, running = false;
  let seed = 11;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

  // ---------- 한 번만 굽는 그림 ----------
  const deck = bakeDeck(theme, { rocket: false });
  // 로켓 단독 (탑승장과 같은 좌표에서 옮겨 그린다)
  const RX0 = ROCKET_CX - 38;
  const rocket = layer(76, ROCKET_BASE + 6);
  paintRocket((x, y, c) => { x = (x | 0) - RX0; y |= 0; if (x >= 0 && y >= 0 && x < rocket.w && y < rocket.h) rocket.d[y * rocket.w + x] = pack(c); }, theme);
  const rocketSide = rotCW(rocket);
  const NOZ = [-8, 0, 8];

  // 고개를 들 때 갑판 위로 이어지는 깊은 하늘 (EXT 줄)
  const EXT = 330;
  const sky = layer(W, EXT);
  for (let y = 0; y < EXT; y++) for (let x = 0; x < W; x++) {
    const f = (y / EXT) * 1.6, i = Math.floor(f);
    let c = SPACE[Math.min(1, i + (dith(x, y, f - i) ? 1 : 0))];
    const h = hash(x, y, 41);
    if (h < 0.0022) c = h < 0.0006 ? [236, 236, 255] : [130, 130, 180];
    sky.d[y * W + x] = pack(c);
  }
  // 우주 배경 (궤도·도킹): 위는 깊고 아래로 보랏빛, 띠 모양 은하
  const space = new Uint32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const f = clamp(y / 210) ** 1.4 * 3, i = Math.floor(f);
    let c = SPACE[Math.min(3, i + (dith(x, y, f - i) ? 1 : 0))];
    const d = Math.abs((y - 70) + (x - 240) * 0.2) / 34;
    if (d < 1 && dith(x, y, (1 - d) ** 2 * clamp((fbm(x / 26, y / 14, 3, 7) - 0.35) * 2) * 0.36)) c = c.map((v, k) => Math.round(v + ([92, 74, 128][k] - v) * 0.26));
    space[y * W + x] = pack(c);
  }
  // 탑승장 하늘에서 고리 행성을 잘라 쓴다 (같은 세계, 같은 도트)
  const crop = (x0, y0, w, h, keep) => {
    const L = layer(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = deck[(y0 + y) * W + x0 + x], r = v & 255, g = (v >>> 8) & 255, b = (v >>> 16) & 255;
      if (keep(r, g, b, x, y)) L.d[y * w + x] = v;
    }
    return L;
  };
  const planet = crop(30, 14, 106, 66, (r, g, b, x, y) => Math.hypot(x - 52, y - 32) < 25.5 || r + g + b > 120);
  // 별 띠 두 겹 (궤도에서 옆으로 끌린다): 먼 별은 점, 가까운 별은 짧은 줄
  const streak = (w, n, len, s, col) => {
    const L = layer(w, 190);
    for (let i = 0; i < n; i++) {
      const x = Math.floor(hash(i, 1, s) * w), y = Math.floor(hash(i, 2, s) * 190), c = pack(col[hash(i, 3, s) < 0.3 ? 0 : 1]);
      for (let k = 0; k < len; k++) L.d[y * w + ((x + k) % w)] = k === 0 ? c : pack(col[1].map(v => v >> 1));
    }
    return L;
  };
  const starsFar = streak(960, 140, 1, 3, [[220, 220, 255], [120, 120, 170]]);
  const starsNear = streak(960, 46, 5, 5, [[240, 248, 255], [150, 170, 220]]);
  // 구름 바다 띠 두 겹 (가로로 감긴다: 노이즈 x 를 둘레 위에서 뽑는다)
  const cloudBand = (w, h, s, cols, sc) => {
    const L = layer(w, h), R = w / (Math.PI * 2);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = x / R, n = fbm(Math.cos(a) * R / sc + 50, Math.sin(a) * R / sc + y / 7, 3, s);
      const top = 8 + Math.sin(x / w * Math.PI * 12 + s) * 3 + (n - 0.5) * 10;
      if (y < top) continue;
      const f = clamp((n - 0.28) * 2.2) * (cols.length - 1), i = Math.floor(f);
      let c = cols[Math.min(cols.length - 1, i + (dith(x, y, f - i) ? 1 : 0))];
      if (y < top + 1.5) c = cols[cols.length - 1];
      L.d[y * w + x] = pack(c);
    }
    return L;
  };
  const cloudsFar = cloudBand(960, 60, 21, [[30, 26, 54], [46, 38, 76], [70, 60, 106]], 34);
  const cloudsNear = cloudBand(960, 52, 23, [[24, 20, 44], [38, 32, 64], [62, 54, 96], [110, 98, 150]], 22);

  // 도킹: 거대한 승급 타워 (로켓과 같은 도트 크기, 로켓의 다섯 배 키) + 아래 절벽 섬
  const GT = paintGrandTower();
  const grand = { w: GT.w, h: GT.h, d: GT.d };
  const TOPY = 40;                                           // 첨탑 꼭대기가 화면 위에서 40px 아래 (카메라 0일 때)
  const CAM_D = TOPY + GT.deckY - 214;                        // 계류대를 비추는 카메라
  const RCX = GT.deckX0 + 86;                                 // 로켓이 앉을 가운데
  const ROCK_Y = TOPY + GT.deckY - 1 - (ROCKET_BASE + 4);    // 앉았을 때 로켓 그림 윗변 (월드)
  // 집게 팔: [로켓 그림 안의 높이, 왼쪽(벽에서) 끝 x, 오른쪽(기둥에서) 끝 x]
  const ARMS = [[50, RCX - 11, RCX + 11], [72, RCX - 13, RCX + 13]];
  const ST = ['#9a94aa', '#6e6880', '#4e495c', '#34303f'].map(rgb).map(pack);
  function drawArms(cam, grip, lightCol) {
    const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < W && y < H) bg[y * W + x] = c; };
    const wall = GT.armX0, pyl = GT.pylonX - 7;
    for (const [ry, xl, xr] of ARMS) {
      const y = ROCK_Y + ry - cam;
      const l = Math.round(wall + 6 + grip * (xl - wall - 6)), r = Math.round(pyl - 6 - grip * (pyl - 6 - xr));
      for (let x = wall; x <= l; x++) { put(x, y - 1, INK); put(x, y, ST[0]); put(x, y + 1, ST[2]); put(x, y + 2, INK); }
      for (let x = r; x <= pyl; x++) { put(x, y - 1, INK); put(x, y, ST[1]); put(x, y + 1, ST[3]); put(x, y + 2, INK); }
      for (const x of [l, r]) { put(x, y, lightCol); put(x, y + 1, lightCol); }
    }
  }
  // 궤도에서 멀리 보이는 같은 타워: 세 칸마다 한 칸, 하늘빛 안개를 섞는다
  const farTower = (() => {
    const k = 3, L = layer(Math.ceil(GT.w / k), Math.ceil(GT.h / k)), HZ = [48, 42, 84];
    for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
      const v = GT.d[(y * k) * GT.w + x * k];
      if (!v) continue;
      const c = [v & 255, (v >>> 8) & 255, (v >>> 16) & 255].map((q, i) => Math.round(q + (HZ[i] - q) * 0.5));
      L.d[y * L.w + x] = pack(c);
    }
    return L;
  })();

  // ---------- 불꽃·연기 ----------
  // 분사구 (x, y) 에서 (ux, uy) 방향으로 길이 len 인 불꽃. 가운데가 희고 끝으로 갈수록 짙은 푸른빛
  function flame(x0, y0, ux, uy, len, w0, tt) {
    const vx = -uy, vy = ux;
    for (let j = 0; j <= len; j++) {
      const u = j / Math.max(1, len), hw = w0 * (1 - u) ** 0.7 + 0.4 * Math.sin(tt * 37 + j * 1.7);
      for (let i = -Math.ceil(hw); i <= Math.ceil(hw); i++) {
        const a = Math.abs(i) / Math.max(0.6, hw);
        if (a > 1) continue;
        const f = clamp(u * 0.9 + a * 0.55) * (FLAME.length - 1), k = Math.floor(f);
        const X = Math.round(x0 + ux * j + vx * i), Y = Math.round(y0 + uy * j + vy * i);
        if (u > 0.75 && !dith(X, Y, (1 - u) * 4)) continue;   // 끝은 디더로 끊는다
        if (X >= 0 && Y >= 0 && X < W && Y < H) bg[Y * W + X] = FLAME[Math.min(FLAME.length - 1, k + (dith(X, Y, f - k) ? 1 : 0))];
      }
    }
  }
  let puffs = [];
  const puff = (x, y, vx, vy, r, life, grow = 2.4) => puffs.push({ x, y, vx, vy, r, age: 0, life, grow });
  function stepPuffs(dt, drag = 0.7) {
    for (let i = puffs.length - 1; i >= 0; i--) {
      const v = puffs[i];
      v.age += dt; v.x += v.vx * dt; v.y += v.vy * dt; v.vx *= 1 - dt * drag; v.vy *= 1 - dt * drag * 0.6; v.r += dt * v.grow;
      if (v.age > v.life) puffs.splice(i, 1);
    }
  }
  function drawPuffs(q, oy = 0) {
    for (const v of puffs) {
      const k = 1 - v.age / v.life;
      q.disc(v.x, v.y + oy, v.r, hex(v.age < 0.35 ? '#e8f0ff' : '#aab2cc'), 0.5 * k);
    }
  }

  // 흔들림: 점화·접촉 순간 3-2-1 (8걸음), 그 뒤 엔진이 도는 동안 1px 떨림
  let kick = -1;
  const shakeAt = (step, hum) => {
    const s = kick >= 0 ? step - kick : 99;
    const amp = s < 3 ? 3 : s < 5 ? 2 : s < 8 ? 1 : hum ? (step & 1) : 0;
    return amp ? [((step * 7) % 3 - 1) * amp, ((step * 5) % 3 - 1) * amp] : [0, 0];
  };

  // ---------- 장면별 ----------
  const SHOTS = {
    ignite(q, t, n, dt) {
      bg.set(deck);
      const on = t > 0.7, g = on ? ease.out3(clamp((t - 0.7) / 0.9)) : 0;
      if (on && kick < 0) kick = n;
      const shudder = on && (n & 1) ? 1 : 0;
      blit(bg, rocket, RX0, shudder);
      const base = ROCKET_BASE + 5 + shudder;
      for (const xo of NOZ) {
        if (on) flame(ROCKET_CX + xo, base, 0, 1, 4 + g * 14 + (hash(n, xo, 3) * 4 | 0), 2.4 + g * 1.2, t);
        q.glow(ROCKET_CX + xo + 0.5, base + 2, 5 + g * 8, hex('#3aa8ff'), 0.3 + g * 0.5);
      }
      if (on) q.glow(ROCKET_CX + 0.5, base + 6, 30 + g * 40, hex('#5ad8ff'), 0.25 * g);   // 갑판에 비친 불빛
      // 점화 전엔 조금씩 새는 김, 점화하면 갑판을 덮는 증기
      const rate = on ? 60 : 5;
      for (let k = 0; k < 3; k++) if (rnd() < dt * rate) for (const s of [-1, 1]) puff(ROCKET_CX + s * (8 + rnd() * 8), ROCKET_BASE + 4 + rnd() * 4, s * (on ? 40 + rnd() * 90 : 8 + rnd() * 8), -(2 + rnd() * (on ? 14 : 3)), on ? 3 + rnd() * 3 : 1.5 + rnd() * 2, 1.8 + rnd() * 1.6, on ? 9 : 2.2);
      stepPuffs(dt);
      drawPuffs(q);
      // 정비 탑 경고등: 점화하면 빨리 깜빡인다
      const bl = (t % (on ? 0.34 : 1.0)) < 0.17;
      q.px(290, 27, bl ? hex('#ffffff') : hex('#7a1a22'));
      if (bl) q.glow(290.5, 27.5, 9, hex('#ff3a4a'), 0.65);
      windows(q, t, RX0, 0);
      return { hum: on };
    },
    liftoff(q, t, n, dt) {
      const rise = 6 + 34 * t * t;                       // 로켓이 오른 높이(월드 px)
      const cam = Math.max(0, Math.round(rise) - 2);    // 카메라는 정수 픽셀로 따라 올라간다
      // 위로 이어진 하늘 + 아래로 빠지는 탑승장
      bg.fill(pack(SPACE[0]));
      blit(bg, sky, 0, cam - EXT);
      blit(bg, { w: W, h: H, d: deck }, 0, cam);
      const ry = Math.round(cam - rise);
      blit(bg, rocket, RX0, ry);
      const base = ROCKET_BASE + 5 + ry;
      const len = 20 + Math.min(22, t * 12);
      for (const xo of NOZ) {
        flame(ROCKET_CX + xo, base, 0, 1, len + (hash(n, xo, 5) * 5 | 0), 3.6, t);
        q.glow(ROCKET_CX + xo + 0.5, base + 4, 12, hex('#3aa8ff'), 0.7);
      }
      q.glow(ROCKET_CX + 0.5, base + len * 0.6, 26, hex('#5ad8ff'), 0.35);
      // 연기는 월드에 남는다 (카메라와 함께 아래로)
      for (let k = 0; k < 4; k++) if (rnd() < dt * 22) puff(ROCKET_CX + (rnd() - 0.5) * 18, ROCKET_BASE + 4 - rise + len * (0.6 + rnd() * 0.5), (rnd() - 0.5) * 24, 4 + rnd() * 12, 3 + rnd() * 3, 2.4 + rnd() * 1.2, 7);
      if (t < 1.4) for (let k = 0; k < 2; k++) if (rnd() < dt * 30) for (const s of [-1, 1]) puff(ROCKET_CX + s * 14, ROCKET_BASE + 6, s * (50 + rnd() * 70), -rnd() * 10, 4, 2.4, 9);
      stepPuffs(dt, 0.5);
      drawPuffs(q, cam);
      windows(q, t, RX0, ry);
      return { hum: true };
    },
    orbit(q, t, n, dt) {
      bg.set(space);
      blit(bg, planet, 40 - Math.round(t * 3), 18);
      blitWrap(bg, starsFar, t * 22, 0);
      blitWrap(bg, starsNear, t * 120, 6);
      // 멀리 떠 있는 승급 타워 섬: 1초 뒤 오른쪽에서 들어온다
      const ix = Math.round(W + 10 - ease.out3(clamp((t - 0.5) / 2.7)) * 150);
      blit(bg, farTower, ix - Math.round(GT.cx / 3), 214 - farTower.h);
      if (ix < W + 20) q.glow(ix + 0.5, 214 - farTower.h + 1, 5, hex('#c8f6ff'), 0.6 + 0.2 * Math.sin(t * 3));
      blitWrap(bg, cloudsFar, t * 40, 196);
      // 누운 로켓: 위아래로 천천히 출렁인다 (정수 픽셀)
      const bob = Math.round(Math.sin(t * 2.2) * 1.5), RXs = 112, RYs = 88 + bob;
      blit(bg, rocketSide, RXs, RYs);
      for (const xo of NOZ) {
        const fy = RYs + 38 + xo, fx = RXs + 1;
        flame(fx, fy, -1, 0, 22 + (hash(n, xo, 7) * 6 | 0), 2.6, t);
        q.glow(fx - 6, fy + 0.5, 10, hex('#3aa8ff'), 0.6);
      }
      // 꼬리 연기 띠: 뒤로 흘러간다
      for (let k = 0; k < 3; k++) if (rnd() < dt * 24) puff(RXs - 22 - rnd() * 8, RYs + 38 + (rnd() - 0.5) * 20, -(110 + rnd() * 80), (rnd() - 0.5) * 10, 2 + rnd() * 2, 1.2 + rnd() * 0.6, 6);
      stepPuffs(dt, 0.2);
      drawPuffs(q);
      blitWrap(bg, cloudsNear, t * 95, 222);
      // 누운 로켓 창빛
      q.glow(RXs + 153 - 80 + 0.5, RYs + 38.5, 12, hex('#5ad8ff'), 0.3);
      q.glow(RXs + 150 + 0.5, RYs + 38.5, 4, hex('#c8f6ff'), 0.5);
      return { hum: false };
    },
    dock(q, t, n, dt) {
      // 0~2초: 타워 옆 계류대에 로켓이 내려앉는다 (카메라는 조금 내려오며 맞춘다)
      // 2.5~4.4초: 로켓을 두고 거대한 타워를 따라 꼭대기 빛까지 정수 픽셀로 고개를 든다
      const cam = Math.round(t < 2.5 ? CAM_D + 50 * (1 - ease.out3(clamp(t / 1.8))) : CAM_D * (1 - ease.io(clamp((t - 2.5) / 1.9))));
      bg.set(space);
      blit(bg, planet, 330, 30 + Math.round(cam * 0.06));
      blitWrap(bg, starsFar, t * 4, Math.round(cam * 0.1) - 20);
      blitWrap(bg, cloudsFar, t * 10, TOPY + GT.h - 70 - Math.round(cam * 0.9));
      blit(bg, grand, 0, TOPY - cam);
      shafts(cam, t);
      const land = ease.out3(clamp(t / 1.9)), touched = t >= 1.9;
      if (touched && kick < 0) kick = n;
      const grip = clamp((t - 2.0) / 0.5);
      const lamp = pack(grip >= 1 ? [90, 255, 152] : (n & 2) ? [255, 192, 74] : [122, 70, 20]);
      const ry = Math.round(ROCK_Y - (1 - land) * 260) - cam, rx = RCX - 38;
      blit(bg, rocket, rx, ry);
      if (!touched) for (const xo of NOZ) flame(RCX + xo, ry + ROCKET_BASE + 5, 0, 1, Math.round(5 + (1 - land) * 16), 2.4, t);
      for (const xo of NOZ) q.glow(RCX + xo + 0.5, ry + ROCKET_BASE + 7, touched ? 4 : 9, hex('#3aa8ff'), touched ? 0.2 : 0.55);
      drawArms(cam, grip, lamp);
      if (touched && t < 2.5 && rnd() < dt * 30) for (const s of [-1, 1]) puff(RCX + s * 14, TOPY + GT.deckY - 2, s * (30 + rnd() * 30), -(4 + rnd() * 6), 2, 1.4, 5);
      stepPuffs(dt);
      drawPuffs(q, -cam);
      for (const [ry2, xl, xr] of ARMS) for (const x of [xl, xr]) q.glow(x + 0.5, ROCK_Y + ry2 - cam + 1, 4, hex(grip >= 1 ? '#5aff98' : '#ffc04a'), grip > 0 ? 0.55 : 0);
      for (const [x, y, r, c, k] of GT.glows) q.glow(x + 0.5, TOPY + y - cam, r, hex(c), k * (0.8 + 0.2 * Math.sin(t * 1.3 + y)));
      windows(q, t, rx, ry);
      blitWrap(bg, cloudsNear, t * 26, TOPY + GT.h - 34 - cam);
      return { hum: false, fadeOut: clamp((t - 4.8) / 0.4) };
    },
  };
  // 빛줄기: 위에서 비스듬히 내려오는 50% 체크 + 가장자리 25% (알파 없이 색만 섞는다)
  function shafts(cam, t) {
    const LC = [200, 226, 255];
    for (let y = 0; y < H; y++) {
      const wy = y + cam;
      if (wy > TOPY + 640) break;
      const fall = 1 - clamp((wy - TOPY) / 640);
      for (let x = 0; x < W; x++) {
        const u = ((x + wy * 0.42 - t * 4) % 120 + 120) % 120;
        const inB = u > 20 && u < 44, edge = (u > 14 && u <= 20) || (u >= 44 && u < 50);
        if (!inB && !edge) continue;
        if (!dith(x, y, (inB ? 0.5 : 0.25) * fall)) continue;
        const i = y * W + x, v = bg[i];
        bg[i] = pack([v & 255, (v >>> 8) & 255, (v >>> 16) & 255].map((q, k) => Math.round(q + (LC[k] - q) * 0.22)));
      }
    }
  }
  // 로켓 창빛 (장미창·첨두창·꼭대기)
  function windows(q, t, rx, ry) {
    const cx = rx + 38 + 0.5, p = 0.75 + 0.25 * Math.sin(t * 1.3);
    q.glow(cx, ry + 80.5, 14, hex('#5ad8ff'), 0.35 * p);
    q.glow(cx, ry + 56, 7, hex('#5ad8ff'), 0.2 * p);
    q.glow(cx, ry + 5, 4, hex('#c8f6ff'), 0.4 + 0.2 * Math.sin(t * 2.3));
  }

  // 팔레트 단계 페이드: 4단계로만 밝기를 바꾼다
  function stepFade(level) {
    if (level >= 4) return;
    const d = img.data, k = level / 4;
    for (let i = 0; i < d.length; i += 4) { d[i] = d[i] * k; d[i + 1] = d[i + 1] * k; d[i + 2] = d[i + 2] * k; }
  }

  let n = 0;
  function render() {
    clearFrame(fr);
    const q = painterFor(fr);
    const r = SHOTS[shot](q, t, n, STEP);
    composite(fr, img.data, bg);
    const fadeIn = Math.min(4, 1 + Math.floor(t / STEP));      // 첫 세 걸음은 1/4 → 3/4
    const fadeOut = r.fadeOut ? 4 - Math.ceil(r.fadeOut * 4) : 4;
    stepFade(Math.min(fadeIn, fadeOut));
    lc.putImageData(img, 0, 0);
    const [ox, oy] = shakeAt(n, r.hum);
    ctx.fillStyle = '#030208';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(low, ox * Z, oy * Z, W * Z, H * Z);
  }

  // 화면을 정수 배율로 맞춘다 (캔버스 크기 = W·H × Z)
  function fit() {
    const z = zoom ? (typeof zoom === 'function' ? zoom() : zoom)
      : Math.max(1, Math.round((canvas.parentElement.getBoundingClientRect().width || W) * (devicePixelRatio || 1) / W));
    if (z !== Z) { Z = z; canvas.width = W * Z; canvas.height = H * Z; ctx = canvas.getContext('2d'); ctx.imageSmoothingEnabled = false; }
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (!running || !isActive()) { last = now; return; }
    acc += Math.min(0.1, last ? (now - last) / 1000 : 0); last = now;
    if (acc < STEP) return;
    acc %= STEP;
    t += STEP; n++;
    fit();
    render();
  }

  return {
    // 장면 id 로 한 컷을 처음부터 튼다
    play(id) {
      if (!SHOTS[id]) return;
      shot = id; t = 0; n = 0; acc = 0; kick = -1; puffs = []; seed = 11;
      running = true;
      fit(); render();
      if (!raf) raf = requestAnimationFrame(loop);
    },
    stop() { running = false; cancelAnimationFrame(raf); raf = 0; },
    // 시험용: 한 장면의 sec 초 시점에서 멈춘 그림 (걸음을 처음부터 다시 밟는다)
    seek(id, sec) {
      this.play(id); running = false;
      while (t + STEP <= sec) { t += STEP; n++; render(); }
    },
  };
}
