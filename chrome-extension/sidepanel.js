import { generateRefinedPrompt, fileToDataUrl } from './lib/prompt-generator.js';

// ───────── State ─────────
const state = {
  mode: 'BEAUTY',
  productFiles: [],
  refFiles: [],
  bgFiles: [],
  promptText: '',
};

// ───────── Helpers ─────────
const $ = (id) => document.getElementById(id);
function log(msg, kind = '') {
  const el = $('statusLog');
  const cls = kind ? ` class="${kind}"` : '';
  const time = new Date().toLocaleTimeString();
  el.innerHTML += `\n<span${cls}>[${time}] ${msg}</span>`;
  el.scrollTop = el.scrollHeight;
}
function clearLog() { $('statusLog').textContent = '대기 중...'; }

// ───────── Mode toggle ─────────
$('modeSwitch').addEventListener('click', (e) => {
  if (!e.target.classList.contains('mode-btn')) return;
  state.mode = e.target.dataset.mode;
  document.querySelectorAll('.mode-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === state.mode));
  document.querySelectorAll('.beauty-only').forEach(el => el.classList.toggle('hidden', state.mode !== 'BEAUTY'));
  document.querySelectorAll('.composition-only').forEach(el => el.classList.toggle('hidden', state.mode !== 'COMPOSITION'));
  $('conceptTitle').textContent = state.mode === 'BEAUTY' ? '4. 컨셉 (선택)' : '5. 컨셉 (선택)';
});

// ───────── Image upload ─────────
function setupUpload(zoneId, btnId, gridId, inputId, stateKey) {
  const zone = $(zoneId), btn = $(btnId), grid = $(gridId), input = $(inputId);

  btn.addEventListener('click', () => input.click());
  input.addEventListener('change', (e) => addFiles(e.target.files, stateKey, grid));

  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('dragover'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
  zone.addEventListener('drop', async (e) => {
    e.preventDefault();
    zone.classList.remove('dragover');
    await handleDrop(e, stateKey, grid);
  });
}

// Drop handler that supports BOTH OS-file drops AND web-image drops (Pinterest etc.).
// When dragging an image from a web page, the dataTransfer doesn't contain a File but
// instead text/html with `<img src="...">` and/or text/uri-list with the image URL.
// We extract the URL, fetch the image (extension's <all_urls> permission bypasses CORS),
// and convert to a File so the rest of the pipeline works unchanged.
async function handleDrop(e, stateKey, grid) {
  // Path A — OS-file drop (works as before)
  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
    return addFiles(e.dataTransfer.files, stateKey, grid);
  }

  // Path B — web-image drop, extract URL from dataTransfer
  const url = extractImageUrlFromDrop(e.dataTransfer);
  if (!url) {
    log('드롭에서 이미지 URL을 찾지 못함', 'err');
    return;
  }

  log(`웹 이미지 다운로드 중: ${url.slice(0, 60)}...`, 'info');
  try {
    const file = await fetchImageAsFile(url);
    // Wrap in a fake FileList using DataTransfer
    const dt = new DataTransfer();
    dt.items.add(file);
    await addFiles(dt.files, stateKey, grid);
    log(`웹 이미지 첨부 완료 (${file.name}, ${Math.round(file.size/1024)}KB)`, 'ok');
  } catch (err) {
    log(`웹 이미지 다운로드 실패: ${err.message}`, 'err');
  }
}

function extractImageUrlFromDrop(dataTransfer) {
  // Strategy 1: HTML — find first <img src=...>
  const html = dataTransfer.getData('text/html');
  if (html) {
    const m = html.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (m && m[1]) return m[1];
  }
  // Strategy 2: text/uri-list (one URL per line, # = comment)
  const uriList = dataTransfer.getData('text/uri-list');
  if (uriList) {
    for (const line of uriList.split(/\r?\n/)) {
      const t = line.trim();
      if (t && !t.startsWith('#')) return t;
    }
  }
  // Strategy 3: text/plain
  const plain = dataTransfer.getData('text/plain');
  if (plain && /^https?:\/\//i.test(plain.trim())) return plain.trim();
  return null;
}

async function fetchImageAsFile(url) {
  // Some sites (esp. Pinterest) serve different image sizes for query strings;
  // strip them off if it helps, but keep original on first try.
  let res;
  try {
    res = await fetch(url, { mode: 'cors', credentials: 'omit', referrer: '' });
  } catch (e) {
    // Sometimes Pinterest blocks based on referrer; retry with no-referrer
    res = await fetch(url, { mode: 'no-cors' });
  }
  if (!res.ok && res.type !== 'opaque') {
    throw new Error(`HTTP ${res.status}`);
  }
  const blob = await res.blob();
  if (!blob.type.startsWith('image/') && blob.size === 0) {
    throw new Error('이미지가 아니거나 빈 응답');
  }
  // Build a sensible filename
  let filename = 'web_image';
  let ext = '';
  try {
    const u = new URL(url);
    const pathName = decodeURIComponent(u.pathname);
    const last = pathName.split('/').pop() || '';
    if (last) filename = last.split('?')[0].split('#')[0];
  } catch (_) {}
  if (!/\.\w{2,5}$/.test(filename)) {
    const guess = (blob.type || 'image/jpeg').split('/')[1] || 'jpg';
    ext = '.' + (guess === 'jpeg' ? 'jpg' : guess);
    filename += ext;
  }
  return new File([blob], filename, { type: blob.type || 'image/jpeg' });
}

async function addFiles(fileList, stateKey, gridEl) {
  const files = Array.from(fileList).filter(f => f.type.startsWith('image/'));
  if (!files.length) return;
  state[stateKey].push(...files);
  for (const file of files) {
    const url = await fileToDataUrl(file);
    const idx = state[stateKey].length - 1 - files.indexOf(file) + files.indexOf(file);
    addThumb(gridEl, url, () => removeFile(stateKey, file, gridEl));
  }
}

function addThumb(gridEl, dataUrl, onRemove) {
  const wrap = document.createElement('div');
  wrap.className = 'thumb';
  const img = document.createElement('img');
  img.src = dataUrl;
  const rm = document.createElement('button');
  rm.className = 'thumb-remove';
  rm.textContent = '×';
  rm.title = 'Remove';
  rm.addEventListener('click', () => { wrap.remove(); onRemove(); });
  wrap.appendChild(img);
  wrap.appendChild(rm);
  // insert before the upload-btn
  const uploadBtn = gridEl.querySelector('.upload-btn');
  gridEl.insertBefore(wrap, uploadBtn);
}

function removeFile(stateKey, file, gridEl) {
  state[stateKey] = state[stateKey].filter(f => f !== file);
}

setupUpload('productZone', 'productUploadBtn', 'productGrid', 'productInput', 'productFiles');
setupUpload('refZone', 'refUploadBtn', 'refGrid', 'refInput', 'refFiles');
setupUpload('bgZone', 'bgUploadBtn', 'bgGrid', 'bgInput', 'bgFiles');

// Paste handler
window.addEventListener('paste', async (e) => {
  const target = e.target;
  if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;
  if (!e.clipboardData || !e.clipboardData.files?.length) return;
  // Default zone: product
  await addFiles(e.clipboardData.files, 'productFiles', $('productGrid'));
  log('클립보드에서 이미지 붙여넣음', 'info');
});

// BG color label
$('bgColor').addEventListener('input', (e) => {
  $('bgColorLabel').textContent = e.target.value;
});

// ───────── API key check ─────────
async function checkApiKey() {
  const { apiKey = '' } = await chrome.storage.local.get('apiKey');
  $('apiKeyBanner').classList.toggle('hidden', !!apiKey);
  return apiKey;
}
$('openOptions').addEventListener('click', (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); });
$('openOptions2').addEventListener('click', (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); });
checkApiKey();

