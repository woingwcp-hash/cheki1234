// =========================================================================
    // ☁️ Google Drive API 雲端增量備份與跨機還原引擎 (Incremental Cloud Sync)
    // =========================================================================
    const GDRIVE_FOLDER_NAME = 'ChekiPocket_Cloud_Backup';
    const GDRIVE_MANIFEST_NAME = 'cheki_manifest.json';
    const GDRIVE_DESK_BG_NAME = 'cheki_desk_bg.jpg';
    const GDRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

    let gdriveAccessToken = sessionStorage.getItem('cheki_gdrive_token') || '';
    let gdriveTokenExp = Number(sessionStorage.getItem('cheki_gdrive_exp') || 0);
    let gdriveIsSyncing = false;
    let gisScriptLoadingPromise = null;

    function sanitizeGoogleClientId(raw) {
      const cleaned = String(raw || '').replace(/[\u200B-\u200D\uFEFF\s"'`<>]/g, '');
      const m = cleaned.match(/(\d+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com)/i);
      return m ? m[1] : '';
    }

    function getSavedGoogleClientId() {
      return sanitizeGoogleClientId(localStorage.getItem('cheki_google_client_id'));
    }

    function getSavedGoogleLoginHint() {
      return (localStorage.getItem('cheki_google_login_hint') || '').trim().toLowerCase();
    }

    async function fetchAndSaveGoogleDriveUserEmail(token) {
      if (!token) return;
      const res = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) return;
      const data = await res.json();
      const email = (data?.user?.emailAddress || '').trim().toLowerCase();
      if (email && email.includes('@')) {
        try {
          localStorage.setItem('cheki_google_login_hint', email);
          sessionStorage.setItem('cheki_gdrive_email', email);
        } catch (_) {}
        const hintInp = document.getElementById('gdriveLoginHintInput');
        if (hintInp && !hintInp.value.trim()) hintInp.value = email;
        updateCloudModalAuthBadge();
      }
    }

    // 計算相片內容快速指紋（FNV-1a 抽樣雜湊 + 長度），偵測裁切、漂白或換圖變動
    function getCloudCardImageSig(imgStr) {
      if (!imgStr || typeof imgStr !== 'string') return '';
      const len = imgStr.length;
      let h = 2166136261;
      const step = Math.max(1, Math.floor(len / 512));
      for (let i = 0; i < len; i += step) {
        h ^= imgStr.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return `${len}_${(h >>> 0).toString(16)}`;
    }

    // 將 Base64 DataURL 轉為原生二進制 Blob，減少約 25%~33% 傳輸體積
    function dataUrlToBinaryBlob(dataUrl) {
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx === -1) throw new Error('相片格式不正確');
      const meta = dataUrl.slice(0, commaIdx);
      const mimeMatch = meta.match(/:(.*?);/);
      const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
      const binStr = atob(dataUrl.slice(commaIdx + 1));
      const len = binStr.length;
      const u8 = new Uint8Array(len);
      for (let i = 0; i < len; i++) u8[i] = binStr.charCodeAt(i);
      return new Blob([u8], { type: mime });
    }

    function binaryBlobToDataUrl(blob) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    }

    // 動態載入 Google Identity Services (GIS) 官方認證 SDK
    function loadGoogleGisSdk() {
      if (window.google && window.google.accounts && window.google.accounts.oauth2) {
        return Promise.resolve();
      }
      if (gisScriptLoadingPromise) return gisScriptLoadingPromise;
      gisScriptLoadingPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        script.onload = () => resolve();
        script.onerror = () => {
          gisScriptLoadingPromise = null;
          reject(new Error('無法載入 Google 認證服務，請檢查網絡連線'));
        };
        document.head.appendChild(script);
      });
      return gisScriptLoadingPromise;
    }

    // 取得有效 Access Token（未綁定帳號時強制顯示 Google 帳號選擇器 select_account，避免自動跳去錯 AC）
    async function ensureGoogleDriveToken(forceOpts = false) {
      const isObj = Boolean(forceOpts && typeof forceOpts === 'object');
      const forceConsent = isObj ? Boolean(forceOpts.forceConsent) : Boolean(forceOpts);
      const forceAccountSelect = isObj ? Boolean(forceOpts.forceAccountSelect) : Boolean(forceOpts);

      const clientId = getSavedGoogleClientId();
      if (!clientId) {
        if (document.getElementById('cloudSyncModal')?.classList.contains('hidden') && typeof window.openCloudSyncModal === 'function') {
          window.openCloudSyncModal();
        }
        const cfgBox = document.getElementById('gdriveClientConfigBox');
        if (cfgBox) cfgBox.classList.remove('hidden');
        throw new Error('請先在下方設定框貼上完整的「網頁應用程式 (Web application)」Google OAuth Client ID！');
      }

      if (!forceConsent && !forceAccountSelect && gdriveAccessToken && Date.now() < gdriveTokenExp - 240000) {
        return gdriveAccessToken;
      }

      if (forceConsent || forceAccountSelect) {
        gdriveAccessToken = '';
        gdriveTokenExp = 0;
        sessionStorage.removeItem('cheki_gdrive_token');
        sessionStorage.removeItem('cheki_gdrive_exp');
      }

      const manualHint = (document.getElementById('gdriveLoginHintInput')?.value || '').trim().toLowerCase();
      if (manualHint && manualHint.includes('@') && !forceAccountSelect) {
        try { localStorage.setItem('cheki_google_login_hint', manualHint); } catch (_) {}
      }
      const savedHint = forceAccountSelect ? '' : ((manualHint && manualHint.includes('@')) ? manualHint : getSavedGoogleLoginHint());

      if (!(window.google && window.google.accounts && window.google.accounts.oauth2)) {
        await loadGoogleGisSdk();
      }

      return new Promise((resolve, reject) => {
        try {
          const tokenClient = window.google.accounts.oauth2.initTokenClient({
            client_id: clientId,
            scope: GDRIVE_SCOPE,
            callback: (resp) => {
              if (resp.error) {
                reject(new Error(`Google 授權失敗 (${resp.error})，請確認已將你選擇的 Gmail 加入測試使用者及授權網址來源`));
                return;
              }
              gdriveAccessToken = resp.access_token;
              gdriveTokenExp = Date.now() + (Number(resp.expires_in || 3599) * 1000);
              try {
                sessionStorage.setItem('cheki_gdrive_token', gdriveAccessToken);
                sessionStorage.setItem('cheki_gdrive_exp', String(gdriveTokenExp));
              } catch (_) {}
              updateCloudModalAuthBadge();
              fetchAndSaveGoogleDriveUserEmail(gdriveAccessToken).catch(() => {});
              resolve(gdriveAccessToken);
            },
            error_callback: (err) => {
              reject(new Error(`授權視窗中斷 (${err?.type || '未知原因'})，請確認瀏覽器未封鎖彈出視窗`));
            }
          });
          const reqOpts = forceConsent
            ? { prompt: 'select_account consent', ...(savedHint ? { hint: savedHint } : {}) }
            : ((forceAccountSelect || !savedHint)
              ? { prompt: 'select_account' }
              : { hint: savedHint, prompt: '' });
          tokenClient.requestAccessToken(reqOpts);
        } catch (e) {
          reject(e);
        }
      });
    }

    window.switchGoogleDriveAccount = async function() {
      gdriveAccessToken = '';
      gdriveTokenExp = 0;
      sessionStorage.removeItem('cheki_gdrive_token');
      sessionStorage.removeItem('cheki_gdrive_exp');
      sessionStorage.removeItem('cheki_gdrive_email');
      localStorage.removeItem('cheki_google_login_hint');
      const hintInp = document.getElementById('gdriveLoginHintInput');
      if (hintInp) hintInp.value = '';
      updateCloudModalAuthBadge();
      if (!getSavedGoogleClientId()) {
        document.getElementById('pcBackupModal')?.classList.add('hidden');
        if (typeof window.openCloudSyncModal === 'function') window.openCloudSyncModal();
      }
      try {
        await ensureGoogleDriveToken({ forceAccountSelect: true });
        if (typeof window.showChekiToast === 'function') {
          window.showChekiToast('✅ 已切換並授權 Google Drive 帳號！');
        }
      } catch (e) {
        alert(e.message || String(e));
      }
    };

    window.clearSavedGoogleClientId = function() {
      localStorage.removeItem('cheki_google_client_id');
      localStorage.removeItem('cheki_google_login_hint');
      sessionStorage.removeItem('cheki_gdrive_token');
      sessionStorage.removeItem('cheki_gdrive_exp');
      sessionStorage.removeItem('cheki_gdrive_email');
      gdriveAccessToken = '';
      gdriveTokenExp = 0;
      const cidInp = document.getElementById('gdriveClientIdInput');
      if (cidInp) cidInp.value = '';
      const hintInp = document.getElementById('gdriveLoginHintInput');
      if (hintInp) hintInp.value = '';
      document.getElementById('gdriveClientConfigBox')?.classList.remove('hidden');
      updateCloudModalAuthBadge();
      if (typeof window.showChekiToast === 'function') {
        window.showChekiToast('🗑️ 已清除舊 Client ID 與帳號綁定，請重新貼上正確的網頁版 Client ID', 3800);
      }
    };

    // Google Drive API 通用請求封裝
    async function gdriveFetchJson(url, options = {}) {
      const res = await fetch(url, {
        ...options,
        headers: {
          'Authorization': `Bearer ${gdriveAccessToken}`,
          ...(options.headers || {})
        }
      });
      if (res.status === 401) {
        gdriveAccessToken = '';
        sessionStorage.removeItem('cheki_gdrive_token');
        throw new Error('Google 登入授權已逾時，請再按一次重新授權');
      }
      if (!res.ok) {
        const txt = await res.text();
        throw new Error(`Drive API 錯誤 (${res.status}): ${txt.slice(0, 120)}`);
      }
      return res.json();
    }

    // Multipart 二進制上傳或更新單一檔案（自動處理 POST 新增與 PATCH 更新差異）
    async function gdriveUploadMultipart({ fileId, name, folderId, contentBlob, mimeType, appProperties }) {
      const boundary = 'chekipocket_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      const metadata = { name, mimeType };
      if (!fileId && folderId) {
        metadata.parents = [folderId]; // PATCH 更新時不可帶 parents 欄位
      }
      if (appProperties) {
        metadata.appProperties = appProperties;
      }

      const part1 = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`;
      const part2 = `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`;
      const ending = `\r\n--${boundary}--`;
      const bodyBlob = new Blob([part1, part2, contentBlob, ending], {
        type: `multipart/related; boundary=${boundary}`
      });

      const url = fileId
        ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=multipart&fields=id,name,appProperties`
        : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,appProperties`;

      return gdriveFetchJson(url, {
        method: fileId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body: bodyBlob
      });
    }

    // 尋找或建立專屬備份資料夾 ChekiPocket_Cloud_Backup
    async function findOrCreateBackupFolder(createIfMissing = true) {
      const q = encodeURIComponent(`name = '${GDRIVE_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`);
      const data = await gdriveFetchJson(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&spaces=drive`);
      if (data.files && data.files.length > 0) {
        return data.files[0].id;
      }
      if (!createIfMissing) return null;

      const created = await gdriveFetchJson('https://www.googleapis.com/drive/v3/files?fields=id,name', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: GDRIVE_FOLDER_NAME,
          mimeType: 'application/vnd.google-apps.folder'
        })
      });
      return created.id;
    }

    // 完整列出雲端備份資料夾內所有檔案（支援分頁突破 100 張上限，輕鬆處理 1000+ 張相）
    async function listAllBackupFilesInFolder(folderId) {
      const allFiles = [];
      let pageToken = '';
      do {
        const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
        const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
        const url = `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=1000&fields=nextPageToken,files(id,name,appProperties,modifiedTime)${tokenParam}&spaces=drive`;
        const data = await gdriveFetchJson(url);
        if (Array.isArray(data.files)) allFiles.push(...data.files);
        pageToken = data.nextPageToken || '';
      } while (pageToken);
      return allFiles;
    }

    // 並行佇列控制器（限制同時 3 個請求，兼顧極速與防觸發流量限制）
    async function runConcurrentTasks(items, concurrency, workerFn) {
      let idx = 0;
      const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
        while (idx < items.length) {
          const currentIndex = idx++;
          await workerFn(items[currentIndex], currentIndex);
        }
      });
      await Promise.all(workers);
    }

    function setCloudProgressUI(visible, text = '', pct = 0) {
      const wrap = document.getElementById('gdriveProgressWrap');
      const txtEl = document.getElementById('gdriveProgressText');
      const barEl = document.getElementById('gdriveProgressBar');
      if (wrap) wrap.classList.toggle('hidden', !visible);
      if (txtEl && text) txtEl.textContent = text;
      if (barEl) barEl.style.width = `${Math.min(100, Math.max(0, pct))}%`;
    }

    // ⬆️ 核心功能 1：雲端增量備份（只上傳新相或修圖後變動過的相片！）
    window.startGoogleDriveIncrementalBackup = async function() {
      if (gdriveIsSyncing) return;
      gdriveIsSyncing = true;
      try {
        await ensureGoogleDriveToken(false);
        setCloudProgressUI(true, '🔍 正在掃描雲端備份資料夾與比對差異...', 5);

        const folderId = await findOrCreateBackupFolder(true);
        const remoteFiles = await listAllBackupFilesInFolder(folderId);

        let manifestFile = null;
        let remoteDeskBgFile = null;
        const remotePhotoMap = new Map(); // cardId -> { fileId, sig }

        remoteFiles.forEach(f => {
          if (f.name === GDRIVE_MANIFEST_NAME) {
            manifestFile = f;
          } else if (f.name === GDRIVE_DESK_BG_NAME) {
            remoteDeskBgFile = f;
          } else if (f.name.startsWith('cheki_') && f.name.endsWith('.jpg')) {
            const idFromName = f.name.slice(6, -4);
            const cid = (f.appProperties && f.appProperties.cardId) || idFromName;
            const sig = (f.appProperties && f.appProperties.sig) || '';
            remotePhotoMap.set(String(cid), { fileId: f.id, sig });
          }
        });

        // 比對本機 cards 找出需要「新增上傳」或「修圖更新」的相片
        const uploadQueue = [];
        const finalPhotoIndex = {};

        for (const c of cards) {
          if (!c || !c.id || (!c.image && !c.hasExternalImage)) continue;
          const cid = String(c.id);
          let curSig = c.cloudImageSig || (c.image ? getCloudCardImageSig(c.image) : '');
          if (!curSig && c.hasExternalImage && typeof window.getCardFullImage === 'function') {
            const tmpImg = await window.getCardFullImage(c, { bypassLru: true });
            if (tmpImg) {
              curSig = getCloudCardImageSig(tmpImg);
              c.cloudImageSig = curSig;
            }
          }
          if (!curSig) continue;
          const remote = remotePhotoMap.get(cid);

          if (!remote || remote.sig !== curSig) {
            uploadQueue.push({ card: c, cid, curSig, existingFileId: remote ? remote.fileId : null });
          } else {
            finalPhotoIndex[cid] = { fileId: remote.fileId, sig: curSig };
          }
        }

        const skippedCount = cards.length - uploadQueue.length;
        let completedUploads = 0;

        if (uploadQueue.length > 0) {
          setCloudProgressUI(true, `⬆️ 偵測到 ${uploadQueue.length} 張新/改動相片（跳過 ${skippedCount} 張未變動），開始上傳...`, 12);

          await runConcurrentTasks(uploadQueue, 3, async (task) => {
            const fullImg = task.card.image || (typeof window.getCardFullImage === 'function' ? await window.getCardFullImage(task.card, { bypassLru: true }) : '');
            if (!fullImg) return;
            const imgBlob = dataUrlToBinaryBlob(fullImg);
            const uploaded = await gdriveUploadMultipart({
              fileId: task.existingFileId,
              name: `cheki_${task.cid}.jpg`,
              folderId,
              contentBlob: imgBlob,
              mimeType: imgBlob.type || 'image/jpeg',
              appProperties: { cardId: task.cid, sig: task.curSig }
            });
            finalPhotoIndex[task.cid] = { fileId: uploaded.id, sig: task.curSig };
            completedUploads++;
            const pct = 12 + Math.round((completedUploads / uploadQueue.length) * 76);
            setCloudProgressUI(
              true,
              `⬆️ 正在增量上傳 (${completedUploads}/${uploadQueue.length})：${task.card.member || 'Cheki'}...`,
              pct
            );
          });
        }

        // 若勾選「同步清理雲端已刪除相片」，將本機不存在的舊相移至 Drive 垃圾桶（30日內仍可救回）
        const cleanDeleted = Boolean(document.getElementById('gdriveCleanOrphansCb')?.checked);
        let trashedCount = 0;
        if (cleanDeleted) {
          const currentIdSet = new Set(cards.map(c => String(c.id)));
          const orphans = [...remotePhotoMap.entries()].filter(([cid]) => !currentIdSet.has(cid));
          if (orphans.length > 0) {
            setCloudProgressUI(true, `🧹 正在將 ${orphans.length} 張已刪除舊相移至雲端垃圾桶...`, 90);
            await runConcurrentTasks(orphans, 3, async ([, info]) => {
              await gdriveFetchJson(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(info.fileId)}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ trashed: true })
              });
              trashedCount++;
            });
          }
        }

        // 將自訂桌布背景圖抽離 manifest，改以獨立圖檔進行增量上傳
        const slimDeskBgConfig = { ...(deskBgConfig || {}) };
        let deskBgMeta = null;
        if (typeof slimDeskBgConfig.customImage === 'string' && slimDeskBgConfig.customImage.startsWith('data:image')) {
          const bgSig = getCloudCardImageSig(slimDeskBgConfig.customImage);
          const remoteBgSig = (remoteDeskBgFile?.appProperties && remoteDeskBgFile.appProperties.sig) || '';
          let bgFileId = remoteDeskBgFile ? remoteDeskBgFile.id : null;
          if (!remoteDeskBgFile || remoteBgSig !== bgSig) {
            setCloudProgressUI(true, '🖼️ 正在增量上傳自訂桌布背景圖...', 91);
            const bgBlob = dataUrlToBinaryBlob(slimDeskBgConfig.customImage);
            const uploadedBg = await gdriveUploadMultipart({
              fileId: bgFileId,
              name: GDRIVE_DESK_BG_NAME,
              folderId,
              contentBlob: bgBlob,
              mimeType: bgBlob.type || 'image/jpeg',
              appProperties: { kind: 'desk_bg', sig: bgSig }
            });
            bgFileId = uploadedBg.id;
          }
          deskBgMeta = { fileId: bgFileId, sig: bgSig };
          delete slimDeskBgConfig.customImage;
        } else if (cleanDeleted && remoteDeskBgFile) {
          await gdriveFetchJson(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(remoteDeskBgFile.id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ trashed: true })
          });
        }

        // 同步備份小卡圖鑑 (Photocard Dex)
        let pcSyncStats = { uploaded: 0, skipped: 0, trashed: 0, total: 0 };
        if (window.PCApp && typeof window.PCApp.syncSeriesWithDriveFolder === 'function') {
          setCloudProgressUI(true, '🃏 正在比對與增量同步小卡圖鑑...', 92);
          pcSyncStats = await window.PCApp.syncSeriesWithDriveFolder(folderId, remoteFiles, {
            cleanDeleted,
            onProgress: (done, total, title) => {
              const pct = total > 0 ? 92 + Math.round((done / total) * 2) : 94;
              setCloudProgressUI(true, `🃏 正在增量同步小卡圖鑑 (${done}/${total})：${title}...`, pct);
            }
          });
        }

        // 建立輕量級 cheki_manifest.json（不含龐大 Base64 相片字串，秒速同步所有筆記、標籤、帳本與行程）
        setCloudProgressUI(true, '📝 正在更新雲端索引檔 (筆記 / 相簿 / 標籤 / 帳本 / 行程)...', 95);
        if (typeof saveOshiBudgetState === 'function') {
          await saveOshiBudgetState();
        }

        const cardsMeta = cards.map(c => {
          const cid = String(c.id);
          const pInfo = finalPhotoIndex[cid] || {};
          return {
            id: c.id,
            createdAt: c.createdAt,
            member: c.member,
            date: c.date,
            locationName: c.locationName,
            lat: c.lat,
            lng: c.lng,
            note: c.note,
            album: c.album,
            albums: c.albums,
            filterConfig: createNeutralFilterConfig(),
            isLandscape: c.isLandscape,
            backColor: c.backColor,
            fav: c.fav,
            deskX: c.deskX,
            deskY: c.deskY,
            deskRot: c.deskRot,
            deskScale: c.deskScale,
            deskZ: c.deskZ,
            deskFlipped: c.deskFlipped,
            chekiTags: c.chekiTags,
            isRemastered: c.isRemastered,
            remasterMode: c.remasterMode,
            priceAmount: (typeof c.priceAmount === 'number' && !Number.isNaN(c.priceAmount)) ? c.priceAmount : null,
            priceCurrency: (typeof c.priceAmount === 'number' && !Number.isNaN(c.priceAmount)) ? (c.priceCurrency || 'JPY') : null,
            imageSig: pInfo.sig || c.cloudImageSig || (c.image ? getCloudCardImageSig(c.image) : ''),
            driveFileId: pInfo.fileId || ''
          };
        });

        const manifestData = {
          version: 4,
          syncedAt: new Date().toISOString(),
          totalCards: cards.length,
          totalPhotocardSeries: pcSyncStats.total,
          cardsMeta,
          albums: albums || [],
          deskBgConfig: slimDeskBgConfig,
          deskBgMeta,
          customChekiTags: typeof customChekiTags !== 'undefined' ? customChekiTags : [],
          cheerEvents: typeof cheerEvents !== 'undefined' ? cheerEvents : [],
          cheerTopics: typeof cheerTopics !== 'undefined' ? cheerTopics : [],
          chekiSets: typeof chekiSets !== 'undefined' ? chekiSets : [],
          userOshiProfile: typeof userOshiProfile !== 'undefined' ? userOshiProfile : null,
          oshiBudgetState: typeof oshiBudgetState !== 'undefined' ? oshiBudgetState : null
        };

        const manifestBlob = new Blob([JSON.stringify(manifestData)], { type: 'application/json;charset=utf-8' });
        await gdriveUploadMultipart({
          fileId: manifestFile ? manifestFile.id : null,
          name: GDRIVE_MANIFEST_NAME,
          folderId,
          contentBlob: manifestBlob,
          mimeType: 'application/json'
        });

        const nowIso = new Date().toISOString();
        try {
          localStorage.setItem('cheki_last_cloud_sync', nowIso);
          localStorage.setItem('cheki_last_backup_at', nowIso);
          localStorage.setItem('cheki_last_cloud_count', String(cards.length));
          localStorage.setItem('cheki_last_cloud_pc_count', String(pcSyncStats.total));
        } catch (_) {}

        const pcPart = (pcSyncStats.total > 0 || pcSyncStats.trashed > 0)
          ? ` · 🃏 小卡上傳 ${pcSyncStats.uploaded} 套 / 跳過 ${pcSyncStats.skipped} 套`
          : '';
        setCloudProgressUI(true, `✅ 增量備份完成！上傳 ${completedUploads} 張 · 跳過未改動 ${skippedCount} 張${pcPart}`, 100);
        updateCloudSyncStatusSummary();
        if (typeof updateStorageStatsInModal === 'function') updateStorageStatsInModal();
        if (typeof window.showChekiToast === 'function') {
          window.showChekiToast(`☁️ 雲端同步成功！上傳 ${completedUploads} 張，極速跳過 ${skippedCount} 張${pcPart} ✨`, 4000);
        }
      } catch (err) {
        setCloudProgressUI(false);
        alert('❌ 雲端備份中斷：' + (err.message || err));
      } finally {
        gdriveIsSyncing = false;
      }
    };

    // ⬇️ 核心功能 2：從 Google Drive 增量還原 / 跨機同步（本機已有的同畫質相片與小卡免重複下載！）
    window.startGoogleDriveIncrementalRestore = async function() {
      if (gdriveIsSyncing) return;
      const mirrorOverwrite = Boolean(document.getElementById('gdriveMirrorRestoreCb')?.checked);
      const confirmMsg = mirrorOverwrite
        ? '確定要以「完整鏡像覆蓋模式」從 Google Drive 還原嗎？\n（本機將會完全跟足雲端清單，雲端沒有的本機相片與小卡系列會被移除）'
        : '確定要從 Google Drive 執行「智能增量還原」嗎？\n（會自動下載本機缺少或已更新的相片、小卡與最新筆記設定，本機已有的相同內容免重複下載！）';
      if (!confirm(confirmMsg)) return;

      gdriveIsSyncing = true;
      try {
        await ensureGoogleDriveToken(false);
        setCloudProgressUI(true, '🔍 正在連線 Google Drive 讀取備份索引檔...', 8);

        const folderId = await findOrCreateBackupFolder(false);
        if (!folderId) {
          throw new Error(`在你的 Google Drive 找不到「${GDRIVE_FOLDER_NAME}」備份資料夾，請先在原裝置執行一次雲端備份！`);
        }

        const remoteFiles = await listAllBackupFilesInFolder(folderId);
        const manifestFile = remoteFiles.find(f => f.name === GDRIVE_MANIFEST_NAME);
        const hasRemotePcFiles = remoteFiles.some(f => f.name && f.name.startsWith('pc_series_') && f.name.endsWith('.json'));
        if (!manifestFile && !hasRemotePcFiles) {
          throw new Error('找不到雲端索引檔 cheki_manifest.json 或小卡備份檔，請確認上次備份已完成！');
        }

        let remoteDeskBgFile = null;
        const remoteFileByCardId = new Map();
        remoteFiles.forEach(f => {
          if (f.name === GDRIVE_DESK_BG_NAME) {
            remoteDeskBgFile = f;
          } else if (f.name.startsWith('cheki_') && f.name.endsWith('.jpg')) {
            const cid = (f.appProperties && f.appProperties.cardId) || f.name.slice(6, -4);
            remoteFileByCardId.set(String(cid), f.id);
          }
        });

        let manifest = null;
        let downloadedCount = 0;
        const readyCards = [];

        if (manifestFile) {
          const mfRes = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(manifestFile.id)}?alt=media`, {
            headers: { 'Authorization': `Bearer ${gdriveAccessToken}` }
          });
          if (!mfRes.ok) throw new Error('無法下載雲端索引檔');
          manifest = await mfRes.json();

          // 1. 還原全域設定、相簿、自訂標籤、倒數行程、連拍套組、個人檔案與應援開支帳本
          if (Array.isArray(manifest.albums)) {
            manifest.albums.forEach(a => { if (a && !albums.includes(a)) albums.push(a); });
            await saveAlbumsToDB();
          }
          if (manifest.deskBgConfig && typeof manifest.deskBgConfig === 'object') {
            const prevCustomImg = deskBgConfig.customImage || '';
            deskBgConfig = { ...deskBgConfig, ...manifest.deskBgConfig };
            const bgMeta = manifest.deskBgMeta;
            const bgFileId = bgMeta?.fileId || (!manifest.deskBgConfig.customImage && manifest.deskBgConfig.mode === 'custom' ? remoteDeskBgFile?.id : '');
            if (bgFileId && !manifest.deskBgConfig.customImage) {
              const localBgSig = prevCustomImg ? getCloudCardImageSig(prevCustomImg) : '';
              if (prevCustomImg && bgMeta?.sig && localBgSig === bgMeta.sig) {
                deskBgConfig.customImage = prevCustomImg;
              } else {
                const bgRes = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(bgFileId)}?alt=media`, {
                  headers: { 'Authorization': `Bearer ${gdriveAccessToken}` }
                });
                if (bgRes.ok) {
                  const bgBlob = await bgRes.blob();
                  deskBgConfig.customImage = await binaryBlobToDataUrl(bgBlob);
                }
              }
            } else if (Number(manifest.version) >= 3 && !bgMeta && !manifest.deskBgConfig.customImage) {
              deskBgConfig.customImage = '';
            }
            await saveDeskBgConfigToDB();
          }
          if (Array.isArray(manifest.customChekiTags) && typeof customChekiTags !== 'undefined') {
            manifest.customChekiTags.forEach(t => {
              if (t && t.id && !customChekiTags.some(x => x.id === t.id)) customChekiTags.push(t);
            });
            if (typeof saveCustomTagsToDB === 'function') saveCustomTagsToDB();
          }
          if (Array.isArray(manifest.cheerEvents) && manifest.cheerEvents.length > 0 && typeof cheerEvents !== 'undefined') {
            cheerEvents = manifest.cheerEvents;
          }
          if (Array.isArray(manifest.cheerTopics) && typeof cheerTopics !== 'undefined') {
            cheerTopics = manifest.cheerTopics;
          }
          if (typeof saveCheerDataToDB === 'function') saveCheerDataToDB();

          if (Array.isArray(manifest.chekiSets) && typeof chekiSets !== 'undefined') {
            chekiSets = manifest.chekiSets;
            if (typeof saveChekiSetsToDB === 'function') saveChekiSetsToDB();
          }
          if (manifest.userOshiProfile && typeof userOshiProfile !== 'undefined') {
            userOshiProfile = { ...userOshiProfile, ...manifest.userOshiProfile };
            if (typeof saveUserOshiProfileToDB === 'function') saveUserOshiProfileToDB();
          }
          const incomingCloudBudget = (manifest.oshiBudgetState && typeof manifest.oshiBudgetState === 'object')
            ? manifest.oshiBudgetState
            : (manifest.userOshiProfile && manifest.userOshiProfile.oshiLedger ? manifest.userOshiProfile.oshiLedger : null);
          if (incomingCloudBudget && typeof window.restoreOshiBudgetFromPayload === 'function') {
            await window.restoreOshiBudgetFromPayload(incomingCloudBudget, mirrorOverwrite);
          }

          // 2. 比對本機現有相片，只下載「本機缺少」或「畫質指紋已更新」的相片
          const localCardMap = new Map(cards.map(c => [String(c.id), c]));
          const cardsMeta = Array.isArray(manifest.cardsMeta) ? manifest.cardsMeta : [];
          const downloadTasks = [];
          let budgetPricesTouched = false;

          cardsMeta.forEach(meta => {
            const cid = String(meta.id);
            const local = localCardMap.get(cid);
            const hasLocalImg = Boolean(local && (local.image || local.hasExternalImage));
            const localSig = local ? (local.cloudImageSig || (local.image ? getCloudCardImageSig(local.image) : '')) : '';

            if (hasLocalImg && meta.imageSig && localSig === meta.imageSig) {
              const keepLocalBase = Boolean(local.baseImage && local.baseImage !== local.image);
              const merged = {
                ...local,
                ...meta,
                image: local.image || '',
                filterConfig: (keepLocalBase || local.hasBaseImage) ? (meta.filterConfig || local.filterConfig || createNeutralFilterConfig()) : createNeutralFilterConfig()
              };
              if (local.hasExternalImage) {
                merged.hasExternalImage = true;
                merged.imageSig = local.imageSig;
                merged.cloudImageSig = local.cloudImageSig || meta.imageSig;
                if (local.imageBytes != null) merged.imageBytes = local.imageBytes;
                if (local.hasBaseImage != null) merged.hasBaseImage = local.hasBaseImage;
                if (local.redundantBytes != null) merged.redundantBytes = local.redundantBytes;
              } else {
                delete merged.imageSig;
              }
              if (keepLocalBase) {
                merged.baseImage = local.baseImage;
              } else {
                delete merged.baseImage;
              }
              delete merged.uncroppedImage;
              delete merged.preRemasterOriginal;
              delete merged.driveFileId;
              if (meta.priceAmount === null) {
                delete merged.priceAmount;
                delete merged.priceCurrency;
                if (typeof oshiBudgetState !== 'undefined' && oshiBudgetState.cardPrices && oshiBudgetState.cardPrices[cid]) {
                  delete oshiBudgetState.cardPrices[cid];
                  budgetPricesTouched = true;
                }
              }
              setCardAlbums(merged, meta.albums || [meta.album || '預設相簿']);
              readyCards.push(merged);
            } else {
              const targetFileId = meta.driveFileId || remoteFileByCardId.get(cid);
              if (targetFileId) {
                downloadTasks.push({ meta, fileId: targetFileId });
              }
            }
          });

          if (downloadTasks.length > 0) {
            setCloudProgressUI(true, `⬇️ 需要下載 ${downloadTasks.length} 張新增/更新相片（已重用本機 ${readyCards.length} 張）...`, 16);

            await runConcurrentTasks(downloadTasks, 3, async (task) => {
              const imgRes = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(task.fileId)}?alt=media`, {
                headers: { 'Authorization': `Bearer ${gdriveAccessToken}` }
              });
              if (imgRes.ok) {
                const blob = await imgRes.blob();
                const dataUrl = await binaryBlobToDataUrl(blob);
                const restored = {
                  ...task.meta,
                  image: dataUrl,
                  filterConfig: createNeutralFilterConfig()
                };
                delete restored.baseImage;
                delete restored.uncroppedImage;
                delete restored.preRemasterOriginal;
                delete restored.imageSig;
                delete restored.driveFileId;
                if (task.meta.priceAmount === null) {
                  delete restored.priceAmount;
                  delete restored.priceCurrency;
                  const rCid = String(task.meta.id);
                  if (typeof oshiBudgetState !== 'undefined' && oshiBudgetState.cardPrices && oshiBudgetState.cardPrices[rCid]) {
                    delete oshiBudgetState.cardPrices[rCid];
                    budgetPricesTouched = true;
                  }
                }
                setCardAlbums(restored, task.meta.albums || [task.meta.album || '預設相簿']);
                readyCards.push(restored);
              }
              downloadedCount++;
              const pct = 16 + Math.round((downloadedCount / downloadTasks.length) * 72);
              setCloudProgressUI(
                true,
                `⬇️ 正在下載相片 (${downloadedCount}/${downloadTasks.length})：${task.meta.member || 'Cheki'}...`,
                pct
              );
            });
          }

          setCloudProgressUI(true, '💾 正在批次寫入本機資料庫...', 90);

          if (mirrorOverwrite) {
            const cloudIdSet = new Set(cardsMeta.map(m => String(m.id)));
            const orphanIds = cards.filter(locCard => !cloudIdSet.has(String(locCard.id))).map(locCard => locCard.id);
            if (orphanIds.length > 0) {
              if (typeof window.deleteCardsBatchFromDB === 'function') {
                await window.deleteCardsBatchFromDB(orphanIds, { strict: true });
              } else {
                for (const oid of orphanIds) await deleteCardFromDB(oid, { strict: true });
              }
            }
          }

          if (typeof window.saveCardsBatchToDB === 'function') {
            await window.saveCardsBatchToDB(readyCards, { strict: true, skipLru: true });
          } else {
            for (const rc of readyCards) await saveCardToDB(rc, { strict: true });
          }

          if (budgetPricesTouched && typeof saveOshiBudgetState === 'function') {
            await saveOshiBudgetState();
          }

          await loadDataFromDB();
          if (typeof syncFastCacheToLocalStorage === 'function') syncFastCacheToLocalStorage();
          if (typeof updateCountdownDisplays === 'function') updateCountdownDisplays();
        }

        // 3. 同步還原小卡圖鑑 (Photocard Dex)
        let pcRestoreStats = { downloaded: 0, reused: 0, removed: 0, total: 0, remoteFileCount: 0 };
        if (window.PCApp && typeof window.PCApp.restoreSeriesFromDriveFolder === 'function') {
          setCloudProgressUI(true, '🃏 正在比對與增量還原小卡圖鑑...', 93);
          const shouldMirrorPc = mirrorOverwrite && (hasRemotePcFiles || Boolean(manifest && typeof manifest.totalPhotocardSeries === 'number'));
          pcRestoreStats = await window.PCApp.restoreSeriesFromDriveFolder(folderId, remoteFiles, gdriveAccessToken, {
            mirrorOverwrite: shouldMirrorPc,
            onProgress: (done, total, title) => {
              const pct = total > 0 ? 93 + Math.round((done / total) * 6) : 99;
              setCloudProgressUI(true, `🃏 正在下載小卡圖鑑 (${done}/${total})：${title}...`, pct);
            }
          });
        }

        const pcNowCount = (window.PCApp && Array.isArray(window.PCApp.state?.seriesList)) ? window.PCApp.state.seriesList.length : pcRestoreStats.total;
        const nowIso = new Date().toISOString();
        try {
          localStorage.setItem('cheki_last_cloud_sync', nowIso);
          localStorage.setItem('cheki_last_cloud_count', String(cards.length));
          localStorage.setItem('cheki_last_cloud_pc_count', String(pcNowCount));
        } catch (_) {}

        const reusedCards = Math.max(0, readyCards.length - downloadedCount);
        const pcSummary = (pcRestoreStats.total > 0 || pcRestoreStats.removed > 0)
          ? ` · 🃏 小卡 ${pcRestoreStats.total} 套（下載 ${pcRestoreStats.downloaded} / 重用 ${pcRestoreStats.reused}）`
          : '';
        setCloudProgressUI(true, `✅ 雲端還原完成！下載 ${downloadedCount} 張 · 重用 ${reusedCards} 張${pcSummary}`, 100);
        updateCloudSyncStatusSummary();
        if (typeof window.showChekiToast === 'function') {
          window.showChekiToast(`☁️ 成功同步 ${readyCards.length} 張拍立得（新下載 ${downloadedCount} 張）${pcSummary}！`, 4200);
        }
      } catch (err) {
        setCloudProgressUI(false);
        alert('❌ 雲端還原失敗：' + (err.message || err));
      } finally {
        gdriveIsSyncing = false;
      }
    };

    // UI 與視窗管理
    window.saveGoogleClientIdFromUI = function() {
      const inp = document.getElementById('gdriveClientIdInput');
      const cleanCid = sanitizeGoogleClientId(inp?.value || '');
      if (!cleanCid) {
        alert('請貼上完整的「網頁應用程式 (Web application)」Google OAuth Client ID！\n格式範例：1234567890-abcdefg.apps.googleusercontent.com\n\n💡 若之前出現 401 invalid_client，代表貼錯 ID、ID 已被刪除，或誤用了 Android 類型 Client ID。');
        return;
      }
      if (inp) inp.value = cleanCid;
      localStorage.setItem('cheki_google_client_id', cleanCid);

      const hintInp = document.getElementById('gdriveLoginHintInput');
      const hintVal = (hintInp?.value || '').trim().toLowerCase();
      if (hintVal && hintVal.includes('@')) {
        if (hintInp) hintInp.value = hintVal;
        localStorage.setItem('cheki_google_login_hint', hintVal);
      } else {
        localStorage.removeItem('cheki_google_login_hint');
      }

      gdriveAccessToken = '';
      gdriveTokenExp = 0;
      sessionStorage.removeItem('cheki_gdrive_token');
      sessionStorage.removeItem('cheki_gdrive_exp');
      sessionStorage.removeItem('cheki_gdrive_email');
      document.getElementById('gdriveClientConfigBox')?.classList.add('hidden');
      updateCloudModalAuthBadge();
      if (typeof window.showChekiToast === 'function') {
        window.showChekiToast('🔑 已儲存 Client ID！現在可點擊備份選擇你的 Google 授權帳號');
      }
    };

    window.copyCurrentVercelOrigin = async function() {
      const origin = window.location.origin;
      try {
        await navigator.clipboard.writeText(origin);
      } catch (_) {}
      if (typeof window.showChekiToast === 'function') {
        window.showChekiToast(`📋 已複製網址來源：${origin}`);
      }
    };

    function updateCloudModalAuthBadge() {
      const badge = document.getElementById('gdriveAuthStateBadge');
      if (!badge) return;
      const cid = getSavedGoogleClientId();
      const connectedEmail = sessionStorage.getItem('cheki_gdrive_email') || getSavedGoogleLoginHint();
      if (!cid) {
        badge.className = 'px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-400 text-[10px] font-black cursor-pointer';
        badge.textContent = '⚙️ 尚未設定 Client ID';
      } else if (gdriveAccessToken && Date.now() < gdriveTokenExp - 60000) {
        badge.className = 'px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-400 text-[10px] font-black cursor-pointer';
        badge.textContent = `🟢 已授權${connectedEmail ? '：' + connectedEmail : '連線'}`;
      } else {
        badge.className = 'px-2.5 py-0.5 rounded-full bg-sky-100 text-blue-800 border border-blue-300 text-[10px] font-black cursor-pointer';
        badge.textContent = `☁️ ${connectedEmail ? '預設 ' + connectedEmail : '點擊備份時彈出選帳號'}`;
      }
    }

    function updateCloudSyncStatusSummary() {
      const sumEl = document.getElementById('gdriveLastSyncSummary');
      if (!sumEl) return;
      const lastSync = localStorage.getItem('cheki_last_cloud_sync');
      const lastCnt = localStorage.getItem('cheki_last_cloud_count') || '0';
      const lastPcCnt = localStorage.getItem('cheki_last_cloud_pc_count');
      const pcCnt = (window.PCApp && Array.isArray(window.PCApp.state?.seriesList)) ? window.PCApp.state.seriesList.length : 0;
      const expCnt = (typeof oshiBudgetState !== 'undefined' && Array.isArray(oshiBudgetState.extraExpenses))
        ? oshiBudgetState.extraExpenses.length
        : 0;
      if (!lastSync) {
        sumEl.textContent = `目前本機共有 ${cards.length} 張拍立得 · 🃏 小卡 ${pcCnt} 套 · 💰 帳本 ${expCnt} 筆開支 · 尚未執行過雲端增量同步`;
      } else {
        const readable = lastSync.replace('T', ' ').slice(0, 16);
        const cloudPcStr = lastPcCnt !== null ? ` / 小卡 ${lastPcCnt} 套` : '';
        sumEl.textContent = `上次雲端同步：${readable}（雲端紀錄 ${lastCnt} 張${cloudPcStr} ｜ 本機現有 ${cards.length} 張 · 🃏 ${pcCnt} 套 · 💰 帳本 ${expCnt} 筆）`;
      }
    }

    function ensureCloudSyncModalExists() {
      if (document.getElementById('cloudSyncModal')) return;
      const div = document.createElement('div');
      div.innerHTML = `
        <div id="cloudSyncModal" class="hidden fixed inset-0 z-[118] bg-black/80 flex items-center justify-center p-3 overflow-y-auto">
          <div class="bg-[#FFF9FB] w-full max-w-md rounded-3xl neo-box p-4 space-y-3 max-h-[92vh] overflow-y-auto text-zinc-900">
            <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
              <div class="flex items-center gap-1.5">
                <span class="text-xl">☁️</span>
                <div>
                  <h3 class="font-black text-base leading-tight">Google Drive 雲端增量備份</h3>
                  <p class="text-[10px] text-zinc-500 font-bold">只傳新增或改動相片 · 換機跨裝置秒速同步 ✨</p>
                </div>
              </div>
              <button type="button" onclick="closeCloudSyncModal()" class="w-8 h-8 rounded-full bg-pink-100 neo-btn font-black text-sm shrink-0">✕</button>
            </div>

            <!-- 狀態卡 -->
            <div class="rounded-2xl border-2 border-cheki-dark bg-gradient-to-br from-sky-50 via-white to-pink-50 p-3 space-y-2">
              <div class="flex items-center justify-between gap-1 flex-wrap">
                <span class="text-xs font-black text-zinc-800">📁 雲端位置：${GDRIVE_FOLDER_NAME}</span>
                <span id="gdriveAuthStateBadge" onclick="document.getElementById('gdriveClientConfigBox').classList.toggle('hidden')" class="px-2.5 py-0.5 rounded-full bg-sky-100 text-blue-800 border border-blue-300 text-[10px] font-black cursor-pointer">檢查中...</span>
              </div>
              <p id="gdriveLastSyncSummary" class="text-[11px] font-bold text-zinc-600"></p>
              <div class="flex items-center justify-end gap-1.5 pt-0.5">
                <button type="button" onclick="switchGoogleDriveAccount()" class="px-2.5 py-1 rounded-xl bg-white border border-cheki-dark text-[10.5px] font-black text-zinc-800 hover:bg-amber-50 active:scale-95">👤 切換 Google 授權帳號</button>
              </div>

              <!-- 同步進度條 -->
              <div id="gdriveProgressWrap" class="hidden pt-1 space-y-1">
                <p id="gdriveProgressText" class="text-[11px] font-black text-blue-700">準備中...</p>
                <div class="w-full h-2.5 rounded-full bg-zinc-200 border border-cheki-dark overflow-hidden">
                  <div id="gdriveProgressBar" class="h-full bg-gradient-to-r from-blue-500 to-pink-500 transition-all duration-200" style="width: 0%"></div>
                </div>
              </div>
            </div>

            <!-- 兩大核心按鈕 -->
            <div class="space-y-2">
              <button type="button" onclick="startGoogleDriveIncrementalBackup()" class="w-full py-3 px-3 rounded-2xl bg-gradient-to-r from-blue-500 to-sky-500 text-white neo-btn font-black text-xs flex items-center justify-center gap-1.5 active:scale-95">
                ⬆️ 增量備份至 Google Drive（只傳新相與改動）
              </button>

              <button type="button" onclick="startGoogleDriveIncrementalRestore()" class="w-full py-3 px-3 rounded-2xl bg-emerald-300 text-zinc-900 neo-btn font-black text-xs flex items-center justify-center gap-1.5 active:scale-95">
                ⬇️ 從 Google Drive 增量還原 / 跨機同步
              </button>
            </div>

            <!-- 進階同步選項 -->
            <div class="rounded-2xl border-2 border-zinc-200 bg-white p-2.5 space-y-1.5 text-[11px] font-bold text-zinc-700">
              <label class="flex items-center gap-2 cursor-pointer">
                <input id="gdriveCleanOrphansCb" type="checkbox" checked class="w-4 h-4 accent-blue-500 rounded">
                <span>備份時同步將本機已刪除嘅舊相移至 Drive 垃圾桶</span>
              </label>
              <label class="flex items-center gap-2 cursor-pointer">
                <input id="gdriveMirrorRestoreCb" type="checkbox" class="w-4 h-4 accent-pink-500 rounded">
                <span>還原時使用「完整鏡像覆蓋」（移除雲端沒有嘅本機相片）</span>
              </label>
            </div>

            <!-- 摺疊式 OAuth Client ID 設定框 -->
            <div class="rounded-2xl border-2 border-cheki-dark bg-amber-50/70 p-3 space-y-2">
              <div onclick="document.getElementById('gdriveClientConfigBox').classList.toggle('hidden')" class="flex items-center justify-between cursor-pointer">
                <span class="text-xs font-black text-zinc-800">🔑 Google API Client ID 設定（首次必填）</span>
                <span class="text-[10px] font-black text-blue-700 underline">展開 / 收起</span>
              </div>

              <div id="gdriveClientConfigBox" class="hidden space-y-2 pt-1 border-t border-amber-200">
                <div class="flex items-center justify-between gap-1 bg-white px-2.5 py-1.5 rounded-xl border border-zinc-300">
                  <span class="text-[10px] font-bold text-zinc-600 truncate">目前網址來源：<strong id="gdriveOriginDisplay" class="text-zinc-900"></strong></span>
                  <button type="button" onclick="copyCurrentVercelOrigin()" class="px-2 py-0.5 rounded-lg bg-blue-100 border border-cheki-dark text-[10px] font-black text-blue-900 shrink-0">複製網址</button>
                </div>
                <input id="gdriveClientIdInput" type="text" placeholder="貼上 xxxx.apps.googleusercontent.com" class="w-full px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark text-xs font-bold bg-white">
                <input id="gdriveLoginHintInput" type="email" placeholder="指定授權 Gmail（選填，留空則彈出帳號選擇器）" class="w-full px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark text-xs font-bold bg-white">
                <div class="flex gap-1.5">
                  <button type="button" onclick="saveGoogleClientIdFromUI()" class="flex-1 py-2 rounded-xl bg-cheki-accent text-white neo-btn text-xs font-black">💾 儲存設定</button>
                  <button type="button" onclick="switchGoogleDriveAccount()" class="px-2.5 py-2 rounded-xl bg-white neo-btn text-xs font-black">👤 選帳號授權</button>
                  <button type="button" onclick="clearSavedGoogleClientId()" class="px-2.5 py-2 rounded-xl bg-rose-50 border-2 border-cheki-dark text-rose-700 text-xs font-black active:scale-95">🗑️ 清除重設</button>
                </div>
                <p class="text-[10px] font-bold text-amber-900 leading-snug">💡 若出現 401 invalid_client，請確認於 Google Cloud 建立的是「網頁應用程式 (Web application)」類型 Client ID，而非 Android 類型。</p>
              </div>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(div);
    }

    window.openCloudSyncModal = function() {
      ensureCloudSyncModalExists();
      closeBackupModal();
      const originEl = document.getElementById('gdriveOriginDisplay');
      if (originEl) originEl.textContent = window.location.origin;

      const savedCid = getSavedGoogleClientId();
      const cidInp = document.getElementById('gdriveClientIdInput');
      if (cidInp) cidInp.value = savedCid;

      const hintInp = document.getElementById('gdriveLoginHintInput');
      if (hintInp) hintInp.value = getSavedGoogleLoginHint();

      const cfgBox = document.getElementById('gdriveClientConfigBox');
      if (cfgBox) cfgBox.classList.toggle('hidden', Boolean(savedCid));

      updateCloudModalAuthBadge();
      updateCloudSyncStatusSummary();
      document.getElementById('cloudSyncModal').classList.remove('hidden');
      loadGoogleGisSdk().catch(() => {});
    };

    window.closeCloudSyncModal = function() {
      document.getElementById('cloudSyncModal')?.classList.add('hidden');
    };

    // 將「☁️ Google Drive 雲端增量備份」入口按鈕自動掛載於「📦 備份視窗」最上方
    function injectCloudEntryIntoBackupModal() {
      const backupModal = document.getElementById('backupModal');
      if (!backupModal) return;
      const exportBtn = backupModal.querySelector('button[onclick="exportAllData()"]');
      if (exportBtn && exportBtn.parentElement && !document.getElementById('openGdriveSyncEntryBtn')) {
        const cloudBtn = document.createElement('button');
        cloudBtn.type = 'button';
        cloudBtn.id = 'openGdriveSyncEntryBtn';
        cloudBtn.onclick = window.openCloudSyncModal;
        cloudBtn.className = 'w-full py-3 rounded-2xl bg-gradient-to-r from-sky-400 via-blue-500 to-indigo-500 text-white neo-btn font-black text-xs flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition';
        cloudBtn.innerHTML = '☁️ Google Drive 雲端增量備份（只傳新相・跨機同步）';
        exportBtn.parentElement.insertBefore(cloudBtn, exportBtn);
      }
    }

    function initGoogleDriveCloudSyncPlugin() {
      ensureCloudSyncModalExists();
      injectCloudEntryIntoBackupModal();

      ['openBackupModal', 'switchBackupModalTab'].forEach(fnName => {
        const orig = window[fnName];
        if (typeof orig === 'function' && !orig._wrappedCloudSyncEntry) {
          window[fnName] = function() {
            const res = orig.apply(this, arguments);
            injectCloudEntryIntoBackupModal();
            return res;
          };
          window[fnName]._wrappedCloudSyncEntry = true;
        }
      });
    }

    window.ChekiBootstrap.register('googleDriveCloudSync', 680, initGoogleDriveCloudSyncPlugin);
// =========================================================================
    // 💰 應援開支統計帳本模組 (Oshikatsu Expense & Cheki Cost Ledger)
    // =========================================================================
    let oshiBudgetState = {
      displayCurrency: (typeof window.ChekiI18n?.getDefaultCurrency === 'function' ? window.ChekiI18n.getDefaultCurrency() : 'HKD'), // 'HKD' | 'JPY'
      jpyPer100ToHkd: 5.10,          // 每 100 日圓兌港幣匯率 (例: 5.10)
      privacyMasked: false,          // 一鍵隱藏金額開關
      autoEstimateUnpriced: true,    // 未填金額相片自動套用預設單價規則
      monthlyBudgetHkd: 3000,        // 每月預算參考線 (0 為不顯示)
      defaultSignedPrice: 2000,
      defaultSignedCurrency: 'JPY',
      defaultUnsignedPrice: 1500,
      defaultUnsignedCurrency: 'JPY',
      memberRules: {},               // { [memberName]: { signed, unsigned, currency } }
      cardPrices: {},                // { [cardId]: { amount, currency } }
      extraExpenses: []              // [{ id, date, category, title, member, amount, currency }]
    };

    let currentLedgerTab = 'overview'; // 'overview' | 'expenses' | 'settings'
    let currentLedgerScope = 'ALL';    // 'ALL' | 'THIS_YEAR' | 'THIS_MONTH'
    let currentLedgerGroupMode = 'event'; // 'event' (按參戰場次) | 'month' (按月份)

    const EXPENSE_CATEGORIES = [
      { id: 'ticket', label: '🎫 門票/入場' },
      { id: 'cd',     label: '💿 CD/通販運費' },
      { id: 'goods',  label: '🛍️ 周邊/生寫' },
      { id: 'travel', label: '✈️ 遠征交通住宿' },
      { id: 'other',  label: '💎 直播/其他' }
    ];

    function escLedgerHtml(str) {
      return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function getJpyToHkdRate() {
      const r = Number(oshiBudgetState.jpyPer100ToHkd);
      return (r > 0 ? r : 5.10) / 100;
    }

    function convertToHkd(amount, currency) {
      const val = Number(amount) || 0;
      return currency === 'HKD' ? val : val * getJpyToHkdRate();
    }

    function formatPrimaryMoney(amountHkd, ignoreMask = false) {
      if (oshiBudgetState.privacyMasked && !ignoreMask) {
        return oshiBudgetState.displayCurrency === 'HKD' ? 'HK$ ••••' : '¥ •••••';
      }
      if (oshiBudgetState.displayCurrency === 'HKD') {
        return `HK$ ${Math.round(amountHkd).toLocaleString('en-US')}`;
      }
      const jpy = Math.round(amountHkd / getJpyToHkdRate());
      return `¥ ${jpy.toLocaleString('en-US')}`;
    }

    function formatSecondaryMoney(amountHkd) {
      if (oshiBudgetState.privacyMasked) return '≈ ••••';
      if (oshiBudgetState.displayCurrency === 'HKD') {
        const jpy = Math.round(amountHkd / getJpyToHkdRate());
        return `≈ ¥${jpy.toLocaleString('en-US')}`;
      }
      return `≈ HK$${Math.round(amountHkd).toLocaleString('en-US')}`;
    }

    // 計算單張 Cheki 實際或估算成本
    function getCardCostDetail(card) {
      if (!card) return { amount: 0, currency: 'JPY', hkd: 0, isEstimated: false };
      const cid = String(card.id);
      const savedEntry = oshiBudgetState.cardPrices && oshiBudgetState.cardPrices[cid];

      let explicitAmt = null;
      let explicitCur = 'JPY';

      if (typeof card.priceAmount === 'number' && !Number.isNaN(card.priceAmount)) {
        explicitAmt = card.priceAmount;
        explicitCur = card.priceCurrency || 'JPY';
      } else if (savedEntry && typeof savedEntry.amount === 'number' && !Number.isNaN(savedEntry.amount)) {
        explicitAmt = savedEntry.amount;
        explicitCur = savedEntry.currency || 'JPY';
      }

      if (explicitAmt !== null) {
        return {
          amount: explicitAmt,
          currency: explicitCur,
          hkd: convertToHkd(explicitAmt, explicitCur),
          isEstimated: false
        };
      }

      if (!oshiBudgetState.autoEstimateUnpriced) {
        return { amount: 0, currency: 'JPY', hkd: 0, isEstimated: false };
      }

      const tags = Array.isArray(card.chekiTags) ? card.chekiTags : [];
      const isSigned = tags.includes('signed');
      const memberName = (card.member || '').trim();
      const mRule = oshiBudgetState.memberRules && oshiBudgetState.memberRules[memberName];

      if (mRule) {
        const amt = Number(isSigned ? mRule.signed : mRule.unsigned) || 0;
        const cur = mRule.currency || 'JPY';
        return { amount: amt, currency: cur, hkd: convertToHkd(amt, cur), isEstimated: true };
      }

      const amt = Number(isSigned ? oshiBudgetState.defaultSignedPrice : oshiBudgetState.defaultUnsignedPrice) || 0;
      const cur = isSigned ? (oshiBudgetState.defaultSignedCurrency || 'JPY') : (oshiBudgetState.defaultUnsignedCurrency || 'JPY');
      return { amount: amt, currency: cur, hkd: convertToHkd(amt, cur), isEstimated: true };
    }

    const DEFAULT_OSHI_BUDGET_STATE = {
      displayCurrency: 'HKD',
      jpyPer100ToHkd: 5.10,
      privacyMasked: false,
      autoEstimateUnpriced: true,
      monthlyBudgetHkd: 3000,
      defaultSignedPrice: 2000,
      defaultSignedCurrency: 'JPY',
      defaultUnsignedPrice: 1500,
      defaultUnsignedCurrency: 'JPY',
      memberRules: {},
      cardPrices: {},
      extraExpenses: []
    };

    // 載入與儲存帳本狀態（自動同步至 IndexedDB 與雲端備份設定）
    function loadOshiBudgetState() {
      try {
        const raw = JSON.parse(localStorage.getItem('cheki_oshi_budget_v1') || 'null');
        if (raw && typeof raw === 'object') {
          oshiBudgetState = { ...DEFAULT_OSHI_BUDGET_STATE, ...oshiBudgetState, ...raw };
        }
      } catch (_) {}

      if (!db) {
        if (typeof userOshiProfile !== 'undefined' && userOshiProfile && userOshiProfile.oshiLedger && typeof userOshiProfile.oshiLedger === 'object') {
          oshiBudgetState = { ...DEFAULT_OSHI_BUDGET_STATE, ...oshiBudgetState, ...userOshiProfile.oshiLedger };
        }
        syncCardPricesWithMemory();
        return Promise.resolve(oshiBudgetState);
      }

      return new Promise((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          syncCardPricesWithMemory();
          try { localStorage.setItem('cheki_oshi_budget_v1', JSON.stringify(oshiBudgetState)); } catch (_) {}
          if (currentTab === 'stats' && typeof renderStatsBudgetSummaryCard === 'function') {
            renderStatsBudgetSummaryCard();
          }
          resolve(oshiBudgetState);
        };
        try {
          const tx = db.transaction('meta', 'readonly');
          const req = tx.objectStore('meta').get('oshiBudgetData');
          tx.oncomplete = () => {
            if (req.result && req.result.value && typeof req.result.value === 'object') {
              oshiBudgetState = { ...DEFAULT_OSHI_BUDGET_STATE, ...oshiBudgetState, ...req.result.value };
              finish();
            } else if (typeof userOshiProfile !== 'undefined' && userOshiProfile && userOshiProfile.oshiLedger && typeof userOshiProfile.oshiLedger === 'object') {
              oshiBudgetState = { ...DEFAULT_OSHI_BUDGET_STATE, ...oshiBudgetState, ...userOshiProfile.oshiLedger };
              saveOshiBudgetState().then(finish);
            } else {
              finish();
            }
          };
          tx.onerror = finish;
          tx.onabort = finish;
        } catch (_) {
          finish();
        }
      });
    }

    function syncCardPricesWithMemory() {
      if (!oshiBudgetState.cardPrices) oshiBudgetState.cardPrices = {};
      if (!Array.isArray(cards)) return;
      cards.forEach(c => {
        if (!c || !c.id) return;
        const cid = String(c.id);
        if (typeof c.priceAmount === 'number' && !Number.isNaN(c.priceAmount)) {
          oshiBudgetState.cardPrices[cid] = { amount: c.priceAmount, currency: c.priceCurrency || 'JPY' };
        } else if (oshiBudgetState.cardPrices[cid] && typeof oshiBudgetState.cardPrices[cid].amount === 'number') {
          c.priceAmount = oshiBudgetState.cardPrices[cid].amount;
          c.priceCurrency = oshiBudgetState.cardPrices[cid].currency || 'JPY';
        }
      });
    }

    function saveOshiBudgetState() {
      try { localStorage.setItem('cheki_oshi_budget_v1', JSON.stringify(oshiBudgetState)); } catch (_) {}
      if (typeof userOshiProfile !== 'undefined' && userOshiProfile) {
        userOshiProfile.oshiLedger = oshiBudgetState;
        if (typeof saveUserOshiProfileToDB === 'function') saveUserOshiProfileToDB();
      }
      if (!db && typeof window.runMainDbTx !== 'function') return Promise.resolve(false);
      return window.runMainDbTx('meta', 'readwrite', (tx) => {
        tx.objectStore('meta').put({ key: 'oshiBudgetData', value: oshiBudgetState });
      }, { actionLabel: '儲存應援開支帳本' });
    }

    window.restoreOshiBudgetFromPayload = async function(incoming, replaceAll = false) {
      if (!incoming || typeof incoming !== 'object') return;
      if (replaceAll) {
        oshiBudgetState = {
          ...DEFAULT_OSHI_BUDGET_STATE,
          ...incoming,
          memberRules: (incoming.memberRules && typeof incoming.memberRules === 'object') ? { ...incoming.memberRules } : {},
          cardPrices: (incoming.cardPrices && typeof incoming.cardPrices === 'object') ? { ...incoming.cardPrices } : {},
          extraExpenses: Array.isArray(incoming.extraExpenses) ? incoming.extraExpenses.map(e => ({ ...e })) : []
        };
      } else {
        const existingExpenses = Array.isArray(oshiBudgetState.extraExpenses) ? oshiBudgetState.extraExpenses : [];
        const incomingExpenses = Array.isArray(incoming.extraExpenses) ? incoming.extraExpenses : [];
        const mergedExpenses = [];
        const seenKeys = new Set();
        const getExpKey = (e) => (e && e.id)
          ? `id:${e.id}`
          : `sig:${e?.date || ''}|${e?.category || ''}|${e?.title || ''}|${e?.amount || 0}|${e?.currency || 'JPY'}`;

        [...incomingExpenses, ...existingExpenses].forEach(ex => {
          if (!ex || typeof ex !== 'object') return;
          const k = getExpKey(ex);
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            mergedExpenses.push({ ...ex });
          }
        });

        oshiBudgetState = {
          ...DEFAULT_OSHI_BUDGET_STATE,
          ...oshiBudgetState,
          ...incoming,
          memberRules: {
            ...(oshiBudgetState.memberRules || {}),
            ...((incoming.memberRules && typeof incoming.memberRules === 'object') ? incoming.memberRules : {})
          },
          cardPrices: {
            ...(oshiBudgetState.cardPrices || {}),
            ...((incoming.cardPrices && typeof incoming.cardPrices === 'object') ? incoming.cardPrices : {})
          },
          extraExpenses: mergedExpenses
        };
      }

      syncCardPricesWithMemory();
      await saveOshiBudgetState();
      if (typeof renderStatsBudgetSummaryCard === 'function' && currentTab === 'stats') {
        renderStatsBudgetSummaryCard();
      }
    };

    window.toggleOshiBudgetPrivacy = function() {
      oshiBudgetState.privacyMasked = !oshiBudgetState.privacyMasked;
      saveOshiBudgetState();
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(8);
      renderStatsBudgetSummaryCard();
      if (!document.getElementById('oshiLedgerModal')?.classList.contains('hidden')) {
        renderOshiLedgerModalBody();
      }
    };

    window.toggleOshiDisplayCurrency = function() {
      oshiBudgetState.displayCurrency = oshiBudgetState.displayCurrency === 'HKD' ? 'JPY' : 'HKD';
      saveOshiBudgetState();
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(8);
      renderStatsBudgetSummaryCard();
      if (!document.getElementById('oshiLedgerModal')?.classList.contains('hidden')) {
        renderOshiLedgerModalBody();
      }
    };

    // -------------------------------------------------------------------------
    // 🏷️ 新增 / 編輯拍立得視窗：注入「💰 特典券單價（選填）」快捷輸入列
    // -------------------------------------------------------------------------
    function injectCardPriceInputInEditModal() {
      const noteInput = document.getElementById('cardNoteInput');
      const container = noteInput?.parentElement;
      if (!container || document.getElementById('chekiPriceEditBox')) return;

      const box = document.createElement('div');
      box.id = 'chekiPriceEditBox';
      box.className = 'rounded-2xl border-2 border-cheki-dark bg-amber-50/60 p-2.5 mb-2.5 space-y-1.5';
      box.innerHTML = `
        <div class="flex items-center justify-between gap-1">
          <label class="text-[11px] font-black text-zinc-800">💰 特典券金額（留空自動估算・填 0 為免費/抽選）</label>
          <button type="button" onclick="clearCardPriceInput()" class="px-2 py-0.5 rounded-lg bg-white border border-zinc-300 text-[10px] font-black text-zinc-600">↺ 跟預設</button>
        </div>
        <div class="flex items-center gap-1.5">
          <select id="cardPriceCurrencySelect" class="px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark bg-white text-xs font-black text-zinc-900 shrink-0">
            <option value="JPY">¥ 日圓 (JPY)</option>
            <option value="HKD">HK$ 港幣</option>
          </select>
          <input id="cardPriceAmountInput" type="number" min="0" step="1" placeholder="留空按預設單價估算" class="flex-1 min-w-0 px-3 py-1.5 rounded-xl border-2 border-cheki-dark bg-white text-xs font-black text-zinc-900">
        </div>
        <div class="flex items-center gap-1 overflow-x-auto no-scrollbar pt-0.5">
          <button type="button" onclick="setQuickCardPrice(0, 'JPY')" class="px-2 py-0.5 rounded-full bg-emerald-100 border border-cheki-dark text-[10px] font-black text-emerald-900 shrink-0">🎁 免費 0</button>
          <button type="button" onclick="setQuickCardPrice(1000, 'JPY')" class="px-2 py-0.5 rounded-full bg-white border border-cheki-dark text-[10px] font-black text-zinc-800 shrink-0">¥1,000</button>
          <button type="button" onclick="setQuickCardPrice(1500, 'JPY')" class="px-2 py-0.5 rounded-full bg-white border border-cheki-dark text-[10px] font-black text-zinc-800 shrink-0">¥1,500</button>
          <button type="button" onclick="setQuickCardPrice(2000, 'JPY')" class="px-2 py-0.5 rounded-full bg-sky-100 border border-cheki-dark text-[10px] font-black text-blue-900 shrink-0">¥2,000</button>
          <button type="button" onclick="setQuickCardPrice(2500, 'JPY')" class="px-2 py-0.5 rounded-full bg-white border border-cheki-dark text-[10px] font-black text-zinc-800 shrink-0">¥2,500</button>
          <button type="button" onclick="setQuickCardPrice(3000, 'JPY')" class="px-2 py-0.5 rounded-full bg-pink-100 border border-cheki-dark text-[10px] font-black text-pink-900 shrink-0">¥3,000</button>
          <button type="button" onclick="setQuickCardPrice(100, 'HKD')" class="px-2 py-0.5 rounded-full bg-amber-100 border border-cheki-dark text-[10px] font-black text-amber-900 shrink-0">HK$100</button>
        </div>
      `;
      container.parentElement.insertBefore(box, container);
    }

    window.setQuickCardPrice = function(amount, currency) {
      const amtEl = document.getElementById('cardPriceAmountInput');
      const curEl = document.getElementById('cardPriceCurrencySelect');
      if (curEl) curEl.value = currency;
      if (amtEl) amtEl.value = String(amount);
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(8);
    };

    window.clearCardPriceInput = function() {
      const amtEl = document.getElementById('cardPriceAmountInput');
      if (amtEl) amtEl.value = '';
    };

    function populateCardPriceInputForEdit(cardId) {
      injectCardPriceInputInEditModal();
      const amtEl = document.getElementById('cardPriceAmountInput');
      const curEl = document.getElementById('cardPriceCurrencySelect');
      if (!amtEl || !curEl) return;

      if (!cardId) {
        amtEl.value = '';
        curEl.value = oshiBudgetState.defaultSignedCurrency || 'JPY';
        return;
      }

      const card = cards.find(c => String(c.id) === String(cardId));
      const saved = oshiBudgetState.cardPrices[String(cardId)];
      if (card && typeof card.priceAmount === 'number' && !Number.isNaN(card.priceAmount)) {
        amtEl.value = String(card.priceAmount);
        curEl.value = card.priceCurrency || 'JPY';
      } else if (saved && typeof saved.amount === 'number' && !Number.isNaN(saved.amount)) {
        amtEl.value = String(saved.amount);
        curEl.value = saved.currency || 'JPY';
      } else {
        amtEl.value = '';
        curEl.value = 'JPY';
      }
    }

    // -------------------------------------------------------------------------
    // 📊 統計頁 (#tab-stats) 內嵌「💰 應援開支摘要卡」（支援年份/月份篩選連動）
    // -------------------------------------------------------------------------
    function filterExtraExpensesByTimeCode(filterCode) {
      const list = Array.isArray(oshiBudgetState.extraExpenses) ? oshiBudgetState.extraExpenses : [];
      if (!filterCode || filterCode === 'ALL') return list;
      if (filterCode.startsWith('YEAR:')) {
        const yr = filterCode.slice(5);
        return list.filter(e => (e.date || '').startsWith(yr + '-'));
      }
      if (filterCode.startsWith('MONTH:')) {
        const ym = filterCode.slice(6);
        return list.filter(e => (e.date || '').startsWith(ym));
      }
      return list;
    }

    function computeLedgerMetrics(scopedCards, scopedExtras) {
      let chekiHkd = 0;
      let estimatedCount = 0;
      const memberSpendMap = {};
      const eventGroupMap = {};
      const monthGroupMap = {};

      scopedCards.forEach(c => {
        const cost = getCardCostDetail(c);
        chekiHkd += cost.hkd;
        if (cost.isEstimated) estimatedCount++;

        const mName = (c.member || '未命名').trim();
        if (!memberSpendMap[mName]) memberSpendMap[mName] = { member: mName, chekiCount: 0, chekiHkd: 0, extraHkd: 0, totalHkd: 0 };
        memberSpendMap[mName].chekiCount++;
        memberSpendMap[mName].chekiHkd += cost.hkd;
        memberSpendMap[mName].totalHkd += cost.hkd;

        const dStr = c.date || '未知日期';
        const locStr = (c.locationName || '').trim();
        const evKey = `${dStr}__${locStr}`;
        if (!eventGroupMap[evKey]) {
          eventGroupMap[evKey] = { date: dStr, location: locStr, chekiCount: 0, extraCount: 0, totalHkd: 0 };
        }
        eventGroupMap[evKey].chekiCount++;
        eventGroupMap[evKey].totalHkd += cost.hkd;

        const ym = dStr.slice(0, 7) || '未知月份';
        if (!monthGroupMap[ym]) monthGroupMap[ym] = { ym, chekiCount: 0, extraCount: 0, totalHkd: 0 };
        monthGroupMap[ym].chekiCount++;
        monthGroupMap[ym].totalHkd += cost.hkd;
      });

      let extraHkd = 0;
      scopedExtras.forEach(ex => {
        const hkd = convertToHkd(ex.amount, ex.currency || 'JPY');
        extraHkd += hkd;

        const mName = (ex.member || '').trim();
        if (mName) {
          if (!memberSpendMap[mName]) memberSpendMap[mName] = { member: mName, chekiCount: 0, chekiHkd: 0, extraHkd: 0, totalHkd: 0 };
          memberSpendMap[mName].extraHkd += hkd;
          memberSpendMap[mName].totalHkd += hkd;
        }

        const dStr = ex.date || '未知日期';
        const evKey = `${dStr}__`;
        // 若當日已有拍立得場次，優先歸入同日首個場次方便計算單日參戰總消費
        const matchingDayKey = Object.keys(eventGroupMap).find(k => k.startsWith(dStr + '__')) || evKey;
        if (!eventGroupMap[matchingDayKey]) {
          eventGroupMap[matchingDayKey] = { date: dStr, location: ex.title || '其他應援消費', chekiCount: 0, extraCount: 0, totalHkd: 0 };
        }
        eventGroupMap[matchingDayKey].extraCount++;
        eventGroupMap[matchingDayKey].totalHkd += hkd;

        const ym = dStr.slice(0, 7) || '未知月份';
        if (!monthGroupMap[ym]) monthGroupMap[ym] = { ym, chekiCount: 0, extraCount: 0, totalHkd: 0 };
        monthGroupMap[ym].extraCount++;
        monthGroupMap[ym].totalHkd += hkd;
      });

      const totalHkd = chekiHkd + extraHkd;
      const avgCardHkd = scopedCards.length > 0 ? (chekiHkd / scopedCards.length) : 0;
      const memberList = Object.values(memberSpendMap).sort((a, b) => b.totalHkd - a.totalHkd);
      const eventList = Object.values(eventGroupMap).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      const monthList = Object.values(monthGroupMap).sort((a, b) => (b.ym || '').localeCompare(a.ym || ''));

      return { totalHkd, chekiHkd, extraHkd, avgCardHkd, estimatedCount, memberList, eventList, monthList };
    }

    function renderStatsBudgetSummaryCard() {
      const statsSec = document.getElementById('tab-stats');
      if (!statsSec) return;

      let cardEl = document.getElementById('statsBudgetOverviewCard');
      if (!cardEl) {
        cardEl = document.createElement('div');
        cardEl.id = 'statsBudgetOverviewCard';
        cardEl.className = 'neo-box bg-gradient-to-br from-amber-50 via-white to-sky-50 rounded-2xl p-3.5 space-y-2.5';
        const topFilterBar = document.getElementById('statsTopTimeFilterBar');
        if (topFilterBar && topFilterBar.nextSibling) {
          statsSec.insertBefore(cardEl, topFilterBar.nextSibling);
        } else {
          statsSec.prepend(cardEl);
        }
      }

      const activeFilter = typeof statsTimeFilter !== 'undefined' ? statsTimeFilter : 'ALL';
      const scopedCards = typeof getStatsTimeFilteredCards === 'function' ? getStatsTimeFilteredCards() : cards;
      const scopedExtras = filterExtraExpensesByTimeCode(activeFilter);
      const m = computeLedgerMetrics(scopedCards, scopedExtras);

      const curMonth = getLocalDateISO().slice(0, 7);
      const thisMonthCards = cards.filter(c => (c.date || '').startsWith(curMonth));
      const thisMonthExtras = filterExtraExpensesByTimeCode('MONTH:' + curMonth);
      const thisMonthTotalHkd = computeLedgerMetrics(thisMonthCards, thisMonthExtras).totalHkd;
      const budgetLimit = Number(oshiBudgetState.monthlyBudgetHkd) || 0;
      const budgetPct = budgetLimit > 0 ? Math.min(100, Math.round((thisMonthTotalHkd / budgetLimit) * 100)) : 0;

      cardEl.innerHTML = `
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-1.5">
            <span class="text-lg">💰</span>
            <div>
              <h3 class="font-black text-sm text-zinc-900 leading-tight">應援開支統計帳本</h3>
              <p class="text-[10px] font-bold text-zinc-500">匯率：每 ¥100 = HK$${Number(oshiBudgetState.jpyPer100ToHkd || 5.1).toFixed(2)}</p>
            </div>
          </div>
          <div class="flex items-center gap-1">
            <button type="button" onclick="toggleOshiDisplayCurrency()" class="px-2 py-1 rounded-xl bg-white border-2 border-cheki-dark text-[10px] font-black text-zinc-800 active:scale-95">
              💱 ${oshiBudgetState.displayCurrency === 'HKD' ? 'HK$ 港幣' : '¥ 日圓'}
            </button>
            <button type="button" onclick="toggleOshiBudgetPrivacy()" class="px-2 py-1 rounded-xl bg-white border-2 border-cheki-dark text-[10px] font-black text-zinc-800 active:scale-95" title="一鍵隱藏/顯示金額">
              ${oshiBudgetState.privacyMasked ? '🙈 已隱藏' : '👁️ 顯示中'}
            </button>
            <button type="button" onclick="openOshiLedgerModal('overview')" class="px-2.5 py-1 rounded-xl bg-cheki-accent text-white neo-btn text-[11px] font-black active:scale-95">
              📖 打開帳本
            </button>
          </div>
        </div>

        <div class="grid grid-cols-3 gap-2 pt-0.5">
          <div class="rounded-xl border-2 border-cheki-dark bg-white p-2">
            <span class="text-[10px] font-bold text-zinc-400 block">時段總應援開支</span>
            <p class="font-black text-sm text-cheki-accent truncate mt-0.5">${formatPrimaryMoney(m.totalHkd)}</p>
            <span class="text-[9px] font-bold text-zinc-500 block truncate">${formatSecondaryMoney(m.totalHkd)}</span>
          </div>
          <div class="rounded-xl border-2 border-cheki-dark bg-white p-2">
            <span class="text-[10px] font-bold text-zinc-400 block">📸 Cheki 特典券</span>
            <p class="font-black text-sm text-blue-600 truncate mt-0.5">${formatPrimaryMoney(m.chekiHkd)}</p>
            <span class="text-[9px] font-bold text-zinc-500 block truncate">均價 ${formatPrimaryMoney(m.avgCardHkd)}/張</span>
          </div>
          <div class="rounded-xl border-2 border-cheki-dark bg-white p-2">
            <span class="text-[10px] font-bold text-zinc-400 block">🎫 門票/周邊/遠征</span>
            <p class="font-black text-sm text-amber-600 truncate mt-0.5">${formatPrimaryMoney(m.extraHkd)}</p>
            <span class="text-[9px] font-bold text-zinc-500 block truncate">共 ${scopedExtras.length} 筆記帳</span>
          </div>
        </div>

        ${budgetLimit > 0 ? `
          <div class="space-y-1 pt-0.5">
            <div class="flex justify-between text-[10px] font-black text-zinc-600">
              <span>📅 本月 (${curMonth}) 預算進度</span>
              <span class="${budgetPct >= 100 ? 'text-rose-600' : 'text-emerald-700'}">${formatPrimaryMoney(thisMonthTotalHkd)} / ${formatPrimaryMoney(budgetLimit)} (${budgetPct}%)</span>
            </div>
            <div class="w-full h-2 rounded-full bg-white border border-cheki-dark overflow-hidden">
              <div class="h-full transition-all ${budgetPct >= 100 ? 'bg-rose-500' : budgetPct >= 80 ? 'bg-amber-400' : 'bg-emerald-400'}" style="width:${budgetPct}%"></div>
            </div>
          </div>
        ` : ''}
      `;
    }

    // -------------------------------------------------------------------------
    // 📖 完整應援開支帳本彈窗 (#oshiLedgerModal)
    // -------------------------------------------------------------------------
    function ensureOshiLedgerModalExists() {
      if (document.getElementById('oshiLedgerModal')) return;
      const div = document.createElement('div');
      div.innerHTML = `
        <div id="oshiLedgerModal" class="hidden fixed inset-0 z-[119] bg-black/80 flex items-center justify-center p-3 overflow-y-auto">
          <div id="oshiLedgerModalInner" class="bg-[#FFF9FB] w-full max-w-md rounded-3xl neo-box p-4 space-y-3 max-h-[92vh] overflow-y-auto text-zinc-900"></div>
        </div>
      `;
      document.body.appendChild(div);
    }

    window.openOshiLedgerModal = function(tab) {
      ensureOshiLedgerModalExists();
      if (tab) currentLedgerTab = tab;
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(10);
      renderOshiLedgerModalBody();
      document.getElementById('oshiLedgerModal').classList.remove('hidden');
    };

    window.closeOshiLedgerModal = function() {
      document.getElementById('oshiLedgerModal')?.classList.add('hidden');
    };

    window.switchOshiLedgerTab = function(tab) {
      currentLedgerTab = tab;
      renderOshiLedgerModalBody();
    };

    window.setOshiLedgerScope = function(scope) {
      currentLedgerScope = scope;
      renderOshiLedgerModalBody();
    };

    window.setOshiLedgerGroupMode = function(mode) {
      currentLedgerGroupMode = mode;
      renderOshiLedgerModalBody();
    };

    function getModalScopedData() {
      const todayLocal = getLocalDateISO();
      const curYear = todayLocal.slice(0, 4);
      const curMonth = todayLocal.slice(0, 7);

      if (currentLedgerScope === 'THIS_YEAR') {
        return {
          label: `${curYear} 年度`,
          scopedCards: cards.filter(c => (c.date || '').startsWith(curYear + '-')),
          scopedExtras: filterExtraExpensesByTimeCode('YEAR:' + curYear)
        };
      }
      if (currentLedgerScope === 'THIS_MONTH') {
        return {
          label: `本月 (${curMonth})`,
          scopedCards: cards.filter(c => (c.date || '').startsWith(curMonth)),
          scopedExtras: filterExtraExpensesByTimeCode('MONTH:' + curMonth)
        };
      }
      return {
        label: '全部時間',
        scopedCards: cards,
        scopedExtras: Array.isArray(oshiBudgetState.extraExpenses) ? oshiBudgetState.extraExpenses : []
      };
    }

    window.addExtraOshiExpense = function() {
      const cat = document.getElementById('exCatSelect')?.value || 'ticket';
      const date = document.getElementById('exDateInput')?.value || getLocalDateISO();
      const member = (document.getElementById('exMemberInput')?.value || '').trim();
      const title = (document.getElementById('exTitleInput')?.value || '').trim();
      const cur = document.getElementById('exCurrencySelect')?.value || 'JPY';
      const amt = Number(document.getElementById('exAmountInput')?.value);

      if (!amt || amt <= 0) {
        alert('請輸入大於 0 的消費金額！');
        return;
      }

      const catObj = EXPENSE_CATEGORIES.find(c => c.id === cat) || EXPENSE_CATEGORIES[0];
      if (!Array.isArray(oshiBudgetState.extraExpenses)) oshiBudgetState.extraExpenses = [];
      oshiBudgetState.extraExpenses.unshift({
        id: 'ex_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        date,
        category: cat,
        title: title || catObj.label.slice(2).trim(),
        member,
        amount: amt,
        currency: cur
      });

      saveOshiBudgetState();
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(12);
      if (typeof window.showChekiToast === 'function') window.showChekiToast('🧾 已新增一筆應援開支紀錄！');
      renderOshiLedgerModalBody();
      renderStatsBudgetSummaryCard();
    };

    window.deleteExtraOshiExpense = function(exId) {
      if (!confirm('確定要刪除呢筆額外開支紀錄嗎？')) return;
      oshiBudgetState.extraExpenses = (oshiBudgetState.extraExpenses || []).filter(e => e.id !== exId);
      saveOshiBudgetState();
      renderOshiLedgerModalBody();
      renderStatsBudgetSummaryCard();
    };

    window.saveOshiLedgerSettings = function() {
      const rateVal = Number(document.getElementById('setJpyRateInput')?.value);
      const budgetVal = Number(document.getElementById('setMonthlyBudgetInput')?.value);
      const dispCur = document.getElementById('setDisplayCurrencySelect')?.value || 'HKD';
      const autoEst = Boolean(document.getElementById('setAutoEstCb')?.checked);
      const defSignAmt = Number(document.getElementById('setDefSignedAmt')?.value);
      const defSignCur = document.getElementById('setDefSignedCur')?.value || 'JPY';
      const defUnsignAmt = Number(document.getElementById('setDefUnsignedAmt')?.value);
      const defUnsignCur = document.getElementById('setDefUnsignedCur')?.value || 'JPY';

      if (rateVal > 0) oshiBudgetState.jpyPer100ToHkd = rateVal;
      oshiBudgetState.monthlyBudgetHkd = budgetVal >= 0 ? budgetVal : 0;
      oshiBudgetState.displayCurrency = dispCur;
      oshiBudgetState.autoEstimateUnpriced = autoEst;
      if (defSignAmt >= 0) oshiBudgetState.defaultSignedPrice = defSignAmt;
      oshiBudgetState.defaultSignedCurrency = defSignCur;
      if (defUnsignAmt >= 0) oshiBudgetState.defaultUnsignedPrice = defUnsignAmt;
      oshiBudgetState.defaultUnsignedCurrency = defUnsignCur;

      saveOshiBudgetState();
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(12);
      if (typeof window.showChekiToast === 'function') window.showChekiToast('⚙️ 已儲存匯率與特典券單價設定！');
      renderOshiLedgerModalBody();
      renderStatsBudgetSummaryCard();
    };

    window.addMemberPriceRuleFromUI = function() {
      const name = (document.getElementById('ruleMemberNameInput')?.value || '').trim();
      const signed = Number(document.getElementById('ruleSignedInput')?.value);
      const unsigned = Number(document.getElementById('ruleUnsignedInput')?.value);
      const currency = document.getElementById('ruleCurrencySelect')?.value || 'JPY';

      if (!name) {
        alert('請輸入或選擇成員名稱！');
        return;
      }
      if (!oshiBudgetState.memberRules) oshiBudgetState.memberRules = {};
      oshiBudgetState.memberRules[name] = {
        signed: Number.isNaN(signed) ? 2000 : signed,
        unsigned: Number.isNaN(unsigned) ? 1500 : unsigned,
        currency
      };
      saveOshiBudgetState();
      renderOshiLedgerModalBody();
      renderStatsBudgetSummaryCard();
    };

    window.removeMemberPriceRule = function(name) {
      if (oshiBudgetState.memberRules && oshiBudgetState.memberRules[name]) {
        delete oshiBudgetState.memberRules[name];
        saveOshiBudgetState();
        renderOshiLedgerModalBody();
        renderStatsBudgetSummaryCard();
      }
    };

    function renderOshiLedgerModalBody() {
      const box = document.getElementById('oshiLedgerModalInner');
      if (!box) return;

      const uniqueMembers = [...new Set(cards.map(c => (c.member || '').trim()).filter(Boolean))];
      const memberDatalistHtml = `
        <datalist id="ledgerMemberSuggestions">
          ${uniqueMembers.map(m => `<option value="${escLedgerHtml(m)}"></option>`).join('')}
        </datalist>
      `;

      let tabBodyHtml = '';

      if (currentLedgerTab === 'overview') {
        const { scopedCards, scopedExtras } = getModalScopedData();
        const m = computeLedgerMetrics(scopedCards, scopedExtras);
        const chekiRatio = m.totalHkd > 0 ? Math.round((m.chekiHkd / m.totalHkd) * 100) : 0;

        tabBodyHtml = `
          <!-- 時段與幣別切換列 -->
          <div class="flex items-center justify-between gap-1.5 flex-wrap">
            <div class="flex items-center gap-1">
              <button type="button" onclick="setOshiLedgerScope('ALL')" class="px-2.5 py-1 rounded-full border-2 border-cheki-dark text-[10px] font-black ${currentLedgerScope === 'ALL' ? 'bg-cheki-accent text-white' : 'bg-white text-zinc-700'}">全部</button>
              <button type="button" onclick="setOshiLedgerScope('THIS_YEAR')" class="px-2.5 py-1 rounded-full border-2 border-cheki-dark text-[10px] font-black ${currentLedgerScope === 'THIS_YEAR' ? 'bg-cheki-accent text-white' : 'bg-white text-zinc-700'}">今年</button>
              <button type="button" onclick="setOshiLedgerScope('THIS_MONTH')" class="px-2.5 py-1 rounded-full border-2 border-cheki-dark text-[10px] font-black ${currentLedgerScope === 'THIS_MONTH' ? 'bg-cheki-accent text-white' : 'bg-white text-zinc-700'}">本月</button>
            </div>
            <div class="flex items-center gap-1">
              <button type="button" onclick="toggleOshiDisplayCurrency()" class="px-2.5 py-1 rounded-xl bg-amber-100 border-2 border-cheki-dark text-[10px] font-black">💱 切換 ${oshiBudgetState.displayCurrency === 'HKD' ? '¥ 日圓' : 'HK$ 港幣'}</button>
              <button type="button" onclick="toggleOshiBudgetPrivacy()" class="px-2 py-1 rounded-xl bg-white border-2 border-cheki-dark text-[10px] font-black">${oshiBudgetState.privacyMasked ? '🙈' : '👁️'}</button>
            </div>
          </div>

          <!-- 總額主卡 -->
          <div class="rounded-2xl border-2 border-cheki-dark bg-gradient-to-br from-sky-100 via-white to-pink-50 p-3.5 space-y-2">
            <div class="flex justify-between items-start">
              <div>
                <span class="text-[11px] font-black text-zinc-500">💎 累積應援總投入 (${scopedCards.length} 張 Cheki + ${scopedExtras.length} 筆周邊/門票)</span>
                <p class="font-black text-2xl text-zinc-900 leading-tight mt-0.5">${formatPrimaryMoney(m.totalHkd)}</p>
                <span class="text-xs font-bold text-blue-700">${formatSecondaryMoney(m.totalHkd)}</span>
              </div>
            </div>

            <div class="w-full h-2.5 rounded-full bg-amber-200 border border-cheki-dark overflow-hidden flex">
              <div class="h-full bg-blue-500" style="width:${chekiRatio}%"></div>
            </div>
            <div class="flex justify-between text-[10px] font-black text-zinc-700">
              <span>📸 特典券：${formatPrimaryMoney(m.chekiHkd)} (${chekiRatio}%)</span>
              <span>🎫 門票/周邊/遠征：${formatPrimaryMoney(m.extraHkd)} (${m.totalHkd > 0 ? 100 - chekiRatio : 0}%)</span>
            </div>
            ${m.estimatedCount > 0 ? `<p class="text-[10px] font-bold text-zinc-500">💡 當中 ${m.estimatedCount} 張未填單價拍立得已按預設規則自動估算（可於設定關閉）</p>` : ''}
          </div>

          <!-- 偶像課金排行榜 -->
          <div class="rounded-2xl border-2 border-cheki-dark bg-white p-3 space-y-2">
            <h4 class="font-black text-xs text-zinc-800">👑 各成員應援投入排行</h4>
            ${m.memberList.length === 0 ? `<p class="text-xs font-bold text-zinc-400 text-center py-3">尚無紀錄</p>` : `
              <div class="space-y-2 max-h-48 overflow-y-auto no-scrollbar pr-0.5">
                ${m.memberList.map((it, idx) => {
                  const pct = m.totalHkd > 0 ? Math.round((it.totalHkd / m.totalHkd) * 100) : 0;
                  return `
                    <div class="space-y-1">
                      <div class="flex justify-between items-center text-xs font-black">
                        <span class="truncate">${idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`} ${escLedgerHtml(it.member)} <span class="text-[10px] text-zinc-400 font-bold">(${it.chekiCount}張)</span></span>
                        <span class="text-cheki-accent shrink-0">${formatPrimaryMoney(it.totalHkd)}</span>
                      </div>
                      <div class="w-full h-1.5 rounded-full bg-zinc-100 overflow-hidden">
                        <div class="h-full ${idx === 0 ? 'bg-cheki-accent' : 'bg-blue-400'}" style="width:${Math.max(5, pct)}%"></div>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            `}
          </div>

          <!-- 單場參戰 / 月份消費明細 -->
          <div class="rounded-2xl border-2 border-cheki-dark bg-white p-3 space-y-2">
            <div class="flex items-center justify-between">
              <h4 class="font-black text-xs text-zinc-800">🗓️ 參戰消費帳單明細</h4>
              <div class="flex bg-zinc-100 p-0.5 rounded-lg border border-cheki-dark text-[10px] font-black">
                <button type="button" onclick="setOshiLedgerGroupMode('event')" class="px-2 py-0.5 rounded ${currentLedgerGroupMode === 'event' ? 'bg-blue-500 text-white' : 'text-zinc-600'}">按場次</button>
                <button type="button" onclick="setOshiLedgerGroupMode('month')" class="px-2 py-0.5 rounded ${currentLedgerGroupMode === 'month' ? 'bg-blue-500 text-white' : 'text-zinc-600'}">按月份</button>
              </div>
            </div>

            <div class="space-y-1.5 max-h-52 overflow-y-auto no-scrollbar">
              ${currentLedgerGroupMode === 'event' ? (
                m.eventList.length === 0 ? `<p class="text-xs text-zinc-400 font-bold text-center py-3">尚無場次紀錄</p>` :
                m.eventList.slice(0, 30).map(ev => `
                  <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-zinc-50 border border-zinc-200 text-xs">
                    <div class="min-w-0">
                      <p class="font-black text-zinc-800 truncate">📅 ${escLedgerHtml(ev.date)} ${ev.location ? `· 📍 ${escLedgerHtml(ev.location)}` : ''}</p>
                      <p class="text-[10px] font-bold text-zinc-500">📸 ${ev.chekiCount} 張 Cheki ${ev.extraCount > 0 ? `+ 🧾 ${ev.extraCount} 筆周邊/門票` : ''}</p>
                    </div>
                    <span class="font-black text-blue-700 shrink-0">${formatPrimaryMoney(ev.totalHkd)}</span>
                  </div>
                `).join('')
              ) : (
                m.monthList.length === 0 ? `<p class="text-xs text-zinc-400 font-bold text-center py-3">尚無月份紀錄</p>` :
                m.monthList.map(mo => `
                  <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-zinc-50 border border-zinc-200 text-xs">
                    <div>
                      <p class="font-black text-zinc-800">🗓️ ${escLedgerHtml(mo.ym)}</p>
                      <p class="text-[10px] font-bold text-zinc-500">📸 ${mo.chekiCount} 張 Cheki ${mo.extraCount > 0 ? `+ 🧾 ${mo.extraCount} 筆額外開支` : ''}</p>
                    </div>
                    <span class="font-black text-blue-700 shrink-0">${formatPrimaryMoney(mo.totalHkd)}</span>
                  </div>
                `).join('')
              )}
            </div>
          </div>
        `;
      } else if (currentLedgerTab === 'expenses') {
        const extras = Array.isArray(oshiBudgetState.extraExpenses) ? oshiBudgetState.extraExpenses : [];
        const todayStr = getLocalDateISO();

        tabBodyHtml = `
          ${memberDatalistHtml}
          <div class="rounded-2xl border-2 border-cheki-dark bg-amber-50/70 p-3 space-y-2">
            <h4 class="font-black text-xs text-zinc-900">➕ 新增門票 / CD通販 / 周邊 / 遠征開支</h4>
            <div class="grid grid-cols-2 gap-1.5">
              <select id="exCatSelect" class="px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark bg-white text-xs font-black">
                ${EXPENSE_CATEGORIES.map(c => `<option value="${c.id}">${c.label}</option>`).join('')}
              </select>
              <input id="exDateInput" type="date" value="${todayStr}" class="px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark bg-white text-xs font-black">
            </div>
            <div class="grid grid-cols-2 gap-1.5">
              <input id="exMemberInput" list="ledgerMemberSuggestions" type="text" placeholder="關聯偶像（選填）" class="px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark bg-white text-xs font-bold">
              <input id="exTitleInput" type="text" placeholder="項目備註（例：福岡門票/CD運費）" class="px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark bg-white text-xs font-bold">
            </div>
            <div class="flex items-center gap-1.5">
              <select id="exCurrencySelect" class="px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark bg-white text-xs font-black shrink-0">
                <option value="JPY">¥ 日圓 (JPY)</option>
                <option value="HKD">HK$ 港幣</option>
              </select>
              <input id="exAmountInput" type="number" min="1" step="1" placeholder="輸入金額" class="flex-1 min-w-0 px-3 py-1.5 rounded-xl border-2 border-cheki-dark bg-white text-xs font-black">
              <button type="button" onclick="addExtraOshiExpense()" class="px-3.5 py-1.5 rounded-xl bg-cheki-accent text-white neo-btn text-xs font-black shrink-0">＋ 記一筆</button>
            </div>
          </div>

          <div class="rounded-2xl border-2 border-cheki-dark bg-white p-3 space-y-2">
            <h4 class="font-black text-xs text-zinc-800">🧾 已記錄的額外應援開支 (${extras.length} 筆)</h4>
            ${extras.length === 0 ? `<p class="text-xs font-bold text-zinc-400 text-center py-5">尚無額外開支紀錄，門票、CD 通販或機票都可記喺呢度 ✨</p>` : `
              <div class="space-y-1.5 max-h-64 overflow-y-auto no-scrollbar">
                ${extras.map(ex => {
                  const catLabel = (EXPENSE_CATEGORIES.find(c => c.id === ex.category)?.label || '💎 其他').split(' ')[0];
                  const rawDisp = oshiBudgetState.privacyMasked
                    ? '••••'
                    : (ex.currency === 'HKD' ? `HK$${Number(ex.amount).toLocaleString()}` : `¥${Number(ex.amount).toLocaleString()}`);
                  return `
                    <div class="flex items-center justify-between gap-2 p-2 rounded-xl bg-zinc-50 border border-zinc-200 text-xs">
                      <div class="min-w-0">
                        <p class="font-black text-zinc-900 truncate">${catLabel} ${escLedgerHtml(ex.title)} ${ex.member ? `<span class="text-cheki-accent">(${escLedgerHtml(ex.member)})</span>` : ''}</p>
                        <p class="text-[10px] font-bold text-zinc-500">📅 ${escLedgerHtml(ex.date)}</p>
                      </div>
                      <div class="flex items-center gap-1.5 shrink-0">
                        <span class="font-black text-zinc-900">${rawDisp}</span>
                        <button type="button" onclick="deleteExtraOshiExpense('${escJsAttr(ex.id)}')" class="w-6 h-6 rounded-full bg-rose-100 text-rose-700 font-black text-[10px]">✕</button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            `}
          </div>
        `;
      } else {
        const ruleEntries = Object.entries(oshiBudgetState.memberRules || {});
        tabBodyHtml = `
          ${memberDatalistHtml}
          <div class="rounded-2xl border-2 border-cheki-dark bg-white p-3 space-y-2.5">
            <h4 class="font-black text-xs text-zinc-900">💱 匯率、主貨幣與月度預算</h4>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="text-[10px] font-black text-zinc-600 block mb-1">主顯示貨幣</label>
                <select id="setDisplayCurrencySelect" class="w-full px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark bg-zinc-50 text-xs font-black">
                  <option value="HKD" ${oshiBudgetState.displayCurrency === 'HKD' ? 'selected' : ''}>HK$ 港幣為主</option>
                  <option value="JPY" ${oshiBudgetState.displayCurrency === 'JPY' ? 'selected' : ''}>¥ 日圓為主</option>
                </select>
              </div>
              <div>
                <label class="text-[10px] font-black text-zinc-600 block mb-1">每 ¥100 日圓兌 HK$</label>
                <input id="setJpyRateInput" type="number" step="0.01" min="1" value="${Number(oshiBudgetState.jpyPer100ToHkd || 5.10)}" class="w-full px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark bg-zinc-50 text-xs font-black">
              </div>
            </div>

            <div>
              <label class="text-[10px] font-black text-zinc-600 block mb-1">📅 每月應援預算提醒線（HK$，填 0 則隱藏進度條）</label>
              <input id="setMonthlyBudgetInput" type="number" step="100" min="0" value="${Number(oshiBudgetState.monthlyBudgetHkd ?? 3000)}" class="w-full px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark bg-zinc-50 text-xs font-black">
            </div>

            <div class="border-t border-zinc-200 pt-2 space-y-2">
              <label class="flex items-center gap-2 cursor-pointer text-xs font-black text-zinc-800">
                <input id="setAutoEstCb" type="checkbox" ${oshiBudgetState.autoEstimateUnpriced ? 'checked' : ''} class="w-4 h-4 accent-pink-500 rounded">
                <span>⚡ 未單獨填價的舊 Cheki 自動按下方預設價估算</span>
              </label>

              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="text-[10px] font-black text-zinc-600 block mb-1">✍️ 有簽名預設價</label>
                  <div class="flex gap-1">
                    <select id="setDefSignedCur" class="px-1.5 py-1 rounded-lg border border-cheki-dark text-[11px] font-black bg-white">
                      <option value="JPY" ${oshiBudgetState.defaultSignedCurrency === 'JPY' ? 'selected' : ''}>¥</option>
                      <option value="HKD" ${oshiBudgetState.defaultSignedCurrency === 'HKD' ? 'selected' : ''}>HK$</option>
                    </select>
                    <input id="setDefSignedAmt" type="number" min="0" value="${Number(oshiBudgetState.defaultSignedPrice ?? 2000)}" class="w-full px-2 py-1 rounded-lg border border-cheki-dark text-xs font-black">
                  </div>
                </div>
                <div>
                  <label class="text-[10px] font-black text-zinc-600 block mb-1">📸 無簽名預設價</label>
                  <div class="flex gap-1">
                    <select id="setDefUnsignedCur" class="px-1.5 py-1 rounded-lg border border-cheki-dark text-[11px] font-black bg-white">
                      <option value="JPY" ${oshiBudgetState.defaultUnsignedCurrency === 'JPY' ? 'selected' : ''}>¥</option>
                      <option value="HKD" ${oshiBudgetState.defaultUnsignedCurrency === 'HKD' ? 'selected' : ''}>HK$</option>
                    </select>
                    <input id="setDefUnsignedAmt" type="number" min="0" value="${Number(oshiBudgetState.defaultUnsignedPrice ?? 1500)}" class="w-full px-2 py-1 rounded-lg border border-cheki-dark text-xs font-black">
                  </div>
                </div>
              </div>
            </div>

            <button type="button" onclick="saveOshiLedgerSettings()" class="w-full py-2.5 rounded-xl bg-cheki-accent text-white neo-btn text-xs font-black">💾 儲存匯率與預設單價</button>
          </div>

          <!-- 特定偶像專屬單價規則 -->
          <div class="rounded-2xl border-2 border-cheki-dark bg-sky-50/70 p-3 space-y-2">
            <h4 class="font-black text-xs text-zinc-900">👑 特定偶像專屬特典券單價（如不同團體定價不同）</h4>
            <div class="grid grid-cols-2 gap-1.5">
              <input id="ruleMemberNameInput" list="ledgerMemberSuggestions" type="text" placeholder="成員名稱（例：櫻井優衣）" class="px-2.5 py-1.5 rounded-xl border border-cheki-dark bg-white text-xs font-bold">
              <select id="ruleCurrencySelect" class="px-2.5 py-1.5 rounded-xl border border-cheki-dark bg-white text-xs font-black">
                <option value="JPY">¥ 日圓 (JPY)</option>
                <option value="HKD">HK$ 港幣</option>
              </select>
            </div>
            <div class="grid grid-cols-3 gap-1.5">
              <input id="ruleSignedInput" type="number" min="0" placeholder="有簽價 (例3000)" class="px-2 py-1.5 rounded-xl border border-cheki-dark bg-white text-xs font-black">
              <input id="ruleUnsignedInput" type="number" min="0" placeholder="無簽價 (例2000)" class="px-2 py-1.5 rounded-xl border border-cheki-dark bg-white text-xs font-black">
              <button type="button" onclick="addMemberPriceRuleFromUI()" class="rounded-xl bg-blue-500 text-white neo-btn text-xs font-black">＋ 設定規則</button>
            </div>

            ${ruleEntries.length > 0 ? `
              <div class="space-y-1 pt-1">
                ${ruleEntries.map(([mName, r]) => {
                  const sym = r.currency === 'HKD' ? 'HK$' : '¥';
                  return `
                    <div class="flex items-center justify-between px-2.5 py-1 rounded-xl bg-white border border-zinc-200 text-[11px] font-black">
                      <span class="truncate">👑 ${escLedgerHtml(mName)}：有簽 ${sym}${r.signed} / 無簽 ${sym}${r.unsigned}</span>
                      <button type="button" onclick="removeMemberPriceRule('${escJsAttr(mName)}')" class="text-rose-600 px-1.5">✕</button>
                    </div>
                  `;
                }).join('')}
              </div>
            ` : ''}
          </div>
        `;
      }

      box.innerHTML = `
        <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
          <div class="flex items-center gap-1.5">
            <span class="text-xl">💰</span>
            <div>
              <h3 class="font-black text-base leading-tight">應援開支統計帳本</h3>
              <p class="text-[10px] text-zinc-500 font-bold">特典券 × 門票周邊 × 遠征雙幣記帳本 ✨</p>
            </div>
          </div>
          <button type="button" onclick="closeOshiLedgerModal()" class="w-8 h-8 rounded-full bg-pink-100 neo-btn font-black text-sm shrink-0">✕</button>
        </div>

        <div class="grid grid-cols-3 gap-1 bg-zinc-100 p-1 rounded-2xl border-2 border-cheki-dark">
          <button type="button" onclick="switchOshiLedgerTab('overview')" class="py-1.5 rounded-xl text-xs font-black transition ${currentLedgerTab === 'overview' ? 'bg-cheki-accent text-white neo-btn' : 'text-zinc-600'}">📊 開支總覽</button>
          <button type="button" onclick="switchOshiLedgerTab('expenses')" class="py-1.5 rounded-xl text-xs font-black transition ${currentLedgerTab === 'expenses' ? 'bg-amber-300 text-zinc-900 neo-btn' : 'text-zinc-600'}">🧾 額外記帳</button>
          <button type="button" onclick="switchOshiLedgerTab('settings')" class="py-1.5 rounded-xl text-xs font-black transition ${currentLedgerTab === 'settings' ? 'bg-blue-500 text-white neo-btn' : 'text-zinc-600'}">⚙️ 單價匯率</button>
        </div>

        ${tabBodyHtml}
      `;
    }

    // -------------------------------------------------------------------------
    // 🚀 掛載初始化與備份/儲存攔截器
    // -------------------------------------------------------------------------
    function initOshiExpenseLedgerPlugin() {
      loadOshiBudgetState();
      ensureOshiLedgerModalExists();
      injectCardPriceInputInEditModal();

      // 1. 頂部導覽列加入「💰」快速開啟帳本按鈕
      const topGachaBtn = document.getElementById('topLuckyGachaBtn') || document.getElementById('topOshiThemeBtn');
      if (topGachaBtn && topGachaBtn.parentElement && !document.getElementById('topOshiLedgerBtn')) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'topOshiLedgerBtn';
        btn.onclick = () => window.openOshiLedgerModal('overview');
        btn.className = 'w-9 h-9 rounded-2xl bg-amber-200 neo-btn flex items-center justify-center text-base shrink-0';
        btn.title = '應援開支統計帳本';
        btn.textContent = '💰';
        topGachaBtn.parentElement.insertBefore(btn, topGachaBtn);
      }

      // 2. 攔截新增 / 編輯視窗開啟，自動帶入單張金額
      ['openAddModal', 'openEditFromInspect', 'openEditModal'].forEach(fnName => {
        const origFn = window[fnName];
        if (typeof origFn === 'function' && !origFn._wrappedPriceInput) {
          window[fnName] = function(argId) {
            const res = origFn.apply(this, arguments);
            const targetId = fnName === 'openAddModal' ? null : (editingCardId || argId || inspectingCardId);
            populateCardPriceInputForEdit(targetId);
            return res;
          };
          window[fnName]._wrappedPriceInput = true;
        }
      });

      // 3. 攔截 saveCard 同步更新應援帳本快取（單價已於 saveCard 單次寫入 IndexedDB 時同步保存，避免重複寫庫）
      const origSave = window.saveCard;
      if (typeof origSave === 'function' && !origSave._wrappedLedgerSave) {
        window.saveCard = async function() {
          const targetEditId = editingCardId;
          const rawPriceStr = (document.getElementById('cardPriceAmountInput')?.value ?? '').trim();
          const rawCurrency = document.getElementById('cardPriceCurrencySelect')?.value === 'HKD' ? 'HKD' : 'JPY';

          const saveRes = await origSave.apply(this, arguments);
          if (!window._lastSaveCardSucceeded) return false;

          const savedCard = targetEditId ? cards.find(c => c.id === targetEditId) : cards[0];
          if (savedCard && savedCard.id) {
            const cid = String(savedCard.id);
            if (rawPriceStr !== '' && !Number.isNaN(Number(rawPriceStr)) && Number(rawPriceStr) >= 0) {
              const numAmt = Number(rawPriceStr);
              savedCard.priceAmount = numAmt;
              savedCard.priceCurrency = rawCurrency;
              oshiBudgetState.cardPrices[cid] = { amount: numAmt, currency: rawCurrency };
            } else {
              delete savedCard.priceAmount;
              delete savedCard.priceCurrency;
              delete oshiBudgetState.cardPrices[cid];
            }
            saveOshiBudgetState();
          }
          return saveRes !== false;
        };
        window.saveCard._wrappedLedgerSave = true;
      }

      // 4. 攔截 renderStats 同步刷新統計頁內的帳本摘要卡
      const origStats = window.renderStats;
      if (typeof origStats === 'function' && !origStats._wrappedLedgerStats) {
        window.renderStats = function() {
          const res = origStats.apply(this, arguments);
          renderStatsBudgetSummaryCard();
          return res;
        };
        window.renderStats._wrappedLedgerStats = true;
      }

      // 5. 攔截 loadDataFromDB（確保本機匯入或雲端還原後即時同步單價與帳本）
      const origLoad = window.loadDataFromDB;
      if (typeof origLoad === 'function' && !origLoad._wrappedLedgerLoad) {
        window.loadDataFromDB = async function() {
          await origLoad.apply(this, arguments);
          await loadOshiBudgetState();
        };
        window.loadDataFromDB._wrappedLedgerLoad = true;
      }

      // 6. 升級本機 .json 備份匯出，確保單張金額、完整應援帳本與小卡圖鑑一併打包
      window.exportAllData = function() {
        try {
          localStorage.setItem('cheki_last_backup_at', new Date().toISOString());
          saveOshiBudgetState();
        } catch (_) {}

        const initPcCount = (window.PCApp && Array.isArray(window.PCApp.state?.seriesList)) ? window.PCApp.state.seriesList.length : 0;
        const exportBtns = document.querySelectorAll('button[onclick="exportAllData()"]');
        exportBtns.forEach(b => {
          b._origHtml = b.innerHTML;
          b.innerHTML = `⏳ 正在打包 ${cards.length} 張相片 · ${initPcCount} 套小卡與帳本...`;
          b.disabled = true;
        });
        if (typeof window.showChekiToast === 'function') {
          window.showChekiToast(`⏳ 正在打包 ${cards.length} 張拍立得 · ${initPcCount} 套小卡與應援帳本...`, 4000);
        }

        setTimeout(async () => {
          try {
            if (window.PCApp && !window.PCApp.db && typeof window.PCApp.loadSeriesList === 'function') {
              await window.PCApp.loadSeriesList();
            }
            const pcList = (window.PCApp && Array.isArray(window.PCApp.state?.seriesList)) ? window.PCApp.state.seriesList : [];
            const blobParts = ['{"cards":['];
            const chunkSize = 25;
            for (let i = 0; i < cards.length; i += chunkSize) {
              const end = Math.min(cards.length, i + chunkSize);
              const batchStrs = [];
              for (let j = i; j < end; j++) {
                const c = cards[j];
                const fullImg = c.image || (typeof window.getCardFullImage === 'function' ? await window.getCardFullImage(c, { bypassLru: true }) : '');
                batchStrs.push((j > 0 ? ',' : '') + JSON.stringify({
                  id: c.id,
                  createdAt: c.createdAt,
                  member: c.member,
                  date: c.date,
                  locationName: c.locationName,
                  lat: c.lat,
                  lng: c.lng,
                  note: c.note,
                  album: c.album,
                  albums: c.albums,
                  image: fullImg,
                  filterConfig: createNeutralFilterConfig(),
                  isLandscape: c.isLandscape,
                  backColor: c.backColor,
                  fav: c.fav,
                  deskX: c.deskX,
                  deskY: c.deskY,
                  deskRot: c.deskRot,
                  deskScale: c.deskScale,
                  deskZ: c.deskZ,
                  deskFlipped: c.deskFlipped,
                  chekiTags: c.chekiTags,
                  isRemastered: c.isRemastered,
                  remasterMode: c.remasterMode,
                  priceAmount: c.priceAmount,
                  priceCurrency: c.priceCurrency
                }));
              }
              blobParts.push(new Blob([batchStrs.join('')]));
            }
            blobParts.push('],"albums":', JSON.stringify(albums || []));
            blobParts.push(',"deskBgConfig":', JSON.stringify(deskBgConfig || {}));
            blobParts.push(',"customChekiTags":', JSON.stringify(typeof customChekiTags !== 'undefined' ? customChekiTags : []));
            blobParts.push(',"cheerEvents":', JSON.stringify(typeof cheerEvents !== 'undefined' ? cheerEvents : []));
            blobParts.push(',"cheerTopics":', JSON.stringify(typeof cheerTopics !== 'undefined' ? cheerTopics : []));
            blobParts.push(',"chekiSets":', JSON.stringify(typeof chekiSets !== 'undefined' ? chekiSets : []));
            blobParts.push(',"userOshiProfile":', JSON.stringify(typeof userOshiProfile !== 'undefined' ? userOshiProfile : {}));
            blobParts.push(',"oshiBudgetState":', JSON.stringify(typeof oshiBudgetState !== 'undefined' ? oshiBudgetState : null));
            blobParts.push(',"photocardSeries":[');
            for (let i = 0; i < pcList.length; i++) {
              if (i > 0) blobParts.push(',');
              blobParts.push(JSON.stringify(pcList[i]));
            }
            blobParts.push('],"exportedAt":', JSON.stringify(new Date().toISOString()), '}');

            const blob = new Blob(blobParts, { type: 'application/json;charset=utf-8' });
            const fname = `ChekiPocket_Backup_${cards.length}cards_${getLocalDateISO()}.json`;
            if (window.ChekiNative?.isNative?.()) {
              await window.ChekiNative.exportOrShareFile({ blob, filename: fname, title: fname });
            } else {
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.style.display = 'none';
              a.href = url;
              a.download = fname;
              document.body.appendChild(a);
              a.click();

              setTimeout(() => {
                a.remove();
                URL.revokeObjectURL(url);
              }, 60000);
            }

            const sizeMB = (blob.size / (1024 * 1024)).toFixed(1);
            if (typeof window.showChekiToast === 'function') {
              window.showChekiToast(`✅ 備份檔已開始下載（拍立得 ${cards.length} 張 · 小卡 ${pcList.length} 套 · 約 ${sizeMB} MB）！`, 4000);
            }
          } catch (err) {
            alert('❌ 匯出備份失敗：' + (err.message || err));
          } finally {
            exportBtns.forEach(b => {
              if (b._origHtml) b.innerHTML = b._origHtml;
              b.disabled = false;
            });
          }
        }, 60);
      };

      if (currentTab === 'stats') {
        renderStatsBudgetSummaryCard();
      }
    }

    window.ChekiBootstrap.register('oshiExpenseLedger', 720, initOshiExpenseLedgerPlugin);
