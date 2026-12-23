/* ════════════════════════════════════════════════════════════════
   SÍMBOLOS HUB — Panel único de ajustes, Audio ambiente en bucle,
   PiP interactivo multi-pestaña y Modo bajo consumo CPU (Chromebook)
   ════════════════════════════════════════════════════════════════ */
(function() {
  if (window.__simbolosHubLoaded) return;
  window.__simbolosHubLoaded = true;

  const PAGE = location.pathname.includes('tools')
    ? 'tools'
    : location.pathname.includes('search')
      ? 'search'
      : 'simbolos';

  const IS_CHROMEBOOK = /\bCrOS\b/i.test(navigator.userAgent || '');
  const IS_IPAD_OR_IOS = /iPad|iPhone|iPod/i.test(navigator.userAgent || '')
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    || /CriOS/i.test(navigator.userAgent || '');
  const SUPPORTS_DOC_PIP = 'documentPictureInPicture' in window
    && typeof window.documentPictureInPicture?.requestWindow === 'function';
  const LS = {
    theme: 'sym_theme',
    glass: 'sym_glass_cfg',
    typo: 'sym_typo_cfg',
    eco: 'sym_eco_cfg',
    audio: 'sym_audio_cfg',
    pip: 'sym_pip_queue',
    fav: 'sym_favorites',
    hist: 'sym_history',
    cols: 'sym_collections',
    pad: 'sym_scratchpad',
    size: 'sym_size',
    compact: 'sym_compact',
    catFloat: 'catbar_float'
  };

  const DEFAULT_ECO = {
    enabled: false,
    noBlur: true,
    noAnim: true,
    lazyGrid: true,
    highContrast: false,
    dismissedCrOSHint: false
  };
  const DEFAULT_AUDIO = {
    volume: 0.35,
    muted: false,
    mode: 'file', // 'file' (/audio/calm-loop.wav) | 'breeze' (WebAudio soft noise)
    sleepMin: 0,
    autoPlay: false
  };
  const DEFAULT_GLASS = { blur: 24, alpha: 72, spec: 24, specular: true, orbs: true };
  const GLASS_PRESETS = {
    liquid: { blur: 24, alpha: 72, spec: 24, specular: true, orbs: true },
    frost:  { blur: 34, alpha: 62, spec: 32, specular: true, orbs: true },
    subtle: { blur: 14, alpha: 84, spec: 14, specular: false, orbs: true },
    solid:  { blur: 0,  alpha: 96, spec: 6,  specular: false, orbs: true }
  };
  const THEMES = [
    { id:'auto',   label:'Auto',    bg:'linear-gradient(135deg,#f4f2ee 50%,#08090f 50%)' },
    { id:'light',  label:'Claro',   bg:'#f4f2ee' },
    { id:'ocean',  label:'Océano',  bg:'#38bdf8' },
    { id:'forest', label:'Bosque',  bg:'#4ade80' },
    { id:'ember',  label:'Brasa',   bg:'#f97316' },
    { id:'violet', label:'Violeta', bg:'#a855f7' },
    { id:'mono',   label:'Mono',    bg:'#888888' }
  ];
  const SYM_FONTS = [
    { label:'Noto Sans Symbols', sub:'Predeterminada', val:'' },
    { label:'Noto Symbols 2',    sub:'Bloques ext.',   val:"'Noto Sans Symbols 2', 'Noto Sans Symbols', sans-serif" },
    { label:'Noto Math',         sub:'Operadores',     val:"'Noto Sans Math', 'Noto Sans Symbols', sans-serif" },
    { label:'STIX Two Math',     sub:'Editorial',      val:"'STIX Two Math', serif" },
    { label:'Plus Jakarta Sans', sub:'UI limpia',      val:"'Plus Jakarta Sans', 'Noto Sans', sans-serif" },
    { label:'Syne',              sub:'Display',        val:"'Syne', 'Plus Jakarta Sans', sans-serif" },
    { label:'DM Mono',           sub:'Código',         val:"'DM Mono', monospace" }
  ];

  function readJSON(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; }
  }
  function writeJSON(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }
  function escHtml(s) {
    return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  let ecoCfg   = Object.assign({}, DEFAULT_ECO, readJSON(LS.eco, {}));
  let audioCfg = Object.assign({}, DEFAULT_AUDIO, readJSON(LS.audio, {}));
  let glassCfg = Object.assign({}, DEFAULT_GLASS, readJSON(LS.glass, {}));
  let typoCfg  = Object.assign({ font: '', radius: 18, hideNames: false, spring: true }, readJSON(LS.typo, {}));
  let pipQueue = readJSON(LS.pip, null);
  if (!Array.isArray(pipQueue)) {
    pipQueue = [
      { sym: '→', cp: 0x2192, label: 'Flecha' },
      { sym: '✓', cp: 0x2713, label: 'Check' },
      { sym: '★', cp: 0x2605, label: 'Estrella' },
      { sym: '∞', cp: 0x221E, label: 'Infinito' },
      { sym: '∑', cp: 0x2211, label: 'Sumatorio' },
      { sym: '⚡', cp: 0x26A1, label: 'Rayo' }
    ];
    writeJSON(LS.pip, pipQueue);
  }

  const SYM_FONT_STACK = "'Noto Sans Symbols', 'Noto Sans Symbols 2', 'Noto Sans Math', 'Noto Music', 'Noto Emoji', 'Noto Sans', 'Plus Jakarta Sans', sans-serif";

  /* ── BROADCAST CHANNEL (multi-tab PiP & state sync) ── */
  const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('simbolos-hub-v1') : null;
  let lastFocusedField = null;

  document.addEventListener('focusin', e => {
    const t = e.target;
    if (!t) return;
    const isInput = (t.tagName === 'INPUT' && !['range','checkbox','radio','file','button','submit','color'].includes(t.type))
      || t.tagName === 'TEXTAREA'
      || t.isContentEditable;
    if (isInput && !t.closest('#sp-overlay') && !t.closest('#hub-pip-dock')) {
      lastFocusedField = t;
    }
  });

  function insertTextIntoField(text, field) {
    if (!field || !field.isConnected) return false;
    try {
      if (field.isContentEditable) {
        field.focus();
        document.execCommand('insertText', false, text);
        field.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      }
      const start = typeof field.selectionStart === 'number' ? field.selectionStart : field.value.length;
      const end   = typeof field.selectionEnd === 'number' ? field.selectionEnd : field.value.length;
      const val   = field.value || '';
      field.value = val.slice(0, start) + text + val.slice(end);
      const next = start + text.length;
      field.setSelectionRange?.(next, next);
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new Event('change', { bubbles: true }));
      field.focus();
      return true;
    } catch { return false; }
  }

  function copySilent(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }
  function fallbackCopy(text) {
    const prev = document.activeElement;
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.contentEditable = 'true';
      ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;font-size:16px';
      document.body.appendChild(ta);
      ta.focus({ preventScroll: true });
      ta.select();
      try { ta.setSelectionRange(0, 999999); } catch {}
      document.execCommand('copy');
      document.body.removeChild(ta);
      if (prev && prev !== ta && prev.isConnected && typeof prev.focus === 'function') {
        try { prev.focus({ preventScroll: true }); } catch {}
      }
    } catch {}
  }

  let toastTimer = null;
  function hubToast(msg) {
    let el = document.getElementById('hub-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'hub-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
  }

  /* ── INJECT CSS ── */
  const hubStyle = document.createElement('style');
  hubStyle.id = 'simbolos-hub-styles';
  hubStyle.textContent = `
    /* Hide old floating triggers & old dropdowns replaced by single panel */
    #drawer-fab { display: none !important; }
    .lg-menu-wrap#hdr-menu-wrap,
    .lg-menu-wrap#cat-menu-wrap,
    .lg-menu-wrap#view-menu-wrap,
    .lg-menu-wrap#theme-menu-wrap,
    .lg-menu-wrap#tools-hdr-menu-wrap,
    #toolbar-extra { display: none !important; }

    /* Single Settings trigger button */
    #hub-settings-btn {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 8px 14px;
      border-radius: 11px;
      border: 1.5px solid var(--border);
      background: color-mix(in srgb, var(--surface) 84%, transparent);
      color: var(--text);
      font-family: 'Plus Jakarta Sans', 'Syne', sans-serif;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
      min-height: 38px;
      transition: border-color .15s, background .15s, color .15s, transform .15s;
    }
    #hub-settings-btn:hover {
      border-color: var(--accent);
      color: var(--accent);
      background: color-mix(in srgb, var(--accent) 10%, var(--surface));
    }
    #hub-settings-btn .hub-badge-count {
      font-family: 'DM Mono', monospace;
      font-size: 10.5px;
      opacity: .72;
      font-variant-numeric: tabular-nums;
    }

    /* Quick inline bar indicators (minimal, zero dropdown menus) */
    #hub-inline-strip {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .hub-quick-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: color-mix(in srgb, var(--surface) 78%, transparent);
      color: var(--text2);
      font-family: 'Plus Jakarta Sans', 'Syne', sans-serif;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      min-height: 34px;
      transition: border-color .15s, color .15s, background .15s;
    }
    .hub-quick-btn:hover, .hub-quick-btn.active {
      border-color: var(--accent);
      color: var(--accent);
      background: color-mix(in srgb, var(--accent) 10%, var(--surface));
    }

    /* ── UNIFIED SETTINGS PANEL ── */
    #sp-overlay {
      position: fixed;
      inset: 0;
      z-index: 85000;
      background: rgba(0, 0, 0, 0.52);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    #sp-overlay.open { display: flex; }

    #sp-dialog {
      width: 100%;
      max-width: 920px;
      height: min(86vh, 690px);
      display: grid;
      grid-template-columns: 220px minmax(0, 1fr);
      border-radius: 22px;
      overflow: hidden;
      background: color-mix(in srgb, var(--surface) calc(var(--lg-alpha, 0.72) * 100%), transparent);
      backdrop-filter: blur(var(--lg-blur, 24px)) saturate(var(--lg-sat, 190%));
      -webkit-backdrop-filter: blur(var(--lg-blur, 24px)) saturate(var(--lg-sat, 190%));
      border: 1px solid color-mix(in srgb, var(--border) 68%, rgba(255,255,255,var(--lg-spec, 0.24)));
      box-shadow: 0 28px 80px rgba(0,0,0,0.42), inset 0 1px 0 rgba(255,255,255,var(--lg-spec, 0.24));
      font-family: 'Plus Jakarta Sans', 'Syne', sans-serif;
      color: var(--text);
    }

    .sp-rail {
      background: color-mix(in srgb, var(--bg2) 82%, transparent);
      border-right: 1px solid var(--border);
      padding: 18px 12px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      overflow-y: auto;
    }
    .sp-brand {
      font-family: 'Syne', 'Plus Jakarta Sans', sans-serif;
      font-size: 16px;
      font-weight: 800;
      letter-spacing: -0.4px;
      padding: 2px 10px 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      color: var(--text);
    }
    .sp-brand small {
      font-family: 'DM Mono', monospace;
      font-size: 10px;
      font-weight: 500;
      color: var(--text3);
    }
    .sp-nav-btn {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 11px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--text2);
      font-family: 'Plus Jakarta Sans', sans-serif;
      font-size: 13px;
      font-weight: 600;
      text-align: left;
      cursor: pointer;
      white-space: nowrap;
      transition: background .14s, color .14s, border-color .14s;
    }
    .sp-nav-btn:hover { background: color-mix(in srgb, var(--surface) 65%, transparent); color: var(--text); }
    .sp-nav-btn.active {
      background: color-mix(in srgb, var(--accent) 14%, var(--surface));
      border-color: color-mix(in srgb, var(--accent) 32%, transparent);
      color: var(--accent);
    }
    .sp-rail-foot {
      margin-top: auto;
      padding-top: 12px;
      border-top: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 11px;
      color: var(--text3);
      padding-left: 10px;
      padding-right: 10px;
    }

    .sp-main {
      display: flex;
      flex-direction: column;
      min-width: 0;
      min-height: 0;
    }
    .sp-head {
      padding: 16px 22px;
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .sp-head-title {
      font-family: 'Syne', 'Plus Jakarta Sans', sans-serif;
      font-size: 18px;
      font-weight: 800;
      letter-spacing: -0.3px;
    }
    .sp-close {
      width: 36px; height: 36px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--surface2);
      color: var(--text2);
      font-size: 15px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .sp-close:hover { border-color: var(--accent); color: var(--accent); }

    .sp-body {
      flex: 1;
      overflow-y: auto;
      padding: 20px 22px 26px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .sp-pane { display: none; flex-direction: column; gap: 18px; }
    .sp-pane.active { display: flex; }

    .sp-group { display: flex; flex-direction: column; gap: 10px; }
    .sp-group-title {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text2);
      letter-spacing: 0.2px;
    }
    .sp-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      gap: 8px;
    }
    .sp-grid-2 {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 10px;
    }
    .sp-action {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 13px;
      border-radius: 11px;
      border: 1px solid var(--border);
      background: var(--bg2);
      color: var(--text);
      text-decoration: none;
      font-family: 'Plus Jakarta Sans', sans-serif;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      text-align: left;
      transition: border-color .14s, color .14s, background .14s;
      min-height: 40px;
    }
    .sp-action:hover, .sp-action.active {
      border-color: var(--accent);
      color: var(--accent);
      background: color-mix(in srgb, var(--accent) 10%, var(--surface));
    }
    .sp-action small {
      font-family: 'DM Mono', monospace;
      font-size: 10px;
      color: var(--text3);
      font-weight: 500;
      white-space: nowrap;
    }
    .sp-action.danger { color: var(--red, #dc2626); border-color: color-mix(in srgb, var(--red, #dc2626) 35%, var(--border)); }
    .sp-action.danger:hover { background: color-mix(in srgb, var(--red, #dc2626) 12%, transparent); }
    .sp-action.primary {
      background: var(--accent);
      border-color: var(--accent);
      color: #fff;
      justify-content: center;
    }
    .sp-action.primary:hover { filter: brightness(1.08); color: #fff; }

    .sp-toggle-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      padding: 12px 14px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--bg2);
    }
    .sp-toggle-info { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .sp-toggle-info strong { font-size: 13px; font-weight: 700; color: var(--text); }
    .sp-toggle-info span { font-size: 11.5px; color: var(--text2); line-height: 1.4; }
    .sp-switch {
      position: relative;
      width: 44px;
      height: 24px;
      border-radius: 99px;
      border: 1px solid var(--border2, var(--border));
      background: var(--surface2);
      cursor: pointer;
      flex-shrink: 0;
      transition: background .16s, border-color .16s;
    }
    .sp-switch::after {
      content: '';
      position: absolute;
      top: 2px; left: 2px;
      width: 18px; height: 18px;
      border-radius: 50%;
      background: var(--text2);
      transition: transform .16s, background .16s;
    }
    .sp-switch[aria-checked="true"] {
      background: var(--accent);
      border-color: var(--accent);
    }
    .sp-switch[aria-checked="true"]::after {
      transform: translateX(20px);
      background: #fff;
    }

    .sp-slider-row {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 8px 12px;
      border-radius: 11px;
      border: 1px solid var(--border);
      background: var(--bg2);
    }
    .sp-slider-row label { font-size: 12px; font-weight: 600; color: var(--text2); min-width: 105px; }
    .sp-slider-row input[type="range"] { flex: 1; accent-color: var(--accent); cursor: pointer; }
    .sp-slider-row output {
      font-family: 'DM Mono', monospace;
      font-size: 11.5px;
      color: var(--accent);
      min-width: 44px;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }

    .sp-swatches { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
    .sp-swatch {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 6px 11px;
      border-radius: 10px;
      border: 1.5px solid var(--border);
      background: var(--bg2);
      color: var(--text);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .sp-swatch.active { border-color: var(--accent); color: var(--accent); }
    .sp-swatch i {
      width: 14px; height: 14px; border-radius: 50%;
      border: 1px solid rgba(255,255,255,0.28);
      display: inline-block;
    }

    .sp-input, .sp-textarea {
      width: 100%;
      padding: 9px 12px;
      border-radius: 10px;
      border: 1.5px solid var(--border);
      background: var(--bg2);
      color: var(--text);
      font-family: 'Plus Jakarta Sans', sans-serif;
      font-size: 13px;
      outline: none;
    }
    .sp-input:focus, .sp-textarea:focus { border-color: var(--accent); }
    .sp-textarea { font-family: ${SYM_FONT_STACK}; font-size: 18px; min-height: 76px; resize: vertical; }

    .sp-notice {
      padding: 11px 14px;
      border-radius: 11px;
      border: 1px solid color-mix(in srgb, var(--accent) 35%, var(--border));
      background: color-mix(in srgb, var(--accent) 8%, var(--bg2));
      font-size: 12.5px;
      color: var(--text);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }

    .sp-jump-list {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(145px, 1fr));
      gap: 6px;
      max-height: 220px;
      overflow-y: auto;
      padding-right: 4px;
    }

    /* Audio card */
    .sp-audio-bar {
      width: 100%;
      height: 6px;
      border-radius: 99px;
      background: var(--surface2);
      overflow: hidden;
    }
    .sp-audio-fill {
      height: 100%;
      width: 0%;
      background: var(--accent);
      transition: width .25s linear;
    }

    /* PiP symbol list inside Settings Panel */
    .sp-pip-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(106px, 1fr));
      gap: 8px;
    }
    .sp-pip-card {
      background: var(--bg2);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 10px 8px 8px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      position: relative;
    }
    .sp-pip-glyph {
      font-family: ${SYM_FONT_STACK};
      font-size: 30px;
      line-height: 1.1;
      min-height: 36px;
      display: flex;
      align-items: center;
      justify-content: center;
      word-break: break-word;
      text-align: center;
    }
    .sp-pip-label {
      font-size: 10px;
      color: var(--text2);
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .sp-pip-ins {
      width: 100%;
      padding: 5px 6px;
      border-radius: 8px;
      border: none;
      background: var(--accent);
      color: #fff;
      font-family: 'Plus Jakarta Sans', sans-serif;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
    }
    .sp-pip-ins:hover { filter: brightness(1.1); }
    .sp-pip-del {
      position: absolute;
      top: 4px; right: 4px;
      width: 20px; height: 20px;
      border-radius: 6px;
      border: none;
      background: transparent;
      color: var(--text3);
      font-size: 11px;
      cursor: pointer;
    }
    .sp-pip-del:hover { color: var(--red, #dc2626); background: var(--surface2); }

    /* Fallback floating PiP dock (when Document PiP is unavailable or blocked) */
    #hub-pip-dock {
      position: fixed;
      right: 18px;
      bottom: 84px;
      width: 292px;
      max-width: calc(100vw - 24px);
      max-height: 62vh;
      display: none;
      flex-direction: column;
      border-radius: 16px;
      z-index: 84000;
      background: color-mix(in srgb, var(--surface) 92%, transparent);
      backdrop-filter: blur(18px) saturate(160%);
      -webkit-backdrop-filter: blur(18px) saturate(160%);
      border: 1px solid var(--border);
      box-shadow: 0 20px 50px rgba(0,0,0,0.4);
      overflow: hidden;
      font-family: 'Plus Jakarta Sans', sans-serif;
      color: var(--text);
    }
    #hub-pip-dock.open { display: flex; }
    .hub-pip-hdr {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 9px 12px;
      background: var(--bg2);
      border-bottom: 1px solid var(--border);
      cursor: move;
      user-select: none;
      -webkit-user-select: none;
      touch-action: none;
      font-size: 12px;
      font-weight: 700;
    }
    .hub-pip-body {
      padding: 10px;
      overflow-y: auto;
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 7px;
    }
    .hub-pip-foot {
      padding: 8px 10px;
      border-top: 1px solid var(--border);
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }

    /* Pomodoro readout */
    .sp-pomo-time {
      font-family: 'DM Mono', monospace;
      font-size: 36px;
      font-weight: 600;
      color: var(--accent);
      font-variant-numeric: tabular-nums;
      letter-spacing: -1px;
    }

    /* Selection mode banner */
    body.hub-select-mode .box {
      outline: 1.5px dashed color-mix(in srgb, var(--accent) 55%, transparent);
      outline-offset: -2px;
    }
    body.hub-high-contrast {
      filter: contrast(1.16);
    }

    /* ── CHROMEBOOK / LOW-CPU ECO MODE ── */
    body.eco-mode .orb,
    body.eco-mode .stars,
    body.eco-mode::before,
    body.eco-mode::after {
      display: none !important;
      animation: none !important;
    }
    body.eco-mode.eco-no-blur,
    body.eco-mode.eco-no-blur *,
    body.eco-mode.eco-no-blur *::before,
    body.eco-mode.eco-no-blur *::after {
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
    }
    body.eco-mode.eco-no-blur .box,
    body.eco-mode.eco-no-blur #sp-dialog,
    body.eco-mode.eco-no-blur #hub-pip-dock,
    body.eco-mode.eco-no-blur #drawer-sheet,
    body.eco-mode.eco-no-blur #ai-chat-card,
    body.eco-mode.eco-no-blur .modal-card,
    body.eco-mode.eco-no-blur .search-popup-card,
    body.eco-mode.eco-no-blur header,
    body.eco-mode.eco-no-blur .tabs-wrap.catbar-floating,
    body.eco-mode.eco-no-blur #pwa-float-tabs {
      background: var(--surface) !important;
      box-shadow: 0 2px 6px rgba(0,0,0,0.14) !important;
    }
    body.eco-mode.eco-no-anim *,
    body.eco-mode.eco-no-anim *::before,
    body.eco-mode.eco-no-anim *::after {
      animation: none !important;
      transition: none !important;
      scroll-behavior: auto !important;
    }
    body.eco-mode.eco-no-anim .box:hover,
    body.eco-mode.eco-no-anim button:hover {
      transform: none !important;
    }
    body.eco-mode.eco-no-anim .box::after { display: none !important; }
    body.eco-mode.eco-lazy-grid .subtab-content,
    body.eco-mode.eco-lazy-grid .grid .box {
      content-visibility: auto;
      contain-intrinsic-size: 130px 156px;
    }

    /* Pin-to-PiP micro button on symbol cards */
    .pip-pin-btn {
      position: absolute;
      top: 6px;
      left: 6px;
      width: 22px;
      height: 22px;
      border-radius: 6px;
      border: none;
      background: transparent;
      color: var(--text3);
      font-size: 11px;
      line-height: 1;
      cursor: pointer;
      opacity: 0.45;
      z-index: 2;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: opacity .15s, color .15s, background .15s;
    }
    .box:hover .pip-pin-btn, .pip-pin-btn.pinned, .pip-pin-btn:focus-visible { opacity: 1; }
    .pip-pin-btn:hover { background: var(--accent-lo); color: var(--accent); }
    .pip-pin-btn.pinned { color: var(--accent); background: var(--accent-lo); }
    @media (pointer: coarse) {
      .pip-pin-btn { width: 26px; height: 26px; font-size: 12px; opacity: 0.72; }
    }

    /* Toast */
    #hub-toast {
      position: fixed;
      bottom: 22px;
      left: 50%;
      transform: translateX(-50%) translateY(14px);
      background: var(--surface);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 11px;
      padding: 9px 16px;
      font-family: 'Plus Jakarta Sans', sans-serif;
      font-size: 12.5px;
      font-weight: 600;
      box-shadow: 0 12px 30px rgba(0,0,0,0.32);
      z-index: 95000;
      opacity: 0;
      pointer-events: none;
      transition: opacity .16s, transform .16s;
    }
    #hub-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }

    @media (max-width: 720px) {
      #sp-overlay { padding: 0; align-items: flex-end; }
      #sp-dialog {
        grid-template-columns: 1fr;
        grid-template-rows: auto minmax(0, 1fr);
        height: 90dvh;
        border-radius: 22px 22px 0 0;
        max-width: 100%;
      }
      .sp-rail {
        flex-direction: row;
        border-right: none;
        border-bottom: 1px solid var(--border);
        padding: 10px 10px;
        overflow-x: auto;
        gap: 6px;
      }
      .sp-brand, .sp-rail-foot { display: none; }
      .sp-nav-btn { width: auto; flex-shrink: 0; padding: 8px 12px; font-size: 12.5px; }
      .sp-body { padding: 16px 16px 24px; }
      #hub-settings-btn span.hub-btn-lbl { display: inline; }
    }
  `;
  document.head.appendChild(hubStyle);

  /* ── AMBIENT AUDIO ENGINE (/audio/calm-loop.wav + soft breeze synthesis) ── */
  const audioEl = new Audio('/audio/calm-loop.wav');
  audioEl.loop = true;
  audioEl.preload = 'none';
  audioEl.volume = audioCfg.muted ? 0 : audioCfg.volume;

  let isPlaying = false;
  let audioCtx = null;
  let breezeNode = null;
  let breezeGain = null;
  let sleepTimeout = null;
  let sleepEndsAt = 0;

  function startBreeze() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    if (breezeNode) return;
    const len = audioCtx.sampleRate * 4;
    const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.015 * w) / 1.015;
      data[i] = last * 3.2;
    }
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filt = audioCtx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 340;
    const g = audioCtx.createGain();
    g.gain.value = audioCfg.muted ? 0 : audioCfg.volume * 0.45;
    src.connect(filt);
    filt.connect(g);
    g.connect(audioCtx.destination);
    src.start();
    breezeNode = src;
    breezeGain = g;
  }

  function stopBreeze() {
    if (breezeNode) {
      try { breezeNode.stop(); breezeNode.disconnect(); } catch {}
      breezeNode = null;
      breezeGain = null;
    }
  }

  function applyAudioVolume() {
    const v = audioCfg.muted ? 0 : Math.max(0, Math.min(1, audioCfg.volume));
    audioEl.volume = v;
    if (breezeGain) breezeGain.gain.value = v * 0.45;
    writeJSON(LS.audio, audioCfg);
    syncAudioUI();
  }

  async function toggleAudio(forceState) {
    const target = typeof forceState === 'boolean' ? forceState : !isPlaying;
    if (target) {
      isPlaying = true;
      if (audioCfg.mode === 'breeze') {
        audioEl.pause();
        startBreeze();
      } else {
        stopBreeze();
        audioEl.volume = audioCfg.muted ? 0 : audioCfg.volume;
        try {
          await audioEl.play();
        } catch {
          hubToast('Pulsa Play para activar el audio ambiente');
          isPlaying = false;
        }
      }
      if (audioCfg.sleepMin > 0) scheduleSleep(audioCfg.sleepMin);
    } else {
      isPlaying = false;
      audioEl.pause();
      stopBreeze();
      clearTimeout(sleepTimeout);
      sleepEndsAt = 0;
    }
    syncAudioUI();
    syncPipAudioButtons();
  }

  function switchAudioMode(mode) {
    audioCfg.mode = mode;
    writeJSON(LS.audio, audioCfg);
    if (isPlaying) {
      if (mode === 'breeze') { audioEl.pause(); startBreeze(); }
      else { stopBreeze(); audioEl.play().catch(() => {}); }
    }
    syncAudioUI();
  }

  function scheduleSleep(minutes) {
    clearTimeout(sleepTimeout);
    audioCfg.sleepMin = minutes;
    writeJSON(LS.audio, audioCfg);
    if (minutes > 0 && isPlaying) {
      sleepEndsAt = Date.now() + minutes * 60000;
      sleepTimeout = setTimeout(() => {
        toggleAudio(false);
        hubToast('Audio ambiente pausado por temporizador');
      }, minutes * 60000);
    } else {
      sleepEndsAt = 0;
    }
    syncAudioUI();
  }

  setInterval(() => {
    const fill = document.getElementById('sp-audio-fill');
    const timeEl = document.getElementById('sp-audio-time');
    if (fill && audioEl.duration && isPlaying && audioCfg.mode === 'file') {
      fill.style.width = ((audioEl.currentTime / audioEl.duration) * 100).toFixed(1) + '%';
      if (timeEl) {
        const fmt = s => `${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;
        timeEl.textContent = `${fmt(audioEl.currentTime)} / ${fmt(audioEl.duration)} · Bucle infinito`;
      }
    } else if (timeEl && isPlaying && audioCfg.mode === 'breeze') {
      timeEl.textContent = 'Brisa suave activa · Síntesis local';
    }
  }, 500);

  /* ── ECO / CHROMEBOOK LOW-CPU MODE ── */
  function applyEcoMode() {
    document.body.classList.toggle('eco-mode', !!ecoCfg.enabled);
    document.body.classList.toggle('eco-no-blur', !!(ecoCfg.enabled && ecoCfg.noBlur));
    document.body.classList.toggle('eco-no-anim', !!(ecoCfg.enabled && ecoCfg.noAnim));
    document.body.classList.toggle('eco-lazy-grid', !!(ecoCfg.enabled && ecoCfg.lazyGrid));
    document.body.classList.toggle('hub-high-contrast', !!ecoCfg.highContrast);
    writeJSON(LS.eco, ecoCfg);
    bc?.postMessage({ type: 'eco', ecoCfg });
    syncEcoUI();
    syncHeaderQuickState();
  }

  /* ── THEME / GLASS / TYPO SYNC ── */
  function applyHubTheme(id) {
    if (id === 'auto') document.body.removeAttribute('data-theme');
    else document.body.setAttribute('data-theme', id);
    localStorage.setItem(LS.theme, id);
    if (typeof window.applyTheme === 'function') {
      // Avoid recursion if native exists
      document.querySelectorAll('.theme-swatch').forEach(s => s.classList.toggle('active', s.dataset.theme === id));
    }
    document.querySelectorAll('.sp-swatch[data-hub-theme]').forEach(b => b.classList.toggle('active', b.dataset.hubTheme === id));
    bc?.postMessage({ type: 'theme', id });
  }

  function applyHubGlass(nextCfg) {
    if (nextCfg) glassCfg = Object.assign({}, glassCfg, nextCfg);
    const r = document.documentElement.style;
    r.setProperty('--lg-blur', glassCfg.blur + 'px');
    r.setProperty('--lg-alpha', (glassCfg.alpha / 100).toFixed(2));
    r.setProperty('--lg-spec', (glassCfg.spec / 100).toFixed(2));
    document.body.classList.toggle('lg-specular', !!glassCfg.specular);
    document.body.classList.toggle('hide-bg-orbs', !glassCfg.orbs);
    writeJSON(LS.glass, glassCfg);
    // Sync sliders in old drawer if present
    const bSl = document.getElementById('sp-glass-blur'), aSl = document.getElementById('sp-glass-alpha'), sSl = document.getElementById('sp-glass-spec');
    if (bSl) bSl.value = glassCfg.blur;
    if (aSl) aSl.value = glassCfg.alpha;
    if (sSl) sSl.value = glassCfg.spec;
    const bv = document.getElementById('sp-glass-blur-v'), av = document.getElementById('sp-glass-alpha-v'), sv = document.getElementById('sp-glass-spec-v');
    if (bv) bv.textContent = glassCfg.blur + 'px';
    if (av) av.textContent = glassCfg.alpha + '%';
    if (sv) sv.textContent = glassCfg.spec + '%';
    const spSw = document.getElementById('sp-sw-specular'), obSw = document.getElementById('sp-sw-orbs');
    spSw?.setAttribute('aria-checked', String(!!glassCfg.specular));
    obSw?.setAttribute('aria-checked', String(!!glassCfg.orbs));
    bc?.postMessage({ type: 'glass', glassCfg });
  }

  let hubTypoStyle = document.getElementById('hub-typo-style');
  if (!hubTypoStyle) {
    hubTypoStyle = document.createElement('style');
    hubTypoStyle.id = 'hub-typo-style';
    document.head.appendChild(hubTypoStyle);
  }
  function applyHubTypo(nextCfg) {
    if (nextCfg) typoCfg = Object.assign({}, typoCfg, nextCfg);
    document.documentElement.style.setProperty('--lg-radius', (typoCfg.radius || 18) + 'px');
    document.body.classList.toggle('hide-sym-names', !!typoCfg.hideNames);
    document.body.classList.toggle('no-spring-anim', !typoCfg.spring);
    hubTypoStyle.textContent = typoCfg.font
      ? `.box .symbol, #modal-symbol, #detail-glyph, .sp-pip-glyph { font-family: ${typoCfg.font} !important; }`
      : `.box .symbol:not(.font-music):not(.font-math):not(.font-emoji):not(.font-cjk):not(.font-ancient):not(.font-greek):not(.font-ipa):not(.ai-sym-snippet), #modal-symbol:not(.font-music):not(.font-math):not(.font-emoji):not(.font-cjk):not(.font-ancient):not(.font-greek):not(.font-ipa), #detail-glyph, .sp-pip-glyph { font-family: ${SYM_FONT_STACK} !important; }`;
    writeJSON(LS.typo, typoCfg);
    document.querySelectorAll('[data-hub-symfont]').forEach(b => b.classList.toggle('active', b.dataset.hubSymfont === (typoCfg.font || '')));
    const rSl = document.getElementById('sp-typo-radius'), rVal = document.getElementById('sp-typo-radius-v');
    if (rSl) rSl.value = typoCfg.radius || 18;
    if (rVal) rVal.textContent = (typoCfg.radius || 18) + 'px';
    document.getElementById('sp-sw-names')?.setAttribute('aria-checked', String(!typoCfg.hideNames));
    document.getElementById('sp-sw-spring')?.setAttribute('aria-checked', String(!!typoCfg.spring));
  }

  /* ── PIP QUEUE & INTERACTIVE MULTI-TAB DOCUMENT PIP ── */
  let pipWindow = null;

  function savePipQueue() {
    writeJSON(LS.pip, pipQueue);
    syncPipUI();
    renderPipWindow();
    syncCardPinBadges();
    bc?.postMessage({ type: 'pipQueue', pipQueue });
  }

  function addToPipQueue(sym, cp, label) {
    const val = String(sym || '').trim();
    if (!val) return;
    if (pipQueue.some(x => x.sym === val)) {
      hubToast('Ya está en el PiP: ' + val);
      return;
    }
    const c = cp ?? ([...val][0]?.codePointAt(0) || 0);
    const lbl = label || (typeof window.getUnicodeName === 'function' ? window.getUnicodeName(c) : 'U+' + c.toString(16).toUpperCase().padStart(4,'0'));
    pipQueue.push({ sym: val, cp: c, label: String(lbl).slice(0, 28) });
    savePipQueue();
    hubToast('Añadido al PiP: ' + val);
  }
  window.__pipQueueAdd = addToPipQueue;

  function removeFromPipQueue(idx) {
    pipQueue.splice(idx, 1);
    savePipQueue();
  }

  function triggerInsert(sym) {
    const insertedLocal = insertTextIntoField(sym, lastFocusedField);
    if (!insertedLocal) {
      copySilent(sym);
    } else if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(sym).catch(() => {});
    }
    bc?.postMessage({ type: 'insert', value: sym });
    if (insertedLocal) hubToast('Insertado: ' + sym);
    else hubToast(IS_IPAD_OR_IOS ? 'Copiado para pegar: ' + sym : 'Copiado (Ctrl+V para pegar): ' + sym);
  }
  window.__hubInsertSymbol = triggerInsert;

  function renderPipGridInto(doc, container) {
    if (!container) return;
    container.innerHTML = '';
    if (!pipQueue.length) {
      const empty = doc.createElement('div');
      empty.style.cssText = 'grid-column:1/-1;text-align:center;padding:18px 8px;opacity:.7;font-size:12px;';
      empty.textContent = 'Sin símbolos seleccionados. Pulsa 📌 en cualquier tarjeta.';
      container.appendChild(empty);
      return;
    }
    pipQueue.forEach((item, idx) => {
      const card = doc.createElement('div');
      card.className = 'pip-card';
      const del = doc.createElement('button');
      del.type = 'button';
      del.className = 'pip-del';
      del.textContent = '×';
      del.title = 'Quitar';
      del.onclick = () => removeFromPipQueue(idx);

      const glyph = doc.createElement('div');
      glyph.className = 'pip-glyph';
      glyph.textContent = item.sym;

      const lbl = doc.createElement('div');
      lbl.className = 'pip-lbl';
      lbl.textContent = item.label || '';

      const ins = doc.createElement('button');
      ins.type = 'button';
      ins.className = 'pip-ins';
      ins.textContent = 'Insertar';
      ins.onclick = () => {
        triggerInsert(item.sym);
        ins.textContent = '✓ Listo';
        setTimeout(() => { ins.textContent = 'Insertar'; }, 800);
      };

      card.append(del, glyph, lbl, ins);
      container.appendChild(card);
    });
  }

  function syncPipAudioButtons() {
    if (pipWindow && !pipWindow.closed) {
      const b = pipWindow.document.getElementById('pip-audio-toggle');
      if (b) b.textContent = isPlaying ? '❚❚ Audio' : '▶ Audio';
    }
    const dockB = document.getElementById('hub-dock-audio');
    if (dockB) dockB.textContent = isPlaying ? '❚❚' : '▶';
  }

  /* ── NATIVE VIDEO PIP FOR IPAD CHROME / SAFARI (canvas -> video stream) ── */
  let vpipCanvas = null;
  let vpipVideo = null;
  let vpipStream = null;
  let vpipTimer = null;
  let vpipActiveIdx = 0;

  function ensureVideoPipEls() {
    if (!vpipCanvas) {
      vpipCanvas = document.createElement('canvas');
      vpipCanvas.width = 640;
      vpipCanvas.height = 400;
    }
    if (!vpipVideo) {
      vpipVideo = document.createElement('video');
      vpipVideo.muted = true;
      vpipVideo.defaultMuted = true;
      vpipVideo.playsInline = true;
      vpipVideo.autoplay = true;
      vpipVideo.setAttribute('playsinline', '');
      vpipVideo.setAttribute('webkit-playsinline', '');
      vpipVideo.setAttribute('muted', '');
      vpipVideo.setAttribute('aria-hidden', 'true');
      vpipVideo.style.cssText = 'position:fixed;right:0;bottom:0;width:2px;height:2px;opacity:0.01;pointer-events:none;z-index:-1';
      document.body.appendChild(vpipVideo);

      const stopLoop = () => {
        if (vpipTimer) { clearInterval(vpipTimer); vpipTimer = null; }
        syncPipAudioButtons();
      };
      vpipVideo.addEventListener('leavepictureinpicture', stopLoop);
      vpipVideo.addEventListener('webkitpresentationmodechanged', () => {
        if (vpipVideo.webkitPresentationMode !== 'picture-in-picture') stopLoop();
        else syncPipAudioButtons();
      });
    }
    return { canvas: vpipCanvas, video: vpipVideo };
  }

  function isVideoPipActive() {
    if (!vpipVideo) return false;
    return document.pictureInPictureElement === vpipVideo
      || vpipVideo.webkitPresentationMode === 'picture-in-picture';
  }

  function drawPipCanvas() {
    if (!vpipCanvas) return;
    const ctx = vpipCanvas.getContext('2d');
    if (!ctx) return;
    const W = vpipCanvas.width, H = vpipCanvas.height;
    const theme = localStorage.getItem(LS.theme) || 'auto';
    const isLight = theme === 'light' || (theme === 'auto' && window.matchMedia('(prefers-color-scheme: light)').matches);
    const bg = isLight ? '#f4f2ee' : '#0b0e18';
    const cardBg = isLight ? '#ffffff' : '#161c2c';
    const border = isLight ? '#d8d2c7' : '#29324d';
    const text = isLight ? '#171411' : '#f1f3fa';
    const muted = isLight ? '#6a6258' : '#96a0c4';
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#6366f1';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Header strip
    ctx.fillStyle = cardBg;
    ctx.fillRect(0, 0, W, 52);
    ctx.fillStyle = border;
    ctx.fillRect(0, 52, W, 1);

    ctx.fillStyle = accent;
    ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Símbolos · PiP', 24, 27);

    const len = pipQueue.length;
    if (len > 0 && vpipActiveIdx >= len) vpipActiveIdx = 0;
    if (len > 0 && vpipActiveIdx < 0) vpipActiveIdx = len - 1;

    ctx.fillStyle = muted;
    ctx.font = '600 16px "DM Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(len ? `${vpipActiveIdx + 1} / ${len}` : '0 símbolos', W - 24, 27);

    if (!len) {
      ctx.fillStyle = muted;
      ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Añade símbolos con 📌 para verlos aquí', W / 2, H / 2);
      return;
    }

    const cur = pipQueue[vpipActiveIdx];
    const cpHex = 'U+' + (cur.cp || [...cur.sym][0]?.codePointAt(0) || 0).toString(16).toUpperCase().padStart(4, '0');

    // Spotlight active card
    const sx = 24, sy = 70, sw = W - 48, sh = 196;
    ctx.fillStyle = cardBg;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    if (ctx.roundRect) {
      ctx.beginPath(); ctx.roundRect(sx, sy, sw, sh, 18); ctx.fill(); ctx.stroke();
    } else {
      ctx.fillRect(sx, sy, sw, sh); ctx.strokeRect(sx, sy, sw, sh);
    }

    ctx.fillStyle = text;
    ctx.font = `400 104px ${SYM_FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cur.sym, W / 2, sy + 88);

    ctx.fillStyle = accent;
    ctx.font = '700 20px "DM Mono", monospace';
    ctx.fillText(cpHex, W / 2, sy + 150);

    ctx.fillStyle = muted;
    ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText((cur.label || '').slice(0, 34), W / 2, sy + 176);

    // Bottom grid strip showing selected symbols
    const maxShow = Math.min(len, 6);
    const gap = 10;
    const totalW = W - 48;
    const cw = (totalW - gap * (maxShow - 1)) / maxShow;
    const cy = 286, ch = 88;
    const startIdx = Math.max(0, Math.min(len - maxShow, vpipActiveIdx - Math.floor(maxShow / 2)));

    for (let i = 0; i < maxShow; i++) {
      const idx = startIdx + i;
      const item = pipQueue[idx];
      const cx = 24 + i * (cw + gap);
      const isCur = idx === vpipActiveIdx;
      ctx.fillStyle = isCur ? accent : cardBg;
      ctx.strokeStyle = isCur ? accent : border;
      ctx.lineWidth = 1.5;
      if (ctx.roundRect) {
        ctx.beginPath(); ctx.roundRect(cx, cy, cw, ch, 12); ctx.fill(); ctx.stroke();
      } else {
        ctx.fillRect(cx, cy, cw, ch); ctx.strokeRect(cx, cy, cw, ch);
      }
      ctx.fillStyle = isCur ? '#ffffff' : text;
      ctx.font = `400 40px ${SYM_FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.sym, cx + cw / 2, cy + ch / 2 + 2);
    }

    // Update MediaSession metadata so iPadOS PiP displays current symbol info
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: `${cur.sym}  ${cur.label || cpHex}`,
          artist: `Símbolos · ${cpHex}`,
          album: 'PiP Flotante'
        });
      } catch {}
    }
  }

  function setupVideoPipMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const prev = () => {
      if (!pipQueue.length) return;
      vpipActiveIdx = (vpipActiveIdx - 1 + pipQueue.length) % pipQueue.length;
      drawPipCanvas();
    };
    const next = () => {
      if (!pipQueue.length) return;
      vpipActiveIdx = (vpipActiveIdx + 1) % pipQueue.length;
      drawPipCanvas();
    };
    try { navigator.mediaSession.setActionHandler('previoustrack', prev); } catch {}
    try { navigator.mediaSession.setActionHandler('nexttrack', next); } catch {}
    try { navigator.mediaSession.setActionHandler('seekbackward', prev); } catch {}
    try { navigator.mediaSession.setActionHandler('seekforward', next); } catch {}
    try { navigator.mediaSession.setActionHandler('play', () => { vpipVideo?.play?.().catch(() => {}); }); } catch {}
    try { navigator.mediaSession.setActionHandler('pause', () => { vpipVideo?.pause?.(); }); } catch {}
  }

  async function openVideoPiP() {
    const { canvas, video } = ensureVideoPipEls();
    if (isVideoPipActive()) {
      try {
        if (document.pictureInPictureElement === video) await document.exitPictureInPicture();
        else if (typeof video.webkitSetPresentationMode === 'function') video.webkitSetPresentationMode('inline');
      } catch {}
      return;
    }

    drawPipCanvas();
    if (!canvas.captureStream) {
      hubToast('Tu navegador no permite PiP de sistema; usa el dock flotante.');
      ensurePipDock();
      document.getElementById('hub-pip-dock')?.classList.add('open');
      renderPipWindow();
      return;
    }

    try {
      if (!vpipStream || !vpipStream.active) {
        vpipStream = canvas.captureStream(5);
        video.srcObject = vpipStream;
      }
      setupVideoPipMediaSession();
      if (!vpipTimer) vpipTimer = setInterval(drawPipCanvas, 650);

      // Must call play() inside the tap gesture on iPadOS WebKit
      const playPromise = video.play();
      if (playPromise && typeof playPromise.then === 'function') {
        await playPromise;
      }

      // Wait briefly for first frame metadata if WebKit hasn't populated it yet
      if (video.readyState < 1) {
        await new Promise(resolve => {
          const done = () => { video.removeEventListener('loadedmetadata', done); resolve(); };
          video.addEventListener('loadedmetadata', done, { once: true });
          setTimeout(done, 450);
        });
      }

      drawPipCanvas();

      if (typeof video.webkitSupportsPresentationMode === 'function'
          && video.webkitSupportsPresentationMode('picture-in-picture')) {
        video.webkitSetPresentationMode('picture-in-picture');
        hubToast('PiP de iPad activo sobre otras apps');
        return;
      }
      if (document.pictureInPictureEnabled && typeof video.requestPictureInPicture === 'function') {
        await video.requestPictureInPicture();
        hubToast('PiP de sistema activo sobre otras pestañas');
        return;
      }
      throw new Error('Video PiP unsupported');
    } catch (err) {
      console.warn('[VideoPiP] fallback:', err?.message || err);
      if (vpipTimer) { clearInterval(vpipTimer); vpipTimer = null; }
      ensurePipDock();
      document.getElementById('hub-pip-dock')?.classList.add('open');
      renderPipWindow();
      hubToast('PiP de sistema no disponible aquí; dock táctil abierto');
    }
  }
  window.__openVideoPiP = openVideoPiP;

  function renderPipWindow() {
    if (pipWindow && !pipWindow.closed) {
      const grid = pipWindow.document.getElementById('pip-grid');
      if (grid) renderPipGridInto(pipWindow.document, grid);
      syncPipAudioButtons();
    }
    const dockGrid = document.getElementById('hub-pip-dock-grid');
    if (dockGrid) {
      renderPipGridInto(document, dockGrid);
      syncPipAudioButtons();
    }
    if (vpipCanvas && (isVideoPipActive() || vpipTimer)) {
      drawPipCanvas();
    }
  }

  async function openInteractivePiP() {
    // 1. Try native Document Picture-in-Picture API (floats HTML buttons across OTHER tabs & apps on Desktop Chrome / Chromebook / Edge)
    if (SUPPORTS_DOC_PIP) {
      try {
        if (pipWindow && !pipWindow.closed) {
          pipWindow.focus?.();
          return;
        }
        pipWindow = await window.documentPictureInPicture.requestWindow({
          width: 330,
          height: 440,
          disallowReturnToOpener: false
        });
        const pd = pipWindow.document;
        const theme = localStorage.getItem(LS.theme) || 'auto';
        const isLight = theme === 'light' || (theme === 'auto' && window.matchMedia('(prefers-color-scheme: light)').matches);
        const bg = isLight ? '#f4f2ee' : '#0d101a';
        const cardBg = isLight ? '#ffffff' : '#171c2b';
        const text = isLight ? '#18150f' : '#edeef5';
        const text2 = isLight ? '#6a6158' : '#8b93b5';
        const border = isLight ? '#d6d1c8' : '#262d42';
        const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#6366f1';

        pd.title = 'Símbolos · PiP';
        const st = pd.createElement('style');
        st.textContent = `
          @font-face { font-family:'Noto Sans Symbols'; src:url('${location.origin}/fonts/noto-sans-symbols.ttf') format('truetype'); font-display:swap; }
          @font-face { font-family:'Noto Sans Symbols 2'; src:url('${location.origin}/fonts/noto-sans-symbols2.ttf') format('truetype'); font-display:swap; }
          @font-face { font-family:'Noto Sans Math'; src:url('${location.origin}/fonts/noto-sans-math.ttf') format('truetype'); font-display:swap; }
          @font-face { font-family:'Noto Emoji'; src:url('${location.origin}/fonts/noto-emoji.ttf') format('truetype'); font-display:swap; }
          @font-face { font-family:'Plus Jakarta Sans'; src:url('${location.origin}/fonts/noto-sans.ttf') format('truetype'); font-display:swap; }
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body {
            font-family: 'Plus Jakarta Sans', sans-serif;
            background: ${bg}; color: ${text};
            display: flex; flex-direction: column; height: 100vh; overflow: hidden;
          }
          header {
            padding: 10px 12px; border-bottom: 1px solid ${border};
            display: flex; align-items: center; justify-content: space-between; gap: 6px;
          }
          .title { font-size: 13px; font-weight: 800; }
          .hbtn {
            padding: 4px 8px; border-radius: 7px; border: 1px solid ${border};
            background: ${cardBg}; color: ${text}; font-size: 11px; font-weight: 600; cursor: pointer;
          }
          #pip-grid {
            flex: 1; overflow-y: auto; padding: 10px;
            display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; align-content: start;
          }
          .pip-card {
            background: ${cardBg}; border: 1px solid ${border}; border-radius: 12px;
            padding: 10px 6px 8px; display: flex; flex-direction: column; align-items: center; gap: 5px;
            position: relative;
          }
          .pip-glyph { font-family: ${SYM_FONT_STACK}; font-size: 28px; line-height: 1.1; min-height: 32px; word-break: break-word; text-align: center; }
          .pip-lbl { font-size: 9.5px; color: ${text2}; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
          .pip-ins {
            width: 100%; padding: 5px 4px; border-radius: 7px; border: none;
            background: ${accent}; color: #fff; font-size: 10.5px; font-weight: 700; cursor: pointer;
          }
          .pip-del {
            position: absolute; top: 3px; right: 3px; width: 18px; height: 18px;
            border-radius: 5px; border: none; background: transparent; color: ${text2}; cursor: pointer; font-size: 11px;
          }
          footer {
            padding: 8px 10px; border-top: 1px solid ${border};
            display: flex; gap: 6px; align-items: center;
          }
          footer input {
            flex: 1; min-width: 0; padding: 6px 8px; border-radius: 8px;
            border: 1px solid ${border}; background: ${cardBg}; color: ${text};
            font-family: ${SYM_FONT_STACK}; font-size: 14px; outline: none;
          }
          .hint { font-size: 10px; color: ${text2}; padding: 0 10px 8px; }
        `;
        pd.head.appendChild(st);
        pd.body.innerHTML = `
          <header>
            <span class="title">Símbolos PiP</span>
            <div style="display:flex;gap:5px">
              <button class="hbtn" id="pip-audio-toggle">${isPlaying ? '❚❚ Audio' : '▶ Audio'}</button>
              <button class="hbtn" id="pip-insert-all">Todo</button>
            </div>
          </header>
          <div id="pip-grid"></div>
          <footer>
            <input id="pip-add-inp" placeholder="Añadir símbolo…" />
            <button class="hbtn" id="pip-add-btn">+</button>
          </footer>
          <div class="hint">Insertar pega en la pestaña activa o copia para Ctrl+V</div>
        `;
        pd.getElementById('pip-audio-toggle').onclick = () => toggleAudio();
        pd.getElementById('pip-insert-all').onclick = () => triggerInsert(pipQueue.map(x => x.sym).join(''));
        const addInp = pd.getElementById('pip-add-inp');
        const doAdd = () => { if (addInp.value.trim()) { addToPipQueue(addInp.value.trim()); addInp.value = ''; } };
        pd.getElementById('pip-add-btn').onclick = doAdd;
        addInp.addEventListener('keydown', e => { if (e.key === 'Enter') doAdd(); });

        pipWindow.addEventListener('pagehide', () => { pipWindow = null; });
        renderPipWindow();
        hubToast('PiP interactivo abierto sobre tus pestañas');
        return;
      } catch (err) {
        console.warn('[PiP] Fallback to floating dock:', err?.message || err);
      }
    }

    // 2. iPad Chrome / WebKit / fallback: open touch-ready interactive dock + 1-tap system Video PiP button
    ensurePipDock();
    document.getElementById('hub-pip-dock')?.classList.add('open');
    renderPipWindow();
    if (IS_IPAD_OR_IOS) {
      hubToast('Dock táctil abierto · Pulsa «📺 Flotar» para PiP sobre apps');
    } else {
      hubToast('Dock PiP abierto (sincronizado entre pestañas)');
    }
  }
  window.__openInteractivePiP = openInteractivePiP;

  function ensurePipDock() {
    if (document.getElementById('hub-pip-dock')) return;
    const dock = document.createElement('div');
    dock.id = 'hub-pip-dock';
    dock.innerHTML = `
      <div class="hub-pip-hdr" id="hub-pip-drag">
        <span>PiP · Símbolos</span>
        <div style="display:flex;gap:5px;align-items:center">
          <button type="button" class="hub-quick-btn" id="hub-dock-vpip" title="Abrir PiP nativo sobre otras apps y pestañas" style="min-height:28px;padding:2px 9px;font-size:11px">📺 Flotar</button>
          <button type="button" class="hub-quick-btn" id="hub-dock-audio" title="Reproducir / pausar loop" style="min-height:28px;padding:2px 8px;font-size:11px">▶</button>
          <button type="button" class="hub-quick-btn" id="hub-dock-close" title="Cerrar" style="min-height:28px;padding:2px 8px;font-size:11px">✕</button>
        </div>
      </div>
      <div class="hub-pip-body" id="hub-pip-dock-grid"></div>
      <div style="padding:0 10px 8px;display:flex;gap:6px">
        <input type="text" id="hub-dock-add-inp" placeholder="Añadir símbolo…" style="flex:1;min-width:0;padding:6px 9px;border-radius:9px;border:1px solid var(--border);background:var(--bg2);color:var(--text);font-family:${SYM_FONT_STACK};font-size:14px;outline:none">
        <button type="button" class="hub-quick-btn" id="hub-dock-add-btn" style="min-height:32px;padding:4px 10px;font-size:13px">+</button>
      </div>
      <div class="hub-pip-foot">
        <button type="button" class="sp-action primary" id="hub-dock-all" style="flex:1;min-height:34px;padding:5px 8px;font-size:11.5px">Insertar todos</button>
        <button type="button" class="sp-action" id="hub-dock-clear" style="min-height:34px;padding:5px 10px;font-size:11.5px">Limpiar</button>
      </div>
    `;
    document.body.appendChild(dock);
    const dockStyle = document.createElement('style');
    dockStyle.textContent = `
      #hub-pip-dock .pip-card { background:var(--bg2);border:1px solid var(--border);border-radius:11px;padding:9px 5px 7px;display:flex;flex-direction:column;align-items:center;gap:4px;position:relative; }
      #hub-pip-dock .pip-glyph { font-family:${SYM_FONT_STACK};font-size:26px;line-height:1.1;min-height:30px;word-break:break-word;text-align:center; }
      #hub-pip-dock .pip-lbl { font-size:9px;color:var(--text2);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap; }
      #hub-pip-dock .pip-ins { width:100%;padding:5px 4px;border-radius:7px;border:none;background:var(--accent);color:#fff;font-size:10.5px;font-weight:700;cursor:pointer;min-height:28px; }
      #hub-pip-dock .pip-del { position:absolute;top:2px;right:2px;border:none;background:transparent;color:var(--text3);cursor:pointer;font-size:13px;padding:2px 5px; }
    `;
    document.head.appendChild(dockStyle);

    dock.querySelector('#hub-dock-close').onclick = () => dock.classList.remove('open');
    dock.querySelector('#hub-dock-audio').onclick = () => toggleAudio();
    dock.querySelector('#hub-dock-vpip').onclick = () => openVideoPiP();
    dock.querySelector('#hub-dock-all').onclick = () => triggerInsert(pipQueue.map(x => x.sym).join(''));
    dock.querySelector('#hub-dock-clear').onclick = () => { pipQueue = []; savePipQueue(); };

    const dInp = dock.querySelector('#hub-dock-add-inp');
    const doDockAdd = () => { if (dInp.value.trim()) { addToPipQueue(dInp.value.trim()); dInp.value = ''; } };
    dock.querySelector('#hub-dock-add-btn').onclick = doDockAdd;
    dInp.addEventListener('keydown', e => { if (e.key === 'Enter') doDockAdd(); });

    // Draggable header supporting both desktop Pointer Events and iPadOS Touch Events
    const drag = dock.querySelector('#hub-pip-drag');
    let dx = 0, dy = 0, dragging = false;
    const clampMove = (clientX, clientY) => {
      const vw = window.visualViewport?.width || window.innerWidth;
      const vh = window.visualViewport?.height || window.innerHeight;
      const left = Math.max(8, Math.min(vw - dock.offsetWidth - 8, clientX - dx));
      const top  = Math.max(8, Math.min(vh - 64, clientY - dy));
      dock.style.left = left + 'px';
      dock.style.top = top + 'px';
      dock.style.right = 'auto';
      dock.style.bottom = 'auto';
    };

    drag.addEventListener('pointerdown', e => {
      if (e.target.closest('button') || e.pointerType === 'touch') return;
      dragging = true;
      const r = dock.getBoundingClientRect();
      dx = e.clientX - r.left; dy = e.clientY - r.top;
      drag.setPointerCapture?.(e.pointerId);
    });
    drag.addEventListener('pointermove', e => {
      if (!dragging || e.pointerType === 'touch') return;
      clampMove(e.clientX, e.clientY);
    });
    drag.addEventListener('pointerup', () => { dragging = false; });

    drag.addEventListener('touchstart', e => {
      if (e.target.closest('button') || !e.touches.length) return;
      const t = e.touches[0];
      const r = dock.getBoundingClientRect();
      dragging = true;
      dx = t.clientX - r.left; dy = t.clientY - r.top;
    }, { passive: true });
    drag.addEventListener('touchmove', e => {
      if (!dragging || !e.touches.length) return;
      e.preventDefault();
      clampMove(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: false });
    drag.addEventListener('touchend', () => { dragging = false; }, { passive: true });
    drag.addEventListener('touchcancel', () => { dragging = false; }, { passive: true });
  }

  /* ── SYNC CARD PIN BUTTONS & SELECTION MODE ── */
  function attachPinButtons() {
    document.querySelectorAll('.box').forEach(box => {
      if (box.dataset.hubPinAttached) return;
      const symEl = box.querySelector('.symbol');
      if (!symEl) return;
      box.dataset.hubPinAttached = '1';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pip-pin-btn';
      btn.title = 'Añadir / quitar del PiP';
      btn.textContent = '📌';
      const sym = symEl.textContent.trim();
      btn.dataset.sym = sym;
      if (pipQueue.some(x => x.sym === sym)) btn.classList.add('pinned');
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const curSym = symEl.textContent.trim();
        const idx = pipQueue.findIndex(x => x.sym === curSym);
        if (idx >= 0) {
          removeFromPipQueue(idx);
          hubToast('Quitado del PiP: ' + curSym);
        } else {
          const nameEl = box.querySelector('.sym-name');
          const cp = parseInt(nameEl?.dataset.cp || '', 10);
          addToPipQueue(curSym, Number.isNaN(cp) ? undefined : cp, nameEl?.textContent?.trim());
        }
      });
      box.appendChild(btn);
    });
  }
  function syncCardPinBadges() {
    document.querySelectorAll('.pip-pin-btn').forEach(btn => {
      const s = btn.dataset.sym || '';
      btn.classList.toggle('pinned', pipQueue.some(x => x.sym === s));
    });
  }

  // Click capture when "Modo selección PiP" is ON
  document.addEventListener('click', e => {
    if (!document.body.classList.contains('hub-select-mode')) return;
    const box = e.target.closest('.box');
    if (!box || e.target.closest('.pip-pin-btn') || e.target.closest('.fav-star-btn') || e.target.closest('.copy-btn')) return;
    e.stopPropagation();
    e.preventDefault();
    const sym = box.querySelector('.symbol')?.textContent?.trim();
    const nameEl = box.querySelector('.sym-name');
    const cp = parseInt(nameEl?.dataset.cp || '', 10);
    if (sym) addToPipQueue(sym, Number.isNaN(cp) ? undefined : cp, nameEl?.textContent?.trim());
  }, true);

  // Observe newly rendered symbol grids (AI boxes, dynamic tabs)
  let pinDebounce = null;
  const gridObs = new MutationObserver(() => {
    clearTimeout(pinDebounce);
    pinDebounce = setTimeout(attachPinButtons, 180);
  });
  gridObs.observe(document.body, { childList: true, subtree: true });
  setTimeout(attachPinButtons, 400);

  /* ── POMODORO FOCUS TIMER ── */
  let pomoSec = 25 * 60;
  let pomoTimer = null;
  let pomoRunning = false;
  let pomoAutoPauseAudio = true;

  function formatPomo(s) {
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }
  function syncPomoUI() {
    const tEl = document.getElementById('sp-pomo-time');
    const bEl = document.getElementById('sp-pomo-start');
    if (tEl) tEl.textContent = formatPomo(pomoSec);
    if (bEl) bEl.textContent = pomoRunning ? 'Pausar' : 'Iniciar';
  }
  function togglePomo() {
    if (pomoRunning) {
      clearInterval(pomoTimer);
      pomoRunning = false;
    } else {
      pomoRunning = true;
      pomoTimer = setInterval(() => {
        if (pomoSec > 0) { pomoSec--; syncPomoUI(); }
        else {
          clearInterval(pomoTimer);
          pomoRunning = false;
          syncPomoUI();
          hubToast('Sesión de enfoque terminada');
          if (pomoAutoPauseAudio && isPlaying) toggleAudio(false);
        }
      }, 1000);
    }
    syncPomoUI();
  }

  /* ── BUILD UNIFIED SETTINGS PANEL ── */
  let activePane = 'general';

  function buildPanel() {
    if (document.getElementById('sp-overlay')) return;
    const overlay = document.createElement('div');
    overlay.id = 'sp-overlay';
    overlay.setAttribute('aria-hidden', 'true');

    const savedTheme = localStorage.getItem(LS.theme) || 'auto';
    const savedSize = parseInt(localStorage.getItem(LS.size) || '42', 10);

    overlay.innerHTML = `
      <div id="sp-dialog" role="dialog" aria-modal="true" aria-label="Panel de ajustes">
        <aside class="sp-rail" aria-label="Secciones de ajustes">
          <div class="sp-brand">Ajustes <small>Ctrl+,</small></div>
          <button type="button" class="sp-nav-btn active" data-sp-tab="general">🧭 General</button>
          <button type="button" class="sp-nav-btn" data-sp-tab="look">🎨 Apariencia</button>
          <button type="button" class="sp-nav-btn" data-sp-tab="eco">💻 Chromebook</button>
          <button type="button" class="sp-nav-btn" data-sp-tab="audio">🎵 Audio</button>
          <button type="button" class="sp-nav-btn" data-sp-tab="pip">⧉ PiP</button>
          <button type="button" class="sp-nav-btn" data-sp-tab="extra">🧰 Extra</button>
          <div class="sp-rail-foot">
            <span>Símbolos · Panel único</span>
            <span id="sp-rail-eco-note">${ecoCfg.enabled ? 'Eco CPU activo' : (IS_CHROMEBOOK ? 'Chromebook detectado' : 'Modo estándar')}</span>
          </div>
        </aside>

        <section class="sp-main">
          <div class="sp-head">
            <h2 class="sp-head-title" id="sp-head-title">General</h2>
            <button type="button" class="sp-close" id="sp-close-btn" aria-label="Cerrar ajustes">✕</button>
          </div>
          <div class="sp-body">

            <!-- 1. GENERAL -->
            <div class="sp-pane active" id="sp-pane-general">
              <div class="sp-group">
                <div class="sp-group-title">Navegación</div>
                <div class="sp-grid">
                  <a href="/index.html" class="sp-action"><span>🏠 Inicio</span><small>Portada</small></a>
                  <a href="/simbolos.html" class="sp-action"><span>◈ Catálogo</span><small>Unicode</small></a>
                  <a href="/search.html" class="sp-action"><span>🔎 Buscador</span><small>Detalle</small></a>
                  <a href="/tools.html" class="sp-action"><span>🛠 Tools</span><small>Suite</small></a>
                  <a href="/download.html" class="sp-action"><span>↓ Descargar</span><small>Offline</small></a>
                  <a href="https://ruffini.pages.dev" target="_blank" rel="noopener" class="sp-action"><span>➗ Ruffini</span><small>Externo</small></a>
                </div>
              </div>

              <div class="sp-group">
                <div class="sp-group-title">Acciones rápidas</div>
                <div class="sp-grid">
                  <button type="button" class="sp-action" id="sp-act-pip"><span>⧉ Abrir PiP</span><small>Ctrl+Shift+P</small></button>
                  <button type="button" class="sp-action" id="sp-act-audio"><span>🎵 Loop tranquilo</span><small>Ctrl+Shift+M</small></button>
                  <button type="button" class="sp-action" id="sp-act-eco"><span>💻 Bajo CPU</span><small>Ctrl+Shift+E</small></button>
                  <button type="button" class="sp-action" id="sp-act-random"><span>🎲 Símbolo azar</span><small>R</small></button>
                  <button type="button" class="sp-action" id="sp-act-pangram"><span>¶ Pangramas</span><small>Texto</small></button>
                  <button type="button" class="sp-action" id="sp-act-float"><span>⤢ Flotar tabs</span><small>Vista</small></button>
                  <button type="button" class="sp-action" id="sp-act-fullscreen"><span>⛶ Pantalla completa</span><small>F11</small></button>
                  <button type="button" class="sp-action" id="sp-act-devtools"><span>⚡ DevTools</span><small>Ctrl+Shift+D</small></button>
                  <button type="button" class="sp-action" id="sp-act-share"><span>↗ Compartir</span><small>Enlace</small></button>
                  <a href="https://forms.gle/HCF2tjbRc9FgTPc89" target="_blank" rel="noopener" class="sp-action"><span>⚑ Denunciar</span><small>Form</small></a>
                </div>
              </div>

              <div class="sp-group" id="sp-jump-group" style="display:none">
                <div class="sp-group-title" id="sp-jump-title">Ir a categoría</div>
                <input type="search" class="sp-input" id="sp-jump-filter" placeholder="Filtrar…">
                <div class="sp-jump-list" id="sp-jump-list"></div>
              </div>
            </div>

            <!-- 2. APARIENCIA -->
            <div class="sp-pane" id="sp-pane-look">
              <div class="sp-group">
                <div class="sp-group-title">Tema de color</div>
                <div class="sp-swatches" id="sp-theme-swatches">
                  ${THEMES.map(t => `<button type="button" class="sp-swatch ${savedTheme === t.id ? 'active' : ''}" data-hub-theme="${t.id}"><i style="background:${t.bg}"></i>${t.label}</button>`).join('')}
                </div>
              </div>

              <div class="sp-group">
                <div class="sp-group-title">Presets de Liquid Glass</div>
                <div class="sp-grid">
                  <button type="button" class="sp-action" data-hub-glass="liquid"><span>💎 Cristal</span><small>24px</small></button>
                  <button type="button" class="sp-action" data-hub-glass="frost"><span>❄️ Frost</span><small>34px</small></button>
                  <button type="button" class="sp-action" data-hub-glass="subtle"><span>🪶 Sutil</span><small>14px</small></button>
                  <button type="button" class="sp-action" data-hub-glass="solid"><span>🧱 Sólido</span><small>0px</small></button>
                </div>
                <div class="sp-slider-row"><label for="sp-glass-blur">Desenfoque</label><input id="sp-glass-blur" type="range" min="0" max="40" step="2" value="${glassCfg.blur}"><output id="sp-glass-blur-v">${glassCfg.blur}px</output></div>
                <div class="sp-slider-row"><label for="sp-glass-alpha">Opacidad</label><input id="sp-glass-alpha" type="range" min="35" max="96" step="2" value="${glassCfg.alpha}"><output id="sp-glass-alpha-v">${glassCfg.alpha}%</output></div>
                <div class="sp-slider-row"><label for="sp-glass-spec">Brillo borde</label><input id="sp-glass-spec" type="range" min="0" max="50" step="2" value="${glassCfg.spec}"><output id="sp-glass-spec-v">${glassCfg.spec}%</output></div>
                <div class="sp-grid-2">
                  <div class="sp-toggle-row"><div class="sp-toggle-info"><strong>Reflejos líquidos</strong><span>Borde superior sutil</span></div><button type="button" class="sp-switch" id="sp-sw-specular" role="switch" aria-checked="${!!glassCfg.specular}"></button></div>
                  <div class="sp-toggle-row"><div class="sp-toggle-info"><strong>Orbes de fondo</strong><span>Luces suaves ambientales</span></div><button type="button" class="sp-switch" id="sp-sw-orbs" role="switch" aria-checked="${!!glassCfg.orbs}"></button></div>
                </div>
              </div>

              <div class="sp-group">
                <div class="sp-group-title">Tipografía y cuadrícula</div>
                <div class="sp-grid">
                  ${SYM_FONTS.map(f => `<button type="button" class="sp-action ${(typoCfg.font || '') === f.val ? 'active' : ''}" data-hub-symfont="${escHtml(f.val)}"><span>${f.label}</span><small>${f.sub}</small></button>`).join('')}
                </div>
                <div class="sp-slider-row"><label for="sp-sym-size">Tamaño símbolo</label><input id="sp-sym-size" type="range" min="24" max="72" step="4" value="${savedSize}"><output id="sp-sym-size-v">${savedSize}px</output></div>
                <div class="sp-slider-row"><label for="sp-typo-radius">Redondeado</label><input id="sp-typo-radius" type="range" min="6" max="28" step="2" value="${typoCfg.radius || 18}"><output id="sp-typo-radius-v">${typoCfg.radius || 18}px</output></div>
                <div class="sp-grid-2">
                  <div class="sp-toggle-row"><div class="sp-toggle-info"><strong>Modo compacto</strong><span>Celdas más pequeñas</span></div><button type="button" class="sp-switch" id="sp-sw-compact" role="switch" aria-checked="${localStorage.getItem(LS.compact) === '1'}"></button></div>
                  <div class="sp-toggle-row"><div class="sp-toggle-info"><strong>Nombres visibles</strong><span>Texto bajo cada símbolo</span></div><button type="button" class="sp-switch" id="sp-sw-names" role="switch" aria-checked="${!typoCfg.hideNames}"></button></div>
                  <div class="sp-toggle-row"><div class="sp-toggle-info"><strong>Animaciones Spring</strong><span>Rebote en botones y cajas</span></div><button type="button" class="sp-switch" id="sp-sw-spring" role="switch" aria-checked="${!!typoCfg.spring}"></button></div>
                  <div class="sp-toggle-row"><div class="sp-toggle-info"><strong>Alto contraste</strong><span>Mayor nitidez visual</span></div><button type="button" class="sp-switch" id="sp-sw-contrast" role="switch" aria-checked="${!!ecoCfg.highContrast}"></button></div>
                </div>
              </div>
            </div>

            <!-- 3. CHROMEBOOK / BAJO CONSUMO CPU -->
            <div class="sp-pane" id="sp-pane-eco">
              <div class="sp-notice" id="sp-cros-notice">
                <span>${IS_CHROMEBOOK ? 'Chromebook detectado: activa el modo bajo consumo CPU para máxima fluidez y batería.' : 'Optimiza CPU, GPU y batería en Chromebooks y portátiles ligeros.'}</span>
                <button type="button" class="sp-action ${ecoCfg.enabled ? '' : 'primary'}" id="sp-eco-quick-btn" style="min-height:34px;padding:6px 12px">${ecoCfg.enabled ? 'Desactivar' : 'Activar ahora'}</button>
              </div>
              <div class="sp-toggle-row">
                <div class="sp-toggle-info">
                  <strong>Modo bajo consumo CPU</strong>
                  <span>Desactiva desenfoques GPU, orbes animados y transiciones pesadas en todas las páginas.</span>
                </div>
                <button type="button" class="sp-switch" id="sp-sw-eco-master" role="switch" aria-checked="${!!ecoCfg.enabled}"></button>
              </div>
              <div class="sp-group">
                <div class="sp-group-title">Opciones individuales del modo ligero</div>
                <div class="sp-toggle-row">
                  <div class="sp-toggle-info"><strong>Desactivar desenfoque (backdrop-filter)</strong><span>Elimina el coste principal de GPU en ChromeOS.</span></div>
                  <button type="button" class="sp-switch" id="sp-sw-eco-blur" role="switch" aria-checked="${!!ecoCfg.noBlur}"></button>
                </div>
                <div class="sp-toggle-row">
                  <div class="sp-toggle-info"><strong>Desactivar animaciones y orbes</strong><span>Detiene keyframes, brillos hover y capas de fondo.</span></div>
                  <button type="button" class="sp-switch" id="sp-sw-eco-anim" role="switch" aria-checked="${!!ecoCfg.noAnim}"></button>
                </div>
                <div class="sp-toggle-row">
                  <div class="sp-toggle-info"><strong>Renderizado diferido (content-visibility)</strong><span>Solo dibuja las tarjetas visibles al hacer scroll.</span></div>
                  <button type="button" class="sp-switch" id="sp-sw-eco-lazy" role="switch" aria-checked="${!!ecoCfg.lazyGrid}"></button>
                </div>
              </div>
            </div>

            <!-- 4. AUDIO AMBIENTE -->
            <div class="sp-pane" id="sp-pane-audio">
              <div class="sp-group">
                <div class="sp-group-title">Loop tranquilo de fondo</div>
                <div class="sp-toggle-row" style="flex-wrap:wrap">
                  <div class="sp-toggle-info">
                    <strong>Acordes suaves en Fmaj9</strong>
                    <span id="sp-audio-time">24s · Bucle estéreo continuo local (offline)</span>
                  </div>
                  <div style="display:flex;gap:8px;align-items:center">
                    <button type="button" class="sp-action primary" id="sp-audio-play" style="min-width:110px">▶ Reproducir</button>
                    <button type="button" class="sp-action" id="sp-audio-mute">${audioCfg.muted ? '🔇 Silenciado' : '🔊 Sonido'}</button>
                  </div>
                </div>
                <div class="sp-audio-bar"><div class="sp-audio-fill" id="sp-audio-fill"></div></div>
                <div class="sp-slider-row">
                  <label for="sp-audio-vol">Volumen</label>
                  <input id="sp-audio-vol" type="range" min="0" max="100" step="2" value="${Math.round(audioCfg.volume * 100)}">
                  <output id="sp-audio-vol-v">${Math.round(audioCfg.volume * 100)}%</output>
                </div>
              </div>
              <div class="sp-group">
                <div class="sp-group-title">Fuente de sonido</div>
                <div class="sp-grid-2">
                  <button type="button" class="sp-action ${audioCfg.mode === 'file' ? 'active' : ''}" data-sp-amode="file"><span>🎹 Loop tranquilo</span><small>Archivo WAV</small></button>
                  <button type="button" class="sp-action ${audioCfg.mode === 'breeze' ? 'active' : ''}" data-sp-amode="breeze"><span>🌬 Brisa suave</span><small>Síntesis</small></button>
                </div>
              </div>
              <div class="sp-group">
                <div class="sp-group-title">Temporizador de apagado automático</div>
                <div class="sp-grid">
                  ${[0, 15, 30, 60].map(m => `<button type="button" class="sp-action ${audioCfg.sleepMin === m ? 'active' : ''}" data-sp-sleep="${m}"><span>${m === 0 ? 'Sin límite' : m + ' min'}</span></button>`).join('')}
                </div>
              </div>
            </div>

            <!-- 5. PIP INTERACTIVO -->
            <div class="sp-pane" id="sp-pane-pip">
              <div class="sp-notice" style="flex-wrap:wrap;gap:10px">
                <span style="flex:1;min-width:200px">${SUPPORTS_DOC_PIP
                  ? 'Ventana flotante interactiva con tus símbolos seleccionados y botones «Insertar» para usar en otras pestañas.'
                  : 'En iPadOS (Chrome/Safari) el sistema solo permite vídeo en PiP externo: usa «PiP sobre otras apps» para verlo flotando en todo el iPad, o el dock táctil con botones «Insertar».'}</span>
                <div style="display:flex;gap:8px;flex-wrap:wrap">
                  <button type="button" class="sp-action primary" id="sp-pip-launch">${SUPPORTS_DOC_PIP ? '⧉ Abrir PiP interactivo' : '⧉ Dock táctil (Insertar)'}</button>
                  <button type="button" class="sp-action" id="sp-pip-video-launch">📺 PiP sobre otras apps</button>
                </div>
              </div>
              <div class="sp-toggle-row">
                <div class="sp-toggle-info"><strong>Modo selección rápida</strong><span>Al activarlo, pulsar cualquier símbolo lo añade al PiP.</span></div>
                <button type="button" class="sp-switch" id="sp-sw-selmode" role="switch" aria-checked="false"></button>
              </div>
              <div class="sp-group">
                <div class="sp-group-title">Añadir símbolo manualmente</div>
                <div style="display:flex;gap:8px">
                  <input type="text" class="sp-input" id="sp-pip-add-inp" placeholder="Pega cualquier símbolo o secuencia (ej. ✦ → ✓)">
                  <button type="button" class="sp-action primary" id="sp-pip-add-btn" style="flex-shrink:0;padding:8px 16px">Añadir</button>
                </div>
              </div>
              <div class="sp-group">
                <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">
                  <span class="sp-group-title">Símbolos en PiP (<span id="sp-pip-count">${pipQueue.length}</span>)</span>
                  <div style="display:flex;gap:6px;flex-wrap:wrap">
                    <button type="button" class="hub-quick-btn" id="sp-pip-from-fav">★ Desde Favoritos</button>
                    <button type="button" class="hub-quick-btn" id="sp-pip-from-pad">📌 Desde Bloc</button>
                    <button type="button" class="hub-quick-btn" id="sp-pip-ins-all">Insertar todos</button>
                    <button type="button" class="hub-quick-btn" id="sp-pip-clear">Limpiar</button>
                  </div>
                </div>
                <div class="sp-pip-grid" id="sp-pip-grid"></div>
              </div>
            </div>

            <!-- 6. EXTRA FUNCTIONS -->
            <div class="sp-pane" id="sp-pane-extra">
              <div class="sp-group">
                <div class="sp-group-title">Bloc rápido sincronizado</div>
                <textarea class="sp-textarea" id="sp-pad-input" placeholder="Combina símbolos aquí…"></textarea>
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  <button type="button" class="hub-quick-btn" id="sp-exp-txt">Copiar texto</button>
                  <button type="button" class="hub-quick-btn" id="sp-exp-html">HTML</button>
                  <button type="button" class="hub-quick-btn" id="sp-exp-css">CSS</button>
                  <button type="button" class="hub-quick-btn" id="sp-exp-js">JS \\u{}</button>
                  <button type="button" class="hub-quick-btn" id="sp-exp-json">JSON Array</button>
                  <button type="button" class="hub-quick-btn" id="sp-exp-md">Markdown</button>
                  <button type="button" class="hub-quick-btn" id="sp-pad-send-pip">Enviar al PiP</button>
                </div>
              </div>

              <div class="sp-group">
                <div class="sp-group-title">Temporizador de enfoque (Pomodoro)</div>
                <div class="sp-toggle-row" style="flex-wrap:wrap">
                  <div style="display:flex;align-items:center;gap:14px">
                    <span class="sp-pomo-time" id="sp-pomo-time">${formatPomo(pomoSec)}</span>
                    <div style="display:flex;gap:5px">
                      <button type="button" class="hub-quick-btn" data-pomo-min="25">25m</button>
                      <button type="button" class="hub-quick-btn" data-pomo-min="15">15m</button>
                      <button type="button" class="hub-quick-btn" data-pomo-min="5">5m</button>
                    </div>
                  </div>
                  <div style="display:flex;gap:8px">
                    <button type="button" class="sp-action primary" id="sp-pomo-start">Iniciar</button>
                    <button type="button" class="sp-action" id="sp-pomo-reset">Reiniciar</button>
                  </div>
                </div>
              </div>

              <div class="sp-group">
                <div class="sp-group-title">Datos, favoritos y respaldo</div>
                <div class="sp-grid">
                  <button type="button" class="sp-action" id="sp-copy-favs"><span>★ Copiar favoritos</span></button>
                  <button type="button" class="sp-action" id="sp-copy-hist"><span>⏱ Copiar historial</span></button>
                  <button type="button" class="sp-action" id="sp-open-favs-drawer"><span>🗂 Gestor colecciones</span></button>
                  <button type="button" class="sp-action" id="sp-backup-export"><span>↓ Exportar backup</span><small>JSON</small></button>
                  <label class="sp-action" style="cursor:pointer"><span>↑ Importar backup</span><small>JSON</small><input type="file" id="sp-backup-import" accept=".json" style="display:none"></label>
                  <button type="button" class="sp-action danger" id="sp-reset-all"><span>↺ Reset visual</span></button>
                </div>
              </div>

              <div class="sp-group">
                <div class="sp-group-title">Atajos de teclado</div>
                <div style="font-family:'DM Mono',monospace;font-size:11.5px;color:var(--text2);line-height:1.9">
                  Ctrl+, Ajustes · Ctrl+Shift+P Abrir PiP · Ctrl+Shift+M Loop audio · Ctrl+Shift+E Modo bajo CPU · Ctrl+Shift+D DevTools · Esc Cerrar
                </div>
              </div>
            </div>

          </div>
        </section>
      </div>
    `;
    document.body.appendChild(overlay);
    bindPanelEvents(overlay);
    populateJumpList();
    syncAudioUI();
    syncEcoUI();
    syncPipUI();
    syncPomoUI();
  }

  function switchPane(id) {
    activePane = id;
    const titles = { general:'General', look:'Apariencia', eco:'Chromebook y bajo consumo', audio:'Audio ambiente', pip:'PiP interactivo', extra:'Funciones extra' };
    document.querySelectorAll('.sp-nav-btn').forEach(b => b.classList.toggle('active', b.dataset.spTab === id));
    document.querySelectorAll('.sp-pane').forEach(p => p.classList.toggle('active', p.id === 'sp-pane-' + id));
    const h = document.getElementById('sp-head-title');
    if (h) h.textContent = titles[id] || 'Ajustes';
    if (id === 'pip') syncPipUI();
    if (id === 'extra') {
      const pi = document.getElementById('sp-pad-input');
      if (pi) pi.value = localStorage.getItem(LS.pad) || '';
    }
    if (id === 'general') populateJumpList();
  }

  function openPanel(tab) {
    buildPanel();
    const ov = document.getElementById('sp-overlay');
    ov?.classList.add('open');
    ov?.setAttribute('aria-hidden', 'false');
    if (tab) switchPane(tab);
    syncAudioUI();
    syncEcoUI();
    syncPipUI();
  }
  function closePanel() {
    const ov = document.getElementById('sp-overlay');
    ov?.classList.remove('open');
    ov?.setAttribute('aria-hidden', 'true');
  }
  window.__openSettingsPanel = openPanel;

  function populateJumpList(filter = '') {
    const grp = document.getElementById('sp-jump-group');
    const list = document.getElementById('sp-jump-list');
    const title = document.getElementById('sp-jump-title');
    if (!grp || !list) return;
    const q = filter.trim().toLowerCase();
    const items = [];
    if (PAGE === 'simbolos') {
      if (title) title.textContent = 'Ir a categoría';
      document.querySelectorAll('#main-tabs .tab-btn').forEach(btn => {
        items.push({ label: btn.textContent.trim(), active: btn.classList.contains('active'), fn: () => { if (typeof window.activateTab === 'function') window.activateTab(btn.dataset.tab); else btn.click(); closePanel(); } });
      });
    } else if (PAGE === 'tools') {
      if (title) title.textContent = 'Ir a herramienta';
      document.querySelectorAll('#tools-tabs .tab-btn').forEach(btn => {
        items.push({ label: btn.textContent.trim().replace(/\s*(nuevo|beta)\s*$/i, ''), active: btn.classList.contains('active'), fn: () => { btn.click(); closePanel(); } });
      });
    }
    if (!items.length) { grp.style.display = 'none'; return; }
    grp.style.display = 'flex';
    list.innerHTML = '';
    items.filter(it => !q || it.label.toLowerCase().includes(q)).forEach(it => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sp-action' + (it.active ? ' active' : '');
      b.textContent = it.label;
      b.onclick = it.fn;
      list.appendChild(b);
    });
  }

  function syncAudioUI() {
    const playBtn = document.getElementById('sp-audio-play');
    if (playBtn) playBtn.textContent = isPlaying ? '❚❚ Pausar' : '▶ Reproducir';
    const muteBtn = document.getElementById('sp-audio-mute');
    if (muteBtn) muteBtn.textContent = audioCfg.muted ? '🔇 Silenciado' : '🔊 Sonido';
    const vol = document.getElementById('sp-audio-vol');
    const volV = document.getElementById('sp-audio-vol-v');
    if (vol) vol.value = Math.round(audioCfg.volume * 100);
    if (volV) volV.textContent = Math.round(audioCfg.volume * 100) + '%';
    document.querySelectorAll('[data-sp-amode]').forEach(b => b.classList.toggle('active', b.dataset.spAmode === audioCfg.mode));
    document.querySelectorAll('[data-sp-sleep]').forEach(b => b.classList.toggle('active', +b.dataset.spSleep === +audioCfg.sleepMin));
    syncHeaderQuickState();
  }

  function syncEcoUI() {
    document.getElementById('sp-sw-eco-master')?.setAttribute('aria-checked', String(!!ecoCfg.enabled));
    document.getElementById('sp-sw-eco-blur')?.setAttribute('aria-checked', String(!!ecoCfg.noBlur));
    document.getElementById('sp-sw-eco-anim')?.setAttribute('aria-checked', String(!!ecoCfg.noAnim));
    document.getElementById('sp-sw-eco-lazy')?.setAttribute('aria-checked', String(!!ecoCfg.lazyGrid));
    document.getElementById('sp-sw-contrast')?.setAttribute('aria-checked', String(!!ecoCfg.highContrast));
    const qBtn = document.getElementById('sp-eco-quick-btn');
    if (qBtn) {
      qBtn.textContent = ecoCfg.enabled ? 'Desactivar' : 'Activar ahora';
      qBtn.classList.toggle('primary', !ecoCfg.enabled);
    }
    const note = document.getElementById('sp-rail-eco-note');
    if (note) note.textContent = ecoCfg.enabled ? 'Eco CPU activo' : (IS_CHROMEBOOK ? 'Chromebook detectado' : 'Modo estándar');
  }

  function syncPipUI() {
    const cnt = document.getElementById('sp-pip-count');
    if (cnt) cnt.textContent = String(pipQueue.length);
    const grid = document.getElementById('sp-pip-grid');
    if (!grid) return;
    grid.innerHTML = '';
    if (!pipQueue.length) {
      grid.innerHTML = '<div style="grid-column:1/-1;color:var(--text2);font-size:12.5px;padding:10px 0">No hay símbolos seleccionados. Pulsa 📌 en cualquier tarjeta o añádelo arriba.</div>';
      return;
    }
    pipQueue.forEach((item, idx) => {
      const card = document.createElement('div');
      card.className = 'sp-pip-card';
      const del = document.createElement('button');
      del.type = 'button'; del.className = 'sp-pip-del'; del.textContent = '×';
      del.onclick = () => removeFromPipQueue(idx);
      const gl = document.createElement('div');
      gl.className = 'sp-pip-glyph'; gl.textContent = item.sym;
      const lb = document.createElement('div');
      lb.className = 'sp-pip-label'; lb.textContent = item.label || '';
      const ins = document.createElement('button');
      ins.type = 'button'; ins.className = 'sp-pip-ins'; ins.textContent = 'Insertar';
      ins.onclick = () => {
        triggerInsert(item.sym);
        ins.textContent = '✓ Listo';
        setTimeout(() => { ins.textContent = 'Insertar'; }, 800);
      };
      card.append(del, gl, lb, ins);
      grid.appendChild(card);
    });
  }

  function syncHeaderQuickState() {
    const ab = document.getElementById('hub-quick-audio');
    if (ab) {
      ab.textContent = isPlaying ? '❚❚ Audio' : '♪ Audio';
      ab.classList.toggle('active', isPlaying);
    }
    const eb = document.getElementById('hub-quick-eco');
    if (eb) {
      eb.textContent = ecoCfg.enabled ? 'Eco ON' : 'Eco';
      eb.classList.toggle('active', !!ecoCfg.enabled);
    }
    const sb = document.getElementById('hub-settings-btn');
    if (sb) {
      const cnt = sb.querySelector('.hub-badge-count');
      if (cnt) cnt.textContent = pipQueue.length ? `· ${pipQueue.length} PiP` : '';
    }
  }

  function bindPanelEvents(overlay) {
    overlay.addEventListener('click', e => { if (e.target === overlay) closePanel(); });
    document.getElementById('sp-close-btn').onclick = closePanel;
    document.querySelectorAll('.sp-nav-btn').forEach(b => b.addEventListener('click', () => switchPane(b.dataset.spTab)));

    // General quick actions
    document.getElementById('sp-act-pip').onclick = () => { closePanel(); openInteractivePiP(); };
    document.getElementById('sp-act-audio').onclick = () => toggleAudio();
    document.getElementById('sp-act-eco').onclick = () => { ecoCfg.enabled = !ecoCfg.enabled; applyEcoMode(); hubToast(ecoCfg.enabled ? 'Modo bajo consumo CPU activado' : 'Modo estándar restaurado'); };
    document.getElementById('sp-act-random').onclick = () => {
      closePanel();
      document.getElementById('random-sym-btn')?.click();
      document.getElementById('random-detail-btn')?.click();
    };
    document.getElementById('sp-act-pangram').onclick = () => { closePanel(); document.getElementById('pangram-trigger-btn')?.click(); };
    document.getElementById('sp-act-float').onclick = () => { document.getElementById('catbar-float-btn')?.click(); hubToast('Barra de tabs alternada'); };
    document.getElementById('sp-act-fullscreen').onclick = () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
      else document.exitFullscreen?.().catch(() => {});
    };
    document.getElementById('sp-act-devtools').onclick = () => {
      closePanel();
      if (typeof window.__openDevTools === 'function') window.__openDevTools();
      else document.getElementById('devtools-trigger-btn')?.click();
    };
    document.getElementById('sp-act-share').onclick = () => {
      closePanel();
      const sp = document.getElementById('share-popup');
      if (sp) sp.classList.toggle('open');
      else copySilent(location.href).then(() => hubToast('Enlace copiado'));
    };
    document.getElementById('sp-jump-filter')?.addEventListener('input', e => populateJumpList(e.target.value));

    // Appearance
    document.querySelectorAll('[data-hub-theme]').forEach(b => b.addEventListener('click', () => applyHubTheme(b.dataset.hubTheme)));
    document.querySelectorAll('[data-hub-glass]').forEach(b => b.addEventListener('click', () => {
      const p = GLASS_PRESETS[b.dataset.hubGlass];
      if (p) applyHubGlass(p);
    }));
    document.getElementById('sp-glass-blur')?.addEventListener('input', e => applyHubGlass({ blur: +e.target.value }));
    document.getElementById('sp-glass-alpha')?.addEventListener('input', e => applyHubGlass({ alpha: +e.target.value }));
    document.getElementById('sp-glass-spec')?.addEventListener('input', e => applyHubGlass({ spec: +e.target.value }));
    document.getElementById('sp-sw-specular')?.addEventListener('click', () => applyHubGlass({ specular: !glassCfg.specular }));
    document.getElementById('sp-sw-orbs')?.addEventListener('click', () => applyHubGlass({ orbs: !glassCfg.orbs }));

    document.querySelectorAll('[data-hub-symfont]').forEach(b => b.addEventListener('click', () => applyHubTypo({ font: b.dataset.hubSymfont })));
    document.getElementById('sp-sym-size')?.addEventListener('input', e => {
      const v = +e.target.value;
      document.getElementById('sp-sym-size-v').textContent = v + 'px';
      localStorage.setItem(LS.size, String(v));
      if (typeof window.applySizeSlider === 'function') window.applySizeSlider(v);
      else document.querySelectorAll('.symbol').forEach(el => { el.style.fontSize = v + 'px'; });
    });
    document.getElementById('sp-typo-radius')?.addEventListener('input', e => applyHubTypo({ radius: +e.target.value }));
    document.getElementById('sp-sw-compact')?.addEventListener('click', e => {
      const on = document.body.classList.toggle('compact-mode');
      localStorage.setItem(LS.compact, on ? '1' : '0');
      e.currentTarget.setAttribute('aria-checked', String(on));
    });
    document.getElementById('sp-sw-names')?.addEventListener('click', () => applyHubTypo({ hideNames: !typoCfg.hideNames }));
    document.getElementById('sp-sw-spring')?.addEventListener('click', () => applyHubTypo({ spring: !typoCfg.spring }));
    document.getElementById('sp-sw-contrast')?.addEventListener('click', () => { ecoCfg.highContrast = !ecoCfg.highContrast; applyEcoMode(); });

    // Eco / Chromebook
    const toggleEco = () => {
      ecoCfg.enabled = !ecoCfg.enabled;
      applyEcoMode();
      hubToast(ecoCfg.enabled ? 'Modo bajo consumo CPU activado' : 'Modo estándar restaurado');
    };
    document.getElementById('sp-sw-eco-master')?.addEventListener('click', toggleEco);
    document.getElementById('sp-eco-quick-btn')?.addEventListener('click', toggleEco);
    document.getElementById('sp-sw-eco-blur')?.addEventListener('click', () => { ecoCfg.noBlur = !ecoCfg.noBlur; applyEcoMode(); });
    document.getElementById('sp-sw-eco-anim')?.addEventListener('click', () => { ecoCfg.noAnim = !ecoCfg.noAnim; applyEcoMode(); });
    document.getElementById('sp-sw-eco-lazy')?.addEventListener('click', () => { ecoCfg.lazyGrid = !ecoCfg.lazyGrid; applyEcoMode(); });

    // Audio
    document.getElementById('sp-audio-play')?.addEventListener('click', () => toggleAudio());
    document.getElementById('sp-audio-mute')?.addEventListener('click', () => { audioCfg.muted = !audioCfg.muted; applyAudioVolume(); });
    document.getElementById('sp-audio-vol')?.addEventListener('input', e => {
      audioCfg.volume = +e.target.value / 100;
      if (audioCfg.volume > 0 && audioCfg.muted) audioCfg.muted = false;
      applyAudioVolume();
    });
    document.querySelectorAll('[data-sp-amode]').forEach(b => b.addEventListener('click', () => switchAudioMode(b.dataset.spAmode)));
    document.querySelectorAll('[data-sp-sleep]').forEach(b => b.addEventListener('click', () => scheduleSleep(+b.dataset.spSleep)));

    // PiP
    document.getElementById('sp-pip-launch')?.addEventListener('click', () => { closePanel(); openInteractivePiP(); });
    document.getElementById('sp-pip-video-launch')?.addEventListener('click', () => { closePanel(); openVideoPiP(); });
    document.getElementById('sp-sw-selmode')?.addEventListener('click', e => {
      const on = document.body.classList.toggle('hub-select-mode');
      e.currentTarget.setAttribute('aria-checked', String(on));
      hubToast(on ? 'Pulsa cualquier tarjeta para añadirla al PiP' : 'Modo selección desactivado');
    });
    const addInp = document.getElementById('sp-pip-add-inp');
    const doAddPip = () => { if (addInp?.value.trim()) { addToPipQueue(addInp.value.trim()); addInp.value = ''; } };
    document.getElementById('sp-pip-add-btn')?.addEventListener('click', doAddPip);
    addInp?.addEventListener('keydown', e => { if (e.key === 'Enter') doAddPip(); });
    document.getElementById('sp-pip-from-fav')?.addEventListener('click', () => {
      const favs = readJSON(LS.fav, []);
      if (!favs.length) return hubToast('No tienes favoritos guardados');
      let added = 0;
      favs.slice(0, 24).forEach(f => {
        if (f?.sym && !pipQueue.some(x => x.sym === f.sym)) {
          pipQueue.push({ sym: f.sym, cp: f.cp || [...f.sym][0].codePointAt(0), label: 'Favorito' });
          added++;
        }
      });
      savePipQueue();
      hubToast(`${added} favoritos añadidos al PiP`);
    });
    document.getElementById('sp-pip-from-pad')?.addEventListener('click', () => {
      const txt = (localStorage.getItem(LS.pad) || '').trim();
      if (!txt) return hubToast('El bloc está vacío');
      [...txt].slice(0, 30).forEach(ch => {
        if (ch.trim() && !pipQueue.some(x => x.sym === ch)) {
          pipQueue.push({ sym: ch, cp: ch.codePointAt(0), label: 'U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4,'0') });
        }
      });
      savePipQueue();
      hubToast('Bloc cargado en el PiP');
    });
    document.getElementById('sp-pip-ins-all')?.addEventListener('click', () => triggerInsert(pipQueue.map(x => x.sym).join('')));
    document.getElementById('sp-pip-clear')?.addEventListener('click', () => { pipQueue = []; savePipQueue(); });

    // Extra tab: Scratchpad & multi-format exporters
    const padInp = document.getElementById('sp-pad-input');
    padInp?.addEventListener('input', () => {
      localStorage.setItem(LS.pad, padInp.value);
      const orig = document.getElementById('scratchpad-input');
      if (orig) orig.value = padInp.value;
    });
    const exportPad = (fmt) => {
      const val = (padInp?.value || localStorage.getItem(LS.pad) || pipQueue.map(x => x.sym).join(''));
      if (!val) return hubToast('No hay símbolos en el bloc ni en el PiP');
      const cps = [...val];
      let out = val;
      if (fmt === 'html') out = cps.map(c => '&#x' + c.codePointAt(0).toString(16).toUpperCase() + ';').join('');
      if (fmt === 'css') out = cps.map(c => '\\' + c.codePointAt(0).toString(16).toUpperCase().padStart(4,'0')).join('');
      if (fmt === 'js') out = cps.map(c => '\\u{' + c.codePointAt(0).toString(16).toUpperCase() + '}').join('');
      if (fmt === 'json') out = JSON.stringify(cps);
      if (fmt === 'md') out = '| Símbolo | Unicode | Decimal |\n|---|---|---|\n' + cps.map(c => `| ${c} | U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4,'0')} | ${c.codePointAt(0)} |`).join('\n');
      copySilent(out).then(() => hubToast('Copiado como ' + fmt.toUpperCase()));
    };
    document.getElementById('sp-exp-txt')?.addEventListener('click', () => exportPad('txt'));
    document.getElementById('sp-exp-html')?.addEventListener('click', () => exportPad('html'));
    document.getElementById('sp-exp-css')?.addEventListener('click', () => exportPad('css'));
    document.getElementById('sp-exp-js')?.addEventListener('click', () => exportPad('js'));
    document.getElementById('sp-exp-json')?.addEventListener('click', () => exportPad('json'));
    document.getElementById('sp-exp-md')?.addEventListener('click', () => exportPad('md'));
    document.getElementById('sp-pad-send-pip')?.addEventListener('click', () => document.getElementById('sp-pip-from-pad')?.click());

    // Pomodoro
    document.querySelectorAll('[data-pomo-min]').forEach(b => b.addEventListener('click', () => {
      clearInterval(pomoTimer); pomoRunning = false;
      pomoSec = +b.dataset.pomoMin * 60;
      syncPomoUI();
    }));
    document.getElementById('sp-pomo-start')?.addEventListener('click', togglePomo);
    document.getElementById('sp-pomo-reset')?.addEventListener('click', () => {
      clearInterval(pomoTimer); pomoRunning = false; pomoSec = 25 * 60; syncPomoUI();
    });

    // Backup & Favorites
    document.getElementById('sp-copy-favs')?.addEventListener('click', () => {
      const f = readJSON(LS.fav, []).map(x => x.sym).join(' ');
      if (!f) return hubToast('No hay favoritos');
      copySilent(f).then(() => hubToast('Favoritos copiados'));
    });
    document.getElementById('sp-copy-hist')?.addEventListener('click', () => {
      const h = readJSON(LS.hist, []).map(x => x.sym).join(' ');
      if (!h) return hubToast('Historial vacío');
      copySilent(h).then(() => hubToast('Historial copiado'));
    });
    document.getElementById('sp-open-favs-drawer')?.addEventListener('click', () => {
      closePanel();
      if (typeof window.openDrawer === 'function') window.openDrawer('cols');
      else location.href = '/simbolos.html';
    });
    document.getElementById('sp-backup-export')?.addEventListener('click', () => {
      const payload = {
        app: 'simbolos',
        exportedAt: new Date().toISOString(),
        data: {}
      };
      Object.values(LS).forEach(k => {
        const v = localStorage.getItem(k);
        if (v !== null) payload.data[k] = v;
      });
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'simbolos-backup.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      hubToast('Backup descargado');
    });
    document.getElementById('sp-backup-import')?.addEventListener('change', e => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          const map = parsed.data || parsed;
          Object.keys(map).forEach(k => {
            if (k.startsWith('sym_') || k === 'catbar_float') localStorage.setItem(k, map[k]);
          });
          hubToast('Backup importado — recargando…');
          setTimeout(() => location.reload(), 600);
        } catch { hubToast('Archivo JSON inválido'); }
      };
      reader.readAsText(file);
    });
    document.getElementById('sp-reset-all')?.addEventListener('click', () => {
      ecoCfg = Object.assign({}, DEFAULT_ECO);
      applyHubGlass(DEFAULT_GLASS);
      applyHubTypo({ font: '', radius: 18, hideNames: false, spring: true });
      applyHubTheme('auto');
      applyEcoMode();
      hubToast('Ajustes visuales restablecidos');
    });
  }

  /* ── MOUNT SINGLE HEADER CONTROLS ── */
  function mountHeaderTrigger() {
    const hdr = document.querySelector('.header-top') || document.querySelector('.hdr-inner');
    if (!hdr || document.getElementById('hub-settings-btn')) return;

    // Compact quick strip: Audio toggle + Eco toggle + PiP button + single Ajustes panel button
    const audioBtn = document.createElement('button');
    audioBtn.type = 'button';
    audioBtn.id = 'hub-quick-audio';
    audioBtn.className = 'hub-quick-btn';
    audioBtn.title = 'Reproducir / pausar loop tranquilo (Ctrl+Shift+M)';
    audioBtn.textContent = '♪ Audio';
    audioBtn.onclick = () => toggleAudio();

    const ecoBtn = document.createElement('button');
    ecoBtn.type = 'button';
    ecoBtn.id = 'hub-quick-eco';
    ecoBtn.className = 'hub-quick-btn';
    ecoBtn.title = 'Modo bajo consumo CPU para Chromebook (Ctrl+Shift+E)';
    ecoBtn.textContent = ecoCfg.enabled ? 'Eco ON' : 'Eco';
    ecoBtn.onclick = () => {
      ecoCfg.enabled = !ecoCfg.enabled;
      applyEcoMode();
      hubToast(ecoCfg.enabled ? 'Modo bajo consumo CPU activado' : 'Modo estándar restaurado');
    };

    const pipBtn = document.createElement('button');
    pipBtn.type = 'button';
    pipBtn.id = 'hub-quick-pip';
    pipBtn.className = 'hub-quick-btn';
    pipBtn.title = 'Abrir PiP interactivo (Ctrl+Shift+P)';
    pipBtn.textContent = '⧉ PiP';
    pipBtn.onclick = openInteractivePiP;

    const settingsBtn = document.createElement('button');
    settingsBtn.type = 'button';
    settingsBtn.id = 'hub-settings-btn';
    settingsBtn.title = 'Panel único de ajustes (Ctrl+,)';
    settingsBtn.innerHTML = `<span>⚙</span><span class="hub-btn-lbl">Ajustes</span><span class="hub-badge-count">${pipQueue.length ? '· ' + pipQueue.length + ' PiP' : ''}</span>`;
    settingsBtn.onclick = () => openPanel('general');

    const wrap = document.createElement('div');
    wrap.id = 'hub-inline-strip';
    wrap.append(audioBtn, ecoBtn, pipBtn, settingsBtn);
    hdr.appendChild(wrap);
  }

  /* ── CROSS-TAB SYNC ── */
  bc?.addEventListener('message', e => {
    const d = e.data;
    if (!d) return;
    if (d.type === 'insert' && d.value) {
      if (lastFocusedField && lastFocusedField.isConnected && document.hasFocus()) {
        insertTextIntoField(d.value, lastFocusedField);
        hubToast('Insertado desde PiP: ' + d.value);
      }
    } else if (d.type === 'pipQueue' && Array.isArray(d.pipQueue)) {
      pipQueue = d.pipQueue;
      syncPipUI();
      renderPipWindow();
      syncCardPinBadges();
      syncHeaderQuickState();
    } else if (d.type === 'eco' && d.ecoCfg) {
      ecoCfg = Object.assign({}, DEFAULT_ECO, d.ecoCfg);
      document.body.classList.toggle('eco-mode', !!ecoCfg.enabled);
      document.body.classList.toggle('eco-no-blur', !!(ecoCfg.enabled && ecoCfg.noBlur));
      document.body.classList.toggle('eco-no-anim', !!(ecoCfg.enabled && ecoCfg.noAnim));
      document.body.classList.toggle('eco-lazy-grid', !!(ecoCfg.enabled && ecoCfg.lazyGrid));
      document.body.classList.toggle('hub-high-contrast', !!ecoCfg.highContrast);
      syncEcoUI();
      syncHeaderQuickState();
    } else if (d.type === 'theme' && d.id) {
      if (d.id === 'auto') document.body.removeAttribute('data-theme');
      else document.body.setAttribute('data-theme', d.id);
      document.querySelectorAll('.sp-swatch[data-hub-theme]').forEach(b => b.classList.toggle('active', b.dataset.hubTheme === d.id));
    } else if (d.type === 'glass' && d.glassCfg) {
      glassCfg = Object.assign({}, DEFAULT_GLASS, d.glassCfg);
      const r = document.documentElement.style;
      r.setProperty('--lg-blur', glassCfg.blur + 'px');
      r.setProperty('--lg-alpha', (glassCfg.alpha / 100).toFixed(2));
      r.setProperty('--lg-spec', (glassCfg.spec / 100).toFixed(2));
    }
  });

  /* ── KEYBOARD SHORTCUTS ── */
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === ',') {
      e.preventDefault();
      const ov = document.getElementById('sp-overlay');
      if (ov?.classList.contains('open')) closePanel(); else openPanel();
    } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
      e.preventDefault();
      openInteractivePiP();
    } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'm') {
      e.preventDefault();
      toggleAudio();
    } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'e') {
      e.preventDefault();
      ecoCfg.enabled = !ecoCfg.enabled;
      applyEcoMode();
      hubToast(ecoCfg.enabled ? 'Modo bajo consumo CPU activado' : 'Modo estándar restaurado');
    } else if (e.key === 'Escape') {
      if (document.getElementById('sp-overlay')?.classList.contains('open')) closePanel();
    }
  });

  /* ── INIT ── */
  function init() {
    applyEcoMode();
    applyHubGlass();
    applyHubTypo();
    mountHeaderTrigger();
    syncHeaderQuickState();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
