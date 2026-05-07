// Content script for chatgpt.com (and chat.openai.com)
// Strategy mirrors content-gemini.js:
//   1. Find the ProseMirror prompt editor (#prompt-textarea or contenteditable)
//   2. Attach images via the hidden file input (DataTransfer)
//   3. Insert prompt text via paste then per-line execCommand fallback
//   4. Click the Send/Submit button
//
// Idempotency guard so executeScript-driven re-injection doesn't double-register listeners.
if (window.__photoboothChatGptLoaded) {
  console.log('[Photobooth] ChatGPT content script already loaded — skipping');
} else {
  window.__photoboothChatGptLoaded = true;

const SELECTORS = {
  // ChatGPT's prompt editor — ProseMirror contenteditable.
  // The most stable identifier is id="prompt-textarea".
  editor: [
    '#prompt-textarea',
    'div#prompt-textarea',
    '[data-id="prompt-textarea"]',
    'div.ProseMirror[contenteditable="true"]',
    '[contenteditable="true"][role="textbox"]',
    'textarea',
    '[contenteditable="true"]',
  ],
  // Hidden file input for image attachments. ChatGPT may have multiple file inputs;
  // we want the one that accepts images.
  fileInput: [
    'input[type="file"][accept*="image" i]',
    'input[type="file"][multiple]',
    'input[type="file"]',
  ],
  // Attach / "+" button that mounts the file input if it's not already present.
  addButton: [
    'button[aria-label*="attach" i]',
    'button[aria-label*="add files" i]',
    'button[aria-label*="upload" i]',
    'button[aria-label*="첨부" i]',
    'button[data-testid*="attach" i]',
  ],
  // Send button. ChatGPT historically uses these data-testid values.
  sendButton: [
    'button[data-testid="send-button"]',
    'button[data-testid="composer-send-button"]',
    'button[data-testid*="send" i]',
    'button[aria-label="Send prompt"]',
    'button[aria-label*="Send" i]',
    'button[aria-label*="보내" i]',
    'form button[type="submit"]',
    'main button[type="submit"]',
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
  console.log(`[Photobooth/ChatGPT] ${text}`);
  try {
    chrome.runtime.sendMessage({ type: 'AUTOMATION_STATUS', text: `[ChatGPT] ${text}`, kind });
  } catch (e) {}
}

async function dataUrlToFile(dataUrl, name) {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], name, { type: blob.type || 'image/png' });
}

async function attachImages(images) {
  if (!images || !images.length) return true;

  // Try clicking the attach "+" button first to mount the file input
  const addBtn = $1(SELECTORS.addButton);
  if (addBtn) {
    addBtn.click();
    await sleep(500);
    // Some menus have an "Upload from computer" sub-option — click it if present
    const uploadEntry = Array.from(document.querySelectorAll('button, [role="menuitem"]'))
      .find(el => /upload|files|image|computer|컴퓨터|업로드/i.test(el.textContent || el.getAttribute('aria-label') || ''));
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
    await sleep(2500);  // upload progress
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

  // ChatGPT uses ProseMirror. Strategies (priority order):
  //   A. synthetic paste — ProseMirror's plugin handles paste events well
  //   B. per-line execCommand (insertText + insertParagraph) as fallback
  //
  // Direct DOM mutation does NOT work — ProseMirror reconciles state from its own model.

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
    const actualLen = (editor.textContent || '').length;
    if (actualLen >= Math.max(20, Math.floor(prompt.length * 0.5))) {
      inserted = true;
      status(`프롬프트 paste 입력 완료 (${actualLen} chars)`, 'ok');
    }
  } catch (e) {
    // fall through
  }

  // ── Strategy B: per-line execCommand ──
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
        document.execCommand('insertParagraph', false, null);
      }
    }
    const actualLen = (editor.textContent || '').length;
    status(`프롬프트 라인별 입력 완료 (${actualLen} chars)`, 'ok');
  }

  // Notify ProseMirror / React that input changed
  editor.dispatchEvent(new InputEvent('input', {
    bubbles: true,
    inputType: 'insertText',
    data: prompt,
  }));

  return true;
}

async function clickSend() {
  // Wait for send button to enable after prompt+image attachment
  await sleep(1500);
  const sendBtn = await waitFor(SELECTORS.sendButton, 5000);
  if (!sendBtn) { status('Send 버튼을 찾지 못함. 수동 전송 필요.', 'err'); return false; }
  if (sendBtn.disabled || sendBtn.getAttribute('aria-disabled') === 'true') {
    status('Send 버튼이 비활성 상태. 1.5초 대기 후 재시도...', 'info');
    await sleep(1500);
  }
  if (sendBtn.disabled || sendBtn.getAttribute('aria-disabled') === 'true') {
    status('Send 버튼이 여전히 비활성 상태. 직접 클릭 필요할 수 있음.', 'err');
    return false;
  }
  sendBtn.click();
  status('Send 클릭 완료', 'ok');
  return true;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type !== 'INJECT_PROMPT_CHATGPT') return;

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

  // Safety: 30s hard timeout so the message channel never hangs.
  setTimeout(() => {
    if (!responded) {
      status('30초 타임아웃 — 강제 응답', 'err');
      respond({ ok: false, error: 'ChatGPT 자동화 타임아웃 (30s)' });
    }
  }, 30000);

  return true;
});

console.log('[Photobooth] ChatGPT content script ready');
}  // end idempotency guard
