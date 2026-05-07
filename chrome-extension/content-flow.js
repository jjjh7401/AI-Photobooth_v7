// Content script for labs.google/fx/tools/flow
// Flow's UI differs from Gemini chat — typically a textarea + reference image upload zone
// + a "Generate" button. Selectors are best-effort with multiple fallbacks.

// Idempotency guard (see content-gemini.js for explanation).
if (window.__photoboothFlowLoaded) {
  console.log('[Photobooth] Flow content script already loaded — skipping');
} else {
  window.__photoboothFlowLoaded = true;

// Flow's prompt UI lives on /project/<id> pages, NOT on the /flow dashboard.
// We deliberately scope these selectors to Flow's actual editor surface — matching
// "any textarea" is too greedy and causes us to inject prompts into search boxes
// or feedback widgets on the dashboard.
const SELECTORS = {
  // Prompt input — Flow uses Slate.js so `data-slate-editor` is the canonical marker.
  // Targeting the right element matters for both selector heuristics AND for the
  // MAIN-world Slate-direct injection fallback.
  editor: [
    '[data-slate-editor]',
    '[data-slate-editor="true"]',
    '[data-lexical-editor="true"]',
    '[data-lexical-editor]',
    'textarea[placeholder*="prompt" i]',
    'textarea[aria-label*="prompt" i]',
    'textarea[placeholder*="describe" i]',
    'textarea[aria-label*="describe" i]',
    'textarea[placeholder*="설명" i]',
    'textarea[aria-label*="설명" i]',
    '[contenteditable="true"][aria-label*="prompt" i]',
    '[contenteditable="true"][role="textbox"]',
    'form textarea',
    'main textarea',
    'textarea',
    'form [contenteditable="true"]',
    '[contenteditable="true"]',
  ],
  // Reference image upload
  fileInput: [
    'input[type="file"][accept*="image"]',
    'input[type="file"]',
  ],
  // Add reference / upload button
  addButton: [
    'button[aria-label*="reference" i]',
    'button[aria-label*="upload" i]',
    'button[aria-label*="ingredient" i]',  // Flow uses "Ingredient" terminology
    'button[aria-label*="image" i]',
    'button[aria-label*="add" i]',
  ],
  // Generate / Send
  sendButton: [
    'button[aria-label*="generate" i]',
    'button[aria-label*="create" i]',
    'button[aria-label*="send" i]',
    'button[aria-label*="생성" i]',
    'button[aria-label*="만들" i]',
    'button[aria-label*="보내" i]',
    'main button[type="submit"]',
  ],
};

// Pages where the prompt UI doesn't exist yet — we should auto-navigate
// (or bail with a helpful message) instead of guessing wrong elements.
function isDashboardPage() {
  const path = location.pathname.replace(/\/+$/, '');
  // Dashboard variants:
  //   /fx/tools/flow            (English)
  //   /fx/ko/tools/flow         (Korean locale)
  //   /flow                     (older route)
  // Project pages have /flow/project/<id> — those should NOT match.
  if (/\/flow\/project\//.test(path)) return false;
  return /\/flow$/.test(path);
}

// True when we're already inside a project — i.e. ready to inject directly without
// creating a new project. This is what enables "first request creates, subsequent
// requests reuse the same project".
function isProjectPage() {
  return /\/flow\/project\//.test(location.pathname);
}

// Collect every clickable element with its text/aria for diagnostics + matching.
function collectClickables(root = document) {
  const out = [];
  const els = root.querySelectorAll('button, [role="button"], a, [tabindex]:not([tabindex="-1"])');
  for (const el of els) {
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    const aria = el.getAttribute('aria-label') || el.getAttribute('title') || '';
    if (!text && !aria) continue;
    if (text.length > 80 && !aria) continue; // skip giant containers
    out.push({ el, text, aria });
  }
  // Walk open shadow roots too (Flow may use Web Components)
  for (const el of root.querySelectorAll('*')) {
    if (el.shadowRoot) out.push(...collectClickables(el.shadowRoot));
  }
  return out;
}

// Match anything that smells like a "create project" CTA.
// Loose by design — we'd rather click the wrong button and recover than miss it.
const PROJECT_PHRASE = /(프로젝트|project|새\s*동영상|새\s*영상|new\s*video|new\s*flow|create)/i;
const PROJECT_NEW_HINT = /(새|만들|new|create|start|\+|＋)/i;

async function openNewProject() {
  // Wait briefly for the dashboard to finish hydrating
  await sleep(800);

  const candidates = collectClickables();
  status(`클릭 가능 element ${candidates.length}개 스캔`, 'info');

  // Log up to 30 short candidate labels to the page console for offline debugging.
  // Run F12 → Console on the Flow page and search for "[Photobooth/Flow] candidate".
  const sample = candidates.slice(0, 50);
  for (const c of sample) {
    console.log('[Photobooth/Flow] candidate:', JSON.stringify(c.text), '| aria=', JSON.stringify(c.aria));
  }

  // Pass 1: text or aria contains BOTH a project-noun AND a new/create hint.
  let btn = null;
  for (const c of candidates) {
    const blob = `${c.text} ${c.aria}`;
    if (PROJECT_PHRASE.test(blob) && PROJECT_NEW_HINT.test(blob)) { btn = c; break; }
  }
  // Pass 2: just contains "프로젝트" or "project" (any short button).
  if (!btn) {
    for (const c of candidates) {
      if ((c.text.length <= 30 || c.aria.length > 0) && PROJECT_PHRASE.test(`${c.text} ${c.aria}`)) {
        btn = c; break;
      }
    }
  }

  if (!btn) {
    status('"프로젝트" 관련 버튼을 못 찾음 (콘솔에 후보 목록 출력됨)', 'err');
    return false;
  }

  status(`자동 클릭: "${btn.text}" (aria="${btn.aria}")`, 'info');
  btn.el.scrollIntoView({ block: 'center' });
  await sleep(150);
  btn.el.click();

  // Only trust URL navigation off the dashboard — in-place editor detection
  // was falsely succeeding on dashboard widgets that aren't the actual prompt input.
  const startUrl = location.pathname;
  const start = Date.now();
  while (Date.now() - start < 12000) {
    await sleep(300);
    if (location.pathname !== startUrl && !isDashboardPage()) {
      status(`프로젝트 페이지 진입 (${location.pathname})`, 'ok');
      // Wait a bit more for the Slate editor to mount inside the project page
      await sleep(1500);
      return true;
    }
    // Look for / click any "확인/만들기/Create/Continue" modal button if one appeared
    const modalConfirm = collectClickables().find(c =>
      /확인|만들기|create|continue|next|시작|start/i.test(`${c.text} ${c.aria}`) && c.text.length <= 20
    );
    if (modalConfirm && modalConfirm.el !== btn.el) {
      status(`모달 감지 → "${modalConfirm.text}" 클릭`, 'info');
      modalConfirm.el.click();
      await sleep(800);
    }
  }
  status('프로젝트 페이지 navigation 12초 안에 못 감지', 'err');
  return false;
}

function $1(list) {
  for (const sel of list) {
    const el = document.querySelector(sel);
    if (el) return el;
  }
  return null;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function waitFor(list, timeoutMs = 10000, interval = 250) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const el = $1(list);
    if (el) return el;
    await sleep(interval);
  }
  return null;
}

function status(text, kind = 'info') {
  console.log(`[Photobooth/Flow] ${text}`);
  try {
    chrome.runtime.sendMessage({ type: 'AUTOMATION_STATUS', text: `[Flow] ${text}`, kind });
  } catch (e) {}
}

async function dataUrlToFile(dataUrl, name) {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], name, { type: blob.type || 'image/png' });
}

