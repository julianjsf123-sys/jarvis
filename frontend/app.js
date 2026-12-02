// ════════════════════════════════════════════════════════════
//  J.A.R.V.I.S. Frontend v6.0
// ════════════════════════════════════════════════════════════

const DEFAULT_AGENT = localStorage.getItem('jarvis_url') || 'http://localhost:8081';
let AGENT_URL = DEFAULT_AGENT;

// State
let isListening   = false;
let isSpeaking    = false;
let isInterrupted = false;
let recognition   = null;
let synthesis     = window.speechSynthesis;
let currentUtterance = null;
let micStream     = null;
let analyser      = null;
let audioCtx      = null;
let visAnimFrame  = null;
let activeTimers  = [];

// ── Init ─────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  updateClock();
  setInterval(updateClock, 1000);
  checkAgent();
  setInterval(checkAgent, 30000);
  loadWeather();
  setInterval(loadWeather, 300000);
  loadSystemInfo();
  setInterval(loadSystemInfo, 15000);
  loadMemory();
  loadSkills();
  loadTwitchList();
  tickTimers();
  setInterval(tickTimers, 1000);
  setupSpeechRecognition();
  // Mic sofort starten — immer an, reagiert nur auf Wake-Word
  setTimeout(() => {
    startAlwaysOnListening();
  }, 1000);
});

// ── Clock ─────────────────────────────────────────────────────
function updateClock() {
  const now = new Date();
  document.getElementById('footerTime').textContent =
    now.toLocaleTimeString('de-DE', {hour12: false});
}

// ── Agent Check ───────────────────────────────────────────────
async function checkAgent() {
  try {
    const r = await fetch(AGENT_URL + '/', {signal: AbortSignal.timeout(4000)});
    const dot = document.getElementById('statusDot');
    const txt = document.getElementById('statusText');
    const fa  = document.getElementById('footerAgent');
    if (r.ok) {
      dot.className = 'status-dot';
      txt.textContent = 'SYSTEM ONLINE';
      fa.textContent = 'AGENT: ' + AGENT_URL.replace('https://','').replace('http://','').split('/')[0];
    } else { throw new Error(); }
  } catch {
    const dot = document.getElementById('statusDot');
    dot.className = 'status-dot offline';
    document.getElementById('statusText').textContent = 'AGENT OFFLINE';
    document.getElementById('footerAgent').textContent = 'AGENT: OFFLINE';
  }
}

// ── Send Command ──────────────────────────────────────────────
async function sendCommand(text) {
  if (!text.trim()) return;
  addMessage('user', text);
  setStatus('VERARBEITUNG...', 'loading');

  try {
    const r = await fetch(AGENT_URL + '/command', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({text}),
      signal: AbortSignal.timeout(30000) // 30s für komplexe Multitasks
    });
    const data = await r.json();
    const response = data.response || 'Keine Antwort erhalten.';

    // Multitask: Haupt-Antwort + Sub-Task Details anzeigen
    if (data.action === 'multitask' && data.tasks) {
      addMessage('jarvis', response);
      // Einzelne Task-Ergebnisse im Chat anzeigen
      data.tasks.forEach((task, i) => {
        if (task.response && task.response !== response) {
          setTimeout(() => {
            addMessage('system', `↳ ${task.response}`);
          }, (i + 1) * 200);
        }
      });
    } else {
      addMessage('jarvis', response);
    }

    setStatus('BEREIT', 'ready');
    speak(response);
    handleAction(data);
  } catch(e) {
    const fallback = 'Verbindung zum Agenten fehlgeschlagen. Bitte ngrok überprüfen, Sir.';
    addMessage('jarvis', fallback);
    setStatus('FEHLER', 'error');
    speak(fallback);
  }
}

function sendText() {
  const input = document.getElementById('textInput');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  sendCommand(text);
}

