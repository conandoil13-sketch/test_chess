// 주민들도 체스 규칙대로 움직인다: 내가 이동관리국에서 승인이나 거절을 받고 돌아오면
// 그 사이 몇몇 주민이 자기 계급의 규칙에 맞는 칸으로 옮겨 가 있다.
// DOM이 없는 순수 계산이라 시험하기 쉽다.
import { canMove } from './rules.js';

export const MOVE_SHARE = 0.15;   // 한 번에 움직이는 주민 비율
export const SLIDE_MAX = 3;       // 룩·비숍·퀸이 한 번에 미끄러지는 최대 칸 수
export const CELL_MAX = 4;        // 한 칸에 설 수 있는 주민 수

// 흑 폰은 반대쪽(화면 아래)으로 전진한다
const legal = (r, to) => r.rank === 'pawn' && r.color === 'black'
  ? canMove('pawn', { x: r.x, y: -r.y }, { x: to.x, y: -to.y })
  : canMove(r.rank, r, to);

// 미끄러지는 말은 호수를 건너뛸 수 없다 (나이트는 뛰어넘는다)
function pathClear(r, to, blocked) {
  if (r.rank === 'knight') return true;
  const sx = Math.sign(to.x - r.x), sy = Math.sign(to.y - r.y);
  for (let x = r.x + sx, y = r.y + sy; x !== to.x || y !== to.y; x += sx, y += sy)
    if (blocked(x, y)) return false;
  return true;
}

// residents: [{ rank, color, x, y }] — 움직일 주민과 도착 칸을 고른다. occupancy(Map: y*N+x → 수)는 그대로 둔다.
export function planResidentMoves(residents, { N, blocked, occupancy, avoid = [], rnd = Math.random, share = MOVE_SHARE }) {
  const count = new Map(occupancy);
  const off = new Set(avoid.filter(Boolean).map(p => p.y * N + p.x));
  const moves = [];
  const order = residents.map((r, i) => [rnd(), i]).sort((a, b) => a[0] - b[0]).map(a => residents[a[1]]);
  const want = Math.max(1, Math.round(residents.length * share));
  for (const r of order) {
    if (moves.length >= want) break;
    const reach = r.rank === 'knight' ? 2 : r.rank === 'pawn' ? 1 : SLIDE_MAX;
    const opts = [];
    for (let y = r.y - reach; y <= r.y + reach; y++) for (let x = r.x - reach; x <= r.x + reach; x++) {
      if (x < 0 || y < 0 || x >= N || y >= N) continue;
      const to = { x, y }, k = y * N + x;
      if (off.has(k) || blocked(x, y) || (count.get(k) || 0) >= CELL_MAX) continue;
      if (legal(r, to) && pathClear(r, to, blocked)) opts.push(to);
    }
    if (!opts.length) continue;
    const to = opts[Math.floor(rnd() * opts.length)];
    const from = r.y * N + r.x, k = to.y * N + to.x;
    count.set(from, count.get(from) - 1);
    count.set(k, (count.get(k) || 0) + 1);
    moves.push({ r, to });
  }
  return moves;
}
