// 유배 연출: 세 번째 거절에서 포위된 말이 서쪽 유배지 섬으로 끌려간다. 귀환은 그 반대.
// 지금은 자리만 잡아 둔 기본 연출이다. 단계(stage)마다 이름과 run(ctx)이 있어서,
// 나중에 본격적인 연출(사슬이 내려와 감아 올리기, 컷인 화면 등)을 만들 때는 단계를 바꾸거나 끼워 넣으면 된다.
//
// ctx: { me, stand, exile, pursuers, camT, sfx, setStatus, home: { x, y } (말이 서 있던 월드 좌표), placeHome() }

const wait = ms => new Promise(r => setTimeout(r, ms));

// k: 0→1 동안 fn(k)를 매 프레임 부른다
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
const lift = (stand, px) => stand.style.setProperty('--hop', `${px}px`);

export const EXILE_STAGES = [
  {
    name: 'seize',      // 추적자들이 둘러싸고 내 말이 붉게 묶인다
    async run({ me, pursuers, setStatus, sfx, exile }) {
      await wait(700);            // 마지막으로 조여 온 포위망을 먼저 보여 준다
      for (const r of pursuers) r.el.classList.add('seizing');
      me.classList.add('seized');
      exile.alarm(true);
      sfx.error?.();
      setStatus('포위되었습니다 — 세 번 거절된 말은 유배지로 보내집니다.', 'bad');
      await wait(1300);
    },
  },
  {
    name: 'lift',       // 땅에서 들어 올려져 하늘로 사라진다
    async run({ stand, me }) {
      await tween(800, k => { lift(stand, -k * k * 420); me.style.opacity = String(1 - k); });
    },
  },
  {
    name: 'travel',     // 카메라가 유배지 섬으로 건너간다 (나중에 사슬·호송 연출을 넣을 자리)
    async run({ me, exile, camT, pursuers }) {
      for (const r of pursuers) r.el.classList.remove('seizing');
      exile.dock(me);
      const p = exile.padWorld();
      camT.x = p.x; camT.y = p.y;
      await wait(1100);
    },
  },
  {
    name: 'land',       // 착륙장 위로 떨어져 내린다
    async run({ stand, me, sfx, setStatus }) {
      me.style.opacity = '1';
      await tween(650, k => lift(stand, -(1 - k) * (1 - k) * 360));
      lift(stand, 0);
      sfx.land?.();
      me.classList.remove('landed'); void me.offsetWidth; me.classList.add('landed');
      setStatus('유배지에 갇혔습니다. 내 캐릭터를 누르면 귀환을 요청합니다.', 'bad');
    },
  },
];

export const RETURN_STAGES = [
  {
    name: 'release',
    async run({ me, exile, setStatus, sfx }) {
      sfx.confirm?.();
      setStatus('귀환 허가 — 원래 자리로 돌아갑니다.', 'go');
      exile.alarm(false);
      me.classList.remove('seized');
      await wait(500);
    },
  },
  {
    name: 'lift',
    async run({ stand, me }) {
      await tween(700, k => { lift(stand, -k * k * 420); me.style.opacity = String(1 - k); });
    },
  },
  {
    name: 'travel',
    async run({ camT, home, placeHome }) {
      placeHome();
      camT.x = home.x; camT.y = home.y;
      await wait(1000);
    },
  },
  {
    name: 'land',
    async run({ stand, me, sfx }) {
      me.style.opacity = '1';
      await tween(600, k => lift(stand, -(1 - k) * (1 - k) * 360));
      lift(stand, 0);
      sfx.land?.();
      me.classList.remove('landed'); void me.offsetWidth; me.classList.add('landed');
    },
  },
];

export async function runStages(stages, ctx) {
  ctx.stand = ctx.me.querySelector('.stand');
  for (const s of stages) await s.run(ctx);
}
