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

// ---------- 추적: 거절당할 때마다 반대 색 룩·비숍·나이트가 조여 온다 ----------
// 잡지는 않는다. 매번 한 수씩 다가오되 내 칸에는 들어오지 않고, 포위 반경(ring)보다 안쪽으로는 오지 않는다.
// 거절 1번: 반경 3, 2번: 반경 2, 3번: 바로 옆(반경 1)까지 둘러싼 뒤 유배지로 끌려간다.
export const CHASE_AFTER = 1;        // 누적 거절이 이만큼이면 추적이 시작된다
export const EXILE_AFTER = 3;        // 누적 거절이 이만큼이면 유배된다
export const CHASE_RANKS = ['rook', 'bishop', 'knight'];
export const CHASE_ESCAPE = 3;       // 연속 승인이 이만큼이면 추적자들이 흩어진다
export const RING_START = 3, RING_MIN = 1;
export const ringFor = denials => Math.max(RING_MIN, RING_START - (denials - CHASE_AFTER));

const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

// 계급마다 나에게서 가장 가까운 반대 색 주민 하나씩
export function pickPursuers(residents, target, color) {
  const out = [];
  for (const rank of CHASE_RANKS) {
    let best = null;
    for (const r of residents)
      if (r.rank === rank && r.color === color && (!best || cheb(r, target) < cheb(best, target))) best = r;
    if (best) out.push(best);
  }
  return out;
}

// 추적자마다 규칙에 맞는 한 수. 반경에 가장 가까워지는 칸들 중 하나를 고르고, 이미 반경이면 그 둘레를 맴돈다.
export function planChase(pursuers, { N, blocked, occupancy, target, ring, avoid = [], rnd = Math.random }) {
  const count = new Map(occupancy);
  const off = new Set([target, ...avoid].filter(Boolean).map(p => p.y * N + p.x));
  const moves = [];
  for (const r of pursuers) {
    const reach = r.rank === 'knight' ? 2 : SLIDE_MAX;
    const now = cheb(r, target);
    const opts = [];
    for (let y = r.y - reach; y <= r.y + reach; y++) for (let x = r.x - reach; x <= r.x + reach; x++) {
      if (x < 0 || y < 0 || x >= N || y >= N) continue;
      const to = { x, y }, k = y * N + x;
      if (off.has(k) || blocked(x, y) || (count.get(k) || 0) >= CELL_MAX) continue;
      if (!canMove(r.rank, r, to) || !pathClear(r, to, blocked)) continue;
      const d = cheb(to, target);
      if (d < ring) continue;                       // 반경 안으로는 들어오지 않는다
      if (d > Math.max(now, ring)) continue;        // 멀어지지는 않는다
      opts.push({ to, score: d - ring });
    }
    if (!opts.length) continue;
    const best = Math.min(...opts.map(o => o.score));
    const pool = opts.filter(o => o.score <= best + (rnd() < 0.3 ? 1 : 0));   // 가끔 한 칸 덜 다가와서 사냥처럼 보이게
    const { to } = pool[Math.floor(rnd() * pool.length)];
    count.set(r.y * N + r.x, count.get(r.y * N + r.x) - 1);
    count.set(to.y * N + to.x, (count.get(to.y * N + to.x) || 0) + 1);
    moves.push({ r, to });
  }
  return moves;
}