// ───────── Generate prompt ─────────
$('generateBtn').addEventListener('click', async () => {
  const apiKey = await checkApiKey();
  if (!apiKey) { log('API 키 없음 — Options 열어 입력하세요.', 'err'); return; }
  if (state.productFiles.length === 0) { log('제품 사진을 1장 이상 업로드하세요.', 'err'); return; }

  const btn = $('generateBtn');
  btn.disabled = true; btn.textContent = 'GENERATING...';
  clearLog();
  log('Gemini API에 프롬프트 생성 요청 중...', 'info');

  try {
    const promptText = await generateRefinedPrompt({
      apiKey,
      uploadedFiles: state.productFiles,
      referenceFiles: state.refFiles,
      bgFiles: state.bgFiles,
      bgColor: $('bgColor').value,
      imageRatio: $('imageRatio').value,
      concept: $('concept').value,
      lightingStyle: $('lightingStyle').value,
      activeMode: state.mode,
      quantities: {
        product1: parseInt($('qty1').value) || 0,
        product2: parseInt($('qty2').value) || 0,
        product3: parseInt($('qty3').value) || 0,
      },
    });
    state.promptText = promptText;
    $('promptOutput').value = promptText;
    log('프롬프트 생성 완료. 검토 후 Send 버튼을 누르세요.', 'ok');
  } catch (err) {
    console.error(err);
    log(`프롬프트 생성 실패: ${err.message}`, 'err');
  } finally {
    btn.disabled = false; btn.textContent = 'GENERATE PROMPT';
  }
});