// Find the "+" button at the bottom-left of the prompt editor.
// IMPORTANT: in projects with long prompts, the editor element's getBoundingClientRect
// can extend FAR beyond the viewport (e.g. 1300px tall) because of internal scrolling.
// We must NOT use editor.bottom as a reference — the "+" button is anchored to the
// VISIBLE bottom of the prompt panel, not to the editor's full content height.
function findFlowPlusButton() {
  const editor = document.querySelector('[data-slate-editor]');
  if (!editor) return null;
  const er = editor.getBoundingClientRect();
  const all = Array.from(document.querySelectorAll('button, [role="button"]'));
  const candidates = all.filter(b => {
    const r = b.getBoundingClientRect();
    if (r.width < 16 || r.height < 16) return false;
    // Must be near editor's left edge (the "+" sits on the left of the prompt footer)
    if (Math.abs(r.left - er.left) > 100) return false;
    // Must be at or below editor's top (excludes page-header buttons)
    if (r.top < er.top - 20) return false;
    // Must be inside the viewport (not somewhere off-screen due to scrolling)
    if (r.top < 0 || r.top > window.innerHeight) return false;
    if (r.bottom > window.innerHeight + 50) return false;
    const text = (b.textContent || '').trim();
    // Material Symbols expose icon name as text — Flow uses "add" or "add_2"
    return text.startsWith('add') || text === '+' || text.length === 0;
  });
  if (!candidates.length) return null;
  // Prefer the button closest to the bottom of the viewport (the prompt footer's "+")
  candidates.sort((a, b) =>
    b.getBoundingClientRect().top - a.getBoundingClientRect().top
  );
  return candidates[0];
}

// Find clickable asset rows inside the asset picker popup.
// Asset picker rows are ~256x56px, contain image+text, and have cursor:pointer.
function findAssetPickerRows() {
  return Array.from(document.querySelectorAll('div'))
    .filter(el => {
      const r = el.getBoundingClientRect();
      if (r.width < 200 || r.width > 320) return false;
      if (r.height < 45 || r.height > 75) return false;
      if (!el.querySelector('img')) return false;
      const txt = (el.textContent || '').trim();
      if (!txt || txt.length > 80) return false;
      try { return getComputedStyle(el).cursor === 'pointer'; } catch (_) { return false; }
    });
}

