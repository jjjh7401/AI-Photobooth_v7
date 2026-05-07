// Service worker — message router between side panel and content scripts.

// Make extension icon click open the side panel
chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
  }
});

const TARGETS = {
  gemini: {
    queryUrl: 'https://gemini.google.com/*',
    pathTest: () => true,                              // any path
    isProject: () => false,
    defaultUrl: 'https://gemini.google.com/app',
  },
  flow: {
    // Wide query — narrowed in JS so we catch locale-prefixed URLs too
    // (e.g. /fx/ko/tools/flow/project/...).
    queryUrl: 'https://labs.google/*',
    pathTest: (url) => /\/tools\/flow(\/|$)/.test(url) || /\/flow(\/|$)/.test(url),
    isProject: (url) => /\/tools\/flow\/project\//.test(url) || /\/flow\/project\//.test(url),
    defaultUrl: 'https://labs.google/fx/tools/flow',
  },
  chatgpt: {
    // ChatGPT moved from chat.openai.com to chatgpt.com — match both.
    queryUrl: 'https://chatgpt.com/*',
    pathTest: () => true,
    isProject: () => false,
    defaultUrl: 'https://chatgpt.com/',
  },
};

async function ensureTab(target) {
  const cfg = TARGETS[target];
  const allTabs = await chrome.tabs.query({ url: cfg.queryUrl });
  const candidates = allTabs.filter(t => cfg.pathTest(t.url || ''));

  // Reuse an existing PROJECT tab first (so the user keeps generating in the same
  // project), then fall back to any matching tab (e.g. dashboard).
  let tab = candidates.find(t => cfg.isProject(t.url || '')) || candidates[0];

  if (!tab) {
    tab = await chrome.tabs.create({ url: cfg.defaultUrl, active: true });
  } else {
    await chrome.tabs.update(tab.id, { active: true });
    try { await chrome.windows.update(tab.windowId, { focused: true }); } catch (_) {}
  }
  return tab;
}

function waitForTabComplete(tabId, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = async () => {
      try {
        const tab = await chrome.tabs.get(tabId);
        if (tab.status === 'complete') return resolve();
      } catch (e) {
        return reject(e);
      }
      if (Date.now() - start > timeoutMs) return reject(new Error('Tab load timeout'));
      setTimeout(check, 300);
    };
    check();
  });
}

// Inject the appropriate content script if it's not already present.
// This is required when the target tab was opened BEFORE the extension was loaded
// (manifest content_scripts only inject at navigation time, not retroactively).
async function ensureContentScript(tabId, file) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: [file],
    });
  } catch (err) {
    // Most common reason: page is a chrome:// or extension page where injection is blocked.
    console.warn('[Photobooth] executeScript failed:', err?.message || err);
  }
}

function sendMessageToTab(tabId, message) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, message, (res) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
      } else {
        resolve(res || { ok: true });
      }
    });
  });
}

async function injectViaContentScript(target, prompt, images) {
  const tab = await ensureTab(target);
  await waitForTabComplete(tab.id);

  // Allow SPA to settle
  await new Promise(r => setTimeout(r, 1500));

  // STEP 1: ensure content script is present in the tab (handles "tab was opened
  // before extension install" case that produces "Receiving end does not exist").
  const fileMap = {
    gemini: 'content-gemini.js',
    flow: 'content-flow.js',
    chatgpt: 'content-chatgpt.js',
  };
  const msgTypeMap = {
    gemini: 'INJECT_PROMPT_GEMINI',
    flow: 'INJECT_PROMPT_FLOW',
    chatgpt: 'INJECT_PROMPT_CHATGPT',
  };
  const file = fileMap[target];
  const msgType = msgTypeMap[target];
  await ensureContentScript(tab.id, file);

  // STEP 2: send the actual injection message.
  let res = await sendMessageToTab(tab.id, {
    type: msgType,
    prompt,
    images,
  });

  // STEP 3: if it still failed (e.g. page hadn't finished its SPA route), retry once after a delay.
  if (!res.ok && /Receiving end does not exist/i.test(res.error || '')) {
    await new Promise(r => setTimeout(r, 1500));
    await ensureContentScript(tab.id, file);
    res = await sendMessageToTab(tab.id, {
      type: msgType,
      prompt,
      images,
    });
  }

  return res;
}

// Run a function in the page's MAIN world (the page's own JS context, not the
// extension's isolated world). This is the only way to access the Lexical editor
// instance attached to React fiber — synthetic events from the isolated world
// have isTrusted=false which Lexical refuses.
async function runInMainWorld(tabId, func, args) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func,
      args,
    });
    return results?.[0]?.result;
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

