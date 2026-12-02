// J.A.R.V.S Frontend: spricht mit dem Backend über denselben Origin.

const API_KEY_STORAGE = 'jarvis_api_key';

function apiHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  try {
    const key = localStorage.getItem(API_KEY_STORAGE);
    if (key) headers['X-API-Key'] = key;
  } catch {}
  return headers;
}

function addMessage(role, text) {
  const div = document.createElement('div');
  div.className = 'msg ' + role;
  div.textContent = text;
  const chat = document.getElementById('chat');
  chat.appendChild(div);
  chat.scrollTop = chat.scrollHeight;
}

async function checkStatus() {
  const el = document.getElementById('status');
  try {
    const r = await fetch('/api/status', { signal: AbortSignal.timeout(4000) });
    if (!r.ok) throw new Error();
    el.textContent = 'ONLINE';
    el.className = 'status online';
  } catch {
    el.textContent = 'OFFLINE';
    el.className = 'status offline';
  }
}

async function sendCommand(text) {
  addMessage('user', text);
  try {
    const r = await fetch('/command', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(30000),
    });
    const data = await r.json();
    addMessage('jarvis', r.ok ? data.response : (data.detail || 'Fehler'));
  } catch {
    addMessage('jarvis', 'Verbindung zum Backend fehlgeschlagen.');
  }
}

document.getElementById('commandForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('commandInput');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  sendCommand(text);
});

checkStatus();
setInterval(checkStatus, 30000);