// =========================================================================
    // ☑️ 卡冊多選批次標價 / 批次編輯場地日期與整理模組 (Binder Multi-Select Batch Editor)
    // =========================================================================
    let binderMultiSelectActive = false;
    const binderSelectedIdSet = new Set(); // 儲存 String(card.id)
    let lastTappedBinderCardId = null;

    // 批次編輯視窗暫存狀態
    let batchEditPriceMode = 'keep'; // 'keep' | 'set' | 'clear'
    let batchEditBackColor = '';     // '' 代表不修改顏色
    let batchEditFavMode = 'keep';   // 'keep' | 'fav' | 'unfav'
    let batchMatchedLat = null;
    let batchMatchedLng = null;

    function escBatchHtml(str) {
      return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function getCurrentBinderFilteredList() {
      if (typeof binderCurrentFullList !== 'undefined' && Array.isArray(binderCurrentFullList) && binderCurrentFullList.length > 0) {
        return binderCurrentFullList;
      }
      return typeof getFilteredCards === 'function' ? getFilteredCards() : cards;
    }

    // 建立歷史場地座標索引（選取舊場地時自動帶入經緯度，同步更新足跡地圖）
    function getKnownVenueCoordsMap() {
      const map = new Map();
      cards.forEach(c => {
        const name = (c.locationName || '').trim();
        if (name && typeof c.lat === 'number' && typeof c.lng === 'number' && !map.has(name)) {
          map.set(name, { lat: c.lat, lng: c.lng });
        }
      });
      return map;
    }

    // 單一 Transaction 高速批次刪除相片
    function deleteCardsBatchFromDB(exactIds, opts = {}) {
      if (!Array.isArray(exactIds) || exactIds.length === 0) return Promise.resolve(true);
      return window.runMainDbTx('cards', 'readwrite', (tx) => {
        const store = tx.objectStore('cards');
        exactIds.forEach(id => store.delete(id));
      }, { actionLabel: '批次刪除拍立得', strict: Boolean(opts && opts.strict) });
    }

    // 1. 注入卡冊頂部「☑️ 多選整理 / 標價」控制列
    function ensureBinderMultiSelectTopBar() {
      const grid = document.getElementById('binderGrid');
      if (!grid || !grid.parentElement) return;

      let bar = document.getElementById('binderMultiSelectTopBar');
      if (!bar) {
        bar = document.createElement('div');
        bar.id = 'binderMultiSelectTopBar';
        bar.className = 'mb-2';
        grid.parentElement.insertBefore(bar, grid);
      }
      renderBinderMultiSelectTopBar();
    }

    // 一鍵清空目前已勾選相片，並維持多選模式讓你直接揀選下一批
    window.batchResetAndReselect = function() {
      if (binderSelectedIdSet.size === 0) return;
      binderSelectedIdSet.clear();
      lastTappedBinderCardId = null;
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(10);
      syncAllBinderSlotsSelectionVisual();
      renderBinderMultiSelectTopBar();
      renderBinderBatchFloatingDock();
      if (typeof window.showChekiToast === 'function') {
        window.showChekiToast('↺ 已取消選取，可直接勾選新一批拍立得！', 2200);
      }
    };

    function renderBinderMultiSelectTopBar() {
      const bar = document.getElementById('binderMultiSelectTopBar');
      if (!bar) return;

      const filtered = getCurrentBinderFilteredList();
      const selCount = binderSelectedIdSet.size;

      const tr = typeof window.t === 'function' ? window.t : (k, vars) => {
        const fb = {
          'binder.showingCount': `🎴 目前顯示 ${vars?.count ?? 0} 張拍立得`,
          'binder.multiSelectBtn': '多選標價 / 改場地日期',
          'binder.selectedCount': `☑️ 已選 ${vars?.count ?? 0} 張`,
          'binder.reselectBtn': '↺ 一鍵取消重選',
          'binder.tapToSelect': '點選卡片打勾',
          'binder.exitBtn': '✕ 退出',
          'binder.selectAllFiltered': `☑️ 全選篩選 (${vars?.count ?? 0})`,
          'binder.selectRange': '↔️ 區間連選',
          'binder.selectSameDate': '📅 選同日',
        };
        return fb[k] || k;
      };

      if (!binderMultiSelectActive) {
        bar.innerHTML = `
          <div class="flex items-center justify-between gap-2 px-1 py-0.5">
            <span class="text-[11px] font-black text-zinc-500">${escHtml(tr('binder.showingCount', { count: filtered.length }))}</span>
            <button type="button" onclick="toggleBinderMultiSelectMode(true)" class="px-3 py-1.5 rounded-full bg-amber-200 hover:bg-amber-300 neo-btn text-xs font-black text-zinc-900 flex items-center gap-1 active:scale-95 transition">
              <span>☑️</span><span>${escHtml(tr('binder.multiSelectBtn'))}</span>
            </button>
          </div>
        `;
        return;
      }

      bar.innerHTML = `
        <div class="neo-box bg-gradient-to-r from-amber-50 via-white to-sky-50 rounded-2xl p-2.5 space-y-2">
          <div class="flex items-center justify-between gap-1.5">
            <div class="flex items-center gap-1.5">
              <span class="px-2.5 py-0.5 rounded-full bg-cheki-accent text-white text-xs font-black">${escHtml(tr('binder.selectedCount', { count: selCount }))}</span>
              ${selCount > 0 ? `
                <button type="button" onclick="batchResetAndReselect()" class="px-2.5 py-0.5 rounded-full bg-rose-100 hover:bg-rose-200 border-2 border-cheki-dark text-[11px] font-black text-rose-800 active:scale-95 transition">
                  ${escHtml(tr('binder.reselectBtn'))}
                </button>
              ` : `<span class="text-[11px] font-bold text-zinc-500">${escHtml(tr('binder.tapToSelect'))}</span>`}
            </div>
            <button type="button" onclick="toggleBinderMultiSelectMode(false)" class="px-2.5 py-1 rounded-xl bg-zinc-200 hover:bg-zinc-300 border border-cheki-dark text-[11px] font-black text-zinc-800 shrink-0 active:scale-95">
              ${escHtml(tr('binder.exitBtn'))}
            </button>
          </div>

          <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
            <button type="button" onclick="batchSelectAllFiltered()" class="px-2.5 py-1 rounded-full bg-white border-2 border-cheki-dark text-[10px] font-black text-zinc-800 shrink-0 active:scale-95">
              ${escHtml(tr('binder.selectAllFiltered', { count: filtered.length }))}
            </button>
            <button type="button" onclick="batchSelectRangeBetween()" class="px-2.5 py-1 rounded-full bg-sky-100 border-2 border-cheki-dark text-[10px] font-black text-blue-900 shrink-0 active:scale-95" title="先點首尾兩張卡，再按此鍵連選中間全部相片">
              ${escHtml(tr('binder.selectRange'))}
            </button>
            <button type="button" onclick="batchSelectSameDate()" class="px-2.5 py-1 rounded-full bg-pink-100 border-2 border-cheki-dark text-[10px] font-black text-pink-900 shrink-0 active:scale-95">
              ${escHtml(tr('binder.selectSameDate'))}
            </button>
            <button type="button" onclick="batchSelectMissingVenue()" class="px-2.5 py-1 rounded-full bg-amber-100 border-2 border-cheki-dark text-[10px] font-black text-amber-900 shrink-0 active:scale-95">
              ❓ 選未填場地
            </button>
            <button type="button" onclick="batchSelectUnpriced()" class="px-2.5 py-1 rounded-full bg-emerald-100 border-2 border-cheki-dark text-[10px] font-black text-emerald-900 shrink-0 active:scale-95">
              💰 選未單獨標價
            </button>
          </div>
        </div>
      `;
    }

    // 2. 注入底部懸浮批次操作列 (#binderBatchFloatingDock) — 內置隨手可按「↺ 一鍵取消重選」
    function ensureBinderBatchFloatingDock() {
      if (document.getElementById('binderBatchFloatingDock')) return;
      const dock = document.createElement('div');
      dock.id = 'binderBatchFloatingDock';
      dock.className = 'hidden fixed left-2.5 right-2.5 bottom-20 z-[55] max-w-md mx-auto';
      document.body.appendChild(dock);
    }

    function renderBinderBatchFloatingDock() {
      ensureBinderBatchFloatingDock();
      const dock = document.getElementById('binderBatchFloatingDock');
      const floatNav = document.getElementById('floatingBinderNavWrap');
      if (!dock) return;

      const isPcMode = Boolean(window.PCApp && window.PCApp.state?.mode === 'pc');
      const shouldShow = !isPcMode && binderMultiSelectActive && currentTab === 'binder';
      dock.classList.toggle('hidden', !shouldShow);
      if (floatNav) {
        floatNav.style.display = (shouldShow || isPcMode) ? 'none' : '';
      }
      if (!shouldShow) return;

      const cnt = binderSelectedIdSet.size;
      const disabledCls = cnt === 0 ? 'opacity-40 pointer-events-none' : '';

      dock.innerHTML = `
        <div class="neo-box bg-zinc-900/95 backdrop-blur-md text-white rounded-3xl p-2.5 shadow-2xl border-2 border-white/30 space-y-2">
          <!-- 隨手控制列：唔使滑返上頂，直接一鍵取消重選 / 區間連選 / 退出 -->
          <div class="flex items-center justify-between gap-1.5 px-1 pb-1.5 border-b border-white/15">
            <span class="text-xs font-black text-white shrink-0">☑️ 已選 <strong class="text-amber-300">${cnt}</strong> 張</span>
            <div class="flex items-center gap-1.5">
              <button type="button" onclick="batchResetAndReselect()" class="px-2.5 py-1 rounded-full bg-rose-500 hover:bg-rose-400 text-white border border-white/40 text-[11px] font-black whitespace-nowrap active:scale-95 transition ${disabledCls}">
                ↺ 一鍵取消重選
              </button>
              <button type="button" onclick="batchSelectRangeBetween()" class="px-2 py-1 rounded-full bg-white/15 hover:bg-white/25 text-sky-200 border border-white/25 text-[11px] font-black whitespace-nowrap active:scale-95 transition">
                ↔️ 連選
              </button>
              <button type="button" onclick="toggleBinderMultiSelectMode(false)" class="px-2 py-1 rounded-full bg-zinc-700 hover:bg-zinc-600 text-zinc-200 border border-white/20 text-[11px] font-black whitespace-nowrap active:scale-95 transition">
                ✕ 退出
              </button>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-1.5 ${disabledCls}">
            <button type="button" onclick="openBatchEditModal('price')" class="py-2.5 px-2.5 rounded-2xl bg-amber-300 text-zinc-950 neo-btn font-black text-xs whitespace-nowrap flex items-center justify-center gap-1 active:scale-95">
              💰 批次標價 (${cnt})
            </button>
            <button type="button" onclick="openBatchEditModal('venue')" class="py-2.5 px-2.5 rounded-2xl bg-sky-400 text-zinc-950 neo-btn font-black text-xs whitespace-nowrap flex items-center justify-center gap-1 active:scale-95">
              📍 改場地 / 日期 (${cnt})
            </button>
          </div>
          <div class="grid grid-cols-3 gap-1.5 ${disabledCls}">
            <button type="button" onclick="openBatchEditModal('more')" class="py-1.5 px-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-[11px] font-black text-white whitespace-nowrap flex items-center justify-center gap-1 active:scale-95">
              🎨 成員·顏色
            </button>
            <button type="button" onclick="triggerBatchPosterFromSelection()" class="py-1.5 px-2 rounded-xl bg-pink-500/90 hover:bg-pink-500 border border-white/30 text-[11px] font-black text-white whitespace-nowrap flex items-center justify-center gap-1 active:scale-95">
              🖼️ 出海報
            </button>
            <button type="button" onclick="triggerBatchDeleteSelected()" class="py-1.5 px-2 rounded-xl bg-rose-600/90 hover:bg-rose-600 border border-white/30 text-[11px] font-black text-white whitespace-nowrap flex items-center justify-center gap-1 active:scale-95">
              🗑️ 批次刪除
            </button>
          </div>
        </div>
      `;
    }

    // 儲存完批次修改後，自動清空剛剛剔過嘅舊相，方便直接勾選下一批
    function initBatchEditAutoClearAfterSave() {
      const origApply = window.applyBatchEditToSelectedCards;
      if (typeof origApply === 'function' && !origApply._wrappedAutoClearAfterSave) {
        window.applyBatchEditToSelectedCards = async function() {
          await origApply.apply(this, arguments);
          const modalHidden = document.getElementById('batchEditCardsModal')?.classList.contains('hidden');
          if (modalHidden && binderSelectedIdSet.size > 0) {
            binderSelectedIdSet.clear();
            lastTappedBinderCardId = null;
            syncAllBinderSlotsSelectionVisual();
            renderBinderMultiSelectTopBar();
            renderBinderBatchFloatingDock();
          }
        };
        window.applyBatchEditToSelectedCards._wrappedAutoClearAfterSave = true;
      }
    }
    window.ChekiBootstrap.register('batchEditAutoClearAfterSave', 780, initBatchEditAutoClearAfterSave);

    // 3. 在每張卡冊格仔上渲染打勾徽章與目前單價小標籤
    function formatSlotMiniPriceTag(card) {
      if (!card) return '';
      if (typeof c_hasExplicitPrice === 'function') return '';
      const hasExplicit = typeof card.priceAmount === 'number' && !Number.isNaN(card.priceAmount);
      const savedEntry = (typeof oshiBudgetState !== 'undefined' && oshiBudgetState.cardPrices)
        ? oshiBudgetState.cardPrices[String(card.id)]
        : null;

      if (hasExplicit || (savedEntry && typeof savedEntry.amount === 'number')) {
        const amt = hasExplicit ? card.priceAmount : savedEntry.amount;
        const cur = hasExplicit ? (card.priceCurrency || 'JPY') : (savedEntry.currency || 'JPY');
        if (amt === 0) return '🎁 免費';
        return cur === 'HKD' ? `HK$${amt}` : `¥${Number(amt).toLocaleString()}`;
      }
      if (typeof getCardCostDetail === 'function') {
        const est = getCardCostDetail(card);
        if (est && est.isEstimated && est.amount > 0) {
          const sym = est.currency === 'HKD' ? 'HK$' : '¥';
          return `估 ${sym}${Number(est.amount).toLocaleString()}`;
        }
      }
      return '未標價';
    }

    function updateSingleSlotSelectionVisual(slotEl) {
      if (!slotEl) return;
      const cid = String(slotEl.dataset.cardId || '');
      const inner = slotEl.querySelector('.cheki-pocket-inner') || slotEl;
      let badge = slotEl.querySelector('.batch-select-check-badge');
      let pricePill = slotEl.querySelector('.batch-select-price-pill');

      if (!binderMultiSelectActive) {
        if (badge) badge.remove();
        if (pricePill) pricePill.remove();
        slotEl.style.outline = '';
        slotEl.style.outlineOffset = '';
        slotEl.style.backgroundColor = '';
        return;
      }

      const isSelected = binderSelectedIdSet.has(cid);
      if (!badge) {
        badge = document.createElement('div');
        badge.className = 'batch-select-check-badge absolute top-2 left-2 z-20 w-6 h-6 rounded-full flex items-center justify-center text-xs font-black border-2 border-zinc-900 shadow transition pointer-events-none';
        inner.appendChild(badge);
      }
      badge.className = `batch-select-check-badge absolute top-2 left-2 z-20 w-6 h-6 rounded-full flex items-center justify-center text-xs font-black border-2 border-zinc-900 shadow transition pointer-events-none ${isSelected ? 'bg-cheki-accent text-white scale-110' : 'bg-white/90 text-transparent'}`;
      badge.textContent = '✓';

      const cardObj = cards.find(c => String(c.id) === cid);
      const priceTxt = formatSlotMiniPriceTag(cardObj);
      if (priceTxt) {
        if (!pricePill) {
          pricePill = document.createElement('span');
          pricePill.className = 'batch-select-price-pill absolute bottom-2 left-2 z-20 px-1.5 py-0.5 rounded-md text-[9px] font-black border border-zinc-900 shadow-sm pointer-events-none';
          inner.appendChild(pricePill);
        }
        const isEst = priceTxt.startsWith('估 ') || priceTxt === '未標價';
        pricePill.className = `batch-select-price-pill absolute bottom-2 left-2 z-20 px-1.5 py-0.5 rounded-md text-[9px] font-black border border-zinc-900 shadow-sm pointer-events-none ${isEst ? 'bg-zinc-900/75 text-zinc-200' : 'bg-amber-300 text-zinc-950'}`;
        pricePill.textContent = priceTxt;
      }

      if (isSelected) {
        slotEl.style.outline = '3.5px solid var(--oshi-accent, #FF5C8A)';
        slotEl.style.outlineOffset = '2px';
        slotEl.style.backgroundColor = 'rgba(255, 92, 138, 0.08)';
      } else {
        slotEl.style.outline = '';
        slotEl.style.outlineOffset = '';
        slotEl.style.backgroundColor = '';
      }
    }

    function syncAllBinderSlotsSelectionVisual() {
      const grid = document.getElementById('binderGrid');
      if (!grid) return;
      grid.querySelectorAll('.cheki-pocket-slot').forEach(slot => {
        updateSingleSlotSelectionVisual(slot);
      });
    }

    // 4. 開關多選模式與多種快捷選取指令
    window.toggleBinderMultiSelectMode = function(forceState) {
      binderMultiSelectActive = typeof forceState === 'boolean' ? forceState : !binderMultiSelectActive;
      if (!binderMultiSelectActive) {
        binderSelectedIdSet.clear();
        lastTappedBinderCardId = null;
      }
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(10);
      renderBinderMultiSelectTopBar();
      renderBinderBatchFloatingDock();
      syncAllBinderSlotsSelectionVisual();
    };

    window.batchSelectAllFiltered = function() {
      const list = getCurrentBinderFilteredList();
      list.forEach(c => { if (c && c.id) binderSelectedIdSet.add(String(c.id)); });
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(12);
      renderBinderMultiSelectTopBar();
      renderBinderBatchFloatingDock();
      syncAllBinderSlotsSelectionVisual();
    };

    window.batchClearSelection = function() {
      binderSelectedIdSet.clear();
      lastTappedBinderCardId = null;
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(8);
      renderBinderMultiSelectTopBar();
      renderBinderBatchFloatingDock();
      syncAllBinderSlotsSelectionVisual();
    };

    window.batchSelectRangeBetween = function() {
      const list = getCurrentBinderFilteredList();
      if (binderSelectedIdSet.size < 2) {
        if (typeof window.showChekiToast === 'function') {
          window.showChekiToast('💡 請先點選「起點」同「終點」兩張拍立得，再按區間連選！');
        }
        return;
      }
      let firstIdx = -1, lastIdx = -1;
      list.forEach((c, idx) => {
        if (binderSelectedIdSet.has(String(c.id))) {
          if (firstIdx === -1) firstIdx = idx;
          lastIdx = idx;
        }
      });
      if (firstIdx !== -1 && lastIdx > firstIdx) {
        for (let i = firstIdx; i <= lastIdx; i++) {
          binderSelectedIdSet.add(String(list[i].id));
        }
        if (typeof window.triggerHaptic === 'function') window.triggerHaptic(14);
        if (typeof window.showChekiToast === 'function') {
          window.showChekiToast(`↔️ 已連選區間內共 ${lastIdx - firstIdx + 1} 張拍立得！`);
        }
        renderBinderMultiSelectTopBar();
        renderBinderBatchFloatingDock();
        syncAllBinderSlotsSelectionVisual();
      }
    };

    window.batchSelectSameDate = function() {
      const list = getCurrentBinderFilteredList();
      const refId = lastTappedBinderCardId || [...binderSelectedIdSet][0];
      const refCard = cards.find(c => String(c.id) === String(refId));
      if (!refCard || !refCard.date) {
        if (typeof window.showChekiToast === 'function') {
          window.showChekiToast('💡 請先勾選任意 1 張拍立得，即可一鍵選取同日所有相片！');
        }
        return;
      }
      let added = 0;
      list.forEach(c => {
        if (c.date === refCard.date) {
          binderSelectedIdSet.add(String(c.id));
          added++;
        }
      });
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(12);
      if (typeof window.showChekiToast === 'function') {
        window.showChekiToast(`📅 已選取 ${refCard.date} 當日共 ${added} 張拍立得！`);
      }
      renderBinderMultiSelectTopBar();
      renderBinderBatchFloatingDock();
      syncAllBinderSlotsSelectionVisual();
    };

    window.batchSelectMissingVenue = function() {
      const list = getCurrentBinderFilteredList();
      let cnt = 0;
      list.forEach(c => {
        if (!c.locationName || !c.locationName.trim()) {
          binderSelectedIdSet.add(String(c.id));
          cnt++;
        }
      });
      if (cnt === 0) {
        if (typeof window.showChekiToast === 'function') window.showChekiToast('✨ 當前篩選的拍立得全部都已填寫場地！');
        return;
      }
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(12);
      if (typeof window.showChekiToast === 'function') window.showChekiToast(`❓ 已選取 ${cnt} 張尚未填寫場地的拍立得！`);
      renderBinderMultiSelectTopBar();
      renderBinderBatchFloatingDock();
      syncAllBinderSlotsSelectionVisual();
    };

    window.batchSelectUnpriced = function() {
      const list = getCurrentBinderFilteredList();
      let cnt = 0;
      list.forEach(c => {
        const hasDirect = typeof c.priceAmount === 'number' && !Number.isNaN(c.priceAmount);
        const hasMap = typeof oshiBudgetState !== 'undefined' && oshiBudgetState.cardPrices && typeof oshiBudgetState.cardPrices[String(c.id)]?.amount === 'number';
        if (!hasDirect && !hasMap) {
          binderSelectedIdSet.add(String(c.id));
          cnt++;
        }
      });
      if (cnt === 0) {
        if (typeof window.showChekiToast === 'function') window.showChekiToast('✨ 當前篩選的拍立得全部都已單獨標價！');
        return;
      }
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(12);
      if (typeof window.showChekiToast === 'function') window.showChekiToast(`💰 已選取 ${cnt} 張尚未單獨標價的拍立得！`);
      renderBinderMultiSelectTopBar();
      renderBinderBatchFloatingDock();
      syncAllBinderSlotsSelectionVisual();
    };

    // 5. 批次大海報與批次刪除
    window.triggerBatchPosterFromSelection = function() {
      const selectedCards = cards.filter(c => binderSelectedIdSet.has(String(c.id)));
      if (selectedCards.length === 0) return;
      if (typeof openChekiPosterModal === 'function') {
        openChekiPosterModal(selectedCards, `✨ 精選 ${selectedCards.length} 張拍立得珍藏合集`);
      }
    };

    window.triggerBatchDeleteSelected = async function() {
      const selectedCards = cards.filter(c => binderSelectedIdSet.has(String(c.id)));
      if (selectedCards.length === 0) return;
      if (!confirm(`⚠️ 確定要永久刪除已選取的 ${selectedCards.length} 張拍立得嗎？\n（刪除前建議確認已備份，此操作無法復原）`)) return;

      const exactIds = selectedCards.map(c => c.id);
      const deletedOk = await deleteCardsBatchFromDB(exactIds);
      if (!deletedOk) return;

      for (let i = cards.length - 1; i >= 0; i--) {
        if (binderSelectedIdSet.has(String(cards[i].id))) {
          const cid = cards[i].id;
          if (typeof chekiThumbMap !== 'undefined') delete chekiThumbMap[cid];
          if (typeof chekiThumbSigMap !== 'undefined') delete chekiThumbSigMap[cid];
          if (typeof oshiBudgetState !== 'undefined' && oshiBudgetState.cardPrices) {
            delete oshiBudgetState.cardPrices[String(cid)];
          }
          cards.splice(i, 1);
        }
      }

      if (typeof saveOshiBudgetState === 'function') saveOshiBudgetState();
      if (typeof syncFastCacheToLocalStorage === 'function') syncFastCacheToLocalStorage();

      binderSelectedIdSet.clear();
      updateHeaderStats();
      renderBinder(true);
      renderBinderMultiSelectTopBar();
      renderBinderBatchFloatingDock();
      if (typeof window.showChekiToast === 'function') {
        window.showChekiToast(`🗑️ 已批次刪除 ${exactIds.length} 張拍立得`);
      }
    };

    // -------------------------------------------------------------------------
    // ✏️ 6. 批次標價 & 場地日期綜合編輯彈窗 (#batchEditCardsModal)
    // -------------------------------------------------------------------------
    function ensureBatchEditModalExists() {
      if (document.getElementById('batchEditCardsModal')) return;
      const div = document.createElement('div');
      div.innerHTML = `
        <div id="batchEditCardsModal" class="hidden fixed inset-0 z-[122] bg-black/80 flex items-center justify-center p-3 overflow-y-auto">
          <div id="batchEditCardsModalBody" class="bg-[#FFF9FB] w-full max-w-md rounded-3xl neo-box p-4 space-y-3 max-h-[92vh] overflow-y-auto text-zinc-900"></div>
        </div>
      `;
      document.body.appendChild(div);
    }

    window.openBatchEditModal = function(focusSection = 'price') {
      const selectedCards = cards.filter(c => binderSelectedIdSet.has(String(c.id)));
      if (selectedCards.length === 0) return;

      ensureBatchEditModalExists();
      batchEditPriceMode = 'keep';
      batchEditBackColor = '';
      batchEditFavMode = 'keep';
      batchMatchedLat = null;
      batchMatchedLng = null;

      const uniqueMembers = [...new Set(cards.map(c => (c.member || '').trim()).filter(Boolean))];
      const venueMap = getKnownVenueCoordsMap();
      const allVenueNames = [...new Set(cards.map(c => (c.locationName || '').trim()).filter(Boolean))];
      const selectedDates = [...new Set(selectedCards.map(c => c.date).filter(Boolean))].slice(0, 4);
      const presetColors = ['#60A5FA', '#FF5C8A', '#FBBF24', '#34D399', '#A78BFA', '#F87171', '#FFFDF9', '#272228'];

      const body = document.getElementById('batchEditCardsModalBody');
      body.innerHTML = `
        <datalist id="batchVenueSuggestions">
          ${allVenueNames.map(v => `<option value="${escBatchHtml(v)}"></option>`).join('')}
        </datalist>
        <datalist id="batchMemberSuggestions">
          ${uniqueMembers.map(m => `<option value="${escBatchHtml(m)}"></option>`).join('')}
        </datalist>

        <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
          <div class="flex items-center gap-1.5">
            <span class="text-xl">✏️</span>
            <div>
              <h3 class="font-black text-base leading-tight">批次標價 & 編輯 (${selectedCards.length} 張)</h3>
              <p class="text-[10px] text-zinc-500 font-bold">只需填寫想改嘅欄位，留空項目會保持原狀 ✨</p>
            </div>
          </div>
          <button type="button" onclick="closeBatchEditModal()" class="w-8 h-8 rounded-full bg-pink-100 neo-btn font-black text-sm shrink-0">✕</button>
        </div>

        <!-- 區塊 1：💰 特典券批次標價 -->
        <div id="batchSec_price" class="rounded-2xl border-2 border-cheki-dark bg-amber-50/80 p-3 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-black text-zinc-900">💰 1. 批次設定特典券單價</span>
            <span id="batchPriceStatePill" class="px-2 py-0.5 rounded-full bg-zinc-200 text-zinc-600 text-[10px] font-black">保持不變</span>
          </div>

          <div class="flex items-center gap-1.5">
            <select id="batchPriceCurrency" onchange="onBatchPriceManualInput()" class="px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark bg-white text-xs font-black shrink-0">
              <option value="JPY">¥ 日圓 (JPY)</option>
              <option value="HKD">HK$ 港幣</option>
            </select>
            <input id="batchPriceInput" type="number" min="0" step="1" oninput="onBatchPriceManualInput()" placeholder="輸入單價（留空不修改）" class="flex-1 min-w-0 px-3 py-1.5 rounded-xl border-2 border-cheki-dark bg-white text-xs font-black">
          </div>

          <div class="flex items-center gap-1 overflow-x-auto no-scrollbar pt-0.5">
            <button type="button" onclick="setBatchQuickPrice(0, 'JPY')" class="px-2 py-0.5 rounded-full bg-emerald-100 border border-cheki-dark text-[10px] font-black text-emerald-900 shrink-0">🎁 免費 0</button>
            <button type="button" onclick="setBatchQuickPrice(1000, 'JPY')" class="px-2 py-0.5 rounded-full bg-white border border-cheki-dark text-[10px] font-black shrink-0">¥1,000</button>
            <button type="button" onclick="setBatchQuickPrice(1500, 'JPY')" class="px-2 py-0.5 rounded-full bg-white border border-cheki-dark text-[10px] font-black shrink-0">¥1,500</button>
            <button type="button" onclick="setBatchQuickPrice(2000, 'JPY')" class="px-2 py-0.5 rounded-full bg-sky-100 border border-cheki-dark text-[10px] font-black text-blue-900 shrink-0">¥2,000</button>
            <button type="button" onclick="setBatchQuickPrice(2500, 'JPY')" class="px-2 py-0.5 rounded-full bg-white border border-cheki-dark text-[10px] font-black shrink-0">¥2,500</button>
            <button type="button" onclick="setBatchQuickPrice(3000, 'JPY')" class="px-2 py-0.5 rounded-full bg-pink-100 border border-cheki-dark text-[10px] font-black text-pink-900 shrink-0">¥3,000</button>
            <button type="button" onclick="setBatchQuickPrice(100, 'HKD')" class="px-2 py-0.5 rounded-full bg-amber-100 border border-cheki-dark text-[10px] font-black text-amber-900 shrink-0">HK$100</button>
          </div>

          <div class="flex items-center justify-between pt-0.5 text-[10px] font-black">
            <button type="button" onclick="setBatchPriceClearMode()" class="text-rose-700 underline">🧹 清除單獨標價（恢復跟預設規則估算）</button>
            <button type="button" onclick="resetBatchPriceKeep()" class="text-zinc-500">↺ 不改標價</button>
          </div>
        </div>

        <!-- 區塊 2：📍 批次改場地與 📅 拍攝日期 -->
        <div id="batchSec_venue" class="rounded-2xl border-2 border-cheki-dark bg-sky-50/80 p-3 space-y-2.5">
          <div class="space-y-1.5">
            <div class="flex items-center justify-between">
              <label class="text-xs font-black text-zinc-900">📍 2. 批次改參戰場地（自動匹配地圖座標）</label>
              <label class="flex items-center gap-1 text-[10px] font-black text-rose-700 cursor-pointer">
                <input id="batchClearVenueCb" type="checkbox" onchange="onBatchVenueInputChange()" class="w-3.5 h-3.5 accent-rose-600 rounded">
                <span>清空場地</span>
              </label>
            </div>
            <div class="flex items-center gap-1.5">
              <input id="batchVenueInput" list="batchVenueSuggestions" type="text" oninput="onBatchVenueInputChange()" placeholder="輸入或選擇歷史場地（留空不修改）" class="flex-1 min-w-0 px-3 py-1.5 rounded-xl border-2 border-cheki-dark bg-white text-xs font-bold">
              <button type="button" onclick="searchVenueCoordsForBatch()" class="px-2.5 py-1.5 rounded-xl bg-blue-500 text-white neo-btn text-[11px] font-black shrink-0" title="上網查詢新場地的地圖經緯度">
                🔍 查座標
              </button>
            </div>
            ${allVenueNames.length > 0 ? `
              <div class="flex items-center gap-1 overflow-x-auto no-scrollbar">
                ${allVenueNames.slice(0, 6).map(v => `
                  <button type="button" onclick="pickBatchQuickVenue('${escJsAttr(v)}')" class="px-2 py-0.5 rounded-full bg-white border border-zinc-300 text-[10px] font-bold text-zinc-700 shrink-0">📍 ${escBatchHtml(v)}</button>
                `).join('')}
              </div>
            ` : ''}
            <p id="batchVenueCoordHint" class="text-[10px] font-bold text-zinc-500 hidden"></p>
          </div>

          <div class="border-t border-sky-200/80 pt-2 space-y-1.5">
            <div class="flex items-center justify-between">
              <label class="text-xs font-black text-zinc-900">📅 3. 批次改拍攝日期</label>
              <button type="button" onclick="document.getElementById('batchDateInput').value='';updateBatchSummaryBanner();" class="text-[10px] font-black text-zinc-500">↺ 留空不改</button>
            </div>
            <input id="batchDateInput" type="date" onchange="updateBatchSummaryBanner()" class="w-full px-3 py-1.5 rounded-xl border-2 border-cheki-dark bg-white text-xs font-black">
            ${selectedDates.length > 0 ? `
              <div class="flex items-center gap-1 overflow-x-auto no-scrollbar">
                <span class="text-[10px] font-bold text-zinc-400 shrink-0">快捷日期：</span>
                ${selectedDates.map(d => `
                  <button type="button" onclick="document.getElementById('batchDateInput').value='${escJsAttr(d)}';updateBatchSummaryBanner();" class="px-2 py-0.5 rounded-full bg-white border border-zinc-300 text-[10px] font-black text-blue-800 shrink-0">${escBatchHtml(d)}</button>
                `).join('')}
              </div>
            ` : ''}
          </div>
        </div>

        <!-- 區塊 3：👑 成員 / 🎨 背面顏色 / ⭐ 最愛 / 📁 加入相簿 -->
        <div id="batchSec_more" class="rounded-2xl border-2 border-cheki-dark bg-white p-3 space-y-2.5">
          <span class="text-xs font-black text-zinc-900 block">🎨 4. 成員名稱 / 背面應援色 / 相簿 / 標籤（選填）</span>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="text-[10px] font-black text-zinc-500 block mb-1">👑 統一改成員名</label>
              <input id="batchMemberInput" list="batchMemberSuggestions" type="text" oninput="updateBatchSummaryBanner()" placeholder="留空不修改" class="w-full px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark bg-zinc-50 text-xs font-bold">
            </div>
            <div>
              <label class="text-[10px] font-black text-zinc-500 block mb-1">📁 批次加入相簿</label>
              <select id="batchAddAlbumSelect" onchange="updateBatchSummaryBanner()" class="w-full px-2 py-1.5 rounded-xl border-2 border-cheki-dark bg-zinc-50 text-xs font-black">
                <option value="">（不變更相簿）</option>
                ${(albums || []).map(a => `<option value="${escBatchHtml(a)}">➕ 加入：${escBatchHtml(a)}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="text-[10px] font-black text-zinc-500 block mb-1">✍️ 簽名標籤</label>
              <select id="batchSignTagSelect" onchange="updateBatchSummaryBanner()" class="w-full px-2 py-1.5 rounded-xl border-2 border-cheki-dark bg-zinc-50 text-xs font-black">
                <option value="keep">（保持原狀）</option>
                <option value="signed">✍️ 設為「有簽名」</option>
                <option value="unsigned">📄 設為「無簽名」</option>
              </select>
            </div>
            <div>
              <label class="text-[10px] font-black text-zinc-500 block mb-1">⭐ 最愛星號</label>
              <select id="batchFavSelect" onchange="batchEditFavMode=this.value;updateBatchSummaryBanner();" class="w-full px-2 py-1.5 rounded-xl border-2 border-cheki-dark bg-zinc-50 text-xs font-black">
                <option value="keep">（保持原狀）</option>
                <option value="fav">⭐ 全部設為最愛</option>
                <option value="unfav">☆ 取消最愛</option>
              </select>
            </div>
          </div>

          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="text-[10px] font-black text-zinc-500">🎨 統一更換背面應援色</label>
              <button type="button" onclick="pickBatchBackColor('')" class="text-[10px] font-black text-zinc-400">↺ 不改顏色</button>
            </div>
            <div class="flex items-center gap-1.5 flex-wrap">
              ${presetColors.map(col => `
                <button type="button" onclick="pickBatchBackColor('${col}')" data-bcol="${col}" class="batch-col-swatch w-7 h-7 rounded-full border-2 border-cheki-dark shadow-sm transition" style="background:${col}"></button>
              `).join('')}
              <input type="color" onchange="pickBatchBackColor(this.value)" class="w-7 h-7 rounded-lg border-2 border-cheki-dark cursor-pointer bg-white p-0.5">
            </div>
          </div>
        </div>

        <!-- 修改預覽摘要與儲存掣 -->
        <div class="rounded-2xl bg-zinc-100 border border-zinc-300 px-3 py-2 text-[11px] font-black text-zinc-700" id="batchChangesSummaryText">
          尚未輸入修改項目（留空欄位會保持原狀）
        </div>

        <button type="button" onclick="applyBatchEditToSelectedCards()" class="w-full py-3 rounded-2xl bg-cheki-accent text-white neo-btn font-black text-sm flex items-center justify-center gap-1.5 active:scale-95">
          💾 套用修改至 ${selectedCards.length} 張拍立得
        </button>
      `;

      document.getElementById('batchEditCardsModal').classList.remove('hidden');

      setTimeout(() => {
        const targetSec = document.getElementById('batchSec_' + focusSection);
        if (targetSec) targetSec.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);
    };

    window.closeBatchEditModal = function() {
      document.getElementById('batchEditCardsModal')?.classList.add('hidden');
    };

    window.setBatchQuickPrice = function(amount, currency) {
      const curEl = document.getElementById('batchPriceCurrency');
      const amtEl = document.getElementById('batchPriceInput');
      if (curEl) curEl.value = currency;
      if (amtEl) amtEl.value = String(amount);
      batchEditPriceMode = 'set';
      updateBatchPricePillUI();
      updateBatchSummaryBanner();
    };

    window.onBatchPriceManualInput = function() {
      const val = (document.getElementById('batchPriceInput')?.value ?? '').trim();
      batchEditPriceMode = val !== '' ? 'set' : 'keep';
      updateBatchPricePillUI();
      updateBatchSummaryBanner();
    };

    window.setBatchPriceClearMode = function() {
      const amtEl = document.getElementById('batchPriceInput');
      if (amtEl) amtEl.value = '';
      batchEditPriceMode = 'clear';
      updateBatchPricePillUI();
      updateBatchSummaryBanner();
    };

    window.resetBatchPriceKeep = function() {
      const amtEl = document.getElementById('batchPriceInput');
      if (amtEl) amtEl.value = '';
      batchEditPriceMode = 'keep';
      updateBatchPricePillUI();
      updateBatchSummaryBanner();
    };

    function updateBatchPricePillUI() {
      const pill = document.getElementById('batchPriceStatePill');
      if (!pill) return;
      if (batchEditPriceMode === 'set') {
        const cur = document.getElementById('batchPriceCurrency')?.value || 'JPY';
        const amt = document.getElementById('batchPriceInput')?.value || '0';
        pill.className = 'px-2 py-0.5 rounded-full bg-emerald-200 text-emerald-900 border border-emerald-500 text-[10px] font-black';
        pill.textContent = `將設為 ${cur === 'HKD' ? 'HK$' : '¥'}${Number(amt).toLocaleString()}`;
      } else if (batchEditPriceMode === 'clear') {
        pill.className = 'px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-400 text-[10px] font-black';
        pill.textContent = '將清除單獨標價';
      } else {
        pill.className = 'px-2 py-0.5 rounded-full bg-zinc-200 text-zinc-600 text-[10px] font-black';
        pill.textContent = '保持不變';
      }
    }

    window.pickBatchQuickVenue = function(vName) {
      const inp = document.getElementById('batchVenueInput');
      const clearCb = document.getElementById('batchClearVenueCb');
      if (clearCb) clearCb.checked = false;
      if (inp) inp.value = vName;
      window.onBatchVenueInputChange();
    };

    window.onBatchVenueInputChange = function() {
      const clearCb = document.getElementById('batchClearVenueCb');
      const inp = document.getElementById('batchVenueInput');
      const hint = document.getElementById('batchVenueCoordHint');
      if (!inp || !hint) return;

      if (clearCb && clearCb.checked) {
        inp.disabled = true;
        batchMatchedLat = null;
        batchMatchedLng = null;
        hint.classList.remove('hidden');
        hint.textContent = '🧹 將清空所選相片的場地名稱與座標';
        updateBatchSummaryBanner();
        return;
      }

      inp.disabled = false;
      const val = inp.value.trim();
      if (!val) {
        batchMatchedLat = null;
        batchMatchedLng = null;
        hint.classList.add('hidden');
        updateBatchSummaryBanner();
        return;
      }

      const knownMap = getKnownVenueCoordsMap();
      if (knownMap.has(val)) {
        const coords = knownMap.get(val);
        batchMatchedLat = coords.lat;
        batchMatchedLng = coords.lng;
        hint.classList.remove('hidden');
        hint.className = 'text-[10px] font-black text-emerald-700';
        hint.textContent = `🗺️ 已自動匹配歷史地圖座標 (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`;
      } else {
        batchMatchedLat = null;
        batchMatchedLng = null;
        hint.classList.remove('hidden');
        hint.className = 'text-[10px] font-bold text-zinc-500';
        hint.textContent = '💡 如需同步顯示於足跡地圖，可點右側「🔍 查座標」自動定位';
      }
      updateBatchSummaryBanner();
    };

    window.searchVenueCoordsForBatch = async function() {
      const inp = document.getElementById('batchVenueInput');
      const hint = document.getElementById('batchVenueCoordHint');
      const q = (inp?.value || '').trim();
      if (!q) {
        alert('請先輸入場地或地標名稱（例如：ららぽーと豊洲 或 東京ドーム）！');
        return;
      }
      if (hint) {
        hint.classList.remove('hidden');
        hint.className = 'text-[10px] font-black text-blue-600';
        hint.textContent = '⏳ 正在搜尋地標經緯度...';
      }
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`);
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          batchMatchedLat = parseFloat(data[0].lat);
          batchMatchedLng = parseFloat(data[0].lon);
          if (hint) {
            hint.className = 'text-[10px] font-black text-emerald-700';
            hint.textContent = `✅ 已鎖定座標 (${batchMatchedLat.toFixed(4)}, ${batchMatchedLng.toFixed(4)}) · 足跡地圖將自動同步！`;
          }
          updateBatchSummaryBanner();
        } else if (hint) {
          hint.className = 'text-[10px] font-bold text-amber-700';
          hint.textContent = '⚠️ 未找到精確座標，仍會正常儲存場地名稱';
        }
      } catch (_) {
        if (hint) {
          hint.className = 'text-[10px] font-bold text-rose-600';
          hint.textContent = '⚠️ 無法連線查詢座標，仍會正常儲存場地名稱';
        }
      }
    };

    window.pickBatchBackColor = function(col) {
      batchEditBackColor = col ? col.toUpperCase() : '';
      document.querySelectorAll('.batch-col-swatch').forEach(btn => {
        const active = (btn.dataset.bcol || '').toUpperCase() === batchEditBackColor && batchEditBackColor !== '';
        btn.style.outline = active ? '3px solid #FF5C8A' : 'none';
        btn.style.outlineOffset = '2px';
      });
      updateBatchSummaryBanner();
    };

    function updateBatchSummaryBanner() {
      const banner = document.getElementById('batchChangesSummaryText');
      if (!banner) return;

      const changes = [];
      if (batchEditPriceMode === 'set') {
        const cur = document.getElementById('batchPriceCurrency')?.value || 'JPY';
        const amt = Number(document.getElementById('batchPriceInput')?.value || 0);
        changes.push(`💰 標價 ${cur === 'HKD' ? 'HK$' : '¥'}${amt.toLocaleString()}`);
      } else if (batchEditPriceMode === 'clear') {
        changes.push('🧹 恢復預設估算價');
      }

      const clearVenue = Boolean(document.getElementById('batchClearVenueCb')?.checked);
      const venueVal = (document.getElementById('batchVenueInput')?.value || '').trim();
      if (clearVenue) changes.push('🧹 清空場地');
      else if (venueVal) changes.push(`📍 場地「${venueVal}」`);

      const dateVal = (document.getElementById('batchDateInput')?.value || '').trim();
      if (dateVal) changes.push(`📅 日期 ${dateVal}`);

      const memberVal = (document.getElementById('batchMemberInput')?.value || '').trim();
      if (memberVal) changes.push(`👑 成員「${memberVal}」`);

      const albVal = document.getElementById('batchAddAlbumSelect')?.value || '';
      if (albVal) changes.push(`📁 加入「${albVal}」`);

      const signVal = document.getElementById('batchSignTagSelect')?.value || 'keep';
      if (signVal === 'signed') changes.push('✍️ 有簽名');
      else if (signVal === 'unsigned') changes.push('📄 無簽名');

      if (batchEditFavMode === 'fav') changes.push('⭐ 設為最愛');
      else if (batchEditFavMode === 'unfav') changes.push('☆ 取消最愛');

      if (batchEditBackColor) changes.push(`🎨 背面色 ${batchEditBackColor}`);

      banner.textContent = changes.length > 0
        ? `即將更新：${changes.join(' · ')}`
        : '尚未輸入修改項目（留空欄位會保持原狀）';
    }

    // 7. 執行批次寫入儲存
    window.applyBatchEditToSelectedCards = async function() {
      const selectedCards = cards.filter(c => binderSelectedIdSet.has(String(c.id)));
      if (selectedCards.length === 0) return;

      const priceCur = document.getElementById('batchPriceCurrency')?.value || 'JPY';
      const priceRaw = (document.getElementById('batchPriceInput')?.value ?? '').trim();
      const priceNum = Number(priceRaw);

      const clearVenue = Boolean(document.getElementById('batchClearVenueCb')?.checked);
      const venueVal = (document.getElementById('batchVenueInput')?.value || '').trim();
      const dateVal = (document.getElementById('batchDateInput')?.value || '').trim();
      const memberVal = (document.getElementById('batchMemberInput')?.value || '').trim();
      const addAlbumVal = document.getElementById('batchAddAlbumSelect')?.value || '';
      const signTagVal = document.getElementById('batchSignTagSelect')?.value || 'keep';

      const hasAnyChange =
        batchEditPriceMode !== 'keep' ||
        clearVenue ||
        Boolean(venueVal) ||
        Boolean(dateVal) ||
        Boolean(memberVal) ||
        Boolean(addAlbumVal) ||
        signTagVal !== 'keep' ||
        batchEditFavMode !== 'keep' ||
        Boolean(batchEditBackColor);

      if (!hasAnyChange) {
        alert('請至少填寫或選擇一項要批次修改的內容！');
        return;
      }

      const hasLedger = typeof oshiBudgetState !== 'undefined' && oshiBudgetState;
      if (hasLedger && !oshiBudgetState.cardPrices) oshiBudgetState.cardPrices = {};

      selectedCards.forEach(c => {
        const cid = String(c.id);

        // 1. 標價更新
        if (batchEditPriceMode === 'set' && priceRaw !== '' && !Number.isNaN(priceNum) && priceNum >= 0) {
          c.priceAmount = priceNum;
          c.priceCurrency = priceCur;
          if (hasLedger) oshiBudgetState.cardPrices[cid] = { amount: priceNum, currency: priceCur };
        } else if (batchEditPriceMode === 'clear') {
          delete c.priceAmount;
          delete c.priceCurrency;
          if (hasLedger) delete oshiBudgetState.cardPrices[cid];
        }

        // 2. 場地與地圖座標更新
        if (clearVenue) {
          c.locationName = '';
          c.lat = null;
          c.lng = null;
        } else if (venueVal) {
          c.locationName = venueVal;
          if (typeof batchMatchedLat === 'number' && typeof batchMatchedLng === 'number' && !Number.isNaN(batchMatchedLat)) {
            c.lat = batchMatchedLat;
            c.lng = batchMatchedLng;
          }
        }

        // 3. 日期更新
        if (dateVal) {
          c.date = dateVal;
        }

        // 4. 成員名稱更新
        if (memberVal) {
          c.member = memberVal;
        }

        // 5. 加入相簿
        if (addAlbumVal) {
          const curAlbs = typeof getCardAlbums === 'function' ? new Set(getCardAlbums(c)) : new Set(c.albums || [c.album || '預設相簿']);
          curAlbs.add(addAlbumVal);
          if (typeof setCardAlbums === 'function') setCardAlbums(c, [...curAlbs]);
          else c.albums = [...curAlbs];
        }

        // 6. 有簽 / 無簽標籤更新
        if (signTagVal === 'signed' || signTagVal === 'unsigned') {
          const tSet = new Set(Array.isArray(c.chekiTags) ? c.chekiTags : []);
          tSet.delete('signed');
          tSet.delete('unsigned');
          tSet.add(signTagVal);
          c.chekiTags = [...tSet];
        }

        // 7. 最愛狀態更新
        if (batchEditFavMode === 'fav') c.fav = true;
        else if (batchEditFavMode === 'unfav') c.fav = false;

        // 8. 背面應援色更新
        if (batchEditBackColor) {
          c.backColor = batchEditBackColor;
        }
      });

      if (typeof window.saveCardsBatchToDB === 'function') {
        await window.saveCardsBatchToDB(selectedCards);
      } else {
        for (const sc of selectedCards) await saveCardToDB(sc);
      }

      if (hasLedger && typeof saveOshiBudgetState === 'function') {
        saveOshiBudgetState();
      }
      if (typeof syncFastCacheToLocalStorage === 'function') {
        syncFastCacheToLocalStorage();
      }

      closeBatchEditModal();
      updateHeaderStats();
      renderBinder(true);
      renderBinderMultiSelectTopBar();
      renderBinderBatchFloatingDock();
      syncAllBinderSlotsSelectionVisual();

      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(15);
      if (typeof window.showChekiToast === 'function') {
        window.showChekiToast(`✅ 已成功批次更新 ${selectedCards.length} 張拍立得！`, 3500);
      }
    };

    // -------------------------------------------------------------------------
    // 🚀 初始化掛載：攔截卡冊點擊、無限滾動自動補齊打勾徽章與分頁切換連動
    // -------------------------------------------------------------------------
    function initBinderMultiSelectBatchPlugin() {
      ensureBinderMultiSelectTopBar();
      ensureBinderBatchFloatingDock();

      const grid = document.getElementById('binderGrid');
      if (grid && !grid._boundBatchMultiSelect) {
        grid._boundBatchMultiSelect = true;

        // Capture 階段攔截點擊：多選模式開啟時，點卡片改為打勾而不彈出大圖
        grid.addEventListener('click', (e) => {
          if (!binderMultiSelectActive) return;
          const slot = e.target.closest('.cheki-pocket-slot');
          if (!slot) return;

          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();

          const cid = String(slot.dataset.cardId || '');
          if (!cid) return;

          if (binderSelectedIdSet.has(cid)) {
            binderSelectedIdSet.delete(cid);
          } else {
            binderSelectedIdSet.add(cid);
            lastTappedBinderCardId = cid;
          }

          if (typeof window.triggerHaptic === 'function') window.triggerHaptic(8);
          updateSingleSlotSelectionVisual(slot);
          renderBinderMultiSelectTopBar();
          renderBinderBatchFloatingDock();
        }, true);

        // 監聽卡冊無限滾動載入新批次相片，自動補上打勾圓圈與單價標籤
        if ('MutationObserver' in window) {
          const observer = new MutationObserver(() => {
            if (binderMultiSelectActive) {
              syncAllBinderSlotsSelectionVisual();
            }
            renderBinderMultiSelectTopBar();
          });
          observer.observe(grid, { childList: true });
        }
      }

      // 包裹 renderBinder 確保篩選切換後保留多選控制列
      const origRenderBinder = window.renderBinder;
      if (typeof origRenderBinder === 'function' && !origRenderBinder._wrappedMultiSelectBar) {
        window.renderBinder = function() {
          const res = origRenderBinder.apply(this, arguments);
          ensureBinderMultiSelectTopBar();
          if (binderMultiSelectActive) {
            syncAllBinderSlotsSelectionVisual();
            renderBinderBatchFloatingDock();
          }
          return res;
        };
        window.renderBinder._wrappedMultiSelectBar = true;
      }

      // 切換分頁時自動收起底部批次浮動列，避免遮擋桌布或統計畫面
      const origSwitchTab = window.switchTab;
      if (typeof origSwitchTab === 'function' && !origSwitchTab._wrappedMultiSelectDock) {
        window.switchTab = function(tab) {
          const res = origSwitchTab.apply(this, arguments);
          renderBinderBatchFloatingDock();
          if (tab === 'binder') {
            ensureBinderMultiSelectTopBar();
          }
          return res;
        };
        window.switchTab._wrappedMultiSelectDock = true;
      }
    }

    window.ChekiBootstrap.register('binderMultiSelectBatch', 760, initBinderMultiSelectBatchPlugin);