// Match an asset picker row to an uploaded filename. STRICT matching to avoid
// false positives where a new image gets wrongly identified as an existing asset.
// We only match when the row's display name is essentially the same filename:
//   1. Exact match (display === filename or display === filename-without-extension)
//   2. Display is a TRUNCATED prefix of the filename, AND the prefix is at least
//      60% of the filename's length — this catches "ahc_rose_toner..." matching
//      "ahc_rose_toner.jpg" but rejects "ahc_rose..." matching "ahc_rose_v2.jpg".
//
// Removed the loose "contains" pass that caused new product images with similar
// names (e.g. "image_v2.jpg" matching against renamed "image with backdrop") to
// be falsely identified as existing assets.
function findRowMatchingFilename(rows, filename, alreadyMatched) {
  const base = String(filename || '').replace(/\.[^.]+$/, '');  // strip extension
  if (!base || base.length < 2) return null;
  const candidates = rows.filter(r => !alreadyMatched.has(r));

  // Pass 1: exact filename match (display = full filename)
  for (const row of candidates) {
    const text = (row.textContent || '').trim();
    if (text === base || text === filename) return row;
  }
  // Pass 2: display is a substantial truncated prefix of the filename.
  // Require display ≥ 60% of base length so that short prefixes don't match.
  for (const row of candidates) {
    let text = (row.textContent || '').trim();
    text = text.replace(/[…\.]{2,}$/, '');                    // strip trailing "..." or "…"
    if (text.length < Math.max(8, Math.floor(base.length * 0.6))) continue;
    if (base.startsWith(text)) return row;
  }
  return null;
}

// Helper: detect if asset picker popup is currently open.
function isPickerOpen() {
  return !!document.querySelector(
    'input[placeholder*="애셋" i], input[placeholder*="asset" i]'
  );
}

// Helper: open picker if it's not already open.
async function ensurePickerOpen() {
  if (isPickerOpen()) return true;
  const btn = findFlowPlusButton();
  if (!btn) return false;
  btn.click();
  await sleep(800);
  return isPickerOpen();
}

async function attachImages(images) {
  if (!images || !images.length) return true;

  // ── Step 1: open picker FIRST to inspect existing project assets ──
  // This lets us check if any uploaded file's name already exists in the picker,
  // so we can SKIP re-uploading it and just click the existing row instead.
  status('기존 자산 확인을 위해 picker 열기...', 'info');
  if (!await ensurePickerOpen()) {
    status('"+" 버튼을 찾지 못함', 'err');
    return false;
  }
  await sleep(500);  // give picker time to populate from server

  // ── Step 2: categorize images: existing in picker vs need upload ──
  const existing = [];
  const toUpload = [];
  {
    const rows = findAssetPickerRows();
    const matchedRows = new Set();  // avoid double-counting if 2 images match same row
    for (const img of images) {
      const row = findRowMatchingFilename(rows, img.name, matchedRows);
      if (row) {
        matchedRows.add(row);
        existing.push(img);
        const display = (row.textContent || '').trim().slice(0, 40);
        status(`기존 자산 발견: "${img.name}" → "${display}"`, 'info');
      } else {
        toUpload.push(img);
        status(`신규 업로드 필요: "${img.name}"`, 'info');
      }
    }
  }
  status(`총 ${existing.length}장 재사용, ${toUpload.length}장 신규 업로드`, 'info');

  // ── Step 3: upload only the NEW files ──
  if (toUpload.length > 0) {
    // Close picker before file upload (Flow's upload UX expects picker closed)
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await sleep(400);

    const fileInput = document.querySelector('input[type="file"][accept*="image"]') ||
                      document.querySelector('input[type="file"]');
    if (!fileInput) {
      status('Flow에서 파일 입력을 찾지 못함', 'err');
      return false;
    }
    try {
      const dt = new DataTransfer();
      for (const img of toUpload) {
        const f = await dataUrlToFile(img.dataUrl, img.name);
        dt.items.add(f);
      }
      fileInput.files = dt.files;
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      fileInput.dispatchEvent(new Event('input', { bubbles: true }));
      status(`${toUpload.length}장 라이브러리 업로드 시작`, 'info');
    } catch (err) {
      status(`업로드 실패: ${err.message}`, 'err');
      return false;
    }

    // Initial wait for uploads to start, then reopen picker
    await sleep(2000 + toUpload.length * 1000);
    await ensurePickerOpen();

    // ── Step 4: Phase A — poll picker for newly-uploaded files (with periodic refresh) ──
    const POLL_INTERVAL_MS = 500;
    const PHASE_A_TIMEOUT_MS = 90000;
    const REFRESH_INTERVAL_MS = 7000;

    status(`${toUpload.length}장 신규 파일이 picker에 나타날 때까지 폴링...`, 'info');
    const phaseAStart = Date.now();
    let allSeen = false;
    let lastRefresh = Date.now();
    let lastReportedCount = -1;
    let refreshCount = 0;

    while (Date.now() - phaseAStart < PHASE_A_TIMEOUT_MS) {
      const rows = findAssetPickerRows();
      const tempMatched = new Set();
      let foundAll = true;
      for (const img of toUpload) {
        const r = findRowMatchingFilename(rows, img.name, tempMatched);
        if (r) tempMatched.add(r);
        else { foundAll = false; break; }
      }
      if (foundAll) { allSeen = true; break; }

      if (rows.length !== lastReportedCount) {
        lastReportedCount = rows.length;
        const elapsed = Math.round((Date.now() - phaseAStart) / 1000);
        status(`picker rows: ${rows.length}개 (${elapsed}초 경과, ${tempMatched.size}/${toUpload.length} 매칭)`, 'info');
      }
      if (Date.now() - lastRefresh > REFRESH_INTERVAL_MS) {
        refreshCount++;
        status(`picker 새로고침 (${refreshCount}회)`, 'info');
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        await sleep(400);
        await ensurePickerOpen();
        lastRefresh = Date.now();
      }
      await sleep(POLL_INTERVAL_MS);
    }

    const elapsedA = Math.round((Date.now() - phaseAStart) / 1000);
    if (!allSeen) {
      const rows = findAssetPickerRows();
      status(`Phase A 타임아웃: ${elapsedA}초. picker rows: ${rows.length}`, 'err');
      console.warn('[Photobooth/Flow] visible row names:', rows.map(r => (r.textContent||'').trim()).slice(0, 20));
      console.warn('[Photobooth/Flow] expected filenames:', toUpload.map(i => i.name));
    } else {
      status(`Phase A 완료: ${toUpload.length}장 신규 파일 picker에서 발견 (${elapsedA}초)`, 'ok');
    }
  } else {
    status('모든 파일이 기존 자산 — 업로드 스킵 ✓', 'ok');
  }

  // ── Step 5: Phase B — click row for EACH image (existing + newly uploaded) ──
  // Picker auto-closes after each click, so we must reopen between clicks.
  let attached = 0;
  const matchedFilenames = new Set();

  for (const img of images) {
    if (!await ensurePickerOpen()) {
      status(`picker 재개 실패 (${img.name})`, 'err');
      continue;
    }

    let row = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      const rows = findAssetPickerRows()
        .filter(r => !matchedFilenames.has((r.textContent || '').trim()));
      row = findRowMatchingFilename(rows, img.name, new Set());
      if (row) break;
      await sleep(400);
      if (!isPickerOpen()) await ensurePickerOpen();
    }

    if (!row) {
      status(`"${img.name}" 클릭 단계에서 row를 못 찾음`, 'err');
      continue;
    }

    const display = (row.textContent || '').trim();
    matchedFilenames.add(display);
    const tag = existing.includes(img) ? '재사용' : '신규';
    status(`매치 → "${display.slice(0, 30)}" 클릭 [${tag}] (${attached + 1}/${images.length})`, 'ok');
    row.click();
    attached++;
    await sleep(1000);
  }

  // ── Step 5: close the picker (Escape, then a body click for good measure) ──
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
  await sleep(200);

  status(`${attached}/${images.length} ingredient 첨부 완료`, attached === images.length ? 'ok' : 'info');

  // Wait a moment for the picker to close and UI to settle before continuing
  await sleep(500);
  return attached > 0;
}

