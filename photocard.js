// ============================================================================
// 🃏 ChekiPocket - Photocard Dex v2.0 (Clean Refactored Edition)
// [A 段]：核心資料庫、原生防破版樣式、圖鑑主介面、3D 閃卡檢視、系列與單卡編輯器
// ============================================================================
window.PCApp = {
  db: null,

  CARD_RATIOS: {
    '63x88':  { label: '🃏 日系 63×88', css: '63 / 88',  w: 630, h: 880, preW: 315, preH: 440 },
    '55x85':  { label: '💳 韓系 55×85', css: '55 / 85',  w: 550, h: 850, preW: 330, preH: 510 },
    '89x127': { label: '🖼️ 生寫 89×127', css: '89 / 127', w: 560, h: 800, preW: 315, preH: 450 }
  },

  state: {
    mode: 'cheki', // 'cheki' | 'pc'
    seriesList: [],
    activeSeriesId: localStorage.getItem('pc_active_series_id') || '',
    filter: 'ALL', // 'ALL' | 'OWNED' | 'MISSING' | 'TRADE'
    justUnlockedIdx: -1,
    autoFlipSlotOnce: -1,
    openSlotIdx: -1,
    detailSide: 'front', // 'front' | 'back'
    detailExportOpen: false,
    quickCountMode: false,
    searchQuery: '',
    dexToolsOpen: false,
    lastChekiTab: 'desk'
  },

  // --------------------------------------------------------------------------
  // 通用工具函式
  // --------------------------------------------------------------------------
  esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },

  safeFileName(str) {
    const cleaned = String(str || '')
      .replace(/[\\/:*?"<>|\s]+/g, '_')
      .replace(/\.+/g, '.')
      .replace(/^[._]+|[._]+$/g, '')
      .slice(0, 48);
    return cleaned || 'Photocard';
  },

  localDateStr(d = new Date()) {
    if (typeof window.getLocalDateISO === 'function') return window.getLocalDateISO(d);
    const dt = d instanceof Date ? d : new Date(d);
    if (Number.isNaN(dt.getTime())) return '';
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  },

  getSeriesRatioKey(s) {
    const k = s?.cardRatio;
    return (k && this.CARD_RATIOS[k]) ? k : '63x88';
  },

  getSeriesRatioSpec(s) {
    return this.CARD_RATIOS[this.getSeriesRatioKey(s)] || this.CARD_RATIOS['63x88'];
  },

  getSlotCssRadius(radiusPct, seriesObj) {
    const r = typeof radiusPct === 'number' ? Math.max(0, Math.min(15, radiusPct)) : 6;
    if (r === 0) return '0px';
    const spec = this.getSeriesRatioSpec(seriesObj);
    return `${r}% / ${(r * (spec.w / spec.h)).toFixed(2)}%`;
  },

  pcRoundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  },

  loadImgAsync(src) {
    return new Promise((resolve) => {
      if (!src) return resolve(null);
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = src;
    });
  },

  tr(key, fallback) {
    if (typeof window.t !== 'function') return fallback;
    const v = window.t(key);
    return (v && v !== key) ? v : fallback;
  },

  // 輕量圖鑑縮圖快取（上限 250 筆，汰換或刪系列時自動釋放 blob URL）
  _slotThumbCache: new Map(),
  _slotThumbPending: new Set(),
  _slotThumbMaxEntries: 250,

  makeSlotThumbKey(seriesId, slotIdx, side, imgSrc) {
    if (!imgSrc || typeof imgSrc !== 'string') return '';
    const sId = String(seriesId || 's').replace(/[^a-zA-Z0-9_-]/g, '_');
    const len = imgSrc.length;
    const head = imgSrc.slice(32, 56).replace(/[^a-zA-Z0-9]/g, '');
    const tail = imgSrc.slice(-24).replace(/[^a-zA-Z0-9]/g, '');
    return `${sId}_${slotIdx}_${side}_${len}_${head}_${tail}`;
  },

  _evictThumbIfNeeded() {
    while (this._slotThumbCache.size > this._slotThumbMaxEntries) {
      const oldestKey = this._slotThumbCache.keys().next().value;
      const entry = this._slotThumbCache.get(oldestKey);
      this._slotThumbCache.delete(oldestKey);
      if (entry?.url && entry.url.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        try { URL.revokeObjectURL(entry.url); } catch (_) {}
      }
    }
  },

  evictSeriesThumbCache(seriesId) {
    const targetId = String(seriesId ?? '');
    if (!targetId) return;
    for (const [k, entry] of this._slotThumbCache.entries()) {
      if (entry?.seriesId === targetId) {
        this._slotThumbCache.delete(k);
        if (entry.url && entry.url.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
          try { URL.revokeObjectURL(entry.url); } catch (_) {}
        }
      }
    }
  },

  getSlotThumbSrc(imgSrc, key, seriesId) {
    if (!imgSrc || !key) return imgSrc || '';
    if (typeof imgSrc !== 'string' || !imgSrc.startsWith('data:image/') || imgSrc.length <= 45000) {
      return imgSrc;
    }
    const cached = this._slotThumbCache.get(key);
    if (cached?.url) {
      this._slotThumbCache.delete(key);
      this._slotThumbCache.set(key, cached);
      return cached.url;
    }
    const canThumb = (
      typeof Image !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function' &&
      typeof document !== 'undefined' &&
      typeof document.createElement === 'function'
    );
    if (!canThumb) return imgSrc;
    if (!this._slotThumbPending.has(key)) {
      this._slotThumbPending.add(key);
      const sId = String(seriesId ?? '');
      const im = new Image();
      im.onload = () => {
        let queuedBlob = false;
        try {
          const nw = im.naturalWidth || im.width || 0;
          const nh = im.naturalHeight || im.height || 0;
          if (!nw || !nh) return;
          const targetW = Math.min(240, nw);
          const targetH = Math.max(1, Math.round((nh * targetW) / nw));
          const c = document.createElement('canvas');
          c.width = targetW;
          c.height = targetH;
          const ctx = c.getContext?.('2d');
          if (!ctx || typeof c.toBlob !== 'function') return;
          ctx.fillStyle = '#18181b';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(im, 0, 0, targetW, targetH);
          queuedBlob = true;
          c.toBlob((blob) => {
            this._slotThumbPending.delete(key);
            if (!blob) return;
            if (sId && Array.isArray(this.state?.seriesList) && !this.state.seriesList.some(x => String(x.id) === sId)) {
              return;
            }
            const blobUrl = URL.createObjectURL(blob);
            const prev = this._slotThumbCache.get(key);
            if (prev?.url && prev.url !== blobUrl && prev.url.startsWith('blob:') && typeof URL.revokeObjectURL === 'function') {
              try { URL.revokeObjectURL(prev.url); } catch (_) {}
            }
            this._slotThumbCache.delete(key);
            this._slotThumbCache.set(key, { url: blobUrl, seriesId: sId });
            this._evictThumbIfNeeded();
            const dexRoot = document.getElementById?.('pcDexRoot');
            if (dexRoot && typeof dexRoot.querySelectorAll === 'function') {
              dexRoot.querySelectorAll(`img[data-pc-thumb-key="${key}"]`).forEach(el => {
                if (el && el.getAttribute?.('src') !== blobUrl) el.src = blobUrl;
              });
            }
          }, 'image/jpeg', 0.8);
        } finally {
          if (!queuedBlob) this._slotThumbPending.delete(key);
        }
      };
      im.onerror = () => {
        this._slotThumbPending.delete(key);
      };
      im.src = imgSrc;
    }
    return imgSrc;
  },

  triggerBlobDownload(blob, filename) {
    if (window.ChekiNative?.isNative?.()) {
      window.ChekiNative.exportOrShareFile({ blob, filename, title: filename });
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 20000);
  },

  async dataUrlToPngBlob(dataUrl, radiusPct = 0) {
    const im = await this.loadImgAsync(dataUrl);
    if (!im) return null;
    const c = document.createElement('canvas');
    c.width = im.width;
    c.height = im.height;
    const ctx = c.getContext('2d');
    const rPx = im.width * ((typeof radiusPct === 'number' ? radiusPct : 0) / 100);
    if (rPx > 0.5) {
      this.pcRoundRectPath(ctx, 0, 0, c.width, c.height, rPx);
      ctx.clip();
    }
    ctx.drawImage(im, 0, 0);
    return new Promise(res => c.toBlob(res, 'image/png'));
  },

  // --------------------------------------------------------------------------
  // IndexedDB v2 分倉讀寫層（series 輕量 metadata / slotBlobs 按需高清圖 / slotThumbs 持久縮圖）
  // --------------------------------------------------------------------------
  PC_DB_VERSION: 2,
  SERIES_IMG_FIELDS: ['backImage', 'backRawRectImg', 'backScanSrcImg'],
  SLOT_IMG_FIELDS: ['sampleImg', 'realImg', 'realBackImg', 'rawRectImg', 'rawRectBackImg', 'scanSrcImg', 'scanSrcBackImg', 'preAiRealImg', 'preAiBackImg'],
  MAX_HYDRATED_SLOTS: 16,
  _hydratedSlotKeys: [],
  _persistedThumbUrls: new Map(),
  _v2MigrationRunning: false,
  _initDbPromise: null,
  _lastDbError: null,

  seriesBlobKey(seriesId, field) {
    return `${String(seriesId)}|__series__|${field}`;
  },

  slotBlobKey(seriesId, slotIdx, field) {
    return `${String(seriesId)}|${Number(slotIdx)}|${field}`;
  },

  slotThumbKey(seriesId, slotIdx) {
    return `${String(seriesId)}|${Number(slotIdx)}`;
  },

  hasSeriesImg(s, field) {
    if (!s || !field) return false;
    if (s[field]) return true;
    return Boolean(s._imgFlags?.[field] && !s._clearedFields?.[field]);
  },

  hasSlotImg(sl, field) {
    if (!sl || !field) return false;
    if (sl[field]) return true;
    return Boolean(sl._imgFlags?.[field] && !sl._clearedFields?.[field]);
  },

  setSeriesImgField(s, field, val) {
    if (!s || !field) return;
    if (!s._imgFlags || typeof s._imgFlags !== 'object') s._imgFlags = {};
    if (!s._clearedFields || typeof s._clearedFields !== 'object') s._clearedFields = {};
    if (val) {
      s[field] = val;
      s._imgFlags[field] = true;
      delete s._clearedFields[field];
    } else {
      if (field === 'backImage') s.backImage = '';
      else delete s[field];
      s._imgFlags[field] = false;
      s._clearedFields[field] = true;
    }
  },

  setSlotImgField(sl, field, val) {
    if (!sl || !field) return;
    if (!sl._imgFlags || typeof sl._imgFlags !== 'object') sl._imgFlags = {};
    if (!sl._clearedFields || typeof sl._clearedFields !== 'object') sl._clearedFields = {};
    if (val) {
      sl[field] = val;
      sl._imgFlags[field] = true;
      delete sl._clearedFields[field];
    } else {
      if (field === 'realImg' || field === 'realBackImg' || field === 'sampleImg') sl[field] = '';
      else delete sl[field];
      sl._imgFlags[field] = false;
      sl._clearedFields[field] = true;
    }
  },

  _seriesHasInlineImages(s) {
    if (!s) return false;
    for (const f of this.SERIES_IMG_FIELDS) {
      if (typeof s[f] === 'string' && s[f].length > 0) return true;
    }
    const slots = Array.isArray(s.slots) ? s.slots : [];
    for (const sl of slots) {
      if (!sl) continue;
      for (const f of this.SLOT_IMG_FIELDS) {
        if (typeof sl[f] === 'string' && sl[f].length > 0) return true;
      }
    }
    return false;
  },

  _revokeThumbUrl(url) {
    if (url && typeof url === 'string' && url.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try { URL.revokeObjectURL(url); } catch (_) {}
    }
  },

  revokeSeriesPersistedThumbs(seriesId) {
    const prefix = `${String(seriesId)}|`;
    for (const [k, url] of this._persistedThumbUrls.entries()) {
      if (k.startsWith(prefix)) {
        this._persistedThumbUrls.delete(k);
        this._revokeThumbUrl(url);
      }
    }
    this._hydratedSlotKeys = this._hydratedSlotKeys.filter(k => !k.startsWith(prefix));
  },

  setPersistedThumbEntry(k, val) {
    const prev = this._persistedThumbUrls.get(k);
    if (!val) {
      this._persistedThumbUrls.delete(k);
      this._revokeThumbUrl(prev);
      return;
    }
    let nextUrl = '';
    if (typeof val === 'string') {
      nextUrl = val;
    } else if (typeof Blob !== 'undefined' && val instanceof Blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      nextUrl = URL.createObjectURL(val);
    }
    if (!nextUrl) return;
    if (prev && prev !== nextUrl) this._revokeThumbUrl(prev);
    this._persistedThumbUrls.set(k, nextUrl);
  },

  getSlotDisplayThumb(s, sl) {
    if (!s || !sl) return { src: '', key: '', isPersisted: false };
    const hasReal = this.hasSlotImg(sl, 'realImg');
    const hasSample = this.hasSlotImg(sl, 'sampleImg');
    if (!hasReal && !hasSample) return { src: '', key: '', isPersisted: false };
    const pKey = this.slotThumbKey(s.id, sl.idx);
    const persisted = this._persistedThumbUrls.get(pKey);
    if (persisted) return { src: persisted, key: pKey, isPersisted: true };
    const raw = sl.realImg || sl.sampleImg || '';
    if (!raw) return { src: '', key: pKey, isPersisted: false };
    const imgSide = hasReal ? 'real' : 'sample';
    const thumbKey = this.makeSlotThumbKey(s.id, sl.idx, imgSide, raw);
    return { src: this.getSlotThumbSrc(raw, thumbKey, s.id), key: thumbKey, isPersisted: false };
  },

  async makePersistedThumbRecord(seriesId, slotIdx, dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return null;
    const canCanvas = (
      typeof Image !== 'undefined' &&
      typeof document !== 'undefined' &&
      typeof document.createElement === 'function'
    );
    if (!canCanvas) return null;
    const im = await this.loadImgAsync(dataUrl);
    if (!im) return null;
    const nw = im.naturalWidth || im.width || 0;
    const nh = im.naturalHeight || im.height || 0;
    if (!nw || !nh) return null;
    const targetW = Math.min(240, nw);
    const targetH = Math.max(1, Math.round((nh * targetW) / nw));
    const c = document.createElement('canvas');
    c.width = targetW;
    c.height = targetH;
    const ctx = c.getContext?.('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#18181B';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(im, 0, 0, targetW, targetH);
    const v = typeof c.toBlob === 'function'
      ? await new Promise((res) => c.toBlob(b => res(b || null), 'image/jpeg', 0.80))
      : null;
    const finalVal = v || (typeof c.toDataURL === 'function' ? c.toDataURL('image/jpeg', 0.80) : null);
    if (!finalVal) return null;
    const sig = `${dataUrl.length}:${dataUrl.slice(0, 24)}:${dataUrl.slice(-16)}`;
    return { k: this.slotThumbKey(seriesId, slotIdx), v: finalVal, sig };
  },

  touchSlotLru(seriesId, slotIdx) {
    const key = this.slotThumbKey(seriesId, slotIdx);
    this._hydratedSlotKeys = this._hydratedSlotKeys.filter(x => x !== key);
    this._hydratedSlotKeys.push(key);
    this.evictOldHydratedSlots();
  },

  evictOldHydratedSlots() {
    const keepKey = this.state.openSlotIdx > 0 && this.state.activeSeriesId
      ? this.slotThumbKey(this.state.activeSeriesId, this.state.openSlotIdx)
      : '';
    let guard = 0;
    while (this._hydratedSlotKeys.length > this.MAX_HYDRATED_SLOTS && guard < 120) {
      guard++;
      const idx = this._hydratedSlotKeys.findIndex(k => k !== keepKey);
      if (idx === -1) break;
      const [evictKey] = this._hydratedSlotKeys.splice(idx, 1);
      const sep = evictKey.lastIndexOf('|');
      if (sep <= 0) continue;
      const sId = evictKey.slice(0, sep);
      const slIdx = Number(evictKey.slice(sep + 1));
      const ser = this.state.seriesList.find(x => String(x.id) === sId);
      if (!ser || !ser._v2Split) continue;
      const sl = Array.isArray(ser.slots) ? ser.slots.find(x => Number(x.idx) === slIdx) : null;
      if (!sl) continue;
      if (!sl._imgFlags || typeof sl._imgFlags !== 'object') sl._imgFlags = {};
      for (const f of this.SLOT_IMG_FIELDS) {
        if (sl[f]) {
          sl._imgFlags[f] = true;
          if (f === 'realImg' || f === 'realBackImg' || f === 'sampleImg') sl[f] = '';
          else delete sl[f];
        }
      }
    }
  },

  _buildStrippedSeriesForV2(seriesObj, opts = {}) {
    const sid = String(seriesObj.id);
    const metaOnly = Boolean(opts.metaOnly);
    const dirtySlotIdx = opts.dirtySlotIdx !== undefined ? Number(opts.dirtySlotIdx) : null;
    const dirtySeriesBack = Boolean(opts.dirtySeriesBack);
    const removedSlotIdxs = Array.isArray(opts.removedSlotIdxs) ? opts.removedSlotIdxs.map(Number) : [];

    const blobPuts = [];
    const blobDeletes = [];
    const thumbTargets = [];
    const thumbDeletes = [];

    const metaSeries = {};
    for (const [k, v] of Object.entries(seriesObj)) {
      if (k === 'slots' || k === '_clearedFields' || k === '_imgFlags') continue;
      if (this.SERIES_IMG_FIELDS.includes(k)) continue;
      metaSeries[k] = v;
    }
    metaSeries._v2Split = true;
    metaSeries._metaUpdatedAt = Date.now();
    metaSeries._imgFlags = { ...(seriesObj._imgFlags || {}) };

    for (const f of this.SERIES_IMG_FIELDS) {
      const val = seriesObj[f];
      const cleared = Boolean(seriesObj._clearedFields?.[f]);
      if (typeof val === 'string' && val.length > 0) {
        metaSeries._imgFlags[f] = true;
        if (!metaOnly && (dirtySeriesBack || (dirtySlotIdx === null && !seriesObj._v2Split) || (dirtySlotIdx === null && !dirtySeriesBack))) {
          blobPuts.push({ k: this.seriesBlobKey(sid, f), v: val });
        }
      } else if (!metaOnly && cleared) {
        metaSeries._imgFlags[f] = false;
        blobDeletes.push(this.seriesBlobKey(sid, f));
      } else if (seriesObj._imgFlags?.[f] && !cleared) {
        metaSeries._imgFlags[f] = true;
      } else {
        metaSeries._imgFlags[f] = false;
      }
      if (f === 'backImage') metaSeries.backImage = '';
    }

    const srcSlots = Array.isArray(seriesObj.slots) ? seriesObj.slots : [];
    metaSeries.slots = srcSlots.map(sl => {
      const ms = {};
      for (const [k, v] of Object.entries(sl)) {
        if (k === '_clearedFields' || k === '_imgFlags') continue;
        if (this.SLOT_IMG_FIELDS.includes(k)) continue;
        ms[k] = v;
      }
      ms._imgFlags = { ...(sl._imgFlags || {}) };
      const isTargeted = dirtySlotIdx === null ? true : Number(sl.idx) === dirtySlotIdx;
      const hasCleared = Boolean(sl._clearedFields && Object.keys(sl._clearedFields).length > 0);
      let primaryChanged = false;

      for (const f of this.SLOT_IMG_FIELDS) {
        const val = sl[f];
        const cleared = Boolean(sl._clearedFields?.[f]);
        if (typeof val === 'string' && val.length > 0) {
          ms._imgFlags[f] = true;
          if (!metaOnly && isTargeted && !dirtySeriesBack) {
            blobPuts.push({ k: this.slotBlobKey(sid, sl.idx, f), v: val });
            if (f === 'realImg' || f === 'sampleImg') primaryChanged = true;
          }
        } else if (!metaOnly && cleared) {
          ms._imgFlags[f] = false;
          blobDeletes.push(this.slotBlobKey(sid, sl.idx, f));
          if (f === 'realImg' || f === 'sampleImg') primaryChanged = true;
        } else if (sl._imgFlags?.[f] && !cleared) {
          ms._imgFlags[f] = true;
        } else {
          ms._imgFlags[f] = false;
        }
        if (f === 'realImg' || f === 'realBackImg' || f === 'sampleImg') ms[f] = '';
      }

      if (!metaOnly && !dirtySeriesBack && (isTargeted || hasCleared || !seriesObj._v2Split)) {
        const hasRealFlag = Boolean(ms._imgFlags.realImg);
        const hasSampleFlag = Boolean(ms._imgFlags.sampleImg);
        const primaryUrl = hasRealFlag ? (sl.realImg || '') : (sl.sampleImg || '');
        if (primaryUrl && (primaryChanged || !seriesObj._v2Split || !this._persistedThumbUrls.has(this.slotThumbKey(sid, sl.idx)))) {
          thumbTargets.push({ slotIdx: sl.idx, dataUrl: primaryUrl });
        } else if (!hasRealFlag && !hasSampleFlag && (primaryChanged || hasCleared)) {
          thumbDeletes.push(this.slotThumbKey(sid, sl.idx));
        }
      }
      return ms;
    });

    if (!metaOnly && removedSlotIdxs.length > 0) {
      for (const rIdx of removedSlotIdxs) {
        for (const f of this.SLOT_IMG_FIELDS) {
          blobDeletes.push(this.slotBlobKey(sid, rIdx, f));
        }
        thumbDeletes.push(this.slotThumbKey(sid, rIdx));
      }
    }

    return { metaSeries, blobPuts, blobDeletes, thumbTargets, thumbDeletes };
  },

  _readBlobKeys(keys) {
    if (!this.db || !keys.length || !this.db.objectStoreNames?.contains('slotBlobs')) {
      return Promise.resolve(new Map());
    }
    const uniqueKeys = [...new Set(keys)];
    return new Promise((resolve) => {
      const out = new Map();
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(out); } };
      try {
        const tx = this.db.transaction('slotBlobs', 'readonly');
        const store = tx.objectStore('slotBlobs');
        for (const k of uniqueKeys) {
          const req = store.get(k);
          req.onsuccess = () => {
            if (req.result && req.result.v !== undefined) out.set(k, req.result.v);
          };
        }
        tx.oncomplete = finish;
        tx.onerror = finish;
        tx.onabort = finish;
      } catch (_) {
        finish();
      }
    });
  },

  async hydrateSeriesBack(s) {
    if (!this.db || !s || !s._v2Split || !this.db.objectStoreNames?.contains('slotBlobs')) return false;
    const keys = [];
    for (const f of this.SERIES_IMG_FIELDS) {
      if (this.hasSeriesImg(s, f) && !s[f]) keys.push(this.seriesBlobKey(s.id, f));
    }
    if (!keys.length) return false;
    const found = await this._readBlobKeys(keys);
    let changed = false;
    for (const f of this.SERIES_IMG_FIELDS) {
      const val = found.get(this.seriesBlobKey(s.id, f));
      if (val && !s[f]) {
        s[f] = val;
        changed = true;
      }
    }
    return changed;
  },

  async hydrateSlotImages(s, slotIdx) {
    if (!this.db || !s || !s._v2Split || !this.db.objectStoreNames?.contains('slotBlobs')) return false;
    const slot = Array.isArray(s.slots) ? s.slots.find(x => Number(x.idx) === Number(slotIdx)) : null;
    if (!slot) return false;
    const keys = [];
    for (const f of this.SERIES_IMG_FIELDS) {
      if (f === 'backImage' && this.hasSeriesImg(s, f) && !s[f]) keys.push(this.seriesBlobKey(s.id, f));
    }
    for (const f of this.SLOT_IMG_FIELDS) {
      if (this.hasSlotImg(slot, f) && !slot[f]) keys.push(this.slotBlobKey(s.id, slot.idx, f));
    }
    if (!keys.length) {
      this.touchSlotLru(s.id, slot.idx);
      return false;
    }
    const found = await this._readBlobKeys(keys);
    let changed = false;
    const bVal = found.get(this.seriesBlobKey(s.id, 'backImage'));
    if (bVal && !s.backImage) { s.backImage = bVal; changed = true; }
    for (const f of this.SLOT_IMG_FIELDS) {
      const val = found.get(this.slotBlobKey(s.id, slot.idx, f));
      if (val && !slot[f]) {
        slot[f] = val;
        changed = true;
      }
    }
    this.touchSlotLru(s.id, slot.idx);
    return changed;
  },

  async loadSlotImageFromDbOrMem(s, sl, field) {
    if (!s || !field) return '';
    if (!sl) {
      if (s[field]) return s[field];
      if (!this.hasSeriesImg(s, field) || !this.db?.objectStoreNames?.contains('slotBlobs')) return '';
      const found = await this._readBlobKeys([this.seriesBlobKey(s.id, field)]);
      return found.get(this.seriesBlobKey(s.id, field)) || '';
    }
    if (sl[field]) return sl[field];
    if (!this.hasSlotImg(sl, field) || !this.db?.objectStoreNames?.contains('slotBlobs')) return '';
    const found = await this._readBlobKeys([this.slotBlobKey(s.id, sl.idx, field)]);
    return found.get(this.slotBlobKey(s.id, sl.idx, field)) || '';
  },

  async buildFullSeriesForExport(s) {
    if (!s) return null;
    const keysToFetch = [];
    if (s._v2Split && this.db?.objectStoreNames?.contains('slotBlobs')) {
      for (const f of this.SERIES_IMG_FIELDS) {
        if (this.hasSeriesImg(s, f) && !s[f]) keysToFetch.push(this.seriesBlobKey(s.id, f));
      }
      for (const sl of (s.slots || [])) {
        for (const f of this.SLOT_IMG_FIELDS) {
          if (this.hasSlotImg(sl, f) && !sl[f]) keysToFetch.push(this.slotBlobKey(s.id, sl.idx, f));
        }
      }
    }
    const blobMap = keysToFetch.length ? await this._readBlobKeys(keysToFetch) : new Map();
    const out = {};
    for (const [k, v] of Object.entries(s)) {
      if (k === 'slots' || k === '_v2Split' || k === '_imgFlags' || k === '_clearedFields' || k === '_metaUpdatedAt') continue;
      out[k] = v;
    }
    for (const f of this.SERIES_IMG_FIELDS) {
      const val = s[f] || blobMap.get(this.seriesBlobKey(s.id, f)) || '';
      if (val) out[f] = val;
      else if (f === 'backImage') out.backImage = '';
    }
    out.slots = (s.slots || []).map(sl => {
      const ms = {};
      for (const [k, v] of Object.entries(sl)) {
        if (k === '_imgFlags' || k === '_clearedFields') continue;
        ms[k] = v;
      }
      for (const f of this.SLOT_IMG_FIELDS) {
        const val = sl[f] || blobMap.get(this.slotBlobKey(s.id, sl.idx, f)) || '';
        if (val) ms[f] = val;
        else if (f === 'realImg' || f === 'realBackImg' || f === 'sampleImg') ms[f] = '';
        else delete ms[f];
      }
      return ms;
    });
    return out;
  },

  async migratePhotocardV1ToV2() {
    if (this._v2MigrationRunning || !this.db || !this.db.objectStoreNames?.contains('slotBlobs')) return;
    const targets = (this.state.seriesList || []).filter(s => s && !s._v2Split && this._seriesHasInlineImages(s));
    if (!targets.length) return;
    this._v2MigrationRunning = true;
    try {
      for (const s of targets) {
        await this.saveSeries(s);
        // 遷移完成後清空過多高清字串，只保留 _imgFlags 與持久縮圖
        if (s._v2Split) {
          for (const sl of (s.slots || [])) {
            if (this.state.openSlotIdx === sl.idx && this.state.activeSeriesId === s.id) continue;
            for (const f of this.SLOT_IMG_FIELDS) {
              if (sl[f]) {
                sl._imgFlags = sl._imgFlags || {};
                sl._imgFlags[f] = true;
                if (f === 'realImg' || f === 'realBackImg' || f === 'sampleImg') sl[f] = '';
                else delete sl[f];
              }
            }
          }
        }
      }
      if (this.state.mode === 'pc' && document.getElementById('pcDexRoot')) {
        this.renderDex();
      }
    } catch (err) {
      console.warn('[ChekiPocket PhotocardDB v2] background migration warning:', err);
    } finally {
      this._v2MigrationRunning = false;
    }
  },

  reportDbError(err, actionLabel = '小卡資料庫操作') {
    this._lastDbError = err;
    if (typeof window.reportIndexedDBError === 'function') {
      window.reportIndexedDBError(err, actionLabel);
    } else {
      console.error('[ChekiPocket PhotocardDB]', actionLabel, err);
      const msg = err?.name === 'QuotaExceededError'
        ? `⚠️ 裝置儲存空間不足，「${actionLabel}」未能寫入本機資料庫！`
        : `⚠️ 小卡資料庫「${actionLabel}」失敗（${err?.name || 'DBError'}）`;
      if (typeof window.showChekiToast === 'function') window.showChekiToast(msg, 4500);
    }
  },

  initDB() {
    if (this.db) return Promise.resolve(this.db);
    if (this._initDbPromise) return this._initDbPromise;
    this._initDbPromise = new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        this._initDbPromise = null;
        this.reportDbError(new Error('瀏覽器不支援 IndexedDB'), '開啟小卡資料庫');
        return resolve(null);
      }
      try {
        const req = indexedDB.open('ChekiPocket_PhotocardDB', this.PC_DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains('series')) db.createObjectStore('series', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('slotBlobs')) db.createObjectStore('slotBlobs', { keyPath: 'k' });
          if (!db.objectStoreNames.contains('slotThumbs')) db.createObjectStore('slotThumbs', { keyPath: 'k' });
        };
        req.onblocked = () => {
          this.reportDbError(
            Object.assign(new Error('PhotocardDB blocked by another tab'), { name: 'BlockedError' }),
            '開啟小卡資料庫'
          );
        };
        req.onsuccess = (e) => {
          this.db = e.target.result;
          this.db.onversionchange = () => {
            try { this.db.close(); } catch (_) {}
            this.db = null;
          };
          this.db.onclose = () => { this.db = null; };
          this._initDbPromise = null;
          resolve(this.db);
        };
        req.onerror = () => {
          this._initDbPromise = null;
          this.reportDbError(req.error || new Error('無法開啟小卡資料庫'), '開啟小卡資料庫');
          resolve(null);
        };
      } catch (err) {
        this._initDbPromise = null;
        this.reportDbError(err, '開啟小卡資料庫');
        resolve(null);
      }
    });
    return this._initDbPromise;
  },

  async loadSeriesList(_retried = false) {
    if (!this.db) await this.initDB();
    if (!this.db) return false;
    const hasThumbs = Boolean(this.db.objectStoreNames?.contains('slotThumbs'));
    const storeNames = hasThumbs ? ['series', 'slotThumbs'] : ['series'];
    const res = await new Promise((resolve) => {
      let settled = false;
      let loadedSeries = null;
      let loadedThumbs = null;
      const fail = (err, canRetry = false) => {
        if (settled) return;
        settled = true;
        if (canRetry) return resolve('RETRY');
        this.reportDbError(err || new Error('讀取小卡圖鑑失敗'), '讀取小卡圖鑑');
        resolve(false);
      };
      try {
        const tx = this.db.transaction(storeNames, 'readonly');
        const reqS = tx.objectStore('series').getAll();
        reqS.onsuccess = (e) => { loadedSeries = e?.target?.result ?? reqS.result ?? []; };
        reqS.onerror = () => fail(reqS.error);
        if (hasThumbs) {
          const reqT = tx.objectStore('slotThumbs').getAll();
          reqT.onsuccess = (e) => { loadedThumbs = e?.target?.result ?? reqT.result ?? []; };
          reqT.onerror = () => fail(reqT.error);
        }
        tx.oncomplete = () => {
          if (settled) return;
          settled = true;
          this.state.seriesList = (loadedSeries || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
          if (!this.state.seriesList.some(s => s.id === this.state.activeSeriesId)) {
            this.state.activeSeriesId = this.state.seriesList[0]?.id || '';
          }
          if (hasThumbs && Array.isArray(loadedThumbs)) {
            for (const oldUrl of this._persistedThumbUrls.values()) this._revokeThumbUrl(oldUrl);
            this._persistedThumbUrls.clear();
            for (const rec of loadedThumbs) {
              if (rec?.k && rec?.v) this.setPersistedThumbEntry(rec.k, rec.v);
            }
          }
          this._hydratedSlotKeys = [];
          const needMigrate = this.state.seriesList.some(s => s && !s._v2Split && this._seriesHasInlineImages(s));
          if (needMigrate && typeof setTimeout === 'function' && this.db?.objectStoreNames?.contains('slotBlobs')) {
            setTimeout(() => this.migratePhotocardV1ToV2(), 350);
          }
          resolve(true);
        };
        tx.onerror = () => fail(tx.error);
        tx.onabort = () => fail(tx.error || new Error('讀取小卡圖鑑已中止'));
      } catch (err) {
        if (err?.name === 'InvalidStateError' && !_retried) {
          this.db = null;
          return fail(err, true);
        }
        fail(err);
      }
    });
    if (res === 'RETRY') return this.loadSeriesList(true);
    return res;
  },

  async saveSeries(seriesObj, opts = {}, _retried = false) {
    if (!this.db) await this.initDB();
    if (!this.db) {
      const err = this._lastDbError || new Error('小卡本機資料庫未就緒');
      this.reportDbError(err, '儲存小卡圖鑑');
      if (opts && opts.strict) throw err;
      return false;
    }

    const supportsV2 = Boolean(this.db.objectStoreNames?.contains('slotBlobs') && this.db.objectStoreNames?.contains('slotThumbs'));
    if (!supportsV2) {
      const resLegacy = await new Promise((resolve, reject) => {
        let settled = false;
        const fail = (err, canRetry = false) => {
          if (settled) return;
          settled = true;
          if (canRetry) return resolve('RETRY');
          const finalErr = err || new Error('儲存小卡圖鑑失敗');
          this.reportDbError(finalErr, '儲存小卡圖鑑');
          if (opts && opts.strict) reject(finalErr);
          else resolve(false);
        };
        try {
          const tx = this.db.transaction('series', 'readwrite');
          const req = tx.objectStore('series').put(seriesObj);
          tx.oncomplete = () => {
            if (settled) return;
            settled = true;
            const idx = this.state.seriesList.findIndex(s => s.id === seriesObj.id);
            if (idx >= 0) this.state.seriesList[idx] = seriesObj;
            else this.state.seriesList.unshift(seriesObj);
            this._lastDbError = null;
            resolve(true);
          };
          req.onerror = () => fail(req.error);
          tx.onerror = () => fail(tx.error);
          tx.onabort = () => fail(tx.error || new Error('小卡資料庫交易已中止（可能儲存空間不足）'));
        } catch (err) {
          if (err?.name === 'InvalidStateError' && !_retried) {
            this.db = null;
            return fail(err, true);
          }
          fail(err);
        }
      });
      if (resLegacy === 'RETRY') return this.saveSeries(seriesObj, opts, true);
      return resLegacy;
    }

    const metaOnly = Boolean(opts?.metaOnly);
    const { metaSeries, blobPuts, blobDeletes, thumbTargets, thumbDeletes } = this._buildStrippedSeriesForV2(seriesObj, opts);

    // 必須在開啟 IndexedDB transaction 之前完成所有非同步縮圖產生
    const thumbPuts = [];
    if (!metaOnly && thumbTargets.length > 0) {
      for (const t of thumbTargets) {
        const rec = await this.makePersistedThumbRecord(seriesObj.id, t.slotIdx, t.dataUrl);
        if (rec) thumbPuts.push(rec);
      }
    }

    const storeNames = metaOnly ? ['series'] : ['series', 'slotBlobs', 'slotThumbs'];
    const res = await new Promise((resolve, reject) => {
      let settled = false;
      const fail = (err, canRetry = false) => {
        if (settled) return;
        settled = true;
        if (canRetry) return resolve('RETRY');
        const finalErr = err || new Error('儲存小卡圖鑑失敗');
        this.reportDbError(finalErr, '儲存小卡圖鑑');
        if (opts && opts.strict) reject(finalErr);
        else resolve(false);
      };
      try {
        const tx = this.db.transaction(storeNames, 'readwrite');
        const req = tx.objectStore('series').put(metaSeries);
        req.onerror = () => fail(req.error);
        if (!metaOnly) {
          const blobStore = tx.objectStore('slotBlobs');
          for (const bp of blobPuts) blobStore.put(bp);
          for (const bd of blobDeletes) blobStore.delete(bd);
          const thumbStore = tx.objectStore('slotThumbs');
          for (const tp of thumbPuts) thumbStore.put(tp);
          for (const td of thumbDeletes) thumbStore.delete(td);
        }
        tx.oncomplete = () => {
          if (settled) return;
          settled = true;
          seriesObj._v2Split = true;
          seriesObj._imgFlags = { ...(metaSeries._imgFlags || {}) };
          if (!metaOnly) delete seriesObj._clearedFields;
          (seriesObj.slots || []).forEach((sl, i) => {
            if (metaSeries.slots[i]) {
              sl._imgFlags = { ...(metaSeries.slots[i]._imgFlags || {}) };
            }
            if (!metaOnly) delete sl._clearedFields;
          });
          if (!metaOnly) {
            for (const tp of thumbPuts) this.setPersistedThumbEntry(tp.k, tp.v);
            for (const td of thumbDeletes) this.setPersistedThumbEntry(td, null);
          }
          if (Array.isArray(opts?.removedSlotIdxs)) {
            const sid = String(seriesObj.id);
            for (const rIdx of opts.removedSlotIdxs) {
              const rk = this.slotThumbKey(sid, rIdx);
              this._hydratedSlotKeys = this._hydratedSlotKeys.filter(x => x !== rk);
            }
          }
          const idx = this.state.seriesList.findIndex(s => s.id === seriesObj.id);
          if (idx >= 0) this.state.seriesList[idx] = seriesObj;
          else this.state.seriesList.unshift(seriesObj);
          this._lastDbError = null;
          resolve(true);
        };
        tx.onerror = () => fail(tx.error);
        tx.onabort = () => fail(tx.error || new Error('小卡資料庫交易已中止（可能儲存空間不足）'));
      } catch (err) {
        if (err?.name === 'InvalidStateError' && !_retried) {
          this.db = null;
          return fail(err, true);
        }
        fail(err);
      }
    });
    if (res === 'RETRY') return this.saveSeries(seriesObj, opts, true);
    return res;
  },

  async deleteSeriesById(seriesId, opts = {}, _retried = false) {
    if (!this.db) await this.initDB();
    if (!this.db) {
      const err = this._lastDbError || new Error('小卡本機資料庫未就緒');
      this.reportDbError(err, '刪除小卡系列');
      if (opts && opts.strict) throw err;
      return false;
    }
    const supportsV2 = Boolean(this.db.objectStoreNames?.contains('slotBlobs') && this.db.objectStoreNames?.contains('slotThumbs'));
    const storeNames = supportsV2 ? ['series', 'slotBlobs', 'slotThumbs'] : ['series'];
    const targetId = String(seriesId);
    const res = await new Promise((resolve, reject) => {
      let settled = false;
      const fail = (err, canRetry = false) => {
        if (settled) return;
        settled = true;
        if (canRetry) return resolve('RETRY');
        const finalErr = err || new Error('刪除小卡系列失敗');
        this.reportDbError(finalErr, '刪除小卡系列');
        if (opts && opts.strict) reject(finalErr);
        else resolve(false);
      };
      try {
        const tx = this.db.transaction(storeNames, 'readwrite');
        const req = tx.objectStore('series').delete(seriesId);
        req.onerror = () => fail(req.error);
        if (supportsV2 && typeof IDBKeyRange !== 'undefined' && typeof IDBKeyRange.bound === 'function') {
          const range = IDBKeyRange.bound(`${targetId}|`, `${targetId}|\uffff`);
          tx.objectStore('slotBlobs').delete(range);
          tx.objectStore('slotThumbs').delete(range);
        }
        tx.oncomplete = () => {
          if (settled) return;
          settled = true;
          this.evictSeriesThumbCache(targetId);
          this.revokeSeriesPersistedThumbs(targetId);
          this.state.seriesList = this.state.seriesList.filter(x => String(x.id) !== targetId);
          if (!this.state.seriesList.some(x => x.id === this.state.activeSeriesId)) {
            this.state.activeSeriesId = this.state.seriesList[0]?.id || '';
            try { localStorage.setItem('pc_active_series_id', this.state.activeSeriesId); } catch (_) {}
          }
          resolve(true);
        };
        tx.onerror = () => fail(tx.error);
        tx.onabort = () => fail(tx.error || new Error('刪除小卡系列交易已中止'));
      } catch (err) {
        if (err?.name === 'InvalidStateError' && !_retried) {
          this.db = null;
          return fail(err, true);
        }
        fail(err);
      }
    });
    if (res === 'RETRY') return this.deleteSeriesById(seriesId, opts, true);
    return res;
  },

  async deleteActiveSeries() {
    const s = this.getActiveSeries();
    if (!s || !confirm(`確定要刪除「${s.title}」整套小卡圖鑑嗎？`)) return;
    const ok = await this.deleteSeriesById(s.id);
    if (ok) {
      this.closeSlotModal?.();
      this.renderDex();
    }
  },

  getActiveSeries() {
    return this.state.seriesList.find(s => s.id === this.state.activeSeriesId) || null;
  },

  // --------------------------------------------------------------------------
  // 統一樣式與基礎視窗掛載（只執行一次）
  // --------------------------------------------------------------------------
  mountCoreUI() {
    if (document.getElementById('pcDexCleanStyle')) return;

    const st = document.createElement('style');
    st.id = 'pcDexCleanStyle';
    st.textContent = `
      body { overflow-x: clip; }
      #pcDexRoot {
        width: 100%; max-width: min(100vw, 28rem);
        box-sizing: border-box; overflow-x: clip;
        padding-left: 10px; padding-right: 10px;
      }
      #pcDexRoot > *, #pcDexRoot .neo-box { width: 100%; max-width: 100%; box-sizing: border-box; }
      #pcDexRoot select.pc-series-select { width: 0; flex: 1 1 0%; min-width: 0; max-width: 100%; text-overflow: ellipsis; }

      @keyframes pcUnlockFlash {
        0% { transform: scale(0.88); filter: brightness(2.5) saturate(1.8); }
        60% { transform: scale(1.04); filter: brightness(1.25); }
        100% { transform: scale(1); filter: brightness(1); }
      }
      .pc-unlock-anim { animation: pcUnlockFlash 0.55s cubic-bezier(0.22, 1, 0.36, 1); }
      .pc-holo-border { background: linear-gradient(135deg, #38bdf8, #f472b6, #facc15, #4ade80); padding: 2.5px; }
      .pc-sign-border { background: linear-gradient(135deg, #fde047, #f59e0b, #fef08a, #d97706); padding: 2.5px; }

      .pc-3d-wrap { perspective: 950px; touch-action: none; user-select: none; }
      .pc-3d-card { transform-style: preserve-3d; transition: transform 0.32s cubic-bezier(0.22,1,0.36,1); will-change: transform; }
      .pc-3d-card.is-tilting { transition: none; }
      .pc-3d-face { backface-visibility: hidden; -webkit-backface-visibility: hidden; }
      .pc-3d-front { transform: rotateY(0deg) translateZ(1px); }
      .pc-3d-back  { transform: rotateY(180deg) translateZ(1px); }
      .pc-holo-glare {
        position: absolute; inset: 0; pointer-events: none; border-radius: inherit;
        background: radial-gradient(circle at var(--px, 50%) var(--py, 50%), rgba(255,255,255,0.42) 0%, rgba(255,255,255,0) 62%);
        mix-blend-mode: overlay; opacity: 0.45;
      }
      .pc-holo-foil {
        position: absolute; inset: 0; pointer-events: none; border-radius: inherit;
        background: linear-gradient(115deg, transparent 15%, rgba(56,189,248,0.42) 32%, rgba(244,114,182,0.45) 50%, rgba(250,204,21,0.42) 68%, transparent 85%);
        background-size: 220% 220%; background-position: var(--px, 50%) var(--py, 50%);
        mix-blend-mode: color-dodge; opacity: 0.55;
      }
      .pc-sign-foil {
        position: absolute; inset: 0; pointer-events: none; border-radius: inherit;
        background: linear-gradient(125deg, transparent 18%, rgba(253,224,71,0.52) 45%, rgba(255,255,255,0.65) 52%, rgba(245,158,11,0.48) 62%, transparent 82%);
        background-size: 230% 230%; background-position: var(--px, 50%) var(--py, 50%);
        mix-blend-mode: color-dodge; opacity: 0.65;
      }

      body[data-dark="true"] #pcDexRoot .neo-box,
      body[data-dark="true"] #pcDexRoot .pc-dex-header-card,
      body[data-dark="true"] #pcDexRoot .pc-group-card,
      body[data-dark="true"] #pcDexRoot .pc-empty-card {
        background-image: none !important;
        background-color: #1E293B !important;
        border-color: #475569 !important;
        color: #F8FAFC !important;
        box-shadow: 3px 3px 0px #020617 !important;
      }
      body[data-dark="true"] #pcDexRoot .pc-group-card.pc-group-complete {
        background-image: linear-gradient(90deg, rgba(245, 158, 11, 0.16), #1E293B, rgba(236, 72, 153, 0.14)) !important;
        border-color: #F59E0B !important;
      }
      body[data-dark="true"] #pcDexRoot .pc-series-select {
        background-color: #0F172A !important;
        border-color: #475569 !important;
        color: #F8FAFC !important;
      }
      body[data-dark="true"] #pcDexRoot .pc-empty-card h2,
      body[data-dark="true"] #pcDexRoot .pc-progress-meta,
      body[data-dark="true"] #pcDexRoot .pc-member-title-btn {
        color: #F8FAFC !important;
      }
      body[data-dark="true"] #pcDexRoot .pc-empty-card p,
      body[data-dark="true"] #pcDexRoot .pc-group-card .text-zinc-400,
      body[data-dark="true"] #pcDexRoot .pc-group-card .text-zinc-500 {
        color: #94A3B8 !important;
      }
      body[data-dark="true"] #pcDexRoot .pc-progress-meta .text-amber-600 {
        color: #FBBF24 !important;
      }
      body[data-dark="true"] #pcDexRoot .pc-progress-track {
        background-color: #0F172A !important;
        border-color: #475569 !important;
      }
      body[data-dark="true"] #pcDexRoot .pc-filter-pill:not(.pc-filter-pill-active),
      body[data-dark="true"] #pcDexRoot .pc-dark-surface-btn {
        background-color: #0F172A !important;
        border-color: #475569 !important;
        color: #E2E8F0 !important;
      }
      body[data-dark="true"] #pcDexRoot button.bg-sky-200,
      body[data-dark="true"] #pcDexRoot button.bg-amber-200,
      body[data-dark="true"] #pcDexRoot button.bg-emerald-200,
      body[data-dark="true"] #pcDexRoot button.bg-indigo-200,
      body[data-dark="true"] #pcDexRoot button.bg-pink-200,
      body[data-dark="true"] #pcDexRoot button.bg-amber-100,
      body[data-dark="true"] #pcDexRoot span.bg-amber-300 {
        border-color: #475569 !important;
        color: #18181B !important;
      }
      body[data-dark="true"] #pcDexRoot button.bg-rose-100 {
        border-color: #475569 !important;
        color: #BE123C !important;
      }

      /* 快速點數模式、收折工具列與跨系列搜尋樣式 */
      #pcDexRoot .pc-quick-count-btn-active {
        background-color: #FBBF24 !important;
        color: #18181B !important;
        box-shadow: 0 0 0 2px #F59E0B, 2px 2px 0px #18181B;
      }
      #pcQuickCountBanner {
        background-color: #FEF3C7;
        border-color: #18181B;
        color: #78350F;
      }
      #pcDexRoot .pc-qc-slot-card {
        box-shadow: 0 0 0 2px rgba(245, 158, 11, 0.85), 0 2px 4px rgba(0, 0, 0, 0.12);
      }
      #pcDexRoot .pc-qc-pill {
        position: absolute;
        z-index: 5;
        width: 24px;
        height: 24px;
        border-radius: 9999px;
        border: 1.5px solid #18181B;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 11px;
        font-weight: 900;
        line-height: 1;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
        cursor: pointer;
        padding: 0;
      }
      #pcDexRoot .pc-qc-pill:active { transform: scale(0.9); }
      #pcDexRoot .pc-qc-inspect-pill {
        top: 4px;
        right: 4px;
        background-color: rgba(255, 255, 255, 0.94);
        color: #18181B;
      }
      #pcDexRoot .pc-qc-minus-pill {
        bottom: 4px;
        right: 4px;
        background-color: #FB7185;
        color: #FFFFFF;
      }
      #pcDexRoot .pc-cross-search-input {
        padding: 7px 32px 7px 10px;
        outline: none;
        box-sizing: border-box;
      }
      #pcDexRoot .pc-cross-search-input:focus {
        border-color: #4F46E5;
        box-shadow: 0 0 0 2px rgba(99, 102, 241, 0.25);
      }
      #pcDexRoot .pc-cross-search-input::-webkit-search-cancel-button,
      #pcDexRoot .pc-cross-search-input::-webkit-search-decoration {
        -webkit-appearance: none;
        appearance: none;
        display: none;
      }
      #pcDexRoot .pc-cross-search-clear {
        position: absolute;
        right: 6px;
        top: 50%;
        transform: translateY(-50%);
        width: 22px;
        height: 22px;
        border-radius: 9999px;
        background-color: #E4E4E7;
        color: #3F3F46;
        border: none;
        font-size: 11px;
        font-weight: 900;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
      }
      #pcDexRoot .pc-cross-search-clear.hidden { display: none; }
      #pcCrossSearchResults {
        border: 2px solid #18181B;
        border-radius: 12px;
        background-color: #FFFFFF;
        overflow: hidden;
      }
      #pcCrossSearchResults.hidden { display: none; }
      #pcCrossSearchResults .pc-search-summary {
        background-color: #EEF2FF;
        border-bottom: 1px solid #C7D2FE;
        color: #312E81;
      }
      #pcCrossSearchResults .pc-search-list {
        max-height: 210px;
        overflow-y: auto;
      }
      #pcCrossSearchResults .pc-search-result-row {
        width: 100%;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 6px 8px;
        border: 0;
        border-bottom: 1px solid #E4E4E7;
        background-color: #FFFFFF;
        text-align: left;
        cursor: pointer;
      }
      #pcCrossSearchResults .pc-search-result-row:last-child { border-bottom: 0; }
      #pcCrossSearchResults .pc-search-result-row:hover { background-color: #EEF2FF; }
      #pcCrossSearchResults .pc-search-thumb {
        width: 28px;
        height: 38px;
        border-radius: 5px;
        overflow: hidden;
        flex-shrink: 0;
        background-color: #18181B;
        display: flex;
        align-items: center;
        justify-content: center;
        border: 1px solid #D4D4D8;
      }
      #pcDexToolsDetails > summary { cursor: pointer; user-select: none; }
      #pcDexToolsDetails[open] .pc-dex-tools-body {
        margin-top: 8px;
        padding-top: 8px;
        border-top: 1px dashed #CBD5E1;
      }

      .pc-side-dot { width: 6px; height: 6px; border-radius: 9999px; display: inline-block; flex-shrink: 0; }
      details.pc-slot-more-details > summary { list-style: none; }
      details.pc-slot-more-details > summary::-webkit-details-marker { display: none; }
      details.pc-slot-more-details .pc-more-chevron { display: inline-block; transition: transform 0.2s ease; }
      details.pc-slot-more-details[open] .pc-more-chevron { transform: rotate(180deg); }
      #pcSlotModalBody button:disabled { cursor: not-allowed; }

      body[data-dark="true"] #pcSlotModalBody {
        background-color: #1E293B !important;
        border-color: #475569 !important;
        color: #F8FAFC !important;
        box-shadow: 3px 3px 0px #020617 !important;
      }
      body[data-dark="true"] #pcSlotModalBody .border-cheki-dark { border-color: #475569 !important; }
      body[data-dark="true"] #pcSlotModalBody .pc-slot-panel,
      body[data-dark="true"] #pcSlotModalBody .pc-side-switch,
      body[data-dark="true"] #pcSlotModalBody #pcSlotExportPanel,
      body[data-dark="true"] #pcSlotModalBody details.pc-slot-more-details {
        background-color: #0F172A !important;
        border-color: #475569 !important;
        color: #F8FAFC !important;
      }
      body[data-dark="true"] #pcSlotModalBody .pc-slot-panel input,
      body[data-dark="true"] #pcSlotModalBody .pc-slot-panel textarea {
        background-color: #1E293B !important;
        border-color: #475569 !important;
        color: #F8FAFC !important;
      }
      body[data-dark="true"] #pcSlotModalBody .pc-slot-panel .text-zinc-900,
      body[data-dark="true"] #pcSlotModalBody .pc-slot-panel .text-zinc-700,
      body[data-dark="true"] #pcSlotModalBody details.pc-slot-more-details > summary { color: #E2E8F0 !important; }
      body[data-dark="true"] #pcSlotModalBody .text-zinc-600,
      body[data-dark="true"] #pcSlotModalBody .text-zinc-500,
      body[data-dark="true"] #pcSlotModalBody .text-zinc-400 { color: #94A3B8 !important; }
      body[data-dark="true"] #pcSlotModalBody .pc-side-switch button:not(.bg-indigo-600) { color: #CBD5E1 !important; }
      body[data-dark="true"] #pcSlotModalBody button.bg-zinc-50,
      body[data-dark="true"] #pcSlotModalBody button.bg-zinc-100,
      body[data-dark="true"] #pcSlotModalBody button.bg-white {
        background-color: #1E293B !important;
        border-color: #475569 !important;
        color: #E2E8F0 !important;
      }
      body[data-dark="true"] #pcSlotModalBody button.bg-rose-50 {
        background-color: rgba(190, 18, 60, 0.22) !important;
        border-color: #FB7185 !important;
        color: #FECDD3 !important;
      }
      body[data-dark="true"] #pcSlotModalBody button.bg-amber-50 {
        background-color: rgba(217, 119, 6, 0.22) !important;
        border-color: #FBBF24 !important;
        color: #FDE68A !important;
      }
      body[data-dark="true"] #pcSlotModalBody button.bg-pink-50 {
        background-color: rgba(236, 72, 153, 0.2) !important;
        border-color: #F472B6 !important;
        color: #FBCFE8 !important;
      }
      body[data-dark="true"] #pcSlotModalBody button.bg-indigo-100 {
        background-color: rgba(99, 102, 241, 0.25) !important;
        border-color: #818CF8 !important;
        color: #E0E7FF !important;
      }
      body[data-dark="true"] #pcSlotModalBody button:disabled {
        background-color: #1E293B !important;
        border-color: #334155 !important;
        color: #64748B !important;
      }
      body[data-dark="true"] #pcSlotModalBody .border-zinc-200 { border-color: #334155 !important; }
      body[data-dark="true"] #pcSlotModalBody button.bg-amber-200,
      body[data-dark="true"] #pcSlotModalBody button.bg-sky-100,
      body[data-dark="true"] #pcSlotModalBody button.bg-sky-300,
      body[data-dark="true"] #pcSlotModalBody button.bg-pink-100 { color: #18181B !important; }

      details.pc-ai-collapse > summary { list-style: none; }
      details.pc-ai-collapse > summary::-webkit-details-marker { display: none; }
      details.pc-ai-collapse .pc-more-chevron { display: inline-block; transition: transform 0.2s ease; }
      details.pc-ai-collapse[open] .pc-more-chevron { transform: rotate(180deg); }

      body[data-dark="true"] #pcAiRemasterModal .pc-ai-modal-card {
        background-color: #1E293B !important;
        border-color: #475569 !important;
        color: #F8FAFC !important;
        box-shadow: 3px 3px 0px #020617 !important;
      }
      body[data-dark="true"] #pcAiRemasterModal .border-cheki-dark { border-color: #475569 !important; }
      body[data-dark="true"] #pcAiRemasterModal .pc-ai-card-box,
      body[data-dark="true"] #pcAiRemasterModal #pcAiApiAdvancedDetails {
        background-color: #0F172A !important;
        border-color: #475569 !important;
        color: #F8FAFC !important;
      }
      body[data-dark="true"] #pcAiRemasterModal select,
      body[data-dark="true"] #pcAiRemasterModal input[type="password"] {
        background-color: #1E293B !important;
        border-color: #475569 !important;
        color: #F8FAFC !important;
      }
      body[data-dark="true"] #pcAiRemasterModal .text-zinc-700,
      body[data-dark="true"] #pcAiRemasterModal .text-zinc-600,
      body[data-dark="true"] #pcAiRemasterModal #pcAiWorkflowSummary,
      body[data-dark="true"] #pcAiRemasterModal #pcAiApiAdvancedDetails > summary { color: #E2E8F0 !important; }
      body[data-dark="true"] #pcAiRemasterModal .text-zinc-500,
      body[data-dark="true"] #pcAiRemasterModal #pcAiStep2Hint { color: #94A3B8 !important; }
      body[data-dark="true"] #pcAiRemasterModal button.bg-zinc-100 {
        background-color: #1E293B !important;
        border-color: #475569 !important;
        color: #E2E8F0 !important;
      }
      body[data-dark="true"] #pcAiRemasterModal button.text-indigo-600 { color: #93C5FD !important; }
      body[data-dark="true"] #pcAiRemasterModal button.bg-emerald-400,
      body[data-dark="true"] #pcAiRemasterModal button.bg-sky-200,
      body[data-dark="true"] #pcAiRemasterModal button.bg-amber-300,
      body[data-dark="true"] #pcAiRemasterModal button.bg-pink-100 { color: #18181B !important; }

      /* 主圖鑑新工具列、跨系列搜尋與快速點數橫幅深色模式 */
      body[data-dark="true"] #pcDexRoot #pcDexToolsDetails {
        background-color: #0F172A !important;
        border-color: #475569 !important;
        color: #E2E8F0 !important;
      }
      body[data-dark="true"] #pcDexRoot #pcDexToolsDetails > summary { color: #E2E8F0 !important; }
      body[data-dark="true"] #pcDexRoot #pcDexToolsDetails[open] .pc-dex-tools-body { border-top-color: #334155 !important; }
      body[data-dark="true"] #pcDexRoot #pcCrossSearchInput {
        background-color: #0F172A !important;
        border-color: #475569 !important;
        color: #F8FAFC !important;
      }
      body[data-dark="true"] #pcDexRoot #pcCrossSearchInput::placeholder { color: #64748B !important; }
      body[data-dark="true"] #pcDexRoot #pcCrossSearchClearBtn {
        background-color: #334155 !important;
        color: #E2E8F0 !important;
      }
      body[data-dark="true"] #pcDexRoot #pcCrossSearchResults {
        background-color: #0F172A !important;
        border-color: #475569 !important;
        color: #F8FAFC !important;
      }
      body[data-dark="true"] #pcDexRoot #pcCrossSearchResults .pc-search-summary {
        background-color: rgba(79, 70, 229, 0.22) !important;
        border-bottom-color: #475569 !important;
        color: #C7D2FE !important;
      }
      body[data-dark="true"] #pcDexRoot #pcCrossSearchResults .pc-search-result-row {
        background-color: #0F172A !important;
        border-bottom-color: #334155 !important;
        color: #F8FAFC !important;
      }
      body[data-dark="true"] #pcDexRoot #pcCrossSearchResults .pc-search-result-row:hover {
        background-color: #1E293B !important;
      }
      body[data-dark="true"] #pcDexRoot #pcCrossSearchResults .pc-search-thumb {
        border-color: #475569 !important;
        background-color: #1E293B !important;
      }
      body[data-dark="true"] #pcDexRoot #pcCrossSearchResults .text-zinc-900 { color: #F8FAFC !important; }
      body[data-dark="true"] #pcDexRoot #pcCrossSearchResults .text-zinc-500 { color: #94A3B8 !important; }
      body[data-dark="true"] #pcDexRoot #pcCrossSearchResults .border-zinc-200 { border-color: #334155 !important; }
      body[data-dark="true"] #pcDexRoot #pcCrossSearchResults span.bg-zinc-200 {
        background-color: #334155 !important;
        color: #CBD5E1 !important;
      }
      body[data-dark="true"] #pcDexRoot #pcCrossSearchResults span.bg-emerald-200 {
        color: #064E3B !important;
      }
      body[data-dark="true"] #pcDexRoot #pcQuickCountBanner {
        background-color: #3B2808 !important;
        border-color: #F59E0B !important;
        color: #FDE68A !important;
      }
      body[data-dark="true"] #pcDexRoot .pc-quick-count-btn-active {
        background-color: #FBBF24 !important;
        border-color: #F59E0B !important;
        color: #18181B !important;
      }

      /* 其餘全部小卡圖鑑視窗統一深色模式（Slate 配色對齊 #pcSlotModalBody / #pcAiRemasterModal） */
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) > div {
        background-color: #1E293B !important;
        border-color: #475569 !important;
        color: #F8FAFC !important;
        box-shadow: 3px 3px 0px #020617 !important;
      }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) .border-cheki-dark {
        border-color: #475569 !important;
      }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) :is(.border-zinc-100, .border-zinc-200, .border-zinc-300, .border-sky-200) {
        border-color: #334155 !important;
      }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) :is(div.bg-white, div.bg-sky-50, div[class*="bg-sky-50/"], div[class*="bg-amber-50/"], details.pc-ai-collapse, #pcSliceAdvancedDetails, #pcScanModeDetails, #pcScanAdvancedSliders, #pcBackupAdvancedDetails) {
        background-color: #0F172A !important;
        border-color: #475569 !important;
        color: #F8FAFC !important;
      }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) details.pc-ai-collapse div.bg-white {
        background-color: #1E293B !important;
        border-color: #475569 !important;
      }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) :is(input[type="text"], input[type="number"], textarea, select) {
        background-color: #0F172A !important;
        border-color: #475569 !important;
        color: #F8FAFC !important;
      }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) :is(input[type="text"], input[type="number"], textarea)::placeholder {
        color: #64748B !important;
      }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) :is(.text-zinc-900, .text-zinc-800, .text-zinc-700, details.pc-ai-collapse > summary) {
        color: #E2E8F0 !important;
      }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) :is(.text-zinc-600, .text-zinc-500, .text-zinc-400) {
        color: #94A3B8 !important;
      }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) :is(.text-indigo-700, .text-indigo-600) { color: #A5B4FC !important; }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) .text-blue-700 { color: #93C5FD !important; }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) :is(.text-amber-700, .text-amber-600) { color: #FCD34D !important; }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) .text-teal-600 { color: #5EEAD4 !important; }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) .text-sky-600 { color: #7DD3FC !important; }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) .text-pink-600 { color: #F9A8D4 !important; }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) .text-emerald-600 { color: #6EE7B7 !important; }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) :is(button.bg-zinc-50, button.bg-zinc-100, button.bg-white) {
        background-color: #0F172A !important;
        border-color: #475569 !important;
        color: #E2E8F0 !important;
      }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) :is(button.bg-zinc-50, button.bg-zinc-100, button.bg-white):hover {
        background-color: #334155 !important;
      }
      body[data-dark="true"] #pcBackupModal button.bg-sky-50 {
        background-color: #0F172A !important;
        border-color: #60A5FA !important;
        color: #BFDBFE !important;
      }
      body[data-dark="true"] #pcBackupModal #pcBackupAdvBadge {
        background-color: rgba(16, 185, 129, 0.22) !important;
        border-color: #34D399 !important;
        color: #A7F3D0 !important;
      }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) :is(button.bg-sky-100, button.bg-sky-200, button.bg-sky-300, button.bg-sky-400, button.bg-amber-100, button.bg-amber-200, button.bg-amber-300, button.bg-emerald-100, button.bg-emerald-200, button.bg-emerald-300, button.bg-emerald-400, button.bg-pink-100, button.bg-pink-200, button.bg-rose-100) {
        color: #18181B !important;
      }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) button.bg-rose-100.text-rose-800 {
        color: #881337 !important;
      }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) button.bg-emerald-100.text-emerald-950 {
        color: #064E3B !important;
      }
      body[data-dark="true"] :is(#pcCreateModal, #pcEditSeriesModal, #pcRenameGroupModal, #pcSlicerModal, #pcScanModal, #pcDownloadCenterModal, #pcTradeModal, #pcBackupModal) button.bg-indigo-600 {
        color: #FFFFFF !important;
      }

      @media (max-width: 480px) {
        header button#topPcModeSwitchBtn { height: 32px !important; padding: 0 8px !important; font-size: 11px !important; border-radius: 12px !important; }
        header button#topSearchBtn, header button#topMoreToolsBtn { width: 32px !important; height: 32px !important; border-radius: 12px !important; font-size: 14px !important; }
        header .shrink-0.gap-1\\.5 { gap: 4px !important; }
      }
    `;
    document.head.appendChild(st);

    const mainEl = document.querySelector('main');
    if (mainEl && !document.getElementById('pcDexRoot')) {
      const root = document.createElement('div');
      root.id = 'pcDexRoot';
      root.className = 'hidden mx-auto pt-2.5 pb-28 space-y-3';
      mainEl.parentElement.insertBefore(root, mainEl);
    }

    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <!-- 建立新系列視窗 -->
      <div id="pcCreateModal" class="hidden fixed inset-0 z-[130] bg-black/80 flex items-center justify-center p-3">
        <div class="bg-[#FFF9FB] w-full max-w-md rounded-3xl neo-box p-4 space-y-3 text-zinc-900 max-h-[90vh] overflow-y-auto">
          <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
            <h3 class="font-black text-base">🃏 建立新小卡圖鑑系列</h3>
            <button type="button" onclick="PCApp.closeCreateModal()" class="w-8 h-8 rounded-full bg-pink-100 neo-btn font-black text-sm">✕</button>
          </div>
          <div class="space-y-2.5 text-xs">
            <div>
              <label class="font-black block mb-1">✨ 系列名稱</label>
              <input id="pcNewTitle" type="text" placeholder="例：2026 Live Tour 小卡系列" class="w-full px-3 py-2 rounded-xl border-2 border-cheki-dark font-bold bg-white">
            </div>
            <div class="grid grid-cols-3 gap-2">
              <div>
                <label class="font-black block mb-1">👥 成員組數</label>
                <input id="pcNewGroups" type="number" min="1" max="60" value="9" class="w-full px-2.5 py-2 rounded-xl border-2 border-cheki-dark font-black bg-white">
              </div>
              <div>
                <label class="font-black block mb-1">🎴 每排款數</label>
                <input id="pcNewCols" type="number" min="1" max="6" value="3" class="w-full px-2.5 py-2 rounded-xl border-2 border-cheki-dark font-black bg-white">
              </div>
              <div>
                <label class="font-black block mb-1">📏 卡片比例</label>
                <select id="pcNewRatio" class="w-full px-2 py-2 rounded-xl border-2 border-cheki-dark font-black bg-white">
                  <option value="63x88">日系 63×88</option>
                  <option value="55x85">韓系 55×85</option>
                  <option value="89x127">生寫 89×127</option>
                </select>
              </div>
            </div>
            <div>
              <label class="font-black block mb-1">👑 成員名單（選填，用逗號或換行分隔）</label>
              <textarea id="pcNewMembers" rows="3" placeholder="例：成員A, 成員B, 成員C...（留空可之後改）" class="w-full px-3 py-2 rounded-xl border-2 border-cheki-dark font-bold bg-white"></textarea>
            </div>
          </div>
          <button type="button" onclick="PCApp.confirmCreateSeries()" class="w-full py-3 rounded-2xl bg-cheki-accent text-white neo-btn font-black text-xs active:scale-95">🚀 建立圖鑑格</button>
        </div>
      </div>

      <!-- 編輯系列設定視窗 -->
      <div id="pcEditSeriesModal" class="hidden fixed inset-0 z-[139] bg-black/85 flex items-center justify-center p-3 overflow-y-auto">
        <div class="bg-[#FFF9FB] w-full max-w-md rounded-3xl neo-box p-4 space-y-3 text-zinc-900 max-h-[92vh] overflow-y-auto">
          <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
            <div>
              <h3 class="font-black text-base leading-tight">✏️ 編輯小卡系列設定</h3>
              <p class="text-[10px] font-bold text-zinc-500">修改標題、卡片尺寸比例、成員名單或增減卡格</p>
            </div>
            <button type="button" onclick="PCApp.closeEditSeriesModal()" class="w-8 h-8 rounded-full bg-pink-100 neo-btn font-black text-sm shrink-0">✕</button>
          </div>
          <div class="space-y-2.5 text-xs">
            <div>
              <label class="font-black block mb-1">✨ 系列名稱</label>
              <input id="pcEditSeriesTitle" type="text" class="w-full px-3 py-2 rounded-xl border-2 border-cheki-dark font-bold bg-white">
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="font-black block mb-1">📏 小卡比例</label>
                <select id="pcEditSeriesRatio" class="w-full px-2.5 py-2 rounded-xl border-2 border-cheki-dark font-black bg-white">
                  <option value="63x88">🃏 日系 63×88</option>
                  <option value="55x85">💳 韓系 55×85</option>
                  <option value="89x127">🖼️ 生寫 89×127</option>
                </select>
              </div>
              <div>
                <label class="font-black block mb-1">🎴 每排款式數</label>
                <input id="pcEditSeriesCols" type="number" min="1" max="6" oninput="PCApp.renderEditSeriesVariantInputs(this.value, { preserveDrafts: true })" onchange="PCApp.renderEditSeriesVariantInputs(this.value, { preserveDrafts: true })" class="w-full px-3 py-2 rounded-xl border-2 border-cheki-dark font-black bg-white">
              </div>
            </div>
            <div>
              <label class="font-black block mb-1">👑 各橫排成員名單（每行一位）</label>
              <textarea id="pcEditSeriesMembers" rows="5" class="w-full px-3 py-2 rounded-xl border-2 border-cheki-dark font-bold bg-white leading-relaxed"></textarea>
            </div>
            <div id="pcEditSeriesVariantsWrap" class="space-y-1">
              <label class="font-black block text-[11px]">${this.esc(this.tr('pc.editColVariants', '🏷️ 各直排款式名稱（改動即套用整欄）'))}</label>
              <div id="pcEditSeriesVariantsGrid" class="grid grid-cols-3 gap-1.5"></div>
            </div>
            <div class="rounded-2xl border-2 border-cheki-dark bg-sky-50/70 p-2.5 space-y-2">
              <span class="font-black text-[11px] block">🧩 增減卡格（目前共 <strong id="pcEditSeriesSlotCount" class="text-indigo-700">0</strong> 格）</span>
              <div class="grid grid-cols-2 gap-1.5">
                <button type="button" onclick="PCApp.editSeriesModifySlots('addRow')" class="py-1.5 rounded-xl bg-emerald-200 border-2 border-cheki-dark font-black text-[11px] active:scale-95">＋ 新增一整排</button>
                <button type="button" onclick="PCApp.editSeriesModifySlots('addOne')" class="py-1.5 rounded-xl bg-white border-2 border-cheki-dark font-black text-[11px] active:scale-95">＋ 尾部加 1 格</button>
                <button type="button" onclick="PCApp.editSeriesModifySlots('remOne')" class="py-1.5 rounded-xl bg-amber-100 border-2 border-cheki-dark font-black text-[11px] active:scale-95">－ 刪除尾部 1 格</button>
                <button type="button" onclick="PCApp.editSeriesModifySlots('remRow')" class="py-1.5 rounded-xl bg-rose-100 border-2 border-cheki-dark font-black text-[11px] text-rose-800 active:scale-95">－ 刪除最後一排</button>
              </div>
            </div>
          </div>
          <button type="button" onclick="PCApp.saveEditSeriesModal()" class="w-full py-3 rounded-2xl bg-cheki-accent text-white neo-btn font-black text-xs active:scale-95">💾 儲存系列變更</button>
        </div>
      </div>

      <!-- 修改橫排成員名稱視窗 -->
      <div id="pcRenameGroupModal" class="hidden fixed inset-0 z-[139] bg-black/85 flex items-center justify-center p-3">
        <div class="bg-[#FFF9FB] w-full max-w-sm rounded-3xl neo-box p-4 space-y-3 text-zinc-900">
          <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
            <div class="min-w-0 pr-2">
              <h3 id="pcRenameGroupTitle" class="font-black text-base leading-tight">${this.esc(this.tr('pc.renameGroupTitle', '✏️ 修改橫排成員名稱'))}</h3>
              <p id="pcRenameGroupSubTitle" class="text-[10px] font-bold text-zinc-500">套用至同排所有款式</p>
            </div>
            <button type="button" onclick="PCApp.closeRenameGroupModal()" class="w-8 h-8 rounded-full bg-pink-100 neo-btn font-black text-sm shrink-0">✕</button>
          </div>
          <div class="text-xs">
            <input id="pcRenameGroupInput" type="text" onkeydown="if(event.key==='Enter'){event.preventDefault();PCApp.confirmRenameGroupMember();}" placeholder="輸入成員名稱..." class="w-full px-3 py-2 rounded-xl border-2 border-cheki-dark font-bold bg-white">
          </div>
          <div class="grid grid-cols-2 gap-1.5">
            <button type="button" onclick="PCApp.closeRenameGroupModal()" class="py-2.5 rounded-2xl bg-zinc-100 neo-btn font-black text-xs text-zinc-900 active:scale-95">取消</button>
            <button type="button" onclick="PCApp.confirmRenameGroupMember()" class="py-2.5 rounded-2xl bg-cheki-accent text-white neo-btn font-black text-xs active:scale-95">💾 儲存名稱</button>
          </div>
        </div>
      </div>

      <!-- 單張小卡 3D 檢視與編輯視窗 -->
      <div id="pcSlotModal" class="hidden fixed inset-0 z-[132] bg-black/85 flex items-center justify-center p-3 overflow-y-auto">
        <div id="pcSlotModalBody" class="bg-[#FFF9FB] w-full max-w-md rounded-3xl neo-box p-4 space-y-3 text-zinc-900 max-h-[92vh] overflow-y-auto"></div>
      </div>
    `;
    document.body.appendChild(wrap);
  },

  mountHeaderSwitchBtn() {
    const searchBtn = document.getElementById('topSearchBtn') || document.querySelector('header button');
    const rightBox = searchBtn?.parentElement;
    if (rightBox && !document.getElementById('topPcModeSwitchBtn')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'topPcModeSwitchBtn';
      btn.onclick = () => this.toggleMode();
      btn.className = 'px-2.5 h-9 rounded-2xl bg-gradient-to-r from-indigo-500 to-pink-500 text-white neo-btn font-black text-[11px] flex items-center gap-1 shrink-0 active:scale-95 transition';
      btn.innerHTML = typeof window.t === 'function' ? window.t('header.modeCards') : '🃏 小卡';
      rightBox.insertBefore(btn, rightBox.firstElementChild);
    }

    const wrapExitPc = (fnName, flag) => {
      const origFn = window[fnName];
      if (typeof origFn === 'function' && !origFn[flag]) {
        const wrapped = (...args) => {
          if (this.state.mode === 'pc') this.toggleMode('cheki');
          return origFn.apply(window, args);
        };
        wrapped[flag] = true;
        window[fnName] = wrapped;
      }
    };
    wrapExitPc('switchTab', '_wrappedPcSwitch');
    wrapExitPc('openAddModal', '_wrappedPcAdd');
    wrapExitPc('toggleSearchBar', '_wrappedPcSearch');
    wrapExitPc('expandSearchPanel', '_wrappedPcExpandSearch');
    wrapExitPc('openInspectModal', '_wrappedPcInspect');
  },

  detectActiveChekiTab() {
    const tabs = ['albums', 'binder', 'calendar', 'stats', 'desk'];
    for (const t of tabs) {
      const sec = document.getElementById(`tab-${t}`);
      if (sec && !sec.classList.contains('hidden')) return t;
    }
    for (const t of tabs) {
      const nav = document.getElementById(`nav-${t}`);
      if (nav && nav.classList.contains('text-cheki-accent')) return t;
    }
    return this.state.lastChekiTab || 'desk';
  },

  toggleMode(forceMode) {
    this.state.mode = forceMode || (this.state.mode === 'cheki' ? 'pc' : 'cheki');
    const isPc = this.state.mode === 'pc';
    const mainEl = document.querySelector('main');
    const pcRoot = document.getElementById('pcDexRoot');
    const topBtn = document.getElementById('topPcModeSwitchBtn');
    const floatNav = document.getElementById('floatingBinderNavWrap');
    const batchDock = document.getElementById('binderBatchFloatingDock');
    const searchBar = document.getElementById('searchBar');
    const compactBar = document.getElementById('activeSearchCompactBar');
    const scrubberList = document.getElementById('monthScrubberList');
    const topSearchBtn = document.getElementById('topSearchBtn');
    const tabs = ['albums', 'binder', 'calendar', 'stats', 'desk'];

    if (isPc) {
      this.state.lastChekiTab = this.detectActiveChekiTab();
      if (typeof window.toggleBinderMultiSelectMode === 'function') {
        window.toggleBinderMultiSelectMode(false);
      }
      if (mainEl) mainEl.classList.add('hidden');
      if (searchBar) searchBar.classList.add('hidden');
      if (compactBar) compactBar.classList.add('hidden');
      if (scrubberList) scrubberList.classList.add('hidden');
      if (floatNav) floatNav.style.display = 'none';
      if (batchDock) batchDock.classList.add('hidden');
      if (topSearchBtn) {
        topSearchBtn.classList.remove('bg-pink-200');
        topSearchBtn.classList.add('bg-white');
      }
      if (pcRoot) pcRoot.classList.remove('hidden');
      tabs.forEach(t => {
        const navBtn = document.getElementById(`nav-${t}`);
        if (!navBtn) return;
        navBtn.classList.remove('text-cheki-accent', 'font-black');
        navBtn.classList.add('text-zinc-400');
      });
    } else {
      if (typeof this.closeCardScanner === 'function') this.closeCardScanner();
      if (typeof this.closeSlotModal === 'function') this.closeSlotModal();
      ['pcCreateModal', 'pcEditSeriesModal', 'pcRenameGroupModal', 'pcSlotModal', 'pcSlicerModal', 'pcScanModal', 'pcAiRemasterModal', 'pcDownloadCenterModal', 'pcTradeModal', 'pcBackupModal'].forEach(id => {
        document.getElementById(id)?.classList.add('hidden');
      });
      if (pcRoot) pcRoot.classList.add('hidden');
      if (mainEl) mainEl.classList.remove('hidden');
      if (floatNav) floatNav.style.display = '';
      if (typeof window.renderBinderBatchFloatingDock === 'function') {
        window.renderBinderBatchFloatingDock();
      }
      const q = (document.getElementById('searchInput')?.value || '').trim();
      const isSearchPanelOpen = Boolean(searchBar && !searchBar.classList.contains('hidden'));
      if (q && !isSearchPanelOpen) {
        if (compactBar) compactBar.classList.remove('hidden');
        if (topSearchBtn) {
          topSearchBtn.classList.add('bg-pink-200');
          topSearchBtn.classList.remove('bg-white');
        }
      }
      const activeTab = this.detectActiveChekiTab();
      tabs.forEach(t => {
        const navBtn = document.getElementById(`nav-${t}`);
        if (!navBtn) return;
        if (t === activeTab) {
          navBtn.classList.remove('text-zinc-400');
          navBtn.classList.add('text-cheki-accent', 'font-black');
        } else {
          navBtn.classList.add('text-zinc-400');
          navBtn.classList.remove('text-cheki-accent', 'font-black');
        }
      });
    }

    if (topBtn) {
      topBtn.innerHTML = isPc ? (typeof window.t === 'function' ? window.t('header.modeCheki') : '📸 拍立得') : (typeof window.t === 'function' ? window.t('header.modeCards') : '🃏 小卡');
      topBtn.className = isPc
        ? 'px-2.5 h-9 rounded-2xl bg-amber-300 text-zinc-950 neo-btn font-black text-[11px] flex items-center gap-1 shrink-0 active:scale-95 transition'
        : 'px-2.5 h-9 rounded-2xl bg-gradient-to-r from-indigo-500 to-pink-500 text-white neo-btn font-black text-[11px] flex items-center gap-1 shrink-0 active:scale-95 transition';
    }
    if (typeof window.triggerHaptic === 'function') window.triggerHaptic(10);
    if (isPc) this.renderDex();
  },

  // --------------------------------------------------------------------------
  // 系列建立與設定編輯
  // --------------------------------------------------------------------------
  openCreateModal() { document.getElementById('pcCreateModal')?.classList.remove('hidden'); },
  closeCreateModal() { document.getElementById('pcCreateModal')?.classList.add('hidden'); },

  async confirmCreateSeries() {
    const title = (document.getElementById('pcNewTitle')?.value || '').trim() || '全新小卡系列';
    const cols = Math.max(1, Math.min(6, Number(document.getElementById('pcNewCols')?.value) || 3));
    const cardRatio = document.getElementById('pcNewRatio')?.value || '63x88';
    const rawMembers = (document.getElementById('pcNewMembers')?.value || '').split(/[,，\n]+/).map(s => s.trim()).filter(Boolean);
    const groups = rawMembers.length > 0 ? rawMembers.length : Math.max(1, Math.min(60, Number(document.getElementById('pcNewGroups')?.value) || 9));

    const variants = ['A', 'B', 'C', 'D', 'E', 'F'];
    const slots = [];
    for (let g = 0; g < groups; g++) {
      const mName = rawMembers[g] || `成員 ${g + 1}`;
      for (let c = 0; c < cols; c++) {
        slots.push({
          idx: slots.length + 1, groupIdx: g, member: mName,
          variant: variants[c] || String(c + 1),
          sampleImg: '', realImg: '', realBackImg: '',
          qty: 0, wish: false, rarity: 'N', note: ''
        });
      }
    }

    const newSeries = { id: 'pcs_' + Date.now(), title, groupCols: cols, cardRatio, backImage: '', createdAt: Date.now(), slots };
    const savedOk = await this.saveSeries(newSeries);
    if (!savedOk) return;
    this.state.activeSeriesId = newSeries.id;
    localStorage.setItem('pc_active_series_id', newSeries.id);
    this.closeCreateModal();
    this.renderDex();
    if (typeof window.showChekiToast === 'function') window.showChekiToast(`🃏 已建立「${title}」（共 ${slots.length} 格）！`);
  },

  openEditSeriesModal() {
    const s = this.getActiveSeries();
    if (!s) return;
    const cols = s.groupCols || 3;
    const groupNames = [];
    const seen = new Set();
    s.slots.forEach(sl => {
      const g = sl.groupIdx ?? Math.floor((sl.idx - 1) / cols);
      if (!seen.has(g)) { seen.add(g); groupNames.push(sl.member || `成員 ${g + 1}`); }
    });

    document.getElementById('pcEditSeriesTitle').value = s.title || '';
    document.getElementById('pcEditSeriesRatio').value = this.getSeriesRatioKey(s);
    document.getElementById('pcEditSeriesCols').value = String(cols);
    document.getElementById('pcEditSeriesMembers').value = groupNames.join('\n');
    document.getElementById('pcEditSeriesSlotCount').textContent = String(s.slots.length);
    this.renderEditSeriesVariantInputs(cols, { preserveDrafts: false });
    document.getElementById('pcEditSeriesModal')?.classList.remove('hidden');
  },

  renderEditSeriesVariantInputs(colsOverride = null, opts = {}) {
    const grid = document.getElementById('pcEditSeriesVariantsGrid');
    const s = this.getActiveSeries();
    if (!grid || !s) return;
    const cols = Math.max(1, Math.min(6, Number(colsOverride ?? document.getElementById('pcEditSeriesCols')?.value) || s.groupCols || 3));
    const preserve = Boolean(opts.preserveDrafts);
    const prevDrafts = {};
    if (preserve && typeof grid.querySelectorAll === 'function') {
      [...grid.querySelectorAll('input[data-col-idx]')].forEach(el => {
        const ci = Number(el.dataset?.colIdx ?? el.getAttribute?.('data-col-idx'));
        if (Number.isInteger(ci)) {
          prevDrafts[ci] = {
            value: String(el.value ?? ''),
            origVal: String(el.dataset?.origVal ?? el.getAttribute?.('data-orig-val') ?? ''),
          };
        }
      });
    }
    const fallbackVariants = ['A', 'B', 'C', 'D', 'E', 'F'];
    const html = [];
    for (let c = 0; c < cols; c++) {
      const counts = new Map();
      let firstVal = '';
      (s.slots || []).forEach((sl, i) => {
        if (i % cols !== c) return;
        const v = String(sl.variant || '').trim();
        if (!v) return;
        if (!firstVal) firstVal = v;
        counts.set(v, (counts.get(v) || 0) + 1);
      });
      let baseName = firstVal;
      let bestCnt = 0;
      counts.forEach((cnt, name) => {
        if (cnt > bestCnt) { bestCnt = cnt; baseName = name; }
      });
      const placeholder = fallbackVariants[c] || String(c + 1);
      const draft = prevDrafts[c];
      const origVal = draft ? draft.origVal : baseName;
      const curVal = draft ? draft.value : baseName;
      html.push(
        `<label class="flex items-center gap-1 min-w-0">` +
        `<span class="text-[10px] font-black text-zinc-500 shrink-0">#${c + 1}</span>` +
        `<input type="text" data-col-idx="${c}" data-orig-val="${this.esc(origVal)}" value="${this.esc(curVal)}" placeholder="${this.esc(placeholder)}" class="w-full min-w-0 px-2 py-1.5 rounded-xl border-2 border-cheki-dark font-bold text-[11px] bg-white">` +
        `</label>`
      );
    }
    grid.innerHTML = html.join('');
    grid.className = cols <= 2 ? 'grid grid-cols-2 gap-1.5' : 'grid grid-cols-3 gap-1.5';
  },

  async batchRenameVariantColumn(colIdx, newName) {
    const s = this.getActiveSeries();
    if (!s) return false;
    const cols = Math.max(1, Math.min(6, Number(s.groupCols) || 3));
    const c = Number(colIdx);
    const trimmed = String(newName ?? '').trim();
    if (!Number.isInteger(c) || c < 0 || c >= cols || !trimmed) return false;
    let changed = 0;
    (s.slots || []).forEach((sl, i) => {
      if (i % cols === c) {
        if (sl.variant !== trimmed) changed++;
        sl.variant = trimmed;
      }
    });
    if (!changed) return true;
    const ok = await this.saveSeries(s, { metaOnly: true });
    if (!ok) {
      await this.loadSeriesList();
      this.renderDex();
      return false;
    }
    this.renderDex();
    if (typeof window.showChekiToast === 'function') {
      window.showChekiToast(`✅ 已將第 ${c + 1} 欄批次改名為「${trimmed}」`);
    }
    return true;
  },

  closeEditSeriesModal() { document.getElementById('pcEditSeriesModal')?.classList.add('hidden'); },

  async editSeriesModifySlots(action) {
    const s = this.getActiveSeries();
    if (!s) return;
    const titleEl = document.getElementById('pcEditSeriesTitle');
    const ratioEl = document.getElementById('pcEditSeriesRatio');
    const colsEl = document.getElementById('pcEditSeriesCols');
    const membersEl = document.getElementById('pcEditSeriesMembers');
    const countEl = document.getElementById('pcEditSeriesSlotCount');

    const draftTitle = titleEl ? titleEl.value : (s.title || '');
    const draftRatio = ratioEl ? ratioEl.value : this.getSeriesRatioKey(s);
    const cols = Math.max(1, Math.min(6, Number(colsEl?.value) || s.groupCols || 3));
    const rawMembersText = membersEl ? membersEl.value : '';
    let draftMemberLines = rawMembersText === '' ? [] : rawMembersText.split(/\r?\n/);
    const variants = ['A', 'B', 'C', 'D', 'E', 'F'];
    let saveOpts = { metaOnly: true };

    if (action === 'addRow' || action === 'addOne') {
      const addCount = action === 'addRow' ? cols : 1;
      for (let k = 0; k < addCount; k++) {
        const newIdx = s.slots.length + 1;
        const gIdx = Math.floor((newIdx - 1) / cols);
        const posInRow = (newIdx - 1) % cols;
        const existingRowSlot = s.slots.find(x => (typeof x.groupIdx === 'number' ? x.groupIdx : Math.floor(((x.idx || 1) - 1) / cols)) === gIdx);
        const draftRowName = (draftMemberLines[gIdx] || '').trim();
        s.slots.push({
          idx: newIdx, groupIdx: gIdx, member: draftRowName || existingRowSlot?.member || `成員 ${gIdx + 1}`,
          variant: variants[posInRow] || String(posInRow + 1),
          sampleImg: '', realImg: '', realBackImg: '', qty: 0, wish: false, rarity: 'N', note: ''
        });
      }
    } else {
      const remCount = action === 'remRow' ? Math.min(cols, Math.max(0, s.slots.length - 1)) : (s.slots.length > 1 ? 1 : 0);
      if (remCount === 0) return alert('系列至少需保留 1 個卡格！');
      const tail = s.slots.slice(-remCount);
      if (tail.some(x => this.hasSlotImg(x, 'realImg') || x.qty > 0) && !confirm(`最後 ${remCount} 格包含已掃描或點亮的真卡，確定刪除嗎？`)) return;
      saveOpts = { dirtySlotIdx: -1, removedSlotIdxs: tail.map(x => x.idx) };
      s.slots.splice(s.slots.length - remCount, remCount);
    }

    const ok = await this.saveSeries(s, saveOpts);
    if (!ok) {
      await this.loadSeriesList();
      this.renderDex();
      return;
    }

    const nextGroups = Math.max(1, Math.ceil(s.slots.length / cols));
    while (draftMemberLines.length < nextGroups) {
      const gIdx = draftMemberLines.length;
      const rowSlot = s.slots.find(x => (typeof x.groupIdx === 'number' ? x.groupIdx : Math.floor(((x.idx || 1) - 1) / cols)) === gIdx);
      draftMemberLines.push(rowSlot?.member || `成員 ${gIdx + 1}`);
    }
    if ((action === 'remRow' || action === 'remOne') && draftMemberLines.length > nextGroups) {
      draftMemberLines = draftMemberLines.slice(0, nextGroups);
    }

    if (titleEl) titleEl.value = draftTitle;
    if (ratioEl) ratioEl.value = draftRatio;
    if (colsEl) colsEl.value = String(cols);
    if (membersEl) membersEl.value = draftMemberLines.join('\n');
    if (countEl) countEl.textContent = String(s.slots.length);
    this.renderEditSeriesVariantInputs(cols, { preserveDrafts: true });
    this.renderDex();
  },

  async saveEditSeriesModal() {
    const s = this.getActiveSeries();
    if (!s) return;
    const nextTitle = (document.getElementById('pcEditSeriesTitle')?.value || '').trim();
    const nextRatio = document.getElementById('pcEditSeriesRatio')?.value || '63x88';
    const nextCols = Math.max(1, Math.min(6, Number(document.getElementById('pcEditSeriesCols')?.value) || s.groupCols || 3));
    const memberLines = (document.getElementById('pcEditSeriesMembers')?.value || '').split(/\r?\n/).map(x => x.trim());
    const varGrid = document.getElementById('pcEditSeriesVariantsGrid');
    const colVariantUpdates = new Map();
    if (varGrid && typeof varGrid.querySelectorAll === 'function') {
      [...varGrid.querySelectorAll('input[data-col-idx]')].forEach(el => {
        const c = Number(el.dataset?.colIdx ?? el.getAttribute?.('data-col-idx'));
        const nextVal = String(el.value ?? '').trim();
        const origVal = String(el.dataset?.origVal ?? el.getAttribute?.('data-orig-val') ?? '').trim();
        if (Number.isInteger(c) && c >= 0 && c < nextCols && nextVal && nextVal !== origVal) {
          colVariantUpdates.set(c, nextVal);
        }
      });
    }

    if (nextTitle) s.title = nextTitle;
    s.cardRatio = nextRatio;
    s.groupCols = nextCols;
    s.slots.forEach((sl, i) => {
      sl.idx = i + 1;
      sl.groupIdx = Math.floor(i / nextCols);
      if (memberLines[sl.groupIdx]) sl.member = memberLines[sl.groupIdx];
      const col = i % nextCols;
      if (colVariantUpdates.has(col)) sl.variant = colVariantUpdates.get(col);
    });

    const ok = await this.saveSeries(s, { metaOnly: true });
    if (!ok) {
      await this.loadSeriesList();
      this.renderDex();
      return;
    }
    this.closeEditSeriesModal();
    this.renderDex();
    if (typeof window.showChekiToast === 'function') window.showChekiToast('✅ 已更新系列設定！');
  },

  selectSeries(id) {
    this.state.activeSeriesId = id;
    localStorage.setItem('pc_active_series_id', id);
    this.closeSlotModal?.();
    this.renderDex();
  },

  setFilter(f) { this.state.filter = f; this.renderDex(); },

  async renameGroupMember(groupIdx) {
    const s = this.getActiveSeries();
    if (!s) return;
    const cols = s.groupCols || 3;
    const targetG = Number(groupIdx);
    const getGroup = (sl) => (typeof sl.groupIdx === 'number' ? sl.groupIdx : Math.floor(((sl.idx || 1) - 1) / cols));
    const sampleSlot = s.slots.find(x => getGroup(x) === targetG);

    const modal = document.getElementById('pcRenameGroupModal');
    const inp = document.getElementById('pcRenameGroupInput');
    if (modal && inp) {
      this._renameGroupTarget = targetG;
      const subEl = document.getElementById('pcRenameGroupSubTitle');
      if (subEl) subEl.textContent = `第 ${targetG + 1} 排（套用至同排所有款式）`;
      const titleEl = document.getElementById('pcRenameGroupTitle');
      if (titleEl) titleEl.textContent = this.tr('pc.renameGroupTitle', '✏️ 修改橫排成員名稱');
      inp.value = sampleSlot?.member || '';
      modal.classList.remove('hidden');
      setTimeout(() => { inp.focus?.(); inp.select?.(); }, 30);
      return;
    }

    const nextName = prompt('輸入此橫排成員名稱：', sampleSlot?.member || '');
    if (nextName === null) return;
    const finalName = nextName.trim() || `成員 ${targetG + 1}`;
    s.slots.forEach(x => {
      if (getGroup(x) === targetG) {
        x.groupIdx = targetG;
        x.member = finalName;
      }
    });
    const ok = await this.saveSeries(s, { metaOnly: true });
    if (!ok) await this.loadSeriesList();
    this.renderDex();
  },

  closeRenameGroupModal() {
    document.getElementById('pcRenameGroupModal')?.classList.add('hidden');
    this._renameGroupTarget = null;
  },

  async confirmRenameGroupMember() {
    const s = this.getActiveSeries();
    const targetG = this._renameGroupTarget;
    if (!s || targetG === null || targetG === undefined) return;
    const cols = s.groupCols || 3;
    const getGroup = (sl) => (typeof sl.groupIdx === 'number' ? sl.groupIdx : Math.floor(((sl.idx || 1) - 1) / cols));
    const raw = document.getElementById('pcRenameGroupInput')?.value ?? '';
    const finalName = raw.trim() || `成員 ${targetG + 1}`;
    s.slots.forEach(x => {
      if (getGroup(x) === targetG) {
        x.groupIdx = targetG;
        x.member = finalName;
      }
    });
    const ok = await this.saveSeries(s, { metaOnly: true });
    if (!ok) await this.loadSeriesList();
    this.closeRenameGroupModal();
    this.renderDex();
    if (ok && typeof window.showChekiToast === 'function') window.showChekiToast(`✅ 已更新為「${finalName}」！`);
  },

  async clearSeriesBackImage() {
    const s = this.getActiveSeries();
    if (!s || !this.hasSeriesImg(s, 'backImage') || !confirm('確定移除此系列的共用卡背圖片嗎？')) return;
    this.setSeriesImgField(s, 'backImage', '');
    this.setSeriesImgField(s, 'backRawRectImg', '');
    this.setSeriesImgField(s, 'backScanSrcImg', '');
    delete s.backScanParams;
    delete s.backRadiusPct;
    const ok = await this.saveSeries(s, { dirtySeriesBack: true });
    if (!ok) {
      await this.loadSeriesList();
      this.renderDex();
      return;
    }
    this.renderDex();
    if (this.state.openSlotIdx > 0) this.onSlotClick(this.state.openSlotIdx);
    if (typeof window.showChekiToast === 'function') window.showChekiToast('🗑️ 已移除系列共用卡背！');
  },

  // --------------------------------------------------------------------------
  // 快速點數模式與跨系列搜尋
  // --------------------------------------------------------------------------
  toggleQuickCountMode() {
    this.state.quickCountMode = !this.state.quickCountMode;
    if (typeof window.triggerHaptic === 'function') window.triggerHaptic(this.state.quickCountMode ? 12 : 8);
    if (typeof window.showChekiToast === 'function') {
      window.showChekiToast(
        this.state.quickCountMode
          ? '⚡ 已開啟快速點數模式：點卡格 +1、點「－」減 1、點「🔍」看詳情'
          : '已退出快速點數模式',
        2200
      );
    }
    this.renderDex();
  },

  async quickAdjustSlotQty(slotIdx, delta) {
    const s = this.getActiveSeries();
    const slot = s?.slots.find(x => x.idx === slotIdx);
    if (!s || !slot) return;
    const prev = slot.qty || 0;
    const next = Math.max(0, prev + delta);
    if (next === prev) return;
    slot.qty = next;
    const justUnlocked = prev === 0 && next > 0;
    if (justUnlocked) {
      slot.wish = false;
      this.state.justUnlockedIdx = slot.idx;
      if (typeof window.fireCheerConfetti === 'function') window.fireCheerConfetti();
    }
    if (typeof window.triggerHaptic === 'function') window.triggerHaptic(justUnlocked ? 18 : 8);
    const ok = await this.saveSeries(s, { metaOnly: true });
    if (!ok) {
      this.state.justUnlockedIdx = -1;
      await this.loadSeriesList();
      this.renderDex();
      return;
    }
    if (typeof window.showChekiToast === 'function') {
      const numStr = '#' + String(slot.idx).padStart(3, '0');
      const label = slot.member ? `${numStr} ${slot.member}` : numStr;
      window.showChekiToast(
        justUnlocked
          ? `🎉 解鎖 ${label}！(×${next})`
          : (delta > 0 ? `＋1 ${label} (×${next})` : `－1 ${label} (${next > 0 ? `×${next}` : '未點亮'})`),
        1400
      );
    }
    this.renderDex();
  },

  onDexSearchInput(val) {
    this.state.searchQuery = String(val ?? '');
    const trimmed = this.state.searchQuery.trim();
    const clearBtn = document.getElementById('pcCrossSearchClearBtn');
    const resultsEl = document.getElementById('pcCrossSearchResults');
    if (clearBtn) clearBtn.classList.toggle('hidden', !this.state.searchQuery);
    if (resultsEl) {
      if (trimmed) {
        resultsEl.innerHTML = this.buildCrossSearchResultsHtml(trimmed);
        resultsEl.classList.remove('hidden');
      } else {
        resultsEl.innerHTML = '';
        resultsEl.classList.add('hidden');
      }
    }
  },

  clearDexSearch() {
    this.state.searchQuery = '';
    const inp = document.getElementById('pcCrossSearchInput');
    if (inp) {
      inp.value = '';
      inp.focus?.();
    }
    this.onDexSearchInput('');
  },

  buildCrossSearchResultsHtml(rawQuery) {
    const q = String(rawQuery || '').trim();
    const ql = q.toLowerCase();
    if (!ql) return '';
    const matches = [];
    let ownedCount = 0;
    let dupCount = 0;
    const list = Array.isArray(this.state?.seriesList) ? this.state.seriesList : [];
    for (const ser of list) {
      const serTitle = String(ser?.title || '');
      const serTitleL = serTitle.toLowerCase();
      const slots = Array.isArray(ser?.slots) ? ser.slots : [];
      for (const sl of slots) {
        const numStr = '#' + String(sl.idx).padStart(3, '0');
        const haystack = `${numStr} ${sl.idx} ${sl.member || ''} ${sl.variant || ''} ${sl.note || ''} ${serTitle}`.toLowerCase();
        if (haystack.includes(ql) || serTitleL.includes(ql)) {
          const qty = sl.qty || 0;
          if (qty > 0) ownedCount++;
          if (qty > 1) dupCount++;
          matches.push({ ser, sl, numStr, qty });
        }
      }
    }
    if (!matches.length) {
      return `<div class="px-3 py-2.5 text-center text-[11px] font-bold text-zinc-500">找不到符合「${this.esc(q)}」的小卡</div>`;
    }
    const maxShow = 30;
    const shown = matches.slice(0, maxShow);
    const rowsHtml = shown.map(({ ser, sl, numStr, qty }) => {
      const hasImg = this.hasSlotImg(sl, 'realImg') || this.hasSlotImg(sl, 'sampleImg');
      const thumb = hasImg ? this.getSlotDisplayThumb(ser, sl) : { src: '', key: '' };
      const thumbKey = thumb.key;
      const displaySrc = thumb.src;
      const badgeHtml = qty > 1
        ? `<span class="px-1.5 py-0.5 rounded-full bg-amber-300 border border-cheki-dark text-[9px] font-black text-zinc-950 shrink-0">×${qty}</span>`
        : qty === 1
          ? `<span class="px-1.5 py-0.5 rounded-full bg-emerald-200 border border-cheki-dark text-[9px] font-black text-emerald-900 shrink-0">已收</span>`
          : sl.wish
            ? `<span class="px-1.5 py-0.5 rounded-full bg-pink-500 text-[9px] font-black text-white shrink-0">求</span>`
            : `<span class="px-1.5 py-0.5 rounded-full bg-zinc-200 text-[9px] font-black text-zinc-600 shrink-0">未收</span>`;
      const memberLabel = sl.member ? this.esc(sl.member) : '未命名成員';
      const variantLabel = sl.variant ? ` · 款式 ${this.esc(sl.variant)}` : '';
      return `
        <button type="button" class="pc-search-result-row" data-series-id="${this.esc(ser.id)}" data-slot-idx="${Number(sl.idx)}" onclick="PCApp.jumpToSeriesSlot(this.dataset.seriesId, Number(this.dataset.slotIdx))">
          <div class="pc-search-thumb">
            ${displaySrc
              ? `<img src="${displaySrc}" data-pc-thumb-key="${this.esc(thumbKey)}" loading="lazy" class="w-full h-full object-cover ${qty > 0 ? '' : 'grayscale opacity-65'}">`
              : `<span class="text-[10px] text-zinc-400">${sl.wish ? '💖' : '🔒'}</span>`}
          </div>
          <div class="flex-1 min-w-0">
            <div class="text-[11px] font-black text-zinc-900 truncate">${numStr} ${memberLabel}${variantLabel}</div>
            <div class="text-[10px] font-bold text-zinc-500 truncate">🃏 ${this.esc(ser.title || '')}</div>
          </div>
          ${badgeHtml}
        </button>
      `;
    }).join('');
    const moreHtml = matches.length > maxShow
      ? `<div class="px-2.5 py-1.5 text-center text-[10px] font-bold text-zinc-500 border-t border-zinc-200">還有 ${matches.length - maxShow} 筆結果，請輸入更精確關鍵字</div>`
      : '';
    return `
      <div class="pc-search-summary px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px] font-black">
        <span class="truncate">🔍 跨系列配對 ${matches.length} 張</span>
        <span class="shrink-0 whitespace-nowrap">✨ 已收 ${ownedCount} · 🔁 複數 ${dupCount}</span>
      </div>
      <div class="pc-search-list">${rowsHtml}</div>
      ${moreHtml}
    `;
  },

  jumpToSeriesSlot(seriesId, slotIdx) {
    const target = this.state.seriesList.find(it => String(it.id) === String(seriesId));
    if (!target) return;
    this.state.activeSeriesId = target.id;
    try { localStorage.setItem('pc_active_series_id', target.id); } catch (_) {}
    this.renderDex();
    this.onSlotClick(Number(slotIdx));
  },

  // --------------------------------------------------------------------------
  // 主圖鑑與卡格原生單次渲染（零後置覆蓋）
  // --------------------------------------------------------------------------
  renderDex() {
    const root = document.getElementById('pcDexRoot');
    if (!root) return;

    // 緊湊化頂部倒數按鈕以保護左上角標題
    document.querySelectorAll('header button').forEach(b => {
      if ((b.textContent || '').includes('⏳')) {
        b.style.height = '32px'; b.style.paddingLeft = '7px'; b.style.paddingRight = '7px'; b.style.fontSize = '11px';
      }
    });

    const s = this.getActiveSeries();
    if (!s) {
      root.innerHTML = `
        <div class="neo-box pc-empty-card bg-white rounded-3xl p-6 text-center space-y-3">
          <div class="text-4xl">🃏</div>
          <h2 class="font-black text-base text-zinc-900">小卡收集圖鑑 (Photocard Dex)</h2>
          <p class="text-xs font-bold text-zinc-500">支援官方預覽圖一鍵切格墊底，再掃描實物真卡點亮覆蓋 ✨</p>
          <button type="button" onclick="PCApp.openCreateModal()" class="px-5 py-3 rounded-2xl bg-cheki-accent text-white neo-btn font-black text-xs">＋ 建立第一套小卡圖鑑</button>
        </div>
      `;
      return;
    }

    const total = s.slots.length || 1;
    const owned = s.slots.filter(x => x.qty > 0).length;
    const realScanned = s.slots.filter(x => this.hasSlotImg(x, 'realImg')).length;
    const hasSeriesBack = this.hasSeriesImg(s, 'backImage');
    const pct = Math.round((owned / total) * 100);
    const cols = s.groupCols || 3;

    const groupMap = new Map();
    s.slots.forEach(sl => {
      const g = sl.groupIdx ?? Math.floor((sl.idx - 1) / cols);
      if (!groupMap.has(g)) groupMap.set(g, []);
      groupMap.get(g).push(sl);
    });
    let compGroups = 0;
    groupMap.forEach(arr => { if (arr.every(x => x.qty > 0)) compGroups++; });

    const qcOn = Boolean(this.state.quickCountMode);
    const searchVal = String(this.state.searchQuery || '');
    const searchTrim = searchVal.trim();
    const toolsLabel = this.tr('pc.toolsBtn', '⚙️ 系列管理與備份工具 ▾').replace(/\s*[▾▴]\s*$/, '');
    const qcLabel = qcOn
      ? this.tr('pc.quickCountActive', '⚡ 點數中')
      : this.tr('pc.quickCountBtn', '⚡ 快速點數');

    root.innerHTML = `
      <div class="neo-box pc-dex-header-card bg-gradient-to-br from-indigo-50 via-white to-pink-50 rounded-2xl p-3 space-y-2.5">
        <div class="flex items-center gap-1.5 w-full min-w-0">
          <select onchange="PCApp.selectSeries(this.value)" class="pc-series-select px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark bg-white font-black text-xs text-zinc-900">
            ${this.state.seriesList.map(it => `<option value="${this.esc(it.id)}" ${it.id === s.id ? 'selected' : ''}>🃏 ${this.esc(it.title)} (${it.slots.filter(x => x.qty > 0).length}/${it.slots.length})</option>`).join('')}
          </select>
          <button type="button" onclick="PCApp.openCreateModal()" class="px-2.5 py-1.5 rounded-xl bg-cheki-accent text-white neo-btn font-black text-xs shrink-0 active:scale-95">${this.esc(this.tr('pc.newSeriesBtn', '＋新系列'))}</button>
        </div>

        <div class="grid grid-cols-3 gap-1.5 w-full">
          <button type="button" id="pcQuickCountToggleBtn" onclick="PCApp.toggleQuickCountMode()" class="py-1.5 px-1.5 rounded-xl ${qcOn ? 'pc-quick-count-btn-active bg-amber-400 text-zinc-950' : 'bg-amber-100 hover:bg-amber-200 text-zinc-900'} neo-btn font-black text-[11px] truncate active:scale-95">${this.esc(qcLabel)}</button>
          <button type="button" onclick="PCApp.openDownloadCenter()" class="py-1.5 px-1.5 rounded-xl bg-indigo-200 hover:bg-indigo-300 neo-btn font-black text-[11px] text-zinc-900 truncate active:scale-95">${this.esc(this.tr('pc.posterBtn', '🖼️ 下載圖鑑'))}</button>
          <button type="button" onclick="PCApp.openTradeSheetModal()" class="py-1.5 px-1.5 rounded-xl bg-pink-200 hover:bg-pink-300 neo-btn font-black text-[11px] text-zinc-900 truncate active:scale-95">${this.esc(this.tr('pc.tradeBtn', '🔁 讓/求換卡'))}</button>
        </div>

        <div class="space-y-1.5">
          <div class="relative w-full">
            <input id="pcCrossSearchInput" type="search" value="${this.esc(searchVal)}" oninput="PCApp.onDexSearchInput(this.value)" placeholder="${this.esc(this.tr('pc.searchPlaceholder', '🔍 跨系列搜尋成員／款式...'))}" class="pc-cross-search-input w-full rounded-xl border-2 border-cheki-dark bg-white text-xs font-bold text-zinc-900">
            <button id="pcCrossSearchClearBtn" type="button" onclick="PCApp.clearDexSearch()" class="pc-cross-search-clear ${searchVal ? '' : 'hidden'}" title="清除搜尋">✕</button>
          </div>
          <div id="pcCrossSearchResults" class="${searchTrim ? '' : 'hidden'}">${searchTrim ? this.buildCrossSearchResultsHtml(searchTrim) : ''}</div>
        </div>

        <details id="pcDexToolsDetails" class="pc-ai-collapse rounded-xl border-2 border-cheki-dark bg-white/80 px-2.5 py-1.5" ${this.state.dexToolsOpen ? 'open' : ''} ontoggle="PCApp.state.dexToolsOpen=this.open">
          <summary class="flex items-center justify-between gap-2 text-[11px] font-black text-zinc-800">
            <span class="truncate">${this.esc(toolsLabel)}</span>
            <span class="pc-more-chevron shrink-0">▾</span>
          </summary>
          <div class="pc-dex-tools-body space-y-1.5">
            <div class="grid grid-cols-2 gap-1.5 w-full">
              <button type="button" onclick="PCApp.openSlicerModal()" class="py-1.5 px-2 rounded-xl bg-sky-200 hover:bg-sky-300 neo-btn font-black text-[11px] text-zinc-900 truncate active:scale-95">${this.esc(this.tr('pc.slicerBtn', '✂️ 預覽圖切格墊底'))}</button>
              <div class="flex items-center gap-1 min-w-0">
                <button type="button" onclick="PCApp.triggerSeriesBackUpload()" class="flex-1 min-w-0 py-1.5 px-2 rounded-xl ${hasSeriesBack ? 'bg-emerald-200' : 'bg-amber-200'} neo-btn font-black text-[11px] text-zinc-900 truncate active:scale-95">${hasSeriesBack ? '✅ 更換共用卡背' : this.esc(this.tr('pc.sharedBackBtn', '🎴 設定／更換共用卡背'))}</button>
                ${hasSeriesBack ? `<button type="button" id="pcClearSeriesBackBtn" onclick="PCApp.clearSeriesBackImage()" class="py-1.5 px-2 rounded-xl bg-rose-100 hover:bg-rose-200 border-2 border-cheki-dark font-black text-[11px] text-rose-700 shrink-0 active:scale-95" title="移除系列共用卡背">🗑️</button>` : ''}
              </div>
            </div>
            <div class="grid grid-cols-3 gap-1.5 w-full">
              <button type="button" onclick="PCApp.openEditSeriesModal()" class="py-1.5 px-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 border-2 border-cheki-dark font-black text-[11px] text-zinc-900 truncate active:scale-95">✏️ 編輯系列</button>
              <button type="button" onclick="PCApp.openPcBackupModal()" class="pc-dark-surface-btn py-1.5 px-1.5 rounded-xl bg-white hover:bg-zinc-100 neo-btn font-black text-[11px] text-zinc-900 truncate active:scale-95">${this.esc(this.tr('pc.backupBtn', '💾 備份同步'))}</button>
              <button type="button" onclick="PCApp.deleteActiveSeries()" class="py-1.5 px-1.5 rounded-xl bg-rose-100 hover:bg-rose-200 border-2 border-cheki-dark font-black text-[11px] text-rose-700 truncate active:scale-95">🗑️ 刪除此系列</button>
            </div>
          </div>
        </details>

        <div class="space-y-1">
          <div class="pc-progress-meta flex items-center justify-between gap-1 text-[10.5px] font-black text-zinc-800">
            <span class="truncate min-w-0">✨ 已點亮 ${owned}/${s.slots.length} (${pct}%) · 📸 真卡 ${realScanned} 張</span>
            <span class="text-amber-600 shrink-0 whitespace-nowrap">👑 齊套 ${compGroups}/${groupMap.size} 組</span>
          </div>
          <div class="pc-progress-track w-full h-2.5 rounded-full bg-white border-2 border-cheki-dark overflow-hidden">
            <div class="h-full bg-gradient-to-r from-indigo-500 via-pink-500 to-amber-400 transition-all duration-300" style="width:${pct}%"></div>
          </div>
        </div>

        <div class="flex items-center gap-1 overflow-x-auto no-scrollbar pt-0.5">
          ${[['ALL', this.tr('pc.filterAll', '📁 全部')], ['OWNED', this.tr('pc.filterOwned', '✨ 已擁有')], ['MISSING', this.tr('pc.filterMissing', '🔒 未點亮')], ['TRADE', this.tr('pc.filterDup', '🔁 複數/求換')], ['UNSCANNED', this.tr('pc.filterUnscanned', '📸 未掃真卡')]].map(([k, lab]) => `
            <button type="button" onclick="PCApp.setFilter('${k}')" class="pc-filter-pill px-2.5 py-1 rounded-full border-2 border-cheki-dark text-[10px] font-black shrink-0 ${this.state.filter === k ? 'pc-filter-pill-active bg-indigo-600 text-white' : 'bg-white text-zinc-700'}">${this.esc(lab)}</button>
          `).join('')}
        </div>
      </div>

      ${qcOn ? `
        <div id="pcQuickCountBanner" class="rounded-xl border-2 border-cheki-dark px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] font-black">
          <span class="leading-tight">⚡ 快速點數中：點卡格 +1 · 點「－」減 1 · 點「🔍」看詳情</span>
          <button type="button" onclick="PCApp.toggleQuickCountMode()" class="px-2 py-0.5 rounded-lg bg-white border border-cheki-dark text-[10px] font-black text-zinc-900 shrink-0 active:scale-95">完成</button>
        </div>
      ` : ''}

      <div class="space-y-2.5">
        ${[...groupMap.entries()].map(([gIdx, arr]) => {
          const visibleArr = arr.filter(x => {
            if (this.state.filter === 'OWNED') return x.qty > 0;
            if (this.state.filter === 'MISSING') return x.qty === 0;
            if (this.state.filter === 'TRADE') return x.qty > 1 || x.wish;
            if (this.state.filter === 'UNSCANNED') return !this.hasSlotImg(x, 'realImg');
            return true;
          });
          if (visibleArr.length === 0) return '';
          const isComp = arr.every(x => x.qty > 0);
          return `
            <div class="neo-box pc-group-card rounded-2xl p-2.5 space-y-2 ${isComp ? 'pc-group-complete bg-gradient-to-r from-amber-50/90 via-white to-pink-50/90' : 'bg-white'}">
              <div class="flex items-center justify-between px-0.5">
                <button type="button" onclick="PCApp.renameGroupMember(${gIdx})" class="pc-member-title-btn font-black text-xs text-zinc-900 flex items-center gap-1 truncate">
                  <span>👤 ${this.esc(arr[0]?.member || '')}</span>
                  <span class="text-[10px] text-zinc-400">✎</span>
                </button>
                ${isComp
                  ? `<span class="px-2 py-0.5 rounded-full bg-amber-300 border border-cheki-dark text-[10px] font-black text-zinc-950 shrink-0">👑 コンプ齊套!</span>`
                  : `<span class="text-[10px] font-bold text-zinc-400 shrink-0">${arr.filter(x => x.qty > 0).length}/${arr.length}</span>`}
              </div>
              <div class="grid gap-2" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">
                ${visibleArr.map(sl => this.renderSlotCardHtml(sl, s)).join('')}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
    this.state.justUnlockedIdx = -1;
  },

  renderSlotCardHtml(sl, seriesObj) {
    const s = seriesObj || this.getActiveSeries();
    const spec = this.getSeriesRatioSpec(s);
    const cssRad = this.getSlotCssRadius(sl.radiusPct, s);
    const unlocked = sl.qty > 0;
    const hasReal = this.hasSlotImg(sl, 'realImg');
    const hasSample = this.hasSlotImg(sl, 'sampleImg');
    const hasImg = hasReal || hasSample;
    const thumb = hasImg ? this.getSlotDisplayThumb(s, sl) : { src: '', key: '' };
    const thumbKey = thumb.key;
    const displaySrc = thumb.src;
    const numStr = '#' + String(sl.idx).padStart(3, '0');
    const borderCls = unlocked
      ? (sl.rarity === 'SIGN' ? 'pc-sign-border' : sl.rarity === 'HOLO' ? 'pc-holo-border' : 'bg-zinc-900 p-[2px]')
      : 'bg-zinc-300 p-[2px]';
    const animCls = this.state.justUnlockedIdx === sl.idx ? 'pc-unlock-anim' : '';
    const qcOn = Boolean(this.state.quickCountMode);
    const clickHandler = qcOn ? `PCApp.quickAdjustSlotQty(${sl.idx}, 1)` : `PCApp.onSlotClick(${sl.idx})`;

    return `
      <div onclick="${clickHandler}" class="min-w-0 ${borderCls} ${animCls} ${qcOn ? 'pc-qc-slot-card' : ''} cursor-pointer active:scale-95 transition shadow-sm" style="border-radius:${cssRad};">
        <div class="w-full bg-zinc-900 overflow-hidden relative flex flex-col items-center justify-center" style="aspect-ratio:${spec.css}; border-radius:${cssRad};">
          ${displaySrc
            ? `<img src="${displaySrc}" data-pc-thumb-key="${this.esc(thumbKey)}" loading="lazy" class="w-full h-full object-cover ${unlocked ? '' : 'grayscale contrast-75 brightness-50 opacity-65'} pointer-events-none">`
            : `<div class="text-center px-1 space-y-1 pointer-events-none">
                 <span class="block text-sm opacity-75">${sl.wish ? '💖' : '🔒'}</span>
                 <span class="block text-[11px] font-black text-zinc-300 leading-none">${numStr}</span>
                 <span class="block text-[10px] font-bold text-zinc-500 leading-none">款式 ${this.esc(sl.variant)}</span>
               </div>`}
          ${qcOn
            ? `<div class="absolute top-1 left-1 flex flex-col items-start gap-0.5 pointer-events-none">
                 <span class="px-1.5 py-0.5 rounded bg-black/75 text-white text-[9px] font-black leading-none">${numStr}</span>
                 ${sl.qty > 0 ? `<span class="px-1.5 py-0.5 rounded-full bg-amber-300 border border-zinc-900 text-zinc-950 text-[9px] font-black leading-none">×${sl.qty}</span>` : ''}
               </div>`
            : `<span class="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/75 text-white text-[9px] font-black leading-none">${numStr}</span>`}
          ${(hasImg && !unlocked) ? `<span class="absolute inset-0 flex items-center justify-center text-lg pointer-events-none drop-shadow">${sl.wish ? '💖' : '🔒'}</span>` : ''}
          ${hasReal ? `<span class="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-emerald-400/95 text-zinc-950 text-[8px] font-black leading-none">真卡</span>` : ''}
          ${qcOn
            ? `<button type="button" onclick="event.stopPropagation(); PCApp.onSlotClick(${sl.idx})" class="pc-qc-pill pc-qc-inspect-pill" title="查看詳情">🔍</button>
               ${sl.qty > 0 ? `<button type="button" onclick="event.stopPropagation(); PCApp.quickAdjustSlotQty(${sl.idx}, -1)" class="pc-qc-pill pc-qc-minus-pill" title="數量減 1">－</button>` : ''}`
            : `${sl.qty > 1 ? `<span class="absolute top-1 right-1 px-1.5 py-0.5 rounded-full bg-amber-300 border border-zinc-900 text-zinc-950 text-[9px] font-black leading-none">×${sl.qty}</span>` : ''}
               ${(sl.wish && !unlocked) ? `<span class="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-pink-500 text-white text-[8px] font-black leading-none">求</span>` : ''}`}
        </div>
      </div>
    `;
  },

  // --------------------------------------------------------------------------
  // 單張小卡 3D 檢視、操作與資料筆記編輯（原生單次組裝）
  // --------------------------------------------------------------------------
  closeSlotModal() {
    document.getElementById('pcSlotModal')?.classList.add('hidden');
    this.state.openSlotIdx = -1;
    this.state.detailSide = 'front';
    this.state.detailExportOpen = false;
    this._set3DCardFace = null;
  },

  buildSlotPrimaryActionsHtml(s, slot, activeSide, exportOpen) {
    const isBack = activeSide === 'back';
    const hasReal = this.hasSlotImg(slot, 'realImg');
    const hasSample = this.hasSlotImg(slot, 'sampleImg');
    const hasBack = this.hasSlotImg(slot, 'realBackImg');
    const hasSeriesBack = this.hasSeriesImg(s, 'backImage');
    const hasFront = hasReal || hasSample;
    const hasAnyBack = hasBack || hasSeriesBack;
    const activeHasImg = isBack ? hasAnyBack : hasFront;
    const hasAnyDownload = hasFront || hasAnyBack;

    const scanBtn = isBack
      ? `<button type="button" onclick="PCApp.openCardScanner(${slot.idx}, 'back')" class="py-2.5 px-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-200 text-zinc-950 neo-btn font-black text-xs flex items-center justify-center gap-1 active:scale-95 whitespace-nowrap">✍️ ${hasBack ? '換獨立卡背' : '掃描獨立卡背'}</button>`
      : `<button type="button" onclick="PCApp.openCardScanner(${slot.idx}, 'front')" class="py-2.5 px-2 rounded-xl bg-gradient-to-r from-emerald-400 via-teal-400 to-sky-400 text-zinc-950 neo-btn font-black text-xs flex items-center justify-center gap-1 active:scale-95 whitespace-nowrap">📸 ${hasReal ? '換正面真卡' : '掃描正面真卡'}</button>`;

    const editBtn = activeHasImg
      ? `<button type="button" onclick="PCApp.editSavedSlotImage(${slot.idx}, '${activeSide}')" class="py-2.5 px-2 rounded-xl bg-amber-200 hover:bg-amber-300 text-zinc-950 neo-btn font-black text-xs flex items-center justify-center gap-1 active:scale-95 whitespace-nowrap">🎨 ${isBack ? '編輯背面調光' : '編輯正面調光'}</button>`
      : `<button type="button" disabled class="py-2.5 px-2 rounded-xl bg-zinc-100 border-2 border-zinc-300 text-zinc-400 font-black text-xs flex items-center justify-center gap-1 opacity-70 whitespace-nowrap">🎨 ${isBack ? '尚無背面圖片' : '尚無正面圖片'}</button>`;

    const aiBtn = activeHasImg
      ? `<button type="button" onclick="PCApp.openAiRemasterModal(${slot.idx}, '${activeSide}')" class="py-2.5 px-2 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 text-white neo-btn font-black text-xs flex items-center justify-center gap-1 active:scale-95 whitespace-nowrap">✨ ${isBack ? 'AI 背面高清化' : (slot.isAiHD ? 'AI 重新高清化' : 'AI 正面高清化')}</button>`
      : `<button type="button" disabled class="py-2.5 px-2 rounded-xl bg-zinc-100 border-2 border-zinc-300 text-zinc-400 font-black text-xs flex items-center justify-center gap-1 opacity-70 whitespace-nowrap">✨ ${isBack ? '先掃背面再修' : '先掃正面再修'}</button>`;

    const exportBtn = hasAnyDownload
      ? `<button type="button" id="pcSlotExportToggleBtn" onclick="PCApp.toggleSlotExportPanel()" class="py-2.5 px-2 rounded-xl ${exportOpen ? 'bg-sky-300' : 'bg-sky-100 hover:bg-sky-200'} text-blue-950 neo-btn font-black text-xs flex items-center justify-center gap-1 active:scale-95 whitespace-nowrap">⬇️ 下載／匯出 <span id="pcSlotExportCaret">${exportOpen ? '▴' : '▾'}</span></button>`
      : `<button type="button" disabled class="py-2.5 px-2 rounded-xl bg-zinc-100 border-2 border-zinc-300 text-zinc-400 font-black text-xs flex items-center justify-center gap-1 opacity-70 whitespace-nowrap">⬇️ 尚無可下載圖</button>`;

    return `${scanBtn}${editBtn}${aiBtn}${exportBtn}`;
  },

  setSlotDetailSide(side, opts = {}) {
    const s = this.getActiveSeries();
    const slot = s?.slots.find(x => x.idx === this.state.openSlotIdx);
    const targetSide = side === 'back' ? 'back' : 'front';
    const prevSide = this.state.detailSide || 'front';
    this.state.detailSide = targetSide;

    const frontBtn = document.getElementById('pcSlotSideFrontBtn');
    const backBtn = document.getElementById('pcSlotSideBackBtn');
    const setTabBtn = (btn, active) => {
      if (!btn) return;
      btn.classList.toggle('bg-indigo-600', active);
      btn.classList.toggle('text-white', active);
      btn.classList.toggle('shadow-sm', active);
      btn.classList.toggle('text-zinc-600', !active);
    };
    setTabBtn(frontBtn, targetSide === 'front');
    setTabBtn(backBtn, targetSide === 'back');

    const actionsWrap = document.getElementById('pcSlotPrimaryActions');
    if (actionsWrap && s && slot) {
      actionsWrap.innerHTML = this.buildSlotPrimaryActionsHtml(s, slot, targetSide, Boolean(this.state.detailExportOpen));
    }

    if (typeof this._set3DCardFace === 'function') {
      if (prevSide !== targetSide && !opts.silent && typeof window.triggerHaptic === 'function') {
        window.triggerHaptic(8);
      }
      this._set3DCardFace(targetSide === 'back', { immediate: Boolean(opts.immediate) });
    }
  },

  toggleSlotExportPanel(forceOpen) {
    const panel = document.getElementById('pcSlotExportPanel');
    const btn = document.getElementById('pcSlotExportToggleBtn');
    const caret = document.getElementById('pcSlotExportCaret');
    const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : !this.state.detailExportOpen;
    this.state.detailExportOpen = nextOpen;
    panel?.classList.toggle('hidden', !nextOpen);
    if (btn) {
      btn.classList.toggle('bg-sky-300', nextOpen);
      btn.classList.toggle('bg-sky-100', !nextOpen);
      btn.classList.toggle('hover:bg-sky-200', !nextOpen);
    }
    if (caret) caret.textContent = nextOpen ? '▴' : '▾';
  },

  captureOpenSlotDraft(slotIdx) {
    const modal = document.getElementById('pcSlotModal');
    const body = document.getElementById('pcSlotModalBody');
    const memberEl = document.getElementById('pcEditSlotMember');
    if (!modal || modal.classList.contains('hidden') || this.state.openSlotIdx !== slotIdx || !memberEl) {
      return null;
    }
    return {
      member: memberEl.value,
      variant: document.getElementById('pcEditSlotVariant')?.value ?? '',
      applyRow: Boolean(document.getElementById('pcEditSlotApplyRowCb')?.checked),
      acquiredDate: document.getElementById('pcEditSlotDate')?.value ?? '',
      note: document.getElementById('pcEditSlotNote')?.value ?? '',
      bodyScrollTop: body?.scrollTop || 0,
      modalScrollTop: modal.scrollTop || 0
    };
  },

  stepOpenSlot(delta) {
    const s = this.getActiveSeries();
    const slots = Array.isArray(s?.slots) ? s.slots : [];
    if (!s || !slots.length) return;
    const curPos = slots.findIndex(x => Number(x.idx) === Number(this.state.openSlotIdx));
    if (curPos < 0) return;
    const nextSlot = slots[curPos + Number(delta)];
    if (!nextSlot) return;

    const curSlot = slots[curPos];
    const preserved = this.captureOpenSlotDraft(curSlot.idx);
    const hasUnsavedDraft = Boolean(preserved && (
      preserved.member !== (curSlot.member || '') ||
      preserved.variant !== (curSlot.variant || '') ||
      preserved.applyRow ||
      preserved.acquiredDate !== (curSlot.acquiredDate || '') ||
      preserved.note !== (curSlot.note || '')
    ));
    if (hasUnsavedDraft && !confirm('有未儲存的修改，確定切換到其他小卡嗎？')) return;

    if (typeof window.triggerHaptic === 'function') window.triggerHaptic(8);
    this.onSlotClick(nextSlot.idx, { discardDraft: true });
  },

  onSlotClick(slotIdx, opts = {}) {
    const s = this.getActiveSeries();
    const slotPos = Array.isArray(s?.slots) ? s.slots.findIndex(x => x.idx === slotIdx) : -1;
    const slot = slotPos >= 0 ? s.slots[slotPos] : null;
    if (!s || !slot) return;
    const hasPrev = slotPos > 0;
    const hasNext = slotPos < s.slots.length - 1;

    const modal = document.getElementById('pcSlotModal');
    const body = document.getElementById('pcSlotModalBody');
    const isSameOpenSlot = Boolean(modal && !modal.classList.contains('hidden') && this.state.openSlotIdx === slotIdx);
    const preserved = opts?.discardDraft ? null : this.captureOpenSlotDraft(slotIdx);
    const prevBodyScroll = preserved ? preserved.bodyScrollTop : (isSameOpenSlot ? (body?.scrollTop || 0) : 0);
    const prevModalScroll = preserved ? preserved.modalScrollTop : (isSameOpenSlot ? (modal?.scrollTop || 0) : 0);

    const formMember = preserved ? preserved.member : (slot.member || '');
    const formVariant = preserved ? preserved.variant : (slot.variant || '');
    const formApplyRow = preserved ? preserved.applyRow : false;
    const formDate = preserved ? preserved.acquiredDate : (slot.acquiredDate || '');
    const formNote = preserved ? preserved.note : (slot.note || '');
    const hasUnsavedDraft = Boolean(preserved && (
      preserved.member !== (slot.member || '') ||
      preserved.variant !== (slot.variant || '') ||
      preserved.applyRow ||
      preserved.acquiredDate !== (slot.acquiredDate || '') ||
      preserved.note !== (slot.note || '')
    ));

    const spec = this.getSeriesRatioSpec(s);
    const frontRad = this.getSlotCssRadius(slot.radiusPct, s);
    const backRad = this.getSlotCssRadius(typeof slot.backRadiusPct === 'number' ? slot.backRadiusPct : s.backRadiusPct, s);
    const hasReal = this.hasSlotImg(slot, 'realImg');
    const hasSample = this.hasSlotImg(slot, 'sampleImg');
    const hasBack = this.hasSlotImg(slot, 'realBackImg');
    const hasSeriesBack = this.hasSeriesImg(s, 'backImage');
    const hasFront = hasReal || hasSample;
    const hasAnyBack = hasBack || hasSeriesBack;
    const hasPreAiReal = this.hasSlotImg(slot, 'preAiRealImg');
    const hasPreAiBack = this.hasSlotImg(slot, 'preAiBackImg');
    const imgSrc = slot.realImg || slot.sampleImg || (hasFront ? this.getSlotDisplayThumb(s, slot).src : '');
    const backSrc = slot.realBackImg || s.backImage || '';
    const numStr = '#' + String(slot.idx).padStart(3, '0');
    const isLocked = slot.qty === 0 && !hasReal;

    let activeSide;
    if (opts?.side === 'front' || opts?.side === 'back') activeSide = opts.side;
    else if (isSameOpenSlot && (this.state.detailSide === 'front' || this.state.detailSide === 'back')) activeSide = this.state.detailSide;
    else activeSide = (!hasFront && hasBack) ? 'back' : 'front';
    this.state.detailSide = activeSide;
    const isBackActive = activeSide === 'back';

    const exportOpen = isSameOpenSlot ? Boolean(this.state.detailExportOpen) : false;
    this.state.detailExportOpen = exportOpen;

    const borderCls = slot.qty > 0
      ? (slot.rarity === 'SIGN' ? 'pc-sign-border' : slot.rarity === 'HOLO' ? 'pc-holo-border' : 'bg-zinc-900 p-[2.5px]')
      : 'bg-zinc-400 p-[2.5px]';
    const foilHtml = slot.rarity === 'SIGN' ? '<div class="pc-sign-foil"></div>' : (slot.rarity === 'HOLO' ? '<div class="pc-holo-foil"></div>' : '');

    const exportPanelHtml = (hasFront || hasAnyBack) ? (hasFront ? `
      <div id="pcSlotExportPanel" class="${exportOpen ? '' : 'hidden '}rounded-xl border-2 border-cheki-dark bg-sky-50 p-2 grid ${hasAnyBack ? 'grid-cols-3' : 'grid-cols-2'} gap-1.5">
        <button type="button" onclick="PCApp.downloadSingleSlotImage(${slot.idx}, 'front')" class="py-2 px-1.5 rounded-xl bg-sky-100 hover:bg-sky-200 border-2 border-cheki-dark font-black text-[11px] text-blue-950 active:scale-95 whitespace-nowrap">
          ⬇️ ${hasReal ? '下載真卡' : '下載底圖'}
        </button>
        ${hasAnyBack ? `
          <button type="button" onclick="PCApp.downloadSingleSlotImage(${slot.idx}, 'back')" class="py-2 px-1.5 rounded-xl bg-white hover:bg-zinc-100 border-2 border-cheki-dark font-black text-[11px] text-zinc-800 active:scale-95 whitespace-nowrap">
            ⬇️ 下載背面
          </button>
        ` : ''}
        <button type="button" onclick="PCApp.downloadSlotShowcaseCard(${slot.idx})" class="py-2 px-1.5 rounded-xl bg-pink-100 hover:bg-pink-200 border-2 border-cheki-dark font-black text-[11px] text-pink-950 active:scale-95 whitespace-nowrap">
          🖼️ ${hasAnyBack ? '雙面紀念卡' : '收藏展示卡'}
        </button>
      </div>
    ` : `
      <div id="pcSlotExportPanel" class="${exportOpen ? '' : 'hidden '}rounded-xl border-2 border-cheki-dark bg-sky-50 p-2">
        <button type="button" onclick="PCApp.downloadSingleSlotImage(${slot.idx}, 'back')" class="w-full py-2 px-1.5 rounded-xl bg-sky-100 hover:bg-sky-200 border-2 border-cheki-dark font-black text-[11px] text-blue-950 active:scale-95 whitespace-nowrap">
          ⬇️ 下載背面圖片
        </button>
      </div>
    `) : '';

    const manageBtns = [];
    if (hasReal) {
      manageBtns.push({ onclick: `PCApp.clearSlotRealImg(${slot.idx})`, cls: 'bg-zinc-100 text-rose-700', label: '↩️ 恢復預覽底圖' });
    }
    if (!hasReal && hasBack) {
      manageBtns.push({ onclick: `PCApp.moveBackImgToFront(${slot.idx})`, cls: 'bg-indigo-100 text-indigo-900', label: '🔄 移作正面真卡' });
    }
    if (hasBack) {
      manageBtns.push({ onclick: `PCApp.clearSlotBackImg(${slot.idx})`, cls: 'bg-rose-50 text-rose-700', label: '🗑️ 移除獨立卡背' });
    }
    if (hasPreAiReal) {
      manageBtns.push({ onclick: `PCApp.undoSlotAiRemaster(${slot.idx}, 'front')`, cls: 'bg-amber-50 text-amber-900', label: '↩️ 還原正面 AI 前原圖' });
    }
    if (hasPreAiBack) {
      manageBtns.push({ onclick: `PCApp.undoSlotAiRemaster(${slot.idx}, 'back')`, cls: 'bg-amber-50 text-amber-900', label: '↩️ 還原背面 AI 前原圖' });
    }
    const moreManageHtml = manageBtns.length ? `
      <details id="pcSlotMoreManageDetails" class="pc-slot-more-details rounded-xl border-2 border-zinc-300 bg-zinc-50 px-2.5 py-1.5">
        <summary class="flex items-center justify-between text-[11px] font-black text-zinc-700 cursor-pointer select-none py-0.5">
          <span>⚙️ 更多管理與還原（${manageBtns.length} 項）</span>
          <span class="pc-more-chevron text-[10px] text-zinc-400">▾</span>
        </summary>
        <div class="grid ${manageBtns.length > 1 ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5 pt-2">
          ${manageBtns.map((b, i) => `
            <button type="button" onclick="${b.onclick}" class="py-1.5 px-2 rounded-xl border-2 border-cheki-dark font-black text-[11px] active:scale-95 ${b.cls}${manageBtns.length > 1 && manageBtns.length % 2 === 1 && i === manageBtns.length - 1 ? ' col-span-2' : ''}">
              ${b.label}
            </button>
          `).join('')}
        </div>
      </details>
    ` : '';

    body.innerHTML = `
      <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2 gap-1.5">
        <div class="min-w-0 pr-1 flex-1">
          <span class="text-[10px] font-black px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">${numStr} · 款式 ${this.esc(slot.variant)}</span>
          <h4 class="font-black text-base mt-0.5 truncate">${this.esc(slot.member)}</h4>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" id="pcSlotPrevBtn" onclick="PCApp.stepOpenSlot(-1)" ${hasPrev ? '' : 'disabled'} title="上一張" class="w-8 h-8 rounded-full bg-zinc-100 neo-btn font-black text-xs shrink-0 flex items-center justify-center ${hasPrev ? 'active:scale-95' : 'opacity-40'}">◀</button>
          <button type="button" id="pcSlotNextBtn" onclick="PCApp.stepOpenSlot(1)" ${hasNext ? '' : 'disabled'} title="下一張" class="w-8 h-8 rounded-full bg-zinc-100 neo-btn font-black text-xs shrink-0 flex items-center justify-center ${hasNext ? 'active:scale-95' : 'opacity-40'}">▶</button>
          <button type="button" onclick="PCApp.closeSlotModal()" class="w-8 h-8 rounded-full bg-pink-100 neo-btn font-black text-sm shrink-0">✕</button>
        </div>
      </div>

      <!-- 3D 全息傾斜與翻面舞台 -->
      <div id="pc3DTiltWrap" class="pc-3d-wrap py-1 flex flex-col items-center">
        <div id="pc3DCardInner" class="pc-3d-card relative w-48 cursor-grab active:cursor-grabbing" style="aspect-ratio:${spec.css};${isBackActive ? ' transform:rotateX(0deg) rotateY(180deg);' : ''}">
          <div class="pc-3d-face pc-3d-front absolute inset-0 ${borderCls} shadow-2xl" style="border-radius:${frontRad}; opacity:${isBackActive ? '0' : '1'};">
            <div class="w-full h-full overflow-hidden bg-zinc-900 relative flex items-center justify-center" style="border-radius:${frontRad};">
              ${imgSrc
                ? `<img src="${imgSrc}" draggable="false" class="w-full h-full object-cover pointer-events-none ${isLocked ? 'grayscale brightness-75 opacity-60' : ''}">`
                : `<span class="text-zinc-500 font-black text-sm">${numStr} 尚未墊底</span>`}
              ${foilHtml}
              <div class="pc-holo-glare"></div>
              ${hasReal ? `<span class="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-emerald-400 text-zinc-950 font-black text-[10px] shadow">✨ 實物真卡</span>` : ''}
            </div>
          </div>
          <div class="pc-3d-face pc-3d-back absolute inset-0 ${hasAnyBack ? 'overflow-hidden shadow-2xl' : `${borderCls} shadow-2xl`}" style="border-radius:${backRad}; opacity:${isBackActive ? '1' : '0'};">
            ${backSrc
              ? `<div class="w-full h-full overflow-hidden relative flex items-center justify-center" style="border-radius:${backRad};"><img src="${backSrc}" draggable="false" class="w-full h-full object-cover pointer-events-none"><div class="pc-holo-glare"></div></div>`
              : (hasAnyBack
                ? `<div class="w-full h-full overflow-hidden bg-zinc-900 relative flex items-center justify-center p-3 text-center" style="border-radius:${backRad};"><span class="text-xs font-black text-zinc-300">⏳ 載入高清卡背中...</span></div>`
                : `<div class="w-full h-full overflow-hidden bg-gradient-to-br from-indigo-950 via-slate-900 to-zinc-950 relative flex flex-col items-center justify-center p-3 text-center" style="border-radius:${backRad};"><div class="text-3xl mb-1">🃏</div><p class="font-black text-xs text-sky-300">${this.esc(s.title)}</p><p class="text-[11px] font-bold text-zinc-400 mt-1">${numStr} · ${this.esc(slot.member)}</p><p class="text-[10px] text-zinc-500 mt-2">可於下方掃描獨立卡背<br>或設定系列共用卡背</p></div>`)}
          </div>
        </div>
        <div id="pcSlotSideSwitch" class="pc-side-switch inline-flex items-center p-1 rounded-full bg-zinc-100 border-2 border-cheki-dark mt-2.5 gap-1">
          <button type="button" id="pcSlotSideFrontBtn" onclick="PCApp.setSlotDetailSide('front')" class="px-3.5 py-1 rounded-full text-[11px] font-black transition active:scale-95 ${!isBackActive ? 'bg-indigo-600 text-white shadow-sm' : 'text-zinc-600'}">📸 正面</button>
          <button type="button" id="pcSlotSideBackBtn" onclick="PCApp.setSlotDetailSide('back')" class="px-3.5 py-1 rounded-full text-[11px] font-black transition active:scale-95 inline-flex items-center gap-1 ${isBackActive ? 'bg-indigo-600 text-white shadow-sm' : 'text-zinc-600'}">✍️ 背面${hasBack ? '<span class="pc-side-dot bg-emerald-400"></span>' : ''}</button>
        </div>
        <p class="text-[10px] font-bold text-zinc-400 mt-1">👆 拖曳 3D 賞閃膜 · 切換正／背面同步更新下方操作</p>
      </div>

      <!-- 掃描、調光、AI 高清與收合管理區 -->
      <div class="space-y-2">
        <div id="pcSlotPrimaryActions" class="grid grid-cols-2 gap-1.5">
          ${this.buildSlotPrimaryActionsHtml(s, slot, activeSide, exportOpen)}
        </div>
        ${exportPanelHtml}
        ${moreManageHtml}
      </div>

      <!-- 持有數量、求換標記與稀有度（緊湊版） -->
      <div class="pc-slot-panel rounded-2xl border-2 border-cheki-dark bg-white p-2.5 space-y-2 text-xs">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5">
            <span class="font-black text-[11px]">📦 持有</span>
            <button type="button" onclick="PCApp.adjustSlotQty(${slot.idx}, -1)" class="w-7 h-7 rounded-lg bg-zinc-100 neo-btn font-black text-sm flex items-center justify-center">－</button>
            <span class="font-black text-sm w-8 text-center text-cheki-accent">×${slot.qty}</span>
            <button type="button" onclick="PCApp.adjustSlotQty(${slot.idx}, 1)" class="w-7 h-7 rounded-lg bg-amber-200 neo-btn font-black text-sm flex items-center justify-center">＋</button>
          </div>
          <button type="button" onclick="PCApp.setSlotMeta(${slot.idx}, 'wish', ${!slot.wish})" class="px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark font-black text-[11px] active:scale-95 whitespace-nowrap ${slot.wish ? 'bg-pink-500 text-white' : 'bg-pink-50 text-pink-800'}">
            ${slot.wish ? '💖 優先求換中' : '🤍 標記求換'}
          </button>
        </div>
        <div class="grid grid-cols-3 gap-1.5">
          ${[['N', '🤍 普通卡'], ['HOLO', '🌈 全息閃'], ['SIGN', '✍️ 親簽金卡']].map(([rKey, rLab]) => `
            <button type="button" onclick="PCApp.setSlotMeta(${slot.idx}, 'rarity', '${rKey}')" class="py-1.5 rounded-xl border-2 border-cheki-dark font-black text-[11px] active:scale-95 ${slot.rarity === rKey ? 'bg-indigo-500 text-white' : 'bg-zinc-50'}">${rLab}</button>
          `).join('')}
        </div>
      </div>

      <!-- 小卡資料與筆記編輯區 -->
      <div class="pc-slot-panel rounded-2xl border-2 border-cheki-dark bg-white p-3 space-y-2 text-xs">
        <div class="flex items-center justify-between">
          <span class="font-black text-zinc-900">📝 編輯小卡資料與筆記</span>
          ${hasUnsavedDraft
            ? `<span id="pcSlotUnsavedBadge" class="text-[10px] font-black text-amber-800 bg-amber-100 border border-amber-400 px-1.5 py-0.5 rounded-full">⚠️ 有未儲存修改</span>`
            : (slot.note ? `<span class="text-[10px] font-bold text-emerald-700">✓ 已有筆記</span>` : '')}
        </div>
        <div class="grid grid-cols-2 gap-1.5">
          <div>
            <label class="text-[10px] font-black text-zinc-500 block mb-0.5">👤 成員名稱</label>
            <input id="pcEditSlotMember" type="text" value="${this.esc(formMember)}" class="w-full px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark bg-zinc-50 font-bold text-xs">
          </div>
          <div>
            <label class="text-[10px] font-black text-zinc-500 block mb-0.5">🏷️ 款式名稱</label>
            <input id="pcEditSlotVariant" type="text" value="${this.esc(formVariant)}" placeholder="例：A / 和服 / 親簽" class="w-full px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark bg-zinc-50 font-bold text-xs">
          </div>
        </div>
        <label class="flex items-center gap-1.5 text-[10px] font-bold text-zinc-600 cursor-pointer">
          <input id="pcEditSlotApplyRowCb" type="checkbox" ${formApplyRow ? 'checked' : ''} class="w-3.5 h-3.5 accent-indigo-600 rounded">
          <span>同時將此成員名稱套用至同排全部款式</span>
        </label>
        <div>
          <label class="text-[10px] font-black text-zinc-500 block mb-0.5">📅 入手日期（選填）</label>
          <input id="pcEditSlotDate" type="date" value="${this.esc(formDate)}" class="w-full px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark bg-zinc-50 font-black text-xs">
        </div>
        <div>
          <label class="text-[10px] font-black text-zinc-500 block mb-0.5">💬 小卡筆記（抽中經過 / 換卡對象 / 價格等）</label>
          <textarea id="pcEditSlotNote" rows="2" placeholder="寫低呢張小卡嘅回憶或購入紀錄..." class="w-full px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark bg-zinc-50 font-bold text-xs">${this.esc(formNote)}</textarea>
        </div>
        <button type="button" onclick="PCApp.saveSlotMetaEdit(${slot.idx})" class="w-full py-2 rounded-xl bg-indigo-600 text-white neo-btn font-black text-xs active:scale-95">💾 儲存小卡資料與筆記</button>
      </div>
    `;

    modal?.classList.remove('hidden');
    this.state.openSlotIdx = slot.idx;
    if (body) body.scrollTop = prevBodyScroll;
    if (modal) modal.scrollTop = prevModalScroll;
    if ((prevBodyScroll > 0 || prevModalScroll > 0) && typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        if (body) body.scrollTop = prevBodyScroll;
        if (modal) modal.scrollTop = prevModalScroll;
      });
    }
    this.bind3DTiltCard(slot.idx);

    const needsHydrate = Boolean(s._v2Split && (
      (hasReal && !slot.realImg) ||
      (hasSample && !slot.sampleImg) ||
      (hasBack && !slot.realBackImg) ||
      (hasSeriesBack && !s.backImage)
    ));
    if (needsHydrate && !opts._fromHydrate) {
      const reqSeriesId = s.id;
      const reqSlotIdx = slot.idx;
      this.hydrateSlotImages(s, reqSlotIdx).then((changed) => {
        const curModal = document.getElementById('pcSlotModal');
        if (changed && curModal && !curModal.classList.contains('hidden') &&
            this.state.activeSeriesId === reqSeriesId && this.state.openSlotIdx === reqSlotIdx) {
          this.onSlotClick(reqSlotIdx, { _fromHydrate: true });
        }
      }).catch(() => {});
    } else if (s._v2Split) {
      this.touchSlotLru(s.id, slot.idx);
    }
  },

  bind3DTiltCard(slotIdx) {
    const initialSide = this.state.detailSide || 'front';
    const shouldAutoFlip = this.state.autoFlipSlotOnce === slotIdx;
    if (shouldAutoFlip) this.state.autoFlipSlotOnce = -1;

    const card = document.getElementById('pc3DCardInner');
    if (!card) {
      this._set3DCardFace = null;
      return;
    }

    const faces = card.querySelectorAll('.pc-3d-face');
    let flipped = initialSide === 'back';
    let active = false;
    let flipTimer = null;

    const applyTransform = (rx, ry, px, py) => {
      card.style.transform = `rotateX(${rx.toFixed(1)}deg) rotateY(${((flipped ? 180 : 0) + ry).toFixed(1)}deg)`;
      card.style.setProperty?.('--px', `${px}%`);
      card.style.setProperty?.('--py', `${py}%`);
    };

    const setFace = (toBack, opts = {}) => {
      flipped = Boolean(toBack);
      if (flipTimer) {
        clearTimeout(flipTimer);
        flipTimer = null;
      }
      card.classList.remove('is-tilting');
      applyTransform(0, 0, 50, 50);
      if (opts.immediate) {
        if (faces[0]) faces[0].style.opacity = flipped ? '0' : '1';
        if (faces[1]) faces[1].style.opacity = flipped ? '1' : '0';
      } else {
        flipTimer = setTimeout(() => {
          flipTimer = null;
          if (faces[0]) faces[0].style.opacity = flipped ? '0' : '1';
          if (faces[1]) faces[1].style.opacity = flipped ? '1' : '0';
        }, 130);
      }
    };

    this._set3DCardFace = setFace;
    setFace(flipped, { immediate: true });

    if (shouldAutoFlip && !flipped) {
      setTimeout(() => this.setSlotDetailSide('back', { silent: true }), 160);
    }

    const onMove = (e) => {
      if (!active) return;
      const rect = card.getBoundingClientRect();
      const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
      applyTransform(-ny * 18, nx * 22, Math.round((nx + 1) * 50), Math.round((ny + 1) * 50));
    };

    card.onpointerdown = (e) => { active = true; card.classList.add('is-tilting'); card.setPointerCapture?.(e.pointerId); onMove(e); };
    card.onpointermove = onMove;
    const endTilt = () => { if (!active) return; active = false; card.classList.remove('is-tilting'); applyTransform(0, 0, 50, 50); };
    card.onpointerup = endTilt;
    card.onpointercancel = endTilt;
  },

  async adjustSlotQty(slotIdx, delta) {
    const s = this.getActiveSeries();
    const slot = s?.slots.find(x => x.idx === slotIdx);
    if (!slot) return;
    const prev = slot.qty || 0;
    slot.qty = Math.max(0, prev + delta);
    if (prev === 0 && slot.qty > 0) {
      slot.wish = false;
      this.state.justUnlockedIdx = slot.idx;
      if (typeof window.fireCheerConfetti === 'function') window.fireCheerConfetti();
    }
    const ok = await this.saveSeries(s, { metaOnly: true });
    if (!ok) {
      this.state.justUnlockedIdx = -1;
      await this.loadSeriesList();
    }
    this.onSlotClick(slotIdx);
    this.renderDex();
  },

  async setSlotMeta(slotIdx, key, val) {
    const s = this.getActiveSeries();
    const slot = s?.slots.find(x => x.idx === slotIdx);
    if (!slot) return;
    slot[key] = val;
    const ok = await this.saveSeries(s, { metaOnly: true });
    if (!ok) await this.loadSeriesList();
    this.onSlotClick(slotIdx);
    this.renderDex();
  },

  async saveSlotMetaEdit(slotIdx) {
    const s = this.getActiveSeries();
    const slot = s?.slots.find(x => x.idx === slotIdx);
    if (!s || !slot) return;
    const memberVal = (document.getElementById('pcEditSlotMember')?.value || '').trim();
    const variantVal = (document.getElementById('pcEditSlotVariant')?.value || '').trim();
    const applyRow = Boolean(document.getElementById('pcEditSlotApplyRowCb')?.checked);

    if (memberVal) {
      if (applyRow) {
        const cols = s.groupCols || 3;
        const gIdx = slot.groupIdx ?? Math.floor((slot.idx - 1) / cols);
        s.slots.forEach(x => { if ((x.groupIdx ?? Math.floor((x.idx - 1) / cols)) === gIdx) x.member = memberVal; });
      } else {
        slot.member = memberVal;
      }
    }
    if (variantVal) slot.variant = variantVal;
    slot.acquiredDate = (document.getElementById('pcEditSlotDate')?.value || '').trim();
    slot.note = (document.getElementById('pcEditSlotNote')?.value || '').trim();

    const ok = await this.saveSeries(s, { metaOnly: true });
    if (!ok) {
      await this.loadSeriesList();
      this.renderDex();
      return;
    }
    if (typeof window.showChekiToast === 'function') window.showChekiToast('✅ 已更新小卡資料與筆記！');
    this.onSlotClick(slotIdx, { discardDraft: true });
    this.renderDex();
  },

  async clearSlotRealImg(slotIdx) {
    const s = this.getActiveSeries();
    const slot = s?.slots.find(x => x.idx === slotIdx);
    if (!s || !slot || !confirm('確定移除此格實物真卡並恢復顯示預覽底圖嗎？')) return;
    await this.hydrateSlotImages(s, slotIdx);
    this.setSlotImgField(slot, 'realImg', '');
    this.setSlotImgField(slot, 'rawRectImg', '');
    this.setSlotImgField(slot, 'preAiRealImg', '');
    this.setSlotImgField(slot, 'scanSrcImg', '');
    delete slot.scanParams;
    delete slot.scanSyncedLen;
    slot.isAiHD = false;
    const ok = await this.saveSeries(s, { dirtySlotIdx: slot.idx });
    if (!ok) {
      await this.loadSeriesList();
      this.renderDex();
      return;
    }
    this.onSlotClick(slotIdx);
    this.renderDex();
  },

  async clearSlotBackImg(slotIdx) {
    const s = this.getActiveSeries();
    const slot = s?.slots.find(x => x.idx === slotIdx);
    if (!s || !slot || !this.hasSlotImg(slot, 'realBackImg') || !confirm('確定移除此格獨立背面圖片嗎？')) return;
    this.setSlotImgField(slot, 'realBackImg', '');
    this.setSlotImgField(slot, 'rawRectBackImg', '');
    this.setSlotImgField(slot, 'preAiBackImg', '');
    this.setSlotImgField(slot, 'scanSrcBackImg', '');
    delete slot.scanBackParams;
    delete slot.scanBackSyncedLen;
    delete slot.backRadiusPct;
    const ok = await this.saveSeries(s, { dirtySlotIdx: slot.idx });
    if (!ok) {
      await this.loadSeriesList();
      this.renderDex();
      return;
    }
    const hasFront = this.hasSlotImg(slot, 'realImg') || this.hasSlotImg(slot, 'sampleImg');
    this.onSlotClick(slotIdx, { side: hasFront ? 'front' : 'back' });
    this.renderDex();
    if (typeof window.showChekiToast === 'function') window.showChekiToast('🗑️ 已移除此格獨立背面圖片！');
  },

  async moveBackImgToFront(slotIdx) {
    const s = this.getActiveSeries();
    const slot = s?.slots.find(x => x.idx === slotIdx);
    if (!s || !slot || !this.hasSlotImg(slot, 'realBackImg')) return;
    await this.hydrateSlotImages(s, slotIdx);
    if (!slot.realBackImg) return;
    this.setSlotImgField(slot, 'realImg', slot.realBackImg);
    this.setSlotImgField(slot, 'realBackImg', '');
    this.setSlotImgField(slot, 'rawRectImg', '');
    this.setSlotImgField(slot, 'rawRectBackImg', '');
    if (slot.scanSrcBackImg && slot.scanBackParams) {
      this.setSlotImgField(slot, 'scanSrcImg', slot.scanSrcBackImg);
      slot.scanParams = slot.scanBackParams;
      slot.scanSyncedLen = slot.realImg.length;
    } else {
      this.setSlotImgField(slot, 'scanSrcImg', '');
      delete slot.scanParams;
      delete slot.scanSyncedLen;
    }
    this.setSlotImgField(slot, 'scanSrcBackImg', '');
    delete slot.scanBackParams;
    delete slot.scanBackSyncedLen;
    if (slot.preAiBackImg) {
      this.setSlotImgField(slot, 'preAiRealImg', slot.preAiBackImg);
      this.setSlotImgField(slot, 'preAiBackImg', '');
      slot.isAiHD = true;
    } else {
      this.setSlotImgField(slot, 'preAiRealImg', '');
      slot.isAiHD = false;
    }
    if (typeof slot.backRadiusPct === 'number') { slot.radiusPct = slot.backRadiusPct; delete slot.backRadiusPct; }
    if ((slot.qty || 0) === 0) {
      slot.qty = 1; slot.wish = false; this.state.justUnlockedIdx = slot.idx;
      if (typeof window.fireCheerConfetti === 'function') window.fireCheerConfetti();
    }
    const ok = await this.saveSeries(s, { dirtySlotIdx: slot.idx });
    if (!ok) {
      this.state.justUnlockedIdx = -1;
      await this.loadSeriesList();
      this.renderDex();
      return;
    }
    this.onSlotClick(slotIdx, { side: 'front' });
    this.renderDex();
    if (typeof window.showChekiToast === 'function') window.showChekiToast('✨ 已移至正面真卡並點亮圖鑑！');
  },

  async undoSlotAiRemaster(slotIdx, side = 'front') {
    const s = this.getActiveSeries();
    const slot = s?.slots.find(x => x.idx === slotIdx);
    if (!s || !slot) return;
    if (side === 'back') {
      if (!this.hasSlotImg(slot, 'preAiBackImg') || !confirm('確定還原背面至 AI 高清化之前的原始掃描圖嗎？')) return;
      await this.hydrateSlotImages(s, slotIdx);
      if (!slot.preAiBackImg) return;
      this.setSlotImgField(slot, 'realBackImg', slot.preAiBackImg);
      this.setSlotImgField(slot, 'preAiBackImg', '');
      this.setSlotImgField(slot, 'rawRectBackImg', '');
      if (slot.scanSrcBackImg) slot.scanBackSyncedLen = slot.realBackImg.length;
      this.state.autoFlipSlotOnce = slot.idx;
      const ok = await this.saveSeries(s, { dirtySlotIdx: slot.idx });
      if (!ok) {
        this.state.autoFlipSlotOnce = -1;
        await this.loadSeriesList();
        this.renderDex();
        return;
      }
      this.onSlotClick(slotIdx);
      this.renderDex();
      if (typeof window.showChekiToast === 'function') window.showChekiToast('↩️ 已還原背面至 AI 修圖前的原始圖！');
      return;
    }
    if (!this.hasSlotImg(slot, 'preAiRealImg') || !confirm('確定還原至 AI 高清化之前的原始掃描圖嗎？')) return;
    await this.hydrateSlotImages(s, slotIdx);
    if (!slot.preAiRealImg) return;
    this.setSlotImgField(slot, 'realImg', slot.preAiRealImg);
    this.setSlotImgField(slot, 'preAiRealImg', '');
    this.setSlotImgField(slot, 'rawRectImg', '');
    if (slot.scanSrcImg) slot.scanSyncedLen = slot.realImg.length;
    slot.isAiHD = false;
    const ok = await this.saveSeries(s, { dirtySlotIdx: slot.idx });
    if (!ok) {
      await this.loadSeriesList();
      this.renderDex();
      return;
    }
    this.onSlotClick(slotIdx);
    this.renderDex();
    if (typeof window.showChekiToast === 'function') window.showChekiToast('↩️ 已還原至 AI 修圖前的原始真卡！');
  },

  async start() {
    if (!this._boundPageHideCam && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      this._boundPageHideCam = true;
      window.addEventListener('pagehide', () => this.stopLiveCamera());
    }
    this.mountCoreUI();
    this.mountSlicerAndScannerUI?.();
    this.mountAiAndExportUI?.();
    await this.loadSeriesList();
    if (typeof window.onChekiPluginsReady === 'function') {
      window.onChekiPluginsReady(() => this.mountHeaderSwitchBtn());
    } else {
      this.mountHeaderSwitchBtn();
    }
    this.restorePendingCameraSession?.();
  }
};
// === [重構版 B 段貼在此行正下方] ===
// ============================================================================
// [B 段]：官方預覽圖防黏切格／手拉橙框網格 ＋ 即時鏡頭／四角透視掃描器（無損圓角）
// ============================================================================
Object.assign(PCApp, {
  liveCamStream: null,
  _liveCamReqSeq: 0,
  _scanRaf: null,
  _scanEnhanceTimer: null,

  slicer: {
    img: null,
    mode: 'grid', // 'auto' | 'grid'
    thresh: 212,
    trimPct: 1,
    boxes: [],
    gridBox: { x0: 0.05, y0: 0.05, x1: 0.95, y1: 0.95 },
    gapX: 1.5,
    gapY: 1.5,
    excludedKeys: new Set(),
    drag: { handle: null, startX: 0, startY: 0, moved: false }
  },

  scanner: {
    slotIdx: -1,
    targetSide: 'front', // 'front' | 'back' | 'seriesBack'
    ratioKey: '63x88',
    cropMode: 'quad',    // 'quad' | 'adjust'
    img: null,
    rawHiResImg: null,
    rawPreviewImg: null,
    hiResImg: null,
    previewImg: null,
    quadPts: [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }],
    quadRect: null,
    activeCorner: -1,
    scale: 1,
    ox: 0,
    oy: 0,
    rot: 0,
    fineRot: 0,
    deglare: 15,
    sharpen: 20,
    bright: 100,
    contrast: 104,
    radiusPct: 6
  },

  // --------------------------------------------------------------------------
  // 單次掛載切格器與掃描器 DOM（零重複覆寫）
  // --------------------------------------------------------------------------
  mountSlicerAndScannerUI() {
    if (document.getElementById('pcSlicerModal')) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <input id="pcSheetFileInput" type="file" accept="image/*" class="hidden" onchange="PCApp.handleSheetFile(event)">
      <input id="pcScanFileInput" type="file" accept="image/*" class="hidden" onchange="PCApp.handleScanFile(event)">
      <input id="pcScanCamInput" type="file" accept="image/*" capture="environment" class="hidden" onchange="PCApp.handleScanFile(event)">

      <!-- ✂️ 官方預覽圖精準切格器 -->
      <div id="pcSlicerModal" class="hidden fixed inset-0 z-[134] bg-black/85 flex items-center justify-center p-2.5 overflow-y-auto">
        <div class="bg-[#FFF9FB] w-full max-w-md rounded-3xl neo-box p-3.5 space-y-2.5 text-zinc-900 max-h-[94vh] overflow-y-auto">
          <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
            <div>
              <h3 class="font-black text-base leading-tight">✂️ 官方預覽圖精準切格墊底</h3>
              <p class="text-[10px] font-bold text-zinc-500">自動防黏排拆格 · 網格模式可手拉橙框對齊並點擊剔除空白格</p>
            </div>
            <button type="button" onclick="PCApp.closeSlicerModal()" class="w-8 h-8 rounded-full bg-pink-100 neo-btn font-black text-sm shrink-0">✕</button>
          </div>

          <div class="bg-zinc-900 rounded-2xl p-2 border-2 border-cheki-dark flex flex-col items-center">
            <div class="w-full max-h-[42vh] flex items-center justify-center overflow-hidden rounded-xl bg-zinc-950 relative">
              <canvas id="pcSlicerCanvas" class="hidden max-h-[42vh] max-w-full w-auto h-auto object-contain cursor-pointer" style="touch-action:none;"></canvas>
              <div id="pcSlicerEmptyHint" class="w-full py-10 px-4 text-center space-y-2">
                <p class="text-xs font-black text-zinc-300">尚未載入官方一覽圖</p>
                <button type="button" onclick="document.getElementById('pcSheetFileInput').click()" class="px-4 py-2 rounded-xl bg-sky-400 text-zinc-950 neo-btn text-xs font-black whitespace-nowrap">🖼️ 選擇官方預覽圖</button>
              </div>
            </div>
            <div class="w-full flex items-center justify-between mt-1.5 px-1 text-[11px] font-black gap-2">
              <span id="pcSlicerCountText" class="text-emerald-400 truncate">待選擇圖片...</span>
              <button type="button" onclick="document.getElementById('pcSheetFileInput').click()" class="text-sky-300 underline shrink-0">換另一張圖</button>
            </div>
          </div>

          <div class="rounded-2xl border-2 border-cheki-dark bg-white p-2.5 space-y-2 text-xs">
            <div class="grid grid-cols-2 gap-1.5">
              <button type="button" id="pcSliceModeGrid" onclick="PCApp.setSlicerMode('grid')" class="py-1.5 rounded-xl border-2 border-cheki-dark font-black">📐 手拉橙框網格</button>
              <button type="button" id="pcSliceModeAuto" onclick="PCApp.setSlicerMode('auto')" class="py-1.5 rounded-xl border-2 border-cheki-dark font-black">✨ 智能偵測</button>
            </div>

            <div id="pcSliceAutoInputs" class="hidden space-y-1.5 pt-0.5">
              <div class="flex items-center justify-between text-[11px] font-black">
                <span>🎯 去白底/水印靈敏度</span>
                <span id="pcSliceThreshVal" class="text-indigo-600">212</span>
              </div>
              <input id="pcSliceThreshSlider" type="range" min="170" max="242" value="212" oninput="PCApp.onSlicerParamChange()" class="w-full accent-indigo-600">
            </div>

            <div id="pcSliceGridInputs" class="space-y-2 pt-0.5">
              <div class="grid grid-cols-3 gap-1.5 items-end">
                <label class="font-black text-[11px]">橫排 (Rows)
                  <input id="pcSliceRowsInp" type="number" min="1" max="20" value="3" onchange="PCApp.buildGridBoxesFromRect(false)" class="mt-0.5 w-full px-2 py-1 rounded-lg border-2 border-cheki-dark bg-zinc-50 font-black">
                </label>
                <label class="font-black text-[11px]">直欄 (Cols)
                  <input id="pcSliceColsInp" type="number" min="1" max="20" value="9" onchange="PCApp.buildGridBoxesFromRect(false)" class="mt-0.5 w-full px-2 py-1 rounded-lg border-2 border-cheki-dark bg-zinc-50 font-black">
                </label>
                <button type="button" onclick="PCApp.autoFitGridOuterBox()" class="py-1.5 rounded-lg bg-amber-100 border-2 border-cheki-dark font-black text-[10px]">🎯 自動套框</button>
              </div>
              <p class="text-[10px] font-bold text-amber-700">💡 拖拉「🟠 橙色邊點」框住全部小卡，點綠格可剔除/恢復空白位</p>
            </div>

            <details id="pcSliceAdvancedDetails" class="pc-ai-collapse rounded-xl border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 text-xs">
              <summary class="font-black text-[11px] text-zinc-600 cursor-pointer select-none flex items-center justify-between gap-2">
                <span>🎛️ 進階格距與修邊微調</span>
                <span class="pc-more-chevron text-[10px] text-zinc-400 shrink-0">▾</span>
              </summary>
              <div class="pt-2 space-y-2">
                <div id="pcSliceGapWrap" class="grid grid-cols-2 gap-2">
                  <label class="font-black text-[10px]">
                    <div class="flex justify-between"><span>↔️ 左右格距</span><span id="pcSliceGapXVal" class="text-amber-600">1.5%</span></div>
                    <input id="pcSliceGapXSlider" type="range" min="0" max="14" step="0.5" value="1.5" oninput="PCApp.onGridGapChange()" class="w-full accent-amber-500">
                  </label>
                  <label class="font-black text-[10px]">
                    <div class="flex justify-between"><span>↕️ 上下格距</span><span id="pcSliceGapYVal" class="text-amber-600">1.5%</span></div>
                    <input id="pcSliceGapYSlider" type="range" min="0" max="14" step="0.5" value="1.5" oninput="PCApp.onGridGapChange()" class="w-full accent-amber-500">
                  </label>
                </div>
                <div class="space-y-1">
                  <div class="flex items-center justify-between text-[11px] font-black">
                    <span>✂️ 四邊內縮修邊（去掉細白/藍邊）</span>
                    <span id="pcSliceTrimVal" class="text-pink-600">1%</span>
                  </div>
                  <input id="pcSliceTrimSlider" type="range" min="0" max="6" step="0.5" value="1" oninput="PCApp.onSlicerParamChange()" class="w-full accent-pink-500">
                </div>
              </div>
            </details>
          </div>

          <div class="grid grid-cols-3 gap-1.5">
            <button type="button" onclick="PCApp.resetSlicerCurrentMode()" class="py-2.5 rounded-2xl bg-zinc-100 neo-btn font-black text-xs">🔄 重測</button>
            <button type="button" id="pcApplySliceBtn" onclick="PCApp.applySlicedSamplesToSeries()" class="col-span-2 py-2.5 rounded-2xl bg-cheki-accent text-white neo-btn font-black text-xs">✅ 裁切並填入圖鑑格</button>
          </div>
        </div>
      </div>

      <!-- 📸 實體小卡四角透視掃描與無損圓角編輯器 -->
      <div id="pcScanModal" class="hidden fixed inset-0 z-[136] bg-black/88 flex items-center justify-center p-2.5 overflow-y-auto">
        <div class="bg-[#FFF9FB] w-full max-w-md rounded-3xl neo-box p-3.5 space-y-2 text-zinc-900 max-h-[94vh] overflow-y-auto">
          <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
            <div>
              <h3 id="pcScanTitle" class="font-black text-base leading-tight">📸 掃描高清實物正面真卡</h3>
              <p class="text-[10px] font-bold text-zinc-500">手機鏡頭直拍 · 四角透視拉直 · 無損圓角與去反光</p>
            </div>
            <button type="button" onclick="PCApp.closeCardScanner()" class="w-8 h-8 rounded-full bg-pink-100 neo-btn font-black text-sm shrink-0">✕</button>
          </div>

          <!-- 正面 / 背面目標切換 -->
          <div id="pcScanSideSwitchBar" class="grid grid-cols-2 gap-1.5">
            <button type="button" id="pcSideBtnFront" onclick="PCApp.setScanTargetSide('front')" class="py-1.5 rounded-xl border-2 border-cheki-dark font-black text-xs transition">📸 存為正面真卡</button>
            <button type="button" id="pcSideBtnBack" onclick="PCApp.setScanTargetSide('back')" class="py-1.5 rounded-xl border-2 border-cheki-dark font-black text-xs transition">✍️ 存為獨立背面</button>
          </div>

          <!-- 比例與裁切模式切換（收合並即時顯示狀態） -->
          <details id="pcScanModeDetails" class="pc-ai-collapse rounded-xl border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 text-xs">
            <summary class="font-black text-[11px] text-zinc-600 cursor-pointer select-none flex items-center justify-between gap-2">
              <span id="pcScanModeSummaryText" class="truncate">📐 尺寸與模式：日系 63×88 · 四角裁切</span>
              <span class="pc-more-chevron text-[10px] text-zinc-400 shrink-0">▾</span>
            </summary>
            <div class="pt-2 space-y-1.5">
              <div class="grid grid-cols-3 gap-1">
                ${Object.entries(this.CARD_RATIOS).map(([k, info]) => `
                  <button type="button" id="pcRatioBtn_${k}" onclick="PCApp.setScanCardRatio('${k}')" class="py-1 rounded-xl border-2 border-cheki-dark font-black text-[10px] transition">${info.label}</button>
                `).join('')}
              </div>
              <div class="grid grid-cols-2 gap-1.5">
                <button type="button" id="pcModeBtnQuad" onclick="PCApp.setScanCropMode('quad')" class="py-1.5 rounded-xl border-2 border-cheki-dark font-black text-[11px] transition">📐 四角拉點裁切</button>
                <button type="button" id="pcModeBtnAdjust" onclick="PCApp.setScanCropMode('adjust')" class="py-1.5 rounded-xl border-2 border-cheki-dark font-black text-[11px] transition">🔎 拖曳縮放預覽</button>
              </div>
            </div>
          </details>

          <!-- 鏡頭與畫布舞台（取消固定圓角遮罩，真實呈現 0%~15% 圓角） -->
          <div class="bg-zinc-950 rounded-2xl p-2.5 border-2 border-cheki-dark flex flex-col items-center space-y-2">
            <div id="pcLiveCamWrap" class="hidden relative w-52 rounded-xl overflow-hidden border-2 border-emerald-400 shadow-2xl bg-black" style="aspect-ratio:63/88;">
              <video id="pcLiveCamVideo" autoplay playsinline muted class="w-full h-full object-cover"></video>
              <div class="absolute inset-1.5 border-2 border-dashed border-emerald-300/90 rounded-xl pointer-events-none"></div>
              <span class="absolute top-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-black/65 text-emerald-300 text-[10px] font-black whitespace-nowrap">將小卡放進綠框內拍攝</span>
              <div class="absolute bottom-2 inset-x-0 flex items-center justify-center gap-2">
                <button type="button" onclick="PCApp.captureLiveCameraFrame()" class="px-4 py-1.5 rounded-full bg-rose-500 text-white border-2 border-white font-black text-xs shadow-lg active:scale-95">🔴 拍攝</button>
                <button type="button" onclick="PCApp.stopLiveCamera()" class="px-2.5 py-1.5 rounded-full bg-zinc-900/80 text-white border border-white/40 font-black text-[11px]">✕</button>
              </div>
            </div>

            <canvas id="pcScanCanvas" width="315" height="440" class="w-48 cursor-grab active:cursor-grabbing shadow-2xl" style="touch-action:none; background:transparent; border-radius:0px;"></canvas>

            <div id="pcQuadActionRow" class="hidden w-full space-y-1">
              <p class="text-[10px] font-bold text-emerald-300 text-center">👆 拖拉 4 隻綠點對準小卡四角（自動顯示局部放大鏡）</p>
              <button type="button" onclick="PCApp.confirmQuadPerspectiveCrop()" class="w-full py-2 rounded-xl bg-emerald-400 text-zinc-950 font-black text-xs shadow active:scale-95">
                ✂️ 確認四角拉直並檢視圓角效果
              </button>
            </div>

            <div class="grid grid-cols-2 gap-1.5 w-full">
              <button type="button" onclick="PCApp.triggerSystemCameraScan()" class="py-1.5 px-1.5 rounded-xl bg-amber-300 text-zinc-950 font-black text-[11px] active:scale-95">📱 系統相機拍照</button>
              <button type="button" onclick="document.getElementById('pcScanFileInput').click()" class="py-1.5 px-1.5 rounded-xl bg-sky-400 text-zinc-950 font-black text-[11px] active:scale-95">🖼️ 相簿選相</button>
            </div>
            <div class="flex items-center gap-1.5 flex-wrap justify-center">
              <button type="button" onclick="PCApp.startLiveCamera()" class="px-2.5 py-1 rounded-xl bg-white/15 text-white font-black text-[11px] active:scale-95">📷 網頁鏡頭</button>
              <button type="button" onclick="PCApp.rotateScanImg()" class="px-2.5 py-1 rounded-xl bg-white/15 text-white font-black text-[11px]">🔄 旋轉 90°</button>
              <button type="button" onclick="PCApp.resetScanTransform()" class="px-2.5 py-1 rounded-xl bg-white/15 text-white font-black text-[11px]">🎯 重置對位</button>
              <button type="button" id="pcFixOldCornerBtn" onclick="PCApp.nudgeZoomToRemoveOldCorners()" class="hidden px-2.5 py-1 rounded-xl bg-amber-300 text-zinc-950 font-black text-[11px] active:scale-95">🩹 清舊黑角</button>
            </div>
          </div>

          <!-- 濾鏡、微調與無損圓角滑桿 -->
          <div class="rounded-2xl border-2 border-cheki-dark bg-white p-2.5 space-y-2 text-[11px] font-black">
            <label id="pcScanZoomWrap" class="block">
              <div class="flex justify-between"><span>🔎 縮放比例（支援雙指縮放）</span><span id="pcScanZoomVal" class="text-indigo-600">100%</span></div>
              <input id="pcScanZoom" type="range" min="50" max="260" value="100" oninput="PCApp.onScanSlider()" class="w-full accent-indigo-600">
            </label>
            <div class="grid grid-cols-2 gap-2">
              <label class="block">
                <div class="flex justify-between"><span>☀️ 亮度</span><span id="pcScanBrightVal" class="text-amber-600">100%</span></div>
                <input id="pcScanBright" type="range" min="75" max="130" value="100" oninput="PCApp.onScanSlider()" class="w-full accent-amber-500">
              </label>
              <label class="block">
                <div class="flex justify-between"><span>⭕ 圓角弧度</span><span id="pcScanRadiusVal" class="text-emerald-600">6%</span></div>
                <input id="pcScanRadius" type="range" min="0" max="15" step="1" value="6" oninput="PCApp.onScanSlider()" class="w-full accent-emerald-500">
              </label>
            </div>
            <details id="pcScanAdvancedSliders" class="pc-ai-collapse rounded-xl border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 text-xs">
              <summary class="font-black text-[11px] text-zinc-600 cursor-pointer select-none flex items-center justify-between gap-2">
                <span>🎛️ 進階調光・銳化・水平校正</span>
                <span class="pc-more-chevron text-[10px] text-zinc-400 shrink-0">▾</span>
              </summary>
              <div class="pt-2 space-y-1.5 text-[11px] font-black">
                <label id="pcScanFineRotWrap" class="block">
                  <div class="flex justify-between"><span>📐 微角度水平校正</span><span id="pcScanFineRotVal" class="text-teal-600">0°</span></div>
                  <input id="pcScanFineRot" type="range" min="-15" max="15" step="0.5" value="0" oninput="PCApp.onScanSlider()" class="w-full accent-teal-500">
                </label>
                <div class="grid grid-cols-2 gap-2">
                  <label class="block">
                    <div class="flex justify-between"><span>✨ 去反光</span><span id="pcScanDeglareVal" class="text-sky-600">15</span></div>
                    <input id="pcScanDeglare" type="range" min="0" max="100" value="15" oninput="PCApp.onScanSlider()" class="w-full accent-sky-500">
                  </label>
                  <label class="block">
                    <div class="flex justify-between"><span>🔪 清晰銳化</span><span id="pcScanSharpenVal" class="text-pink-600">20</span></div>
                    <input id="pcScanSharpen" type="range" min="0" max="100" value="20" oninput="PCApp.onScanSlider()" class="w-full accent-pink-500">
                  </label>
                </div>
              </div>
            </details>
          </div>

          <button type="button" id="pcScanSaveSubmitBtn" onclick="PCApp.saveScannedCard()" class="w-full py-3 rounded-2xl bg-cheki-accent text-white neo-btn font-black text-xs active:scale-95">
            ✨ 儲存正面真卡並點亮圖鑑
          </button>
          <button type="button" id="pcScanSaveNextBtn" onclick="PCApp.saveScannedCard({ scanNext: true })" class="hidden w-full py-2.5 rounded-2xl bg-emerald-400 text-zinc-950 neo-btn font-black text-xs active:scale-95">
            ${this.esc(this.tr('pc.saveAndScanNext', '⏭️ 儲存並掃下一張'))}
          </button>
          <div class="text-center pt-0.5">
            <button type="button" onclick="PCApp.downloadCurrentScannerPreview()" class="px-3 py-1 rounded-full bg-zinc-100 hover:bg-zinc-200 border border-zinc-300 text-zinc-600 font-black text-[11px] active:scale-95">
              ⬇️ 直接下載目前裁切圖 (.png)
            </button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
    this.bindSlicerCanvasEvents();
    this.bindScannerCanvasEvents();
    this.updateSlicerModeButtons();
  },

  // --------------------------------------------------------------------------
  // 1. 官方預覽大圖切格引擎（智能防黏排 ＋ 手拉 8 點橙框網格）
  // --------------------------------------------------------------------------
  openSlicerModal() {
    const s = this.getActiveSeries();
    if (s) {
      const cols = Math.max(1, Math.min(20, Number(s.groupCols) || 3));
      const rows = Math.max(1, Math.min(20, Math.ceil((s.slots?.length || cols) / cols)));
      const colsInp = document.getElementById('pcSliceColsInp');
      const rowsInp = document.getElementById('pcSliceRowsInp');
      if (colsInp) colsInp.value = String(cols);
      if (rowsInp) rowsInp.value = String(rows);
    }
    this.updateSlicerModeButtons();
    const hasImg = Boolean(this.slicer.img);
    document.getElementById('pcSlicerCanvas')?.classList.toggle('hidden', !hasImg);
    document.getElementById('pcSlicerEmptyHint')?.classList.toggle('hidden', hasImg);
    document.getElementById('pcSlicerModal')?.classList.remove('hidden');
    if (!this.slicer.img) document.getElementById('pcSheetFileInput')?.click();
  },

  closeSlicerModal() { document.getElementById('pcSlicerModal')?.classList.add('hidden'); },

  setSlicerMode(m) {
    this.slicer.mode = m;
    this.updateSlicerModeButtons();
    if (this.slicer.img) this.recomputeSlicerBoxes();
  },

  updateSlicerModeButtons() {
    const isAuto = this.slicer.mode === 'auto';
    const bA = document.getElementById('pcSliceModeAuto');
    const bG = document.getElementById('pcSliceModeGrid');
    if (bA) bA.className = `py-1.5 rounded-xl border-2 border-cheki-dark font-black ${isAuto ? 'bg-indigo-600 text-white' : 'bg-zinc-100 text-zinc-700'}`;
    if (bG) bG.className = `py-1.5 rounded-xl border-2 border-cheki-dark font-black ${!isAuto ? 'bg-amber-400 text-zinc-950' : 'bg-zinc-100 text-zinc-700'}`;
    document.getElementById('pcSliceAutoInputs')?.classList.toggle('hidden', !isAuto);
    document.getElementById('pcSliceGridInputs')?.classList.toggle('hidden', isAuto);
    document.getElementById('pcSliceGapWrap')?.classList.toggle('hidden', isAuto);
  },

  onSlicerParamChange() {
    this.slicer.thresh = Number(document.getElementById('pcSliceThreshSlider')?.value || 212);
    this.slicer.trimPct = Number(document.getElementById('pcSliceTrimSlider')?.value ?? 1);
    const tv = document.getElementById('pcSliceThreshVal');
    const trv = document.getElementById('pcSliceTrimVal');
    if (tv) tv.textContent = String(this.slicer.thresh);
    if (trv) trv.textContent = `${this.slicer.trimPct}%`;
    if (this.slicer.img) {
      if (this.slicer.mode === 'grid') this.drawSlicerPreview();
      else this.recomputeSlicerBoxes();
    }
  },

  onGridGapChange() {
    this.slicer.gapX = Number(document.getElementById('pcSliceGapXSlider')?.value ?? 1.5);
    this.slicer.gapY = Number(document.getElementById('pcSliceGapYSlider')?.value ?? 1.5);
    const vx = document.getElementById('pcSliceGapXVal');
    const vy = document.getElementById('pcSliceGapYVal');
    if (vx) vx.textContent = `${this.slicer.gapX}%`;
    if (vy) vy.textContent = `${this.slicer.gapY}%`;
    if (this.slicer.img) this.buildGridBoxesFromRect(false);
  },

  resetSlicerCurrentMode() {
    this.slicer.excludedKeys.clear();
    if (this.slicer.mode === 'grid') this.autoFitGridOuterBox();
    else this.recomputeSlicerBoxes();
  },

  handleSheetFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const objUrl = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas');
      const s = Math.min(1, 2000 / Math.max(im.width, im.height));
      c.width = Math.round(im.width * s);
      c.height = Math.round(im.height * s);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(objUrl);
      this.slicer.img = c;
      this.slicer.excludedKeys.clear();
      document.getElementById('pcSlicerEmptyHint')?.classList.add('hidden');
      document.getElementById('pcSlicerCanvas')?.classList.remove('hidden');
      this.recomputeSlicerBoxes();
    };
    im.onerror = () => URL.revokeObjectURL(objUrl);
    im.src = objUrl;
  },

  computeSlicerMask(img, thresh) {
    const maxDim = 680;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const off = document.createElement('canvas');
    off.width = w; off.height = h;
    const ctx = off.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;

    const satThresh = Math.max(16, Math.round((255 - thresh) * 0.55));
    const mask = new Uint8Array(w * h);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      const lum = (r + g + b) / 3;
      if (sat <= 14 && lum >= Math.min(thresh, 168)) continue; // 過濾中性淺灰 SAMPLE 浮水印
      if (lum < thresh || sat > satThresh) mask[p] = 1;
    }
    return { w, h, mask };
  },

  autoFitGridOuterBox() {
    const img = this.slicer.img;
    if (!img) return;
    const { w, h, mask } = this.computeSlicerMask(img, this.slicer.thresh || 212);
    const rowProj = new Float32Array(h), colProj = new Float32Array(w);
    for (let y = 0; y < h; y++) {
      let rc = 0, off = y * w;
      for (let x = 0; x < w; x++) if (mask[off + x]) { rc++; colProj[x]++; }
      rowProj[y] = rc / w;
    }
    for (let x = 0; x < w; x++) colProj[x] /= h;

    let minY = 0, maxY = h - 1, minX = 0, maxX = w - 1;
    while (minY < h - 1 && rowProj[minY] < 0.03) minY++;
    while (maxY > minY && rowProj[maxY] < 0.03) maxY--;
    while (minX < w - 1 && colProj[minX] < 0.03) minX++;
    while (maxX > minX && colProj[maxX] < 0.03) maxX--;

    this.slicer.gridBox = (maxX - minX < w * 0.1 || maxY - minY < h * 0.1)
      ? { x0: 0.05, y0: 0.05, x1: 0.95, y1: 0.95 }
      : { x0: minX / w, y0: minY / h, x1: (maxX + 1) / w, y1: (maxY + 1) / h };
    this.buildGridBoxesFromRect(true);
  },

  buildGridBoxesFromRect(autoSkipEmpty = false) {
    const img = this.slicer.img;
    if (!img) return;
    const rows = Math.max(1, Math.min(20, Number(document.getElementById('pcSliceRowsInp')?.value) || 3));
    const cols = Math.max(1, Math.min(20, Number(document.getElementById('pcSliceColsInp')?.value) || 9));
    const gb = this.slicer.gridBox;
    const cellW = Math.max(0.05, gb.x1 - gb.x0) / cols;
    const cellH = Math.max(0.05, gb.y1 - gb.y0) / rows;
    const gx = cellW * (this.slicer.gapX / 100);
    const gy = cellH * (this.slicer.gapY / 100);

    let maskInfo = null;
    if (autoSkipEmpty) {
      maskInfo = this.computeSlicerMask(img, this.slicer.thresh || 212);
      this.slicer.excludedKeys.clear();
    }

    const boxes = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const rx = gb.x0 + c * cellW + gx / 2;
        const ry = gb.y0 + r * cellH + gy / 2;
        const rw = Math.max(0.01, cellW - gx);
        const rh = Math.max(0.01, cellH - gy);
        const key = `${r}_${c}`;
        if (autoSkipEmpty && maskInfo) {
          const x0 = Math.max(0, Math.floor(rx * maskInfo.w)), y0 = Math.max(0, Math.floor(ry * maskInfo.h));
          const x1 = Math.min(maskInfo.w, Math.ceil((rx + rw) * maskInfo.w)), y1 = Math.min(maskInfo.h, Math.ceil((ry + rh) * maskInfo.h));
          let fg = 0, area = Math.max(1, (x1 - x0) * (y1 - y0));
          for (let y = y0; y < y1; y++) {
            const off = y * maskInfo.w;
            for (let x = x0; x < x1; x++) if (maskInfo.mask[off + x]) fg++;
          }
          if (fg / area < 0.14) this.slicer.excludedKeys.add(key);
        }
        boxes.push({ rx, ry, rw, rh, gridKey: key, excluded: this.slicer.excludedKeys.has(key) });
      }
    }
    this.slicer.boxes = boxes;
    this.drawSlicerPreview();
  },

  recomputeSlicerBoxes() {
    const img = this.slicer.img;
    if (!img) return;
    if (this.slicer.mode === 'grid') return this.autoFitGridOuterBox();

    const { w, h, mask } = this.computeSlicerMask(img, this.slicer.thresh || 212);
    const getDensity = (x0, y0, x1, y1) => {
      let c = 0, tot = Math.max(1, (x1 - x0) * (y1 - y0));
      for (let y = y0; y < y1; y++) {
        const off = y * w;
        for (let x = x0; x < x1; x++) if (mask[off + x]) c++;
      }
      return c / tot;
    };

    const rowProj = new Float32Array(h);
    let peakRow = 0;
    for (let y = 0; y < h; y++) {
      let cnt = 0, off = y * w;
      for (let x = 0; x < w; x++) if (mask[off + x]) cnt++;
      rowProj[y] = cnt / w;
      if (rowProj[y] > peakRow) peakRow = rowProj[y];
    }

    const rowCut = Math.max(0.028, peakRow * 0.15);
    const rawBands = [];
    let inB = false, bStart = 0;
    for (let y = 0; y < h; y++) {
      if (rowProj[y] > rowCut) { if (!inB) { inB = true; bStart = y; } }
      else if (inB) { if (y - bStart >= h * 0.05) rawBands.push([bStart, y]); inB = false; }
    }
    if (inB && h - bStart >= h * 0.05) rawBands.push([bStart, h]);

    const rowBands = [];
    const minBandH = rawBands.length > 0 ? Math.min(...rawBands.map(b => b[1] - b[0])) : 0;
    rawBands.forEach(([y0, y1]) => {
      const bh = y1 - y0;
      if (minBandH > 0 && bh > minBandH * 1.65) {
        const nSplit = Math.max(2, Math.round(bh / minBandH));
        const cuts = [y0];
        for (let k = 1; k < nSplit; k++) {
          const target = Math.round(y0 + (bh * k) / nSplit);
          const win = Math.max(4, Math.round(bh * 0.08));
          let bestY = target, bestVal = Infinity;
          for (let yy = Math.max(y0 + 4, target - win); yy <= Math.min(y1 - 4, target + win); yy++) {
            if (rowProj[yy] < bestVal) { bestVal = rowProj[yy]; bestY = yy; }
          }
          cuts.push(bestY);
        }
        cuts.push(y1);
        for (let k = 0; k < cuts.length - 1; k++) {
          if (cuts[k + 1] - cuts[k] >= h * 0.04) rowBands.push([cuts[k], cuts[k + 1]]);
        }
      } else {
        rowBands.push([y0, y1]);
      }
    });

    const finalBoxes = [];
    rowBands.forEach(([y0, y1]) => {
      const bh = y1 - y0;
      const colProj = new Float32Array(w);
      let peakCol = 0;
      for (let x = 0; x < w; x++) {
        let cnt = 0;
        for (let y = y0; y < y1; y++) if (mask[y * w + x]) cnt++;
        colProj[x] = cnt / Math.max(1, bh);
        if (colProj[x] > peakCol) peakCol = colProj[x];
      }
      const colCut = Math.max(0.08, peakCol * 0.14);
      const segs = [];
      let inS = false, sStart = 0;
      for (let x = 0; x < w; x++) {
        if (colProj[x] > colCut) { if (!inS) { inS = true; sStart = x; } }
        else if (inS) { if (x - sStart >= Math.max(10, bh * 0.22)) segs.push([sStart, x]); inS = false; }
      }
      if (inS && w - sStart >= Math.max(10, bh * 0.22)) segs.push([sStart, w]);

      const rowCells = [];
      segs.forEach(([x0, x1]) => {
        const sw = x1 - x0;
        if (getDensity(x0, y0, x1, y1) < 0.18) return;
        const vSplits = (bh / sw > 2.25) ? Math.max(2, Math.round((bh / sw) / 1.54)) : 1;
        const effBh = bh / vSplits;
        const hSplits = (sw / effBh > 1.06) ? Math.max(2, Math.round((sw / effBh) / 0.65)) : 1;

        for (let vr = 0; vr < vSplits; vr++) {
          const sy0 = Math.round(y0 + vr * effBh), sy1 = Math.round(y0 + (vr + 1) * effBh);
          const subW = sw / hSplits;
          for (let hc = 0; hc < hSplits; hc++) {
            let sx0 = Math.round(x0 + hc * subW), sx1 = Math.round(x0 + (hc + 1) * subW);
            if (hSplits > 1 && hc > 0) {
              const win = Math.max(2, Math.round(subW * 0.08));
              let bestX = sx0, bestV = Infinity;
              for (let xx = Math.max(x0, sx0 - win); xx <= Math.min(x1, sx0 + win); xx++) {
                if (colProj[xx] < bestV) { bestV = colProj[xx]; bestX = xx; }
              }
              sx0 = bestX;
            }
            if (getDensity(sx0, sy0, sx1, sy1) >= 0.16) {
              rowCells.push({ vr, rx: sx0 / w, ry: sy0 / h, rw: (sx1 - sx0) / w, rh: (sy1 - sy0) / h, excluded: false });
            }
          }
        }
      });
      rowCells.sort((a, b) => (a.vr - b.vr) || (a.rx - b.rx));
      rowCells.forEach(c => finalBoxes.push(c));
    });

    this.slicer.boxes = finalBoxes;
    this.drawSlicerPreview();
  },

  drawSlicerPreview() {
    const img = this.slicer.img;
    const canvas = document.getElementById('pcSlicerCanvas');
    if (!img || !canvas) return;

    const scale = Math.min(1, 720 / img.width);
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const trim = this.slicer.trimPct / 100;
    let activeNum = 0;

    this.slicer.boxes.forEach((b) => {
      const x = (b.rx + b.rw * trim) * canvas.width;
      const y = (b.ry + b.rh * trim) * canvas.height;
      const bw = b.rw * (1 - trim * 2) * canvas.width;
      const bh = b.rh * (1 - trim * 2) * canvas.height;

      if (b.excluded) {
        ctx.fillStyle = 'rgba(244, 63, 94, 0.32)';
        ctx.fillRect(x, y, bw, bh);
        ctx.strokeStyle = '#F43F5E'; ctx.lineWidth = 2; ctx.strokeRect(x, y, bw, bh);
        ctx.fillStyle = '#FFFFFF'; ctx.font = '900 16px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('✕', x + bw / 2, y + bh / 2);
        ctx.textAlign = 'left';
        return;
      }

      activeNum++;
      ctx.strokeStyle = '#10B981';
      ctx.lineWidth = Math.max(2, Math.round(canvas.width / 260));
      ctx.strokeRect(x, y, bw, bh);
      ctx.fillStyle = 'rgba(16, 185, 129, 0.9)';
      ctx.fillRect(x, y, 28, 17);
      ctx.fillStyle = '#09090B'; ctx.font = '900 11px sans-serif'; ctx.textBaseline = 'middle';
      ctx.fillText(`#${activeNum}`, x + 3, y + 9);
    });

    if (this.slicer.mode === 'grid') {
      const gb = this.slicer.gridBox;
      const gx = gb.x0 * canvas.width, gy = gb.y0 * canvas.height;
      const gw = (gb.x1 - gb.x0) * canvas.width, gh = (gb.y1 - gb.y0) * canvas.height;
      ctx.save();
      ctx.strokeStyle = '#F97316'; ctx.lineWidth = 3; ctx.setLineDash([8, 5]);
      ctx.strokeRect(gx, gy, gw, gh);
      ctx.setLineDash([]);
      [
        [gx, gy], [gx + gw, gy], [gx, gy + gh], [gx + gw, gy + gh],
        [gx + gw / 2, gy], [gx + gw / 2, gy + gh], [gx, gy + gh / 2], [gx + gw, gy + gh / 2]
      ].forEach(([px, py]) => {
        ctx.beginPath(); ctx.arc(px, py, 8, 0, Math.PI * 2);
        ctx.fillStyle = '#F97316'; ctx.fill();
        ctx.lineWidth = 2.5; ctx.strokeStyle = '#FFFFFF'; ctx.stroke();
      });
      ctx.restore();
    }

    const cntEl = document.getElementById('pcSlicerCountText');
    const applyBtn = document.getElementById('pcApplySliceBtn');
    if (cntEl) cntEl.textContent = activeNum > 0
      ? `✅ 已鎖定 ${activeNum} 張小卡（點格仔可剔除/恢復）`
      : '⚠️ 尚未鎖定卡片，請切換「手拉橙框網格」或調高靈敏度';
    if (applyBtn) applyBtn.textContent = `✅ 裁切並填入圖鑑 (${activeNum} 張)`;
  },

  bindSlicerCanvasEvents() {
    const cv = document.getElementById('pcSlicerCanvas');
    if (!cv) return;
    const getRel = (e) => {
      const r = cv.getBoundingClientRect();
      return {
        rx: Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))),
        ry: Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)))
      };
    };

    cv.addEventListener('pointerdown', (e) => {
      if (!this.slicer.img) return;
      const { rx, ry } = getRel(e);
      this.slicer.drag = { handle: null, startX: e.clientX, startY: e.clientY, moved: false };
      if (this.slicer.mode === 'grid') {
        const gb = this.slicer.gridBox;
        const mx = (gb.x0 + gb.x1) / 2, my = (gb.y0 + gb.y1) / 2;
        let best = null, bestD = 0.068;
        [
          ['tl', gb.x0, gb.y0], ['tr', gb.x1, gb.y0], ['bl', gb.x0, gb.y1], ['br', gb.x1, gb.y1],
          ['t', mx, gb.y0], ['b', mx, gb.y1], ['l', gb.x0, my], ['r', gb.x1, my]
        ].forEach(([name, hx, hy]) => {
          const d = Math.hypot(rx - hx, ry - hy);
          if (d < bestD) { bestD = d; best = name; }
        });
        if (best) { this.slicer.drag.handle = best; cv.setPointerCapture?.(e.pointerId); e.preventDefault(); }
      }
    });

    cv.addEventListener('pointermove', (e) => {
      const dr = this.slicer.drag;
      if (!dr.handle) return;
      if (Math.hypot(e.clientX - dr.startX, e.clientY - dr.startY) > 4) dr.moved = true;
      const { rx, ry } = getRel(e);
      const gb = this.slicer.gridBox, h = dr.handle, minS = 0.08;
      if (h.includes('l')) gb.x0 = Math.min(gb.x1 - minS, rx);
      if (h.includes('r')) gb.x1 = Math.max(gb.x0 + minS, rx);
      if (h.includes('t')) gb.y0 = Math.min(gb.y1 - minS, ry);
      if (h.includes('b')) gb.y1 = Math.max(gb.y0 + minS, ry);
      this.buildGridBoxesFromRect(false);
      e.preventDefault();
    });

    cv.addEventListener('pointerup', (e) => {
      const wasDrag = this.slicer.drag.handle && this.slicer.drag.moved;
      this.slicer.drag.handle = null;
      if (wasDrag || !this.slicer.img) return;
      const { rx, ry } = getRel(e);
      const hit = this.slicer.boxes.find(b => rx >= b.rx && rx <= b.rx + b.rw && ry >= b.ry && ry <= b.ry + b.rh);
      if (hit) {
        hit.excluded = !hit.excluded;
        if (hit.gridKey) {
          if (hit.excluded) this.slicer.excludedKeys.add(hit.gridKey);
          else this.slicer.excludedKeys.delete(hit.gridKey);
        }
        if (typeof window.triggerHaptic === 'function') window.triggerHaptic(8);
        this.drawSlicerPreview();
      }
    });
  },

  async applySlicedSamplesToSeries() {
    const s = this.getActiveSeries();
    const img = this.slicer.img;
    const activeBoxes = this.slicer.boxes.filter(b => !b.excluded);
    if (!s || !img || activeBoxes.length === 0) return;

    const trim = this.slicer.trimPct / 100;
    const cols = s.groupCols || 3;
    const variants = ['A', 'B', 'C', 'D', 'E', 'F'];
    const cutCanvas = document.createElement('canvas');
    const cutCtx = cutCanvas.getContext('2d');

    activeBoxes.forEach((b, i) => {
      const sx = Math.max(0, Math.round((b.rx + b.rw * trim) * img.width));
      const sy = Math.max(0, Math.round((b.ry + b.rh * trim) * img.height));
      const sw = Math.max(10, Math.round(b.rw * (1 - trim * 2) * img.width));
      const sh = Math.max(10, Math.round(b.rh * (1 - trim * 2) * img.height));

      const outW = Math.min(360, sw);
      const outH = Math.round(outW * (sh / sw));
      cutCanvas.width = outW; cutCanvas.height = outH;
      cutCtx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
      const dataUrl = cutCanvas.toDataURL('image/jpeg', 0.85);

      if (!s.slots[i]) {
        const gIdx = Math.floor(i / cols);
        s.slots.push({
          idx: i + 1, groupIdx: gIdx, member: `成員 ${gIdx + 1}`,
          variant: variants[i % cols] || String((i % cols) + 1),
          sampleImg: dataUrl, realImg: '', realBackImg: '', qty: 0, wish: false, rarity: 'N', note: ''
        });
      } else {
        this.setSlotImgField(s.slots[i], 'sampleImg', dataUrl);
      }
    });

    await this.saveSeries(s);
    this.closeSlicerModal();
    this.renderDex();
    if (typeof window.triggerHaptic === 'function') window.triggerHaptic(15);
    if (typeof window.showChekiToast === 'function') window.showChekiToast(`✂️ 已精準切割並墊底 ${activeBoxes.length} 張預覽圖！`, 3500);
  },

 // --------------------------------------------------------------------------
  // 2. 四角透視真卡掃描器 ＋ 自動貼邊水平校正 ＋ 真・無損參數重編
  // --------------------------------------------------------------------------
  triggerSeriesBackUpload() {
    const s = this.getActiveSeries();
    if (this.hasSeriesImg(s, 'backImage')) return this.editSeriesBackImage();
    this.openCardScanner(-1, 'seriesBack');
  },

  openCardScanner(slotIdx, side = 'front') {
    this.stopLiveCamera();
    const s = this.getActiveSeries();
    const sc = this.scanner;

    sc.slotIdx = slotIdx;
    sc.targetSide = side;
    sc.ratioKey = this.getSeriesRatioKey(s);
    sc.cropMode = 'quad';
    sc.quadDirty = false;
    sc.img = null; sc.rawHiResImg = null; sc.rawPreviewImg = null; sc.hiResImg = null; sc.previewImg = null;
    sc.quadPts = [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }];
    sc.activeCorner = -1; sc.quadRect = null;
    sc.rot = 0; sc.fineRot = 0; sc.scale = 1; sc.ox = 0; sc.oy = 0;
    sc.deglare = 15; sc.sharpen = 20; sc.bright = 100; sc.radiusPct = 6;

    this.syncScannerSlidersDOM();
    document.getElementById('pcFixOldCornerBtn')?.classList.add('hidden');
    this.updateScannerControlsUI();
    this.applyCanvasBoxForCurrentMode();

    const cv = document.getElementById('pcScanCanvas');
    if (cv) {
      cv.classList.remove('hidden');
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#18181B';
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = '#A1A1AA';
      ctx.font = '900 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('請按下方「📱 系統相機拍照」', cv.width / 2, cv.height / 2 - 12);
      ctx.fillText('或「🖼️ 相簿選相」開始', cv.width / 2, cv.height / 2 + 16);
      ctx.textAlign = 'left';
    }
    document.getElementById('pcScanModal')?.classList.remove('hidden');
  },

  closeCardScanner() {
    this.stopLiveCamera();
    document.getElementById('pcScanModal')?.classList.add('hidden');
  },

  syncScannerSlidersDOM() {
    const sc = this.scanner;
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = String(v); };
    setVal('pcScanZoom', Math.round((sc.scale || 1) * 100));
    setVal('pcScanFineRot', sc.fineRot || 0);
    setVal('pcScanDeglare', sc.deglare ?? 0);
    setVal('pcScanSharpen', sc.sharpen ?? 0);
    setVal('pcScanBright', sc.bright ?? 100);
    setVal('pcScanRadius', sc.radiusPct ?? 6);
    this.updateScanLabels();
  },

  makeScaledCanvas(imgObj, maxEdge) {
    const s = Math.min(1, maxEdge / Math.max(imgObj.width, imgObj.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(imgObj.width * s));
    c.height = Math.max(1, Math.round(imgObj.height * s));
    c.getContext('2d').drawImage(imgObj, 0, 0, c.width, c.height);
    return c;
  },

  // 載入已保存的無損原圖與完整參數（支援重調水平角度、濾鏡與返回四角重裁）
  restoreLosslessSession(im, params, fallbackRadius = 6) {
    const sc = this.scanner;
    if (params?.ratioKey && this.CARD_RATIOS[params.ratioKey]) sc.ratioKey = params.ratioKey;
    const spec = this.CARD_RATIOS[sc.ratioKey || '63x88'] || this.CARD_RATIOS['63x88'];

    sc.rawHiResImg = this.makeScaledCanvas(im, 1500);
    sc.rawPreviewImg = this.makeScaledCanvas(im, 720);

    if (params && Array.isArray(params.quadPts) && params.quadPts.length === 4) {
      sc.quadPts = params.quadPts.map(p => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }));
      sc.hiResImg = this.warpQuadToCanvas(sc.rawHiResImg, sc.quadPts, spec.w, spec.h);
      sc.previewImg = this.warpQuadToCanvas(sc.rawPreviewImg, sc.quadPts, spec.preW, spec.preH);
      sc.img = sc.hiResImg;
      sc.scale = params.scale ?? 1;
      sc.ox = params.ox ?? 0;
      sc.oy = params.oy ?? 0;
      sc.rot = params.rot ?? 0;
      sc.fineRot = params.fineRot ?? 0;
      sc.deglare = params.deglare ?? 0;
      sc.sharpen = params.sharpen ?? 0;
      sc.bright = params.bright ?? 100;
      sc.radiusPct = typeof params.radiusPct === 'number' ? params.radiusPct : fallbackRadius;
    } else {
      // 兼容舊版已存圖或 AI 高清圖：將去反光與銳化歸零，避免二次疊加劣化
      sc.quadPts = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
      sc.hiResImg = sc.rawHiResImg;
      sc.previewImg = sc.rawPreviewImg;
      sc.img = sc.rawHiResImg;
      sc.scale = 1; sc.ox = 0; sc.oy = 0; sc.rot = 0; sc.fineRot = 0;
      sc.deglare = 0; sc.sharpen = 0; sc.bright = 100;
      sc.radiusPct = fallbackRadius;
    }

    sc.quadDirty = false;
    sc.cropMode = 'adjust';
    this.syncScannerSlidersDOM();
    this.updateScannerControlsUI();
    this.applyCanvasBoxForCurrentMode();
    this.scheduleScanRender(true);
  },

  findNextScanSlot(s, currentIdx, side = 'front') {
    const slots = Array.isArray(s?.slots) ? s.slots : [];
    if (!slots.length || side === 'seriesBack') return null;
    const isMissingTarget = (sl) => side === 'back' ? !this.hasSlotImg(sl, 'realBackImg') : !this.hasSlotImg(sl, 'realImg');
    const curPos = slots.findIndex(x => Number(x.idx) === Number(currentIdx));
    const start = curPos >= 0 ? curPos + 1 : 0;
    for (let offset = 0; offset < slots.length; offset++) {
      const idx = (start + offset) % slots.length;
      const cand = slots[idx];
      if (!cand || Number(cand.idx) === Number(currentIdx)) continue;
      if (isMissingTarget(cand)) return cand;
    }
    return null;
  },

  async editSeriesBackImage() {
    const s = this.getActiveSeries();
    if (!s || !this.hasSeriesImg(s, 'backImage')) return this.openCardScanner(-1, 'seriesBack');
    await this.hydrateSeriesBack(s);
    const hasLossless = Boolean(s.backScanSrcImg && s.backScanParams);
    const src = hasLossless ? s.backScanSrcImg : (s.backRawRectImg || s.backImage);
    const im = await this.loadImgAsync(src);
    if (!im) return this.openCardScanner(-1, 'seriesBack');

    this.openCardScanner(-1, 'seriesBack');
    this.restoreLosslessSession(im, hasLossless ? s.backScanParams : null, typeof s.backRadiusPct === 'number' ? s.backRadiusPct : 6);
  },

  async editSavedSlotImage(slotIdx, side = 'front') {
    const s = this.getActiveSeries();
    const slot = s?.slots.find(x => x.idx === slotIdx);
    if (!s || !slot) return;

    await this.hydrateSlotImages(s, slotIdx);

    const isBack = side === 'back';
    const hasLossless = isBack
      ? Boolean(slot.scanSrcBackImg && slot.scanBackParams && (!slot.scanBackSyncedLen || slot.scanBackSyncedLen === (slot.rawRectBackImg || slot.realBackImg || '').length))
      : Boolean(slot.scanSrcImg && slot.scanParams && !slot.isAiHD && (!slot.scanSyncedLen || slot.scanSyncedLen === (slot.rawRectImg || slot.realImg || '').length));

    const src = hasLossless
      ? (isBack ? slot.scanSrcBackImg : slot.scanSrcImg)
      : (isBack ? (slot.rawRectBackImg || slot.realBackImg || s.backImage) : (slot.rawRectImg || slot.realImg || slot.sampleImg));

    if (!src) return this.openCardScanner(slotIdx, side);
    const im = await this.loadImgAsync(src);
    if (!im) return alert('無法讀取已儲存的圖片，請重新選相！');

    const savedRad = isBack
      ? (typeof slot.backRadiusPct === 'number' ? slot.backRadiusPct : 6)
      : (typeof slot.radiusPct === 'number' ? slot.radiusPct : 6);

    this.openCardScanner(slotIdx, side);
    this.restoreLosslessSession(im, hasLossless ? (isBack ? slot.scanBackParams : slot.scanParams) : null, savedRad);
    document.getElementById('pcFixOldCornerBtn')?.classList.toggle('hidden', hasLossless);

    if (typeof window.showChekiToast === 'function') {
      window.showChekiToast(
        hasLossless
          ? '🎨 已還原無損原圖與上次角度設定，可隨時重調水平或切回四角重裁！'
          : '🎨 如舊存圖已有黑邊，可按「🩹 清舊黑角」放大推走或重選原相一次！',
        3000
      );
    }
  },

  nudgeZoomToRemoveOldCorners() {
    const sc = this.scanner;
    if (!sc.img) return;
    sc.scale = Math.min(2.6, Number(((sc.scale || 1) + 0.08).toFixed(2)));
    this.syncScannerSlidersDOM();
    this.scheduleScanRender(true);
    if (typeof window.showChekiToast === 'function') window.showChekiToast(`✨ 已放大至 ${Math.round(sc.scale * 100)}% 推走舊黑邊！`, 2200);
  },

  setScanTargetSide(side) {
    if (this.scanner.targetSide === 'seriesBack') return;
    this.scanner.targetSide = side;
    this.updateScannerControlsUI();
  },

  setScanCardRatio(ratioKey) {
    if (!this.CARD_RATIOS[ratioKey]) return;
    this.scanner.ratioKey = ratioKey;
    this.updateScannerControlsUI();
    this.applyCanvasBoxForCurrentMode();
    if (this.scanner.rawHiResImg) {
      if (this.scanner.cropMode === 'quad') this.renderQuadEditorCanvas();
      else this.confirmQuadPerspectiveCrop(true, true);
    }
  },

  setScanCropMode(mode) {
    const sc = this.scanner;
    if (mode === 'adjust' && sc.cropMode === 'quad' && sc.rawHiResImg) {
      // 若在四角模式未動過角點且已有拉直圖，保留原有水平角度與微調設定
      if (!sc.quadDirty && sc.hiResImg && sc.hiResImg !== sc.rawHiResImg) {
        sc.cropMode = 'adjust';
        this.updateScannerControlsUI();
        this.applyCanvasBoxForCurrentMode();
        this.scheduleScanRender(true);
        return;
      }
      return this.confirmQuadPerspectiveCrop(false, false);
    }
    sc.cropMode = mode;
    this.updateScannerControlsUI();
    this.applyCanvasBoxForCurrentMode();
    if (sc.rawPreviewImg && mode === 'quad') this.renderQuadEditorCanvas();
    else if (sc.img && mode === 'adjust') this.scheduleScanRender(true);
  },

  updateScannerControlsUI() {
    const sc = this.scanner;
    const side = sc.targetSide;
    const rKey = sc.ratioKey || '63x88';
    const spec = this.CARD_RATIOS[rKey] || this.CARD_RATIOS['63x88'];
    const isQuad = sc.cropMode === 'quad';

    document.getElementById('pcScanSideSwitchBar')?.classList.toggle('hidden', side === 'seriesBack');
    const bF = document.getElementById('pcSideBtnFront');
    const bB = document.getElementById('pcSideBtnBack');
    if (bF) bF.className = `py-1.5 rounded-xl border-2 border-cheki-dark font-black text-xs transition ${side === 'front' ? 'bg-emerald-400 text-zinc-950 shadow' : 'bg-zinc-100 text-zinc-500'}`;
    if (bB) bB.className = `py-1.5 rounded-xl border-2 border-cheki-dark font-black text-xs transition ${side === 'back' ? 'bg-amber-300 text-zinc-950 shadow' : 'bg-zinc-100 text-zinc-500'}`;

    const titleEl = document.getElementById('pcScanTitle');
    if (titleEl) {
      titleEl.textContent = side === 'seriesBack' ? '🎴 拍攝 / 設定系列共用卡背' : (side === 'back' ? '✍️ 掃描小卡獨立背面' : '📸 掃描高清實物正面真卡');
    }
    const saveBtn = document.getElementById('pcScanSaveSubmitBtn');
    if (saveBtn) {
      saveBtn.textContent = side === 'seriesBack' ? '✨ 儲存為系列共用卡背' : (side === 'back' ? '✨ 儲存至獨立背面（存後自動翻面）' : '✨ 儲存正面真卡並點亮圖鑑');
    }
    const saveNextBtn = document.getElementById('pcScanSaveNextBtn');
    if (saveNextBtn) {
      const nextSlot = side === 'seriesBack' ? null : this.findNextScanSlot(this.getActiveSeries(), sc.slotIdx, side);
      saveNextBtn.classList.toggle('hidden', !nextSlot);
      if (nextSlot) {
        saveNextBtn.textContent = `${this.tr('pc.saveAndScanNext', '⏭️ 儲存並掃下一張')} (#${String(nextSlot.idx).padStart(3, '0')})`;
      }
    }

    Object.keys(this.CARD_RATIOS).forEach(k => {
      const btn = document.getElementById(`pcRatioBtn_${k}`);
      if (btn) btn.className = `py-1 rounded-xl border-2 border-cheki-dark font-black text-[10px] transition ${k === rKey ? 'bg-indigo-600 text-white shadow' : 'bg-white text-zinc-700'}`;
    });

    const bQ = document.getElementById('pcModeBtnQuad');
    const bA = document.getElementById('pcModeBtnAdjust');
    if (bQ) bQ.className = `py-1.5 rounded-xl border-2 border-cheki-dark font-black text-[11px] transition ${isQuad ? 'bg-emerald-400 text-zinc-950 shadow' : 'bg-zinc-100 text-zinc-600'}`;
    if (bA) bA.className = `py-1.5 rounded-xl border-2 border-cheki-dark font-black text-[11px] transition ${!isQuad ? 'bg-sky-400 text-zinc-950 shadow' : 'bg-zinc-100 text-zinc-600'}`;

    document.getElementById('pcQuadActionRow')?.classList.toggle('hidden', !isQuad || !sc.rawPreviewImg);
    document.getElementById('pcScanZoomWrap')?.classList.toggle('hidden', isQuad);
    document.getElementById('pcScanFineRotWrap')?.classList.toggle('hidden', isQuad);

    const modeSummaryEl = document.getElementById('pcScanModeSummaryText');
    if (modeSummaryEl) {
      const cleanRatio = String(spec.label || '').replace(/^[^\w\u4e00-\u9fff]+/, '').trim();
      modeSummaryEl.textContent = `📐 尺寸與模式：${cleanRatio} · ${isQuad ? '四角裁切' : '拖曳縮放'}`;
    }

    const camWrap = document.getElementById('pcLiveCamWrap');
    if (camWrap) camWrap.style.aspectRatio = spec.css;
  },

  applyCanvasBoxForCurrentMode() {
    const cv = document.getElementById('pcScanCanvas');
    if (!cv) return;
    const sc = this.scanner;
    const spec = this.CARD_RATIOS[sc.ratioKey || '63x88'] || this.CARD_RATIOS['63x88'];

    if (sc.cropMode === 'quad' && sc.rawPreviewImg) {
      const im = sc.rawPreviewImg, pad = 22;
      const fit = Math.min((360 - pad * 2) / im.width, (440 - pad * 2) / im.height);
      const dw = Math.round(im.width * fit), dh = Math.round(im.height * fit);
      cv.width = dw + pad * 2; cv.height = dh + pad * 2;
      sc.quadRect = { x: pad, y: pad, w: dw, h: dh };
      const rawParentW = cv.parentElement?.clientWidth || 0;
      const maxCssW = rawParentW > 40
        ? Math.min(290, rawParentW - 20)
        : Math.min(290, Math.max(220, (window.innerWidth || 390) - 68));
      const maxCssH = Math.max(220, Math.round((window.innerHeight || 760) * 0.44));
      const cssScale = Math.min(maxCssW / cv.width, maxCssH / cv.height);
      const cssW = Math.max(1, Math.round(cv.width * cssScale));
      const cssH = Math.max(1, Math.round(cv.height * cssScale));
      cv.classList.remove('w-48');
      cv.style.width = `${cssW}px`;
      cv.style.height = `${cssH}px`;
      cv.style.maxWidth = '100%';
      cv.style.maxHeight = '';
      cv.style.aspectRatio = `${cv.width} / ${cv.height}`;
    } else {
      cv.width = spec.preW; cv.height = spec.preH;
      cv.classList.add('w-48');
      cv.style.width = '';
      cv.style.height = '';
      cv.style.maxWidth = '';
      cv.style.maxHeight = '';
      cv.style.aspectRatio = spec.css;
    }
  },

  loadSourceImageToScanner(imgObj, defaultMode = 'quad') {
    this.stopLiveCamera();
    const sc = this.scanner;
    sc.rawHiResImg = this.makeScaledCanvas(imgObj, 1500);
    sc.rawPreviewImg = this.makeScaledCanvas(imgObj, 720);
    sc.hiResImg = sc.rawHiResImg;
    sc.previewImg = sc.rawPreviewImg;
    sc.img = sc.rawHiResImg;
    sc.rot = 0; sc.fineRot = 0; sc.scale = 1; sc.ox = 0; sc.oy = 0;
    sc.deglare = 15; sc.sharpen = 20; sc.bright = 100;
    sc.quadPts = defaultMode === 'adjust'
      ? [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]
      : [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }];
    sc.quadDirty = defaultMode === 'quad';
    sc.cropMode = defaultMode;

    document.getElementById('pcFixOldCornerBtn')?.classList.add('hidden');
    this.syncScannerSlidersDOM();
    this.updateScannerControlsUI();
    this.applyCanvasBoxForCurrentMode();
    if (defaultMode === 'quad') this.renderQuadEditorCanvas();
    else this.scheduleScanRender(true);
  },

  loadDataUrlToScanner(dataUrl) {
    if (!dataUrl) return;
    this.stopLiveCamera();
    const im = new Image();
    im.onload = () => {
      this.loadSourceImageToScanner(im, 'quad');
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(10);
    };
    im.onerror = () => {
      const msg = typeof window.t === 'function' ? window.t('edit.photoDecodeError') : '❌ 無法讀取此相片格式，請再試一次！';
      if (typeof window.showChekiToast === 'function') window.showChekiToast(msg, 4000);
      else alert(msg);
    };
    im.src = dataUrl;
  },

  triggerSystemCameraScan() {
    window.savePendingCameraDraft?.('pc', {
      pcSeriesId: this.getActiveSeries()?.id || '',
      pcSlotIdx: this.scanner?.slotIdx ?? 0,
      pcTargetSide: this.scanner?.targetSide || 'front',
    });
    if (window.ChekiNative?.isNative?.() && typeof window.ChekiNative.captureCameraPhoto === 'function') {
      Promise.resolve(window.ChekiNative.captureCameraPhoto('pc'))
        .then((handled) => {
          if (!handled) document.getElementById('pcScanCamInput')?.click();
        })
        .catch(() => {
          document.getElementById('pcScanCamInput')?.click();
        });
      return;
    }
    document.getElementById('pcScanCamInput')?.click();
  },

  restorePendingCameraSession() {
    const draft = typeof window.readPendingCameraDraft === 'function' ? window.readPendingCameraDraft() : null;
    if (!draft || draft.context !== 'pc') return false;
    window.clearPendingCameraDraft?.();
    if (this.state?.mode !== 'pc' && typeof this.toggleMode === 'function') {
      this.toggleMode('pc');
    }
    const seriesArr = Array.isArray(this.state?.seriesList) && this.state.seriesList.length
      ? this.state.seriesList
      : (Array.isArray(this.state?.series) ? this.state.series : []);
    if (draft.pcSeriesId && seriesArr.some(s => s.id === draft.pcSeriesId)) {
      this.state.activeSeriesId = draft.pcSeriesId;
      try { localStorage.setItem('pc_active_series_id', draft.pcSeriesId); } catch (_) {}
    }
    this.openCardScanner(draft.pcSlotIdx ?? 0, draft.pcTargetSide || 'front');
    const restoredPhoto = window.__chekiRestoredCameraPhoto;
    if (restoredPhoto) {
      window.__chekiRestoredCameraPhoto = null;
      this.loadDataUrlToScanner(restoredPhoto);
      if (typeof window.showChekiToast === 'function') {
        window.showChekiToast(typeof window.t === 'function' ? window.t('edit.camPhotoRestoredToast') : '📸 已自動還原剛才拍攝的相片！', 4000);
      }
    } else if (typeof window.showChekiToast === 'function') {
      window.showChekiToast(
        typeof window.t === 'function' ? window.t('edit.camReloadRecoveredToast') : '🔄 系統相機剛才佔用過多記憶體令頁面重整，已自動幫你還原掃描視窗！',
        5500
      );
    }
    return true;
  },

  handleScanFile(e) {
    const inputEl = e?.target;
    const file = inputEl?.files?.[0];
    if (!file) return;
    window.clearPendingCameraDraft?.();
    this.stopLiveCamera();
    const objUrl = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      try {
        this.loadSourceImageToScanner(im, 'quad');
        if (typeof window.triggerHaptic === 'function') window.triggerHaptic(10);
      } finally {
        URL.revokeObjectURL(objUrl);
        if (inputEl) inputEl.value = '';
      }
    };
    im.onerror = () => {
      URL.revokeObjectURL(objUrl);
      if (inputEl) inputEl.value = '';
      const msg = typeof window.t === 'function' ? window.t('edit.photoDecodeError') : '❌ 無法讀取此相片格式，請再試一次！';
      if (typeof window.showChekiToast === 'function') window.showChekiToast(msg, 4000);
      else alert(msg);
    };
    im.src = objUrl;
  },

  async startLiveCamera() {
    if (!navigator.mediaDevices?.getUserMedia) return this.triggerSystemCameraScan();
    this.stopLiveCamera();
    const reqSeq = this._liveCamReqSeq;
    const isStale = () => {
      const m = document.getElementById('pcScanModal');
      return reqSeq !== this._liveCamReqSeq || !m || m.classList.contains('hidden');
    };
    const tiers = [
      { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false },
      { video: { facingMode: { ideal: 'environment' } }, audio: false },
      { video: true, audio: false }
    ];
    let stream = null;
    let lastErr = null;
    for (let i = 0; i < tiers.length; i++) {
      if (isStale()) return;
      try {
        stream = await navigator.mediaDevices.getUserMedia(tiers[i]);
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        if (!/OverconstrainedError|ConstraintNotSatisfiedError|TypeError/i.test(String(err?.name || ''))) {
          break;
        }
      }
    }
    if (!stream || lastErr) {
      if (!isStale()) {
        const msg = typeof window.t === 'function'
          ? window.t('edit.camPermDeniedToast')
          : '⚠️ 未取得相機權限，請於瀏覽器設定允許相機，或改用「🖼️ 相簿選相」。';
        if (typeof window.showChekiToast === 'function') window.showChekiToast(msg, 4500);
        else alert(msg);
      }
      return;
    }
    try {
      if (isStale()) {
        try { stream.getTracks().forEach(t => t.stop()); } catch (_) {}
        return;
      }
      const vid = document.getElementById('pcLiveCamVideo');
      if (!vid) {
        try { stream.getTracks().forEach(t => t.stop()); } catch (_) {}
        return;
      }
      this.liveCamStream = stream;
      vid.srcObject = stream;
      await vid.play();
      if (isStale() || this.liveCamStream !== stream) {
        try { stream.getTracks().forEach(t => t.stop()); } catch (_) {}
        if (this.liveCamStream === stream) this.liveCamStream = null;
        if (vid.srcObject === stream) vid.srcObject = null;
        return;
      }
      document.getElementById('pcLiveCamWrap')?.classList.remove('hidden');
      document.getElementById('pcScanCanvas')?.classList.add('hidden');
    } catch (_) {
      if (stream) {
        try { stream.getTracks().forEach(t => t.stop()); } catch (_) {}
        if (this.liveCamStream === stream) this.liveCamStream = null;
        const vid = document.getElementById('pcLiveCamVideo');
        if (vid && vid.srcObject === stream) vid.srcObject = null;
      }
      if (!isStale()) {
        const msg = typeof window.t === 'function'
          ? window.t('edit.camPermDeniedToast')
          : '⚠️ 無法啟動鏡頭畫面，請檢查相機權限或改用「🖼️ 相簿選相」。';
        if (typeof window.showChekiToast === 'function') window.showChekiToast(msg, 4500);
        else alert(msg);
      }
    }
  },

  stopLiveCamera() {
    this._liveCamReqSeq = (this._liveCamReqSeq || 0) + 1;
    if (this.liveCamStream) {
      this.liveCamStream.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
      this.liveCamStream = null;
    }
    const vid = document.getElementById('pcLiveCamVideo');
    if (vid) vid.srcObject = null;
    document.getElementById('pcLiveCamWrap')?.classList.add('hidden');
    document.getElementById('pcScanCanvas')?.classList.remove('hidden');
  },

  captureLiveCameraFrame() {
    const vid = document.getElementById('pcLiveCamVideo');
    if (!vid || !vid.videoWidth) return;
    const snap = document.createElement('canvas');
    const s = Math.min(1, 1400 / Math.max(vid.videoWidth, vid.videoHeight));
    snap.width = Math.round(vid.videoWidth * s);
    snap.height = Math.round(vid.videoHeight * s);
    snap.getContext('2d').drawImage(vid, 0, 0, snap.width, snap.height);

    this.stopLiveCamera();
    this.loadSourceImageToScanner(snap, 'quad');
    if (typeof window.triggerHaptic === 'function') window.triggerHaptic(14);
  },

  rotateScanImg() {
    const sc = this.scanner;
    if (sc.cropMode === 'quad' && sc.rawHiResImg) {
      const rot90 = (src) => {
        const c = document.createElement('canvas');
        c.width = src.height; c.height = src.width;
        const ctx = c.getContext('2d');
        ctx.translate(c.width / 2, c.height / 2); ctx.rotate(Math.PI / 2);
        ctx.drawImage(src, -src.width / 2, -src.height / 2);
        return c;
      };
      sc.rawHiResImg = rot90(sc.rawHiResImg);
      sc.rawPreviewImg = rot90(sc.rawPreviewImg);
      sc.img = sc.rawHiResImg;
      sc.quadPts = [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }];
      sc.quadDirty = true;
      this.applyCanvasBoxForCurrentMode();
      this.renderQuadEditorCanvas();
      return;
    }
    sc.rot = (sc.rot + 90) % 360;
    sc.ox = 0; sc.oy = 0;
    this.scheduleScanRender(true);
  },

  resetScanTransform() {
    const sc = this.scanner;
    if (sc.cropMode === 'quad' && sc.rawPreviewImg) {
      sc.quadPts = [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }];
      sc.quadDirty = true;
      return this.renderQuadEditorCanvas();
    }
    sc.scale = 1; sc.ox = 0; sc.oy = 0; sc.rot = 0; sc.fineRot = 0;
    this.syncScannerSlidersDOM();
    this.scheduleScanRender(true);
  },

  updateScanLabels() {
    const sc = this.scanner;
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('pcScanZoomVal', `${Math.round((sc.scale || 1) * 100)}%`);
    set('pcScanFineRotVal', `${sc.fineRot || 0}°`);
    set('pcScanDeglareVal', String(sc.deglare ?? 0));
    set('pcScanSharpenVal', String(sc.sharpen ?? 0));
    set('pcScanBrightVal', `${sc.bright ?? 100}%`);
    set('pcScanRadiusVal', `${sc.radiusPct ?? 6}%`);
  },

  onScanSlider() {
    const sc = this.scanner;
    sc.scale = Number(document.getElementById('pcScanZoom')?.value || 100) / 100;
    sc.fineRot = Number(document.getElementById('pcScanFineRot')?.value || 0);
    sc.deglare = Number(document.getElementById('pcScanDeglare')?.value || 0);
    sc.sharpen = Number(document.getElementById('pcScanSharpen')?.value || 0);
    sc.bright = Number(document.getElementById('pcScanBright')?.value || 100);
    sc.radiusPct = Number(document.getElementById('pcScanRadius')?.value ?? 6);
    this.updateScanLabels();
    if (sc.cropMode === 'adjust') this.scheduleScanRender(true);
  },

  renderQuadEditorCanvas() {
    const cv = document.getElementById('pcScanCanvas');
    const sc = this.scanner, im = sc.rawPreviewImg, r = sc.quadRect;
    if (!cv || !im || !r) return;

    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#09090B';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(im, r.x, r.y, r.w, r.h);

    const pts = sc.quadPts.map(p => ({ x: r.x + p.x * r.w, y: r.y + p.y * r.h }));
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, cv.width, cv.height);
    ctx.moveTo(pts[0].x, pts[0].y); ctx.lineTo(pts[3].x, pts[3].y);
    ctx.lineTo(pts[2].x, pts[2].y); ctx.lineTo(pts[1].x, pts[1].y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(0,0,0,0.52)';
    ctx.fill('evenodd');

    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1;
    [1 / 3, 2 / 3].forEach(t => {
      ctx.beginPath();
      ctx.moveTo(pts[0].x + (pts[3].x - pts[0].x) * t, pts[0].y + (pts[3].y - pts[0].y) * t);
      ctx.lineTo(pts[1].x + (pts[2].x - pts[1].x) * t, pts[1].y + (pts[2].y - pts[1].y) * t);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(pts[0].x + (pts[1].x - pts[0].x) * t, pts[0].y + (pts[1].y - pts[0].y) * t);
      ctx.lineTo(pts[3].x + (pts[2].x - pts[3].x) * t, pts[3].y + (pts[2].y - pts[3].y) * t);
      ctx.stroke();
    });

    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y); ctx.lineTo(pts[1].x, pts[1].y);
    ctx.lineTo(pts[2].x, pts[2].y); ctx.lineTo(pts[3].x, pts[3].y);
    ctx.closePath();
    ctx.strokeStyle = '#34D399'; ctx.lineWidth = 2.5; ctx.stroke();

    pts.forEach((p, idx) => {
      const act = sc.activeCorner === idx;
      ctx.beginPath(); ctx.arc(p.x, p.y, act ? 13 : 10, 0, Math.PI * 2);
      ctx.fillStyle = act ? '#F43F5E' : '#10B981'; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = '#FFFFFF'; ctx.stroke();
    });

    if (sc.activeCorner >= 0 && sc.activeCorner < 4) {
      const ap = sc.quadPts[sc.activeCorner], lRad = 44, zoom = 2.2;
      const lx = ap.x < 0.5 ? (cv.width - lRad - 10) : (lRad + 10), ly = lRad + 10;
      const srcW = (lRad * 2) / zoom * (im.width / r.w), srcH = (lRad * 2) / zoom * (im.height / r.h);
      ctx.save();
      ctx.beginPath(); ctx.arc(lx, ly, lRad, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = '#09090B'; ctx.fillRect(lx - lRad, ly - lRad, lRad * 2, lRad * 2);
      ctx.drawImage(im, ap.x * im.width - srcW / 2, ap.y * im.height - srcH / 2, srcW, srcH, lx - lRad, ly - lRad, lRad * 2, lRad * 2);
      ctx.strokeStyle = '#34D399'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(lx - 14, ly); ctx.lineTo(lx + 14, ly); ctx.moveTo(lx, ly - 14); ctx.lineTo(lx, ly + 14); ctx.stroke();
      ctx.restore();
      ctx.beginPath(); ctx.arc(lx, ly, lRad, 0, Math.PI * 2); ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 3; ctx.stroke();
    }
    ctx.restore();
  },

  warpQuadToCanvas(srcCanvas, quadPts, outW, outH) {
    const sw = srcCanvas.width, sh = srcCanvas.height;
    const sData = srcCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, sw, sh).data;
    const x0 = quadPts[0].x * (sw - 1), y0 = quadPts[0].y * (sh - 1);
    const x1 = quadPts[1].x * (sw - 1), y1 = quadPts[1].y * (sh - 1);
    const x2 = quadPts[2].x * (sw - 1), y2 = quadPts[2].y * (sh - 1);
    const x3 = quadPts[3].x * (sw - 1), y3 = quadPts[3].y * (sh - 1);

    const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
    const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    const det = dx1 * dy2 - dx2 * dy1;
    let g = 0, h = 0;
    if (Math.abs(det) > 1e-6) { g = (dx3 * dy2 - dx2 * dy3) / det; h = (dx1 * dy3 - dx3 * dy1) / det; }
    const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, c = x0;
    const d = y1 - y0 + g * y1, e = y3 - y0 + h * y3, f = y0;

    const out = document.createElement('canvas');
    out.width = outW; out.height = outH;
    const oCtx = out.getContext('2d');
    const oImg = oCtx.createImageData(outW, outH), oData = oImg.data;
    const invW = 1 / Math.max(1, outW - 1), invH = 1 / Math.max(1, outH - 1);
    const maxX = sw - 1.001, maxY = sh - 1.001;

    let p = 0;
    for (let oy = 0; oy < outH; oy++) {
      const v = oy * invH, bv_c = b * v + c, ev_f = e * v + f, hv_1 = h * v + 1;
      for (let ox = 0; ox < outW; ox++, p += 4) {
        const u = ox * invW, denom = g * u + hv_1;
        let sx = (a * u + bv_c) / denom, sy = (d * u + ev_f) / denom;
        if (sx < 0) sx = 0; else if (sx > maxX) sx = maxX;
        if (sy < 0) sy = 0; else if (sy > maxY) sy = maxY;
        const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy, ifx = 1 - fx, ify = 1 - fy;
        const i00 = (iy * sw + ix) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4;
        const w00 = ifx * ify, w10 = fx * ify, w01 = ifx * fy, w11 = fx * fy;
        oData[p]     = sData[i00] * w00 + sData[i10] * w10 + sData[i01] * w01 + sData[i11] * w11;
        oData[p + 1] = sData[i00 + 1] * w00 + sData[i10 + 1] * w10 + sData[i01 + 1] * w01 + sData[i11 + 1] * w11;
        oData[p + 2] = sData[i00 + 2] * w00 + sData[i10 + 2] * w10 + sData[i01 + 2] * w01 + sData[i11 + 2] * w11;
        oData[p + 3] = 255;
      }
    }
    oCtx.putImageData(oImg, 0, 0);
    return out;
  },

  confirmQuadPerspectiveCrop(silent = false, keepAdjustments = false) {
    const sc = this.scanner;
    if (!sc.rawHiResImg) return;
    const spec = this.CARD_RATIOS[sc.ratioKey || '63x88'] || this.CARD_RATIOS['63x88'];
    sc.hiResImg = this.warpQuadToCanvas(sc.rawHiResImg, sc.quadPts, spec.w, spec.h);
    sc.previewImg = this.warpQuadToCanvas(sc.rawPreviewImg, sc.quadPts, spec.preW, spec.preH);
    sc.img = sc.hiResImg;
    sc.quadDirty = false;
    sc.cropMode = 'adjust';
    if (!keepAdjustments) {
      sc.scale = 1; sc.ox = 0; sc.oy = 0; sc.rot = 0; sc.fineRot = 0;
      this.syncScannerSlidersDOM();
    }
    this.updateScannerControlsUI();
    this.applyCanvasBoxForCurrentMode();
    this.scheduleScanRender(true);
    if (!silent && typeof window.triggerHaptic === 'function') window.triggerHaptic(12);
  },

  applyCanvasPixelFilter(ctx, x, y, w, h, opts = {}) {
    const bright = typeof opts.bright === 'number' ? opts.bright : 100;
    const contrast = typeof opts.contrast === 'number' ? opts.contrast : 100;
    const grayscale = Boolean(opts.grayscale);
    if ((!grayscale && bright === 100 && contrast === 100) || !ctx || w <= 0 || h <= 0) return true;

    const bMul = bright / 100;
    const cMul = contrast / 100;
    const lut = new Uint8ClampedArray(256);
    for (let i = 0; i < 256; i++) {
      lut[i] = Math.round((i * bMul - 127.5) * cMul + 127.5);
    }

    try {
      const imgData = ctx.getImageData(x, y, w, h);
      const d = imgData.data;
      if (grayscale) {
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] === 0) continue;
          const g = Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]);
          const v = lut[g];
          d[i] = v;
          d[i + 1] = v;
          d[i + 2] = v;
        }
      } else {
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] === 0) continue;
          d[i] = lut[d[i]];
          d[i + 1] = lut[d[i + 1]];
          d[i + 2] = lut[d[i + 2]];
        }
      }
      ctx.putImageData(imgData, x, y);
      return true;
    } catch (_) {
      return false;
    }
  },

  applyCardPixelEnhance(ctx, w, h, deglare, sharpen) {
    if (deglare <= 0 && sharpen <= 0) return;
    const imgData = ctx.getImageData(0, 0, w, h), d = imgData.data;
    if (deglare > 0) {
      const k = deglare / 100, cBoost = 1 + k * 0.16, hazeCut = k * 8;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        let r = d[i], g = d[i + 1], b = d[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const hiPull = lum > 160 ? k * 24 * Math.pow((lum - 160) / 95, 1.5) : 0;
        r = (r - 128) * cBoost + 128 - hiPull - hazeCut;
        g = (g - 128) * cBoost + 128 - hiPull - hazeCut;
        b = (b - 128) * cBoost + 128 - hiPull - hazeCut;
        d[i] = r < 0 ? 0 : (r > 255 ? 255 : r);
        d[i + 1] = g < 0 ? 0 : (g > 255 ? 255 : g);
        d[i + 2] = b < 0 ? 0 : (b > 255 ? 255 : b);
      }
    }
    if (sharpen > 0) {
      const src = new Uint8ClampedArray(d), s = (sharpen / 100) * 0.55, centerW = 1 + 4 * s, rowB = w * 4;
      for (let y = 1; y < h - 1; y++) {
        let idx = y * rowB + 4;
        for (let x = 1; x < w - 1; x++, idx += 4) {
          if (src[idx + 3] === 0) continue;
          for (let c = 0; c < 3; c++) {
            const p = idx + c;
            const val = src[p] * centerW - s * (src[p - 4] + src[p + 4] + src[p - rowB] + src[p + rowB]);
            d[p] = val < 0 ? 0 : (val > 255 ? 255 : val);
          }
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
  },

  // 自動計算水平旋轉斜邊貼齊倍率與防露黑邊位移限制
  computeClampedTransform(width, height, iw, ih, isExport) {
    const sc = this.scanner;
    const spec = this.CARD_RATIOS[sc.ratioKey || '63x88'] || this.CARD_RATIOS['63x88'];
    const scaleFactor = isExport ? (width / spec.preW) : 1;

    const baseCover = Math.max(width / iw, height / ih);
    const w0 = iw * baseCover, h0 = ih * baseCover;

    const fineRad = ((sc.fineRot || 0) * Math.PI) / 180;
    const absC = Math.abs(Math.cos(fineRad)), absS = Math.abs(Math.sin(fineRad));
    const needW = width * absC + height * absS;
    const needH = width * absS + height * absC;

    // 當有微角度水平旋轉時，自動補償放大倍率以消除四角黑三角形
    const tiltAutoScale = Math.abs(sc.fineRot || 0) > 0.01 ? Math.max(1, needW / w0, needH / h0) : 1;
    const userScale = sc.scale || 1;
    const finalScale = baseCover * tiltAutoScale * userScale;

    let ox = (sc.ox || 0) * scaleFactor;
    let oy = (sc.oy || 0) * scaleFactor;

    // 縮放 >= 100% 時自動鎖定拖曳邊界，防止拉出黑邊
    if (userScale >= 0.999) {
      const cosP = Math.cos(fineRad), sinP = Math.sin(fineRad);
      const uMax = Math.max(0, (iw * finalScale - needW) / 2);
      const vMax = Math.max(0, (ih * finalScale - needH) / 2);
      let uOff = ox * cosP + oy * sinP;
      let vOff = -ox * sinP + oy * cosP;
      uOff = Math.max(-uMax, Math.min(uMax, uOff));
      vOff = Math.max(-vMax, Math.min(vMax, vOff));
      ox = uOff * cosP - vOff * sinP;
      oy = uOff * sinP + vOff * cosP;
      if (!isExport) {
        sc.ox = ox;
        sc.oy = oy;
      }
    }

    return { finalScale, ox, oy, fineRad, coarseRad: ((sc.rot || 0) * Math.PI) / 180 };
  },

  renderUnclippedRectCanvas(width, height, isExport = false, applyEnhance = false) {
    const sc = this.scanner;
    const srcImg = isExport ? (sc.hiResImg || sc.img) : (sc.previewImg || sc.img);
    const tmp = document.createElement('canvas');
    tmp.width = width; tmp.height = height;
    if (!srcImg) return tmp;

    const bright = typeof sc.bright === 'number' ? sc.bright : 100;
    const contrast = typeof sc.contrast === 'number' ? sc.contrast : 100;
    const needTone = bright !== 100 || contrast !== 100;

    const tCtx = tmp.getContext('2d', { willReadFrequently: Boolean(applyEnhance || needTone) });
    tCtx.fillStyle = '#111113';
    tCtx.fillRect(0, 0, width, height);

    const isSwapped = sc.rot === 90 || sc.rot === 270;
    const iw = isSwapped ? srcImg.height : srcImg.width;
    const ih = isSwapped ? srcImg.width : srcImg.height;
    const tf = this.computeClampedTransform(width, height, iw, ih, isExport);

    tCtx.save();
    tCtx.translate(width / 2 + tf.ox, height / 2 + tf.oy);
    tCtx.rotate(tf.fineRad);
    tCtx.scale(tf.finalScale, tf.finalScale);
    tCtx.rotate(tf.coarseRad);
    tCtx.drawImage(srcImg, -srcImg.width / 2, -srcImg.height / 2);
    tCtx.restore();

    if (needTone) {
      this.applyCanvasPixelFilter(tCtx, 0, 0, width, height, { bright, contrast, grayscale: false });
    }
    if (applyEnhance && (sc.deglare > 0 || sc.sharpen > 0)) {
      this.applyCardPixelEnhance(tCtx, width, height, sc.deglare, sc.sharpen);
    }
    return tmp;
  },

  renderScanCanvasFast(canvas, isExport = false, applyEnhance = false) {
    const sc = this.scanner;
    if (!canvas || !sc.img) return;
    const w = canvas.width, h = canvas.height;
    const ctx = canvas.getContext('2d');
    const rPx = w * ((sc.radiusPct ?? 0) / 100);

    const rectCanvas = this.renderUnclippedRectCanvas(w, h, isExport, applyEnhance);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    if (rPx > 0.5) { this.pcRoundRectPath(ctx, 0, 0, w, h, rPx); ctx.clip(); }
    ctx.drawImage(rectCanvas, 0, 0);
    ctx.restore();

    if (!isExport) {
      ctx.save();
      this.pcRoundRectPath(ctx, 1, 1, w - 2, h - 2, Math.max(0, rPx - 1));
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  },

  scheduleScanRender(withDelayedEnhance = true) {
    if (this._scanEnhanceTimer) { clearTimeout(this._scanEnhanceTimer); this._scanEnhanceTimer = null; }
    if (!this._scanRaf) {
      this._scanRaf = requestAnimationFrame(() => {
        this._scanRaf = null;
        const cv = document.getElementById('pcScanCanvas');
        if (cv && this.scanner.img && this.scanner.cropMode === 'adjust') this.renderScanCanvasFast(cv, false, false);
      });
    }
    if (withDelayedEnhance && (this.scanner.deglare > 0 || this.scanner.sharpen > 0)) {
      this._scanEnhanceTimer = setTimeout(() => {
        const cv = document.getElementById('pcScanCanvas');
        if (cv && this.scanner.img && this.scanner.cropMode === 'adjust') this.renderScanCanvasFast(cv, false, true);
      }, 160);
    }
  },

  bindScannerCanvasEvents() {
    const cv = document.getElementById('pcScanCanvas');
    if (!cv) return;
    if (!this._scanResizeBound) {
      this._scanResizeBound = true;
      window.addEventListener('resize', () => {
        const modal = document.getElementById('pcScanModal');
        if (modal && !modal.classList.contains('hidden') && this.scanner?.cropMode === 'quad' && this.scanner?.rawPreviewImg) {
          this.applyCanvasBoxForCurrentMode();
        }
      });
    }
    const ptrs = new Map();
    let lastCenter = null, lastDist = 0, quadRaf = null;

    const getCanvasPos = (e) => {
      const rect = cv.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) * (cv.width / Math.max(1, rect.width)),
        y: (e.clientY - rect.top) * (cv.height / Math.max(1, rect.height))
      };
    };
    const getMetrics = () => {
      const arr = [...ptrs.values()];
      if (arr.length === 1) return { cx: arr[0].x, cy: arr[0].y, dist: 0 };
      return { cx: (arr[0].x + arr[1].x) / 2, cy: (arr[0].y + arr[1].y) / 2, dist: Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y) };
    };

    cv.addEventListener('pointerdown', (e) => {
      const sc = this.scanner;
      if (!sc.img) return;
      cv.setPointerCapture?.(e.pointerId);
      e.preventDefault();
      if (sc.cropMode === 'quad' && sc.quadRect) {
        const pos = getCanvasPos(e), r = sc.quadRect;
        let bestIdx = -1, bestD = 54;
        sc.quadPts.forEach((p, idx) => {
          const d = Math.hypot(pos.x - (r.x + p.x * r.w), pos.y - (r.y + p.y * r.h));
          if (d < bestD) { bestD = d; bestIdx = idx; }
        });
        sc.activeCorner = bestIdx;
        if (bestIdx >= 0) this.renderQuadEditorCanvas();
        return;
      }
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const m = getMetrics();
      lastCenter = { x: m.cx, y: m.cy }; lastDist = m.dist;
    });

    cv.addEventListener('pointermove', (e) => {
      const sc = this.scanner;
      if (!sc.img) return;
      if (sc.cropMode === 'quad') {
        if (sc.activeCorner < 0 || !sc.quadRect) return;
        e.preventDefault();
        const pos = getCanvasPos(e), r = sc.quadRect;
        sc.quadPts[sc.activeCorner] = {
          x: Math.max(0, Math.min(1, (pos.x - r.x) / Math.max(1, r.w))),
          y: Math.max(0, Math.min(1, (pos.y - r.y) / Math.max(1, r.h)))
        };
        sc.quadDirty = true;
        if (!quadRaf) quadRaf = requestAnimationFrame(() => { quadRaf = null; this.renderQuadEditorCanvas(); });
        return;
      }
      if (!ptrs.has(e.pointerId)) return;
      e.preventDefault();
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const m = getMetrics();
      const ratio = cv.width / Math.max(1, cv.getBoundingClientRect().width);
      if (lastCenter) { sc.ox += (m.cx - lastCenter.x) * ratio; sc.oy += (m.cy - lastCenter.y) * ratio; }
      if (ptrs.size >= 2 && lastDist > 10 && m.dist > 10) {
        sc.scale = Math.max(0.5, Math.min(2.6, sc.scale * (m.dist / lastDist)));
        document.getElementById('pcScanZoom').value = String(Math.round(sc.scale * 100));
        this.updateScanLabels();
      }
      lastCenter = { x: m.cx, y: m.cy }; lastDist = m.dist;
      this.scheduleScanRender(true);
    });

    const onUp = (e) => {
      const sc = this.scanner;
      if (sc.cropMode === 'quad') {
        if (sc.activeCorner >= 0) { sc.activeCorner = -1; this.renderQuadEditorCanvas(); }
        return;
      }
      ptrs.delete(e.pointerId);
      if (ptrs.size === 0) { lastCenter = null; lastDist = 0; }
      else { const m = getMetrics(); lastCenter = { x: m.cx, y: m.cy }; lastDist = m.dist; }
    };
    cv.addEventListener('pointerup', onUp);
    cv.addEventListener('pointercancel', onUp);
  },

  async downloadCurrentScannerPreview() {
    const sc = this.scanner;
    const s = this.getActiveSeries();
    if (!sc.img) return alert('請先拍攝或選取實體小卡相片！');

    const spec = this.CARD_RATIOS[sc.ratioKey || '63x88'] || this.CARD_RATIOS['63x88'];
    const backup = { hi: sc.hiResImg, scale: sc.scale, ox: sc.ox, oy: sc.oy, rot: sc.rot, fine: sc.fineRot };
    if (sc.cropMode === 'quad' && sc.rawHiResImg && (sc.quadDirty || sc.hiResImg === sc.rawHiResImg)) {
      sc.hiResImg = this.warpQuadToCanvas(sc.rawHiResImg, sc.quadPts, spec.w, spec.h);
      sc.scale = 1; sc.ox = 0; sc.oy = 0; sc.rot = 0; sc.fineRot = 0;
    }

    const out = document.createElement('canvas');
    out.width = spec.w; out.height = spec.h;
    this.renderScanCanvasFast(out, true, true);
    sc.hiResImg = backup.hi; sc.scale = backup.scale; sc.ox = backup.ox; sc.oy = backup.oy; sc.rot = backup.rot; sc.fineRot = backup.fine;

    out.toBlob((blob) => {
      if (!blob) return;
      const slot = s?.slots.find(x => x.idx === sc.slotIdx);
      const tag = slot ? `#${String(slot.idx).padStart(3, '0')}_${this.safeFileName(slot.member)}` : 'Card';
      this.triggerBlobDownload(blob, `Photocard_${tag}_${Date.now().toString().slice(-4)}.png`);
      if (typeof window.showChekiToast === 'function') window.showChekiToast('⬇️ 已下載高清拉直小卡 (.png)！');
    }, 'image/png');
  },

  async saveScannedCard(opts = {}) {
    const sc = this.scanner;
    const s = this.getActiveSeries();
    if (!s || !sc.img) return alert('請先拍攝或選取實體小卡相片！');

    const saveBtn = document.getElementById('pcScanSaveSubmitBtn');
    const nextBtn = document.getElementById('pcScanSaveNextBtn');
    const oldTxt = saveBtn?.textContent;
    const oldNextTxt = nextBtn?.textContent;
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = '⏳ 正在拉直並合成高清真卡...'; }
    if (nextBtn) { nextBtn.disabled = true; }

    await new Promise(r => setTimeout(r, 30));
    try {
      const spec = this.CARD_RATIOS[sc.ratioKey || '63x88'] || this.CARD_RATIOS['63x88'];
      s.cardRatio = sc.ratioKey || '63x88';

      if (sc.cropMode === 'quad' && sc.rawHiResImg && (sc.quadDirty || sc.hiResImg === sc.rawHiResImg)) {
        sc.hiResImg = this.warpQuadToCanvas(sc.rawHiResImg, sc.quadPts, spec.w, spec.h);
        sc.img = sc.hiResImg;
        sc.scale = 1; sc.ox = 0; sc.oy = 0; sc.rot = 0; sc.fineRot = 0;
      }

      // 1. 留底未裁切原始相片與完整編輯參數（支援日後無限次重調四角、水平角度與濾鏡）
      const srcBaseCv = sc.rawHiResImg ? this.makeScaledCanvas(sc.rawHiResImg, 1120) : null;
      const scanSrcUrl = srcBaseCv ? srcBaseCv.toDataURL('image/jpeg', 0.82) : '';
      const scanParams = {
        ratioKey: sc.ratioKey || '63x88',
        quadPts: sc.quadPts.map(p => ({ x: Number(p.x.toFixed(4)), y: Number(p.y.toFixed(4)) })),
        scale: Number((sc.scale || 1).toFixed(3)),
        ox: Number((sc.ox || 0).toFixed(2)),
        oy: Number((sc.oy || 0).toFixed(2)),
        rot: sc.rot || 0,
        fineRot: Number((sc.fineRot || 0).toFixed(1)),
        deglare: sc.deglare ?? 0,
        sharpen: sc.sharpen ?? 0,
        bright: sc.bright ?? 100,
        radiusPct: sc.radiusPct ?? 6
      };

      // 2. 生成單一拉直矩形高清 JPEG 圖檔（圓角統一由圖鑑 CSS 與 PNG/ZIP 匯出即時裁切，避免 iOS Safari PNG 多 MB 膨脹與雙份底圖冗餘）
      const rectOut = this.renderUnclippedRectCanvas(spec.w, spec.h, true, true);
      const dataUrl = rectOut.toDataURL('image/jpeg', 0.90);

      if (sc.targetSide === 'seriesBack') {
        this.setSeriesImgField(s, 'backImage', dataUrl);
        this.setSeriesImgField(s, 'backRawRectImg', '');
        s.backRadiusPct = sc.radiusPct;
        if (scanSrcUrl) {
          this.setSeriesImgField(s, 'backScanSrcImg', scanSrcUrl);
          s.backScanParams = scanParams;
        }
        const okBack = await this.saveSeries(s, { dirtySeriesBack: true });
        if (!okBack) {
          await this.loadSeriesList();
          this.renderDex();
          return;
        }
        this.closeCardScanner();
        this.renderDex();
        if (typeof window.showChekiToast === 'function') window.showChekiToast('🎴 已儲存系列共用卡背！');
        return;
      }

      const slot = s.slots.find(x => x.idx === sc.slotIdx);
      if (!slot) return;
      const savedSide = sc.targetSide;
      if (savedSide === 'back') {
        this.setSlotImgField(slot, 'realBackImg', dataUrl);
        this.setSlotImgField(slot, 'rawRectBackImg', '');
        slot.backRadiusPct = sc.radiusPct;
        if (scanSrcUrl) {
          this.setSlotImgField(slot, 'scanSrcBackImg', scanSrcUrl);
          slot.scanBackParams = scanParams;
          slot.scanBackSyncedLen = dataUrl.length;
        }
        this.state.autoFlipSlotOnce = opts?.scanNext ? -1 : slot.idx;
      } else {
        this.setSlotImgField(slot, 'realImg', dataUrl);
        this.setSlotImgField(slot, 'rawRectImg', '');
        slot.radiusPct = sc.radiusPct;
        slot.isAiHD = false;
        if (scanSrcUrl) {
          this.setSlotImgField(slot, 'scanSrcImg', scanSrcUrl);
          slot.scanParams = scanParams;
          slot.scanSyncedLen = dataUrl.length;
        }
        if ((slot.qty || 0) === 0) {
          slot.qty = 1; slot.wish = false; this.state.justUnlockedIdx = slot.idx;
        }
      }
      const savedOk = await this.saveSeries(s, { dirtySlotIdx: slot.idx });
      if (!savedOk) {
        this.state.justUnlockedIdx = -1;
        this.state.autoFlipSlotOnce = -1;
        await this.loadSeriesList();
        this.renderDex();
        return;
      }
      if (savedSide !== 'back' && this.state.justUnlockedIdx === slot.idx && typeof window.fireCheerConfetti === 'function') {
        window.fireCheerConfetti();
      }
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(16);

      if (opts?.scanNext) {
        const nextSlot = this.findNextScanSlot(s, slot.idx, savedSide);
        if (nextSlot) {
          this.renderDex();
          this.openCardScanner(nextSlot.idx, savedSide);
          if (typeof window.showChekiToast === 'function') {
            window.showChekiToast(`✅ 已儲存 #${String(slot.idx).padStart(3, '0')}，接著掃描 #${String(nextSlot.idx).padStart(3, '0')}！`, 3000);
          }
          return;
        }
      }

      this.closeCardScanner();
      this.onSlotClick(slot.idx);
      this.renderDex();
      if (typeof window.showChekiToast === 'function') {
        window.showChekiToast(savedSide === 'back' ? '✍️ 已儲存小卡獨立背面（已自動翻面）！' : `✨ #${String(slot.idx).padStart(3, '0')} 無損真卡入庫成功！`, 3200);
      }
    } finally {
      if (saveBtn) { saveBtn.disabled = false; if (oldTxt) saveBtn.textContent = oldTxt; }
      if (nextBtn) { nextBtn.disabled = false; if (oldNextTxt) nextBtn.textContent = oldNextTxt; }
    }
  }
});
// === [重構版 C 段貼在此行正下方] ===
// ============================================================================
// [C 段]：手機 Gemini App (Ultra) 高清聯動 ＋ 下載中心 (海報/單卡/ZIP) ＋ 換卡圖 ＋ 雲端備份
// ============================================================================
(function attachPhotocardCleanPartC() {
  // 純前端免外掛 CRC-32 與標準 ZIP 打包器（支援中/日文 UTF-8 檔名）
  const CRC32_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function calcCrc32(u8) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < u8.length; i++) crc = CRC32_TABLE[(crc ^ u8[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function buildZipBlob(entries) {
    const enc = new TextEncoder();
    const now = new Date();
    const dosTime = ((now.getHours() & 0x1F) << 11) | ((now.getMinutes() & 0x3F) << 5) | ((now.getSeconds() >> 1) & 0x1F);
    const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 0x7F) << 9) | (((now.getMonth() + 1) & 0x0F) << 5) | (now.getDate() & 0x1F);

    const localParts = [], centralParts = [];
    let offset = 0;

    entries.forEach(({ name, bytes }) => {
      const nb = enc.encode(name), crc = calcCrc32(bytes), size = bytes.length;
      const lh = new Uint8Array(30 + nb.length), ldv = new DataView(lh.buffer);
      ldv.setUint32(0, 0x04034b50, true); ldv.setUint16(4, 20, true); ldv.setUint16(6, 0x0800, true);
      ldv.setUint16(10, dosTime, true); ldv.setUint16(12, dosDate, true);
      ldv.setUint32(14, crc, true); ldv.setUint32(18, size, true); ldv.setUint32(22, size, true);
      ldv.setUint16(26, nb.length, true); lh.set(nb, 30);
      localParts.push(lh, bytes);

      const ch = new Uint8Array(46 + nb.length), cdv = new DataView(ch.buffer);
      cdv.setUint32(0, 0x02014b50, true); cdv.setUint16(4, 20, true); cdv.setUint16(6, 20, true); cdv.setUint16(8, 0x0800, true);
      cdv.setUint16(12, dosTime, true); cdv.setUint16(14, dosDate, true);
      cdv.setUint32(16, crc, true); cdv.setUint32(20, size, true); cdv.setUint32(24, size, true);
      cdv.setUint16(28, nb.length, true); cdv.setUint32(42, offset, true); ch.set(nb, 46);
      centralParts.push(ch);
      offset += lh.length + size;
    });

    const cdSize = centralParts.reduce((s, p) => s + p.length, 0);
    const eocd = new Uint8Array(22), edv = new DataView(eocd.buffer);
    edv.setUint32(0, 0x06054b50, true);
    edv.setUint16(8, entries.length, true); edv.setUint16(10, entries.length, true);
    edv.setUint32(12, cdSize, true); edv.setUint32(16, offset, true);
    return new Blob([...localParts, ...centralParts, eocd], { type: 'application/zip' });
  }

  const AI_PRESETS = {
    standard: {
      label: '✨ 標準高清去反光（保真首選）',
      appPrompt: [
        '請將這張日本偶像實體小卡進行超高清修復與重製（Ultra-HD Remaster）。',
        '【構圖與座標死鎖（極重要）】：必須保持與原圖 1:1 完全相同的長寬比例、鏡頭距離、人物大小與五官像素座標！嚴禁放大、縮小、平移人物，嚴禁裁切上下左右任何邊緣或自行延伸背景。',
        '【五官嚴格保真】：100% 忠實保留原本人物的五官、眼神、笑容、髮型、手指動作與服裝，絕不可變臉或改變妝容。',
        '【修復重點】：去除卡套反光、燈光白斑、灰塵、雜訊及印刷網點（網紋），恢復清晰眼神光、髮絲與自然真實膚質（勿過度磨皮），維持無白邊滿版輸出。'
      ].join('\n'),
      apiPrompt: 'Ultra-HD photo restoration of this Japanese idol photocard. STRICT GEOMETRY LOCK: Keep 1:1 identical aspect ratio, exact camera framing, exact head/face/hand pixel coordinates, and exact canvas boundaries—DO NOT zoom in, zoom out, crop edges, pan, or re-center. Preserve 100% exact facial identity, expression, hair, hands, and outfit. Remove sleeve glare, hotspots, noise, and print halftone dots. Output full-bleed with NO borders.'
    },
    detail: {
      label: '💎 極致細節強化（眼神光・衣裝）',
      appPrompt: [
        '請將這張日本偶像實體小卡進行棚拍級超高清細節強化（Ultra-HD Detail Remaster）。',
        '【構圖與座標死鎖（極重要）】：必須保持與原圖 1:1 完全相同的長寬比例、人物大小與五官像素座標！嚴禁放大、縮小、平移或裁切上下左右邊緣。',
        '【五官嚴格保真】：100% 鎖定人物原本五官、神情、髮型、手勢與背景，不可變臉。',
        '【強化重點】：清除表面反光、霧感與印刷網點，強化眼神光澤、睫毛、髮絲層次與服裝蕾絲亮片細節，保持自然膚質，維持無白邊滿版輸出。'
      ].join('\n'),
      apiPrompt: 'Studio-grade ultra-HD detail remaster of this Japanese idol photocard. STRICT GEOMETRY LOCK: Keep 1:1 identical aspect ratio, scale, and exact pixel coordinates of face, hands, and borders—DO NOT zoom, crop, or shift framing. Maintain exact facial identity and expression. Remove glare and halftone dots; enhance eye catchlights, hair strands, and costume textures. Full-bleed, NO borders.'
    },
    bright: {
      label: '🌙 暗場提亮降噪（去偏黃發灰）',
      appPrompt: [
        '請將這張日本偶像實體小卡進行超高清暗場提亮與色彩還原（Ultra-HD Lighting Restoration）。',
        '【構圖與座標死鎖（極重要）】：必須保持與原圖 1:1 完全相同的長寬比例、人物大小與五官像素座標！嚴禁放大、縮小、平移或裁切上下左右邊緣。',
        '【修復重點】：100% 保留原本五官、表情與姿勢，去除昏暗雜訊、偏黃偏色與卡面反光，校正為通透明亮的自然膚色，維持無白邊滿版輸出。'
      ].join('\n'),
      apiPrompt: 'Clean ultra-HD lighting restoration of this Japanese idol photocard. STRICT GEOMETRY LOCK: Keep 1:1 identical aspect ratio, scale, and exact pixel coordinates—DO NOT zoom, crop, or shift framing. Keep exact facial features and expression. Remove low-light grain, color cast, and glare; restore luminous natural skin tones. Full-bleed, NO borders.'
    }
  };

  const AI_BACK_PRESETS = {
    standard: {
      label: '✨ 背面標準高清修復（保真字體・標誌首選）',
      appPrompt: [
        '請將這張實體小卡的「背面」進行超高清平面與印刷修復（Ultra-HD Card Back Print Restoration）。',
        '【構圖與文字座標死鎖（極重要）】：必須保持與原圖 1:1 完全相同的長寬比例、排版比例與每個字母、日／英文標誌、版權小字、星形／圖案及手寫筆跡的像素座標！嚴禁放大、縮小、平移、裁切邊緣或自行添加外框／白邊。',
        '【文字與標誌嚴格保真】：100% 忠實保留原本所有文字拼法、字型粗幼、Logo 造型、圖案紋理與簽名筆觸，絕不可改寫、漏字、錯拼或憑空生成任何不存在的字樣或裝飾。',
        '【修復重點】：去除卡套反光、燈光白斑、不均勻陰影、灰塵、相機雜訊與印刷網紋，還原均勻純淨的底色與銳利清晰的文字／標誌／筆跡邊緣，維持無邊框滿版輸出。'
      ].join('\n'),
      apiPrompt: 'Ultra-HD graphic & print restoration of the BACK SIDE of a collectible idol photocard (logos, typography, copyright text, graphic motifs, and/or handwritten signatures). STRICT GEOMETRY & TEXT LOCK: Keep 1:1 identical aspect ratio, exact layout, exact pixel coordinates of every letter, logo, pattern, and ink stroke—DO NOT zoom, crop, shift, rewrite, alter, or misspell any text/logo/signature, and DO NOT add any border or frame. Remove sleeve glare, light hotspots, uneven shadows, dust, camera noise, and print halftone dots; restore clean uniform print tones and razor-sharp graphic/ink edges. Full-bleed, NO borders.'
    },
    signature: {
      label: '✍️ 親簽／手寫筆跡強化（去反光・保真筆觸）',
      appPrompt: [
        '請將這張附有親筆簽名或手寫留言的小卡「背面」進行超高清修復（Ultra-HD Signed Card Back Restoration）。',
        '【構圖與筆跡座標死鎖（極重要）】：必須保持與原圖 1:1 完全相同的長寬比例與所有簽名線條、留言文字及印刷標誌的像素座標！嚴禁放大、縮小、平移、裁切或自行加上外框。',
        '【筆跡嚴格保真】：100% 鎖定每一筆手寫筆畫的粗幼、轉折、連筆、飛白與原本墨水顏色（如金漆、銀漆、黑筆或彩色馬克筆），絕不可抹平、重畫或改寫簽名與留言內容。',
        '【修復重點】：清除光澤墨水與卡面上的燈光反光白點、雜訊及卡套霧感，令簽名線條與印刷文字銳利清晰、底色乾淨均勻，維持無邊框滿版輸出。'
      ].join('\n'),
      apiPrompt: 'Ultra-HD restoration of a signed collectible photocard BACK SIDE with handwritten ink signature and/or message plus printed text. STRICT STROKE & GEOMETRY LOCK: Keep 1:1 identical aspect ratio and exact pixel coordinates of every handwritten stroke, printed word, and logo—DO NOT zoom, crop, shift, smudge, alter, or redraw any signature stroke or letter, and DO NOT add borders. Preserve authentic ink color (metallic gold/silver/black/colored marker), thickness, and pressure texture. Remove overhead glare on glossy ink and card stock, dust, and noise. Full-bleed, NO borders.'
    },
    flatclean: {
      label: '🎨 印刷底色均勻提亮（去暗角・去黃去灰）',
      appPrompt: [
        '請將這張小卡「背面」的印刷底色進行均勻潔淨化與超高清修復（Ultra-HD Flat Graphic Cleanup）。',
        '【構圖與版面死鎖（極重要）】：必須保持與原圖 1:1 完全相同的長寬比例、所有文字、版權小字與 Logo 圖案的位置與比例！嚴禁縮放、裁切、平移或添加任何外框／黑邊／白邊。',
        '【圖文保真】：100% 保留原本底色色相（如粉紫／粉藍／純白印刷色）及全部文字標誌原本形狀與拼法，絕不可改變配色或令小字糊掉／變形。',
        '【修復重點】：徹底消除房間燈光造成的暗角、不均勻陰影、偏黃偏灰與紙紋顆粒，令背景色塊平滑均勻、文字與圖案邊緣俐落清晰，維持無邊框滿版輸出。'
      ].join('\n'),
      apiPrompt: 'Ultra-HD flat print cleanup of the BACK SIDE of a collectible idol photocard featuring solid or pastel graphic backgrounds with typography and logos. STRICT LAYOUT & TEXT LOCK: Keep 1:1 identical aspect ratio and exact pixel coordinates of all text, copyright micro-print, icons, and logos—DO NOT zoom, crop, shift, alter spelling, change brand hue, or add any border or frame. Eliminate uneven room shadows, camera vignetting, warm/yellow color cast, glare, and paper grain; restore smooth uniform background tones and crisp typography edges. Full-bleed, NO borders.'
    }
  };

  const AI_MODELS = [
    { id: 'gemini-3.1-flash-image', label: '⚡ Gemini 3.1 Flash Image（推薦・新一代高速高清）' },
    { id: 'gemini-3-pro-image', label: '👑 Gemini 3 Pro Image（旗艦精細）' },
    { id: 'gemini-3.1-flash-lite-image', label: '💨 Gemini 3.1 Flash Lite Image（極速慳額度）' },
    { id: 'gemini-2.5-flash-image', label: '🧩 Gemini 2.5 Flash Image（穩定經典相容）' }
  ];

  const LEGACY_AI_MODEL_MAP = {
    'gemini-2.0-flash-exp-image-generation': 'gemini-2.5-flash-image',
    'gemini-2.5-flash-image-preview': 'gemini-2.5-flash-image',
    'gemini-3-pro-image-preview': 'gemini-3-pro-image',
    'gemini-3.1-flash-image-preview': 'gemini-3.1-flash-image',
    'gemini-3.1-flash-lite-image-preview': 'gemini-3.1-flash-lite-image'
  };

  function normalizeAiModelId(rawId) {
    const cleaned = String(rawId || '').trim();
    const mapped = LEGACY_AI_MODEL_MAP[cleaned] || cleaned;
    if (AI_MODELS.some(m => m.id === mapped)) return mapped;
    return AI_MODELS[0].id;
  }

  const INITIAL_AI_MODEL = (() => {
    try {
      const rawStored = localStorage.getItem('pc_gemini_model');
      const norm = normalizeAiModelId(rawStored);
      if (rawStored && rawStored !== norm) {
        localStorage.setItem('pc_gemini_model', norm);
      }
      return norm;
    } catch (_) {
      return AI_MODELS[0].id;
    }
  })();

  Object.assign(PCApp, {
    tradeCfg: {
      seekMode: 'missing',
      cols: 6,
      onlyMarked: false,
      showLabels: true,
      note: (() => {
        try {
          if (typeof localStorage !== 'undefined') {
            const saved = localStorage.getItem('pc_trade_note');
            if (saved !== null) return saved;
          }
        } catch (_) {}
        try {
          const translated = (typeof window !== 'undefined' && typeof window.t === 'function')
            ? window.t('pc.tradeDefaultNote')
            : '';
          if (translated && translated !== 'pc.tradeDefaultNote') return translated;
        } catch (_) {}
        return '面交 / 郵寄交換歡迎 DM ✨';
      })(),
      watermark: (() => {
        try {
          if (typeof localStorage !== 'undefined') {
            return localStorage.getItem('pc_trade_watermark') || '';
          }
        } catch (_) {}
        return '';
      })()
    },
    posterCfg: { cols: 6, dimMissing: true, showLabels: true },
    _aiPreviewRaf: null,
    _aiTmpCanvas: null,

    aiState: {
      slotIdx: -1,
      side: 'front',
      preset: 'standard',
      model: INITIAL_AI_MODEL,
      beforeDataUrl: '',
      beforeCanvas: null,
      rawAiImg: null,
      align: { zoom: 1, shiftX: 0, shiftY: 0 },
      splitPct: 50,
      busy: false
    },

    // ------------------------------------------------------------------------
    // 單次掛載 AI 聯動彈窗、下載中心、換卡圖彈窗與雲端備份彈窗
    // ------------------------------------------------------------------------
    mountAiAndExportUI() {
      if (document.getElementById('pcAiRemasterModal')) return;
      const wrap = document.createElement('div');
      wrap.innerHTML = `
        <input id="pcGeminiAppImportInput" type="file" accept="image/*" class="hidden" onchange="PCApp.importFromGeminiAppFile(event)">
        <input id="pcJsonImportInput" type="file" accept=".json,application/json" class="hidden" onchange="PCApp.importPhotocardJson(event)">

        <!-- ✨ Gemini AI 超高清化（精簡 2 步驟 ＋ 預設收合微調與 API 進階） -->
        <div id="pcAiRemasterModal" class="hidden fixed inset-0 z-[140] bg-black/88 flex items-center justify-center p-2.5 overflow-y-auto">
          <div class="pc-ai-modal-card bg-[#FFF9FB] w-full max-w-md rounded-3xl neo-box p-3.5 space-y-2.5 text-zinc-900 max-h-[94vh] overflow-y-auto">
            <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
              <div class="min-w-0 pr-2">
                <h3 class="font-black text-base leading-tight">✨ Gemini AI 小卡超高清化</h3>
                <p id="pcAiModalSubTitle" class="text-[10px] font-bold text-zinc-500 truncate">鎖定原圖五官座標 · 去反光與前後對比</p>
              </div>
              <button type="button" onclick="PCApp.closeAiRemasterModal()" class="w-8 h-8 rounded-full bg-pink-100 neo-btn font-black text-sm shrink-0">✕</button>
            </div>

            <div id="pcAiSideBar" class="hidden grid grid-cols-2 gap-1.5">
              <button type="button" id="pcAiSideFront" onclick="PCApp.setAiTargetSide('front')" class="py-1.5 rounded-xl border-2 border-cheki-dark font-black text-xs">📸 高清化正面</button>
              <button type="button" id="pcAiSideBack" onclick="PCApp.setAiTargetSide('back')" class="py-1.5 rounded-xl border-2 border-cheki-dark font-black text-xs">✍️ 高清化背面</button>
            </div>

            <div class="bg-zinc-950 rounded-2xl p-2.5 border-2 border-cheki-dark flex flex-col items-center space-y-2">
              <div id="pcAiCompareBox" class="relative w-48 rounded-xl overflow-hidden border border-white/25 shadow-2xl bg-zinc-900 select-none" style="aspect-ratio:63/88; touch-action:none;">
                <canvas id="pcAiAfterCanvas" class="hidden absolute inset-0 w-full h-full object-cover pointer-events-none"></canvas>
                <img id="pcAiBeforeImg" class="absolute inset-0 w-full h-full object-cover pointer-events-none">
                <div id="pcAiDividerLine" class="hidden absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.9)] pointer-events-none" style="left:50%;">
                  <div class="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-7 h-7 rounded-full bg-white text-zinc-900 border-2 border-zinc-900 flex items-center justify-center text-[10px] font-black shadow-lg">↔</div>
                </div>
                <span id="pcAiBeforeTag" class="hidden absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/75 text-zinc-200 text-[9px] font-black">修圖前</span>
                <span id="pcAiAfterTag" class="hidden absolute top-2 right-2 px-1.5 py-0.5 rounded bg-emerald-400 text-zinc-950 text-[9px] font-black">✨ AI 高清</span>
                <div id="pcAiLoadingOverlay" class="hidden absolute inset-0 bg-black/72 backdrop-blur-[2px] flex flex-col items-center justify-center p-3 text-center space-y-2">
                  <div class="w-8 h-8 rounded-full border-4 border-pink-400 border-t-transparent animate-spin"></div>
                  <p id="pcAiLoadingMsg" class="text-xs font-black text-white">正在自動對齊五官座標...</p>
                </div>
              </div>

              <div id="pcAiCompareSliderWrap" class="hidden w-full px-1 space-y-2">
                <div class="space-y-0.5">
                  <div class="flex justify-between text-[10px] font-black text-zinc-300">
                    <span>◀ 原圖</span>
                    <span id="pcAiCompareHint">左右拖動對比前後</span>
                    <span class="text-emerald-300">AI 高清 ▶</span>
                  </div>
                  <input id="pcAiCompareRange" type="range" min="0" max="100" value="50" oninput="PCApp.updateAiCompareSplit(this.value)" class="w-full accent-emerald-400">
                </div>

                <!-- 🎯 位置微調抽屜（預設收合，有偏移先展開） -->
                <details id="pcAiAlignDetails" class="pc-ai-collapse rounded-xl bg-zinc-900 border border-white/15 px-2.5 py-1.5 text-[10px] font-black text-zinc-200">
                  <summary class="flex items-center justify-between gap-2 cursor-pointer select-none">
                    <span id="pcAiAlignTitle" class="text-emerald-300 truncate">🎯 五官位置微調（如有偏移先展開）</span>
                    <span class="pc-more-chevron text-zinc-400 shrink-0">▾</span>
                  </summary>
                  <div class="pt-2 space-y-2">
                    <div class="flex items-center gap-1.5">
                      <button type="button" onclick="PCApp.runAutoAlignCurrentAi()" class="flex-1 py-1 px-2 rounded-lg bg-emerald-400 text-zinc-950 font-black whitespace-nowrap active:scale-95">⚡ 自動對齊</button>
                      <button type="button" onclick="PCApp.resetAiAlignment()" class="py-1 px-2.5 rounded-lg bg-white/15 text-white font-black whitespace-nowrap active:scale-95">↺ 置中</button>
                    </div>
                    <div class="grid grid-cols-3 gap-1.5">
                      <label class="block">
                        <div class="flex justify-between text-[9.5px]"><span>🔎 縮放</span><span id="pcAiAlignZoomVal" class="text-sky-300">100%</span></div>
                        <input id="pcAiAlignZoom" type="range" min="82" max="118" step="0.2" value="100" oninput="PCApp.onAiAlignInput()" class="w-full accent-sky-400">
                      </label>
                      <label class="block">
                        <div class="flex justify-between text-[9.5px]"><span>↔ 左右</span><span id="pcAiAlignXVal" class="text-amber-300">0%</span></div>
                        <input id="pcAiAlignX" type="range" min="-14" max="14" step="0.2" value="0" oninput="PCApp.onAiAlignInput()" class="w-full accent-amber-400">
                      </label>
                      <label class="block">
                        <div class="flex justify-between text-[9.5px]"><span>↕ 上下</span><span id="pcAiAlignYVal" class="text-pink-300">0%</span></div>
                        <input id="pcAiAlignY" type="range" min="-14" max="14" step="0.2" value="0" oninput="PCApp.onAiAlignInput()" class="w-full accent-pink-400">
                      </label>
                    </div>
                  </div>
                </details>
              </div>
            </div>

            <!-- ✅ 套用操作列（匯入高清圖後緊貼預覽區出現） -->
            <div id="pcAiResultActions" class="hidden space-y-1.5">
              <div class="grid grid-cols-2 gap-1.5">
                <button type="button" id="pcAiApplyBtn" onclick="PCApp.applyAiRemasterResult()" class="py-2.5 px-2 rounded-2xl bg-emerald-400 text-zinc-950 neo-btn font-black text-xs active:scale-95 whitespace-nowrap">✅ 套用此高清真卡</button>
                <button type="button" onclick="PCApp.downloadAiPreviewPng()" class="py-2.5 px-2 rounded-2xl bg-sky-200 text-zinc-950 neo-btn font-black text-xs active:scale-95 whitespace-nowrap">⬇️ 下載 PNG</button>
              </div>
              <button type="button" onclick="document.getElementById('pcGeminiAppImportInput').click()" class="w-full py-1.5 px-2 rounded-xl bg-zinc-100 border-2 border-cheki-dark text-zinc-700 font-black text-[11px] active:scale-95">🔄 換另一張 AI 高清圖</button>
            </div>

            <!-- 📱 精簡 2 步驟 Gemini 流程（匯入後自動收合） -->
            <details id="pcAiWorkflowDetails" class="pc-ai-collapse pc-ai-card-box rounded-2xl border-2 border-cheki-dark bg-white p-2.5" open>
              <summary id="pcAiWorkflowSummary" class="hidden flex items-center justify-between text-[11px] font-black text-zinc-700 cursor-pointer select-none">
                <span>🔄 重選修復模式／重新傳圖至 Gemini</span>
                <span class="pc-more-chevron text-zinc-400">▾</span>
              </summary>
              <div id="pcAiWorkflowBody" class="space-y-2">
                <div class="flex items-center gap-2 text-xs">
                  <label for="pcAiPresetSelect" class="text-[11px] font-black text-zinc-700 shrink-0 whitespace-nowrap">🎨 模式</label>
                  <select id="pcAiPresetSelect" onchange="PCApp.aiState.preset=this.value" class="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark bg-zinc-50 font-black text-xs">
                    ${Object.entries(AI_PRESETS).map(([k, p]) => `<option value="${k}">${p.label}</option>`).join('')}
                  </select>
                </div>
                <button type="button" onclick="PCApp.sendCardToGeminiApp()" class="w-full py-2.5 px-3 rounded-2xl bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 text-white neo-btn font-black text-xs flex items-center justify-center gap-1.5 active:scale-95">
                  <span>🚀</span><span>步驟 1：複製指令並傳圖至 Gemini</span>
                </button>
                <button type="button" onclick="document.getElementById('pcGeminiAppImportInput').click()" class="w-full py-2.5 px-3 rounded-2xl bg-amber-300 hover:bg-amber-400 text-zinc-950 neo-btn font-black text-xs flex items-center justify-center gap-1.5 active:scale-95">
                  <span>📥</span><span id="pcAiImportBtnText">步驟 2：匯入 Gemini 高清圖</span>
                </button>
                <div class="flex items-center justify-between gap-2 pt-0.5 text-[10px] font-bold text-zinc-500">
                  <span id="pcAiStep2Hint" class="truncate">匯入後自動對齊五官座標</span>
                  <button type="button" onclick="PCApp.copyPromptAndDownloadCard()" class="text-indigo-600 underline font-black shrink-0 whitespace-nowrap">備用：存圖＋複製指令</button>
                </div>
              </div>
            </details>

            <details id="pcAiApiAdvancedDetails" class="pc-ai-collapse rounded-xl border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 text-xs">
              <summary class="font-black text-[11px] text-zinc-600 cursor-pointer select-none flex items-center justify-between">
                <span>⚙️ 進階：自備 Gemini API Key 站內生成</span>
                <span class="pc-more-chevron text-[10px] text-zinc-400">▾</span>
              </summary>
              <div class="pt-2.5 space-y-2">
                <select id="pcAiModelSelect" onchange="PCApp.setAiModel(this.value)" class="w-full px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark bg-white font-black text-[11px]">
                  ${AI_MODELS.map(m => `<option value="${m.id}" ${m.id === this.aiState.model ? 'selected' : ''}>${m.label}</option>`).join('')}
                </select>
                <div class="flex gap-1.5">
                  <input id="pcAiKeyInput" type="password" autocomplete="off" spellcheck="false" placeholder="貼上 Gemini API Key（AIza 開頭）" class="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-cheki-dark bg-white text-xs font-bold">
                  <button type="button" onclick="PCApp.saveAiKeyFromUI()" class="px-3 py-1.5 rounded-lg bg-amber-300 border border-cheki-dark font-black text-xs shrink-0">儲存</button>
                  <button type="button" onclick="PCApp.clearAiKeyFromUI()" title="清除已儲存嘅 API Key" class="px-2.5 py-1.5 rounded-lg bg-zinc-100 border border-cheki-dark font-black text-xs shrink-0">🗑️</button>
                </div>
                <button type="button" id="pcAiRunBtn" onclick="PCApp.runGeminiPhotocardHD()" class="w-full py-2.5 rounded-xl bg-zinc-900 text-white font-black text-xs active:scale-95">⚡ 用 API Key 站內生成</button>
              </div>
            </details>
          </div>
        </div>

        <!-- ⬇️ 圖鑑下載中心（收藏海報 ＋ 一鍵 ZIP 打包） -->
        <div id="pcDownloadCenterModal" class="hidden fixed inset-0 z-[138] bg-black/85 flex items-center justify-center p-2.5 overflow-y-auto">
          <div class="bg-[#FFF9FB] w-full max-w-md rounded-3xl neo-box p-3.5 space-y-3 text-zinc-900 max-h-[93vh] overflow-y-auto">
            <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
              <div>
                <h3 class="font-black text-base leading-tight">⬇️ 小卡圖鑑下載中心</h3>
                <p class="text-[10px] font-bold text-zinc-500">匯出高清圖鑑收藏海報，或一鍵 ZIP 打包全部小卡圖檔</p>
              </div>
              <button type="button" onclick="PCApp.closeDownloadCenter()" class="w-8 h-8 rounded-full bg-pink-100 neo-btn font-black text-sm shrink-0">✕</button>
            </div>

            <div class="rounded-2xl border-2 border-cheki-dark bg-white p-2.5 space-y-2">
              <div class="flex items-center justify-between">
                <span class="font-black text-xs">🏆 整套圖鑑收藏海報 (.png)</span>
                <div class="flex items-center gap-1">
                  <button type="button" id="pcPosterCols3" onclick="PCApp.setPosterOption('cols',3)" class="px-2 py-0.5 rounded-lg border border-cheki-dark text-[10px] font-black">3 欄</button>
                  <button type="button" id="pcPosterCols6" onclick="PCApp.setPosterOption('cols',6)" class="px-2 py-0.5 rounded-lg border border-cheki-dark text-[10px] font-black">6 欄</button>
                </div>
              </div>
              <div class="bg-zinc-900 rounded-xl p-1.5 border border-zinc-700 flex justify-center">
                <canvas id="pcShowcasePosterCanvas" class="max-h-[36vh] max-w-full w-auto h-auto object-contain rounded-lg shadow"></canvas>
              </div>
              <label class="flex items-center gap-2 text-[11px] font-bold text-zinc-700 cursor-pointer">
                <input type="checkbox" checked onchange="PCApp.setPosterOption('dimMissing', this.checked)" class="w-4 h-4 accent-indigo-600 rounded">
                <span>未點亮小卡顯示為灰階鎖定狀態</span>
              </label>
              <label class="flex items-center gap-2 text-[11px] font-bold text-zinc-700 cursor-pointer">
                <input id="pcPosterShowLabelsCb" type="checkbox" ${this.posterCfg.showLabels ? 'checked' : ''} onchange="PCApp.setPosterOption('showLabels', this.checked)" class="w-4 h-4 accent-indigo-600 rounded">
                <span>${this.esc(this.tr('pc.showLabels', '🏷️ 顯示成員名稱與款式'))}</span>
              </label>
              <div class="grid grid-cols-2 gap-1.5">
                <button type="button" onclick="PCApp.exportShowcasePoster(false)" class="py-2 rounded-xl bg-cheki-accent text-white neo-btn font-black text-xs active:scale-95">⬇️ 下載圖鑑海報</button>
                <button type="button" onclick="PCApp.exportShowcasePoster(true)" class="py-2 rounded-xl bg-sky-300 text-zinc-950 neo-btn font-black text-xs active:scale-95">📤 分享至 X / IG</button>
              </div>
            </div>

            <div class="rounded-2xl border-2 border-cheki-dark bg-amber-50/80 p-3 space-y-2">
              <div>
                <span class="font-black text-xs block">📦 批次打包下載小卡原圖 (.zip)</span>
                <p id="pcZipCountHint" class="text-[10px] font-bold text-zinc-600 mt-0.5"></p>
              </div>
              <button type="button" id="pcZipRealBtn" onclick="PCApp.downloadSeriesZip(false)" class="w-full py-2.5 rounded-xl bg-emerald-400 text-zinc-950 neo-btn font-black text-xs active:scale-95">
                📦 打包下載「全部已掃描高清真卡」(.zip)
              </button>
              <button type="button" id="pcZipAllBtn" onclick="PCApp.downloadSeriesZip(true)" class="w-full py-2 rounded-xl bg-white border-2 border-cheki-dark text-zinc-800 font-black text-[11px] active:scale-95">
                🗂️ 打包下載「全套圖鑑（真卡優先＋預覽切圖＋卡背）」(.zip)
              </button>
            </div>
          </div>
        </div>

        <!-- 🔁 【譲／求】換卡一覽圖生成器 -->
        <div id="pcTradeModal" class="hidden fixed inset-0 z-[136] bg-black/85 flex items-center justify-center p-2.5 overflow-y-auto">
          <div class="bg-[#FFF9FB] w-full max-w-md rounded-3xl neo-box p-3.5 space-y-2.5 text-zinc-900 max-h-[93vh] overflow-y-auto">
            <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
              <div>
                <h3 class="font-black text-base leading-tight">🔁 【譲／求】換卡一覽圖生成</h3>
                <p class="text-[10px] font-bold text-zinc-500">自動標記多出複數為「譲」・缺卡或許願卡為「求」</p>
              </div>
              <button type="button" onclick="PCApp.closeTradeSheetModal()" class="w-8 h-8 rounded-full bg-pink-100 neo-btn font-black text-sm shrink-0">✕</button>
            </div>
            <div class="bg-zinc-900 rounded-2xl p-2 border-2 border-cheki-dark flex justify-center">
              <canvas id="pcTradeCanvas" class="max-h-[42vh] max-w-full w-auto h-auto object-contain rounded-xl shadow-lg"></canvas>
            </div>
            <div class="rounded-2xl border-2 border-cheki-dark bg-white p-2.5 space-y-2 text-xs">
              <div class="grid grid-cols-2 gap-1.5">
                <button type="button" id="pcTradeSeekMissing" onclick="PCApp.setTradeOption('seekMode','missing')" class="py-1.5 rounded-xl border-2 border-cheki-dark font-black text-[11px]">🔴 全部未擁有標「求」</button>
                <button type="button" id="pcTradeSeekWish" onclick="PCApp.setTradeOption('seekMode','wish')" class="py-1.5 rounded-xl border-2 border-cheki-dark font-black text-[11px]">💖 只標 💖許願卡「求」</button>
              </div>
              <div class="flex items-center gap-1.5">
                <span class="font-black text-[11px] shrink-0">排版欄數：</span>
                <button type="button" id="pcTradeCols3" onclick="PCApp.setTradeOption('cols',3)" class="flex-1 py-1 rounded-lg border-2 border-cheki-dark font-black text-[11px]">3 欄大圖</button>
                <button type="button" id="pcTradeCols6" onclick="PCApp.setTradeOption('cols',6)" class="flex-1 py-1 rounded-lg border-2 border-cheki-dark font-black text-[11px]">6 欄全覽</button>
              </div>
              <label class="flex items-center gap-2 text-[11px] font-bold text-zinc-700 cursor-pointer">
                <input id="pcTradeOnlyMarkedCb" type="checkbox" onchange="PCApp.setTradeOption('onlyMarked', this.checked)" class="w-4 h-4 accent-indigo-600 rounded">
                <span>${this.esc(this.tr('pc.tradeOnlyMarked', '🎯 只顯示有「譲／求」嘅小卡（精簡版）'))}</span>
              </label>
              <label class="flex items-center gap-2 text-[11px] font-bold text-zinc-700 cursor-pointer">
                <input id="pcTradeShowLabelsCb" type="checkbox" ${this.tradeCfg.showLabels ? 'checked' : ''} onchange="PCApp.setTradeOption('showLabels', this.checked)" class="w-4 h-4 accent-indigo-600 rounded">
                <span>${this.esc(this.tr('pc.showLabels', '🏷️ 顯示成員名稱與款式'))}</span>
              </label>
              <input id="pcTradeNoteInput" type="text" value="${this.esc(this.tradeCfg.note || '')}" oninput="PCApp.onTradeNoteInput(this.value)" placeholder="輸入交換條件備註..." class="w-full px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark font-bold text-xs bg-zinc-50">
              <input id="pcTradeWatermarkInput" type="text" value="${this.esc(this.tradeCfg.watermark || '')}" oninput="PCApp.onTradeWatermarkInput(this.value)" placeholder="${this.esc(this.tr('pc.tradeWatermarkPlaceholder', '浮水印 / 聯絡 ID（例：@ig_handle）'))}" class="w-full px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark font-bold text-xs bg-zinc-50">
            </div>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" onclick="PCApp.exportTradeSheet(false)" class="py-2.5 rounded-2xl bg-cheki-accent text-white neo-btn font-black text-xs">⬇️ 下載換卡圖</button>
              <button type="button" onclick="PCApp.exportTradeSheet(true)" class="py-2.5 rounded-2xl bg-sky-300 text-zinc-950 neo-btn font-black text-xs">📤 分享至 X / IG</button>
            </div>
            <button id="pcTradeCopyTextBtn" type="button" onclick="PCApp.copyTradeListText()" class="w-full py-2.5 rounded-2xl bg-emerald-300 text-zinc-950 neo-btn font-black text-xs active:scale-95">${this.esc(this.tr('pc.tradeCopyText', '📋 複製文字版【譲／求】'))}</button>
          </div>
        </div>

        <!-- ☁️ 小卡圖鑑備份與 Google Drive 同步 -->
        <div id="pcBackupModal" class="hidden fixed inset-0 z-[136] bg-black/80 flex items-center justify-center p-3 overflow-y-auto">
          <div class="bg-[#FFF9FB] w-full max-w-md rounded-3xl neo-box p-4 space-y-3 text-zinc-900 max-h-[92vh] overflow-y-auto">
            <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
              <div>
                <h3 class="font-black text-base leading-tight">💾 小卡圖鑑備份與雲端同步</h3>
                <p class="text-[10px] font-bold text-zinc-500">獨立保存所有系列、預覽切格與高清掃描真卡</p>
              </div>
              <button type="button" onclick="document.getElementById('pcBackupModal').classList.add('hidden')" class="w-8 h-8 rounded-full bg-pink-100 neo-btn font-black text-sm shrink-0">✕</button>
            </div>
            <div class="rounded-2xl border border-sky-200 bg-sky-50 p-2.5 space-y-2">
              <p id="pcBackupStatusText" class="text-xs font-bold text-zinc-700"></p>
              <div id="pcCloudProgressWrap" class="hidden space-y-1 pt-0.5">
                <p id="pcCloudProgressText" class="text-[11px] font-black text-blue-700">準備中...</p>
                <div class="w-full h-2.5 rounded-full bg-white border border-cheki-dark overflow-hidden">
                  <div id="pcCloudProgressBar" class="h-full bg-gradient-to-r from-sky-500 to-pink-500 transition-all duration-200" style="width: 0%"></div>
                </div>
              </div>
            </div>
            <div class="space-y-2">
              <button type="button" onclick="PCApp.syncPhotocardsToDrive()" class="w-full py-2.5 rounded-2xl bg-gradient-to-r from-sky-400 to-blue-500 text-white neo-btn font-black text-xs">☁️ 增量同步小卡圖鑑至 Google Drive</button>
              <button type="button" onclick="PCApp.restorePhotocardsFromDrive()" class="w-full py-2.5 rounded-2xl bg-emerald-300 text-zinc-950 neo-btn font-black text-xs">⬇️ 從 Google Drive 增量還原小卡圖鑑</button>
              <div class="grid grid-cols-2 gap-2 pt-1">
                <button type="button" onclick="PCApp.exportPhotocardJson()" class="py-2.5 rounded-2xl bg-amber-200 text-zinc-950 neo-btn font-black text-xs">📥 匯出本機 .json</button>
                <button type="button" onclick="document.getElementById('pcJsonImportInput').click()" class="py-2.5 rounded-2xl bg-white neo-btn font-black text-xs">📤 匯入 .json 還原</button>
              </div>
              <details id="pcBackupAdvancedDetails" class="pc-ai-collapse rounded-xl border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 text-xs">
                <summary class="font-black text-[11px] text-zinc-600 cursor-pointer select-none flex items-center justify-between gap-2">
                  <span class="flex items-center gap-1.5 min-w-0">
                    <span class="truncate">⚙️ 進階同步與暫存設定</span>
                    <span id="pcBackupAdvBadge" class="hidden px-1.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-400 text-emerald-950 text-[10px] font-black shrink-0"></span>
                  </span>
                  <span class="pc-more-chevron text-[10px] text-zinc-400 shrink-0">▾</span>
                </summary>
                <div class="pt-2 space-y-2">
                  <div class="rounded-2xl border-2 border-zinc-200 bg-white p-2.5 space-y-1.5 text-[11px] font-bold text-zinc-700">
                    <label class="flex items-center gap-2 cursor-pointer">
                      <input id="pcGdriveCleanOrphansCb" type="checkbox" checked class="w-4 h-4 accent-blue-500 rounded">
                      <span>備份時同步將本機已刪除嘅舊系列移至 Drive 垃圾桶</span>
                    </label>
                    <label class="flex items-center gap-2 cursor-pointer">
                      <input id="pcGdriveMirrorRestoreCb" type="checkbox" class="w-4 h-4 accent-pink-500 rounded">
                      <span>還原時使用「完整鏡像覆蓋」（移除雲端沒有嘅本機系列）</span>
                    </label>
                  </div>
                  <div class="grid grid-cols-2 gap-2">
                    <button type="button" id="pcBackupAuthBtn" onclick="PCApp.openGoogleAuthSettingsFromPc()" class="py-2 px-2 rounded-2xl bg-amber-100 border-2 border-cheki-dark text-zinc-900 font-black text-[11px] truncate active:scale-95">🔑 設定 Client ID</button>
                    <button type="button" onclick="if(typeof window.switchGoogleDriveAccount==='function') window.switchGoogleDriveAccount(); else PCApp.openGoogleAuthSettingsFromPc();" class="py-2 px-2 rounded-2xl bg-white border-2 border-cheki-dark text-zinc-900 font-black text-[11px] truncate active:scale-95">👤 切換 Google 帳號</button>
                  </div>
                  <button type="button" id="pcCleanCacheBtn" onclick="PCApp.cleanRedundantCaches()" class="hidden w-full py-2 px-3 rounded-2xl bg-emerald-100 border-2 border-cheki-dark text-emerald-950 font-black text-[11px] active:scale-95 transition"></button>
                </div>
              </details>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(wrap);
      this.bindAiCompareDrag();
    },

    // ------------------------------------------------------------------------
    // 1. Gemini AI 高清化（標準化原圖比例 ＋ 方向梯度自動對齊五官 ＋ 羽化補底）
    // ------------------------------------------------------------------------
    isValidGeminiKeyFormat(val) {
      const v = String(val || '').trim();
      return Boolean(v && !/\s/.test(v) && v.length >= 20 && (v.startsWith('AIza') || v.startsWith('AQ.')));
    },

    getStoredGeminiKey() {
      for (const k of ['pc_gemini_api_key', 'cheki_gemini_api_key', 'gemini_api_key', 'geminiApiKey']) {
        try {
          const v = (localStorage.getItem(k) || '').trim();
          if (this.isValidGeminiKeyFormat(v)) return v;
        } catch (_) {}
      }
      return '';
    },

    saveAiKeyFromUI() {
      const val = (document.getElementById('pcAiKeyInput')?.value || '').trim();
      if (!this.isValidGeminiKeyFormat(val)) return alert('請輸入有效的 Gemini API Key（AIza 開頭且不可含空格）！');
      try { localStorage.setItem('pc_gemini_api_key', val); } catch (_) {}
      if (typeof window.showChekiToast === 'function') window.showChekiToast('🔑 已儲存 Gemini API Key！');
    },

    clearAiKeyFromUI() {
      try { localStorage.removeItem('pc_gemini_api_key'); } catch (_) {}
      const kInp = document.getElementById('pcAiKeyInput');
      if (kInp) kInp.value = '';
      if (typeof window.showChekiToast === 'function') window.showChekiToast('🗑️ 已清除本機儲存的 Gemini API Key');
    },

    setAiModel(modelId) {
      const norm = normalizeAiModelId(modelId);
      this.aiState.model = norm;
      try { localStorage.setItem('pc_gemini_model', norm); } catch (_) {}
      const sel = document.getElementById('pcAiModelSelect');
      if (sel && sel.value !== norm) sel.value = norm;
    },

    getAiPresetsForSide(side = this.aiState.side) {
      return side === 'back' ? AI_BACK_PRESETS : AI_PRESETS;
    },

    getActiveAiPreset() {
      const presets = this.getAiPresetsForSide(this.aiState.side);
      return presets[this.aiState.preset] || presets.standard;
    },

    syncAiSelectorsUI() {
      const norm = normalizeAiModelId(this.aiState.model);
      if (norm !== this.aiState.model) {
        this.aiState.model = norm;
        try { localStorage.setItem('pc_gemini_model', norm); } catch (_) {}
      }
      const mSel = document.getElementById('pcAiModelSelect');
      if (mSel) mSel.value = norm;

      const isBack = this.aiState.side === 'back';
      const presets = this.getAiPresetsForSide(this.aiState.side);
      if (!presets[this.aiState.preset]) {
        this.aiState.preset = 'standard';
      }
      const pSel = document.getElementById('pcAiPresetSelect');
      if (pSel) {
        const targetSideKey = isBack ? 'back' : 'front';
        if (pSel._loadedSide !== targetSideKey) {
          pSel.innerHTML = Object.entries(presets)
            .map(([k, p]) => `<option value="${k}">${p.label}</option>`)
            .join('');
          pSel._loadedSide = targetSideKey;
        }
        pSel.value = this.aiState.preset;
      }

      const setTxt = (id, text) => {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
      };
      setTxt('pcAiModalSubTitle', isBack
        ? '自動鎖定背面文字、標誌與簽名座標 · 去反光均勻底色'
        : '鎖定原圖五官座標 · 去反光與前後對比');
      setTxt('pcAiCompareHint', isBack ? '左右拖動對比文字與底色' : '左右拖動對比前後');
      setTxt('pcAiAlignTitle', isBack ? '🎯 背面位置微調（如有偏移先展開）' : '🎯 五官位置微調（如有偏移先展開）');
      setTxt('pcAiImportBtnText', isBack ? '步驟 2：匯入 Gemini 背面高清圖' : '步驟 2：匯入 Gemini 高清圖');
      setTxt('pcAiStep2Hint', isBack
        ? '匯入後自動對齊背面版面座標'
        : '匯入後自動對齊五官座標');
      setTxt('pcAiApplyBtn', isBack ? '✅ 套用此高清卡背' : '✅ 套用此高清真卡');
    },

    // 將修圖前原圖統一標準化為系列精確比例矩形，確保「傳送圖 / 對比左圖 / 對齊基準」100% 一致
    async prepareStandardBeforeCanvas(rawSrc, seriesObj) {
      const im = await this.loadImgAsync(rawSrc);
      if (!im) return null;
      const spec = this.getSeriesRatioSpec(seriesObj);
      const outW = Math.round(spec.w * 1.5), outH = Math.round(spec.h * 1.5);
      const cv = document.createElement('canvas');
      cv.width = outW; cv.height = outH;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#111113';
      ctx.fillRect(0, 0, outW, outH);

      const targetRatio = outW / outH, imgRatio = im.width / im.height;
      let sx = 0, sy = 0, sw = im.width, sh = im.height;
      if (imgRatio > targetRatio) { sw = im.height * targetRatio; sx = (im.width - sw) / 2; }
      else { sh = im.width / targetRatio; sy = (im.height - sh) / 2; }
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(im, sx, sy, sw, sh, 0, 0, outW, outH);
      return cv;
    },

    async openAiRemasterModal(slotIdx, side = 'front') {
      const s = this.getActiveSeries();
      const slot = s?.slots.find(x => x.idx === slotIdx);
      if (!s || !slot) return;

      await this.hydrateSlotImages(s, slotIdx);

      this.aiState.slotIdx = slotIdx;
      this.aiState.side = side;
      this.aiState.preset = 'standard';
      this.aiState.rawAiImg = null;
      this.aiState.align = { zoom: 1, shiftX: 0, shiftY: 0 };
      this.aiState.splitPct = 50;
      this.aiState.busy = false;

      const spec = this.getSeriesRatioSpec(s);
      const radPct = side === 'back' ? (slot.backRadiusPct ?? s.backRadiusPct) : slot.radiusPct;
      const box = document.getElementById('pcAiCompareBox');
      if (box) {
        box.style.aspectRatio = spec.css;
        box.style.borderRadius = this.getSlotCssRadius(radPct, s);
      }
      document.getElementById('pcAiSideBar')?.classList.toggle('hidden', !(this.hasSlotImg(slot, 'realBackImg') || this.hasSeriesImg(s, 'backImage')));

      this.syncAiSelectorsUI();
      const kInp = document.getElementById('pcAiKeyInput');
      if (kInp) kInp.value = this.getStoredGeminiKey();
      const adv = document.getElementById('pcAiApiAdvancedDetails');
      if (adv) adv.open = false;
      const alignDet = document.getElementById('pcAiAlignDetails');
      if (alignDet) alignDet.open = false;

      document.getElementById('pcAiRemasterModal')?.classList.remove('hidden');
      await this.loadAiSideSource(s, slot, side);
    },

    async loadAiSideSource(s, slot, side) {
      const isBack = side === 'back';
      const rawSrc = isBack
        ? (slot.rawRectBackImg || slot.realBackImg || s.backImage)
        : (slot.rawRectImg || slot.realImg || slot.sampleImg);

      this.aiState.beforeDataUrl = rawSrc || '';
      this.aiState.beforeCanvas = null;
      this.refreshAiModalPreviewState();

      if (rawSrc) {
        const stdCv = await this.prepareStandardBeforeCanvas(rawSrc, s);
        if (stdCv && this.aiState.slotIdx === slot.idx && this.aiState.side === side) {
          this.aiState.beforeCanvas = stdCv;
          this.aiState.beforeDataUrl = stdCv.toDataURL('image/jpeg', 0.94);
          this.refreshAiModalPreviewState();
        }
      }
    },

    closeAiRemasterModal() {
      if (this.aiState.busy && !confirm('仍在處理中，確定關閉嗎？')) return;
      this.aiState.busy = false;
      document.getElementById('pcAiRemasterModal')?.classList.add('hidden');
    },

    async setAiTargetSide(side) {
      if (this.aiState.busy) return;
      const s = this.getActiveSeries();
      const slot = s?.slots.find(x => x.idx === this.aiState.slotIdx);
      if (!s || !slot) return;
      this.aiState.side = side;
      this.aiState.preset = 'standard';
      this.aiState.rawAiImg = null;
      this.aiState.align = { zoom: 1, shiftX: 0, shiftY: 0 };
      const radPct = side === 'back' ? (slot.backRadiusPct ?? s.backRadiusPct) : slot.radiusPct;
      const box = document.getElementById('pcAiCompareBox');
      if (box) {
        box.style.borderRadius = this.getSlotCssRadius(radPct, s);
      }
      const alignDet = document.getElementById('pcAiAlignDetails');
      if (alignDet) alignDet.open = false;
      this.syncAiSelectorsUI();
      await this.loadAiSideSource(s, slot, side);
    },

    // 核心演算法：方向梯度互相關 (Signed-Gradient ZNCC) 自動對齊原圖與 AI 圖五官座標
    computeAutoAlignment(beforeCv, aiImg, spec) {
      if (!beforeCv || !aiImg) return { zoom: 1, shiftX: 0, shiftY: 0 };

      const refW = 96;
      const refH = Math.max(96, Math.round(refW * (spec.h / spec.w)));
      const targetRatio = spec.w / spec.h;
      const imgRatio = aiImg.width / aiImg.height;
      const relW = imgRatio > targetRatio ? (imgRatio / targetRatio) : 1;
      const relH = imgRatio > targetRatio ? 1 : (targetRatio / imgRatio);

      const extractGradients = (src, w, h) => {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(src, 0, 0, w, h);
        const d = ctx.getImageData(0, 0, w, h).data;
        const lum = new Float32Array(w * h);
        for (let i = 0, p = 0; i < d.length; i += 4, p++) {
          lum[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        }
        const gx = new Float32Array(w * h), gy = new Float32Array(w * h);
        for (let y = 1; y < h - 1; y++) {
          const off = y * w;
          for (let x = 1; x < w - 1; x++) {
            gx[off + x] = lum[off + x + 1] - lum[off + x - 1];
            gy[off + x] = lum[off + w + x] - lum[off - w + x];
          }
        }
        return { gx, gy };
      };

      const refG = extractGradients(beforeCv, refW, refH);
      const sw = Math.max(84, Math.min(144, Math.round(refW * relW)));
      const sh = Math.max(84, Math.round(sw / imgRatio));
      const aiG = extractGradients(aiImg, sw, sh);

      const x0 = Math.round(refW * 0.10), x1 = Math.round(refW * 0.90);
      const y0 = Math.round(refH * 0.08), y1 = Math.round(refH * 0.88);

      const scoreTransform = (zoom, shiftX, shiftY, stride, bilinear) => {
        const invW = 1 / (relW * zoom), invH = 1 / (relH * zoom);
        const offU = 0.5 + shiftX / 100, offV = 0.5 + shiftY / 100;
        let dot = 0, eRef = 0, eAi = 0, valid = 0, total = 0;

        for (let y = y0; y < y1; y += stride) {
          const av = ((y + 0.5) / refH - offV) * invH + 0.5;
          const rOff = y * refW;
          for (let x = x0; x < x1; x += stride) {
            total++;
            if (av <= 0.015 || av >= 0.985) continue;
            const au = ((x + 0.5) / refW - offU) * invW + 0.5;
            if (au <= 0.015 || au >= 0.985) continue;

            const rgx = refG.gx[rOff + x], rgy = refG.gy[rOff + x];
            let agx, agy;
            if (bilinear) {
              const ax = au * sw - 0.5, ay = av * sh - 0.5;
              const ix = ax | 0, iy = ay | 0;
              const fx = ax - ix, fy = ay - iy, ifx = 1 - fx, ify = 1 - fy;
              const p00 = iy * sw + ix, p10 = p00 + 1, p01 = p00 + sw, p11 = p01 + 1;
              const w00 = ifx * ify, w10 = fx * ify, w01 = ifx * fy, w11 = fx * fy;
              agx = aiG.gx[p00] * w00 + aiG.gx[p10] * w10 + aiG.gx[p01] * w01 + aiG.gx[p11] * w11;
              agy = aiG.gy[p00] * w00 + aiG.gy[p10] * w10 + aiG.gy[p01] * w01 + aiG.gy[p11] * w11;
            } else {
              const p = ((av * sh) | 0) * sw + ((au * sw) | 0);
              agx = aiG.gx[p]; agy = aiG.gy[p];
            }
            dot += rgx * agx + rgy * agy;
            eRef += rgx * rgx + rgy * rgy;
            eAi += agx * agx + agy * agy;
            valid++;
          }
        }
        if (valid < total * 0.72 || eRef < 1 || eAi < 1) return -1;
        return dot / Math.sqrt(eRef * eAi);
      };

      const baseScore = scoreTransform(1, 0, 0, 1, true);
      let best = { zoom: 1, shiftX: 0, shiftY: 0, score: baseScore };

      // 第 1 階段：粗搜尋（涵蓋 AI 縮放 84%～116% 與平移 ±12%）
      for (let z = 0.84; z <= 1.1601; z += 0.02) {
        for (let sy = -12; sy <= 12.01; sy += 1.5) {
          for (let sx = -9; sx <= 9.01; sx += 1.5) {
            const sc = scoreTransform(z, sx, sy, 3, false);
            if (sc > best.score) best = { zoom: z, shiftX: sx, shiftY: sy, score: sc };
          }
        }
      }

      // 第 2 階段：雙線性插值中精度搜尋
      let center = { ...best };
      for (let z = center.zoom - 0.025; z <= center.zoom + 0.0251; z += 0.005) {
        if (z < 0.82 || z > 1.18) continue;
        for (let sy = center.shiftY - 2.0; sy <= center.shiftY + 2.01; sy += 0.4) {
          for (let sx = center.shiftX - 2.0; sx <= center.shiftX + 2.01; sx += 0.4) {
            const sc = scoreTransform(z, sx, sy, 2, true);
            if (sc > best.score) best = { zoom: z, shiftX: sx, shiftY: sy, score: sc };
          }
        }
      }

      // 第 3 階段：亞像素級精修 (0.1% 精度)
      for (const [dz, ds] of [[0.002, 0.15], [0.001, 0.05]]) {
        let improved = true;
        while (improved) {
          improved = false;
          for (const sz of [-dz, 0, dz]) {
            for (const sy of [-ds, 0, ds]) {
              for (const sx of [-ds, 0, ds]) {
                if (sz === 0 && sx === 0 && sy === 0) continue;
                const nz = best.zoom + sz, nx = best.shiftX + sx, ny = best.shiftY + sy;
                if (nz < 0.82 || nz > 1.18 || Math.abs(nx) > 14 || Math.abs(ny) > 14) continue;
                const sc = scoreTransform(nz, nx, ny, 1, true);
                if (sc > best.score + 1e-5) {
                  best = { zoom: nz, shiftX: nx, shiftY: ny, score: sc };
                  improved = true;
                }
              }
            }
          }
        }
      }

      if (best.score < 0.20 || best.score < baseScore + 0.005) {
        return { zoom: 1, shiftX: 0, shiftY: 0 };
      }
      return {
        zoom: Number(best.zoom.toFixed(3)),
        shiftX: Number(best.shiftX.toFixed(2)),
        shiftY: Number(best.shiftY.toFixed(2))
      };
    },

    // 將對齊後的 AI 圖片繪製到指定畫布（若極邊緣因 AI 裁切而內縮，自動用原圖柔和羽化補底）
    drawAlignedAiToCtx(ctx, W, H, beforeCv, aiImg, align) {
      ctx.clearRect(0, 0, W, H);
      if (beforeCv) ctx.drawImage(beforeCv, 0, 0, W, H);
      else { ctx.fillStyle = '#111113'; ctx.fillRect(0, 0, W, H); }
      if (!aiImg) return;

      const targetRatio = W / H, imgRatio = aiImg.width / aiImg.height;
      const relW = imgRatio > targetRatio ? (imgRatio / targetRatio) : 1;
      const relH = imgRatio > targetRatio ? 1 : (targetRatio / imgRatio);

      const zoom = align?.zoom || 1;
      const dw = W * relW * zoom, dh = H * relH * zoom;
      const dx = (0.5 + (align?.shiftX || 0) / 100) * W - dw / 2;
      const dy = (0.5 + (align?.shiftY || 0) / 100) * H - dh / 2;

      const needFeather = beforeCv && (dx > 1 || dy > 1 || (dx + dw) < W - 1 || (dy + dh) < H - 1);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';

      if (!needFeather) {
        ctx.drawImage(aiImg, dx, dy, dw, dh);
        return;
      }

      const tmp = this._aiTmpCanvas || (this._aiTmpCanvas = document.createElement('canvas'));
      tmp.width = W; tmp.height = H;
      const tCtx = tmp.getContext('2d');
      tCtx.clearRect(0, 0, W, H);
      tCtx.imageSmoothingEnabled = true; tCtx.imageSmoothingQuality = 'high';
      tCtx.drawImage(aiImg, dx, dy, dw, dh);

      const f = Math.max(8, Math.round(W * 0.025));
      tCtx.globalCompositeOperation = 'destination-out';
      const fadeEdge = (x0, y0, x1, y1, rx, ry, rw, rh) => {
        const g = tCtx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        tCtx.fillStyle = g; tCtx.fillRect(rx, ry, rw, rh);
      };
      if (dx > 1) fadeEdge(dx, 0, dx + f, 0, Math.max(0, dx - 2), 0, f + 2, H);
      if (dx + dw < W - 1) fadeEdge(dx + dw, 0, dx + dw - f, 0, dx + dw - f, 0, f + 2, H);
      if (dy > 1) fadeEdge(0, dy, 0, dy + f, 0, Math.max(0, dy - 2), W, f + 2);
      if (dy + dh < H - 1) fadeEdge(0, dy + dh, 0, dy + dh - f, 0, dy + dh - f, W, f + 2);
      tCtx.globalCompositeOperation = 'source-over';

      ctx.drawImage(tmp, 0, 0);
    },

    renderAiAfterPreviewCanvas() {
      const cv = document.getElementById('pcAiAfterCanvas');
      const s = this.getActiveSeries();
      if (!cv || !s || !this.aiState.rawAiImg) return;
      const spec = this.getSeriesRatioSpec(s);
      const pw = Math.round(spec.preW * 1.6), ph = Math.round(spec.preH * 1.6);
      if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
      this.drawAlignedAiToCtx(cv.getContext('2d'), pw, ph, this.aiState.beforeCanvas, this.aiState.rawAiImg, this.aiState.align);
    },

    syncAiAlignSlidersUI() {
      const { zoom, shiftX, shiftY } = this.aiState.align;
      const zPct = Number((zoom * 100).toFixed(1));
      const setV = (id, v) => { const el = document.getElementById(id); if (el) el.value = String(v); };
      const setT = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
      setV('pcAiAlignZoom', zPct);
      setV('pcAiAlignX', shiftX);
      setV('pcAiAlignY', shiftY);
      setT('pcAiAlignZoomVal', `${zPct}%`);
      setT('pcAiAlignXVal', `${shiftX > 0 ? '+' : ''}${shiftX}%`);
      setT('pcAiAlignYVal', `${shiftY > 0 ? '+' : ''}${shiftY}%`);
    },

    onAiAlignInput() {
      this.aiState.align = {
        zoom: Number(document.getElementById('pcAiAlignZoom')?.value || 100) / 100,
        shiftX: Number(document.getElementById('pcAiAlignX')?.value || 0),
        shiftY: Number(document.getElementById('pcAiAlignY')?.value || 0)
      };
      this.syncAiAlignSlidersUI();
      if (!this._aiPreviewRaf) {
        this._aiPreviewRaf = requestAnimationFrame(() => {
          this._aiPreviewRaf = null;
          this.renderAiAfterPreviewCanvas();
        });
      }
    },

    runAutoAlignCurrentAi() {
      const s = this.getActiveSeries();
      if (!s || !this.aiState.rawAiImg) return;
      this.aiState.align = this.computeAutoAlignment(this.aiState.beforeCanvas, this.aiState.rawAiImg, this.getSeriesRatioSpec(s));
      this.syncAiAlignSlidersUI();
      this.renderAiAfterPreviewCanvas();
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(12);
      if (typeof window.showChekiToast === 'function') {
        window.showChekiToast(this.aiState.side === 'back' ? '🎯 已重新執行背面文字與版面對齊！' : '🎯 已重新執行自動五官像素對齊！', 2400);
      }
    },

    resetAiAlignment() {
      this.aiState.align = { zoom: 1, shiftX: 0, shiftY: 0 };
      this.syncAiAlignSlidersUI();
      this.renderAiAfterPreviewCanvas();
    },

    refreshAiModalPreviewState() {
      const isBack = this.aiState.side === 'back';
      const bF = document.getElementById('pcAiSideFront');
      const bB = document.getElementById('pcAiSideBack');
      if (bF) bF.className = `py-1.5 rounded-xl border-2 border-cheki-dark font-black text-xs ${!isBack ? 'bg-emerald-400 text-zinc-950' : 'bg-zinc-100 text-zinc-500'}`;
      if (bB) bB.className = `py-1.5 rounded-xl border-2 border-cheki-dark font-black text-xs ${isBack ? 'bg-amber-300 text-zinc-950' : 'bg-zinc-100 text-zinc-500'}`;

      const hasAfter = Boolean(this.aiState.rawAiImg);
      const beforeImg = document.getElementById('pcAiBeforeImg');
      const afterCv = document.getElementById('pcAiAfterCanvas');
      const p = this.aiState.splitPct ?? 50;

      if (beforeImg) {
        beforeImg.src = this.aiState.beforeDataUrl || '';
        beforeImg.style.clipPath = hasAfter ? `inset(0 ${100 - p}% 0 0)` : 'none';
      }
      if (afterCv) {
        afterCv.classList.toggle('hidden', !hasAfter);
        if (hasAfter) this.renderAiAfterPreviewCanvas();
      }

      ['pcAiDividerLine', 'pcAiBeforeTag', 'pcAiAfterTag', 'pcAiCompareSliderWrap', 'pcAiResultActions'].forEach(id => {
        document.getElementById(id)?.classList.toggle('hidden', !hasAfter);
      });
      const wfDet = document.getElementById('pcAiWorkflowDetails');
      const wfSum = document.getElementById('pcAiWorkflowSummary');
      const wfBody = document.getElementById('pcAiWorkflowBody');
      if (wfSum) wfSum.classList.toggle('hidden', !hasAfter);
      if (wfBody) wfBody.classList.toggle('pt-2', hasAfter);
      if (wfDet) wfDet.open = !hasAfter;
      const rng = document.getElementById('pcAiCompareRange');
      if (rng) rng.value = String(p);
      const line = document.getElementById('pcAiDividerLine');
      if (line) line.style.left = `${p}%`;
      if (hasAfter) this.syncAiAlignSlidersUI();
    },

    updateAiCompareSplit(pct) {
      const p = Math.max(0, Math.min(100, Number(pct) || 50));
      this.aiState.splitPct = p;
      const beforeImg = document.getElementById('pcAiBeforeImg');
      const line = document.getElementById('pcAiDividerLine');
      if (beforeImg) beforeImg.style.clipPath = `inset(0 ${100 - p}% 0 0)`;
      if (line) line.style.left = `${p}%`;
    },

    bindAiCompareDrag() {
      const box = document.getElementById('pcAiCompareBox');
      if (!box || box._dragBound) return;
      box._dragBound = true;
      let dragging = false;
      const updateFromEvent = (e) => {
        if (!this.aiState.rawAiImg) return;
        const rect = box.getBoundingClientRect();
        if (!rect || rect.width <= 0) return;
        const pct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
        this.updateAiCompareSplit(pct);
        const rng = document.getElementById('pcAiCompareRange');
        if (rng) rng.value = String(Math.round(pct));
      };
      box.addEventListener?.('pointerdown', (e) => {
        if (!this.aiState.rawAiImg) return;
        dragging = true;
        box.setPointerCapture?.(e.pointerId);
        updateFromEvent(e);
      });
      box.addEventListener?.('pointermove', (e) => {
        if (!dragging) return;
        updateFromEvent(e);
      });
      const stopDrag = () => { dragging = false; };
      box.addEventListener?.('pointerup', stopDrag);
      box.addEventListener?.('pointercancel', stopDrag);
    },

    copyTextSync(text) {
      if (typeof window.copyTextWithoutConsumingShareGesture === 'function') {
        return window.copyTextWithoutConsumingShareGesture(text);
      }
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.readOnly = true;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;font-size:16px;';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, text.length);
        const ok = document.execCommand('copy');
        ta.remove();
        return Boolean(ok);
      } catch (_) { return false; }
    },

    dataUrlToShareFileSync(dataUrl, baseName = 'Photocard') {
      if (typeof window.dataUrlToFileSync === 'function') {
        return window.dataUrlToFileSync(dataUrl, baseName);
      }
      if (!dataUrl || typeof dataUrl !== 'string') return null;
      const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl);
      if (!match) return null;
      try {
        let mime = match[1].toLowerCase();
        let ext = 'jpg';
        if (mime === 'image/png') ext = 'png';
        else if (mime === 'image/webp') ext = 'webp';
        else mime = 'image/jpeg';
        const bin = atob(match[2]);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const blob = new Blob([bytes], { type: mime });
        const cleanBase = String(baseName || 'Photocard').replace(/\.(jpg|jpeg|png|webp)$/i, '');
        const fileName = `${cleanBase}.${ext}`;
        const file = new File([bytes], fileName, { type: mime });
        return { blob, file, mime, ext, fileName };
      } catch (_) { return null; }
    },

    safeCanShare(payload) {
      try {
        return typeof navigator.canShare === 'function' && navigator.canShare(payload);
      } catch (_) {
        return false;
      }
    },

    async copyTextReliable(text) {
      try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; } } catch (_) {}
      return this.copyTextSync(text);
    },

    async prepareCleanJpegFile(dataUrl, baseName) {
      const im = await this.loadImgAsync(dataUrl);
      if (!im) throw new Error('無法讀取小卡圖片');
      const c = document.createElement('canvas');
      c.width = im.width; c.height = im.height;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(im, 0, 0);
      const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.95));
      return { blob, file: new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' }) };
    },

    async sendCardToGeminiApp() {
      const s = this.getActiveSeries();
      const slot = s?.slots.find(x => x.idx === this.aiState.slotIdx);
      if (!s || !this.aiState.beforeDataUrl) return alert('找不到可傳送的小卡圖片！');

      const preset = this.getActiveAiPreset();
      const sideSuffix = this.aiState.side === 'back' ? '_back' : '';
      const baseName = `${this.safeFileName(s.title)}_${String(slot?.idx || 0).padStart(3, '0')}${sideSuffix}`;

      // iOS Safari 嚴格要求在點擊當下「零 await」內同步觸發 navigator.share()，否則 user activation 會即時失效！
      const copiedSync = this.copyTextSync(preset.appPrompt);
      if (window.ChekiNative?.isNative?.()) {
        if (!copiedSync) await this.copyTextReliable(preset.appPrompt);
        const ok = await window.ChekiNative.exportOrShareFile({
          dataUrl: this.aiState.beforeDataUrl,
          filename: `${baseName}_for_Gemini.jpg`,
          title: 'Gemini Photocard Remaster',
          text: preset.appPrompt,
        });
        if (ok) return;
      }
      const syncParsed = this.dataUrlToShareFileSync(this.aiState.beforeDataUrl, baseName);

      if (syncParsed && typeof navigator.share === 'function') {
        const canWithText = this.safeCanShare({ files: [syncParsed.file], text: preset.appPrompt });
        const canFileOnly = !canWithText && (typeof navigator.canShare !== 'function' || this.safeCanShare({ files: [syncParsed.file] }));
        if (canWithText || canFileOnly) {
          if (typeof window.showChekiToast === 'function') {
            window.showChekiToast(
              this.aiState.side === 'back' ? '📋 背面修復指令已複製！請點選 Gemini 並貼上指令 ✨' : '📋 指令已複製！請點選 Gemini 並貼上指令 ✨',
              4200
            );
          }
          try {
            await navigator.share(
              canWithText
                ? { files: [syncParsed.file], text: preset.appPrompt, title: 'Gemini 小卡超高清化' }
                : { files: [syncParsed.file], title: 'Gemini 小卡超高清化' }
            );
            if (!copiedSync && navigator.clipboard?.writeText) {
              navigator.clipboard.writeText(preset.appPrompt).catch(() => {});
            }
            return;
          } catch (err) {
            if (err && err.name === 'AbortError') return;
            console.warn('[ChekiPocket] sendCardToGeminiApp share failed:', err);
          }
        }
      }

      // 桌面版或不支援檔案分享時，改為複製指令＋直接下載原圖
      try {
        if (!copiedSync) await this.copyTextReliable(preset.appPrompt);
        const res = syncParsed || await this.prepareCleanJpegFile(this.aiState.beforeDataUrl, baseName);
        this.triggerBlobDownload(res.blob, `${baseName}_for_Gemini.${syncParsed?.ext || 'jpg'}`);
        if (typeof window.showChekiToast === 'function') {
          window.showChekiToast(
            this.aiState.side === 'back' ? '📋 已複製背面修復指令並下載原圖！打開 Gemini App 上傳貼上即可' : '📋 已複製保真指令並下載原圖！打開 Gemini App 上傳貼上即可',
            4200
          );
        }
      } catch (err) {
        alert('請改按下方「備用：存圖＋複製指令」手動上傳至 Gemini App！');
      }
    },

    async copyPromptAndDownloadCard() {
      const s = this.getActiveSeries();
      const slot = s?.slots.find(x => x.idx === this.aiState.slotIdx);
      if (!s || !this.aiState.beforeDataUrl) return;
      const preset = this.getActiveAiPreset();
      await this.copyTextReliable(preset.appPrompt);
      const sideSuffix = this.aiState.side === 'back' ? '_back' : '';
      const baseName = `${this.safeFileName(s.title)}_${String(slot?.idx || 0).padStart(3, '0')}${sideSuffix}`;
      const { blob } = await this.prepareCleanJpegFile(this.aiState.beforeDataUrl, baseName);
      this.triggerBlobDownload(blob, `${baseName}_for_Gemini.jpg`);
      if (typeof window.showChekiToast === 'function') {
        window.showChekiToast(this.aiState.side === 'back' ? '✅ 已複製背面修復指令並下載原圖！' : '✅ 已複製保真指令並下載原圖！', 3600);
      }
    },

    openGeminiWebApp() { window.open('https://gemini.google.com/app', '_blank', 'noopener'); },

    // 匯出最終對齊好的高清雙層圖檔（無損矩形底圖 ＋ 精確圓角展示圖）
    buildFinalAlignedAiCanvases(seriesObj, slotObj, side) {
      const spec = this.getSeriesRatioSpec(seriesObj);
      const outW = Math.round(spec.w * 1.5), outH = Math.round(spec.h * 1.5);

      const rectCv = document.createElement('canvas');
      rectCv.width = outW; rectCv.height = outH;
      this.drawAlignedAiToCtx(rectCv.getContext('2d'), outW, outH, this.aiState.beforeCanvas, this.aiState.rawAiImg, this.aiState.align);

      const radPct = side === 'back'
        ? (typeof slotObj?.backRadiusPct === 'number' ? slotObj.backRadiusPct : 6)
        : (typeof slotObj?.radiusPct === 'number' ? slotObj.radiusPct : 6);
      const rPx = outW * (radPct / 100);

      const cardCv = document.createElement('canvas');
      cardCv.width = outW; cardCv.height = outH;
      const cCtx = cardCv.getContext('2d');
      if (rPx > 0.5) { this.pcRoundRectPath(cCtx, 0, 0, outW, outH, rPx); cCtx.clip(); }
      cCtx.drawImage(rectCv, 0, 0);

      return { rectCv, cardCv, rPx };
    },

    async loadAndAutoAlignAiSource(rawSrc, s) {
      const im = await this.loadImgAsync(rawSrc);
      if (!im) throw new Error('AI 圖片解碼失敗');
      this.aiState.rawAiImg = im;
      this.aiState.align = this.computeAutoAlignment(this.aiState.beforeCanvas, im, this.getSeriesRatioSpec(s));
      const alignDet = document.getElementById('pcAiAlignDetails');
      if (alignDet) alignDet.open = false;
      this.refreshAiModalPreviewState();
    },

    async importFromGeminiAppFile(e) {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const s = this.getActiveSeries();
      if (!s) return;

      const overlay = document.getElementById('pcAiLoadingOverlay');
      const msgEl = document.getElementById('pcAiLoadingMsg');
      if (overlay) overlay.classList.remove('hidden');
      if (msgEl) {
        msgEl.textContent = this.aiState.side === 'back'
          ? '🎯 正在自動計算並對齊背面文字與版面座標...'
          : '🎯 正在自動計算並對齊五官座標...';
      }

      await new Promise(r => setTimeout(r, 25));
      const objUrl = URL.createObjectURL(file);
      try {
        await this.loadAndAutoAlignAiSource(objUrl, s);
        if (typeof window.triggerHaptic === 'function') window.triggerHaptic(16);
        if (typeof window.showChekiToast === 'function') {
          window.showChekiToast(
            this.aiState.side === 'back'
              ? '✨ 已匯入並自動對齊背面版面！可拉動滑桿檢視文字與底色'
              : '✨ 已匯入並自動對齊五官！可拉動滑桿檢視或微調',
            3600
          );
        }
      } catch (err) {
        alert('❌ 匯入失敗：' + (err.message || err));
      } finally {
        URL.revokeObjectURL(objUrl);
        if (overlay) overlay.classList.add('hidden');
      }
    },

    classifyGeminiApiError(status, errJson, errMsg = '') {
      const details = Array.isArray(errJson?.error?.details) ? errJson.error.details : [];
      const reason = String(details.find(d => d && typeof d.reason === 'string')?.reason || '').toUpperCase();
      const msg = String(errJson?.error?.message || errMsg || '').trim();
      const lower = msg.toLowerCase();

      if (
        status === 401 ||
        reason === 'API_KEY_INVALID' ||
        lower.includes('api key not valid') ||
        lower.includes('invalid api key') ||
        lower.includes('access_token_type_unsupported')
      ) {
        return { fatal: true, retryable: false, hint: 'API Key 無效或格式不正確，請重新檢查 Google AI Studio 金鑰。' };
      }

      if (
        status === 403 &&
        (reason === 'SERVICE_DISABLED' ||
         reason === 'API_KEY_SERVICE_BLOCKED' ||
         lower.includes('has not been used') ||
         lower.includes('service is disabled') ||
         lower.includes('api_key_service_blocked'))
      ) {
        return { fatal: true, retryable: false, hint: '此金鑰所屬專案尚未啟用 Generative Language API，或受金鑰限制阻擋。' };
      }

      if (status === 404 || lower.includes('not found') || lower.includes('not supported')) {
        return { fatal: false, retryable: true, hint: '此帳戶／區域暫未開放該模型' };
      }
      if (status === 403) {
        return { fatal: false, retryable: true, hint: '該模型權限或計費分層受限 (403)' };
      }
      if (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
        return { fatal: false, retryable: true, hint: '該模型配額已滿或免費額度為 0 (429)' };
      }
      if (status >= 500 && status < 600) {
        return { fatal: false, retryable: true, hint: `Google 伺服器暫時繁忙 (${status})` };
      }
      if (status === 0) {
        return { fatal: false, retryable: true, hint: msg || '網絡連線逾時或失敗' };
      }
      return { fatal: true, retryable: false, hint: msg || `HTTP ${status}` };
    },

    async runGeminiPhotocardHD() {
      if (this.aiState.busy) return;
      const s = this.getActiveSeries();
      if (!s || !this.aiState.beforeDataUrl) return;

      const apiKey = (document.getElementById('pcAiKeyInput')?.value || '').trim() || this.getStoredGeminiKey();
      if (!apiKey) return alert('請先貼上 AIza 開頭的 Gemini API Key，或直接使用上方「手機 Gemini App 直連」！');
      if (!this.isValidGeminiKeyFormat(apiKey)) {
        return alert('請輸入有效的 Gemini API Key（AIza 開頭且不含空格），或改用上方「手機 Gemini App 直連」！');
      }
      try { localStorage.setItem('pc_gemini_api_key', apiKey); } catch (_) {}

      const overlay = document.getElementById('pcAiLoadingOverlay');
      const msgEl = document.getElementById('pcAiLoadingMsg');
      this.aiState.busy = true;
      if (overlay) overlay.classList.remove('hidden');

      const redactKey = (txt) => String(txt || '').split(apiKey).join('[REDACTED]');

      try {
        const im = await this.loadImgAsync(this.aiState.beforeDataUrl);
        if (!im) throw new Error('無法讀取原始小卡圖片');
        const scale = Math.min(1, 1280 / Math.max(im.width, im.height));
        const c = document.createElement('canvas');
        c.width = Math.round(im.width * scale); c.height = Math.round(im.height * scale);
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(im, 0, 0, c.width, c.height);
        const b64 = c.toDataURL('image/jpeg', 0.93).split(',')[1];

        const preset = this.getActiveAiPreset();
        const primaryModel = normalizeAiModelId(this.aiState.model);
        this.aiState.model = primaryModel;
        this.syncAiSelectorsUI?.();

        const tryModels = [primaryModel, ...AI_MODELS.map(m => m.id).filter(id => id !== primaryModel)];
        let rawOut = '', usedModel = '';
        const attempts = [];

        for (let idx = 0; idx < tryModels.length; idx++) {
          const mId = tryModels[idx];
          if (msgEl) {
            msgEl.textContent = idx === 0
              ? `✨ Gemini (${mId}) 重繪中...`
              : `🔄 正自動切換備用模型 (${mId}) 重繪中...`;
          }
          try {
            const resp = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mId)}:generateContent`,
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'x-goog-api-key': apiKey
                },
                body: JSON.stringify({
                  contents: [{ parts: [{ text: preset.apiPrompt }, { inline_data: { mime_type: 'image/jpeg', data: b64 } }] }],
                  generationConfig: { responseModalities: ['IMAGE', 'TEXT'] }
                })
              }
            );
            const json = await resp.json().catch(() => ({}));
            if (!resp.ok) {
              const cls = this.classifyGeminiApiError(resp.status, json, `HTTP ${resp.status}`);
              attempts.push({ model: mId, status: resp.status, hint: redactKey(cls.hint) });
              if (cls.fatal) {
                throw new Error(redactKey(cls.hint));
              }
              continue;
            }
            const inl = (json?.candidates?.[0]?.content?.parts || []).map(p => p.inlineData || p.inline_data).find(x => x?.data);
            if (inl) {
              rawOut = `data:${inl.mimeType || inl.mime_type || 'image/png'};base64,${inl.data}`;
              usedModel = mId;
              break;
            }
            const blockReason = json?.promptFeedback?.blockReason || json?.candidates?.[0]?.finishReason || '';
            attempts.push({
              model: mId,
              status: 200,
              hint: blockReason ? `模型僅回傳文字／原因：${blockReason}` : '模型未回傳影像'
            });
          } catch (err) {
            if (err && err._isFatalApiErr) throw err;
            if (!attempts.some(a => a.model === mId)) {
              const netCls = this.classifyGeminiApiError(0, null, redactKey(err?.message || '網絡請求失敗'));
              attempts.push({ model: mId, status: 0, hint: netCls.hint });
              continue;
            }
            throw err;
          }
        }

        if (!rawOut) {
          const summary = attempts.map(a => `• ${a.model}: ${a.hint}`).join('\n');
          throw new Error(
            (summary ? `已嘗試所有可用圖像模型仍未能生成：\n${summary}` : '模型未回傳影像') +
            '\n\n💡 建議：可直接改用上方零 API 費用嘅「📱 手機 Gemini App 直連」匯入高清圖！'
          );
        }

        if (msgEl) {
          msgEl.textContent = this.aiState.side === 'back'
            ? '🎯 正在自動對齊背面文字與版面座標...'
            : '🎯 正在自動對齊五官座標...';
        }
        await this.loadAndAutoAlignAiSource(rawOut, s);
        if (usedModel && usedModel !== primaryModel && typeof window.showChekiToast === 'function') {
          window.showChekiToast(`✨ 主選模型暫時受限，已自動改用 ${usedModel} 完成超高清重繪！`, 3800);
        }
      } catch (err) {
        alert('❌ AI 高清化失敗：\n' + redactKey(err?.message || err));
      } finally {
        this.aiState.busy = false;
        if (overlay) overlay.classList.add('hidden');
      }
    },

    async applyAiRemasterResult() {
      const s = this.getActiveSeries();
      const slot = s?.slots.find(x => x.idx === this.aiState.slotIdx);
      if (!s || !slot || !this.aiState.rawAiImg) return;

      const { rectCv } = this.buildFinalAlignedAiCanvases(s, slot, this.aiState.side);
      const rectUrl = rectCv.toDataURL('image/jpeg', 0.90);

      if (this.aiState.side === 'back') {
        await this.hydrateSlotImages(s, slot.idx);
        if (!this.hasSlotImg(slot, 'preAiBackImg') && slot.realBackImg) {
          this.setSlotImgField(slot, 'preAiBackImg', slot.realBackImg);
        }
        this.setSlotImgField(slot, 'realBackImg', rectUrl);
        this.setSlotImgField(slot, 'rawRectBackImg', '');
        this.state.autoFlipSlotOnce = slot.idx;
      } else {
        await this.hydrateSlotImages(s, slot.idx);
        if (!this.hasSlotImg(slot, 'preAiRealImg') && slot.realImg) {
          this.setSlotImgField(slot, 'preAiRealImg', slot.realImg);
        }
        this.setSlotImgField(slot, 'realImg', rectUrl);
        this.setSlotImgField(slot, 'rawRectImg', '');
        slot.isAiHD = true;
        if ((slot.qty || 0) === 0) { slot.qty = 1; slot.wish = false; this.state.justUnlockedIdx = slot.idx; }
      }
      const savedOk = await this.saveSeries(s, { dirtySlotIdx: slot.idx });
      if (!savedOk) {
        await this.loadSeriesList();
        this.renderDex();
        return;
      }
      document.getElementById('pcAiRemasterModal')?.classList.add('hidden');
      this.onSlotClick(slot.idx);
      this.renderDex();
      if (typeof window.showChekiToast === 'function') window.showChekiToast('✨ 已套用像素級對齊的 AI 超高清真卡！', 3400);
    },

    downloadAiPreviewPng() {
      const s = this.getActiveSeries();
      const slot = s?.slots.find(x => x.idx === this.aiState.slotIdx);
      if (!s || !this.aiState.rawAiImg) return;
      const { cardCv } = this.buildFinalAlignedAiCanvases(s, slot, this.aiState.side);
      cardCv.toBlob((blob) => {
        if (!blob) return;
        this.triggerBlobDownload(blob, `${this.safeFileName(s.title)}_#${String(slot?.idx || 0).padStart(3, '0')}_AI_HD.png`);
      }, 'image/png');
    },

    // ------------------------------------------------------------------------
    // 2. 單卡與整套下載中心（單張 PNG / 雙面紀念卡 / 收藏海報 / 一鍵 ZIP）
    // ------------------------------------------------------------------------
    async downloadSingleSlotImage(slotIdx, side = 'front') {
      const s = this.getActiveSeries();
      const slot = s?.slots.find(x => x.idx === slotIdx);
      if (!s || !slot) return;
      const hasReal = this.hasSlotImg(slot, 'realImg');
      const src = side === 'back'
        ? ((await this.loadSlotImageFromDbOrMem(s, slot, 'realBackImg')) || (await this.loadSlotImageFromDbOrMem(s, null, 'backImage')))
        : ((await this.loadSlotImageFromDbOrMem(s, slot, 'realImg')) || (await this.loadSlotImageFromDbOrMem(s, slot, 'sampleImg')));
      if (!src) return alert('此面尚未有圖片可下載！');
      const radPct = side === 'back'
        ? (typeof slot.backRadiusPct === 'number' ? slot.backRadiusPct : (typeof s.backRadiusPct === 'number' ? s.backRadiusPct : 6))
        : (typeof slot.radiusPct === 'number' ? slot.radiusPct : 6);
      const blob = await this.dataUrlToPngBlob(src, radPct);
      if (!blob) return;
      const num = String(slot.idx).padStart(3, '0');
      const vName = this.safeFileName(slot.variant || 'var');
      const suffix = side === 'back' ? 'back' : (hasReal ? 'real' : 'sample');
      this.triggerBlobDownload(blob, `${this.safeFileName(s.title)}_#${num}_${this.safeFileName(slot.member)}_${vName}_${suffix}.png`);
      if (typeof window.showChekiToast === 'function') window.showChekiToast(`⬇️ 已下載 #${num} 高清圖！`);
    },

    async downloadSlotShowcaseCard(slotIdx) {
      const s = this.getActiveSeries();
      const slot = s?.slots.find(x => x.idx === slotIdx);
      if (!s || !slot) return;
      const hasReal = this.hasSlotImg(slot, 'realImg');
      const frontSrc = (await this.loadSlotImageFromDbOrMem(s, slot, 'realImg')) || (await this.loadSlotImageFromDbOrMem(s, slot, 'sampleImg'));
      const backSrc = (await this.loadSlotImageFromDbOrMem(s, slot, 'realBackImg')) || (await this.loadSlotImageFromDbOrMem(s, null, 'backImage'));
      const frontImg = await this.loadImgAsync(frontSrc);
      const backImg = await this.loadImgAsync(backSrc);
      if (!frontImg) return;

      const spec = this.getSeriesRatioSpec(s);
      const cardW = 420, cardH = Math.round(cardW * (spec.h / spec.w)), pad = 44, gap = 30;
      const hasBack = Boolean(backImg);
      const W = hasBack ? (pad * 2 + cardW * 2 + gap) : (pad * 2 + cardW + 80), H = 128 + cardH + 92;

      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      const ctx = cv.getContext('2d');
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#FDF2F8'); bg.addColorStop(0.5, '#FFFFFF'); bg.addColorStop(1, '#EFF6FF');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

      const numStr = '#' + String(slot.idx).padStart(3, '0');
      const rarityMap = { N: 'NORMAL', HOLO: '🌈 HOLO', SIGN: '✍️ SIGNED' };
      ctx.fillStyle = '#272228'; ctx.font = '900 32px "Zen Maru Gothic", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(`${slot.member}  ·  ${numStr} (${slot.variant})`, W / 2, 50);
      ctx.fillStyle = '#6366F1'; ctx.font = '800 20px "Zen Maru Gothic", sans-serif';
      ctx.fillText(`🃏 ${s.title}  |  ${rarityMap[slot.rarity] || 'NORMAL'}`, W / 2, 92);

      const drawCard = (im, x, y, label, rPct) => {
        const rad = Math.round(cardW * ((typeof rPct === 'number' ? rPct : 6) / 100));
        ctx.save();
        ctx.shadowColor = 'rgba(24,24,27,0.22)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 10;
        ctx.fillStyle = '#18181B'; this.pcRoundRectPath(ctx, x, y, cardW, cardH, rad); ctx.fill();
        ctx.restore();
        ctx.save(); this.pcRoundRectPath(ctx, x, y, cardW, cardH, rad); ctx.clip(); ctx.drawImage(im, x, y, cardW, cardH); ctx.restore();
        ctx.lineWidth = 4;
        ctx.strokeStyle = slot.rarity === 'SIGN' ? '#F59E0B' : (slot.rarity === 'HOLO' ? '#EC4899' : '#272228');
        this.pcRoundRectPath(ctx, x, y, cardW, cardH, rad); ctx.stroke();
        ctx.fillStyle = '#52525B'; ctx.font = '900 18px "Zen Maru Gothic", sans-serif';
        ctx.fillText(label, x + cardW / 2, y + cardH + 34);
      };

      if (hasBack) {
        drawCard(frontImg, pad, 128, 'FRONT 正面', slot.radiusPct);
        drawCard(backImg, pad + cardW + gap, 128, 'BACK 背面', slot.backRadiusPct ?? s.backRadiusPct);
      } else {
        drawCard(frontImg, (W - cardW) / 2, 128, hasReal ? '✨ 實物高清真卡' : 'PREVIEW', slot.radiusPct);
      }
      ctx.fillStyle = '#A1A1AA'; ctx.font = '700 16px sans-serif';
      ctx.fillText(`ChekiPocket Photocard Dex · ${this.localDateStr()}`, W / 2, H - 22);

      cv.toBlob((blob) => {
        if (!blob) return;
        this.triggerBlobDownload(blob, `${this.safeFileName(s.title)}_${numStr}_${this.safeFileName(slot.member)}_紀念卡.png`);
        if (typeof window.showChekiToast === 'function') window.showChekiToast('🖼️ 紀念展示卡已下載！');
      }, 'image/png');
    },

    openDownloadCenter() {
      const s = this.getActiveSeries();
      if (!s) return;
      this.posterCfg.cols = s.slots.length >= 12 ? 6 : (s.groupCols || 3);
      const realCnt = s.slots.filter(x => this.hasSlotImg(x, 'realImg')).length;
      const anyCnt = s.slots.filter(x => this.hasSlotImg(x, 'realImg') || this.hasSlotImg(x, 'sampleImg')).length;
      const hint = document.getElementById('pcZipCountHint');
      if (hint) hint.textContent = `目前系列共 ${s.slots.length} 格：已有 ${realCnt} 張高清真卡、${anyCnt} 張可匯出圖檔`;
      this.updatePosterButtonsUI();
      document.getElementById('pcDownloadCenterModal')?.classList.remove('hidden');
      this.renderDexShowcasePoster();
    },

    closeDownloadCenter() { document.getElementById('pcDownloadCenterModal')?.classList.add('hidden'); },

    setPosterOption(k, v) { this.posterCfg[k] = v; this.updatePosterButtonsUI(); this.renderDexShowcasePoster(); },

    updatePosterButtonsUI() {
      ['3', '6'].forEach(n => {
        const el = document.getElementById('pcPosterCols' + n);
        if (el) el.className = `px-2 py-0.5 rounded-lg border border-cheki-dark text-[10px] font-black ${this.posterCfg.cols === Number(n) ? 'bg-indigo-600 text-white' : 'bg-zinc-100 text-zinc-700'}`;
      });
      const showLblCb = document.getElementById('pcPosterShowLabelsCb');
      if (showLblCb) showLblCb.checked = Boolean(this.posterCfg.showLabels);
    },

    drawCanvasSlotLabelPill(ctx, sl, x, y, cardW, bottomY, cols) {
      const memberStr = String(sl?.member || '').trim();
      const variantStr = String(sl?.variant || '').trim();
      let label = [memberStr, variantStr].filter(Boolean).join('·');
      if (!label) return;
      const maxChars = cols === 6 ? 10 : 18;
      if (label.length > maxChars) label = label.slice(0, maxChars - 1) + '…';
      const fontSize = cols === 6 ? 12 : 17;
      const pillH = cols === 6 ? 20 : 28;
      const pillPadX = cols === 6 ? 6 : 10;
      const sideMargin = cols === 6 ? 5 : 8;
      ctx.font = `900 ${fontSize}px "Zen Maru Gothic", sans-serif`;
      const measuredW = typeof ctx.measureText === 'function' ? ctx.measureText(label).width : (label.length * fontSize * 0.72);
      const pillW = Math.min(cardW - sideMargin * 2, Math.max(36, measuredW + pillPadX * 2));
      const pillX = x + Math.round((cardW - pillW) / 2);
      const pillY = Math.max(y + 28, Math.round(bottomY - pillH));
      ctx.fillStyle = 'rgba(24,24,27,0.82)';
      this.pcRoundRectPath(ctx, pillX, pillY, pillW, pillH, Math.round(pillH / 2));
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
    },

    async renderDexShowcasePoster() {
      const s = this.getActiveSeries();
      const cv = document.getElementById('pcShowcasePosterCanvas');
      if (!s || !cv) return;

      const spec = this.getSeriesRatioSpec(s);
      const cols = this.posterCfg.cols || 6, rows = Math.max(1, Math.ceil(s.slots.length / cols));
      const W = 1080, pad = 34, gap = cols === 6 ? 14 : 24, headerH = 166, footerH = 62;
      const cardW = Math.floor((W - pad * 2 - gap * (cols - 1)) / cols), cardH = Math.round(cardW * (spec.h / spec.w));
      const H = headerH + rows * cardH + (rows - 1) * gap + footerH + pad;

      cv.width = W; cv.height = H;
      const ctx = cv.getContext('2d');
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#FFF7FB'); bg.addColorStop(1, '#EFF6FF');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = '#272228'; this.pcRoundRectPath(ctx, pad + 5, 29, W - pad * 2, 114, 24); ctx.fill();
      ctx.fillStyle = '#FFFFFF'; this.pcRoundRectPath(ctx, pad, 24, W - pad * 2, 114, 24); ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = '#272228'; ctx.stroke();

      const owned = s.slots.filter(x => x.qty > 0).length, realCnt = s.slots.filter(x => this.hasSlotImg(x, 'realImg')).length;
      const pct = Math.round((owned / Math.max(1, s.slots.length)) * 100);
      ctx.fillStyle = '#272228'; ctx.font = '900 32px "Zen Maru Gothic", sans-serif'; ctx.textBaseline = 'middle';
      ctx.fillText(`🃏 ${s.title}`, pad + 24, 58);
      ctx.fillStyle = '#6366F1'; ctx.font = '900 21px "Zen Maru Gothic", sans-serif';
      ctx.fillText(`✨ 已收集 ${owned}/${s.slots.length} (${pct}%)  ·  📸 高清真卡 ${realCnt} 張`, pad + 24, 102);

      let dimCanvas = null, dimCtx = null;
      const imgs = await Promise.all(s.slots.map(async sl => {
        const src = (await this.loadSlotImageFromDbOrMem(s, sl, 'realImg')) || (await this.loadSlotImageFromDbOrMem(s, sl, 'sampleImg'));
        return this.loadImgAsync(src);
      }));
      s.slots.forEach((sl, i) => {
        const r = Math.floor(i / cols), c = i % cols;
        const x = pad + c * (cardW + gap), y = headerH + r * (cardH + gap);
        const unlocked = sl.qty > 0, rad = Math.round(cardW * ((typeof sl.radiusPct === 'number' ? sl.radiusPct : 6) / 100));

        ctx.save(); this.pcRoundRectPath(ctx, x, y, cardW, cardH, rad); ctx.clip();
        if (imgs[i]) {
          if (!unlocked && this.posterCfg.dimMissing) {
            if (!dimCanvas) {
              dimCanvas = document.createElement('canvas');
              dimCanvas.width = cardW;
              dimCanvas.height = cardH;
              dimCtx = dimCanvas.getContext('2d', { willReadFrequently: true });
            }
            dimCtx.clearRect(0, 0, cardW, cardH);
            dimCtx.drawImage(imgs[i], 0, 0, cardW, cardH);
            const ok = this.applyCanvasPixelFilter(dimCtx, 0, 0, cardW, cardH, { grayscale: true, bright: 58, contrast: 82 });
            ctx.drawImage(dimCanvas, x, y, cardW, cardH);
            if (!ok) {
              ctx.fillStyle = 'rgba(15, 23, 42, 0.52)';
              ctx.fillRect(x, y, cardW, cardH);
            }
          } else {
            ctx.drawImage(imgs[i], x, y, cardW, cardH);
          }
        } else { ctx.fillStyle = '#E4E4E7'; ctx.fillRect(x, y, cardW, cardH); }

        ctx.fillStyle = 'rgba(24,24,27,0.78)'; ctx.fillRect(x, y, Math.max(48, Math.round(cardW * 0.34)), 25);
        ctx.fillStyle = '#FFFFFF'; ctx.font = '900 14px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(`#${sl.idx}`, x + Math.max(24, Math.round(cardW * 0.17)), y + 13);
        if (!unlocked && this.posterCfg.dimMissing) { ctx.font = `${cols === 6 ? 26 : 38}px sans-serif`; ctx.fillText('🔒', x + cardW / 2, y + cardH / 2); }
        if (this.posterCfg.showLabels) {
          this.drawCanvasSlotLabelPill(ctx, sl, x, y, cardW, y + cardH - (cols === 6 ? 6 : 10), cols);
        }
        ctx.textAlign = 'left'; ctx.restore();

        ctx.lineWidth = unlocked ? 4 : 2;
        ctx.strokeStyle = unlocked ? (sl.rarity === 'SIGN' ? '#F59E0B' : (sl.rarity === 'HOLO' ? '#EC4899' : '#272228')) : '#CBD5E1';
        this.pcRoundRectPath(ctx, x, y, cardW, cardH, rad); ctx.stroke();
      });

      const nick = (typeof userOshiProfile !== 'undefined' && userOshiProfile?.nickname) ? userOshiProfile.nickname : 'ChekiPocket Photocard Dex';
      ctx.fillStyle = '#52525B'; ctx.font = '900 20px "Zen Maru Gothic", sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`✨ ${nick} 收藏圖鑑 · ${this.localDateStr()} ✨`, W / 2, H - 28);
      ctx.textAlign = 'left';
    },

    exportShowcasePoster(shareMode = false) {
      const s = this.getActiveSeries(), cv = document.getElementById('pcShowcasePosterCanvas');
      if (!s || !cv) return;
      const fname = `${this.safeFileName(s.title)}_圖鑑收藏海報_${this.localDateStr()}.png`;
      if (shareMode && window.ChekiNative?.isNative?.()) {
        window.ChekiNative.exportOrShareFile({ dataUrl: cv.toDataURL('image/png'), filename: fname, title: `${s.title}` });
        return;
      }
      if (shareMode && typeof navigator.share === 'function') {
        const parsed = this.dataUrlToShareFileSync(cv.toDataURL('image/png'), fname.replace(/\.png$/i, ''));
        if (parsed && this.safeCanShare({ files: [parsed.file] })) {
          navigator.share({ title: `${s.title} 收藏圖鑑`, files: [parsed.file] }).catch((err) => {
            if (err && err.name === 'AbortError') return;
            this.triggerBlobDownload(parsed.blob, fname);
            if (typeof window.showChekiToast === 'function') window.showChekiToast('🏆 圖鑑收藏海報已下載！');
          });
          return;
        }
      }
      cv.toBlob((blob) => {
        if (!blob) return;
        this.triggerBlobDownload(blob, fname);
        if (typeof window.showChekiToast === 'function') window.showChekiToast('🏆 圖鑑收藏海報已下載！');
      }, 'image/png');
    },

    async downloadSeriesZip(includeSamples = false) {
      const s = this.getActiveSeries();
      if (!s) return;
      const btn = document.getElementById(includeSamples ? 'pcZipAllBtn' : 'pcZipRealBtn');
      const oldText = btn?.textContent;
      if (btn) { btn.disabled = true; btn.textContent = '⏳ 正在打包高清圖檔...'; }

      try {
        const entries = [];
        for (const sl of s.slots) {
          const hasReal = this.hasSlotImg(sl, 'realImg');
          const src = includeSamples
            ? ((await this.loadSlotImageFromDbOrMem(s, sl, 'realImg')) || (await this.loadSlotImageFromDbOrMem(s, sl, 'sampleImg')))
            : (await this.loadSlotImageFromDbOrMem(s, sl, 'realImg'));
          const num = String(sl.idx).padStart(3, '0'), mName = this.safeFileName(sl.member), vName = this.safeFileName(sl.variant || 'var');
          if (src) {
            const frontRad = typeof sl.radiusPct === 'number' ? sl.radiusPct : 6;
            const b = await this.dataUrlToPngBlob(src, frontRad);
            if (b) entries.push({ name: `${num}_${mName}_${vName}_${hasReal ? 'real' : 'sample'}.png`, bytes: new Uint8Array(await b.arrayBuffer()) });
          }
          const backSrc = await this.loadSlotImageFromDbOrMem(s, sl, 'realBackImg');
          if (backSrc) {
            const backRad = typeof sl.backRadiusPct === 'number' ? sl.backRadiusPct : (typeof s.backRadiusPct === 'number' ? s.backRadiusPct : 6);
            const bb = await this.dataUrlToPngBlob(backSrc, backRad);
            if (bb) entries.push({ name: `${num}_${mName}_${vName}_back.png`, bytes: new Uint8Array(await bb.arrayBuffer()) });
          }
        }
        const seriesBackSrc = includeSamples ? await this.loadSlotImageFromDbOrMem(s, null, 'backImage') : '';
        if (seriesBackSrc) {
          const sbRad = typeof s.backRadiusPct === 'number' ? s.backRadiusPct : 6;
          const sb = await this.dataUrlToPngBlob(seriesBackSrc, sbRad);
          if (sb) entries.push({ name: '000_共用卡背.png', bytes: new Uint8Array(await sb.arrayBuffer()) });
        }
        if (entries.length === 0) return alert(includeSamples ? '尚未有任何圖片可打包！' : '尚未掃描任何高清實物真卡！');

        this.triggerBlobDownload(buildZipBlob(entries), `${this.safeFileName(s.title)}_${includeSamples ? '全套圖檔' : '高清真卡'}_${entries.length}張.zip`);
        if (typeof window.showChekiToast === 'function') window.showChekiToast(`📦 已打包下載 ${entries.length} 張小卡 (.zip)！`, 3500);
      } finally {
        if (btn) { btn.disabled = false; if (oldText) btn.textContent = oldText; }
      }
    },

    // ------------------------------------------------------------------------
    // 3. 【譲／求】換卡一覽圖生成（自動對應系列真實小卡比例）
    // ------------------------------------------------------------------------
    openTradeSheetModal() {
      const s = this.getActiveSeries();
      if (!s) return;
      this.tradeCfg.cols = s.slots.length >= 12 ? 6 : (s.groupCols || 3);
      this.tradeCfg.seekMode = s.slots.some(x => x.wish) ? 'wish' : 'missing';
      const noteInp = document.getElementById('pcTradeNoteInput');
      if (noteInp) noteInp.value = this.tradeCfg.note || '';
      const wmInp = document.getElementById('pcTradeWatermarkInput');
      if (wmInp) wmInp.value = this.tradeCfg.watermark || '';
      this.updateTradeButtonsUI();
      document.getElementById('pcTradeModal')?.classList.remove('hidden');
      this.renderTradeSheetCanvas();
    },

    closeTradeSheetModal() { document.getElementById('pcTradeModal')?.classList.add('hidden'); },
    setTradeOption(k, v) { this.tradeCfg[k] = v; this.updateTradeButtonsUI(); this.renderTradeSheetCanvas(); },
    onTradeNoteInput(v) {
      this.tradeCfg.note = v;
      try { if (typeof localStorage !== 'undefined') localStorage.setItem('pc_trade_note', String(v ?? '')); } catch (_) {}
      clearTimeout(this._tTimer);
      this._tTimer = setTimeout(() => this.renderTradeSheetCanvas(), 220);
    },
    onTradeWatermarkInput(v) {
      this.tradeCfg.watermark = String(v ?? '');
      try { if (typeof localStorage !== 'undefined') localStorage.setItem('pc_trade_watermark', this.tradeCfg.watermark); } catch (_) {}
      clearTimeout(this._tTimer);
      this._tTimer = setTimeout(() => this.renderTradeSheetCanvas(), 220);
    },

    buildTradeListText(seriesOverride = null) {
      const s = seriesOverride || this.getActiveSeries();
      if (!s) return '';
      const seekMode = this.tradeCfg.seekMode;
      const isSeekSlot = (sl) => seekMode === 'wish' ? Boolean(sl.wish) : sl.qty === 0;
      const fmtSlot = (sl, withExtra = false) => {
        const member = String(sl.member || '').trim() || `#${sl.idx}`;
        const variant = String(sl.variant || '').trim();
        const extra = withExtra ? Math.max(0, (Number(sl.qty) || 0) - 1) : 0;
        const label = variant ? `${member}·${variant}` : member;
        return (withExtra && extra > 1) ? `${label}×${extra}` : label;
      };
      const giveSlots = (s.slots || []).filter(sl => (Number(sl.qty) || 0) > 1);
      const seekSlots = (s.slots || []).filter(sl => isSeekSlot(sl));
      const wm = String(this.tradeCfg.watermark || '').trim();
      const note = String(this.tradeCfg.note || '').trim();
      const lines = [`🃏 ${s.title}${wm ? ` (${wm})` : ''}`];
      lines.push(`【譲】${giveSlots.length ? giveSlots.map(sl => fmtSlot(sl, true)).join(' / ') : '（暫無）'}`);
      lines.push(`【求】${seekSlots.length ? seekSlots.map(sl => fmtSlot(sl, false)).join(' / ') : '（暫無）'}`);
      if (note) lines.push(note);
      return lines.join('\n');
    },

    async copyTradeListText() {
      const text = this.buildTradeListText();
      if (!text) return { ok: false, text: '' };
      let ok = false;
      try {
        ok = await this.copyTextReliable(text);
      } catch (_) {
        ok = this.copyTextSync(text);
      }
      if (typeof window.showChekiToast === 'function') {
        window.showChekiToast(ok ? '✅ 已複製文字版【譲／求】！' : '⚠️ 複製失敗，請手動選取複製');
      }
      return { ok, text };
    },

    updateTradeButtonsUI() {
      const setB = (id, on, extraCls = 'px-2') => {
        const el = document.getElementById(id);
        if (el) el.className = `${extraCls} py-1.5 rounded-xl border-2 border-cheki-dark font-black text-[11px] ${on ? 'bg-indigo-600 text-white' : 'bg-zinc-100 text-zinc-700'}`;
      };
      setB('pcTradeSeekMissing', this.tradeCfg.seekMode === 'missing');
      setB('pcTradeSeekWish', this.tradeCfg.seekMode === 'wish');
      setB('pcTradeCols3', this.tradeCfg.cols === 3, 'flex-1 px-2.5');
      setB('pcTradeCols6', this.tradeCfg.cols === 6, 'flex-1 px-2.5');
      const onlyMarkedCb = document.getElementById('pcTradeOnlyMarkedCb');
      if (onlyMarkedCb) onlyMarkedCb.checked = Boolean(this.tradeCfg.onlyMarked);
      const showLblCb = document.getElementById('pcTradeShowLabelsCb');
      if (showLblCb) showLblCb.checked = Boolean(this.tradeCfg.showLabels);
    },

    async renderTradeSheetCanvas() {
      const s = this.getActiveSeries(), cv = document.getElementById('pcTradeCanvas');
      if (!s || !cv) return;

      const seekMode = this.tradeCfg.seekMode;
      const isSeekSlot = (sl) => seekMode === 'wish' ? Boolean(sl.wish) : sl.qty === 0;
      const displaySlots = this.tradeCfg.onlyMarked
        ? s.slots.filter(sl => sl.qty > 1 || isSeekSlot(sl))
        : s.slots;

      const spec = this.getSeriesRatioSpec(s);
      const cols = this.tradeCfg.cols || 6;
      const rows = Math.max(1, Math.ceil((displaySlots.length || 1) / cols));
      const W = 1080, pad = 34, gap = cols === 6 ? 14 : 24, headerH = 158, footerH = 66;
      const cardW = Math.floor((W - pad * 2 - gap * (cols - 1)) / cols), cardH = Math.round(cardW * (spec.h / spec.w));
      const gridH = displaySlots.length === 0 ? Math.max(220, cardH) : (rows * cardH + (rows - 1) * gap);
      const H = headerH + gridH + footerH + pad;

      cv.width = W; cv.height = H;
      const ctx = cv.getContext('2d');
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#FFF7FB'); bg.addColorStop(1, '#EFF6FF');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = '#272228'; this.pcRoundRectPath(ctx, pad + 5, 29, W - pad * 2, 108, 24); ctx.fill();
      ctx.fillStyle = '#FFFFFF'; this.pcRoundRectPath(ctx, pad, 24, W - pad * 2, 108, 24); ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = '#272228'; ctx.stroke();

      const giveCnt = s.slots.filter(x => x.qty > 1).length;
      const seekCnt = s.slots.filter(x => isSeekSlot(x)).length;
      ctx.fillStyle = '#272228'; ctx.font = '900 32px "Zen Maru Gothic", sans-serif'; ctx.textBaseline = 'middle';
      ctx.fillText(`🃏 ${s.title}  換卡一覽`, pad + 26, 62);
      ctx.fillStyle = '#52525B'; ctx.font = '700 20px "Zen Maru Gothic", sans-serif';
      ctx.fillText(this.tradeCfg.note || '歡迎交換 ✨', pad + 26, 102);

      const drawLegend = (label, col, x) => {
        ctx.fillStyle = col; this.pcRoundRectPath(ctx, x, 46, 152, 42, 21); ctx.fill();
        ctx.fillStyle = '#FFFFFF'; ctx.font = '900 20px "Zen Maru Gothic", sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(label, x + 76, 68); ctx.textAlign = 'left';
      };
      drawLegend(`🟢 譲 ${giveCnt}款`, '#10B981', W - pad - 332);
      drawLegend(`🔴 求 ${seekCnt}款`, '#F43F5E', W - pad - 170);

      if (displaySlots.length === 0) {
        ctx.fillStyle = '#FFFFFF';
        this.pcRoundRectPath(ctx, pad, headerH, W - pad * 2, gridH, 24);
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#CBD5E1';
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.fillStyle = '#3F3F46';
        ctx.font = '900 28px "Zen Maru Gothic", sans-serif';
        ctx.fillText('🎯 目前沒有符合「譲／求」條件的小卡', W / 2, headerH + gridH / 2 - 18);
        ctx.fillStyle = '#71717A';
        ctx.font = '700 20px "Zen Maru Gothic", sans-serif';
        ctx.fillText('取消精簡版勾選即可顯示全部圖鑑格', W / 2, headerH + gridH / 2 + 24);
        ctx.textAlign = 'left';
      } else {
        const imgs = await Promise.all(displaySlots.map(async sl => {
          const src = (await this.loadSlotImageFromDbOrMem(s, sl, 'realImg')) || (await this.loadSlotImageFromDbOrMem(s, sl, 'sampleImg'));
          return this.loadImgAsync(src);
        }));
        displaySlots.forEach((sl, i) => {
          const r = Math.floor(i / cols), c = i % cols;
          const x = pad + c * (cardW + gap), y = headerH + r * (cardH + gap);
          const isGive = sl.qty > 1, isSeek = isSeekSlot(sl);
          const rad = Math.round(cardW * ((typeof sl.radiusPct === 'number' ? sl.radiusPct : 6) / 100));

          ctx.save(); this.pcRoundRectPath(ctx, x, y, cardW, cardH, rad); ctx.clip();
          if (imgs[i]) ctx.drawImage(imgs[i], x, y, cardW, cardH);
          else { ctx.fillStyle = '#E4E4E7'; ctx.fillRect(x, y, cardW, cardH); }

          ctx.fillStyle = (!isGive && !isSeek) ? 'rgba(255,255,255,0.52)' : (isGive ? 'rgba(16,185,129,0.16)' : 'rgba(244,63,94,0.18)');
          ctx.fillRect(x, y, cardW, cardH);

          ctx.fillStyle = 'rgba(24,24,27,0.78)'; ctx.fillRect(x, y, Math.max(46, Math.round(cardW * 0.34)), 26);
          ctx.fillStyle = '#FFFFFF'; ctx.font = '900 15px sans-serif'; ctx.textAlign = 'center';
          ctx.fillText(`#${sl.idx}`, x + Math.max(23, Math.round(cardW * 0.17)), y + 14);

          if (isGive || isSeek) {
            const stampH = Math.max(36, Math.round(cardH * 0.22)), stampY = y + cardH - stampH;
            if (this.tradeCfg.showLabels) {
              this.drawCanvasSlotLabelPill(ctx, sl, x, y, cardW, stampY - (cols === 6 ? 4 : 6), cols);
            }
            ctx.fillStyle = isGive ? 'rgba(5,150,105,0.92)' : 'rgba(225,29,72,0.92)';
            ctx.fillRect(x, stampY, cardW, stampH);
            ctx.fillStyle = '#FFFFFF'; ctx.font = `900 ${cols === 6 ? 26 : 38}px "Zen Maru Gothic", sans-serif`;
            const extra = sl.qty - 1;
            ctx.fillText(isGive ? (extra > 1 ? `譲 ×${extra}` : '譲') : '求', x + cardW / 2, stampY + stampH / 2 + 2);
          } else if (sl.qty === 1) {
            if (this.tradeCfg.showLabels) {
              this.drawCanvasSlotLabelPill(ctx, sl, x, y, cardW, y + cardH - (cols === 6 ? 6 : 10), cols);
              ctx.fillStyle = 'rgba(39,34,40,0.68)'; ctx.font = `900 ${cols === 6 ? 18 : 26}px sans-serif`;
              ctx.fillText('済', x + cardW / 2, y + cardH - (cols === 6 ? 38 : 54));
            } else {
              ctx.fillStyle = 'rgba(39,34,40,0.65)'; ctx.font = `900 ${cols === 6 ? 20 : 28}px sans-serif`;
              ctx.fillText('済', x + cardW / 2, y + cardH - 22);
            }
          } else if (this.tradeCfg.showLabels) {
            this.drawCanvasSlotLabelPill(ctx, sl, x, y, cardW, y + cardH - (cols === 6 ? 6 : 10), cols);
          }
          ctx.textAlign = 'left'; ctx.restore();

          ctx.lineWidth = (isGive || isSeek) ? 6 : 2;
          ctx.strokeStyle = isGive ? '#059669' : (isSeek ? '#E11D48' : '#CBD5E1');
          this.pcRoundRectPath(ctx, x, y, cardW, cardH, rad); ctx.stroke();
        });
      }

      const wm = String(this.tradeCfg.watermark || '').trim();
      if (wm && typeof ctx.save === 'function' && typeof ctx.clip === 'function') {
        ctx.save();
        this.pcRoundRectPath(ctx, pad, headerH, W - pad * 2, gridH, 16);
        ctx.clip();
        if (typeof ctx.translate === 'function' && typeof ctx.rotate === 'function') {
          ctx.translate(W / 2, headerH + gridH / 2);
          ctx.rotate((-24 * Math.PI) / 180);
          ctx.font = '900 28px "Zen Maru Gothic", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const spanX = Math.max(W, gridH) + 320;
          const spanY = Math.max(W, gridH) + 320;
          const wmWidth = Math.max(120, (typeof ctx.measureText === 'function' ? ctx.measureText(wm).width : wm.length * 18));
          const stepX = Math.max(240, Math.round(wmWidth + 110));
          const stepY = 150;
          for (let wy = -spanY; wy <= spanY; wy += stepY) {
            const rowOffset = (Math.round((wy + spanY) / stepY) % 2) * (stepX / 2);
            for (let wx = -spanX + rowOffset; wx <= spanX; wx += stepX) {
              ctx.lineWidth = 4;
              ctx.strokeStyle = 'rgba(255,255,255,0.28)';
              if (typeof ctx.strokeText === 'function') ctx.strokeText(wm, wx, wy);
              ctx.fillStyle = 'rgba(39,34,40,0.16)';
              ctx.fillText(wm, wx, wy);
            }
          }
        } else {
          ctx.font = '900 28px "Zen Maru Gothic", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = 'rgba(39,34,40,0.16)';
          ctx.fillText(wm, W / 2, headerH + gridH / 2);
        }
        ctx.restore();
      }

      const nick = (typeof userOshiProfile !== 'undefined' && userOshiProfile?.nickname) ? userOshiProfile.nickname : 'ChekiPocket Photocard Dex';
      ctx.fillStyle = '#52525B'; ctx.font = '900 20px "Zen Maru Gothic", sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`✨ ${nick}${wm ? `  ·  ${wm}` : ''}  ·  ${this.localDateStr()} ✨`, W / 2, H - 30);
      ctx.textAlign = 'left';
    },

    exportTradeSheet(shareMode = false) {
      const s = this.getActiveSeries(), cv = document.getElementById('pcTradeCanvas');
      if (!s || !cv) return;
      const fname = `${this.safeFileName(s.title)}_換卡一覽_${this.localDateStr()}.png`;
      if (shareMode && window.ChekiNative?.isNative?.()) {
        window.ChekiNative.exportOrShareFile({ dataUrl: cv.toDataURL('image/png'), filename: fname, title: `${s.title}` });
        return;
      }
      if (shareMode && typeof navigator.share === 'function') {
        const parsed = this.dataUrlToShareFileSync(cv.toDataURL('image/png'), fname.replace(/\.png$/i, ''));
        if (parsed && this.safeCanShare({ files: [parsed.file] })) {
          navigator.share({ title: `${s.title} 換卡一覽`, files: [parsed.file] }).catch((err) => {
            if (err && err.name === 'AbortError') return;
            this.triggerBlobDownload(parsed.blob, fname);
            if (typeof window.showChekiToast === 'function') window.showChekiToast('🔁 【譲/求】換卡圖已下載！');
          });
          return;
        }
      }
      cv.toBlob((blob) => {
        if (!blob) return;
        this.triggerBlobDownload(blob, fname);
        if (typeof window.showChekiToast === 'function') window.showChekiToast('🔁 【譲/求】換卡圖已下載！');
      }, 'image/png');
    },

    // ------------------------------------------------------------------------
    // 4. 本機 JSON 備份與 Google Drive 增量同步
    // ------------------------------------------------------------------------
    getSeriesSyncSig(s) {
      if (!s || typeof s !== 'object') return '';
      const digest = JSON.stringify(s, (k, v) => {
        if (typeof v === 'string' && v.length >= 256) {
          const mid = (v.length >> 1) - 32;
          return `~${v.length}:${v.slice(0, 64)}:${v.slice(mid, mid + 64)}:${v.slice(-64)}`;
        }
        return v;
      });
      let h1 = 2166136261;
      let h2 = 0x811c9dc5 ^ digest.length;
      for (let i = 0; i < digest.length; i++) {
        const ch = digest.charCodeAt(i);
        h1 ^= ch;
        h1 = Math.imul(h1, 16777619);
        h2 ^= (ch + i) & 0xffff;
        h2 = Math.imul(h2, 16777619);
      }
      return `v2_${digest.length}_${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
    },

    setPcCloudProgressUI(visible, text = '', pct = 0) {
      const wrap = document.getElementById('pcCloudProgressWrap');
      const txtEl = document.getElementById('pcCloudProgressText');
      const barEl = document.getElementById('pcCloudProgressBar');
      if (wrap) wrap.classList.toggle('hidden', !visible);
      if (txtEl && text) txtEl.textContent = text;
      if (barEl) barEl.style.width = `${Math.min(100, Math.max(0, pct))}%`;
    },

    openGoogleAuthSettingsFromPc() {
      document.getElementById('pcBackupModal')?.classList.add('hidden');
      if (window.ChekiNative?.isNativeAndroid?.()) {
        alert(typeof window.t === 'function' ? window.t('native.cloudV11Msg') : 'Android v1.0 請使用本機 JSON 備份');
        return;
      }
      if (typeof window.openCloudSyncModal === 'function') {
        window.openCloudSyncModal();
        const cfgBox = document.getElementById('gdriveClientConfigBox');
        if (cfgBox) cfgBox.classList.remove('hidden');
        setTimeout(() => document.getElementById('gdriveClientIdInput')?.focus(), 80);
      } else {
        alert('請先確認主程式的 Google Drive 雲端同步模組已載入！');
      }
    },

    async dataUrlToCompactJpeg(dataUrl, quality = 0.90) {
      if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return dataUrl;
      if (dataUrl.startsWith('data:image/jpeg')) return dataUrl;
      const im = await this.loadImgAsync(dataUrl);
      if (!im) return dataUrl;
      const c = document.createElement('canvas');
      c.width = im.width;
      c.height = im.height;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#18181B';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(im, 0, 0);
      return c.toDataURL('image/jpeg', quality);
    },

    getRedundantCacheStats() {
      const list = Array.isArray(this.state?.seriesList) ? this.state.seriesList : [];
      let bytes = 0;
      let count = 0;
      const addStr = (str, ratio = 0.75) => {
        if (typeof str === 'string' && str.length > 0) bytes += str.length * ratio;
      };
      for (const s of list) {
        if (!s) continue;
        let seriesDirty = false;
        if (s.backScanSrcImg) { addStr(s.backScanSrcImg); seriesDirty = true; }
        else if (this.hasSeriesImg(s, 'backScanSrcImg')) { seriesDirty = true; }
        if (s.backRawRectImg) { addStr(s.backRawRectImg); seriesDirty = true; }
        else if (this.hasSeriesImg(s, 'backRawRectImg')) { seriesDirty = true; }
        if (typeof s.backImage === 'string' && s.backImage.startsWith('data:image/png')) {
          addStr(s.backImage, 0.56); // ~75% of base64 raw bytes (~0.75 * 0.75)
          seriesDirty = true;
        }
        if (seriesDirty) count++;
        const slots = Array.isArray(s.slots) ? s.slots : [];
        for (const sl of slots) {
          if (!sl) continue;
          let slotDirty = false;
          for (const rf of ['scanSrcImg', 'scanSrcBackImg', 'preAiRealImg', 'preAiBackImg', 'rawRectImg', 'rawRectBackImg']) {
            if (sl[rf]) { addStr(sl[rf]); slotDirty = true; }
            else if (this.hasSlotImg(sl, rf)) { slotDirty = true; }
          }
          if (typeof sl.realImg === 'string' && sl.realImg.startsWith('data:image/png')) {
            addStr(sl.realImg, 0.56);
            slotDirty = true;
          }
          if (typeof sl.realBackImg === 'string' && sl.realBackImg.startsWith('data:image/png')) {
            addStr(sl.realBackImg, 0.56);
            slotDirty = true;
          }
          if (slotDirty) count++;
        }
      }
      return { bytes, count };
    },

    async getRedundantCacheStatsAsync() {
      const list = Array.isArray(this.state?.seriesList) ? this.state.seriesList : [];
      const keysToRead = [];
      for (const s of list) {
        if (!s || !s._v2Split || !this.db?.objectStoreNames?.contains('slotBlobs')) continue;
        for (const sf of ['backScanSrcImg', 'backRawRectImg', 'backImage']) {
          if (this.hasSeriesImg(s, sf) && !s[sf]) keysToRead.push(this.seriesBlobKey(s.id, sf));
        }
        for (const sl of (Array.isArray(s.slots) ? s.slots : [])) {
          if (!sl) continue;
          for (const rf of ['scanSrcImg', 'scanSrcBackImg', 'preAiRealImg', 'preAiBackImg', 'rawRectImg', 'rawRectBackImg', 'realImg', 'realBackImg']) {
            if (this.hasSlotImg(sl, rf) && !sl[rf]) keysToRead.push(this.slotBlobKey(s.id, sl.idx, rf));
          }
        }
      }
      const blobMap = keysToRead.length ? await this._readBlobKeys(keysToRead) : new Map();
      let bytes = 0;
      let count = 0;
      const addStr = (str, ratio = 0.75) => {
        if (typeof str === 'string' && str.length > 0) bytes += str.length * ratio;
      };
      for (const s of list) {
        if (!s) continue;
        let seriesDirty = false;
        for (const sf of ['backScanSrcImg', 'backRawRectImg']) {
          const v = s[sf] || blobMap.get(this.seriesBlobKey(s.id, sf));
          if (v) { addStr(v); seriesDirty = true; }
        }
        const bImg = s.backImage || blobMap.get(this.seriesBlobKey(s.id, 'backImage'));
        if (typeof bImg === 'string' && bImg.startsWith('data:image/png')) {
          addStr(bImg, 0.56);
          seriesDirty = true;
        }
        if (seriesDirty) count++;
        for (const sl of (Array.isArray(s.slots) ? s.slots : [])) {
          if (!sl) continue;
          let slotDirty = false;
          for (const rf of ['scanSrcImg', 'scanSrcBackImg', 'preAiRealImg', 'preAiBackImg', 'rawRectImg', 'rawRectBackImg']) {
            const v = sl[rf] || blobMap.get(this.slotBlobKey(s.id, sl.idx, rf));
            if (v) { addStr(v); slotDirty = true; }
          }
          const rImg = sl.realImg || blobMap.get(this.slotBlobKey(s.id, sl.idx, 'realImg'));
          if (typeof rImg === 'string' && rImg.startsWith('data:image/png')) {
            addStr(rImg, 0.56);
            slotDirty = true;
          }
          const rbImg = sl.realBackImg || blobMap.get(this.slotBlobKey(s.id, sl.idx, 'realBackImg'));
          if (typeof rbImg === 'string' && rbImg.startsWith('data:image/png')) {
            addStr(rbImg, 0.56);
            slotDirty = true;
          }
          if (slotDirty) count++;
        }
      }
      return { bytes, count };
    },

    async cleanRedundantCaches(opts = {}) {
      const hasV2 = (this.state?.seriesList || []).some(s => s && s._v2Split);
      const stats = hasV2 ? await this.getRedundantCacheStatsAsync() : this.getRedundantCacheStats();
      if (stats.count === 0) {
        if (!opts.silentConfirm && typeof window.showChekiToast === 'function') {
          window.showChekiToast('✨ 小卡圖鑑目前無可釋放嘅舊修圖暫存！');
        }
        return { cleanedSeries: 0, cleanedSlots: 0, bytes: 0 };
      }
      const mbStr = (stats.bytes / (1024 * 1024)).toFixed(1);
      if (!opts.silentConfirm) {
        if (!confirm(`確定清理 ${stats.count} 張小卡嘅無損重裁底圖／AI 舊底圖暫存（並壓縮舊版 PNG 圖檔，約釋放 ${mbStr} MB）嗎？\n\n✅ 請放心：你所有小卡最終顯示圖與高清匯出效果 100% 完整保留！`)) {
          return { cleanedSeries: 0, cleanedSlots: 0, bytes: 0 };
        }
      }

      const list = Array.isArray(this.state?.seriesList) ? this.state.seriesList : [];
      let cleanedSeries = 0;
      let cleanedSlots = 0;

      for (const s of list) {
        if (!s) continue;
        let changed = false;
        const canBlob = Boolean(s._v2Split && this.db?.objectStoreNames?.contains('slotBlobs'));
        const seriesCheckKeys = [];
        if (canBlob) {
          if (this.hasSeriesImg(s, 'backImage') && !s.backImage) seriesCheckKeys.push(this.seriesBlobKey(s.id, 'backImage'));
          for (const sl of (Array.isArray(s.slots) ? s.slots : [])) {
            if (!sl) continue;
            if (this.hasSlotImg(sl, 'realImg') && !sl.realImg) seriesCheckKeys.push(this.slotBlobKey(s.id, sl.idx, 'realImg'));
            if (this.hasSlotImg(sl, 'realBackImg') && !sl.realBackImg) seriesCheckKeys.push(this.slotBlobKey(s.id, sl.idx, 'realBackImg'));
          }
        }
        const checkMap = seriesCheckKeys.length ? await this._readBlobKeys(seriesCheckKeys) : new Map();

        if (this.hasSeriesImg(s, 'backScanSrcImg') || s.backScanParams || this.hasSeriesImg(s, 'backRawRectImg')) {
          this.setSeriesImgField(s, 'backScanSrcImg', '');
          this.setSeriesImgField(s, 'backRawRectImg', '');
          delete s.backScanParams;
          changed = true;
        }
        const curBack = s.backImage || checkMap.get(this.seriesBlobKey(s.id, 'backImage'));
        if (typeof curBack === 'string' && curBack.startsWith('data:image/png')) {
          this.setSeriesImgField(s, 'backImage', await this.dataUrlToCompactJpeg(curBack, 0.90));
          changed = true;
        }
        const slots = Array.isArray(s.slots) ? s.slots : [];
        for (const sl of slots) {
          if (!sl) continue;
          let slChanged = false;
          if (this.hasSlotImg(sl, 'scanSrcImg') || sl.scanParams || sl.scanSyncedLen) {
            this.setSlotImgField(sl, 'scanSrcImg', '');
            delete sl.scanParams;
            delete sl.scanSyncedLen;
            slChanged = true;
          }
          if (this.hasSlotImg(sl, 'scanSrcBackImg') || sl.scanBackParams || sl.scanBackSyncedLen) {
            this.setSlotImgField(sl, 'scanSrcBackImg', '');
            delete sl.scanBackParams;
            delete sl.scanBackSyncedLen;
            slChanged = true;
          }
          for (const rf of ['preAiRealImg', 'preAiBackImg', 'rawRectImg', 'rawRectBackImg']) {
            if (this.hasSlotImg(sl, rf)) {
              this.setSlotImgField(sl, rf, '');
              slChanged = true;
            }
          }
          const curReal = sl.realImg || checkMap.get(this.slotBlobKey(s.id, sl.idx, 'realImg'));
          if (typeof curReal === 'string' && curReal.startsWith('data:image/png')) {
            this.setSlotImgField(sl, 'realImg', await this.dataUrlToCompactJpeg(curReal, 0.90));
            slChanged = true;
          }
          const curRealBack = sl.realBackImg || checkMap.get(this.slotBlobKey(s.id, sl.idx, 'realBackImg'));
          if (typeof curRealBack === 'string' && curRealBack.startsWith('data:image/png')) {
            this.setSlotImgField(sl, 'realBackImg', await this.dataUrlToCompactJpeg(curRealBack, 0.90));
            slChanged = true;
          }
          if (slChanged) { cleanedSlots++; changed = true; }
        }
        if (changed) {
          await this.saveSeries(s, { strict: true });
          cleanedSeries++;
        }
      }

      if (!opts.silentConfirm) {
        this.openPcBackupModal();
        if (this.state.mode === 'pc' && document.getElementById('pcDexRoot')) this.renderDex();
        if (typeof window.showChekiToast === 'function') {
          window.showChekiToast(`🧹 已為 ${cleanedSeries} 套小卡（${cleanedSlots} 格）釋放約 ${mbStr} MB 暫存！`);
        }
      }
      return { cleanedSeries, cleanedSlots, bytes: stats.bytes };
    },

    _applyCacheStatsToBackupUI(cStats) {
      const cleanBtn = document.getElementById('pcCleanCacheBtn');
      const advBadge = document.getElementById('pcBackupAdvBadge');
      const hasCacheHint = cStats.count > 0 && cStats.bytes > 100000;
      const cacheMb = hasCacheHint ? (cStats.bytes / (1024 * 1024)).toFixed(1) : '0.0';
      if (cleanBtn) {
        if (hasCacheHint) {
          cleanBtn.classList.remove('hidden');
          cleanBtn.textContent = `🧹 釋放無損重裁／AI 舊底圖暫存（約 ${cacheMb} MB · ${cStats.count} 張）`;
        } else {
          cleanBtn.classList.add('hidden');
        }
      }
      if (advBadge) {
        if (hasCacheHint) {
          advBadge.classList.remove('hidden');
          advBadge.textContent = `可清 ${cacheMb}MB`;
        } else {
          advBadge.classList.add('hidden');
          advBadge.textContent = '';
        }
      }
    },

    openPcBackupModal() {
      this.setPcCloudProgressUI(false);
      const totalSeries = this.state.seriesList.length;
      const totalOwned = this.state.seriesList.reduce((acc, s) => acc + s.slots.filter(x => x.qty > 0).length, 0);
      const totalReal = this.state.seriesList.reduce((acc, s) => acc + s.slots.filter(x => this.hasSlotImg(x, 'realImg')).length, 0);
      const lastCloud = localStorage.getItem('pc_last_cloud_sync') || localStorage.getItem('cheki_last_cloud_sync');
      const stEl = document.getElementById('pcBackupStatusText');
      if (stEl) {
        stEl.textContent = `目前共 ${totalSeries} 套圖鑑（已點亮 ${totalOwned} 張 · 掃描真卡 ${totalReal} 張）` +
          (lastCloud ? ` · 上次雲端同步：${lastCloud.replace('T', ' ').slice(0, 16)}` : '');
      }
      const cleanBtn = document.getElementById('pcCleanCacheBtn');
      const advBadge = document.getElementById('pcBackupAdvBadge');
      const cStats = (cleanBtn || advBadge) ? this.getRedundantCacheStats() : { count: 0, bytes: 0 };
      this._applyCacheStatsToBackupUI(cStats);
      const hasV2 = this.state.seriesList.some(s => s && s._v2Split);
      if (hasV2 && (cleanBtn || advBadge) && this.db?.objectStoreNames?.contains('slotBlobs')) {
        this.getRedundantCacheStatsAsync().then(asyncStats => {
          const modal = document.getElementById('pcBackupModal');
          if (modal && !modal.classList.contains('hidden')) {
            this._applyCacheStatsToBackupUI(asyncStats);
          }
        }).catch(() => {});
      }
      const authBtn = document.getElementById('pcBackupAuthBtn');
      if (authBtn) {
        const cid = typeof getSavedGoogleClientId === 'function' ? getSavedGoogleClientId() : '';
        const hintEmail = (localStorage.getItem('cheki_google_login_hint') || '').trim();
        if (!cid || !cid.includes('.apps.googleusercontent.com')) {
          authBtn.className = 'py-2 px-2 rounded-2xl bg-amber-100 border-2 border-cheki-dark text-zinc-900 font-black text-[11px] truncate active:scale-95';
          authBtn.textContent = '⚙️ 設定 Client ID';
        } else {
          authBtn.className = 'py-2 px-2 rounded-2xl bg-sky-50 border-2 border-cheki-dark text-blue-900 font-black text-[11px] truncate active:scale-95';
          authBtn.textContent = hintEmail ? `🔑 ${hintEmail.split('@')[0]}` : '🔑 Client ID 設定';
        }
      }
      document.getElementById('pcBackupModal')?.classList.remove('hidden');
      if (typeof loadGoogleGisSdk === 'function') loadGoogleGisSdk().catch(() => {});
    },

    async exportPhotocardJson() {
      const list = this.state.seriesList || [];
      const chunks = [
        '{"type":"ChekiPocket_PhotocardDex","version":2,"exportedAt":',
        JSON.stringify(new Date().toISOString()),
        ',"seriesList":['
      ];
      for (let i = 0; i < list.length; i++) {
        if (i > 0) chunks.push(',');
        const fullSeries = await this.buildFullSeriesForExport(list[i]);
        chunks.push(JSON.stringify(fullSeries));
      }
      chunks.push(']}');
      const blob = new Blob(chunks, { type: 'application/json;charset=utf-8' });
      this.triggerBlobDownload(blob, `PhotocardDex_Backup_${list.length}series_${this.localDateStr()}.json`);
      if (typeof window.showChekiToast === 'function') window.showChekiToast('📥 小卡圖鑑備份檔已下載！');
    },

    async importPhotocardJson(e) {
      const file = e.target.files?.[0];
      if (e.target) e.target.value = '';
      if (!file) return;
      if (file.size === 0) {
        return alert('❌ 選取的檔案為 0 KB 空檔案，請確認備份檔已完整下載！');
      }

      const CHUNK_SIZE = 4 * 1024 * 1024;
      const decoder = new TextDecoder('utf-8');
      let started = false;
      let rootType = '';
      let depth = 0;
      let inString = false;
      let escaped = false;
      let expectingTopKey = false;
      let capturingTopKey = false;
      let topKeyBuf = '';
      let activeTopKey = '';
      let inTargetArray = false;
      let targetArrayDepth = 0;
      let inSingleSeries = false;
      let seriesParts = [];
      let count = 0;

      try {
        this.setPcCloudProgressUI(true, '⏳ 正在串流匯入小卡圖鑑...', 5);
        let offset = 0;
        while (offset < file.size) {
          const sliceBuf = await file.slice(offset, offset + CHUNK_SIZE).arrayBuffer();
          offset += CHUNK_SIZE;
          const isEOF = offset >= file.size;
          const chunkStr = decoder.decode(sliceBuf, { stream: !isEOF });
          const len = chunkStr.length;
          let seriesCopyStart = inSingleSeries ? 0 : -1;

          for (let i = 0; i < len; i++) {
            const code = chunkStr.charCodeAt(i);
            if (inString) {
              if (escaped) {
                escaped = false;
                if (capturingTopKey && topKeyBuf.length < 40) topKeyBuf += chunkStr[i];
                continue;
              }
              if (code === 92) { escaped = true; continue; }
              if (code === 34) {
                inString = false;
                if (capturingTopKey) capturingTopKey = false;
                continue;
              }
              if (capturingTopKey && topKeyBuf.length < 40) topKeyBuf += chunkStr[i];
              continue;
            }

            if (!started) {
              if (code <= 32 || code === 0xFEFF) continue;
              if (code === 123) { started = true; rootType = 'object'; depth = 1; expectingTopKey = true; continue; }
              if (code === 91) { started = true; rootType = 'array'; depth = 1; inTargetArray = true; targetArrayDepth = 1; continue; }
              throw new Error(`檔案開頭並非有效 JSON 格式（首字元：${chunkStr.slice(i, i + 12)}）`);
            }

            if (code === 34) {
              inString = true;
              if (rootType === 'object' && !inTargetArray && depth === 1 && expectingTopKey) {
                capturingTopKey = true;
                topKeyBuf = '';
              }
              continue;
            }

            if (rootType === 'object' && !inTargetArray && depth === 1) {
              if (code === 58) { expectingTopKey = false; activeTopKey = topKeyBuf; continue; }
              if (code === 44) { expectingTopKey = true; activeTopKey = ''; continue; }
            }

            if (code === 123 || code === 91) {
              if (rootType === 'object' && !inTargetArray && depth === 1 && code === 91 &&
                  (activeTopKey === 'seriesList' || activeTopKey === 'photocardSeries')) {
                inTargetArray = true;
                targetArrayDepth = 2;
                depth = 2;
                continue;
              }
              if (inTargetArray && !inSingleSeries && depth === targetArrayDepth && code === 123) {
                inSingleSeries = true;
                seriesParts = [];
                seriesCopyStart = i;
                depth++;
                continue;
              }
              depth++;
              continue;
            }

            if (code === 125 || code === 93) {
              if (inSingleSeries) {
                depth--;
                if (depth === targetArrayDepth && code === 125) {
                  if (seriesCopyStart !== -1) seriesParts.push(chunkStr.slice(seriesCopyStart, i + 1));
                  const singleJson = seriesParts.join('');
                  inSingleSeries = false;
                  seriesParts = [];
                  seriesCopyStart = -1;
                  let sObj = null;
                  try {
                    sObj = JSON.parse(singleJson);
                  } catch (_) { sObj = null; }
                  if (sObj?.id && Array.isArray(sObj.slots)) {
                    await this.saveSeries(sObj, { strict: true });
                    count++;
                    const pct = Math.min(95, Math.round((offset / file.size) * 90));
                    this.setPcCloudProgressUI(true, `⏳ 已匯入 ${count} 套小卡圖鑑...`, pct);
                  }
                }
                continue;
              }
              if (inTargetArray && depth === targetArrayDepth && code === 93) {
                depth--;
                inTargetArray = false;
                continue;
              }
              depth--;
              continue;
            }
          }

          if (inSingleSeries && seriesCopyStart !== -1) {
            seriesParts.push(chunkStr.slice(seriesCopyStart));
          }
        }

        if (count === 0) throw new Error('檔案中找不到小卡圖鑑資料');
        await this.loadSeriesList();
        this.renderDex();
        this.setPcCloudProgressUI(false);
        document.getElementById('pcBackupModal')?.classList.add('hidden');
        alert(`✅ 成功還原 ${count} 套小卡圖鑑！`);
      } catch (err) {
        this.setPcCloudProgressUI(false);
        alert('❌ 匯入失敗：' + (err.message || err));
      }
    },

    async syncSeriesWithDriveFolder(folderId, remoteFiles, opts = {}) {
      const { cleanDeleted = true, onProgress = null } = opts;
      if (!this.db) await this.loadSeriesList();

      const remotePcMap = new Map();
      (remoteFiles || []).forEach(f => {
        if (f.name && f.name.startsWith('pc_series_') && f.name.endsWith('.json')) {
          const sid = String((f.appProperties && f.appProperties.seriesId) || f.name.slice(10, -5));
          const sig = (f.appProperties && f.appProperties.sig) || '';
          if (!remotePcMap.has(sid)) {
            remotePcMap.set(sid, { fileId: f.id, sig, name: f.name });
          }
        }
      });

      const list = this.state.seriesList || [];
      const uploadQueue = [];
      const currentIds = new Set();

      for (const s of list) {
        if (!s || !s.id) continue;
        const sid = String(s.id);
        currentIds.add(sid);
        const fullSeries = await this.buildFullSeriesForExport(s);
        const curSig = this.getSeriesSyncSig(fullSeries);
        const remote = remotePcMap.get(sid);
        if (!remote || remote.sig !== curSig) {
          uploadQueue.push({ series: fullSeries, sid, curSig, existingFileId: remote ? remote.fileId : null });
        }
      }

      const skipped = list.length - uploadQueue.length;
      let uploaded = 0;

      for (const task of uploadQueue) {
        const blob = new Blob([JSON.stringify(task.series)], { type: 'application/json;charset=utf-8' });
        await gdriveUploadMultipart({
          fileId: task.existingFileId,
          name: `pc_series_${task.sid}.json`,
          folderId,
          contentBlob: blob,
          mimeType: 'application/json',
          appProperties: { seriesId: task.sid, sig: task.curSig }
        });
        uploaded++;
        if (onProgress) onProgress(uploaded, uploadQueue.length, task.series.title || task.sid);
      }

      let trashed = 0;
      if (cleanDeleted) {
        for (const [sid, info] of remotePcMap.entries()) {
          if (!currentIds.has(sid)) {
            await gdriveFetchJson(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(info.fileId)}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ trashed: true })
            });
            trashed++;
          }
        }
      }

      try { localStorage.setItem('pc_last_cloud_sync', new Date().toISOString()); } catch (_) {}
      return { uploaded, skipped, trashed, total: list.length };
    },

    async restoreSeriesFromDriveFolder(folderId, remoteFiles, token, opts = {}) {
      const { mirrorOverwrite = false, onProgress = null } = opts;
      if (!this.db) await this.loadSeriesList();

      const pcFiles = (remoteFiles || []).filter(f => f.name && f.name.startsWith('pc_series_') && f.name.endsWith('.json'));
      const localMap = new Map((this.state.seriesList || []).map(s => [String(s.id), s]));
      const cloudIds = new Set();
      const pendingDownloads = [];
      let reused = 0;

      for (const f of pcFiles) {
        const sid = String((f.appProperties && f.appProperties.seriesId) || f.name.slice(10, -5));
        const remoteSig = (f.appProperties && f.appProperties.sig) || '';
        const local = localMap.get(sid);
        let matches = false;
        if (local && remoteSig) {
          const localFull = local._v2Split ? await this.buildFullSeriesForExport(local) : local;
          matches = this.getSeriesSyncSig(localFull) === remoteSig;
        }
        if (matches) {
          cloudIds.add(sid);
          reused++;
        } else {
          pendingDownloads.push({ f, sid });
        }
      }

      let downloaded = 0;
      for (const task of pendingDownloads) {
        const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(task.f.id)}?alt=media`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.status === 401) {
          if (typeof gdriveAccessToken !== 'undefined') gdriveAccessToken = '';
          sessionStorage.removeItem('cheki_gdrive_token');
          throw new Error('Google 登入授權已逾時，請再按一次重新授權');
        }
        if (!res.ok) {
          throw new Error(`下載小卡圖鑑失敗 (${res.status}): ${task.f.name}`);
        }
        const sObj = await res.json();
        if (sObj?.id && Array.isArray(sObj.slots)) {
          await this.saveSeries(sObj, { strict: true });
          cloudIds.add(String(sObj.id));
          downloaded++;
          if (onProgress) onProgress(downloaded, pendingDownloads.length, sObj.title || task.sid);
        }
      }

      let removed = 0;
      if (mirrorOverwrite) {
        const snapshot = [...(this.state.seriesList || [])];
        for (const loc of snapshot) {
          if (!cloudIds.has(String(loc.id))) {
            await this.deleteSeriesById(loc.id, { strict: true });
            removed++;
          }
        }
      }

      await this.loadSeriesList();
      if (this.state.mode === 'pc' && document.getElementById('pcDexRoot')) {
        this.renderDex();
      }
      try { localStorage.setItem('pc_last_cloud_sync', new Date().toISOString()); } catch (_) {}
      return { downloaded, reused, removed, total: cloudIds.size, remoteFileCount: pcFiles.length };
    },

    async syncPhotocardsToDrive() {
      if ((typeof gdriveIsSyncing !== 'undefined' && gdriveIsSyncing) || this._pcDriveSyncing) {
        if (typeof window.showChekiToast === 'function') window.showChekiToast('⏳ 雲端同步正在進行中，請稍候...');
        return;
      }
      if (typeof ensureGoogleDriveToken !== 'function' || typeof findOrCreateBackupFolder !== 'function') {
        return alert('請先確認主程式的 Google Drive 雲端同步模組已載入並設定 Client ID！');
      }
      const savedCid = typeof getSavedGoogleClientId === 'function' ? getSavedGoogleClientId() : '';
      if (!savedCid || !savedCid.includes('.apps.googleusercontent.com')) {
        this.openGoogleAuthSettingsFromPc();
        if (typeof window.showChekiToast === 'function') window.showChekiToast('🔑 請先貼上並儲存 Google OAuth Client ID！', 3500);
        return;
      }

      this._pcDriveSyncing = true;
      if (typeof gdriveIsSyncing !== 'undefined') gdriveIsSyncing = true;
      try {
        await ensureGoogleDriveToken(false);
        this.setPcCloudProgressUI(true, '🔍 正在比對雲端小卡圖鑑差異...', 10);
        const folderId = await findOrCreateBackupFolder(true);
        const remoteFiles = await listAllBackupFilesInFolder(folderId);
        const cleanDeleted = Boolean(document.getElementById('pcGdriveCleanOrphansCb')?.checked ?? true);

        const stats = await this.syncSeriesWithDriveFolder(folderId, remoteFiles, {
          cleanDeleted,
          onProgress: (done, total, title) => {
            const pct = total > 0 ? 15 + Math.round((done / total) * 80) : 95;
            this.setPcCloudProgressUI(true, `⬆️ 正在上傳小卡 (${done}/${total})：${title}...`, pct);
          }
        });

        try { localStorage.setItem('cheki_last_cloud_pc_count', String(stats.total)); } catch (_) {}
        if (typeof updateCloudSyncStatusSummary === 'function') updateCloudSyncStatusSummary();
        this.openPcBackupModal();
        this.setPcCloudProgressUI(
          true,
          `✅ 小卡增量同步完成！上傳 ${stats.uploaded} 套 · 跳過 ${stats.skipped} 套${stats.trashed ? ` · 清理 ${stats.trashed} 套舊檔` : ''}`,
          100
        );
        if (typeof window.showChekiToast === 'function') {
          window.showChekiToast(`☁️ 小卡雲端同步完成！上傳 ${stats.uploaded} 套，極速跳過 ${stats.skipped} 套 ✨`, 3800);
        }
      } catch (err) {
        this.setPcCloudProgressUI(false);
        alert('❌ 雲端同步失敗：' + (err.message || err));
      } finally {
        this._pcDriveSyncing = false;
        if (typeof gdriveIsSyncing !== 'undefined') gdriveIsSyncing = false;
      }
    },

    async restorePhotocardsFromDrive() {
      if ((typeof gdriveIsSyncing !== 'undefined' && gdriveIsSyncing) || this._pcDriveSyncing) {
        if (typeof window.showChekiToast === 'function') window.showChekiToast('⏳ 雲端同步正在進行中，請稍候...');
        return;
      }
      if (typeof ensureGoogleDriveToken !== 'function' || typeof findOrCreateBackupFolder !== 'function') {
        return alert('請先確認主程式的 Google Drive 雲端同步模組已載入！');
      }
      const savedCid = typeof getSavedGoogleClientId === 'function' ? getSavedGoogleClientId() : '';
      if (!savedCid || !savedCid.includes('.apps.googleusercontent.com')) {
        this.openGoogleAuthSettingsFromPc();
        if (typeof window.showChekiToast === 'function') window.showChekiToast('🔑 請先貼上並儲存 Google OAuth Client ID！', 3500);
        return;
      }

      const mirrorOverwrite = Boolean(document.getElementById('pcGdriveMirrorRestoreCb')?.checked);
      const confirmMsg = mirrorOverwrite
        ? '確定要以「完整鏡像覆蓋模式」從 Google Drive 還原小卡圖鑑嗎？\n（本機將會完全跟足雲端清單，雲端沒有的本機系列會被移除）'
        : '確定要從 Google Drive 執行小卡圖鑑「智能增量還原」嗎？\n（本機已有的相同版本系列將極速略過，無需重複下載！）';
      if (!confirm(confirmMsg)) return;

      this._pcDriveSyncing = true;
      if (typeof gdriveIsSyncing !== 'undefined') gdriveIsSyncing = true;
      try {
        const token = await ensureGoogleDriveToken(false);
        this.setPcCloudProgressUI(true, '🔍 正在掃描雲端小卡圖鑑檔案...', 10);
        const folderId = await findOrCreateBackupFolder(false);
        if (!folderId) throw new Error('Google Drive 中找不到備份資料夾');
        const remoteFiles = await listAllBackupFilesInFolder(folderId);
        const hasRemotePc = remoteFiles.some(f => f.name && f.name.startsWith('pc_series_') && f.name.endsWith('.json'));
        if (!hasRemotePc && !mirrorOverwrite) {
          throw new Error('雲端尚未有小卡圖鑑備份檔');
        }

        const stats = await this.restoreSeriesFromDriveFolder(folderId, remoteFiles, token, {
          mirrorOverwrite,
          onProgress: (done, total, title) => {
            const pct = total > 0 ? 15 + Math.round((done / total) * 80) : 95;
            this.setPcCloudProgressUI(true, `⬇️ 正在下載小卡 (${done}/${total})：${title}...`, pct);
          }
        });

        try { localStorage.setItem('cheki_last_cloud_pc_count', String(this.state.seriesList.length)); } catch (_) {}
        if (typeof updateCloudSyncStatusSummary === 'function') updateCloudSyncStatusSummary();
        this.renderDex();
        this.setPcCloudProgressUI(false);
        document.getElementById('pcBackupModal')?.classList.add('hidden');
        alert(`✅ 成功從 Google Drive 同步 ${stats.total} 套小卡圖鑑（新下載 ${stats.downloaded} 套 · 免下載重用 ${stats.reused} 套${stats.removed ? ` · 鏡像移除 ${stats.removed} 套` : ''}）！`);
      } catch (err) {
        this.setPcCloudProgressUI(false);
        alert('❌ 雲端還原失敗：' + (err.message || err));
      } finally {
        this._pcDriveSyncing = false;
        if (typeof gdriveIsSyncing !== 'undefined') gdriveIsSyncing = false;
      }
    }
  });

  // 啟動 Clean v2.0 引擎
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => PCApp.start());
  } else {
    PCApp.start();
  }
})();
