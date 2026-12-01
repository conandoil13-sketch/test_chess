// 유배 연출: 세 번째 거절에서 포위된 말을 거대한 호송 전함이 사슬로 끌어 올려 서쪽 유배지 섬까지 실어 나른다.
// 사면되면 같은 전함이 섬에서 말을 들어 올려 승급소에서 가장 먼 출발선에 내려 준다.
// 단계(stage)마다 이름과 run(ctx)이 있어서, 연출을 더하거나 바꿀 때는 단계만 고치면 된다.
//
// ctx: { me, stand, exile, ship, pursuers, camT, sfx, setStatus, zoomTo, zoom0,
//        home: { x, y } (말이 서 있던 월드 좌표), placeHome(), toPieces(x, y, z) }

const wait = ms => new Promise(r => setTimeout(r, ms));
const ease = k => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
const out = k => 1 - (1 - k) ** 3;
const inn = k => k * k * k;
const lerp = (a, b, k) => a + (b - a) * k;

function tween(ms, fn) {
  return new Promise(done => {
    const t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / ms);
      fn(k);
      if (k < 1) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  });
}

const PIECE_H = 96;                   // 내 말 빌보드 높이
const hop = (ctx, px) => { ctx.lift = px; ctx.stand.style.setProperty('--hop', `${px}px`); };
const payloadTop = ctx => ctx.lift - PIECE_H + 14;   // 사슬이 걸리는 말 머리
const hoisted = ctx => ctx.ship.hatch() + PIECE_H - 10;   // 해치 안으로 들어간 높이

// 카메라: 전함과 말이 함께 보이도록 조금 위쪽을 본다
const frame = (ctx, x, y) => { ctx.camT.x = x; ctx.camT.y = y - ctx.ship.ALT * 0.75; };

// ---------- 공용 동작 ----------
async function arrive(ctx, at, dir) {
  const { ship, sfx } = ctx;
  ship.place(at.x, at.y, at.z || 0).face(dir).show();
  frame(ctx, at.x, at.y);
  ctx.zoomTo(0.55);
  sfx.horn?.();
  const from = dir === 'west' ? 520 : -520;
  await tween(1900, k => {
    const e = out(k);
    ship.ship(lerp(ship.ALT + 900, ship.ALT, e), lerp(from, 0, e), Math.min(1, k * 2.5)).shadow(e * 0.9);
  });
  sfx.rumble?.();
  await wait(250);
}

async function grab(ctx) {
  const { ship, sfx } = ctx;
  sfx.chain?.();
  await tween(500, k => ship.beam(k * 0.9));
  await tween(900, k => ship.chains(lerp(ship.hatch(), payloadTop(ctx), out(k))));
  sfx.clamp?.();
  ctx.me.classList.add('chained');
  await wait(450);
}

async function hoist(ctx) {
  const { ship, sfx } = ctx;
  sfx.chain?.();
  const top = hoisted(ctx);
  await tween(1500, k => { hop(ctx, lerp(0, top, ease(k))); ship.chains(payloadTop(ctx)); });
  ship.chains(null);
  ctx.me.style.opacity = '0';
  await tween(350, k => ship.beam(0.9 * (1 - k)));
}

async function lower(ctx) {
  const { ship, sfx } = ctx;
  ctx.me.style.opacity = '1';
  hop(ctx, hoisted(ctx));
  await tween(400, k => ship.beam(k * 0.9));
  sfx.chain?.();
  const top = hoisted(ctx);
  await tween(1500, k => { hop(ctx, lerp(top, 0, ease(k))); ship.chains(payloadTop(ctx)); });
  hop(ctx, 0);
  sfx.land?.(); sfx.clamp?.();
  ctx.me.classList.remove('chained');
  ctx.me.classList.remove('landed'); void ctx.me.offsetWidth; ctx.me.classList.add('landed');
  await wait(300);
  await tween(700, k => ship.chains(lerp(payloadTop(ctx), ship.hatch(), inn(k))));
  ship.chains(null);
  await tween(400, k => ship.beam(0.9 * (1 - k)));
}