// ── Action Handler ────────────────────────────────────────────
function handleAction(data) {
  switch(data.action) {

    case 'multitask':
      // Alle Sub-Tasks nacheinander ausführen (mit kleiner Verzögerung)
      if (data.tasks && data.tasks.length > 0) {
        data.tasks.forEach((task, i) => {
          setTimeout(() => {
            handleAction(task);
            // Sub-Task Nachricht anzeigen
            if (task.response && i > 0) {
              addMessage('system', `// Task ${i+1}: ${task.response}`);
            }
          }, i * 400); // 400ms zwischen Tasks
        });
      }
      break;

    case 'open_url':
      if (data.url) window.open(data.url, '_blank');
      break;

    case 'open_app':
      // App öffnen — Backend macht das, Frontend zeigt Feedback
      break;

    case 'show_iss':
      window.open('https://www.n2yo.com/satellite/?s=25544', '_blank');
      break;

    case 'spotify_play':
      if (data.uri) {
        openSpotifyUri(data.uri);
      } else if (data.query) {
        openSpotifyUri(`spotify:search:${encodeURIComponent(data.query)}`);
      }
      break;

    case 'spotify_search_open':
      if (data.query) {
        openSpotifyUri(`spotify:search:${encodeURIComponent(data.query)}`);
      }
      break;

    case 'spotify_next':
      // Spotify Web API Steuerung via Keyboard Simulation
      spotifyControl('next');
      break;
    case 'spotify_pause':
      spotifyControl('pause');
      break;
    case 'spotify_prev':
      spotifyControl('prev');
      break;
    case 'spotify_resume':
      spotifyControl('play');
      break;

    case 'timer':
      if (data.seconds) addLocalTimer(data.seconds, 'Timer');
      break;

    case 'minimize_chrome':
      window.blur();
      break;

    case 'minimize_all':
    case 'restore_all':
      // Backend erledigt das via PowerShell
      break;

    case 'update_report':
      if (data.report) showUpdateReport(data.report);
      break;

    case 'weather':
      loadWeather();
      break;

    case 'system_info':
      loadSystemInfo();
      break;

    case 'twitch_watch':
      setTimeout(loadTwitchList, 500);
      break;

    case 'memory_save':
      setTimeout(loadMemory, 500);
      break;

    case 'skill_learn':
      setTimeout(loadSkills, 500);
      break;
  }
}

// Spotify App via URI Scheme öffnen — mit Verzögerung damit App nicht einfriert
function openSpotifyUri(uri) {
  // Spotify braucht ~3 Sekunden zum Starten bevor URI-Befehle funktionieren
  // Wir warten und versuchen dann erst
  setTimeout(() => {
    try {
      // Unsichtbarer Link-Klick — zuverlässigste Methode
      const a = document.createElement('a');
      a.href = uri;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => document.body.removeChild(a), 2000);
    } catch(e) {
      // Fallback: window.open
      try { window.open(uri, '_self'); } catch(e2) {}
    }
  }, 3000); // 3 Sekunden warten nach App-Start
}


function spotifyControl(action) {
  try {
    if (action === 'next' && navigator.mediaSession) {
      navigator.mediaSession.callActionHandler?.('nexttrack')?.();
    } else if (action === 'prev' && navigator.mediaSession) {
      navigator.mediaSession.callActionHandler?.('previoustrack')?.();
    } else if (action === 'pause' && navigator.mediaSession) {
      navigator.mediaSession.callActionHandler?.('pause')?.();
    } else if (action === 'play' && navigator.mediaSession) {
      navigator.mediaSession.callActionHandler?.('play')?.();
    }
  } catch(e) {
    log.warn('Spotify control failed:', e);
  }
}


// ── Chat Messages ─────────────────────────────────────────────
function addMessage(role, text) {
  const container = document.getElementById('chatMessages');
  const div = document.createElement('div');
  div.className = `msg ${role}`;
  div.textContent = text;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
}

function setStatus(text, type) {
  const dot = document.getElementById('statusDot');
  const txt = document.getElementById('statusText');
  txt.textContent = text;
  if (type === 'loading') dot.className = 'status-dot listening';
  else if (type === 'error') dot.className = 'status-dot offline';
  else dot.className = 'status-dot';
}

