// 일정 시간 아무 조작이 없으면 초기 화면(부팅 화면)으로 돌아간다.
// 다음 관람객을 위해 계급도 폰으로 되돌린다. 소리·검사 방식 설정은 그대로 둔다.
// 시험할 때는 주소에 ?idle=초 를 붙여 시간을 줄일 수 있다 (예: ?idle=10).
export const IDLE_MS = 3 * 60 * 1000;

export function startIdleReset({ isHome, reset }) {
  const q = Number(new URLSearchParams(location.search).get('idle'));
  const ms = q > 0 ? q * 1000 : IDLE_MS;
  let timer = 0;
  const arm = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (isHome()) return arm();          // 이미 초기 화면이면 기다리기만 한다
      reset();
    }, ms);
  };
  for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'])
    addEventListener(ev, arm, { passive: true, capture: true });
  arm();
}
