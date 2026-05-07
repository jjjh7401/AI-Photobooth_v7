const $ = (id) => document.getElementById(id);

async function load() {
  const { apiKey = '' } = await chrome.storage.local.get('apiKey');
  $('apiKey').value = apiKey;
}

function showStatus(msg, kind) {
  const el = $('status');
  el.textContent = msg;
  el.className = 'status ' + kind;
  setTimeout(() => { el.className = 'status'; }, 3000);
}

$('save').addEventListener('click', async () => {
  const apiKey = $('apiKey').value.trim();
  if (!apiKey) {
    showStatus('API key cannot be empty.', 'error');
    return;
  }
  await chrome.storage.local.set({ apiKey });
  showStatus('Saved. You can close this tab.', 'success');
});

$('show').addEventListener('click', () => {
  const inp = $('apiKey');
  inp.type = inp.type === 'password' ? 'text' : 'password';
});

load();