// ── TTS + Interrupt ───────────────────────────────────────────
function speak(text) {
  if (!synthesis) return;
  synthesis.cancel();
  isInterrupted = false;

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'de-DE';
  utterance.rate = 0.88;
  utterance.pitch = 0.75;
  utterance.volume = 1.0;

  const voices = synthesis.getVoices();
  const preferred =
    voices.find(v => v.name.includes('Stefan')) ||
    voices.find(v => v.name.includes('Markus')) ||
    voices.find(v => v.lang === 'de-DE' && v.name.includes('Google')) ||
    voices.find(v => v.lang === 'de-DE' && v.name.includes('Microsoft')) ||
    voices.find(v => v.lang === 'de-DE') ||
    voices.find(v => v.lang.startsWith('de'));
  if (preferred) utterance.voice = preferred;

  utterance.onstart = () => {
    isSpeaking = true;
    currentUtterance = utterance;
    setMicIndicator('speaking');
    // ── Mic PAUSIEREN während JARVIS spricht ──
    if (alwaysOnRecognition && alwaysOnActive) {
      try { alwaysOnRecognition.stop(); } catch(e) {}
    }
  };

  utterance.onend = () => {
    isSpeaking = false;
    currentUtterance = null;
    // ── Kurze Pause dann Mic wieder starten ──
    setTimeout(() => {
      if (alwaysOnActive) {
        try { alwaysOnRecognition.start(); } catch(e) {}
      }
      if (conversationMode) {
        setMicIndicator('active');
        setConversationKeepAlive();
      } else {
        setMicIndicator('standby');
      }
    }, 600); // 600ms Pause nach Sprechen — verhindert Echo
  };

  utterance.onerror = () => {
    isSpeaking = false;
    if (alwaysOnActive) {
      setTimeout(() => { try { alwaysOnRecognition.start(); } catch(e) {} }, 300);
    }
  };

  currentUtterance = utterance;
  synthesis.speak(utterance);
}

function interruptSpeech() {
  if (isSpeaking && synthesis) {
    synthesis.cancel();
    isSpeaking = false;
    isInterrupted = true;
    currentUtterance = null;

    // Visual feedback
    const reactor = document.getElementById('arcReactor');
    reactor.className = 'arc-reactor interrupted';
    document.getElementById('arcLabel').textContent = '⚡ UNTERBROCHEN';

    setTimeout(() => {
      reactor.className = 'arc-reactor listening';
      document.getElementById('arcLabel').textContent = 'HÖRT ZU...';
      document.getElementById('arcLabel').className = 'arc-label listening';
      isInterrupted = false;
    }, 800);

    addMessage('system', '// JARVIS UNTERBROCHEN — WARTET AUF BEFEHL');
    showNotif('JARVIS unterbrochen — höre zu, Sir.', 'warn');
  }
}

// ── Always-On Mic (Wake-Word Modus) ──────────────────────────
let alwaysOnRecognition = null;
let alwaysOnActive = false;
let jarvisActivated = false; // true = JARVIS hört auf Befehle

function startAlwaysOnListening() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    addMessage('system', '// SPRACHERKENNUNG NICHT VERFÜGBAR — BITTE CHROME VERWENDEN');
    return;
  }

  alwaysOnRecognition = new SpeechRec();
  alwaysOnRecognition.lang = 'de-DE';
  alwaysOnRecognition.continuous = false; // false = stabiler in Chrome
  alwaysOnRecognition.interimResults = false;
  alwaysOnRecognition.maxAlternatives = 1;

  alwaysOnRecognition.onresult = (event) => {
    for (let i = event.resultIndex; i < event.results.length; i++) {
      if (event.results[i].isFinal) {
        const transcript = event.results[i][0].transcript.trim();
        handleAlwaysOnInput(transcript);
      }
    }
  };

  alwaysOnRecognition.onerror = (e) => {
    // no-speech ist normal, einfach ignorieren
    if (e.error === 'not-allowed') {
      addMessage('system', '// MIKROFON-ZUGRIFF VERWEIGERT — BITTE IN CHROME ERLAUBEN');
      alwaysOnActive = false;
      return;
    }
  };

  alwaysOnRecognition.onend = () => {
    // Immer neu starten solange aktiv
    if (alwaysOnActive) {
      try { alwaysOnRecognition.start(); } catch(e) {}
    }
  };

  alwaysOnActive = true;
  try {
    alwaysOnRecognition.start();
    addMessage('system', '// MIC DAUERHAFT AKTIV — SAG "HEY JARVIS" UM MICH ZU AKTIVIEREN');
    document.getElementById('arcLabel').textContent = 'WARTET AUF WAKE-WORD...';
    setMicIndicator('standby');
  } catch(e) {
    addMessage('system', '// MIC START FEHLGESCHLAGEN: ' + e.message);
  }
}

let conversationMode = false; // true = Mic bleibt nach Hey JARVIS aktiv
let conversationTimeout = null;