function setNativeValue(el, value) {
  // React/MUI controlled inputs only respond if you bypass their setter and dispatch input.
  const proto = el.tagName === 'TEXTAREA'
    ? window.HTMLTextAreaElement.prototype
    : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

// Diagnostic + heuristic editor finder for Flow's project page.
// 1. Try strict selectors with retries
// 2. If none match, pick the largest visible textarea / contenteditable on screen
//    (Flow's prompt input is always the most prominent editable element)
async function findFlowEditor(timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const strict = $1(SELECTORS.editor);
    if (strict) return strict;
    await sleep(300);
  }

  // Diagnostic: log every editable element to the page console
  const all = Array.from(document.querySelectorAll(
    'textarea, [contenteditable="true"], input[type="text"], div[role="textbox"]'
  ));
  console.log(`[Photobooth/Flow] strict selectors failed — ${all.length} editable elements found:`);
  all.slice(0, 30).forEach((e, i) => {
    console.log(`  [${i}]`, e.tagName,
      'placeholder=', JSON.stringify(e.placeholder || ''),
      'aria-label=', JSON.stringify(e.getAttribute('aria-label') || ''),
      'role=', JSON.stringify(e.getAttribute('role') || ''),
      'class=', JSON.stringify((e.className || '').toString().slice(0, 60))
    );
  });

  // Heuristic: pick the largest visible candidate
  const visible = all.filter(e => {
    if (!e.offsetParent) return false;  // display:none / detached
    const rect = e.getBoundingClientRect();
    return rect.width >= 100 && rect.height >= 20;
  });
  if (visible.length === 0) return null;
  visible.sort((a, b) => {
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    return (rb.width * rb.height) - (ra.width * ra.height);
  });
  status(`Editor 자동 fallback: ${visible[0].tagName} (${Math.round(visible[0].getBoundingClientRect().width)}px wide)`, 'info');
  return visible[0];
}

