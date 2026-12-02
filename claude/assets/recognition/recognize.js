// 카메라로 비춘 말을 구글 티처블 머신 이미지 모델로 분류한다. 추론은 모두 브라우저 안에서 돈다.
//  - tm/     : 기본 모델 (queen, bishop, rook, knight, pawn). 티처블 머신에서 내보낸 폴더를 그대로 넣는다
//  - tm-qb/  : 퀸·비숍 전용 모델 (선택). 기본 모델이 퀸이나 비숍이라고 하면 이 모델로 한 번 더 가른다.
//              티처블 머신에서 queen / bishop 두 클래스로 학습해 내보낸 폴더(model.json, weights.bin, metadata.json)를
//              이 이름으로 넣기만 하면 바로 쓰이고, 없으면 기본 모델 결과를 그대로 쓴다.
// 라벨 이름은 rules.js의 계급 이름(pawn, knight, bishop, rook, queen, king)과 같아야 한다(대소문자 무관).
// 그 밖의 라벨(예: background, 없음)이 1위면 "인식 못 함"으로 본다.
const TF_URL = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js';
const MAIN = new URL('./tm/', import.meta.url);
const QB = new URL('./tm-qb/', import.meta.url);
const RANKS = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const MIN_CONF = 0.55;        // 기본 모델 1위 확률이 이보다 낮으면 다시 찍게 한다
const MIN_QB = 0.6;           // 퀸·비숍 모델이 이보다 자신 없으면 기본 모델 판단을 따른다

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
      if (optional) return null;                       // 퀸·비숍 모델이 없으면 조용히 건너뛴다
      models.delete(base.href);
      throw e.message?.startsWith('말 인식') ? e : new Error('말 인식 모델을 열 수 없습니다. 다시 시도해 주세요.');
    }));
  }
  return models.get(base.href);
}

// 카메라 권한을 받는 동안 모델을 미리 받아 둔다
export function preloadRecognizer() {
  loadModel(MAIN).then(() => loadModel(QB, true)).catch(() => {});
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

// 판정 근거까지 돌려준다: { rank, main: [{label, p}...], qb: [...] | null }
export async function predictPiece(video, guide) {
  const main = await loadModel(MAIN);
  const canvas = grab(video, guide, main.size);
  const top = predict(main, canvas);
  const best = top[0];
  if (!RANKS.includes(best.label) || best.p < MIN_CONF) {
    throw Object.assign(new Error('말 하나가 테두리에 꼭 차게 맞춘 뒤 다시 인식해 주세요.'), { main: top });
  }
  let rank = best.label, qbTop = null;
  if (rank === 'queen' || rank === 'bishop') {
    const qb = await loadModel(QB, true);
    if (qb) {
      qbTop = predict(qb, qb.size === main.size ? canvas : grab(video, guide, qb.size));
      const q = qbTop[0];
      if ((q.label === 'queen' || q.label === 'bishop') && q.p >= MIN_QB) rank = q.label;
    }
  }
  return { rank, main: top, qb: qbTop };
}

export async function recognizePiece(video, guide) {
  const r = await predictPiece(video, guide);
  console.debug('[말 인식]', r.rank, r.main.map(x => `${x.label} ${(x.p * 100).toFixed(0)}%`).join(' · '), r.qb ? '| 퀸·비숍 ' + r.qb.map(x => `${x.label} ${(x.p * 100).toFixed(0)}%`).join(' · ') : '');
  return r.rank;
}