function handleAlwaysOnInput(text) {
  const lower = text.toLowerCase().trim();

  const wakeWords = ['hey jarvis', 'hallo jarvis', 'hi jarvis', 'ok jarvis'];
  const stopWords = ['jarvis aus', 'sei still', 'ruhe jarvis', 'stop jarvis', 'beenden'];
  const isWake = wakeWords.some(w => lower.includes(w));
  const isStop = stopWords.some(w => lower.includes(w));

  // ── INTERRUPT: JARVIS spricht → Wake-Word = sofort still ──
  if (isSpeaking && (isWake || isStop)) {
    interruptSpeech();
    if (isStop) {
      conversationMode = false;
      jarvisActivated = false;
      clearTimeout(conversationTimeout);
      setMicIndicator('standby');
      addMessage('system', '// KONVERSATION BEENDET — SAG "HEY JARVIS" ZUM STARTEN');
    } else {
      // Nach Interrupt weiter im Konversationsmodus
      jarvisActivated = true;
      setMicIndicator('active');
    }
    return;
  }

  // ── STOP: Konversation komplett beenden ────────────────────
  if (isStop) {
    conversationMode = false;
    jarvisActivated = false;
    clearTimeout(conversationTimeout);
    setMicIndicator('standby');
    addMessage('system', '// KONVERSATION BEENDET — SAG "HEY JARVIS" ZUM STARTEN');
    speak('Bis bald, Sir.');
    return;
  }

  // ── WAKE-WORD: Konversationsmodus starten ──────────────────
  if (isWake) {
    clearTimeout(conversationTimeout);
    conversationMode = true;
    jarvisActivated = true;
    setMicIndicator('active');

    // Befehl direkt nach Wake-Word?
    let command = lower;
    const patterns = [
      'hey jarvis, ','hallo jarvis, ','hi jarvis, ','ok jarvis, ',
      'hey jarvis,', 'hallo jarvis,', 'hi jarvis,', 'ok jarvis,',
      'hey jarvis ', 'hallo jarvis ', 'hi jarvis ', 'ok jarvis ',
      'hey jarvis',  'hallo jarvis',  'hi jarvis',  'ok jarvis',
    ];
    for (const p of patterns) {
      if (command.includes(p)) { command = command.replace(p, '').trim(); break; }
    }

    if (command.length > 1) {
      sendCommand(command).then(() => {
        // Nach Antwort im Konversationsmodus bleiben
        if (conversationMode) {
          setConversationKeepAlive();
        }
      });
    } else {
      speak('Ja, Sir?');
      setConversationKeepAlive();
    }
    return;
  }

  // ── KONVERSATIONSMODUS: Jede Eingabe als Befehl ────────────
  if (conversationMode && jarvisActivated && text.length > 1) {
    clearTimeout(conversationTimeout);
    sendCommand(text).then(() => {
      if (conversationMode) setConversationKeepAlive();
    });
    return;
  }
}

function setConversationKeepAlive() {
  // Mic bleibt aktiv — Timeout nach 30s Stille
  clearTimeout(conversationTimeout);
  jarvisActivated = true;
  setMicIndicator('active');
  document.getElementById('arcLabel').textContent = 'KONVERSATION AKTIV — SAG "JARVIS AUS"';

  conversationTimeout = setTimeout(() => {
    if (conversationMode) {
      // Kurz nachfragen ob noch da
      speak('Noch da, Sir?');
      conversationTimeout = setTimeout(() => {
        conversationMode = false;
        jarvisActivated = false;
        setMicIndicator('standby');
        addMessage('system', '// KONVERSATION BEENDET (Timeout) — SAG "HEY JARVIS" ZUM STARTEN');
      }, 10000);
    }
  }, 30000);
}


function setMicIndicator(mode) {
  const reactor = document.getElementById('arcReactor');
  const label   = document.getElementById('arcLabel');
  const micBtn  = document.getElementById('micBtn');
  const dot     = document.getElementById('statusDot');

  if (mode === 'active') {
    reactor.className = 'arc-reactor listening';
    label.textContent = 'HÖRT ZU — BEREIT FÜR BEFEHL';
    label.className   = 'arc-label listening';
    micBtn.className  = 'btn btn-mic active';
    dot.className     = 'status-dot listening';
  } else if (mode === 'speaking') {
    reactor.className = 'arc-reactor speaking';
    label.textContent = 'JARVIS SPRICHT...';
    label.className   = 'arc-label speaking';
  } else {
    // standby
    reactor.className = 'arc-reactor';
    label.textContent = 'SAG "HEY JARVIS"...';
    label.className   = 'arc-label';
    micBtn.className  = 'btn btn-mic';
    dot.className     = 'status-dot';
  }
}


