// Content script for gemini.google.com
// Strategy:
//   1. Find the prompt editor (Quill / contenteditable)
//   2. Attach images via the hidden file input (DataTransfer)
//   3. Insert prompt text
//   4. Click the Send button
//
// All selectors use multiple fallbacks because Gemini's DOM changes often.

// Idempotency guard: this script may be injected both via manifest content_scripts AND
// via chrome.scripting.executeScript (from background.js). Running the listener twice
// would cause duplicate sendMessage responses, so we no-op on the second load.
if (window.__photoboothGeminiLoaded) {
  console.log('[Photobooth] Gemini content script already loaded — skipping');
} else {
  window.__photoboothGeminiLoaded = true;

const SELECTORS = {
  // Prompt editor (in order of preference)
  editor: [
    'rich-textarea .ql-editor',
    '.ql-editor[contenteditable="true"]',
    '[contenteditable="true"][role="textbox"]',
    '[aria-label*="Enter a prompt"]',
    '[aria-label*="prompt"][contenteditable="true"]',
  ],
  // Hidden file inputs that accept images
  fileInput: [
    'input[type="file"][accept*="image"]',
    'input[type="file"]',
  ],
  // The "+" / upload button (to trigger the hidden file input if not present)
  addButton: [
    'button[aria-label*="plus" i]',
    'button[aria-label*="Add files" i]',
    'button[aria-label*="Upload" i]',
    'uploader-button button',
  ],
  // Send button
  sendButton: [
    'button[aria-label="Send message"]',
    'button[aria-label*="Send" i]',
    'button.send-button',
    'button[mat-icon-button][aria-label*="Send" i]',
  ],
};

function $1(selectors) {
  for (const sel of selectors) {
    const el = document.querySelector(sel);
    if (el) return el;
  }
  return null;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function waitFor(selectorList, timeoutMs = 10000, interval = 250) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const el = $1(selectorList);
    if (el) return el;
    await sleep(interval);
  }
  return null;
}

function status(text, kind = 'info') {
  console.log(`[Photobooth/Gemini] ${text}`);
  try {
    chrome.runtime.sendMessage({ type: 'AUTOMATION_STATUS', text: `[Gemini] ${text}`, kind });
  } catch (e) {}
}

async function dataUrlToFile(dataUrl, name) {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], name, { type: blob.type || 'image/png' });
}

async function attachImages(images) {
  if (!images || !images.length) return true;

  // Try clicking "+" button first to make file input mount
  const addBtn = $1(SELECTORS.addButton);
  if (addBtn) {
    addBtn.click();
    await sleep(500);
    // Some UIs open a sub-menu — try clicking "Upload files" entry
    const uploadEntry = Array.from(document.querySelectorAll('button, [role="menuitem"]'))
      .find(el => /upload|files|image/i.test(el.textContent || el.getAttribute('aria-label') || ''));
    if (uploadEntry && uploadEntry !== addBtn) {
      uploadEntry.click();
      await sleep(300);
    }
  }

  const fileInput = await waitFor(SELECTORS.fileInput, 3000);
  if (!fileInput) {
    status('파일 입력 element를 찾지 못함. 클립보드 paste로 fallback 시도...', 'err');
    return await attachViaPaste(images);
  }

  try {
    const dt = new DataTransfer();
    for (const img of images) {
      const f = await dataUrlToFile(img.dataUrl, img.name);
      dt.items.add(f);
    }
    fileInput.files = dt.files;
    fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    fileInput.dispatchEvent(new Event('input', { bubbles: true }));
    status(`${images.length}장 이미지 첨부 완료 (file input)`, 'ok');
    await sleep(2500);  // upload completion
    return true;
  } catch (err) {
    status(`file input 실패: ${err.message}. paste fallback 시도...`, 'err');
    return await attachViaPaste(images);
  }
}

async function attachViaPaste(images) {
  const editor = await waitFor(SELECTORS.editor, 5000);
  if (!editor) { status('editor를 찾지 못함', 'err'); return false; }
  editor.focus();
  for (const img of images) {
    const f = await dataUrlToFile(img.dataUrl, img.name);
    const dt = new DataTransfer();
    dt.items.add(f);
    editor.dispatchEvent(new ClipboardEvent('paste', {
      clipboardData: dt,
      bubbles: true,
      cancelable: true,
    }));
    await sleep(800);
  }
  status(`${images.length}장 이미지 첨부 시도 (paste)`, 'ok');
  return true;
}