async function insertPrompt(prompt) {
  const editor = await findFlowEditor(8000);
  if (!editor) { status('Editor를 찾지 못함 (콘솔에 후보 출력됨)', 'err'); return false; }
  editor.focus();

  // CRITICAL DIAGNOSTIC: log what we picked up so we can tell if scope/navigation went wrong
  const isSlate = editor.hasAttribute('data-slate-editor') || !!editor.closest('[data-slate-editor]');
  const dataAttrs = Array.from(editor.attributes || []).map(a => a.name).filter(n => n.startsWith('data-')).join(',');
  status(`editor 후보: tag=${editor.tagName} url=${location.pathname} hasSlate=${isSlate} data=[${dataAttrs}]`, 'info');

  if (editor.tagName === 'TEXTAREA' || editor.tagName === 'INPUT') {
    setNativeValue(editor, prompt);
    status(`TEXTAREA/INPUT path — Slate 경로 안 탐. URL: ${location.pathname}`, 'info');
  } else {
    // Detect Lexical / Draft / Slate editor type for diagnostics
    const isLexical = !!(editor.hasAttribute('data-lexical-editor')
                          || editor.closest('[data-lexical-editor]')
                          || editor.querySelector('[data-lexical-editor]'));
    status(`editor type: ${editor.tagName}${isLexical ? ' (Lexical 감지)' : ''}`, 'info');

    let bestLen = 0;
    let success = false;

    // Strategy MW — Direct Slate.js injection via MAIN world.
    // Flow uses Slate.js (verified by inspecting data-slate-editor attribute).
    // The MAIN-world script finds the Slate editor instance via React Context
    // and calls editor.insertText() + editor.insertBreak() — Slate's canonical APIs
    // that update its internal state (which Flow's submit handler reads from).
    try {
      const mwRes = await new Promise((resolve) => {
        chrome.runtime.sendMessage({ type: 'SLATE_DIRECT_INJECT', prompt }, (r) => {
          if (chrome.runtime.lastError) resolve({ ok: false, error: chrome.runtime.lastError.message });
          else resolve(r);
        });
      });
      await sleep(500);

      const diag = [
        mwRes?.isSlate !== undefined ? `isSlate=${mwRes.isSlate}` : null,
        mwRes?.fiberFound !== undefined ? `fiberFound=${mwRes.fiberFound}` : null,
        mwRes?.editorFound !== undefined ? `editorFound=${mwRes.editorFound}` : null,
        mwRes?.method ? `method=${mwRes.method}` : null,
        mwRes?.slateChildren !== undefined ? `slateChildren=${mwRes.slateChildren}` : null,
        mwRes?.verifiedLen !== undefined ? `verifiedLen=${mwRes.verifiedLen}` : null,
      ].filter(Boolean).join(' ');

      const len = (editor.textContent || '').length;
      bestLen = Math.max(bestLen, len);
      if (mwRes?.ok) {
        success = true;
        status(`Strategy MW (Slate 직접 주입) 성공 — ${diag}`, 'ok');
      } else {
        status(`Strategy MW 실패: ${mwRes?.error || 'unknown'} [${diag}]`, 'info');
      }
    } catch (e) {
      console.error('[Photobooth/Flow] Strategy MW error:', e);
      status(`Strategy MW 예외: ${e.message}`, 'info');
    }

    // Strategy 0 — TRUSTED PASTE via clipboard + execCommand('paste').
    // Lexical refuses synthetic events (isTrusted=false). The only way to inject text
    // that Lexical's internal state will recognize is to trigger a REAL paste event.
    // We do that by writing to the system clipboard then calling execCommand('paste'),
    // which produces a browser-originated paste event with isTrusted=true.
    if (!success) try {
      await navigator.clipboard.writeText(prompt);
      await sleep(120);
      editor.focus();
      await sleep(120);

      document.execCommand('selectAll', false, null);
      document.execCommand('delete', false, null);
      await sleep(50);

      const pasteResult = document.execCommand('paste');
      await sleep(700);

      const len = (editor.textContent || '').length;
      bestLen = Math.max(bestLen, len);
      if (pasteResult && len >= Math.max(20, Math.floor(prompt.length * 0.5))) {
        success = true;
        status(`Strategy 0 (trusted paste) 성공 — ${len} chars`, 'ok');
      } else {
        status(`Strategy 0 (trusted paste) 미반응 (execCommand=${pasteResult}, ${len} chars)`, 'info');
      }
    } catch (e) {
      console.error('[Photobooth/Flow] Strategy 0 error:', e);
      status(`Strategy 0 예외: ${e.message}`, 'info');
    }

    // Strategy A — synthetic paste with DataTransfer (fallback if trusted paste blocked).
    if (!success) try {
      editor.focus();
      document.execCommand('selectAll', false, null);
      document.execCommand('delete', false, null);
      await sleep(50);

      const dt = new DataTransfer();
      dt.setData('text/plain', prompt);
      editor.dispatchEvent(new ClipboardEvent('paste', {
        clipboardData: dt, bubbles: true, cancelable: true,
      }));
      await sleep(600);

      const len = (editor.textContent || '').length;
      bestLen = Math.max(bestLen, len);
      if (len >= Math.max(20, Math.floor(prompt.length * 0.5))) {
        success = true;
        status(`Strategy A (synthetic paste) 성공 — ${len} chars`, 'ok');
      } else {
        status(`Strategy A (synthetic paste) 미반응 — ${len} chars`, 'info');
      }
    } catch (e) { console.error('[Photobooth/Flow] Strategy A error:', e); }

    // Strategy B — execCommand line-by-line (fires real beforeinput events Lexical listens to).
    if (!success) {
      try {
        editor.focus();
        document.execCommand('selectAll', false, null);
        document.execCommand('delete', false, null);
        await sleep(80);

        const lines = prompt.split('\n');
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].length > 0) document.execCommand('insertText', false, lines[i]);
          if (i < lines.length - 1) document.execCommand('insertParagraph', false, null);
        }
        await sleep(400);

        const len = (editor.textContent || '').length;
        bestLen = Math.max(bestLen, len);
        if (len >= Math.max(20, Math.floor(prompt.length * 0.5))) {
          success = true;
          status(`Strategy B (execCommand) 성공 — ${len} chars`, 'ok');
        } else {
          status(`Strategy B (execCommand) 미반응 — ${len} chars`, 'info');
        }
      } catch (e) { console.error('[Photobooth/Flow] Strategy B error:', e); }
    }

    // Strategy C — comprehensive event dispatch + innerHTML fallback (visual only).
    if (!success) {
      const escapeHtml = (s) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
      editor.innerHTML = prompt.split('\n').map(l => `<p>${escapeHtml(l) || '<br>'}</p>`).join('');
      await sleep(100);

      editor.dispatchEvent(new InputEvent('beforeinput', {
        bubbles: true, cancelable: true, inputType: 'insertFromPaste', data: prompt,
      }));
      editor.dispatchEvent(new InputEvent('input', {
        bubbles: true, inputType: 'insertFromPaste', data: prompt,
      }));
      editor.dispatchEvent(new Event('change', { bubbles: true }));

      const len = (editor.textContent || '').length;
      bestLen = Math.max(bestLen, len);
      status(`Strategy C (innerHTML) — DOM ${len} chars (Lexical 상태 동기화는 미보장)`, 'info');
    }

    // Final nudge for any framework still listening
    await sleep(200);
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: prompt }));
    editor.dispatchEvent(new Event('change', { bubbles: true }));

    status(`최종 입력 검증: ${bestLen} chars (원본 ${prompt.length})`, bestLen >= prompt.length * 0.5 ? 'ok' : 'err');

    // ALWAYS keep the prompt on the system clipboard so the user has a guaranteed
    // manual fallback. Even if all auto-injection strategies populated the DOM,
    // Lexical may still reject the eventual submit because synthetic events have
    // isTrusted=false — at which point the user can simply Cmd+V to paste it themselves.
    try {
      await navigator.clipboard.writeText(prompt);
      status('프롬프트가 클립보드에 복사됨 (필요 시 Cmd+V로 수동 붙여넣기)', 'info');
    } catch (e) {
      status(`클립보드 복사 실패: ${e.message}`, 'info');
    }
  }
  status('프롬프트 입력 완료', 'ok');
  return true;
}