function setupSpeechRecognition() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    addMessage('system', '// SPRACHERKENNUNG NICHT UNTERSTÜTZT — NUR TEXT-EINGABE VERFÜGBAR');
    return;
  }

  recognition = new SpeechRec();
  recognition.lang = 'de-DE';
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.onresult = (event) => {
    for (let i = event.resultIndex; i < event.results.length; i++) {
      if (event.results[i].isFinal) {
        const transcript = event.results[i][0].transcript.trim();
        handleVoiceInput(transcript);
      }
    }
  };

  recognition.onerror = (e) => {
    if (e.error !== 'no-speech') {
      console.warn('Speech error:', e.error);
    }
  };

  recognition.onend = () => {
    if (isListening) {
      // Restart automatically
      try { recognition.start(); } catch(e) {}
    }
  };
}

function handleVoiceInput(text) {
  const lower = text.toLowerCase().trim();

  // ── INTERRUPT: JARVIS spricht → nochmal "JARVIS" sagen → sofort still ──
  const wakeWords = ['hey jarvis', 'hallo jarvis', 'hi jarvis', 'ok jarvis', 'jarvis'];
  const isWakeWord = wakeWords.some(w => lower.includes(w));

  if (isSpeaking && isWakeWord) {
    interruptSpeech();
    return;
  }

  // ── STOP: "JARVIS aus" / "Sei still" / "Ruhe JARVIS" ──────────────────
  const stopWords = ['jarvis aus', 'sei still', 'ruhe jarvis', 'stop jarvis', 'hör auf jarvis'];
  if (stopWords.some(w => lower.includes(w))) {
    if (isSpeaking) interruptSpeech();
    stopListening();
    addMessage('system', '// SPRACHERKENNUNG DEAKTIVIERT — SAG "HEY JARVIS" ZUM REAKTIVIEREN');
    speak('Bis bald, Sir.');
    return;
  }

  // ── WAKE-WORD MODUS: Befehl nach "Hey JARVIS ..." ──────────────────────
  if (isWakeWord) {
    // Befehl aus dem Text extrahieren (alles nach dem Wake-Word)
    let command = lower;
    const wakePatterns = [
      'hey jarvis, ', 'hallo jarvis, ', 'hi jarvis, ', 'ok jarvis, ',
      'hey jarvis,',  'hallo jarvis,',  'hi jarvis,',  'ok jarvis,',
      'hey jarvis ',  'hallo jarvis ',  'hi jarvis ',  'ok jarvis ',
      'hey jarvis',   'hallo jarvis',   'hi jarvis',   'ok jarvis',   'jarvis'
    ];
    for (const p of wakePatterns) {
      if (command.startsWith(p)) {
        command = command.slice(p.length).trim();
        break;
      }
      command = command.replace(p, '').trim();
    }

    if (command.length > 1) {
      // Direkt Befehl ausführen
      sendCommand(command);
    } else {
      // Nur Wake-Word → kurze Bestätigung, dann auf Befehl warten
      addMessage('system', '// BEREIT — WARTE AUF BEFEHL...');
      speak('Ja, Sir?');
    }
    return;
  }

  // ── NORMALER BEFEHL wenn Mic manuell aktiv ─────────────────────────────
  if (isListening && text.length > 1) {
    sendCommand(text);
  }
}

function toggleListening() {
  if (isListening) {
    stopListening();
  } else {
    startListening();
  }
}

function startListening() {
  if (!recognition) {
    showNotif('Spracherkennung nicht verfügbar', 'error');
    return;
  }
  isListening = true;
  try { recognition.start(); } catch(e) {}
  startMicVisualizer();

  document.getElementById('arcReactor').className = 'arc-reactor listening';
  document.getElementById('arcLabel').textContent = 'HÖRT ZU...';
  document.getElementById('arcLabel').className = 'arc-label listening';
  document.getElementById('micBtn').className = 'btn btn-mic active';
  showNotif('Spracherkennung aktiviert', 'info');
}

