// =========================================================================
    // 🪄 AI 級拍立得「1:1 原生像素無損裁切 ＋ 原檔直通零損耗匯出 ＋ 內框獨立修圖保護罩」
    // =========================================================================
    let _preRemasterTrueOriginal = '';
    let _remasterMode = 0; // 0: 原圖 | 1: ✨ 純淨五官超清 | 2: 🔥 強效清透+去灰霧

    function updateRemasterButtonUI() {
      const btn = document.getElementById('smartRemasterBtn');
      if (!btn) return;
      btn.disabled = false;
      if (_remasterMode === 1) {
        btn.innerHTML = '✨ 已套用：純淨五官超清（再按切換「🔥 強效清透模式」）';
        btn.className = 'w-full py-2 px-3 rounded-xl bg-gradient-to-r from-sky-400 via-blue-500 to-indigo-500 text-white font-black text-xs border-2 border-white shadow-md flex items-center justify-center gap-1.5 active:scale-95 transition';
      } else if (_remasterMode === 2) {
        btn.innerHTML = '🔥 已套用：強效清透去霧（再按切換「✨ 純淨五官超清」）';
        btn.className = 'w-full py-2 px-3 rounded-xl bg-gradient-to-r from-amber-400 via-orange-400 to-rose-400 text-zinc-950 font-black text-xs border-2 border-white shadow-md flex items-center justify-center gap-1.5 active:scale-95 transition';
      } else {
        btn.innerHTML = '🪄 一鍵 AI 超清修復（只執內框人像・絕不溢出白邊）';
        btn.className = 'w-full py-2 px-3 rounded-xl bg-gradient-to-r from-emerald-400 via-teal-300 to-sky-400 text-zinc-950 font-black text-xs border-2 border-white/60 shadow-md flex items-center justify-center gap-1.5 active:scale-95 transition';
      }
    }

    // 🛠️ 關鍵修復 A：相片上限 2048px（兼顧 >600 DPI 超清畫質與低記憶體佔用），避免手機解碼超大相片 OOM 重啟瀏覽器分頁
    window.compressAndSetImage = function(dataUrl, autoOpenCropper = false) {
      const img = new Image();
      img.onload = () => {
        const maxSide = 2048;
        let w = img.naturalWidth, h = img.naturalHeight;
        let finalDataUrl = dataUrl;

        if (w > maxSide || h > maxSide) {
          if (w > h) { h = Math.round(h * (maxSide / w)); w = maxSide; }
          else { w = Math.round(w * (maxSide / h)); h = maxSide; }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, w, h);
          finalDataUrl = canvas.toDataURL('image/jpeg', 0.92);
          canvas.width = 0;
          canvas.height = 0;
        }

        _preRemasterTrueOriginal = '';
        _remasterMode = 0;
        uncroppedOriginalDataUrl = finalDataUrl;
        rawUploadDataUrl = finalDataUrl;
        currentUploadDataUrl = finalDataUrl;

        initFilterHistory({ sharpen: 0, deglare: 0, brightness: 100, contrast: 100 });
        document.getElementById('editPreviewImg').src = currentUploadDataUrl;
        document.getElementById('previewContainer').classList.remove('hidden');

        const sizeTag = document.getElementById('detectedSizeTag');
        if (sizeTag) sizeTag.textContent = `💎 超清無損畫質：${w}×${h}px`;
        updateRemasterButtonUI();

        if (autoOpenCropper) openCropperModal();
      };
      img.onerror = () => {
        const msg = typeof window.t === 'function' ? window.t('edit.photoDecodeError') : '❌ 無法讀取或解碼這張相片（檔案可能過大或格式不支援），請重試或改用內建相機。';
        if (typeof window.showChekiToast === 'function') window.showChekiToast(msg, 4000);
        else alert(msg);
      };
      img.src = dataUrl;
    };

    // 🛠️ 關鍵修復 B：點選「🔲 原圖全選」時，100% 零裁切零重繪，直接保留原圖！
    window.setCropFullImage = function() {
      setRectToQuadCorners(0, 0, 100, 100);
      updateCropBoxUI('🔲 原圖 100% 無損直通（不裁切・零畫質損耗）');
    };

    // 🛠️ 關鍵修復 C：四點裁切改為「1:1 原生整數像素點對點裁切」（絕不強制拉大到 2000px 導致模糊！）
    window.applyFreeCrop = function() {
      const targetImgEl = document.getElementById('cropTargetImg');
      if (!targetImgEl || !targetImgEl.src) return;

      // 若為「原圖全選」且無旋轉，直接 100% 使用未經 Canvas 處理的原檔，0% 損耗！
      const isFullUntouched =
        cropFineRotDeg === 0 &&
        cropCorners.nw.x <= 0.6 && cropCorners.nw.y <= 0.6 &&
        cropCorners.ne.x >= 99.4 && cropCorners.ne.y <= 0.6 &&
        cropCorners.se.x >= 99.4 && cropCorners.se.y >= 99.4 &&
        cropCorners.sw.x <= 0.6 && cropCorners.sw.y >= 99.4;

      if (isFullUntouched && uncroppedOriginalDataUrl) {
        rawUploadDataUrl = uncroppedOriginalDataUrl;
        currentUploadDataUrl = uncroppedOriginalDataUrl;
        _remasterMode = 0;
        _preRemasterTrueOriginal = '';
        initFilterHistory({ sharpen: 0, deglare: 0, brightness: 100, contrast: 100 });
        document.getElementById('editPreviewImg').src = currentUploadDataUrl;
        const sizeTag = document.getElementById('detectedSizeTag');
        if (sizeTag) sizeTag.textContent = '💎 原圖 100% 無損直通（零重繪）';
        updateRemasterButtonUI();
        closeCropperModal();
        return;
      }

      const img = new Image();
      img.onload = () => {
        const sw = img.naturalWidth;
        const sh = img.naturalHeight;
        const pNW = { x: (cropCorners.nw.x / 100) * sw, y: (cropCorners.nw.y / 100) * sh };
        const pNE = { x: (cropCorners.ne.x / 100) * sw, y: (cropCorners.ne.y / 100) * sh };
        const pSE = { x: (cropCorners.se.x / 100) * sw, y: (cropCorners.se.y / 100) * sh };
        const pSW = { x: (cropCorners.sw.x / 100) * sw, y: (cropCorners.sw.y / 100) * sh };

        const topW = Math.hypot(pNE.x - pNW.x, pNE.y - pNW.y);
        const botW = Math.hypot(pSE.x - pSW.x, pSE.y - pSW.y);
        const leftH = Math.hypot(pSW.x - pNW.x, pSW.y - pNW.y);
        const rightH = Math.hypot(pSE.x - pNE.x, pSE.y - pNE.y);

        // 嚴格保持 1:1 原生像素尺寸（絕不強制乘倍數拉大，徹底消除非整數插值模糊！）
        let outW = Math.max(80, Math.round((topW + botW) / 2));
        let outH = Math.max(80, Math.round((leftH + rightH) / 2));

        const isAxisAlignedRect =
          Math.abs(cropCorners.nw.y - cropCorners.ne.y) < 0.8 &&
          Math.abs(cropCorners.sw.y - cropCorners.se.y) < 0.8 &&
          Math.abs(cropCorners.nw.x - cropCorners.sw.x) < 0.8 &&
          Math.abs(cropCorners.ne.x - cropCorners.se.x) < 0.8;

        let dstCanvas;
        if (isAxisAlignedRect) {
          // 對齊整數像素座標，實現 100% 1:1 像素點對點複製（零亞像素模糊！）
          const sx = Math.max(0, Math.round((pNW.x + pSW.x) / 2));
          const sy = Math.max(0, Math.round((pNW.y + pNE.y) / 2));
          const ex = Math.min(sw, Math.round((pNE.x + pSE.x) / 2));
          const ey = Math.min(sh, Math.round((pSW.y + pSE.y) / 2));
          outW = Math.max(80, ex - sx);
          outH = Math.max(80, ey - sy);

          dstCanvas = document.createElement('canvas');
          dstCanvas.width = outW;
          dstCanvas.height = outH;
          const dCtx = dstCanvas.getContext('2d', { willReadFrequently: true });
          dCtx.imageSmoothingEnabled = false; // 1:1 整數裁切關閉平滑濾鏡，保留 100% 原始銳利度！
          dCtx.drawImage(img, sx, sy, outW, outH, 0, 0, outW, outH);
        } else {
          dstCanvas = document.createElement('canvas');
          dstCanvas.width = outW;
          dstCanvas.height = outH;
          const dCtx = dstCanvas.getContext('2d', { willReadFrequently: true });

          const srcCanvas = document.createElement('canvas');
          srcCanvas.width = sw;
          srcCanvas.height = sh;
          const sCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
          sCtx.drawImage(img, 0, 0);
          const srcData = sCtx.getImageData(0, 0, sw, sh).data;

          const dstImgData = dCtx.createImageData(outW, outH);
          const dstData = dstImgData.data;

          for (let y = 0; y < outH; y++) {
            const v = y / (outH - 1 || 1);
            const leftX = pNW.x + (pSW.x - pNW.x) * v;
            const leftY = pNW.y + (pSW.y - pNW.y) * v;
            const rightX = pNE.x + (pSE.x - pNE.x) * v;
            const rightY = pNE.y + (pSE.y - pNE.y) * v;

            for (let x = 0; x < outW; x++) {
              const u = x / (outW - 1 || 1);
              const fx = Math.min(sw - 1.001, Math.max(0, leftX + (rightX - leftX) * u));
              const fy = Math.min(sh - 1.001, Math.max(0, leftY + (rightY - leftY) * u));

              const x0 = Math.floor(fx), y0 = Math.floor(fy);
              const x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1);
              const dx = fx - x0, dy = fy - y0;

              const w00 = (1 - dx) * (1 - dy), w10 = dx * (1 - dy);
              const w01 = (1 - dx) * dy, w11 = dx * dy;

              const i00 = (y0 * sw + x0) * 4, i10 = (y0 * sw + x1) * 4;
              const i01 = (y1 * sw + x0) * 4, i11 = (y1 * sw + x1) * 4;

              const dIdx = (y * outW + x) * 4;
              dstData[dIdx]     = Math.round(srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11);
              dstData[dIdx + 1] = Math.round(srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11);
              dstData[dIdx + 2] = Math.round(srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11);
              dstData[dIdx + 3] = 255;
            }
          }
          dCtx.putImageData(dstImgData, 0, 0);
          srcCanvas.width = 0;
          srcCanvas.height = 0;
        }

        _remasterMode = 0;
        _preRemasterTrueOriginal = '';
        // 以 0.92（視覺無損典藏品質）儲存裁切結果，避免 JPEG 1.0 關閉色度抽樣造成體積暴漲 4 倍
        rawUploadDataUrl = dstCanvas.toDataURL('image/jpeg', 0.92);
        dstCanvas.width = 0;
        dstCanvas.height = 0;
        currentUploadDataUrl = rawUploadDataUrl;
        initFilterHistory({ sharpen: 0, deglare: 0, brightness: 100, contrast: 100 });
        document.getElementById('editPreviewImg').src = currentUploadDataUrl;

        const sizeTag = document.getElementById('detectedSizeTag');
        if (sizeTag) {
          sizeTag.textContent = `💎 1:1 原生無損裁切：${classifyChekiDimension(outW, outH)}`;
        }
        updateRemasterButtonUI();
        closeCropperModal();
      };
      img.onerror = () => {
        const msg = typeof window.t === 'function' ? window.t('edit.photoDecodeError') : '❌ 無法讀取或解碼這張相片（檔案可能過大或格式不支援），請重試或改用內建相機。';
        if (typeof window.showChekiToast === 'function') window.showChekiToast(msg, 4000);
        else alert(msg);
      };
      img.src = targetImgEl.src;
    };

    // 🛠️ 關鍵修復 D：「📥 匯出原畫質相片」改為 100% 原檔二進制直出（絕不經過 Canvas 重繪、不切邊、不拉伸！）
    window.exportInspectImage = async function() {
      const card = cards.find(c => c.id === inspectingCardId);
      if (!card) return;
      const fullImg = card.image || (typeof window.getCardFullImage === 'function' ? await window.getCardFullImage(card) : '');
      if (!fullImg) return;

      const fileName = `${card.member || 'Cheki'}_${card.date || 'Original'}_Lossless.jpg`;
      try {
        const res = await fetch(fullImg);
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      } catch (_) {
        const a = document.createElement('a');
        a.href = fullImg;
        a.download = fileName;
        a.click();
      }
    };

    // 🎯 精準直線投影偵測拍立得「內框相片長方形邊界」（防頂部/底部手寫簽名誤判升級版）
    // 🎯 精準直線梯度偵測拍立得「內框相片四邊分界線」（支援淺色白牆背景 + 防手寫字干擾）
    // 🎯 終極版：1票制直線邊緣投票 + 持續內部驗證（100% 免疫頂部手寫黑字與淺色白牆背景）
    function detectChekiInnerBox(d, w, h) {
      const getLum = (x, y) => {
        const i = (y * w + x) * 4;
        return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      };
      const getSat = (x, y) => {
        const i = (y * w + x) * 4;
        return Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
      };

      const step = Math.max(2, Math.floor(Math.min(w, h) / 140));
      const isLand = w > h * 1.05;

      // 拍立得實體相框幾何搜尋範圍（嚴格鎖定於白邊交界帶，絕不深入相片中間誤觸頭髮！）
      const leftMin = Math.floor(w * (isLand ? 0.065 : 0.052));
      const leftMax = Math.floor(w * (isLand ? 0.135 : 0.112));
      const rightMin = Math.floor(w * (isLand ? 0.760 : 0.888));
      const rightMax = Math.floor(w * (isLand ? 0.935 : 0.948));

      const topMin = Math.floor(h * (isLand ? 0.050 : 0.072));
      const topMax = Math.floor(h * (isLand ? 0.125 : 0.142));
      const botMin = Math.floor(h * (isLand ? 0.855 : 0.755));
      const botMax = Math.floor(h * (isLand ? 0.945 : 0.832));

      // 採樣外框白紙基準亮度
      const sideLums = [];
      const sampleXLeft = Math.max(2, Math.floor(w * 0.028));
      const sampleXRight = Math.min(w - 3, Math.floor(w * 0.972));
      for (let y = Math.floor(h * 0.18); y < Math.floor(h * 0.72); y += step) {
        for (const sx of [sampleXLeft, sampleXRight]) {
          const l = getLum(sx, y);
          if (l > 150 && getSat(sx, y) < 35) sideLums.push(l);
        }
      }
      sideLums.sort((a, b) => a - b);
      const paperLum = sideLums.length > 4 ? sideLums[Math.floor(sideLums.length * 0.65)] : 228;

      const deepDistX = Math.max(8, Math.round(w * 0.032));
      const deepDistY = Math.max(10, Math.round(h * 0.028));

      // 1. 尋找左邊界 boxLeft（每列最多 1 票，避免局部黑髮搶分）
      const scanY0 = Math.floor(h * 0.16), scanY1 = Math.floor(h * 0.72);
      let boxLeft = Math.round(w * 0.078), bestLeftVotes = -1;

      for (let x = leftMin; x <= leftMax; x++) {
        let votes = 0, total = 0;
        for (let y = scanY0; y <= scanY1; y += step) {
          total++;
          const outL = (getLum(Math.max(0, x - 2), y) + getLum(Math.max(0, x - 4), y)) * 0.5;
          if (outL < 150) continue; // 外側必須係白邊相紙

          const inL = Math.min(getLum(x + 1, y), getLum(x + 3, y));
          const deepL = getLum(Math.min(w - 1, x + deepDistX), y);
          const inSat = getSat(x + 3, y);
          const drop = outL - inL;
          const deepDrop = outL - deepL;

          if ((drop >= 3.2 || inSat >= 22) && (deepDrop >= 2.2 || getSat(Math.min(w - 1, x + deepDistX), y) >= 20)) {
            votes += Math.min(1.0, Math.max(drop, inSat * 0.4) / 10);
          }
        }
        const ratio = votes / (total || 1);
        // 加入拍立得標準左邊界 (7.8%) 輕微幾何權重，當白牆極淺色時依然鎖定標準框線
        const prior = 1 - Math.abs(x / w - 0.078) * 2.5;
        const score = ratio * prior;
        if (score > bestLeftVotes) {
          bestLeftVotes = score;
          boxLeft = x;
        }
      }

      // 2. 尋找右邊界 boxRight
      let boxRight = Math.round(w * 0.922), bestRightVotes = -1;
      for (let x = rightMax; x >= rightMin; x--) {
        let votes = 0, total = 0;
        for (let y = scanY0; y <= scanY1; y += step) {
          total++;
          const outL = (getLum(Math.min(w - 1, x + 2), y) + getLum(Math.min(w - 1, x + 4), y)) * 0.5;
          if (outL < 150) continue;

          const inL = Math.min(getLum(x - 1, y), getLum(x - 3, y));
          const deepL = getLum(Math.max(0, x - deepDistX), y);
          const inSat = getSat(x - 3, y);
          const drop = outL - inL;
          const deepDrop = outL - deepL;

          if ((drop >= 3.2 || inSat >= 22) && (deepDrop >= 2.2 || getSat(Math.max(0, x - deepDistX), y) >= 20)) {
            votes += Math.min(1.0, Math.max(drop, inSat * 0.4) / 10);
          }
        }
        const ratio = votes / (total || 1);
        const prior = 1 - Math.abs(x / w - 0.922) * 2.5;
        const score = ratio * prior;
        if (score > bestRightVotes) {
          bestRightVotes = score;
          boxRight = x;
        }
      }

      // 3. 尋找頂部邊界 boxTop（強制要求下方持續為相片內部，100% 過濾底部白邊手寫簽名筆畫！）
      let boxTop = Math.round(h * 0.104), bestTopVotes = -1;
      const scanX0 = boxLeft + Math.max(4, Math.round((boxRight - boxLeft) * 0.04));
      const scanX1 = boxRight - Math.max(4, Math.round((boxRight - boxLeft) * 0.04));

      for (let y = topMin; y <= topMax; y++) {
        let votes = 0, total = 0;
        let wingVotes = 0, wingTotal = 0;
        const wingSpan = Math.round((scanX1 - scanX0) * 0.25);

        for (let x = scanX0; x <= scanX1; x += step) {
          total++;
          const isWing = (x <= scanX0 + wingSpan) || (x >= scanX1 - wingSpan);
          if (isWing) wingTotal++;

          const aboveL = (getLum(x, Math.max(0, y - 2)) + getLum(x, Math.max(0, y - 4))) * 0.5;
          if (aboveL < 155) continue; // 上方若係黑色筆跡，直接跳過！

          const belowL = Math.min(getLum(x, y + 1), getLum(x, y + 3));
          const belowSat = getSat(x, y + 3);
          const drop = aboveL - belowL;

          // 關鍵防手寫字檢查：檢查往下 15px 與 30px 處是否又變回白紙 (若變回白紙代表只係穿過白邊簽名字體！)
          const deep1L = getLum(x, Math.min(h - 1, y + Math.round(deepDistY * 0.65)));
          const deep2L = getLum(x, Math.min(h - 1, y + deepDistY));
          const deep1Sat = getSat(x, Math.min(h - 1, y + Math.round(deepDistY * 0.65)));

          // 若下方係深色筆跡 (belowL < 135)，但再往下又變返亮白紙 (deep1L > 180 或 deep2L > 180)，100% 係手寫字，剔除！
          if (belowL < 140 && (deep1L > aboveL - 12 || deep2L > aboveL - 12)) {
            continue;
          }

          const sustained = (aboveL - deep1L >= 2.2) || (aboveL - deep2L >= 2.2) || (deep1Sat >= 18);
          if ((drop >= 3.0 || belowSat >= 20) && sustained) {
            const v = Math.min(1.0, Math.max(drop, belowSat * 0.4) / 9);
            votes += v;
            if (isWing) wingVotes += v;
          }
        }

        const totalRatio = votes / (total || 1);
        const wingRatio = wingVotes / (wingTotal || 1);
        // 左右兩翼（無手寫字區域）必須同時有邊緣反應，徹底杜絕中央手寫字誤導
        const score = (totalRatio * 0.55 + wingRatio * 0.45) * (wingRatio < 0.22 ? 0.25 : 1.0);
        if (score > bestTopVotes) {
          bestTopVotes = score;
          boxTop = y;
        }
      }

      // 4. 尋找底部邊界 boxBottom（由下往上避開「kein」簽名，鎖定相片底邊直線）
      let boxBottom = Math.round(h * 0.792), bestBotVotes = -1;
      for (let y = botMax; y >= botMin; y--) {
        let votes = 0, total = 0;
        let wingVotes = 0, wingTotal = 0;
        const wingSpan = Math.round((scanX1 - scanX0) * 0.25);

        for (let x = scanX0; x <= scanX1; x += step) {
          total++;
          const isWing = (x <= scanX0 + wingSpan) || (x >= scanX1 - wingSpan);
          if (isWing) wingTotal++;

          const belowL = (getLum(x, Math.min(h - 1, y + 2)) + getLum(x, Math.min(h - 1, y + 4))) * 0.5;
          if (belowL < 155) continue; // 下方若係簽名墨水，跳過！

          const aboveL = Math.min(getLum(x, y - 1), getLum(x, y - 3));
          const aboveSat = getSat(x, y - 3);
          const drop = belowL - aboveL;

          const deep1L = getLum(x, Math.max(0, y - Math.round(deepDistY * 0.65)));
          const deep2L = getLum(x, Math.max(0, y - deepDistY));
          const deep1Sat = getSat(x, Math.max(0, y - Math.round(deepDistY * 0.65)));

          if (aboveL < 140 && (deep1L > belowL - 12 || deep2L > belowL - 12)) {
            continue;
          }

          const sustained = (belowL - deep1L >= 2.2) || (belowL - deep2L >= 2.2) || (deep1Sat >= 18);
          if ((drop >= 3.0 || aboveSat >= 20) && sustained) {
            const v = Math.min(1.0, Math.max(drop, aboveSat * 0.4) / 9);
            votes += v;
            if (isWing) wingVotes += v;
          }
        }

        const totalRatio = votes / (total || 1);
        const wingRatio = wingVotes / (wingTotal || 1);
        const score = (totalRatio * 0.55 + wingRatio * 0.45) * (wingRatio < 0.22 ? 0.25 : 1.0);
        if (score > bestBotVotes) {
          bestBotVotes = score;
          boxBottom = y;
        }
      }

      return { left: boxLeft, right: boxRight, top: boxTop, bottom: boxBottom, paperLum };
    }

    // ⬜ 零溢出純白相紙淨化引擎（100% 鎖定內框不越界，外框陰影與字體灰底完全純白化）
    function whitenChekiFramePixels(d, w, h, strength = 0.99) {
      const box = detectChekiInnerBox(d, w, h);
      const pLum = box.paperLum;
      // 外框凡亮度高於 148 的灰暗相紙底色一律淨化為純白，僅保留深色/彩色簽名墨水
      const whitePoint = Math.max(145, pLum * 0.75);
      const blackPoint = Math.max(42, pLum * 0.28);
      const outerCleanBand = Math.max(2, Math.round(Math.min(w, h) * 0.004));

      for (let y = 0; y < h; y++) {
        const inY = (y >= box.top && y <= box.bottom);
        for (let x = 0; x < w; x++) {
          const inX = (x >= box.left && x <= box.right);
          if (inX && inY) continue; // 100% 嚴格保護相片內框（連白牆背景亦絕不誤觸！）

          const idx = (y * w + x) * 4;
          const r = d[idx], g = d[idx + 1], b = d[idx + 2];
          const sat = Math.max(r, g, b) - Math.min(r, g, b);
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;

          if (x < outerCleanBand || x >= w - outerCleanBand || y < outerCleanBand || y >= h - outerCleanBand) {
            if (lum > 130 && sat < 45) {
              d[idx] = 254; d[idx + 1] = 253; d[idx + 2] = 251;
              continue;
            }
          }

          if (sat > 46 && lum < whitePoint) {
            if (lum > pLum * 0.60) {
              const cRatio = Math.min(1, (lum - pLum * 0.60) / (whitePoint - pLum * 0.60 || 1)) * strength;
              d[idx]     = Math.round(r + (254 - r) * cRatio);
              d[idx + 1] = Math.round(g + (253 - g) * cRatio);
              d[idx + 2] = Math.round(b + (251 - b) * cRatio);
            }
            continue;
          }

          if (lum >= whitePoint) {
            d[idx]     = Math.min(255, Math.round(r + (254 - r) * strength));
            d[idx + 1] = Math.min(255, Math.round(g + (253 - g) * strength));
            d[idx + 2] = Math.min(255, Math.round(b + (251 - b) * strength));
          } else if (lum > blackPoint) {
            let t = (lum - blackPoint) / (whitePoint - blackPoint || 1);
            t = t * t * (3 - 2 * t);
            const whitePull = t * strength;
            const inkDarken = 0.88;
            const baseR = r * inkDarken, baseG = g * inkDarken, baseB = b * inkDarken;
            d[idx]     = Math.min(255, Math.round(baseR + (254 - baseR) * whitePull));
            d[idx + 1] = Math.min(255, Math.round(baseG + (253 - baseG) * whitePull));
            d[idx + 2] = Math.min(255, Math.round(baseB + (251 - baseB) * whitePull));
          }
        }
      }
    }

    window.onCropFineRotateChange = function(degVal) {
      cropFineRotDeg = Number(degVal) || 0;
      const rotSlider = document.getElementById('cropFineRotSlider');
      const rotLabel = document.getElementById('fineRotLabel');
      if (rotSlider) rotSlider.value = cropFineRotDeg;
      if (rotLabel) rotLabel.textContent = `${cropFineRotDeg > 0 ? '+' : ''}${cropFineRotDeg}°`;

      if (!cropBaseUnrotatedImg) return;
      if (cropFineRotDeg === 0) {
        document.getElementById('cropTargetImg').src = cropBaseUnrotatedImg.src;
        return;
      }

      const w = cropBaseUnrotatedImg.naturalWidth;
      const h = cropBaseUnrotatedImg.naturalHeight;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      ctx.fillStyle = '#FFFDF9';
      ctx.fillRect(0, 0, w, h);
      ctx.translate(w / 2, h / 2);
      ctx.rotate((cropFineRotDeg * Math.PI) / 180);
      ctx.drawImage(cropBaseUnrotatedImg, -w / 2, -h / 2);

      const img = document.getElementById('cropTargetImg');
      img.onload = null;
      img.src = canvas.toDataURL('image/jpeg', 0.90);
    };

    window.applySharpenFilter = function(ctx, w, h, amount, innerBox) {
      if (amount <= 0) return;
      const srcImg = ctx.getImageData(0, 0, w, h);
      const src = srcImg.data;
      const dstImg = new ImageData(new Uint8ClampedArray(src), w, h);
      const dst = dstImg.data;
      const gain = (amount / 100) * 0.85;

      const box = innerBox || detectChekiInnerBox(src, w, h);
      const startY = Math.max(1, box.top + 2);
      const endY = Math.min(h - 2, box.bottom - 2);
      const startX = Math.max(1, box.left + 2);
      const endX = Math.min(w - 2, box.right - 2);

      for (let y = startY; y <= endY; y++) {
        for (let x = startX; x <= endX; x++) {
          const idx = (y * w + x) * 4;
          const up = ((y - 1) * w + x) * 4, dn = ((y + 1) * w + x) * 4;
          const lf = (y * w + (x - 1)) * 4, rt = (y * w + (x + 1)) * 4;

          const lumCenter = 0.299 * src[idx] + 0.587 * src[idx + 1] + 0.114 * src[idx + 2];
          if (lumCenter > 242 || lumCenter < 8) continue;

          const lumUp = 0.299 * src[up] + 0.587 * src[up + 1] + 0.114 * src[up + 2];
          const lumDn = 0.299 * src[dn] + 0.587 * src[dn + 1] + 0.114 * src[dn + 2];
          const lumLf = 0.299 * src[lf] + 0.587 * src[lf + 1] + 0.114 * src[lf + 2];
          const lumRt = 0.299 * src[rt] + 0.587 * src[rt + 1] + 0.114 * src[rt + 2];

          const lap = lumCenter - (lumUp + lumDn + lumLf + lumRt) * 0.25;
          if (Math.abs(lap) < 2.5) continue;

          const delta = lap * gain * 2.2;
          dst[idx]     = Math.max(0, Math.min(255, Math.round(src[idx] + delta)));
          dst[idx + 1] = Math.max(0, Math.min(255, Math.round(src[idx + 1] + delta)));
          dst[idx + 2] = Math.max(0, Math.min(255, Math.round(src[idx + 2] + delta)));
          dst[idx + 3] = 255;
        }
      }
      ctx.putImageData(dstImg, 0, 0);
    };

    window.applyStandaloneBorderWhitening = function() {
      if (!rawUploadDataUrl) return;
      if (!_preRemasterTrueOriginal) {
        _preRemasterTrueOriginal = rawUploadDataUrl;
      }
      const wBtn = document.getElementById('whitenBorderBtn');
      if (wBtn) {
        wBtn.innerHTML = '⏳ 正在精準對齊內框並漂白白邊...';
        wBtn.disabled = true;
      }

      setTimeout(() => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(img, 0, 0);

          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          whitenChekiFramePixels(imgData.data, canvas.width, canvas.height, 0.99);
          ctx.putImageData(imgData, 0, 0);

          const whitenedUrl = canvas.toDataURL('image/jpeg', 0.92);
          rawUploadDataUrl = whitenedUrl;
          uncroppedOriginalDataUrl = whitenedUrl;
          currentUploadDataUrl = whitenedUrl;

          const cfg = typeof getCurrentFilterConfig === 'function' ? getCurrentFilterConfig() : { sharpen: 0, deglare: 0, brightness: 100, contrast: 100 };
          if (cfg.sharpen !== 0 || cfg.deglare !== 0 || cfg.brightness !== 100 || cfg.contrast !== 100) {
            applyImageFilterPreview();
          } else {
            document.getElementById('editPreviewImg').src = currentUploadDataUrl;
          }

          if (wBtn) {
            wBtn.innerHTML = '⬜ 已貼齊內框淨化白邊（零溢出・純白相紙）';
            wBtn.disabled = false;
          }
          const sizeTag = document.getElementById('detectedSizeTag');
          if (sizeTag) sizeTag.textContent = '⬜ 已貼齊內框將外框淨化為純白相紙色';
        };
        img.src = rawUploadDataUrl;
      }, 25);
    };

    function fastSeparableBlurChannel(srcChannel, w, h, radius) {
      const len = w * h;
      const tmp = new Float32Array(len);
      const out = new Float32Array(len);
      const win = radius * 2 + 1;
      const invWin = 1 / win;

      for (let y = 0; y < h; y++) {
        const rowOff = y * w;
        let sum = 0;
        for (let i = -radius; i <= radius; i++) sum += srcChannel[rowOff + Math.min(w - 1, Math.max(0, i))];
        for (let x = 0; x < w; x++) {
          tmp[rowOff + x] = sum * invWin;
          sum += srcChannel[rowOff + Math.min(w - 1, x + radius + 1)] - srcChannel[rowOff + Math.max(0, x - radius)];
        }
      }

      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let i = -radius; i <= radius; i++) sum += tmp[Math.min(h - 1, Math.max(0, i)) * w + x];
        for (let y = 0; y < h; y++) {
          out[y * w + x] = sum * invWin;
          sum += tmp[Math.min(h - 1, y + radius + 1) * w + x] - tmp[Math.max(0, y - radius) * w + x];
        }
      }
      return out;
    }

    // 💎 1:1 原生解析度內框超清引擎（絕不非整數拉伸原本已夠清的 AI 相片！）
    function applyChekiSmartRemaster() {
      if (!rawUploadDataUrl) return;
      if (!_preRemasterTrueOriginal) {
        _preRemasterTrueOriginal = rawUploadDataUrl;
      }

      _remasterMode = (_remasterMode === 1) ? 2 : 1;
      const targetMode = _remasterMode;

      const btn = document.getElementById('smartRemasterBtn');
      if (btn) {
        btn.innerHTML = targetMode === 2
          ? '⏳ 正在執行「🔥 內框強效清透去霧 + 白邊鎖定」...'
          : '⏳ 正在執行「✨ 內框純淨五官超清 + 白邊鎖定」...';
        btn.disabled = true;
      }

      setTimeout(() => {
        const img = new Image();
        img.onload = () => {
          // 若原圖長邊已達 1200px 以上，100% 保持 1:1 原生尺寸處理（避免非整數倍拉伸破壞原有銳利像素！）
          let w = img.naturalWidth, h = img.naturalHeight;
          if (Math.max(w, h) < 1200) {
            w = w * 2;
            h = h * 2; // 僅在極細圖時使用精確 2.0 整數倍放大
          }

          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, w, h);

          const imgData = ctx.getImageData(0, 0, w, h);
          const d = imgData.data;
          const pixelCount = w * h;

          const box = detectChekiInnerBox(d, w, h);
          const innerPad = 3;

          const Y = new Float32Array(pixelCount);
          const Cb = new Float32Array(pixelCount);
          const Cr = new Float32Array(pixelCount);

          for (let i = 0, p = 0; i < d.length; i += 4, p++) {
            const r = d[i], g = d[i + 1], b = d[i + 2];
            const yVal = 0.299 * r + 0.587 * g + 0.114 * b;
            Y[p]  = yVal;
            Cb[p] = b - yVal;
            Cr[p] = r - yVal;
          }

          const smoothCb = fastSeparableBlurChannel(Cb, w, h, 2);
          const smoothCr = fastSeparableBlurChannel(Cr, w, h, 2);
          const blurYFine = fastSeparableBlurChannel(Y, w, h, 2);
          const blurYMid  = fastSeparableBlurChannel(Y, w, h, 5);

          const dehazeFloor = targetMode === 2 ? 14 : 4;
          const sPower = targetMode === 2 ? 1.08 : 1.03;
          const satBoost = targetMode === 2 ? 1.07 : 1.03;
          const fineGain = targetMode === 2 ? 1.08 : 0.88;
          const midGain  = targetMode === 2 ? 0.36 : 0.24;

          for (let y = box.top + innerPad; y <= box.bottom - innerPad; y++) {
            for (let x = box.left + innerPad; x <= box.right - innerPad; x++) {
              const p = y * w + x;
              const i = p * 4;
              const origY = Y[p];

              let normY = Math.max(0, Math.min(1, (origY - dehazeFloor) / (255 - dehazeFloor)));
              if (origY < 220) {
                normY = normY < 0.5
                  ? 0.5 * Math.pow(2 * normY, sPower)
                  : 1 - 0.5 * Math.pow(2 * (1 - normY), sPower);
              }
              let baseY = normY * 255;

              const diffFine = origY - blurYFine[p];
              const diffMid  = origY - blurYMid[p];
              let sharpDelta = 0;

              if (Math.abs(diffFine) >= 2.2) {
                const guard = (diffFine > 0 && origY > 200) ? 0.35 : 1.0;
                sharpDelta += diffFine * fineGain * guard;
              }

              if (Math.abs(diffMid) >= 3.0) {
                const midGuard = (diffMid > 0 && origY > 195) ? 0.35 : 1.0;
                sharpDelta += diffMid * midGain * midGuard;
              }

              const finalY = Math.max(0, Math.min(255, baseY + sharpDelta));
              const cleanCb = (Cb[p] * 0.5 + smoothCb[p] * 0.5) * satBoost;
              const cleanCr = (Cr[p] * 0.5 + smoothCr[p] * 0.5) * satBoost;

              const finalR = finalY + cleanCr;
              const finalB = finalY + cleanCb;
              const finalG = (finalY - 0.299 * finalR - 0.114 * finalB) / 0.587;

              d[i]     = Math.max(0, Math.min(255, Math.round(finalR)));
              d[i + 1] = Math.max(0, Math.min(255, Math.round(finalG)));
              d[i + 2] = Math.max(0, Math.min(255, Math.round(finalB)));
              d[i + 3] = 255;
            }
          }

          ctx.putImageData(imgData, 0, 0);

          const remasteredUrl = canvas.toDataURL('image/jpeg', 0.92);
          rawUploadDataUrl = remasteredUrl;
          uncroppedOriginalDataUrl = remasteredUrl;
          currentUploadDataUrl = remasteredUrl;

          const cfg = typeof getCurrentFilterConfig === 'function' ? getCurrentFilterConfig() : { sharpen: 0, deglare: 0, brightness: 100, contrast: 100 };
          if (cfg.sharpen !== 0 || cfg.deglare !== 0 || cfg.brightness !== 100 || cfg.contrast !== 100) {
            applyImageFilterPreview();
          } else {
            document.getElementById('editPreviewImg').src = currentUploadDataUrl;
          }

          const sizeTag = document.getElementById('detectedSizeTag');
          if (sizeTag) {
            sizeTag.textContent = targetMode === 2
              ? `🔥 已套用 1:1 強效清透超清 (${w}×${h}px)`
              : `✨ 已套用 1:1 純淨五官超清 (${w}×${h}px)`;
          }
          updateRemasterButtonUI();
        };
        img.src = _preRemasterTrueOriginal || rawUploadDataUrl;
      }, 25);
    }

    window.applyImageFilterPreview = function(immediate = false) {
      if (!rawUploadDataUrl) return Promise.resolve(false);
      if (filterDebounceTimer) {
        clearTimeout(filterDebounceTimer);
        filterDebounceTimer = null;
      }

      const mySeq = ++_filterPreviewSeq;
      const sourceSnap = rawUploadDataUrl;

      const p = new Promise((resolve) => {
        const executeFilterWork = () => {
          filterDebounceTimer = null;
          if (mySeq !== _filterPreviewSeq || !rawUploadDataUrl || rawUploadDataUrl !== sourceSnap) {
            return resolve(false);
          }

          const cfg = getCurrentFilterConfig();
          const { sharpen, deglare, brightness: b, contrast: c } = cfg;

          if (sharpen === 0 && deglare === 0 && b === 100 && c === 100) {
            currentUploadDataUrl = sourceSnap;
            const prevImg = document.getElementById('editPreviewImg');
            if (prevImg) prevImg.src = currentUploadDataUrl;
            return resolve(true);
          }

          const img = new Image();
          img.onload = () => {
            if (mySeq !== _filterPreviewSeq || rawUploadDataUrl !== sourceSnap) {
              return resolve(false);
            }
            const canvas = document.createElement('canvas');
            canvas.width = img.width;
            canvas.height = img.height;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const d = imgData.data;
            const w = canvas.width, h = canvas.height;
            const box = detectChekiInnerBox(d, w, h);

            if (b !== 100 || c !== 100 || deglare > 0) {
              const bDiff = (b - 100) / 100;
              const cDiff = (c - 100) / 100;
              const deglareStrength = deglare / 100;

              const expLut = new Uint8Array(256);
              for (let i = 0; i < 256; i++) {
                let v = i / 255;

                if (bDiff > 0) {
                  const blackAnchor = v < 0.12 ? Math.pow(v / 0.12, 1.4) : 1.0;
                  const highlightGuard = v > 0.82 ? Math.max(0.15, (1 - v) / 0.18) : 1.0;
                  v = v + bDiff * 0.45 * blackAnchor * highlightGuard;
                } else if (bDiff < 0) {
                  v = v + bDiff * 0.55 * Math.pow(v, 0.75);
                }

                if (deglareStrength > 0) {
                  const fogCut = deglareStrength * 0.06;
                  v = Math.max(0, (v - fogCut) / (1 - fogCut));
                  if (v > 0.62) {
                    v = 0.62 + (v - 0.62) * (1 - deglareStrength * 0.38);
                  }
                }

                if (cDiff !== 0) {
                  if (cDiff > 0) {
                    const cPower = Math.min(1.45, 1 + cDiff * 0.95);
                    v = v < 0.5 ? 0.5 * Math.pow(2 * v, cPower) : 1 - 0.5 * Math.pow(2 * (1 - v), cPower);
                  } else {
                    const softAmount = Math.abs(cDiff) * 0.42;
                    const midPull = 0.5 + (v - 0.5) * (1 - softAmount);
                    const darkKeep = v < 0.16 ? (v / 0.16) : 1.0;
                    v = v * (1 - darkKeep) + midPull * darkKeep;
                  }
                }

                expLut[i] = Math.max(0, Math.min(255, Math.round(v * 255)));
              }

              for (let y = box.top; y <= box.bottom; y++) {
                for (let x = box.left; x <= box.right; x++) {
                  const i = (y * w + x) * 4;
                  const r = d[i], g = d[i + 1], bl = d[i + 2];
                  const oldLum = Math.max(1, Math.round(0.299 * r + 0.587 * g + 0.114 * bl));
                  const newLum = expLut[oldLum];
                  const ratio = newLum / oldLum;

                  let nr = Math.min(255, Math.round(r * ratio));
                  let ng = Math.min(255, Math.round(g * ratio));
                  let nb = Math.min(255, Math.round(bl * ratio));

                  if (cDiff < 0 || bDiff > 0) {
                    const satComp = 1.06;
                    nr = Math.max(0, Math.min(255, Math.round(newLum + (nr - newLum) * satComp)));
                    ng = Math.max(0, Math.min(255, Math.round(newLum + (ng - newLum) * satComp)));
                    nb = Math.max(0, Math.min(255, Math.round(newLum + (nb - newLum) * satComp)));
                  }

                  d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
                }
              }
              ctx.putImageData(imgData, 0, 0);
            }

            if (sharpen > 0) {
              window.applySharpenFilter(ctx, w, h, sharpen, box);
            }

            if (mySeq !== _filterPreviewSeq || rawUploadDataUrl !== sourceSnap) {
              return resolve(false);
            }
            currentUploadDataUrl = canvas.toDataURL('image/jpeg', 0.92);
            const prevImg = document.getElementById('editPreviewImg');
            if (prevImg) prevImg.src = currentUploadDataUrl;
            resolve(true);
          };
          img.onerror = () => resolve(false);
          img.src = sourceSnap;
        };

        if (immediate === true) {
          executeFilterWork();
        } else {
          filterDebounceTimer = setTimeout(executeFilterWork, 40);
        }
      });

      _filterPreviewPendingPromise = p;
      p.finally(() => {
        if (_filterPreviewPendingPromise === p) _filterPreviewPendingPromise = null;
      });
      return p;
    };

    window.blendDualShotAntiGlare = function(c1, c2) {
      const w = c1.width, h = c1.height;
      const out = document.createElement('canvas');
      out.width = w; out.height = h;
      const ctx = out.getContext('2d');
      const d1 = c1.getContext('2d').getImageData(0, 0, w, h).data;
      const d2 = c2.getContext('2d').getImageData(0, 0, w, h).data;
      const outImg = ctx.createImageData(w, h);
      const dst = outImg.data;

      for (let i = 0; i < d1.length; i += 4) {
        const l1 = 0.299 * d1[i] + 0.587 * d1[i + 1] + 0.114 * d1[i + 2];
        const l2 = 0.299 * d2[i] + 0.587 * d2[i + 1] + 0.114 * d2[i + 2];
        if (l1 > 225 && l2 < l1 - 25) {
          const blendRatio = Math.min(1, (l1 - 225) / 25);
          dst[i]     = Math.round(d1[i] * (1 - blendRatio) + d2[i] * blendRatio);
          dst[i + 1] = Math.round(d1[i + 1] * (1 - blendRatio) + d2[i + 1] * blendRatio);
          dst[i + 2] = Math.round(d1[i + 2] * (1 - blendRatio) + d2[i + 2] * blendRatio);
        } else {
          dst[i] = d1[i]; dst[i + 1] = d1[i + 1]; dst[i + 2] = d1[i + 2];
        }
        dst[i + 3] = 255;
      }
      ctx.putImageData(outImg, 0, 0);
      return out;
    };

    function initSmartRemasterPlugin() {
      const filterPanel = document.getElementById('sharpenSlider')?.closest('.bg-zinc-800');
      if (filterPanel) {
        if (!document.getElementById('whitenBorderBtn')) {
          const wBtn = document.createElement('button');
          wBtn.type = 'button';
          wBtn.id = 'whitenBorderBtn';
          wBtn.onclick = window.applyStandaloneBorderWhitening;
          wBtn.className = 'w-full py-1.5 px-3 rounded-xl bg-white text-zinc-900 font-black text-xs border-2 border-zinc-400 shadow-sm flex items-center justify-center gap-1 active:scale-95 transition';
          wBtn.innerHTML = '⬜ 一鍵漂白 Cheki 白邊（貼齊內框・零溢出）';
          filterPanel.insertBefore(wBtn, filterPanel.firstElementChild);
        }
        if (!document.getElementById('smartRemasterBtn')) {
          const remasterBtn = document.createElement('button');
          remasterBtn.type = 'button';
          remasterBtn.id = 'smartRemasterBtn';
          remasterBtn.onclick = applyChekiSmartRemaster;
          filterPanel.insertBefore(remasterBtn, filterPanel.firstElementChild);
        }
      }
      updateRemasterButtonUI();

      const resetWhitenBtnText = () => {
        const wBtn = document.getElementById('whitenBorderBtn');
        if (wBtn) {
          wBtn.innerHTML = '⬜ 一鍵漂白 Cheki 白邊（貼齊內框・零溢出）';
          wBtn.disabled = false;
        }
      };

      const previewImg = document.getElementById('editPreviewImg');
      if (previewImg && !previewImg._compareBound) {
        previewImg._compareBound = true;
        previewImg.classList.remove('pointer-events-none');
        previewImg.classList.add('cursor-pointer');
        let tempAfterSrc = '';
        const showBefore = () => {
          if (_preRemasterTrueOriginal && currentUploadDataUrl && _preRemasterTrueOriginal !== currentUploadDataUrl) {
            tempAfterSrc = previewImg.src;
            previewImg.src = _preRemasterTrueOriginal;
          }
        };
        const showAfter = () => {
          if (tempAfterSrc) {
            previewImg.src = currentUploadDataUrl || tempAfterSrc;
            tempAfterSrc = '';
          }
        };
        previewImg.addEventListener('pointerdown', showBefore);
        previewImg.addEventListener('pointerup', showAfter);
        previewImg.addEventListener('pointercancel', showAfter);
        previewImg.addEventListener('pointerleave', showAfter);
      }

      ['openAddModal'].forEach(fnName => {
        const origFn = window[fnName];
        if (typeof origFn === 'function' && !origFn._wrappedClearRemasterBackup) {
          window[fnName] = function() {
            _preRemasterTrueOriginal = '';
            _remasterMode = 0;
            updateRemasterButtonUI();
            resetWhitenBtnText();
            return origFn.apply(this, arguments);
          };
          window[fnName]._wrappedClearRemasterBackup = true;
        }
      });

      const origOpenEdit = window.openEditFromInspect;
      if (typeof origOpenEdit === 'function' && !origOpenEdit._wrappedRestoreRemasterState) {
        window._onEditCardImageHydrated = function(card, rec) {
          _preRemasterTrueOriginal = (rec && (rec.preRemasterOriginal || rec.baseImage || rec.image)) || '';
          updateRemasterButtonUI();
          resetWhitenBtnText();
        };
        window.openEditFromInspect = function() {
          const card = cards.find(c => c.id === inspectingCardId);
          _remasterMode = (card && card.remasterMode) ? card.remasterMode : (card && card.isRemastered ? 1 : 0);
          _preRemasterTrueOriginal = (card && card.preRemasterOriginal) ? card.preRemasterOriginal : (card ? (card.baseImage || card.image || '') : '');
          const res = origOpenEdit.apply(this, arguments);
          updateRemasterButtonUI();
          resetWhitenBtnText();
          return res;
        };
        window.openEditFromInspect._wrappedRestoreRemasterState = true;
      }

      const origReset = window.resetAllFiltersToZero;
      if (typeof origReset === 'function' && !origReset._wrappedRemaster) {
        window.resetAllFiltersToZero = function() {
          if (_preRemasterTrueOriginal) {
            rawUploadDataUrl = _preRemasterTrueOriginal;
            uncroppedOriginalDataUrl = _preRemasterTrueOriginal;
            currentUploadDataUrl = _preRemasterTrueOriginal;
          }
          _remasterMode = 0;
          origReset.apply(this, arguments);
          updateRemasterButtonUI();
          resetWhitenBtnText();
          const sizeTag = document.getElementById('detectedSizeTag');
          if (sizeTag) sizeTag.textContent = '💎 已還原為最初原始底圖';
        };
        window.resetAllFiltersToZero._wrappedRemaster = true;
      }

      // （isRemastered / remasterMode 已直接整合於 saveCard 單次寫入，無需重覆寫入暫存底圖複本）

      const closeInspectBtn = document.querySelector('#inspectModal button[onclick="closeInspectModal()"]');
      if (closeInspectBtn) {
        closeInspectBtn.classList.add('shrink-0', 'whitespace-nowrap');
      }
    }

    window.ChekiBootstrap.register('smartRemaster', 260, initSmartRemasterPlugin);
  // =========================================================================
    // 📊 子分頁切換式統計系統（👑 偶像排行 ｜ 🏷️ 類型標籤 ｜ 🔥 參戰足跡）
    // =========================================================================
    let currentStatsSubTab = 'idol'; // 'idol' | 'tags' | 'activity'

    window.switchStatsSubTab = function(subTab) {
      currentStatsSubTab = subTab;
      if (typeof getStatsTimeFilteredCards === 'function') {
        const fullBackupCards = cards;
        try {
          cards = getStatsTimeFilteredCards();
          renderEnhancedMultiStats();
        } finally {
          cards = fullBackupCards;
        }
      } else {
        renderEnhancedMultiStats();
      }
    };

    function filterBinderByChekiTag(tagId) {
      if (typeof selectedTagFilter !== 'undefined') {
        selectedTagFilter = tagId;
      }
      selectedAlbumFilter = 'ALL';
      selectedMemberFilter = 'ALL';
      favOnlyFilter = false;
      switchTab('binder');
    }

    function filterBinderBySpecificDate(dateStr) {
      if (!dateStr || dateStr === '-') return;
      const input = document.getElementById('searchInput');
      if (input) input.value = dateStr;
      selectedAlbumFilter = 'ALL';
      selectedMemberFilter = 'ALL';
      if (typeof selectedTagFilter !== 'undefined') selectedTagFilter = 'ALL';
      executeSearch(true);
      switchTab('binder');
    }

    function renderEnhancedMultiStats() {
      const statsSec = document.getElementById('tab-stats');
      if (!statsSec) return;

      const topSummaryGrid = statsSec.firstElementChild;
      const oshiCard = document.getElementById('topOshiHighlightCard');
      const mapBox = document.getElementById('statsFootprintMap')?.closest('.neo-box');
      const idolBoardBox = document.getElementById('idolStatsLeaderboard')?.closest('.neo-box');
      const monthlyBox = document.getElementById('monthlyStatsList')?.closest('.neo-box');

      // 1. 在頂部 4 格總覽數字下方建立「3 大子分頁切換掣」
      let subNav = document.getElementById('statsSubTabNav');
      if (!subNav && topSummaryGrid) {
        subNav = document.createElement('div');
        subNav.id = 'statsSubTabNav';
        subNav.className = 'grid grid-cols-3 gap-1.5 bg-pink-100/90 p-1.5 rounded-2xl neo-box';
        topSummaryGrid.insertAdjacentElement('afterend', subNav);
      }

      if (subNav) {
        const tr = (k, fb) => (typeof window.t === 'function' ? window.t(k) : fb);
        const subTabs = [
          { id: 'idol', label: tr('stats.subIdol', '👑 偶像排行') },
          { id: 'tags', label: tr('stats.subTags', '🏷️ 類型標籤') },
          { id: 'activity', label: tr('stats.subActivity', '🔥 參戰足跡') }
        ];
        subNav.innerHTML = subTabs.map(t => {
          const active = currentStatsSubTab === t.id;
          return `
            <button type="button" onclick="switchStatsSubTab('${t.id}')" class="py-2 rounded-xl text-xs font-black transition active:scale-95 ${active ? 'bg-cheki-accent text-white neo-btn' : 'bg-white text-zinc-600 border border-cheki-dark/20'}">
              ${t.label}
            </button>
          `;
        }).join('');
      }

      // 2. 建立動態子分頁內容容器（緊貼於 3 粒切換掣正下方）
      let container = document.getElementById('enhancedCustomStatsContainer');
      if (!container && subNav) {
        container = document.createElement('div');
        container.id = 'enhancedCustomStatsContainer';
        container.className = 'space-y-4';
        subNav.insertAdjacentElement('afterend', container);
      }

      // 3. 根據當前選中的子分頁，控制原本各區塊的顯示與隱藏
      const showIdol = currentStatsSubTab === 'idol';
      const showTags = currentStatsSubTab === 'tags';
      const showActivity = currentStatsSubTab === 'activity';

      if (oshiCard) oshiCard.classList.toggle('hidden', !showIdol || cards.length === 0);
      if (idolBoardBox) idolBoardBox.classList.toggle('hidden', !showIdol);
      if (mapBox) mapBox.classList.toggle('hidden', !showActivity);
      if (monthlyBox) monthlyBox.classList.toggle('hidden', !showActivity);

      if (!container) return;
      const total = cards.length;
      if (total === 0 || showIdol) {
        container.innerHTML = '';
        return;
      }

      // --- 子分頁 2：「🏷️ 類型標籤」 ---
      if (showTags) {
        let signedCount = 0, unsignedCount = 0;
        let twoShotCount = 0, soloCount = 0;
        let landscapeCount = 0, portraitCount = 0;
        const customTagCounts = {};

        cards.forEach(c => {
          const tags = Array.isArray(c.chekiTags) ? c.chekiTags : [];
          if (tags.includes('signed')) signedCount++;
          if (tags.includes('unsigned')) unsignedCount++;
          if (tags.includes('2shot')) twoShotCount++;
          if (tags.includes('solo')) soloCount++;

          if (c.isLandscape) landscapeCount++;
          else portraitCount++;

          tags.forEach(tId => {
            if (!['signed', 'unsigned', '2shot', 'solo'].includes(tId)) {
              customTagCounts[tId] = (customTagCounts[tId] || 0) + 1;
            }
          });
        });

        const signTotal = Math.max(1, signedCount + unsignedCount);
        const signedPct = Math.round((signedCount / signTotal) * 100);
        const unsignedPct = (signedCount + unsignedCount) > 0 ? (100 - signedPct) : 0;

        const shotTotal = Math.max(1, twoShotCount + soloCount);
        const twoShotPct = Math.round((twoShotCount / shotTotal) * 100);
        const soloPct = (twoShotCount + soloCount) > 0 ? (100 - twoShotPct) : 0;

        const portraitPct = Math.round((portraitCount / total) * 100);
        const landscapePct = 100 - portraitPct;

        const allTagOpts = typeof getAllChekiTagOptions === 'function' ? getAllChekiTagOptions() : [];
        const customTagsList = Object.entries(customTagCounts)
          .map(([id, cnt]) => {
            const opt = allTagOpts.find(o => o.id === id);
            return { id, label: opt ? opt.label : id, count: cnt, pct: Math.round((cnt / total) * 100) };
          })
          .filter(item => item.label && !item.label.startsWith('custom_'))
          .sort((a, b) => b.count - a.count);

        container.innerHTML = `
          <div class="neo-box bg-white rounded-2xl p-3.5 space-y-3.5">
            <div class="flex items-center justify-between border-b-2 border-zinc-100 pb-2">
              <div>
                <h3 class="font-black text-base">🏷️ 拍立得類型與標籤統計</h3>
                <p class="text-[10px] font-bold text-zinc-400">點選任何標籤可直接篩選卡冊相片</p>
              </div>
              <button type="button" onclick="openBatchTagOldChekisModal()" class="px-2.5 py-1 rounded-xl bg-pink-100 neo-btn text-[11px] font-black text-cheki-accent shrink-0">⚡ 批次補標籤</button>
            </div>

            <!-- 有簽名 vs 無簽名 -->
            <div class="space-y-1">
              <div class="flex justify-between text-xs font-black">
                <span onclick="filterBinderByChekiTag('signed')" class="cursor-pointer text-blue-600 hover:underline">✍️ 有簽名：${signedCount} 張 (${signedPct}%)</span>
                <span onclick="filterBinderByChekiTag('unsigned')" class="cursor-pointer text-zinc-500 hover:underline">📷 無簽名：${unsignedCount} 張 (${unsignedPct}%)</span>
              </div>
              <div class="w-full h-3 rounded-full bg-zinc-100 border border-cheki-dark overflow-hidden flex">
                <div class="h-full bg-blue-500 transition-all" style="width: ${signedPct}%"></div>
                <div class="h-full bg-zinc-300 transition-all" style="width: ${unsignedPct}%"></div>
              </div>
            </div>

            <!-- 雙人 2S vs 單人 Solo -->
            <div class="space-y-1">
              <div class="flex justify-between text-xs font-black">
                <span onclick="filterBinderByChekiTag('2shot')" class="cursor-pointer text-cheki-accent hover:underline">👫 雙人 2S：${twoShotCount} 張 (${twoShotPct}%)</span>
                <span onclick="filterBinderByChekiTag('solo')" class="cursor-pointer text-amber-600 hover:underline">👤 單人 Solo：${soloCount} 張 (${soloPct}%)</span>
              </div>
              <div class="w-full h-3 rounded-full bg-zinc-100 border border-cheki-dark overflow-hidden flex">
                <div class="h-full bg-cheki-accent transition-all" style="width: ${twoShotPct}%"></div>
                <div class="h-full bg-amber-400 transition-all" style="width: ${soloPct}%"></div>
              </div>
            </div>

            <!-- 直向 vs 橫向比例 -->
            <div class="space-y-1">
              <div class="flex justify-between text-xs font-black">
                <span class="text-emerald-700">📏 標準直向：${portraitCount} 張 (${portraitPct}%)</span>
                <span class="text-indigo-600">📐 橫向構圖：${landscapeCount} 張 (${landscapePct}%)</span>
              </div>
              <div class="w-full h-2.5 rounded-full bg-zinc-100 border border-cheki-dark overflow-hidden flex">
                <div class="h-full bg-emerald-400" style="width: ${portraitPct}%"></div>
                <div class="h-full bg-indigo-400" style="width: ${landscapePct}%"></div>
              </div>
            </div>

            <!-- 自訂標籤排行榜 -->
            <div class="pt-2 border-t border-zinc-100 space-y-2">
              <p class="text-xs font-black text-zinc-700">✨ 自訂標籤收藏排行：</p>
              ${customTagsList.length === 0 ? `<p class="text-xs text-zinc-400 font-bold py-1">尚無自訂標籤紀錄</p>` : `
                <div class="grid grid-cols-2 gap-2">
                  ${customTagsList.map(t => `
                    <button type="button" onclick="filterBinderByChekiTag('${escJsAttr(t.id)}')" class="p-2 rounded-xl bg-blue-50/80 hover:bg-blue-100 border border-blue-200 flex items-center justify-between gap-1 active:scale-95 transition text-left">
                      <span class="text-xs font-black text-blue-950 truncate">${escHtml(t.label)}</span>
                      <span class="px-2 py-0.5 rounded-full bg-blue-500 text-white text-[10px] font-black shrink-0">${t.count}張 (${t.pct}%)</span>
                    </button>
                  `).join('')}
                </div>
              `}
            </div>
          </div>
        `;
        return;
      }

      // --- 子分頁 3：「🔥 參戰足跡」 ---
      if (showActivity) {
        const dateMap = {};
        const weekdayCounts = [0, 0, 0, 0, 0, 0, 0];
        const yearMap = {};

        cards.forEach(c => {
          const dStr = (c.date || '').trim();
          if (dStr) {
            if (!dateMap[dStr]) {
              dateMap[dStr] = { count: 0, location: c.locationName || '' };
            }
            dateMap[dStr].count++;
            if (!dateMap[dStr].location && c.locationName) dateMap[dStr].location = c.locationName;

            const yr = dStr.slice(0, 4);
            if (/^\d{4}$/.test(yr)) {
              yearMap[yr] = (yearMap[yr] || 0) + 1;
            }

            const dt = new Date(dStr + 'T12:00:00');
            if (!isNaN(dt.getTime())) {
              weekdayCounts[dt.getDay()]++;
            }
          }
        });

        const activeDaysCount = Object.keys(dateMap).length;
        const avgPerDay = activeDaysCount > 0 ? (total / activeDaysCount).toFixed(1) : '0';

        let maxDayDate = '-';
        let maxDayCount = 0;
        let maxDayLoc = '';
        Object.entries(dateMap).forEach(([dStr, info]) => {
          if (info.count > maxDayCount) {
            maxDayCount = info.count;
            maxDayDate = dStr;
            maxDayLoc = info.location;
          }
        });

        const weekdayNames = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
        const maxWeekdayVal = Math.max(...weekdayCounts, 1);
        const yearList = Object.entries(yearMap).sort((a, b) => b[0].localeCompare(a[0]));

        container.innerHTML = `
          <div class="neo-box bg-white rounded-2xl p-3.5 space-y-3">
            <div class="flex items-center justify-between border-b-2 border-zinc-100 pb-2 gap-1 flex-wrap">
              <h3 class="font-black text-base">🔥 參戰活躍度與單日紀錄</h3>
              ${yearList.length > 0 ? `
                <div class="flex flex-wrap gap-1">
                  ${yearList.map(([yr, cnt]) => `
                    <span onclick="filterBinderBySpecificDate('${escJsAttr(yr)}-')" class="cursor-pointer px-2 py-0.5 rounded-full bg-emerald-100 border border-cheki-dark text-[10px] font-black text-emerald-900">🗓️ ${escHtml(yr)}年 (${cnt}張)</span>
                  `).join('')}
                </div>
              ` : ''}
            </div>

            <div class="grid grid-cols-3 gap-2 text-center">
              <div class="rounded-2xl bg-pink-50 border-2 border-cheki-dark p-2">
                <p class="text-[10px] font-bold text-zinc-500">累積參戰日數</p>
                <p class="font-black text-lg text-cheki-accent mt-0.5">${activeDaysCount} <span class="text-[10px]">日</span></p>
              </div>
              <div class="rounded-2xl bg-blue-50 border-2 border-cheki-dark p-2">
                <p class="text-[10px] font-bold text-zinc-500">單日場均收穫</p>
                <p class="font-black text-lg text-blue-600 mt-0.5">${avgPerDay} <span class="text-[10px]">張/日</span></p>
              </div>
              <div onclick="filterBinderBySpecificDate('${escJsAttr(maxDayDate)}')" class="rounded-2xl bg-amber-100 border-2 border-cheki-dark p-2 cursor-pointer active:scale-95 transition" title="點擊檢視當日所有 Cheki">
                <p class="text-[10px] font-bold text-zinc-600">👑 單日最高紀錄</p>
                <p class="font-black text-lg text-amber-700 mt-0.5">${maxDayCount} <span class="text-[10px]">張</span></p>
              </div>
            </div>

            ${maxDayCount > 0 ? `
              <div onclick="filterBinderBySpecificDate('${escJsAttr(maxDayDate)}')" class="px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 flex items-center justify-between text-xs font-black cursor-pointer hover:bg-amber-100 transition">
                <span class="truncate">🏆 最高產參戰日：${escHtml(maxDayDate)}${maxDayLoc ? ` (${escHtml(maxDayLoc)})` : ''}</span>
                <span class="text-amber-700 shrink-0">共 ${maxDayCount} 張 ▶</span>
              </div>
            ` : ''}

            <!-- 星期幾參戰分佈 -->
            <div class="space-y-1.5 pt-1">
              <p class="text-xs font-black text-zinc-600">📊 星期幾拍攝分佈（週日 ～ 週六）：</p>
              <div class="grid grid-cols-7 gap-1.5 items-end h-24 pt-3 px-1 bg-zinc-50 rounded-xl border border-zinc-200">
                ${weekdayCounts.map((cnt, dIdx) => {
                  const barH = cnt > 0 ? Math.max(14, Math.round((cnt / maxWeekdayVal) * 52)) : 4;
                  const isWeekend = dIdx === 0 || dIdx === 6;
                  const barColor = cnt === 0 ? 'bg-zinc-200' : (isWeekend ? 'bg-cheki-accent' : 'bg-blue-400');
                  return `
                    <div class="flex flex-col items-center justify-end h-full">
                      <span class="text-[9px] font-black ${cnt > 0 ? 'text-cheki-dark' : 'text-zinc-300'} mb-0.5">${cnt}</span>
                      <div class="w-full max-w-[20px] rounded-t-md ${barColor} border border-cheki-dark/30 transition-all" style="height: ${barH}px"></div>
                      <span class="text-[10px] font-black mt-1 ${isWeekend ? 'text-cheki-accent' : 'text-zinc-500'}">${weekdayNames[dIdx]}</span>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          </div>
        `;

        // 切換至「🔥 參戰足跡」時，自動刷新地圖尺寸並置中標記
        setTimeout(() => {
          if (typeof renderStatsFootprintMap === 'function') renderStatsFootprintMap();
        }, 100);
      }
    }

    function initEnhancedStatsPlugin() {
      const origRenderStats = window.renderStats;
      if (typeof origRenderStats === 'function' && !origRenderStats._wrappedForEnhancedStats) {
        window.renderStats = function() {
          origRenderStats.apply(this, arguments);
          renderEnhancedMultiStats();
        };
        window.renderStats._wrappedForEnhancedStats = true;
      }
      renderEnhancedMultiStats();
    }

    window.ChekiBootstrap.register('enhancedStats', 210, initEnhancedStatsPlugin);
// =========================================================================
    // 📸 一鍵生成「參戰戰利品海報圖 (防溢出修正 + 免手寫日期/偶像點選器升級版)」
    // =========================================================================
    let posterSelectedCardIds = [];
    let posterTheme = 'blue'; // 'blue' | 'pink' | 'brown' | 'white' | 'dark'
    let posterCols = 'auto';  // 'auto' | 2 | 3 | 4 | 5 | 6 | 8 | 10
    let posterTiltMode = false;
    let posterShowCaption = false;
    let posterCurrentDataUrl = '';
    let posterSelectedDateFilter = 'ALL';
    let posterSelectedMemberFilter = 'ALL';
    let lastCalendarDayCards = [];
    let lastCalendarDayTitle = '';

    const POSTER_THEMES = {
      blue:  { name: '💙 應援天藍', bg1: '#E0F2FE', bg2: '#BAE6FD', boxBg: '#FFFFFF', text: '#272228', accent: '#2563EB', pillBg: '#DBEAFE', border: '#272228' },
      pink:  { name: '🌸 甜美櫻粉', bg1: '#FCE7F3', bg2: '#FBCFE8', boxBg: '#FFFFFF', text: '#272228', accent: '#FF5C8A', pillBg: '#FCE7F3', border: '#272228' },
      brown: { name: '🍫 經典桌布啡', bg1: '#3E2723', bg2: '#4E342E', boxBg: '#FFFDF9', text: '#272228', accent: '#FF5C8A', pillBg: '#FFE4E6', border: '#272228', isDarkCanvas: true },
      white: { name: '✨ 極簡純白', bg1: '#FFFDF9', bg2: '#F4F4F5', boxBg: '#FFFFFF', text: '#272228', accent: '#FF5C8A', pillBg: '#F4F4F5', border: '#272228' },
      dark:  { name: '🖤 舞台酷黑', bg1: '#18181B', bg2: '#27272A', boxBg: '#272228', text: '#FFFFFF', accent: '#38BDF8', pillBg: '#3F3F46', border: '#52525B', isDarkCanvas: true }
    };

    function ensureChekiPosterModalExists() {
      const existing = document.getElementById('chekiPosterModal');
      if (existing) {
        if (existing.dataset.ver === 'v2') return;
        existing.remove();
      }
      const div = document.createElement('div');
      div.innerHTML = `
        <div id="chekiPosterModal" data-ver="v2" class="hidden fixed inset-0 z-[92] bg-black/85 flex items-center justify-center p-2.5 overflow-y-auto">
          <!-- 移除會壓扁預覽框的 flex-col，改用獨立區塊流暢捲動 -->
          <div class="bg-cheki-surface w-full max-w-md rounded-3xl neo-box p-3.5 space-y-3 max-h-[92vh] overflow-y-auto block">
            <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
              <div class="flex items-center gap-1.5">
                <span class="text-xl">📸</span>
                <div>
                  <h3 class="font-black text-base leading-tight">參戰戰利品海報生成器</h3>
                  <p class="text-[10px] text-zinc-500 font-bold">一鍵排版高清 Cheki 海報，方便分享至 X / IG ✨</p>
                </div>
              </div>
              <button type="button" onclick="closeChekiPosterModal()" class="w-8 h-8 rounded-full bg-white neo-btn font-black text-sm shrink-0">✕</button>
            </div>

            <!-- 海報即時預覽區（嚴格鎖定 overflow-hidden 與內部獨立高度，100% 絕不溢出遮擋！） -->
            <div class="bg-zinc-900 rounded-2xl p-2.5 border-2 border-cheki-dark overflow-hidden block">
              <div id="posterLoadingHint" class="hidden text-xs font-black text-amber-300 py-8 text-center animate-pulse">⏳ 正在合成高清戰利品海報中...</div>
              <div class="w-full h-[34vh] max-h-[280px] overflow-y-auto overflow-x-hidden flex items-center justify-center bg-zinc-950/70 rounded-xl p-1.5 border border-zinc-800">
                <img id="posterPreviewImg" src="" class="max-h-full max-w-full w-auto h-auto object-contain rounded-lg shadow-xl block mx-auto" alt="海報預覽">
              </div>
              <p class="mt-1.5 text-[10px] font-bold text-zinc-400 text-center">💡 可直接撳下方按鈕下載高清原圖，或長按預覽圖儲存</p>
            </div>

            <!-- 下載與分享主按鈕 -->
            <div class="grid grid-cols-2 gap-2">
              <button type="button" onclick="downloadChekiPoster()" class="py-2.5 px-3 rounded-2xl bg-cheki-accent text-white neo-btn font-black text-xs flex items-center justify-center gap-1">
                ⬇️ 下載高清海報
              </button>
              <button type="button" onclick="shareChekiPoster()" class="py-2.5 px-3 rounded-2xl bg-sky-300 text-cheki-dark neo-btn font-black text-xs flex items-center justify-center gap-1">
                📤 系統分享 (X / IG)
              </button>
            </div>

            <!-- 標題、免手寫日期選擇器與排版設定 -->
            <div class="neo-box bg-white rounded-2xl p-3 space-y-2.5">
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="text-[10px] font-black text-zinc-600 block mb-0.5">✨ 海報主標題</label>
                  <input id="posterTitleInput" type="text" placeholder="例：福岡遠征 戰利品" oninput="schedulePosterRender()" class="w-full px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark text-xs font-bold bg-pink-50/30">
                </div>
                <div>
                  <div class="flex items-center justify-between mb-0.5">
                    <label class="text-[10px] font-black text-zinc-600">📍 日期 / 場地</label>
                    <label class="px-1.5 py-0.2 rounded bg-blue-100 border border-cheki-dark text-[9px] font-black text-blue-800 cursor-pointer active:scale-95">
                      📅 揀日曆
                      <input type="date" onchange="onPosterHeaderDatePicked(this.value)" class="sr-only">
                    </label>
                  </div>
                  <input id="posterSubInput" type="text" placeholder="點下方日期可自動帶入" oninput="schedulePosterRender()" class="w-full px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark text-xs font-bold bg-blue-50/30">
                </div>
              </div>

              <!-- 主題顏色 -->
              <div>
                <label class="text-[10px] font-black text-zinc-600 block mb-1">🎨 海報背景主題：</label>
                <div id="posterThemePills" class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5"></div>
              </div>

              <!-- 欄數與排列風格 -->
              <div class="space-y-1.5 pt-1 border-t border-zinc-100">
                <div class="flex items-center justify-between gap-1 flex-wrap">
                  <span class="text-[10px] font-black text-zinc-600 shrink-0">📏 每行張數:</span>
                  <div id="posterColPills" class="flex gap-1 overflow-x-auto no-scrollbar"></div>
                </div>
                <div class="flex items-center justify-end gap-1.5">
                  <button type="button" id="posterTiltBtn" onclick="togglePosterTilt()" class="px-2.5 py-1 rounded-lg border-2 border-cheki-dark text-[10px] font-black bg-white">🎲 微傾手擺</button>
                  <button type="button" id="posterCapBtn" onclick="togglePosterCaption()" class="px-2.5 py-1 rounded-lg border-2 border-cheki-dark text-[10px] font-black bg-white">🏷️ 顯示文字</button>
                </div>
              </div>
            </div>

            <!-- 🎴 免手寫：一鍵揀選參戰日期 & 偶像入鏡區 -->
            <div class="neo-box bg-white rounded-2xl p-3 space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-xs font-black">🎴 揀選入鏡 Cheki (<span id="posterSelectedCount" class="text-cheki-accent">0</span> 張)</span>
                <div class="flex gap-1">
                  <button type="button" onclick="posterSelectAllFiltered(true)" class="px-2 py-0.5 rounded-lg bg-blue-100 border border-cheki-dark text-[10px] font-black">全選目前顯示</button>
                  <button type="button" onclick="posterSelectAllFiltered(false)" class="px-2 py-0.5 rounded-lg bg-zinc-100 border border-cheki-dark text-[10px] font-black">清空</button>
                </div>
              </div>

              <!-- 1. 免手寫：參戰日期下拉選單 + 原生日曆按鈕 -->
              <div class="space-y-1.5">
                <div class="flex items-center gap-1.5">
                  <select id="posterDateDropdown" onchange="selectPosterEventDate(this.value, true)" class="flex-1 px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark text-xs font-black bg-amber-50 text-cheki-dark focus:outline-none">
                    <option value="ALL">📅 按此揀選參戰日期（免手寫自動篩選）...</option>
                  </select>
                  <label class="px-2.5 py-1.5 rounded-xl bg-pink-100 neo-btn text-xs font-black cursor-pointer shrink-0 flex items-center gap-1" title="打開月曆揀日子">
                    🗓️ 日曆
                    <input type="date" id="posterNativeDatePicker" onchange="selectPosterEventDate(this.value, true)" class="sr-only">
                  </label>
                </div>

                <!-- 橫向常用參戰日期膠囊列（一篤即揀嗰日全部 Cheki！） -->
                <div id="posterQuickDatePills" class="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5"></div>

                <!-- 橫向偶像名稱快選列 -->
                <div id="posterQuickMemberPills" class="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5"></div>
              </div>

              <div id="posterCardPickerGrid" class="grid grid-cols-4 gap-1.5 max-h-44 overflow-y-auto p-1 bg-pink-50/40 rounded-xl border border-pink-200"></div>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(div);
    }

    // 整理所有有影過 Cheki 的參戰日期清單（由新到舊排列，附帶場地與張數）
    function getAvailableEventDatesSummary() {
      const map = {};
      cards.forEach(c => {
        const d = (c.date || '').trim();
        if (!d) return;
        if (!map[d]) map[d] = { date: d, count: 0, loc: '' };
        map[d].count++;
        if (!map[d].loc && c.locationName) map[d].loc = c.locationName;
      });
      return Object.values(map).sort((a, b) => b.date.localeCompare(a.date));
    }

    // 當從日曆揀選修改頂部副標題日期時自動帶入
    window.onPosterHeaderDatePicked = function(dateStr) {
      if (!dateStr) return;
      const dayCards = cards.filter(c => c.date === dateStr);
      const loc = dayCards.find(c => c.locationName)?.locationName || '';
      document.getElementById('posterSubInput').value = `📅 ${dateStr}${loc ? ' · 📍 ' + loc : ''}`;
      schedulePosterRender();
    };

    // 當點選某個參戰日期時：自動篩選該日相片，並詢問/自動勾選該日全部 Cheki + 更新海報標題日期！
    window.selectPosterEventDate = function(dateVal, autoReplaceSelection = true) {
      posterSelectedDateFilter = dateVal || 'ALL';
      const dropdown = document.getElementById('posterDateDropdown');
      if (dropdown && [...dropdown.options].some(o => o.value === posterSelectedDateFilter)) {
        dropdown.value = posterSelectedDateFilter;
      }

      if (posterSelectedDateFilter !== 'ALL' && autoReplaceSelection) {
        const matched = getPosterFilteredPool();
        if (matched.length > 0) {
          posterSelectedCardIds = matched.map(c => c.id);
          const loc = matched.find(c => c.locationName)?.locationName || '';
          const members = [...new Set(matched.map(c => (c.member || '').trim()).filter(Boolean))];
          document.getElementById('posterSubInput').value = `📅 ${posterSelectedDateFilter}${loc ? ' · 📍 ' + loc : ''}`;
          if (members.length === 1) {
            document.getElementById('posterTitleInput').value = `👑 ${members[0]} · 參戰戰利品`;
          } else {
            document.getElementById('posterTitleInput').value = `✨ ${posterSelectedDateFilter} 參戰戰利品`;
          }
        }
      }

      renderPosterDateAndMemberSelectors();
      renderPosterCardPicker();
      schedulePosterRender();
    };

    window.selectPosterMemberFilter = function(memberVal) {
      posterSelectedMemberFilter = (posterSelectedMemberFilter === memberVal && memberVal !== 'ALL') ? 'ALL' : memberVal;
      const matched = getPosterFilteredPool();
      if (matched.length > 0) {
        posterSelectedCardIds = matched.map(c => c.id);
        if (posterSelectedMemberFilter !== 'ALL') {
          document.getElementById('posterTitleInput').value = `👑 ${posterSelectedMemberFilter} · 應援戰利品`;
        }
      }
      renderPosterDateAndMemberSelectors();
      renderPosterCardPicker();
      schedulePosterRender();
    };

    function getPosterFilteredPool() {
      return cards.filter(c => {
        if (posterSelectedDateFilter !== 'ALL' && (c.date || '').trim() !== posterSelectedDateFilter) return false;
        if (posterSelectedMemberFilter !== 'ALL' && (c.member || '未命名').trim() !== posterSelectedMemberFilter) return false;
        return true;
      });
    }

    function renderPosterDateAndMemberSelectors() {
      const dateList = getAvailableEventDatesSummary();

      // 1. 填充下拉選單
      const dropdown = document.getElementById('posterDateDropdown');
      if (dropdown) {
        dropdown.innerHTML = `<option value="ALL">📅 全部參戰日期（共 ${cards.length} 張）</option>` +
          dateList.map(item => `
            <option value="${escHtml(item.date)}" ${posterSelectedDateFilter === item.date ? 'selected' : ''}>
              📅 ${escHtml(item.date)}${item.loc ? ' · ' + escHtml(item.loc.slice(0, 10)) : ''} (${item.count}張)
            </option>
          `).join('');
      }

      // 2. 填充橫向日期膠囊列
      const datePills = document.getElementById('posterQuickDatePills');
      if (datePills) {
        datePills.innerHTML = `
          <button type="button" onclick="selectPosterEventDate('ALL', false)" class="px-2.5 py-1 rounded-full text-[10px] font-black border border-cheki-dark shrink-0 ${posterSelectedDateFilter === 'ALL' ? 'bg-cheki-accent text-white' : 'bg-zinc-100 text-zinc-600'}">
            🗓️ 全部日期
          </button>
        ` + dateList.slice(0, 15).map(item => {
          const active = posterSelectedDateFilter === item.date;
          return `
            <button type="button" onclick="selectPosterEventDate('${escJsAttr(item.date)}', true)" class="px-2.5 py-1 rounded-full text-[10px] font-black border border-cheki-dark shrink-0 transition active:scale-95 ${active ? 'bg-cheki-accent text-white shadow-sm' : 'bg-white text-zinc-700'}">
              📅 ${escHtml(item.date.slice(5))} (${item.count}張)
            </button>
          `;
        }).join('');
      }

      // 3. 填充橫向偶像膠囊列
      const memberPills = document.getElementById('posterQuickMemberPills');
      if (memberPills && typeof getIdolCounts === 'function') {
        const idols = getIdolCounts();
        memberPills.innerHTML = `
          <button type="button" onclick="selectPosterMemberFilter('ALL')" class="px-2.5 py-0.5 rounded-full text-[10px] font-black border border-cheki-dark shrink-0 ${posterSelectedMemberFilter === 'ALL' ? 'bg-blue-500 text-white' : 'bg-blue-50 text-zinc-600'}">
            👥 全部成員
          </button>
        ` + idols.map(i => {
          const safeName = escJsAttr(i.member);
          const active = posterSelectedMemberFilter === i.member;
          return `
            <button type="button" onclick="selectPosterMemberFilter('${safeName}')" class="px-2.5 py-0.5 rounded-full text-[10px] font-black border border-cheki-dark shrink-0 ${active ? 'bg-blue-500 text-white' : 'bg-white text-zinc-700'}">
              ${escHtml(i.member)} (${i.count})
            </button>
          `;
        }).join('');
      }
    }

    window.openChekiPosterModal = function(initialCards, customDefaultTitle) {
      ensureChekiPosterModalExists();
      const sourceList = Array.isArray(initialCards) && initialCards.length > 0
        ? initialCards
        : (typeof getFilteredCards === 'function' && getFilteredCards().length > 0 ? getFilteredCards() : cards.slice(0, 12));

      if (sourceList.length === 0) {
        alert('目前尚無拍立得相片可生成海報！');
        return;
      }

      posterSelectedCardIds = sourceList.map(c => c.id);

      const uniqueMembers = [...new Set(sourceList.map(c => (c.member || '').trim()).filter(Boolean))];
      const uniqueDates = [...new Set(sourceList.map(c => (c.date || '').trim()).filter(Boolean))];
      const uniqueLocs = [...new Set(sourceList.map(c => (c.locationName || '').trim()).filter(Boolean))];

      posterSelectedDateFilter = uniqueDates.length === 1 ? uniqueDates[0] : 'ALL';
      posterSelectedMemberFilter = uniqueMembers.length === 1 ? uniqueMembers[0] : 'ALL';

      let autoTitle = customDefaultTitle || '';
      if (!autoTitle) {
        if (uniqueMembers.length === 1) autoTitle = `👑 ${uniqueMembers[0]} · 應援戰利品`;
        else autoTitle = `✨ Cheki 參戰戰利品合集`;
      }

      const subParts = [];
      if (uniqueDates.length === 1) subParts.push(`📅 ${uniqueDates[0]}`);
      else if (uniqueDates.length > 1) subParts.push(`📅 ${uniqueDates[uniqueDates.length - 1]} ~ ${uniqueDates[0]}`);
      if (uniqueLocs.length === 1) subParts.push(`📍 ${uniqueLocs[0]}`);
      else if (uniqueLocs.length > 1) subParts.push(`📍 ${uniqueLocs[0]} 等`);

      document.getElementById('posterTitleInput').value = autoTitle;
      document.getElementById('posterSubInput').value = subParts.join(' · ') || `📅 ${getLocalDateISO()}`;

      renderPosterControlsUI();
      renderPosterDateAndMemberSelectors();
      renderPosterCardPicker();
      document.getElementById('chekiPosterModal').classList.remove('hidden');
      generateChekiPosterCanvas();
    };

    window.closeChekiPosterModal = function() {
      document.getElementById('chekiPosterModal')?.classList.add('hidden');
    };

    function renderPosterControlsUI() {
      const themeBox = document.getElementById('posterThemePills');
      if (themeBox) {
        themeBox.innerHTML = Object.entries(POSTER_THEMES).map(([k, v]) => `
          <button type="button" onclick="setPosterTheme('${k}')" class="px-2.5 py-1 rounded-xl border-2 border-cheki-dark text-[11px] font-black shrink-0 transition ${posterTheme === k ? 'bg-cheki-accent text-white shadow-sm' : 'bg-white text-zinc-700'}">
            ${v.name}
          </button>
        `).join('');
      }

      const colBox = document.getElementById('posterColPills');
      if (colBox) {
        colBox.innerHTML = ['auto', 2, 3, 4, 5, 6, 8, 10].map(c => `
          <button type="button" onclick="setPosterCols('${c}')" class="px-2 py-0.5 rounded-lg border border-cheki-dark text-[10px] font-black shrink-0 ${String(posterCols) === String(c) ? 'bg-blue-500 text-white' : 'bg-zinc-100 text-zinc-700'}">
            ${c === 'auto' ? '自動' : c + '欄'}
          </button>
        `).join('');
      }

      const tiltBtn = document.getElementById('posterTiltBtn');
      if (tiltBtn) tiltBtn.className = `px-2.5 py-1 rounded-lg border-2 border-cheki-dark text-[10px] font-black ${posterTiltMode ? 'bg-amber-300 text-cheki-dark' : 'bg-white text-zinc-600'}`;

      const capBtn = document.getElementById('posterCapBtn');
      if (capBtn) capBtn.className = `px-2.5 py-1 rounded-lg border-2 border-cheki-dark text-[10px] font-black ${posterShowCaption ? 'bg-amber-300 text-cheki-dark' : 'bg-white text-zinc-600'}`;
    }

    window.setPosterTheme = function(t) { posterTheme = t; renderPosterControlsUI(); schedulePosterRender(); };
    window.setPosterCols = function(c) { posterCols = c === 'auto' ? 'auto' : Number(c); renderPosterControlsUI(); schedulePosterRender(); };
    window.togglePosterTilt = function() { posterTiltMode = !posterTiltMode; renderPosterControlsUI(); schedulePosterRender(); };
    window.togglePosterCaption = function() { posterShowCaption = !posterShowCaption; renderPosterControlsUI(); schedulePosterRender(); };

    window.renderPosterCardPicker = function() {
      const grid = document.getElementById('posterCardPickerGrid');
      const countEl = document.getElementById('posterSelectedCount');
      if (!grid) return;
      if (countEl) countEl.textContent = posterSelectedCardIds.length;

      const filtered = getPosterFilteredPool();

      if (filtered.length === 0) {
        grid.innerHTML = `<div class="col-span-4 text-center py-4 text-[11px] font-bold text-zinc-400">此日期/成員下尚無 Cheki</div>`;
        return;
      }

      grid.innerHTML = filtered.map(c => {
        const idx = posterSelectedCardIds.indexOf(c.id);
        const isSel = idx !== -1;
        return `
          <div onclick="togglePosterCardId(${Number(c.id) || 0})" class="relative rounded-xl p-1 border-2 cursor-pointer transition flex flex-col items-center ${isSel ? 'border-cheki-accent bg-white shadow-sm' : 'border-transparent bg-white/50 opacity-60'}">
            <div class="w-full aspect-[3/4] flex items-center justify-center overflow-hidden rounded bg-zinc-50">
              <img src="${escHtml(typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(c) : (c.image || ''))}" data-thumb-card-id="${escHtml(c.id)}" loading="lazy" decoding="async" class="max-h-full max-w-full object-contain pointer-events-none">
            </div>
            <span class="text-[9px] font-black truncate w-full text-center mt-0.5">${escHtml(c.member || '')}</span>
            <span class="absolute top-1.5 right-1.5 w-5 h-5 rounded-full border border-cheki-dark flex items-center justify-center text-[10px] font-black ${isSel ? 'bg-cheki-accent text-white' : 'bg-white/90 text-transparent'}">
              ${isSel ? (idx + 1) : '✓'}
            </span>
          </div>
        `;
      }).join('');
    };

    window.togglePosterCardId = function(id) {
      const idx = posterSelectedCardIds.indexOf(id);
      if (idx !== -1) posterSelectedCardIds.splice(idx, 1);
      else posterSelectedCardIds.push(id);
      renderPosterCardPicker();
      schedulePosterRender();
    };

    window.posterSelectAllFiltered = function(selectAll) {
      if (!selectAll) {
        posterSelectedCardIds = [];
      } else {
        const filtered = getPosterFilteredPool();
        posterSelectedCardIds = filtered.map(c => c.id);
      }
      renderPosterCardPicker();
      schedulePosterRender();
    };

    let posterRenderTimer = null;
    window.schedulePosterRender = function() {
      if (posterRenderTimer) clearTimeout(posterRenderTimer);
      posterRenderTimer = setTimeout(generateChekiPosterCanvas, 120);
    };

    function drawRoundedRectPath(ctx, x, y, w, h, r) {
      const radius = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.arcTo(x + w, y, x + w, y + h, radius);
      ctx.arcTo(x + w, y + h, x, y + h, radius);
      ctx.arcTo(x, y + h, x, y, radius);
      ctx.arcTo(x, y, x + w, y, radius);
      ctx.closePath();
    }

    function loadImgPromise(src) {
      return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      });
    }

    async function generateChekiPosterCanvas() {
      const selectedCards = posterSelectedCardIds.map(id => cards.find(c => c.id === id)).filter(Boolean);
      const previewImg = document.getElementById('posterPreviewImg');
      const loadingHint = document.getElementById('posterLoadingHint');
      if (!previewImg) return;

      if (selectedCards.length === 0) {
        previewImg.src = '';
        return;
      }

      if (loadingHint) loadingHint.classList.remove('hidden');

      const theme = POSTER_THEMES[posterTheme] || POSTER_THEMES.blue;
      const n = selectedCards.length;

      // 智慧自動欄數：即使揀 80+ 張相亦會自動排成 8~10 欄方正大海報，唔再變細長條！
      const cols = posterCols === 'auto'
        ? (n === 1 ? 1 : n <= 2 ? 2 : n <= 6 ? 3 : n <= 16 ? 4 : n <= 30 ? 5 : n <= 48 ? 6 : n <= 72 ? 8 : 10)
        : Number(posterCols);
      const rows = Math.ceil(n / cols);

      const canvasW = 1800;
      const outerPad = 56;
      const headerH = 210;
      const footerH = 85;
      const gap = cols >= 8 ? 16 : (cols >= 5 ? 22 : 30);

      const gridW = canvasW - outerPad * 2;
      const cellW = Math.floor((gridW - gap * (cols - 1)) / cols);
      const captionH = posterShowCaption ? Math.max(32, Math.round(cellW * 0.16)) : 0;
      const cellImgH = Math.round(cellW * 1.38);
      const cellTotalH = cellImgH + captionH;

      const gridH = rows * cellTotalH + (rows - 1) * gap;
      const rawCanvasH = outerPad * 2 + headerH + gridH + footerH;

      // 防止極多列時超出手機 Canvas 記憶體高度上限 (3800px)
      const maxAllowedH = 3800;
      const globalScale = rawCanvasH > maxAllowedH ? (maxAllowedH / rawCanvasH) : 1;

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(canvasW * globalScale);
      canvas.height = Math.round(rawCanvasH * globalScale);
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      if (globalScale !== 1) ctx.scale(globalScale, globalScale);

      // 1. 繪製背景漸層與圓點暗紋
      const grad = ctx.createLinearGradient(0, 0, canvasW, rawCanvasH);
      grad.addColorStop(0, theme.bg1);
      grad.addColorStop(1, theme.bg2);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvasW, rawCanvasH);

      ctx.fillStyle = theme.isDarkCanvas ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.45)';
      for (let py = 30; py < rawCanvasH; py += 48) {
        for (let px = 30; px < canvasW; px += 48) {
          ctx.beginPath();
          ctx.arc(px, py, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 2. 繪製頂部標題橫幅卡
      const hdrX = outerPad, hdrY = outerPad, hdrW = gridW, hdrCardH = 168;
      ctx.fillStyle = '#272228';
      drawRoundedRectPath(ctx, hdrX + 8, hdrY + 8, hdrW, hdrCardH, 32);
      ctx.fill();

      ctx.fillStyle = theme.boxBg;
      drawRoundedRectPath(ctx, hdrX, hdrY, hdrW, hdrCardH, 32);
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = theme.border;
      ctx.stroke();

      const titleText = (document.getElementById('posterTitleInput')?.value || '✨ Cheki 參戰戰利品').trim();
      const subText = (document.getElementById('posterSubInput')?.value || '').trim();

      ctx.fillStyle = theme.text;
      ctx.font = '900 52px "Zen Maru Gothic", "Inter", sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText(titleText.slice(0, 26), hdrX + 40, hdrY + 32);

      ctx.fillStyle = theme.isDarkCanvas ? '#A1A1AA' : '#52525B';
      ctx.font = '700 30px "Zen Maru Gothic", "Inter", sans-serif';
      ctx.fillText(subText.slice(0, 44), hdrX + 42, hdrY + 104);

      const badgeText = `📸 共 ${n} 張 Cheki`;
      ctx.font = '900 34px "Zen Maru Gothic", "Inter", sans-serif';
      const bw = ctx.measureText(badgeText).width + 60;
      const bh = 72;
      const bx = hdrX + hdrW - bw - 36;
      const by = hdrY + Math.round((hdrCardH - bh) / 2);

      ctx.fillStyle = '#272228';
      drawRoundedRectPath(ctx, bx + 5, by + 5, bw, bh, 36);
      ctx.fill();

      ctx.fillStyle = theme.accent;
      drawRoundedRectPath(ctx, bx, by, bw, bh, 36);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#272228';
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, bx + bw / 2, by + bh / 2 + 2);
      ctx.textAlign = 'left';

      // 3. 繪製網格內所有選中相片
      const loadedImgs = await Promise.all(selectedCards.map(async c => {
        const src = c.image || (typeof window.getCardFullImage === 'function' ? await window.getCardFullImage(c, { bypassLru: true }) : '');
        return loadImgPromise(src);
      }));
      const gridStartY = outerPad + headerH;

      selectedCards.forEach((card, i) => {
        const img = loadedImgs[i];
        const r = Math.floor(i / cols);
        const c = i % cols;

        const itemsInThisRow = (r === rows - 1 && n % cols !== 0) ? (n % cols) : cols;
        const rowTotalW = itemsInThisRow * cellW + (itemsInThisRow - 1) * gap;
        const rowOffsetX = outerPad + Math.round((gridW - rowTotalW) / 2);

        const x = rowOffsetX + c * (cellW + gap);
        const y = gridStartY + r * (cellTotalH + gap);

        ctx.save();
        const cx = x + cellW / 2;
        const cy = y + cellTotalH / 2;
        if (posterTiltMode) {
          const deg = ((i % 2 === 0 ? 1 : -1) * (1.5 + ((i * 7) % 25) * 0.1));
          ctx.translate(cx, cy);
          ctx.rotate((deg * Math.PI) / 180);
          ctx.translate(-cx, -cy);
        }

        const cornerR = Math.max(12, Math.round(cellW * 0.06));
        ctx.fillStyle = 'rgba(39, 34, 40, 0.28)';
        drawRoundedRectPath(ctx, x + 6, y + 8, cellW, cellTotalH, cornerR);
        ctx.fill();

        ctx.fillStyle = '#FFFDF9';
        drawRoundedRectPath(ctx, x, y, cellW, cellTotalH, cornerR);
        ctx.fill();
        ctx.lineWidth = Math.max(2.5, Math.round(cellW * 0.012));
        ctx.strokeStyle = '#272228';
        ctx.stroke();

        if (img) {
          const pad = Math.max(6, Math.round(cellW * 0.035));
          const availW = cellW - pad * 2;
          const availH = cellImgH - pad * 2;
          const scale = Math.min(availW / img.naturalWidth, availH / img.naturalHeight);
          const dw = Math.round(img.naturalWidth * scale);
          const dh = Math.round(img.naturalHeight * scale);
          const dx = x + Math.round((cellW - dw) / 2);
          const dy = y + Math.round((cellImgH - dh) / 2);

          ctx.save();
          drawRoundedRectPath(ctx, dx, dy, dw, dh, Math.max(6, Math.round(cornerR * 0.55)));
          ctx.clip();
          ctx.drawImage(img, dx, dy, dw, dh);
          ctx.restore();
        }

        if (posterShowCaption) {
          ctx.fillStyle = '#272228';
          const fontSize = Math.max(14, Math.round(cellW * 0.065));
          ctx.font = `900 ${fontSize}px "Zen Maru Gothic", "Inter", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const cap = `${card.member || ''}${card.date ? ' · ' + card.date.slice(5) : ''}`;
          ctx.fillText(cap.slice(0, 18), x + cellW / 2, y + cellImgH + captionH / 2 - 2);
          ctx.textAlign = 'left';
        }

        ctx.restore();
      });

      ctx.fillStyle = theme.isDarkCanvas ? 'rgba(255,255,255,0.65)' : 'rgba(39,34,40,0.55)';
      ctx.font = '900 26px "Zen Maru Gothic", "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('📸 ChekiPocket · My Oshikatsu Collection ✨', canvasW / 2, rawCanvasH - footerH / 2);

      posterCurrentDataUrl = canvas.toDataURL('image/jpeg', 0.96);
      previewImg.src = posterCurrentDataUrl;
      if (loadingHint) loadingHint.classList.add('hidden');
    }

    window.downloadChekiPoster = function() {
      if (!posterCurrentDataUrl) return;
      const title = (document.getElementById('posterTitleInput')?.value || 'Cheki_Grid').replace(/[\\/:*?"<>|\s]+/g, '_');
      const fname = `${title}_${getLocalDateISO()}.jpg`;
      if (window.ChekiNative?.isNative?.()) {
        window.ChekiNative.exportOrShareFile({ dataUrl: posterCurrentDataUrl, filename: fname, title: fname });
        return;
      }
      const a = document.createElement('a');
      a.href = posterCurrentDataUrl;
      a.download = fname;
      a.click();
    };

    window.shareChekiPoster = async function() {
      if (!posterCurrentDataUrl) return;
      if (window.ChekiNative?.isNative?.()) {
        const title = document.getElementById('posterTitleInput')?.value || 'ChekiPocket Poster';
        const fname = `${title.replace(/[\\/:*?"<>|\s]+/g, '_')}_${getLocalDateISO()}.jpg`;
        await window.ChekiNative.exportOrShareFile({ dataUrl: posterCurrentDataUrl, filename: fname, title });
        return;
      }
      const parsed = typeof window.dataUrlToFileSync === 'function'
        ? window.dataUrlToFileSync(posterCurrentDataUrl, `ChekiPocket_${Date.now()}`)
        : null;
      if (parsed && typeof navigator.share === 'function' && (typeof navigator.canShare !== 'function' || window.safeCanSharePayload?.({ files: [parsed.file] }))) {
        try {
          await navigator.share({
            title: document.getElementById('posterTitleInput')?.value || 'Cheki 戰利品海報',
            files: [parsed.file]
          });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      window.downloadChekiPoster();
    };

    function initChekiPosterPlugin() {
      const origRenderBinder = window.renderBinder;
      if (typeof origRenderBinder === 'function' && !origRenderBinder._wrappedPoster) {
        window.renderBinder = function() {
          origRenderBinder.apply(this, arguments);
          const favBtn = document.getElementById('favFilterBtn');
          if (favBtn && favBtn.parentElement && !document.getElementById('binderPosterQuickBtn')) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.id = 'binderPosterQuickBtn';
            btn.onclick = () => window.openChekiPosterModal(getFilteredCards());
            btn.className = 'px-2.5 py-1.5 rounded-full bg-emerald-300 text-cheki-dark neo-btn text-xs font-black shrink-0';
            btn.innerHTML = typeof window.t === 'function' ? window.t('binder.posterBtn') : '🖼️ 海報';
            btn.title = '將目前篩選的 Cheki 一鍵合成戰利品海報';
            favBtn.parentElement.appendChild(btn);
          }
        };
        window.renderBinder._wrappedPoster = true;
      }

      const origRenderCalDay = window.renderCalendarDayCards;
      if (typeof origRenderCalDay === 'function' && !origRenderCalDay._wrappedPoster) {
        window.renderCalendarDayCards = function(title, list) {
          lastCalendarDayTitle = title;
          lastCalendarDayCards = Array.isArray(list) ? list : [];
          origRenderCalDay.apply(this, arguments);
          const box = document.getElementById('calendarDayList');
          const h4 = box?.querySelector('h4');
          if (h4 && lastCalendarDayCards.length > 0) {
            const headerRow = document.createElement('div');
            headerRow.className = 'flex items-center justify-between gap-2 px-1 pb-1';
            h4.parentNode.insertBefore(headerRow, h4);
            headerRow.appendChild(h4);

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.onclick = () => window.openChekiPosterModal(lastCalendarDayCards, `✨ ${lastCalendarDayTitle.replace(' 全部活動紀錄', '')} 戰利品`);
            btn.className = 'px-3 py-1 rounded-xl bg-cheki-accent text-white neo-btn text-[11px] font-black shrink-0 flex items-center gap-1 active:scale-95';
            btn.innerHTML = `📸 生成戰利品海報 (${lastCalendarDayCards.length}張)`;
            headerRow.appendChild(btn);
          }
        };
        window.renderCalendarDayCards._wrappedPoster = true;
      }

      if (currentTab === 'binder' && typeof window.renderBinder === 'function') window.renderBinder();
      if (currentTab === 'calendar' && typeof window.renderCalendar === 'function') window.renderCalendar();
    }

    window.ChekiBootstrap.register('chekiPoster', 270, initChekiPosterPlugin);
// =========================================================================
    // 🚀 極速流暢化加速引擎（防破圖省記憶體版）＋ ↕️ 卡冊日期排序 / 2·3·4欄切換 / 🏷️ 標籤直選列
    // =========================================================================
    let binderSortMode = localStorage.getItem('cheki_binder_sort') || 'date_desc'; // 'date_desc' | 'date_asc' | 'created_desc'
    let binderColCount = Number(localStorage.getItem('cheki_binder_cols')) || 2;    // 2 | 3 | 4

    // 1. 注入安全版 CSS 樣式（移除會令 285 張相爆 GPU 記憶體的全局 will-change）
    function injectSmoothPerformanceStyles() {
      const oldStyle = document.getElementById('chekiSmoothPerfStyle');
      if (oldStyle) oldStyle.remove();

      const style = document.createElement('style');
      style.id = 'chekiSmoothPerfStyle';
      style.textContent = `
        /* 3欄與4欄緊湊模式自動最佳化字體與間距 */
        #binderGrid.cols-3-mode > div .mt-1 p:first-child { font-size: 11px; max-width: 98px; }
        #binderGrid.cols-3-mode > div .mt-1 p { font-size: 9px; max-width: 98px; }
        #binderGrid.cols-4-mode > div .mt-1 p:first-child { font-size: 10px; max-width: 72px; }
        #binderGrid.cols-4-mode > div .mt-1 p:not(:first-child) { display: none; }

        /* 桌布省記憶體模式：關閉 285 張相同時開啟 3D 雙面圖層，避免手機 Chrome 爆 VRAM 破圖 */
        #tab-desk {
          position: relative;
          z-index: 0;
          isolation: isolate;
        }
        #deskCanvas {
          position: relative;
          z-index: 0;
          isolation: isolate;
          contain: layout paint;
        }
        #backupModal,
        #editCardModal,
        #countdownModal {
          isolation: isolate;
        }
        body.cheki-modal-open #deskCardsLayer,
        body:has(:is(#backupModal, #cloudSyncModal, #oshiLedgerModal, #luckyGachaModal, #countdownModal, #editCardModal, #inspectModal, #chekiPosterModal, #milestoneHallModal, #statsWrappedModal, #idolReportCardModal, #flipVideoModal, #createChekiSetModal, #slotCardPickerModal, #quickMoveAlbumsModal, #batchAlbumPickerModal, #batchTagModal, #batchEditCardsModal, #showcaseCardModal, #liveCameraModal, #cropperModal, #flashcardModal):not(.hidden)) #deskCardsLayer {
          visibility: hidden !important;
          will-change: auto !important;
        }
        #deskCardsLayer {
          contain: layout style;
        }
        #deskCardsLayer .desk-card-node {
          perspective: none !important;
          contain: layout style;
        }
        #deskCardsLayer.desk-dense-mode .desk-card-img,
        #deskCardsLayer.desk-dense-mode .desk-card-back {
          box-shadow: 0 2px 5px rgba(0, 0, 0, 0.24) !important;
        }
        #deskCanvas.desk-interacting .desk-card-node {
          pointer-events: none;
        }
        #deskCardsLayer .desk-flip-inner {
          transform-style: flat !important;
          transition: none !important;
        }
        #deskCardsLayer .desk-flip-inner > div:first-child {
          display: block;
        }
        #deskCardsLayer .desk-flip-inner > div:last-child {
          display: none;
          transform: none !important;
        }
        #deskCardsLayer .desk-flip-inner.rotate-y-180 {
          transform: none !important;
        }
        #deskCardsLayer .desk-flip-inner.rotate-y-180 > div:first-child {
          display: none;
        }
        #deskCardsLayer .desk-flip-inner.rotate-y-180 > div:last-child {
          display: flex;
          position: relative !important;
          aspect-ratio: var(--desk-card-ratio, 54 / 86);
        }
        #deskCardsLayer .desk-card-node[data-landscape="1"] .desk-flip-inner.rotate-y-180 > div:last-child {
          aspect-ratio: var(--desk-card-ratio, 86 / 54);
        }
      `;
      document.head.appendChild(style);
    }

    // 2. 桌布單張拖曳：只在手指按住嗰 1 張相時動態開啟 GPU 加速，放手即釋放記憶體！
    window.attachDeskCardInteractions = function(el, card) {
      let isDragging = false, startX = 0, startY = 0, initialLeft = 0, initialTop = 0, movedDistance = 0;
      let curDx = 0, curDy = 0, rafId = null;

      el.addEventListener('pointerdown', (e) => {
        if (typeof isDeskGlobalPinching !== 'undefined' && isDeskGlobalPinching) return;
        const activeCard = el._deskCard || card;
        if (!activeCard) return;
        e.stopPropagation();
        if (typeof autoCollapseSearchOnDeskTouch === 'function') autoCollapseSearchOnDeskTouch();
        if (typeof bringCardToFront === 'function') bringCardToFront(activeCard, el);
        isDragging = true;
        window._deskDraggingCardId = activeCard.id;
        movedDistance = 0;
        curDx = 0;
        curDy = 0;
        startX = e.clientX;
        startY = e.clientY;
        initialLeft = activeCard.deskX || 0;
        initialTop = activeCard.deskY || 0;
        el.style.willChange = 'transform';
        try { el.setPointerCapture(e.pointerId); } catch (_) {}
      });

      el.addEventListener('pointermove', (e) => {
        if (!isDragging || (typeof isDeskGlobalPinching !== 'undefined' && isDeskGlobalPinching)) return;
        const activeCard = el._deskCard || card;
        if (!activeCard) return;
        const zoomRatio = ((deskBgConfig && deskBgConfig.zoom) || 100) / 100;
        curDx = (e.clientX - startX) / zoomRatio;
        curDy = (e.clientY - startY) / zoomRatio;
        movedDistance = Math.hypot(e.clientX - startX, e.clientY - startY);

        if (movedDistance > 4 && !rafId) {
          rafId = requestAnimationFrame(() => {
            rafId = null;
            if (!isDragging) return;
            const cNow = el._deskCard || activeCard;
            const sc = cNow.deskScale || ((deskBgConfig.defaultCardScale || 100) / 100);
            const rot = cNow.deskRot || 0;
            el.style.transform = `translate3d(${Math.round(curDx)}px, ${Math.round(curDy)}px, 0) rotate(${rot}deg) scale(${sc})`;
          });
        }
      });

      const finishPointerDrag = (e) => {
        if (!isDragging) return;
        const activeCard = el._deskCard || card;
        isDragging = false;
        window._deskDraggingCardId = null;
        if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
        el.style.willChange = 'auto';
        try { el.releasePointerCapture(e.pointerId); } catch (_) {}
        if (!activeCard) return;

        const sc = activeCard.deskScale || ((deskBgConfig.defaultCardScale || 100) / 100);
        const rot = activeCard.deskRot || 0;

        if (movedDistance > 4) {
          activeCard.deskX = Math.round(initialLeft + curDx);
          activeCard.deskY = Math.round(initialTop + curDy);
          el.style.left = `${activeCard.deskX}px`;
          el.style.top = `${activeCard.deskY}px`;
          el.style.transform = `rotate(${rot}deg) scale(${sc})`;
        } else if (movedDistance < 6 && !(typeof isDeskGlobalPinching !== 'undefined' && isDeskGlobalPinching)) {
          activeCard.deskFlipped = !activeCard.deskFlipped;
          if (activeCard.deskFlipped && typeof window.ensureDeskCardBackFace === 'function') {
            window.ensureDeskCardBackFace(el, activeCard);
          }
          const inner = el.querySelector('.desk-flip-inner');
          if (inner) inner.classList.toggle('rotate-y-180', activeCard.deskFlipped);
        }
        saveCardToDB(activeCard);
      };

      el.addEventListener('pointerup', finishPointerDrag);
      el.addEventListener('pointercancel', finishPointerDrag);
    };

    // 3. 卡冊排序與欄數控制邏輯
    window.setBinderSortMode = function(mode) {
      binderSortMode = mode;
      try { localStorage.setItem('cheki_binder_sort', mode); } catch (_) {}
      renderBinder();
    };

    window.cycleBinderSortMode = function() {
      const order = ['date_desc', 'date_asc', 'created_desc'];
      const next = order[(order.indexOf(binderSortMode) + 1) % order.length];
      window.setBinderSortMode(next);
    };

    window.setBinderColCount = function(cols) {
      binderColCount = Number(cols) || 2;
      try { localStorage.setItem('cheki_binder_cols', String(binderColCount)); } catch (_) {}
      applyBinderGridColumnsUI();
      updateBinderUpgradeToolbarUI();
    };

    window.selectBinderTagDirect = function(tagId) {
      if (typeof selectedTagFilter !== 'undefined') {
        selectedTagFilter = (selectedTagFilter === tagId && tagId !== 'ALL') ? 'ALL' : tagId;
      }
      renderBinder();
    };

    window.openRandomChekiInspect = function() {
      const pool = typeof getFilteredCards === 'function' && getFilteredCards().length > 0 ? getFilteredCards() : cards;
      if (!pool || pool.length === 0) return;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (pick) openInspectModal(pick.id);
    };

    function sortCardsList(list) {
      const arr = [...list];
      if (binderSortMode === 'date_desc') {
        arr.sort((a, b) => (b.date || '').localeCompare(a.date || '') || ((b.createdAt || 0) - (a.createdAt || 0)));
      } else if (binderSortMode === 'date_asc') {
        arr.sort((a, b) => (a.date || '').localeCompare(b.date || '') || ((a.createdAt || 0) - (b.createdAt || 0)));
      } else {
        arr.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      }
      return arr;
    }

    function applyBinderGridColumnsUI() {
      const grid = document.getElementById('binderGrid');
      if (!grid) return;
      grid.classList.remove('grid-cols-2', 'grid-cols-3', 'grid-cols-4', 'gap-3', 'gap-2', 'gap-1.5', 'cols-3-mode', 'cols-4-mode');
      if (binderColCount === 3) {
        grid.classList.add('grid-cols-3', 'gap-2', 'cols-3-mode');
      } else if (binderColCount === 4) {
        grid.classList.add('grid-cols-4', 'gap-1.5', 'cols-4-mode');
      } else {
        grid.classList.add('grid-cols-2', 'gap-3');
      }
      grid.querySelectorAll('img').forEach(img => {
        img.loading = 'lazy';
        img.decoding = 'async';
      });
    }

    function updateBinderUpgradeToolbarUI() {
      const sec = document.getElementById('tab-binder');
      const memberPills = document.getElementById('memberFilterPills');
      const grid = document.getElementById('binderGrid');
      if (!sec || !memberPills || !grid) return;

      let tagBar = document.getElementById('binderDirectTagPills');
      if (!tagBar) {
        tagBar = document.createElement('div');
        tagBar.id = 'binderDirectTagPills';
        tagBar.className = 'flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5';
        memberPills.insertAdjacentElement('afterend', tagBar);
      }

      const allOpts = typeof getAllChekiTagOptions === 'function' ? getAllChekiTagOptions() : [];
      const curTag = typeof selectedTagFilter !== 'undefined' ? selectedTagFilter : 'ALL';
      const q = (document.getElementById('searchInput')?.value || '').trim();
      const basePool = cards.filter(c => {
        if (!cardBelongsToAlbum(c, selectedAlbumFilter)) return false;
        if (selectedMemberFilter !== 'ALL' && (c.member || '未命名').trim() !== selectedMemberFilter) return false;
        if (favOnlyFilter && !c.fav) return false;
        if (q && !cardMatchesSearchQuery(c, q)) return false;
        return true;
      });

      tagBar.innerHTML = `
        <button type="button" onclick="selectBinderTagDirect('ALL')" class="px-2.5 py-1 rounded-full text-[11px] font-black border-2 border-cheki-dark shrink-0 transition ${curTag === 'ALL' ? 'bg-pink-500 text-white' : 'bg-pink-50 text-zinc-700'}">
          ${escHtml(typeof window.t === 'function' ? window.t('tag.all') : '🏷️ 全部類型')} (${basePool.length})
        </button>
      ` + allOpts.map(opt => {
        const cnt = basePool.filter(c => Array.isArray(c.chekiTags) && c.chekiTags.includes(opt.id)).length;
        const active = curTag === opt.id;
        return `
          <button type="button" onclick="selectBinderTagDirect('${escJsAttr(opt.id)}')" class="px-2.5 py-1 rounded-full text-[11px] font-black border-2 border-cheki-dark shrink-0 transition active:scale-95 ${active ? 'bg-blue-500 text-white shadow-sm' : 'bg-white text-zinc-700'}">
            ${escHtml(opt.label)} (${cnt})
          </button>
        `;
      }).join('');
    }

    const FULLSCREEN_MODAL_IDS = [
      'backupModal', 'cloudSyncModal', 'oshiLedgerModal', 'luckyGachaModal',
      'countdownModal', 'editCardModal', 'inspectModal', 'chekiPosterModal',
      'milestoneHallModal', 'statsWrappedModal', 'idolReportCardModal', 'flipVideoModal',
      'createChekiSetModal', 'slotCardPickerModal', 'quickMoveAlbumsModal',
      'batchAlbumPickerModal', 'batchTagModal', 'batchEditCardsModal',
      'showcaseCardModal', 'liveCameraModal', 'cropperModal', 'flashcardModal',
    ];

    window.syncDeskModalPauseState = function() {
      const body = document.body;
      if (!body || !body.classList) return false;
      const anyOpen = FULLSCREEN_MODAL_IDS.some(id => {
        const el = document.getElementById(id);
        return Boolean(el && !el.classList.contains('hidden'));
      });
      body.classList.toggle('cheki-modal-open', anyOpen);
      return anyOpen;
    };

    function bindDeskModalPauseObservers() {
      window.syncDeskModalPauseState();
      if (typeof MutationObserver !== 'function' || !document.body) return;
      if (window._deskModalObserverBound) return;
      window._deskModalObserverBound = true;

      const observed = typeof WeakSet === 'function' ? new WeakSet() : null;
      const classObs = new MutationObserver(() => {
        window.syncDeskModalPauseState();
      });

      const attachIfModal = (el) => {
        if (!el || el.nodeType !== 1) return;
        if (FULLSCREEN_MODAL_IDS.includes(el.id)) {
          if (observed) {
            if (observed.has(el)) return;
            observed.add(el);
          }
          try {
            classObs.observe(el, { attributes: true, attributeFilter: ['class'] });
          } catch (_) {}
        }
      };

      FULLSCREEN_MODAL_IDS.forEach(id => attachIfModal(document.getElementById(id)));

      const bodyObs = new MutationObserver((mutations) => {
        let sawNewModal = false;
        for (const m of mutations) {
          if (!m.addedNodes) continue;
          for (const node of m.addedNodes) {
            if (!node || node.nodeType !== 1) continue;
            if (FULLSCREEN_MODAL_IDS.includes(node.id)) {
              attachIfModal(node);
              sawNewModal = true;
            } else if (typeof node.querySelector === 'function') {
              FULLSCREEN_MODAL_IDS.forEach(id => {
                const hit = node.id === id ? node : node.querySelector(`#${id}`);
                if (hit) {
                  attachIfModal(hit);
                  sawNewModal = true;
                }
              });
            }
          }
        }
        if (sawNewModal) window.syncDeskModalPauseState();
      });

      try {
        bodyObs.observe(document.body, { childList: true });
      } catch (_) {}
    }

    function initPerformanceAndBinderUpgrade() {
      injectSmoothPerformanceStyles();
      bindDeskModalPauseObservers();

      const origGetFiltered = window.getFilteredCards;
      if (typeof origGetFiltered === 'function' && !origGetFiltered._wrappedForSort) {
        window.getFilteredCards = function() {
          const rawList = origGetFiltered.apply(this, arguments);
          return sortCardsList(rawList);
        };
        window.getFilteredCards._wrappedForSort = true;
      }

      const origRenderBinder = window.renderBinder;
      if (typeof origRenderBinder === 'function' && !origRenderBinder._wrappedForUpgrade) {
        window.renderBinder = function() {
          origRenderBinder.apply(this, arguments);
          applyBinderGridColumnsUI();
          updateBinderUpgradeToolbarUI();
        };
        window.renderBinder._wrappedForUpgrade = true;
      }

      const origRenderDesk = window.renderDesk;
      if (typeof origRenderDesk === 'function' && !origRenderDesk._wrappedAsyncDecode) {
        window.renderDesk = function() {
          origRenderDesk.apply(this, arguments);
          document.querySelectorAll('#deskCardsLayer img').forEach(img => {
            img.decoding = 'async';
          });
        };
        window.renderDesk._wrappedAsyncDecode = true;
      }

      const origToggleInspectFav = window.toggleInspectFav;
      if (typeof origToggleInspectFav === 'function' && !origToggleInspectFav._wrappedFastFav) {
        window.toggleInspectFav = async function() {
          const card = cards.find(c => c.id === inspectingCardId);
          if (!card) return;
          card.fav = !card.fav;
          const favBtn = document.getElementById('inspectFavBtn');
          if (favBtn) favBtn.style.opacity = card.fav ? '1' : '0.4';
          await saveCardToDB(card);
          updateHeaderStats();
          if (currentTab !== 'desk' || favOnlyFilter) {
            renderCurrentTab();
          }
        };
        window.toggleInspectFav._wrappedFastFav = true;
      }

      if (currentTab === 'binder' && typeof window.renderBinder === 'function') {
        window.renderBinder();
      } else if (currentTab === 'desk' && typeof window.renderDesk === 'function') {
        window.renderDesk();
      }
    }

    window.ChekiBootstrap.register('performanceAndBinderUpgrade', 280, initPerformanceAndBinderUpgrade);
// =========================================================================
    // 🤖 Gemini AI 生成式拍立得超清重繪連接器（支援跳轉 Gemini App 咒語複製 + API 直連 + 無損換底圖）
    // =========================================================================
    const CHEKI_AI_PROMPT = [
      '請幫我將這張日本偶像拍立得（Cheki）進行超高畫質清晰化修復（Ultra-HD Photo Remaster）：',
      '1.【構圖與比例鎖定】：必須 100% 維持與原圖完全一致的長寬比例、鏡頭構圖與人物位置，嚴禁裁切、縮放或增減畫面元素；若原圖帶有拍立得純白相紙外框（Cheki 白邊），必須完整保留原本白邊比例與乾淨真實的相紙質感。',
      '2.【五官與造型嚴格保真】：100% 忠實保留相中所有人物原本的五官臉型、神韻表情、妝容、髮型、手勢動作、配飾、實際服裝顏色與材質細節，以及原本背景環境，絕對不要改變人物長相或自行腦補修改服裝配飾。',
      '3.【簽名與手寫字跡保護】：若相片或白邊上有親筆簽名、塗鴉、日期或手寫文字，必須 100% 原封不動保留原有筆跡位置、線條與墨色，嚴禁抹除、模糊或改寫成亂碼。',
      '4.【超清去反光與光影還原】：消除拍立得相紙表面的反光白霧、燈光眩光、過曝暗角與相紙顆粒噪點，自然提升眼神光、髮絲與衣裝紋理清晰度，還原清透真實的膚色與現場光線（切勿過度磨皮或產生塑膠感）。'
    ].join('\n');

    window.copyTextWithoutConsumingShareGesture = function(text) {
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
      } catch (_) {
        return false;
      }
    };

    window.dataUrlToFileSync = function(dataUrl, baseNamePrefix = 'ChekiPocket') {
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
        const cleanBase = String(baseNamePrefix || 'ChekiPocket').replace(/\.(jpg|jpeg|png|webp)$/i, '');
        const fileName = `${cleanBase}.${ext}`;
        const file = new File([bytes], fileName, { type: mime });
        return { file, blob, mime, ext, fileName };
      } catch (_) {
        return null;
      }
    };

    window.safeCanSharePayload = function(payload) {
      try {
        return typeof navigator.canShare === 'function' && navigator.canShare(payload);
      } catch (_) {
        return false;
      }
    };

    window.copyChekiAiPromptOnly = async function() {
      let copied = false;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(CHEKI_AI_PROMPT);
          copied = true;
        }
      } catch (_) {}
      if (!copied) copied = window.copyTextWithoutConsumingShareGesture(CHEKI_AI_PROMPT);
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(10);
      if (typeof window.showChekiToast === 'function') {
        window.showChekiToast(copied ? '📋 已複製拍立得 AI 超清修復指令！' : '⚠️ 無法自動存取剪貼簿，請手動複製', 3200);
      }
    };

    // 1. 一鍵同步複製指令並於「零 await」內呼叫手機系統分享（直達 Gemini App），徹底避免 iOS Safari User Activation 過期！
    window.launchGeminiAppRemaster = async function() {
      const imgSrc = currentUploadDataUrl || rawUploadDataUrl;
      if (!imgSrc) {
        alert('請先揀選或拍攝一張拍立得！');
        return;
      }

      const copiedSync = window.copyTextWithoutConsumingShareGesture(CHEKI_AI_PROMPT);
      if (window.ChekiNative?.isNative?.()) {
        if (!copiedSync && navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(CHEKI_AI_PROMPT).catch(() => {});
        }
        const okNative = await window.ChekiNative.exportOrShareFile({
          dataUrl: imgSrc,
          filename: `Cheki_For_Gemini_${Date.now()}.jpg`,
          title: 'Cheki AI Remaster',
          text: CHEKI_AI_PROMPT,
        });
        if (okNative) return;
      }
      const parsed = window.dataUrlToFileSync(imgSrc, `Cheki_For_Gemini_${Date.now()}`);

      if (parsed && typeof navigator.share === 'function') {
        const canWithText = window.safeCanSharePayload({ files: [parsed.file], text: CHEKI_AI_PROMPT });
        const canFileOnly = !canWithText && (typeof navigator.canShare !== 'function' || window.safeCanSharePayload({ files: [parsed.file] }));
        if (canWithText || canFileOnly) {
          if (typeof window.showChekiToast === 'function') {
            window.showChekiToast('📋 已複製修復指令！請揀「Gemini」並貼上指令 ✨', 4500);
          }
          try {
            await navigator.share(
              canWithText
                ? { title: 'Cheki AI 超高清修復', text: CHEKI_AI_PROMPT, files: [parsed.file] }
                : { title: 'Cheki AI 超高清修復', files: [parsed.file] }
            );
            if (!copiedSync && navigator.clipboard?.writeText) {
              navigator.clipboard.writeText(CHEKI_AI_PROMPT).catch(() => {});
            }
            return;
          } catch (err) {
            if (err && err.name === 'AbortError') return;
            console.warn('[ChekiPocket] launchGeminiAppRemaster share failed:', err);
          }
        }
      }

      // 若瀏覽器不支援直接 Share 檔案（桌面 / 部分瀏覽器），自動複製指令並下載圖片
      if (!copiedSync && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try { await navigator.clipboard.writeText(CHEKI_AI_PROMPT); } catch (_) {}
      }
      const a = document.createElement('a');
      let dlUrl = '';
      if (parsed && parsed.blob) {
        dlUrl = URL.createObjectURL(parsed.blob);
        a.href = dlUrl;
        a.download = parsed.fileName;
      } else {
        a.href = imgSrc;
        a.download = `Cheki_To_Gemini_${Date.now()}.jpg`;
      }
      a.click();
      if (dlUrl) setTimeout(() => URL.revokeObjectURL(dlUrl), 15000);
      if (typeof window.showChekiToast === 'function') {
        window.showChekiToast('📋 已複製「超清修復指令」並下載相片！請打開 Gemini 上傳貼上 ✨', 4800);
      }
    };

    // 2. 從手機相簿一鍵換入 Gemini 生成好的超清相片（100% 保留當前日期、場地、相簿、標籤與筆記！）
    window.handleImportGeminiRemasteredPhoto = function(e) {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          const maxSide = 3200;
          let w = img.naturalWidth, h = img.naturalHeight;
          if (w > maxSide || h > maxSide) {
            if (w > h) { h = Math.round(h * (maxSide / w)); w = maxSide; }
            else { w = Math.round(w * (maxSide / h)); h = maxSide; }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, w, h);

          const hdDataUrl = canvas.toDataURL('image/jpeg', 0.92);

          // 備份舊原圖以便隨時可按「🔄 還原原圖」退回
          if (typeof _preRemasterTrueOriginal !== 'undefined' && !_preRemasterTrueOriginal) {
            _preRemasterTrueOriginal = rawUploadDataUrl || currentUploadDataUrl;
          }

          rawUploadDataUrl = hdDataUrl;
          uncroppedOriginalDataUrl = hdDataUrl;
          currentUploadDataUrl = hdDataUrl;
          if (typeof _remasterMode !== 'undefined') _remasterMode = 1;
          if (typeof updateRemasterButtonUI === 'function') updateRemasterButtonUI();

          // 重設下方微調滑桿為 0 / 100%，直接展示 AI 最佳原貌
          if (typeof initFilterHistory === 'function') {
            initFilterHistory({ sharpen: 0, deglare: 0, brightness: 100, contrast: 100 });
          }
          const previewEl = document.getElementById('editPreviewImg');
          if (previewEl) previewEl.src = currentUploadDataUrl;
          document.getElementById('previewContainer')?.classList.remove('hidden');

          const sizeTag = document.getElementById('detectedSizeTag');
          if (sizeTag) {
            sizeTag.textContent = `🤖 已換入 Gemini AI 超清重繪底圖 (${w}×${h}px · 長按可對比舊圖)`;
          }
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
      e.target.value = '';
    };

    function renderGeminiAiToolbar() {
      const filterPanel = document.getElementById('sharpenSlider')?.closest('.bg-zinc-800');
      if (!filterPanel) return;

      let aiBox = document.getElementById('geminiAiBridgeBox');
      if (!aiBox) {
        aiBox = document.createElement('div');
        aiBox.id = 'geminiAiBridgeBox';
        aiBox.className = 'w-full rounded-xl bg-gradient-to-r from-indigo-950 via-blue-950 to-purple-950 p-2 border border-indigo-400/50 space-y-1.5';
        filterPanel.insertBefore(aiBox, filterPanel.firstElementChild);
      }

      aiBox.innerHTML = `
        <div class="flex items-center justify-between gap-1 px-0.5">
          <span class="text-[10px] font-black text-sky-300 flex items-center gap-1 truncate">✨ Gemini AI 生成式超清重繪（五官・簽名保真）</span>
          <button type="button" id="copyChekiAiPromptBtn" onclick="copyChekiAiPromptOnly()" class="px-2 py-0.5 rounded-md bg-white/15 hover:bg-white/25 text-sky-200 border border-sky-300/40 font-black text-[9.5px] shrink-0 active:scale-95 transition">📋 複製指令</button>
        </div>
        <div class="grid grid-cols-2 gap-1.5">
          <button type="button" onclick="launchGeminiAppRemaster()" class="py-2 px-2 rounded-lg bg-gradient-to-r from-blue-500 to-indigo-500 text-white font-black text-[11px] border border-white/50 shadow flex items-center justify-center gap-1 active:scale-95 transition">
            🤖 1. 傳去 Gemini 重繪
          </button>
          <label class="py-2 px-2 rounded-lg bg-emerald-400 text-zinc-950 font-black text-[11px] border border-white/60 shadow flex items-center justify-center gap-1 cursor-pointer active:scale-95 transition text-center">
            📥 2. 換入 AI 高清圖
            <input type="file" accept="image/*" class="hidden" onchange="handleImportGeminiRemasteredPhoto(event)">
          </label>
        </div>
      `;
    }

    window.ChekiBootstrap.register('geminiAiToolbar', 320, renderGeminiAiToolbar);
// =========================================================================
    // 🧩 連拍 Pose / 主題套組收藏館 ＋ 🎉 應援里程碑彩帶慶祝 & 🕰️ 時光機模組
    // =========================================================================
    let chekiSets = [];
    let pickingSlotSetId = null;
    let pickingSlotIndex = null;

    const MILESTONE_NUMBERS = [1, 10, 30, 50, 77, 100, 150, 200, 222, 250, 300, 333, 350, 400, 450, 500, 600, 700, 800, 900, 1000];

    function loadChekiSetsFromDB() {
      try {
        const cached = JSON.parse(localStorage.getItem('cheki_fast_sets') || 'null');
        if (Array.isArray(cached) && chekiSets.length === 0) chekiSets = cached;
      } catch (_) {}

      if (!db) return;
      try {
        const tx = db.transaction('meta', 'readonly');
        const req = tx.objectStore('meta').get('chekiSets');
        tx.oncomplete = () => {
          if (req.result && Array.isArray(req.result.value)) {
            chekiSets = req.result.value;
            try { localStorage.setItem('cheki_fast_sets', JSON.stringify(chekiSets)); } catch (_) {}
            renderAlbumsPoseSetsSection();
          }
        };
        tx.onerror = () => console.warn('[ChekiPocket DB] loadChekiSetsFromDB error', tx.error);
        tx.onabort = () => console.warn('[ChekiPocket DB] loadChekiSetsFromDB abort', tx.error);
      } catch (err) {
        if (err?.name === 'InvalidStateError') db = null;
      }
    }

    function saveChekiSetsToDB() {
      try { localStorage.setItem('cheki_fast_sets', JSON.stringify(chekiSets)); } catch (_) {}
      if (typeof window.runMainDbTx === 'function') {
        window.runMainDbTx('meta', 'readwrite', (tx) => {
          tx.objectStore('meta').put({ key: 'chekiSets', value: chekiSets });
        }, { actionLabel: '儲存連拍套組' });
      } else if (db) {
        try {
          const tx = db.transaction('meta', 'readwrite');
          tx.objectStore('meta').put({ key: 'chekiSets', value: chekiSets });
          tx.onerror = () => window.reportIndexedDBError?.(tx.error, '儲存連拍套組');
          tx.onabort = () => window.reportIndexedDBError?.(tx.error, '儲存連拍套組');
        } catch (err) {
          if (err?.name === 'InvalidStateError') db = null;
          window.reportIndexedDBError?.(err, '儲存連拍套組');
        }
      }
    }

    // 🎊 漫天應援彩帶特效引擎 (Canvas Confetti)
    window.fireCheerConfetti = function() {
      let canvas = document.getElementById('cheerConfettiCanvas');
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.id = 'cheerConfettiCanvas';
        canvas.className = 'fixed inset-0 pointer-events-none z-[120] w-full h-full';
        document.body.appendChild(canvas);
      }
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      const ctx = canvas.getContext('2d');
      const colors = ['#FF5C8A', '#38BDF8', '#FDE047', '#34D399', '#C084FC', '#60A5FA', '#FB923C'];

      const particles = Array.from({ length: 110 }, () => ({
        x: Math.random() * canvas.width,
        y: -20 - Math.random() * canvas.height * 0.4,
        w: 7 + Math.random() * 6,
        h: 10 + Math.random() * 8,
        color: colors[Math.floor(Math.random() * colors.length)],
        vx: (Math.random() - 0.5) * 5,
        vy: 3 + Math.random() * 5.5,
        rot: Math.random() * 360,
        vRot: (Math.random() - 0.5) * 10
      }));

      const startTime = performance.now();
      function frame(now) {
        const elapsed = now - startTime;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        let active = false;

        particles.forEach(p => {
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.06;
          p.rot += p.vRot;
          if (p.y < canvas.height + 30) active = true;

          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate((p.rot * Math.PI) / 180);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          ctx.restore();
        });

        if (active && elapsed < 3800) {
          requestAnimationFrame(frame);
        } else {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
      }
      requestAnimationFrame(frame);
    };

    // 🧩 在「📚 相簿」頁面渲染「連拍 Pose & 主題套組收藏館」與「🕰️ 應援時光機」
    function renderAlbumsPoseSetsSection() {
      const albumsSec = document.getElementById('tab-albums');
      if (!albumsSec) return;

      let wrap = document.getElementById('poseSetsAndMemoriesWrap');
      if (!wrap) {
        wrap = document.createElement('div');
        wrap.id = 'poseSetsAndMemoriesWrap';
        wrap.className = 'space-y-4';
        const firstBox = albumsSec.firstElementChild;
        if (firstBox) {
          firstBox.insertAdjacentElement('afterend', wrap);
        } else {
          albumsSec.prepend(wrap);
        }
      }

      // 計算「歷史上的今日 / 每月同日紀念」相片
      const now = new Date();
      const mmdd = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const ddOnly = `-${String(now.getDate()).padStart(2, '0')}`;
      const todayStr = getLocalDateISO(now);

      const exactYearMatches = cards.filter(c => c.date && c.date !== todayStr && c.date.slice(5) === mmdd);
      const monthlyMatches = cards.filter(c => c.date && c.date !== todayStr && c.date.endsWith(ddOnly));
      const memoryCards = exactYearMatches.length > 0 ? exactYearMatches : monthlyMatches.slice(0, 8);
      const memoryTitle = exactYearMatches.length > 0
        ? `🕰️ 歷史上的今日 (${mmdd}) 參戰回憶`
        : `🕰️ 每月 ${now.getDate()} 號 · 滿月參戰回憶`;

      const memoryHtml = memoryCards.length > 0 ? `
        <div class="neo-box bg-gradient-to-r from-amber-50 via-pink-50 to-sky-50 rounded-2xl p-3 space-y-2">
          <div class="flex items-center justify-between">
            <span class="font-black text-xs text-cheki-dark flex items-center gap-1">${escHtml(memoryTitle)} (${memoryCards.length}張)</span>
            <button type="button" onclick="openMilestoneHallModal()" class="px-2.5 py-0.5 rounded-full bg-amber-300 border border-cheki-dark text-[10px] font-black">🏆 榮譽殿堂 ▶</button>
          </div>
          <div class="flex gap-2 overflow-x-auto no-scrollbar py-0.5">
            ${memoryCards.map(c => `
              <div onclick="openInspectModal(${Number(c.id) || 0})" class="shrink-0 w-16 flex flex-col items-center cursor-pointer group">
                <div class="w-16 h-20 rounded-xl bg-white border-2 border-cheki-dark p-0.5 flex items-center justify-center overflow-hidden shadow-sm group-active:scale-95 transition">
                  <img src="${escHtml(typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(c) : (c.image || ''))}" data-thumb-card-id="${escHtml(c.id)}" loading="lazy" decoding="async" class="max-h-full max-w-full object-contain rounded">
                </div>
                <span class="text-[9px] font-black text-cheki-accent mt-0.5">${escHtml(c.date || '')}</span>
                <span class="text-[9px] font-bold text-zinc-600 truncate w-full text-center">${escHtml(c.member || '')}</span>
              </div>
            `).join('')}
          </div>
        </div>
      ` : '';

      const setsListHtml = chekiSets.length === 0 ? `
        <div class="text-center py-4 bg-pink-50/60 rounded-xl border-2 border-dashed border-pink-300 space-y-2">
          <p class="text-xs font-black text-zinc-600">尚未建立連拍套組（例如：S-M-I-L-E 字母五連拍 ✨）</p>
          <div class="flex justify-center gap-1.5 flex-wrap px-2">
            <button type="button" onclick="createPresetChekiSet('SMILE')" class="px-3 py-1 rounded-xl bg-blue-500 text-white neo-btn text-[11px] font-black">+ 一鍵建立「S-M-I-L-E」5連拍</button>
            <button type="button" onclick="openCreateSetModal()" class="px-3 py-1 rounded-xl bg-white neo-btn text-[11px] font-black">+ 自訂套組</button>
          </div>
        </div>
      ` : chekiSets.map(set => {
        const filledCount = set.slots.filter(s => s.cardId && cards.some(c => c.id === s.cardId)).length;
        const totalSlots = set.slots.length;
        const isComplete = filledCount === totalSlots && totalSlots > 0;
        const safeSetId = escJsAttr(set.id);

        return `
          <div class="rounded-2xl border-2 border-cheki-dark ${isComplete ? 'bg-gradient-to-br from-sky-50 via-pink-50 to-amber-50' : 'bg-zinc-50'} p-2.5 space-y-2 shadow-sm">
            <div class="flex items-center justify-between gap-1">
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="font-black text-xs truncate">${escHtml(set.title)}</span>
                  <span class="px-2 py-0.5 rounded-full text-[9px] font-black border border-cheki-dark shrink-0 ${isComplete ? 'bg-emerald-300 text-cheki-dark' : 'bg-white text-zinc-600'}">
                    ${isComplete ? `🎉 ${filledCount}/${totalSlots} 已集齊！` : `${filledCount}/${totalSlots} 收集進度`}
                  </span>
                </div>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                ${filledCount > 0 ? `<button type="button" onclick="exportChekiSetBanner('${safeSetId}')" class="px-2 py-0.5 rounded-lg bg-amber-200 border border-cheki-dark text-[10px] font-black" title="合成連拍橫幅長圖">📸 橫幅圖</button>` : ''}
                <button type="button" onclick="addSlotToExistingSet('${safeSetId}')" class="px-1.5 py-0.5 rounded-lg bg-white border border-cheki-dark text-[10px] font-black" title="加一格">+格</button>
                <button type="button" onclick="deleteChekiSet('${safeSetId}')" class="px-1.5 py-0.5 rounded-lg bg-rose-100 border border-cheki-dark text-[10px] font-black" title="刪除套組">🗑️</button>
              </div>
            </div>

            <div class="flex gap-2 overflow-x-auto no-scrollbar py-1">
              ${set.slots.map((slot, sIdx) => {
                const card = cards.find(c => c.id === slot.cardId);
                if (card) {
                  return `
                    <div class="shrink-0 w-20 flex flex-col items-center relative group">
                      <div onclick="openInspectModal(${Number(card.id) || 0})" class="w-20 h-28 rounded-xl bg-white border-2 border-cheki-dark p-1 flex items-center justify-center overflow-hidden shadow cursor-pointer relative">
                        <img src="${escHtml(typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(card) : (card.image || ''))}" data-thumb-card-id="${escHtml(card.id)}" loading="lazy" decoding="async" class="max-h-full max-w-full object-contain rounded">
                        <span class="absolute top-1 left-1 px-1.5 py-0.2 rounded-md bg-cheki-accent text-white border border-cheki-dark text-[9px] font-black shadow-sm">${escHtml(slot.label || (sIdx + 1))}</span>
                      </div>
                      <button type="button" onclick="openSlotCardPicker('${safeSetId}', ${sIdx})" class="mt-1 text-[9px] font-black text-blue-600 underline">換相</button>
                    </div>
                  `;
                } else {
                  return `
                    <div onclick="openSlotCardPicker('${safeSetId}', ${sIdx})" class="shrink-0 w-20 h-28 rounded-xl bg-white/80 border-2 border-dashed border-zinc-400 hover:border-cheki-accent flex flex-col items-center justify-center p-1 cursor-pointer active:scale-95 transition">
                      <span class="px-2 py-0.5 rounded-full bg-pink-100 border border-pink-300 text-[10px] font-black text-cheki-accent mb-1">${escHtml(slot.label || ('#' + (sIdx + 1)))}</span>
                      <span class="text-lg text-zinc-400">＋</span>
                      <span class="text-[9px] font-bold text-zinc-400">點此放入</span>
                    </div>
                  `;
                }
              }).join('')}
            </div>
          </div>
        `;
      }).join('');

      wrap.innerHTML = `
        ${memoryHtml}
        <div class="neo-box bg-white rounded-2xl p-3.5 space-y-2.5">
          <div class="flex items-center justify-between">
            <div>
              <h3 class="font-black text-sm flex items-center gap-1">🧩 連拍 Pose & 主題套組收藏館</h3>
              <p class="text-[10px] text-zinc-500 font-bold">將連拍字母 Pose 或同場全員 Cheki 按順序並排展示 ✨</p>
            </div>
            <div class="flex gap-1 shrink-0">
              <button type="button" onclick="openMilestoneHallModal()" class="px-2.5 py-1 rounded-xl bg-amber-200 neo-btn text-[11px] font-black">🏆 殿堂</button>
              <button type="button" onclick="openCreateSetModal()" class="px-2.5 py-1 rounded-xl bg-cheki-accent text-white neo-btn text-[11px] font-black">+ 新增套組</button>
            </div>
          </div>
          <div class="space-y-2.5">${setsListHtml}</div>
        </div>
      `;
    }

    // 建立新套組與揀相入格視窗
    function ensureSetAndMilestoneModalsExist() {
      if (document.getElementById('chekiSetModalsWrapper')) return;
      const div = document.createElement('div');
      div.id = 'chekiSetModalsWrapper';
      div.innerHTML = `
        <!-- 1. 新增連拍套組視窗 -->
        <div id="createChekiSetModal" class="hidden fixed inset-0 z-[94] bg-black/80 flex items-center justify-center p-4">
          <div class="bg-white w-full max-w-sm rounded-3xl neo-box p-4 space-y-3">
            <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
              <h3 class="font-black text-base">🧩 建立連拍 Pose / 主題套組</h3>
              <button type="button" onclick="document.getElementById('createChekiSetModal').classList.add('hidden')" class="w-8 h-8 rounded-full bg-pink-100 neo-btn font-black">✕</button>
            </div>
            <div class="space-y-1.5">
              <p class="text-[11px] font-black text-zinc-600">⚡ 一鍵套用熱門連拍範本：</p>
              <div class="grid grid-cols-2 gap-1.5">
                <button type="button" onclick="fillSetTemplate('🔤 S-M-I-L-E 五連拍', 'S, M, I, L, E')" class="py-1.5 px-2 rounded-xl bg-blue-100 border border-cheki-dark text-[11px] font-black text-blue-900">🔤 S-M-I-L-E (5格)</button>
                <button type="button" onclick="fillSetTemplate('💖 L-O-V-E 愛心連拍', 'L, O, V, E')" class="py-1.5 px-2 rounded-xl bg-pink-100 border border-cheki-dark text-[11px] font-black text-pink-900">💖 L-O-V-E (4格)</button>
                <button type="button" onclick="fillSetTemplate('🌟 大特典會成員收集', '成員A, 成員B, 成員C, 成員D')" class="py-1.5 px-2 rounded-xl bg-amber-100 border border-cheki-dark text-[11px] font-black text-amber-900">🌟 成員收集 (4格)</button>
                <button type="button" onclick="fillSetTemplate('👗 主題衣裝三連拍', '全身, 半身, 特寫')" class="py-1.5 px-2 rounded-xl bg-emerald-100 border border-cheki-dark text-[11px] font-black text-emerald-900">👗 衣裝三連拍 (3格)</button>
              </div>
            </div>
            <div>
              <label class="text-xs font-black block mb-1">套組名稱 *</label>
              <input id="newSetTitleInput" type="text" placeholder="例：🔤 S-M-I-L-E 五連拍" class="w-full px-3 py-2 rounded-xl border-2 border-cheki-dark text-xs font-bold">
            </div>
            <div>
              <label class="text-xs font-black block mb-1">各格標籤（用逗號分隔，決定格數與順序）*</label>
              <input id="newSetSlotsInput" type="text" value="S, M, I, L, E" placeholder="例：S, M, I, L, E 或 1, 2, 3, 4" class="w-full px-3 py-2 rounded-xl border-2 border-cheki-dark text-xs font-bold">
            </div>
            <button type="button" onclick="confirmCreateChekiSet()" class="w-full py-2.5 rounded-2xl bg-cheki-accent text-white neo-btn font-black text-xs">✨ 立即建立套組</button>
          </div>
        </div>

        <!-- 2. 為套組單一格子揀選 Cheki 視窗 -->
        <div id="slotCardPickerModal" class="hidden fixed inset-0 z-[95] bg-black/80 flex items-center justify-center p-3">
          <div class="bg-cheki-surface w-full max-w-md rounded-3xl neo-box p-4 flex flex-col max-h-[88vh]">
            <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
              <h3 id="slotPickerTitle" class="font-black text-sm">🎴 選擇要放入此格的 Cheki</h3>
              <button type="button" onclick="document.getElementById('slotCardPickerModal').classList.add('hidden')" class="w-8 h-8 rounded-full bg-white neo-btn font-black">✕</button>
            </div>
            <div class="flex gap-1.5 my-2">
              <input id="slotPickerSearch" type="text" placeholder="搜尋成員、日期、筆記 (如 T pose)..." oninput="renderSlotPickerGrid()" class="flex-1 px-3 py-1.5 rounded-xl border-2 border-cheki-dark text-xs font-bold bg-white">
              <button type="button" onclick="assignCardToSlot(null)" class="px-2.5 py-1.5 rounded-xl bg-rose-100 border border-cheki-dark text-[11px] font-black text-rose-700 shrink-0">清空此格</button>
            </div>
            <div id="slotPickerGrid" class="flex-1 overflow-y-auto grid grid-cols-3 gap-2 py-1 pr-1"></div>
          </div>
        </div>

        <!-- 3. 🏆 應援里程碑榮譽殿堂 & 慶祝證書視窗 -->
        <div id="milestoneHallModal" class="hidden fixed inset-0 z-[96] bg-black/85 flex items-center justify-center p-3 overflow-y-auto">
          <div class="bg-[#FFF9FB] w-full max-w-md rounded-3xl neo-box p-4 space-y-3.5 max-h-[92vh] overflow-y-auto">
            <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
              <div class="flex items-center gap-1.5">
                <span class="text-2xl">🏆</span>
                <div>
                  <h3 class="font-black text-base">應援里程碑 & 紀念卡殿堂</h3>
                  <p class="text-[10px] text-zinc-500 font-bold">見證你與推し累積的每一個重要時刻 ✨</p>
                </div>
              </div>
              <button type="button" onclick="document.getElementById('milestoneHallModal').classList.add('hidden')" class="w-8 h-8 rounded-full bg-white neo-btn font-black">✕</button>
            </div>
            <div id="milestoneHallContent" class="space-y-3"></div>
          </div>
        </div>
      `;
      document.body.appendChild(div);
    }

    window.openCreateSetModal = function() {
      ensureSetAndMilestoneModalsExist();
      document.getElementById('newSetTitleInput').value = '🔤 S-M-I-L-E 五連拍';
      document.getElementById('newSetSlotsInput').value = 'S, M, I, L, E';
      document.getElementById('createChekiSetModal').classList.remove('hidden');
    };

    window.fillSetTemplate = function(title, slotsStr) {
      document.getElementById('newSetTitleInput').value = title;
      document.getElementById('newSetSlotsInput').value = slotsStr;
    };

    window.createPresetChekiSet = function(type) {
      ensureSetAndMilestoneModalsExist();
      if (type === 'SMILE') {
        chekiSets.unshift({
          id: 'set_' + Date.now(),
          title: '🔤 S-M-I-L-E 五連拍套組',
          slots: ['S', 'M', 'I', 'L', 'E'].map(lbl => ({ label: lbl, cardId: null })),
          createdAt: Date.now()
        });
        saveChekiSetsToDB();
        renderAlbumsPoseSetsSection();
      }
    };

    window.confirmCreateChekiSet = function() {
      const title = (document.getElementById('newSetTitleInput').value || '').trim() || '✨ 主題連拍套組';
      const rawSlots = (document.getElementById('newSetSlotsInput').value || '').split(/[,，、\s]+/).map(s => s.trim()).filter(Boolean);
      const labels = rawSlots.length > 0 ? rawSlots : ['1', '2', '3', '4'];

      chekiSets.unshift({
        id: 'set_' + Date.now(),
        title,
        slots: labels.map(lbl => ({ label: lbl, cardId: null })),
        createdAt: Date.now()
      });
      saveChekiSetsToDB();
      document.getElementById('createChekiSetModal').classList.add('hidden');
      renderAlbumsPoseSetsSection();
    };

    window.addSlotToExistingSet = function(setId) {
      const set = chekiSets.find(s => s.id === setId);
      if (!set) return;
      const lbl = prompt('請輸入新格子的標籤名稱（例如字母或成員名）：', `#${set.slots.length + 1}`);
      if (lbl === null) return;
      set.slots.push({ label: lbl.trim() || `#${set.slots.length + 1}`, cardId: null });
      saveChekiSetsToDB();
      renderAlbumsPoseSetsSection();
    };

    window.deleteChekiSet = function(setId) {
      if (!confirm('確定要刪除這個連拍套組展示架嗎？（相片本身不會被刪除）')) return;
      chekiSets = chekiSets.filter(s => s.id !== setId);
      saveChekiSetsToDB();
      renderAlbumsPoseSetsSection();
    };

    window.openSlotCardPicker = function(setId, slotIdx) {
      ensureSetAndMilestoneModalsExist();
      pickingSlotSetId = setId;
      pickingSlotIndex = slotIdx;
      const set = chekiSets.find(s => s.id === setId);
      const slot = set?.slots?.[slotIdx];
      document.getElementById('slotPickerTitle').textContent = `🎴 揀選放入【${set?.title || ''} · ${slot?.label || ''}】的相片`;
      document.getElementById('slotPickerSearch').value = '';
      renderSlotPickerGrid();
      document.getElementById('slotCardPickerModal').classList.remove('hidden');
    };

    window.renderSlotPickerGrid = function() {
      const grid = document.getElementById('slotPickerGrid');
      if (!grid) return;
      const q = (document.getElementById('slotPickerSearch')?.value || '').trim();
      const filtered = cards.filter(c => !q || cardMatchesSearchQuery(c, q));

      grid.innerHTML = filtered.map(c => `
        <div onclick="assignCardToSlot(${Number(c.id) || 0})" class="rounded-2xl p-1.5 border-2 border-zinc-200 hover:border-cheki-accent bg-white cursor-pointer flex flex-col items-center active:scale-95 transition">
          <div class="w-full aspect-[3/4] flex items-center justify-center overflow-hidden rounded-lg bg-zinc-50">
            <img src="${escHtml(typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(c) : (c.image || ''))}" data-thumb-card-id="${escHtml(c.id)}" loading="lazy" decoding="async" class="max-h-full max-w-full object-contain">
          </div>
          <p class="font-black text-[11px] truncate w-full text-center mt-1">${escHtml(c.member || '')}</p>
          <p class="text-[9px] text-zinc-500 font-bold">${escHtml(c.date || '')}</p>
        </div>
      `).join('');
    };

    window.assignCardToSlot = function(cardId) {
      const set = chekiSets.find(s => s.id === pickingSlotSetId);
      if (set && set.slots[pickingSlotIndex]) {
        set.slots[pickingSlotIndex].cardId = cardId;
        saveChekiSetsToDB();
        renderAlbumsPoseSetsSection();

        // 若剛好集齊成套，自動噴發彩帶慶祝！
        const allFilled = set.slots.every(s => s.cardId && cards.some(c => c.id === s.cardId));
        if (cardId && allFilled) {
          window.fireCheerConfetti();
        }
      }
      document.getElementById('slotCardPickerModal').classList.add('hidden');
    };

    // 📸 一鍵將連拍套組輸出為「橫向一字排開紀念長圖」
    window.exportChekiSetBanner = async function(setId) {
      const set = chekiSets.find(s => s.id === setId);
      if (!set) return;
      const validSlots = set.slots.map(s => ({ label: s.label, card: cards.find(c => c.id === s.cardId) })).filter(x => x.card);
      if (validSlots.length === 0) return;

      const n = validSlots.length;
      const cellW = 360, cellH = 490, gap = 24, pad = 48, headerH = 130;
      const canvasW = pad * 2 + n * cellW + (n - 1) * gap;
      const canvasH = pad * 2 + headerH + cellH + 55;

      const canvas = document.createElement('canvas');
      canvas.width = canvasW;
      canvas.height = canvasH;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      const grad = ctx.createLinearGradient(0, 0, canvasW, canvasH);
      grad.addColorStop(0, '#E0F2FE');
      grad.addColorStop(0.5, '#FCE7F3');
      grad.addColorStop(1, '#FEF3C7');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvasW, canvasH);

      ctx.fillStyle = '#272228';
      ctx.font = '900 44px "Zen Maru Gothic", sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText(set.title, pad, pad);

      ctx.fillStyle = '#FF5C8A';
      ctx.font = '900 26px "Zen Maru Gothic", sans-serif';
      ctx.fillText(`✨ 共 ${n} 連拍套組達成紀念 · ChekiPocket`, pad, pad + 62);

      const loadImg = (src) => new Promise(res => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = () => res(null);
        im.src = src;
      });
      const imgs = await Promise.all(validSlots.map(async v => {
        const src = v.card.image || (typeof window.getCardFullImage === 'function' ? await window.getCardFullImage(v.card, { bypassLru: true }) : '');
        return loadImg(src);
      }));

      validSlots.forEach((item, idx) => {
        const x = pad + idx * (cellW + gap);
        const y = pad + headerH;

        ctx.fillStyle = '#272228';
        ctx.fillRect(x + 6, y + 6, cellW, cellH);
        ctx.fillStyle = '#FFFDF9';
        ctx.fillRect(x, y, cellW, cellH);
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#272228';
        ctx.strokeRect(x, y, cellW, cellH);

        const img = imgs[idx];
        if (img) {
          const sc = Math.min((cellW - 24) / img.naturalWidth, (cellH - 80) / img.naturalHeight);
          const dw = Math.round(img.naturalWidth * sc);
          const dh = Math.round(img.naturalHeight * sc);
          ctx.drawImage(img, x + Math.round((cellW - dw) / 2), y + 14 + Math.round((cellH - 80 - dh) / 2), dw, dh);
        }

        // 底部印上套組字母或格數標籤
        ctx.fillStyle = '#272228';
        ctx.font = '900 34px "Zen Maru Gothic", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`[ ${item.label} ]`, x + cellW / 2, y + cellH - 48);
        ctx.textAlign = 'left';
      });

      const bannerUrl = canvas.toDataURL('image/jpeg', 0.96);
      const bannerName = `${set.title.replace(/\s+/g, '_')}_連拍套組.jpg`;
      if (window.ChekiNative?.isNative?.()) {
        window.ChekiNative.exportOrShareFile({ dataUrl: bannerUrl, filename: bannerName, title: set.title });
        return;
      }
      const a = document.createElement('a');
      a.href = bannerUrl;
      a.download = bannerName;
      a.click();
    };

    // 🏆 打開「應援里程碑 & 第 1 / 100 / 200 / 300 張紀念殿堂」
    window.openMilestoneHallModal = function(customBannerTitle) {
      ensureSetAndMilestoneModalsExist();
      window.fireCheerConfetti();

      const total = cards.length;
      const idolList = typeof getIdolCounts === 'function' ? getIdolCounts() : [];
      const topIdol = idolList[0] || { member: (typeof window.t === 'function' ? window.t('binder.unnamed') : '未命名'), count: 0 };

      // 按拍攝日期與建立時間由舊到新排序，自動找出「第 1 張、第 50 張、第 100 張、第 200 張、第 300 張」紀念卡！
      const chronological = [...cards].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || ((a.createdAt || 0) - (b.createdAt || 0)));

      const nextTotalMilestone = MILESTONE_NUMBERS.find(m => m > total) || (Math.ceil((total + 1) / 100) * 100);
      const nextOshiMilestone = MILESTONE_NUMBERS.find(m => m > topIdol.count) || (Math.ceil((topIdol.count + 1) / 50) * 50);
      const totalPct = Math.min(100, Math.round((total / nextTotalMilestone) * 100));
      const oshiPct = Math.min(100, Math.round((topIdol.count / nextOshiMilestone) * 100));

      const landmarkIndices = [1, 10, 50, 100, 150, 200, 222, 250, 300, 400, 500].filter(n => n <= chronological.length);

      const contentBox = document.getElementById('milestoneHallContent');
      contentBox.innerHTML = `
        <!-- 榮譽證書主卡 -->
        <div class="rounded-3xl border-2 border-cheki-dark bg-gradient-to-br from-sky-200 via-pink-100 to-amber-100 p-4 space-y-3 shadow-md relative overflow-hidden">
          <div class="flex justify-between items-start">
            <div>
              <span class="px-2.5 py-0.5 rounded-full bg-white border border-cheki-dark text-[10px] font-black text-cheki-accent">🎉 OSHIKATSU MILESTONE</span>
              <h4 class="font-black text-lg text-cheki-dark mt-1">${customBannerTitle ? escHtml(customBannerTitle) : `累積珍藏 ${total} 張 Cheki 達成！`}</h4>
              <p class="text-xs font-bold text-zinc-700">👑 主推 ${escHtml(topIdol.member)}：已累積 ${topIdol.count} 張拍立得 💙</p>
            </div>
            <button type="button" onclick="fireCheerConfetti()" class="px-2.5 py-1 rounded-xl bg-white neo-btn text-xs font-black shrink-0">🎊 放彩帶</button>
          </div>

          <!-- 下一里程碑進度條 -->
          <div class="bg-white/90 rounded-2xl border-2 border-cheki-dark p-2.5 space-y-2">
            <div>
              <div class="flex justify-between text-[11px] font-black">
                <span>🎯 總數下一目標：${nextTotalMilestone} 張（仲差 ${nextTotalMilestone - total} 張）</span>
                <span class="text-cheki-accent">${total} / ${nextTotalMilestone}</span>
              </div>
              <div class="w-full h-2.5 rounded-full bg-pink-100 border border-cheki-dark overflow-hidden mt-1">
                <div class="h-full bg-cheki-accent" style="width: ${totalPct}%"></div>
              </div>
            </div>
            <div>
              <div class="flex justify-between text-[11px] font-black">
                <span>💙 ${escHtml(topIdol.member)} 下一目標：${nextOshiMilestone} 張（仲差 ${nextOshiMilestone - topIdol.count} 張）</span>
                <span class="text-blue-600">${topIdol.count} / ${nextOshiMilestone}</span>
              </div>
              <div class="w-full h-2.5 rounded-full bg-blue-100 border border-cheki-dark overflow-hidden mt-1">
                <div class="h-full bg-blue-500" style="width: ${oshiPct}%"></div>
              </div>
            </div>
          </div>
        </div>

        <!-- 歷史第 N 張紀念 Cheki 自動回顧牆 -->
        <div class="neo-box bg-white rounded-2xl p-3 space-y-2">
          <h4 class="font-black text-xs text-cheki-dark">🏅 你的歷史里程碑紀念卡（按參戰時間自動定位）：</h4>
          <div class="grid grid-cols-3 gap-2">
            ${landmarkIndices.map(num => {
              const c = chronological[num - 1];
              if (!c) return '';
              const badgeLabel = num === 1 ? '🌱 第 1 張初見' : `🏆 第 ${num} 張`;
              return `
                <div onclick="document.getElementById('milestoneHallModal').classList.add('hidden');openInspectModal(${Number(c.id) || 0});" class="rounded-xl border-2 border-cheki-dark bg-pink-50/50 p-1.5 flex flex-col items-center cursor-pointer active:scale-95 transition">
                  <span class="px-2 py-0.5 rounded-full bg-amber-300 border border-cheki-dark text-[9px] font-black mb-1">${badgeLabel}</span>
                  <div class="w-full aspect-[3/4] bg-white rounded-lg flex items-center justify-center overflow-hidden p-0.5">
                    <img src="${escHtml(typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(c) : (c.image || ''))}" data-thumb-card-id="${escHtml(c.id)}" loading="lazy" decoding="async" class="max-h-full max-w-full object-contain rounded">
                  </div>
                  <span class="text-[10px] font-black truncate w-full text-center mt-1">${escHtml(c.member || '')}</span>
                  <span class="text-[9px] font-bold text-zinc-500">${escHtml(c.date || '')}</span>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;

      document.getElementById('milestoneHallModal').classList.remove('hidden');
    };

    function initSetsAndMilestonePlugin() {
      ensureSetAndMilestoneModalsExist();
      loadChekiSetsFromDB();

      // 1. 在頂部 Header 加入「🏆 殿堂」快捷按鈕
      const statsTopBtn = document.querySelector('header button[onclick*="switchTab(\'stats\')"]');
      if (statsTopBtn && statsTopBtn.parentElement && !document.getElementById('topMilestoneHallBtn')) {
        const hallBtn = document.createElement('button');
        hallBtn.type = 'button';
        hallBtn.id = 'topMilestoneHallBtn';
        hallBtn.onclick = () => window.openMilestoneHallModal();
        hallBtn.className = 'w-9 h-9 rounded-2xl bg-pink-200 neo-btn flex items-center justify-center text-base';
        hallBtn.title = '應援里程碑與紀念殿堂';
        hallBtn.textContent = '🏆';
        statsTopBtn.parentElement.insertBefore(hallBtn, statsTopBtn);
      }

      // 2. 切換至「📚 相簿」時自動渲染連拍套組與時光機
      const origRenderAlbums = window.renderAlbums;
      if (typeof origRenderAlbums === 'function' && !origRenderAlbums._wrappedPoseSets) {
        window.renderAlbums = function() {
          origRenderAlbums.apply(this, arguments);
          renderAlbumsPoseSetsSection();
        };
        window.renderAlbums._wrappedPoseSets = true;
      }

      // 3. 當新增拍立得剛好達成里程碑張數時，自動觸發漫天彩帶與慶祝證書！
      const origSaveCard = window.saveCard;
      if (typeof origSaveCard === 'function' && !origSaveCard._wrappedMilestoneCheck) {
        window.saveCard = async function() {
          const wasAddingNew = !editingCardId;
          const prevCount = cards.length;
          await origSaveCard.apply(this, arguments);
          if (!window._lastSaveCardSucceeded) return false;
          if (wasAddingNew && cards.length > prevCount) {
            const newTotal = cards.length;
            const newestCard = cards[0];
            const memberName = (newestCard?.member || '').trim();
            const memberCount = cards.filter(c => (c.member || '').trim() === memberName).length;

            if (MILESTONE_NUMBERS.includes(newTotal)) {
              setTimeout(() => window.openMilestoneHallModal(`🎉 恭喜達成總計第 ${newTotal} 張 Cheki 里程碑！`), 350);
            } else if (memberName && MILESTONE_NUMBERS.includes(memberCount)) {
              setTimeout(() => window.openMilestoneHallModal(`💙 恭喜與 ${memberName} 達成第 ${memberCount} 張 Cheki！`), 350);
            }
          }
          return true;
        };
        window.saveCard._wrappedMilestoneCheck = true;
      }

      // 4. 確保 IndexedDB 載入與匯出/匯入備份檔 (.json) 時，自動包含連拍套組 (chekiSets)
      const origLoadData = window.loadDataFromDB;
      if (typeof origLoadData === 'function' && !origLoadData._wrappedLoadSets) {
        window.loadDataFromDB = async function() {
          await origLoadData.apply(this, arguments);
          loadChekiSetsFromDB();
        };
        window.loadDataFromDB._wrappedLoadSets = true;
      }

      if (currentTab === 'albums') renderAlbumsPoseSetsSection();
    }

    window.ChekiBootstrap.register('setsAndMilestone', 330, initSetsAndMilestonePlugin);
