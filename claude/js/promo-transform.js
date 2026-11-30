// 승급 변신 컷씬: 승급소 제단 위의 빈 수조에서 폰이 새 계급으로 다시 새겨진다.
// promo-hall.js 가 수조 위에 깐 캔버스(수조 도트 1칸 = 캔버스 1칸)에 그린다. 12fps 계단 움직임, 4×4 베이어 디더, 3-2-1 흔들림.
//   enter    수조에 빛나는 물이 차오르고, 폰이 디더로 나타나 물속으로 가라앉는다
//   dissolve 장미창에서 빛기둥이 내려오고(흔들림), 폰이 하얗게 타며 갑주 조각이 흩어져 사라진다
//   forge    새 계급의 조각이 흰 실루엣으로 사방에서 날아와 맞춰지고, 화면이 하얗게 터진다
//   awaken   빛이 걷히면 유리와 물은 사라지고, 받침 위에 새 계급이 서서 눈을 뜬다
//   done     승급 뒤: 새 계급이 받침 위에서 숨을 쉰다
// 모든 계급이 전신 파츠를 쓴다. 파츠가 없는 계급은 지도용 작은 스프라이트를 정수배로 키워 쓴다.
import { spriteURL } from './sprites.js';

const SPR = new URL('../assets/sprites/', import.meta.url);
const SOURCES = { pawn: 'pawn/full', knight: 'knight/full', bishop: 'bishop/full', rook: 'rook/full', queen: 'queen/full' };
// pawn-tank.js 의 수조 치수와 같다
const LW = 184, IN = { x0: 14, x1: 169, y0: 24, y1: 217, surf: 31 }, BASE_Y = IN.y1 + 1, CX = LW / 2;
export const DUR = { enter: 2.4, dissolve: 2.4, forge: 2.6, awaken: 2.4 };

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const clamp = v => Math.max(0, Math.min(1, v));
const step4 = v => Math.round(clamp(v) * 4) / 4;           // 4단계 팔레트 페이드
const easeOut = v => 1 - Math.pow(1 - clamp(v), 3);
const breathAt = (t, cycle, delay) => { const p = (((t / cycle) - delay) % 1 + 1) % 1; return 0.5 - 0.5 * Math.cos(p * Math.PI * 2); };
const WHITE = [255, 246, 222], BEAM = [255, 236, 190];

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
// 4×4 반복 무늬: level 만큼 칸을 채운다 (0.25 / 0.5 / 0.75 / 1)
function bayerTile(level, rgb) {
  const c = canvas(4, 4), x = c.getContext('2d'), im = x.createImageData(4, 4);
  for (let i = 0; i < 16; i++) if (BAYER[i] < level * 16) { im.data[i * 4] = rgb[0]; im.data[i * 4 + 1] = rgb[1]; im.data[i * 4 + 2] = rgb[2]; im.data[i * 4 + 3] = 255; }
  x.putImageData(im, 0, 0);
  return c;
}
function whiteOf(img) {
  const c = canvas(img.width, img.height), x = c.getContext('2d');
  x.drawImage(img, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = `rgb(${WHITE})`; x.fillRect(0, 0, c.width, c.height);
  return c;
}
const loadImg = src => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });

