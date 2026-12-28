// popup.js

const slider = document.getElementById('slider');
const centsDisplay = document.getElementById('centsDisplay');
const semitoneDisplay = document.getElementById('semitoneDisplay');

// セント → ピッチ係数 (2^(cents/1200))
function centsToFactor(cents) {
  return Math.pow(2, cents / 1200);
}

function updateDisplay(cents) {
  centsDisplay.textContent = cents >= 0 ? `+${cents}` : `${cents}`;
  const semitones = (Math.abs(cents) / 100).toFixed(1);
  const sign = semitones === '0.0' ? '±' : cents > 0 ? '+' : '−';
  semitoneDisplay.textContent = `${sign}${semitones} 半音`;
}

// 送信は 1 件ずつ順番に行い、待っている間に同じ種類の操作が来たら最新の値だけを送る。
// 並行に送ると、WSOLA の読み込み中に Jungle へ戻したとき両方の配線が残り、音が二重に鳴る。
const pending = new Map(); // type → message
let sending = Promise.resolve();
let refreshTimer = 0;

function sendToTab(message) {
  pending.set(message.type, message);
  sending = sending.then(flushPending).catch(e => {
    console.warn('[PitchShifter] このタブには送れません:', e.message);
    showNotice('unavailable');
  });
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => { sending = sending.then(refreshState); }, 300);
}

async function flushPending() {
  if (pending.size === 0) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  for (const type of [...pending.keys()]) {
    const message = pending.get(type);
    pending.delete(type);
    try {
      await chrome.tabs.sendMessage(tab.id, message);
    } catch (_) {
      // content script がまだ注入されていない場合は scripting API で注入してから送り直す
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
      await chrome.tabs.sendMessage(tab.id, message);
    }
  }
}

function sendPitch(cents) {
  updateDisplay(cents);
  sendToTab({ type: 'SET_PITCH', factor: centsToFactor(cents) });
}

// スライダー操作
slider.addEventListener('input', () => {
  sendPitch(Number(slider.value));
});

// ボタン操作
document.getElementById('downBtn').addEventListener('click', () => {
  slider.value = Math.max(-1200, Number(slider.value) - 100);
  sendPitch(Number(slider.value));
});
document.getElementById('upBtn').addEventListener('click', () => {
  slider.value = Math.min(1200, Number(slider.value) + 100);
  sendPitch(Number(slider.value));
});
document.getElementById('resetBtn').addEventListener('click', () => {
  slider.value = 0;
  sendPitch(0);
});
document.getElementById('down10').addEventListener('click', () => {
  slider.value = Math.max(-1200, Number(slider.value) - 10);
  sendPitch(Number(slider.value));
});
document.getElementById('down1').addEventListener('click', () => {
  slider.value = Math.max(-1200, Number(slider.value) - 1);
  sendPitch(Number(slider.value));
});
document.getElementById('up1').addEventListener('click', () => {
  slider.value = Math.min(1200, Number(slider.value) + 1);
  sendPitch(Number(slider.value));
});
document.getElementById('up10').addEventListener('click', () => {
  slider.value = Math.min(1200, Number(slider.value) + 10);
  sendPitch(Number(slider.value));
});

// ── エンジン切替 ──
const engJungle = document.getElementById('engJungle');
const engWsola = document.getElementById('engWsola');
const engineNote = document.getElementById('engineNote');

const ENGINE_NOTES = {
  jungle: 'ディレイ式。軽い・低遅延。大きく動かすと微かな揺らぎ',
  wsola: 'SoundTouch(WSOLA)。高音質・揺らぎ少。やや高負荷・遅延あり',
};

function setEngineUI(engine) {
  const isWsola = engine === 'wsola';
  engWsola.classList.toggle('active', isWsola);
  engJungle.classList.toggle('active', !isWsola);
  engineNote.textContent = ENGINE_NOTES[engine] || '';
}

function sendEngine(engine) {
  setEngineUI(engine);
  sendToTab({ type: 'SET_ENGINE', engine });
}

engJungle.addEventListener('click', () => sendEngine('jungle'));
engWsola.addEventListener('click', () => sendEngine('wsola'));

// ── 音質強化（EQ / ステレオ拡張）──
const bass = document.getElementById('bass');
const mid = document.getElementById('mid');
const treble = document.getElementById('treble');
const width = document.getElementById('width');
const bassVal = document.getElementById('bassVal');
const midVal = document.getElementById('midVal');
const trebleVal = document.getElementById('trebleVal');
const widthVal = document.getElementById('widthVal');

function fmtDb(v) { return `${v > 0 ? '+' : ''}${v} dB`; }

function sendEQ() {
  bassVal.textContent = fmtDb(Number(bass.value));
  midVal.textContent = fmtDb(Number(mid.value));
  trebleVal.textContent = fmtDb(Number(treble.value));
  sendToTab({
    type: 'SET_EQ',
    eq: { bass: Number(bass.value), mid: Number(mid.value), treble: Number(treble.value) }
  });
}

function sendWidth() {
  const w = Number(width.value) / 100;
  widthVal.textContent = `${width.value}%`;
  sendToTab({ type: 'SET_STEREO', width: w });
}

bass.addEventListener('input', sendEQ);
mid.addEventListener('input', sendEQ);
treble.addEventListener('input', sendEQ);
width.addEventListener('input', sendWidth);

document.getElementById('enhanceReset').addEventListener('click', () => {
  bass.value = 0; mid.value = 0; treble.value = 0; width.value = 100;
  sendEQ();
  sendWidth();
});

// ── 操作が音に効かないときの案内 ──
const notice = document.getElementById('notice');
const NOTICES = {
  silenced: 'この音源は加工できず、音が出なくなっています。ページを再読み込みすると戻ります。',
  taken: '拡張の更新直後か、他の拡張が使用中のため操作できません。ページを再読み込みしてください。',
  stream: '通話やライブ配信の音には対応していません。',
  crossorigin: 'この音源はサイト側の制限で加工できません（音はそのまま鳴ります）。',
  none: '再生中の動画・音楽が見つかりません。再生していても出る場合は、対応していないページです。',
  wsola: 'このページでは WSOLA を使えないため、Jungle で鳴らしています。',
  unavailable: 'このページでは使えません。',
};

function showNotice(key) {
  notice.textContent = NOTICES[key] || '';
}

async function getState() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return null;
  return chrome.tabs.sendMessage(tab.id, { type: 'GET_STATE' }).catch(() => null);
}

// 操作の後に、実際に使われているエンジンと案内だけを合わせる（つまみは動かしている最中なので触らない）
async function refreshState() {
  const res = await getState();
  if (!res || pending.size > 0) return;
  const wsolaFailed = engWsola.classList.contains('active') && res.engine !== 'wsola';
  setEngineUI(res.engine);
  showNotice(res.notice || (wsolaFailed ? 'wsola' : ''));
}

// ポップアップ開いた時に現在の状態を取得して表示を合わせる
(async () => {
  const res = await getState();
  if (!res) return;
  const cents = Math.round(Math.log2(res.factor) * 1200);
  slider.value = cents;
  updateDisplay(cents);
  setEngineUI(res.engine);
  bass.value = res.eq.bass;
  mid.value = res.eq.mid;
  treble.value = res.eq.treble;
  bassVal.textContent = fmtDb(res.eq.bass);
  midVal.textContent = fmtDb(res.eq.mid);
  trebleVal.textContent = fmtDb(res.eq.treble);
  width.value = Math.round(res.width * 100);
  widthVal.textContent = `${width.value}%`;
  showNotice(res.notice);
})();