function stopListening() {
  isListening = false;
  try { recognition.stop(); } catch(e) {}
  stopMicVisualizer();

  document.getElementById('arcReactor').className = 'arc-reactor';
  document.getElementById('arcLabel').textContent = 'STANDBY';
  document.getElementById('arcLabel').className = 'arc-label';
  document.getElementById('micBtn').className = 'btn btn-mic';
  showNotif('Spracherkennung deaktiviert', 'warn');
}

// ── Mic Visualizer ─────────────────────────────────────────────
async function startMicVisualizer() {
  try {
    micStream = await navigator.mediaDevices.getUserMedia({audio: true});
    audioCtx  = new AudioContext();
    analyser  = audioCtx.createAnalyser();
    analyser.fftSize = 64;
    const source = audioCtx.createMediaStreamSource(micStream);
    source.connect(analyser);
    animateVisualizer();
  } catch(e) {
    // No mic access, use fake animation
    animateVisualizerFake();
  }
}

function stopMicVisualizer() {
  if (visAnimFrame) cancelAnimationFrame(visAnimFrame);
  if (micStream) { micStream.getTracks().forEach(t => t.stop()); micStream = null; }
  if (audioCtx) { audioCtx.close(); audioCtx = null; }
  // Reset bars
  document.querySelectorAll('.vis-bar').forEach(b => {
    b.style.height = '4px'; b.classList.remove('active');
  });
}

function animateVisualizer() {
  const bars = document.querySelectorAll('.vis-bar');
  const data = new Uint8Array(analyser.frequencyBinCount);
  function draw() {
    visAnimFrame = requestAnimationFrame(draw);
    analyser.getByteFrequencyData(data);
    bars.forEach((bar, i) => {
      const val = data[i] || 0;
      const h = Math.max(4, (val / 255) * 36);
      bar.style.height = h + 'px';
      bar.classList.toggle('active', val > 20);
    });
  }
  draw();
}

function animateVisualizerFake() {
  const bars = document.querySelectorAll('.vis-bar');
  function draw() {
    visAnimFrame = requestAnimationFrame(draw);
    if (!isListening) return;
    bars.forEach(bar => {
      const h = 4 + Math.random() * 30;
      bar.style.height = h + 'px';
    });
  }
  draw();
}

// ── Weather ───────────────────────────────────────────────────
async function loadWeather() {
  try {
    const r = await fetch(AGENT_URL + '/weather', {signal: AbortSignal.timeout(5000)});
    const data = await r.json();
    const raw = data.weather || '';
    // Parse: "Pforzheim: 22°C, klar, Wind 8 km/h, Niederschlag 5%"
    const tempM = raw.match(/(\d+\.?\d*)°C/);
    const condM = raw.match(/°C,\s*([^,]+),/);
    const windM = raw.match(/Wind\s*([\d.]+\s*km\/h)/);
    const precipM = raw.match(/Niederschlag\s*(\d+%)/);
    if (tempM) document.getElementById('weatherTemp').textContent = tempM[1] + '°C';
    if (condM) document.getElementById('weatherDesc').textContent = condM[1].trim();
    if (windM) document.getElementById('weatherWind').textContent = 'Wind: ' + windM[1];
    if (precipM) document.getElementById('weatherPrecip').textContent = 'Regen: ' + precipM[1];
  } catch(e) {
    // Fallback: direct Open-Meteo
    try {
      const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=51.2217&longitude=6.7762&current_weather=true&timezone=Europe/Berlin');
      const d = await r.json();
      const cw = d.current_weather;
      document.getElementById('weatherTemp').textContent = cw.temperature + '°C';
      document.getElementById('weatherDesc').textContent = 'Windgeschwindigkeit: ' + cw.windspeed + ' km/h';
    } catch {}
  }
}

// ── System Info ───────────────────────────────────────────────
async function loadSystemInfo() {
  try {
    const r = await fetch(AGENT_URL + '/system', {signal: AbortSignal.timeout(5000)});
    const data = await r.json();
    parseSystemInfo(data.info || '');
  } catch(e) {}
}

function refreshSystem() {
  loadSystemInfo();
  showNotif('System-Info aktualisiert', 'info');
}