const cache = {};
// 계급 도트를 파츠 묶음으로 읽는다: { w, h, cycle, layers: [{ img, white, amp, delay, dir }], eye, eyeColor }
function loadPiece(rank, theme = 'white') {
  const key = rank + ':' + theme;
  if (cache[key]) return cache[key];
  return (cache[key] = (async () => {
    let w, h, cycle = 4.4, layers, eye = null, eyeColor = null;
    if (SOURCES[rank]) {
      const base = new URL(`${SOURCES[rank]}/${theme}/`, SPR);
      const d = await (await fetch(new URL('parts.json', base))).json();
      const imgs = await Promise.all(d.layers.map(n => loadImg(new URL(`${n}.png`, base).href)));
      w = d.w; h = d.h; cycle = d.breath?.cycle || 4.4;
      layers = d.layers.map((n, i) => ({ img: imgs[i], ...(d.breath?.parts?.[n] || { amp: 0, delay: 0 }) }));
      if (d.eyes?.length) eye = [d.eyes.reduce((a, e) => a + e[0], 0) / d.eyes.length, d.eyes.reduce((a, e) => a + e[1], 0) / d.eyes.length];
      eyeColor = d.eyeColor || null;
    } else {
      // 큰 도트가 없는 계급: 지도 스프라이트를 6배로 키워 가로 띠 다섯 장으로 나눈다
      const src = await loadImg(spriteURL(rank, theme)), K = 6;
      w = src.width * K; h = src.height * K;
      const big = canvas(w, h), bx = big.getContext('2d');
      bx.imageSmoothingEnabled = false; bx.drawImage(src, 0, 0, w, h);
      const n = 5, band = Math.ceil(h / n);
      layers = Array.from({ length: n }, (_, i) => {
        const c = canvas(w, h);
        c.getContext('2d').drawImage(big, 0, i * band, w, band, 0, i * band, w, band);
        return { img: c, amp: i < 3 ? 1.2 - i * 0.3 : 0, delay: i * 0.03 };
      });
    }
    layers.forEach((l, i) => {
      l.white = whiteOf(l.img);
      const a = i * 2.39996 + 0.6, r = 30 + (i % 3) * 12;            // 흩어지는 방향: 황금각으로 고르게
      l.dir = [Math.cos(a) * r, Math.sin(a) * r * 0.8 - 10];
    });
    return { w, h, cycle, layers, eye, eyeColor };
  })().catch(e => { delete cache[key]; throw e; }));
}