// Sync edited prompt back
$('promptOutput').addEventListener('input', (e) => {
  state.promptText = e.target.value;
});

// Copy prompt
$('copyBtn').addEventListener('click', async () => {
  if (!state.promptText) return;
  await navigator.clipboard.writeText(state.promptText);
  $('copyBtn').textContent = 'COPIED'; $('copyBtn').classList.add('success');
  setTimeout(() => { $('copyBtn').textContent = 'COPY'; $('copyBtn').classList.remove('success'); }, 1500);
});

// ───────── Send to Gemini / Flow ─────────

// Append file size to filename so different image content gets a unique name.
// This prevents Flow's "asset already exists" matching from skipping a re-upload
// when the user changes the image but the filename is the same (e.g. "image.jpg").
//
//   image.jpg (245312 bytes) → image_245312b.jpg
//   image.jpg (350127 bytes) → image_350127b.jpg   ← different content = different name
//
// Same content = same size = same final name → re-upload is correctly skipped.
function uniquifyFilename(file, fallback) {
  const original = file.name || fallback;
  const dotIdx = original.lastIndexOf('.');
  const ext = dotIdx > 0 ? original.slice(dotIdx).toLowerCase() : '.png';
  const base = dotIdx > 0 ? original.slice(0, dotIdx) : original;
  const sizeMarker = `_${file.size}b`;
  // If user already uploaded this same file before, keep the suffix idempotent
  if (base.endsWith(sizeMarker)) return original;
  return `${base}${sizeMarker}${ext}`;
}

async function collectImagePayload() {
  // Combine product + reference + bg into one ordered list with labels.
  // Filenames get a content-size suffix so Flow's name-based dedup correctly
  // distinguishes "same image re-uploaded" from "different image, same name".
  const out = [];
  for (const f of state.productFiles) out.push({ name: uniquifyFilename(f, 'product.png'), dataUrl: await fileToDataUrl(f), tag: 'PRODUCT' });
  for (const f of state.refFiles)     out.push({ name: uniquifyFilename(f, 'reference.png'), dataUrl: await fileToDataUrl(f), tag: 'REFERENCE' });
  for (const f of state.bgFiles)      out.push({ name: uniquifyFilename(f, 'background.png'), dataUrl: await fileToDataUrl(f), tag: 'BACKGROUND' });
  return out;
}

async function sendTo(target) {
  if (!state.promptText.trim()) { log('전송할 프롬프트가 없습니다. 먼저 GENERATE PROMPT를 실행하세요.', 'err'); return; }
  if (state.productFiles.length === 0) { log('제품 사진을 1장 이상 업로드하세요.', 'err'); return; }

  log(`${target}로 전송 준비 중...`, 'info');
  const images = await collectImagePayload();
  log(`이미지 ${images.length}장 인코딩 완료`, 'info');

  const msgTypeMap = {
    gemini: 'INJECT_TO_GEMINI',
    flow: 'INJECT_TO_FLOW',
    chatgpt: 'INJECT_TO_CHATGPT',
  };
  chrome.runtime.sendMessage({
    type: msgTypeMap[target],
    prompt: state.promptText,
    images,
  }, (res) => {
    if (chrome.runtime.lastError) {
      log(`전송 실패: ${chrome.runtime.lastError.message}`, 'err');
    } else if (res?.ok) {
      log(`${target} 탭으로 메시지 전달 완료. 자동화 시작...`, 'ok');
    } else {
      log(`전송 실패: ${res?.error || '알 수 없는 오류'}`, 'err');
    }
  });
}

$('sendGemini').addEventListener('click', () => sendTo('gemini'));
$('sendFlow').addEventListener('click', () => sendTo('flow'));
$('sendChatGPT').addEventListener('click', () => sendTo('chatgpt'));

// ───────── Listen to status updates from content scripts ─────────
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'AUTOMATION_STATUS') {
    log(msg.text, msg.kind || 'info');
  }
});