function parseSystemInfo(info) {
  // Format: "GPU Temp: 65°C | GPU Auslastung: 30% | CPU Auslastung: 45% | RAM: 60% genutzt"
  const gpuTempM = info.match(/GPU Temp:\s*(\d+)°C/);
  const gpuLoadM = info.match(/GPU Auslastung:\s*(\d+)%/);
  const cpuLoadM = info.match(/CPU Auslastung:\s*(\d+)%/);
  const ramM     = info.match(/RAM:\s*(\d+)%/);
  const vramM    = info.match(/GPU VRAM:\s*([\d]+\s*\/\s*[\d]+\s*MB)/);

  if (cpuLoadM) {
    const v = parseInt(cpuLoadM[1]);
    document.getElementById('cpuVal').textContent = v + '%';
    document.getElementById('cpuBar').style.width = v + '%';
    document.getElementById('cpuBar').className = 'bar-fill' + (v > 80 ? ' hot' : v > 60 ? ' warn' : '');
  }
  if (gpuTempM) {
    const v = parseInt(gpuTempM[1]);
    const loadStr = gpuLoadM ? ` / ${gpuLoadM[1]}%` : '';
    document.getElementById('gpuVal').textContent = v + '°C' + loadStr;
    document.getElementById('gpuBar').style.width = (gpuLoadM ? gpuLoadM[1] : 50) + '%';
    document.getElementById('gpuBar').className = 'bar-fill' + (v > 80 ? ' hot' : v > 70 ? ' warn' : '');
  }
  if (ramM) {
    const v = parseInt(ramM[1]);
    document.getElementById('ramVal').textContent = v + '%';
    document.getElementById('ramBar').style.width = v + '%';
    document.getElementById('ramBar').className = 'bar-fill' + (v > 85 ? ' hot' : v > 70 ? ' warn' : '');
  }
  if (vramM) {
    document.getElementById('vramVal').textContent = vramM[1];
  }
}

// ── Timers ─────────────────────────────────────────────────────
function addLocalTimer(seconds, label) {
  const endTime = Date.now() + seconds * 1000;
  activeTimers.push({label, endTime, id: Date.now()});
  renderTimers();
}

function setTimer() {
  const input = document.getElementById('timerInput');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  sendCommand('Timer ' + text);
}

function tickTimers() {
  const now = Date.now();
  activeTimers = activeTimers.filter(t => t.endTime > now);
  renderTimers();
}

function renderTimers() {
  const list = document.getElementById('timerList');
  if (activeTimers.length === 0) {
    list.innerHTML = '<div style="font-size:0.7rem;color:var(--arc3);text-align:center;padding:8px;">Keine aktiven Timer</div>';
    return;
  }
  list.innerHTML = activeTimers.map(t => {
    const remaining = Math.max(0, t.endTime - Date.now());
    const m = Math.floor(remaining / 60000);
    const s = Math.floor((remaining % 60000) / 1000);
    const str = `${m}:${s.toString().padStart(2,'0')}`;
    return `<div class="timer-item">
      <span style="font-size:0.7rem;">${t.label}</span>
      <span class="timer-countdown">${str}</span>
    </div>`;
  }).join('');
}

// ── Twitch ─────────────────────────────────────────────────────
async function loadTwitchList() {
  try {
    const r = await fetch(AGENT_URL + '/twitch/watchlist', {signal: AbortSignal.timeout(4000)});
    const data = await r.json();
    renderTwitchList(data.watchlist || []);
  } catch {}
}

function renderTwitchList(channels) {
  const list = document.getElementById('twitchList');
  if (!channels || channels.length === 0) {
    list.innerHTML = '<div style="font-size:0.7rem;color:var(--arc3);text-align:center;padding:8px;">Keine Kanäle überwacht</div>';
    return;
  }
  list.innerHTML = channels.map(ch => `
    <div class="twitch-item">
      <span style="color:var(--arc);">${ch}</span>
      <span class="live-badge">WATCH</span>
    </div>
  `).join('');
}

async function addTwitchChannel() {
  const input = document.getElementById('twitchInput');
  const channel = input.value.trim();
  if (!channel) return;
  input.value = '';
  sendCommand(`Twitch überwache ${channel}`);
  setTimeout(loadTwitchList, 1000);
}