export function createTransform({ cv, tankCv, wrap, geo }) {
  const ctx = cv.getContext('2d');
  const off = canvas(8, 8), offc = off.getContext('2d');
  const MASK = [0.25, 0.5, 0.75].map(l => ctx.createPattern(bayerTile(l, [255, 255, 255]), 'repeat'));
  const BEAM_P = [0.25, 0.5].map(l => ctx.createPattern(bayerTile(l, BEAM), 'repeat'));
  const FLASH_P = [0.25, 0.5, 0.75].map(l => ctx.createPattern(bayerTile(l, WHITE), 'repeat'));
  let id = null, rank = null, t0 = 0, from = null, to = null, parts = [], seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  // 디더로 비치게 그리기: level 은 0.25 단위
  function drawLevel(img, x, y, level) {
    const q = step4(level);
    if (q <= 0) return;
    if (q >= 1) { ctx.drawImage(img, x, y); return; }
    if (off.width !== img.width || off.height !== img.height) { off.width = img.width; off.height = img.height; } else offc.clearRect(0, 0, off.width, off.height);
    offc.globalCompositeOperation = 'source-over'; offc.drawImage(img, 0, 0);
    offc.globalCompositeOperation = 'destination-in'; offc.fillStyle = MASK[q * 4 - 1]; offc.fillRect(0, 0, off.width, off.height);
    offc.globalCompositeOperation = 'source-over';
    ctx.drawImage(off, x, y);
  }

  // 계급 하나: 발 위치(cx, foot) 기준. vis 실제 색, white 흰 실루엣, spread 조각 흩어짐(0 제자리 ~ 1 멀리)
  function drawPiece(P, ox, oy, foot, t, { vis = 1, white = 0, spread = 0 } = {}) {
    const x0 = Math.round(ox + CX - P.w / 2), y0 = Math.round(oy + foot - P.h);
    for (const l of P.layers) {
      const dy = -Math.round(breathAt(t, P.cycle, l.delay) * l.amp);
      const x = x0 + Math.round(l.dir[0] * spread), y = y0 + dy + Math.round(l.dir[1] * spread);
      if (white < 1) drawLevel(l.img, x, y, vis);
      if (white > 0) drawLevel(l.white, x, y, Math.min(clamp(vis), clamp(white)));
    }
    return [x0, y0];
  }
  function eyeGlow(P, x0, y0, k) {
    if (!P.eye || !P.eyeColor || k <= 0) return;
    const ex = x0 + P.eye[0] + 0.5, ey = y0 + P.eye[1] + 0.5, r = 4 + 3 * k;
    const g = ctx.createRadialGradient(ex, ey, 0, ex, ey, r);
    g.addColorStop(0, P.eyeColor + (k >= 1 ? 'aa' : '66')); g.addColorStop(1, P.eyeColor + '00');
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.fillRect(ex - r, ey - r, r * 2, r * 2); ctx.globalCompositeOperation = 'source-over';
  }

  // 수조 속 빛나는 물: f 는 차오른 정도, gold 는 금빛으로 달아오른 정도
  function drawLiquid(ox, oy, f, t, gold = 0) {
    if (f <= 0) return;
    const top = Math.round(IN.y1 - f * (IN.y1 - IN.surf)), x0 = ox + IN.x0 + 1, w = IN.x1 - IN.x0 - 1;
    const body = gold > 0.5 ? 'rgba(255, 214, 140, .34)' : 'rgba(90, 190, 225, .32)';
    const band = gold > 0.5 ? 'rgba(255, 240, 200, .5)' : 'rgba(170, 236, 250, .45)';
    ctx.fillStyle = body; ctx.fillRect(x0, oy + top, w, IN.y1 - top + 1);
    ctx.fillStyle = band; ctx.fillRect(x0, oy + top + 1, w, 3);
    ctx.fillStyle = gold > 0.5 ? 'rgb(255, 248, 226)' : 'rgb(226, 250, 255)';
    for (let x = 0; x < w; x++) ctx.fillRect(x0 + x, oy + top + Math.round(Math.sin(x * 0.17 + t * 6) * 0.8), 1, 1);
  }
  // 장미창에서 내려오는 빛기둥: 50% 체커 심, 25% 가장자리
  function drawBeam(ox, oy, level, foot) {
    const q = step4(level);
    if (q <= 0) return;
    const cx = Math.round(ox + CX), bottom = oy + foot;
    const core = 26, edge = q >= 0.75 ? 10 : 6;
    ctx.fillStyle = BEAM_P[0]; ctx.fillRect(cx - core / 2 - edge, 0, core + edge * 2, bottom);
    if (q >= 0.5) { ctx.fillStyle = BEAM_P[1]; ctx.fillRect(cx - core / 2, 0, core, bottom); }
    if (q >= 1) { ctx.fillStyle = `rgb(${BEAM})`; ctx.fillRect(cx - 3, 0, 6, bottom); }
  }
  function flash(level) {
    const q = step4(level);
    if (q <= 0) return;
    ctx.fillStyle = q >= 1 ? `rgb(${WHITE})` : FLASH_P[q * 4 - 1];
    ctx.fillRect(0, 0, cv.width, cv.height);
  }
  // 빛 알갱이: 2×2 또는 1×1, 깜박이며 올라간다
  function drawMotes(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 6 * dt;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      if (p.life < 0.3 && ((p.x | 0) + (p.y | 0)) % 2) continue;      // 꺼질 때는 디더로
      ctx.fillStyle = p.c; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.s, p.s);
    }
  }
  const mote = (x, y, c, vy = -14) => parts.push({ x, y, vx: (rnd() - 0.5) * 16, vy: vy * (0.6 + rnd() * 0.8), life: 0.8 + rnd() * 1.2, s: rnd() < 0.3 ? 2 : 1, c });

  const SHAKE = [3, -2, 1];
  let lastT = 0, shook = -1, clipped = false;
  function setClip(on) {
    if (clipped === on) return;
    clipped = on;
    // 유리와 덮개는 빛 속에 사라지고 받침만 남는다
    tankCv.style.clipPath = on ? `inset(${BASE_Y / 244 * 100}% 0 0 0)` : '';
  }

  function draw(now) {
    const g = geo();
    if (!g) return;
    if (cv.width !== g.W || cv.height !== g.H) { cv.width = g.W; cv.height = g.H; cv.style.width = g.W * g.Z + 'px'; cv.style.height = g.H * g.Z + 'px'; }
    ctx.clearRect(0, 0, cv.width, cv.height);
    wrap.style.transform = '';
    if (!id) return;
    const t = Math.floor((now - t0) / 1000 * 12) / 12, dt = Math.max(0, t - lastT);   // 12fps 계단
    lastT = t;
    const { ox, oy } = g;
    const floatFoot = P => Math.min(BASE_Y - 6, Math.round((IN.y0 + IN.y1) / 2 + P.h / 2));

    if (id === 'enter') {
      setClip(false);
      drawLiquid(ox, oy, easeOut(t / 1.8), t);
      if (from) {
        const sink = easeOut((t - 0.3) / 1.4), foot = floatFoot(from) - 22 + Math.round(sink * 22) + Math.round(Math.sin(t * 2) * 1.5);
        drawPiece(from, ox, oy, foot, t, { vis: (t - 0.2) / 0.6, white: 0 });
      }
      if (rnd() < dt * 9) mote(ox + IN.x0 + 8 + rnd() * (IN.x1 - IN.x0 - 16), oy + IN.y1 - 2, 'rgb(226,250,255)', -30);
    } else if (id === 'dissolve') {
      setClip(false);
      const si = Math.floor(t * 12);
      if (si < 3 && si !== shook) { shook = si; }
      if (si < 3) wrap.style.transform = `translate(${SHAKE[si]}px, 0)`;
      drawBeam(ox, oy, t / 0.5, BASE_Y);
      drawLiquid(ox, oy, 1, t, t > 1.2 ? 1 : 0);
      if (from) {
        const foot = floatFoot(from) + Math.round(Math.sin(t * 2) * 1.5), spread = easeOut((t - 0.6) / 1.4);
        const [x0, y0] = drawPiece(from, ox, oy, foot, t, { vis: 1 - (t - 1.5) / 0.8, white: t / 0.6, spread });
        if (t > 0.6 && t < 2.2) for (let i = 0; i < 3; i++) mote(x0 + rnd() * from.w, y0 + rnd() * from.h, `rgb(${WHITE})`);
      }
    } else if (id === 'forge') {
      setClip(false);
      drawBeam(ox, oy, 1, BASE_Y);
      drawLiquid(ox, oy, 1, t, 1);
      if (to) {
        const foot = floatFoot(to), spread = 1 - easeOut(t / 1.6);
        drawPiece(to, ox, oy, foot, t, { vis: t / 0.5, white: 1, spread });
        if (t < 1.6 && rnd() < 0.8) mote(ox + CX + (rnd() - 0.5) * 120, oy + foot - to.h / 2 + (rnd() - 0.5) * 120, `rgb(${BEAM})`, 4);
      }
      drawMotes(dt);
      flash((t - 1.95) / 0.5);
      return;
    } else if (id === 'awaken' || id === 'done') {
      const tt = id === 'done' ? 9 : t;
      if (!clipped) {
        setClip(true);
        // 사라진 유리가 빛 알갱이로 흩날린다
        for (let i = 0; i < 90; i++) mote(ox + IN.x0 + rnd() * (IN.x1 - IN.x0), oy + IN.y0 + rnd() * (IN.y1 - IN.y0), rnd() < 0.5 ? 'rgb(190,225,245)' : `rgb(${WHITE})`, -8);
      }
      drawBeam(ox, oy, 1 - (tt - 0.3) / 0.9, BASE_Y);
      if (to) {
        const drop = easeOut((tt - 0.2) / 0.6), foot = Math.round(floatFoot(to) + (BASE_Y - floatFoot(to)) * drop);
        const [x0, y0] = drawPiece(to, ox, oy, foot, t, { vis: 1, white: 1 - (tt - 0.3) / 0.7 });
        eyeGlow(to, x0, y0, tt < 1.1 ? 0 : tt < 1.25 ? 1.6 : 1);
      }
      drawMotes(dt);
      if (id === 'awaken') flash(1 - t / 0.5);
      return;
    }
    drawMotes(dt);
  }

  return {
    // 장면 하나를 처음부터 튼다. 'done' 은 승급 뒤 계속 서 있는 모습
    play(sceneId, r, theme = 'white') {
      if (sceneId !== 'done' && id === sceneId) return;
      id = sceneId; t0 = performance.now(); lastT = 0; shook = -1;
      if (sceneId === 'enter') { parts = []; seed = 1; }
      if (!from) loadPiece('pawn', theme).then(p => { from = p; }).catch(e => console.warn('transform pawn', e));
      if (r && (!to || rank !== r)) { rank = r; to = null; loadPiece(r, theme).then(p => { if (rank === r) to = p; }).catch(e => console.warn('transform', r, e)); }
    },
    seek(sceneId, sec, r) { this.play(sceneId, r); t0 = performance.now() - sec * 1000; lastT = sec; },
    reset() { id = null; rank = null; to = null; parts = []; setClip(false); wrap.style.transform = ''; ctx.clearRect(0, 0, cv.width, cv.height); },
    draw,
  };
}