// Run inside the page's MAIN world. Flow uses **Slate.js** (NOT Lexical — that was a
// wrong assumption). The editor element has `data-slate-editor` attribute, and the
// Slate editor instance is exposed via React Context. We can call `editor.insertText`
// and `editor.insertBreak` directly to update Slate's internal state — this is what
// Flow's submit handler reads from. Verified live: this approach makes Flow's "X"
// (clear) button appear and the submit button activate.
function slateDirectInjection(promptText) {
  // Step 1: locate the Slate-managed editable.
  let editorEl = document.querySelector('[data-slate-editor]') || document.querySelector('[data-slate-editor="true"]');
  if (!editorEl) {
    const ces = Array.from(document.querySelectorAll('[contenteditable="true"]'));
    const visible = ces.filter(e => e.offsetParent && e.getBoundingClientRect().width > 100);
    visible.sort((a, b) => (b.getBoundingClientRect().width * b.getBoundingClientRect().height) - (a.getBoundingClientRect().width * a.getBoundingClientRect().height));
    editorEl = visible[0] || ces[0];
  }
  if (!editorEl) return { ok: false, error: 'No data-slate-editor / contenteditable found' };

  const isSlate = editorEl.hasAttribute('data-slate-editor');

  // Step 2: walk React fiber to find the Slate editor instance.
  // It's typically exposed via React Context (memoizedValue) at depth ~6.
  const fiberKey = Object.keys(editorEl).find(k =>
    k.startsWith('__reactFiber') || k.startsWith('__reactInternalInstance')
  );

  function looksLikeSlateEditor(o) {
    return o && typeof o === 'object'
      && typeof o.insertText === 'function'
      && typeof o.apply === 'function'
      && Array.isArray(o.children);
  }

  function probe(o, depth = 0) {
    if (!o || typeof o !== 'object' || depth > 3) return null;
    if (looksLikeSlateEditor(o)) return o;
    if (looksLikeSlateEditor(o.editor)) return o.editor;
    if (looksLikeSlateEditor(o.current)) return o.current;
    if (Array.isArray(o)) {
      for (const item of o) { const r = probe(item, depth + 1); if (r) return r; }
    }
    return null;
  }

  let editor = null;
  if (fiberKey) {
    let fiber = editorEl[fiberKey];
    let walks = 0;
    while (fiber && walks++ < 60 && !editor) {
      editor = probe(fiber.stateNode); if (editor) break;
      editor = probe(fiber.memoizedProps); if (editor) break;
      let hook = fiber.memoizedState; let hooks = 0;
      while (hook && hooks++ < 40 && !editor) {
        editor = probe(hook.memoizedState); if (editor) break;
        hook = hook.next;
      }
      if (editor) break;
      if (fiber.dependencies?.firstContext) {
        let ctx = fiber.dependencies.firstContext; let cn = 0;
        while (ctx && cn++ < 12 && !editor) {
          editor = probe(ctx.memoizedValue); if (editor) break;
          ctx = ctx.next;
        }
      }
      if (editor) break;
      fiber = fiber.return;
    }
  }

  if (!editor) {
    return {
      ok: false,
      error: 'Slate editor instance not found via fiber traversal',
      isSlate, fiberFound: !!fiberKey, editorFound: false,
    };
  }

  // Step 3: clear existing content and insert prompt as multi-paragraph text.
  try {
    // Robust clear: select from start of doc to end, then delete.
    const lastIdx = editor.children.length - 1;
    const lastNode = editor.children[lastIdx];
    const lastChildIdx = (lastNode?.children?.length || 1) - 1;
    const lastTextLen = lastNode?.children?.[lastChildIdx]?.text?.length || 0;
    editor.selection = {
      anchor: { path: [0, 0], offset: 0 },
      focus:  { path: [lastIdx, lastChildIdx], offset: lastTextLen },
    };
    if (typeof editor.delete === 'function') editor.delete();

    // Insert the prompt line by line — insertText for content, insertBreak between paragraphs.
    const lines = String(promptText).split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].length > 0) editor.insertText(lines[i]);
      if (i < lines.length - 1 && typeof editor.insertBreak === 'function') {
        editor.insertBreak();
      }
    }

    // Notify React/Slate-React subscribers so the DOM re-renders and Flow's submit
    // handler sees the populated state.
    if (typeof editor.onChange === 'function') editor.onChange();

    // Verify by reading editor.children
    let verifiedText = '';
    try {
      verifiedText = (editor.children || [])
        .map(p => (p.children || []).map(t => t.text || '').join(''))
        .join('\n');
    } catch (_) {}
    return {
      ok: verifiedText.length >= Math.max(20, Math.floor(String(promptText).length * 0.5)),
      method: 'slate.insertText+insertBreak',
      slateChildren: editor.children.length,
      verifiedLen: verifiedText.length,
      isSlate, fiberFound: !!fiberKey, editorFound: true,
    };
  } catch (err) {
    return {
      ok: false,
      error: 'Slate insertText/insertBreak failed: ' + err.message,
      isSlate, fiberFound: !!fiberKey, editorFound: true,
    };
  }
}

