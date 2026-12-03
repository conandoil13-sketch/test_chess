// 카메라로 비춘 말을 구글 티처블 머신 이미지 모델로 분류한다. 추론은 모두 브라우저 안에서 돈다.
//  - tm/     : 기본 모델 (queen, bishop, rook, knight, pawn). 티처블 머신 형식(model.json, weights.bin, metadata.json).
//              티처블 머신 원본 사진 + Roboflow 공개 체스 데이터로 이어서 학습한 모델이다.
// 한 번 검사할 때 약 1초 동안 여러 장면을 찍어 확률을 평균 낸다. 평균 1위가 MIN_CONF 미만이거나
// 2위와의 차이가 MIN_MARGIN 미만이면 판정하지 않고 다시 찍게 한다(벌점 없음).
//  - 두 말 전용 모델 (선택, 기본은 끔. 테스트 페이지에서 켤 수 있음): 기본 모델이 헷갈리는 두 계급만 따로 학습한 폴더. PAIRS 목록의 이름으로
//    티처블 머신에서 내보낸 폴더(model.json, weights.bin, metadata.json)를 넣기만 하면 바로 쓰이고, 없으면 건너뛴다.
//    기본 모델의 1·2위가 그 두 계급이면 그 모델로 한 번 더 가른다. 1위만 맞는 모델이 하나뿐이면 그것을 쓴다.
//      tm-qb/ queen·bishop   tm-pb/ pawn·bishop   tm-qr/ queen·rook   tm-rn/ rook·knight
// 라벨 이름은 rules.js의 계급 이름(pawn, knight, bishop, rook, queen, king)과 같아야 한다(대소문자 무관).
// 그 밖의 라벨(예: background, 없음)이 1위면 "인식 못 함"으로 본다.
const TF_URL = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js';
let MAIN = new URL('./tm/', import.meta.url);
let usePairs = false;
const PAIRS = ['tm-qb', 'tm-pb', 'tm-qr', 'tm-rn'].map(name => ({ name, base: new URL(`./${name}/`, import.meta.url) }));
const RANKS = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const FRAMES = 5;             // 한 번 검사에 찍는 장면 수
const FRAME_GAP = 180;        // 장면 사이 간격(ms)
const MIN_CONF = 0.7;         // 평균 1위 확률이 이보다 낮으면 다시 찍게 한다
const MIN_MARGIN = 0.25;      // 1위와 2위 평균 확률 차이가 이보다 작으면 다시 찍게 한다
const HINT_AFTER = 3;         // 연달아 이만큼 실패하면 찍는 요령을 덧붙인다
const MIN_PAIR = 0.6;         // 두 말 전용 모델이 이보다 자신 없으면 기본 모델 판단을 따른다

let tfLoad = null;
function loadTf() {
  if (window.tf) return Promise.resolve(window.tf);
  return tfLoad ||= new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = TF_URL;
    s.onload = () => res(window.tf);
    s.onerror = () => { tfLoad = null; s.remove(); rej(new Error('말 인식 엔진을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.')); };
    document.head.append(s);
  });
}

const models = new Map();
function loadModel(base, optional = false) {
  if (!models.has(base.href)) {
    models.set(base.href, (async () => {
      const r = await fetch(new URL('metadata.json', base));
      if (!r.ok) throw new Error('no model');
      const meta = await r.json();
      const tf = await loadTf();
      const model = await tf.loadLayersModel(new URL('model.json', base).href);
      const size = meta.imageSize || 224;
      tf.tidy(() => model.predict(tf.zeros([1, size, size, 3])));   // 첫 인식이 느리지 않게 미리 한 번 돌린다
      return { model, size, labels: meta.labels.map(l => String(l).trim().toLowerCase()) };
    })().catch(e => {
      if (optional) return null;                       // 두 말 전용 모델이 없으면 조용히 건너뛴다
      models.delete(base.href);
      throw e.message?.startsWith('말 인식') ? e : new Error('말 인식 모델을 열 수 없습니다. 다시 시도해 주세요.');
    }));
  }
  return models.get(base.href);
}

// 테스트 페이지용: 기본 모델 폴더(assets/recognition 아래 이름)와 두 말 전용 모델 사용 여부를 바꾼다
export function configureRecognizer({ main, pairs } = {}) {
  if (main) MAIN = new URL(`./${main}/`, import.meta.url);
  if (pairs !== undefined) usePairs = !!pairs;
}

// 카메라 권한을 받는 동안 모델을 미리 받아 둔다
export function preloadRecognizer() {
  loadModel(MAIN).then(() => Promise.all(PAIRS.map(p => loadModel(p.base, true)))).catch(() => {});
}