// Find Flow's submit/Generate button. Strategy:
//   1. Strict aria-label/text selectors
//   2. SCOPE SEARCH: walk up from the prompt editor and find icon-only buttons
//      inside the same container — Flow's submit is always co-located with the editor
//   3. Diagnostic dump + last-resort heuristics
async function findFlowSendButton(timeoutMs = 6000) {
  const start = Date.now();

  // Pass 1: strict
  while (Date.now() - start < timeoutMs) {
    const strict = $1(SELECTORS.sendButton);
    if (strict && !strict.disabled && strict.getAttribute('aria-disabled') !== 'true') return strict;
    await sleep(300);
  }

  // Pass 2: scope search starting from the editor's parent chain.
  // Filter candidates to elements physically near the editor (not page-header buttons).
  // For Flow specifically, the submit button has textContent like "arrow_forward만들기"
  // because Material Symbols ligatures expose the icon name as text. We match on:
  //   (a) Material icon name prefix (arrow_forward, send, etc.) → icon-only button
  //   (b) Action words (만들기/생성/보내기/Generate/Send/etc.) in text or aria
  const SEND_WORDS = /(생성|만들|보내|시작|create|generate|send|run|submit|go)/i;
  const ICON_NAMES = /^(arrow_forward|arrow_upward|send|done|check|north|navigate_next|play_arrow|chevron_right)/i;

  const editor = $1(SELECTORS.editor) || (await findFlowEditor(1500));
  if (editor) {
    const er = editor.getBoundingClientRect();
    // CRITICAL: in long-prompt projects the editor's bottom can be FAR below the
    // viewport (1300px+). The Generate button is anchored to the visible bottom of
    // the prompt panel, NOT to the editor's content bottom. Use viewport bottom as
    // the target for the spatial scoring.
    const visibleBottom = Math.min(er.bottom, window.innerHeight);
    const targetX = er.right;
    const targetY = visibleBottom;

    let container = editor.parentElement;
    let depth = 0;
    while (container && depth < 6) {
      const buttons = Array.from(container.querySelectorAll('button, [role="button"]'));
      const candidates = [];
      for (const b of buttons) {
        if (b.disabled || b.getAttribute('aria-disabled') === 'true') continue;
        const text = (b.textContent || '').replace(/\s+/g, ' ').trim();
        const aria = b.getAttribute('aria-label') || b.getAttribute('title') || '';

        // Spatial filter — button must be visible AND physically near the editor
        const r = b.getBoundingClientRect();
        if (r.width < 16 || r.height < 16) continue;
        // Must be inside the viewport (excludes off-screen buttons in long prompts)
        if (r.top < 0 || r.top > window.innerHeight) continue;
        if (r.bottom > window.innerHeight + 50) continue;
        // Horizontal: within editor's horizontal range (with margin)
        if (r.left > er.right + 200) continue;
        if (r.right < er.left - 50) continue;
        // Vertical: not far above editor's top
        if (r.bottom < er.top - 50) continue;

        const hasIcon = !!b.querySelector('svg, img, [class*="icon" i]');
        const blob = `${text} ${aria}`;
        const isIconOnly = (
          text.length <= 5 ||
          (text.length <= 12 && hasIcon) ||
          ICON_NAMES.test(text)            // Material Symbols ligature exposes icon name as text
        );
        const isSendy = SEND_WORDS.test(blob);

        if (isIconOnly || isSendy) {
          const cx = r.left + r.width / 2;
          const cy = r.top + r.height / 2;
          const dist = Math.hypot(cx - targetX, cy - targetY);
          // Pick "arrow_forward" / "send" specifically over generic icon-only buttons
          const score = dist - (ICON_NAMES.test(text) ? 200 : 0) - (isSendy ? 50 : 0);
          candidates.push({ el: b, text, aria, hasIcon, dist, score });
        }
      }
      if (candidates.length > 0) {
        // Lower score = better. Submit-icon-named buttons get -200 boost.
        candidates.sort((a, b) => a.score - b.score);
        const best = candidates[0];
        status(`scope search 매치 (depth=${depth}, dist=${Math.round(best.dist)}px): text="${best.text.slice(0, 40)}" aria="${best.aria.slice(0, 30)}"`, 'info');
        return best.el;
      }
      container = container.parentElement;
      depth++;
    }
  }

  // Pass 3: diagnostic dump for offline debugging
  const allBtns = Array.from(document.querySelectorAll('button, [role="button"]'));
  console.log(`[Photobooth/Flow] sendButton scope+strict failed — ${allBtns.length} buttons:`);
  allBtns.slice(0, 40).forEach((b, i) => {
    console.log(`  [${i}]`,
      'text=', JSON.stringify((b.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40)),
      'aria=', JSON.stringify(b.getAttribute('aria-label') || ''),
      'disabled=', b.disabled || b.getAttribute('aria-disabled') === 'true',
      'hasSVG=', !!b.querySelector('svg'),
      'class=', JSON.stringify((b.className || '').toString().slice(0, 60))
    );
  });

  return null;
}