// MAIN-world: locate Flow's Generate button (rightmost icon-only "arrow_forward" button
// near the editor) and invoke its React onClick handler directly. Bypasses React's
// synthetic event delegation which doesn't fire reliably from extension-dispatched events.
function invokeFlowGenerateClick() {
  // Find the Generate button — match strategy: arrow_forward icon, ~32x32, in viewport,
  // near editor's right edge.
  const editor = document.querySelector('[data-slate-editor]');
  if (!editor) return { ok: false, error: 'no editor element' };
  const er = editor.getBoundingClientRect();
  const visibleBottom = Math.min(er.bottom, window.innerHeight);

  const all = Array.from(document.querySelectorAll('button, [role="button"]'));
  let bestBtn = null;
  let bestScore = Infinity;
  for (const b of all) {
    if (b.disabled || b.getAttribute('aria-disabled') === 'true') continue;
    const text = (b.textContent || '').replace(/\s+/g, ' ').trim();
    const r = b.getBoundingClientRect();
    if (r.width < 16 || r.height < 16) continue;
    if (r.top < 0 || r.top > window.innerHeight) continue;
    if (!/^arrow_forward/i.test(text)) continue;
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const dist = Math.hypot(cx - er.right, cy - visibleBottom);
    if (dist < bestScore) { bestScore = dist; bestBtn = b; }
  }
  if (!bestBtn) return { ok: false, error: 'send button not found in MAIN world' };

  // Locate React props key (e.g. "__reactProps$abc123")
  const propsKey = Object.keys(bestBtn).find(k => k.startsWith('__reactProps'));
  if (!propsKey) return { ok: false, error: 'no React props key on button' };

  const onClick = bestBtn[propsKey].onClick;
  if (typeof onClick !== 'function') {
    return { ok: false, error: 'button has no onClick handler' };
  }

  // Build a synthetic-event-like object — most React handlers only need
  // target/currentTarget/preventDefault/stopPropagation/nativeEvent.
  const fakeEvent = {
    target: bestBtn,
    currentTarget: bestBtn,
    nativeEvent: new MouseEvent('click', { bubbles: true, cancelable: true }),
    preventDefault: () => {},
    stopPropagation: () => {},
    persist: () => {},
    type: 'click',
    button: 0,
  };

  try {
    onClick(fakeEvent);
    return {
      ok: true,
      method: 'reactProps.onClick',
      btnText: (bestBtn.textContent || '').trim().slice(0, 30),
      dist: Math.round(bestScore),
    };
  } catch (err) {
    return { ok: false, error: 'onClick threw: ' + err.message };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      if (msg.type === 'INJECT_TO_GEMINI') {
        const r = await injectViaContentScript('gemini', msg.prompt, msg.images);
        sendResponse(r);
      } else if (msg.type === 'INJECT_TO_FLOW') {
        const r = await injectViaContentScript('flow', msg.prompt, msg.images);
        sendResponse(r);
      } else if (msg.type === 'INJECT_TO_CHATGPT') {
        const r = await injectViaContentScript('chatgpt', msg.prompt, msg.images);
        sendResponse(r);
      } else if (msg.type === 'SLATE_DIRECT_INJECT' || msg.type === 'LEXICAL_DIRECT_INJECT') {
        // Called by content-flow.js for direct Slate.js injection
        // (LEXICAL_DIRECT_INJECT kept for backward compatibility)
        const tabId = sender.tab?.id;
        if (!tabId) { sendResponse({ ok: false, error: 'No tab id' }); return; }
        const r = await runInMainWorld(tabId, slateDirectInjection, [msg.prompt]);
        sendResponse(r || { ok: false, error: 'MAIN world script returned nothing' });
      } else if (msg.type === 'FLOW_INVOKE_REACT_HANDLER') {
        // Find Flow's Generate button and invoke its React onClick directly.
        // Verified live: this is the only reliable way to trigger image generation.
        const tabId = sender.tab?.id;
        if (!tabId) { sendResponse({ ok: false, error: 'No tab id' }); return; }
        const r = await runInMainWorld(tabId, invokeFlowGenerateClick, []);
        sendResponse(r || { ok: false, error: 'MAIN world script returned nothing' });
      }
      // NOTE: We intentionally do NOT forward AUTOMATION_STATUS here.
      // chrome.runtime.sendMessage from a content script already broadcasts to all
      // extension pages (including the side panel) — forwarding it again caused
      // every status line to appear twice in the side panel log.
    } catch (err) {
      sendResponse({ ok: false, error: err.message });
    }
  })();
  return true;  // async response
});