// 안내 테두리(세로로 긴 틀)를 가운데에 둔 정사각형을 잘라 모델 입력 크기로 줄인다.
// 티처블 머신 웹캠 학습 화면도 정사각형이라, 말 주변이 조금 같이 보이게 테두리 높이를 한 변으로 쓴다.
function grab(video, guide, size) {
  if (video.readyState < 2 || !video.videoWidth || !video.clientWidth) {
    throw new Error('카메라 영상이 준비되면 다시 시도해 주세요.');
  }
  const scale = Math.max(video.clientWidth / video.videoWidth, video.clientHeight / video.videoHeight);
  const vr = video.getBoundingClientRect(), gr = guide.getBoundingClientRect();
  // 화면 좌표 → 영상 좌표 (object-fit: cover, 가운데 정렬)
  const ox = (video.videoWidth - vr.width / scale) / 2, oy = (video.videoHeight - vr.height / scale) / 2;
  const cx = ox + (gr.left + gr.width / 2 - vr.left) / scale;
  const cy = oy + (gr.top + gr.height / 2 - vr.top) / scale;
  const side = Math.min(gr.height / scale, video.videoWidth, video.videoHeight);
  const sx = Math.max(0, Math.min(video.videoWidth - side, cx - side / 2));
  const sy = Math.max(0, Math.min(video.videoHeight - side, cy - side / 2));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(video, sx, sy, side, side, 0, 0, size, size);
  return canvas;
}

function predict({ model, labels }, canvas) {
  const tf = window.tf;
  const p = tf.tidy(() => model.predict(tf.browser.fromPixels(canvas).toFloat().div(127.5).sub(1).expandDims(0)).dataSync());
  return labels.map((label, i) => ({ label, p: p[i] })).sort((a, b) => b.p - a.p);
}

const wait = ms => new Promise(r => setTimeout(r, ms));
// 여러 장면의 확률을 라벨별로 평균 내 정렬한다
function average(lists) {
  const sum = new Map();
  for (const list of lists) for (const { label, p } of list) sum.set(label, (sum.get(label) || 0) + p / lists.length);
  return [...sum].map(([label, p]) => ({ label, p })).sort((a, b) => b.p - a.p);
}

let failStreak = 0;
function fail(message, main) {
  failStreak++;
  const hint = failStreak >= HINT_AFTER ? ' 조명을 밝게 하고, 배경을 단순하게, 말을 세워서 비춰 보세요.' : '';
  return Object.assign(new Error(message + hint), { main, retry: true });
}

// 판정 근거까지 돌려준다: { rank, p, margin, main: [{label, p}...](평균), pair: { name, top } | null, frames }
// 기준을 못 넘으면 retry: true 인 Error를 던진다 → 부르는 쪽은 판정 없이 다시 찍게 하면 된다.
export async function predictPiece(video, guide, { frames = FRAMES, gap = FRAME_GAP } = {}) {
  const main = await loadModel(MAIN);
  const shots = [];
  for (let i = 0; i < frames; i++) {
    if (i) await wait(gap);
    shots.push(grab(video, guide, main.size));
  }
  const top = average(shots.map(c => predict(main, c)));
  const best = top[0], second = top[1] || { p: 0 };
  if (!RANKS.includes(best.label)) throw fail('말이 보이지 않습니다. 말 하나를 테두리에 꼭 차게 맞춰 주세요.', top);
  if (best.p < MIN_CONF || best.p - second.p < MIN_MARGIN) throw fail('어떤 말인지 확실하지 않습니다. 말을 테두리에 맞춰 다시 비춰 주세요.', top);
  let rank = best.label, p = best.p, pair = null;
  if (usePairs) {
    // 있는 두 말 모델 중 1·2위를 둘 다 아는 것, 없으면 1위를 아는 것이 하나뿐일 때 그것
    const loaded = (await Promise.all(PAIRS.map(async x => ({ ...x, m: await loadModel(x.base, true) })))).filter(x => x.m);
    const knows = (x, l) => x.m.labels.includes(l);
    const withTop = loaded.filter(x => knows(x, best.label));
    const pick = withTop.find(x => knows(x, second.label)) || (withTop.length === 1 ? withTop[0] : null);
    if (pick) {
      const pt = average(shots.map(c => predict(pick.m, c)));
      pair = { name: pick.name, top: pt };
      if (RANKS.includes(pt[0].label) && pt[0].p >= MIN_PAIR) { rank = pt[0].label; p = pt[0].p; }
    }
  }
  failStreak = 0;
  return { rank, p, margin: best.p - second.p, main: top, pair, frames };
}

// 인식 결과 전체를 돌려준다 (rank, p ...). 콘솔(debug)에 확률을 남긴다.
export async function scanPiece(video, guide, opts) {
  const fmt = list => list.map(x => `${x.label} ${(x.p * 100).toFixed(0)}%`).join(' · ');
  try {
    const r = await predictPiece(video, guide, opts);
    console.debug('[말 인식]', r.rank, fmt(r.main), r.pair ? `| ${r.pair.name} ${fmt(r.pair.top)}` : '');
    return r;
  } catch (e) {
    if (e.main) console.debug('[말 인식] 재검사', fmt(e.main));
    throw e;
  }
}

export async function recognizePiece(video, guide) {
  return (await scanPiece(video, guide)).rank;
}

// 모델에 들어가는 그대로의 정사각형 이미지 (학습 사진 모으기용)
export function grabCrop(video, guide, size = 224) {
  return grab(video, guide, size);
}
