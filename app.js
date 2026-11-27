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
    storageKey: 'photo_studio_custom_overlays_v2'
  };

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

    isDragging: false,
    dragStart: { x: 0, y: 0 },
    initialPan: { x: 0, y: 0 },
    pendingNewOverlay: null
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
    let prefix = 'YENOH-RS-SM';
    if (state.watermarkPreset === 'sl_bl') {
      prefix = 'YENOH-SL-BL';
    } else if (state.watermarkPreset === 'pb_gen') {
      prefix = 'YENOH-PB-GEN';
    } else if (state.watermarkPreset === 'custom') {
      prefix = state.customWatermarkPrefix || 'YENOH-CUSTOM';
    }

    const dateStr = state.watermarkDate || getTodayDDMMYY();
    const currentSno = parseInt(state.watermarkStartSno || 1, 10) + index;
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
    } catch (e) {
      console.warn('Could not save custom overlays to localStorage:', e);
    }
  }

  // --- Initialize Application ---
  function init() {
    // Populate date default
    if (elements.watermarkDateInput) {
      elements.watermarkDateInput.value = state.watermarkDate;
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

    ['dragleave'].forEach(eventName => {
      if (elements.dropZone) {
        elements.dropZone.addEventListener(eventName, (e) => {
          e.preventDefault();
          elements.dropZone.classList.remove('dragover');
        });
      }
      if (elements.canvasViewport) {
        elements.canvasViewport.addEventListener(eventName, (e) => {
          e.preventDefault();
          if (elements.canvasWrapper) elements.canvasWrapper.style.outline = 'none';
        });
      }
    });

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
        updateWatermarkPreviewUI();
        renderCanvas();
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
      });
    }

    if (elements.customWatermarkInput) {
      elements.customWatermarkInput.addEventListener('input', (e) => {
        state.customWatermarkPrefix = e.target.value.trim();
        updateWatermarkPreviewUI();
        renderCanvas();
      });
    }

    if (elements.watermarkDateInput) {
      elements.watermarkDateInput.addEventListener('input', (e) => {
        state.watermarkDate = e.target.value.trim();
        updateWatermarkPreviewUI();
        renderCanvas();
      });
    }

    if (elements.watermarkStartSnoInput) {
      elements.watermarkStartSnoInput.addEventListener('input', (e) => {
        state.watermarkStartSno = parseInt(e.target.value, 10) || 1;
        updateWatermarkPreviewUI();
        renderCanvas();
      });
    }

    if (elements.watermarkOpacitySlider) {
      elements.watermarkOpacitySlider.addEventListener('input', (e) => {
        state.watermarkOpacity = parseInt(e.target.value, 10) / 100;
        if (elements.watermarkOpacityValue) {
          elements.watermarkOpacityValue.textContent = `${e.target.value}%`;
        }
        renderCanvas();
      });
    }

    // --- Background & Framing Controls ---
    if (elements.bgTypeSelect) {
      elements.bgTypeSelect.addEventListener('change', (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        photo.bgType = e.target.value;
        toggleBgOptionsUI(photo.bgType);
        updateFitStatusBadge();
        renderCanvas();
      });
    }

    if (elements.framingSelect) {
      elements.framingSelect.addEventListener('change', (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        photo.framingMode = e.target.value;
        updateFitStatusBadge();
        renderCanvas();
      });
    }

    if (elements.frostedStyleSelect) {
      elements.frostedStyleSelect.addEventListener('change', (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        photo.frostedStyle = e.target.value;
        renderCanvas();
      });
    }

    if (elements.blurRadiusSlider) {
      elements.blurRadiusSlider.addEventListener('input', (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        photo.blurRadius = parseInt(e.target.value, 10);
        elements.blurRadiusValue.textContent = `${photo.blurRadius}px`;
        renderCanvas();
      });
    }

    if (elements.edgeStyleSelect) {
      elements.edgeStyleSelect.addEventListener('change', (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        photo.edgeStyle = e.target.value;
        renderCanvas();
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
      });
    }

    if (elements.captionTextInput) {
      elements.captionTextInput.addEventListener('input', (e) => {
        state.captionText = e.target.value;
        renderCanvas();
      });
    }

    if (elements.captionPositionSelect) {
      elements.captionPositionSelect.addEventListener('change', (e) => {
        state.captionPosition = e.target.value;
        renderCanvas();
      });
    }

    if (elements.captionStyleSelect) {
      elements.captionStyleSelect.addEventListener('change', (e) => {
        state.captionStyle = e.target.value;
        renderCanvas();
      });
    }

    // --- Zoom & Pan Sliders ---
    if (elements.zoomSlider) {
      elements.zoomSlider.addEventListener('input', (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const zoom = parseInt(e.target.value, 10);
        photo.scale = zoom / 100;
        elements.zoomValue.textContent = `${zoom}%`;
        renderCanvas();
      });
    }

    if (elements.panXSlider) {
      elements.panXSlider.addEventListener('input', (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        photo.panX = parseInt(e.target.value, 10);
        renderCanvas();
      });
    }

    if (elements.panYSlider) {
      elements.panYSlider.addEventListener('input', (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        photo.panY = parseInt(e.target.value, 10);
        renderCanvas();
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
      });
    }

    if (elements.overlayOpacitySlider) {
      elements.overlayOpacitySlider.addEventListener('input', (e) => {
        state.overlayOpacity = parseInt(e.target.value, 10) / 100;
        elements.opacityValue.textContent = `${e.target.value}%`;
        renderCanvas();
      });
    }

    if (elements.activeOverlaySelect) {
      elements.activeOverlaySelect.addEventListener('change', (e) => {
        state.activeOverlayId[state.currentRatio] = e.target.value;
        updateOverlaysUI();
        renderCanvas();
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

    elements.mainCanvas.addEventListener('wheel', (e) => {
      const photo = getActivePhoto();
      if (!photo) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.05 : -0.05;
      let newScale = Math.min(2.5, Math.max(0.4, photo.scale + delta));
      photo.scale = newScale;
      elements.zoomSlider.value = Math.round(newScale * 100);
      elements.zoomValue.textContent = `${Math.round(newScale * 100)}%`;
      renderCanvas();
    }, { passive: false });

    // --- Export Options ---
    if (elements.exportFormatSelect) {
      elements.exportFormatSelect.addEventListener('change', (e) => {
        state.exportFormat = e.target.value;
      });
    }

    if (elements.batchDownloadModeSelect) {
      elements.batchDownloadModeSelect.addEventListener('change', (e) => {
        state.batchExportMode = e.target.value;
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

    window.addEventListener('keydown', handleKeyboardShortcuts);
  }

  // --- Copy Canvas Image to Clipboard ---
  async function copyCanvasToClipboard() {
    if (!getActivePhoto()) {
      showToast('No photo loaded to copy');
      return;
    }

    try {
      if (!navigator.clipboard || !window.ClipboardItem) {
        showToast('Clipboard API not supported in this browser. Use Download instead.');
        return;
      }

      elements.mainCanvas.toBlob(async (blob) => {
        if (!blob) {
          showToast('Failed to create image blob');
          return;
        }
        try {
          await navigator.clipboard.write([
            new ClipboardItem({ 'image/png': blob })
          ]);
          showToast('Copied to clipboard! Ready to paste into WhatsApp Web or Telegram (Ctrl+V)');
        } catch (clipErr) {
          console.error(clipErr);
          showToast('Failed to copy image to clipboard');
        }
      }, 'image/png');
    } catch (err) {
      console.error(err);
      showToast('Could not copy to clipboard');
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
      img.src = dataUrl;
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
    saveCustomOverlaysToStorage();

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
    showToast(`Added and applied overlay: "${name}"`);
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

    elements.overlayGallery.innerHTML = '';
    applicableOverlays.forEach(o => {
      const item = document.createElement('div');
      item.className = `overlay-item ${o.id === activeId ? 'active' : ''}`;
      item.title = o.name;

      item.innerHTML = `
        <div class="overlay-item-thumb">
          <img src="${o.src}" alt="${o.name}">
        </div>
        <span class="overlay-item-name">${o.name}</span>
        <span class="overlay-item-tag">${o.isDefault ? 'Official' : 'Custom'}</span>
        ${!o.isDefault ? `<button type="button" class="overlay-item-del" title="Delete custom overlay">&times;</button>` : ''}
      `;

      item.addEventListener('click', () => {
        state.activeOverlayId[currentRatio] = o.id;
        updateOverlaysUI();
        renderCanvas();
      });

      const delBtn = item.querySelector('.overlay-item-del');
      if (delBtn) {
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          deleteCustomOverlay(o.id);
        });
      }

      elements.overlayGallery.appendChild(item);
    });

    const activeOverlay = getActiveOverlay();
    if (activeOverlay && elements.overlayMetaInfo) {
      elements.overlayMetaInfo.innerHTML = `<span class="badge">Active: ${activeOverlay.name}</span>`;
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

  function addFilesToQueue(files) {
    const imageFiles = files.filter(f => {
      if (!f) return false;
      const hasImgType = f.type && f.type.startsWith('image/');
      const hasImgExt = /\.(jpe?g|png|webp|avif|bmp|gif|tiff|heic)$/i.test(f.name || '');
      return hasImgType || hasImgExt;
    });

    if (imageFiles.length === 0) {
      showToast('Please select valid image files (JPG, PNG, WEBP)');
      return;
    }

    let loadedCount = 0;
    imageFiles.forEach(file => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const photoObj = {
            id: 'photo_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
            file: file,
            name: file.name.replace(/\.[^/.]+$/, ''),
            img: img,
            scale: 1.0,
            panX: 0,
            panY: 0,
            rotation: 0,
            flipH: false,
            bgType: 'frosted', // 'frosted', 'gradient', 'dark', 'white', 'transparent'
            framingMode: 'fit-width',
            frostedStyle: 'glass',
            blurRadius: 45,
            edgeStyle: 'crisp'
          };
          state.photos.push(photoObj);
          loadedCount++;

          if (state.activePhotoIndex === -1) {
            setActivePhoto(0);
          }

          updateQueueUI();
          updateWatermarkPreviewUI();
          renderCanvas();

          if (loadedCount === imageFiles.length) {
            showToast(`Added ${loadedCount} photo${loadedCount > 1 ? 's' : ''}`);
          }
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function updateQueueUI() {
    const count = state.photos.length;
    elements.queueCount.textContent = `${count} photo${count !== 1 ? 's' : ''}`;
    
    if (count > 0) {
      elements.queueContainer.classList.add('has-items');
      elements.emptyState.style.display = 'none';
      elements.downloadCurrentBtn.disabled = false;
      elements.batchExportBtn.disabled = false;
      if (elements.copyClipboardBtn) elements.copyClipboardBtn.disabled = false;
    } else {
      elements.queueContainer.classList.remove('has-items');
      elements.emptyState.style.display = 'flex';
      elements.downloadCurrentBtn.disabled = true;
      elements.batchExportBtn.disabled = true;
      if (elements.copyClipboardBtn) elements.copyClipboardBtn.disabled = true;
      state.activePhotoIndex = -1;
    }

    elements.queueList.innerHTML = '';
    state.photos.forEach((photo, index) => {
      const item = document.createElement('div');
      item.className = `queue-thumb-item ${index === state.activePhotoIndex ? 'active' : ''}`;
      item.title = `${photo.name} (#${formatSno(state.watermarkStartSno + index)})`;
      item.innerHTML = `
        <img src="${photo.img.src}" class="queue-thumb-img" alt="${photo.name}">
        <button type="button" class="queue-thumb-del" title="Remove Photo">&times;</button>
      `;

      item.querySelector('img').addEventListener('click', () => {
        setActivePhoto(index);
      });

      item.querySelector('.queue-thumb-del').addEventListener('click', (e) => {
        e.stopPropagation();
        removePhotoFromQueue(index);
      });

      elements.queueList.appendChild(item);
    });
  }

  function setActivePhoto(index) {
    if (index >= 0 && index < state.photos.length) {
      state.activePhotoIndex = index;
      const photo = state.photos[index];
      syncControlsToPhoto(photo);
      updateQueueUI();
      updateWatermarkPreviewUI();
      renderCanvas();
    }
  }

  function removePhotoFromQueue(index) {
    state.photos.splice(index, 1);
    if (state.activePhotoIndex >= state.photos.length) {
      state.activePhotoIndex = state.photos.length - 1;
    }
    if (state.activePhotoIndex >= 0) {
      syncControlsToPhoto(state.photos[state.activePhotoIndex]);
    }
    updateQueueUI();
    updateWatermarkPreviewUI();
    renderCanvas();
  }

  function getActivePhoto() {
    if (state.activePhotoIndex >= 0 && state.activePhotoIndex < state.photos.length) {
      return state.photos[state.activePhotoIndex];
    }
    return null;
  }

  function resetPhotoTransform(photo) {
    photo.scale = 1.0;
    photo.panX = 0;
    photo.panY = 0;
    photo.rotation = 0;
    photo.flipH = false;
    photo.bgType = 'frosted';
    photo.framingMode = 'fit-width';
    photo.frostedStyle = 'glass';
    photo.blurRadius = 45;
    photo.edgeStyle = 'crisp';
  }

  function syncControlsToPhoto(photo) {
    if (elements.bgTypeSelect) elements.bgTypeSelect.value = photo.bgType || 'frosted';
    if (elements.framingSelect) elements.framingSelect.value = photo.framingMode || 'fit-width';
    if (elements.frostedStyleSelect) elements.frostedStyleSelect.value = photo.frostedStyle || 'glass';
    if (elements.blurRadiusSlider) {
      elements.blurRadiusSlider.value = photo.blurRadius || 45;
      elements.blurRadiusValue.textContent = `${photo.blurRadius || 45}px`;
    }
    if (elements.edgeStyleSelect) elements.edgeStyleSelect.value = photo.edgeStyle || 'crisp';
    toggleBgOptionsUI(photo.bgType || 'frosted');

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
    if (photo.bgType === 'gradient') {
      elements.fitStatusBadge.textContent = 'Smart Dynamic Gradient (Zero Crop)';
    } else if (photo.bgType === 'frosted') {
      elements.fitStatusBadge.textContent = 'Frosted Blur Extension (Zero Crop)';
    } else {
      elements.fitStatusBadge.textContent = 'Zero Crop (Solid Backdrop)';
    }
  }

  // --- Pointer & Dragging Events ---
  function getPointerPos(e) {
    if (e.touches && e.touches.length > 0) {
      return { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
    return { x: e.clientX, y: e.clientY };
  }

  function onPointerDown(e) {
    const photo = getActivePhoto();
    if (!photo) return;
    
    state.isDragging = true;
    elements.mainCanvas.classList.add('is-dragging');
    const pos = getPointerPos(e);
    state.dragStart = pos;
    state.initialPan = { x: photo.panX, y: photo.panY };
  }

  function onPointerMove(e) {
    if (!state.isDragging) return;
    const photo = getActivePhoto();
    if (!photo) return;

    if (e.cancelable) e.preventDefault();
    const pos = getPointerPos(e);
    
    const rect = elements.mainCanvas.getBoundingClientRect();
    const currentConfig = CONFIG.ratios[state.currentRatio] || CONFIG.ratios['4:5'];
    const scaleFactor = currentConfig.width / rect.width;

    const dx = (pos.x - state.dragStart.x) * scaleFactor;
    const dy = (pos.y - state.dragStart.y) * scaleFactor;

    photo.panX = Math.round(state.initialPan.x + dx);
    photo.panY = Math.round(state.initialPan.y + dy);

    elements.panXSlider.value = photo.panX;
    elements.panYSlider.value = photo.panY;

    renderCanvas();
  }

  function onPointerUp() {
    if (state.isDragging) {
      state.isDragging = false;
      elements.mainCanvas.classList.remove('is-dragging');
    }
  }

  // --- Keyboard Shortcuts ---
  function handleKeyboardShortcuts(e) {
    const photo = getActivePhoto();
    if (!photo) return;
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;

    const step = e.shiftKey ? 20 : 5;
    if (e.key === 'ArrowLeft') {
      photo.panX -= step;
      elements.panXSlider.value = photo.panX;
      renderCanvas();
      e.preventDefault();
    } else if (e.key === 'ArrowRight') {
      photo.panX += step;
      elements.panXSlider.value = photo.panX;
      renderCanvas();
      e.preventDefault();
    } else if (e.key === 'ArrowUp') {
      photo.panY -= step;
      elements.panYSlider.value = photo.panY;
      renderCanvas();
      e.preventDefault();
    } else if (e.key === 'ArrowDown') {
      photo.panY += step;
      elements.panYSlider.value = photo.panY;
      renderCanvas();
      e.preventDefault();
    } else if (e.key === '+' || e.key === '=') {
      photo.scale = Math.min(2.5, photo.scale + 0.05);
      elements.zoomSlider.value = Math.round(photo.scale * 100);
      elements.zoomValue.textContent = `${Math.round(photo.scale * 100)}%`;
      renderCanvas();
      e.preventDefault();
    } else if (e.key === '-' || e.key === '_') {
      photo.scale = Math.max(0.4, photo.scale - 0.05);
      elements.zoomSlider.value = Math.round(photo.scale * 100);
      elements.zoomValue.textContent = `${Math.round(photo.scale * 100)}%`;
      renderCanvas();
      e.preventDefault();
    }
  }

  // --- Rendering Engine ---
  function renderCanvas() {
    const config = CONFIG.ratios[state.currentRatio] || CONFIG.ratios['4:5'];
    const canvasWidth = config.width;
    const canvasHeight = config.height;

    ctx.clearRect(0, 0, canvasWidth, canvasHeight);

    const photo = getActivePhoto();
    const activePhotoIndex = Math.max(0, state.activePhotoIndex);

    if (photo && photo.img) {
      drawPhotoLayer(ctx, photo, canvasWidth, canvasHeight);
    } else {
      ctx.fillStyle = '#12141c';
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    }

    // Overlay Layer
    if (state.showOverlay) {
      drawOverlayLayer(ctx, canvasWidth, canvasHeight);
    }

    // Caption Badge Layer
    if (state.enableCaption && state.captionText) {
      drawCaptionBadgeLayer(ctx, canvasWidth, canvasHeight);
    }

    // Bottom-Left Faint Serial Watermark
    if (state.enableWatermark) {
      const watermarkCode = getWatermarkCodeForIndex(activePhotoIndex);
      drawWatermarkLayer(ctx, watermarkCode, canvasWidth, canvasHeight, state.watermarkOpacity);
    }
  }

  /**
   * Draws the photo layer: supports Frosted Blur, Smart Dynamic Gradient, or Solid
   */
  function drawPhotoLayer(targetCtx, photo, targetWidth, targetHeight) {
    const img = photo.img;
    const imgW = img.naturalWidth || img.width;
    const imgH = img.naturalHeight || img.height;

    const bgType = photo.bgType || 'frosted';

    // ------------------------------------------------------------------------
    // STEP 1: BACKGROUND LAYER
    // ------------------------------------------------------------------------
    if (bgType === 'frosted') {
      // Frosted Blur Extension
      targetCtx.save();
      const coverScale = Math.max(targetWidth / imgW, targetHeight / imgH) * 1.10;
      const bw = imgW * coverScale;
      const bh = imgH * coverScale;
      const bx = (targetWidth - bw) / 2;
      const by = (targetHeight - bh) / 2;

      const radius = photo.blurRadius || 45;
      let filterString = `blur(${radius}px)`;

      switch (photo.frostedStyle) {
        case 'bright':
          filterString += ' brightness(1.04) contrast(0.96)';
          break;
        case 'dark':
          filterString += ' brightness(0.68) contrast(1.12)';
          break;
        case 'vibrant':
          filterString += ' saturate(1.35) brightness(0.94)';
          break;
        case 'glass':
        default:
          filterString += ' brightness(0.92) contrast(1.05)';
          break;
      }

      targetCtx.filter = filterString;
      targetCtx.drawImage(img, bx, by, bw, bh);
      targetCtx.filter = 'none';
      targetCtx.restore();

      targetCtx.save();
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
      // Smart Dynamic Gradient extracted from photo
      drawSmartDynamicGradient(targetCtx, img, targetWidth, targetHeight);
    } else if (bgType === 'dark') {
      targetCtx.fillStyle = '#18181b';
      targetCtx.fillRect(0, 0, targetWidth, targetHeight);
    } else if (bgType === 'white') {
      targetCtx.fillStyle = '#ffffff';
      targetCtx.fillRect(0, 0, targetWidth, targetHeight);
    }

    // ------------------------------------------------------------------------
    // STEP 2: FOREGROUND PHOTO LAYER
    // ------------------------------------------------------------------------
    targetCtx.save();

    let baseScale;
    if (photo.framingMode === 'fit-width') {
      baseScale = targetWidth / imgW;
    } else if (photo.framingMode === 'fit-height') {
      baseScale = targetHeight / imgH;
    } else if (photo.framingMode === 'cover') {
      baseScale = Math.max(targetWidth / imgW, targetHeight / imgH);
    } else {
      baseScale = Math.min(targetWidth / imgW, targetHeight / imgH);
    }

    const totalScale = baseScale * photo.scale;
    const drawW = imgW * totalScale;
    const drawH = imgH * totalScale;

    targetCtx.translate(targetWidth / 2 + photo.panX, targetHeight / 2 + photo.panY);

    if (photo.rotation) {
      targetCtx.rotate((photo.rotation * Math.PI) / 180);
    }

    if (photo.flipH) {
      targetCtx.scale(-1, 1);
    }

    if (photo.edgeStyle === 'shadow') {
      targetCtx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      targetCtx.shadowBlur = 28;
      targetCtx.shadowOffsetY = 6;
    } else if (photo.edgeStyle === 'soft') {
      targetCtx.shadowColor = 'rgba(0, 0, 0, 0.25)';
      targetCtx.shadowBlur = 14;
    }

    targetCtx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    targetCtx.restore();
  }

  /**
   * Smart Dynamic Color Gradient Extractor
   */
  function drawSmartDynamicGradient(targetCtx, img, targetWidth, targetHeight) {
    try {
      const helperCanvas = document.createElement('canvas');
      helperCanvas.width = 4;
      helperCanvas.height = 4;
      const hCtx = helperCanvas.getContext('2d');
      hCtx.drawImage(img, 0, 0, 4, 4);
      const data = hCtx.getImageData(0, 0, 4, 4).data;

      // Sample top, middle, bottom pixels
      const rTop = data[0], gTop = data[1], bTop = data[2];
      const rMid = data[24], gMid = data[25], bMid = data[26];
      const rBot = data[60], gBot = data[61], bBot = data[62];

      const grad = targetCtx.createLinearGradient(0, 0, 0, targetHeight);
      grad.addColorStop(0, `rgb(${rTop}, ${gTop}, ${bTop})`);
      grad.addColorStop(0.5, `rgb(${rMid}, ${gMid}, ${bMid})`);
      grad.addColorStop(1, `rgb(${rBot}, ${gBot}, ${bBot})`);

      targetCtx.fillStyle = grad;
      targetCtx.fillRect(0, 0, targetWidth, targetHeight);

      // Subtle dark wash over gradient for cinematic depth
      targetCtx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      targetCtx.fillRect(0, 0, targetWidth, targetHeight);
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
   * Draws the optional Campaign Caption / Name Badge
   */
  function drawCaptionBadgeLayer(targetCtx, targetWidth, targetHeight) {
    const text = state.captionText.trim();
    if (!text) return;

    targetCtx.save();
    const fontSize = 28;
    targetCtx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;
    
    const textMetrics = targetCtx.measureText(text);
    const textW = textMetrics.width;
    const pillPaddingX = 28;
    const pillPaddingY = 12;
    const pillW = textW + pillPaddingX * 2;
    const pillH = fontSize + pillPaddingY * 2;

    let pillX = (targetWidth - pillW) / 2;
    let pillY;

    if (state.captionPosition === 'top-center') {
      pillY = 48;
    } else if (state.captionPosition === 'lower-third') {
      pillY = targetHeight * 0.72;
    } else {
      // bottom-center
      pillY = targetHeight - pillH - 64;
    }

    // Draw pill background
    targetCtx.save();
    if (state.captionStyle === 'gold') {
      const grad = targetCtx.createLinearGradient(pillX, pillY, pillX + pillW, pillY);
      grad.addColorStop(0, '#f59e0b');
      grad.addColorStop(1, '#d97706');
      targetCtx.fillStyle = grad;
      targetCtx.shadowColor = 'rgba(0,0,0,0.4)';
      targetCtx.shadowBlur = 12;
      targetCtx.shadowOffsetY = 4;
    } else if (state.captionStyle === 'clean') {
      targetCtx.fillStyle = 'transparent';
    } else {
      // Dark Glass Pill
      targetCtx.fillStyle = 'rgba(15, 23, 42, 0.75)';
      targetCtx.shadowColor = 'rgba(0,0,0,0.5)';
      targetCtx.shadowBlur = 16;
      targetCtx.shadowOffsetY = 4;
    }

    if (state.captionStyle !== 'clean') {
      // Rounded pill with cross-browser compatibility
      const radius = pillH / 2;
      targetCtx.beginPath();
      if (typeof targetCtx.roundRect === 'function') {
        targetCtx.roundRect(pillX, pillY, pillW, pillH, radius);
      } else {
        targetCtx.moveTo(pillX + radius, pillY);
        targetCtx.lineTo(pillX + pillW - radius, pillY);
        targetCtx.quadraticCurveTo(pillX + pillW, pillY, pillX + pillW, pillY + radius);
        targetCtx.lineTo(pillX + pillW, pillY + pillH - radius);
        targetCtx.quadraticCurveTo(pillX + pillW, pillY + pillH, pillX + pillW - radius, pillY + pillH);
        targetCtx.lineTo(pillX + radius, pillY + pillH);
        targetCtx.quadraticCurveTo(pillX, pillY + pillH, pillX, pillY + pillH - radius);
        targetCtx.lineTo(pillX, pillY + radius);
        targetCtx.quadraticCurveTo(pillX, pillY, pillX + radius, pillY);
        targetCtx.closePath();
      }
      targetCtx.fill();

      // Border outline
      targetCtx.lineWidth = 1.5;
      targetCtx.strokeStyle = state.captionStyle === 'gold' ? '#fbbf24' : 'rgba(255,255,255,0.25)';
      targetCtx.stroke();
    }
    targetCtx.restore();

    // Draw Text
    targetCtx.fillStyle = state.captionStyle === 'gold' ? '#0f172a' : '#ffffff';
    targetCtx.textAlign = 'center';
    targetCtx.textBaseline = 'middle';
    targetCtx.fillText(text, pillX + pillW / 2, pillY + pillH / 2 + 1);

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

  function downloadCurrentPhoto() {
    const photo = getActivePhoto();
    if (!photo) return;

    const mime = getMimeType();
    const ext = getFileExtension();
    const ratioTag = state.currentRatio.replace(':', 'x');
    const activePhotoIndex = Math.max(0, state.activePhotoIndex);
    const watermarkTag = state.enableWatermark ? `_${getWatermarkCodeForIndex(activePhotoIndex)}` : '';
    const filename = `${photo.name}_${ratioTag}${watermarkTag}.${ext}`;

    const dataUrl = elements.mainCanvas.toDataURL(mime, 0.95);
    triggerDownload(dataUrl, filename);
    showToast(`Downloaded: ${filename}`);
  }

  function triggerDownload(url, filename) {
    const link = document.createElement('a');
    link.download = filename;
    link.href = url;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    triggerDownload(url, filename);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  // --- Batch Export All Photos (ZIP or Direct) ---
  async function batchExportAll() {
    if (state.photos.length === 0) return;

    const config = CONFIG.ratios[state.currentRatio] || CONFIG.ratios['4:5'];
    const mime = getMimeType();
    const ext = getFileExtension();
    const ratioTag = state.currentRatio.replace(':', 'x');
    const total = state.photos.length;
    const isZipMode = state.batchExportMode === 'zip' && typeof JSZip !== 'undefined';

    elements.progressDialog.showModal();

    const offscreen = document.createElement('canvas');
    offscreen.width = config.width;
    offscreen.height = config.height;
    const offCtx = offscreen.getContext('2d');

    let zip = null;
    if (isZipMode) {
      zip = new JSZip();
    }

    for (let i = 0; i < total; i++) {
      const p = state.photos[i];
      const progress = Math.round(((i + 1) / total) * 100);
      elements.progressBarFill.style.width = `${progress}%`;
      elements.progressStatusText.textContent = `Processing ${i + 1} of ${total}: ${p.name}...`;

      offCtx.clearRect(0, 0, config.width, config.height);
      drawPhotoLayer(offCtx, p, config.width, config.height);

      if (state.showOverlay) {
        drawOverlayLayer(offCtx, config.width, config.height);
      }

      if (state.enableCaption && state.captionText) {
        drawCaptionBadgeLayer(offCtx, config.width, config.height);
      }

      // Auto-incremented serial watermark for each photo in the batch
      const watermarkCode = getWatermarkCodeForIndex(i);
      if (state.enableWatermark) {
        drawWatermarkLayer(offCtx, watermarkCode, config.width, config.height, state.watermarkOpacity);
      }

      const watermarkTag = state.enableWatermark ? `_${watermarkCode}` : '';
      const filename = `${p.name}_${ratioTag}${watermarkTag}.${ext}`;

      if (isZipMode) {
        // Add to ZIP archive as blob/base64
        const dataUrl = offscreen.toDataURL(mime, 0.95);
        const base64Data = dataUrl.split(',')[1];
        zip.file(filename, base64Data, { base64: true });
      } else {
        // Direct sequential download
        const dataUrl = offscreen.toDataURL(mime, 0.95);
        triggerDownload(dataUrl, filename);
        await new Promise(resolve => setTimeout(resolve, 350));
      }
    }

    if (isZipMode) {
      elements.progressStatusText.textContent = 'Compressing into ZIP bundle...';
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const dateStr = state.watermarkDate || getTodayDDMMYY();
      const zipFilename = `SuperWomen_Photos_${ratioTag}_${dateStr}.zip`;
      triggerBlobDownload(zipBlob, zipFilename);
    }

    elements.progressStatusText.textContent = 'All photos exported successfully!';
    setTimeout(() => {
      elements.progressDialog.close();
      showToast(isZipMode ? `Exported all ${total} photos in a single ZIP!` : `Exported all ${total} photos!`);
    }, 600);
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