// ── Memory ─────────────────────────────────────────────────────
async function loadMemory() {
  try {
    const r = await fetch(AGENT_URL + '/memory', {signal: AbortSignal.timeout(4000)});
    const data = await r.json();
    const facts = data.facts || {};
    const list = document.getElementById('memoryList');
    const entries = Object.values(facts);
    if (entries.length === 0) {
      list.textContent = 'Keine Erinnerungen gespeichert.';
    } else {
      list.innerHTML = entries.map(f => `<div style="padding:2px 0;border-bottom:1px solid rgba(0,60,80,0.3);">▸ ${f}</div>`).join('');
    }
  } catch {}
}

// ── Skills ─────────────────────────────────────────────────────
async function loadSkills() {
  try {
    const r = await fetch(AGENT_URL + '/skills', {signal: AbortSignal.timeout(4000)});
    const data = await r.json();
    const list = document.getElementById('skillsList');
    const entries = Object.entries(data);
    if (entries.length === 0) {
      list.textContent = 'Keine Skills gelernt.';
    } else {
      list.innerHTML = entries.map(([k,v]) =>
        `<div style="padding:2px 0;border-bottom:1px solid rgba(0,60,80,0.3);">▸ "${k}" → ${v}</div>`
      ).join('');
    }
  } catch {}
}

// ── Update Report ─────────────────────────────────────────────
async function openUpdateReport() {
  try {
    const r = await fetch(AGENT_URL + '/report', {signal: AbortSignal.timeout(4000)});
    const data = await r.json();
    showUpdateReport(data);
  } catch {
    addMessage('system', '// UPDATE REPORT NICHT VERFÜGBAR — AGENT OFFLINE');
  }
}

function showUpdateReport(report) {
  const features = (report.features || []).join('\n• ');
  const issues   = (report.known_issues || []).join('\n⚠ ');
  const text = `JARVIS v${report.version} Update Report:\n\nFeatures:\n• ${features}\n\nBekannte Probleme:\n⚠ ${issues}`;
  addMessage('system', text);
  // Open Claude with the report
  const claudeMsg = encodeURIComponent(`JARVIS Update Report v${report.version}: ${JSON.stringify(report)}\n\nBitte analysiere diesen Bericht und schlage Verbesserungen vor.`);
  window.open(`https://claude.ai/new?q=${claudeMsg}`, '_blank');
}

// ── Notifications ─────────────────────────────────────────────
function showNotif(text, type = 'info') {
  const container = document.getElementById('notifContainer');
  const div = document.createElement('div');
  div.className = 'notif' + (type === 'warn' ? ' warn' : type === 'error' ? ' error' : '');
  div.textContent = text;
  container.appendChild(div);
  setTimeout(() => div.remove(), 3000);
}

// ── URL Modal ─────────────────────────────────────────────────
function openModal() {
  document.getElementById('modalUrlInput').value = AGENT_URL;
  document.getElementById('urlModal').classList.add('open');
}
function closeModal() {
  document.getElementById('urlModal').classList.remove('open');
}
function saveUrl() {
  const val = document.getElementById('modalUrlInput').value.trim();
  if (val) {
    AGENT_URL = val.replace(/\/$/, '');
    localStorage.setItem('jarvis_url', AGENT_URL);
    closeModal();
    checkAgent();
    showNotif('Agent URL gespeichert: ' + AGENT_URL, 'info');
  }
}

// ── Keyboard Shortcuts ────────────────────────────────────────
document.addEventListener('keydown', (e) => {
  // Ctrl+M = Toggle Mic
  if (e.ctrlKey && e.key === 'm') { e.preventDefault(); manualActivate(); }
  // Escape = Interrupt JARVIS
  if (e.key === 'Escape' && isSpeaking) {
    interruptSpeech();
  }
  // Ctrl+Enter = Send
  if (e.ctrlKey && e.key === 'Enter') {
    sendText();
  }
});

// ── Manuell aktivieren (Klick auf Reaktor oder Mic-Button) ───
function manualActivate() {
  if (jarvisActivated) {
    jarvisActivated = false;
    setMicIndicator('standby');
    showNotif('JARVIS deaktiviert', 'warn');
  } else {
    jarvisActivated = true;
    setMicIndicator('active');
    showNotif('JARVIS aktiviert — warte auf Befehl', 'info');
    setTimeout(() => {
      if (jarvisActivated) { jarvisActivated = false; setMicIndicator('standby'); }
    }, 10000);
  }
}


window.JARVIS = { sendCommand, speak, interruptSpeech, toggleListening };
