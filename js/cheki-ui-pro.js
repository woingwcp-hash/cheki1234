// =========================================================================
    // 🧼 全方位介面極簡化與減法瘦身模組 (UI Simplification & Declutter Engine)
    // =========================================================================
    let isBinderFilterDrawerOpen = false;
    let activeEditToolDrawer = 'none'; // 'none' | 'ai' | 'sliders'
    let currentAlbumsSubMode = 'folders'; // 'folders' | 'sets'

    // 1. 頂部 Header 與底部導覽列「去重瘦身」
    function simplifyHeaderAndNavUI() {
      // A. 釋放頂部標題空間，唔再擠成 "Ch..."
      const permBadge = document.querySelector('header span[onclick*="openBackupModal"]');
      if (permBadge) permBadge.style.display = 'none';
      const oldMemoBtn = document.getElementById('topMemoQuickBtn');
      if (oldMemoBtn) oldMemoBtn.style.display = 'none';

      // B. 隱藏頂部重複按鈕（統計、新增、舊殿堂掣），統一收納
      const topStatsBtn = document.querySelector('header button[onclick*="switchTab(\'stats\')"]');
      if (topStatsBtn) topStatsBtn.style.display = 'none';
      const topAddBtn = document.querySelector('header button[onclick*="openAddModal"]');
      if (topAddBtn) topAddBtn.style.display = 'none';
      const topHallBtn = document.getElementById('topMilestoneHallBtn');
      if (topHallBtn) topHallBtn.style.display = 'none';

      // C. 在頂部右側建立二合一「⏳ 倒數/備忘」快捷按鈕
      const backupBtn = document.querySelector('header button[onclick*="openBackupModal"]');
      if (backupBtn && backupBtn.parentElement && !document.getElementById('topUnifiedCheerBtn')) {
        const cheerBtn = document.createElement('button');
        cheerBtn.type = 'button';
        cheerBtn.id = 'topUnifiedCheerBtn';
        cheerBtn.onclick = () => {
          if (typeof openCheerModalWithMode === 'function') openCheerModalWithMode('countdown');
          else if (typeof openCountdownModal === 'function') openCountdownModal();
        };
        cheerBtn.className = 'px-2.5 h-9 rounded-2xl bg-sky-100 neo-btn flex items-center justify-center gap-1 text-xs font-black text-blue-900 shrink-0';
        cheerBtn.title = '應援倒數 & 特典會話題備忘錄';
        cheerBtn.innerHTML = `<span>⏳</span><span id="topCheerDaysText" class="text-[11px]">倒數</span>`;
        backupBtn.parentElement.insertBefore(cheerBtn, backupBtn);
      }

      // 同步更新頂部倒數日數文字
      const topDaysEl = document.getElementById('topCheerDaysText');
      if (topDaysEl && typeof getActiveCheerEvent === 'function' && typeof calculateTimeRemaining === 'function') {
        const act = getActiveCheerEvent();
        if (act && act.date) {
          const rem = calculateTimeRemaining(act.date);
          topDaysEl.textContent = rem.isToday ? '今日!' : (rem.isPast ? '備忘' : (rem.days > 0 ? `${rem.days}日` : `${Math.max(1, rem.hours)}時`));
        } else {
          topDaysEl.textContent = '倒數';
        }
      }

      // D. 底部導覽列移除第 6 粒「倒數」掣，回復清爽 5 格對稱排版
      const navCdBtn = document.getElementById('nav-countdown');
      if (navCdBtn) navCdBtn.style.display = 'none';
    }

    // 2. 卡冊頁 (Binder)：將 5 排工具列收納為「偶像快選列 + 極簡控制條 + 摺疊篩選抽屜」
    window.toggleBinderFilterDrawer = function() {
      isBinderFilterDrawerOpen = !isBinderFilterDrawerOpen;
      organizeBinderCleanUI();
    };

    window.resetAllBinderFilters = function() {
      selectedAlbumFilter = 'ALL';
      selectedMemberFilter = 'ALL';
      if (typeof selectedTagFilter !== 'undefined') selectedTagFilter = 'ALL';
      favOnlyFilter = false;
      renderBinder();
    };

    function organizeBinderCleanUI() {
      const sec = document.getElementById('tab-binder');
      const grid = document.getElementById('binderGrid');
      const memberPills = document.getElementById('memberFilterPills');
      const albumPills = document.getElementById('albumFilterPills');
      const tagPills = document.getElementById('binderDirectTagPills');
      const actionBar = document.getElementById('currentAlbumActionBar');
      const oldSortBar = document.getElementById('binderSortAndColBar');
      if (!sec || !grid || !memberPills || !albumPills) return;

      // 隱藏原本第一排外框與舊版分散控制列
      const origTopRow = albumPills.parentElement;
      if (origTopRow && origTopRow.parentElement === sec) {
        origTopRow.style.display = 'none';
      }
      if (oldSortBar) oldSortBar.style.display = 'none';

      // 建立乾淨版頂部容器（固定於 #binderGrid 正上方）
      let cleanHeader = document.getElementById('binderSimplifiedHeader');
      if (!cleanHeader) {
        cleanHeader = document.createElement('div');
        cleanHeader.id = 'binderSimplifiedHeader';
        cleanHeader.className = 'space-y-2';
        sec.insertBefore(cleanHeader, grid);
      }

      // 第一排：最常用的「👥 偶像快速篩選列」
      if (memberPills.parentElement !== cleanHeader) {
        cleanHeader.appendChild(memberPills);
      }

      // 第二排：極簡控制列（🎛️ 篩選抽屜 ｜ ↕️ 排序 ｜ 🖼️ 海報 ｜ 2/3/4欄）
      let compactBar = document.getElementById('binderCleanCompactBar');
      if (!compactBar) {
        compactBar = document.createElement('div');
        compactBar.id = 'binderCleanCompactBar';
        compactBar.className = 'flex items-center justify-between gap-1.5';
        cleanHeader.appendChild(compactBar);
      }

      // 計算目前啟用了多少個進階篩選條件（相簿 / 標籤 / 最愛）
      const curTag = typeof selectedTagFilter !== 'undefined' ? selectedTagFilter : 'ALL';
      let activeFilterCount = 0;
      const activeLabels = [];
      if (selectedAlbumFilter !== 'ALL') { activeFilterCount++; activeLabels.push(`📁${selectedAlbumFilter}`); }
      if (curTag !== 'ALL') {
        activeFilterCount++;
        const allOpts = typeof getAllChekiTagOptions === 'function' ? getAllChekiTagOptions() : [];
        const tagOpt = allOpts.find(o => o.id === curTag);
        activeLabels.push(tagOpt ? tagOpt.label : '標籤');
      }
      if (favOnlyFilter) { activeFilterCount++; activeLabels.push('★最愛'); }

      const tr = typeof window.t === 'function' ? window.t : (k, vars) => {
        const fb = {
          'binder.sortDateDesc': '📅 新➔舊',
          'binder.sortDateAsc': '📅 舊➔新',
          'binder.sortCreatedDesc': '📥 最新入',
          'binder.filterBtn': '🎛️ 篩選',
          'binder.resetBtn': '✕ 重設',
          'binder.posterBtn': '🖼️ 海報',
          'binder.colsLabel': `${vars?.n ?? ''}欄`,
          'binder.filterByAlbum': '📁 依相簿篩選：',
          'binder.filterByTag': '🏷️ 依類型標籤篩選：',
          'binder.favActive': '★ 只看最愛中',
          'binder.favInactive': '☆ 篩選最愛',
          'binder.batchTagBtn': '⚡ 批次加標籤',
          'binder.randomBtn': `🎲 隨機抽 (${vars?.count ?? 0}張)`,
          'search.collapseBtn': '收起 ▲',
        };
        return fb[k] || k;
      };

      const sortShortLabels = {
        date_desc: tr('binder.sortDateDesc'),
        date_asc: tr('binder.sortDateAsc'),
        created_desc: tr('binder.sortCreatedDesc')
      };
      const curSortLabel = sortShortLabels[typeof binderSortMode !== 'undefined' ? binderSortMode : 'date_desc'] || sortShortLabels.date_desc;
      const curCols = typeof binderColCount !== 'undefined' ? binderColCount : 2;

      compactBar.innerHTML = `
        <div class="flex items-center gap-1.5 min-w-0">
          <button type="button" onclick="toggleBinderFilterDrawer()" class="px-2.5 py-1.5 rounded-xl neo-btn text-[11px] font-black flex items-center gap-1 shrink-0 transition ${isBinderFilterDrawerOpen || activeFilterCount > 0 ? 'bg-cheki-accent text-white' : 'bg-white text-cheki-dark'}">
            <span>${escHtml(tr('binder.filterBtn'))}${activeFilterCount > 0 ? `(${activeFilterCount})` : ''}</span>
            <span class="text-[9px]">${isBinderFilterDrawerOpen ? '▲' : '▼'}</span>
          </button>
          <button type="button" onclick="cycleBinderSortMode()" class="px-2.5 py-1.5 rounded-xl bg-white neo-btn text-[11px] font-black text-cheki-dark shrink-0 active:scale-95">
            ↕️ ${escHtml(curSortLabel)}
          </button>
          ${activeFilterCount > 0 ? `
            <button type="button" onclick="resetAllBinderFilters()" class="px-2 py-1 rounded-xl bg-rose-100 border border-cheki-dark text-[10px] font-black text-rose-700 shrink-0">${escHtml(tr('binder.resetBtn'))}</button>
          ` : ''}
        </div>

        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" onclick="openChekiPosterModal(getFilteredCards())" class="px-2.5 py-1.5 rounded-xl bg-emerald-300 text-cheki-dark neo-btn text-[11px] font-black shrink-0">
            ${escHtml(tr('binder.posterBtn'))}
          </button>
          <div class="flex items-center bg-zinc-200/80 p-0.5 rounded-xl border-2 border-cheki-dark shrink-0">
            ${[2, 3, 4].map(col => `
              <button type="button" onclick="setBinderColCount(${col})" class="px-2 py-0.5 rounded-lg text-[10px] font-black transition ${curCols === col ? 'bg-cheki-accent text-white shadow-sm' : 'text-zinc-600'}">
                ${escHtml(tr('binder.colsLabel', { n: col }))}
              </button>
            `).join('')}
          </div>
        </div>
      `;

      // 第三排（預設隱藏）：摺疊式篩選與批次工具抽屜
      let drawer = document.getElementById('binderCleanFilterDrawer');
      if (!drawer) {
        drawer = document.createElement('div');
        drawer.id = 'binderCleanFilterDrawer';
        drawer.className = 'neo-box bg-white rounded-2xl p-3 space-y-2.5';
        cleanHeader.appendChild(drawer);

        const albWrap = document.createElement('div');
        albWrap.className = 'space-y-1';
        albWrap.innerHTML = `<p data-i18n="binder.filterByAlbum" class="text-[10px] font-black text-zinc-500">${escHtml(tr('binder.filterByAlbum'))}</p>`;
        albWrap.appendChild(albumPills);
        if (actionBar) albWrap.appendChild(actionBar);
        drawer.appendChild(albWrap);

        if (tagPills) {
          const tagWrap = document.createElement('div');
          tagWrap.className = 'space-y-1 pt-1 border-t border-zinc-100';
          tagWrap.innerHTML = `<p data-i18n="binder.filterByTag" class="text-[10px] font-black text-zinc-500">${escHtml(tr('binder.filterByTag'))}</p>`;
          tagWrap.appendChild(tagPills);
          drawer.appendChild(tagWrap);
        }

        const quickActionsRow = document.createElement('div');
        quickActionsRow.id = 'binderDrawerQuickActions';
        quickActionsRow.className = 'flex items-center justify-between gap-1.5 pt-2 border-t border-zinc-100 flex-wrap';
        drawer.appendChild(quickActionsRow);
      } else {
        const albLabelEl = drawer.querySelector('[data-i18n="binder.filterByAlbum"]');
        if (albLabelEl) albLabelEl.textContent = tr('binder.filterByAlbum');
        const tagLabelEl = drawer.querySelector('[data-i18n="binder.filterByTag"]');
        if (tagLabelEl) tagLabelEl.textContent = tr('binder.filterByTag');
      }

      drawer.classList.toggle('hidden', !isBinderFilterDrawerOpen);

      const quickRow = document.getElementById('binderDrawerQuickActions');
      if (quickRow) {
        const filteredCount = typeof getFilteredCards === 'function' ? getFilteredCards().length : cards.length;
        quickRow.innerHTML = `
          <div class="flex items-center gap-1.5 flex-wrap">
            <button type="button" onclick="toggleFavFilter()" class="px-3 py-1 rounded-xl neo-btn text-[11px] font-black ${favOnlyFilter ? 'bg-amber-300 text-cheki-dark' : 'bg-zinc-100 text-zinc-700'}">
              ${escHtml(favOnlyFilter ? tr('binder.favActive') : tr('binder.favInactive'))}
            </button>
            <button type="button" onclick="openBatchTagOldChekisModal()" class="px-3 py-1 rounded-xl bg-pink-100 text-cheki-accent neo-btn text-[11px] font-black">
              ${escHtml(tr('binder.batchTagBtn'))}
            </button>
            <button type="button" onclick="openRandomChekiInspect()" class="px-3 py-1 rounded-xl bg-amber-100 text-amber-900 neo-btn text-[11px] font-black">
              ${escHtml(tr('binder.randomBtn', { count: filteredCount }))}
            </button>
          </div>
          <button type="button" onclick="toggleBinderFilterDrawer()" class="px-2.5 py-1 rounded-lg bg-zinc-100 text-zinc-500 text-[10px] font-black">${escHtml(tr('search.collapseBtn'))}</button>
        `;
      }
    }

    // 3. 新增 / 編輯拍立得視窗：將「AI重繪 / 超清美化」與「4條微調滑桿」及「16色調色盤」改為按需展開
    window.switchEditPhotoToolDrawer = function(mode) {
      activeEditToolDrawer = (activeEditToolDrawer === mode) ? 'none' : mode;
      applyEditModalCleanDrawers();
    };

    function applyEditModalCleanDrawers() {
      const previewContainer = document.getElementById('previewContainer');
      const filterPanel = document.getElementById('sharpenSlider')?.closest('.bg-zinc-800');
      if (!previewContainer || !filterPanel) return;

      // 隱藏原本的「📐 四點拉直 + ↻ 旋轉 90°」雙掣列，整合為 4 格快捷列
      const oldCropRow = previewContainer.querySelector('button[onclick="openCropperModal()"]')?.parentElement;
      if (oldCropRow && oldCropRow.id !== 'cleanPhotoQuickActionsBar') {
        oldCropRow.style.display = 'none';
      }

      let actionBar = document.getElementById('cleanPhotoQuickActionsBar');
      if (!actionBar) {
        actionBar = document.createElement('div');
        actionBar.id = 'cleanPhotoQuickActionsBar';
        actionBar.className = 'grid grid-cols-4 gap-1.5 w-full';
        previewContainer.insertBefore(actionBar, filterPanel);
      }

      const isAiOpen = activeEditToolDrawer === 'ai';
      const isSlidersOpen = activeEditToolDrawer === 'sliders';

      actionBar.innerHTML = `
        <button type="button" onclick="openCropperModal()" class="py-2 px-1 rounded-xl bg-emerald-300 text-zinc-950 neo-btn text-[11px] font-black flex items-center justify-center gap-0.5">
          📐 裁切拉直
        </button>
        <button type="button" onclick="switchEditPhotoToolDrawer('ai')" class="py-2 px-1 rounded-xl neo-btn text-[11px] font-black flex items-center justify-center gap-0.5 transition ${isAiOpen ? 'bg-sky-400 text-zinc-950' : 'bg-zinc-800 text-sky-300 border-zinc-600'}">
          🪄 AI美化 ${isAiOpen ? '▲' : '▼'}
        </button>
        <button type="button" onclick="switchEditPhotoToolDrawer('sliders')" class="py-2 px-1 rounded-xl neo-btn text-[11px] font-black flex items-center justify-center gap-0.5 transition ${isSlidersOpen ? 'bg-pink-400 text-zinc-950' : 'bg-zinc-800 text-pink-300 border-zinc-600'}">
          🎛️ 微調 ${isSlidersOpen ? '▲' : '▼'}
        </button>
        <button type="button" onclick="rotateUploadImage(90)" class="py-2 px-1 rounded-xl bg-white text-zinc-900 neo-btn text-[11px] font-black flex items-center justify-center">
          ↻ 旋轉90°
        </button>
      `;

      // 控制黑色修圖面板內的子元件顯示
      const aiBox = document.getElementById('geminiAiBridgeBox');
      const remasterBtn = document.getElementById('smartRemasterBtn');
      const whitenBtn = document.getElementById('whitenBorderBtn');

      if (activeEditToolDrawer === 'none') {
        filterPanel.classList.add('hidden');
      } else {
        filterPanel.classList.remove('hidden');
        // 頂部「↩️ 上一個數值 / 🔄 還原原圖」標題列永遠保留顯示，方便隨時還原原圖
        [...filterPanel.children].forEach(child => {
          const isAiElement = (child === aiBox || child === remasterBtn || child === whitenBtn);
          const isHeaderRow = child.querySelector && child.querySelector('#undoFilterBtn');
          if (isHeaderRow) {
            child.style.display = '';
          } else if (isAiElement) {
            child.style.display = isAiOpen ? '' : 'none';
          } else {
            child.style.display = isSlidersOpen ? '' : 'none';
          }
        });
      }

      // 收納「🎨 16款背面卡紙應援色」，點擊標題列即可展開/收起
      const colorPickerGrid = document.getElementById('backColorPicker');
      const colorBox = colorPickerGrid?.parentElement;
      if (colorBox && colorPickerGrid && !colorBox._collapsibleBound) {
        colorBox._collapsibleBound = true;
        colorPickerGrid.classList.add('hidden');
        const headerRow = colorBox.firstElementChild;
        if (headerRow) {
          headerRow.classList.add('cursor-pointer');
          const toggleHint = document.createElement('button');
          toggleHint.type = 'button';
          toggleHint.id = 'toggleBackColorGridBtn';
          toggleHint.className = 'px-2 py-0.5 rounded-lg bg-zinc-100 border border-cheki-dark text-[10px] font-black text-zinc-700';
          toggleHint.textContent = '🎨 展開換色 ▼';
          toggleHint.onclick = (e) => {
            e.stopPropagation();
            const isHidden = colorPickerGrid.classList.toggle('hidden');
            toggleHint.textContent = isHidden ? '🎨 展開換色 ▼' : '🔼 收起顏色';
          };
          headerRow.appendChild(toggleHint);
        }
      }
    }

    // 4. 相簿頁 (Albums)：移除重複統計與重複備份框，改為「📁 我的相簿 ⇄ 🧩 連拍套組 & 殿堂」雙分頁
    window.switchAlbumsSubMode = function(mode) {
      currentAlbumsSubMode = mode;
      organizeAlbumsPageCleanUI();
    };

    function organizeAlbumsPageCleanUI() {
      const albumsSec = document.getElementById('tab-albums');
      if (!albumsSec) return;

      // A. 隱藏重複的「👑 偶像 Cheki 數量統計」與底部重複的「📦 資料備份與還原」
      const quickStatsEl = document.getElementById('albumsQuickIdolStats');
      if (quickStatsEl && quickStatsEl.parentElement) {
        quickStatsEl.parentElement.style.display = 'none';
      }
      const backupBtnInAlbums = albumsSec.querySelector('button[onclick="exportAllData()"]');
      const backupCardInAlbums = backupBtnInAlbums?.closest('.neo-box');
      if (backupCardInAlbums) {
        backupCardInAlbums.style.display = 'none';
      }

      // B. 建立頂部「📁 我的相簿分類 ⇄ 🧩 連拍套組 & 榮譽殿堂」切換列
      let subNav = document.getElementById('albumsCleanSubNav');
      if (!subNav) {
        subNav = document.createElement('div');
        subNav.id = 'albumsCleanSubNav';
        subNav.className = 'grid grid-cols-2 gap-2 bg-pink-100/80 p-1.5 rounded-2xl neo-box';
        albumsSec.prepend(subNav);
      }

      const setsCount = typeof chekiSets !== 'undefined' ? chekiSets.length : 0;
      subNav.innerHTML = `
        <button type="button" onclick="switchAlbumsSubMode('folders')" class="py-2 rounded-xl text-xs font-black transition active:scale-95 ${currentAlbumsSubMode === 'folders' ? 'bg-cheki-accent text-white neo-btn' : 'bg-white text-zinc-600 border border-cheki-dark/20'}">
          📁 我的相簿 (${albums.length})
        </button>
        <button type="button" onclick="switchAlbumsSubMode('sets')" class="py-2 rounded-xl text-xs font-black transition active:scale-95 ${currentAlbumsSubMode === 'sets' ? 'bg-blue-500 text-white neo-btn' : 'bg-white text-zinc-600 border border-cheki-dark/20'}">
          🧩 連拍套組 & 殿堂 ${setsCount > 0 ? `(${setsCount})` : ''}
        </button>
      `;

      const albumsGrid = document.getElementById('albumsGrid');
      const albumsTitleRow = albumsSec.querySelector('button[onclick="createNewAlbum()"]')?.parentElement;
      const poseSetsWrap = document.getElementById('poseSetsAndMemoriesWrap');

      const showFolders = currentAlbumsSubMode === 'folders';
      if (albumsTitleRow) albumsTitleRow.style.display = showFolders ? '' : 'none';
      if (albumsGrid) albumsGrid.style.display = showFolders ? '' : 'none';
      if (poseSetsWrap) poseSetsWrap.style.display = showFolders ? 'none' : '';
    }

    function initCleanSimplifiedUI() {
      simplifyHeaderAndNavUI();

      // 預設將桌布工具列設為「收起」狀態，一開 App 即享最大桌布視野
      if (typeof window.deskToolsCollapsed !== 'undefined' && typeof window.applyDeskToolbarCollapseUI === 'function') {
        window.deskToolsCollapsed = true;
        window.applyDeskToolbarCollapseUI();
      }

      // 攔截 renderBinder 自動套用精簡版卡冊介面
      const origRenderBinder = window.renderBinder;
      if (typeof origRenderBinder === 'function' && !origRenderBinder._wrappedCleanUI) {
        window.renderBinder = function() {
          origRenderBinder.apply(this, arguments);
          organizeBinderCleanUI();
        };
        window.renderBinder._wrappedCleanUI = true;
      }

      // 攔截 renderAlbums 自動套用精簡版相簿分頁
      const origRenderAlbums = window.renderAlbums;
      if (typeof origRenderAlbums === 'function' && !origRenderAlbums._wrappedCleanUI) {
        window.renderAlbums = function() {
          origRenderAlbums.apply(this, arguments);
          organizeAlbumsPageCleanUI();
        };
        window.renderAlbums._wrappedCleanUI = true;
      }

      // 攔截新增與編輯視窗，每次開啟時預設收起修圖抽屜，讓畫面一目了然
      ['openAddModal', 'openEditFromInspect'].forEach(fnName => {
        const origFn = window[fnName];
        if (typeof origFn === 'function' && !origFn._wrappedCleanEditUI) {
          window[fnName] = function() {
            activeEditToolDrawer = 'none';
            const res = origFn.apply(this, arguments);
            setTimeout(applyEditModalCleanDrawers, 30);
            return res;
          };
          window[fnName]._wrappedCleanEditUI = true;
        }
      });

      // 攔截倒數更新，同步刷新頂部「⏳ 倒數」按鈕日數
      const origUpdateCd = window.updateCountdownDisplays;
      if (typeof origUpdateCd === 'function' && !origUpdateCd._wrappedCleanHeaderCd) {
        window.updateCountdownDisplays = function() {
          origUpdateCd.apply(this, arguments);
          simplifyHeaderAndNavUI();
        };
        window.updateCountdownDisplays._wrappedCleanHeaderCd = true;
      }

      // 立即對當前畫面執行一次整理
      organizeBinderCleanUI();
      organizeAlbumsPageCleanUI();
      applyEditModalCleanDrawers();
    }

    window.ChekiBootstrap.register('cleanSimplifiedUI', 420, initCleanSimplifiedUI);
