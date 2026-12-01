// 유배지 사면 심사소: 이동관리국과 같은 도트 장면을 녹슨 철 색으로 바꿔 칠한다.
// 돌·쇠처럼 채도가 낮은 픽셀만 바꾸고, 경보등·유리·화면처럼 색이 강한 빛은 그대로 둔다.
// 밝기는 그대로 철 색 계단에 옮기고, 큰 얼룩과 위에서 흘러내린 자국에는 붉은 녹 계단을 쓴다.
import { hash, fbm } from './noise.js';

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16 - 0.5);
// 그을린 철 (어둠 → 밝음)
const IRON = [[12, 11, 12], [24, 21, 21], [38, 33, 31], [54, 46, 42], [72, 61, 54], [94, 80, 68], [124, 106, 90]];
// 녹 (어둠 → 밝음)
const RUST = [[26, 12, 9], [48, 21, 13], [74, 32, 17], [102, 46, 23], [132, 62, 30], [162, 84, 42], [194, 114, 62]];

export const rustOn = () => !!document.getElementById('inspection')?.classList.contains('exile');

// 픽셀 하나를 녹슨 철로. 바꾸지 않을 픽셀이면 null
export function rustPixel(r, g, b, x, y, salt = 0) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx < 12 || (mx - mn) / mx > 0.34) return null;
  const lum = (r * 0.3 + g * 0.5 + b * 0.2) / 255;
  const l = Math.min(1, lum / 0.62);
  const idx = Math.max(0, Math.min(6, Math.round(l * 6 + BAYER[((y & 3) << 2) | (x & 3)] * 0.9)));
  // 큰 녹 얼룩 + 위에서 흘러내린 세로 자국
  const patch = fbm(x * 0.07, y * 0.07, salt + 40, 3);
  const drip = hash(x >> 1, 0, salt + 41) > 0.82 && fbm(x * 0.4, y * 0.035, salt + 42, 2) > 0.46;
  const pit = hash(x, y, salt + 43);
  let ramp = patch > 0.6 || drip ? RUST : IRON;
  let k = idx;
  if (ramp === RUST && patch > 0.7) k = Math.min(6, k + 1);   // 녹이 두꺼운 곳은 한 계단 밝게 들뜬다
  if (pit > 0.965) k = Math.max(0, k - 2);                     // 부식 구멍
  else if (pit < 0.02 && ramp === IRON) { ramp = RUST; }        // 철판에 점점이 핀 녹
  return ramp[k];
}

// ImageData(RGBA) 전체에 적용. ox, oy는 화면 격자 기준 위치(얼룩이 캔버스마다 끊기지 않게)
export function rustImage(d, W, H, ox = 0, oy = 0, salt = 0) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4;
    if (!d[o + 3]) continue;
    const c = rustPixel(d[o], d[o + 1], d[o + 2], x + ox, y + oy, salt);
    if (c) { d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; }
  }
}
