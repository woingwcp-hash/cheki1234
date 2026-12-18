// =========================================================================
// ChekiPocket Android Native Bridge (Capacitor 8) & Monetization Seam
// Transparent no-op on Web / iOS Safari browsers
// =========================================================================
(function initChekiNativeBridge() {
  let lastBackPressedAt = 0;
  let backListenerBound = false;

  const MODAL_CLOSE_ORDER = [
    { id: 'oshiIdolShowModal', close: () => document.getElementById('oshiIdolShowModal')?.classList.add('hidden') },
    { id: 'pcAiRemasterModal', close: () => document.getElementById('pcAiRemasterModal')?.classList.add('hidden') },
    { id: 'pcEditSeriesModal', close: () => document.getElementById('pcEditSeriesModal')?.classList.add('hidden') },
    { id: 'pcDownloadCenterModal', close: () => document.getElementById('pcDownloadCenterModal')?.classList.add('hidden') },
    { id: 'pcScanModal', close: () => { if (window.PCApp?.closeCardScanner) window.PCApp.closeCardScanner(); else document.getElementById('pcScanModal')?.classList.add('hidden'); } },
    { id: 'pcTradeModal', close: () => document.getElementById('pcTradeModal')?.classList.add('hidden') },
    { id: 'pcBackupModal', close: () => document.getElementById('pcBackupModal')?.classList.add('hidden') },
    { id: 'pcSlicerModal', close: () => document.getElementById('pcSlicerModal')?.classList.add('hidden') },
    { id: 'pcSlotModal', close: () => document.getElementById('pcSlotModal')?.classList.add('hidden') },
    { id: 'pcCreateModal', close: () => document.getElementById('pcCreateModal')?.classList.add('hidden') },
    { id: 'cloudSyncModal', close: () => { if (typeof window.closeCloudSyncModal === 'function') window.closeCloudSyncModal(); else document.getElementById('cloudSyncModal')?.classList.add('hidden'); } },
    { id: 'showcaseCardModal', close: () => document.getElementById('showcaseCardModal')?.classList.add('hidden') },
    { id: 'flashcardModal', close: () => { if (typeof window.closeFlashcardModal === 'function') window.closeFlashcardModal(); else document.getElementById('flashcardModal')?.classList.add('hidden'); } },
    { id: 'liveCameraModal', close: () => { if (typeof window.closeLiveCameraScanner === 'function') window.closeLiveCameraScanner(); else { if (typeof window.stopCameraStream === 'function') window.stopCameraStream(); document.getElementById('liveCameraModal')?.classList.add('hidden'); } } },
    { id: 'cropperModal', close: () => { if (typeof window.cancelCrop === 'function') window.cancelCrop(); else document.getElementById('cropperModal')?.classList.add('hidden'); } },
    { id: 'editCardModal', close: () => { if (typeof window.closeEditModal === 'function') window.closeEditModal(); else document.getElementById('editCardModal')?.classList.add('hidden'); } },
    { id: 'inspectModal', close: () => { if (typeof window.closeInspectModal === 'function') window.closeInspectModal(); else document.getElementById('inspectModal')?.classList.add('hidden'); } },
    { id: 'batchEditCardsModal', close: () => document.getElementById('batchEditCardsModal')?.classList.add('hidden') },
    { id: 'oshiLedgerModal', close: () => document.getElementById('oshiLedgerModal')?.classList.add('hidden') },
    { id: 'luckyGachaModal', close: () => document.getElementById('luckyGachaModal')?.classList.add('hidden') },
    { id: 'flipVideoModal', close: () => document.getElementById('flipVideoModal')?.classList.add('hidden') },
    { id: 'idolReportCardModal', close: () => document.getElementById('idolReportCardModal')?.classList.add('hidden') },
    { id: 'statsWrappedModal', close: () => document.getElementById('statsWrappedModal')?.classList.add('hidden') },
    { id: 'chekiPosterModal', close: () => document.getElementById('chekiPosterModal')?.classList.add('hidden') },
    { id: 'milestoneHallModal', close: () => document.getElementById('milestoneHallModal')?.classList.add('hidden') },
    { id: 'createChekiSetModal', close: () => document.getElementById('createChekiSetModal')?.classList.add('hidden') },
    { id: 'slotCardPickerModal', close: () => document.getElementById('slotCardPickerModal')?.classList.add('hidden') },
    { id: 'countdownModal', close: () => { if (typeof window.closeCountdownModal === 'function') window.closeCountdownModal(); else document.getElementById('countdownModal')?.classList.add('hidden'); } },
    { id: 'backupModal', close: () => { if (typeof window.closeBackupModal === 'function') window.closeBackupModal(); else document.getElementById('backupModal')?.classList.add('hidden'); } },
    { id: 'deskBgModal', close: () => { if (typeof window.closeDeskBgModal === 'function') window.closeDeskBgModal(); else document.getElementById('deskBgModal')?.classList.add('hidden'); } },
  ];

  function isNative() {
    try {
      return Boolean(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
    } catch (_) {
      return false;
    }
  }

  function isNativeAndroid() {
    try {
      return isNative() && window.Capacitor.getPlatform?.() === 'android';
    } catch (_) {
      return false;
    }
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = String(reader.result || '');
        const comma = res.indexOf(',');
        resolve(comma >= 0 ? res.slice(comma + 1) : res);
      };
      reader.onerror = () => reject(reader.error || new Error('Failed to encode Blob'));
      reader.readAsDataURL(blob);
    });
  }

  function sanitizeShareFileName(name) {
    return String(name || `chekipocket_${Date.now()}`).replace(/[\\/:*?"<>|\r\n]+/g, '_');
  }

  async function exportOrShareFile({ blob, dataUrl, filename, title, text } = {}) {
    if (!isNative()) return false;
    const plugins = window.Capacitor?.Plugins || {};
    const Filesystem = plugins.Filesystem;
    const Share = plugins.Share;
    if (!Filesystem || typeof Filesystem.writeFile !== 'function' || !Share || typeof Share.share !== 'function') {
      return false;
    }

    try {
      let base64Data = '';
      if (blob instanceof Blob) {
        base64Data = await blobToBase64(blob);
      } else if (typeof dataUrl === 'string' && dataUrl.startsWith('data:')) {
        const comma = dataUrl.indexOf(',');
        base64Data = comma >= 0 ? dataUrl.slice(comma + 1) : '';
      }
      if (!base64Data) return false;

      const safeName = sanitizeShareFileName(filename);
      const written = await Filesystem.writeFile({
        path: safeName,
        data: base64Data,
        directory: 'CACHE',
        recursive: true,
      });

      const fileUri = written?.uri;
      if (!fileUri) return false;

      await Share.share({
        title: title || safeName,
        text: text || undefined,
        files: [fileUri],
        dialogTitle: title || 'ChekiPocket',
      });
      if (typeof window.showChekiToast === 'function') {
        const msg = typeof window.t === 'function' ? window.t('native.shareDone') : '✅ 已準備檔案分享 / 儲存';
        window.showChekiToast(msg, 2200);
      }
      return true;
    } catch (err) {
      const msg = String(err?.message || err || '');
      if (/cancel|abort/i.test(msg)) return true;
      console.warn('[ChekiNative] exportOrShareFile error:', err);
      return false;
    }
  }

  function handleHardwareBack() {
    for (const entry of MODAL_CLOSE_ORDER) {
      const el = document.getElementById(entry.id);
      if (el && !el.classList.contains('hidden')) {
        try { entry.close(); } catch (_) { el.classList.add('hidden'); }
        return true;
      }
    }

    const langPop = document.getElementById('quickLangPopoverWrap');
    if (langPop && !langPop.classList.contains('hidden')) {
      if (typeof window.closeQuickLangPopover === 'function') window.closeQuickLangPopover();
      else langPop.classList.add('hidden');
      return true;
    }

    const morePop = document.getElementById('topMoreToolsModalWrap');
    if (morePop && !morePop.classList.contains('hidden')) {
      if (typeof window.closeTopMoreToolsMenu === 'function') window.closeTopMoreToolsMenu();
      else morePop.classList.add('hidden');
      return true;
    }

    const themePop = document.getElementById('oshiThemePopover');
    if (themePop && !themePop.classList.contains('hidden')) {
      themePop.classList.add('hidden');
      return true;
    }

    const searchBar = document.getElementById('searchBar');
    if (searchBar && !searchBar.classList.contains('hidden')) {
      if (typeof window.collapseSearchPanelOnly === 'function') window.collapseSearchPanelOnly();
      else searchBar.classList.add('hidden');
      return true;
    }

    if (window.PCApp?.state?.mode === 'pc' && typeof window.PCApp.toggleMode === 'function') {
      window.PCApp.toggleMode('cheki');
      return true;
    }

    if (typeof currentTab !== 'undefined' && currentTab !== 'desk' && typeof window.switchTab === 'function') {
      window.switchTab('desk');
      return true;
    }

    const now = Date.now();
    if (now - lastBackPressedAt < 2000) {
      try {
        window.Capacitor?.Plugins?.App?.exitApp?.();
      } catch (_) {}
      return 'EXIT';
    }
    lastBackPressedAt = now;
    if (typeof window.showChekiToast === 'function') {
      const toastMsg = typeof window.t === 'function' ? window.t('native.backExitToast') : '再按一次返回鍵即可退出 ChekiPocket';
      window.showChekiToast(toastMsg, 2000);
    }
    return 'PROMPT_EXIT';
  }

  function setupBackButtonHandler() {
    if (backListenerBound || !isNative()) return;
    const AppPlugin = window.Capacitor?.Plugins?.App;
    if (!AppPlugin || typeof AppPlugin.addListener !== 'function') return;
    backListenerBound = true;
    AppPlugin.addListener('backButton', () => {
      handleHardwareBack();
    });
  }

  function syncStatusBarTheme(isDark) {
    if (!isNative()) return;
    try {
      const StatusBar = window.Capacitor?.Plugins?.StatusBar;
      if (!StatusBar) return;
      if (typeof StatusBar.setStyle === 'function') {
        StatusBar.setStyle({ style: isDark ? 'DARK' : 'LIGHT' }).catch(() => {});
      }
      if (isNativeAndroid() && typeof StatusBar.setBackgroundColor === 'function') {
        StatusBar.setBackgroundColor({ color: isDark ? '#0F172A' : '#FFF7F9' }).catch(() => {});
      }
    } catch (_) {}
  }

  function applyNativeFeatureGates() {
    if (!isNativeAndroid()) return;
    if (typeof document !== 'undefined' && document.body) {
      document.body.dataset.nativeAndroid = '1';
    }

    const hideCloudUi = () => {
      const quickBtn = document.getElementById('menuQuickCloudSyncBtn');
      if (quickBtn) quickBtn.classList.add('hidden');
      const openBtn = document.getElementById('openGdriveSyncEntryBtn');
      if (openBtn) openBtn.classList.add('hidden');
      const pcCloudBtn = document.getElementById('pcCloudSyncBtn');
      if (pcCloudBtn) pcCloudBtn.classList.add('hidden');
    };

    hideCloudUi();

    if (typeof window.openCloudSyncModal === 'function' && !window.openCloudSyncModal._wrappedNativeGate) {
      const origOpen = window.openCloudSyncModal;
      window.openCloudSyncModal = function() {
        if (isNativeAndroid()) {
          const msg = typeof window.t === 'function'
            ? window.t('native.cloudV11Msg')
            : '📦 Android v1.0 請使用「備份與設定」匯出本機備份檔 (.json)；原生 Google Drive 雲端同步將於 v1.1 推出！';
          alert(msg);
          return;
        }
        return origOpen.apply(this, arguments);
      };
      window.openCloudSyncModal._wrappedNativeGate = true;
    }

    if (typeof window.openBackupModal === 'function' && !window.openBackupModal._wrappedNativeCloudGate) {
      const origBackup = window.openBackupModal;
      window.openBackupModal = function() {
        const res = origBackup.apply(this, arguments);
        hideCloudUi();
        return res;
      };
      window.openBackupModal._wrappedNativeCloudGate = true;
    }
  }

  let appRestoredListenerBound = false;

  async function captureCameraPhoto(context = 'cheki') {
    if (!isNative()) return false;
    const Camera = window.Capacitor?.Plugins?.Camera;
    if (!Camera || typeof Camera.getPhoto !== 'function') return false;
    try {
      const photo = await Camera.getPhoto({
        source: 'CAMERA',
        resultType: 'dataUrl',
        quality: 92,
        width: 2048,
        correctOrientation: true,
        saveToGallery: false,
      });
      if (photo && photo.dataUrl) {
        if (typeof window.clearPendingCameraDraft === 'function') {
          window.clearPendingCameraDraft();
        }
        if (context === 'pc') {
          window.PCApp?.loadDataUrlToScanner?.(photo.dataUrl);
        } else if (typeof window.compressAndSetImage === 'function') {
          window.compressAndSetImage(photo.dataUrl, true);
        }
        return true;
      }
      return false;
    } catch (err) {
      const msg = String(err?.message || err || '');
      if (/cancel|abort|dismiss/i.test(msg)) {
        if (typeof window.clearPendingCameraDraft === 'function') {
          window.clearPendingCameraDraft();
        }
        return true;
      }
      console.warn('[ChekiNative] captureCameraPhoto error:', err);
      return false;
    }
  }

  function setupAppRestoredListener() {
    if (appRestoredListenerBound || !isNative()) return;
    const AppPlugin = window.Capacitor?.Plugins?.App;
    if (!AppPlugin || typeof AppPlugin.addListener !== 'function') return;
    appRestoredListenerBound = true;
    AppPlugin.addListener('appRestoredResult', (event) => {
      if (event?.pluginId === 'Camera' && event?.success && event?.data?.dataUrl) {
        window.__chekiRestoredCameraPhoto = event.data.dataUrl;
        if (typeof window.restorePendingCameraDraftIfAny === 'function') {
          window.restorePendingCameraDraftIfAny();
        }
        if (window.PCApp && typeof window.PCApp.restorePendingCameraSession === 'function') {
          window.PCApp.restorePendingCameraSession();
        }
      }
    });
  }

  function init() {
    setupBackButtonHandler();
    setupAppRestoredListener();
    applyNativeFeatureGates();
    if (typeof document !== 'undefined' && document.body && typeof document.body.getAttribute === 'function') {
      syncStatusBarTheme(document.body.getAttribute('data-dark') === 'true');
    }
  }

  window.ChekiNative = {
    isNative,
    isNativeAndroid,
    exportOrShareFile,
    captureCameraPhoto,
    setupAppRestoredListener,
    handleHardwareBack,
    setupBackButtonHandler,
    syncStatusBarTheme,
    applyNativeFeatureGates,
    init,
  };

  // Reserved seam for future v1.1/v1.2 Google Play Billing & AdMob integration (disabled in v1.0)
  window.ChekiMonetization = {
    version: '1.0',
    enabled: false,
    provider: 'none',
    isPro() { return false; },
    checkEntitlement() { return true; },
    async getProducts() { return []; },
  };
})();