// =========================================================================
    // 💎 Pro 精品級視覺設計與原生動效升級模組
    // (1. 全域應援色主題+深色模式 | 2. 仿真卡冊袋 | 3. 磨砂大圖+閃膜+仿真背面 | 4. 原生轉場動畫)
    // =========================================================================
    const OSHI_THEMES = {
      pink:   { name: '🌸 甜美櫻粉', accent: '#FF5C8A', bg: '#FFF7F9', header: 'rgba(255,247,249,0.92)', pill: '#FCE7F3', border: '#272228', dark: false },
      blue:   { name: '💙 晴空天藍', accent: '#2563EB', bg: '#F0F7FF', header: 'rgba(240,247,255,0.92)', pill: '#DBEAFE', border: '#1E293B', dark: false },
      mint:   { name: '💚 薄荷翠綠', accent: '#0D9488', bg: '#F0FDFA', header: 'rgba(240,253,250,0.92)', pill: '#CCFBF1', border: '#1E293B', dark: false },
      purple: { name: '💜 夢幻薰紫', accent: '#7C3AED', bg: '#FAF5FF', header: 'rgba(250,245,255,0.92)', pill: '#F3E8FF', border: '#272228', dark: false },
      yellow: { name: '💛 閃耀檸檬', accent: '#D97706', bg: '#FEFCE8', header: 'rgba(254,252,232,0.92)', pill: '#FEF3C7', border: '#272228', dark: false },
      dark:   { name: '🖤 演唱會深色', accent: '#38BDF8', bg: '#0F172A', header: 'rgba(15,23,42,0.94)', pill: '#1E293B', border: '#475569', dark: true }
    };

    let currentOshiTheme = localStorage.getItem('cheki_oshi_theme') || 'blue';
    let currentSleeveHoloMode = Number(localStorage.getItem('cheki_holo_mode') || 1); // 0: 無 | 1: ✨清透光澤膜 | 2: 🌈鐳射閃卡膜

    // 1. 注入精品級 CSS 樣式（主題變數、仿真卡冊袋、3D閃膜、磨砂玻璃與原生轉場動畫）
    function injectProDesignSystemStyles() {
      const oldStyle = document.getElementById('chekiProDesignStyle');
      if (oldStyle) oldStyle.remove();

      const style = document.createElement('style');
      style.id = 'chekiProDesignStyle';
      style.textContent = `
        :root {
          --oshi-accent: #2563EB;
          --oshi-bg: #F0F7FF;
          --oshi-header: rgba(240,247,255,0.92);
          --oshi-pill: #DBEAFE;
          --oshi-border: #272228;
        }

        body {
          background-color: var(--oshi-bg) !important;
          transition: background-color 0.25s ease, color 0.2s ease;
        }
        header {
          background-color: var(--oshi-header) !important;
          backdrop-filter: blur(12px) !important;
          -webkit-backdrop-filter: blur(12px) !important;
        }
        .bg-cheki-accent { background-color: var(--oshi-accent) !important; }
        .text-cheki-accent { color: var(--oshi-accent) !important; }
        .border-cheki-accent { border-color: var(--oshi-accent) !important; }

        /* 🖤 演唱會深色模式 (Dark Mode) 自動適配 */
        body[data-dark="true"] {
          color: #F8FAFC !important;
        }
        body[data-dark="true"] header,
        body[data-dark="true"] nav {
          background-color: rgba(15, 23, 42, 0.95) !important;
          border-color: #334155 !important;
          color: #F8FAFC !important;
        }
        body[data-dark="true"] #headerStats {
          color: #94A3B8 !important;
        }
        body[data-dark="true"] header button.bg-white {
          background-color: #1E293B !important;
          border-color: #475569 !important;
          color: #F8FAFC !important;
        }
        body[data-dark="true"] header button.bg-amber-100,
        body[data-dark="true"] header button.bg-amber-300,
        body[data-dark="true"] header button.bg-sky-100,
        body[data-dark="true"] header button.bg-pink-100 {
          color: #18181B !important;
        }
        body[data-dark="true"] #searchBar {
          background-color: #1E293B !important;
          border-color: #475569 !important;
          color: #F8FAFC !important;
        }
        body[data-dark="true"] #searchInput {
          background-color: #0F172A !important;
          border-color: #475569 !important;
          color: #F8FAFC !important;
        }
        body[data-dark="true"] #searchBar button.bg-white,
        body[data-dark="true"] #searchQuickTags button {
          background-color: #0F172A !important;
          border-color: #475569 !important;
          color: #E2E8F0 !important;
        }
        body[data-dark="true"] #searchResultFeedback {
          background-color: #0F172A !important;
          border-color: #475569 !important;
          color: #F8FAFC !important;
        }
        body[data-dark="true"] #searchResultFeedback button {
          color: #18181B !important;
        }
        body[data-dark="true"] #activeSearchCompactBar {
          background-color: #1E293B !important;
          border-color: #475569 !important;
          color: #F8FAFC !important;
        }
        body[data-dark="true"] #compactSearchText {
          color: #F8FAFC !important;
        }
        body[data-dark="true"] #activeSearchCompactBar button.bg-white {
          background-color: #0F172A !important;
          border-color: #475569 !important;
          color: #F8FAFC !important;
        }
        body[data-dark="true"] #tab-albums .neo-box,
        body[data-dark="true"] #tab-binder .neo-box,
        body[data-dark="true"] #tab-calendar .neo-box,
        body[data-dark="true"] #tab-stats .neo-box,
        body[data-dark="true"] #tab-desk > .neo-box:not(#deskCanvas) {
          background-image: none !important;
          background-color: #1E293B !important;
          border-color: #475569 !important;
          color: #F8FAFC !important;
          box-shadow: 3px 3px 0px #020617 !important;
        }
        body[data-dark="true"] #tab-stats #topOshiHighlightCard {
          background-image: linear-gradient(135deg, #1E293B 0%, #0F172A 100%) !important;
        }
        body[data-dark="true"] #tab-calendar .text-zinc-500 {
          color: #94A3B8 !important;
        }
        body[data-dark="true"] #calendarDays .cal-day-cell {
          background-color: #0F172A !important;
          border-color: #334155 !important;
          color: #E2E8F0 !important;
        }
        body[data-dark="true"] #calendarDays .cal-day-cell.cal-day-active {
          background-color: rgba(56, 189, 248, 0.22) !important;
          border-color: var(--oshi-accent) !important;
          color: #F8FAFC !important;
        }
        body[data-dark="true"] #tab-calendar button.neo-btn {
          background-color: #334155 !important;
          border-color: #64748B !important;
          color: #F8FAFC !important;
        }
        body[data-dark="true"] #calendarDayList h4 {
          color: #CBD5E1 !important;
        }
        body[data-dark="true"] #calendarDayList .text-zinc-500,
        body[data-dark="true"] #calendarDayList .text-zinc-600 {
          color: #CBD5E1 !important;
        }
        body[data-dark="true"] #tab-stats :not(.neo-box).bg-white,
        body[data-dark="true"] #tab-stats :not(.neo-box).bg-zinc-50,
        body[data-dark="true"] #tab-stats :not(.neo-box).bg-zinc-100,
        body[data-dark="true"] #tab-stats :not(.neo-box)[class*="bg-zinc-200/80"],
        body[data-dark="true"] #tab-stats :not(.neo-box).bg-pink-50,
        body[data-dark="true"] #tab-stats :not(.neo-box)[class*="bg-pink-50/60"],
        body[data-dark="true"] #tab-stats :not(.neo-box).bg-blue-50,
        body[data-dark="true"] #tab-stats :not(.neo-box)[class*="bg-blue-50/70"],
        body[data-dark="true"] #tab-stats :not(.neo-box)[class*="bg-blue-50/80"],
        body[data-dark="true"] #tab-stats :not(.neo-box).bg-amber-50,
        body[data-dark="true"] #tab-stats :not(.neo-box).bg-amber-100,
        body[data-dark="true"] #tab-stats :not(.neo-box).bg-sky-50 {
          background-color: #0F172A !important;
          border-color: #334155 !important;
          color: #F8FAFC !important;
        }
        body[data-dark="true"] #tab-stats [class*="bg-zinc-200/80"] button:not(.bg-cheki-accent) {
          background-color: transparent !important;
          color: #CBD5E1 !important;
        }
        body[data-dark="true"] #idolStatsLeaderboard [data-oshi-podium="1"],
        body[data-dark="true"] #idolStatsLeaderboard .bg-gradient-to-b,
        body[data-dark="true"] #idolStatsLeaderboard .bg-gradient-to-r {
          background-image: linear-gradient(135deg, #1E293B 0%, #0F172A 100%) !important;
          border-color: #475569 !important;
          color: #F8FAFC !important;
        }
        body[data-dark="true"] #idolStatsLeaderboard [data-oshi-podium="1"] {
          border-color: #F59E0B !important;
        }
        body[data-dark="true"] #statsSubTabNav button:not(.bg-cheki-accent) {
          background-color: #0F172A !important;
          border-color: #334155 !important;
          color: #CBD5E1 !important;
        }
        body[data-dark="true"] #statsTopTimeFilterBar select {
          background-color: #0F172A !important;
          border-color: #475569 !important;
          color: #F8FAFC !important;
        }
        body[data-dark="true"] #tab-stats button.bg-blue-100,
        body[data-dark="true"] #tab-stats button.bg-pink-100 {
          background-color: #334155 !important;
          border-color: #64748B !important;
          color: #F8FAFC !important;
        }
        body[data-dark="true"] #tab-stats .border-zinc-100,
        body[data-dark="true"] #tab-stats .border-zinc-200,
        body[data-dark="true"] #tab-stats [class*="border-zinc-200/80"],
        body[data-dark="true"] #tab-stats .border-blue-200,
        body[data-dark="true"] #tab-stats .border-pink-200,
        body[data-dark="true"] #tab-stats .border-amber-300 {
          border-color: #334155 !important;
        }
        body[data-dark="true"] #tab-stats .text-zinc-900,
        body[data-dark="true"] #tab-stats .text-zinc-800,
        body[data-dark="true"] #tab-stats .text-cheki-dark,
        body[data-dark="true"] #tab-stats .text-blue-950 {
          color: #F8FAFC !important;
        }
        body[data-dark="true"] #tab-stats .text-zinc-700,
        body[data-dark="true"] #tab-stats .text-zinc-600 {
          color: #CBD5E1 !important;
        }
        body[data-dark="true"] #tab-stats .text-zinc-500,
        body[data-dark="true"] #tab-stats .text-zinc-400 {
          color: #94A3B8 !important;
        }
        body[data-dark="true"] #tab-stats .text-blue-600,
        body[data-dark="true"] #tab-stats .text-blue-700,
        body[data-dark="true"] #tab-stats .text-indigo-600 {
          color: #60A5FA !important;
        }
        body[data-dark="true"] #tab-stats .text-emerald-700,
        body[data-dark="true"] #tab-stats .text-emerald-900 {
          color: #34D399 !important;
        }
        body[data-dark="true"] #tab-stats .text-amber-600,
        body[data-dark="true"] #tab-stats .text-amber-700 {
          color: #FBBF24 !important;
        }
        body[data-dark="true"] #tab-stats .bg-amber-200,
        body[data-dark="true"] #tab-stats .bg-amber-300 {
          color: #18181B !important;
        }
        body[data-dark="true"] #tab-stats .bg-emerald-100 {
          background-color: #064E3B !important;
          color: #A7F3D0 !important;
        }
        body[data-dark="true"] #tab-stats .bg-indigo-100 {
          background-color: #312E81 !important;
          color: #C7D2FE !important;
        }
        body[data-dark="true"] #tab-stats .bg-zinc-900 {
          background-color: #09090B !important;
        }
        body[data-dark="true"] #tab-stats .bg-zinc-900.text-amber-300 {
          color: #FCD34D !important;
        }
        body[data-dark="true"] #tab-binder button.bg-white,
        body[data-dark="true"] #tab-binder button.bg-blue-50,
        body[data-dark="true"] #tab-binder button.bg-pink-50,
        body[data-dark="true"] #tab-binder button.bg-zinc-100 {
          background-color: #1E293B !important;
          border-color: #475569 !important;
          color: #E2E8F0 !important;
        }
        body[data-dark="true"] #tab-binder button.bg-amber-300 {
          color: #18181B !important;
        }
        body[data-dark="true"] #tab-desk > .neo-box button.bg-white,
        body[data-dark="true"] #tab-desk > .neo-box button.bg-pink-100,
        body[data-dark="true"] #tab-desk > .neo-box button.bg-blue-200 {
          background-color: #0F172A !important;
          border-color: #475569 !important;
          color: #F8FAFC !important;
        }
        body[data-dark="true"] #deskPerfFilterBar select,
        body[data-dark="true"] #deskPerfFilterBar button.bg-sky-100,
        body[data-dark="true"] #deskPerfFilterBar button.bg-amber-200,
        body[data-dark="true"] #deskPerfFilterBar span.bg-zinc-100 {
          background-color: #0F172A !important;
          border-color: #475569 !important;
          color: #F8FAFC !important;
        }
        body[data-dark="true"] #deskPerfFilterBar button.bg-cheki-accent,
        body[data-dark="true"] #deskPerfFilterBar button.bg-amber-400 {
          color: #FFFFFF !important;
        }
        body[data-dark="true"] #tab-albums [class*="bg-white/90"] {
          background-color: rgba(15, 23, 42, 0.9) !important;
          color: #F8FAFC !important;
        }
        body[data-dark="true"] #tab-albums .bg-zinc-50,
        body[data-dark="true"] #tab-albums .bg-pink-50,
        body[data-dark="true"] #tab-albums [class*="bg-pink-50/60"] {
          background-color: #0F172A !important;
          border-color: #334155 !important;
        }
        body[data-dark="true"] #tab-albums .text-cheki-dark,
        body[data-dark="true"] #tab-albums .text-zinc-600,
        body[data-dark="true"] #tab-albums .text-zinc-500 {
          color: #CBD5E1 !important;
        }
        body[data-dark="true"] #tab-albums button.bg-pink-100,
        body[data-dark="true"] #tab-albums button.bg-amber-200,
        body[data-dark="true"] #tab-albums button.bg-amber-300 {
          color: #18181B !important;
        }
        body[data-dark="true"] #tab-albums button.bg-white {
          background-color: #0F172A !important;
          border-color: #475569 !important;
          color: #F8FAFC !important;
        }
        body[data-dark="true"] .cheki-pocket-slot {
          background: linear-gradient(145deg, #1E293B, #0F172A) !important;
          border-color: #475569 !important;
          box-shadow: 2.5px 2.5px 0px #020617 !important;
        }
        body[data-dark="true"] .cheki-pocket-slot p:first-child {
          color: #F8FAFC !important;
        }
        body[data-dark="true"] .cheki-pocket-inner {
          background-color: rgba(255,255,255,0.04) !important;
          border-color: rgba(255,255,255,0.12) !important;
        }

        /* 📱 原生 App 級分頁轉場與彈窗動畫 */
        @keyframes tabFadeSlideUp {
          from { opacity: 0; transform: translateY(8px) scale(0.99); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        .tab-enter-active {
          animation: tabFadeSlideUp 0.22s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }

        @keyframes modalSpringPop {
          0%   { opacity: 0; transform: translateY(18px) scale(0.95); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        #editCardModal:not(.hidden) > div,
        #countdownModal:not(.hidden) > div,
        #backupModal:not(.hidden) > div,
        #chekiPosterModal:not(.hidden) > div,
        #milestoneHallModal:not(.hidden) > div,
        #createChekiSetModal:not(.hidden) > div {
          animation: modalSpringPop 0.24s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }

        /* 🧭 底部導覽列選中膠囊高光特效 */
        nav button[id^="nav-"] {
          position: relative;
          padding: 4px 2px;
          border-radius: 14px;
          transition: all 0.2s cubic-bezier(0.22, 1, 0.36, 1);
        }
        nav button[id^="nav-"].text-cheki-accent {
          background-color: var(--oshi-pill);
          transform: translateY(-2px);
        }
        body[data-dark="true"] nav button[id^="nav-"].text-cheki-accent {
          background-color: rgba(56, 189, 248, 0.18);
        }

        /* 🎴 卡冊仿真「透明卡冊袋 (Cheki Pocket Sleeve) + 索引貼紙」設計 */
        .cheki-pocket-slot {
          background: #FFFFFF;
          border: 2px solid #272228;
          box-shadow: 2.5px 2.5px 0px #272228;
          border-radius: 18px;
          padding: 7px 7px 8px 7px;
          transition: transform 0.15s ease, box-shadow 0.15s ease;
          position: relative;
          overflow: hidden;
        }
        .cheki-pocket-slot:active {
          transform: translate(1.5px, 1.5px);
          box-shadow: 1px 1px 0px #272228;
        }
        /* 卡冊袋頂部開口虛線壓紋 */
        .cheki-pocket-slot::before {
          content: "";
          position: absolute;
          top: 3px;
          left: 12%;
          right: 12%;
          height: 2px;
          border-top: 1.5px dashed rgba(150, 150, 160, 0.35);
          pointer-events: none;
          z-index: 3;
        }
        .cheki-pocket-inner {
          background: linear-gradient(135deg, #F8FAFC 0%, #FFFDF9 100%);
          border: 1px solid rgba(39, 34, 40, 0.1);
          border-radius: 12px;
          position: relative;
          overflow: hidden;
        }
        /* 透明卡膜 45 度柔和反光斜紋 */
        .cheki-pocket-inner::after {
          content: "";
          position: absolute;
          inset: 0;
          background: linear-gradient(125deg, rgba(255,255,255,0) 32%, rgba(255,255,255,0.42) 47%, rgba(255,255,255,0) 62%);
          pointer-events: none;
        }

        /* 🔍 大圖檢視 (Inspect Modal)：磨砂玻璃 + 3D 閃膜流光 + 仿真拍立得背面 */
        #inspectModal {
          background: radial-gradient(circle at center, rgba(24, 24, 32, 0.90) 0%, rgba(9, 9, 13, 0.97) 100%) !important;
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
        }
        .inspect-glass-bar {
          background: rgba(255, 255, 255, 0.92) !important;
          backdrop-filter: blur(12px) !important;
          -webkit-backdrop-filter: blur(12px) !important;
          border: 2px solid #272228 !important;
          box-shadow: 0 8px 24px rgba(0,0,0,0.35) !important;
        }

        /* ✨ 3D 閃卡保護膜特效 (清透光澤 / 🌈 鐳射閃卡) */
        @keyframes holoShimmerMove {
          0%   { background-position: -180% 0; }
          50%  { background-position: 180% 0; }
          100% { background-position: -180% 0; }
        }
        .cheki-sleeve-gloss,
        .cheki-sleeve-holo {
          position: relative;
          overflow: hidden;
          border-radius: 0.5rem;
        }
        .cheki-sleeve-gloss::after {
          content: "";
          position: absolute;
          inset: 0;
          background: linear-gradient(115deg, transparent 25%, rgba(255,255,255,0.35) 45%, rgba(255,255,255,0.08) 52%, transparent 72%);
          background-size: 250% 100%;
          animation: holoShimmerMove 6.5s ease-in-out infinite;
          pointer-events: none;
          border-radius: inherit;
        }
        .cheki-sleeve-holo::after {
          content: "";
          position: absolute;
          inset: 0;
          background: linear-gradient(
            120deg,
            transparent 20%,
            rgba(255, 92, 138, 0.25) 36%,
            rgba(56, 189, 248, 0.28) 46%,
            rgba(253, 224, 71, 0.25) 54%,
            rgba(192, 132, 252, 0.25) 64%,
            transparent 80%
          );
          background-size: 260% 100%;
          animation: holoShimmerMove 4.8s linear infinite;
          mix-blend-mode: screen;
          pointer-events: none;
          border-radius: inherit;
        }

        /* 💌 仿真拍立得背面紀念卡橫紋與郵戳感 */
        .chekipocket-back-ruled {
          background-image: repeating-linear-gradient(
            transparent,
            transparent 27px,
            rgba(255, 255, 255, 0.24) 27px,
            rgba(255, 255, 255, 0.24) 28.5px
          );
        }
      `;
      document.head.appendChild(style);
    }

    // 2. 套用選中的主推應援色主題
    window.applyOshiTheme = function(themeKey) {
      if (!OSHI_THEMES[themeKey]) themeKey = 'blue';
      currentOshiTheme = themeKey;
      try { localStorage.setItem('cheki_oshi_theme', themeKey); } catch (_) {}

      const t = OSHI_THEMES[themeKey];
      const root = document.documentElement;
      root.style.setProperty('--oshi-accent', t.accent);
      root.style.setProperty('--oshi-bg', t.bg);
      root.style.setProperty('--oshi-header', t.header);
      root.style.setProperty('--oshi-pill', t.pill);
      root.style.setProperty('--oshi-border', t.border);
      document.body.dataset.dark = t.dark ? 'true' : 'false';
      if (window.ChekiNative && typeof window.ChekiNative.syncStatusBarTheme === 'function') {
        window.ChekiNative.syncStatusBarTheme(Boolean(t.dark));
      }

      const themeMeta = document.querySelector('meta[name="theme-color"]');
      if (themeMeta) themeMeta.setAttribute('content', t.bg);

      renderOshiThemePopoverUI();
    };

    window.toggleOshiThemePopover = function() {
      let pop = document.getElementById('oshiThemePopover');
      if (!pop) {
        pop = document.createElement('div');
        pop.id = 'oshiThemePopover';
        pop.className = 'hidden fixed top-14 right-3 z-[105] w-64 bg-white rounded-3xl neo-box p-3 space-y-2 shadow-2xl';
        document.body.appendChild(pop);
      }
      pop.classList.toggle('hidden');
      renderOshiThemePopoverUI();
    };

    function renderOshiThemePopoverUI() {
      const pop = document.getElementById('oshiThemePopover');
      if (!pop) return;
      const tr = typeof window.t === 'function' ? window.t : (k, fb) => fb || k;
      pop.innerHTML = `
        <div class="flex items-center justify-between border-b border-zinc-200 pb-1.5 px-1">
          <span class="text-xs font-black text-zinc-800">${escHtml(typeof window.t === 'function' ? window.t('theme.popoverTitle') : '🎨 切換全 App 應援主題色')}</span>
          <button type="button" onclick="document.getElementById('oshiThemePopover').classList.add('hidden')" class="text-xs font-black text-zinc-400">✕</button>
        </div>
        <div class="grid grid-cols-2 gap-1.5">
          ${Object.entries(OSHI_THEMES).map(([k, v]) => {
            const active = currentOshiTheme === k;
            const fallbackName = v.name.replace(/^[^\s]+\s/, '');
            const displayName = typeof window.t === 'function' ? window.t(`theme.${k}`) : fallbackName;
            return `
              <button type="button" onclick="applyOshiTheme('${k}');document.getElementById('oshiThemePopover').classList.add('hidden');" class="py-2 px-2.5 rounded-xl border-2 text-[11px] font-black flex items-center gap-1.5 transition active:scale-95 ${active ? 'border-zinc-900 bg-zinc-900 text-white shadow' : 'border-zinc-200 bg-zinc-50 text-zinc-700'}">
                <span class="w-3.5 h-3.5 rounded-full border border-black/30 shrink-0" style="background-color:${v.accent}"></span>
                <span class="truncate">${escHtml(displayName)}</span>
              </button>
            `;
          }).join('')}
        </div>
      `;
    }
    window.renderOshiThemePopoverUI = renderOshiThemePopoverUI;

    // 3. 升級卡冊項目為「仿真透明卡冊袋 + 圓角索引貼紙」
    function upgradeBinderPocketCardsVisual() {
      const grid = document.getElementById('binderGrid');
      if (!grid) return;

      [...grid.children].forEach(cardEl => {
        if (!cardEl.querySelector('img')) return;
        cardEl.classList.add('cheki-pocket-slot');

        const imgBox = cardEl.firstElementChild;
        if (imgBox) {
          imgBox.classList.add('cheki-pocket-inner');
        }

        const textWrap = cardEl.children[1];
        if (textWrap && !textWrap.classList.contains('pocket-label-upgraded')) {
          textWrap.classList.add('pocket-label-upgraded', 'w-full', 'pt-1.5', 'mt-1', 'border-t', 'border-zinc-100', 'flex', 'flex-col', 'items-center');
          const memberP = textWrap.children[0];
          if (memberP) {
            memberP.className = 'font-black text-xs text-zinc-900 truncate max-w-full px-1';
          }
          const locP = textWrap.children[2];
          if (locP) {
            locP.className = 'text-[9px] font-black px-2 py-0.5 mt-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 truncate max-w-full';
          }
        }
      });
    }

    // 4. 升級大圖檢視 (Inspect Modal)：3D 閃卡保護膜切換 + 仿真拍立得背面紀念卡
    window.cycleSleeveHoloMode = function() {
      currentSleeveHoloMode = (currentSleeveHoloMode + 1) % 3;
      try { localStorage.setItem('cheki_holo_mode', String(currentSleeveHoloMode)); } catch (_) {}
      applyInspectModalProDesign();
    };

    function applyInspectModalProDesign() {
      const modal = document.getElementById('inspectModal');
      if (!modal) return;

      // 1. 縮小外框多餘邊距，騰出垂直空間俾拍立得
      modal.classList.remove('p-4');
      modal.classList.add('p-2.5', 'sm:p-4');

      // 2. 精簡頂部工具列：所有按鈕鎖定 h-8 單行不換行，徹底解決「📁調動」被夾扁問題
      const topBar = modal.firstElementChild;
      if (topBar) {
        topBar.className = 'inspect-glass-bar flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-2xl shrink-0 z-30';
      }

      const closeBtn = topBar?.querySelector('button[onclick="closeInspectModal()"]');
      if (closeBtn) {
        closeBtn.className = 'w-8 h-8 rounded-xl bg-zinc-100 hover:bg-zinc-200 neo-btn flex items-center justify-center font-black text-xs shrink-0';
        closeBtn.textContent = '✕';
        closeBtn.title = '關閉';
      }

      const titleEl = document.getElementById('inspectMemberTitle');
      if (titleEl) {
        titleEl.className = 'font-black text-xs sm:text-sm truncate flex-1 min-w-0 text-left px-1 text-zinc-900';
      }

      const btnGroup = topBar?.querySelector('div.flex.items-center');
      if (btnGroup) {
        btnGroup.className = 'flex items-center gap-1 shrink-0';
        if (!document.getElementById('inspectHoloToggleBtn')) {
          const holoBtn = document.createElement('button');
          holoBtn.type = 'button';
          holoBtn.id = 'inspectHoloToggleBtn';
          holoBtn.onclick = window.cycleSleeveHoloMode;
          btnGroup.insertBefore(holoBtn, btnGroup.firstElementChild);
        }
      }

      const moveBtn = topBar?.querySelector('button[onclick="openQuickMoveAlbumsModal()"]');
      if (moveBtn) {
        moveBtn.className = 'w-8 h-8 rounded-xl bg-blue-100 neo-btn flex items-center justify-center text-xs font-black shrink-0';
        moveBtn.textContent = '📁';
      }

      ['openEditFromInspect()', 'toggleInspectFav()', 'deleteInspectCard()'].forEach(fnStr => {
        const b = topBar?.querySelector(`button[onclick="${fnStr}"]`);
        if (b) {
          b.classList.remove('w-9', 'h-9');
          b.classList.add('w-8', 'h-8', 'shrink-0', 'text-xs');
        }
      });

      const holoBtn = document.getElementById('inspectHoloToggleBtn');
      const holoLabels = ['🚫無膜', '✨光澤', '🌈閃膜'];
      if (holoBtn) {
        holoBtn.className = `px-2 h-8 rounded-xl neo-btn flex items-center justify-center text-[10px] font-black shrink-0 whitespace-nowrap ${currentSleeveHoloMode === 2 ? 'bg-gradient-to-r from-pink-200 via-sky-200 to-amber-200 text-zinc-900' : (currentSleeveHoloMode === 1 ? 'bg-sky-100 text-blue-900' : 'bg-zinc-100 text-zinc-500')}`;
        holoBtn.textContent = holoLabels[currentSleeveHoloMode] || '✨光澤';
        holoBtn.title = '切換拍立得保護卡膜反光特效';
      }

      // 3. 關鍵修復：釋放中間相片區高度，防止底部標籤將 Cheki 向上推導致頂部白邊被切走！
      const flipInner = document.getElementById('inspectFlipInner');
      const flipWrapper = flipInner?.parentElement;
      const middleArea = flipWrapper?.parentElement;

      if (middleArea) {
        middleArea.classList.remove('my-3', 'justify-center');
        middleArea.classList.add('my-1', 'justify-between', 'min-h-0');
      }
      if (flipWrapper) {
        flipWrapper.classList.remove('max-h-[62vh]');
        flipWrapper.classList.add('flex-1', 'min-h-0', 'py-1');
      }

      const inspectImg = document.getElementById('inspectImg');
      if (inspectImg) {
        inspectImg.classList.remove('max-h-[60vh]', 'max-w-[85vw]');
        inspectImg.classList.add('max-h-[48vh]', 'max-w-[82vw]');
        inspectImg.style.maxHeight = '48dvh';
      }

      const badgesBox = document.getElementById('inspectAlbumsBadges');
      if (badgesBox) {
        badgesBox.className = 'flex flex-wrap justify-center gap-1 mt-1 max-h-12 overflow-y-auto no-scrollbar shrink-0 px-2';
      }

      const exportBtn = modal.querySelector('button[onclick="exportInspectImage()"]');
      if (exportBtn) {
        exportBtn.className = 'w-full py-2.5 rounded-2xl bg-cheki-accent text-white font-black text-xs neo-box shrink-0 z-30';
      }

      // 4. 套用正面光澤膜 / 閃卡膜與背面仿真紀念卡樣式
      const frontFace = inspectImg?.parentElement;
      if (frontFace) {
        frontFace.classList.remove('cheki-sleeve-gloss', 'cheki-sleeve-holo');
        if (currentSleeveHoloMode === 1) frontFace.classList.add('cheki-sleeve-gloss');
        else if (currentSleeveHoloMode === 2) frontFace.classList.add('cheki-sleeve-holo');
      }

      const backCard = document.getElementById('inspectBackCard');
      if (backCard) {
        backCard.classList.add('chekipocket-back-ruled');
        const dateEl = document.getElementById('inspectBackDate');
        const locEl = document.getElementById('inspectBackLocation');
        const memberEl = document.getElementById('inspectBackMember');

        if (dateEl) {
          if (!dateEl.classList.contains('postmark-styled')) {
            dateEl.classList.add('postmark-styled', 'px-2.5', 'py-0.5', 'rounded-full', 'bg-black/15', 'border', 'border-current', 'text-[10px]', 'font-black', 'tracking-wide');
          }
          dateEl.classList.toggle('hidden', !(dateEl.textContent || '').trim());
        }
        if (locEl) {
          if (!locEl.classList.contains('postmark-styled')) {
            locEl.classList.add('postmark-styled', 'px-2.5', 'py-0.5', 'rounded-full', 'bg-black/15', 'border', 'border-current', 'text-[10px]', 'font-black');
          }
          locEl.classList.toggle('hidden', !(locEl.textContent || '').trim());
        }
        if (memberEl) {
          memberEl.classList.add('plaque-styled', 'pt-2', 'border-t', 'border-current/30', 'flex', 'items-center', 'justify-between', 'w-full');
          const activeCard = (typeof inspectingCardId !== 'undefined' && inspectingCardId != null && Array.isArray(cards))
            ? cards.find(c => c.id === inspectingCardId)
            : null;
          const existingPlaqueName = memberEl.querySelector('[data-plaque-name="1"]');
          if (!existingPlaqueName) {
            const curMember = activeCard ? (activeCard.member || '') : (memberEl.textContent || '').trim();
            const memBanner = typeof window.t === 'function' ? window.t('inspect.memoryBanner') : 'CHEKIPOCKET MEMORY';
            memberEl.innerHTML = `<span class="text-[9px] tracking-widest opacity-70">${escHtml(memBanner)}</span><span data-plaque-name="1" class="text-sm font-black">✒️ ${escHtml(curMember)}</span>`;
          } else if (activeCard) {
            existingPlaqueName.textContent = `✒️ ${activeCard.member || ''}`;
          }
        }
      }
    }

    function initProDesignSystemPlugin() {
      injectProDesignSystemStyles();
      window.applyOshiTheme(currentOshiTheme);

      // 1. 在頂部 Header 加入「🎨 主題色」快速切換按鈕
      const topSearchBtn = document.getElementById('topSearchBtn');
      if (topSearchBtn && topSearchBtn.parentElement && !document.getElementById('topOshiThemeBtn')) {
        const themeBtn = document.createElement('button');
        themeBtn.type = 'button';
        themeBtn.id = 'topOshiThemeBtn';
        themeBtn.onclick = window.toggleOshiThemePopover;
        themeBtn.className = 'w-9 h-9 rounded-2xl bg-white neo-btn flex items-center justify-center text-base shrink-0';
        themeBtn.title = '切換應援主題色 / 深色模式';
        themeBtn.textContent = '🎨';
        topSearchBtn.parentElement.insertBefore(themeBtn, topSearchBtn);
      }

      // 2. 攔截 switchTab 加入原生 App 絲滑淡入與上浮轉場動畫（桌布多相時略過強制重排避免卡頓）
      const origSwitchTab = window.switchTab;
      if (typeof origSwitchTab === 'function' && !origSwitchTab._wrappedSmoothAnim) {
        window.switchTab = function(tab) {
          origSwitchTab.apply(this, arguments);
          if (tab === 'desk' && Array.isArray(cards) && cards.length > 20) return;
          const targetSec = document.getElementById(`tab-${tab}`);
          if (targetSec) {
            targetSec.classList.remove('tab-enter-active');
            void targetSec.offsetWidth; // 觸發重繪以播放動畫
            targetSec.classList.add('tab-enter-active');
          }
        };
        window.switchTab._wrappedSmoothAnim = true;
      }

      // 3. 攔截 renderBinder 自動套用仿真卡冊袋外觀
      const origRenderBinder = window.renderBinder;
      if (typeof origRenderBinder === 'function' && !origRenderBinder._wrappedPocketDesign) {
        window.renderBinder = function() {
          origRenderBinder.apply(this, arguments);
          upgradeBinderPocketCardsVisual();
        };
        window.renderBinder._wrappedPocketDesign = true;
      }

      // 4. 攔截 openInspectModal 自動套用磨砂玻璃、3D閃膜與仿真拍立得背面
      const origOpenInspect = window.openInspectModal;
      if (typeof origOpenInspect === 'function' && !origOpenInspect._wrappedProInspect) {
        window.openInspectModal = function(id) {
          origOpenInspect.apply(this, arguments);
          applyInspectModalProDesign();
        };
        window.openInspectModal._wrappedProInspect = true;
      }

      upgradeBinderPocketCardsVisual();
      applyInspectModalProDesign();
    }

    window.ChekiBootstrap.register('proDesignSystem', 460, initProDesignSystemPlugin);
