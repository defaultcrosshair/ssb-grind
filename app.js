(() => {
  'use strict';

  const STORAGE_KEY = 'ssb_grind_v1';
  const SAMPLE_CACHE_BUST = 'v=3';

  // Loaded lazily from samples/*.json (built from the SSB PDF packs)
  const sampleCache = {
    wat: null,
    srt: null,
    tatIndex: null,
    tatSets: {}
  };

  // ── State ──────────────────────────────────────────────────────────────────
  const state = {
    mode: 'wat', // 'wat' | 'srt' | 'tat'
    watText: '',
    srtText: '',
    srtCandidate: 'male', // 'male' | 'female' | 'service' | 'general'
    srtSampleSet: 'slice-0-60',
    tatImages: [], // [{ id, name, dataUrl }]
    rawOcr: { wat: '', srt: '' },
    timing: {
      watSec: 15,
      srtSec: 30,
      tatObserveSec: 30,
      tatWriteSec: 240
    },
    options: {
      shuffle: false,
      readyCountdown: true,
      blankSlide: true,
      grayscale: true,
      hideTimer: false,
      sound: true,
      theme: 'dark'
    }
  };

  // Runtime Mock Session State
  const session = {
    active: false,
    paused: false,
    mode: 'wat',
    items: [],
    index: 0,
    phase: 'ready', // 'ready' | 'stimulus' | 'observe' | 'write'
    phaseTotalMs: 0,
    remainingMs: 0,
    targetEndMs: 0,
    totalRemainingMs: 0,
    startedAt: 0,
    rafId: null,
    lastDisplayedSec: -1
  };

  let ocrWorker = null;
  let ocrBusy = false;
  let audioCtx = null;
  let toastTimer = null;

  // ── DOM Elements ───────────────────────────────────────────────────────────
  const el = {
    topbar: document.getElementById('topbar'),
    modeTabs: document.querySelectorAll('.mode-tab'),
    btnSoundToggle: document.getElementById('btnSoundToggle'),
    iconSoundOn: document.getElementById('iconSoundOn'),
    iconSoundOff: document.getElementById('iconSoundOff'),
    btnThemeToggle: document.getElementById('btnThemeToggle'),
    iconSun: document.getElementById('iconSun'),
    iconMoon: document.getElementById('iconMoon'),

    viewSetup: document.getElementById('viewSetup'),
    viewMock: document.getElementById('viewMock'),
    viewDone: document.getElementById('viewDone'),

    setupTitle: document.getElementById('setupTitle'),
    setupSubtitle: document.getElementById('setupSubtitle'),
    itemCountPill: document.getElementById('itemCountPill'),

    textInputSection: document.getElementById('textInputSection'),
    ocrDropzone: document.getElementById('ocrDropzone'),
    ocrFileInput: document.getElementById('ocrFileInput'),
    ocrDropContent: document.getElementById('ocrDropContent'),
    ocrProgress: document.getElementById('ocrProgress'),
    ocrProgressFill: document.getElementById('ocrProgressFill'),
    ocrProgressText: document.getElementById('ocrProgressText'),
    itemsTextarea: document.getElementById('itemsTextarea'),
    srtCandidateBar: document.getElementById('srtCandidateBar'),
    srtCandidatePills: document.querySelectorAll('.candidate-pill'),
    srtSampleSelect: document.getElementById('srtSampleSelect'),
    btnLoadSrtSample: document.getElementById('btnLoadSrtSample'),
    watSampleGroup: document.getElementById('watSampleGroup'),
    watSampleSelect: document.getElementById('watSampleSelect'),
    btnLoadSample: document.getElementById('btnLoadSample'),
    btnClearItems: document.getElementById('btnClearItems'),
    btnToggleRawOcr: document.getElementById('btnToggleRawOcr'),
    rawOcrBox: document.getElementById('rawOcrBox'),
    rawOcrTextarea: document.getElementById('rawOcrTextarea'),
    btnReparseRaw: document.getElementById('btnReparseRaw'),

    tatInputSection: document.getElementById('tatInputSection'),
    tatDropzone: document.getElementById('tatDropzone'),
    tatFileInput: document.getElementById('tatFileInput'),
    tatGrid: document.getElementById('tatGrid'),
    tatSampleSelect: document.getElementById('tatSampleSelect'),
    btnLoadSampleTat: document.getElementById('btnLoadSampleTat'),
    btnClearTat: document.getElementById('btnClearTat'),
    chkBlankSlide: document.getElementById('chkBlankSlide'),

    timingWatSrt: document.getElementById('timingWatSrt'),
    perItemLabel: document.getElementById('perItemLabel'),
    btnTimeMinus: document.getElementById('btnTimeMinus'),
    valItemSeconds: document.getElementById('valItemSeconds'),
    btnTimePlus: document.getElementById('btnTimePlus'),
    presetGroup: document.getElementById('presetGroup'),

    timingTat: document.getElementById('timingTat'),
    btnTatObsMinus: document.getElementById('btnTatObsMinus'),
    valTatObserve: document.getElementById('valTatObserve'),
    btnTatObsPlus: document.getElementById('btnTatObsPlus'),
    btnTatWriteMinus: document.getElementById('btnTatWriteMinus'),
    valTatWrite: document.getElementById('valTatWrite'),
    btnTatWritePlus: document.getElementById('btnTatWritePlus'),
    tatPresetBtns: document.querySelectorAll('[data-tat-preset]'),

    chkShuffle: document.getElementById('chkShuffle'),
    chkReadyCountdown: document.getElementById('chkReadyCountdown'),
    chkHideTimer: document.getElementById('chkHideTimer'),
    wrapGrayscale: document.getElementById('wrapGrayscale'),
    chkGrayscale: document.getElementById('chkGrayscale'),
    btnStartMock: document.getElementById('btnStartMock'),

    mockProgressFill: document.getElementById('mockProgressFill'),
    mockModeBadge: document.getElementById('mockModeBadge'),
    mockCounter: document.getElementById('mockCounter'),
    mockTotalRemaining: document.getElementById('mockTotalRemaining'),
    mockStage: document.getElementById('mockStage'),
    stageReady: document.getElementById('stageReady'),
    readyNumber: document.getElementById('readyNumber'),
    stageWat: document.getElementById('stageWat'),
    watWord: document.getElementById('watWord'),
    stageSrt: document.getElementById('stageSrt'),
    srtIndex: document.getElementById('srtIndex'),
    srtText: document.getElementById('srtText'),
    stageTat: document.getElementById('stageTat'),
    tatPhasePill: document.getElementById('tatPhasePill'),
    tatFrame: document.getElementById('tatFrame'),
    tatStageImg: document.getElementById('tatStageImg'),
    tatBlankCard: document.getElementById('tatBlankCard'),
    tatWriteOverlay: document.getElementById('tatWriteOverlay'),
    stageTimer: document.getElementById('stageTimer'),
    timerDigits: document.getElementById('timerDigits'),
    itemBarFill: document.getElementById('itemBarFill'),

    btnPrevItem: document.getElementById('btnPrevItem'),
    btnPauseResume: document.getElementById('btnPauseResume'),
    btnNextItem: document.getElementById('btnNextItem'),
    btnMockMute: document.getElementById('btnMockMute'),
    btnToggleTimer: document.getElementById('btnToggleTimer'),
    btnExitMock: document.getElementById('btnExitMock'),

    doneTitle: document.getElementById('doneTitle'),
    doneStats: document.getElementById('doneStats'),
    btnRunAgain: document.getElementById('btnRunAgain'),
    btnBackSetup: document.getElementById('btnBackSetup'),
    reviewDetails: document.getElementById('reviewDetails'),
    reviewList: document.getElementById('reviewList'),

    toast: document.getElementById('toast')
  };

  // ── Utilities ──────────────────────────────────────────────────────────────
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.classList.add('hidden');
    }, 2600);
  }

  function formatMMSS(totalSec) {
    const s = Math.max(0, Math.ceil(totalSec));
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function formatDurationLabel(totalSec) {
    const s = Math.max(0, Math.round(totalSec));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return rem === 0 ? `${m}m` : `${m}m ${rem}s`;
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  // ── Tactical MW2019-Style Web Audio Synthesizer ────────────────────────────
  let noiseBuffer = null;
  let lastHoverSoundAt = 0;

  function ensureAudio() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    if (audioCtx && !noiseBuffer) {
      const len = Math.floor(audioCtx.sampleRate * 0.06);
      noiseBuffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
  }

  function playNoiseBurst(durationMs, filterFreq, q, gainVal, filterType = 'bandpass', delaySec = 0) {
    if (!state.options.sound || !audioCtx || audioCtx.state !== 'running') return;
    const now = audioCtx.currentTime + delaySec;
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = audioCtx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.setValueAtTime(q, now);

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationMs / 1000);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);
    src.start(now);
    src.stop(now + durationMs / 1000 + 0.01);
  }

  function playTone(freq, durationMs, type = 'sine', gainVal = 0.08, endFreq = null, delaySec = 0) {
    if (!state.options.sound) return;
    ensureAudio();
    if (!audioCtx || audioCtx.state !== 'running') return;

    const now = audioCtx.currentTime + delaySec;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + durationMs / 1000);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationMs / 1000);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + durationMs / 1000 + 0.015);
  }

  // Rugged metallic mechanical latches & radio squelch chatter (no soft sine tones)
  function playMetallicLatch(f1, f2, durMs, gainVal, delaySec = 0) {
    if (!state.options.sound || !audioCtx || audioCtx.state !== 'running') return;
    const now = audioCtx.currentTime + delaySec;
    const dur = durMs / 1000;

    // Low mechanical chassis thud
    const thump = audioCtx.createOscillator();
    const thumpGain = audioCtx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(115, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + dur);
    thumpGain.gain.setValueAtTime(gainVal * 1.15, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    thump.connect(thumpGain);
    thumpGain.connect(audioCtx.destination);
    thump.start(now);
    thump.stop(now + dur + 0.01);

    // Dual inharmonic steel partials filtered through bandpass for metallic clack
    const bp = audioCtx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime((f1 + f2) * 0.5, now);
    bp.Q.setValueAtTime(2.6, now);

    const metalGain = audioCtx.createGain();
    metalGain.gain.setValueAtTime(gainVal * 0.55, now);
    metalGain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.012, dur * 0.65));

    [f1, f2].forEach((freq) => {
      const o = audioCtx.createOscillator();
      o.type = 'square';
      o.frequency.setValueAtTime(freq, now);
      o.frequency.exponentialRampToValueAtTime(freq * 0.84, now + dur);
      o.connect(bp);
      o.start(now);
      o.stop(now + dur + 0.01);
    });

    bp.connect(metalGain);
    metalGain.connect(audioCtx.destination);
  }

  function haptic(pattern) {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch (_) {
      // Ignore vibration blocks on unsupported platforms
    }
  }

  function playUiSound(kind) {
    if (kind === 'click') haptic(10);
    else if (kind === 'confirm') haptic([14, 22, 18]);
    else if (kind === 'back') haptic(20);

    if (!state.options.sound) return;
    if (kind === 'hover') {
      const nowMs = performance.now();
      if (nowMs - lastHoverSoundAt < 48) return;
      lastHoverSoundAt = nowMs;
      if (!audioCtx || audioCtx.state !== 'running') return;
      playNoiseBurst(7, 3400, 2.8, 0.024, 'bandpass');
      playMetallicLatch(2950, 4120, 9, 0.022);
      return;
    }

    ensureAudio();
    if (!audioCtx) return;
    const run = () => {
      if (kind === 'click') {
        playMetallicLatch(1920, 2870, 18, 0.075);
        playNoiseBurst(12, 2350, 2.4, 0.06, 'bandpass');
      } else if (kind === 'confirm') {
        // Rugged double relay clack + radio squelch chatter packet
        playNoiseBurst(16, 2100, 3.2, 0.075, 'bandpass');
        playMetallicLatch(1840, 2760, 20, 0.085, 0.004);
        playNoiseBurst(11, 2900, 3.6, 0.055, 'bandpass', 0.028);
        playMetallicLatch(2280, 3410, 22, 0.08, 0.036);
      } else if (kind === 'back') {
        playMetallicLatch(1380, 2040, 20, 0.075);
        playNoiseBurst(14, 1550, 2.2, 0.055, 'bandpass', 0.008);
      }
    };
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().then(run).catch(() => {});
    } else {
      run();
    }
  }

  function playCue(kind) {
    if (kind === 'next') haptic(25);
    else if (kind === 'phase') haptic([35, 45, 35]);
    else if (kind === 'tick') haptic(12);
    else if (kind === 'done') haptic([40, 50, 40, 50, 70]);

    if (!state.options.sound) return;
    ensureAudio();
    if (!audioCtx) return;
    if (kind === 'next') {
      // Tactical squelch tick + crisp metallic relay
      playNoiseBurst(14, 2400, 3.2, 0.065, 'bandpass');
      playMetallicLatch(2150, 3180, 24, 0.085, 0.005);
    } else if (kind === 'phase') {
      // Radio chatter double-squelch on TAT Observe -> Write shift
      playNoiseBurst(18, 2200, 3.4, 0.07, 'bandpass');
      playMetallicLatch(1960, 2890, 24, 0.08, 0.01);
      playNoiseBurst(16, 1750, 3.0, 0.065, 'bandpass', 0.075);
      playMetallicLatch(1540, 2310, 28, 0.08, 0.082);
    } else if (kind === 'tick') {
      playNoiseBurst(9, 2800, 3.0, 0.04, 'bandpass');
      playMetallicLatch(2400, 3450, 14, 0.045);
    } else if (kind === 'done') {
      playNoiseBurst(18, 2100, 3.0, 0.06, 'bandpass');
      playMetallicLatch(1800, 2700, 22, 0.075, 0.01);
      playMetallicLatch(2150, 3200, 24, 0.08, 0.085);
      playNoiseBurst(22, 2600, 2.8, 0.06, 'bandpass', 0.16);
      playMetallicLatch(2500, 3650, 30, 0.085, 0.165);
    }
  }

  // ── Parsing Logic (WAT & SRT) ──────────────────────────────────────────────
  function parseWatText(raw) {
    if (!raw || !raw.trim()) return [];
    // Normalize common OCR bullet/numbering artifacts before splitting
    const normalized = raw
      .replace(/[•●▪◦|]/g, '\n')
      .replace(/\r\n/g, '\n');

    // Split by lines, commas, semicolons, tabs, or multiple spaces
    const chunks = normalized.split(/[\n,;\t]+|\s{2,}/);
    const words = [];

    for (const chunk of chunks) {
      let cleaned = chunk.trim();
      if (!cleaned) continue;
      // Strip leading numbering like "1.", "12)", "(3)", "Q1."
      cleaned = cleaned.replace(/^(?:q\.?\s*)?\(?\d+[\.\)\-:\]]\s*/i, '').trim();
      // If a line still has multiple single-space-separated numbered tokens like "1. Brave 2. Honest"
      const subParts = cleaned.split(/\s+(?=\d+[\.\)\-:]\s*)/);
      for (let part of subParts) {
        part = part
          .replace(/^(?:q\.?\s*)?\(?\d+[\.\)\-:\]]\s*/i, '')
          .replace(/^[^a-zA-Z]+|[^a-zA-Z\-']+$/g, '')
          .trim();
        if (!part || /^\d+$/.test(part)) continue;
        // If single line contains space-separated words from an OCR column (e.g. "BRAVE HONEST LOYAL")
        if (part.includes(' ') && part.split(/\s+/).every((w) => /^[a-zA-Z\-']{2,}$/.test(w)) && part.split(/\s+/).length > 2) {
          for (const w of part.split(/\s+/)) {
            words.push(w);
          }
        } else {
          words.push(part);
        }
      }
    }

    return words.filter((w) => w.length >= 1);
  }

  function parseSrtText(raw) {
    if (!raw || !raw.trim()) return [];
    const text = raw.replace(/\r\n/g, '\n').trim();

    // Detect if text uses explicit numbering (e.g. "1. ...", "2) ...", "Q1. ...")
    const hasNumberedMarkers = /(?:^|\n)\s*(?:q\.?\s*)?\d{1,3}[\.\)\-:]\s+/i.test(text);

    if (hasNumberedMarkers) {
      // Split right before each numbered marker at line start (or after whitespace)
      const blocks = text
        .split(/(?:^|\n)\s*(?=(?:q\.?\s*)?\d{1,3}[\.\)\-:]\s+)/i)
        .map((b) =>
          b
            .replace(/^(?:q\.?\s*)?\d{1,3}[\.\)\-:]\s+/i, '')
            .replace(/\s*\n\s*/g, ' ')
            .replace(/\s{2,}/g, ' ')
            .trim()
        )
        .filter((b) => b.length > 3);

      if (blocks.length > 0) return blocks;
    }

    // Otherwise treat each non-empty line as a situation
    return text
      .split('\n')
      .map((line) => line.replace(/^\s*[-•*]\s*/, '').replace(/\s{2,}/g, ' ').trim())
      .filter((line) => line.length > 2);
  }

  function getCurrentItems() {
    if (state.mode === 'wat') return parseWatText(state.watText);
    if (state.mode === 'srt') return parseSrtText(state.srtText);
    const slides = state.tatImages.map((img, i) => ({
      type: 'image',
      name: img.name || `Slide ${i + 1}`,
      dataUrl: img.dataUrl
    }));
    if (slides.length > 0 && state.options.blankSlide) {
      slides.push({ type: 'blank', name: 'Blank Slide' });
    }
    return slides;
  }

  // ── Persistence ────────────────────────────────────────────────────────────
  function saveState() {
    try {
      const payload = {
        mode: state.mode,
        watText: state.watText,
        srtText: state.srtText,
        srtCandidate: state.srtCandidate,
        srtSampleSet: state.srtSampleSet,
        timing: state.timing,
        options: state.options
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {
      // Ignore storage quota errors
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.mode && ['wat', 'srt', 'tat'].includes(parsed.mode)) state.mode = parsed.mode;
      if (typeof parsed.watText === 'string') state.watText = parsed.watText;
      if (typeof parsed.srtText === 'string') state.srtText = parsed.srtText;
      if (parsed.srtCandidate) state.srtCandidate = parsed.srtCandidate;
      if (parsed.srtSampleSet) state.srtSampleSet = parsed.srtSampleSet;
      if (parsed.timing) Object.assign(state.timing, parsed.timing);
      if (parsed.options) Object.assign(state.options, parsed.options);
    } catch (_) {
      // Ignore malformed storage
    }
  }

  // ── UI Rendering ───────────────────────────────────────────────────────────
  let rebuildTacticalBg = null;

  function applyThemeAndSoundUI() {
    document.documentElement.setAttribute('data-theme', state.options.theme);
    const isLight = state.options.theme === 'light';
    el.iconSun.classList.toggle('hidden', isLight);
    el.iconMoon.classList.toggle('hidden', !isLight);

    const soundOn = state.options.sound;
    el.iconSoundOn.classList.toggle('hidden', !soundOn);
    el.iconSoundOff.classList.toggle('hidden', soundOn);
    el.btnMockMute.textContent = soundOn ? 'Audio: On' : 'Audio: Off';
    if (rebuildTacticalBg) rebuildTacticalBg();
  }

  function applyTimerVisibilityUI() {
    const hidden = Boolean(state.options.hideTimer);
    el.viewMock.classList.toggle('timer-hidden', hidden);
    el.chkHideTimer.checked = hidden;
    el.btnToggleTimer.textContent = hidden ? 'Timer: Hidden' : 'Timer: On';
    el.btnToggleTimer.classList.toggle('ctrl-active', hidden);
  }

  function toggleHideTimer() {
    state.options.hideTimer = !state.options.hideTimer;
    saveState();
    applyTimerVisibilityUI();
  }

  function renderPresets() {
    const presets =
      state.mode === 'wat'
        ? [
            { label: '10s', val: 10 },
            { label: '15s (Real)', val: 15 },
            { label: '20s', val: 20 }
          ]
        : [
            { label: '15s', val: 15 },
            { label: '30s (Real)', val: 30 },
            { label: '45s', val: 45 }
          ];

    const currentVal = state.mode === 'wat' ? state.timing.watSec : state.timing.srtSec;
    el.presetGroup.innerHTML = '';

    for (const p of presets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-btn' + (currentVal === p.val ? ' active' : '');
      btn.textContent = p.label;
      btn.addEventListener('click', () => {
        if (state.mode === 'wat') state.timing.watSec = p.val;
        else state.timing.srtSec = p.val;
        saveState();
        renderSetup();
      });
      el.presetGroup.appendChild(btn);
    }
  }

  function renderTatGrid() {
    el.tatGrid.innerHTML = '';
    state.tatImages.forEach((img, idx) => {
      const card = document.createElement('div');
      card.className = 'tat-thumb';

      const imageEl = document.createElement('img');
      imageEl.src = img.dataUrl;
      imageEl.alt = img.name || `Slide ${idx + 1}`;

      const num = document.createElement('span');
      num.className = 'tat-thumb-num';
      num.textContent = String(idx + 1);

      const actions = document.createElement('div');
      actions.className = 'tat-thumb-actions';

      if (idx > 0) {
        const leftBtn = document.createElement('button');
        leftBtn.type = 'button';
        leftBtn.className = 'tat-mini-btn';
        leftBtn.title = 'Move left';
        leftBtn.textContent = '‹';
        leftBtn.addEventListener('click', () => {
          [state.tatImages[idx - 1], state.tatImages[idx]] = [state.tatImages[idx], state.tatImages[idx - 1]];
          renderSetup();
        });
        actions.appendChild(leftBtn);
      }

      if (idx < state.tatImages.length - 1) {
        const rightBtn = document.createElement('button');
        rightBtn.type = 'button';
        rightBtn.className = 'tat-mini-btn';
        rightBtn.title = 'Move right';
        rightBtn.textContent = '›';
        rightBtn.addEventListener('click', () => {
          [state.tatImages[idx + 1], state.tatImages[idx]] = [state.tatImages[idx], state.tatImages[idx + 1]];
          renderSetup();
        });
        actions.appendChild(rightBtn);
      }

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'tat-mini-btn del';
      delBtn.title = 'Remove slide';
      delBtn.textContent = '×';
      delBtn.addEventListener('click', () => {
        state.tatImages.splice(idx, 1);
        renderSetup();
      });
      actions.appendChild(delBtn);

      card.append(imageEl, num, actions);
      el.tatGrid.appendChild(card);
    });
  }

  function renderSetup() {
    // Tabs
    el.modeTabs.forEach((tab) => {
      const active = tab.dataset.mode === state.mode;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
    });

    const isTat = state.mode === 'tat';
    const isSrt = state.mode === 'srt';
    el.textInputSection.classList.toggle('hidden', isTat);
    el.tatInputSection.classList.toggle('hidden', !isTat);
    el.srtCandidateBar.classList.toggle('hidden', !isSrt);
    el.watSampleGroup.classList.toggle('hidden', state.mode !== 'wat');
    el.timingWatSrt.classList.toggle('hidden', isTat);
    el.timingTat.classList.toggle('hidden', !isTat);
    el.wrapGrayscale.classList.toggle('hidden', !isTat);

    if (state.mode === 'wat') {
      el.setupTitle.textContent = 'Word Association Test (WAT)';
      el.setupSubtitle.textContent = 'Type, paste, or extract words from an image. Words flash one by one.';
      el.itemsTextarea.placeholder = 'Type or paste words here (one per line or comma-separated)...\ne.g.\nCOURAGE\nLEADER\nRESPONSIBILITY';
      el.itemsTextarea.value = state.watText;
      el.perItemLabel.textContent = 'Seconds / word';
      el.valItemSeconds.textContent = `${state.timing.watSec}s`;
      renderRawOcrBox('wat');
      renderPresets();
      ensureWatBank();
    } else if (state.mode === 'srt') {
      el.setupTitle.textContent = 'Situation Reaction Test (SRT)';
      el.setupSubtitle.textContent = 'Type or scan situations from an image, or load a sample set below.';
      el.itemsTextarea.placeholder = 'Type or paste situations (one per line or numbered 1., 2.)...\ne.g.\n1. He was late for an interview when...\n2. His friend fell ill before the trek...';
      el.itemsTextarea.value = state.srtText;
      el.perItemLabel.textContent = 'Seconds / situation';
      el.valItemSeconds.textContent = `${state.timing.srtSec}s`;
      el.srtCandidatePills.forEach((pill) => {
        pill.classList.toggle('active', pill.dataset.candidate === state.srtCandidate);
      });
      renderRawOcrBox('srt');
      renderPresets();
      ensureSrtBank().then(() => renderSrtSetOptions());
    } else {
      el.setupTitle.textContent = 'Thematic Apperception Test (TAT)';
      el.setupSubtitle.textContent = 'Drop your own pictures or load a sample set. Each flashes to observe, then hides to write.';
      el.valTatObserve.textContent = `${state.timing.tatObserveSec}s`;
      el.valTatWrite.textContent = state.timing.tatWriteSec === 0 ? 'Off' : formatDurationLabel(state.timing.tatWriteSec);
      el.tatPresetBtns.forEach((btn) => {
        const [obs, wr] = btn.dataset.tatPreset.split(',').map(Number);
        btn.classList.toggle('active', obs === state.timing.tatObserveSec && wr === state.timing.tatWriteSec);
      });
      renderTatGrid();
      ensureTatIndex();
    }

    el.chkShuffle.checked = state.options.shuffle;
    el.chkReadyCountdown.checked = state.options.readyCountdown;
    el.chkBlankSlide.checked = state.options.blankSlide;
    el.chkGrayscale.checked = state.options.grayscale;
    applyTimerVisibilityUI();

    updateCountsAndCta();
  }

  function renderRawOcrBox(mode) {
    const raw = state.rawOcr[mode] || '';
    el.btnToggleRawOcr.classList.toggle('hidden', !raw);
    el.rawOcrTextarea.value = raw;
    if (!raw) el.rawOcrBox.classList.add('hidden');
  }

  function updateCountsAndCta() {
    const items = getCurrentItems();
    const count = items.length;
    const unit = state.mode === 'wat' ? 'word' : state.mode === 'srt' ? 'situation' : 'slide';
    el.itemCountPill.textContent = `${count} ${unit}${count === 1 ? '' : 's'}`;

    if (count === 0) {
      el.btnStartMock.disabled = true;
      el.btnStartMock.textContent = `Add ${unit}s to start`;
      return;
    }

    let totalSec = 0;
    if (state.mode === 'wat') totalSec = count * state.timing.watSec;
    else if (state.mode === 'srt') totalSec = count * state.timing.srtSec;
    else totalSec = count * (state.timing.tatObserveSec + state.timing.tatWriteSec);

    el.btnStartMock.disabled = false;
    el.btnStartMock.textContent = `Start ${state.mode.toUpperCase()} Mock · ${count} ${unit}${count === 1 ? '' : 's'} · ${formatDurationLabel(totalSec)}`;
  }

  // ── Image Preprocessing & OCR (Tesseract.js) ───────────────────────────────
  function preprocessImageToCanvas(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        const minW = 1200;
        const maxW = 2200;
        let scale = 1;
        if (img.width < minW) scale = Math.min(2.5, minW / img.width);
        else if (img.width > maxW) scale = maxW / img.width;

        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);

        // Mild grayscale + contrast stretch to sharpen text for OCR
        const imgData = ctx.getImageData(0, 0, w, h);
        const data = imgData.data;
        const contrast = 1.25;
        for (let i = 0; i < data.length; i += 4) {
          const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          const adj = Math.min(255, Math.max(0, (gray - 128) * contrast + 128));
          data[i] = data[i + 1] = data[i + 2] = adj;
        }
        ctx.putImageData(imgData, 0, 0);
        resolve(canvas);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Could not decode image'));
      };
      img.src = url;
    });
  }

  async function getOcrWorker(onProgress) {
    if (!window.Tesseract) {
      throw new Error('OCR engine still loading or offline. Check internet connection.');
    }
    if (!ocrWorker) {
      ocrWorker = await window.Tesseract.createWorker('eng', 1, {
        logger: (m) => {
          if (onProgress && m.status) {
            onProgress(m);
          }
        }
      });
    }
    return ocrWorker;
  }

  async function runOcrOnFiles(files) {
    const imageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      showToast('Please select an image file (JPG, PNG, WebP).');
      return;
    }
    if (ocrBusy) {
      showToast('OCR is already running, please wait...');
      return;
    }

    ocrBusy = true;
    const targetMode = state.mode === 'srt' ? 'srt' : 'wat';
    el.ocrDropContent.classList.add('hidden');
    el.ocrProgress.classList.remove('hidden');
    el.ocrProgressFill.style.width = '5%';
    el.ocrProgressText.textContent = 'Preparing image...';

    try {
      let combinedRaw = '';
      for (let i = 0; i < imageFiles.length; i++) {
        const prefix = imageFiles.length > 1 ? `[${i + 1}/${imageFiles.length}] ` : '';
        el.ocrProgressText.textContent = `${prefix}Enhancing image...`;
        const canvas = await preprocessImageToCanvas(imageFiles[i]);

        const worker = await getOcrWorker((m) => {
          const pct = typeof m.progress === 'number' ? Math.round(m.progress * 100) : 0;
          if (m.status === 'recognizing text') {
            el.ocrProgressFill.style.width = `${Math.max(10, pct)}%`;
            el.ocrProgressText.textContent = `${prefix}Reading text... ${pct}%`;
          } else {
            el.ocrProgressText.textContent = `${prefix}${m.status}...`;
          }
        });

        const result = await worker.recognize(canvas);
        if (result && result.data && result.data.text) {
          combinedRaw += (combinedRaw ? '\n' : '') + result.data.text.trim();
        }
      }

      if (!combinedRaw.trim()) {
        showToast('No readable text found in image.');
        return;
      }

      state.rawOcr[targetMode] = combinedRaw;
      const parsed = targetMode === 'wat' ? parseWatText(combinedRaw) : parseSrtText(combinedRaw);

      if (parsed.length === 0) {
        showToast('Could not parse items. Check "Raw OCR" to edit.');
        renderRawOcrBox(targetMode);
        el.rawOcrBox.classList.remove('hidden');
        return;
      }

      const existing = targetMode === 'wat' ? state.watText.trim() : state.srtText.trim();
      const newText = (existing ? existing + '\n' : '') + parsed.join('\n');

      if (targetMode === 'wat') state.watText = newText;
      else state.srtText = newText;

      saveState();
      if (state.mode === targetMode) {
        el.itemsTextarea.value = newText;
        renderRawOcrBox(targetMode);
        updateCountsAndCta();
      }
      showToast(`Extracted ${parsed.length} ${targetMode === 'wat' ? 'word' : 'situation'}${parsed.length === 1 ? '' : 's'}!`);
    } catch (err) {
      console.error(err);
      showToast(err.message || 'OCR failed. Try a clearer image.');
    } finally {
      ocrBusy = false;
      el.ocrDropContent.classList.remove('hidden');
      el.ocrProgress.classList.add('hidden');
      el.ocrProgressFill.style.width = '0%';
      el.ocrFileInput.value = '';
    }
  }

  // ── TAT Image Handling & Local Sample Slides ───────────────────────────────
  function readFilesAsTatSlides(files) {
    const imageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      showToast('Please select image files (JPG, PNG, WebP).');
      return;
    }

    let loaded = 0;
    imageFiles.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        state.tatImages.push({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          dataUrl: reader.result
        });
        loaded++;
        if (loaded === imageFiles.length) {
          renderSetup();
          showToast(`Added ${loaded} TAT slide${loaded === 1 ? '' : 's'}.`);
        }
      };
      reader.readAsDataURL(file);
    });
    el.tatFileInput.value = '';
  }

  // ── Built-in PDF Sample Banks (WAT · SRT · TAT) ───────────────────────────
  function populateSliceDropdown(sel, items, unitLabel, includeSmallRandom) {
    const prev = sel.value;
    sel.innerHTML = '';

    if (items.length > 60) {
      const optRand = document.createElement('option');
      optRand.value = 'random-60';
      optRand.textContent = 'Random 60 (Real)';
      sel.appendChild(optRand);
    }

    for (let i = 0; i < items.length; i += 60) {
      const end = Math.min(items.length, i + 60);
      const opt = document.createElement('option');
      opt.value = `slice-${i}-${end}`;
      opt.textContent = `${unitLabel} ${i + 1}–${end}`;
      sel.appendChild(opt);
    }

    if (includeSmallRandom && items.length > 15) {
      const opt15 = document.createElement('option');
      opt15.value = 'random-15';
      opt15.textContent = 'Random 15';
      sel.appendChild(opt15);
    }

    if (items.length > 60) {
      const optAll = document.createElement('option');
      optAll.value = 'all';
      optAll.textContent = `All ${items.length} ${unitLabel}`;
      sel.appendChild(optAll);
    }

    if (prev && [...sel.options].some((o) => o.value === prev)) {
      sel.value = prev;
    }
  }

  function pickFromSliceValue(items, val) {
    if (val === 'all') return items.slice();
    if (val && val.startsWith('random-')) {
      const n = Number(val.split('-')[1]) || 60;
      return shuffleArray(items).slice(0, Math.min(n, items.length));
    }
    if (val && val.startsWith('slice-')) {
      const [, a, b] = val.split('-').map(Number);
      return items.slice(a, b);
    }
    return items.slice(0, Math.min(60, items.length));
  }

  async function ensureWatBank() {
    if (sampleCache.wat) return sampleCache.wat;
    try {
      const res = await fetch(`samples/wat.json?${SAMPLE_CACHE_BUST}`);
      if (!res.ok) throw new Error('Failed to load WAT samples');
      const words = await res.json();
      sampleCache.wat = Array.isArray(words) ? words : [];
      populateSliceDropdown(el.watSampleSelect, sampleCache.wat, 'Words', false);
    } catch (err) {
      console.error(err);
    }
    return sampleCache.wat || [];
  }

  async function loadWatSelection() {
    const words = await ensureWatBank();
    if (!words.length) {
      showToast('Could not load WAT word bank.');
      return;
    }
    const val = el.watSampleSelect.value || 'random-60';
    const chosen = pickFromSliceValue(words, val);
    state.watText = chosen.join('\n');
    saveState();
    renderSetup();
    showToast(`Loaded ${chosen.length} WAT words.`);
  }

  async function ensureSrtBank() {
    if (sampleCache.srt) return sampleCache.srt;
    try {
      const res = await fetch(`samples/srt.json?${SAMPLE_CACHE_BUST}`);
      if (!res.ok) throw new Error('Failed to load SRT samples');
      sampleCache.srt = await res.json();
      el.srtCandidatePills.forEach((pill) => {
        const entry = sampleCache.srt[pill.dataset.candidate];
        if (entry) {
          pill.textContent = `${entry.label} (${entry.items.length})`;
        }
      });
      renderSrtSetOptions();
    } catch (err) {
      console.error(err);
    }
    return sampleCache.srt;
  }

  function renderSrtSetOptions() {
    const entry = sampleCache.srt && sampleCache.srt[state.srtCandidate];
    if (!entry || !entry.items) return;
    populateSliceDropdown(el.srtSampleSelect, entry.items, 'Situations', true);
    if (state.srtSampleSet && [...el.srtSampleSelect.options].some((o) => o.value === state.srtSampleSet)) {
      el.srtSampleSelect.value = state.srtSampleSet;
    } else if (el.srtSampleSelect.options.length > 0) {
      state.srtSampleSet = el.srtSampleSelect.options[0].value;
      el.srtSampleSelect.value = state.srtSampleSet;
    }
  }

  async function loadSrtCandidate(candidateKey, keepSelectedSet = false) {
    state.srtCandidate = candidateKey;
    const bank = await ensureSrtBank();
    const entry = bank && bank[candidateKey];
    if (!entry || !entry.items || !entry.items.length) {
      showToast('Could not load SRT candidate pack.');
      return;
    }
    if (!keepSelectedSet) {
      renderSrtSetOptions();
    }
    const val = el.srtSampleSelect.value || 'slice-0-60';
    state.srtSampleSet = val;
    const chosen = pickFromSliceValue(entry.items, val);
    state.srtText = chosen.join('\n');
    saveState();
    renderSetup();
    showToast(`Loaded ${chosen.length} ${entry.label} SRT situations.`);
  }

  async function ensureTatIndex() {
    if (sampleCache.tatIndex) return sampleCache.tatIndex;
    try {
      const res = await fetch(`samples/tat-index.json?${SAMPLE_CACHE_BUST}`);
      if (!res.ok) throw new Error('Failed to load TAT index');
      const idx = await res.json();
      sampleCache.tatIndex = Array.isArray(idx) ? idx : [];
      el.tatSampleSelect.innerHTML = '';

      const randOpt = document.createElement('option');
      randOpt.value = 'random-11';
      randOpt.textContent = 'Random 11 (New Set Every Time)';
      el.tatSampleSelect.appendChild(randOpt);

      for (const item of sampleCache.tatIndex) {
        const opt = document.createElement('option');
        opt.value = item.id;
        opt.textContent = item.label;
        el.tatSampleSelect.appendChild(opt);
      }
    } catch (err) {
      console.error(err);
    }
    return sampleCache.tatIndex || [];
  }

  async function fetchTatSetData(meta) {
    let slides = sampleCache.tatSets[meta.id];
    if (!slides || slides.length === 0) {
      const res = await fetch(`${meta.file}?${SAMPLE_CACHE_BUST}`);
      if (!res.ok) throw new Error(`Failed to load ${meta.label}`);
      slides = await res.json();
      if (Array.isArray(slides) && slides.length > 0) {
        sampleCache.tatSets[meta.id] = slides;
      }
    }
    return Array.isArray(slides) ? slides : [];
  }

  async function loadTatSampleSet() {
    const idxList = await ensureTatIndex();
    const setId = el.tatSampleSelect.value || 'random-11';
    if (idxList.length === 0) {
      showToast('No TAT sets available.');
      return;
    }

    el.btnLoadSampleTat.disabled = true;
    el.btnLoadSampleTat.textContent = 'Loading...';
    try {
      if (setId === 'random-11') {
        // Build global index map across all sets so every click generates a fresh random 11-slide set
        const slotMap = [];
        for (const meta of idxList) {
          const count = meta.count || 11;
          for (let sIdx = 0; sIdx < count; sIdx++) {
            slotMap.push({ meta, sIdx });
          }
        }
        const picks = shuffleArray(slotMap).slice(0, Math.min(11, slotMap.length));
        const uniqueMetas = [...new Map(picks.map((p) => [p.meta.id, p.meta])).values()];
        await Promise.all(uniqueMetas.map((m) => fetchTatSetData(m)));

        const randomSlides = [];
        for (const p of picks) {
          const setSlides = sampleCache.tatSets[p.meta.id] || [];
          const sl = setSlides[p.sIdx];
          if (sl && sl.dataUrl) randomSlides.push(sl);
        }
        if (randomSlides.length === 0) {
          showToast('Preloaded TAT images not synced yet — upload your own pictures above.');
          return;
        }
        state.tatImages = randomSlides.map((sl, i) => ({
          id: `rand_${i}_${Date.now()}`,
          name: sl.name || `Slide ${i + 1}`,
          dataUrl: sl.dataUrl
        }));
        renderSetup();
        showToast(`Loaded fresh random ${randomSlides.length}-slide TAT set.`);
        return;
      }

      const meta = idxList.find((x) => x.id === setId) || idxList[0];
      const slides = await fetchTatSetData(meta);
      if (slides.length === 0) {
        showToast('Preloaded TAT images not synced yet — upload your own pictures above.');
        return;
      }
      state.tatImages = slides.map((sl, i) => ({
        id: `${setId}_${i}_${Date.now()}`,
        name: sl.name || `Slide ${i + 1}`,
        dataUrl: sl.dataUrl
      }));
      renderSetup();
      showToast(`Loaded ${slides.length} TAT slides (${meta.label}).`);
    } catch (err) {
      console.error(err);
      showToast(err.message || 'Could not load TAT set.');
    } finally {
      el.btnLoadSampleTat.disabled = false;
      el.btnLoadSampleTat.textContent = 'Load Sample Set';
    }
  }

  // ── Mock Test Runner ───────────────────────────────────────────────────────
  function switchView(name) {
    document.body.classList.toggle('mock-active', name === 'mock');
    el.topbar.classList.toggle('hidden', name === 'mock');
    el.viewSetup.classList.toggle('hidden', name !== 'setup');
    el.viewMock.classList.toggle('hidden', name !== 'mock');
    el.viewDone.classList.toggle('hidden', name !== 'done');
    if (rebuildTacticalBg) rebuildTacticalBg();
  }

  function calcRemainingTotalMs() {
    const remainingItemsAfterCurrent = Math.max(0, session.items.length - 1 - session.index);
    if (session.phase === 'ready') {
      const perItemMs =
        session.mode === 'wat'
          ? state.timing.watSec * 1000
          : session.mode === 'srt'
            ? state.timing.srtSec * 1000
            : (state.timing.tatObserveSec + state.timing.tatWriteSec) * 1000;
      return session.remainingMs + session.items.length * perItemMs;
    }
    if (session.mode === 'wat') {
      return session.remainingMs + remainingItemsAfterCurrent * state.timing.watSec * 1000;
    }
    if (session.mode === 'srt') {
      return session.remainingMs + remainingItemsAfterCurrent * state.timing.srtSec * 1000;
    }
    // TAT
    const fullSlideMs = (state.timing.tatObserveSec + state.timing.tatWriteSec) * 1000;
    const extraWrite = session.phase === 'observe' ? state.timing.tatWriteSec * 1000 : 0;
    return session.remainingMs + extraWrite + remainingItemsAfterCurrent * fullSlideMs;
  }

  function startMock() {
    const rawItems = getCurrentItems();
    if (rawItems.length === 0) return;

    ensureAudio();

    let items = rawItems.slice();
    if (state.options.shuffle) {
      if (state.mode === 'tat' && items[items.length - 1]?.type === 'blank') {
        // Keep the 12th blank slide at the end even when shuffling pictures
        const blank = items.pop();
        items = shuffleArray(items);
        items.push(blank);
      } else {
        items = shuffleArray(items);
      }
    }

    session.active = true;
    session.paused = false;
    session.mode = state.mode;
    session.items = items;
    session.index = 0;
    session.startedAt = performance.now();
    session.lastDisplayedSec = -1;

    el.mockModeBadge.textContent = session.mode.toUpperCase();
    el.btnPauseResume.textContent = 'Pause';
    el.tatFrame.classList.toggle('grayscale', state.options.grayscale);
    applyTimerVisibilityUI();
    switchView('mock');

    if (state.options.readyCountdown) {
      enterPhase('ready');
    } else {
      enterCurrentItem();
    }
    startTicker();
  }

  function enterCurrentItem() {
    if (session.mode === 'tat') {
      enterPhase('observe');
    } else {
      enterPhase('stimulus');
    }
  }

  function enterPhase(phase) {
    session.phase = phase;
    session.lastDisplayedSec = -1;

    el.stageReady.classList.add('hidden');
    el.stageWat.classList.add('hidden');
    el.stageSrt.classList.add('hidden');
    el.stageTat.classList.add('hidden');
    el.stageTimer.classList.remove('hidden');

    el.mockCounter.textContent = `${session.index + 1} / ${session.items.length}`;

    if (phase === 'ready') {
      session.phaseTotalMs = 3000;
      session.remainingMs = 3000;
      session.targetEndMs = performance.now() + 3000;
      el.stageReady.classList.remove('hidden');
      el.stageTimer.classList.add('hidden');
      el.readyNumber.textContent = '3';
      playCue('tick');
      updateMockProgressUI();
      return;
    }

    if (phase === 'stimulus') {
      const sec = session.mode === 'wat' ? state.timing.watSec : state.timing.srtSec;
      session.phaseTotalMs = sec * 1000;
      session.remainingMs = sec * 1000;
      session.targetEndMs = performance.now() + session.phaseTotalMs;

      if (session.mode === 'wat') {
        el.stageWat.classList.remove('hidden');
        el.watWord.textContent = session.items[session.index];
        triggerFlash(el.watWord);
      } else {
        el.stageSrt.classList.remove('hidden');
        el.srtIndex.textContent = `SITUATION ${String(session.index + 1).padStart(2, '0')}`;
        el.srtText.textContent = session.items[session.index];
        triggerFlash(el.stageSrt);
      }
      playCue('next');
    } else if (phase === 'observe') {
      const slide = session.items[session.index];
      session.phaseTotalMs = state.timing.tatObserveSec * 1000;
      session.remainingMs = session.phaseTotalMs;
      session.targetEndMs = performance.now() + session.phaseTotalMs;

      el.stageTat.classList.remove('hidden');
      el.tatPhasePill.textContent = `SLIDE ${session.index + 1} · OBSERVE PICTURE`;
      el.tatPhasePill.classList.remove('write-mode');
      el.tatWriteOverlay.classList.add('hidden');

      if (slide.type === 'blank') {
        el.tatStageImg.classList.add('hidden');
        el.tatBlankCard.classList.remove('hidden');
      } else {
        el.tatBlankCard.classList.add('hidden');
        el.tatStageImg.classList.remove('hidden');
        el.tatStageImg.src = slide.dataUrl;
      }
      triggerFlash(el.tatFrame);
      playCue('next');
    } else if (phase === 'write') {
      session.phaseTotalMs = state.timing.tatWriteSec * 1000;
      session.remainingMs = session.phaseTotalMs;
      session.targetEndMs = performance.now() + session.phaseTotalMs;

      el.stageTat.classList.remove('hidden');
      el.tatPhasePill.textContent = `SLIDE ${session.index + 1} · WRITE STORY`;
      el.tatPhasePill.classList.add('write-mode');
      el.tatStageImg.classList.add('hidden');
      el.tatBlankCard.classList.add('hidden');
      el.tatWriteOverlay.classList.remove('hidden');
      playCue('phase');
    }

    updateMockProgressUI();
  }

  function triggerFlash(node) {
    node.classList.remove('flash-anim');
    // Force reflow so animation replays cleanly on every item
    void node.offsetWidth;
    node.classList.add('flash-anim');
  }

  function advanceStep() {
    if (session.phase === 'ready') {
      enterCurrentItem();
      return;
    }

    if (session.mode === 'tat' && session.phase === 'observe' && state.timing.tatWriteSec > 0) {
      enterPhase('write');
      return;
    }

    if (session.index < session.items.length - 1) {
      session.index++;
      enterCurrentItem();
    } else {
      finishMock(true);
    }
  }

  function stepBack() {
    if (!session.active) return;
    if (session.phase === 'write') {
      enterPhase('observe');
      return;
    }
    if (session.index > 0) {
      session.index--;
      enterCurrentItem();
    } else if (session.phase !== 'ready') {
      enterCurrentItem();
    }
  }

  function updateMockProgressUI() {
    const remSec = Math.ceil(session.remainingMs / 1000);

    if (session.phase === 'ready') {
      const n = Math.max(1, remSec);
      if (n !== session.lastDisplayedSec) {
        session.lastDisplayedSec = n;
        el.readyNumber.textContent = String(n);
        if (n < 3) playCue('tick');
      }
      el.mockTotalRemaining.textContent = `Total ${formatMMSS(calcRemainingTotalMs() / 1000)}`;
      el.mockProgressFill.style.width = '0%';
      return;
    }

    el.timerDigits.textContent = formatMMSS(remSec);
    el.timerDigits.classList.toggle('warn', remSec <= 5 && remSec > 3);
    el.timerDigits.classList.toggle('danger', remSec <= 3);

    const pctLeft = session.phaseTotalMs > 0 ? Math.max(0, Math.min(100, (session.remainingMs / session.phaseTotalMs) * 100)) : 0;
    el.itemBarFill.style.width = `${pctLeft}%`;
    el.itemBarFill.style.background =
      remSec <= 3 ? 'var(--danger)' : remSec <= 5 ? 'var(--warn)' : 'var(--accent)';

    const overallPct = ((session.index + (1 - pctLeft / 100)) / session.items.length) * 100;
    el.mockProgressFill.style.width = `${Math.min(100, overallPct)}%`;
    el.mockTotalRemaining.textContent = `Total ${formatMMSS(calcRemainingTotalMs() / 1000)}`;
  }

  function tickLoop() {
    if (!session.active) return;
    if (!session.paused) {
      const now = performance.now();
      session.remainingMs = Math.max(0, session.targetEndMs - now);
      updateMockProgressUI();
      if (session.remainingMs <= 0) {
        advanceStep();
        if (session.paused) session.targetEndMs = performance.now() + session.remainingMs;
      }
    }
    session.rafId = requestAnimationFrame(tickLoop);
  }

  function startTicker() {
    cancelAnimationFrame(session.rafId);
    session.rafId = requestAnimationFrame(tickLoop);
  }

  function togglePause() {
    if (!session.active) return;
    session.paused = !session.paused;
    if (!session.paused) {
      session.targetEndMs = performance.now() + session.remainingMs;
      el.btnPauseResume.textContent = 'Pause';
    } else {
      el.btnPauseResume.textContent = 'Resume';
    }
  }

  function finishMock(completedAll) {
    session.active = false;
    cancelAnimationFrame(session.rafId);
    const elapsedSec = Math.round((performance.now() - session.startedAt) / 1000);

    if (completedAll) playCue('done');

    const unit = session.mode === 'wat' ? 'word' : session.mode === 'srt' ? 'situation' : 'slide';
    const doneCount = completedAll ? session.items.length : session.index + 1;
    el.doneTitle.textContent = completedAll ? `${session.mode.toUpperCase()} Session Complete` : `${session.mode.toUpperCase()} Session Ended`;
    el.doneStats.textContent = `${doneCount} of ${session.items.length} ${unit}${session.items.length === 1 ? '' : 's'} · Elapsed ${formatDurationLabel(elapsedSec)}`;

    // Populate Review List
    el.reviewList.innerHTML = '';
    session.items.forEach((item, i) => {
      const row = document.createElement('div');
      row.className = 'review-item';

      const idx = document.createElement('span');
      idx.className = 'review-idx';
      idx.textContent = `#${i + 1}`;
      row.appendChild(idx);

      if (session.mode === 'tat') {
        if (item.type === 'blank') {
          const span = document.createElement('span');
          span.textContent = 'Blank Slide (Free Story)';
          row.appendChild(span);
        } else {
          const thumb = document.createElement('img');
          thumb.className = 'review-thumb';
          thumb.src = item.dataUrl;
          thumb.alt = item.name;
          const span = document.createElement('span');
          span.textContent = item.name;
          row.append(thumb, span);
        }
      } else {
        const span = document.createElement('span');
        span.textContent = item;
        row.appendChild(span);
      }

      el.reviewList.appendChild(row);
    });

    el.reviewDetails.open = false;
    switchView('done');
  }

  // ── Event Wiring ───────────────────────────────────────────────────────────
  function bindEvents() {
    // Delegated MW2019-style UI hover & click sound effects
    const UI_CONTROL_SELECTOR = '.mode-tab, .pill-btn, .preset-btn, .stepper-btn, .icon-btn, .ctrl-btn, .start-btn, .ocr-dropzone';
    let lastHoveredNode = null;

    document.addEventListener('pointerover', (e) => {
      const target = e.target && e.target.closest && e.target.closest(UI_CONTROL_SELECTOR);
      if (target && target !== lastHoveredNode && !target.disabled) {
        lastHoveredNode = target;
        playUiSound('hover');
      } else if (!target) {
        lastHoveredNode = null;
      }
    });

    document.addEventListener('click', (e) => {
      const target = e.target && e.target.closest && e.target.closest(UI_CONTROL_SELECTOR);
      if (!target || target.disabled) return;
      if (target.id === 'btnStartMock' || target.id === 'btnRunAgain' || target.id === 'btnLoadSample' || target.id === 'btnLoadSrtSample' || target.id === 'btnLoadSampleTat') {
        playUiSound('confirm');
      } else if (target.classList.contains('danger-ghost') || target.classList.contains('ctrl-danger')) {
        playUiSound('back');
      } else {
        playUiSound('click');
      }
    });

    // Mode switching
    el.modeTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        state.mode = tab.dataset.mode;
        saveState();
        renderSetup();
      });
    });

    // Sound & Theme toggles
    const toggleSound = () => {
      state.options.sound = !state.options.sound;
      saveState();
      applyThemeAndSoundUI();
    };
    el.btnSoundToggle.addEventListener('click', toggleSound);
    el.btnMockMute.addEventListener('click', toggleSound);

    el.btnThemeToggle.addEventListener('click', () => {
      state.options.theme = state.options.theme === 'dark' ? 'light' : 'dark';
      saveState();
      applyThemeAndSoundUI();
    });

    // Textarea live editing
    el.itemsTextarea.addEventListener('input', () => {
      if (state.mode === 'wat') state.watText = el.itemsTextarea.value;
      else if (state.mode === 'srt') state.srtText = el.itemsTextarea.value;
      saveState();
      updateCountsAndCta();
    });

    // Quick actions (WAT / SRT)
    el.btnLoadSample.addEventListener('click', loadWatSelection);

    el.srtCandidatePills.forEach((pill) => {
      pill.addEventListener('click', () => {
        state.srtCandidate = pill.dataset.candidate;
        renderSrtSetOptions();
        loadSrtCandidate(pill.dataset.candidate, true);
      });
    });

    el.btnLoadSrtSample.addEventListener('click', () => {
      loadSrtCandidate(state.srtCandidate, true);
    });

    el.srtSampleSelect.addEventListener('change', () => {
      state.srtSampleSet = el.srtSampleSelect.value;
      saveState();
      loadSrtCandidate(state.srtCandidate, true);
    });

    el.btnClearItems.addEventListener('click', () => {
      if (state.mode === 'wat') {
        state.watText = '';
        state.rawOcr.wat = '';
      } else {
        state.srtText = '';
        state.rawOcr.srt = '';
      }
      saveState();
      renderSetup();
    });

    el.btnToggleRawOcr.addEventListener('click', () => {
      el.rawOcrBox.classList.toggle('hidden');
    });

    el.btnReparseRaw.addEventListener('click', () => {
      const raw = el.rawOcrTextarea.value;
      const mode = state.mode === 'srt' ? 'srt' : 'wat';
      state.rawOcr[mode] = raw;
      const parsed = mode === 'wat' ? parseWatText(raw) : parseSrtText(raw);
      if (mode === 'wat') state.watText = parsed.join('\n');
      else state.srtText = parsed.join('\n');
      saveState();
      renderSetup();
      showToast(`Parsed ${parsed.length} items from raw OCR.`);
    });

    // OCR Dropzone (Click + Drag/Drop)
    el.ocrDropzone.addEventListener('click', () => {
      if (!ocrBusy) el.ocrFileInput.click();
    });
    el.ocrDropzone.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && !ocrBusy) {
        e.preventDefault();
        el.ocrFileInput.click();
      }
    });
    el.ocrFileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files.length) runOcrOnFiles(e.target.files);
    });
    ['dragenter', 'dragover'].forEach((evt) => {
      el.ocrDropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        el.ocrDropzone.classList.add('dragover');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      el.ocrDropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        el.ocrDropzone.classList.remove('dragover');
      });
    });
    el.ocrDropzone.addEventListener('drop', (e) => {
      if (e.dataTransfer && e.dataTransfer.files.length) {
        runOcrOnFiles(e.dataTransfer.files);
      }
    });

    // TAT Dropzone
    el.tatDropzone.addEventListener('click', () => el.tatFileInput.click());
    el.tatDropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        el.tatFileInput.click();
      }
    });
    el.tatFileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files.length) readFilesAsTatSlides(e.target.files);
    });
    ['dragenter', 'dragover'].forEach((evt) => {
      el.tatDropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        el.tatDropzone.classList.add('dragover');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      el.tatDropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        el.tatDropzone.classList.remove('dragover');
      });
    });
    el.tatDropzone.addEventListener('drop', (e) => {
      if (e.dataTransfer && e.dataTransfer.files.length) {
        readFilesAsTatSlides(e.dataTransfer.files);
      }
    });

    el.btnLoadSampleTat.addEventListener('click', loadTatSampleSet);
    el.btnClearTat.addEventListener('click', () => {
      state.tatImages = [];
      renderSetup();
    });

    // Global paste image support (Ctrl+V screenshot into OCR or TAT!)
    document.addEventListener('paste', (e) => {
      if (session.active || el.viewSetup.classList.contains('hidden')) return;
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      const imageFiles = [];
      for (const item of items) {
        if (item.type && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) imageFiles.push(f);
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault();
        if (state.mode === 'tat') readFilesAsTatSlides(imageFiles);
        else runOcrOnFiles(imageFiles);
      }
    });

    // Timing steppers
    el.btnTimeMinus.addEventListener('click', () => {
      if (state.mode === 'wat') state.timing.watSec = Math.max(3, state.timing.watSec - 1);
      else state.timing.srtSec = Math.max(5, state.timing.srtSec - 5);
      saveState();
      renderSetup();
    });
    el.btnTimePlus.addEventListener('click', () => {
      if (state.mode === 'wat') state.timing.watSec = Math.min(60, state.timing.watSec + 1);
      else state.timing.srtSec = Math.min(180, state.timing.srtSec + 5);
      saveState();
      renderSetup();
    });

    el.btnTatObsMinus.addEventListener('click', () => {
      state.timing.tatObserveSec = Math.max(5, state.timing.tatObserveSec - 5);
      saveState();
      renderSetup();
    });
    el.btnTatObsPlus.addEventListener('click', () => {
      state.timing.tatObserveSec = Math.min(120, state.timing.tatObserveSec + 5);
      saveState();
      renderSetup();
    });
    el.btnTatWriteMinus.addEventListener('click', () => {
      state.timing.tatWriteSec = Math.max(0, state.timing.tatWriteSec - 30);
      saveState();
      renderSetup();
    });
    el.btnTatWritePlus.addEventListener('click', () => {
      state.timing.tatWriteSec = Math.min(600, state.timing.tatWriteSec + 30);
      saveState();
      renderSetup();
    });
    el.tatPresetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const [obs, wr] = btn.dataset.tatPreset.split(',').map(Number);
        state.timing.tatObserveSec = obs;
        state.timing.tatWriteSec = wr;
        saveState();
        renderSetup();
      });
    });

    // Options checkboxes
    el.chkShuffle.addEventListener('change', () => {
      state.options.shuffle = el.chkShuffle.checked;
      saveState();
    });
    el.chkReadyCountdown.addEventListener('change', () => {
      state.options.readyCountdown = el.chkReadyCountdown.checked;
      saveState();
    });
    el.chkHideTimer.addEventListener('change', () => {
      state.options.hideTimer = el.chkHideTimer.checked;
      saveState();
      applyTimerVisibilityUI();
    });
    el.chkBlankSlide.addEventListener('change', () => {
      state.options.blankSlide = el.chkBlankSlide.checked;
      saveState();
      updateCountsAndCta();
    });
    el.chkGrayscale.addEventListener('change', () => {
      state.options.grayscale = el.chkGrayscale.checked;
      saveState();
    });

    // Mock controls
    el.btnStartMock.addEventListener('click', startMock);
    el.btnPauseResume.addEventListener('click', togglePause);
    el.btnToggleTimer.addEventListener('click', toggleHideTimer);
    el.btnNextItem.addEventListener('click', () => {
      if (!session.active) return;
      advanceStep();
      if (session.paused) session.targetEndMs = performance.now() + session.remainingMs;
    });
    el.btnPrevItem.addEventListener('click', () => {
      if (!session.active) return;
      stepBack();
      if (session.paused) session.targetEndMs = performance.now() + session.remainingMs;
    });
    el.btnExitMock.addEventListener('click', () => finishMock(false));

    // Done actions
    el.btnRunAgain.addEventListener('click', startMock);
    el.btnBackSetup.addEventListener('click', () => {
      switchView('setup');
      renderSetup();
    });

    // Keyboard shortcuts during active mock
    document.addEventListener('keydown', (e) => {
      if (!session.active) return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePause();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        advanceStep();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepBack();
      } else if (e.key === 'm' || e.key === 'M') {
        toggleSound();
      } else if (e.key === 't' || e.key === 'T') {
        toggleHideTimer();
      } else if (e.key === 'Escape') {
        finishMock(false);
      }
    });
  }

  // ── Dynamic Morphing Topographic Lines & Soft Line-Only Pointer Gradient ───
  function initTacticalBackground() {
    const canvas = document.getElementById('tacticalBgCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const gridCanvas = document.createElement('canvas');
    const gridCtx = gridCanvas.getContext('2d');

    let w = 0;
    let h = 0;
    let dpr = 1;
    let cols = 0;
    let rows = 0;
    let field = new Float32Array(0);
    let segments = [];
    let pointerActive = false;
    let targetX = -999;
    let targetY = -999;
    let curX = -999;
    let curY = -999;
    let pulse = null; // { x, y, start }
    let bgRafId = null;
    let phase = 0;
    let lastFrameAt = 0;
    let lastGeoAt = 0;

    const LEVELS = [0.16, 0.23, 0.3, 0.37, 0.44, 0.51, 0.58, 0.65, 0.72, 0.79, 0.86];
    const CELL = 14;
    const GRID_STEP = 64;
    const TERRAIN_SCALE = 280;

    function terrainHeight(nx, ny, t) {
      const v1 = Math.sin(nx * 2.3 + t * 0.65) * Math.cos(ny * 2.0 - t * 0.52);
      const v2 = 0.54 * Math.sin(nx * 5.1 - ny * 4.5 + t * 1.05);
      const v3 = 0.32 * Math.cos(nx * 9.4 + ny * 8.2 - t * 0.82);
      const v4 = 0.16 * Math.sin(nx * 16.2 - ny * 14.4 + t * 1.35);
      const raw = (v1 + v2 + v3 + v4 + 2.02) / 4.04;
      return raw < 0 ? 0 : raw > 1 ? 1 : raw;
    }

    function interp(p1, p2, v1, v2, lvl) {
      const denom = v2 - v1;
      const t = denom > -1e-6 && denom < 1e-6 ? 0.5 : (lvl - v1) / denom;
      return p1 + t * (p2 - p1);
    }

    function buildGeometry(t) {
      if (cols < 2 || rows < 2) return;
      for (let r = 0; r < rows; r++) {
        const ny = (r * CELL) / TERRAIN_SCALE;
        const rowOffset = r * cols;
        for (let c = 0; c < cols; c++) {
          const nx = (c * CELL) / TERRAIN_SCALE;
          field[rowOffset + c] = terrainHeight(nx, ny, t);
        }
      }

      segments = [];
      for (let r = 0; r < rows - 1; r++) {
        const y0 = r * CELL;
        const y1 = y0 + CELL;
        const rowOffset = r * cols;
        const nextOffset = rowOffset + cols;
        for (let c = 0; c < cols - 1; c++) {
          const x0 = c * CELL;
          const x1 = x0 + CELL;
          const a = field[rowOffset + c];
          const b = field[rowOffset + c + 1];
          const d = field[nextOffset + c];
          const cc = field[nextOffset + c + 1];
          const minV = a < b ? (a < cc ? (a < d ? a : d) : (cc < d ? cc : d)) : (b < cc ? (b < d ? b : d) : (cc < d ? cc : d));
          const maxV = a > b ? (a > cc ? (a > d ? a : d) : (cc > d ? cc : d)) : (b > cc ? (b > d ? b : d) : (cc > d ? cc : d));

          for (let li = 0; li < LEVELS.length; li++) {
            const lvl = LEVELS[li];
            if (lvl < minV || lvl > maxV) continue;

            const ab = (a >= lvl) !== (b >= lvl);
            const bc = (b >= lvl) !== (cc >= lvl);
            const cd = (cc >= lvl) !== (d >= lvl);
            const da = (d >= lvl) !== (a >= lvl);
            if (!ab && !bc && !cd && !da) continue;

            const pts = [];
            if (ab) pts.push(interp(x0, x1, a, b, lvl), y0);
            if (bc) pts.push(x1, interp(y0, y1, b, cc, lvl));
            if (cd) pts.push(interp(x1, x0, cc, d, lvl), y1);
            if (da) pts.push(x0, interp(y1, y0, d, a, lvl));

            for (let p = 0; p + 3 < pts.length; p += 4) {
              const xA = pts[p];
              const yA = pts[p + 1];
              const xB = pts[p + 2];
              const yB = pts[p + 3];
              segments.push({
                x1: xA,
                y1: yA,
                x2: xB,
                y2: yB,
                mx: (xA + xB) * 0.5,
                my: (yA + yB) * 0.5,
                major: li % 3 === 1
              });
            }
          }
        }
      }
    }

    function renderGridOffscreen() {
      const isLight = state.options.theme === 'light';
      const rgb = isLight ? '44, 122, 59' : '92, 214, 105';

      gridCanvas.width = Math.max(1, Math.floor(w * dpr));
      gridCanvas.height = Math.max(1, Math.floor(h * dpr));
      gridCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      gridCtx.clearRect(0, 0, w, h);

      gridCtx.strokeStyle = `rgba(${rgb}, ${isLight ? 0.045 : 0.035})`;
      gridCtx.lineWidth = 1;
      gridCtx.beginPath();
      for (let x = GRID_STEP; x < w; x += GRID_STEP) {
        gridCtx.moveTo(x + 0.5, 0);
        gridCtx.lineTo(x + 0.5, h);
      }
      for (let y = GRID_STEP; y < h; y += GRID_STEP) {
        gridCtx.moveTo(0, y + 0.5);
        gridCtx.lineTo(w, y + 0.5);
      }
      gridCtx.stroke();

      gridCtx.strokeStyle = `rgba(${rgb}, ${isLight ? 0.12 : 0.1})`;
      gridCtx.beginPath();
      for (let x = GRID_STEP; x < w; x += GRID_STEP) {
        for (let y = GRID_STEP; y < h; y += GRID_STEP) {
          gridCtx.moveTo(x - 3, y + 0.5);
          gridCtx.lineTo(x + 4, y + 0.5);
          gridCtx.moveTo(x + 0.5, y - 3);
          gridCtx.lineTo(x + 0.5, y + 4);
        }
      }
      gridCtx.stroke();
    }

    function drawFrame(now) {
      bgRafId = null;
      if (!lastFrameAt) lastFrameAt = now;
      const dt = Math.min(0.08, Math.max(0, (now - lastFrameAt) / 1000));
      lastFrameAt = now;

      if (!session.active && !document.hidden) {
        phase += dt * 0.15;
        if (now - lastGeoAt >= 36) {
          buildGeometry(phase);
          lastGeoAt = now;
        }
      }

      if (pointerActive && !session.active) {
        curX += (targetX - curX) * 0.18;
        curY += (targetY - curY) * 0.18;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(gridCanvas, 0, 0, w, h);

      const isLight = state.options.theme === 'light';
      const rgb = isLight ? '44, 122, 59' : '92, 214, 105';

      // Pulse wave parameters (applied ONLY to topology line intensities — never draws a circle)
      let waveR = -1;
      let waveAmp = 0;
      if (pulse && !session.active) {
        const age = (now - pulse.start) / 720;
        if (age < 1) {
          waveR = age * 260;
          waveAmp = (1 - age) * 0.9;
        } else {
          pulse = null;
        }
      }

      const hasPointer = pointerActive && !session.active;
      const invTwoSigmaSq = 1 / (2 * 115 * 115);
      const maxPtrDistSq = 310 * 310;

      // Bucket contour segments into soft line-intensity tiers (LINES ONLY — zero circle fills)
      const bandMinor = [];
      const bandMajor = [];
      const bandSoft = [];
      const bandMed = [];
      const bandHigh = [];

      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        let boost = 0;

        if (hasPointer) {
          const dx = seg.mx - curX;
          const dy = seg.my - curY;
          const dSq = dx * dx + dy * dy;
          if (dSq < maxPtrDistSq) {
            boost = Math.exp(-dSq * invTwoSigmaSq);
          }
        }

        if (waveR >= 0) {
          const wx = seg.mx - pulse.x;
          const wy = seg.my - pulse.y;
          const dist = Math.sqrt(wx * wx + wy * wy);
          const diff = dist - waveR;
          const wBoost = Math.exp(-(diff * diff) / (2 * 38 * 38)) * waveAmp;
          if (wBoost > boost) boost = wBoost;
        }

        if (boost > 0.68) bandHigh.push(seg);
        else if (boost > 0.38) bandMed.push(seg);
        else if (boost > 0.14) bandSoft.push(seg);
        else if (seg.major) bandMajor.push(seg);
        else bandMinor.push(seg);
      }

      function strokeBand(list, alpha, width) {
        if (list.length === 0) return;
        ctx.strokeStyle = `rgba(${rgb}, ${alpha})`;
        ctx.lineWidth = width;
        ctx.beginPath();
        for (let i = 0; i < list.length; i++) {
          const s = list[i];
          ctx.moveTo(s.x1, s.y1);
          ctx.lineTo(s.x2, s.y2);
        }
        ctx.stroke();
      }

      strokeBand(bandMinor, isLight ? 0.065 : 0.055, 1);
      strokeBand(bandMajor, isLight ? 0.11 : 0.095, 1.05);
      strokeBand(bandSoft, isLight ? 0.19 : 0.18, 1.1);
      strokeBand(bandMed, isLight ? 0.32 : 0.3, 1.2);
      strokeBand(bandHigh, isLight ? 0.48 : 0.44, 1.3);

      // Tactical 4-corner bracket reticle + live grid/elevation readout (zero circle/torch)
      if (hasPointer) {
        const r = 10;
        const arm = 4;
        ctx.strokeStyle = `rgba(${rgb}, ${isLight ? 0.48 : 0.45})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        // Top-left, top-right, bottom-left, bottom-right L-ticks
        ctx.moveTo(curX - r, curY - r + arm);
        ctx.lineTo(curX - r, curY - r);
        ctx.lineTo(curX - r + arm, curY - r);

        ctx.moveTo(curX + r - arm, curY - r);
        ctx.lineTo(curX + r, curY - r);
        ctx.lineTo(curX + r, curY - r + arm);

        ctx.moveTo(curX - r, curY + r - arm);
        ctx.lineTo(curX - r, curY + r);
        ctx.lineTo(curX - r + arm, curY + r);

        ctx.moveTo(curX + r - arm, curY + r);
        ctx.lineTo(curX + r, curY + r);
        ctx.lineTo(curX + r, curY + r - arm);

        // Micro center tick
        ctx.moveTo(curX - 3, curY);
        ctx.lineTo(curX + 3, curY);
        ctx.moveTo(curX, curY - 3);
        ctx.lineTo(curX, curY + 3);
        ctx.stroke();

        const elev = Math.round(terrainHeight(curX / TERRAIN_SCALE, curY / TERRAIN_SCALE, phase) * 850 + 120);
        ctx.fillStyle = `rgba(${rgb}, ${isLight ? 0.65 : 0.56})`;
        ctx.font = '400 10px "Share Tech Mono", monospace';
        ctx.fillText(
          `${String(Math.round(curX)).padStart(4, '0')}.${String(Math.round(curY)).padStart(4, '0')} +${elev}M`,
          curX + 16,
          curY - 8
        );
      }

      if (!session.active && !document.hidden) {
        scheduleBgFrame();
      }
    }

    function scheduleBgFrame() {
      if (!bgRafId) {
        bgRafId = requestAnimationFrame(drawFrame);
      }
    }

    function resize() {
      w = window.innerWidth;
      h = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      cols = Math.ceil(w / CELL) + 1;
      rows = Math.ceil(h / CELL) + 1;
      field = new Float32Array(cols * rows);
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      buildGeometry(phase);
      renderGridOffscreen();
      scheduleBgFrame();
    }

    rebuildTacticalBg = () => {
      if (w > 0 && h > 0) {
        renderGridOffscreen();
        scheduleBgFrame();
      }
    };

    window.addEventListener('resize', resize);

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !session.active) {
        lastFrameAt = performance.now();
        scheduleBgFrame();
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (session.active) return;
      targetX = e.clientX;
      targetY = e.clientY;
      if (!pointerActive) {
        curX = targetX;
        curY = targetY;
        pointerActive = true;
      }
      scheduleBgFrame();
    });

    window.addEventListener('pointerdown', (e) => {
      if (session.active) return;
      targetX = e.clientX;
      targetY = e.clientY;
      if (!pointerActive) {
        curX = targetX;
        curY = targetY;
        pointerActive = true;
      }
      pulse = { x: e.clientX, y: e.clientY, start: performance.now() };
      scheduleBgFrame();
    });

    document.addEventListener('mouseleave', () => {
      pointerActive = false;
    });

    resize();
  }

  // ── Init ───────────────────────────────────────────────────────────────────
  loadState();
  applyThemeAndSoundUI();
  initTacticalBackground();
  bindEvents();
  renderSetup();
})();
