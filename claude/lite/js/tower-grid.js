// 지도 승급소 첨탑의 칸 배치 (52×170). 값: 1 돌, 3 띠, 4 빛나는 창, 6 문 안쪽.
// 지도의 작은 첨탑(sprites.js drawPromoTower)과 도킹 컷씬의 큰 타워(grand-tower.js)가 같이 쓴다.
function gridTools(W, H) {
  const g = new Uint8Array(W * H);
  const set = (x, y, v) => { if (x >= 1 && x < W - 1 && y >= 1 && y < H - 1) g[y * W + x] = v; };
  const rect = (x, y, w, h, v) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) set(i, j, v); };
  const disc = (cx, cy, r, v) => { for (let j = Math.floor(cy - r); j <= cy + r; j++) for (let i = Math.floor(cx - r); i <= cx + r; i++) if ((i - cx) ** 2 + (j - cy) ** 2 <= r * r + 0.5) set(i, j, v); };
  return { g, set, rect, disc };
}

export function promoTowerGrid() {
  const W = 52, H = 170, cx = 25.5;
  const { g, set, rect, disc } = gridTools(W, H);
  const band = (y0, y1, hw, v) => {
    for (let y = y0; y <= y1; y++) {
      const h = typeof hw === 'function' ? hw(y) : hw;
      const a = Math.round(cx - h), b = Math.round(cx + h);
      rect(a, y, b - a, 1, v);
    }
  };
  const mir = (x, w) => W - x - w;
  // 첨두창: 폭 w, y0 꼭짓점 ~ y1
  const lancet = (x, w, y0, y1) => {
    for (const xx of [x, mir(x, w)]) {
      if (w >= 3) rect(xx + 1, y0, w - 2, 1, 4);
      rect(xx, y0 + (w >= 3 ? 1 : 0), w, y1 - y0, 4);
    }
  };
  // 작은 첨탑(피너클): 뾰족한 끝 + 2px 몸통
  const pin = (x, yTop, yBot) => {
    for (const xx of [x, mir(x, 2)]) {
      rect(xx + (xx < cx ? 1 : 0), yTop, 1, 3, 1);
      rect(xx, yTop + 3, 2, yBot - yTop - 3, 1);
      for (let y = yTop + 8; y < yBot - 4; y += 9) set(xx + (xx < cx ? -1 : 2), y, 1); // 크로켓 돌기
    }
  };
  // 단 꼭대기의 뾰족한 톱니
  const crown = (y, hw) => {
    const a = Math.round(cx - hw), b = Math.round(cx + hw);
    for (let x = a; x < b; x++) if ((x - a) % 3 === 1 || x === a || x === b - 1) { set(x, y - 1, 1); if ((x - a) % 6 === 1) set(x, y - 2, 1); }
  };

  // 바늘 첨탑과 꼭대기 빛
  disc(cx, 3, 1.6, 4);
  band(5, 22, y => 0.6 + ((y - 5) / 17) * 2.6, 1);
  rect(25, 9, 2, 3, 4);
  band(16, 17, 3.6, 3);
  // T1
  crown(23, 5); band(23, 43, 5, 1);
  lancet(25, 2, 27, 39);
  pin(19, 16, 43);
  band(43, 44, 7, 3);
  // T2
  crown(45, 8); band(45, 71, 8, 1);
  lancet(20, 3, 50, 67);
  rect(25, 53, 2, 10, 4);
  pin(15, 36, 71);
  band(71, 72, 10.5, 3);
  // T3
  crown(73, 11); band(73, 103, 11, 1);
  lancet(17, 3, 79, 99);
  lancet(24, 4, 76, 100);
  pin(12, 62, 103);
  band(103, 104, 13.5, 3);
  // T4 + 버팀벽
  crown(105, 14); band(105, 135, 14, 1);
  lancet(14, 3, 111, 131);
  lancet(20, 3, 109, 131);
  rect(25, 108, 2, 6, 4);
  pin(9, 94, 135);
  for (const x of [9, mir(9, 2)]) rect(x - (x < cx ? 1 : -1), 120, 2, 15, 1);
  band(135, 136, 17, 3);
  // T5 기단부: 장미창, 정문, 측창
  crown(137, 18); band(137, 163, 18, 1);
  disc(cx, 142, 3.4, 4); set(25, 142, 6); set(26, 142, 6); set(25, 139, 6); set(26, 145, 6);
  rect(22, 150, 8, 14, 6); rect(23, 148, 6, 2, 6); rect(24, 147, 4, 1, 6);
  rect(24, 152, 4, 1, 4);
  lancet(12, 3, 143, 159);
  lancet(17, 2, 141, 157);
  pin(5, 118, 163);
  for (const x of [6, mir(6, 3)]) rect(x, 138, 3, 26, 1);
  band(164, 167, 20.5, 3);
  return { g, W, H };
}
