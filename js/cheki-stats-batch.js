// =========================================================================
    // 📊 終極統計升級模組：
    // (1. 一屏多欄圖鑑+領獎台+圓環圖 | 2. 偶像個人成績單彈窗 | 3. 年月動態篩選+全月份展開 | 4. 📸 應援總結報告長圖)
    // =========================================================================
    let statsTimeFilter = 'ALL'; // 'ALL' | 'YEAR:2026' | 'MONTH:2026-11'
    let statsIdolViewMode = localStorage.getItem('cheki_stats_view') || 'grid'; // 'grid' (一屏多欄圖鑑) | 'list' (詳細長條)
    let statsIdolSortMode = 'count'; // 'count' | 'fav' | 'latest'
    let statsShowAllMonths = false;
    let statsWrappedDataUrl = '';

    const CHART_PALETTE = ['#2563EB', '#FF5C8A', '#F59E0B', '#10B981', '#8B5CF6', '#06B6D4', '#EC4899', '#64748B'];

    function getThumbOrFull(card) {
      if (!card) return '';
      if (typeof window.getCardDisplaySrc === 'function') return window.getCardDisplaySrc(card);
      return (typeof chekiThumbMap !== 'undefined' && chekiThumbMap[card.id]) ? chekiThumbMap[card.id] : (card.image || '');
    }

    // 1. 依目前選中的「年份 / 月份」篩選統計相片池
    function getStatsTimeFilteredCards() {
      if (!statsTimeFilter || statsTimeFilter === 'ALL') return cards;
      if (statsTimeFilter.startsWith('YEAR:')) {
        const yr = statsTimeFilter.slice(5);
        return cards.filter(c => (c.date || '').startsWith(yr + '-'));
      }
      if (statsTimeFilter.startsWith('MONTH:')) {
        const ym = statsTimeFilter.slice(6);
        return cards.filter(c => (c.date || '').startsWith(ym));
      }
      return cards;
    }

    function getStatsTimeFilterLabel() {
      if (!statsTimeFilter || statsTimeFilter === 'ALL') return '全部時間';
      if (statsTimeFilter.startsWith('YEAR:')) return `${statsTimeFilter.slice(5)} 年`;
      if (statsTimeFilter.startsWith('MONTH:')) return `${statsTimeFilter.slice(6)} 月`;
      return '全部時間';
    }

    window.setStatsTimeFilter = function(filterVal) {
      statsTimeFilter = filterVal || 'ALL';
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(8);
      renderStats();
    };

    function runWithStatsTimeScope(fn) {
      const fullBackupCards = cards;
      try {
        cards = getStatsTimeFilteredCards();
        if (typeof runWithThumbnailProxy === 'function') {
          return runWithThumbnailProxy(() => fn());
        }
        return fn();
      } finally {
        cards = fullBackupCards;
      }
    }

    window.setStatsIdolViewMode = function(mode) {
      statsIdolViewMode = mode;
      try { localStorage.setItem('cheki_stats_view', mode); } catch (_) {}
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(8);
      runWithStatsTimeScope(() => renderUpgradedIdolLeaderboard());
    };

    window.cycleStatsIdolSortMode = function() {
      const order = ['count', 'fav', 'latest'];
      statsIdolSortMode = order[(order.indexOf(statsIdolSortMode) + 1) % order.length];
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(8);
      runWithStatsTimeScope(() => renderUpgradedIdolLeaderboard());
    };

    window.toggleStatsShowAllMonths = function() {
      statsShowAllMonths = !statsShowAllMonths;
      runWithStatsTimeScope(() => renderUpgradedMonthlyList());
    };

    // 2. 注入統計頁頂部「🗓️ 時間範圍篩選列 ＋ 📸 總結報告圖按鈕」
    function renderStatsTopFilterBar() {
      const statsSec = document.getElementById('tab-stats');
      if (!statsSec) return;

      let bar = document.getElementById('statsTopTimeFilterBar');
      if (!bar) {
        bar = document.createElement('div');
        bar.id = 'statsTopTimeFilterBar';
        bar.className = 'neo-box bg-white rounded-2xl p-2.5 space-y-2';
        statsSec.prepend(bar);
      }

      const years = [...new Set(cards.map(c => (c.date || '').slice(0, 4)).filter(y => /^\d{4}$/.test(y)))].sort((a, b) => b.localeCompare(a));
      const months = [...new Set(cards.map(c => (c.date || '').slice(0, 7)).filter(m => /^\d{4}-\d{2}$/.test(m)))].sort((a, b) => b.localeCompare(a));
      const curMonthVal = statsTimeFilter.startsWith('MONTH:') ? statsTimeFilter : '';

      const tr = (k, fb) => (typeof window.t === 'function' ? window.t(k) : fb);
      bar.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-1 min-w-0">
            <span class="text-xs font-black text-zinc-800 truncate">📊 ${escHtml(tr('stats.rangeLabel', '統計範圍：'))}<span class="text-cheki-accent">${escHtml(getStatsTimeFilterLabel())}</span></span>
          </div>
          <button type="button" onclick="openStatsWrappedModal()" class="px-2.5 py-1 rounded-xl bg-gradient-to-r from-blue-500 to-pink-500 text-white neo-btn text-[11px] font-black shrink-0 flex items-center gap-1 active:scale-95">
            ${escHtml(tr('stats.wrappedBtn', '📸 總結報告圖'))}
          </button>
        </div>

        <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
          <button type="button" onclick="setStatsTimeFilter('ALL')" class="px-2.5 py-1 rounded-full text-[11px] font-black border-2 border-cheki-dark shrink-0 transition ${statsTimeFilter === 'ALL' ? 'bg-cheki-accent text-white shadow-sm' : 'bg-zinc-100 text-zinc-700'}">
            🗓️ 全部 (${cards.length})
          </button>
          ${years.map(yr => {
            const cnt = cards.filter(c => (c.date || '').startsWith(yr + '-')).length;
            const active = statsTimeFilter === `YEAR:${yr}`;
            return `
              <button type="button" onclick="setStatsTimeFilter('YEAR:${escJsAttr(yr)}')" class="px-2.5 py-1 rounded-full text-[11px] font-black border-2 border-cheki-dark shrink-0 transition ${active ? 'bg-blue-500 text-white shadow-sm' : 'bg-white text-zinc-700'}">
                ${escHtml(yr)}年 (${cnt})
              </button>
            `;
          }).join('')}
          <select onchange="setStatsTimeFilter(this.value)" class="px-2 py-1 rounded-full text-[11px] font-black border-2 border-cheki-dark bg-amber-100 text-zinc-900 shrink-0 focus:outline-none">
            <option value="ALL" ${!curMonthVal ? 'selected' : ''}>📅 指定月份...</option>
            ${months.map(m => {
              const cnt = cards.filter(c => (c.date || '').startsWith(m)).length;
              return `<option value="MONTH:${escHtml(m)}" ${curMonthVal === `MONTH:${m}` ? 'selected' : ''}>📅 ${escHtml(m)} (${cnt}張)</option>`;
            }).join('')}
          </select>
        </div>
      `;
    }

    // 3. 升級版偶像排行榜：🍩 SVG 圓環圖 ＋ 🏆 Top 3 領獎台 ＋ 🎛️ 3 欄緊湊圖鑑格（一屏睇晒全部成員！）
    function renderUpgradedIdolLeaderboard() {
      const board = document.getElementById('idolStatsLeaderboard');
      if (!board) return;
      const box = board.closest('.neo-box');

      // 升級排行榜標題列：加入「一屏圖鑑 / 詳細清單」與排序切換按鈕
      const hdrRow = box?.firstElementChild;
      if (hdrRow) {
        const sortLabels = { count: '🔢 按張數', fav: '⭐ 按最愛', latest: '📅 按最新' };
        hdrRow.className = 'flex items-center justify-between border-b-2 border-zinc-100 pb-2 gap-1 flex-wrap';
        hdrRow.innerHTML = `
          <div>
            <h3 class="font-black text-sm sm:text-base">👑 偶像應援排行榜</h3>
            <p class="text-[10px] font-bold text-zinc-400">點擊任何偶像可打開「個人專屬應援成績單」✨</p>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button type="button" onclick="cycleStatsIdolSortMode()" class="px-2 py-1 rounded-xl bg-zinc-100 border border-cheki-dark text-[10px] font-black text-zinc-800 active:scale-95">
              ${sortLabels[statsIdolSortMode] || '🔢 按張數'}
            </button>
            <div class="flex items-center bg-zinc-200/80 p-0.5 rounded-xl border-2 border-cheki-dark">
              <button type="button" onclick="setStatsIdolViewMode('grid')" class="px-2 py-0.5 rounded-lg text-[10px] font-black transition ${statsIdolViewMode === 'grid' ? 'bg-cheki-accent text-white shadow-sm' : 'text-zinc-600'}">
                🎛️ 圖鑑
              </button>
              <button type="button" onclick="setStatsIdolViewMode('list')" class="px-2 py-0.5 rounded-lg text-[10px] font-black transition ${statsIdolViewMode === 'list' ? 'bg-cheki-accent text-white shadow-sm' : 'text-zinc-600'}">
                📜 清單
              </button>
            </div>
          </div>
        `;
      }

      // 同時令頂部「主推 No.1 大卡」點擊時打開個人成績單
      const topOshiCard = document.getElementById('topOshiHighlightCard');
      const rawCounts = getIdolCounts();
      if (topOshiCard && rawCounts.length > 0) {
        const topMemberSafe = escJsStr(rawCounts[0].member);
        const innerDiv = topOshiCard.firstElementChild;
        if (innerDiv) {
          innerDiv.setAttribute('onclick', `openIdolReportCardModal('${topMemberSafe}')`);
        }
      }

      if (rawCounts.length === 0) {
        board.innerHTML = `<p class="text-center py-6 text-zinc-400 font-bold text-xs">此時段尚無拍立得紀錄 ✨</p>`;
        return;
      }

      // 依排序模式排列偶像
      const sortedIdols = [...rawCounts].sort((a, b) => {
        if (statsIdolSortMode === 'fav') return (b.favCount - a.favCount) || (b.count - a.count);
        if (statsIdolSortMode === 'latest') return (b.latestDate || '').localeCompare(a.latestDate || '') || (b.count - a.count);
        return b.count - a.count;
      });

      const totalCardsInScope = rawCounts.reduce((s, i) => s + i.count, 0) || 1;

      // A. 建立頂部迷你「🍩 應援佔比圓環圖 (SVG Donut Chart)」
      const topSlice = rawCounts.slice(0, 6);
      const othersCount = rawCounts.slice(6).reduce((s, i) => s + i.count, 0);
      const chartItems = [...topSlice.map((it, idx) => ({ label: it.member, count: it.count, color: CHART_PALETTE[idx % CHART_PALETTE.length] }))];
      if (othersCount > 0) {
        chartItems.push({ label: `其他 (${rawCounts.length - 6}人)`, count: othersCount, color: '#CBD5E1' });
      }

      let cumulativePct = 0;
      const radius = 15.9155; // 周長剛好 = 100
      const svgCircles = chartItems.map(seg => {
        const pct = Math.max(0.5, (seg.count / totalCardsInScope) * 100);
        const dashArray = `${pct} ${100 - pct}`;
        const dashOffset = 25 - cumulativePct;
        cumulativePct += pct;
        return `<circle cx="21" cy="21" r="${radius}" fill="transparent" stroke="${seg.color}" stroke-width="6.5" stroke-dasharray="${dashArray}" stroke-dashoffset="${dashOffset}"></circle>`;
      }).join('');

      const donutHtml = `
        <div class="p-2.5 rounded-2xl bg-zinc-50 border-2 border-zinc-200/80 flex items-center gap-3">
          <div class="relative w-20 h-20 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 42 42" class="w-full h-full -rotate-90 overflow-visible">${svgCircles}</svg>
            <div class="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
              <span class="text-[9px] font-bold text-zinc-400 leading-none">總數</span>
              <span class="text-xs font-black text-zinc-800">${totalCardsInScope}</span>
            </div>
          </div>
          <div class="flex-1 grid grid-cols-2 gap-x-2 gap-y-1 min-w-0">
            ${chartItems.map(seg => {
              const pct = Math.round((seg.count / totalCardsInScope) * 100);
              return `
                <div class="flex items-center gap-1 min-w-0 text-[10px] font-black">
                  <span class="w-2.5 h-2.5 rounded-full shrink-0 border border-black/20" style="background:${escHtml(seg.color)}"></span>
                  <span class="truncate text-zinc-700">${escHtml(seg.label)}</span>
                  <span class="text-zinc-400 shrink-0 ml-auto">${pct}%</span>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;

      // B. 視圖模式 1：「🎛️ 一屏多欄圖鑑模式」（Top 3 領獎台 + 3欄緊湊小卡，一屏睇晒全部偶像！）
      if (statsIdolViewMode === 'grid') {
        const top3 = sortedIdols.slice(0, 3);
        const restIdols = sortedIdols.slice(3);

        const podiumHtml = `
          <div class="grid grid-cols-3 gap-2 pt-1">
            ${top3.map((item, idx) => {
              const safeName = escJsAttr(item.member);
              const rankEmoji = idx === 0 ? '🥇 No.1' : idx === 1 ? '🥈 No.2' : '🥉 No.3';
              const bgClass = idx === 0
                ? 'bg-gradient-to-b from-amber-100/90 via-pink-50 to-white border-amber-400'
                : (idx === 1 ? 'bg-gradient-to-b from-sky-100/80 to-white border-sky-300' : 'bg-gradient-to-b from-orange-100/70 to-white border-orange-300');
              return `
                <div onclick="openIdolReportCardModal('${safeName}')" class="neo-btn rounded-2xl p-2 flex flex-col items-center text-center cursor-pointer relative ${bgClass}">
                  <span class="px-2 py-0.5 rounded-full bg-zinc-900 text-white text-[9px] font-black mb-1.5 shadow-sm">${rankEmoji}</span>
                  <div class="w-16 h-20 rounded-xl bg-white border border-zinc-200 flex items-center justify-center overflow-hidden p-0.5 shadow-sm">
                    ${item.cover ? `<img src="${escHtml(item.cover)}" loading="lazy" class="max-h-full max-w-full object-contain rounded pointer-events-none">` : '📸'}
                  </div>
                  <p class="font-black text-xs text-zinc-900 truncate w-full mt-1.5">${escHtml(item.member)}</p>
                  <p class="font-black text-xs text-cheki-accent leading-tight">${item.count} 張 <span class="text-[9px] text-zinc-500">(${item.percent}%)</span></p>
                  <div class="w-full h-1.5 rounded-full bg-zinc-200 overflow-hidden mt-1">
                    <div class="h-full bg-cheki-accent" style="width:${Math.max(8, item.percent)}%"></div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `;

        const bentoGridHtml = restIdols.length > 0 ? `
          <div class="grid grid-cols-3 gap-1.5 pt-1">
            ${restIdols.map((item, idx) => {
              const rankNum = idx + 4;
              const safeName = escJsAttr(item.member);
              return `
                <div onclick="openIdolReportCardModal('${safeName}')" class="rounded-xl border-2 border-zinc-800 bg-white hover:bg-pink-50/50 p-1.5 flex flex-col justify-between cursor-pointer active:scale-95 transition shadow-[2px_2px_0px_#272228]">
                  <div class="flex items-center gap-1.5 min-w-0">
                    <div class="w-9 h-11 rounded-lg bg-zinc-100 border border-zinc-200 flex items-center justify-center overflow-hidden shrink-0">
                      ${item.cover ? `<img src="${escHtml(item.cover)}" loading="lazy" class="max-h-full max-w-full object-contain pointer-events-none">` : '📸'}
                    </div>
                    <div class="min-w-0 flex-1 text-left">
                      <span class="text-[9px] font-black text-zinc-400 block leading-none">#${rankNum}</span>
                      <p class="font-black text-[11px] text-zinc-900 truncate leading-tight mt-0.5">${escHtml(item.member)}</p>
                      <p class="font-black text-[11px] text-cheki-accent leading-tight">${item.count}張 <span class="text-[9px] text-zinc-400">(${item.percent}%)</span></p>
                    </div>
                  </div>
                  <div class="w-full h-1 rounded-full bg-zinc-100 overflow-hidden mt-1.5">
                    <div class="h-full bg-blue-400" style="width:${Math.max(6, item.percent)}%"></div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        ` : '';

        board.innerHTML = donutHtml + podiumHtml + bentoGridHtml;
        return;
      }

      // C. 視圖模式 2：「📜 詳細清單模式」（點擊同樣打開個人成績單）
      board.innerHTML = donutHtml + `
        <div class="space-y-2 pt-1">
          ${sortedIdols.map((item, idx) => {
            const safeName = escJsAttr(item.member);
            const rankBadge = idx === 0 ? '🥇 No.1' : idx === 1 ? '🥈 No.2' : idx === 2 ? '🥉 No.3' : `#${idx + 1}`;
            const barColor = idx === 0 ? 'bg-cheki-accent' : idx === 1 ? 'bg-blue-400' : 'bg-amber-400';
            return `
              <div onclick="openIdolReportCardModal('${safeName}')" class="neo-btn bg-pink-50/60 rounded-2xl p-2 flex items-center gap-2.5 cursor-pointer">
                <div class="w-11 h-13 rounded-xl bg-white border border-pink-200 flex items-center justify-center overflow-hidden shrink-0">
                  ${item.cover ? `<img src="${escHtml(item.cover)}" loading="lazy" class="max-h-full max-w-full object-contain pointer-events-none">` : '📸'}
                </div>
                <div class="flex-1 min-w-0 space-y-1">
                  <div class="flex justify-between items-center gap-1">
                    <div class="flex items-center gap-1.5 truncate">
                      <span class="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-200 border border-cheki-dark shrink-0">${rankBadge}</span>
                      <span class="font-black text-xs sm:text-sm truncate text-zinc-900">${escHtml(item.member)}</span>
                    </div>
                    <span class="font-black text-xs sm:text-sm text-cheki-accent shrink-0">${item.count} 張 (${item.percent}%)</span>
                  </div>
                  <div class="w-full h-2 rounded-full bg-white border border-cheki-dark overflow-hidden">
                    <div class="h-full ${barColor}" style="width: ${item.percent}%"></div>
                  </div>
                  <div class="flex justify-between text-[10px] text-zinc-500 font-bold">
                    <span>⭐ 最愛 ${item.favCount} 張 · 🌱 初見 ${escHtml(item.firstDate || '-')}</span>
                    <span>📅 最新 ${escHtml(item.latestDate || '-')}</span>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    // 4. 解除每月統計 6 個月上限，支援一鍵展開全部歷史月份與點擊篩選
    function renderUpgradedMonthlyList() {
      const monthlyBox = document.getElementById('monthlyStatsList');
      if (!monthlyBox) return;
      const monthlyCounts = getMonthlyCounts();
      if (monthlyCounts.length === 0) {
        monthlyBox.innerHTML = `<p class="text-center py-4 text-zinc-400 font-bold text-xs">尚無月份紀錄</p>`;
        return;
      }

      const maxM = Math.max(...monthlyCounts.map(m => m.count), 1);
      const visibleList = statsShowAllMonths ? monthlyCounts : monthlyCounts.slice(0, 8);

      monthlyBox.innerHTML = visibleList.map(m => {
        const w = Math.max(8, Math.round((m.count / maxM) * 100));
        return `
          <div onclick="filterBinderBySpecificDate('${escJsAttr(m.month)}')" class="space-y-1 cursor-pointer hover:bg-blue-50/50 p-1 rounded-xl transition" title="點擊檢視該月所有 Cheki">
            <div class="flex justify-between text-xs font-black">
              <span>🗓️ ${escHtml(m.month)}</span>
              <span class="text-blue-600">${m.count} 張 ▶</span>
            </div>
            <div class="w-full h-2 rounded-full bg-blue-50 border border-blue-200 overflow-hidden">
              <div class="h-full bg-blue-400 rounded-full" style="width: ${w}%"></div>
            </div>
          </div>
        `;
      }).join('') + (monthlyCounts.length > 8 ? `
        <button type="button" onclick="toggleStatsShowAllMonths()" class="w-full py-1.5 mt-1 rounded-xl bg-zinc-100 hover:bg-zinc-200 border border-cheki-dark text-[11px] font-black text-zinc-700">
          ${statsShowAllMonths ? '🔼 收起較早月份' : `🔽 展開全部 ${monthlyCounts.length} 個月份紀錄`}
        </button>
      ` : '');
    }

    // =========================================================================
    // 👤 偶像個人專屬應援成績單彈窗 (Idol Report Card Modal)
    // =========================================================================
    function ensureIdolReportModalExists() {
      if (document.getElementById('idolReportCardModal')) return;
      const div = document.createElement('div');
      div.innerHTML = `
        <div id="idolReportCardModal" class="hidden fixed inset-0 z-[108] bg-black/80 flex items-center justify-center p-3 overflow-y-auto">
          <div id="idolReportCardContent" class="bg-[#FFF9FB] w-full max-w-md rounded-3xl neo-box p-4 space-y-3 max-h-[92vh] overflow-y-auto text-zinc-900"></div>
        </div>
      `;
      document.body.appendChild(div);
    }

    window.openIdolReportCardModal = function(memberName) {
      ensureIdolReportModalExists();
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(10);

      const allMemberCards = cards.filter(c => (c.member || '未命名').trim() === memberName);
      if (allMemberCards.length === 0) return;

      const allIdolRanks = getIdolCounts();
      const rankIdx = allIdolRanks.findIndex(i => i.member === memberName);
      const rankLabel = rankIdx === 0 ? '👑 主推 No.1' : `🏆 應援排行 #${rankIdx + 1}`;
      const sharePct = Math.round((allMemberCards.length / Math.max(1, cards.length)) * 100);

      // 計算初見日、相識天數、最近見面日
      const datedCards = allMemberCards.filter(c => c.date && /^\d{4}-\d{2}-\d{2}$/.test(c.date)).sort((a, b) => a.date.localeCompare(b.date));
      const firstDate = datedCards[0]?.date || '-';
      const latestDate = datedCards[datedCards.length - 1]?.date || '-';

      let daysKnownText = '珍貴回憶';
      if (firstDate !== '-') {
        const diffDays = Math.max(1, Math.floor((Date.now() - new Date(firstDate + 'T00:00:00').getTime()) / (1000 * 60 * 60 * 24)) + 1);
        daysKnownText = `已相識 ${diffDays} 日`;
      }

      // 計算簽名與 2S 比例
      let signedCnt = 0, twoShotCnt = 0, favCnt = 0;
      const venueMap = {};
      allMemberCards.forEach(c => {
        if (c.fav) favCnt++;
        const tags = Array.isArray(c.chekiTags) ? c.chekiTags : [];
        if (tags.includes('signed')) signedCnt++;
        if (tags.includes('2shot')) twoShotCnt++;
        const loc = (c.locationName || '').trim();
        if (loc) venueMap[loc] = (venueMap[loc] || 0) + 1;
      });

      const signedPct = Math.round((signedCnt / allMemberCards.length) * 100);
      const twoShotPct = Math.round((twoShotCnt / allMemberCards.length) * 100);
      const topVenues = Object.entries(venueMap).sort((a, b) => b[1] - a[1]).slice(0, 3);
      const coverCard = allMemberCards.find(c => c.fav) || allMemberCards[0];
      const safeName = escJsAttr(memberName);

      const contentBox = document.getElementById('idolReportCardContent');
      contentBox.innerHTML = `
        <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
          <div class="flex items-center gap-1.5">
            <span class="text-xl">💌</span>
            <div>
              <h3 class="font-black text-base leading-tight">${escHtml(memberName)} · 專屬應援成績單</h3>
              <p class="text-[10px] text-zinc-500 font-bold">個人收藏深度分析與參戰回憶錄 ✨</p>
            </div>
          </div>
          <button type="button" onclick="document.getElementById('idolReportCardModal').classList.add('hidden')" class="w-8 h-8 rounded-full bg-pink-100 neo-btn font-black text-sm">✕</button>
        </div>

        <!-- 頂部偶像主卡 -->
        <div class="rounded-2xl border-2 border-cheki-dark bg-gradient-to-br from-sky-100 via-pink-50 to-amber-50 p-3 flex items-center gap-3 shadow-sm">
          <div onclick="document.getElementById('idolReportCardModal').classList.add('hidden');openInspectModal(${Number(coverCard.id) || 0});" class="w-20 h-24 rounded-xl bg-white border-2 border-cheki-dark p-1 flex items-center justify-center overflow-hidden shrink-0 cursor-pointer shadow">
            <img src="${escHtml(getThumbOrFull(coverCard))}" class="max-h-full max-w-full object-contain rounded">
          </div>
          <div class="flex-1 min-w-0 space-y-1">
            <span class="px-2.5 py-0.5 rounded-full bg-cheki-accent text-white border border-cheki-dark text-[10px] font-black">${escHtml(rankLabel)}</span>
            <h4 class="font-black text-lg text-zinc-900 truncate">${escHtml(memberName)}</h4>
            <p class="text-xs font-black text-blue-700">累積珍藏：<span class="text-base">${allMemberCards.length}</span> 張 Cheki（佔總數 ${sharePct}%）</p>
            <p class="text-[11px] font-bold text-zinc-600">⭐ 最愛珍藏：${favCnt} 張</p>
          </div>
        </div>

        <!-- 4 大核心數據格 -->
        <div class="grid grid-cols-2 gap-2">
          <div class="rounded-2xl border-2 border-cheki-dark bg-white p-2.5">
            <span class="text-[10px] font-bold text-zinc-400 block">🌱 初見紀念日</span>
            <p class="font-black text-xs text-zinc-900 mt-0.5">${escHtml(firstDate)}</p>
            <span class="inline-block mt-1 px-2 py-0.5 rounded-full bg-pink-100 text-cheki-accent text-[10px] font-black">💙 ${escHtml(daysKnownText)}</span>
          </div>
          <div class="rounded-2xl border-2 border-cheki-dark bg-white p-2.5">
            <span class="text-[10px] font-bold text-zinc-400 block">📅 最近見面日</span>
            <p class="font-black text-xs text-zinc-900 mt-0.5">${escHtml(latestDate)}</p>
            <span class="inline-block mt-1 px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-black">🗓️ 共 ${new Set(datedCards.map(c => c.date)).size} 個參戰日</span>
          </div>
          <div class="rounded-2xl border-2 border-cheki-dark bg-white p-2.5">
            <span class="text-[10px] font-bold text-zinc-400 block">✍️ 簽名拍立得</span>
            <p class="font-black text-xs text-zinc-900 mt-0.5">${signedCnt} 張 (${signedPct}%)</p>
            <div class="w-full h-1.5 rounded-full bg-zinc-100 overflow-hidden mt-1.5">
              <div class="h-full bg-blue-500" style="width:${signedPct}%"></div>
            </div>
          </div>
          <div class="rounded-2xl border-2 border-cheki-dark bg-white p-2.5">
            <span class="text-[10px] font-bold text-zinc-400 block">👫 雙人 2S 合照</span>
            <p class="font-black text-xs text-zinc-900 mt-0.5">${twoShotCnt} 張 (${twoShotPct}%)</p>
            <div class="w-full h-1.5 rounded-full bg-zinc-100 overflow-hidden mt-1.5">
              <div class="h-full bg-cheki-accent" style="width:${twoShotPct}%"></div>
            </div>
          </div>
        </div>

        <!-- 最常去場地 Top 3 -->
        ${topVenues.length > 0 ? `
          <div class="rounded-2xl border-2 border-cheki-dark bg-white p-2.5 space-y-1.5">
            <span class="text-[11px] font-black text-zinc-700 block">📍 最常與 ${escHtml(memberName)} 見面的場地：</span>
            <div class="space-y-1">
              ${topVenues.map(([vName, vCnt], idx) => `
                <div class="flex items-center justify-between text-xs font-black px-2 py-1 rounded-xl bg-blue-50/70">
                  <span class="truncate">${idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'} ${escHtml(vName)}</span>
                  <span class="text-blue-600 shrink-0">${vCnt} 張</span>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <!-- 近期代表作預覽列 -->
        <div class="space-y-1">
          <span class="text-[11px] font-black text-zinc-700 px-1">🎴 拍立得快速預覽（點選可放大）：</span>
          <div class="flex gap-2 overflow-x-auto no-scrollbar py-1">
            ${allMemberCards.slice(0, 10).map(c => `
              <div onclick="document.getElementById('idolReportCardModal').classList.add('hidden');openInspectModal(${Number(c.id) || 0});" class="shrink-0 w-16 flex flex-col items-center cursor-pointer">
                <div class="w-16 h-20 rounded-xl bg-white border-2 border-cheki-dark p-0.5 flex items-center justify-center overflow-hidden shadow-sm">
                  <img src="${escHtml(getThumbOrFull(c))}" loading="lazy" class="max-h-full max-w-full object-contain rounded">
                </div>
                <span class="text-[9px] font-bold text-zinc-500 mt-0.5">${escHtml((c.date || '').slice(5))}</span>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- 底部操作按鈕 -->
        <div class="grid grid-cols-2 gap-2 pt-1">
          <button type="button" onclick="document.getElementById('idolReportCardModal').classList.add('hidden');filterByMemberInBinder('${safeName}');" class="py-2.5 px-3 rounded-2xl bg-blue-500 text-white neo-btn font-black text-xs flex items-center justify-center gap-1">
            🎴 去卡冊睇晒 (${allMemberCards.length}張)
          </button>
          <button type="button" onclick="document.getElementById('idolReportCardModal').classList.add('hidden');openChekiPosterModal(cards.filter(c=>(c.member||'').trim()==='${safeName}'), '👑 ${safeName} · 應援珍藏合集');" class="py-2.5 px-3 rounded-2xl bg-cheki-accent text-white neo-btn font-black text-xs flex items-center justify-center gap-1">
            🖼️ 生成專屬海報
          </button>
        </div>
      `;

      document.getElementById('idolReportCardModal').classList.remove('hidden');
    };

    // =========================================================================
    // 📸 一鍵生成「應援數據總結報告圖 (Oshikatsu Wrapped Infographic)」
    // =========================================================================
    function ensureStatsWrappedModalExists() {
      if (document.getElementById('statsWrappedModal')) return;
      const div = document.createElement('div');
      div.innerHTML = `
        <div id="statsWrappedModal" class="hidden fixed inset-0 z-[112] bg-black/85 flex items-center justify-center p-2.5 overflow-y-auto">
          <div class="bg-cheki-surface w-full max-w-md rounded-3xl neo-box p-3.5 space-y-3 max-h-[92vh] overflow-y-auto text-zinc-900">
            <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
              <div class="flex items-center gap-1.5">
                <span class="text-xl">📊</span>
                <div>
                  <h3 class="font-black text-base leading-tight">應援數據總結報告圖</h3>
                  <p class="text-[10px] text-zinc-500 font-bold">一圖打包排行榜、參戰日數與比例，直發 IG / X ✨</p>
                </div>
              </div>
              <button type="button" onclick="document.getElementById('statsWrappedModal').classList.add('hidden')" class="w-8 h-8 rounded-full bg-white neo-btn font-black text-sm">✕</button>
            </div>

            <div class="bg-zinc-900 rounded-2xl p-2.5 border-2 border-cheki-dark overflow-hidden">
              <div id="wrappedLoadingHint" class="text-xs font-black text-amber-300 py-8 text-center animate-pulse">⏳ 正在繪製高清應援總結報告圖...</div>
              <div class="w-full h-[46vh] max-h-[380px] overflow-y-auto flex items-center justify-center bg-zinc-950/80 rounded-xl p-1.5">
                <img id="wrappedPreviewImg" src="" class="max-h-full max-w-full w-auto h-auto object-contain rounded-lg shadow-2xl mx-auto">
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2">
              <button type="button" onclick="downloadStatsWrappedImg()" class="py-3 px-3 rounded-2xl bg-cheki-accent text-white neo-btn font-black text-xs flex items-center justify-center gap-1">
                ⬇️ 下載高清報告圖
              </button>
              <button type="button" onclick="shareStatsWrappedImg()" class="py-3 px-3 rounded-2xl bg-sky-300 text-zinc-900 neo-btn font-black text-xs flex items-center justify-center gap-1">
                📤 分享至 IG / X
              </button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(div);
    }

    window.openStatsWrappedModal = async function() {
      ensureStatsWrappedModalExists();
      document.getElementById('statsWrappedModal').classList.remove('hidden');
      const hint = document.getElementById('wrappedLoadingHint');
      const preview = document.getElementById('wrappedPreviewImg');
      if (hint) hint.classList.remove('hidden');
      if (preview) preview.src = '';

      const scopedCards = getStatsTimeFilteredCards();
      const canvasW = 1080, canvasH = 1920;
      const canvas = document.createElement('canvas');
      canvas.width = canvasW;
      canvas.height = canvasH;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // 1. 背景漸層
      const grad = ctx.createLinearGradient(0, 0, canvasW, canvasH);
      grad.addColorStop(0, '#E0F2FE');
      grad.addColorStop(0.5, '#FFF1F2');
      grad.addColorStop(1, '#FEF3C7');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvasW, canvasH);

      // 2. 頂部標題卡
      const pad = 52;
      ctx.fillStyle = '#272228';
      drawRoundedRectPath(ctx, pad + 8, pad + 8, canvasW - pad * 2, 165, 32);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      drawRoundedRectPath(ctx, pad, pad, canvasW - pad * 2, 165, 32);
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#272228';
      ctx.stroke();

      ctx.fillStyle = '#272228';
      ctx.font = '900 46px "Zen Maru Gothic", sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText('📊 ChekiPocket 應援數據總結', pad + 36, pad + 32);

      ctx.fillStyle = '#2563EB';
      ctx.font = '900 28px "Zen Maru Gothic", sans-serif';
      ctx.fillText(`🗓️ 統計範圍：${getStatsTimeFilterLabel()}  ·  📅 生成日：${getLocalDateISO()}`, pad + 38, pad + 102);

      // 計算各項統計
      const idolMap = {};
      const locMap = {};
      const dateSet = new Set();
      let favCnt = 0, signedCnt = 0, twoShotCnt = 0;

      scopedCards.forEach(c => {
        const m = (c.member || '未命名').trim();
        if (!idolMap[m]) idolMap[m] = { member: m, count: 0, cover: (typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(c) : (c.image || '')), coverCard: c };
        idolMap[m].count++;
        if (c.fav) {
          favCnt++;
          idolMap[m].cover = (typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(c) : (c.image || idolMap[m].cover));
          idolMap[m].coverCard = c;
        }
        if (c.date) dateSet.add(c.date);
        if (c.locationName) locMap[c.locationName.trim()] = (locMap[c.locationName.trim()] || 0) + 1;
        const tags = Array.isArray(c.chekiTags) ? c.chekiTags : [];
        if (tags.includes('signed')) signedCnt++;
        if (tags.includes('2shot')) twoShotCnt++;
      });

      const idolList = Object.values(idolMap).sort((a, b) => b.count - a.count);
      const topLocs = Object.entries(locMap).sort((a, b) => b[1] - a[1]).slice(0, 3);
      const total = scopedCards.length;

      // 3. 繪製 4 大核心數據方塊
      const kpis = [
        { label: '總拍立得數', val: `${total} 張`, bg: '#FCE7F3', col: '#FF5C8A' },
        { label: '應援偶像數', val: `${idolList.length} 人`, bg: '#DBEAFE', col: '#2563EB' },
        { label: '累積參戰日', val: `${dateSet.size} 日`, bg: '#FEF3C7', col: '#D97706' },
        { label: '最愛珍藏數', val: `${favCnt} 張`, bg: '#D1FAE5', col: '#059669' }
      ];
      const kpiW = Math.floor((canvasW - pad * 2 - 24 * 3) / 4);
      const kpiY = pad + 195;

      kpis.forEach((k, idx) => {
        const kx = pad + idx * (kpiW + 24);
        ctx.fillStyle = '#272228';
        drawRoundedRectPath(ctx, kx + 5, kpiY + 5, kpiW, 135, 24);
        ctx.fill();
        ctx.fillStyle = k.bg;
        drawRoundedRectPath(ctx, kx, kpiY, kpiW, 135, 24);
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#272228';
        ctx.stroke();

        ctx.fillStyle = '#52525B';
        ctx.font = '900 22px "Zen Maru Gothic", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(k.label, kx + kpiW / 2, kpiY + 26);

        ctx.fillStyle = k.col;
        ctx.font = '900 40px "Zen Maru Gothic", sans-serif';
        ctx.fillText(k.val, kx + kpiW / 2, kpiY + 72);
      });
      ctx.textAlign = 'left';

      // 4. 繪製 Top 6 偶像排行榜（含拍立得縮圖）
      const boardY = kpiY + 168;
      const boardH = 980;
      ctx.fillStyle = '#272228';
      drawRoundedRectPath(ctx, pad + 8, boardY + 8, canvasW - pad * 2, boardH, 32);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      drawRoundedRectPath(ctx, pad, boardY, canvasW - pad * 2, boardH, 32);
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#272228';
      ctx.stroke();

      ctx.fillStyle = '#272228';
      ctx.font = '900 34px "Zen Maru Gothic", sans-serif';
      ctx.fillText('👑 偶像應援張數排行榜 Top 6', pad + 34, boardY + 28);

      const top6 = idolList.slice(0, 6);
      const loadedCovers = await Promise.all(top6.map(async it => {
        const src = it.coverCard
          ? (it.coverCard.image || (typeof window.getCardFullImage === 'function' ? await window.getCardFullImage(it.coverCard, { bypassLru: true }) : '') || (typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(it.coverCard) : '') || it.cover)
          : it.cover;
        return loadImgPromise(src);
      }));

      top6.forEach((it, idx) => {
        const ry = boardY + 95 + idx * 142;
        const rx = pad + 32;
        const rw = canvasW - pad * 2 - 64;
        const pct = Math.round((it.count / Math.max(1, total)) * 100);

        ctx.fillStyle = idx === 0 ? '#FFF1F2' : '#F8FAFC';
        drawRoundedRectPath(ctx, rx, ry, rw, 124, 22);
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#272228';
        ctx.stroke();

        // 繪製縮圖
        const cov = loadedCovers[idx];
        if (cov) {
          ctx.save();
          drawRoundedRectPath(ctx, rx + 14, ry + 12, 76, 100, 12);
          ctx.clip();
          ctx.drawImage(cov, rx + 14, ry + 12, 76, 100);
          ctx.restore();
        }

        const rankTxt = idx === 0 ? '🥇 No.1' : idx === 1 ? '🥈 No.2' : idx === 2 ? '🥉 No.3' : `#${idx + 1}`;
        ctx.fillStyle = '#272228';
        ctx.font = '900 30px "Zen Maru Gothic", sans-serif';
        ctx.fillText(`${rankTxt}  ${it.member}`, rx + 110, ry + 22);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#FF5C8A';
        ctx.fillText(`${it.count} 張 (${pct}%)`, rx + rw - 24, ry + 22);
        ctx.textAlign = 'left';

        // 進度條
        const barX = rx + 110, barY = ry + 76, barW = rw - 136, barH = 24;
        ctx.fillStyle = '#E2E8F0';
        drawRoundedRectPath(ctx, barX, barY, barW, barH, 12);
        ctx.fill();

        ctx.fillStyle = CHART_PALETTE[idx % CHART_PALETTE.length];
        drawRoundedRectPath(ctx, barX, barY, Math.max(24, Math.round(barW * (pct / 100))), barH, 12);
        ctx.fill();
      });

      // 5. 底部類型與常去場地卡
      const botY = boardY + boardH + 32;
      const botH = 340;
      ctx.fillStyle = '#272228';
      drawRoundedRectPath(ctx, pad + 8, botY + 8, canvasW - pad * 2, botH, 32);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      drawRoundedRectPath(ctx, pad, botY, canvasW - pad * 2, botH, 32);
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#272228';
      ctx.stroke();

      const signedPct = Math.round((signedCnt / Math.max(1, total)) * 100);
      const twoShotPct = Math.round((twoShotCnt / Math.max(1, total)) * 100);

      ctx.fillStyle = '#272228';
      ctx.font = '900 30px "Zen Maru Gothic", sans-serif';
      ctx.fillText(`✍️ 有簽名比例：${signedCnt} 張 (${signedPct}%)    ｜    👫 雙人 2S 合照：${twoShotCnt} 張 (${twoShotPct}%)`, pad + 34, botY + 32);

      ctx.fillStyle = '#2563EB';
      ctx.font = '900 28px "Zen Maru Gothic", sans-serif';
      ctx.fillText('📍 最常參戰場地 Top 3：', pad + 34, botY + 96);

      topLocs.forEach(([lName, lCnt], idx) => {
        ctx.fillStyle = '#272228';
        ctx.font = '700 26px "Zen Maru Gothic", sans-serif';
        ctx.fillText(`${idx + 1}. ${lName} （${lCnt} 張 Cheki）`, pad + 44, botY + 148 + idx * 52);
      });

      const nick = (typeof userOshiProfile !== 'undefined' && userOshiProfile.nickname)
        ? userOshiProfile.nickname
        : '✨ ChekiPocket ✨';
      ctx.fillStyle = '#52525B';
      ctx.font = '900 26px "Zen Maru Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${nick}  ·  📸 ChekiPocket Oshikatsu Report`, canvasW / 2, canvasH - 52);
      ctx.textAlign = 'left';

      statsWrappedDataUrl = canvas.toDataURL('image/jpeg', 0.95);
      if (preview) preview.src = statsWrappedDataUrl;
      if (hint) hint.classList.add('hidden');
    };

    window.downloadStatsWrappedImg = function() {
      if (!statsWrappedDataUrl) return;
      const fname = `ChekiPocket_Stats_${getStatsTimeFilterLabel()}_${getLocalDateISO()}.jpg`;
      if (window.ChekiNative?.isNative?.()) {
        window.ChekiNative.exportOrShareFile({ dataUrl: statsWrappedDataUrl, filename: fname, title: fname });
        return;
      }
      const a = document.createElement('a');
      a.href = statsWrappedDataUrl;
      a.download = fname;
      a.click();
    };

    window.shareStatsWrappedImg = async function() {
      if (!statsWrappedDataUrl) return;
      if (window.ChekiNative?.isNative?.()) {
        const fname = `ChekiPocket_Stats_${getStatsTimeFilterLabel()}_${getLocalDateISO()}.jpg`;
        await window.ChekiNative.exportOrShareFile({ dataUrl: statsWrappedDataUrl, filename: fname, title: 'ChekiPocket Summary Report' });
        return;
      }
      const parsed = typeof window.dataUrlToFileSync === 'function'
        ? window.dataUrlToFileSync(statsWrappedDataUrl, `ChekiPocket_Report_${Date.now()}`)
        : null;
      if (parsed && typeof navigator.share === 'function' && (typeof navigator.canShare !== 'function' || window.safeCanSharePayload?.({ files: [parsed.file] }))) {
        try {
          await navigator.share({ title: 'ChekiPocket 應援數據總結報告', files: [parsed.file] });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      window.downloadStatsWrappedImg();
    };

    // 5. 掛載並自動接管 renderStats（支援時間篩選 + 縮圖代理加速）
    function initUltimateStatsUpgradePlugin() {
      const origRenderStats = window.renderStats;
      if (typeof origRenderStats === 'function' && !origRenderStats._wrappedUltimateStats) {
        window.renderStats = function() {
          renderStatsTopFilterBar();
          const fullBackupCards = cards;
          try {
            // 暫時將 cards 切換為目前所選「年份/月份」的子集，讓全頁所有圖表與子分頁自動同步！
            cards = getStatsTimeFilteredCards();
            if (typeof runWithThumbnailProxy === 'function') {
              runWithThumbnailProxy(() => {
                origRenderStats.apply(this, arguments);
                renderUpgradedIdolLeaderboard();
                renderUpgradedMonthlyList();
              }, this, arguments);
            } else {
              origRenderStats.apply(this, arguments);
              renderUpgradedIdolLeaderboard();
              renderUpgradedMonthlyList();
            }
          } finally {
            cards = fullBackupCards;
          }
        };
        window.renderStats._wrappedUltimateStats = true;
      }

      if (currentTab === 'stats') {
        window.renderStats();
      }
    }

    window.ChekiBootstrap.register('ultimateStatsUpgrade', 620, initUltimateStatsUpgradePlugin);
// =========================================================================
    // 🔧 底層隱患修復 ＋ ⚡ 卡冊分批渲染加速與批次 IndexedDB 寫入引擎
    // =========================================================================
    const BINDER_BATCH_SIZE = 24;
    let binderRenderLimit = BINDER_BATCH_SIZE;
    let binderCurrentFullList = [];
    let binderIntersectionObserver = null;

    // 1. 高速批次寫入 IndexedDB（支援 v2 分離儲存：有大圖寫 ['cards','cardImages']，純欄位更新只寫 'cards'！）
    window.saveCardsBatchToDB = function(cardList, opts = {}) {
      if (!Array.isArray(cardList) || cardList.length === 0) return Promise.resolve(true);
      if (typeof window.saveCardsBatchSplitCore === 'function') {
        return window.saveCardsBatchSplitCore(cardList, opts);
      }
      return window.runMainDbTx('cards', 'readwrite', (tx) => {
        const store = tx.objectStore('cards');
        cardList.forEach(c => {
          if (c && c.id) store.put(c);
        });
      }, { actionLabel: '批次儲存拍立得', strict: Boolean(opts && opts.strict) });
    };

    // 2. 建立單張仿真卡冊袋 DOM 節點（統一使用 Blob URL 輕量縮圖與 data-thumb-card-id 原地刷新）
    function createBinderCardSlotNode(card) {
      const thumbSrc = typeof window.getCardDisplaySrc === 'function'
        ? window.getCardDisplaySrc(card)
        : ((typeof chekiThumbMap !== 'undefined' &&
            typeof chekiThumbSigMap !== 'undefined' &&
            typeof getCardImageSignature === 'function' &&
            chekiThumbMap[card.id] &&
            chekiThumbSigMap[card.id] === getCardImageSignature(card.image))
            ? chekiThumbMap[card.id]
            : (card.image || ''));

      const item = document.createElement('div');
      item.className = 'cheki-pocket-slot cursor-pointer group flex flex-col items-center';
      item.dataset.cardId = card.id;
      item.onclick = () => openInspectModal(card.id);
      item.innerHTML = `
        <div class="cheki-pocket-inner w-full aspect-[3/4] flex items-center justify-center p-1 relative">
          <img src="${escHtml(thumbSrc)}" data-thumb-card-id="${escHtml(card.id)}" loading="lazy" decoding="async" draggable="false" class="max-h-full max-w-full object-contain rounded-lg shadow-md group-active:scale-95 transition pointer-events-none">
          ${card.fav ? '<span class="absolute top-2 right-2 text-base drop-shadow">⭐</span>' : ''}
        </div>
        <div class="pocket-label-upgraded w-full pt-1.5 mt-1 border-t border-zinc-100 flex flex-col items-center text-center">
          <p class="font-black text-xs text-zinc-900 truncate max-w-full px-1">${escHtml(card.member || '未命名')}</p>
          <p class="text-[10px] text-zinc-500 font-bold">${escHtml(card.date || '')}</p>
          ${card.locationName ? `<p class="text-[9px] font-black px-2 py-0.5 mt-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 truncate max-w-full">📍 ${escHtml(card.locationName)}</p>` : ''}
        </div>
      `;
      return item;
    }

    // 3. 滾動到底部時無縫追加下一批拍立得節點
    function appendNextBinderBatch() {
      const grid = document.getElementById('binderGrid');
      if (!grid) return;

      const sentinel = document.getElementById('binderScrollSentinel');
      if (sentinel) sentinel.remove();

      const currentRendered = grid.querySelectorAll('.cheki-pocket-slot').length;
      if (currentRendered >= binderCurrentFullList.length) return;

      const nextSlice = binderCurrentFullList.slice(currentRendered, binderRenderLimit);
      const frag = document.createDocumentFragment();
      nextSlice.forEach(card => {
        frag.appendChild(createBinderCardSlotNode(card));
      });
      grid.appendChild(frag);

      if (binderRenderLimit < binderCurrentFullList.length) {
        const nextSentinel = document.createElement('div');
        nextSentinel.id = 'binderScrollSentinel';
        nextSentinel.className = 'col-span-full py-4 text-center text-xs font-black text-zinc-400';
        nextSentinel.textContent = `⏳ 向下滑動載入更多拍立得 (${binderRenderLimit} / ${binderCurrentFullList.length})...`;
        grid.appendChild(nextSentinel);

        if (!binderIntersectionObserver && 'IntersectionObserver' in window) {
          binderIntersectionObserver = new IntersectionObserver((entries) => {
            if (entries.some(e => e.isIntersecting)) {
              binderRenderLimit = Math.min(binderCurrentFullList.length, binderRenderLimit + BINDER_BATCH_SIZE);
              appendNextBinderBatch();
            }
          }, { rootMargin: '260px' });
        }
        if (binderIntersectionObserver) {
          binderIntersectionObserver.observe(nextSentinel);
        }
      }
    }

    // 4. 以單一高效能分批渲染引擎取代原本 6 層包裹的 renderBinder
    window.renderBinder = function(keepScrollLimit = false) {
      const pills = document.getElementById('albumFilterPills');
      if (pills) {
        pills.innerHTML = '';
        ['ALL', ...albums].forEach(alb => {
          const btn = document.createElement('button');
          const active = selectedAlbumFilter === alb;
          const count = alb === 'ALL' ? cards.length : cards.filter(c => cardBelongsToAlbum(c, alb)).length;
          btn.className = `px-3 py-1.5 rounded-full text-xs font-black neo-btn shrink-0 ${active ? 'bg-cheki-accent text-white' : 'bg-white'}`;
          btn.textContent = alb === 'ALL' ? `全部相簿 (${count})` : `${alb} (${count})`;
          btn.onclick = () => { selectedAlbumFilter = alb; renderBinder(false); };
          pills.appendChild(btn);
        });
      }

      const actionBar = document.getElementById('currentAlbumActionBar');
      if (actionBar) {
        if (selectedAlbumFilter !== 'ALL') {
          actionBar.classList.remove('hidden');
          const titleEl = document.getElementById('currentAlbumTitleText');
          if (titleEl) titleEl.textContent = `📁 當前相簿：${selectedAlbumFilter}`;
        } else {
          actionBar.classList.add('hidden');
        }
      }

      const memberPills = document.getElementById('memberFilterPills');
      if (memberPills) {
        memberPills.innerHTML = '';
        const idolCounts = getIdolCounts();
        if (idolCounts.length > 0) {
          const allMemberBtn = document.createElement('button');
          const isAllMember = selectedMemberFilter === 'ALL';
          allMemberBtn.className = `px-2.5 py-1 rounded-full text-[11px] font-black border-2 border-cheki-dark shrink-0 ${isAllMember ? 'bg-blue-500 text-white' : 'bg-blue-50 text-zinc-700'}`;
          allMemberBtn.textContent = `👥 全部偶像 (${cards.length}張)`;
          allMemberBtn.onclick = () => { selectedMemberFilter = 'ALL'; renderBinder(false); };
          memberPills.appendChild(allMemberBtn);

          idolCounts.forEach(item => {
            const btn = document.createElement('button');
            const active = selectedMemberFilter === item.member;
            btn.className = `px-2.5 py-1 rounded-full text-[11px] font-black border-2 border-cheki-dark shrink-0 ${active ? 'bg-blue-500 text-white' : 'bg-white text-zinc-700'}`;
            btn.textContent = `${item.member} (${item.count}張)`;
            btn.onclick = () => { selectedMemberFilter = item.member; renderBinder(false); };
            memberPills.appendChild(btn);
          });
        }
      }

      const favBtn = document.getElementById('favFilterBtn');
      if (favBtn) {
        favBtn.className = `px-3 py-1.5 rounded-full text-xs font-black neo-btn shrink-0 ${favOnlyFilter ? 'bg-amber-300' : 'bg-white'}`;
      }

      const grid = document.getElementById('binderGrid');
      if (!grid) return;
      grid.innerHTML = '';

      binderCurrentFullList = getFilteredCards();
      if (!keepScrollLimit) {
        binderRenderLimit = BINDER_BATCH_SIZE;
      } else {
        binderRenderLimit = Math.max(BINDER_BATCH_SIZE, Math.min(binderCurrentFullList.length || BINDER_BATCH_SIZE, binderRenderLimit));
      }

      if (binderCurrentFullList.length === 0) {
        const curTag = typeof selectedTagFilter !== 'undefined' ? selectedTagFilter : 'ALL';
        grid.innerHTML = `
          <div class="col-span-full text-center py-10 space-y-3">
            <p class="text-zinc-400 font-bold text-sm">${escHtml(typeof window.t === 'function' ? window.t('binder.emptyFiltered') : '此分類或搜尋條件下尚無拍立得')}</p>
            ${(selectedAlbumFilter !== 'ALL' || selectedMemberFilter !== 'ALL' || favOnlyFilter || curTag !== 'ALL') ? `<button onclick="resetAllBinderFilters()" class="px-4 py-2 rounded-xl bg-blue-100 neo-btn text-xs font-black">🔄 顯示全部相簿與偶像</button>` : ''}
            ${selectedAlbumFilter !== 'ALL' ? `<button onclick="openBatchAlbumPicker('${escJsAttr(selectedAlbumFilter)}')" class="px-4 py-2 rounded-xl bg-cheki-accent text-white neo-btn text-xs font-black">➕ 從現有 Cheki 勾選加入此相簿</button>` : ''}
          </div>
        `;
      } else {
        appendNextBinderBatch();
      }

      if (typeof applyBinderGridColumnsUI === 'function') applyBinderGridColumnsUI();
      if (typeof updateBinderUpgradeToolbarUI === 'function') updateBinderUpgradeToolbarUI();
      if (typeof organizeBinderCleanUI === 'function') organizeBinderCleanUI();
      if (typeof scheduleBackgroundThumbnailGeneration === 'function') scheduleBackgroundThumbnailGeneration();
    };
    window.renderBinder._wrappedPoster = true;
    window.renderBinder._wrappedForUpgrade = true;
    window.renderBinder._wrappedCleanUI = true;
    window.renderBinder._wrappedPocketDesign = true;
    window.renderBinder._wrappedThumbProxy = true;

    // 5. 升級月份快跳：若目標月份超出目前首屏 24 張範圍，自動展開所需格仔並順滑定位
    window.jumpToBinderCardIndex = function(cardIdx, ymLabel) {
      const scList = document.getElementById('monthScrubberList');
      isMonthScrubberOpen = false;
      if (scList) scList.classList.add('hidden');

      if (cardIdx >= binderRenderLimit) {
        binderRenderLimit = Math.min(binderCurrentFullList.length, cardIdx + BINDER_BATCH_SIZE);
        appendNextBinderBatch();
        if (typeof applyBinderGridColumnsUI === 'function') applyBinderGridColumnsUI();
      }

      const grid = document.getElementById('binderGrid');
      const targetEl = grid?.querySelectorAll('.cheki-pocket-slot')?.[cardIdx];
      if (targetEl) {
        if (typeof window.triggerHaptic === 'function') window.triggerHaptic(12);
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        targetEl.style.outline = '3.5px solid var(--oshi-accent)';
        targetEl.style.outlineOffset = '4px';
        setTimeout(() => {
          targetEl.style.outline = '';
          targetEl.style.outlineOffset = '';
        }, 1600);
        const mText = document.getElementById('floatingCurrentMonthText');
        if (mText) mText.textContent = ymLabel;
        if (typeof window.showChekiToast === 'function') {
          window.showChekiToast(`📅 已跳轉至 ${ymLabel} 的拍立得`);
        }
      }
    };

    // 6. 將桌布排列與批次儲存改為單一 Transaction 高速批次寫入
    const _origScatterDesk = window.scatterDeskCards;
    if (typeof _origScatterDesk === 'function') {
      window.scatterDeskCards = function() {
        const origSingleSave = window.saveCardToDB;
        const dirtyCards = [];
        window.saveCardToDB = (c) => { dirtyCards.push(c); return Promise.resolve(true); };
        try {
          _origScatterDesk.apply(this, arguments);
        } finally {
          window.saveCardToDB = origSingleSave;
          window.saveCardsBatchToDB(dirtyCards);
        }
      };
    }

    const _origNeatDesk = window.neatArrangeDeskCards;
    if (typeof _origNeatDesk === 'function') {
      window.neatArrangeDeskCards = function() {
        const origSingleSave = window.saveCardToDB;
        const dirtyCards = [];
        window.saveCardToDB = (c) => { dirtyCards.push(c); return Promise.resolve(true); };
        try {
          _origNeatDesk.apply(this, arguments);
        } finally {
          window.saveCardToDB = origSingleSave;
          window.saveCardsBatchToDB(dirtyCards);
        }
      };
    }

    window.saveBatchAlbumSelection = async function() {
      if (!batchTargetAlbum) return;
      const modified = [];
      for (const c of cards) {
        const curAlbums = new Set(getCardAlbums(c));
        const shouldBeIn = batchSelectedCardIds.has(c.id);
        const currentlyIn = curAlbums.has(batchTargetAlbum);

        if (shouldBeIn && !currentlyIn) {
          curAlbums.add(batchTargetAlbum);
          setCardAlbums(c, [...curAlbums]);
          modified.push(c);
        } else if (!shouldBeIn && currentlyIn) {
          curAlbums.delete(batchTargetAlbum);
          setCardAlbums(c, [...curAlbums]);
          modified.push(c);
        }
      }
      if (modified.length > 0) await window.saveCardsBatchToDB(modified);
      closeBatchAlbumPicker();
      updateHeaderStats();
      renderCurrentTab();
    };

    window.saveBatchTagOldChekis = async function() {
      const curOpt = getAllChekiTagOptions().find(t => t.id === batchTagCurrentId);
      if (!curOpt) return;

      const modified = [];
      for (const c of cards) {
        const tagSet = new Set(Array.isArray(c.chekiTags) ? c.chekiTags : []);
        const shouldHave = batchTagSelectedCardIds.has(c.id);
        const currentlyHas = tagSet.has(batchTagCurrentId);

        if (shouldHave && !currentlyHas) {
          if (curOpt.group === 'sign' || curOpt.group === 'shot') {
            getAllChekiTagOptions().filter(t => t.group === curOpt.group).forEach(t => tagSet.delete(t.id));
          }
          tagSet.add(batchTagCurrentId);
          c.chekiTags = [...tagSet];
          modified.push(c);
        } else if (!shouldHave && currentlyHas) {
          tagSet.delete(batchTagCurrentId);
          c.chekiTags = [...tagSet];
          modified.push(c);
        }
      }

      if (modified.length > 0) await window.saveCardsBatchToDB(modified);
      closeBatchTagOldChekisModal();
      renderCurrentTab();
      alert(`✅ 已成功將「${curOpt.label}」同步更新至 ${batchTagSelectedCardIds.size} 張 Cheki！`);
    };

    // 7. 修復備份匯出與高速批次還原（補齊 chekiSets 與 userOshiProfile 還原，並使用單一 Transaction 匯入）
    const _prevExportAll = window.exportAllData;
    window.exportAllData = function() {
      // 確保 userOshiProfile 同步寫入 localStorage 並納入備份
      try {
        localStorage.setItem('cheki_last_backup_at', new Date().toISOString());
        if (typeof userOshiProfile !== 'undefined') {
          localStorage.setItem('cheki_user_profile', JSON.stringify(userOshiProfile));
        }
      } catch (_) {}
      return _prevExportAll.apply(this, arguments);
    };

    // 📦 分段串流備份匯入引擎（每次讀取 4MB 區塊，支援數百 MB 大型 .json 備份檔穩定還原）
    function normalizeStreamedCard(raw, idx) {
      if (!raw || typeof raw !== 'object') return null;
      const imgStr = raw.image || raw.img || raw.dataUrl || raw.baseImage || '';
      if (!imgStr || typeof imgStr !== 'string') return null;

      const defaultAlb = (typeof albums !== 'undefined' && Array.isArray(albums) && albums[0]) ? albums[0] : '預設相簿';
      const rawAlbs = Array.isArray(raw.albums) && raw.albums.length > 0
        ? raw.albums.filter(Boolean)
        : [raw.album || defaultAlb];

      const rawTags = Array.isArray(raw.chekiTags)
        ? raw.chekiTags
        : (Array.isArray(raw.tags) ? raw.tags : []);

      const hasDistinctRawBase = Boolean(raw.baseImage && typeof raw.baseImage === 'string' && raw.baseImage !== imgStr);

      const normalized = {
        ...raw,
        id: raw.id ?? (Date.now() + idx + Math.floor(Math.random() * 100000)),
        createdAt: raw.createdAt || Date.now(),
        member: raw.member || raw.idol || raw.name || (typeof window.t === 'function' ? window.t('binder.unnamed') : '未命名'),
        date: raw.date || getLocalDateISO(),
        locationName: raw.locationName || raw.location || '',
        lat: typeof raw.lat === 'number' ? raw.lat : null,
        lng: typeof raw.lng === 'number' ? raw.lng : null,
        note: raw.note || raw.memo || '',
        album: rawAlbs[0] || '預設相簿',
        albums: rawAlbs,
        image: imgStr,
        filterConfig: hasDistinctRawBase ? (raw.filterConfig || createNeutralFilterConfig()) : createNeutralFilterConfig(),
        isLandscape: Boolean(raw.isLandscape),
        backColor: raw.backColor || '#60A5FA',
        fav: Boolean(raw.fav || raw.favorite),
        deskX: typeof raw.deskX === 'number' ? raw.deskX : 45 + (idx * 35) % 150,
        deskY: typeof raw.deskY === 'number' ? raw.deskY : 45 + (idx * 45) % 170,
        deskRot: typeof raw.deskRot === 'number' ? raw.deskRot : (idx % 2 === 0 ? 5 : -5),
        deskScale: raw.deskScale || 1,
        deskZ: raw.deskZ || (idx + 1),
        deskFlipped: Boolean(raw.deskFlipped),
        chekiTags: rawTags
      };
      if (hasDistinctRawBase) {
        normalized.baseImage = raw.baseImage;
      } else {
        delete normalized.baseImage;
      }
      if (typeof raw.priceAmount === 'number' && !Number.isNaN(raw.priceAmount) && raw.priceAmount >= 0) {
        normalized.priceAmount = raw.priceAmount;
        normalized.priceCurrency = raw.priceCurrency === 'HKD' ? 'HKD' : 'JPY';
      } else {
        delete normalized.priceAmount;
        delete normalized.priceCurrency;
      }
      delete normalized.uncroppedImage;
      delete normalized.preRemasterOriginal;

      if (typeof setCardAlbums === 'function') {
        try { setCardAlbums(normalized, rawAlbs); } catch (_) {}
      }
      return normalized;
    }

    function safePutMetaToDB(key, value, opts = {}) {
      return window.runMainDbTx('meta', 'readwrite', (tx) => {
        tx.objectStore('meta').put({ key, value });
      }, { actionLabel: '寫入設定資料', strict: Boolean(opts && opts.strict) });
    }

    function updateLocalImportProgressUI(visible, text = '', pct = 0) {
      const modal = document.getElementById('backupModal');
      if (!modal) return;
      let box = document.getElementById('localImportProgressBox');
      if (!box) {
        const exportBtn = modal.querySelector('button[onclick="exportAllData()"]');
        if (exportBtn && exportBtn.parentElement) {
          box = document.createElement('div');
          box.id = 'localImportProgressBox';
          box.className = 'rounded-2xl border-2 border-cheki-dark bg-amber-50 p-2.5 space-y-1.5 hidden';
          box.innerHTML = `
            <p id="localImportProgressText" class="text-[11px] font-black text-zinc-800">⏳ 準備讀取備份檔...</p>
            <div class="w-full h-2.5 rounded-full bg-white border border-cheki-dark overflow-hidden">
              <div id="localImportProgressBar" class="h-full bg-gradient-to-r from-amber-400 to-pink-500 transition-all duration-150" style="width: 0%"></div>
            </div>
          `;
          exportBtn.parentElement.prepend(box);
        }
      }
      if (!box) return;
      box.classList.toggle('hidden', !visible);
      const tEl = document.getElementById('localImportProgressText');
      const bEl = document.getElementById('localImportProgressBar');
      if (tEl && text) tEl.textContent = text;
      if (bEl) bEl.style.width = `${Math.min(100, Math.max(2, pct))}%`;
    }

    window.importAllData = async function(e) {
      const inputEl = e?.target;
      const file = inputEl?.files?.[0];
      if (!file) return;

      const fileSizeMB = (file.size / (1024 * 1024)).toFixed(1);
      if (file.size === 0) {
        alert('❌ 選取的檔案為 0 KB 空檔案，請確認備份檔已完整下載！');
        if (inputEl) inputEl.value = '';
        return;
      }

      updateLocalImportProgressUI(true, `⏳ 正在串流讀取備份檔 (${fileSizeMB} MB)...`, 3);
      if (typeof window.showChekiToast === 'function') {
        window.showChekiToast(`⏳ 開始分段匯入備份檔 (${fileSizeMB} MB)...`, 3500);
      }

      const CHUNK_SIZE = 4 * 1024 * 1024; // 每次只讀 4MB，避免爆手機記憶體
      const decoder = new TextDecoder('utf-8');

      let started = false;
      let rootType = ''; // 'object' | 'array'
      let depth = 0;
      let inString = false;
      let escaped = false;
      let expectingTopKey = false;
      let capturingTopKey = false;
      let topKeyBuf = '';
      let activeTopKey = '';

      let inStreamedArray = false;
      let streamedArrayKind = ''; // '' | 'cards' | 'pcSeries'
      let streamedArrayDepth = 0;
      let inSingleItem = false;

      const metaParts = [];
      let itemParts = [];
      let pendingBatch = [];
      const discoveredAlbums = new Set();
      let importedCount = 0;
      let importedPcSeriesCount = 0;

      try {
        let offset = 0;
        while (offset < file.size) {
          const sliceBuf = await file.slice(offset, offset + CHUNK_SIZE).arrayBuffer();
          offset += CHUNK_SIZE;
          const isEOF = offset >= file.size;
          const chunkStr = decoder.decode(sliceBuf, { stream: !isEOF });
          const len = chunkStr.length;

          let metaCopyStart = (started && rootType === 'object' && !inStreamedArray) ? 0 : -1;
          let itemCopyStart = inSingleItem ? 0 : -1;

          for (let i = 0; i < len; i++) {
            const code = chunkStr.charCodeAt(i);

            if (inString) {
              if (escaped) {
                escaped = false;
                if (capturingTopKey && topKeyBuf.length < 40) topKeyBuf += chunkStr[i];
                continue;
              }
              if (code === 92) { // '\'
                escaped = true;
                continue;
              }
              if (code === 34) { // '"'
                inString = false;
                if (capturingTopKey) capturingTopKey = false;
                continue;
              }
              if (capturingTopKey && topKeyBuf.length < 40) {
                topKeyBuf += chunkStr[i];
              }
              continue;
            }

            // 非字串區域
            if (!started) {
              if (code <= 32 || code === 0xFEFF) continue;
              if (code === 123) { // '{'
                started = true;
                rootType = 'object';
                depth = 1;
                expectingTopKey = true;
                metaCopyStart = i;
                continue;
              }
              if (code === 91) { // '['
                started = true;
                rootType = 'array';
                depth = 1;
                inStreamedArray = true;
                streamedArrayKind = 'cards';
                streamedArrayDepth = 1;
                continue;
              }
              throw new Error(`檔案開頭並非有效 JSON 格式（首字元：${chunkStr.slice(i, i + 12)}）`);
            }

            if (code === 34) { // '"'
              inString = true;
              if (rootType === 'object' && !inStreamedArray && depth === 1 && expectingTopKey) {
                capturingTopKey = true;
                topKeyBuf = '';
              }
              continue;
            }

            if (rootType === 'object' && !inStreamedArray && depth === 1) {
              if (code === 58) { // ':'
                expectingTopKey = false;
                activeTopKey = topKeyBuf;
                continue;
              }
              if (code === 44) { // ','
                expectingTopKey = true;
                activeTopKey = '';
                continue;
              }
            }

            // 開括號 '{' 或 '['
            if (code === 123 || code === 91) {
              if (rootType === 'object' && !inStreamedArray && depth === 1 && code === 91 &&
                  (activeTopKey === 'cards' || activeTopKey === 'chekis' ||
                   activeTopKey === 'photocardSeries' || activeTopKey === 'seriesList')) {
                if (metaCopyStart !== -1) {
                  metaParts.push(chunkStr.slice(metaCopyStart, i + 1));
                  metaCopyStart = -1;
                }
                inStreamedArray = true;
                streamedArrayKind = (activeTopKey === 'photocardSeries' || activeTopKey === 'seriesList') ? 'pcSeries' : 'cards';
                streamedArrayDepth = 2;
                depth = 2;
                continue;
              }

              if (inStreamedArray && !inSingleItem && depth === streamedArrayDepth && code === 123) {
                inSingleItem = true;
                itemParts = [];
                itemCopyStart = i;
                depth++;
                continue;
              }

              depth++;
              continue;
            }

            // 閉括號 '}' 或 ']'
            if (code === 125 || code === 93) {
              if (inSingleItem) {
                depth--;
                if (depth === streamedArrayDepth && code === 125) {
                  if (itemCopyStart !== -1) {
                    itemParts.push(chunkStr.slice(itemCopyStart, i + 1));
                  }
                  const singleJson = itemParts.join('');
                  inSingleItem = false;
                  itemParts = [];
                  itemCopyStart = -1;

                  if (streamedArrayKind === 'pcSeries') {
                    let rawSeries = null;
                    try {
                      rawSeries = JSON.parse(singleJson);
                    } catch (_) { rawSeries = null; }
                    if (rawSeries && rawSeries.id && Array.isArray(rawSeries.slots) &&
                        window.PCApp && typeof window.PCApp.saveSeries === 'function') {
                      await window.PCApp.saveSeries(rawSeries, { strict: true });
                      importedPcSeriesCount++;
                      const pct = Math.min(92, Math.round((offset / file.size) * 90));
                      updateLocalImportProgressUI(true, `⏳ 已串流匯入 ${importedCount} 張拍立得 · ${importedPcSeriesCount} 套小卡 (${pct}%)...`, pct);
                    }
                  } else {
                    try {
                      const rawCard = JSON.parse(singleJson);
                      const norm = normalizeStreamedCard(rawCard, importedCount);
                      if (norm) {
                        (norm.albums || []).forEach(a => { if (a) discoveredAlbums.add(a); });
                        pendingBatch.push(norm);
                        importedCount++;
                      }
                    } catch (_) {}

                    // 每滿 20 張即批次寫入 IndexedDB 並釋放記憶體
                    if (pendingBatch.length >= 20) {
                      await window.saveCardsBatchToDB(pendingBatch, { strict: true });
                      pendingBatch = [];
                      const pct = Math.min(92, Math.round((offset / file.size) * 90));
                      updateLocalImportProgressUI(true, `⏳ 已串流匯入 ${importedCount} 張拍立得 (${pct}%)...`, pct);
                    }
                  }
                }
                continue;
              }

              if (inStreamedArray && depth === streamedArrayDepth && code === 93) {
                depth--;
                inStreamedArray = false;
                streamedArrayKind = '';
                if (rootType === 'object') {
                  metaCopyStart = i;
                }
                continue;
              }

              depth--;
              continue;
            }
          }

          if (inSingleItem && itemCopyStart !== -1) {
            itemParts.push(chunkStr.slice(itemCopyStart));
          }
          if (started && rootType === 'object' && !inStreamedArray && metaCopyStart !== -1) {
            metaParts.push(chunkStr.slice(metaCopyStart));
          }

          const pct = Math.min(92, Math.round((offset / file.size) * 90));
          updateLocalImportProgressUI(true, `⏳ 正在解析備份區塊：已讀取 ${importedCount} 張 · ${importedPcSeriesCount} 套小卡 (${pct}%)...`, pct);
        }

        // 寫入最後一批剩餘相片
        if (pendingBatch.length > 0) {
          await window.saveCardsBatchToDB(pendingBatch, { strict: true });
          pendingBatch = [];
        }

        // 解析輕量級周邊設定（相簿、桌布、標籤、倒數行程、連拍套組、個人檔案）
        let parsedMeta = {};
        if (rootType === 'object' && metaParts.length > 0) {
          try {
            parsedMeta = JSON.parse(metaParts.join('')) || {};
          } catch (_) {
            parsedMeta = {};
          }
        }

        // 若誤選咗 Google Drive 雲端索引檔 (cheki_manifest.json)，給予明確提示
        if (importedCount === 0 && importedPcSeriesCount === 0 && Array.isArray(parsedMeta.cardsMeta)) {
          updateLocalImportProgressUI(false);
          alert('⚠️ 你選取的是 Google Drive 雲端索引檔 (cheki_manifest.json)，內含索引而不含相片本體。\n\n請改按上方藍色「☁️ Google Drive 雲端增量備份 ➔ 增量還原」按鈕來同步相片！');
          if (inputEl) inputEl.value = '';
          return;
        }

        updateLocalImportProgressUI(true, '📝 正在同步相簿、標籤、桌布、帳本與應援設定...', 96);

        // 安全原地更新各個設定物件（避免對 const 變數直接重新賦值報錯）
        try {
          if (typeof albums !== 'undefined' && Array.isArray(albums)) {
            const incomingAlbs = Array.isArray(parsedMeta.albums) ? parsedMeta.albums : [];
            [...incomingAlbs, ...discoveredAlbums].forEach(a => {
              if (a && !albums.includes(a)) albums.push(a);
            });
            if (typeof saveAlbumsToDB === 'function') await saveAlbumsToDB();
            else await safePutMetaToDB('albums', albums);
          }
        } catch (_) {}

        try {
          if (parsedMeta.deskBgConfig && typeof parsedMeta.deskBgConfig === 'object') {
            if (typeof deskBgConfig === 'object' && deskBgConfig) {
              Object.assign(deskBgConfig, parsedMeta.deskBgConfig);
            }
            if (typeof saveDeskBgConfigToDB === 'function') await saveDeskBgConfigToDB();
            else await safePutMetaToDB('deskBgConfig', parsedMeta.deskBgConfig);
          }
        } catch (_) {}

        try {
          if (Array.isArray(parsedMeta.customChekiTags) && typeof customChekiTags !== 'undefined' && Array.isArray(customChekiTags)) {
            parsedMeta.customChekiTags.forEach(tagObj => {
              if (tagObj && tagObj.id && !customChekiTags.some(t => t.id === tagObj.id)) {
                customChekiTags.push(tagObj);
              }
            });
            if (typeof saveCustomTagsToDB === 'function') saveCustomTagsToDB();
          }
        } catch (_) {}

        try {
          if (Array.isArray(parsedMeta.cheerEvents) && parsedMeta.cheerEvents.length > 0 && typeof cheerEvents !== 'undefined' && Array.isArray(cheerEvents)) {
            cheerEvents.splice(0, cheerEvents.length, ...parsedMeta.cheerEvents);
          }
          if (Array.isArray(parsedMeta.cheerTopics) && typeof cheerTopics !== 'undefined' && Array.isArray(cheerTopics)) {
            cheerTopics.splice(0, cheerTopics.length, ...parsedMeta.cheerTopics);
          }
          if (typeof saveCheerDataToDB === 'function') saveCheerDataToDB();
          if (typeof updateCountdownDisplays === 'function') updateCountdownDisplays();
        } catch (_) {}

        try {
          if (Array.isArray(parsedMeta.chekiSets) && typeof chekiSets !== 'undefined' && Array.isArray(chekiSets)) {
            chekiSets.splice(0, chekiSets.length, ...parsedMeta.chekiSets);
            if (typeof saveChekiSetsToDB === 'function') saveChekiSetsToDB();
          }
        } catch (_) {}

        try {
          if (parsedMeta.userOshiProfile && typeof parsedMeta.userOshiProfile === 'object' && typeof userOshiProfile === 'object' && userOshiProfile) {
            Object.assign(userOshiProfile, parsedMeta.userOshiProfile);
            if (typeof saveUserOshiProfileToDB === 'function') saveUserOshiProfileToDB();
          }
        } catch (_) {}

        try {
          const incomingBudget = (parsedMeta.oshiBudgetState && typeof parsedMeta.oshiBudgetState === 'object')
            ? parsedMeta.oshiBudgetState
            : (parsedMeta.userOshiProfile && parsedMeta.userOshiProfile.oshiLedger ? parsedMeta.userOshiProfile.oshiLedger : null);
          if (incomingBudget && typeof window.restoreOshiBudgetFromPayload === 'function') {
            await window.restoreOshiBudgetFromPayload(incomingBudget, false);
          }
        } catch (_) {}

        await loadDataFromDB();
        if (typeof syncFastCacheToLocalStorage === 'function') syncFastCacheToLocalStorage();

        if (importedPcSeriesCount > 0 && window.PCApp && typeof window.PCApp.loadSeriesList === 'function') {
          await window.PCApp.loadSeriesList();
          if (window.PCApp.state.mode === 'pc' && document.getElementById('pcDexRoot')) {
            window.PCApp.renderDex();
          }
        }

        const summaryParts = [];
        if (importedCount > 0 || importedPcSeriesCount === 0) summaryParts.push(`${importedCount} 張拍立得`);
        if (importedPcSeriesCount > 0) summaryParts.push(`${importedPcSeriesCount} 套小卡圖鑑`);
        const summaryStr = summaryParts.join(' · ');

        updateLocalImportProgressUI(true, `✅ 成功還原 ${summaryStr}！`, 100);
        setTimeout(() => {
          updateLocalImportProgressUI(false);
          closeBackupModal();
        }, 500);

        if (inputEl) inputEl.value = '';
        alert(`✅ 成功分段還原 ${summaryStr}（含相簿、帳本、標籤、行程與設定）！`);
      } catch (err) {
        if (pendingBatch.length > 0) {
          try { await window.saveCardsBatchToDB(pendingBatch); } catch (_) {}
        }
        updateLocalImportProgressUI(false);
        if (inputEl) inputEl.value = '';
        alert(`❌ 匯入中斷（已搶救 ${importedCount} 張）：${err.message || err}`);
      }
    };

    // （單張儲存已於 saveCard 主函式單次寫入時精簡暫存並自動清理，無需額外包裹寫庫）


// =========================================================================
    // 🎬 3D 翻面動態短片生成器 (3D Flip Video Engine) ＋ 💫 每日幸運 Cheki 抽卡機 (Oshi Gacha)
    // =========================================================================
    let flipVideoRatio = '9:16'; // '9:16' (IG Story/Reels) | '1:1' (X/Square)
    let flipVideoTheme = 'card'; // 'card' | 'blue' | 'pink' | 'dark' | 'white'
    let flipVideoPreviewRaf = null;
    let flipVideoIsRecording = false;
    let flipVideoFrontImg = null;
    let flipVideoCardRef = null;
    let flipVideoPendingShareFile = null;

    // -------------------------------------------------------------------------
    // 🎬 PART 1：3D 翻面動態短片渲染與錄製引擎
    // -------------------------------------------------------------------------
    function ensureFlipVideoModalExists() {
      if (document.getElementById('flipVideoModal')) return;
      const div = document.createElement('div');
      div.innerHTML = `
        <div id="flipVideoModal" class="hidden fixed inset-0 z-[115] bg-black/85 flex items-center justify-center p-2.5 overflow-y-auto">
          <div class="bg-cheki-surface w-full max-w-md rounded-3xl neo-box p-3.5 space-y-3 max-h-[92vh] overflow-y-auto text-zinc-900">
            <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
              <div class="flex items-center gap-1.5">
                <span class="text-xl">🎬</span>
                <div>
                  <h3 class="font-black text-base leading-tight">3D 翻面動態短片生成器</h3>
                  <p class="text-[10px] text-zinc-500 font-bold">自動合成 5 秒「正面閃膜 ⇄ 背面對話」無縫循環片 ✨</p>
                </div>
              </div>
              <button type="button" onclick="closeFlipVideoModal()" class="w-8 h-8 rounded-full bg-white neo-btn font-black text-sm shrink-0">✕</button>
            </div>

            <!-- 即時 3D 動畫預覽畫布 -->
            <div class="bg-zinc-900 rounded-2xl p-2.5 border-2 border-cheki-dark overflow-hidden flex flex-col items-center">
              <div class="w-full h-[38vh] max-h-[300px] flex items-center justify-center bg-zinc-950/80 rounded-xl p-1.5 border border-zinc-800 relative">
                <canvas id="flipVideoPreviewCanvas" class="max-h-full max-w-full w-auto h-auto object-contain rounded-lg shadow-2xl"></canvas>
                <div id="flipVideoRecordOverlay" class="hidden absolute inset-0 bg-black/65 backdrop-blur-sm rounded-xl flex flex-col items-center justify-center p-4 space-y-2 text-white">
                  <span class="text-xs font-black text-amber-300 animate-pulse" id="flipVideoProgressText">🔴 正在錄製 3D 翻面短片 (0%)...</span>
                  <div class="w-48 h-2.5 rounded-full bg-zinc-800 border border-white/30 overflow-hidden">
                    <div id="flipVideoProgressBar" class="h-full bg-cheki-accent transition-all duration-100" style="width: 0%"></div>
                  </div>
                </div>
              </div>
              <p class="mt-1.5 text-[10px] font-bold text-zinc-400 text-center">💡 預覽畫面正即時播放 3D 翻轉效果，點下方按鈕即可輸出短片</p>
            </div>

            <!-- 比例與背景主題設定 -->
            <div class="neo-box bg-white rounded-2xl p-3 space-y-2.5">
              <div class="grid grid-cols-2 gap-1.5">
                <button type="button" id="fvRatio916" onclick="setFlipVideoRatio('9:16')" class="py-2 px-2 rounded-xl border-2 border-cheki-dark text-xs font-black transition">
                  📱 9:16 直式 (IG Reels)
                </button>
                <button type="button" id="fvRatio11" onclick="setFlipVideoRatio('1:1')" class="py-2 px-2 rounded-xl border-2 border-cheki-dark text-xs font-black transition">
                  🐦 1:1 方形 (X / IG)
                </button>
              </div>

              <div>
                <span class="text-[10px] font-black text-zinc-500 block mb-1">🎨 短片背景主題：</span>
                <div class="grid grid-cols-5 gap-1" id="fvThemeBtns">
                  <button type="button" onclick="setFlipVideoTheme('card')" data-fvtheme="card" class="py-1.5 rounded-lg border-2 border-cheki-dark text-[10px] font-black bg-sky-100">🌈 卡片色</button>
                  <button type="button" onclick="setFlipVideoTheme('blue')" data-fvtheme="blue" class="py-1.5 rounded-lg border-2 border-cheki-dark text-[10px] font-black bg-blue-100">💙 天藍</button>
                  <button type="button" onclick="setFlipVideoTheme('pink')" data-fvtheme="pink" class="py-1.5 rounded-lg border-2 border-cheki-dark text-[10px] font-black bg-pink-100">🌸 櫻粉</button>
                  <button type="button" onclick="setFlipVideoTheme('dark')" data-fvtheme="dark" class="py-1.5 rounded-lg border-2 border-cheki-dark text-[10px] font-black bg-zinc-800 text-white">🖤 舞台黑</button>
                  <button type="button" onclick="setFlipVideoTheme('white')" data-fvtheme="white" class="py-1.5 rounded-lg border-2 border-cheki-dark text-[10px] font-black bg-zinc-50">✨ 純白</button>
                </div>
              </div>
            </div>

            <!-- 錄製與分享按鈕 -->
            <button type="button" id="fvInstantShareReadyBtn" onclick="shareRecordedFlipVideoNow()" class="hidden w-full py-3 px-3 rounded-2xl bg-emerald-400 text-zinc-950 neo-btn font-black text-xs flex items-center justify-center gap-1.5 animate-pulse">
              📤 短片已錄好！點此立即彈出分享選單 (IG/X)
            </button>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" id="fvDownloadBtn" onclick="startFlipVideoRecording(false)" class="py-3 px-3 rounded-2xl bg-cheki-accent text-white neo-btn font-black text-xs flex items-center justify-center gap-1">
                🎬 錄製並下載短片
              </button>
              <button type="button" id="fvShareBtn" onclick="startFlipVideoRecording(true)" class="py-3 px-3 rounded-2xl bg-sky-300 text-zinc-900 neo-btn font-black text-xs flex items-center justify-center gap-1">
                📤 錄製並分享 (IG/X)
              </button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(div);
    }

    window.shareRecordedFlipVideoNow = async function() {
      const f = flipVideoPendingShareFile;
      if (!f) return;
      document.getElementById('fvInstantShareReadyBtn')?.classList.add('hidden');
      if (window.ChekiNative?.isNative?.()) {
        await window.ChekiNative.exportOrShareFile({ blob: f, filename: f.name, title: 'ChekiPocket 3D Flip Video' });
        flipVideoPendingShareFile = null;
        return;
      }
      try {
        if (typeof navigator.share === 'function' && (typeof window.safeCanSharePayload !== 'function' || window.safeCanSharePayload({ files: [f] }))) {
          await navigator.share({ title: `${flipVideoCardRef?.member || 'Cheki'} 3D 翻面短片`, files: [f] });
          flipVideoPendingShareFile = null;
          return;
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
      const url = URL.createObjectURL(f);
      const a = document.createElement('a');
      a.href = url;
      a.download = f.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 15000);
      flipVideoPendingShareFile = null;
    };

    window.openFlipVideoModal = async function(customCardId) {
      const targetId = customCardId || inspectingCardId;
      const card = cards.find(c => c.id === targetId);
      if (!card) return;
      ensureFlipVideoModalExists();
      flipVideoCardRef = card;
      flipVideoIsRecording = false;
      flipVideoPendingShareFile = null;
      document.getElementById('fvInstantShareReadyBtn')?.classList.add('hidden');
      updateFlipVideoControlsUI();

      document.getElementById('flipVideoModal').classList.remove('hidden');
      document.getElementById('flipVideoRecordOverlay')?.classList.add('hidden');

      const fullImg = card.image || (typeof window.getCardFullImage === 'function' ? await window.getCardFullImage(card) : '');
      flipVideoFrontImg = await loadImgPromise(fullImg);
      setupFlipVideoCanvasSize();
      startFlipVideoPreviewLoop();
    };

    window.closeFlipVideoModal = function() {
      flipVideoIsRecording = false;
      if (flipVideoPreviewRaf) {
        cancelAnimationFrame(flipVideoPreviewRaf);
        flipVideoPreviewRaf = null;
      }
      document.getElementById('flipVideoModal')?.classList.add('hidden');
    };

    window.setFlipVideoRatio = function(r) {
      if (flipVideoIsRecording) return;
      flipVideoRatio = r;
      updateFlipVideoControlsUI();
      setupFlipVideoCanvasSize();
    };

    window.setFlipVideoTheme = function(t) {
      if (flipVideoIsRecording) return;
      flipVideoTheme = t;
      updateFlipVideoControlsUI();
    };

    function updateFlipVideoControlsUI() {
      const b916 = document.getElementById('fvRatio916');
      const b11 = document.getElementById('fvRatio11');
      if (b916) b916.className = `py-2 px-2 rounded-xl border-2 border-cheki-dark text-xs font-black transition ${flipVideoRatio === '9:16' ? 'bg-cheki-accent text-white shadow' : 'bg-zinc-100 text-zinc-700'}`;
      if (b11) b11.className = `py-2 px-2 rounded-xl border-2 border-cheki-dark text-xs font-black transition ${flipVideoRatio === '1:1' ? 'bg-cheki-accent text-white shadow' : 'bg-zinc-100 text-zinc-700'}`;

      document.querySelectorAll('#fvThemeBtns button').forEach(btn => {
        const active = btn.dataset.fvtheme === flipVideoTheme;
        btn.style.outline = active ? '3px solid #FF5C8A' : 'none';
        btn.style.outlineOffset = '1px';
      });
    }

    function setupFlipVideoCanvasSize() {
      const canvas = document.getElementById('flipVideoPreviewCanvas');
      if (!canvas) return;
      if (flipVideoRatio === '9:16') {
        canvas.width = 720;
        canvas.height = 1280;
      } else {
        canvas.width = 960;
        canvas.height = 960;
      }
    }

    // 繪製單一影格 (tSec: 0 ~ 5.0 秒無縫循環)
    function renderFlipVideoFrame(ctx, w, h, card, frontImg, tSec) {
      const loopDuration = 5.0;
      const t = (tSec % loopDuration);

      // 計算 3D 翻轉角度 (0 -> PI -> 2*PI)
      // 0.0~1.45s: 正面展示 | 1.45~2.15s: 翻去背面 | 2.15~4.15s: 背面展示 | 4.15~4.85s: 翻回正面
      const easeInOut = (p) => p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      let angleRad = 0;
      if (t < 1.45) {
        angleRad = 0;
      } else if (t < 2.15) {
        angleRad = easeInOut((t - 1.45) / 0.70) * Math.PI;
      } else if (t < 4.15) {
        angleRad = Math.PI;
      } else if (t < 4.85) {
        angleRad = Math.PI + easeInOut((t - 4.15) / 0.70) * Math.PI;
      } else {
        angleRad = 0;
      }

      // 1. 繪製動態主題背景
      const cardColor = card.backColor || '#60A5FA';
      const themes = {
        card:  { bg1: '#E0F2FE', bg2: cardColor, dark: false },
        blue:  { bg1: '#DBEAFE', bg2: '#60A5FA', dark: false },
        pink:  { bg1: '#FCE7F3', bg2: '#F472B6', dark: false },
        dark:  { bg1: '#0F172A', bg2: '#1E293B', dark: true },
        white: { bg1: '#FFFDF9', bg2: '#E4E4E7', dark: false }
      };
      const th = themes[flipVideoTheme] || themes.card;

      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, th.bg1);
      grad.addColorStop(1, th.bg2);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // 隨時間緩慢飄移嘅背景波點暗紋
      const dotShift = (t / loopDuration) * 36;
      ctx.fillStyle = th.dark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.42)';
      for (let py = -36 + (dotShift % 36); py < h; py += 36) {
        for (let px = -36 + (dotShift % 36); px < w; px += 36) {
          ctx.beginPath();
          ctx.arc(px, py, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 2. 頂部成員與場地標題卡
      const is916 = w < h;
      const hdrW = w - 68;
      const hdrH = is916 ? 98 : 86;
      const hdrX = 34, hdrY = is916 ? 44 : 28;

      ctx.fillStyle = '#272228';
      drawRoundedRectPath(ctx, hdrX + 5, hdrY + 5, hdrW, hdrH, 24);
      ctx.fill();

      ctx.fillStyle = th.dark ? '#1E293B' : '#FFFFFF';
      drawRoundedRectPath(ctx, hdrX, hdrY, hdrW, hdrH, 24);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#272228';
      ctx.stroke();

      ctx.fillStyle = th.dark ? '#F8FAFC' : '#272228';
      ctx.font = `900 ${is916 ? 30 : 28}px "Zen Maru Gothic", sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.fillText(`👑 ${card.member || 'Cheki'}`, hdrX + 24, hdrY + hdrH * 0.36);

      const subInfo = [card.date ? `📅 ${card.date}` : '', card.locationName ? `📍 ${card.locationName}` : ''].filter(Boolean).join('  ·  ');
      ctx.fillStyle = th.dark ? '#94A3B8' : '#52525B';
      ctx.font = `700 ${is916 ? 18 : 17}px "Zen Maru Gothic", sans-serif`;
      ctx.fillText(subInfo || '✨ 3D Cheki Memory', hdrX + 26, hdrY + hdrH * 0.73);

      // 右上角顯示目前係 FRONT 定 BACK 狀態膠囊
      const cosVal = Math.cos(angleRad);
      const isShowingFront = cosVal >= 0;
      const sideBadge = isShowingFront ? '📸 FRONT 正面' : '💌 BACK 背面';
      ctx.font = '900 16px "Zen Maru Gothic", sans-serif';
      const sbW = ctx.measureText(sideBadge).width + 28;
      const sbX = hdrX + hdrW - sbW - 18;
      const sbY = hdrY + (hdrH - 34) / 2;
      ctx.fillStyle = isShowingFront ? '#2563EB' : '#FF5C8A';
      drawRoundedRectPath(ctx, sbX, sbY, sbW, 34, 17);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.fillText(sideBadge, sbX + sbW / 2, sbY + 18);
      ctx.textAlign = 'left';

      // 3. 計算中央拍立得卡片尺寸與 3D 懸浮縮放
      const cardW = is916 ? 520 : 470;
      const cardH = is916 ? 740 : 668;
      const floatY = Math.sin((t / loopDuration) * Math.PI * 2) * 10;
      const centerX = w / 2;
      const centerY = (hdrY + hdrH) + (h - (hdrY + hdrH) - 60) / 2 + floatY;

      const scaleX = Math.max(0.03, Math.abs(cosVal));
      // 翻轉時輕微放大 (Pop Effect) 增強 3D 立體張力
      const popScale = 1 + Math.sin(angleRad) * 0.06;

      // 先畫底部動態投影
      ctx.save();
      ctx.translate(centerX, centerY + cardH * 0.52);
      ctx.scale(scaleX * popScale, 0.12);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
      ctx.beginPath();
      ctx.arc(0, 0, cardW * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 繪製 3D 翻轉中嘅拍立得本體
      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.scale(scaleX * popScale, popScale);

      // 當卡片側面接近 90 度時，畫出白色卡紙厚度邊緣
      if (scaleX < 0.35) {
        const edgeThickness = Math.round(14 / scaleX);
        ctx.fillStyle = '#E2E8F0';
        drawRoundedRectPath(ctx, -cardW / 2 - edgeThickness / 2, -cardH / 2, cardW + edgeThickness, cardH, 24);
        ctx.fill();
      }

      if (isShowingFront) {
        drawFrontChekiOnCanvas(ctx, frontImg, -cardW / 2, -cardH / 2, cardW, cardH, 0);

        // 加上隨時間流動嘅 3D 閃卡反光帶 (Dynamic Holo Shimmer Sweep)
        const sweepPos = ((t * 0.85) % 1.6) - 0.3;
        const sheenGrad = ctx.createLinearGradient(
          -cardW / 2 + cardW * (sweepPos - 0.25), -cardH / 2,
          -cardW / 2 + cardW * (sweepPos + 0.25), cardH / 2
        );
        sheenGrad.addColorStop(0, 'rgba(255,255,255,0)');
        sheenGrad.addColorStop(0.5, 'rgba(255,255,255,0.34)');
        sheenGrad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sheenGrad;
        drawRoundedRectPath(ctx, -cardW / 2 + 12, -cardH / 2 + 12, cardW - 24, cardH - 24, 16);
        ctx.fill();
      } else {
        drawSimulatedBackCardOnCanvas(ctx, card, -cardW / 2, -cardH / 2, cardW, cardH, 0);
      }
      ctx.restore();

      // 4. 底部個人署名水印
      const nick = (typeof userOshiProfile !== 'undefined' && userOshiProfile.nickname)
        ? userOshiProfile.nickname
        : '✨ ChekiPocket ✨';
      ctx.fillStyle = th.dark ? 'rgba(255,255,255,0.75)' : 'rgba(39,34,40,0.70)';
      ctx.font = '900 18px "Zen Maru Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${nick}  ·  📸 ChekiPocket`, w / 2, h - 26);
      ctx.textAlign = 'left';
    }

    function startFlipVideoPreviewLoop() {
      if (flipVideoPreviewRaf) cancelAnimationFrame(flipVideoPreviewRaf);
      const canvas = document.getElementById('flipVideoPreviewCanvas');
      if (!canvas || !flipVideoCardRef) return;
      const ctx = canvas.getContext('2d');
      const startMs = performance.now();

      function loop(now) {
        if (flipVideoIsRecording) return;
        const modal = document.getElementById('flipVideoModal');
        if (!modal || modal.classList.contains('hidden')) return;
        const elapsedSec = (now - startMs) / 1000;
        renderFlipVideoFrame(ctx, canvas.width, canvas.height, flipVideoCardRef, flipVideoFrontImg, elapsedSec);
        flipVideoPreviewRaf = requestAnimationFrame(loop);
      }
      flipVideoPreviewRaf = requestAnimationFrame(loop);
    }

    function getSupportedVideoMimeType() {
      const candidates = [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4',
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm'
      ];
      if (typeof MediaRecorder === 'undefined') return '';
      for (const mime of candidates) {
        if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(mime)) {
          return mime;
        }
      }
      return '';
    }

    window.startFlipVideoRecording = async function(shareAfterRecord = false) {
      if (flipVideoIsRecording || !flipVideoCardRef) return;
      const canvas = document.getElementById('flipVideoPreviewCanvas');
      if (!canvas || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
        alert('此瀏覽器暫不支援 Canvas 直接錄影，請使用「🖼️ 正背面分享卡」功能！');
        return;
      }

      flipVideoPendingShareFile = null;
      document.getElementById('fvInstantShareReadyBtn')?.classList.add('hidden');
      flipVideoIsRecording = true;
      if (flipVideoPreviewRaf) cancelAnimationFrame(flipVideoPreviewRaf);

      const overlay = document.getElementById('flipVideoRecordOverlay');
      const progText = document.getElementById('flipVideoProgressText');
      const progBar = document.getElementById('flipVideoProgressBar');
      if (overlay) overlay.classList.remove('hidden');

      const mimeType = getSupportedVideoMimeType();
      const isMp4 = mimeType.includes('mp4');
      const ext = isMp4 ? 'mp4' : 'webm';

      const stream = canvas.captureStream(30);
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6000000 })
        : new MediaRecorder(stream);

      const chunks = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = async () => {
        flipVideoIsRecording = false;
        if (overlay) overlay.classList.add('hidden');
        startFlipVideoPreviewLoop();

        const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
        const fileName = `${flipVideoCardRef.member || 'Cheki'}_${flipVideoCardRef.date || ''}_3D翻面短片.${ext}`;

        if (shareAfterRecord && typeof navigator.share === 'function') {
          try {
            const file = new File([blob], fileName, { type: blob.type });
            if (typeof window.safeCanSharePayload !== 'function' || window.safeCanSharePayload({ files: [file] })) {
              await navigator.share({ title: `${flipVideoCardRef.member || 'Cheki'} 3D 翻面短片`, files: [file] });
              return;
            }
          } catch (err) {
            if (err && err.name === 'AbortError') return;
            if (err && err.name === 'NotAllowedError') {
              const readyBtn = document.getElementById('fvInstantShareReadyBtn');
              flipVideoPendingShareFile = new File([blob], fileName, { type: blob.type });
              if (readyBtn) readyBtn.classList.remove('hidden');
              if (typeof window.showChekiToast === 'function') {
                window.showChekiToast('🎬 短片錄製完成！請點綠色按鈕立即彈出分享選單 ✨', 4500);
              }
              return;
            }
          }
        }

        if (window.ChekiNative?.isNative?.()) {
          await window.ChekiNative.exportOrShareFile({ blob, filename: fileName, title: 'ChekiPocket 3D Flip Video' });
          return;
        }
        if (window.ChekiNative?.isNative?.()) {
          await window.ChekiNative.exportOrShareFile({ blob, filename: fileName, title: 'ChekiPocket 3D Flip Video' });
          return;
        }
        if (window.ChekiNative?.isNative?.()) {
          await window.ChekiNative.exportOrShareFile({ blob, filename: fileName, title: 'ChekiPocket 3D Flip Video' });
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 15000);
        if (typeof window.showChekiToast === 'function') {
          window.showChekiToast(`🎬 3D 翻面短片已下載 (${fileName})！`, 3500);
        }
      };

      const ctx = canvas.getContext('2d');
      const durationMs = 5000;
      const startRecMs = performance.now();
      recorder.start(100);

      function recordStep(now) {
        const elapsed = now - startRecMs;
        const pct = Math.min(100, Math.round((elapsed / durationMs) * 100));
        if (progText) progText.textContent = `🔴 正在合成 3D 翻面短片 (${pct}%)...`;
        if (progBar) progBar.style.width = `${pct}%`;

        renderFlipVideoFrame(ctx, canvas.width, canvas.height, flipVideoCardRef, flipVideoFrontImg, elapsed / 1000);

        if (elapsed < durationMs) {
          requestAnimationFrame(recordStep);
        } else {
          recorder.stop();
        }
      }
      requestAnimationFrame(recordStep);
    };

    // -------------------------------------------------------------------------
    // 💫 PART 2：每日「幸運 Cheki 抽卡機 (Daily Lucky Oshi Gacha)」
    // -------------------------------------------------------------------------
    let gachaCurrentCard = null;
    let gachaIsFlipped = false;

    const GACHA_FORTUNES = [
      { luck: '🌟 大吉 · 神番預感', tip: '今日應援運勢爆棚！下一場 Live 極有機會抽中神整理番號 ✨' },
      { luck: '💙 大吉 · 心電感應', tip: '今日與主推默契滿分，特典會對視時記得擺你最鍾意嘅 Pose！' },
      { luck: '🌸 中吉 · 驚喜神回', tip: '幸運物係藍色應援小物，今日適合重溫以前寫落嘅特典會筆記 💌' },
      { luck: '✨ 特吉 · 閃耀回憶', tip: '每一張拍立得都係獨一無二嘅羈絆，今日聽住愛曲心情會超好 🎵' },
      { luck: '🎉 超吉 · 歐氣滿滿', tip: '抽選運與通販運上升中！不妨喺話題備忘記低想講嘅日文吧 💙' }
    ];

    function ensureLuckyGachaModalExists() {
      if (document.getElementById('luckyGachaModal')) return;
      const style = document.createElement('style');
      style.textContent = `
        @keyframes gachaSpinReveal {
          0%   { transform: scale(0.25) rotateY(0deg) translateY(60px); opacity: 0; filter: brightness(2.2); }
          55%  { transform: scale(1.06) rotateY(360deg) translateY(-8px); opacity: 1; filter: brightness(1.3); }
          100% { transform: scale(1) rotateY(360deg) translateY(0px); opacity: 1; filter: brightness(1); }
        }
        .gacha-card-pop {
          animation: gachaSpinReveal 0.68s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
      `;
      document.head.appendChild(style);

      const div = document.createElement('div');
      div.innerHTML = `
        <div id="luckyGachaModal" class="hidden fixed inset-0 z-[116] bg-black/85 flex items-center justify-center p-3 overflow-y-auto">
          <div class="bg-gradient-to-b from-indigo-950 via-slate-900 to-zinc-950 w-full max-w-md rounded-3xl neo-box border-white/40 p-4 space-y-3 text-white max-h-[92vh] overflow-y-auto">
            <div class="flex justify-between items-center border-b border-white/15 pb-2">
              <div class="flex items-center gap-1.5">
                <span class="text-xl cute-float">💫</span>
                <div>
                  <h3 class="font-black text-base text-sky-300 leading-tight">幸運 Cheki 應援抽卡機</h3>
                  <p class="text-[10px] text-zinc-400 font-bold">從珍藏中召喚今日命定拍立得 · 點擊卡面可 3D 翻面 ✨</p>
                </div>
              </div>
              <button type="button" onclick="closeLuckyGachaModal()" class="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white font-black text-sm">✕</button>
            </div>

            <!-- 稀有度與紀念日徽章 -->
            <div class="flex items-center justify-between gap-2 px-1">
              <span id="gachaRarityBadge" class="px-3 py-0.5 rounded-full bg-gradient-to-r from-amber-300 via-pink-300 to-sky-300 text-zinc-950 font-black text-xs shadow">🌈 UR 命定神抽</span>
              <span id="gachaDaysAgoBadge" class="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/20 text-[11px] font-black text-sky-200">💫 回憶計算中...</span>
            </div>

            <!-- 3D 抽卡展示台 -->
            <div class="py-2 flex flex-col items-center justify-center">
              <div id="gachaCardStage" onclick="toggleGachaCardFlip()" class="perspective-1000 cursor-pointer flex items-center justify-center w-full">
                <div id="gachaFlipInner" class="transform-style-3d relative w-56 aspect-[54/86] flex items-center justify-center">
                  <!-- 正面 -->
                  <div class="backface-hidden w-full h-full bg-[#FFFDF9] rounded-2xl p-2 border-2 border-white shadow-[0_0_35px_rgba(56,189,248,0.45)] flex flex-col items-center justify-center cheki-sleeve-holo">
                    <img id="gachaFrontImg" src="" draggable="false" class="max-h-full max-w-full object-contain rounded-lg pointer-events-none">
                  </div>
                  <!-- 背面 -->
                  <div id="gachaBackCard" class="backface-hidden rotate-y-180 absolute inset-0 rounded-2xl p-3.5 flex flex-col justify-between shadow-2xl border-2 border-white/60 chekipocket-back-ruled text-left">
                    <div class="flex justify-between items-center text-[10px] font-black opacity-90 gap-1">
                      <span id="gachaBackDate"></span>
                      <span id="gachaBackLoc" class="truncate"></span>
                    </div>
                    <div id="gachaBackNote" class="my-auto overflow-y-auto max-h-48 no-scrollbar text-xs font-black whitespace-pre-wrap break-words text-center"></div>
                    <div class="text-right text-[11px] font-black pt-1 border-t border-current/25" id="gachaBackMember"></div>
                  </div>
                </div>
              </div>
              <p class="text-[11px] font-bold text-sky-200/80 mt-2">👆 點擊拍立得可 3D 翻面睇背面筆記</p>
            </div>

            <!-- 今日應援運勢籤盒 -->
            <div class="rounded-2xl bg-white/10 border border-white/20 p-3 space-y-1">
              <div class="flex items-center justify-between">
                <span id="gachaCardTitle" class="font-black text-sm text-white truncate">👑 Lucky Memory</span>
                <span id="gachaFortuneTitle" class="text-xs font-black text-amber-300">🌟 大吉</span>
              </div>
              <p id="gachaFortuneTip" class="text-[11px] font-bold text-zinc-200 leading-relaxed"></p>
            </div>

            <!-- 底部操作按鈕 -->
            <div class="grid grid-cols-3 gap-2 pt-1">
              <button type="button" onclick="drawLuckyGachaCard(true)" class="py-2.5 px-2 rounded-2xl bg-gradient-to-r from-amber-300 to-pink-400 text-zinc-950 neo-btn font-black text-xs flex items-center justify-center gap-1 active:scale-95">
                🎰 再抽一張
              </button>
              <button type="button" onclick="openGachaCardInInspect()" class="py-2.5 px-2 rounded-2xl bg-white/15 hover:bg-white/25 border border-white/30 text-white font-black text-xs flex items-center justify-center gap-1 active:scale-95">
                🔍 查看大圖
              </button>
              <button type="button" onclick="openGachaCardInFlipVideo()" class="py-2.5 px-2 rounded-2xl bg-sky-400 text-zinc-950 neo-btn font-black text-xs flex items-center justify-center gap-1 active:scale-95">
                🎬 拍3D短片
              </button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(div);
    }

    window.openLuckyGachaModal = function(forceRandom = false) {
      if (!cards || cards.length === 0) {
        alert('目前尚無拍立得相片，快先新增第一張 Cheki 吧！');
        return;
      }
      ensureLuckyGachaModalExists();
      document.getElementById('luckyGachaModal').classList.remove('hidden');
      window.drawLuckyGachaCard(forceRandom);
    };

    window.closeLuckyGachaModal = function() {
      document.getElementById('luckyGachaModal')?.classList.add('hidden');
    };

    window.drawLuckyGachaCard = function(forceRandom = true) {
      if (!cards || cards.length === 0) return;
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(18);

      const pool = (currentTab === 'binder' && typeof getFilteredCards === 'function' && getFilteredCards().length > 0)
        ? getFilteredCards()
        : cards;

      let picked = null;
      const todayKey = getLocalDateISO();
      const savedDailyId = localStorage.getItem('cheki_daily_gacha_' + todayKey);

      if (!forceRandom && savedDailyId) {
        picked = cards.find(c => String(c.id) === String(savedDailyId));
      }
      if (!picked) {
        // 若抽多於一次，盡量抽唔同嘅相片
        const candidates = pool.length > 1 && gachaCurrentCard
          ? pool.filter(c => c.id !== gachaCurrentCard.id)
          : pool;
        picked = candidates[Math.floor(Math.random() * candidates.length)] || pool[0];
        if (!savedDailyId) {
          try { localStorage.setItem('cheki_daily_gacha_' + todayKey, String(picked.id)); } catch (_) {}
        }
      }

      gachaCurrentCard = picked;
      gachaIsFlipped = false;

      const flipInner = document.getElementById('gachaFlipInner');
      if (flipInner) flipInner.classList.remove('rotate-y-180');

      const stage = document.getElementById('gachaCardStage');
      if (stage) {
        stage.classList.remove('gacha-card-pop');
        void stage.offsetWidth;
        stage.classList.add('gacha-card-pop');
      }

      // 填充正背面內容
      const gachaImgEl = document.getElementById('gachaFrontImg');
      if (gachaImgEl) {
        gachaImgEl.dataset.cardId = String(picked.id);
        gachaImgEl.src = picked.image || (typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(picked) : '');
        if (!picked.image && picked.hasExternalImage && typeof window.getCardFullImage === 'function') {
          window.getCardFullImage(picked).then((fullImg) => {
            if (fullImg && gachaImgEl.dataset.cardId === String(picked.id)) {
              gachaImgEl.src = fullImg;
            }
          });
        }
      }
      document.getElementById('gachaBackDate').textContent = picked.date ? `📅 ${picked.date}` : '';
      document.getElementById('gachaBackLoc').textContent = picked.locationName ? `📍 ${picked.locationName}` : '';
      document.getElementById('gachaBackNote').textContent = picked.note || `✨ ${picked.member || 'Cheki'} 珍貴回憶 ✨`;
      document.getElementById('gachaBackMember').textContent = `✒️ ${picked.member || ''}`;

      const backCard = document.getElementById('gachaBackCard');
      const bg = picked.backColor || '#60A5FA';
      if (backCard) {
        backCard.style.backgroundColor = bg;
        backCard.style.color = typeof getContrastTextColor === 'function' ? getContrastTextColor(bg) : '#FFFFFF';
      }

      // 判定稀有度標籤
      const tags = Array.isArray(picked.chekiTags) ? picked.chekiTags : [];
      const rarityEl = document.getElementById('gachaRarityBadge');
      if (rarityEl) {
        if (picked.fav) {
          rarityEl.textContent = '🌈 UR 最愛命定神抽';
        } else if (tags.includes('signed')) {
          rarityEl.textContent = '✨ SSR 親筆簽名神抽';
        } else {
          rarityEl.textContent = '💙 SR 心動應援回憶';
        }
      }

      // 計算距離拍攝當日過咗幾多日
      const daysEl = document.getElementById('gachaDaysAgoBadge');
      if (daysEl) {
        if (picked.date && /^\d{4}-\d{2}-\d{2}$/.test(picked.date)) {
          const diff = Math.max(0, Math.floor((Date.now() - new Date(picked.date + 'T00:00:00').getTime()) / (1000 * 60 * 60 * 24)));
          daysEl.textContent = diff === 0 ? '🎉 今日最新拍攝！' : `🕰️ 距離拍攝已 ${diff} 日`;
        } else {
          daysEl.textContent = '💫 永恆應援珍藏';
        }
      }

      // 隨機抽出今日應援運勢籤
      const fortune = GACHA_FORTUNES[Math.floor(Math.random() * GACHA_FORTUNES.length)];
      document.getElementById('gachaCardTitle').textContent = `👑 ${picked.member || '未命名'} ${picked.date ? `(${picked.date})` : ''}`;
      document.getElementById('gachaFortuneTitle').textContent = fortune.luck;
      document.getElementById('gachaFortuneTip').textContent = fortune.tip;

      if (typeof window.fireCheerConfetti === 'function') {
        window.fireCheerConfetti();
      }
    };

    window.toggleGachaCardFlip = function() {
      gachaIsFlipped = !gachaIsFlipped;
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic(8);
      document.getElementById('gachaFlipInner')?.classList.toggle('rotate-y-180', gachaIsFlipped);
    };

    window.openGachaCardInInspect = function() {
      if (!gachaCurrentCard) return;
      const id = gachaCurrentCard.id;
      closeLuckyGachaModal();
      openInspectModal(id);
    };

    window.openGachaCardInFlipVideo = function() {
      if (!gachaCurrentCard) return;
      const id = gachaCurrentCard.id;
      closeLuckyGachaModal();
      window.openFlipVideoModal(id);
    };

    // -------------------------------------------------------------------------
    // 🚀 初始化掛載：整合大圖底部 3 掣列 ＋ 頂部「💫 抽卡機」快捷掣
    // -------------------------------------------------------------------------
    function initFlipVideoAndLuckyGachaPlugin() {
      ensureFlipVideoModalExists();
      ensureLuckyGachaModalExists();

      // 1. 將卡冊「🎲 隨機抽」直接升級為打開「💫 幸運 Cheki 抽卡機」
      window.openRandomChekiInspect = function() {
        window.openLuckyGachaModal(true);
      };

      // 2. 在頂部 Header 加入「💫 抽卡」快捷按鈕
      const topThemeBtn = document.getElementById('topOshiThemeBtn') || document.getElementById('topSearchBtn');
      if (topThemeBtn && topThemeBtn.parentElement && !document.getElementById('topLuckyGachaBtn')) {
        const gachaBtn = document.createElement('button');
        gachaBtn.type = 'button';
        gachaBtn.id = 'topLuckyGachaBtn';
        gachaBtn.onclick = () => window.openLuckyGachaModal(false);
        gachaBtn.className = 'w-9 h-9 rounded-2xl bg-gradient-to-br from-amber-200 via-pink-200 to-sky-200 neo-btn flex items-center justify-center text-base shrink-0';
        gachaBtn.title = '每日幸運 Cheki 抽卡機';
        gachaBtn.textContent = '💫';
        topThemeBtn.parentElement.insertBefore(gachaBtn, topThemeBtn);
      }

      // 3. 在大圖檢視 (#inspectModal) 底部加入「🎬 3D翻面片」按鈕（組成 3 格快捷列）
      const scBtn = document.getElementById('openShowcaseModalBtn');
      const exportBtn = document.querySelector('#inspectModal button[onclick="exportInspectImage()"]');
      const bottomRow = scBtn?.parentElement;

      if (bottomRow && exportBtn && scBtn && !document.getElementById('openFlipVideoModalBtn')) {
        bottomRow.className = 'grid grid-cols-3 gap-1.5 w-full shrink-0 z-30';
        exportBtn.innerHTML = '📥 原畫質圖';
        scBtn.innerHTML = '🖼️ 正背同框';

        const fvBtn = document.createElement('button');
        fvBtn.type = 'button';
        fvBtn.id = 'openFlipVideoModalBtn';
        fvBtn.onclick = () => window.openFlipVideoModal();
        fvBtn.className = 'w-full py-2.5 rounded-2xl bg-gradient-to-r from-indigo-500 via-blue-500 to-sky-400 text-white font-black text-xs neo-box flex items-center justify-center gap-1 active:scale-95 transition';
        fvBtn.innerHTML = '🎬 3D翻面片';
        bottomRow.appendChild(fvBtn);
      }
    }

    window.ChekiBootstrap.register('flipVideoAndLuckyGacha', 650, initFlipVideoAndLuckyGachaPlugin);