async function clickSend() {
  await sleep(1500);
  const sendBtn = await findFlowSendButton(6000);
  if (!sendBtn) {
    return { ok: false, error: 'Generate 버튼을 찾지 못했습니다. F12 콘솔의 후보 목록을 확인해 주세요.' };
  }
  if (sendBtn.disabled || sendBtn.getAttribute('aria-disabled') === 'true') {
    status('Generate 버튼이 비활성 상태. 2초 대기 후 재시도...', 'info');
    await sleep(2000);
  }
  if (sendBtn.disabled || sendBtn.getAttribute('aria-disabled') === 'true') {
    return { ok: false, error: 'Generate 버튼이 비활성 상태입니다. 프롬프트가 Flow의 내부 상태에 반영되지 않았을 가능성이 큽니다.' };
  }

  // Try ALL programmatic click methods first (these may work in some Flow states).
  // Verified live: Flow validates trusted events for the Generate button — synthetic
  // events from extensions (isTrusted=false) are silently rejected. The reliable
  // path is to ask the user to click manually after we prepare everything.
  let clicked = false;

  // Attempt 1: React onClick direct invocation via MAIN world
  try {
    const mwRes = await new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: 'FLOW_INVOKE_REACT_HANDLER' }, (r) => {
        if (chrome.runtime.lastError) resolve({ ok: false, error: chrome.runtime.lastError.message });
        else resolve(r);
      });
    });
    if (mwRes?.ok) {
      clicked = true;
      status(`Generate onClick 호출 시도 (Flow가 받아주면 생성 시작)`, 'info');
    }
  } catch (e) { /* fall through */ }

  // Attempt 2: classic click sequence
  const rect = sendBtn.getBoundingClientRect();
  const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
  const opts = { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y, button: 0 };
  sendBtn.dispatchEvent(new PointerEvent('pointerdown', opts));
  sendBtn.dispatchEvent(new MouseEvent('mousedown', opts));
  sendBtn.dispatchEvent(new PointerEvent('pointerup', opts));
  sendBtn.dispatchEvent(new MouseEvent('mouseup', opts));
  sendBtn.click();

  // Wait briefly then verify if generation actually started.
  // Detection: Slate editor gets cleared OR a new loading/progress indicator appears.
  await sleep(1500);
  const editorEl = document.querySelector('[data-slate-editor]');
  const editorEmpty = !editorEl || (editorEl.textContent || '').trim().length < 5;
  const hasProgress = !!document.querySelector('[role="progressbar"], [class*="progress" i][role], [class*="loading" i][role]');

  if (editorEmpty || hasProgress) {
    status(`✨ Generate 자동 클릭 성공! 생성 시작됨`, 'ok');
    return { ok: true };
  }

  // Programmatic click was silently rejected. Highlight the button visually and
  // prompt the user to click it manually.
  try {
    sendBtn.scrollIntoView({ block: 'center', inline: 'center' });
    sendBtn.style.outline = '4px solid #f59e0b';
    sendBtn.style.outlineOffset = '4px';
    sendBtn.style.borderRadius = '50%';
    sendBtn.style.boxShadow = '0 0 30px 8px rgba(245, 158, 11, 0.7)';
    sendBtn.style.transition = 'box-shadow 0.3s';

    // Pulse animation
    let pulses = 0;
    const pulseTimer = setInterval(() => {
      sendBtn.style.boxShadow = (pulses++ % 2 === 0)
        ? '0 0 40px 12px rgba(245, 158, 11, 0.9)'
        : '0 0 20px 4px rgba(245, 158, 11, 0.5)';
      if (pulses > 20) clearInterval(pulseTimer);
    }, 400);

    // Auto-clear highlight when user clicks (real native click)
    const onRealClick = () => {
      clearInterval(pulseTimer);
      sendBtn.style.outline = '';
      sendBtn.style.boxShadow = '';
      sendBtn.removeEventListener('click', onRealClick, true);
    };
    sendBtn.addEventListener('click', onRealClick, true);
  } catch (_) {}

  return {
    ok: false,
    error:
      `✋ 마지막 단계: Flow의 ▶ 화살표 버튼(노란색으로 강조됨)을 직접 한 번 클릭해주세요.\n` +
      `프롬프트와 이미지는 모두 준비되어 있습니다. Flow의 보안 정책이 자동 클릭을 막고 있어서 마지막 클릭만 수동 필요.`
  };

  // Wait briefly and check for any error toast Flow may surface (e.g. "프롬프트를 입력해야 합니다")
  await sleep(1800);
  const toastSelectors = [
    '[role="alert"]',
    '[role="status"]',
    '[class*="toast" i]',
    '[class*="snackbar" i]',
    '[class*="notification" i]',
    '[class*="error" i][role]',
  ];
  for (const sel of toastSelectors) {
    const el = document.querySelector(sel);
    if (el && el.offsetParent && el.textContent && el.textContent.trim().length > 0 && el.textContent.length < 200) {
      const txt = el.textContent.trim();
      // Likely-rejection wording check
      if (/입력|empty|required|필요|prompt|enter/i.test(txt)) {
        // Lexical rejected our auto-injection. Make the manual fallback path crystal clear.
        return {
          ok: false,
          error:
            `❌ Flow가 자동 입력을 거부했습니다 ("${txt}"). \n` +
            `📋 프롬프트는 클립보드에 복사되어 있습니다.\n` +
            `👉 다음 단계: ① Flow 입력창의 빈 공간 클릭 → ② Cmd+V (Mac) / Ctrl+V (Win)로 붙여넣기 → ③ 우측 화살표 버튼 클릭\n` +
            `(이미지는 이미 첨부되어 있습니다.)`
        };
      }
      // Even non-rejection toasts are worth surfacing
      status(`Flow 토스트: "${txt}"`, 'info');
    }
  }

  return { ok: true };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type !== 'INJECT_PROMPT_FLOW') return;

  // Track whether we've responded so we never double-call or leave the channel open.
  let responded = false;
  const respond = (payload) => {
    if (responded) return;
    responded = true;
    try { sendResponse(payload); } catch (_) {}
  };

  (async () => {
    try {
      status(`자동화 시작 (URL: ${location.pathname})`, 'info');

      // Three cases:
      //   1. Already inside a project page → reuse it (no new project)
      //   2. On the dashboard → auto-create / enter a new project
      //   3. Some other Flow page → bail with a clear instruction
      if (isProjectPage()) {
        status(`기존 프로젝트 재사용: ${location.pathname.match(/\/project\/([^/]+)/)?.[1]?.slice(0, 8) || '?'}...`, 'ok');
      } else if (isDashboardPage()) {
        status('대시보드 감지 — 새 프로젝트 자동 생성', 'info');
        const opened = await openNewProject();
        if (!opened) {
          const helpMsg = '자동 진입 실패. "+ 새 프로젝트"를 직접 클릭해 프로젝트에 들어간 뒤 Send to Flow를 다시 눌러주세요.';
          status(helpMsg, 'err');
          return respond({ ok: false, error: helpMsg });
        }
        // Give the SPA time to mount the editor after navigation
        await sleep(2500);
      } else {
        status(`알 수 없는 Flow 페이지(${location.pathname}). 프로젝트로 이동 후 다시 시도하세요.`, 'err');
        return respond({ ok: false, error: 'Flow 프로젝트 페이지가 아닙니다.' });
      }

      // Flow workflow: attach images first, then prompt, then click Generate
      await attachImages(msg.images);
      const ok2 = await insertPrompt(msg.prompt);
      if (!ok2) return respond({ ok: false, error: 'Flow 프롬프트 입력창을 찾지 못했습니다. 프로젝트 편집 화면에서 다시 시도하세요.' });
      const sendResult = await clickSend();
      if (!sendResult.ok) status(sendResult.error || 'Generate 클릭 실패', 'err');
      respond(sendResult);
    } catch (err) {
      status(`예외: ${err.message}`, 'err');
      respond({ ok: false, error: err.message });
    }
  })();

  // Hard timeout safety net — if our automation hangs longer than 30s,
  // force-close the message channel with a clear error rather than letting
  // Chrome surface "message channel closed before a response was received".
  setTimeout(() => {
    if (!responded) {
      status('30초 타임아웃 — 강제 응답', 'err');
      respond({ ok: false, error: 'Flow 자동화 타임아웃 (30s). DOM 셀렉터가 변경되었거나 페이지가 아직 준비되지 않았습니다.' });
    }
  }, 30000);

  return true;  // keep channel open
});

console.log('[Photobooth] Flow content script ready');
}  // end idempotency guard