async function insertPrompt(prompt) {
  const editor = await waitFor(SELECTORS.editor, 5000);
  if (!editor) { status('Editor를 찾지 못함', 'err'); return false; }
  editor.focus();
  await sleep(100);

  // Quill (Gemini's editor) ignores newlines inside execCommand('insertText'),
  // dropping everything after the first \n. We fix this with two strategies:
  //   A) synthetic paste event — Quill's clipboard module handles multi-line
  //   B) per-line insertText + insertParagraph — works on virtually any contenteditable

  // Always start with a clean slate
  document.execCommand('selectAll', false, null);
  document.execCommand('delete', false, null);
  await sleep(50);

  // ── Strategy A: synthetic paste ──
  let inserted = false;
  try {
    const dt = new DataTransfer();
    dt.setData('text/plain', prompt);
    const pasteEvent = new ClipboardEvent('paste', {
      clipboardData: dt,
      bubbles: true,
      cancelable: true,
    });
    editor.dispatchEvent(pasteEvent);
    await sleep(250);
    // Heuristic: paste worked if at least half of the prompt's characters made it in
    const actualLen = (editor.textContent || '').length;
    if (actualLen >= Math.max(20, Math.floor(prompt.length * 0.5))) {
      inserted = true;
      status(`프롬프트 paste 입력 완료 (${actualLen} chars)`, 'ok');
    }
  } catch (e) {
    // fall through to Strategy B
  }

  // ── Strategy B: per-line execCommand fallback ──
  if (!inserted) {
    editor.focus();
    document.execCommand('selectAll', false, null);
    document.execCommand('delete', false, null);
    await sleep(50);

    const lines = prompt.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].length > 0) {
        document.execCommand('insertText', false, lines[i]);
      }
      if (i < lines.length - 1) {
        // This is the key — Quill needs an explicit paragraph break between lines
        document.execCommand('insertParagraph', false, null);
      }
    }
    const actualLen = (editor.textContent || '').length;
    status(`프롬프트 라인별 입력 완료 (${actualLen} chars)`, 'ok');
  }

  // Notify Quill (and any other listeners) of the change so the Send button enables
  editor.dispatchEvent(new InputEvent('input', {
    bubbles: true,
    inputType: 'insertText',
    data: prompt,
  }));

  return true;
}

async function clickSend() {
  // Wait a bit for send button to enable after prompt+image attachment
  await sleep(1500);
  const sendBtn = await waitFor(SELECTORS.sendButton, 5000);
  if (!sendBtn) { status('Send 버튼을 찾지 못함. 수동 전송 필요.', 'err'); return false; }
  if (sendBtn.disabled || sendBtn.getAttribute('aria-disabled') === 'true') {
    status('Send 버튼이 비활성 상태. 1초 대기 후 재시도...', 'info');
    await sleep(1500);
  }
  sendBtn.click();
  status('Send 클릭 완료', 'ok');
  return true;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type !== 'INJECT_PROMPT_GEMINI') return;

  let responded = false;
  const respond = (payload) => {
    if (responded) return;
    responded = true;
    try { sendResponse(payload); } catch (_) {}
  };

  (async () => {
    try {
      status(`자동화 시작 (URL: ${location.pathname})`, 'info');
      const ok1 = await attachImages(msg.images);
      if (!ok1) return respond({ ok: false, error: '이미지 첨부 실패' });
      const ok2 = await insertPrompt(msg.prompt);
      if (!ok2) return respond({ ok: false, error: '프롬프트 입력 실패' });
      const ok3 = await clickSend();
      respond({ ok: ok3 });
    } catch (err) {
      status(`예외: ${err.message}`, 'err');
      respond({ ok: false, error: err.message });
    }
  })();

  // Safety: 30s hard timeout so the message channel never hangs forever.
  setTimeout(() => {
    if (!responded) {
      status('30초 타임아웃 — 강제 응답', 'err');
      respond({ ok: false, error: 'Gemini 자동화 타임아웃 (30s)' });
    }
  }, 30000);

  return true;
});

console.log('[Photobooth] Gemini content script ready');
}  // end idempotency guard
