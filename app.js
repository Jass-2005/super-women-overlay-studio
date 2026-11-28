/**
 * Photo Overlay Studio - Pro Campaign Edition
 * Features:
 * - Multi-Ratio (4:5, 9:16, 1:1, 16:9)
 * - Faint Bottom-Left Serial Watermark (YENOH-RS-SM-DDMMYY-SNO, YENOH-SL-BL-..., Custom)
 * - Auto-incrementing SNO in batch queue
 * - Frosted Blur Extension & Smart Dynamic Photo Color Gradients
 * - Campaign Name / Caption Badge layer
 * - Copy to Clipboard (WhatsApp / Telegram instant pasting)
 * - Single-Click ZIP Export (JSZip) & Direct Downloads
 * - Dynamic Overlay Manager with localStorage persistence
 */

(function () {
  'use strict';

  // --- Date Formatter helper (DDMMYY) ---
  function getTodayDDMMYY() {
    const now = new Date();
    const d = String(now.getDate()).padStart(2, '0');
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const y = String(now.getFullYear()).slice(-2);
    return `${d}${m}${y}`;
  }

  // --- Configuration & Constants ---
  const CONFIG = {
    ratios: {
      '4:5': {
        width: 1080,
        height: 1350,
        defaultFileName: 'rajasansi-superwomen-overlay-4x5.png',
        defaultName: 'Super Women 4:5 (Official)',
        className: 'ratio-4-5',
        title: '1080 × 1350 px (4:5 Portrait)'
      },
      '9:16': {
        width: 1080,
        height: 1920,
        defaultFileName: 'rajasansi-superwomen-overlay-9x16.png',
        defaultName: 'Super Women 9:16 (Official)',
        className: 'ratio-9-16',
        title: '1080 × 1920 px (9:16 Story / Reel)'
      },
      '1:1': {
        width: 1080,
        height: 1080,
        defaultFileName: '',
        defaultName: '1:1 Square Frame',
        className: 'ratio-1-1',
        title: '1080 × 1080 px (1:1 Square)'
      },
      '16:9': {
        width: 1920,
        height: 1080,
        defaultFileName: '',
        defaultName: '16:9 Banner Frame',
        className: 'ratio-16-9',
        title: '1920 × 1080 px (16:9 Landscape)'
      }
    },
    watermarkPresets: {
      sm_superwoman: {
        prefix: 'YENOH-RS-SM',
        label: 'Sonia Maan Super Woman'
      },
      sl_bl: {
        prefix: 'YENOH-SL-BL',
        label: 'Samrala - Barjinder Lopon'
      },
      pb_gen: {
        prefix: 'YENOH-PB-GEN',
        label: 'Punjab General Campaign'
      },
      custom: {
        prefix: 'YENOH-CUSTOM',
        label: 'Custom'
      }
    },
    storageKey: 'photo_studio_custom_overlays_v2',
    settingsKey: 'photo_studio_settings_v1',
    themeKey: 'photo_studio_theme',
    minScale: 0.4,
    maxScale: 2.5
  };

  // Per-photo framing/background settings that new uploads inherit
  const FRAMING_KEYS = ['bgType', 'framingMode', 'frostedStyle', 'blurRadius', 'edgeStyle'];
  const DEFAULT_FRAMING = {
    bgType: 'frosted',
    framingMode: 'fit-width',
    frostedStyle: 'glass',
    blurRadius: 45,
    edgeStyle: 'crisp'
  };

  // --- Small helpers ---
  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  // Strip characters that are illegal in Windows/macOS/Linux filenames
  function sanitizeFilename(name) {
    return String(name || '')
      .replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 150) || 'media';
  }

  function makeUniqueName(filename, usedSet) {
    if (!usedSet.has(filename.toLowerCase())) {
      usedSet.add(filename.toLowerCase());
      return filename;
    }
    const dot = filename.lastIndexOf('.');
    const base = dot > 0 ? filename.slice(0, dot) : filename;
    const ext = dot > 0 ? filename.slice(dot) : '';
    let n = 2;
    while (usedSet.has(`${base} (${n})${ext}`.toLowerCase())) n++;
    const unique = `${base} (${n})${ext}`;
    usedSet.add(unique.toLowerCase());
    return unique;
  }

  function canvasToBlob(canvas, mime, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not encode image'));
      }, mime, quality);
    });
  }

  function isRotatedSideways(photo) {
    return photo && (photo.rotation === 90 || photo.rotation === 270);
  }

  // --- State ---
  const state = {
    currentRatio: '4:5',
    activePhotoIndex: -1,
    photos: [], // Array of photo objects
    overlays: [], // Array of overlay objects: { id, name, ratio, src, img, isDefault }
    activeOverlayId: {
      '4:5': 'default_4_5',
      '9:16': 'default_9_16',
      '1:1': 'none',
      '16:9': 'none'
    },
    showOverlay: true,
    overlayOpacity: 1.0,
    exportFormat: 'png',
    batchExportMode: 'zip', // 'zip' or 'direct'
    
    // Watermark State
    enableWatermark: true,
    watermarkPreset: 'sm_superwoman',
    customWatermarkPrefix: 'YENOH-PB-01',
    watermarkDate: getTodayDDMMYY(),
    watermarkStartSno: 1,
    watermarkOpacity: 0.45,

    // Caption Badge State
    enableCaption: false,
    captionText: 'ਸੋਨੀਆ ਮਾਨ | ਹਲਕਾ ਰਾਜਾਸਾਂਸੀ',
    captionPosition: 'bottom-center',
    captionStyle: 'glass',

    // Framing defaults applied to newly added media (last-used settings)
    framingDefaults: Object.assign({}, DEFAULT_FRAMING),

    isDragging: false,
    isExporting: false,
    dragStart: { x: 0, y: 0 },
    initialPan: { x: 0, y: 0 },
    pinchStart: null,
    pendingNewOverlay: null,
    videoLoopId: null,
    backendCapabilities: {
      available: false,
      heif: false,
      ffmpeg: false
    }
  };

  // --- DOM Elements ---
  const elements = {
    // Header & Global
    html: document.documentElement,
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    batchExportBtn: document.getElementById('batchExportBtn'),
    copyClipboardBtn: document.getElementById('copyClipboardBtn'),
    
    // Ratio
    ratioInputs: document.querySelectorAll('input[name="aspectRatio"]'),
    
    // Upload & Queue
    fileInput: document.getElementById('fileInput'),
    dropZone: document.getElementById('dropZone'),
    selectFilesBtn: document.getElementById('selectFilesBtn'),
    queueContainer: document.getElementById('queueContainer'),
    queueList: document.getElementById('queueList'),
    queueCount: document.getElementById('queueCount'),

    // Watermark Elements
    enableWatermarkCheck: document.getElementById('enableWatermarkCheck'),
    watermarkPresetSelect: document.getElementById('watermarkPresetSelect'),
    customWatermarkGroup: document.getElementById('customWatermarkGroup'),
    customWatermarkInput: document.getElementById('customWatermarkInput'),
    watermarkDateInput: document.getElementById('watermarkDateInput'),
    watermarkStartSnoInput: document.getElementById('watermarkStartSnoInput'),
    watermarkOpacitySlider: document.getElementById('watermarkOpacitySlider'),
    watermarkOpacityValue: document.getElementById('watermarkOpacityValue'),
    watermarkPreviewBadge: document.getElementById('watermarkPreviewBadge'),

    // Background & Framing
    bgTypeSelect: document.getElementById('bgTypeSelect'),
    framingSelect: document.getElementById('framingSelect'),
    frostedStyleSelect: document.getElementById('frostedStyleSelect'),
    frostedStyleGroup: document.getElementById('frostedStyleGroup'),
    blurRadiusSlider: document.getElementById('blurRadiusSlider'),
    blurRadiusValue: document.getElementById('blurRadiusValue'),
    blurRadiusGroup: document.getElementById('blurRadiusGroup'),
    edgeStyleSelect: document.getElementById('edgeStyleSelect'),

    // Caption Badge
    enableCaptionCheck: document.getElementById('enableCaptionCheck'),
    captionFieldsGroup: document.getElementById('captionFieldsGroup'),
    captionTextInput: document.getElementById('captionTextInput'),
    captionPositionSelect: document.getElementById('captionPositionSelect'),
    captionStyleSelect: document.getElementById('captionStyleSelect'),

    // Transforms & Adjustments
    zoomSlider: document.getElementById('zoomSlider'),
    zoomValue: document.getElementById('zoomValue'),
    panXSlider: document.getElementById('panXSlider'),
    panYSlider: document.getElementById('panYSlider'),
    rotateLeftBtn: document.getElementById('rotateLeftBtn'),
    flipHBtn: document.getElementById('flipHBtn'),
    resetTransformBtn: document.getElementById('resetTransformBtn'),

    // Overlay Settings & Management
    showOverlayCheck: document.getElementById('showOverlayCheck'),
    overlayOpacitySlider: document.getElementById('overlayOpacitySlider'),
    opacityValue: document.getElementById('opacityValue'),
    overlayMetaInfo: document.getElementById('overlayMetaInfo'),
    addNewOverlayBtn: document.getElementById('addNewOverlayBtn'),
    overlayFileInput: document.getElementById('overlayFileInput'),
    activeOverlaySelect: document.getElementById('activeOverlaySelect'),
    overlayGallery: document.getElementById('overlayGallery'),

    // Add Overlay Dialog
    addOverlayDialog: document.getElementById('addOverlayDialog'),
    addOverlayForm: document.getElementById('addOverlayForm'),
    newOverlayPreviewImg: document.getElementById('newOverlayPreviewImg'),
    newOverlayMetaText: document.getElementById('newOverlayMetaText'),
    newOverlayNameInput: document.getElementById('newOverlayNameInput'),
    newOverlayRatioSelect: document.getElementById('newOverlayRatioSelect'),
    cancelAddOverlayBtn: document.getElementById('cancelAddOverlayBtn'),
    closeOverlayDialogBtn: document.getElementById('closeOverlayDialogBtn'),

    // Export
    exportFormatSelect: document.getElementById('exportFormatSelect'),
    batchDownloadModeSelect: document.getElementById('batchDownloadModeSelect'),
    downloadCurrentBtn: document.getElementById('downloadCurrentBtn'),

    // Canvas & Stage
    stageDimensionText: document.getElementById('stageDimensionText'),
    fitStatusBadge: document.getElementById('fitStatusBadge'),
    canvasViewport: document.getElementById('canvasViewport'),
    canvasWrapper: document.getElementById('canvasWrapper'),
    mainCanvas: document.getElementById('mainCanvas'),
    emptyState: document.getElementById('emptyState'),
    emptySelectBtn: document.getElementById('emptySelectBtn'),

    // Video Player Bar
    videoPlayerBar: document.getElementById('videoPlayerBar'),
    videoPlayPauseBtn: document.getElementById('videoPlayPauseBtn'),
    videoSeekSlider: document.getElementById('videoSeekSlider'),
    videoTimeDisplay: document.getElementById('videoTimeDisplay'),
    videoMuteBtn: document.getElementById('videoMuteBtn'),
    videoSnapshotBtn: document.getElementById('videoSnapshotBtn'),

    // Notifications & Dialogs
    notificationToast: document.getElementById('notificationToast'),
    progressDialog: document.getElementById('progressDialog'),
    progressBarFill: document.getElementById('progressBarFill'),
    progressStatusText: document.getElementById('progressStatusText')
  };

  const ctx = elements.mainCanvas.getContext('2d');

  // --- Watermark Code Generator ---
  function formatSno(num) {
    return String(num).padStart(3, '0');
  }

  function getWatermarkCodeForIndex(index) {
    if (!state.enableWatermark) return '';
    let prefix;
    if (state.watermarkPreset === 'custom') {
      prefix = state.customWatermarkPrefix || CONFIG.watermarkPresets.custom.prefix;
    } else {
      const preset = CONFIG.watermarkPresets[state.watermarkPreset] || CONFIG.watermarkPresets.sm_superwoman;
      prefix = preset.prefix;
    }

    const dateStr = state.watermarkDate || getTodayDDMMYY();
    const currentSno = (parseInt(state.watermarkStartSno, 10) || 1) + index;
    return `${prefix}-${dateStr}-${formatSno(currentSno)}`;
  }

  function updateWatermarkPreviewUI() {
    const activeIdx = Math.max(0, state.activePhotoIndex);
    const code = getWatermarkCodeForIndex(activeIdx);
    if (elements.watermarkPreviewBadge) {
      elements.watermarkPreviewBadge.textContent = state.enableWatermark ? code : '(Watermark Disabled)';
      elements.watermarkPreviewBadge.style.opacity = state.enableWatermark ? '1' : '0.5';
    }
  }

  // --- Initialize Overlays Library ---
  function initOverlaysLibrary() {
    const default45Src = (typeof OVERLAYS_DATA !== 'undefined' && OVERLAYS_DATA['4:5']) 
      ? OVERLAYS_DATA['4:5'].dataUrl 
      : CONFIG.ratios['4:5'].defaultFileName;
    
    const default916Src = (typeof OVERLAYS_DATA !== 'undefined' && OVERLAYS_DATA['9:16']) 
      ? OVERLAYS_DATA['9:16'].dataUrl 
      : CONFIG.ratios['9:16'].defaultFileName;

    const default45 = createOverlayObject('default_4_5', CONFIG.ratios['4:5'].defaultName, '4:5', default45Src, true);
    const default916 = createOverlayObject('default_9_16', CONFIG.ratios['9:16'].defaultName, '9:16', default916Src, true);

    state.overlays = [default45, default916];

    try {
      const stored = localStorage.getItem(CONFIG.storageKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          parsed.forEach(item => {
            const customOverlay = createOverlayObject(item.id, item.name, item.ratio, item.src, false);
            state.overlays.push(customOverlay);
          });
        }
      }
    } catch (e) {
      console.warn('Could not read stored custom overlays:', e);
    }

    updateOverlaysUI();
  }

  function createOverlayObject(id, name, ratio, src, isDefault) {
    const img = new Image();
    img.src = src;
    img.onload = () => renderCanvas();
    return {
      id: id,
      name: name,
      ratio: ratio,
      src: src,
      img: img,
      isDefault: isDefault
    };
  }

  function saveCustomOverlaysToStorage() {
    try {
      const customOnly = state.overlays
        .filter(o => !o.isDefault)
        .map(o => ({
          id: o.id,
          name: o.name,
          ratio: o.ratio,
          src: o.src
        }));
      localStorage.setItem(CONFIG.storageKey, JSON.stringify(customOnly));
      return true;
    } catch (e) {
      console.warn('Could not save custom overlays to localStorage:', e);
      showToast('Overlay is active, but too large to remember after reload (browser storage full).');
      return false;
    }
  }

  // --- Settings persistence (watermark, caption, export, theme) ---
  const PERSISTED_KEYS = [
    'enableWatermark', 'watermarkPreset', 'customWatermarkPrefix', 'watermarkStartSno', 'watermarkOpacity',
    'enableCaption', 'captionText', 'captionPosition', 'captionStyle',
    'showOverlay', 'overlayOpacity', 'exportFormat', 'batchExportMode',
    'currentRatio', 'activeOverlayId', 'framingDefaults'
  ];

  function loadSettings() {
    try {
      const raw = localStorage.getItem(CONFIG.settingsKey);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;
      PERSISTED_KEYS.forEach(key => {
        if (!(key in saved)) return;
        if (key === 'activeOverlayId' || key === 'framingDefaults') {
          state[key] = Object.assign({}, state[key], saved[key]);
        } else if (key === 'currentRatio') {
          if (CONFIG.ratios[saved[key]]) state.currentRatio = saved[key];
        } else {
          state[key] = saved[key];
        }
      });
    } catch (e) {
      console.warn('Could not read saved settings:', e);
    }
  }

  let saveSettingsTimer = null;
  function saveSettings() {
    clearTimeout(saveSettingsTimer);
    saveSettingsTimer = setTimeout(() => {
      try {
        const out = {};
        PERSISTED_KEYS.forEach(key => { out[key] = state[key]; });
        localStorage.setItem(CONFIG.settingsKey, JSON.stringify(out));
      } catch (e) {
        console.warn('Could not save settings:', e);
      }
    }, 250);
  }

  // Push loaded state into every form control so UI and state always agree
  function syncGlobalControlsFromState() {
    const setVal = (el, v) => { if (el) el.value = v; };
    const setChk = (el, v) => { if (el) el.checked = !!v; };

    elements.ratioInputs.forEach(input => { input.checked = input.value === state.currentRatio; });

    setChk(elements.enableWatermarkCheck, state.enableWatermark);
    setVal(elements.watermarkPresetSelect, state.watermarkPreset);
    setVal(elements.customWatermarkInput, state.customWatermarkPrefix);
    setVal(elements.watermarkDateInput, state.watermarkDate);
    setVal(elements.watermarkStartSnoInput, state.watermarkStartSno);
    const wmPct = Math.round(state.watermarkOpacity * 100);
    setVal(elements.watermarkOpacitySlider, wmPct);
    if (elements.watermarkOpacityValue) elements.watermarkOpacityValue.textContent = `${wmPct}%`;
    if (elements.customWatermarkGroup) {
      elements.customWatermarkGroup.style.display = state.watermarkPreset === 'custom' ? 'flex' : 'none';
    }
    toggleWatermarkFieldsUI();

    setChk(elements.enableCaptionCheck, state.enableCaption);
    setVal(elements.captionTextInput, state.captionText);
    setVal(elements.captionPositionSelect, state.captionPosition);
    setVal(elements.captionStyleSelect, state.captionStyle);
    if (elements.captionFieldsGroup) {
      elements.captionFieldsGroup.style.display = state.enableCaption ? 'flex' : 'none';
    }

    setChk(elements.showOverlayCheck, state.showOverlay);
    const ovPct = Math.round(state.overlayOpacity * 100);
    setVal(elements.overlayOpacitySlider, ovPct);
    if (elements.opacityValue) elements.opacityValue.textContent = `${ovPct}%`;

    setVal(elements.exportFormatSelect, state.exportFormat);
    setVal(elements.batchDownloadModeSelect, state.batchExportMode);

    syncFramingControls(state.framingDefaults);
  }

  function toggleWatermarkFieldsUI() {
    const on = state.enableWatermark;
    ['watermarkPresetGroup', 'watermarkConfigGrid'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.style.opacity = on ? '1' : '0.5';
    });
  }

  // --- Initialize Application ---
  let backendReady = Promise.resolve();
  function init() {
    // Check if local smart media backend (studio_server.py) is active
    backendReady = fetch('/api/health', { cache: 'no-store' })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (data && data.ok) {
          state.backendCapabilities = {
            available: true,
            heif: Boolean(data.heif),
            ffmpeg: Boolean(data.ffmpeg)
          };
        }
      })
      .catch(() => {
        // Static mode without Python backend; browser heic2any handles HEIC
      });
    // Never let a hanging health check block file loading
    backendReady = Promise.race([backendReady, new Promise(r => setTimeout(r, 1500))]);

    // Restore theme + saved settings, then reflect them in every control
    try {
      const savedTheme = localStorage.getItem(CONFIG.themeKey);
      if (savedTheme === 'light' || savedTheme === 'dark') {
        elements.html.setAttribute('data-theme', savedTheme);
      }
    } catch (e) { /* storage unavailable */ }
    loadSettings();
    try {
      syncGlobalControlsFromState();
    } catch (err) {
      console.error('Error syncing controls:', err);
    }

    try {
      bindEvents();
    } catch (err) {
      console.error('Error binding events:', err);
    }

    try {
      initOverlaysLibrary();
    } catch (err) {
      console.error('Error initializing overlays:', err);
    }

    try {
      updateRatioUI();
      updateWatermarkPreviewUI();
      renderCanvas();
    } catch (err) {
      console.error('Error updating UI:', err);
    }
  }

  // --- Event Bindings ---
  function bindEvents() {
    // Theme toggle
    if (elements.themeToggleBtn) {
      elements.themeToggleBtn.addEventListener('click', toggleTheme);
    }

    // Ratio Switcher
    elements.ratioInputs.forEach(input => {
      input.addEventListener('change', (e) => {
        state.currentRatio = e.target.value;
        updateRatioUI();
        updateOverlaysUI();
        renderCanvas();
        saveSettings();
      });
    });

    // Helper to reliably open file dialog without recursion or bubbling conflicts
    function triggerPhotoPicker(e) {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (elements.fileInput) {
        elements.fileInput.click();
      }
    }

    // File Input trigger buttons
    if (elements.fileInput) {
      elements.fileInput.addEventListener('click', (e) => {
        e.stopPropagation(); // Never bubble to parent containers
      });
      elements.fileInput.addEventListener('change', handleFileSelect);
    }
    if (elements.dropZone) {
      elements.dropZone.addEventListener('click', (e) => {
        triggerPhotoPicker(e);
      });
      elements.dropZone.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          triggerPhotoPicker(e);
        }
      });
    }
    if (elements.selectFilesBtn) {
      elements.selectFilesBtn.addEventListener('click', (e) => {
        triggerPhotoPicker(e);
      });
    }
    if (elements.emptySelectBtn) {
      elements.emptySelectBtn.addEventListener('click', (e) => {
        triggerPhotoPicker(e);
      });
    }
    if (elements.emptyState) {
      elements.emptyState.addEventListener('click', (e) => {
        triggerPhotoPicker(e);
      });
    }

    // Global Window & Viewport Drag and Drop
    ['dragenter', 'dragover'].forEach(eventName => {
      window.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }, false);

      if (elements.dropZone) {
        elements.dropZone.addEventListener(eventName, (e) => {
          e.preventDefault();
          e.stopPropagation();
          elements.dropZone.classList.add('dragover');
        });
      }
      if (elements.canvasViewport) {
        elements.canvasViewport.addEventListener(eventName, (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (elements.canvasWrapper) elements.canvasWrapper.style.outline = '2px dashed var(--color-primary)';
        });
      }
      if (elements.canvasWrapper) {
        elements.canvasWrapper.addEventListener(eventName, (e) => {
          e.preventDefault();
          e.stopPropagation();
        });
      }
      if (elements.mainCanvas) {
        elements.mainCanvas.addEventListener(eventName, (e) => {
          e.preventDefault();
          e.stopPropagation();
        });
      }
    });

    // dragleave fires when moving between child elements; only clear the
    // highlight once the pointer has actually left the container.
    if (elements.dropZone) {
      elements.dropZone.addEventListener('dragleave', (e) => {
        e.preventDefault();
        if (!elements.dropZone.contains(e.relatedTarget)) {
          elements.dropZone.classList.remove('dragover');
        }
      });
    }
    if (elements.canvasViewport) {
      elements.canvasViewport.addEventListener('dragleave', (e) => {
        e.preventDefault();
        if (!elements.canvasViewport.contains(e.relatedTarget) && elements.canvasWrapper) {
          elements.canvasWrapper.style.outline = 'none';
        }
      });
    }

    // Handle Drop on DropZone, Canvas, Viewport, or entire window
    if (elements.dropZone) {
      elements.dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        elements.dropZone.classList.remove('dragover');
        handleFileDrop(e);
      });
    }
    if (elements.canvasViewport) {
      elements.canvasViewport.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (elements.canvasWrapper) elements.canvasWrapper.style.outline = 'none';
        handleFileDrop(e);
      });
    }
    if (elements.canvasWrapper) {
      elements.canvasWrapper.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (elements.canvasWrapper) elements.canvasWrapper.style.outline = 'none';
        handleFileDrop(e);
      });
    }
    if (elements.mainCanvas) {
      elements.mainCanvas.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        handleFileDrop(e);
      });
    }
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      handleFileDrop(e);
    });

    // --- Watermark Controls ---
    if (elements.enableWatermarkCheck) {
      elements.enableWatermarkCheck.addEventListener('change', (e) => {
        state.enableWatermark = e.target.checked;
        toggleWatermarkFieldsUI();
        updateWatermarkPreviewUI();
        renderCanvas();
        saveSettings();
      });
    }

    if (elements.watermarkPresetSelect) {
      elements.watermarkPresetSelect.addEventListener('change', (e) => {
        state.watermarkPreset = e.target.value;
        if (elements.customWatermarkGroup) {
          elements.customWatermarkGroup.style.display = state.watermarkPreset === 'custom' ? 'flex' : 'none';
        }
        updateWatermarkPreviewUI();
        renderCanvas();
        saveSettings();
      });
    }

    if (elements.customWatermarkInput) {
      elements.customWatermarkInput.addEventListener('input', (e) => {
        // Watermark ends up in filenames, so keep it filename-safe
        state.customWatermarkPrefix = sanitizeFilename(e.target.value).replace(/\s+/g, '-').toUpperCase();
        if (!e.target.value.trim()) state.customWatermarkPrefix = '';
        updateWatermarkPreviewUI();
        renderCanvas();
        saveSettings();
      });
    }

    if (elements.watermarkDateInput) {
      elements.watermarkDateInput.addEventListener('input', (e) => {
        const cleaned = e.target.value.replace(/[^0-9A-Za-z-]/g, '');
        if (cleaned !== e.target.value) e.target.value = cleaned;
        state.watermarkDate = cleaned;
        updateWatermarkPreviewUI();
        renderCanvas();
      });
      elements.watermarkDateInput.addEventListener('blur', (e) => {
        if (!e.target.value.trim()) {
          state.watermarkDate = getTodayDDMMYY();
          e.target.value = state.watermarkDate;
          updateWatermarkPreviewUI();
          renderCanvas();
        }
      });
    }

    if (elements.watermarkStartSnoInput) {
      elements.watermarkStartSnoInput.addEventListener('input', (e) => {
        state.watermarkStartSno = clamp(parseInt(e.target.value, 10) || 1, 1, 99999);
        updateWatermarkPreviewUI();
        updateQueueUI();
        renderCanvas();
        saveSettings();
      });
      elements.watermarkStartSnoInput.addEventListener('blur', (e) => {
        e.target.value = state.watermarkStartSno;
      });
    }

    if (elements.watermarkOpacitySlider) {
      elements.watermarkOpacitySlider.addEventListener('input', (e) => {
        state.watermarkOpacity = parseInt(e.target.value, 10) / 100;
        if (elements.watermarkOpacityValue) {
          elements.watermarkOpacityValue.textContent = `${e.target.value}%`;
        }
        renderCanvas();
        saveSettings();
      });
    }

    // --- Background & Framing Controls ---
    // These apply to the active photo AND become the default for new uploads,
    // so settings chosen before (or while) loading a batch are not lost.
    function applyFramingSetting(key, value) {
      state.framingDefaults[key] = value;
      const photo = getActivePhoto();
      if (photo) photo[key] = value;
      saveSettings();
    }

    if (elements.bgTypeSelect) {
      elements.bgTypeSelect.addEventListener('change', (e) => {
        applyFramingSetting('bgType', e.target.value);
        toggleBgOptionsUI(e.target.value);
        updateFitStatusBadge();
        renderCanvas();
      });
    }

    if (elements.framingSelect) {
      elements.framingSelect.addEventListener('change', (e) => {
        applyFramingSetting('framingMode', e.target.value);
        updateFitStatusBadge();
        renderCanvas();
      });
    }

    if (elements.frostedStyleSelect) {
      elements.frostedStyleSelect.addEventListener('change', (e) => {
        applyFramingSetting('frostedStyle', e.target.value);
        renderCanvas();
      });
    }

    if (elements.blurRadiusSlider) {
      elements.blurRadiusSlider.addEventListener('input', (e) => {
        const radius = parseInt(e.target.value, 10);
        applyFramingSetting('blurRadius', radius);
        elements.blurRadiusValue.textContent = `${radius}px`;
        scheduleRender();
      });
    }

    if (elements.edgeStyleSelect) {
      elements.edgeStyleSelect.addEventListener('change', (e) => {
        applyFramingSetting('edgeStyle', e.target.value);
        renderCanvas();
      });
    }

    const applyAllBtn = document.getElementById('applyFramingAllBtn');
    if (applyAllBtn) {
      applyAllBtn.addEventListener('click', () => {
        const src = getActivePhoto() || state.framingDefaults;
        if (state.photos.length === 0) {
          showToast('Add some media first');
          return;
        }
        state.photos.forEach(p => {
          FRAMING_KEYS.forEach(k => { p[k] = src[k]; });
        });
        renderCanvas();
        showToast(`Applied background & framing to all ${state.photos.length} items`);
      });
    }

    // --- Caption Badge Layer ---
    if (elements.enableCaptionCheck) {
      elements.enableCaptionCheck.addEventListener('change', (e) => {
        state.enableCaption = e.target.checked;
        if (elements.captionFieldsGroup) {
          elements.captionFieldsGroup.style.display = state.enableCaption ? 'flex' : 'none';
        }
        renderCanvas();
        saveSettings();
      });
    }

    if (elements.captionTextInput) {
      elements.captionTextInput.addEventListener('input', (e) => {
        state.captionText = e.target.value;
        renderCanvas();
        saveSettings();
      });
    }

    if (elements.captionPositionSelect) {
      elements.captionPositionSelect.addEventListener('change', (e) => {
        state.captionPosition = e.target.value;
        renderCanvas();
        saveSettings();
      });
    }

    if (elements.captionStyleSelect) {
      elements.captionStyleSelect.addEventListener('change', (e) => {
        state.captionStyle = e.target.value;
        renderCanvas();
        saveSettings();
      });
    }

    // --- Zoom & Pan Sliders ---
    if (elements.zoomSlider) {
      elements.zoomSlider.addEventListener('input', (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        setPhotoScale(photo, parseInt(e.target.value, 10) / 100);
      });
    }

    if (elements.panXSlider) {
      elements.panXSlider.addEventListener('input', (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        photo.panX = parseInt(e.target.value, 10);
        scheduleRender();
      });
    }

    if (elements.panYSlider) {
      elements.panYSlider.addEventListener('input', (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        photo.panY = parseInt(e.target.value, 10);
        scheduleRender();
      });
    }

    // --- Transforms ---
    if (elements.rotateLeftBtn) {
      elements.rotateLeftBtn.addEventListener('click', () => {
        const photo = getActivePhoto();
        if (!photo) return;
        photo.rotation = (photo.rotation - 90 + 360) % 360;
        renderCanvas();
      });
    }

    if (elements.flipHBtn) {
      elements.flipHBtn.addEventListener('click', () => {
        const photo = getActivePhoto();
        if (!photo) return;
        photo.flipH = !photo.flipH;
        renderCanvas();
      });
    }

    if (elements.resetTransformBtn) {
      elements.resetTransformBtn.addEventListener('click', () => {
        const photo = getActivePhoto();
        if (!photo) return;
        resetPhotoTransform(photo);
        syncControlsToPhoto(photo);
        renderCanvas();
        showToast('Photo alignment reset');
      });
    }

    // --- Overlay Configuration & Upload ---
    if (elements.showOverlayCheck) {
      elements.showOverlayCheck.addEventListener('change', (e) => {
        state.showOverlay = e.target.checked;
        renderCanvas();
        saveSettings();
      });
    }

    if (elements.overlayOpacitySlider) {
      elements.overlayOpacitySlider.addEventListener('input', (e) => {
        state.overlayOpacity = parseInt(e.target.value, 10) / 100;
        elements.opacityValue.textContent = `${e.target.value}%`;
        renderCanvas();
        saveSettings();
      });
    }

    if (elements.activeOverlaySelect) {
      elements.activeOverlaySelect.addEventListener('change', (e) => {
        state.activeOverlayId[state.currentRatio] = e.target.value;
        updateOverlaysUI();
        renderCanvas();
        saveSettings();
      });
    }

    if (elements.addNewOverlayBtn) {
      elements.addNewOverlayBtn.addEventListener('click', () => elements.overlayFileInput.click());
    }

    if (elements.overlayFileInput) {
      elements.overlayFileInput.addEventListener('change', handleOverlayFileSelect);
    }

    if (elements.cancelAddOverlayBtn) {
      elements.cancelAddOverlayBtn.addEventListener('click', () => elements.addOverlayDialog.close());
    }
    if (elements.closeOverlayDialogBtn) {
      elements.closeOverlayDialogBtn.addEventListener('click', () => elements.addOverlayDialog.close());
    }
    if (elements.addOverlayForm) {
      elements.addOverlayForm.addEventListener('submit', handleAddOverlaySubmit);
    }

    // --- Mouse Dragging & Touch for Pan & Zoom ---
    elements.mainCanvas.addEventListener('mousedown', onPointerDown);
    window.addEventListener('mousemove', onPointerMove);
    window.addEventListener('mouseup', onPointerUp);

    elements.mainCanvas.addEventListener('touchstart', onPointerDown, { passive: false });
    window.addEventListener('touchmove', onPointerMove, { passive: false });
    window.addEventListener('touchend', onPointerUp);
    window.addEventListener('touchcancel', onPointerUp);
    window.addEventListener('blur', () => onPointerUp());

    elements.mainCanvas.addEventListener('wheel', (e) => {
      const photo = getActivePhoto();
      if (!photo) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.05 : -0.05;
      setPhotoScale(photo, photo.scale + delta);
    }, { passive: false });

    // --- Export Options ---
    if (elements.exportFormatSelect) {
      elements.exportFormatSelect.addEventListener('change', (e) => {
        state.exportFormat = e.target.value;
        saveSettings();
      });
    }

    if (elements.batchDownloadModeSelect) {
      elements.batchDownloadModeSelect.addEventListener('change', (e) => {
        state.batchExportMode = e.target.value;
        saveSettings();
      });
    }

    // Export progress dialog must not be dismissable with Escape mid-export
    if (elements.progressDialog) {
      elements.progressDialog.addEventListener('cancel', (e) => {
        if (state.isExporting) e.preventDefault();
      });
    }

    if (elements.downloadCurrentBtn) {
      elements.downloadCurrentBtn.addEventListener('click', downloadCurrentPhoto);
    }

    if (elements.batchExportBtn) {
      elements.batchExportBtn.addEventListener('click', batchExportAll);
    }

    // Copy to Clipboard (WhatsApp / Social)
    if (elements.copyClipboardBtn) {
      elements.copyClipboardBtn.addEventListener('click', copyCanvasToClipboard);
    }

    // Video Player Bar Controls
    if (elements.videoPlayPauseBtn) {
      elements.videoPlayPauseBtn.addEventListener('click', toggleActiveVideoPlayback);
    }
    if (elements.videoSeekSlider) {
      elements.videoSeekSlider.addEventListener('input', (e) => {
        const media = getActivePhoto();
        if (!media || media.mediaType !== 'video' || !media.video) return;
        const duration = media.video.duration || 0;
        const pct = parseFloat(e.target.value) || 0;
        media.video.currentTime = (pct / 100) * duration;
        updateVideoPlayerUI(media);
        renderCanvas();
      });
    }
    if (elements.videoMuteBtn) {
      elements.videoMuteBtn.addEventListener('click', () => {
        const media = getActivePhoto();
        if (!media || media.mediaType !== 'video' || !media.video) return;
        media.video.muted = !media.video.muted;
        updateVideoPlayerUI(media);
      });
    }
    if (elements.videoSnapshotBtn) {
      elements.videoSnapshotBtn.addEventListener('click', snapshotActiveVideoFrame);
    }

    window.addEventListener('keydown', handleKeyboardShortcuts);
  }

  // --- Copy Canvas Image to Clipboard ---
  async function copyCanvasToClipboard() {
    if (!getActivePhoto()) {
      showToast('No photo loaded to copy');
      return;
    }

    if (!navigator.clipboard || !window.ClipboardItem || !window.isSecureContext) {
      showToast('Clipboard not available here (needs http://localhost or https). Use Download instead.');
      return;
    }

    try {
      renderCanvas();
      // Pass a Promise to ClipboardItem synchronously so the user-gesture is
      // kept (required by Safari; also works in Chrome/Edge).
      const blobPromise = canvasToBlob(elements.mainCanvas, 'image/png');
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': blobPromise })
      ]);
      showToast('Copied to clipboard! Ready to paste into WhatsApp Web or Telegram (Ctrl+V)');
    } catch (err) {
      console.error(err);
      showToast('Failed to copy image to clipboard');
    }
  }

  // --- Custom Overlay File Handling ---
  function handleOverlayFileSelect(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (loadEvent) => {
      const dataUrl = loadEvent.target.result;
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const ratioVal = w / h;

        let detectedRatio = state.currentRatio;
        if (Math.abs(ratioVal - (4 / 5)) < 0.08) detectedRatio = '4:5';
        else if (Math.abs(ratioVal - (9 / 16)) < 0.08) detectedRatio = '9:16';
        else if (Math.abs(ratioVal - 1.0) < 0.08) detectedRatio = '1:1';
        else if (Math.abs(ratioVal - (16 / 9)) < 0.08) detectedRatio = '16:9';

        state.pendingNewOverlay = {
          file: file,
          dataUrl: dataUrl,
          width: w,
          height: h,
          detectedRatio: detectedRatio
        };

        elements.newOverlayPreviewImg.src = dataUrl;
        elements.newOverlayMetaText.textContent = `Resolution: ${w} × ${h} px (${w > h ? 'Landscape' : 'Portrait'})`;
        elements.newOverlayNameInput.value = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
        elements.newOverlayRatioSelect.value = detectedRatio;

        elements.addOverlayDialog.showModal();
        e.target.value = '';
      };
      img.onerror = () => {
        e.target.value = '';
        showToast(`Could not read overlay image: ${file.name}`);
      };
      img.src = dataUrl;
    };
    reader.onerror = () => {
      e.target.value = '';
      showToast(`Could not read file: ${file.name}`);
    };
    reader.readAsDataURL(file);
  }

  function handleAddOverlaySubmit(e) {
    e.preventDefault();
    if (!state.pendingNewOverlay) return;

    const name = elements.newOverlayNameInput.value.trim() || 'Custom Overlay';
    let targetRatio = elements.newOverlayRatioSelect.value;
    if (targetRatio === 'auto') {
      targetRatio = state.pendingNewOverlay.detectedRatio;
    }

    const newId = 'custom_' + Date.now();
    const newOverlay = createOverlayObject(
      newId,
      name,
      targetRatio,
      state.pendingNewOverlay.dataUrl,
      false
    );

    state.overlays.push(newOverlay);
    const persisted = saveCustomOverlaysToStorage();

    if (targetRatio === 'both') {
      Object.keys(CONFIG.ratios).forEach(r => state.activeOverlayId[r] = newId);
    } else {
      state.activeOverlayId[targetRatio] = newId;
      if (state.currentRatio !== targetRatio) {
        state.currentRatio = targetRatio;
        const targetRadio = document.querySelector(`input[name="aspectRatio"][value="${targetRatio}"]`);
        if (targetRadio) targetRadio.checked = true;
        updateRatioUI();
      }
    }

    elements.addOverlayDialog.close();
    state.pendingNewOverlay = null;

    updateOverlaysUI();
    renderCanvas();
    saveSettings();
    showToast(persisted
      ? `Added and applied overlay: "${name}"`
      : `Applied overlay "${name}" (too large to save for next visit)`);
  }

  function deleteCustomOverlay(id) {
    const idx = state.overlays.findIndex(o => o.id === id);
    if (idx === -1) return;

    const overlay = state.overlays[idx];
    if (overlay.isDefault) {
      showToast('Default overlays cannot be removed');
      return;
    }

    state.overlays.splice(idx, 1);
    saveCustomOverlaysToStorage();

    Object.keys(CONFIG.ratios).forEach(r => {
      if (state.activeOverlayId[r] === id) {
        state.activeOverlayId[r] = `default_${r.replace(':', '_')}`;
      }
    });

    updateOverlaysUI();
    renderCanvas();
    showToast(`Removed overlay: "${overlay.name}"`);
  }

  function updateOverlaysUI() {
    const currentRatio = state.currentRatio;
    const applicableOverlays = state.overlays.filter(o => o.ratio === currentRatio || o.ratio === 'both');
    
    let activeId = state.activeOverlayId[currentRatio];
    if (!applicableOverlays.some(o => o.id === activeId)) {
      activeId = applicableOverlays[0] ? applicableOverlays[0].id : null;
      state.activeOverlayId[currentRatio] = activeId;
    }

    elements.activeOverlaySelect.innerHTML = '';
    applicableOverlays.forEach(o => {
      const opt = document.createElement('option');
      opt.value = o.id;
      opt.textContent = `${o.name} ${o.isDefault ? '(Official)' : '(Custom)'}`;
      if (o.id === activeId) opt.selected = true;
      elements.activeOverlaySelect.appendChild(opt);
    });

    if (applicableOverlays.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'No overlay for this ratio — use "+ Add Overlay"';
      elements.activeOverlaySelect.appendChild(opt);
    }
    elements.activeOverlaySelect.disabled = applicableOverlays.length === 0;

    // Built with DOM APIs (not innerHTML) so overlay names can't inject markup
    elements.overlayGallery.innerHTML = '';
    applicableOverlays.forEach(o => {
      const item = document.createElement('div');
      item.className = `overlay-item ${o.id === activeId ? 'active' : ''}`;
      item.title = o.name;

      const thumb = document.createElement('div');
      thumb.className = 'overlay-item-thumb';
      const img = document.createElement('img');
      img.src = o.src;
      img.alt = o.name;
      thumb.appendChild(img);

      const nameEl = document.createElement('span');
      nameEl.className = 'overlay-item-name';
      nameEl.textContent = o.name;

      const tagEl = document.createElement('span');
      tagEl.className = 'overlay-item-tag';
      tagEl.textContent = o.isDefault ? 'Official' : 'Custom';

      item.append(thumb, nameEl, tagEl);

      if (!o.isDefault) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'overlay-item-del';
        delBtn.title = 'Delete custom overlay';
        delBtn.textContent = '×';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          deleteCustomOverlay(o.id);
        });
        item.appendChild(delBtn);
      }

      item.addEventListener('click', () => {
        state.activeOverlayId[currentRatio] = o.id;
        updateOverlaysUI();
        renderCanvas();
        saveSettings();
      });

      elements.overlayGallery.appendChild(item);
    });

    if (elements.overlayMetaInfo) {
      const activeOverlay = getActiveOverlay();
      elements.overlayMetaInfo.textContent = '';
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = activeOverlay ? `Active: ${activeOverlay.name}` : 'No overlay active for this ratio';
      elements.overlayMetaInfo.appendChild(badge);
    }
  }

  function getActiveOverlay() {
    const activeId = state.activeOverlayId[state.currentRatio];
    return state.overlays.find(o => o.id === activeId) || null;
  }

  function toggleBgOptionsUI(bgType) {
    const isFrosted = bgType === 'frosted';
    if (elements.frostedStyleGroup) elements.frostedStyleGroup.style.display = isFrosted ? 'flex' : 'none';
    if (elements.blurRadiusGroup) elements.blurRadiusGroup.style.display = isFrosted ? 'flex' : 'none';
  }

  // --- Ratio UI Update ---
  function updateRatioUI() {
    const config = CONFIG.ratios[state.currentRatio] || CONFIG.ratios['4:5'];
    elements.mainCanvas.width = config.width;
    elements.mainCanvas.height = config.height;
    
    elements.canvasWrapper.className = `canvas-wrapper ${config.className}`;
    elements.stageDimensionText.textContent = `Resolution: ${config.title}`;
  }

  function toggleTheme() {
    const currentTheme = elements.html.getAttribute('data-theme') || 'dark';
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    elements.html.setAttribute('data-theme', newTheme);
    try { localStorage.setItem(CONFIG.themeKey, newTheme); } catch (e) { /* ignore */ }
  }

  // --- Media Type Detection Helpers ---
  function isHeicFile(file) {
    if (!file) return false;
    return /\.(heic|heif)$/i.test(file.name || '') || /image\/hei[cf]/i.test(file.type || '');
  }

  function isExoticImageFile(file) {
    if (!file) return false;
    return isHeicFile(file) || /\.(tiff?|tga|ico|jfif|psd|raw|cr2|nef|arw|dng)$/i.test(file.name || '');
  }

  function isVideoFile(file) {
    if (!file) return false;
    const hasVidType = file.type && file.type.startsWith('video/');
    const hasVidExt = /\.(mp4|mov|m4v|webm|mkv|avi|wmv|flv|3gp|3g2|ts|mts|m2ts|ogv|mpg|mpeg)$/i.test(file.name || '');
    return hasVidType || hasVidExt;
  }

  function isImageFile(file) {
    if (!file) return false;
    const hasImgType = file.type && file.type.startsWith('image/');
    const hasImgExt = /\.(jpe?g|png|webp|avif|bmp|gif|svg|heic|heif|tiff?|tga|ico|jfif)$/i.test(file.name || '');
    return hasImgType || hasImgExt || isExoticImageFile(file);
  }

  function formatDuration(seconds) {
    if (!isFinite(seconds) || seconds < 0) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${String(secs).padStart(2, '0')}`;
  }

  // heic2any is ~1.3 MB, so only download it the first time a HEIC needs decoding
  let heic2anyPromise = null;
  function ensureHeic2any() {
    if (typeof window.heic2any === 'function') return Promise.resolve(window.heic2any);
    if (!heic2anyPromise) {
      heic2anyPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'heic2any.min.js';
        s.async = true;
        s.onload = () => (typeof window.heic2any === 'function'
          ? resolve(window.heic2any)
          : reject(new Error('HEIC decoder failed to initialise')));
        s.onerror = () => {
          heic2anyPromise = null;
          reject(new Error('Could not load HEIC decoder (heic2any.min.js)'));
        };
        document.head.appendChild(s);
      });
    }
    return heic2anyPromise;
  }

  async function convertImageToDisplayableUrl(file) {
    // 1. Try fast native backend converter (handles HEIC via pillow-heif + TIFF + EXIF orientation)
    await backendReady;
    if (state.backendCapabilities.available) {
      try {
        const res = await fetch(`/api/convert-image?filename=${encodeURIComponent(file.name || 'image.heic')}`, {
          method: 'POST',
          body: file
        });
        if (res.ok) {
          const blob = await res.blob();
          return URL.createObjectURL(blob);
        }
      } catch (err) {
        console.warn('Backend image convert fallback triggered:', err);
      }
    }

    // 2. Client-side HEIC/HEIF conversion using heic2any (works offline/GitHub Pages too!)
    //    heic2any only understands HEIC, so don't try it on TIFF/RAW etc.
    const ext = (file.name || '').split('.').pop().toLowerCase();
    const mightBeHeic = isHeicFile(file) || !isExoticImageFile(file);
    if (mightBeHeic) {
      try {
        const heic2any = await ensureHeic2any();
        const converted = await heic2any({
          blob: file,
          toType: 'image/jpeg',
          quality: 0.94
        });
        const blob = Array.isArray(converted) ? converted[0] : converted;
        return URL.createObjectURL(blob);
      } catch (heicErr) {
        if (isHeicFile(file)) {
          const msg = heicErr && heicErr.message ? heicErr.message : String(heicErr);
          throw new Error(`HEIC decode failed (${msg})`);
        }
      }
    }

    throw new Error(`.${ext} files need the local server (run start_studio.bat) to convert`);
  }

  function loadHtmlImage(srcUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = (err) => reject(err);
      img.src = srcUrl;
    });
  }

  async function loadImageMedia(file) {
    let displayUrl = null;
    let img = null;
    let badgeTag = isHeicFile(file) ? 'HEIC' : null;

    if (isExoticImageFile(file)) {
      showToast(`Converting ${file.name}...`);
      displayUrl = await convertImageToDisplayableUrl(file);
      img = await loadHtmlImage(displayUrl);
    } else {
      displayUrl = URL.createObjectURL(file);
      try {
        img = await loadHtmlImage(displayUrl);
      } catch (nativeErr) {
        // Fallback: handles .jpg/.png files that actually carry HEIC or raw camera bytes!
        URL.revokeObjectURL(displayUrl);
        showToast(`Decoding ${file.name}...`);
        displayUrl = await convertImageToDisplayableUrl(file);
        img = await loadHtmlImage(displayUrl);
        badgeTag = 'CONVERTED';
      }
    }

    return {
      id: 'media_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
      mediaType: 'image',
      badgeTag: badgeTag,
      file: file,
      name: sanitizeFilename(file.name.replace(/\.[^/.]+$/, '')),
      srcUrl: displayUrl,
      img: img,
      video: null,
      scale: 1.0,
      panX: 0,
      panY: 0,
      rotation: 0,
      flipH: false,
      ...pickFramingDefaults()
    };
  }

  function tryLoadVideoElement(srcUrl, timeoutMs = 4500) {
    return new Promise((resolve, reject) => {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.loop = true;
      video.preload = 'auto';
      video.crossOrigin = 'anonymous';

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Video metadata timeout'));
        }
      }, timeoutMs);

      function cleanupListeners() {
        video.removeEventListener('loadeddata', onLoaded);
        video.removeEventListener('error', onError);
      }

      function onLoaded() {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        cleanupListeners();
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          resolve(video);
        } else {
          reject(new Error('No readable video frames'));
        }
      }

      function onError() {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        cleanupListeners();
        reject(new Error('Browser could not decode video natively'));
      }

      video.addEventListener('loadeddata', onLoaded);
      video.addEventListener('error', onError);
      video.src = srcUrl;
      video.load();
    });
  }

  async function captureVideoThumbImage(video) {
    const targetSeek = Math.min(0.15, Math.max(0, (video.duration || 1) * 0.05));
    await new Promise((resolve) => {
      let done = false;
      const onSeeked = () => {
        if (done) return;
        done = true;
        video.removeEventListener('seeked', onSeeked);
        resolve();
      };
      video.addEventListener('seeked', onSeeked);
      setTimeout(() => {
        if (!done) {
          done = true;
          video.removeEventListener('seeked', onSeeked);
          resolve();
        }
      }, 600);
      video.currentTime = targetSeek;
    });

    const thumbCanvas = document.createElement('canvas');
    const vw = video.videoWidth || 320;
    const vh = video.videoHeight || 240;
    const scale = Math.min(1, 240 / Math.max(vw, vh));
    thumbCanvas.width = Math.max(1, Math.round(vw * scale));
    thumbCanvas.height = Math.max(1, Math.round(vh * scale));
    thumbCanvas.getContext('2d').drawImage(video, 0, 0, thumbCanvas.width, thumbCanvas.height);

    const thumbUrl = thumbCanvas.toDataURL('image/jpeg', 0.82);
    return await loadHtmlImage(thumbUrl);
  }

  async function loadVideoMedia(file) {
    let playUrl = URL.createObjectURL(file);
    let video = null;

    try {
      video = await tryLoadVideoElement(playUrl, 4000);
    } catch (nativeErr) {
      URL.revokeObjectURL(playUrl);
      await backendReady;
      if (!state.backendCapabilities.available || !state.backendCapabilities.ffmpeg) {
        throw new Error(`Unsupported browser video format (${file.name}). Run local server with FFmpeg to auto-convert.`);
      }
      showToast(`Converting video ${file.name} for browser playback...`);
      const res = await fetch(`/api/transcode-video?filename=${encodeURIComponent(file.name || 'video.mkv')}`, {
        method: 'POST',
        body: file
      });
      if (!res.ok) {
        let detail = '';
        try { detail = (await res.json()).error || ''; } catch (e) { /* not JSON */ }
        throw new Error(`Server transcode failed for ${file.name}${detail ? ': ' + detail.slice(0, 160) : ''}`);
      }
      const mp4Blob = await res.blob();
      playUrl = URL.createObjectURL(mp4Blob);
      video = await tryLoadVideoElement(playUrl, 10000);
    }

    const thumbImg = await captureVideoThumbImage(video);
    video.currentTime = 0;

    // Seeking is async: redraw once the requested frame is actually decoded
    video.addEventListener('seeked', () => {
      const active = getActivePhoto();
      if (active && active.video === video && video.paused) {
        renderCanvas();
        updateVideoPlayerUI(active);
      }
    });

    return {
      id: 'media_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
      mediaType: 'video',
      badgeTag: 'VIDEO',
      file: file,
      name: sanitizeFilename(file.name.replace(/\.[^/.]+$/, '')),
      srcUrl: playUrl,
      img: thumbImg,
      video: video,
      scale: 1.0,
      panX: 0,
      panY: 0,
      rotation: 0,
      flipH: false,
      ...pickFramingDefaults()
    };
  }

  // --- File Loading ---
  function handleFileSelect(e) {
    if (e.target.files && e.target.files.length > 0) {
      addFilesToQueue(Array.from(e.target.files));
      e.target.value = '';
    }
  }

  function handleFileDrop(e) {
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      addFilesToQueue(Array.from(e.dataTransfer.files));
    }
  }

  async function addFilesToQueue(files) {
    const mediaFiles = files.filter(f => isImageFile(f) || isVideoFile(f));

    if (mediaFiles.length === 0) {
      showToast('Unsupported file. Please drop any photo (JPG, PNG, HEIC, WEBP) or video (MP4, MOV, MKV, WEBM).');
      return;
    }

    let loadedCount = 0;
    const totalFiles = mediaFiles.length;
    for (const [fileIdx, file] of mediaFiles.entries()) {
      if (totalFiles > 1) {
        showToast(`Loading ${fileIdx + 1} of ${totalFiles}: ${file.name}`);
      }
      try {
        const mediaObj = isVideoFile(file)
          ? await loadVideoMedia(file)
          : await loadImageMedia(file);

        state.photos.push(mediaObj);
        loadedCount++;

        if (state.activePhotoIndex === -1) {
          setActivePhoto(0);
        } else {
          updateQueueUI();
          updateWatermarkPreviewUI();
        }
      } catch (err) {
        console.error('Failed to load file:', file.name, err);
        showToast(`Could not load ${file.name}: ${err.message}`);
      }
    }

    const skipped = files.length - mediaFiles.length + (mediaFiles.length - loadedCount);
    if (loadedCount > 0) {
      showToast(`Added ${loadedCount} media file${loadedCount > 1 ? 's' : ''}${skipped ? ` (${skipped} skipped)` : ''}`);
    }
  }

  function stopVideoPreviewLoop() {
    if (state.videoLoopId) {
      cancelAnimationFrame(state.videoLoopId);
      state.videoLoopId = null;
    }
  }

  function startVideoPreviewLoop() {
    stopVideoPreviewLoop();
    const tick = () => {
      const active = getActivePhoto();
      if (!active || active.mediaType !== 'video' || !active.video) {
        state.videoLoopId = null;
        return;
      }
      renderCanvas();
      updateVideoPlayerUI(active);
      if (!active.video.paused && !active.video.ended) {
        state.videoLoopId = requestAnimationFrame(tick);
      } else {
        state.videoLoopId = null;
      }
    };
    state.videoLoopId = requestAnimationFrame(tick);
  }

  function toggleActiveVideoPlayback() {
    const active = getActivePhoto();
    if (!active || active.mediaType !== 'video' || !active.video) return;
    if (active.video.paused || active.video.ended) {
      active.video.play().then(() => {
        updateVideoPlayerUI(active);
        startVideoPreviewLoop();
      }).catch(err => console.warn('Playback blocked:', err));
    } else {
      active.video.pause();
      stopVideoPreviewLoop();
      updateVideoPlayerUI(active);
      renderCanvas();
    }
  }

  function updateVideoPlayerUI(active) {
    if (!elements.videoPlayerBar) return;
    if (!active || active.mediaType !== 'video' || !active.video) {
      elements.videoPlayerBar.style.display = 'none';
      return;
    }

    elements.videoPlayerBar.style.display = 'flex';
    const v = active.video;
    const duration = v.duration || 0;
    const current = v.currentTime || 0;

    if (elements.videoPlayPauseBtn) {
      elements.videoPlayPauseBtn.textContent = v.paused ? '▶ Play' : '⏸ Pause';
    }
    if (elements.videoMuteBtn) {
      elements.videoMuteBtn.textContent = v.muted ? '🔇 Muted' : '🔊 Sound On';
    }
    if (elements.videoSeekSlider && duration > 0) {
      elements.videoSeekSlider.value = ((current / duration) * 100).toFixed(1);
    }
    if (elements.videoTimeDisplay) {
      elements.videoTimeDisplay.textContent = `${formatDuration(current)} / ${formatDuration(duration)}`;
    }
  }

  function snapshotActiveVideoFrame() {
    const active = getActivePhoto();
    if (!active) return;
    const ratioTag = state.currentRatio.replace(':', 'x');
    const activeIdx = Math.max(0, state.activePhotoIndex);
    const wmTag = state.enableWatermark ? `_${getWatermarkCodeForIndex(activeIdx)}` : '';
    const filename = sanitizeFilename(`${active.name}_frame_${ratioTag}${wmTag}`) + '.png';
    renderCanvas();
    canvasToBlob(elements.mainCanvas, 'image/png')
      .then(blob => {
        triggerBlobDownload(blob, filename);
        showToast(`Saved snapshot: ${filename}`);
      })
      .catch(err => showToast(`Snapshot failed: ${err.message}`));
  }

  function updateQueueUI() {
    const count = state.photos.length;
    elements.queueCount.textContent = `${count} item${count !== 1 ? 's' : ''}`;
    const activeItem = getActivePhoto();
    
    if (count > 0) {
      elements.queueContainer.classList.add('has-items');
      elements.emptyState.style.display = 'none';
      elements.downloadCurrentBtn.disabled = state.isExporting;
      elements.batchExportBtn.disabled = state.isExporting;
      if (elements.copyClipboardBtn) elements.copyClipboardBtn.disabled = state.isExporting;
    } else {
      elements.queueContainer.classList.remove('has-items');
      elements.emptyState.style.display = 'flex';
      elements.downloadCurrentBtn.disabled = true;
      elements.batchExportBtn.disabled = true;
      if (elements.copyClipboardBtn) elements.copyClipboardBtn.disabled = true;
      state.activePhotoIndex = -1;
      stopVideoPreviewLoop();
      updateVideoPlayerUI(null);
    }

    if (elements.downloadCurrentBtn) {
      const btnText = elements.downloadCurrentBtn.querySelector('span');
      if (btnText) {
        btnText.textContent = (activeItem && activeItem.mediaType === 'video') ? 'Download Video' : 'Download Photo';
      }
    }

    // Built with DOM APIs so file names can never inject HTML
    elements.queueList.innerHTML = '';
    const startSno = parseInt(state.watermarkStartSno, 10) || 1;
    state.photos.forEach((photo, index) => {
      const item = document.createElement('div');
      item.className = `queue-thumb-item ${index === state.activePhotoIndex ? 'active' : ''}`;
      item.setAttribute('role', 'listitem');
      item.tabIndex = 0;
      item.title = `${photo.name} (SNO ${formatSno(startSno + index)})`;

      const img = document.createElement('img');
      img.src = photo.img.src;
      img.className = 'queue-thumb-img';
      img.alt = photo.name;
      img.draggable = false;
      item.appendChild(img);

      if (photo.badgeTag) {
        const badge = document.createElement('span');
        badge.className = 'queue-thumb-badge';
        badge.textContent = photo.badgeTag;
        item.appendChild(badge);
      }

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'queue-thumb-del';
      delBtn.title = 'Remove Item';
      delBtn.setAttribute('aria-label', `Remove ${photo.name}`);
      delBtn.textContent = '×';
      item.appendChild(delBtn);

      item.addEventListener('click', () => setActivePhoto(index));
      item.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setActivePhoto(index);
        } else if (e.key === 'Delete') {
          e.preventDefault();
          removePhotoFromQueue(index);
        }
      });

      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        removePhotoFromQueue(index);
      });

      elements.queueList.appendChild(item);
    });

    // Keep the active thumbnail visible (horizontal scroll only, never jump the sidebar)
    const activeEl = elements.queueList.children[state.activePhotoIndex];
    const scroller = elements.queueContainer;
    if (activeEl && scroller) {
      const left = activeEl.offsetLeft - scroller.offsetLeft;
      const right = left + activeEl.offsetWidth;
      if (left < scroller.scrollLeft) scroller.scrollLeft = left - 8;
      else if (right > scroller.scrollLeft + scroller.clientWidth) scroller.scrollLeft = right - scroller.clientWidth + 8;
    }
  }

  function setActivePhoto(index) {
    // Pause any previously playing video when switching
    const prev = getActivePhoto();
    if (prev && prev.mediaType === 'video' && prev.video && index !== state.activePhotoIndex) {
      prev.video.pause();
    }
    stopVideoPreviewLoop();

    if (index >= 0 && index < state.photos.length) {
      state.activePhotoIndex = index;
      const photo = state.photos[index];
      syncControlsToPhoto(photo);
      updateQueueUI();
      updateWatermarkPreviewUI();
      updateVideoPlayerUI(photo);
      renderCanvas();

      if (photo.mediaType === 'video' && photo.video) {
        photo.video.play().then(() => {
          updateVideoPlayerUI(photo);
          startVideoPreviewLoop();
        }).catch(() => {
          updateVideoPlayerUI(photo);
        });
      }
    }
  }

  function removePhotoFromQueue(index) {
    const removed = state.photos[index];
    if (removed) {
      if (removed.video) {
        removed.video.pause();
        removed.video.removeAttribute('src');
        removed.video.load();
      }
      if (removed.srcUrl && removed.srcUrl.startsWith('blob:')) {
        URL.revokeObjectURL(removed.srcUrl);
      }
    }

    state.photos.splice(index, 1);
    // Keep the same photo selected when an earlier item is removed
    if (index < state.activePhotoIndex) {
      state.activePhotoIndex -= 1;
    }
    if (state.activePhotoIndex >= state.photos.length) {
      state.activePhotoIndex = state.photos.length - 1;
    }
    stopVideoPreviewLoop();
    if (state.activePhotoIndex >= 0) {
      setActivePhoto(state.activePhotoIndex);
    } else {
      updateQueueUI();
      updateWatermarkPreviewUI();
      updateVideoPlayerUI(null);
      renderCanvas();
    }
  }

  function getActivePhoto() {
    if (state.activePhotoIndex >= 0 && state.activePhotoIndex < state.photos.length) {
      return state.photos[state.activePhotoIndex];
    }
    return null;
  }

  function pickFramingDefaults() {
    const out = {};
    FRAMING_KEYS.forEach(k => {
      out[k] = state.framingDefaults[k] !== undefined ? state.framingDefaults[k] : DEFAULT_FRAMING[k];
    });
    return out;
  }

  // Reset only position/scale/rotation — background & framing choices are kept
  function resetPhotoTransform(photo) {
    photo.scale = 1.0;
    photo.panX = 0;
    photo.panY = 0;
    photo.rotation = 0;
    photo.flipH = false;
  }

  function setPhotoScale(photo, newScale) {
    photo.scale = clamp(newScale, CONFIG.minScale, CONFIG.maxScale);
    const pct = Math.round(photo.scale * 100);
    elements.zoomSlider.value = pct;
    elements.zoomValue.textContent = `${pct}%`;
    scheduleRender();
  }

  function setPhotoPan(photo, x, y) {
    photo.panX = Math.round(x);
    photo.panY = Math.round(y);
    elements.panXSlider.value = photo.panX;
    elements.panYSlider.value = photo.panY;
    scheduleRender();
  }

  function syncFramingControls(src) {
    const s = Object.assign({}, DEFAULT_FRAMING, src || {});
    if (elements.bgTypeSelect) elements.bgTypeSelect.value = s.bgType;
    if (elements.framingSelect) elements.framingSelect.value = s.framingMode;
    if (elements.frostedStyleSelect) elements.frostedStyleSelect.value = s.frostedStyle;
    if (elements.blurRadiusSlider) {
      elements.blurRadiusSlider.value = s.blurRadius;
      elements.blurRadiusValue.textContent = `${s.blurRadius}px`;
    }
    if (elements.edgeStyleSelect) elements.edgeStyleSelect.value = s.edgeStyle;
    toggleBgOptionsUI(s.bgType);
  }

  function syncControlsToPhoto(photo) {
    syncFramingControls(photo);
    elements.zoomSlider.value = Math.round(photo.scale * 100);
    elements.zoomValue.textContent = `${Math.round(photo.scale * 100)}%`;
    elements.panXSlider.value = photo.panX;
    elements.panYSlider.value = photo.panY;
    updateFitStatusBadge();
  }

  function updateFitStatusBadge() {
    const photo = getActivePhoto();
    if (!photo) {
      elements.fitStatusBadge.textContent = 'No photo loaded';
      return;
    }
    const cropNote = photo.framingMode === 'cover' ? 'Cropped to Fill' : 'Zero Crop';
    if (photo.bgType === 'gradient') {
      elements.fitStatusBadge.textContent = `Smart Dynamic Gradient (${cropNote})`;
    } else if (photo.bgType === 'frosted') {
      elements.fitStatusBadge.textContent = `Frosted Blur Extension (${cropNote})`;
    } else if (photo.bgType === 'transparent') {
      elements.fitStatusBadge.textContent = `Transparent Backdrop (${cropNote})`;
    } else {
      elements.fitStatusBadge.textContent = `Solid Backdrop (${cropNote})`;
    }
  }

  // --- Pointer & Dragging Events ---
  function getPointerPos(e) {
    if (e.touches && e.touches.length > 0) {
      return { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
    return { x: e.clientX, y: e.clientY };
  }

  function getTouchDistance(e) {
    const a = e.touches[0], b = e.touches[1];
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  }

  function onPointerDown(e) {
    const photo = getActivePhoto();
    if (!photo) return;
    if (e.type === 'mousedown' && e.button !== 0) return;

    // Two-finger pinch to zoom on touch screens
    if (e.touches && e.touches.length >= 2) {
      if (e.cancelable) e.preventDefault();
      state.isDragging = false;
      state.pinchStart = { dist: getTouchDistance(e), scale: photo.scale };
      return;
    }

    if (e.cancelable && e.type === 'touchstart') e.preventDefault();
    state.isDragging = true;
    elements.mainCanvas.classList.add('is-dragging');
    state.dragStart = getPointerPos(e);
    state.initialPan = { x: photo.panX, y: photo.panY };
  }

  function onPointerMove(e) {
    const photo = getActivePhoto();
    if (!photo) return;

    if (state.pinchStart && e.touches && e.touches.length >= 2) {
      if (e.cancelable) e.preventDefault();
      const ratio = getTouchDistance(e) / (state.pinchStart.dist || 1);
      setPhotoScale(photo, state.pinchStart.scale * ratio);
      return;
    }

    if (!state.isDragging) return;
    if (e.cancelable) e.preventDefault();
    const pos = getPointerPos(e);

    const rect = elements.mainCanvas.getBoundingClientRect();
    if (!rect.width) return;
    const currentConfig = CONFIG.ratios[state.currentRatio] || CONFIG.ratios['4:5'];
    const scaleFactor = currentConfig.width / rect.width;

    const dx = (pos.x - state.dragStart.x) * scaleFactor;
    const dy = (pos.y - state.dragStart.y) * scaleFactor;
    setPhotoPan(photo, state.initialPan.x + dx, state.initialPan.y + dy);
  }

  function onPointerUp(e) {
    if (e && e.touches && e.touches.length < 2) {
      state.pinchStart = null;
    }
    if (state.isDragging) {
      state.isDragging = false;
      elements.mainCanvas.classList.remove('is-dragging');
    }
  }

  // --- Keyboard Shortcuts ---
  function handleKeyboardShortcuts(e) {
    const photo = getActivePhoto();
    if (!photo) return;
    // Leave browser shortcuts (Ctrl +/- zoom, Ctrl+arrows, etc.) alone
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const active = document.activeElement;
    const tag = active ? active.tagName : '';
    if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(tag) || (active && active.isContentEditable)) return;
    if (document.querySelector('dialog[open]')) return;

    const step = e.shiftKey ? 20 : 5;
    let handled = true;
    switch (e.key) {
      case 'ArrowLeft': setPhotoPan(photo, photo.panX - step, photo.panY); break;
      case 'ArrowRight': setPhotoPan(photo, photo.panX + step, photo.panY); break;
      case 'ArrowUp': setPhotoPan(photo, photo.panX, photo.panY - step); break;
      case 'ArrowDown': setPhotoPan(photo, photo.panX, photo.panY + step); break;
      case '+':
      case '=': setPhotoScale(photo, photo.scale + 0.05); break;
      case '-':
      case '_': setPhotoScale(photo, photo.scale - 0.05); break;
      case 'PageDown': if (state.activePhotoIndex < state.photos.length - 1) setActivePhoto(state.activePhotoIndex + 1); break;
      case 'PageUp': if (state.activePhotoIndex > 0) setActivePhoto(state.activePhotoIndex - 1); break;
      default:
        handled = false;
    }
    if (!handled && e.code === 'Space' && photo.mediaType === 'video') {
      toggleActiveVideoPlayback();
      handled = true;
    }
    if (handled) e.preventDefault();
  }

  // --- Rendering Engine ---
  // Reusable work canvases (avoid allocating new canvases every frame)
  const workCanvases = {
    pad: document.createElement('canvas'),
    blur: document.createElement('canvas'),
    tiny: document.createElement('canvas'),
    feather: document.createElement('canvas'),
    sample: document.createElement('canvas')
  };

  let canvasFilterSupported = null;
  function supportsCanvasFilter() {
    if (canvasFilterSupported !== null) return canvasFilterSupported;
    try {
      const c = document.createElement('canvas');
      c.width = 5;
      c.height = 5;
      const x = c.getContext('2d');
      x.filter = 'blur(1px)';
      x.fillStyle = '#fff';
      x.fillRect(2, 2, 1, 1);
      // If blur works, the white pixel bleeds into its neighbour
      canvasFilterSupported = x.getImageData(1, 2, 1, 1).data[3] > 0;
    } catch (e) {
      canvasFilterSupported = false;
    }
    return canvasFilterSupported;
  }

  function sizeCanvas(c, w, h) {
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    return c;
  }

  // Draw a source centred at (cx, cy) with the photo's rotation/flip applied
  function drawTransformed(targetCtx, drawable, cx, cy, w, h, rotation, flipH) {
    targetCtx.save();
    targetCtx.translate(cx, cy);
    if (rotation) targetCtx.rotate((rotation * Math.PI) / 180);
    if (flipH) targetCtx.scale(-1, 1);
    targetCtx.drawImage(drawable, -w / 2, -h / 2, w, h);
    targetCtx.restore();
  }

  function getFrostedStyleFilter(style) {
    switch (style) {
      case 'bright': return 'brightness(1.04) contrast(0.96)';
      case 'dark': return 'brightness(0.68) contrast(1.12)';
      case 'vibrant': return 'saturate(1.35) brightness(0.94)';
      case 'glass':
      default: return 'brightness(0.92) contrast(1.05)';
    }
  }

  /**
   * Builds the frosted background at 1/4 resolution (fast, and a blur hides
   * the lower resolution completely). The source is over-scanned by 3 sigma
   * on every side so the blur never pulls in transparent pixels — this is
   * what previously produced faded/see-through edges at high blur strengths.
   * Returns a canvas of size (targetWidth*f, targetHeight*f).
   */
  function buildFrostedBackground(outCanvas, drawable, imgW, imgH, photo, targetWidth, targetHeight) {
    const f = 0.25;
    const radius = photo.blurRadius || 45;
    const sigma = Math.max(2, radius * f);
    const pad = Math.ceil(sigma * 3);
    const sW = Math.max(16, Math.round(targetWidth * f));
    const sH = Math.max(16, Math.round(targetHeight * f));
    const pW = sW + pad * 2;
    const pH = sH + pad * 2;

    const sideways = isRotatedSideways(photo);
    const effW = sideways ? imgH : imgW;
    const effH = sideways ? imgW : imgH;
    const coverScale = Math.max(pW / effW, pH / effH) * 1.04;

    // 1. Over-scanned, un-blurred copy (fully opaque out to every edge)
    const padCanvas = sizeCanvas(workCanvases.pad, pW, pH);
    const pCtx = padCanvas.getContext('2d');
    pCtx.clearRect(0, 0, pW, pH);
    pCtx.imageSmoothingEnabled = true;
    pCtx.imageSmoothingQuality = 'medium';
    drawTransformed(pCtx, drawable, pW / 2, pH / 2, imgW * coverScale, imgH * coverScale, photo.rotation, photo.flipH);

    // 2. Blur into the output canvas
    sizeCanvas(outCanvas, sW, sH);
    const oCtx = outCanvas.getContext('2d');
    oCtx.clearRect(0, 0, sW, sH);
    oCtx.imageSmoothingEnabled = true;
    oCtx.imageSmoothingQuality = 'high';

    if (supportsCanvasFilter()) {
      oCtx.filter = `blur(${sigma.toFixed(1)}px) ${getFrostedStyleFilter(photo.frostedStyle)}`;
      oCtx.drawImage(padCanvas, -pad, -pad);
      oCtx.filter = 'none';
    } else {
      // Safari fallback: down-scale then smooth up-scale approximates a blur
      const tinyW = Math.max(2, Math.round(pW / sigma));
      const tinyH = Math.max(2, Math.round(pH / sigma));
      const tiny = sizeCanvas(workCanvases.tiny, tinyW, tinyH);
      const tCtx = tiny.getContext('2d');
      tCtx.imageSmoothingEnabled = true;
      tCtx.imageSmoothingQuality = 'high';
      tCtx.clearRect(0, 0, tinyW, tinyH);
      tCtx.drawImage(padCanvas, 0, 0, tinyW, tinyH);
      oCtx.drawImage(
        tiny,
        (pad / pW) * tinyW, (pad / pH) * tinyH, (sW / pW) * tinyW, (sH / pH) * tinyH,
        0, 0, sW, sH
      );
      // Approximate the style filters with a tint
      if (photo.frostedStyle === 'dark') {
        oCtx.fillStyle = 'rgba(0, 0, 0, 0.3)';
        oCtx.fillRect(0, 0, sW, sH);
      }
    }
    return outCanvas;
  }

  function renderItemToContext(targetCtx, mediaItem, watermarkCode, canvasWidth, canvasHeight, customSource = null) {
    targetCtx.save();
    targetCtx.setTransform(1, 0, 0, 1, 0, 0);
    targetCtx.globalAlpha = 1;
    targetCtx.globalCompositeOperation = 'source-over';
    targetCtx.filter = 'none';
    targetCtx.clearRect(0, 0, canvasWidth, canvasHeight);
    targetCtx.restore();

    if (mediaItem && (mediaItem.img || mediaItem.video)) {
      drawPhotoLayer(targetCtx, mediaItem, canvasWidth, canvasHeight, customSource);
    } else {
      targetCtx.fillStyle = '#12141c';
      targetCtx.fillRect(0, 0, canvasWidth, canvasHeight);
    }

    // Overlay Layer
    if (state.showOverlay) {
      drawOverlayLayer(targetCtx, canvasWidth, canvasHeight);
    }

    // Caption Badge Layer
    if (state.enableCaption && state.captionText) {
      drawCaptionBadgeLayer(targetCtx, canvasWidth, canvasHeight);
    }

    // Bottom-Left Faint Serial Watermark
    if (state.enableWatermark && watermarkCode) {
      drawWatermarkLayer(targetCtx, watermarkCode, canvasWidth, canvasHeight, state.watermarkOpacity);
    }
  }

  let renderQueued = false;
  function renderCanvas() {
    const config = CONFIG.ratios[state.currentRatio] || CONFIG.ratios['4:5'];
    const photo = getActivePhoto();
    const activePhotoIndex = Math.max(0, state.activePhotoIndex);
    const watermarkCode = state.enableWatermark ? getWatermarkCodeForIndex(activePhotoIndex) : '';
    renderItemToContext(ctx, photo, watermarkCode, config.width, config.height);
  }

  // Coalesce bursts of slider/drag events into one render per animation frame
  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => {
      renderQueued = false;
      renderCanvas();
    });
  }

  /**
   * Draws the photo or video frame layer: supports Frosted Blur, Smart Dynamic Gradient, or Solid
   */
  function drawPhotoLayer(targetCtx, photo, targetWidth, targetHeight, customSource = null) {
    const isVideo = photo.mediaType === 'video' && Boolean(customSource || photo.video);
    const drawable = customSource || (isVideo ? photo.video : photo.img);
    if (!drawable) return;

    const imgW = isVideo ? drawable.videoWidth : (drawable.naturalWidth || drawable.width);
    const imgH = isVideo ? drawable.videoHeight : (drawable.naturalHeight || drawable.height);
    if (!imgW || !imgH) return;

    const bgType = photo.bgType || 'frosted';

    // ------------------------------------------------------------------------
    // STEP 1: BACKGROUND LAYER
    // ------------------------------------------------------------------------
    if (bgType === 'frosted') {
      let bgCanvas;
      if (isVideo) {
        // Video frames change constantly; rebuild into a shared canvas
        bgCanvas = buildFrostedBackground(workCanvases.blur, drawable, imgW, imgH, photo, targetWidth, targetHeight);
      } else {
        // Still images: cache per settings so dragging/zooming stays smooth
        const key = [targetWidth, targetHeight, photo.blurRadius, photo.frostedStyle, photo.rotation, photo.flipH, imgW, imgH].join('|');
        if (!photo._bgCache || photo._bgCache.key !== key) {
          const c = (photo._bgCache && photo._bgCache.canvas) || document.createElement('canvas');
          buildFrostedBackground(c, drawable, imgW, imgH, photo, targetWidth, targetHeight);
          photo._bgCache = { key, canvas: c };
        }
        bgCanvas = photo._bgCache.canvas;
      }

      targetCtx.save();
      targetCtx.imageSmoothingEnabled = true;
      targetCtx.imageSmoothingQuality = 'high';
      targetCtx.drawImage(bgCanvas, 0, 0, targetWidth, targetHeight);
      if (photo.frostedStyle === 'bright') {
        targetCtx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      } else if (photo.frostedStyle === 'dark') {
        targetCtx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      } else {
        targetCtx.fillStyle = 'rgba(0, 0, 0, 0.10)';
      }
      targetCtx.fillRect(0, 0, targetWidth, targetHeight);
      targetCtx.restore();
    } else if (bgType === 'gradient') {
      // Smart Dynamic Gradient extracted from photo or video frame
      drawSmartDynamicGradient(targetCtx, drawable, imgW, imgH, photo, targetWidth, targetHeight);
    } else if (bgType === 'dark') {
      targetCtx.fillStyle = '#18181b';
      targetCtx.fillRect(0, 0, targetWidth, targetHeight);
    } else if (bgType === 'white') {
      targetCtx.fillStyle = '#ffffff';
      targetCtx.fillRect(0, 0, targetWidth, targetHeight);
    }

    // ------------------------------------------------------------------------
    // STEP 2: FOREGROUND MEDIA LAYER (ZERO CROP BY DEFAULT)
    // ------------------------------------------------------------------------
    // When rotated 90/270 the photo's on-canvas width is its natural height
    const sideways = isRotatedSideways(photo);
    const effW = sideways ? imgH : imgW;
    const effH = sideways ? imgW : imgH;

    let baseScale;
    if (photo.framingMode === 'fit-width') {
      baseScale = targetWidth / effW;
    } else if (photo.framingMode === 'fit-height') {
      baseScale = targetHeight / effH;
    } else if (photo.framingMode === 'cover') {
      baseScale = Math.max(targetWidth / effW, targetHeight / effH);
    } else {
      baseScale = Math.min(targetWidth / effW, targetHeight / effH);
    }

    const totalScale = baseScale * photo.scale;
    const drawW = imgW * totalScale;
    const drawH = imgH * totalScale;

    let source = drawable;
    if (photo.edgeStyle === 'soft') {
      source = buildFeatheredSource(drawable, drawW, drawH) || drawable;
    }

    targetCtx.save();
    targetCtx.imageSmoothingEnabled = true;
    targetCtx.imageSmoothingQuality = 'high';
    targetCtx.translate(targetWidth / 2 + photo.panX, targetHeight / 2 + photo.panY);
    if (photo.rotation) {
      targetCtx.rotate((photo.rotation * Math.PI) / 180);
    }
    if (photo.flipH) {
      targetCtx.scale(-1, 1);
    }

    if (photo.edgeStyle === 'shadow') {
      const s = Math.min(targetWidth, targetHeight) / 1080;
      targetCtx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      targetCtx.shadowBlur = 28 * s;
      targetCtx.shadowOffsetY = 6 * s;
    }

    targetCtx.drawImage(source, -drawW / 2, -drawH / 2, drawW, drawH);
    targetCtx.restore();
  }

  /**
   * Real feathered edge: copy the media into a work canvas and erase a soft
   * gradient band along all four edges (previously this was just a shadow).
   */
  function buildFeatheredSource(drawable, drawW, drawH) {
    const maxSide = 4096;
    const k = Math.min(1, maxSide / Math.max(drawW, drawH));
    const w = Math.max(2, Math.round(drawW * k));
    const h = Math.max(2, Math.round(drawH * k));
    const c = sizeCanvas(workCanvases.feather, w, h);
    const fctx = c.getContext('2d');
    fctx.save();
    fctx.globalCompositeOperation = 'source-over';
    fctx.clearRect(0, 0, w, h);
    fctx.drawImage(drawable, 0, 0, w, h);

    const band = Math.max(4, Math.round(Math.min(w, h) * 0.07));
    fctx.globalCompositeOperation = 'destination-out';
    const edges = [
      [0, 0, band, 0, 0, 0, band, h],
      [w, 0, w - band, 0, w - band, 0, band, h],
      [0, 0, 0, band, 0, 0, w, band],
      [0, h, 0, h - band, 0, h - band, w, band]
    ];
    edges.forEach(([x0, y0, x1, y1, rx, ry, rw, rh]) => {
      const g = fctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      fctx.fillStyle = g;
      fctx.fillRect(rx, ry, rw, rh);
    });
    fctx.restore();
    return c;
  }

  /**
   * Smart Dynamic Color Gradient: averages the top, middle and bottom bands
   * of the (rotated) photo into a 3-stop vertical gradient.
   */
  function drawSmartDynamicGradient(targetCtx, drawable, imgW, imgH, photo, targetWidth, targetHeight) {
    try {
      const sideways = isRotatedSideways(photo);
      const effW = sideways ? imgH : imgW;
      const effH = sideways ? imgW : imgH;
      const n = 12;
      const sampleCanvas = sizeCanvas(workCanvases.sample, n, n);
      const sCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
      sCtx.clearRect(0, 0, n, n);
      sCtx.imageSmoothingEnabled = true;
      sCtx.imageSmoothingQuality = 'high';
      const k = Math.max(n / effW, n / effH);
      drawTransformed(sCtx, drawable, n / 2, n / 2, imgW * k, imgH * k, photo.rotation, photo.flipH);
      const data = sCtx.getImageData(0, 0, n, n).data;

      const avgRows = (r0, r1) => {
        let r = 0, g = 0, b = 0, count = 0;
        for (let y = r0; y < r1; y++) {
          for (let x = 0; x < n; x++) {
            const i = (y * n + x) * 4;
            if (data[i + 3] < 8) continue;
            r += data[i]; g += data[i + 1]; b += data[i + 2]; count++;
          }
        }
        if (!count) return [30, 41, 59];
        return [Math.round(r / count), Math.round(g / count), Math.round(b / count)];
      };

      const top = avgRows(0, 4);
      const mid = avgRows(4, 8);
      const bot = avgRows(8, n);

      const grad = targetCtx.createLinearGradient(0, 0, 0, targetHeight);
      grad.addColorStop(0, `rgb(${top.join(',')})`);
      grad.addColorStop(0.5, `rgb(${mid.join(',')})`);
      grad.addColorStop(1, `rgb(${bot.join(',')})`);

      targetCtx.save();
      targetCtx.fillStyle = grad;
      targetCtx.fillRect(0, 0, targetWidth, targetHeight);
      // Subtle dark wash over gradient for cinematic depth
      targetCtx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      targetCtx.fillRect(0, 0, targetWidth, targetHeight);
      targetCtx.restore();
    } catch (e) {
      targetCtx.fillStyle = '#1e293b';
      targetCtx.fillRect(0, 0, targetWidth, targetHeight);
    }
  }

  /**
   * Draws the active overlay (official or custom)
   */
  function drawOverlayLayer(targetCtx, targetWidth, targetHeight) {
    const activeOverlay = getActiveOverlay();
    if (!activeOverlay || !activeOverlay.img) return;
    const oImg = activeOverlay.img;
    if (!oImg.complete || !oImg.naturalWidth) return; // still loading or broken

    targetCtx.save();
    targetCtx.globalAlpha = state.overlayOpacity;
    targetCtx.drawImage(activeOverlay.img, 0, 0, targetWidth, targetHeight);
    targetCtx.restore();
  }

  /**
   * Draws the faint, discreet bottom-left serial watermark
   * Format: YENOH-RS-SM-DDMMYY-SNO (or YENOH-SL-BL-...)
   */
  function drawWatermarkLayer(targetCtx, watermarkText, targetWidth, targetHeight, opacity) {
    if (!watermarkText) return;

    targetCtx.save();
    targetCtx.globalAlpha = opacity;

    // Small, crisp font scaled smoothly across all 4 ratios (4:5, 9:16, 1:1, 16:9)
    const fontSize = Math.max(12, Math.round(targetWidth * 0.0125));
    targetCtx.font = `${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace`;
    
    // Bottom-Left position with proportional padding
    const posX = Math.round(targetWidth * 0.032);
    const posY = targetHeight - Math.round(targetHeight * 0.024);

    // Subtle dark stroke/shadow for readability on light photos while staying faint
    targetCtx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    targetCtx.shadowBlur = 5;
    targetCtx.shadowOffsetX = 1;
    targetCtx.shadowOffsetY = 1;

    targetCtx.fillStyle = '#ffffff';
    targetCtx.fillText(watermarkText, posX, posY);

    targetCtx.restore();
  }

  /**
   * Draws the optional Campaign Caption / Name Badge.
   * Sizes scale with the canvas (so 16:9 isn't tiny) and long text shrinks to fit.
   */
  function drawCaptionBadgeLayer(targetCtx, targetWidth, targetHeight) {
    const text = (state.captionText || '').trim();
    if (!text) return;

    const unit = Math.min(targetWidth, targetHeight) / 1080;
    const fontStack = '"Noto Sans Gurmukhi", "Raavi", "Nirmala UI", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
    let fontSize = Math.round(30 * unit);
    const pillPaddingX = Math.round(30 * unit);
    const maxPillW = targetWidth * 0.9;

    targetCtx.save();
    targetCtx.font = `600 ${fontSize}px ${fontStack}`;
    let textW = targetCtx.measureText(text).width;
    if (textW + pillPaddingX * 2 > maxPillW) {
      fontSize = Math.max(12, Math.floor(fontSize * (maxPillW - pillPaddingX * 2) / textW));
      targetCtx.font = `600 ${fontSize}px ${fontStack}`;
      textW = targetCtx.measureText(text).width;
    }

    const pillPaddingY = Math.round(fontSize * 0.45);
    const pillW = Math.min(maxPillW, textW + pillPaddingX * 2);
    const pillH = Math.round(fontSize * 1.25) + pillPaddingY * 2;
    const pillX = (targetWidth - pillW) / 2;
    let pillY;

    if (state.captionPosition === 'top-center') {
      pillY = Math.round(targetHeight * 0.04);
    } else if (state.captionPosition === 'lower-third') {
      pillY = Math.round(targetHeight * 0.72);
    } else {
      // bottom-center: sits just above the official overlay's bottom brand band
      pillY = targetHeight - pillH - Math.round(targetHeight * 0.145);
    }

    if (state.captionStyle !== 'clean') {
      targetCtx.save();
      if (state.captionStyle === 'gold') {
        const grad = targetCtx.createLinearGradient(pillX, pillY, pillX + pillW, pillY);
        grad.addColorStop(0, '#f59e0b');
        grad.addColorStop(1, '#d97706');
        targetCtx.fillStyle = grad;
        targetCtx.shadowColor = 'rgba(0,0,0,0.4)';
        targetCtx.shadowBlur = 12 * unit;
        targetCtx.shadowOffsetY = 4 * unit;
      } else {
        // Dark Glass Pill
        targetCtx.fillStyle = 'rgba(15, 23, 42, 0.75)';
        targetCtx.shadowColor = 'rgba(0,0,0,0.5)';
        targetCtx.shadowBlur = 16 * unit;
        targetCtx.shadowOffsetY = 4 * unit;
      }

      const radius = pillH / 2;
      targetCtx.beginPath();
      if (typeof targetCtx.roundRect === 'function') {
        targetCtx.roundRect(pillX, pillY, pillW, pillH, radius);
      } else {
        targetCtx.moveTo(pillX + radius, pillY);
        targetCtx.arcTo(pillX + pillW, pillY, pillX + pillW, pillY + pillH, radius);
        targetCtx.arcTo(pillX + pillW, pillY + pillH, pillX, pillY + pillH, radius);
        targetCtx.arcTo(pillX, pillY + pillH, pillX, pillY, radius);
        targetCtx.arcTo(pillX, pillY, pillX + pillW, pillY, radius);
        targetCtx.closePath();
      }
      targetCtx.fill();

      // Border outline (no shadow on the stroke)
      targetCtx.shadowColor = 'transparent';
      targetCtx.lineWidth = Math.max(1, 1.5 * unit);
      targetCtx.strokeStyle = state.captionStyle === 'gold' ? '#fbbf24' : 'rgba(255,255,255,0.25)';
      targetCtx.stroke();
      targetCtx.restore();
    }

    // Draw Text
    targetCtx.fillStyle = state.captionStyle === 'gold' ? '#0f172a' : '#ffffff';
    if (state.captionStyle === 'clean') {
      // No pill behind it, so give the text a shadow to stay readable on any photo
      targetCtx.shadowColor = 'rgba(0,0,0,0.75)';
      targetCtx.shadowBlur = 8 * unit;
      targetCtx.shadowOffsetY = 2 * unit;
    }
    targetCtx.textAlign = 'center';
    targetCtx.textBaseline = 'middle';
    targetCtx.fillText(text, pillX + pillW / 2, pillY + pillH / 2 + 1, maxPillW);

    targetCtx.restore();
  }

  // --- Export Functions ---
  function getMimeType() {
    switch (state.exportFormat) {
      case 'jpeg': return 'image/jpeg';
      case 'webp': return 'image/webp';
      default: return 'image/png';
    }
  }

  function getFileExtension() {
    switch (state.exportFormat) {
      case 'jpeg': return 'jpg';
      case 'webp': return 'webp';
      default: return 'png';
    }
  }

  function pickSupportedVideoRecorderMime() {
    if (typeof MediaRecorder === 'undefined') return null;
    const candidates = [
      { mime: 'video/mp4;codecs=avc1,mp4a.40.2', ext: 'mp4' },
      { mime: 'video/mp4', ext: 'mp4' },
      { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
      { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
      { mime: 'video/webm', ext: 'webm' }
    ];
    for (const c of candidates) {
      if (MediaRecorder.isTypeSupported(c.mime)) {
        return c;
      }
    }
    return { mime: '', ext: 'webm' };
  }

  async function exportVideoToBlob(mediaItem, watermarkCode, config, onProgress) {
    const recChoice = pickSupportedVideoRecorderMime();
    if (!recChoice) {
      throw new Error('Video recording is not supported in this browser.');
    }
    if (typeof HTMLCanvasElement.prototype.captureStream !== 'function') {
      throw new Error('Canvas recording (captureStream) is not supported in this browser.');
    }

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = config.width;
    exportCanvas.height = config.height;
    const expCtx = exportCanvas.getContext('2d');

    const expVideo = document.createElement('video');
    expVideo.loop = false;
    expVideo.muted = false;
    expVideo.playsInline = true;
    expVideo.preload = 'auto';
    expVideo.src = mediaItem.srcUrl;

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out loading video for export')), 15000);
      expVideo.onloadeddata = () => { clearTimeout(timer); resolve(); };
      expVideo.onerror = () => { clearTimeout(timer); reject(new Error('Failed to load video for export')); };
      expVideo.load();
    });

    const canvasStream = exportCanvas.captureStream(30);
    const tracks = [...canvasStream.getVideoTracks()];

    let audioCtx = null;
    try {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioContextCtor) {
        audioCtx = new AudioContextCtor();
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume().catch(() => {});
        }
        const source = audioCtx.createMediaElementSource(expVideo);
        const dest = audioCtx.createMediaStreamDestination();
        source.connect(dest); // routed only to the recorder, so export is silent
        dest.stream.getAudioTracks().forEach(t => tracks.push(t));
      }
    } catch (audioErr) {
      console.warn('Video audio capture unavailable:', audioErr);
    }

    const combinedStream = new MediaStream(tracks);
    const recOptions = { videoBitsPerSecond: 8000000 };
    if (recChoice.mime) recOptions.mimeType = recChoice.mime;

    const recorder = new MediaRecorder(combinedStream, recOptions);
    const chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    let stopped = false;
    let frameHandle = null;
    let safetyTimer = null;
    const useVFC = typeof expVideo.requestVideoFrameCallback === 'function';

    const cleanup = () => {
      if (frameHandle !== null) {
        if (useVFC) expVideo.cancelVideoFrameCallback(frameHandle);
        else cancelAnimationFrame(frameHandle);
        frameHandle = null;
      }
      clearTimeout(safetyTimer);
      combinedStream.getTracks().forEach(t => t.stop());
      if (audioCtx) audioCtx.close().catch(() => {});
      expVideo.pause();
      expVideo.removeAttribute('src');
      expVideo.load();
    };

    const finishedPromise = new Promise((resolve, reject) => {
      recorder.onstop = () => {
        const finalType = (recorder.mimeType || recChoice.mime || 'video/webm').split(';')[0];
        cleanup();
        if (!chunks.length) {
          reject(new Error('Recorder produced no data'));
          return;
        }
        resolve({
          blob: new Blob(chunks, { type: finalType }),
          ext: finalType.includes('mp4') ? 'mp4' : 'webm'
        });
      };
      recorder.onerror = (ev) => {
        cleanup();
        reject(new Error((ev && ev.error && ev.error.message) || 'Recording failed'));
      };
    });

    const stopRecording = () => {
      if (stopped) return;
      stopped = true;
      renderItemToContext(expCtx, mediaItem, watermarkCode, config.width, config.height, expVideo);
      if (recorder.state !== 'inactive') recorder.stop();
    };

    // Draw every decoded video frame (requestVideoFrameCallback when available)
    const pump = () => {
      if (stopped) return;
      renderItemToContext(expCtx, mediaItem, watermarkCode, config.width, config.height, expVideo);
      if (onProgress && expVideo.duration > 0 && isFinite(expVideo.duration)) {
        onProgress(expVideo.currentTime / expVideo.duration, expVideo.currentTime, expVideo.duration);
      }
      if (!expVideo.ended) {
        frameHandle = useVFC ? expVideo.requestVideoFrameCallback(pump) : requestAnimationFrame(pump);
      }
    };

    expVideo.onended = stopRecording;
    expVideo.onerror = () => stopRecording();

    expVideo.currentTime = 0;
    renderItemToContext(expCtx, mediaItem, watermarkCode, config.width, config.height, expVideo);
    recorder.start(250);

    try {
      await expVideo.play();
    } catch (playErr) {
      stopped = true;
      if (recorder.state !== 'inactive') recorder.stop();
      await finishedPromise.catch(() => {});
      throw new Error(`Could not play video for export (${playErr.message || playErr})`);
    }

    // Safety net: never hang forever if 'ended' doesn't fire
    const durMs = isFinite(expVideo.duration) && expVideo.duration > 0 ? expVideo.duration * 1000 : 10 * 60 * 1000;
    safetyTimer = setTimeout(stopRecording, durMs * 1.5 + 10000);

    pump();
    return finishedPromise;
  }

  // Encode a canvas in the chosen export format. JPEG has no alpha, so
  // transparent areas are flattened onto white instead of turning black.
  function exportCanvasBlob(canvas, mime) {
    if (mime === 'image/jpeg') {
      const flat = document.createElement('canvas');
      flat.width = canvas.width;
      flat.height = canvas.height;
      const fctx = flat.getContext('2d');
      fctx.fillStyle = '#ffffff';
      fctx.fillRect(0, 0, flat.width, flat.height);
      fctx.drawImage(canvas, 0, 0);
      return canvasToBlob(flat, mime, 0.95);
    }
    return canvasToBlob(canvas, mime, 0.95);
  }

  function buildExportFilename(item, ratioTag, watermarkCode, ext) {
    const wmTag = watermarkCode ? `_${watermarkCode}` : '';
    return sanitizeFilename(`${item.name}_${ratioTag}${wmTag}`) + `.${ext}`;
  }

  function openProgressDialog(title) {
    state.isExporting = true;
    setExportButtonsDisabled(true);
    const titleEl = document.getElementById('dialogTitle');
    if (titleEl) titleEl.textContent = title;
    elements.progressBarFill.style.width = '0%';
    elements.progressStatusText.textContent = 'Preparing exports...';
    if (!elements.progressDialog.open) elements.progressDialog.showModal();
  }

  function closeProgressDialog() {
    state.isExporting = false;
    setExportButtonsDisabled(false);
    if (elements.progressDialog.open) elements.progressDialog.close();
  }

  function setExportButtonsDisabled(disabled) {
    const hasItems = state.photos.length > 0;
    [elements.downloadCurrentBtn, elements.batchExportBtn, elements.copyClipboardBtn].forEach(btn => {
      if (btn) btn.disabled = disabled || !hasItems;
    });
  }

  async function downloadCurrentPhoto() {
    const media = getActivePhoto();
    if (!media || state.isExporting) return;

    const config = CONFIG.ratios[state.currentRatio] || CONFIG.ratios['4:5'];
    const ratioTag = state.currentRatio.replace(':', 'x');
    const activeIdx = Math.max(0, state.activePhotoIndex);
    const watermarkCode = state.enableWatermark ? getWatermarkCodeForIndex(activeIdx) : '';

    if (media.mediaType === 'video') {
      // Pause live preview during export so resources focus on recording
      if (media.video && !media.video.paused) {
        media.video.pause();
        stopVideoPreviewLoop();
        updateVideoPlayerUI(media);
      }

      openProgressDialog('Exporting Video...');
      elements.progressStatusText.textContent = `Rendering video: ${media.name}... (keep this tab visible)`;

      try {
        const { blob, ext } = await exportVideoToBlob(
          media,
          watermarkCode,
          config,
          (ratioDone, currSec, totalSec) => {
            const pct = Math.min(99, Math.round(ratioDone * 100));
            elements.progressBarFill.style.width = `${pct}%`;
            elements.progressStatusText.textContent = `Recording video (${pct}%): ${formatDuration(currSec)} / ${formatDuration(totalSec)} — keep this tab visible`;
          }
        );
        elements.progressBarFill.style.width = '100%';
        const filename = buildExportFilename(media, ratioTag, watermarkCode, ext);
        triggerBlobDownload(blob, filename);
        showToast(`Downloaded Video: ${filename}`);
      } catch (err) {
        console.error(err);
        showToast(`Video export failed: ${err.message}`);
      } finally {
        closeProgressDialog();
        renderCanvas();
      }
      return;
    }

    try {
      const mime = getMimeType();
      const ext = getFileExtension();
      const filename = buildExportFilename(media, ratioTag, watermarkCode, ext);
      renderCanvas();
      const blob = await exportCanvasBlob(elements.mainCanvas, mime);
      triggerBlobDownload(blob, filename);
      showToast(`Downloaded: ${filename}`);
    } catch (err) {
      console.error(err);
      showToast(`Download failed: ${err.message}`);
    }
  }

  function triggerDownload(url, filename) {
    const link = document.createElement('a');
    link.download = filename;
    link.href = url;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    triggerDownload(url, filename);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  // --- Batch Export All Photos & Videos (ZIP or Direct) ---
  async function batchExportAll() {
    if (state.photos.length === 0 || state.isExporting) return;

    const activePrev = getActivePhoto();
    if (activePrev && activePrev.mediaType === 'video' && activePrev.video && !activePrev.video.paused) {
      activePrev.video.pause();
      stopVideoPreviewLoop();
      updateVideoPlayerUI(activePrev);
    }

    const config = CONFIG.ratios[state.currentRatio] || CONFIG.ratios['4:5'];
    const mime = getMimeType();
    const ext = getFileExtension();
    const ratioTag = state.currentRatio.replace(':', 'x');
    const items = state.photos.slice(); // snapshot: queue edits mid-export can't shift indexes
    const total = items.length;
    const wantZip = state.batchExportMode === 'zip';
    const isZipMode = wantZip && typeof JSZip !== 'undefined';
    if (wantZip && !isZipMode) {
      showToast('ZIP library missing — downloading files individually instead');
    }

    openProgressDialog(`Exporting ${total} item${total > 1 ? 's' : ''}...`);

    const offscreen = document.createElement('canvas');
    offscreen.width = config.width;
    offscreen.height = config.height;
    const offCtx = offscreen.getContext('2d');

    const zip = isZipMode ? new JSZip() : null;
    const usedNames = new Set();
    let exported = 0;
    const failures = [];

    try {
      for (let i = 0; i < total; i++) {
        const item = items[i];
        const basePct = (i / total) * 100;
        elements.progressBarFill.style.width = `${Math.round(basePct)}%`;
        elements.progressStatusText.textContent = `Processing ${i + 1} of ${total}: ${item.name}...`;
        // Let the progress UI paint between items
        await new Promise(r => setTimeout(r, 0));

        const watermarkCode = state.enableWatermark ? getWatermarkCodeForIndex(i) : '';

        try {
          let blob;
          let filename;
          if (item.mediaType === 'video') {
            const res = await exportVideoToBlob(
              item,
              watermarkCode,
              config,
              (vidPct) => {
                const overall = Math.round(((i + vidPct) / total) * 100);
                elements.progressBarFill.style.width = `${overall}%`;
                elements.progressStatusText.textContent = `Recording video ${i + 1}/${total} (${Math.round(vidPct * 100)}%): ${item.name} — keep this tab visible`;
              }
            );
            blob = res.blob;
            filename = buildExportFilename(item, ratioTag, watermarkCode, res.ext);
          } else {
            renderItemToContext(offCtx, item, watermarkCode, config.width, config.height);
            blob = await exportCanvasBlob(offscreen, mime);
            filename = buildExportFilename(item, ratioTag, watermarkCode, ext);
          }

          filename = makeUniqueName(filename, usedNames);
          if (isZipMode) {
            zip.file(filename, blob);
          } else {
            triggerBlobDownload(blob, filename);
            await new Promise(resolve => setTimeout(resolve, 400));
          }
          exported++;
        } catch (itemErr) {
          console.error('Batch export error:', item.name, itemErr);
          failures.push(item.name);
        }
        elements.progressBarFill.style.width = `${Math.round(((i + 1) / total) * 100)}%`;
      }

      if (isZipMode && exported > 0) {
        elements.progressStatusText.textContent = 'Compressing into ZIP bundle...';
        // Images/videos are already compressed; STORE is much faster with same size
        const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'STORE' }, (meta) => {
          elements.progressBarFill.style.width = `${Math.round(meta.percent)}%`;
        });
        const dateStr = sanitizeFilename(state.watermarkDate || getTodayDDMMYY());
        const zipFilename = `SuperWomen_Media_${ratioTag}_${dateStr}.zip`;
        triggerBlobDownload(zipBlob, zipFilename);
      }

      if (failures.length) {
        showToast(`Exported ${exported}/${total}. Failed: ${failures.slice(0, 3).join(', ')}${failures.length > 3 ? '…' : ''}`);
      } else {
        showToast(isZipMode ? `Exported all ${total} items in a single ZIP!` : `Exported all ${total} items!`);
      }
    } catch (err) {
      console.error('Batch export failed:', err);
      showToast(`Export failed: ${err.message}`);
    } finally {
      closeProgressDialog();
      renderCanvas();
    }
  }

  // --- Toast Notification Helper ---
  let toastTimer = null;
  function showToast(message) {
    clearTimeout(toastTimer);
    elements.notificationToast.textContent = message;
    elements.notificationToast.classList.add('show');
    toastTimer = setTimeout(() => {
      elements.notificationToast.classList.remove('show');
    }, 3200);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