async function fly(ctx, from, to) {
  const { ship, sfx } = ctx;
  sfx.rumble?.();
  const d = Math.hypot(to.x - from.x, to.y - from.y);
  await tween(Math.min(4200, 1600 + d * 1.1), k => {
    const e = ease(k);
    const x = lerp(from.x, to.x, e), y = lerp(from.y, to.y, e), z = lerp(from.z || 0, to.z || 0, e);
    ship.place(x, y, z).ship(ship.ALT - Math.sin(Math.PI * k) * 60, 0, 1);   // 날아가는 동안 조금 더 높이
    frame(ctx, x, y);
  });
}

async function depart(ctx, dir) {
  const { ship, sfx } = ctx;
  sfx.horn?.();
  const to = dir === 'west' ? -700 : 700;
  await tween(1800, k => {
    const e = inn(k);
    ship.ship(lerp(ship.ALT, ship.ALT + 1000, e), lerp(0, to, e), 1 - Math.max(0, k * 1.6 - 0.6)).shadow(0.9 * (1 - k));
  });
  ship.hide();
  ctx.zoomTo(ctx.zoom0);
}

// ---------- 유배 ----------
export const EXILE_STAGES = [
  {
    name: 'seize',      // 추적자들이 둘러싸고 내 말이 붉게 묶인다
    async run(ctx) {
      const { me, pursuers, setStatus, sfx, exile } = ctx;
      await wait(700);
      for (const r of pursuers) r.el.classList.add('seizing');
      me.classList.add('seized');
      exile.alarm(true);
      sfx.error?.();
      setStatus('포위되었습니다 — 상공에 호송 전함이 접근합니다.', 'bad');
      await wait(900);
    },
  },
  { name: 'arrive', run: ctx => arrive(ctx, ctx.home, 'west') },
  {
    name: 'grab',
    async run(ctx) {
      ctx.setStatus('호송 전함이 사슬을 내립니다.', 'bad');
      await grab(ctx);
      for (const r of ctx.pursuers) r.el.classList.remove('seizing');
    },
  },
  { name: 'hoist', run: hoist },
  {
    name: 'travel',     // 서쪽 유배지 섬 위로 실어 나른다
    async run(ctx) {
      ctx.setStatus('유배지로 호송 중입니다.', 'bad');
      await fly(ctx, ctx.home, ctx.exile.padWorld());
      ctx.exile.dock(ctx.me);
    },
  },
  { name: 'lower', run: lower },
  {
    name: 'depart',
    async run(ctx) {
      ctx.me.classList.remove('seized');
      await depart(ctx, 'west');
      ctx.setStatus('유배지에 갇혔습니다. 내 캐릭터를 누르면 사면 심사소로 갑니다.', 'bad');
    },
  },
];

// ---------- 귀환 ----------
export const RETURN_STAGES = [
  {
    name: 'release',
    async run({ setStatus, sfx }) {
      sfx.confirm?.();
      setStatus('사면 허가 — 호송 전함이 출발선으로 데려갑니다.', 'go');
      await wait(400);
    },
  },
  { name: 'arrive', run: ctx => arrive(ctx, ctx.exile.padWorld(), 'east') },
  { name: 'grab', run: grab },
  {
    name: 'hoist',
    async run(ctx) {
      await hoist(ctx);
      ctx.exile.alarm(false);
      const p = ctx.exile.padWorld();
      ctx.toPieces(p.x, p.y, p.z);
    },
  },
  {
    name: 'travel',
    async run(ctx) {
      ctx.setStatus('승급소에서 가장 먼 출발선으로 호송 중입니다.', 'go');
      await fly(ctx, ctx.exile.padWorld(), ctx.home);
      ctx.placeHome();
    },
  },
  { name: 'lower', run: lower },
  { name: 'depart', run: ctx => depart(ctx, 'east') },
];

export async function runStages(stages, ctx) {
  ctx.stand = ctx.me.querySelector('.stand');
  ctx.lift = 0;
  for (const s of stages) await s.run(ctx);
}