// =========================================================================
    // 🧰 頂部導覽列減法收納模組 (Header Consolidation & More Tools Popover)
    // 只保留「⏳ 倒數」與「🔍 搜尋」，將「📦 備份 / 💰 帳本 / 💫 抽卡 / 🎨 主題」收進選單
    // =========================================================================
    (function injectHeaderCleanCssImmediately() {
      if (document.getElementById('chekiHeaderConsolidateStyle')) return;
      const st = document.createElement('style');
      st.id = 'chekiHeaderConsolidateStyle';
      st.textContent = `
        #topOshiLedgerBtn,
        #topLuckyGachaBtn,
        #topOshiThemeBtn,
        header button[onclick*="openBackupModal"],
        .cheki-folded-header-btn {
          display: none !important;
        }
        @keyframes chekiPopoverIn {
          from { opacity: 0; transform: translateY(-6px) scale(0.96); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        .cheki-popover-anim {
          animation: chekiPopoverIn 0.16s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
      `;
      document.head.appendChild(st);
    })();

    function findFoldedHeaderButtons() {
      const searchBtn = document.getElementById('topSearchBtn') ||
        document.querySelector('header button[onclick*="Search"], header button[onclick*="search"]');
      const headerEl = searchBtn?.closest('header') || document.querySelector('header');
      const allHeaderBtns = headerEl ? [...headerEl.querySelectorAll('button')] : [];

      const backupBtn = document.getElementById('topBackupBtn') ||
        headerEl?.querySelector('button[onclick*="openBackupModal"]') ||
        allHeaderBtns.find(b => (b.textContent || '').includes('📦'));

      const ledgerBtn = document.getElementById('topOshiLedgerBtn') ||
        allHeaderBtns.find(b => b.id !== 'topMoreToolsBtn' && (b.textContent || '').includes('💰'));

      const gachaBtn = document.getElementById('topLuckyGachaBtn') ||
        allHeaderBtns.find(b => b.id !== 'topMoreToolsBtn' && (b.textContent || '').includes('💫'));

      const themeBtn = document.getElementById('topOshiThemeBtn') ||
        headerEl?.querySelector('button[onclick*="Theme"], button[onclick*="theme"]') ||
        allHeaderBtns.find(b => b.id !== 'topMoreToolsBtn' && (b.textContent || '').includes('🎨'));

      return { headerEl, searchBtn, backupBtn, ledgerBtn, gachaBtn, themeBtn };
    }

    function ensureTopMoreToolsPopoverExists() {
      if (document.getElementById('topMoreToolsModalWrap')) return;
      const wrap = document.createElement('div');
      wrap.id = 'topMoreToolsModalWrap';
      wrap.className = 'hidden fixed inset-0 z-[125]';
      wrap.innerHTML = `
        <div onclick="closeTopMoreToolsMenu()" class="absolute inset-0 bg-black/20 backdrop-blur-[1px]"></div>
        <div id="topMoreToolsCard" class="cheki-popover-anim fixed top-16 right-3 w-72 max-w-[calc(100vw-1.5rem)] bg-[#FFF9FB] text-zinc-900 rounded-3xl neo-box p-3 space-y-2.5 shadow-2xl">
          <div class="flex items-center justify-between border-b-2 border-cheki-dark pb-1.5 px-0.5">
            <span data-i18n="more.title" class="text-xs font-black text-zinc-800">🧰 更多應援工具與設定</span>
            <button type="button" onclick="closeTopMoreToolsMenu()" class="w-6 h-6 rounded-full bg-pink-100 border border-cheki-dark text-[11px] font-black leading-none flex items-center justify-center">✕</button>
          </div>

          <p data-i18n="lang.label" class="text-[10.5px] font-black text-zinc-700 px-0.5 -mb-0.5">🌐 介面語言 / 言語 / Language</p>
          <div class="grid grid-cols-3 gap-1.5" id="moreToolsLangSwitcher">
            <button type="button" data-lang-pill="zh-Hant" onclick="window.setChekiLanguage?.('zh-Hant')" class="py-1 rounded-xl border-2 border-cheki-dark text-[10.5px] font-black transition ${(window.ChekiI18n?.getLang?.() || 'zh-Hant') === 'zh-Hant' ? 'bg-cheki-accent text-white' : 'bg-white text-zinc-700'}">繁中</button>
            <button type="button" data-lang-pill="ja" onclick="window.setChekiLanguage?.('ja')" class="py-1 rounded-xl border-2 border-cheki-dark text-[10.5px] font-black transition ${window.ChekiI18n?.getLang?.() === 'ja' ? 'bg-cheki-accent text-white' : 'bg-white text-zinc-700'}">日本語</button>
            <button type="button" data-lang-pill="en" onclick="window.setChekiLanguage?.('en')" class="py-1 rounded-xl border-2 border-cheki-dark text-[10.5px] font-black transition ${window.ChekiI18n?.getLang?.() === 'en' ? 'bg-cheki-accent text-white' : 'bg-white text-zinc-700'}">English</button>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <button type="button" onclick="triggerHeaderFoldedTool('theme')" class="p-2.5 rounded-2xl bg-pink-100/90 hover:bg-pink-200/80 neo-btn text-left space-y-0.5 active:scale-95 transition">
              <div class="text-lg leading-none">🎨</div>
              <div data-i18n="more.themeTitle" class="font-black text-xs text-zinc-900 pt-0.5">應援主題色</div>
              <div data-i18n="more.themeSub" class="text-[10px] font-bold text-zinc-600 leading-tight">切換色系・深色模式</div>
            </button>

            <button type="button" onclick="triggerHeaderFoldedTool('gacha')" class="p-2.5 rounded-2xl bg-gradient-to-br from-amber-100 via-pink-100 to-sky-100 neo-btn text-left space-y-0.5 active:scale-95 transition">
              <div class="text-lg leading-none">💫</div>
              <div data-i18n="more.gachaTitle" class="font-black text-xs text-zinc-900 pt-0.5">幸運抽卡機</div>
              <div data-i18n="more.gachaSub" class="text-[10px] font-bold text-zinc-600 leading-tight">每日命定相片運勢</div>
            </button>

            <button type="button" onclick="triggerHeaderFoldedTool('ledger')" class="p-2.5 rounded-2xl bg-amber-100/90 hover:bg-amber-200/80 neo-btn text-left space-y-0.5 active:scale-95 transition">
              <div class="text-lg leading-none">💰</div>
              <div data-i18n="more.ledgerTitle" class="font-black text-xs text-zinc-900 pt-0.5">應援開支帳本</div>
              <div data-i18n="more.ledgerSub" class="text-[10px] font-bold text-zinc-600 leading-tight">特典券・門票雙幣記帳</div>
            </button>

            <button type="button" onclick="triggerHeaderFoldedTool('backup')" class="p-2.5 rounded-2xl bg-emerald-100/90 hover:bg-emerald-200/80 neo-btn text-left space-y-0.5 relative active:scale-95 transition">
              <span id="menuBackupWarnBadge" data-i18n="more.unbacked" class="hidden absolute top-2 right-2 px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[9px] font-black">未備份</span>
              <div class="text-lg leading-none">📦</div>
              <div data-i18n="more.backupTitle" class="font-black text-xs text-zinc-900 pt-0.5">備份與設定</div>
              <div data-i18n="more.backupSub" class="text-[10px] font-bold text-zinc-600 leading-tight">本機保護・個人檔案</div>
            </button>
          </div>

          <button type="button" id="menuQuickCloudSyncBtn" data-i18n="more.cloudBtn" onclick="triggerHeaderFoldedTool('cloud')" class="w-full py-2 px-3 rounded-2xl bg-gradient-to-r from-sky-400 to-blue-500 text-white neo-btn font-black text-xs flex items-center justify-center gap-1.5 active:scale-95 transition">
            ☁️ Google Drive 雲端增量備份
          </button>
        </div>
      `;
      document.body.appendChild(wrap);
    }

    function updateMoreToolsBadgeState() {
      const hasBackup = Boolean(localStorage.getItem('cheki_last_backup_at') || localStorage.getItem('cheki_last_cloud_sync'));
      const dot = document.getElementById('topMoreToolsBadgeDot');
      if (dot) dot.classList.toggle('hidden', hasBackup || (typeof cards !== 'undefined' && cards.length === 0));

      const menuWarn = document.getElementById('menuBackupWarnBadge');
      if (menuWarn) menuWarn.classList.toggle('hidden', hasBackup || (typeof cards !== 'undefined' && cards.length === 0));

      const cloudQuick = document.getElementById('menuQuickCloudSyncBtn');
      if (cloudQuick) {
        cloudQuick.classList.toggle('hidden', typeof window.openCloudSyncModal !== 'function');
      }
    }

    window.toggleTopMoreToolsMenu = function(e) {
      if (e) e.stopPropagation();
      if (typeof window.closeQuickLangPopover === 'function') window.closeQuickLangPopover();
      ensureTopMoreToolsPopoverExists();
      const wrap = document.getElementById('topMoreToolsModalWrap');
      if (!wrap) return;

      const willOpen = wrap.classList.contains('hidden');
      if (!willOpen) {
        wrap.classList.add('hidden');
        return;
      }
      if (window.ChekiI18n && typeof window.ChekiI18n.applyDom === 'function') {
        window.ChekiI18n.applyDom();
      }

      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(8);
      updateMoreToolsBadgeState();

      // 自動對齊頂部導覽列下方高度
      const moreBtn = document.getElementById('topMoreToolsBtn');
      const card = document.getElementById('topMoreToolsCard');
      if (moreBtn && card) {
        const rect = moreBtn.getBoundingClientRect();
        card.style.top = `${Math.max(52, Math.round(rect.bottom + 8))}px`;
      }

      wrap.classList.remove('hidden');
    };

    window.closeTopMoreToolsMenu = function() {
      document.getElementById('topMoreToolsModalWrap')?.classList.add('hidden');
    };

    window.triggerHeaderFoldedTool = function(toolKey) {
      window.closeTopMoreToolsMenu();
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(10);

      const { backupBtn, ledgerBtn, gachaBtn, themeBtn } = findFoldedHeaderButtons();
      const moreBtn = document.getElementById('topMoreToolsBtn');

      // 若原按鈕彈窗依賴按鈕座標定位，將座標代理至「🧰」按鈕位置
      [backupBtn, ledgerBtn, gachaBtn, themeBtn].forEach(b => {
        if (b && moreBtn && !b._proxiedRect) {
          b.getBoundingClientRect = () => moreBtn.getBoundingClientRect();
          b._proxiedRect = true;
        }
      });

      if (toolKey === 'backup') {
        if (typeof window.openBackupModal === 'function') window.openBackupModal();
        else if (backupBtn) backupBtn.click();
      } else if (toolKey === 'ledger') {
        if (typeof window.openOshiLedgerModal === 'function') window.openOshiLedgerModal('overview');
        else if (ledgerBtn) ledgerBtn.click();
      } else if (toolKey === 'gacha') {
        if (typeof window.openLuckyGachaModal === 'function') window.openLuckyGachaModal(false);
        else if (gachaBtn) gachaBtn.click();
      } else if (toolKey === 'theme') {
        if (themeBtn) themeBtn.click();
        else if (typeof window.openOshiThemeModal === 'function') window.openOshiThemeModal();
      } else if (toolKey === 'cloud') {
        if (typeof window.openCloudSyncModal === 'function') window.openCloudSyncModal();
        else if (typeof window.openBackupModal === 'function') window.openBackupModal();
      }
    };

    function consolidateTopHeaderLayout() {
      ensureTopMoreToolsPopoverExists();
      const { headerEl, searchBtn, backupBtn, ledgerBtn, gachaBtn, themeBtn } = findFoldedHeaderButtons();
      const rightContainer = searchBtn?.parentElement || backupBtn?.parentElement;
      if (!rightContainer) return;

      // 1. 標記並隱藏 4 粒收納按鈕（保留 DOM 節點供點擊事件連動）
      [backupBtn, ledgerBtn, gachaBtn, themeBtn].forEach(btn => {
        if (btn && btn.id !== 'topMoreToolsBtn') {
          btn.classList.add('cheki-folded-header-btn');
        }
      });

      // 2. 收緊右側按鈕組間距，將倒數膠囊略為緊湊化以釋放更多空間
      rightContainer.classList.remove('gap-1.5', 'gap-2', 'gap-2.5');
      rightContainer.classList.add('gap-1', 'shrink-0');

      [...rightContainer.children].forEach(el => {
        if ((el.textContent || '').includes('⏳')) {
          el.classList.remove('px-3', 'px-3.5');
          el.classList.add('px-2', 'whitespace-nowrap');
        }
      });

      // 3. 確保左上角標題與「總計 XXX 張」容器可自由伸展顯示完整字樣
      const headerRow = rightContainer.parentElement;
      const leftBrandBox = headerRow?.firstElementChild;
      if (leftBrandBox && leftBrandBox !== rightContainer) {
        leftBrandBox.classList.add('flex-1', 'min-w-0', 'pr-1');
        leftBrandBox.querySelectorAll('[class*="max-w-"]').forEach(node => {
          [...node.classList].forEach(cls => {
            if (cls.startsWith('max-w-')) node.classList.remove(cls);
          });
        });
      }

      // 4. 在「🔍 搜尋」/「🌐 語言」右側插入單一「🧰 更多工具」按鈕
      if (!document.getElementById('topMoreToolsBtn')) {
        const moreBtn = document.createElement('button');
        moreBtn.type = 'button';
        moreBtn.id = 'topMoreToolsBtn';
        moreBtn.onclick = window.toggleTopMoreToolsMenu;
        moreBtn.className = 'w-8 h-8 rounded-2xl bg-gradient-to-br from-amber-100 via-white to-sky-100 neo-btn flex items-center justify-center text-sm shrink-0 relative active:scale-95 transition';
        moreBtn.title = '更多工具（主題 / 抽卡 / 帳本 / 備份）';
        moreBtn.innerHTML = `
          <span>🧰</span>
          <span id="topMoreToolsBadgeDot" class="hidden absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-500 border border-cheki-dark"></span>
        `;
        rightContainer.appendChild(moreBtn);
      }

      updateMoreToolsBadgeState();

      // 監聽後續動態載入按鈕，確保新掛載元件亦維持整潔
      if (!rightContainer._boundHeaderCleanObserver && 'MutationObserver' in window) {
        rightContainer._boundHeaderCleanObserver = true;
        const obs = new MutationObserver(() => {
          const latest = findFoldedHeaderButtons();
          [latest.backupBtn, latest.ledgerBtn, latest.gachaBtn, latest.themeBtn].forEach(b => {
            if (b && !b.classList.contains('cheki-folded-header-btn')) {
              b.classList.add('cheki-folded-header-btn');
            }
          });
          updateMoreToolsBadgeState();
        });
        obs.observe(rightContainer, { childList: true });
      }
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        window.closeTopMoreToolsMenu();
        if (typeof window.closeQuickLangPopover === 'function') window.closeQuickLangPopover();
      }
    });

    window.ChekiBootstrap.register('consolidateTopHeaderLayout', 800, consolidateTopHeaderLayout);
    if (window.ChekiNative?.init) window.ChekiBootstrap.register('nativeBridge', 810, () => window.ChekiNative.init());
    if (window.ChekiI18n?.applyDom) window.ChekiBootstrap.register('i18nDomApply', 820, () => window.ChekiI18n.applyDom());
    window.ChekiBootstrap.start();