// =========================================================================
    // ⚡ 終極流暢化縮圖引擎 ＋ 👆 單手直覺手勢 ＋ 📅 月份快跳條 ＋ 📳 動態島 Toast 模組
    // =========================================================================
    const chekiThumbMap = {}; // { [cardId]: lightweightDataUrl }
    let thumbGenQueueRunning = false;
    let inspectZoomScale = 1;
    let inspectPanX = 0;
    let inspectPanY = 0;
    let isMonthScrubberOpen = false;

    // 📳 1. 觸覺微震動回饋與頂部「動態島風無干擾懸浮 Toast」
    window.triggerHaptic = function(ms = 10) {
      try {
        if (navigator.vibrate) navigator.vibrate(ms);
      } catch (_) {}
    };

    window.showChekiToast = function(msg, duration = 2600) {
      let toast = document.getElementById('chekiFloatingToast');
      if (!toast) {
        toast = document.createElement('div');
        toast.id = 'chekiFloatingToast';
        toast.className = 'fixed top-3 left-1/2 -translate-x-1/2 z-[140] max-w-[90vw] px-4 py-2 rounded-full bg-zinc-900/95 text-white border-2 border-white/30 shadow-2xl text-xs font-black text-center pointer-events-none transition-all duration-200 opacity-0 -translate-y-4 backdrop-blur-md';
        document.body.appendChild(toast);
      }
      toast.textContent = msg;
      requestAnimationFrame(() => {
        toast.classList.remove('opacity-0', '-translate-y-4');
        toast.classList.add('opacity-100', 'translate-y-0');
      });
      if (toast._timer) clearTimeout(toast._timer);
      toast._timer = setTimeout(() => {
        toast.classList.remove('opacity-100', 'translate-y-0');
        toast.classList.add('opacity-0', '-translate-y-4');
      }, duration);
    };

    // 將單行日常通知轉為無干擾懸浮 Toast（長篇教學指令則保留原對話框）
    const _origNativeAlert = window.alert;
    window.alert = function(msg) {
      const str = String(msg || '');
      if (str.length <= 65 && !str.includes('\n\n')) {
        window.triggerHaptic(12);
        window.showChekiToast(str, 2800);
      } else {
        _origNativeAlert.call(window, str);
      }
    };

    // ⚡ 2. 雙解析度「輕量縮圖快取引擎 (Blob URL 快取 + 逐張 cardThumbs 儲存 + 優先佇列 + 原地替換)」
    const chekiThumbBlobMap = {}; // { [cardId]: { url, sig } }
    const priorityThumbCardIds = new Set();
    const dirtyThumbCardIds = new Set();
    let _thumbsHydratedInMainLoad = false;
    let _thumbBatchDirty = false;
    let _legacyThumbsMigrating = false;
    const chekiThumbSigMap = {}; // 記錄每張縮圖對應的原圖指紋，原圖一改即刻自動刷新！

    function getCardImageSignature(imgStr) {
      if (!imgStr || typeof imgStr !== 'string') return '';
      return `${imgStr.length}_${imgStr.slice(-48)}`;
    }

    function getCardEffectiveSig(card) {
      if (!card) return '';
      if (card.image && typeof card.image === 'string' && !card.image.startsWith('blob:')) {
        return getCardImageSignature(card.image);
      }
      return card.imageSig || '';
    }

    function dataUrlToBlobUrl(dataUrl) {
      if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return dataUrl || '';
      if (typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function' || typeof atob !== 'function') {
        return dataUrl;
      }
      try {
        const commaIdx = dataUrl.indexOf(',');
        if (commaIdx === -1) return dataUrl;
        const header = dataUrl.slice(0, commaIdx);
        if (!header.includes(';base64')) return dataUrl;
        const mimeMatch = header.match(/^data:([^;]+)/i);
        const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
        const binStr = atob(dataUrl.slice(commaIdx + 1));
        const len = binStr.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          bytes[i] = binStr.charCodeAt(i);
        }
        return URL.createObjectURL(new Blob([bytes], { type: mime }));
      } catch (_) {
        return dataUrl;
      }
    }

    function revokeSingleBlobEntry(cardId) {
      const entry = chekiThumbBlobMap[cardId];
      if (!entry) return;
      try {
        if (entry.url && entry.url.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
          URL.revokeObjectURL(entry.url);
        }
      } catch (_) {}
      delete chekiThumbBlobMap[cardId];
    }

    window.revokeChekiThumbBlob = function(cardId) {
      if (cardId == null) return;
      revokeSingleBlobEntry(cardId);
      delete chekiThumbMap[cardId];
      delete chekiThumbSigMap[cardId];
      priorityThumbCardIds.delete(cardId);
      dirtyThumbCardIds.delete(cardId);
    };

    async function migrateLegacyThumbsMapToStore(legacyThumbs, legacySigs, existingStoreIds) {
      if (_legacyThumbsMigrating || !legacyThumbs || typeof legacyThumbs !== 'object') return;
      if (typeof window.hasCardThumbsStore !== 'function' || !window.hasCardThumbsStore()) return;
      _legacyThumbsMigrating = true;
      try {
        const entries = Object.entries(legacyThumbs).filter(([, thumb]) => typeof thumb === 'string' && thumb.length > 0);
        const toWrite = entries.filter(([k]) => !existingStoreIds.has(String(k)));
        let allOk = true;
        const chunkSize = 50;
        for (let i = 0; i < toWrite.length; i += chunkSize) {
          const slice = toWrite.slice(i, i + chunkSize);
          const ok = await window.runMainDbTx('cardThumbs', 'readwrite', (tx) => {
            const store = tx.objectStore('cardThumbs');
            slice.forEach(([rawId, thumb]) => {
              const numId = Number(rawId);
              const id = (!Number.isNaN(numId) && String(numId) === rawId) ? numId : rawId;
              const sig = (legacySigs && legacySigs[rawId]) || chekiThumbSigMap[rawId] || '';
              store.put({ id, thumb, sig });
            });
          }, { actionLabel: '升級縮圖儲存結構', silent: true });
          if (!ok) {
            allOk = false;
            break;
          }
        }
        if (allOk && typeof window.runMainDbTx === 'function') {
          await window.runMainDbTx('meta', 'readwrite', (tx) => {
            const metaStore = tx.objectStore('meta');
            metaStore.delete('chekiThumbsMap');
            metaStore.delete('chekiThumbSigMap');
          }, { actionLabel: '清理舊版縮圖索引', silent: true });
        }
      } finally {
        _legacyThumbsMigrating = false;
      }
    }

    window.hydrateChekiThumbsFromDB = function(thumbsObj, sigsObj, cardThumbRecords) {
      const hasLegacyMap = Boolean(thumbsObj && typeof thumbsObj === 'object' && Object.keys(thumbsObj).length > 0);
      if (thumbsObj && typeof thumbsObj === 'object') {
        Object.assign(chekiThumbMap, thumbsObj);
      }
      if (sigsObj && typeof sigsObj === 'object') {
        Object.assign(chekiThumbSigMap, sigsObj);
      }

      const existingStoreIds = new Set();
      if (Array.isArray(cardThumbRecords)) {
        for (let i = 0; i < cardThumbRecords.length; i++) {
          const rec = cardThumbRecords[i];
          if (!rec || rec.id == null || !rec.thumb) continue;
          chekiThumbMap[rec.id] = rec.thumb;
          if (rec.sig) chekiThumbSigMap[rec.id] = rec.sig;
          existingStoreIds.add(String(rec.id));
        }
      }
      _thumbsHydratedInMainLoad = true;

      if (hasLegacyMap && typeof window.hasCardThumbsStore === 'function' && window.hasCardThumbsStore()) {
        migrateLegacyThumbsMapToStore(thumbsObj, sigsObj, existingStoreIds);
      }

      let hasStale = false;
      if (Array.isArray(cards)) {
        cards.forEach(c => {
          if (!c || c.id == null) return;
          const curSig = getCardEffectiveSig(c);
          if (!curSig) return;
          if (chekiThumbMap[c.id] && chekiThumbSigMap[c.id] && chekiThumbSigMap[c.id] !== curSig) {
            revokeSingleBlobEntry(c.id);
            delete chekiThumbMap[c.id];
            delete chekiThumbSigMap[c.id];
            hasStale = true;
          }
        });
      }
      scheduleBackgroundThumbnailGeneration();
      return hasStale;
    };

    window.getChekiThumbDisplayUrl = function(card) {
      if (!card) return '';
      if (typeof card.image === 'string' && card.image.startsWith('blob:')) {
        return card.image;
      }
      const isExternalOrLarge = Boolean(card.hasExternalImage) ||
        (typeof card.image === 'string' && card.image.startsWith('data:') && card.image.length >= 32000);
      if (!isExternalOrLarge) {
        return card.image || '';
      }
      const sig = getCardEffectiveSig(card);
      const cachedThumb = chekiThumbMap[card.id];
      if (cachedThumb && (!sig || chekiThumbSigMap[card.id] === sig)) {
        const blobEntry = chekiThumbBlobMap[card.id];
        if (blobEntry && blobEntry.sig === sig && blobEntry.url) {
          return blobEntry.url;
        }
        revokeSingleBlobEntry(card.id);
        const url = dataUrlToBlobUrl(cachedThumb);
        chekiThumbBlobMap[card.id] = { url, sig };
        return url;
      }
      return null;
    };

    window.getCardDisplaySrc = function(card) {
      if (!card) return '';
      const url = window.getChekiThumbDisplayUrl(card);
      if (url !== null) return url;
      if (card.id != null) {
        priorityThumbCardIds.add(card.id);
        scheduleBackgroundThumbnailGeneration();
      }
      return typeof getDeskPlaceholderSvg === 'function' ? getDeskPlaceholderSvg(card.isLandscape) : '';
    };

    window.patchAllCardThumbsInDOM = function(cardId, displayUrl) {
      if (cardId == null || !displayUrl) return;
      if (typeof window.patchDeskCardThumbInPlace === 'function') {
        window.patchDeskCardThumbInPlace(cardId, displayUrl);
      }
      if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
      const safeId = String(cardId).replace(/"/g, '\\"');
      const imgs = document.querySelectorAll(`img[data-thumb-card-id="${safeId}"]`);
      for (let i = 0; i < imgs.length; i++) {
        if (imgs[i].src !== displayUrl) imgs[i].src = displayUrl;
      }
      if (currentTab === 'binder' && typeof document.querySelector === 'function') {
        const binderImg = document.querySelector(`#binderGrid .cheki-pocket-slot[data-card-id="${safeId}"] img`);
        if (binderImg && binderImg.src !== displayUrl) binderImg.src = displayUrl;
      }
    };

    window.prioritizeChekiThumbGeneration = function(cardIds) {
      if (!Array.isArray(cardIds) || cardIds.length === 0) return;
      cardIds.forEach(id => {
        if (id != null) priorityThumbCardIds.add(id);
      });
      scheduleBackgroundThumbnailGeneration();
    };

    function loadThumbsFromDB() {
      if (_thumbsHydratedInMainLoad) {
        scheduleBackgroundThumbnailGeneration();
        return;
      }
      if (!db) {
        scheduleBackgroundThumbnailGeneration();
        return;
      }
      let bgScheduled = false;
      const runBgOnce = () => {
        if (bgScheduled) return;
        bgScheduled = true;
        scheduleBackgroundThumbnailGeneration();
      };
      try {
        const hasThumbsStore = typeof window.hasCardThumbsStore === 'function' && window.hasCardThumbsStore();
        const txStores = hasThumbsStore ? ['cardThumbs', 'meta'] : ['meta'];
        const tx = db.transaction(txStores, 'readonly');
        const metaStore = tx.objectStore('meta');
        const req = metaStore.get('chekiThumbsMap');
        const sigReq = metaStore.get('chekiThumbSigMap');
        const cardThumbsReq = hasThumbsStore ? tx.objectStore('cardThumbs').getAll() : null;
        tx.oncomplete = () => {
          const hasStale = window.hydrateChekiThumbsFromDB(
            req.result && req.result.value,
            sigReq.result && sigReq.result.value,
            cardThumbsReq ? cardThumbsReq.result : null
          );
          if (currentTab === 'desk' && typeof window.patchAllMountedDeskThumbs === 'function') {
            window.patchAllMountedDeskThumbs();
          } else if (hasStale && currentTab === 'binder') {
            renderBinder();
          }
          runBgOnce();
        };
        tx.onerror = () => {
          console.warn('[ChekiPocket DB] loadThumbsFromDB error', tx.error);
          runBgOnce();
        };
        tx.onabort = () => {
          console.warn('[ChekiPocket DB] loadThumbsFromDB abort', tx.error);
          runBgOnce();
        };
      } catch (err) {
        if (err?.name === 'InvalidStateError') db = null;
        runBgOnce();
      }
    }

    let saveThumbsTimer = null;
    function saveThumbsToDBDebounced(delayMs = 1500) {
      if (saveThumbsTimer) clearTimeout(saveThumbsTimer);
      saveThumbsTimer = setTimeout(() => {
        saveThumbsTimer = null;
        _thumbBatchDirty = false;
        const hasThumbsStore = typeof window.hasCardThumbsStore === 'function' && window.hasCardThumbsStore();
        if (hasThumbsStore) {
          if (dirtyThumbCardIds.size === 0) return;
          const idsToFlush = [...dirtyThumbCardIds];
          dirtyThumbCardIds.clear();
          const records = [];
          idsToFlush.forEach(id => {
            if (chekiThumbMap[id]) {
              records.push({ id, thumb: chekiThumbMap[id], sig: chekiThumbSigMap[id] || '' });
            }
          });
          if (records.length === 0) return;
          if (typeof window.runMainDbTx === 'function') {
            window.runMainDbTx('cardThumbs', 'readwrite', (tx) => {
              const store = tx.objectStore('cardThumbs');
              records.forEach(rec => store.put(rec));
            }, { actionLabel: '更新縮圖快取', silent: true });
          } else if (db) {
            try {
              const tx = db.transaction('cardThumbs', 'readwrite');
              const store = tx.objectStore('cardThumbs');
              records.forEach(rec => store.put(rec));
            } catch (err) {
              if (err?.name === 'InvalidStateError') db = null;
            }
          }
          return;
        }
        // Fallback for legacy v1 / mock DB without cardThumbs store
        if (typeof window.runMainDbTx === 'function') {
          window.runMainDbTx('meta', 'readwrite', (tx) => {
            const store = tx.objectStore('meta');
            store.put({ key: 'chekiThumbsMap', value: chekiThumbMap });
            store.put({ key: 'chekiThumbSigMap', value: chekiThumbSigMap });
          }, { actionLabel: '更新縮圖快取', silent: true });
        } else if (db) {
          try {
            const tx = db.transaction('meta', 'readwrite');
            const store = tx.objectStore('meta');
            store.put({ key: 'chekiThumbsMap', value: chekiThumbMap });
            store.put({ key: 'chekiThumbSigMap', value: chekiThumbSigMap });
            tx.onerror = () => console.warn('[ChekiPocket DB] saveThumbs error', tx.error);
            tx.onabort = () => console.warn('[ChekiPocket DB] saveThumbs abort', tx.error);
          } catch (err) {
            if (err?.name === 'InvalidStateError') db = null;
            console.warn('[ChekiPocket DB] saveThumbs catch', err);
          }
        }
      }, delayMs);
    }

    function drawScaledThumbCanvas(source, srcW, srcH, targetLong, fallbackUrl) {
      if (!srcW || !srcH || Math.max(srcW, srcH) <= targetLong) return fallbackUrl;
      const scale = targetLong / Math.max(srcW, srcH);
      const w = Math.max(1, Math.round(srcW * scale));
      const h = Math.max(1, Math.round(srcH * scale));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, 0, 0, w, h);
      return c.toDataURL('image/jpeg', 0.82);
    }

    function createSingleCardThumb(srcUrl) {
      const targetLong = 320;
      if (typeof createImageBitmap === 'function' && typeof fetch === 'function' && typeof srcUrl === 'string' && srcUrl.startsWith('data:')) {
        return fetch(srcUrl)
          .then(res => res.blob())
          .then(blob => createImageBitmap(blob))
          .then(bitmap => {
            try {
              return drawScaledThumbCanvas(bitmap, bitmap.width, bitmap.height, targetLong, srcUrl);
            } finally {
              if (typeof bitmap.close === 'function') bitmap.close();
            }
          })
          .catch(() => new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
              try {
                resolve(drawScaledThumbCanvas(img, img.naturalWidth, img.naturalHeight, targetLong, srcUrl));
              } catch (_) {
                resolve(srcUrl);
              }
            };
            img.onerror = () => resolve(srcUrl);
            img.src = srcUrl;
          }));
      }
      return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          try {
            resolve(drawScaledThumbCanvas(img, img.naturalWidth, img.naturalHeight, targetLong, srcUrl));
          } catch (_) {
            resolve(srcUrl);
          }
        };
        img.onerror = () => resolve(srcUrl);
        img.src = srcUrl;
      });
    }

    function scheduleBackgroundThumbnailGeneration() {
      if (thumbGenQueueRunning) return;
      thumbGenQueueRunning = true;

      const processNextBatch = async () => {
        const prioritized = [];
        const rest = [];
        for (let i = 0; i < cards.length; i++) {
          const c = cards[i];
          if (!c || c.id == null || (!c.image && !c.hasExternalImage)) continue;
          const isSmallInline = !c.hasExternalImage && typeof c.image === 'string' && (!c.image.startsWith('data:') || c.image.length < 32000);
          if (isSmallInline) {
            priorityThumbCardIds.delete(c.id);
            continue;
          }
          const effSig = getCardEffectiveSig(c);
          if (!chekiThumbMap[c.id] || (effSig && chekiThumbSigMap[c.id] !== effSig)) {
            if (priorityThumbCardIds.has(c.id)) prioritized.push(c);
            else rest.push(c);
          } else if (priorityThumbCardIds.has(c.id)) {
            priorityThumbCardIds.delete(c.id);
          }
        }
        const missing = prioritized.concat(rest).slice(0, 4);

        if (missing.length === 0) {
          thumbGenQueueRunning = false;
          if (_thumbBatchDirty || dirtyThumbCardIds.size > 0) saveThumbsToDBDebounced(300);
          return;
        }
        for (const card of missing) {
          priorityThumbCardIds.delete(card.id);
          const srcImg = (card.image && typeof card.image === 'string' && !card.image.startsWith('blob:'))
            ? card.image
            : (typeof window.getCardFullImage === 'function' ? await window.getCardFullImage(card, { bypassLru: true }) : '');
          if (!srcImg) continue;
          const sig = getCardImageSignature(srcImg);
          if (!card.imageSig) card.imageSig = sig;
          const thumbDataUrl = await createSingleCardThumb(srcImg);
          revokeSingleBlobEntry(card.id);
          chekiThumbMap[card.id] = thumbDataUrl;
          chekiThumbSigMap[card.id] = sig;
          dirtyThumbCardIds.add(card.id);
          _thumbBatchDirty = true;

          const displayUrl = window.getChekiThumbDisplayUrl(card) || thumbDataUrl;
          window.patchAllCardThumbsInDOM(card.id, displayUrl);
        }
        saveThumbsToDBDebounced(1200);
        setTimeout(processNextBatch, 32);
      };

      setTimeout(processNextBatch, 80);
    }

    // 同步渲染代理器：核對指紋一致才使用快取縮圖（優先 Blob URL）；同時支援 v2 瘦身卡
    function runWithThumbnailProxy(syncRenderFn, ctx, args) {
      const backup = new Map();
      let needRegen = false;
      try {
        for (let i = 0; i < cards.length; i++) {
          const c = cards[i];
          if (!c || c.id == null || (!c.image && !c.hasExternalImage)) continue;
          const curSig = getCardEffectiveSig(c);
          const thumb = chekiThumbMap[c.id];
          if (thumb && (!curSig || chekiThumbSigMap[c.id] === curSig)) {
            backup.set(c, c.image);
            c.image = window.getChekiThumbDisplayUrl(c) || thumb;
          } else {
            needRegen = true;
          }
        }
        return syncRenderFn.apply(ctx, args);
      } finally {
        backup.forEach((origImg, c) => {
          c.image = origImg;
        });
        if (needRegen) scheduleBackgroundThumbnailGeneration();
      }
    }

    // 📦 關鍵修復：分段串流備份引擎（支援 700~2000+ 張高清相片按需讀取 cardImages 零崩潰匯出！）
    window.exportAllData = function() {
      const exportBtns = document.querySelectorAll('button[onclick="exportAllData()"]');
      exportBtns.forEach(b => {
        b._origHtml = b.innerHTML;
        b.innerHTML = `⏳ 正在打包 ${cards.length} 張相片備份...`;
        b.disabled = true;
      });
      window.showChekiToast(`⏳ 正在打包 ${cards.length} 張拍立得備份檔，請稍候...`, 4000);

      setTimeout(async () => {
        try {
          // 分批按需讀取原圖並即時封裝為 Blob 區塊，避免 JS Heap 同時囤積全部 Base64
          const blobParts = ['{"cards":['];
          const chunkSize = 25;

          for (let i = 0; i < cards.length; i += chunkSize) {
            const end = Math.min(cards.length, i + chunkSize);
            const batchStrs = [];
            for (let j = i; j < end; j++) {
              const c = cards[j];
              const fullImg = c.image || (typeof window.getCardFullImage === 'function' ? await window.getCardFullImage(c, { bypassLru: true }) : '');
              const slimCard = {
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
                filterConfig: c.filterConfig,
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
                remasterMode: c.remasterMode
              };
              batchStrs.push((j > 0 ? ',' : '') + JSON.stringify(slimCard));
            }
            blobParts.push(new Blob([batchStrs.join('')]));
          }

          blobParts.push('],"albums":', JSON.stringify(albums || []));
          blobParts.push(',"deskBgConfig":', JSON.stringify(deskBgConfig || {}));
          blobParts.push(',"customChekiTags":', JSON.stringify(typeof customChekiTags !== 'undefined' ? customChekiTags : []));
          blobParts.push(',"cheerEvents":', JSON.stringify(typeof cheerEvents !== 'undefined' ? cheerEvents : []));
          blobParts.push(',"cheerTopics":', JSON.stringify(typeof cheerTopics !== 'undefined' ? cheerTopics : []));
          blobParts.push(',"chekiSets":', JSON.stringify(typeof chekiSets !== 'undefined' ? chekiSets : []));
          blobParts.push(',"oshiBudgetState":', JSON.stringify(typeof oshiBudgetState !== 'undefined' ? oshiBudgetState : null));
          const fallbackPcList = (window.PCApp && Array.isArray(window.PCApp.state?.seriesList)) ? window.PCApp.state.seriesList : [];
          blobParts.push(',"photocardSeries":[');
          for (let i = 0; i < fallbackPcList.length; i++) {
            if (i > 0) blobParts.push(',');
            blobParts.push(JSON.stringify(fallbackPcList[i]));
          }
          blobParts.push('],"exportedAt":', JSON.stringify(new Date().toISOString()), '}');

          const blob = new Blob(blobParts, { type: 'application/json;charset=utf-8' });
          const fname = `ChekiPocket_Backup_${cards.length}cards_${getLocalDateISO()}.json`;
          if (window.ChekiNative?.isNative?.()) {
            window.ChekiNative.exportOrShareFile({ blob, filename: fname, title: fname });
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
              URL.revokeObjectURL(url); // 延長至 60 秒後釋放，確保手機大檔案完整寫入磁碟
            }, 60000);
          }

          const sizeMB = (blob.size / (1024 * 1024)).toFixed(1);
          window.showChekiToast(`✅ 備份檔已開始下載（共 ${cards.length} 張 · 約 ${sizeMB} MB）！`, 4000);
        } catch (err) {
          _origNativeAlert.call(window, '❌ 匯出備份失敗：' + (err.message || err));
        } finally {
          exportBtns.forEach(b => {
            if (b._origHtml) b.innerHTML = b._origHtml;
            b.disabled = false;
          });
        }
      }, 60);
    };

    // 👆 3. 大圖檢視「👇 下拉關閉 + 🔍 雙擊 2.5 倍放大與拖曳平移 + 雙指縮放」手勢引擎
    function applyInspectZoomTransform(smooth = true) {
      const img = document.getElementById('inspectImg');
      if (!img) return;
      img.style.transition = smooth ? 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
      img.style.transformOrigin = 'center center';
      img.style.transform = `translate3d(${Math.round(inspectPanX)}px, ${Math.round(inspectPanY)}px, 0) scale(${inspectZoomScale})`;

      const zoomBtn = document.getElementById('inspectZoomPillBtn');
      if (zoomBtn) {
        zoomBtn.textContent = inspectZoomScale > 1 ? `🔍 ${inspectZoomScale.toFixed(1)}x (點此還原)` : '🔍 雙擊放大 2.5x';
        zoomBtn.className = `px-2.5 py-0.5 rounded-full text-[10px] font-black border transition cursor-pointer ${inspectZoomScale > 1 ? 'bg-amber-300 text-zinc-900 border-white shadow' : 'bg-white/15 text-white/90 border-white/30'}`;
      }
    }

    window.resetInspectZoom = function(smooth = true) {
      inspectZoomScale = 1;
      inspectPanX = 0;
      inspectPanY = 0;
      applyInspectZoomTransform(smooth);
    };

    window.toggleInspectZoomStep = function() {
      const flipInner = document.getElementById('inspectFlipInner');
      if (flipInner && flipInner.classList.contains('rotate-y-180')) {
        flipInner.classList.remove('rotate-y-180');
      }
      window.triggerHaptic(10);
      if (inspectZoomScale > 1) {
        window.resetInspectZoom(true);
      } else {
        inspectZoomScale = 2.5;
        inspectPanX = 0;
        inspectPanY = 0;
        applyInspectZoomTransform(true);
      }
    };

    function bindInspectProGestures() {
      const modal = document.getElementById('inspectModal');
      const flipInner = document.getElementById('inspectFlipInner');
      const flipWrapper = flipInner?.parentElement;
      if (!modal || !flipInner || !flipWrapper || modal._proGesturesBound) return;
      modal._proGesturesBound = true;

      const hintP = modal.querySelector('p.text-white\\/70');
      if (hintP) {
        hintP.innerHTML = `👆 單擊翻面 · 🔍 雙擊放大 2.5x · 👇 下拉關閉`;
        const pillWrap = document.createElement('div');
        pillWrap.className = 'flex items-center justify-center gap-2 mt-1';
        pillWrap.innerHTML = `<button type="button" id="inspectZoomPillBtn" onclick="toggleInspectZoomStep()" class="px-2.5 py-0.5 rounded-full bg-white/15 text-white/90 border border-white/30 text-[10px] font-black">🔍 雙擊放大 2.5x</button>`;
        hintP.insertAdjacentElement('beforebegin', pillWrap);
      }

      flipWrapper.removeAttribute('onclick');
      let lastTapTime = 0;
      let singleTapTimer = null;
      let gestureMoved = false;

      flipWrapper.addEventListener('click', (e) => {
        if (gestureMoved) return;
        const now = Date.now();
        const isBackSide = flipInner.classList.contains('rotate-y-180');

        if (!isBackSide && (now - lastTapTime < 260)) {
          if (singleTapTimer) { clearTimeout(singleTapTimer); singleTapTimer = null; }
          lastTapTime = 0;
          window.triggerHaptic(12);
          if (inspectZoomScale > 1) {
            window.resetInspectZoom(true);
          } else {
            const rect = flipWrapper.getBoundingClientRect();
            const tapOffsetX = (rect.width / 2) - (e.clientX - rect.left);
            const tapOffsetY = (rect.height / 2) - (e.clientY - rect.top);
            inspectZoomScale = 2.5;
            inspectPanX = Math.max(-140, Math.min(140, tapOffsetX * 0.85));
            inspectPanY = Math.max(-180, Math.min(180, tapOffsetY * 0.85));
            applyInspectZoomTransform(true);
          }
        } else {
          lastTapTime = now;
          if (inspectZoomScale > 1) return;
          if (singleTapTimer) clearTimeout(singleTapTimer);
          singleTapTimer = setTimeout(() => {
            singleTapTimer = null;
            window.triggerHaptic(8);
            toggleInspectFlip();
          }, 230);
        }
      });

      let startX = 0, startY = 0, initPanX = 0, initPanY = 0;
      let isPullingDown = false, pullDy = 0;
      let isPinchingZoom = false, pinchStartDist = 0, pinchInitScale = 1;

      modal.addEventListener('touchstart', (e) => {
        gestureMoved = false;
        if (e.touches.length === 2) {
          isPinchingZoom = true;
          isPullingDown = false;
          const t1 = e.touches[0], t2 = e.touches[1];
          pinchStartDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY) || 1;
          pinchInitScale = inspectZoomScale;
          return;
        }
        if (e.touches.length === 1) {
          startX = e.touches[0].clientX;
          startY = e.touches[0].clientY;
          initPanX = inspectPanX;
          initPanY = inspectPanY;
          isPullingDown = false;
          pullDy = 0;
        }
      }, { passive: true, capture: true });

      modal.addEventListener('touchmove', (e) => {
        if (isPinchingZoom && e.touches.length === 2) {
          gestureMoved = true;
          e.stopPropagation();
          const t1 = e.touches[0], t2 = e.touches[1];
          const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY) || 1;
          inspectZoomScale = Math.min(3.5, Math.max(1, pinchInitScale * (dist / pinchStartDist)));
          if (inspectZoomScale <= 1.05) { inspectPanX = 0; inspectPanY = 0; }
          applyInspectZoomTransform(false);
          return;
        }

        if (e.touches.length !== 1) return;
        const dx = e.touches[0].clientX - startX;
        const dy = e.touches[0].clientY - startY;

        if (Math.hypot(dx, dy) > 8) gestureMoved = true;

        if (inspectZoomScale > 1.02) {
          e.stopPropagation();
          const maxPan = 180 * (inspectZoomScale - 1);
          inspectPanX = Math.max(-maxPan, Math.min(maxPan, initPanX + dx));
          inspectPanY = Math.max(-maxPan, Math.min(maxPan, initPanY + dy));
          applyInspectZoomTransform(false);
          return;
        }

        if (dy > 16 && dy > Math.abs(dx) * 1.35) {
          isPullingDown = true;
          pullDy = dy;
          const sc = Math.max(0.75, 1 - dy / 680);
          flipWrapper.style.transition = 'none';
          flipWrapper.style.transform = `translate3d(0, ${Math.round(dy * 0.85)}px, 0) scale(${sc})`;
          flipWrapper.style.opacity = String(Math.max(0.35, 1 - dy / 420));
        }
      }, { passive: true, capture: true });

      const finishTouch = () => {
        if (isPinchingZoom) {
          isPinchingZoom = false;
          if (inspectZoomScale < 1.1) window.resetInspectZoom(true);
          else applyInspectZoomTransform(true);
        }
        if (isPullingDown) {
          isPullingDown = false;
          if (pullDy > 95) {
            window.triggerHaptic(14);
            flipWrapper.style.transition = 'transform 0.16s ease, opacity 0.16s ease';
            flipWrapper.style.transform = 'translate3d(0, 180px, 0) scale(0.7)';
            flipWrapper.style.opacity = '0';
            setTimeout(() => {
              closeInspectModal();
              flipWrapper.style.transition = '';
              flipWrapper.style.transform = '';
              flipWrapper.style.opacity = '1';
            }, 150);
          } else {
            flipWrapper.style.transition = 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease';
            flipWrapper.style.transform = 'translate3d(0, 0, 0) scale(1)';
            flipWrapper.style.opacity = '1';
          }
          pullDy = 0;
        }
      };

      modal.addEventListener('touchend', finishTouch, { passive: true, capture: true });
      modal.addEventListener('touchcancel', finishTouch, { passive: true, capture: true });
    }

    // 🚀 4. 卡冊「📅 右側月份快速跳轉條」＋「⬆️ 回頂部懸浮掣」
    function ensureFloatingBinderNavigator() {
      if (document.getElementById('floatingBinderNavWrap')) return;
      const wrap = document.createElement('div');
      wrap.id = 'floatingBinderNavWrap';
      wrap.className = 'fixed bottom-20 right-3 z-40 flex flex-col items-end gap-1.5 pointer-events-none';
      wrap.innerHTML = `
        <div id="monthScrubberList" class="hidden pointer-events-auto bg-white/95 backdrop-blur-md rounded-2xl neo-box p-1.5 max-h-60 overflow-y-auto flex flex-col gap-1 shadow-2xl"></div>

        <div class="flex items-center gap-1.5">
          <button type="button" id="floatingMonthJumpBtn" onclick="toggleMonthScrubberList()" class="hidden pointer-events-auto px-3 py-1.5 rounded-full bg-white/95 backdrop-blur text-cheki-dark neo-btn text-[11px] font-black shadow-lg flex items-center gap-1 active:scale-95 transition">
            <span>📅</span><span id="floatingCurrentMonthText">月份快跳</span>
          </button>
          <button type="button" id="floatingScrollTopBtn" onclick="scrollToTopSmooth()" class="hidden pointer-events-auto w-9 h-9 rounded-full bg-cheki-accent text-white neo-btn text-sm font-black shadow-lg flex items-center justify-center active:scale-90 transition" title="回到頂部">
            ⬆️
          </button>
        </div>
      `;
      document.body.appendChild(wrap);

      window.addEventListener('scroll', () => {
        const topBtn = document.getElementById('floatingScrollTopBtn');
        const monthBtn = document.getElementById('floatingMonthJumpBtn');
        const scList = document.getElementById('monthScrubberList');
        const scrolled = window.scrollY > 240;

        if (topBtn) topBtn.classList.toggle('hidden', !scrolled);
        if (monthBtn) {
          const showMonth = currentTab === 'binder' && cards.length > 10;
          monthBtn.classList.toggle('hidden', !showMonth);
        }
        if (!scrolled && scList && !isMonthScrubberOpen) {
          scList.classList.add('hidden');
        }
      }, { passive: true });
    }

    window.scrollToTopSmooth = function() {
      window.triggerHaptic(10);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    window.toggleMonthScrubberList = function() {
      const scList = document.getElementById('monthScrubberList');
      if (!scList) return;
      isMonthScrubberOpen = !scList.classList.contains('hidden') ? false : true;
      if (!isMonthScrubberOpen) {
        scList.classList.add('hidden');
        return;
      }

      const list = typeof getFilteredCards === 'function' ? getFilteredCards() : cards;
      const monthMap = new Map();
      list.forEach((c, idx) => {
        const ym = (c.date || '').slice(0, 7) || '未知月份';
        if (!monthMap.has(ym)) monthMap.set(ym, { ym, firstIndex: idx, count: 0 });
        monthMap.get(ym).count++;
      });

      if (monthMap.size === 0) {
        scList.classList.add('hidden');
        return;
      }

      scList.innerHTML = `
        <div class="px-2 py-0.5 text-[9px] font-black text-zinc-400 border-b border-zinc-100 text-center">⚡ 秒跳至月份</div>
        ${[...monthMap.values()].map(item => `
          <button type="button" onclick="jumpToBinderCardIndex(${Number(item.firstIndex) || 0}, '${escJsAttr(item.ym)}')" class="px-2.5 py-1 rounded-xl hover:bg-pink-100 text-left text-[11px] font-black text-zinc-800 flex items-center justify-between gap-2 active:scale-95 transition">
            <span>📅 ${escHtml(item.ym)}</span>
            <span class="px-1.5 py-0.2 rounded-full bg-zinc-100 text-[9px] text-cheki-accent">${item.count}張</span>
          </button>
        `).join('')}
      `;
      scList.classList.remove('hidden');
    };

    window.jumpToBinderCardIndex = function(cardIdx, ymLabel) {
      const grid = document.getElementById('binderGrid');
      const targetEl = grid?.children?.[cardIdx];
      const scList = document.getElementById('monthScrubberList');
      isMonthScrubberOpen = false;
      if (scList) scList.classList.add('hidden');

      if (targetEl) {
        window.triggerHaptic(12);
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        targetEl.style.outline = '3.5px solid var(--oshi-accent)';
        targetEl.style.outlineOffset = '4px';
        setTimeout(() => {
          targetEl.style.outline = '';
          targetEl.style.outlineOffset = '';
        }, 1600);
        const mText = document.getElementById('floatingCurrentMonthText');
        if (mText) mText.textContent = ymLabel;
        window.showChekiToast(`📅 已跳轉至 ${ymLabel} 的拍立得`);
      }
    };

    function initUltraSmoothAndGesturePlugin() {
      ensureFloatingBinderNavigator();
      bindInspectProGestures();
      loadThumbsFromDB();

      // 1. 將所有縮圖網格渲染函數包裹於 runWithThumbnailProxy（桌布已內建 Blob 縮圖讀取，免重複掃描）
      ['renderBinder', 'renderCalendarDayCards', 'renderBatchPickerGrid', 'renderBatchTagCardsGrid', 'renderPosterCardPicker', 'renderSlotPickerGrid'].forEach(fnName => {
        const origFn = window[fnName];
        if (typeof origFn === 'function' && !origFn._wrappedThumbProxy) {
          window[fnName] = function() {
            return runWithThumbnailProxy(origFn, this, arguments);
          };
          window[fnName]._wrappedThumbProxy = true;
        }
      });

      // 2. 桌布卡片支援「快速雙擊 (Double-Tap) 直接彈開高清大圖檢視」！
      let lastDeskTapCardId = null;
      let lastDeskTapTime = 0;
      const origAttachDesk = window.attachDeskCardInteractions;
      if (typeof origAttachDesk === 'function' && !origAttachDesk._wrappedDoubleTapInspect) {
        window.attachDeskCardInteractions = function(el, card) {
          origAttachDesk.apply(this, arguments);
          el.addEventListener('pointerup', (e) => {
            if (typeof isDeskGlobalPinching !== 'undefined' && isDeskGlobalPinching) return;
            const activeCard = el._deskCard || card;
            if (!activeCard) return;
            const now = Date.now();
            if (lastDeskTapCardId === activeCard.id && (now - lastDeskTapTime < 280)) {
              lastDeskTapCardId = null;
              lastDeskTapTime = 0;
              activeCard.deskFlipped = !activeCard.deskFlipped;
              if (activeCard.deskFlipped && typeof window.ensureDeskCardBackFace === 'function') {
                window.ensureDeskCardBackFace(el, activeCard);
              }
              const inner = el.querySelector('.desk-flip-inner');
              if (inner) inner.classList.toggle('rotate-y-180', activeCard.deskFlipped);
              window.triggerHaptic(14);
              openInspectModal(activeCard.id);
            } else {
              lastDeskTapCardId = activeCard.id;
              lastDeskTapTime = now;
            }
          });
        };
        window.attachDeskCardInteractions._wrappedDoubleTapInspect = true;
      }

      // 3. 每次打開或切換大圖時，自動重設放大倍率為 1x 並按需載入 100% 無損原圖
      const origOpenInspect = window.openInspectModal;
      if (typeof origOpenInspect === 'function' && !origOpenInspect._wrappedZoomReset) {
        window.openInspectModal = function(id) {
          window.resetInspectZoom(false);
          origOpenInspect.apply(this, arguments);
          const realCard = cards.find(c => c.id === id);
          const inspectImg = document.getElementById('inspectImg');
          if (realCard && inspectImg) {
            if (realCard.image) {
              inspectImg.src = realCard.image;
            } else {
              inspectImg.src = typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(realCard) : '';
              if (realCard.hasExternalImage && typeof window.getCardFullImage === 'function') {
                window.getCardFullImage(realCard).then(fullImg => {
                  if (fullImg && inspectingCardId === id) {
                    const curEl = document.getElementById('inspectImg');
                    if (curEl) curEl.src = fullImg;
                  }
                });
              }
            }
          }
          bindInspectProGestures();
        };
        window.openInspectModal._wrappedZoomReset = true;
      }

      // 4. 當新增或修改儲存相片時，先即時清除舊縮圖，生成最新縮圖後寫入單張 cardThumbs 並原地更新預覽！
      const origSaveCard = window.saveCard;
      if (typeof origSaveCard === 'function' && !origSaveCard._wrappedThumbUpdate) {
        window.saveCard = async function() {
          const targetId = editingCardId;
          if (targetId) {
            if (typeof window.revokeChekiThumbBlob === 'function') {
              window.revokeChekiThumbBlob(targetId);
            } else {
              delete chekiThumbMap[targetId];
              delete chekiThumbSigMap[targetId];
              dirtyThumbCardIds.delete(targetId);
            }
          }
          await origSaveCard.apply(this, arguments);
          if (!window._lastSaveCardSucceeded) return false;
          const saved = targetId ? cards.find(c => c.id === targetId) : cards[0];
          if (saved && (saved.image || saved.hasExternalImage)) {
            const fullImg = saved.image || (typeof window.getCardFullImage === 'function' ? await window.getCardFullImage(saved) : '');
            if (fullImg) {
              const newSig = getCardImageSignature(fullImg);
              if (!saved.imageSig) saved.imageSig = newSig;
              const thumbDataUrl = await createSingleCardThumb(fullImg);
              revokeSingleBlobEntry(saved.id);
              chekiThumbMap[saved.id] = thumbDataUrl;
              chekiThumbSigMap[saved.id] = newSig;
              dirtyThumbCardIds.add(saved.id);
              const displayUrl = window.getChekiThumbDisplayUrl(saved) || thumbDataUrl;
              if (typeof window.patchAllCardThumbsInDOM === 'function') {
                window.patchAllCardThumbsInDOM(saved.id, displayUrl);
              }
              saveThumbsToDBDebounced(150);
              renderCurrentTab(); // 縮圖更新後立即刷新卡冊/桌布預覽！
            }
          }
          return true;
        };
        window.saveCard._wrappedThumbUpdate = true;
      }

      // 5. 當資料庫載入完成時，自動同步縮圖快取並檢查過期縮圖
      const origLoadData = window.loadDataFromDB;
      if (typeof origLoadData === 'function' && !origLoadData._wrappedThumbLoad) {
        window.loadDataFromDB = async function() {
          await origLoadData.apply(this, arguments);
          loadThumbsFromDB();
        };
        window.loadDataFromDB._wrappedThumbLoad = true;
      }

      // 6. 分頁切換時更新右下角月份快跳掣狀態與微震動
      const origSwitchTab = window.switchTab;
      if (typeof origSwitchTab === 'function' && !origSwitchTab._wrappedHapticNav) {
        window.switchTab = function(tab) {
          window.triggerHaptic(8);
          origSwitchTab.apply(this, arguments);
          const monthBtn = document.getElementById('floatingMonthJumpBtn');
          if (monthBtn) monthBtn.classList.toggle('hidden', tab !== 'binder' || cards.length <= 10);
          const scList = document.getElementById('monthScrubberList');
          if (scList) scList.classList.add('hidden');
        };
        window.switchTab._wrappedHapticNav = true;
      }
    }

    window.ChekiBootstrap.register('ultraSmoothAndGesture', 500, initUltraSmoothAndGesturePlugin);
  // =========================================================================
    // 🛡️ Google Play 上架準備與防丟失保護模組
    // (1. 永久儲存鎖 | 2. 容量監測與暫存瘦身 | 3. 個人應援檔案 | 4. 私隱權聲明)
    // =========================================================================
    let userOshiProfile = {
      nickname: '',
      defaultOshi: '',
      defaultBackColor: '#60A5FA'
    };
    let currentBackupTab = 'storage'; // 'storage' | 'profile'
    let isStoragePersisted = false;

    function loadUserOshiProfile() {
      try {
        const cached = JSON.parse(localStorage.getItem('cheki_user_profile') || 'null');
        if (cached && typeof cached === 'object') {
          userOshiProfile = { ...userOshiProfile, ...cached };
        }
      } catch (_) {}

      if (db) {
        try {
          const tx = db.transaction('meta', 'readonly');
          const req = tx.objectStore('meta').get('userOshiProfile');
          tx.oncomplete = () => {
            if (req.result && req.result.value) {
              userOshiProfile = { ...userOshiProfile, ...req.result.value };
              try { localStorage.setItem('cheki_user_profile', JSON.stringify(userOshiProfile)); } catch (_) {}
            }
            applyUserOshiProfileToApp();
          };
          tx.onerror = () => console.warn('[ChekiPocket DB] loadUserOshiProfile error', tx.error);
          tx.onabort = () => console.warn('[ChekiPocket DB] loadUserOshiProfile abort', tx.error);
        } catch (err) {
          if (err?.name === 'InvalidStateError') db = null;
        }
      }
      applyUserOshiProfileToApp();
    }

    function saveUserOshiProfileToDB() {
      try { localStorage.setItem('cheki_user_profile', JSON.stringify(userOshiProfile)); } catch (_) {}
      if (typeof window.runMainDbTx === 'function') {
        window.runMainDbTx('meta', 'readwrite', (tx) => {
          tx.objectStore('meta').put({ key: 'userOshiProfile', value: userOshiProfile });
        }, { actionLabel: '儲存個人檔案' });
      } else if (db) {
        try {
          const tx = db.transaction('meta', 'readwrite');
          tx.objectStore('meta').put({ key: 'userOshiProfile', value: userOshiProfile });
          tx.onerror = () => window.reportIndexedDBError?.(tx.error, '儲存個人檔案');
          tx.onabort = () => window.reportIndexedDBError?.(tx.error, '儲存個人檔案');
        } catch (err) {
          if (err?.name === 'InvalidStateError') db = null;
          window.reportIndexedDBError?.(err, '儲存個人檔案');
        }
      }
      applyUserOshiProfileToApp();
    }

    function applyUserOshiProfileToApp() {
      // 1. 同步更新全螢幕大字報底部署名
      const flashModal = document.getElementById('flashcardModal');
      if (flashModal && flashModal.lastElementChild) {
        flashModal.lastElementChild.textContent = userOshiProfile.nickname || '✨ ChekiPocket ✨';
      }

      // 2. 同步更新輸入框 placeholder
      const trPh = typeof window.t === 'function' ? window.t('edit.memberPlaceholder') : '例如：成員名稱';
      const memberInput = document.getElementById('cardMemberInput');
      if (memberInput) {
        memberInput.placeholder = userOshiProfile.defaultOshi || trPh;
      }
      const cdIdolInput = document.getElementById('cdIdolInput');
      if (cdIdolInput) {
        cdIdolInput.placeholder = userOshiProfile.defaultOshi || trPh;
      }
    }

    // 🛡️ 向瀏覽器與作業系統申請「永久儲存保護鎖 (Persistent Storage)」
    window.requestPersistentStorageLock = async function(showToastFeedback = false) {
      if (!navigator.storage || !navigator.storage.persist) {
        if (showToastFeedback) window.showChekiToast('ℹ️ 此瀏覽器預設由系統自動管理本機空間');
        return false;
      }
      try {
        const already = await navigator.storage.persisted();
        if (already) {
          isStoragePersisted = true;
          if (showToastFeedback) window.showChekiToast('🛡️ 永久儲存保護鎖已處於開啟狀態！');
          updateStorageStatsInModal();
          return true;
        }
        const granted = await navigator.storage.persist();
        isStoragePersisted = Boolean(granted);
        if (showToastFeedback) {
          window.showChekiToast(
            granted
              ? '🛡️ 已成功啟動本機永久儲存保護鎖！'
              : '🔒 系統已將資料庫設為受保護狀態（建議同時將網頁加至主畫面）'
          );
        }
        updateStorageStatsInModal();
        return granted;
      } catch (_) {
        return false;
      }
    };

    // 📊 計算本機資料庫實際佔用容量與重複暫存圖大小
    async function updateStorageStatsInModal() {
      const usageTextEl = document.getElementById('storageUsageDetailText');
      const barEl = document.getElementById('storageUsageProgressBar');
      const lockBadgeEl = document.getElementById('storagePersistBadge');
      const cleanBtnEl = document.getElementById('cleanRedundantCacheBtn');
      const lastBackupEl = document.getElementById('lastBackupStatusText');

      // 1. 更新上次備份時間提醒
      if (lastBackupEl) {
        const lastIso = localStorage.getItem('cheki_last_backup_at');
        if (!lastIso) {
          lastBackupEl.innerHTML = `<span class="text-rose-600">⚠️ 尚未在此裝置匯出過備份檔，建議立即備份！</span>`;
        } else {
          const diffDays = Math.max(0, Math.floor((Date.now() - new Date(lastIso).getTime()) / (1000 * 60 * 60 * 24)));
          const dateStr = lastIso.slice(0, 10);
          lastBackupEl.innerHTML = diffDays === 0
            ? `<span class="text-emerald-700">✅ 今日 (${dateStr}) 已完成備份，資料非常安全！</span>`
            : `<span class="${diffDays > 14 ? 'text-amber-600' : 'text-zinc-600'}">📅 上次備份：${dateStr}（${diffDays} 日前）</span>`;
        }
      }

      // 2. 更新永久儲存鎖狀態標籤
      if (navigator.storage && navigator.storage.persisted) {
        try { isStoragePersisted = await navigator.storage.persisted(); } catch (_) {}
      }
      if (lockBadgeEl) {
        if (isStoragePersisted) {
          lockBadgeEl.className = 'px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-400 text-[10px] font-black';
          lockBadgeEl.textContent = '🛡️ 永久保護已鎖定';
        } else {
          lockBadgeEl.className = 'px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-400 text-[10px] font-black cursor-pointer';
          lockBadgeEl.textContent = '🔓 點此啟動保護鎖';
        }
      }

      // 3. 估算可釋放的重複底圖暫存空間（含舊版內嵌欄位與 v2 外部 cardImages 欄位及小卡圖鑑暫存）
      let redundantBytes = 0;
      let redundantCount = 0;
      cards.forEach(c => {
        if (!c) return;
        let hasExtra = false;
        if (c.baseImage) { redundantBytes += c.baseImage.length * 0.75; hasExtra = true; }
        if (c.uncroppedImage) { redundantBytes += c.uncroppedImage.length * 0.75; hasExtra = true; }
        if (c.preRemasterOriginal) { redundantBytes += c.preRemasterOriginal.length * 0.75; hasExtra = true; }
        if (!hasExtra && c.hasExternalImage && (c.hasBaseImage || (Number(c.redundantBytes) || 0) > 0)) {
          redundantBytes += Number(c.redundantBytes) || 0;
          hasExtra = true;
        }
        if (hasExtra) redundantCount++;
      });
      const pcCacheStats = (window.PCApp && typeof window.PCApp.getRedundantCacheStats === 'function')
        ? window.PCApp.getRedundantCacheStats()
        : { bytes: 0, count: 0 };
      redundantBytes += pcCacheStats.bytes || 0;
      redundantCount += pcCacheStats.count || 0;
      const redundantMB = (redundantBytes / (1024 * 1024)).toFixed(1);

      if (cleanBtnEl) {
        if (redundantCount > 0 && redundantBytes > 200000) {
          cleanBtnEl.classList.remove('hidden');
          cleanBtnEl.innerHTML = `🧹 釋放 ${redundantMB} MB 修圖暫存（不影響高清主圖與真卡）`;
        } else {
          cleanBtnEl.classList.add('hidden');
        }
      }

      // 4. 讀取瀏覽器 Storage Estimate 容量
      if (navigator.storage && navigator.storage.estimate && usageTextEl && barEl) {
        try {
          const est = await navigator.storage.estimate();
          const usedMB = ((est.usage || 0) / (1024 * 1024)).toFixed(1);
          const quotaGB = ((est.quota || 1073741824) / (1024 * 1024 * 1024)).toFixed(1);
          const pct = Math.min(100, Math.max(2, Math.round(((est.usage || 0) / (est.quota || 1)) * 100)));
          usageTextEl.textContent = `已用 ${usedMB} MB / 可用上限 ${quotaGB} GB`;
          barEl.style.width = `${pct}%`;
          return;
        } catch (_) {}
      }

      // 備用容量估算（若瀏覽器不支援 estimate）
      if (usageTextEl) {
        let approxBytes = 0;
        cards.forEach(c => {
          if (!c) return;
          approxBytes += Number(c.imageBytes) || (c.image ? c.image.length * 0.75 : 0);
        });
        const approxMB = ((approxBytes + redundantBytes) / (1024 * 1024)).toFixed(1);
        usageTextEl.textContent = `相片庫約佔用 ${approxMB} MB（共 ${cards.length} 張）`;
      }
    }

    // 🧹 一鍵清理已完成修圖的舊暫存底圖複本（100% 保留 card.image / cardImages 主圖並重設濾鏡基準，同步清理小卡暫存，大幅釋放 RAM 與容量！）
    window.cleanRedundantPhotoCaches = async function() {
      const dirtyEntries = [];
      const externalDirtyCards = [];
      cards.forEach((c, idx) => {
        if (!c) return;
        if (Boolean(c.baseImage) || Boolean(c.uncroppedImage) || Boolean(c.preRemasterOriginal)) {
          dirtyEntries.push({ idx, card: c });
        } else if (c.hasExternalImage && (c.hasBaseImage || (Number(c.redundantBytes) || 0) > 0)) {
          externalDirtyCards.push(c);
        }
      });
      const pcStats = (window.PCApp && typeof window.PCApp.getRedundantCacheStats === 'function')
        ? window.PCApp.getRedundantCacheStats()
        : { bytes: 0, count: 0 };

      if (dirtyEntries.length === 0 && externalDirtyCards.length === 0 && (pcStats.count || 0) === 0) {
        if (typeof window.showChekiToast === 'function') {
          window.showChekiToast('✨ 目前已經係最精簡狀態，無多餘底圖暫存！');
        }
        updateStorageStatsInModal();
        return;
      }

      if (!confirm(`確定要清理舊相片與小卡內的修圖過程暫存複本嗎？\n\n✅ 請放心：你所有 ${cards.length} 張拍立得與小卡的「最終高清主圖」、筆記、標籤與相簿會 100% 完整保留，只會刪除不再需要的修圖前舊底圖複本！`)) return;

      let cleanedCheki = 0;
      let pcRes = { cleanedSeries: 0, cleanedSlots: 0 };
      try {
        if (dirtyEntries.length > 0) {
          const cleanedBatch = dirtyEntries.map(({ card }) => {
            const copy = { ...card, filterConfig: createNeutralFilterConfig() };
            delete copy.baseImage;
            delete copy.uncroppedImage;
            delete copy.preRemasterOriginal;
            return copy;
          });
          await window.saveCardsBatchToDB(cleanedBatch, { strict: true });
          dirtyEntries.forEach(({ idx }, batchIdx) => {
            cards[idx] = cleanedBatch[batchIdx];
          });
          cleanedCheki += cleanedBatch.length;
        }
        if (externalDirtyCards.length > 0 && typeof window.cleanExternalCardImageRedundancies === 'function') {
          const extCleaned = await window.cleanExternalCardImageRedundancies(externalDirtyCards, { strict: true });
          cleanedCheki += extCleaned;
        }
        if (window.PCApp && typeof window.PCApp.cleanRedundantCaches === 'function' && (pcStats.count || 0) > 0) {
          pcRes = await window.PCApp.cleanRedundantCaches({ silentConfirm: true });
        }
      } catch (err) {
        console.error('[ChekiPocket] 清理暫存失敗：', err);
        alert(`⚠️ 清理暫存未能完全寫入資料庫：${err?.message || err}`);
        return;
      }

      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(15);
      const msgParts = [];
      if (cleanedCheki > 0) msgParts.push(`${cleanedCheki} 張拍立得`);
      if (pcRes.cleanedSeries > 0) msgParts.push(`${pcRes.cleanedSeries} 套小卡（${pcRes.cleanedSlots} 格）`);
      if (typeof window.showChekiToast === 'function') {
        window.showChekiToast(`✨ 已成功清理 ${msgParts.join(' · ') || '全部'} 舊暫存，記憶體更輕快！`);
      }
      updateStorageStatsInModal();
    };

    // 👤 儲存個人應援檔案設定
    window.saveUserOshiProfileFromUI = function() {
      const oshiVal = (document.getElementById('profileDefaultOshiInput')?.value || '').trim();
      const nickVal = (document.getElementById('profileNicknameInput')?.value || '').trim() || 'ChekiPocket';
      const colorVal = (document.getElementById('profileDefaultColorInput')?.value || '#60A5FA').toUpperCase();

      userOshiProfile = {
        ...(userOshiProfile || {}),
        defaultOshi: oshiVal,
        nickname: nickVal,
        defaultBackColor: colorVal
      };

      // 若預設主推名稱尚未在相簿清單，貼心加入快速建議
      saveUserOshiProfileToDB();
      window.triggerHaptic(12);
      window.showChekiToast(`💙 已儲存個人應援設定（主推：${oshiVal}）！`);
      closeBackupModal();
    };

    window.switchBackupModalTab = function(tab) {
      currentBackupTab = tab;
      renderUpgradedBackupModalUI();
    };

    function renderUpgradedBackupModalUI() {
      const modal = document.getElementById('backupModal');
      const box = modal?.firstElementChild;
      if (!modal || !box) return;

      box.className = 'bg-white w-full max-w-md rounded-3xl neo-box p-4 space-y-3 max-h-[90vh] overflow-y-auto';

      const isStorage = currentBackupTab === 'storage';
      const pcSeriesCnt = (window.PCApp && Array.isArray(window.PCApp.state?.seriesList)) ? window.PCApp.state.seriesList.length : 0;

      box.innerHTML = `
        <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
          <div class="flex items-center gap-1.5">
            <span class="text-xl">${isStorage ? '📦' : '👤'}</span>
            <div>
              <h3 class="font-black text-base leading-tight">${escHtml(typeof window.t === 'function' ? window.t('backup.modalTitle') : '資料安全備份 & 個人應援設定')}</h3>
              <p class="text-[10px] text-zinc-500 font-bold">${escHtml(typeof window.t === 'function' ? window.t('backup.modalSub') : '本機離線優先儲存 · Google Play 合規架構')}</p>
            </div>
          </div>
          <button type="button" onclick="closeBackupModal()" class="w-8 h-8 rounded-full bg-pink-100 neo-btn font-black text-sm shrink-0">✕</button>
        </div>

        <!-- 語言切換列（於所有設定分頁頂部直接顯示） -->
        <div class="rounded-2xl border-2 border-cheki-dark bg-sky-50/70 p-2.5 space-y-1.5">
          <p class="text-[11px] font-black text-zinc-800">${escHtml(typeof window.t === 'function' ? window.t('lang.label') : '🌐 介面語言 / 言語 / Language')}</p>
          <div class="grid grid-cols-3 gap-1.5">
            <button type="button" data-lang-pill="zh-Hant" onclick="window.setChekiLanguage?.('zh-Hant')" class="py-1.5 rounded-xl border-2 border-cheki-dark text-[11px] font-black transition ${(window.ChekiI18n?.getLang?.() || 'zh-Hant') === 'zh-Hant' ? 'bg-cheki-accent text-white' : 'bg-white text-zinc-700'}">繁體中文</button>
            <button type="button" data-lang-pill="ja" onclick="window.setChekiLanguage?.('ja')" class="py-1.5 rounded-xl border-2 border-cheki-dark text-[11px] font-black transition ${window.ChekiI18n?.getLang?.() === 'ja' ? 'bg-cheki-accent text-white' : 'bg-white text-zinc-700'}">日本語</button>
            <button type="button" data-lang-pill="en" onclick="window.setChekiLanguage?.('en')" class="py-1.5 rounded-xl border-2 border-cheki-dark text-[11px] font-black transition ${window.ChekiI18n?.getLang?.() === 'en' ? 'bg-cheki-accent text-white' : 'bg-white text-zinc-700'}">English</button>
          </div>
        </div>

        <!-- 分頁切換列 -->
        <div class="grid grid-cols-2 gap-1.5 bg-zinc-100 p-1 rounded-2xl border-2 border-cheki-dark">
          <button type="button" onclick="switchBackupModalTab('storage')" class="py-1.5 rounded-xl text-xs font-black transition ${isStorage ? 'bg-cheki-accent text-white neo-btn' : 'text-zinc-600'}">
            ${escHtml(typeof window.t === 'function' ? window.t('backup.tabStorage') : '📦 備份與容量保護')}
          </button>
          <button type="button" onclick="switchBackupModalTab('profile')" class="py-1.5 rounded-xl text-xs font-black transition ${!isStorage ? 'bg-blue-500 text-white neo-btn' : 'text-zinc-600'}">
            ${escHtml(typeof window.t === 'function' ? window.t('backup.tabProfile') : '👤 個人檔案 & 私隱')}
          </button>
        </div>

        ${isStorage ? `
          <!-- 分頁 1：備份、永久儲存鎖與容量監測 -->
          <div class="space-y-3">
            <div class="rounded-2xl border-2 border-cheki-dark bg-sky-50/70 p-3 space-y-2">
              <div class="flex items-center justify-between gap-1">
                <span class="text-xs font-black text-zinc-800">🛡️ 本機儲存狀態（拍立得 <strong class="text-cheki-accent">${cards.length}</strong> 張 · 小卡 <strong class="text-indigo-600">${pcSeriesCnt}</strong> 套）</span>
                <span id="storagePersistBadge" onclick="requestPersistentStorageLock(true)" class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-400 text-[10px] font-black cursor-pointer">
                  檢查中...
                </span>
              </div>

              <div class="space-y-1">
                <div class="flex justify-between text-[11px] font-bold text-zinc-600">
                  <span id="storageUsageDetailText">正在計算相片庫容量...</span>
                </div>
                <div class="w-full h-2.5 rounded-full bg-white border border-cheki-dark overflow-hidden">
                  <div id="storageUsageProgressBar" class="h-full bg-blue-500 transition-all" style="width: 8%"></div>
                </div>
              </div>

              <p class="text-[10.5px] font-black text-zinc-600 bg-white/80 rounded-xl px-2.5 py-1.5 border border-sky-200">📋 備份涵蓋：📸 相片 ${cards.length} 張 · 🃏 小卡 ${pcSeriesCnt} 套 · 💰 帳本紀錄 ${(typeof oshiBudgetState !== 'undefined' && Array.isArray(oshiBudgetState.extraExpenses)) ? oshiBudgetState.extraExpenses.length : 0} 筆 · 📁 相簿 ${(albums || []).length} 個</p>

              <p id="lastBackupStatusText" class="text-[11px] font-black pt-0.5"></p>

              <button type="button" id="cleanRedundantCacheBtn" onclick="cleanRedundantPhotoCaches()" class="hidden w-full py-2 px-2.5 rounded-xl bg-amber-200 hover:bg-amber-300 border-2 border-cheki-dark text-[11px] font-black text-zinc-900 active:scale-95 transition">
                🧹 釋放修圖暫存空間
              </button>
            </div>

            <div class="space-y-2">
              <button type="button" onclick="exportAllData()" class="w-full py-3 rounded-2xl bg-emerald-300 neo-btn font-black text-xs text-zinc-900 flex items-center justify-center gap-1.5">
                ${escHtml(typeof window.t === 'function' ? window.t('backup.exportBtn') : '⬇️ 匯出完整備份檔 (.json)')}
              </button>
              <label class="block w-full py-3 rounded-2xl bg-amber-200 neo-btn font-black text-xs text-zinc-900 text-center cursor-pointer">
                ${escHtml(typeof window.t === 'function' ? window.t('backup.importBtn') : '⬆️ 選取備份檔匯入還原 (.json)')}
                <input type="file" accept=".json,application/json" class="hidden" onchange="importAllData(event)">
              </label>
            </div>
          </div>
        ` : `
          <!-- 分頁 2：個人應援設定 & Google Play 私隱權聲明 -->
          <div class="space-y-3">

            <div class="rounded-2xl border-2 border-cheki-dark bg-pink-50/50 p-3 space-y-2.5">
              <div>
                <label class="text-[11px] font-black text-zinc-700 block mb-1">${escHtml(typeof window.t === 'function' ? window.t('backup.defaultOshiLabel') : '👑 預設主推名稱')}</label>
                <input id="profileDefaultOshiInput" type="text" value="${escHtml(userOshiProfile.defaultOshi || '')}" placeholder="${escHtml(typeof window.t === 'function' ? window.t('backup.defaultOshiPlaceholder') : '例如：成員名稱')}" class="w-full px-3 py-1.5 rounded-xl border-2 border-cheki-dark text-xs font-bold bg-white">
              </div>

              <div>
                <label class="text-[11px] font-black text-zinc-700 block mb-1">${escHtml(typeof window.t === 'function' ? window.t('backup.nicknameLabel') : '📢 特典會大字報與分享卡署名')}</label>
                <input id="profileNicknameInput" type="text" value="${escHtml(userOshiProfile.nickname || '')}" placeholder="${escHtml(typeof window.t === 'function' ? window.t('backup.nicknamePlaceholder') : '例如：你的應援暱稱')}" class="w-full px-3 py-1.5 rounded-xl border-2 border-cheki-dark text-xs font-bold bg-white">
              </div>

              <div class="flex items-center justify-between pt-0.5">
                <label class="text-[11px] font-black text-zinc-700">${escHtml(typeof window.t === 'function' ? window.t('backup.defaultColorLabel') : '🎨 新增相片預設背面應援色')}</label>
                <input id="profileDefaultColorInput" type="color" value="${escHtml(userOshiProfile.defaultBackColor || '#60A5FA')}" class="w-8 h-8 rounded-lg border-2 border-cheki-dark cursor-pointer bg-white p-0.5">
              </div>

              <button type="button" onclick="saveUserOshiProfileFromUI()" class="w-full py-2.5 rounded-xl bg-cheki-accent text-white neo-btn font-black text-xs">
                ${escHtml(typeof window.t === 'function' ? window.t('backup.saveProfileBtn') : '💾 儲存個人應援設定')}
              </button>
            </div>

            <!-- Google Play 與 PWA 資料安全與私隱權聲明 -->
            <div id="chekiPrivacyPolicyBox" class="rounded-2xl border-2 border-zinc-300 bg-zinc-50 p-3 space-y-1.5 text-[11px] text-zinc-600 font-bold leading-relaxed">
              <p class="font-black text-xs text-zinc-800 flex items-center gap-1">${escHtml(typeof window.t === 'function' ? window.t('backup.privacyTitle') : '🔒 私隱權與資料安全聲明 (Privacy Policy)')}</p>
              <p>${escHtml(typeof window.t === 'function' ? window.t('backup.privacy1') : '')}</p>
              <p>${escHtml(typeof window.t === 'function' ? window.t('backup.privacy2') : '')}</p>
              <p>${escHtml(typeof window.t === 'function' ? window.t('backup.privacy3') : '')}</p>
              <p class="pt-0.5"><a href="./privacy.html" target="_blank" rel="noopener" class="text-blue-600 underline font-black">${escHtml(typeof window.t === 'function' ? window.t('backup.privacyLinkText') : '🌐 privacy.html')}</a></p>
              <p class="text-[10px] text-zinc-500 pt-1 border-t border-zinc-200">${escHtml(typeof window.t === 'function' ? window.t('backup.disclaimerText') : '')}</p>
            </div>
          </div>
        `}
      `;

      if (isStorage) {
        updateStorageStatsInModal();
      }
    }

    function initGooglePlayReadyAndProtectionPlugin() {
      loadUserOshiProfile();
      // 資料庫就緒後向瀏覽器申請永久儲存鎖
      window.ChekiBootstrap.onDbReady(() => window.requestPersistentStorageLock(false));

      // 1. 攔截 openBackupModal 渲染升級版「備份 + 容量監測 + 個人設定」雙分頁視窗
      const origOpenBackup = window.openBackupModal;
      if (typeof origOpenBackup === 'function' && !origOpenBackup._wrappedProBackup) {
        window.openBackupModal = function() {
          origOpenBackup.apply(this, arguments);
          renderUpgradedBackupModalUI();
        };
        window.openBackupModal._wrappedProBackup = true;
      }

      // 2. 攔截 exportAllData 自動記錄「最後備份日期」
      const origExport = window.exportAllData;
      if (typeof origExport === 'function' && !origExport._wrappedBackupTimestamp) {
        window.exportAllData = function() {
          try { localStorage.setItem('cheki_last_backup_at', new Date().toISOString()); } catch (_) {}
          const res = origExport.apply(this, arguments);
          setTimeout(updateStorageStatsInModal, 300);
          return res;
        };
        window.exportAllData._wrappedBackupTimestamp = true;
      }

      // 3. 攔截 openAddModal 自動帶入用戶自訂的「預設主推名稱」與「預設背面顏色」
      const origOpenAdd = window.openAddModal;
      if (typeof origOpenAdd === 'function' && !origOpenAdd._wrappedUserProfile) {
        window.openAddModal = function() {
          origOpenAdd.apply(this, arguments);
          const mInput = document.getElementById('cardMemberInput');
          if (mInput) mInput.value = userOshiProfile.defaultOshi || '';
          if (typeof selectBackColor === 'function' && userOshiProfile.defaultBackColor) {
            selectBackColor(userOshiProfile.defaultBackColor);
          }
        };
        window.openAddModal._wrappedUserProfile = true;
      }

      // 4. 攔截 toggleAddEventForm 新增倒數行程時自動帶入預設主推
      const origToggleEv = window.toggleAddEventForm;
      if (typeof origToggleEv === 'function' && !origToggleEv._wrappedUserProfile) {
        window.toggleAddEventForm = function(forceState) {
          origToggleEv.apply(this, arguments);
          const cdIdol = document.getElementById('cdIdolInput');
          if (cdIdol && editingCheerEventId === null) {
            cdIdol.value = userOshiProfile.defaultOshi || '';
          }
        };
        window.toggleAddEventForm._wrappedUserProfile = true;
      }

      // 5. 當 IndexedDB 載入完成後同步個人檔案
      const origLoadData = window.loadDataFromDB;
      if (typeof origLoadData === 'function' && !origLoadData._wrappedUserProfile) {
        window.loadDataFromDB = async function() {
          await origLoadData.apply(this, arguments);
          loadUserOshiProfile();
        };
        window.loadDataFromDB._wrappedUserProfile = true;
      }
    }

    window.ChekiBootstrap.register('googlePlayReadyAndProtection', 540, initGooglePlayReadyAndProtectionPlugin);
// =========================================================================
    // 💬 特典會對話氣泡劇場 (Oshi Talk Log) ＋ 🖼️ 正背面同框炫耀分享卡 (IG / X Showcase)
    // =========================================================================
    let showcaseRatioMode = '4:3'; // '4:3' (X 橫式並排) | '9:16' (IG Story 直式)
    let showcaseThemeMode = 'card'; // 'card' | 'blue' | 'pink' | 'dark' | 'white'
    let showcaseCurrentDataUrl = '';

    // 1. 解析筆記文字：自動識別「我：...」、「偶像：...」與「旁白/Pose備註」
    function parseOshiTalkNote(rawNote, memberName) {
      const text = (rawNote || '').trim();
      if (!text) return { hasDialogue: false, lines: [] };

      const rawLines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const userPrefixRegex = /^(我|私|自分|僕|俺|me|🗣️|🙋‍♂️)\s*[:：]\s*(.+)$/i;
      const genericSpeakerRegex = /^([^:：]{1,12})\s*[:：]\s*(.+)$/;

      let dialogueCount = 0;
      const parsed = rawLines.map(line => {
        const userMatch = line.match(userPrefixRegex);
        if (userMatch) {
          dialogueCount++;
          return { type: 'user', speaker: '我', content: userMatch[2].trim() };
        }
        const spMatch = line.match(genericSpeakerRegex);
        if (spMatch) {
          const sp = spMatch[1].trim();
          // 排除純時間格式如 12:30
          if (!/^\d+$/.test(sp)) {
            dialogueCount++;
            const cleanSp = sp.replace(/^[💙👑🌸✨🎤💌]+\s*/, '') || (memberName || '推し');
            return { type: 'idol', speaker: cleanSp, content: spMatch[2].trim() };
          }
        }
        return { type: 'memo', speaker: '', content: line };
      });

      return { hasDialogue: dialogueCount > 0, lines: parsed };
    }

    // 2. 在新增/編輯視窗的「背面筆記」上方加入一鍵插入對話按鈕
    function injectTalkQuickButtonsInEditModal() {
      const noteInput = document.getElementById('cardNoteInput');
      if (!noteInput || !noteInput.parentElement || document.getElementById('oshiTalkQuickBar')) return;

      const bar = document.createElement('div');
      bar.id = 'oshiTalkQuickBar';
      bar.className = 'flex items-center justify-between gap-1 mb-1.5 flex-wrap';
      bar.innerHTML = `
        <span class="text-[11px] font-black text-zinc-700">💬 背面筆記 / 特典會對話劇場</span>
        <div class="flex items-center gap-1">
          <button type="button" onclick="insertOshiTalkPrefix('idol')" class="px-2 py-0.5 rounded-lg bg-blue-100 hover:bg-blue-200 border border-cheki-dark text-[10px] font-black text-blue-900 active:scale-95 transition">
            + 💙偶像講
          </button>
          <button type="button" onclick="insertOshiTalkPrefix('user')" class="px-2 py-0.5 rounded-lg bg-pink-100 hover:bg-pink-200 border border-cheki-dark text-[10px] font-black text-pink-900 active:scale-95 transition">
            + 🗣️我講
          </button>
          <button type="button" onclick="insertOshiTalkPrefix('memo')" class="px-2 py-0.5 rounded-lg bg-amber-100 hover:bg-amber-200 border border-cheki-dark text-[10px] font-black text-amber-900 active:scale-95 transition">
            + 📸Pose備註
          </button>
        </div>
      `;

      const oldLabel = noteInput.parentElement.querySelector('label');
      if (oldLabel) oldLabel.style.display = 'none';
      noteInput.parentElement.insertBefore(bar, noteInput);
      noteInput.rows = 3;
      noteInput.placeholder = (typeof window.t === 'function' ? window.t('edit.notePlaceholder') : '可自由輸入筆記，或點上方按鈕記錄對話：\n我：今日現場氣氛超好！💙\n推し：謝謝來玩！✨');
    }

    window.insertOshiTalkPrefix = function(role) {
      const noteInput = document.getElementById('cardNoteInput');
      if (!noteInput) return;
      const memberRaw = (document.getElementById('cardMemberInput')?.value || '').trim() || (typeof window.t === 'function' ? window.t('binder.unnamed') : '推し');
      const shortMember = memberRaw;

      let prefix = '';
      if (role === 'idol') prefix = `${shortMember}：`;
      else if (role === 'user') prefix = `我：`;
      else prefix = `📸 `;

      const cur = noteInput.value;
      const needsNewline = cur.length > 0 && !cur.endsWith('\n');
      noteInput.value = cur + (needsNewline ? '\n' : '') + prefix;
      noteInput.focus();
      noteInput.scrollTop = noteInput.scrollHeight;
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(8);
    };

    // 3. 將大圖檢視背面 (#inspectBackNote) 升級為「💬 LINE 風雙人對話氣泡劇場」
    function renderInspectBackTalkTheatre(card) {
      const noteEl = document.getElementById('inspectBackNote');
      if (!noteEl || !card) return;

      const parsed = parseOshiTalkNote(card.note, card.member);
      if (!parsed.hasDialogue) {
        noteEl.className = 'font-marker text-lg sm:text-xl font-black text-center whitespace-pre-wrap break-words my-auto px-1 overflow-y-auto max-h-full no-scrollbar';
        noteEl.textContent = card.note || '（尚無背面筆記）';
        return;
      }

      noteEl.className = 'w-full flex-1 my-2 overflow-y-auto no-scrollbar flex flex-col gap-2 px-0.5 py-1 text-left font-sans';
      noteEl.innerHTML = parsed.lines.map(item => {
        if (item.type === 'idol') {
          return `
            <div class="flex items-start gap-1.5 w-full pr-3">
              <div class="w-6 h-6 rounded-full bg-white text-blue-600 border-2 border-zinc-900 flex items-center justify-center text-[11px] font-black shrink-0 shadow-sm mt-0.5">
                💙
              </div>
              <div class="flex flex-col items-start min-w-0">
                <span class="text-[9px] font-black opacity-85 pl-1 mb-0.5">${escHtml(item.speaker)}</span>
                <div class="px-2.5 py-1.5 rounded-2xl rounded-tl-sm bg-white/95 text-zinc-900 border-2 border-zinc-900 shadow-sm text-xs font-black leading-snug break-words">
                  ${escHtml(item.content)}
                </div>
              </div>
            </div>
          `;
        } else if (item.type === 'user') {
          return `
            <div class="flex flex-col items-end w-full pl-5">
              <span class="text-[9px] font-black opacity-80 pr-1 mb-0.5">🗣️ 我</span>
              <div class="px-2.5 py-1.5 rounded-2xl rounded-tr-sm bg-zinc-900/85 text-white border-2 border-white/60 shadow-sm text-xs font-black leading-snug break-words text-left">
                ${escHtml(item.content)}
              </div>
            </div>
          `;
        } else {
          return `
            <div class="self-center px-2.5 py-0.5 rounded-full bg-black/20 border border-current/30 text-[10px] font-black text-center max-w-[92%] break-words">
              ${escHtml(item.content)}
            </div>
          `;
        }
      }).join('');
    }

    // =========================================================================
    // 🖼️ 「正背面同框」IG Story / X 炫耀分享卡生成器
    // =========================================================================
    function ensureShowcaseModalExists() {
      if (document.getElementById('showcaseCardModal')) return;
      const div = document.createElement('div');
      div.innerHTML = `
        <div id="showcaseCardModal" class="hidden fixed inset-0 z-[110] bg-black/85 flex items-center justify-center p-2.5 overflow-y-auto">
          <div class="bg-cheki-surface w-full max-w-md rounded-3xl neo-box p-3.5 space-y-3 max-h-[92vh] overflow-y-auto block">
            <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
              <div class="flex items-center gap-1.5">
                <span class="text-xl">🖼️</span>
                <div>
                  <h3 class="font-black text-base leading-tight text-zinc-900">正背面同框 · 炫耀分享卡</h3>
                  <p class="text-[10px] text-zinc-500 font-bold">同時展示正面 Cheki 與背面對話/筆記，直發 IG / X ✨</p>
                </div>
              </div>
              <button type="button" onclick="closeShowcaseCardModal()" class="w-8 h-8 rounded-full bg-white neo-btn font-black text-sm text-zinc-900 shrink-0">✕</button>
            </div>

            <!-- 預覽框 -->
            <div class="bg-zinc-900 rounded-2xl p-2.5 border-2 border-cheki-dark overflow-hidden block">
              <div id="showcaseLoadingHint" class="hidden text-xs font-black text-amber-300 py-8 text-center animate-pulse">⏳ 正在合成超清正背面分享卡...</div>
              <div class="w-full h-[38vh] max-h-[310px] overflow-hidden flex items-center justify-center bg-zinc-950/80 rounded-xl p-1.5 border border-zinc-800">
                <img id="showcasePreviewImg" src="" class="max-h-full max-w-full w-auto h-auto object-contain rounded-lg shadow-2xl block mx-auto" alt="正背面分享卡預覽">
              </div>
            </div>

            <!-- 版面比例與主題選擇 -->
            <div class="neo-box bg-white rounded-2xl p-3 space-y-2.5 text-zinc-900">
              <div class="grid grid-cols-2 gap-1.5">
                <button type="button" id="scRatioBtn43" onclick="setShowcaseRatio('4:3')" class="py-2 px-2 rounded-xl border-2 border-cheki-dark text-xs font-black transition">
                  🐦 X 橫式並排 (4:3)
                </button>
                <button type="button" id="scRatioBtn916" onclick="setShowcaseRatio('9:16')" class="py-2 px-2 rounded-xl border-2 border-cheki-dark text-xs font-black transition">
                  📱 IG Story 直式 (9:16)
                </button>
              </div>

              <div>
                <span class="text-[10px] font-black text-zinc-500 block mb-1">🎨 分享卡背景主題：</span>
                <div class="grid grid-cols-5 gap-1" id="showcaseThemeBtns">
                  <button type="button" onclick="setShowcaseTheme('card')" data-sctheme="card" class="py-1.5 rounded-lg border-2 border-cheki-dark text-[10px] font-black bg-sky-100">🌈 卡片色</button>
                  <button type="button" onclick="setShowcaseTheme('blue')" data-sctheme="blue" class="py-1.5 rounded-lg border-2 border-cheki-dark text-[10px] font-black bg-blue-100">💙 天藍</button>
                  <button type="button" onclick="setShowcaseTheme('pink')" data-sctheme="pink" class="py-1.5 rounded-lg border-2 border-cheki-dark text-[10px] font-black bg-pink-100">🌸 櫻粉</button>
                  <button type="button" onclick="setShowcaseTheme('dark')" data-sctheme="dark" class="py-1.5 rounded-lg border-2 border-cheki-dark text-[10px] font-black bg-zinc-800 text-white">🖤 星空黑</button>
                  <button type="button" onclick="setShowcaseTheme('white')" data-sctheme="white" class="py-1.5 rounded-lg border-2 border-cheki-dark text-[10px] font-black bg-zinc-50">✨ 純白</button>
                </div>
              </div>
            </div>

            <!-- 下載與系統分享 -->
            <div class="grid grid-cols-2 gap-2">
              <button type="button" onclick="downloadShowcaseCard()" class="py-3 px-3 rounded-2xl bg-cheki-accent text-white neo-btn font-black text-xs flex items-center justify-center gap-1">
                ⬇️ 下載高清分享卡
              </button>
              <button type="button" onclick="shareShowcaseCard()" class="py-3 px-3 rounded-2xl bg-sky-300 text-zinc-900 neo-btn font-black text-xs flex items-center justify-center gap-1">
                📤 分享至 IG / X
              </button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(div);
    }

    window.openShowcaseCardModal = function() {
      const card = cards.find(c => c.id === inspectingCardId);
      if (!card) return;
      ensureShowcaseModalExists();
      updateShowcaseControlsUI();
      document.getElementById('showcaseCardModal').classList.remove('hidden');
      renderShowcaseCardCanvas(card);
    };

    window.closeShowcaseCardModal = function() {
      document.getElementById('showcaseCardModal')?.classList.add('hidden');
    };

    window.setShowcaseRatio = function(r) {
      showcaseRatioMode = r;
      updateShowcaseControlsUI();
      const card = cards.find(c => c.id === inspectingCardId);
      if (card) renderShowcaseCardCanvas(card);
    };

    window.setShowcaseTheme = function(t) {
      showcaseThemeMode = t;
      updateShowcaseControlsUI();
      const card = cards.find(c => c.id === inspectingCardId);
      if (card) renderShowcaseCardCanvas(card);
    };

    function updateShowcaseControlsUI() {
      const b43 = document.getElementById('scRatioBtn43');
      const b916 = document.getElementById('scRatioBtn916');
      if (b43) b43.className = `py-2 px-2 rounded-xl border-2 border-cheki-dark text-xs font-black transition ${showcaseRatioMode === '4:3' ? 'bg-cheki-accent text-white shadow' : 'bg-zinc-100 text-zinc-700'}`;
      if (b916) b916.className = `py-2 px-2 rounded-xl border-2 border-cheki-dark text-xs font-black transition ${showcaseRatioMode === '9:16' ? 'bg-cheki-accent text-white shadow' : 'bg-zinc-100 text-zinc-700'}`;

      document.querySelectorAll('#showcaseThemeBtns button').forEach(btn => {
        const active = btn.dataset.sctheme === showcaseThemeMode;
        btn.style.outline = active ? '3px solid #FF5C8A' : 'none';
        btn.style.outlineOffset = '1px';
      });
    }

    // Canvas 自動斷行輔助函數
    function wrapCanvasTextLines(ctx, text, maxWidth) {
      const paragraphs = (text || '').split('\n');
      const lines = [];
      paragraphs.forEach(p => {
        if (!p) { lines.push(''); return; }
        let cur = '';
        for (const ch of p) {
          const test = cur + ch;
          if (ctx.measureText(test).width > maxWidth && cur.length > 0) {
            lines.push(cur);
            cur = ch;
          } else {
            cur = test;
          }
        }
        if (cur) lines.push(cur);
      });
      return lines;
    }

    // 在 Canvas 上繪製仿真拍立得背面卡（支援 💬 雙人對話氣泡 與 ✒️ 手寫筆記）
    function drawSimulatedBackCardOnCanvas(ctx, card, x, y, w, h, tiltDeg) {
      ctx.save();
      const cx = x + w / 2, cy = y + h / 2;
      ctx.translate(cx, cy);
      ctx.rotate((tiltDeg * Math.PI) / 180);
      ctx.translate(-cx, -cy);

      const cornerR = Math.round(w * 0.045);
      const backColor = card.backColor || '#60A5FA';
      const textColor = typeof getContrastTextColor === 'function' ? getContrastTextColor(backColor) : '#FFFFFF';
      const isLightCard = textColor === '#272228';

      // 1. 立體硬陰影與卡紙主體
      ctx.fillStyle = 'rgba(20, 20, 28, 0.32)';
      drawRoundedRectPath(ctx, x + 12, y + 16, w, h, cornerR);
      ctx.fill();

      ctx.fillStyle = backColor;
      drawRoundedRectPath(ctx, x, y, w, h, cornerR);
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = isLightCard ? '#272228' : 'rgba(255,255,255,0.75)';
      ctx.stroke();

      // 2. 筆記本橫紋暗線
      ctx.save();
      drawRoundedRectPath(ctx, x, y, w, h, cornerR);
      ctx.clip();
      ctx.strokeStyle = isLightCard ? 'rgba(39,34,40,0.08)' : 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 2;
      const lineSpacing = Math.round(h / 13);
      for (let ly = y + Math.round(h * 0.16); ly < y + h - Math.round(h * 0.14); ly += lineSpacing) {
        ctx.beginPath();
        ctx.moveTo(x + 28, ly);
        ctx.lineTo(x + w - 28, ly);
        ctx.stroke();
      }
      ctx.restore();

      const pad = Math.round(w * 0.065);
      // 3. 頂部郵戳日期與場地膠囊
      const topY = y + pad;
      const pillH = Math.round(h * 0.055);
      ctx.font = `900 ${Math.round(w * 0.033)}px "Zen Maru Gothic", sans-serif`;
      ctx.textBaseline = 'middle';

      if (card.date) {
        const dTxt = `📅 ${card.date}`;
        const dw = ctx.measureText(dTxt).width + 28;
        ctx.fillStyle = isLightCard ? 'rgba(39,34,40,0.08)' : 'rgba(0,0,0,0.22)';
        drawRoundedRectPath(ctx, x + pad, topY, dw, pillH, pillH / 2);
        ctx.fill();
        ctx.fillStyle = textColor;
        ctx.fillText(dTxt, x + pad + 14, topY + pillH / 2 + 1);
      }

      if (card.locationName) {
        const lTxt = `📍 ${card.locationName.slice(0, 12)}`;
        const lw = Math.min(w * 0.48, ctx.measureText(lTxt).width + 28);
        const lx = x + w - pad - lw;
        ctx.fillStyle = isLightCard ? 'rgba(39,34,40,0.08)' : 'rgba(0,0,0,0.22)';
        drawRoundedRectPath(ctx, lx, topY, lw, pillH, pillH / 2);
        ctx.fill();
        ctx.fillStyle = textColor;
        ctx.fillText(lTxt, lx + 14, topY + pillH / 2 + 1);
      }

      // 4. 中段內容區：自動判斷繪製「💬 對話氣泡劇場」或「✒️ 置中手寫筆記」
      const contentTop = topY + pillH + Math.round(h * 0.035);
      const contentBottom = y + h - Math.round(h * 0.14);
      const availH = contentBottom - contentTop;
      const parsed = parseOshiTalkNote(card.note, card.member);

      if (parsed.hasDialogue) {
        let curY = contentTop;
        const maxBubbleW = Math.round((w - pad * 2) * 0.82);
        const fontSize = Math.round(w * 0.038);
        const lineH = Math.round(fontSize * 1.38);

        parsed.lines.forEach(item => {
          if (curY > contentBottom - lineH) return;
          ctx.font = `900 ${fontSize}px "Zen Maru Gothic", sans-serif`;

          if (item.type === 'memo') {
            const mLines = wrapCanvasTextLines(ctx, item.content, w - pad * 2 - 24).slice(0, 2);
            const mh = mLines.length * lineH + 14;
            const mw = Math.min(w - pad * 2, Math.max(...mLines.map(l => ctx.measureText(l).width)) + 36);
            const mx = x + Math.round((w - mw) / 2);
            ctx.fillStyle = isLightCard ? 'rgba(39,34,40,0.1)' : 'rgba(0,0,0,0.25)';
            drawRoundedRectPath(ctx, mx, curY, mw, mh, mh / 2);
            ctx.fill();
            ctx.fillStyle = textColor;
            ctx.textAlign = 'center';
            mLines.forEach((ml, idx) => {
              ctx.fillText(ml, x + w / 2, curY + 7 + idx * lineH + lineH / 2);
            });
            ctx.textAlign = 'left';
            curY += mh + 14;
            return;
          }

          const bLines = wrapCanvasTextLines(ctx, item.content, maxBubbleW - 36).slice(0, 4);
          const textMaxW = Math.max(...bLines.map(l => ctx.measureText(l).width), 60);
          const bubbleW = Math.min(maxBubbleW, textMaxW + 38);
          const bubbleH = bLines.length * lineH + 22;

          // 繪製說話者小標籤
          ctx.font = `900 ${Math.round(w * 0.027)}px "Zen Maru Gothic", sans-serif`;
          ctx.fillStyle = textColor;
          if (item.type === 'idol') {
            ctx.fillText(`💙 ${item.speaker}`, x + pad + 6, curY + 8);
          } else {
            ctx.textAlign = 'right';
            ctx.fillText(`🗣️ 我`, x + w - pad - 6, curY + 8);
            ctx.textAlign = 'left';
          }
          curY += Math.round(w * 0.036);

          const bx = item.type === 'idol' ? (x + pad) : (x + w - pad - bubbleW);

          // 氣泡陰影與底框
          ctx.fillStyle = 'rgba(0,0,0,0.18)';
          drawRoundedRectPath(ctx, bx + 3, curY + 4, bubbleW, bubbleH, 20);
          ctx.fill();

          ctx.fillStyle = item.type === 'idol' ? '#FFFFFF' : '#272228';
          drawRoundedRectPath(ctx, bx, curY, bubbleW, bubbleH, 20);
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#272228';
          ctx.stroke();

          ctx.font = `900 ${fontSize}px "Zen Maru Gothic", sans-serif`;
          ctx.fillStyle = item.type === 'idol' ? '#272228' : '#FFFFFF';
          bLines.forEach((bl, idx) => {
            ctx.fillText(bl, bx + 18, curY + 11 + idx * lineH + lineH / 2);
          });

          curY += bubbleH + 16;
        });
      } else {
        // 置中手寫風筆記
        const noteStr = (card.note && card.note.trim()) ? card.note.trim() : `✨ ${card.member || 'Cheki'} Memory ✨`;
        const fontSize = noteStr.length > 45 ? Math.round(w * 0.045) : Math.round(w * 0.056);
        const lineH = Math.round(fontSize * 1.45);
        ctx.font = `900 ${fontSize}px "Caveat", "Zen Maru Gothic", sans-serif`;
        ctx.fillStyle = textColor;
        ctx.textAlign = 'center';

        const wrapped = wrapCanvasTextLines(ctx, noteStr, w - pad * 2 - 16).slice(0, 8);
        const totalTextH = wrapped.length * lineH;
        let startY = contentTop + Math.max(0, Math.round((availH - totalTextH) / 2)) + lineH / 2;

        wrapped.forEach(line => {
          ctx.fillText(line, x + w / 2, startY);
          startY += lineH;
        });
        ctx.textAlign = 'left';
      }

      // 5. 底部 CHEKIPOCKET MEMORY 簽名銘牌
      const footerLineY = y + h - Math.round(h * 0.115);
      ctx.strokeStyle = isLightCard ? 'rgba(39,34,40,0.22)' : 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x + pad, footerLineY);
      ctx.lineTo(x + w - pad, footerLineY);
      ctx.stroke();

      const plaqueY = footerLineY + Math.round(h * 0.055);
      ctx.fillStyle = textColor;
      ctx.font = `900 ${Math.round(w * 0.025)}px "Inter", "Zen Maru Gothic", sans-serif`;
      ctx.fillText('CHEKIPOCKET MEMORY', x + pad, plaqueY);

      ctx.textAlign = 'right';
      ctx.font = `900 ${Math.round(w * 0.042)}px "Zen Maru Gothic", sans-serif`;
      ctx.fillText(`✒️ ${card.member || ''}`, x + w - pad, plaqueY);
      ctx.textAlign = 'left';

      ctx.restore();
    }

    // 繪製正面拍立得卡片
    function drawFrontChekiOnCanvas(ctx, img, x, y, w, h, tiltDeg) {
      ctx.save();
      const cx = x + w / 2, cy = y + h / 2;
      ctx.translate(cx, cy);
      ctx.rotate((tiltDeg * Math.PI) / 180);
      ctx.translate(-cx, -cy);

      const cornerR = Math.round(w * 0.045);
      ctx.fillStyle = 'rgba(20, 20, 28, 0.35)';
      drawRoundedRectPath(ctx, x + 12, y + 16, w, h, cornerR);
      ctx.fill();

      ctx.fillStyle = '#FFFDF9';
      drawRoundedRectPath(ctx, x, y, w, h, cornerR);
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#272228';
      ctx.stroke();

      if (img) {
        const pad = Math.round(w * 0.028);
        const availW = w - pad * 2;
        const availH = h - pad * 2;
        const sc = Math.min(availW / img.naturalWidth, availH / img.naturalHeight);
        const dw = Math.round(img.naturalWidth * sc);
        const dh = Math.round(img.naturalHeight * sc);
        const dx = x + Math.round((w - dw) / 2);
        const dy = y + Math.round((h - dh) / 2);

        ctx.save();
        drawRoundedRectPath(ctx, dx, dy, dw, dh, Math.round(cornerR * 0.6));
        ctx.clip();
        ctx.drawImage(img, dx, dy, dw, dh);

        // 柔和 45 度卡膜反光斜紋
        const sheen = ctx.createLinearGradient(dx, dy, dx + dw, dy + dh);
        sheen.addColorStop(0.35, 'rgba(255,255,255,0)');
        sheen.addColorStop(0.48, 'rgba(255,255,255,0.22)');
        sheen.addColorStop(0.60, 'rgba(255,255,255,0)');
        ctx.fillStyle = sheen;
        ctx.fillRect(dx, dy, dw, dh);
        ctx.restore();
      }
      ctx.restore();
    }

    async function renderShowcaseCardCanvas(card) {
      const previewImg = document.getElementById('showcasePreviewImg');
      const loadingHint = document.getElementById('showcaseLoadingHint');
      if (!previewImg || !card) return;
      if (loadingHint) loadingHint.classList.remove('hidden');

      const fullImg = card.image || (typeof window.getCardFullImage === 'function' ? await window.getCardFullImage(card) : '');
      const img = await loadImgPromise(fullImg);
      const is43 = showcaseRatioMode === '4:3';
      const canvasW = is43 ? 1600 : 1080;
      const canvasH = is43 ? 1200 : 1920;

      const canvas = document.createElement('canvas');
      canvas.width = canvasW;
      canvas.height = canvasH;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // 1. 背景配色
      const cardColor = card.backColor || '#60A5FA';
      const themes = {
        card:  { bg1: '#F0F7FF', bg2: cardColor, dark: false },
        blue:  { bg1: '#E0F2FE', bg2: '#93C5FD', dark: false },
        pink:  { bg1: '#FCE7F3', bg2: '#F9A8D4', dark: false },
        dark:  { bg1: '#0F172A', bg2: '#1E293B', dark: true },
        white: { bg1: '#FFFDF9', bg2: '#E4E4E7', dark: false }
      };
      const th = themes[showcaseThemeMode] || themes.card;

      const grad = ctx.createLinearGradient(0, 0, canvasW, canvasH);
      grad.addColorStop(0, th.bg1);
      grad.addColorStop(1, th.bg2);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvasW, canvasH);

      // 背景圓點網格暗紋
      ctx.fillStyle = th.dark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.45)';
      for (let py = 36; py < canvasH; py += 48) {
        for (let px = 36; px < canvasW; px += 48) {
          ctx.beginPath();
          ctx.arc(px, py, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 2. 頂部標題膠囊橫幅
      const hdrW = canvasW - 110;
      const hdrH = is43 ? 115 : 130;
      const hdrX = 55, hdrY = 48;

      ctx.fillStyle = '#272228';
      drawRoundedRectPath(ctx, hdrX + 6, hdrY + 6, hdrW, hdrH, 30);
      ctx.fill();

      ctx.fillStyle = th.dark ? '#1E293B' : '#FFFFFF';
      drawRoundedRectPath(ctx, hdrX, hdrY, hdrW, hdrH, 30);
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#272228';
      ctx.stroke();

      ctx.fillStyle = th.dark ? '#F8FAFC' : '#272228';
      ctx.font = `900 ${is43 ? 42 : 40}px "Zen Maru Gothic", sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.fillText(`👑 ${card.member || 'Cheki'}`, hdrX + 34, hdrY + hdrH * 0.38);

      const metaParts = [];
      if (card.date) metaParts.push(`📅 ${card.date}`);
      if (card.locationName) metaParts.push(`📍 ${card.locationName}`);
      const allOpts = typeof getAllChekiTagOptions === 'function' ? getAllChekiTagOptions() : [];
      if (Array.isArray(card.chekiTags) && card.chekiTags.length > 0) {
        const tagLabels = card.chekiTags.map(id => allOpts.find(o => o.id === id)?.label).filter(Boolean).slice(0, 2);
        if (tagLabels.length) metaParts.push(tagLabels.join(' · '));
      }

      ctx.fillStyle = th.dark ? '#94A3B8' : '#52525B';
      ctx.font = `700 ${is43 ? 24 : 22}px "Zen Maru Gothic", sans-serif`;
      ctx.fillText(metaParts.join('  ｜  ') || '✨ Cheki Front & Back Memory', hdrX + 36, hdrY + hdrH * 0.74);

      // 3. 繪製正面與背面雙卡
      if (is43) {
        // 🐦 4:3 橫式左右並排
        const cardW = 580;
        const cardH = 820;
        const cardsY = hdrY + hdrH + 55;
        drawFrontChekiOnCanvas(ctx, img, 145, cardsY, cardW, cardH, -2.2);
        drawSimulatedBackCardOnCanvas(ctx, card, 875, cardsY, cardW, cardH, 2.2);
      } else {
        // 📱 9:16 IG Story 上下錯位疊放
        const cardW = 560;
        const cardH = 760;
        drawFrontChekiOnCanvas(ctx, img, 85, hdrY + hdrH + 45, cardW, cardH, -3.2);
        drawSimulatedBackCardOnCanvas(ctx, card, 435, hdrY + hdrH + 740, cardW, cardH, 2.8);
      }

      // 4. 底部個人署名銘牌
      const nick = (typeof userOshiProfile !== 'undefined' && userOshiProfile.nickname)
        ? userOshiProfile.nickname
        : '✨ ChekiPocket ✨';
      ctx.fillStyle = th.dark ? 'rgba(255,255,255,0.75)' : 'rgba(39,34,40,0.70)';
      ctx.font = '900 24px "Zen Maru Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${nick}  ·  📸 ChekiPocket`, canvasW / 2, canvasH - 34);
      ctx.textAlign = 'left';

      showcaseCurrentDataUrl = canvas.toDataURL('image/jpeg', 0.96);
      previewImg.src = showcaseCurrentDataUrl;
      if (loadingHint) loadingHint.classList.add('hidden');
    }

    window.downloadShowcaseCard = function() {
      if (!showcaseCurrentDataUrl) return;
      const card = cards.find(c => c.id === inspectingCardId);
      const fname = `${card?.member || 'Cheki'}_${card?.date || ''}_showcase.jpg`;
      if (window.ChekiNative?.isNative?.()) {
        window.ChekiNative.exportOrShareFile({ dataUrl: showcaseCurrentDataUrl, filename: fname, title: fname });
        return;
      }
      const a = document.createElement('a');
      a.href = showcaseCurrentDataUrl;
      a.download = fname;
      a.click();
    };

    window.shareShowcaseCard = async function() {
      if (!showcaseCurrentDataUrl) return;
      if (window.ChekiNative?.isNative?.()) {
        const card = cards.find(c => c.id === inspectingCardId);
        const fname = `${card?.member || 'Cheki'}_${card?.date || ''}_showcase.jpg`;
        await window.ChekiNative.exportOrShareFile({ dataUrl: showcaseCurrentDataUrl, filename: fname, title: 'ChekiPocket Showcase' });
        return;
      }
      const parsed = typeof window.dataUrlToFileSync === 'function'
        ? window.dataUrlToFileSync(showcaseCurrentDataUrl, `Cheki_Showcase_${Date.now()}`)
        : null;
      if (parsed && typeof navigator.share === 'function' && (typeof navigator.canShare !== 'function' || window.safeCanSharePayload?.({ files: [parsed.file] }))) {
        try {
          await navigator.share({
            title: 'Cheki 正背面珍藏分享卡',
            files: [parsed.file]
          });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      window.downloadShowcaseCard();
    };

    function initTalkTheatreAndShowcasePlugin() {
      injectTalkQuickButtonsInEditModal();

      // 1. 升級大圖檢視底部按鈕列：並列「📥 匯出原圖」與「🖼️ 正背面分享卡」
      const exportBtn = document.querySelector('#inspectModal button[onclick="exportInspectImage()"]');
      if (exportBtn && !document.getElementById('openShowcaseModalBtn')) {
        const row = document.createElement('div');
        row.className = 'grid grid-cols-2 gap-2 w-full shrink-0 z-30';
        exportBtn.parentNode.insertBefore(row, exportBtn);

        exportBtn.className = 'w-full py-2.5 rounded-2xl bg-white text-zinc-900 font-black text-xs neo-box flex items-center justify-center gap-1 active:scale-95 transition';
        exportBtn.innerHTML = '📥 匯出原畫質原圖';
        row.appendChild(exportBtn);

        const scBtn = document.createElement('button');
        scBtn.type = 'button';
        scBtn.id = 'openShowcaseModalBtn';
        scBtn.onclick = window.openShowcaseCardModal;
        scBtn.className = 'w-full py-2.5 rounded-2xl bg-cheki-accent text-white font-black text-xs neo-box flex items-center justify-center gap-1 active:scale-95 transition';
        scBtn.innerHTML = '🖼️ 正背面分享卡';
        row.appendChild(scBtn);
      }

      // 2. 攔截 openInspectModal 自動將背面筆記渲染為「💬 對話氣泡劇場」
      const origOpenInspect = window.openInspectModal;
      if (typeof origOpenInspect === 'function' && !origOpenInspect._wrappedTalkTheatre) {
        window.openInspectModal = function(id) {
          origOpenInspect.apply(this, arguments);
          const card = cards.find(c => c.id === id);
          if (card) renderInspectBackTalkTheatre(card);
        };
        window.openInspectModal._wrappedTalkTheatre = true;
      }

      // 3. 攔截 openAddModal / openEditFromInspect 確保插入對話按鈕就緒
      ['openAddModal', 'openEditFromInspect'].forEach(fnName => {
        const origFn = window[fnName];
        if (typeof origFn === 'function' && !origFn._wrappedTalkQuickBar) {
          window[fnName] = function() {
            const res = origFn.apply(this, arguments);
            injectTalkQuickButtonsInEditModal();
            return res;
          };
          window[fnName]._wrappedTalkQuickBar = true;
        }
      });
    }

    window.ChekiBootstrap.register('talkTheatreAndShowcase', 580, initTalkTheatreAndShowcasePlugin);
