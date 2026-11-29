// 승급소 풍경: 인트로의 성당(nave 'promo' 장면) 제단 위에 빈 수조를 놓고, 그 곁에 비숍이 서서 숨을 쉰다.
// 변신 컷씬(promo-transform.js)도 이 수조 위에서 벌어진다.
// 수조·비숍은 고픽셀 스프라이트라 장면 도트보다 잘게(css 1~2px) 그리되, 위치는 장면 좌표(project)에 맞춰 정수 픽셀로 얹는다.
import { createNave } from './nave.js';
import { createPawnTank } from './pawn-tank.js';
import { createTransform } from './promo-transform.js';

const BISHOP = new URL('../assets/sprites/bishop/full/', import.meta.url);
const breathAt = (t, cycle, delay) => { const p = (((t / cycle) - delay) % 1 + 1) % 1; return 0.5 - 0.5 * Math.cos(p * Math.PI * 2); };

export function createPromoHall(host, { theme = 'white' } = {}) {
  const wrap = Object.assign(document.createElement('div'), { className: 'pr-hall' });
  const naveCv = Object.assign(document.createElement('canvas'), { className: 'pr-nave' });
  const tankCv = Object.assign(document.createElement('canvas'), { className: 'pr-tank' });
  const bishopCv = Object.assign(document.createElement('canvas'), { className: 'pr-bishop' });
  const fxCv = Object.assign(document.createElement('canvas'), { className: 'pr-fx' });
  wrap.append(naveCv, tankCv, bishopCv, fxCv);
  host.prepend(wrap);

  let tankAt = null;
  const fx = createTransform({ cv: fxCv, tankCv, wrap, geo: () => tankAt && { ox: tankAt[0], oy: tankAt[1], Z: zoom(), W: Math.ceil(innerWidth / zoom()), H: Math.ceil(innerHeight / zoom()) } });
  let nave = null, tank = null, bishop = null, running = false, raf = 0, t0 = 0, last = 0, rt = 0;
  // 화면이 클수록 수조·비숍을 정수배로 키운다 (760px 높이에서 1배)
  const zoom = () => Math.max(1, Math.floor(innerHeight / 620));

  async function loadBishop() {
    const base = new URL(`${theme}/`, BISHOP);
    const data = await (await fetch(new URL('parts.json', base))).json();
    const parts = {};
    await Promise.all(data.layers.map(name => new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => { parts[name] = im; res(); };
      im.onerror = rej;
      im.src = new URL(`${name}.png`, base).href;
    })));
    bishop = { data, parts };
    layout();
  }

  // 비숍: 오른쪽에 서서 수조(왼쪽)를 바라본다. 12fps 로 숨쉬기
  function drawBishop(t) {
    if (!bishop) return;
    const { data, parts } = bishop, Z = zoom(), c = bishopCv.getContext('2d');
    const w = data.w + 2, h = data.h + 4;
    if (bishopCv.width !== w * Z || bishopCv.height !== h * Z) { bishopCv.width = w * Z; bishopCv.height = h * Z; }
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, bishopCv.width, bishopCv.height);
    c.save();
    c.scale(-Z, Z); c.translate(-w, 0);
    for (const name of data.layers) {
      const b = data.breath.parts[name] || { amp: 0, delay: 0 };
      const dy = -Math.round(breathAt(t, data.breath.cycle, b.delay) * b.amp);
      c.drawImage(parts[name], 1, 4 + dy);
    }
    c.restore();
    // 눈빛: 숨에 맞춰 살짝 밝아진다
    const e = data.eyes[1] || data.eyes[0], ex = (w - e[0] - 2 + 0.5) * Z, ey = (4 + e[1] + 0.5) * Z, r = 5 * Z;
    const g = c.createRadialGradient(ex, ey, 0, ex, ey, r);
    g.addColorStop(0, data.eyeColor + (Math.sin(t * 1.3) > 0 ? '77' : '55')); g.addColorStop(1, data.eyeColor + '00');
    c.globalCompositeOperation = 'lighter'; c.fillStyle = g; c.fillRect(ex - r, ey - r, r * 2, r * 2); c.globalCompositeOperation = 'source-over';
  }

  // 장면 좌표에 맞춰 수조·비숍 자리를 잡는다
  function layout() {
    const q = nave?.project(0, 0, 1);
    if (!q) return;
    const Z = zoom();
    const tk = nave.project(0, q.floor + 0.1, q.back - 0.25);
    // 변신 캔버스와 칸이 맞도록 수조 자리를 배율의 배수로 맞춘다
    tankAt = [Math.round((tk.x - tankCv.width / 2) / Z), Math.round((tk.y - tankCv.height) / Z) + 6];
    tankCv.style.left = tankAt[0] * Z + 'px';
    tankCv.style.top = tankAt[1] * Z + 'px';
    if (bishop) {
      const bp = nave.project(0.56, q.floor + 0.05, q.back - 0.55);
      // 좁은 화면에선 비숍이 화면 밖으로 나가지 않게 당겨 세운다
      bishopCv.style.left = Math.round(Math.min(bp.x - bishopCv.width * 0.45, innerWidth - bishopCv.width * 0.8)) + 'px';
      bishopCv.style.top = Math.round(bp.y - bishopCv.height + 2 * Z) + 'px';
    }
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (now - last < 83) return;          // 12fps
    last = now;
    const t = (now - t0) / 1000;
    const w = bishopCv.width;
    drawBishop(t);
    fx.draw(now);
    if (w !== bishopCv.width) layout();
  }

  function start() {
    if (running) return;
    running = true;
    if (!nave) nave = createNave(naveCv, { scene: 'promo' });
    else nave.start();
    if (!tank) tank = createPawnTank(tankCv, { empty: true, liquid: 'holy', zoom, isActive: () => running });
    if (!bishop) loadBishop().catch(e => console.warn('bishop sprite', e));
    t0 = performance.now();
    raf = requestAnimationFrame(loop);
    // 첫 프레임에 수조 캔버스 크기가 정해진 뒤 자리를 잡는다
    requestAnimationFrame(() => requestAnimationFrame(layout));
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
    nave?.stop();
  }
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (running) layout(); }, 260); });

  return {
    start, stop, el: wrap,
    // 변신 컷씬: 'enter' | 'dissolve' | 'forge' | 'awaken' | 'done'
    transform: (id, rank) => fx.play(id, rank, theme),
    seekTransform: (id, sec, rank) => fx.seek(id, sec, rank),
    resetTransform: () => fx.reset(),
  };
}
