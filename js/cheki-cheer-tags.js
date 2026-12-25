  // --- 應援倒數計時器 & 話題清單獨立邏輯 ---
  let cheerEvents = [
    {
      id: 1,
      title: '週末 Live 應援倒數',
      idol: '',
      date: '2027-01-15',
      location: 'Livehouse',
      icon: '🎤',
      active: true
    }
  ];

  let cheerTopics = [
    { id: 101, text: '今日のライブ最高だったよ！✨ (今天的演出超棒！)', done: false },
    { id: 102, text: '🫶 一齊影愛心 Pose / 犬のポーズ 🐶', done: false }
  ];

  let selectedCdIcon = '✈️';

  // 將頂部倒數橫幅自動移到 Header 正下方
function switchCheerModalTab(mode) {
    const heroCard = document.getElementById('heroCountdownCard');
    const formBox = document.getElementById('addEventFormBox');
    const eventsList = document.getElementById('countdownEventsList');
    const eventsWrapper = eventsList ? eventsList.parentElement : null;
    const topicsList = document.getElementById('talkTopicsList');
    const topicsWrapper = topicsList ? topicsList.parentElement : null;

    const tabCdBtn = document.getElementById('tabBtnCountdown');
    const tabMemoBtn = document.getElementById('tabBtnMemo');
    const modalTitle = document.getElementById('cheerModalMainTitle');
    const modalSub = document.getElementById('cheerModalSubTitle');
    const modalIcon = document.getElementById('cheerModalMainIcon');

    // 加大兩個清單的可視高度，唔再迫埋一齊
    if (eventsList) {
      eventsList.classList.remove('max-h-36');
      eventsList.classList.add('max-h-72');
    }
    if (topicsList) {
      topicsList.classList.remove('max-h-48');
      topicsList.classList.add('max-h-80');
    }

    if (mode === 'memo') {
      if (heroCard) heroCard.classList.add('hidden');
      if (formBox) formBox.classList.add('hidden');
      if (eventsWrapper) eventsWrapper.classList.add('hidden');
      if (topicsWrapper) topicsWrapper.classList.remove('hidden');

      if (modalIcon) modalIcon.textContent = '💌';
      if (modalTitle) modalTitle.textContent = '特典會話題 & Pose 備忘錄';
      if (modalSub) modalSub.textContent = '預先記低想同偶像講嘅日文與大字報 ✨';

      if (tabCdBtn) tabCdBtn.className = 'flex-1 py-2 rounded-xl bg-white border-2 border-cheki-dark text-xs font-black text-zinc-500 transition';
      if (tabMemoBtn) tabMemoBtn.className = 'flex-1 py-2 rounded-xl bg-cheki-accent text-white neo-btn text-xs font-black transition';
    } else {
      if (heroCard) heroCard.classList.remove('hidden');
      if (eventsWrapper) eventsWrapper.classList.remove('hidden');
      if (topicsWrapper) topicsWrapper.classList.add('hidden');

      if (modalIcon) modalIcon.textContent = '⏳';
      if (modalTitle) modalTitle.textContent = '應援倒數計時器';
      if (modalSub) modalSub.textContent = '記錄下一場 Live 與見面日倒數 ✨';

      if (tabCdBtn) tabCdBtn.className = 'flex-1 py-2 rounded-xl bg-blue-500 text-white neo-btn text-xs font-black transition';
      if (tabMemoBtn) tabMemoBtn.className = 'flex-1 py-2 rounded-xl bg-white border-2 border-cheki-dark text-xs font-black text-zinc-500 transition';
    }
  }

  function openCheerModalWithMode(mode) {
    if (typeof updateCountdownDisplays === 'function') updateCountdownDisplays();
    switchCheerModalTab(mode || 'countdown');
    document.getElementById('countdownModal')?.classList.remove('hidden');
  }

  function mountCountdownBannerPosition() {
    const banner = document.getElementById('cuteCountdownBanner');
    if (banner) banner.remove();

    const modalBox = document.querySelector('#countdownModal > div');
    const heroCard = document.getElementById('heroCountdownCard');
    if (modalBox && heroCard && !document.getElementById('cheerModeTabs')) {
      const headerRow = modalBox.firstElementChild;
      if (headerRow) {
        const iconEl = headerRow.querySelector('.cute-float');
        const titleEl = headerRow.querySelector('h3');
        const subEl = headerRow.querySelector('p');
        if (iconEl) iconEl.id = 'cheerModalMainIcon';
        if (titleEl) titleEl.id = 'cheerModalMainTitle';
        if (subEl) subEl.id = 'cheerModalSubTitle';
      }

      const tabsBar = document.createElement('div');
      tabsBar.id = 'cheerModeTabs';
      tabsBar.className = 'flex gap-2 bg-pink-100/70 p-1.5 rounded-2xl border-2 border-cheki-dark';
      tabsBar.innerHTML = `
        <button type="button" id="tabBtnCountdown" onclick="switchCheerModalTab('countdown')" class="flex-1 py-2 rounded-xl bg-blue-500 text-white neo-btn text-xs font-black transition">
          ⏳ 應援倒數計時
        </button>
        <button type="button" id="tabBtnMemo" onclick="switchCheerModalTab('memo')" class="flex-1 py-2 rounded-xl bg-white border-2 border-cheki-dark text-xs font-black text-zinc-500 transition">
          💌 話題 & Pose 備忘
        </button>
      `;
      modalBox.insertBefore(tabsBar, heroCard);
    }
    switchCheerModalTab('countdown');
  }
  function loadCheerDataFromDB() {
    if (!db) {
      updateCountdownDisplays();
      return;
    }
    try {
      const tx = db.transaction('meta', 'readonly');
      const store = tx.objectStore('meta');
      const evReq = store.get('cheerEvents');
      const tpReq = store.get('cheerTopics');
      tx.oncomplete = () => {
        if (evReq.result && Array.isArray(evReq.result.value) && evReq.result.value.length > 0) {
          cheerEvents = evReq.result.value;
        }
        if (tpReq.result && Array.isArray(tpReq.result.value)) {
          cheerTopics = tpReq.result.value;
        }
        updateCountdownDisplays();
      };
      tx.onerror = () => {
        console.warn('[ChekiPocket DB] loadCheerDataFromDB error', tx.error);
        updateCountdownDisplays();
      };
      tx.onabort = () => {
        console.warn('[ChekiPocket DB] loadCheerDataFromDB abort', tx.error);
        updateCountdownDisplays();
      };
    } catch (err) {
      if (err?.name === 'InvalidStateError') db = null;
      updateCountdownDisplays();
    }
  }

  function saveCheerDataToDB() {
    if (typeof window.runMainDbTx === 'function') {
      window.runMainDbTx('meta', 'readwrite', (tx) => {
        const store = tx.objectStore('meta');
        store.put({ key: 'cheerEvents', value: cheerEvents });
        store.put({ key: 'cheerTopics', value: cheerTopics });
      }, { actionLabel: '儲存應援倒數與話題' });
    } else if (db) {
      try {
        const tx = db.transaction('meta', 'readwrite');
        const store = tx.objectStore('meta');
        store.put({ key: 'cheerEvents', value: cheerEvents });
        store.put({ key: 'cheerTopics', value: cheerTopics });
        tx.onerror = () => window.reportIndexedDBError?.(tx.error, '儲存應援倒數與話題');
        tx.onabort = () => window.reportIndexedDBError?.(tx.error, '儲存應援倒數與話題');
      } catch (err) {
        if (err?.name === 'InvalidStateError') db = null;
        window.reportIndexedDBError?.(err, '儲存應援倒數與話題');
      }
    }
  }

  function getActiveCheerEvent() {
    let act = cheerEvents.find(e => e.active);
    if (!act && cheerEvents.length > 0) {
      cheerEvents[0].active = true;
      act = cheerEvents[0];
    }
    return act;
  }

  function calculateTimeRemaining(dateStr) {
    if (!dateStr) return { days: 0, hours: 0, mins: 0, calendarDays: 0, isToday: false, isPast: false };
    const now = new Date();
    const m = String(dateStr).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    const target = m
      ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 10, 0, 0)
      : new Date(`${dateStr}T10:00:00`);
    if (Number.isNaN(target.getTime())) return { days: 0, hours: 0, mins: 0, calendarDays: 0, isToday: false, isPast: false };

    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const targetDayStart = new Date(target.getFullYear(), target.getMonth(), target.getDate());

    const diffDaysCalendar = Math.round((targetDayStart - todayStart) / (1000 * 60 * 60 * 24));
    if (diffDaysCalendar === 0) {
      return { days: 0, hours: 0, mins: 0, calendarDays: 0, isToday: true, isPast: false };
    }
    if (diffDaysCalendar < 0) {
      return { days: Math.abs(diffDaysCalendar), hours: 0, mins: 0, calendarDays: Math.abs(diffDaysCalendar), isToday: false, isPast: true };
    }

    const diffMs = Math.max(0, target.getTime() - now.getTime());
    const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diffMs / (1000 * 60 * 60)) % 24);
    const mins = Math.floor((diffMs / 1000 / 60) % 60);
    return { days, hours, mins, calendarDays: diffDaysCalendar, isToday: false, isPast: false };
  }

  function updateCountdownDisplays() {
    const activeEv = getActiveCheerEvent();
    const heroIdol = document.getElementById('heroIdolTag');
    const heroName = document.getElementById('heroEventName');
    const heroMeta = document.getElementById('heroEventMeta');
    const dNum = document.getElementById('heroDaysNum');
    const hNum = document.getElementById('heroHoursNum');
    const mNum = document.getElementById('heroMinsNum');

    if (!activeEv) {
      if (heroIdol) heroIdol.textContent = '💙 應援行程';
      if (heroName) heroName.textContent = '尚無應援行程';
      if (heroMeta) heroMeta.textContent = '請點右上角「+ 新增行程」建立倒數';
      if (dNum) dNum.textContent = '-';
      if (hNum) hNum.textContent = '-';
      if (mNum) mNum.textContent = '-';
    } else {
      const rem = calculateTimeRemaining(activeEv.date);
      if (heroIdol) heroIdol.textContent = `${activeEv.icon || '💙'} ${activeEv.idol || '應援行程'}`;
      if (heroName) heroName.textContent = activeEv.title;
      if (heroMeta) heroMeta.textContent = `📅 ${activeEv.date} ${activeEv.location ? '· 📍 ' + activeEv.location : ''}`;
      if (dNum) dNum.textContent = rem.isToday ? '🎉' : rem.days;
      if (hNum) hNum.textContent = rem.isToday ? '當' : rem.hours;
      if (mNum) mNum.textContent = rem.isToday ? '日' : rem.mins;
    }

    renderCountdownEventsList();
    renderTalkTopicsList();
  }

  let editingCheerEventId = null;

  function renderCountdownEventsList() {
    const box = document.getElementById('countdownEventsList');
    if (!box) return;
    if (cheerEvents.length === 0) {
      box.innerHTML = `<p class="text-center py-3 text-xs text-zinc-400 font-bold">尚無倒數行程，請點上方「+ 新增行程」✨</p>`;
      return;
    }
    box.innerHTML = cheerEvents.map(ev => {
      const rem = calculateTimeRemaining(ev.date);
      const statusText = rem.isToday ? '🎉 今日！' : (rem.isPast ? `已過 ${rem.days} 日` : (rem.days > 0 ? `仲有 ${rem.days} 日` : `仲有 ${Math.max(1, rem.hours)} 小時`));
      const evId = Number(ev.id) || 0;
      return `
        <div onclick="setActiveCheerEvent(${evId})" class="p-2 rounded-2xl border-2 border-cheki-dark flex items-center justify-between gap-2 cursor-pointer transition ${ev.active ? 'bg-sky-100 shadow-sm' : 'bg-white opacity-85'}">
          <div class="flex items-center gap-2 min-w-0">
            <span class="text-lg shrink-0">${escHtml(ev.icon || '✈️')}</span>
            <div class="min-w-0">
              <p class="font-black text-xs truncate">${escHtml(ev.title)} <span class="text-[10px] text-blue-600">(${escHtml(ev.idol || '')})</span></p>
              <p class="text-[10px] text-zinc-500 font-bold truncate">📅 ${escHtml(ev.date)} ${ev.location ? '· 📍 ' + escHtml(ev.location) : ''}</p>
            </div>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <span class="px-2 py-0.5 rounded-full bg-white border border-cheki-dark text-[10px] font-black text-cheki-accent">${statusText}</span>
            <button type="button" onclick="event.stopPropagation();editCheerEvent(${evId})" class="w-7 h-7 rounded-lg bg-amber-100 hover:bg-amber-200 border border-cheki-dark text-xs flex items-center justify-center active:scale-90" title="修改行程">✏️</button>
            <button type="button" onclick="event.stopPropagation();deleteCheerEvent(${evId})" class="w-7 h-7 rounded-lg bg-rose-100 hover:bg-rose-200 border border-cheki-dark text-xs flex items-center justify-center active:scale-90" title="刪除行程">🗑️</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function setActiveCheerEvent(id) {
    cheerEvents.forEach(e => { e.active = (e.id === id); });
    saveCheerDataToDB();
    updateCountdownDisplays();
  }

  function editCheerEvent(id) {
    const ev = cheerEvents.find(e => e.id === id);
    if (!ev) return;
    editingCheerEventId = id;
    const box = document.getElementById('addEventFormBox');
    if (box) box.classList.remove('hidden');

    if (document.getElementById('cdTitleInput')) document.getElementById('cdTitleInput').value = ev.title || '';
    if (document.getElementById('cdIdolInput')) document.getElementById('cdIdolInput').value = ev.idol || '';
    if (document.getElementById('cdDateInput')) document.getElementById('cdDateInput').value = ev.date || '';
    if (document.getElementById('cdLocInput')) document.getElementById('cdLocInput').value = ev.location || '';
    selectCdIcon(ev.icon || '✈️');
    document.getElementById('cdTitleInput')?.focus();
  }

  function deleteCheerEvent(id) {
    if (!confirm('確定要刪除這個倒數行程嗎？')) return;
    cheerEvents = cheerEvents.filter(e => e.id !== id);
    if (cheerEvents.length > 0 && !cheerEvents.some(e => e.active)) {
      cheerEvents[0].active = true;
    }
    if (editingCheerEventId === id) {
      toggleAddEventForm(false);
    }
    saveCheerDataToDB();
    updateCountdownDisplays();
  }

  function toggleAddEventForm(forceState) {
    const box = document.getElementById('addEventFormBox');
    if (!box) return;
    const show = typeof forceState === 'boolean' ? forceState : box.classList.contains('hidden');
    box.classList.toggle('hidden', !show);
    if (show) {
      editingCheerEventId = null;
      if (document.getElementById('cdTitleInput')) document.getElementById('cdTitleInput').value = '';
      if (document.getElementById('cdIdolInput')) document.getElementById('cdIdolInput').value = (typeof userOshiProfile !== 'undefined' && userOshiProfile?.defaultOshi) || '';
      if (document.getElementById('cdDateInput')) document.getElementById('cdDateInput').value = getLocalDateISO();
      if (document.getElementById('cdLocInput')) document.getElementById('cdLocInput').value = '';
      selectCdIcon('✈️');
    } else {
      editingCheerEventId = null;
    }
  }

  function selectCdIcon(ic) {
    selectedCdIcon = ic;
    document.querySelectorAll('.cd-icon-btn').forEach(btn => {
      btn.classList.toggle('bg-sky-100', btn.dataset.icon === ic);
      btn.classList.toggle('bg-white', btn.dataset.icon !== ic);
    });
  }

  function saveCountdownEvent() {
    const title = (document.getElementById('cdTitleInput')?.value || '').trim();
    const idol = (document.getElementById('cdIdolInput')?.value || '').trim() || (typeof userOshiProfile !== 'undefined' && userOshiProfile?.defaultOshi) || (typeof window.t === 'function' ? window.t('binder.unnamed') : '未命名');
    const date = document.getElementById('cdDateInput')?.value;
    const location = (document.getElementById('cdLocInput')?.value || '').trim();

    if (!title || !date) {
      alert('請輸入活動名稱與日期！');
      return;
    }

    if (editingCheerEventId !== null) {
      const idx = cheerEvents.findIndex(e => e.id === editingCheerEventId);
      if (idx > -1) {
        cheerEvents[idx] = {
          ...cheerEvents[idx],
          title,
          idol,
          date,
          location,
          icon: selectedCdIcon || '✈️'
        };
      }
      editingCheerEventId = null;
    } else {
      cheerEvents.forEach(e => { e.active = false; });
      cheerEvents.unshift({
        id: Date.now(),
        title,
        idol,
        date,
        location,
        icon: selectedCdIcon || '✈️',
        active: true
      });
    }

    if (document.getElementById('cdTitleInput')) document.getElementById('cdTitleInput').value = '';
    if (document.getElementById('cdLocInput')) document.getElementById('cdLocInput').value = '';
    toggleAddEventForm(false);
    saveCheerDataToDB();
    updateCountdownDisplays();
  }

  // --- 特典會話題 & 全螢幕大字報功能 ---
  function renderTalkTopicsList() {
    const box = document.getElementById('talkTopicsList');
    if (!box) return;
    if (cheerTopics.length === 0) {
      box.innerHTML = `<p class="text-center py-4 text-xs text-zinc-400 font-bold">尚無話題，快加入下次見面想講嘅日文或 Pose 吧！</p>`;
      return;
    }
    box.innerHTML = cheerTopics.map(t => `
      <div class="p-2 rounded-xl border-2 border-cheki-dark flex items-center justify-between gap-2 ${t.done ? 'bg-zinc-100 opacity-65' : 'bg-pink-50/50'}">
        <label class="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
          <input type="checkbox" ${t.done ? 'checked' : ''} onchange="toggleTalkTopicDone(${Number(t.id) || 0})" class="w-4 h-4 accent-pink-500 shrink-0">
          <span class="text-xs font-bold break-words ${t.done ? 'line-through text-zinc-400' : 'text-cheki-dark'}">${escHtml(t.text)}</span>
        </label>
        <div class="flex items-center gap-1 shrink-0">
          <button onclick="openFlashcardModal('${escJsAttr(t.text)}')" class="px-2 py-1 rounded-lg bg-amber-200 border border-cheki-dark text-[10px] font-black flex items-center gap-0.5 active:scale-95" title="全螢幕放大俾偶像睇">
            📢 大字報
          </button>
          <button onclick="deleteTalkTopic(${Number(t.id) || 0})" class="w-6 h-6 rounded-lg bg-white border border-zinc-300 text-xs flex items-center justify-center">✕</button>
        </div>
      </div>
    `).join('');
  }

  function quickFillTopic(text) {
    const inp = document.getElementById('newTopicInput');
    if (inp) {
      inp.value = text;
      addTalkTopic();
    }
  }

  function addTalkTopic() {
    const inp = document.getElementById('newTopicInput');
    const text = (inp?.value || '').trim();
    if (!text) return;
    cheerTopics.unshift({ id: Date.now(), text, done: false });
    inp.value = '';
    saveCheerDataToDB();
    renderTalkTopicsList();
  }

  function toggleTalkTopicDone(id) {
    const item = cheerTopics.find(t => t.id === id);
    if (item) {
      item.done = !item.done;
      saveCheerDataToDB();
      renderTalkTopicsList();
    }
  }

  function deleteTalkTopic(id) {
    cheerTopics = cheerTopics.filter(t => t.id !== id);
    saveCheerDataToDB();
    renderTalkTopicsList();
  }

  function openCountdownModal() {
    updateCountdownDisplays();
    document.getElementById('countdownModal').classList.remove('hidden');
  }

  function closeCountdownModal() {
    document.getElementById('countdownModal').classList.add('hidden');
  }

  function openFlashcardModal(text) {
    document.getElementById('flashcardMainText').textContent = text;
    document.getElementById('flashcardModal').classList.remove('hidden');
  }

  function closeFlashcardModal() {
    document.getElementById('flashcardModal').classList.add('hidden');
  }

  // 自動啟動倒數計時與掛載橫幅
  window.ChekiBootstrap.register('cheerCountdownBanner', 150, () => {
    mountCountdownBannerPosition();
    setInterval(updateCountdownDisplays, 30000);
  });
  window.ChekiBootstrap.onDbReady(() => {
    loadCheerDataFromDB();
  });
 // =========================================================================
    // 🏷️ 極簡版「有簽名/無簽名 & 雙人/單人」標籤系統 (零畫面干擾外掛)
    // =========================================================================
   // =========================================================================
    // 🏷️ 極簡版「預設 + 自訂標籤 & 舊 Cheki 批次加標籤」系統
    // =========================================================================
    const DEFAULT_CHEKI_TAGS = [
      { id: 'signed', label: '✍️ 有簽名', group: 'sign', isDefault: true },
      { id: 'unsigned', label: '📷 無簽名', group: 'sign', isDefault: true },
      { id: '2shot', label: '👫 雙人 2S', group: 'shot', isDefault: true },
      { id: 'solo', label: '👤 單人 Solo', group: 'shot', isDefault: true }
    ];
    let customChekiTags = [];
    let editingChekiTags = new Set();
    let selectedTagFilter = 'ALL';

    // 批次為舊 Cheki 加標籤狀態
    let batchTagCurrentId = 'signed';
    let batchTagSelectedCardIds = new Set();

    function getAllChekiTagOptions() {
      const tr = typeof window.t === 'function' ? window.t : null;
      const localizedDefaults = DEFAULT_CHEKI_TAGS.map(tag => ({
        ...tag,
        label: tr ? tr(`tag.${tag.id}`) : tag.label
      }));
      return [...localizedDefaults, ...customChekiTags];
    }

    function loadCustomTagsFromDB() {
      if (!db) return;
      try {
        const tx = db.transaction('meta', 'readonly');
        const req = tx.objectStore('meta').get('customChekiTags');
        tx.oncomplete = () => {
          if (req.result && Array.isArray(req.result.value)) {
            customChekiTags = req.result.value;
          }
        };
        tx.onerror = () => console.warn('[ChekiPocket DB] loadCustomTagsFromDB error', tx.error);
        tx.onabort = () => console.warn('[ChekiPocket DB] loadCustomTagsFromDB abort', tx.error);
      } catch (err) {
        if (err?.name === 'InvalidStateError') db = null;
      }
    }

    function saveCustomTagsToDB() {
      if (typeof window.runMainDbTx === 'function') {
        window.runMainDbTx('meta', 'readwrite', (tx) => {
          tx.objectStore('meta').put({ key: 'customChekiTags', value: customChekiTags });
        }, { actionLabel: '儲存自訂標籤' });
      } else if (db) {
        try {
          const tx = db.transaction('meta', 'readwrite');
          tx.objectStore('meta').put({ key: 'customChekiTags', value: customChekiTags });
          tx.onerror = () => window.reportIndexedDBError?.(tx.error, '儲存自訂標籤');
          tx.onabort = () => window.reportIndexedDBError?.(tx.error, '儲存自訂標籤');
        } catch (err) {
          if (err?.name === 'InvalidStateError') db = null;
          window.reportIndexedDBError?.(err, '儲存自訂標籤');
        }
      }
    }

    function renderEditChekiTagPills() {
      let box = document.getElementById('editChekiTagPillsBox');
      if (!box) {
        const memberInput = document.getElementById('cardMemberInput');
        if (!memberInput || !memberInput.parentElement) return;
        box = document.createElement('div');
        box.id = 'editChekiTagPillsBox';
        box.className = 'flex items-center gap-1.5 pt-2 flex-wrap';
        memberInput.parentElement.appendChild(box);
      }

      const allOpts = getAllChekiTagOptions();
      const pillsHtml = allOpts.map(t => {
        const active = editingChekiTags.has(t.id);
        return `
          <button type="button" onclick="toggleEditChekiTag('${escJsAttr(t.id)}', '${escJsAttr(t.group)}')" class="px-2.5 py-1 rounded-full text-[11px] font-black border-2 border-cheki-dark transition active:scale-95 ${active ? 'bg-blue-500 text-white shadow-sm' : 'bg-white text-zinc-600'}">
            ${escHtml(t.label)}
          </button>
        `;
      }).join('');

      box.innerHTML = `
        <span class="text-[10px] font-black text-zinc-500 shrink-0">🏷️ 類型:</span>
        ${pillsHtml}
        <button type="button" onclick="promptAddCustomChekiTag(false)" class="px-2.5 py-1 rounded-full text-[11px] font-black border-2 border-cheki-dark bg-amber-200 text-cheki-dark active:scale-95">
          + 自訂標籤
        </button>
        <button type="button" onclick="openBatchTagOldChekisModal()" class="px-2.5 py-1 rounded-full text-[11px] font-black border-2 border-cheki-dark bg-pink-100 text-cheki-accent active:scale-95">
          ⚡ 批次加落舊相
        </button>
      `;
    }

    function toggleEditChekiTag(tagId, group) {
      if (editingChekiTags.has(tagId)) {
        editingChekiTags.delete(tagId);
      } else {
        if (group === 'sign' || group === 'shot') {
          getAllChekiTagOptions().filter(t => t.group === group).forEach(t => editingChekiTags.delete(t.id));
        }
        editingChekiTags.add(tagId);
      }
      renderEditChekiTagPills();
    }

    function promptAddCustomChekiTag(fromBatchModal = false) {
      const raw = prompt('✨ 請輸入新自訂標籤名稱（例如：👗 新衣装、✌️ T Pose、🎁 宿題）：');
      if (!raw || !raw.trim()) return;
      const cleanLabel = raw.trim();
      const allOpts = getAllChekiTagOptions();
      const existing = allOpts.find(t => t.label.toLowerCase() === cleanLabel.toLowerCase());

      let targetTagId;
      if (existing) {
        targetTagId = existing.id;
      } else {
        targetTagId = 'custom_' + Date.now();
        const displayLabel = cleanLabel.startsWith('#') || /[\u{1F300}-\u{1FAFF}]/u.test(cleanLabel) ? cleanLabel : `🏷️ ${cleanLabel}`;
        customChekiTags.push({
          id: targetTagId,
          label: displayLabel,
          group: targetTagId,
          isDefault: false
        });
        saveCustomTagsToDB();
      }

      editingChekiTags.add(targetTagId);
      renderEditChekiTagPills();
      if (currentTab === 'binder') renderBinder();

      if (fromBatchModal) {
        selectBatchTagTarget(targetTagId);
      } else if (cards.length > 0) {
        if (confirm(`✅ 已新增標籤「${cleanLabel}」！\n\n要唔要順便打開「舊 Cheki 批次選擇器」，一次過幫以前嘅舊 Cheki 都加埋呢個標籤？`)) {
          openBatchTagOldChekisModal(targetTagId);
        }
      }
    }

    function deleteCustomChekiTag(tagId) {
      const opt = customChekiTags.find(t => t.id === tagId);
      if (!opt) return;
      if (!confirm(`確定要刪除自訂標籤「${opt.label}」嗎？`)) return;
      customChekiTags = customChekiTags.filter(t => t.id !== tagId);
      saveCustomTagsToDB();
      editingChekiTags.delete(tagId);
      if (selectedTagFilter === tagId) selectedTagFilter = 'ALL';

      const dirtyCards = [];
      cards.forEach(c => {
        if (Array.isArray(c.chekiTags) && c.chekiTags.includes(tagId)) {
          c.chekiTags = c.chekiTags.filter(id => id !== tagId);
          dirtyCards.push(c);
        }
      });
      if (dirtyCards.length > 0) {
        if (typeof window.saveCardsBatchToDB === 'function') {
          window.saveCardsBatchToDB(dirtyCards);
        } else {
          dirtyCards.forEach(c => saveCardToDB(c));
        }
      }

      renderEditChekiTagPills();
      if (!document.getElementById('batchTagModal')?.classList.contains('hidden')) {
        selectBatchTagTarget('signed');
      }
      renderCurrentTab();
    }

    // --- ⚡ 批次為舊 Cheki 加標籤視窗 ---
    function ensureBatchTagModalExists() {
      if (document.getElementById('batchTagModal')) return;
      const div = document.createElement('div');
      div.innerHTML = `
        <div id="batchTagModal" class="hidden fixed inset-0 z-[88] bg-black/80 flex items-center justify-center p-3">
          <div class="bg-cheki-surface w-full max-w-md rounded-3xl neo-box p-4 flex flex-col max-h-[90vh]">
            <div class="flex justify-between items-center border-b-2 border-cheki-dark pb-2">
              <div>
                <h3 class="font-black text-base">⚡ 批次為舊 Cheki 加 / 改標籤</h3>
                <p class="text-[10px] text-zinc-500 font-bold">先揀標籤，再點選下方舊相片即可一次過套用！</p>
              </div>
              <button type="button" onclick="closeBatchTagOldChekisModal()" class="w-8 h-8 rounded-full bg-white neo-btn font-black">✕</button>
            </div>

            <div class="my-2 space-y-1.5">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-black text-zinc-700">1️⃣ 選擇要套用的標籤：</span>
                <button type="button" onclick="promptAddCustomChekiTag(true)" class="px-2 py-0.5 rounded-lg bg-amber-200 border border-cheki-dark text-[10px] font-black">+ 新增自訂標籤</button>
              </div>
              <div id="batchTagSelectorPills" class="flex flex-wrap gap-1.5 p-2 rounded-2xl bg-white border-2 border-cheki-dark max-h-28 overflow-y-auto"></div>
            </div>

            <div class="flex items-center justify-between gap-1.5 mb-2">
              <input id="batchTagSearchInput" type="text" placeholder="搜尋偶像名稱或筆記..." oninput="renderBatchTagCardsGrid()" class="flex-1 px-2.5 py-1.5 rounded-xl border-2 border-cheki-dark text-xs font-bold bg-white">
              <button type="button" onclick="batchTagSelectAllVisible(true)" class="px-2.5 py-1.5 rounded-xl bg-blue-100 neo-btn text-[11px] font-black shrink-0">全選</button>
              <button type="button" onclick="batchTagSelectAllVisible(false)" class="px-2 py-1.5 rounded-xl bg-white neo-btn text-[11px] font-black shrink-0">全取消</button>
            </div>

            <div id="batchTagCardsGrid" class="flex-1 overflow-y-auto grid grid-cols-3 gap-2.5 py-1.5 pr-1"></div>

            <div class="pt-3 border-t-2 border-cheki-dark mt-2 flex items-center justify-between gap-2">
              <span id="batchTagSelectedCount" class="text-xs font-black text-blue-600">已勾選 0 張相片</span>
              <button type="button" onclick="saveBatchTagOldChekis()" class="px-5 py-2.5 rounded-2xl bg-cheki-accent text-white font-black text-xs neo-box">💾 套用標籤變更</button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(div);
    }

    function openBatchTagOldChekisModal(defaultTagId) {
      ensureBatchTagModalExists();
      const startTag = defaultTagId || (selectedTagFilter !== 'ALL' ? selectedTagFilter : ([...editingChekiTags][0] || 'signed'));
      document.getElementById('batchTagSearchInput').value = '';
      selectBatchTagTarget(startTag);
      document.getElementById('batchTagModal').classList.remove('hidden');
    }

    function closeBatchTagOldChekisModal() {
      document.getElementById('batchTagModal')?.classList.add('hidden');
    }

    function selectBatchTagTarget(tagId) {
      const allOpts = getAllChekiTagOptions();
      if (!allOpts.some(t => t.id === tagId)) tagId = 'signed';
      batchTagCurrentId = tagId;

      batchTagSelectedCardIds = new Set(
        cards.filter(c => Array.isArray(c.chekiTags) && c.chekiTags.includes(tagId)).map(c => c.id)
      );

      const pillsBox = document.getElementById('batchTagSelectorPills');
      if (pillsBox) {
        pillsBox.innerHTML = allOpts.map(t => {
          const active = t.id === batchTagCurrentId;
          return `
            <div class="inline-flex items-center gap-0.5">
              <button type="button" onclick="selectBatchTagTarget('${escJsAttr(t.id)}')" class="px-2.5 py-1 rounded-full text-[11px] font-black border-2 border-cheki-dark transition ${active ? 'bg-blue-500 text-white shadow-sm' : 'bg-zinc-100 text-zinc-700'}">
                ${escHtml(t.label)}
              </button>
              ${!t.isDefault ? `<button type="button" onclick="deleteCustomChekiTag('${escJsAttr(t.id)}')" class="w-5 h-5 rounded-full bg-rose-100 text-rose-600 border border-rose-300 text-[10px] font-black flex items-center justify-center" title="刪除此自訂標籤">✕</button>` : ''}
            </div>
          `;
        }).join('');
      }

      renderBatchTagCardsGrid();
    }

    function renderBatchTagCardsGrid() {
      const grid = document.getElementById('batchTagCardsGrid');
      if (!grid) return;
      const q = (document.getElementById('batchTagSearchInput')?.value || '').trim();
      const filtered = cards.filter(c => cardMatchesSearchQuery(c, q));

      if (filtered.length === 0) {
        grid.innerHTML = `<div class="col-span-3 text-center py-8 text-xs font-bold text-zinc-400">沒有找到符合的相片</div>`;
      } else {
        grid.innerHTML = filtered.map(c => {
          const isSelected = batchTagSelectedCardIds.has(c.id);
          return `
            <div onclick="toggleBatchTagCardSelection(${Number(c.id) || 0})" class="relative rounded-2xl p-1.5 border-2 cursor-pointer transition flex flex-col items-center ${isSelected ? 'border-blue-500 bg-blue-50/90 shadow-md' : 'border-zinc-200 bg-white opacity-75'}">
              <div class="w-full aspect-[3/4] flex items-center justify-center overflow-hidden rounded-lg bg-zinc-50">
                <img src="${escHtml(typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(c) : (c.image || ''))}" data-thumb-card-id="${escHtml(c.id)}" loading="lazy" decoding="async" draggable="false" class="max-h-full max-w-full object-contain pointer-events-none">
              </div>
              <p class="font-black text-[11px] truncate w-full text-center mt-1">${escHtml(c.member || '未命名')}</p>
              <div class="absolute top-2 right-2 w-6 h-6 rounded-full border-2 border-cheki-dark flex items-center justify-center text-xs font-black ${isSelected ? 'bg-blue-500 text-white' : 'bg-white text-transparent'}">
                ✓
              </div>
            </div>
          `;
        }).join('');
      }

      const curOpt = getAllChekiTagOptions().find(t => t.id === batchTagCurrentId);
      const countEl = document.getElementById('batchTagSelectedCount');
      if (countEl) {
        countEl.textContent = `${curOpt ? curOpt.label : ''}：已勾選 ${batchTagSelectedCardIds.size} 張`;
      }
    }

    function toggleBatchTagCardSelection(cardId) {
      if (batchTagSelectedCardIds.has(cardId)) batchTagSelectedCardIds.delete(cardId);
      else batchTagSelectedCardIds.add(cardId);
      renderBatchTagCardsGrid();
    }

    function batchTagSelectAllVisible(selectAll) {
      const q = (document.getElementById('batchTagSearchInput')?.value || '').trim();
      cards.forEach(c => {
        if (cardMatchesSearchQuery(c, q)) {
          if (selectAll) batchTagSelectedCardIds.add(c.id);
          else batchTagSelectedCardIds.delete(c.id);
        }
      });
      renderBatchTagCardsGrid();
    }

    async function saveBatchTagOldChekis() {
      const curOpt = getAllChekiTagOptions().find(t => t.id === batchTagCurrentId);
      if (!curOpt) return;

      const dirtyCards = [];
      for (const c of cards) {
        const tagSet = new Set(Array.isArray(c.chekiTags) ? c.chekiTags : []);
        const shouldHave = batchTagSelectedCardIds.has(c.id);
        const currentlyHas = tagSet.has(batchTagCurrentId);

        if (shouldHave && !currentlyHas) {
          // 如果係「有簽名/無簽名」或「雙人/單人」，自動移除互斥標籤
          if (curOpt.group === 'sign' || curOpt.group === 'shot') {
            getAllChekiTagOptions().filter(t => t.group === curOpt.group).forEach(t => tagSet.delete(t.id));
          }
          tagSet.add(batchTagCurrentId);
          c.chekiTags = [...tagSet];
          dirtyCards.push(c);
        } else if (!shouldHave && currentlyHas) {
          tagSet.delete(batchTagCurrentId);
          c.chekiTags = [...tagSet];
          dirtyCards.push(c);
        }
      }
      if (dirtyCards.length > 0) {
        if (typeof window.saveCardsBatchToDB === 'function') {
          await window.saveCardsBatchToDB(dirtyCards);
        } else {
          for (const c of dirtyCards) await saveCardToDB(c);
        }
      }

      closeBatchTagOldChekisModal();
      renderCurrentTab();
      alert(`✅ 已成功將「${curOpt.label}」同步更新至 ${batchTagSelectedCardIds.size} 張 Cheki！`);
    }

    // 額外快取機制：確保一開網頁 0 秒即顯示所有偶像名稱、相簿與自訂標籤
    function syncFastCacheToLocalStorage() {
      try {
        if (Array.isArray(albums) && albums.length > 0) {
          localStorage.setItem('cheki_fast_albums', JSON.stringify(albums));
        }
        if (Array.isArray(customChekiTags)) {
          localStorage.setItem('cheki_fast_custom_tags', JSON.stringify(customChekiTags));
        }
        if (Array.isArray(cards) && cards.length > 0) {
          const defaultPref = (typeof userOshiProfile !== 'undefined' && userOshiProfile?.defaultOshi) ? [userOshiProfile.defaultOshi] : [];
          const members = [...new Set([...defaultPref, ...cards.map(c => (c.member || '').trim()).filter(Boolean)])];
          localStorage.setItem('cheki_fast_members', JSON.stringify(members));
        }
      } catch (_) {}
    }

    function restoreFastCacheFromLocalStorage() {
      try {
        const cachedAlbums = JSON.parse(localStorage.getItem('cheki_fast_albums') || 'null');
        if (Array.isArray(cachedAlbums) && cachedAlbums.length > 0) {
          cachedAlbums.forEach(a => { if (a && !albums.includes(a)) albums.push(a); });
        }
        const cachedTags = JSON.parse(localStorage.getItem('cheki_fast_custom_tags') || 'null');
        if (Array.isArray(cachedTags) && cachedTags.length > 0 && customChekiTags.length === 0) {
          customChekiTags = cachedTags;
        }
      } catch (_) {}
    }

    function refreshOpenEditModalUI() {
      const editModal = document.getElementById('editCardModal');
      if (editModal && !editModal.classList.contains('hidden')) {
        populateMemberSuggestions();
        renderEditAlbumPills();
        renderQuickVenuePills();
        renderEditChekiTagPills();
      }
    }

    function initMinimalChekiTagsPlugin() {
      // 0. 啟動時立即讀取快取，唔使等 105 張相慢慢載入都即刻有齊相簿與標籤
      restoreFastCacheFromLocalStorage();

      // 修正：覆蓋重複的舊版整齊排列函數，確保按目前桌布縮放比例排列

      // 強化偶像建議清單：結合快取與現有相片，確保一開即見所有成員
      const origPopulateMembers = window.populateMemberSuggestions;
      window.populateMemberSuggestions = function() {
        const sugBox = document.getElementById('quickMemberSuggestions');
        if (!sugBox) return;
        let cachedMembers = [];
        try { cachedMembers = JSON.parse(localStorage.getItem('cheki_fast_members') || '[]'); } catch (_) {}
        const defaultPref = (typeof userOshiProfile !== 'undefined' && userOshiProfile?.defaultOshi) ? [userOshiProfile.defaultOshi] : [];
        const existingNames = [...new Set([
          ...defaultPref,
          ...cards.map(c => (c.member || '').trim()).filter(Boolean),
          ...cachedMembers
        ])];
        sugBox.innerHTML = existingNames.map(name => `
          <button type="button" onclick="document.getElementById('cardMemberInput').value='${escJsAttr(name)}'" class="px-2.5 py-0.5 rounded-full bg-pink-100 border border-pink-300 text-[11px] font-bold shrink-0">
            ${escHtml(name)}
          </button>
        `).join('');
      };

      // 當 IndexedDB 讀取完成時，自動載入自訂標籤並即時刷新已開啟的視窗
      const origLoadData = window.loadDataFromDB;
      if (typeof origLoadData === 'function') {
        window.loadDataFromDB = async function() {
          await origLoadData.apply(this, arguments);
          if (db) {
            try {
              const tx = db.transaction('meta', 'readonly');
              const req = tx.objectStore('meta').get('customChekiTags');
              tx.oncomplete = () => {
                if (req.result && Array.isArray(req.result.value)) {
                  customChekiTags = req.result.value;
                }
                syncFastCacheToLocalStorage();
                refreshOpenEditModalUI();
                if (currentTab === 'binder') renderBinder();
              };
              tx.onerror = () => console.warn('[ChekiPocket DB] loadCustomTags wrapper error', tx.error);
              tx.onabort = () => console.warn('[ChekiPocket DB] loadCustomTags wrapper abort', tx.error);
            } catch (err) {
              if (err?.name === 'InvalidStateError') db = null;
            }
          }
          if (typeof loadCheerDataFromDB === 'function') loadCheerDataFromDB();
          syncFastCacheToLocalStorage();
          refreshOpenEditModalUI();
        };
      }

      // 儲存自訂標籤或相簿時同步更新快取
      const origSaveCustomTags = window.saveCustomTagsToDB;
      if (typeof origSaveCustomTags === 'function') {
        window.saveCustomTagsToDB = function() {
          origSaveCustomTags.apply(this, arguments);
          syncFastCacheToLocalStorage();
        };
      }
      const origSaveAlbums = window.saveAlbumsToDB;
      if (typeof origSaveAlbums === 'function') {
        window.saveAlbumsToDB = function() {
          const res = origSaveAlbums.apply(this, arguments);
          syncFastCacheToLocalStorage();
          return res;
        };
      }

      // 1. 掛載於「新增拍立得」視窗
      const origOpenAdd = window.openAddModal;
      if (typeof origOpenAdd === 'function') {
        window.openAddModal = function() {
          restoreFastCacheFromLocalStorage();
          editingChekiTags = new Set(['signed', '2shot']);
          origOpenAdd.apply(this, arguments);
          renderEditChekiTagPills();
        };
      }

      // 2. 掛載於「編輯拍立得」視窗
      const origOpenEdit = window.openEditFromInspect;
      if (typeof origOpenEdit === 'function') {
        window.openEditFromInspect = function() {
          restoreFastCacheFromLocalStorage();
          const card = cards.find(c => c.id === inspectingCardId);
          editingChekiTags = new Set(Array.isArray(card?.chekiTags) ? card.chekiTags : []);
          origOpenEdit.apply(this, arguments);
          renderEditChekiTagPills();
        };
      }

      // 3. 儲存相片時同步 fast cache（chekiTags 已直接納入 saveCard 單次 IndexedDB 寫入）
      const origSaveCard = window.saveCard;
      if (typeof origSaveCard === 'function') {
        window.saveCard = async function() {
          const res = await origSaveCard.apply(this, arguments);
          if (!window._lastSaveCardSucceeded) return false;
          syncFastCacheToLocalStorage();
          return res !== false;
        };
      }

      // 4. 支援卡冊分類篩選與搜尋關鍵字
      const origGetFiltered = window.getFilteredCards;
      if (typeof origGetFiltered === 'function') {
        window.getFilteredCards = function() {
          const list = origGetFiltered.apply(this, arguments);
          if (selectedTagFilter === 'ALL') return list;
          return list.filter(c => Array.isArray(c.chekiTags) && c.chekiTags.includes(selectedTagFilter));
        };
      }

      const origMatchesSearch = window.cardMatchesSearchQuery;
      if (typeof origMatchesSearch === 'function') {
        window.cardMatchesSearchQuery = function(card, rawQuery) {
          if (origMatchesSearch.apply(this, arguments)) return true;
          const q = (rawQuery || '').trim().toLowerCase();
          if (!q || !Array.isArray(card.chekiTags)) return false;
          const allOpts = getAllChekiTagOptions();
          const tagText = card.chekiTags.map(id => allOpts.find(o => o.id === id)?.label || '').join(' ').toLowerCase();
          return tagText.includes(q);
        };
      }

      // 6. 點開相片檢視 (Inspect Modal) 時顯示標籤
      const origRenderBadges = window.renderInspectAlbumBadges;
      if (typeof origRenderBadges === 'function') {
        window.renderInspectAlbumBadges = function(card) {
          origRenderBadges.apply(this, arguments);
          const box = document.getElementById('inspectAlbumsBadges');
          if (box && Array.isArray(card?.chekiTags) && card.chekiTags.length > 0) {
            const allOpts = getAllChekiTagOptions();
            const tagsHtml = card.chekiTags.map(id => {
              const opt = allOpts.find(o => o.id === id);
              return opt ? `<span onclick="openBatchTagOldChekisModal('${escJsAttr(id)}')" class="cursor-pointer px-2.5 py-0.5 rounded-full bg-blue-500/80 text-white border border-blue-300 text-[11px] font-black">${escHtml(opt.label)}</span>` : '';
            }).join('');
            box.insertAdjacentHTML('beforeend', tagsHtml);
          }
        };
      }

      // 若資料庫已就緒，立即同步一次
      if (db) {
        loadCustomTagsFromDB();
        syncFastCacheToLocalStorage();
      }
    }
    window.ChekiBootstrap.register('minimalChekiTags', 100, initMinimalChekiTagsPlugin);
  // =========================================================================
    // 📱 橫向模式 (Landscape) 自動適應與防變形修復模組
    // =========================================================================
    // =========================================================================
    // 📱 橫向模式 (Landscape) 自動適應與防變形修復模組
    // =========================================================================
    function initLandscapeResponsiveFix() {
      if (document.getElementById('chekiLandscapeFixStyle')) return;
      const style = document.createElement('style');
      style.id = 'chekiLandscapeFixStyle';
      style.textContent = `
        @media (orientation: landscape) and (max-height: 600px) {
          body { max-width: 100vw !important; padding-bottom: 3.4rem !important; }
          nav { max-width: 100vw !important; padding-top: 0.2rem !important; padding-bottom: 0.2rem !important; }
          nav button[onclick*="openAddModal"] { width: 2.5rem !important; height: 2.5rem !important; margin-top: -0.75rem !important; font-size: 1.25rem !important; }
          nav button[id^="nav-"] span:first-child { font-size: 0.95rem !important; line-height: 1 !important; }
          nav button[id^="nav-"] span:nth-child(2) { font-size: 9px !important; }
          header { padding: 0.25rem 0.75rem !important; }
          main { padding: 0.5rem 0.75rem !important; }
          #binderGrid { grid-template-columns: repeat(4, minmax(0, 1fr)) !important; gap: 0.6rem !important; }
          #binderGrid > div > div.aspect-\\[3\\/4\\] { aspect-ratio: auto !important; height: 44vh !important; max-height: 165px !important; }
          #albumsGrid { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; gap: 0.6rem !important; }
          #albumsGrid .h-32 { height: 6rem !important; }
          #batchPickerGrid, #batchTagCardsGrid { grid-template-columns: repeat(5, minmax(0, 1fr)) !important; }
          #deskCanvas { height: 58vh !important; }
          #inspectModal { padding: 0.4rem 0.75rem !important; }
          #inspectImg { max-height: 54vh !important; }
          #editCardModal > div, #countdownModal > div { max-width: 92vw !important; max-height: 88vh !important; }
        }
      `;
      document.head.appendChild(style);

      let resizeTimer = null;
      window.addEventListener('resize', () => {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          if (currentTab === 'desk') {
            applyDeskBgVisuals();
            if (typeof window.syncDeskViewportNow === 'function') window.syncDeskViewportNow();
          }
        }, 150);
      });
    }
    window.ChekiBootstrap.register('landscapeResponsiveFix', 110, initLandscapeResponsiveFix);

    // =========================================================================
    // 🪵 桌布「原地同掣收起 / 展開工具列」100% 靈敏版
    // =========================================================================
    window.deskToolsCollapsed = false;

    window.toggleDeskToolbarMode = function() {
      window.deskToolsCollapsed = !window.deskToolsCollapsed;
      window.applyDeskToolbarCollapseUI();
    };

    window.applyDeskToolbarCollapseUI = function() {
      const deskSec = document.getElementById('tab-desk');
      const canvas = document.getElementById('deskCanvas');
      if (!deskSec || !canvas) return;

      // 徹底清除之前版本可能殘留的失效按鈕與鎖定狀態
      try { localStorage.removeItem('cheki_desk_collapsed'); } catch (_) {}
      ['deskFloatingToggleWrap', 'deskFloatingCollapseBtn', 'globalDeskFloatingToggleBtn', 'deskCollapsedSlimBar'].forEach(oldId => {
        const oldEl = document.getElementById(oldId);
        if (oldEl) oldEl.remove();
      });

      const firstToolbar = deskSec.firstElementChild;
      const perfBar = document.getElementById('deskPerfFilterBar');
      // 只收起第 2 排（滑桿框）與第 3 排（單張大小框），保留第 1 排與條件式篩選列
      const allChildren = [...deskSec.children];
      allChildren.forEach(el => {
        if (el === perfBar) return;
        if (el === firstToolbar || el === canvas) {
          el.classList.remove('hidden');
          el.style.display = '';
        } else {
          el.classList.remove('hidden');
          el.style.display = window.deskToolsCollapsed ? 'none' : '';
        }
      });

      if (typeof window.updateDeskPerfFilterBarVisibility === 'function') {
        window.updateDeskPerfFilterBarVisibility();
      }

      // 更新第 1 排最左邊同一粒按鈕的外觀與文字
      const toggleBtn = document.getElementById('inlineCollapseToolbarBtn');
      if (toggleBtn) {
        if (window.deskToolsCollapsed) {
          toggleBtn.innerHTML = '🛠️ 展開工具 ▼';
          toggleBtn.className = 'px-3.5 py-1.5 rounded-full bg-emerald-300 text-cheki-dark text-xs font-black neo-btn shrink-0';
        } else {
          toggleBtn.innerHTML = '🔼 收起工具';
          toggleBtn.className = 'px-3 py-1.5 rounded-full bg-amber-200 text-cheki-dark text-xs font-black neo-btn shrink-0';
        }
      }

      // 切換桌布高度
      canvas.classList.remove('h-[82vh]', 'h-[84vh]');
      if (window.deskToolsCollapsed) {
        const perfBarVisible = Boolean(perfBar && !perfBar.classList.contains('hidden'));
        canvas.style.height = perfBarVisible ? '70vh' : '76vh';
      } else {
        canvas.style.height = '';
        if (!canvas.classList.contains('h-[64vh]')) canvas.classList.add('h-[64vh]');
      }

      if (typeof applyDeskBgVisuals === 'function') {
        applyDeskBgVisuals();
      }
      if (typeof window.syncDeskViewportNow === 'function') {
        window.syncDeskViewportNow();
      }
    };

    window.initDeskToolbarCollapsePlugin = function() {
      const deskSec = document.getElementById('tab-desk');
      if (!deskSec) return;
      const firstToolbar = deskSec.firstElementChild;
      if (!firstToolbar) return;

      let btn = document.getElementById('inlineCollapseToolbarBtn');
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'inlineCollapseToolbarBtn';
        firstToolbar.insertBefore(btn, firstToolbar.firstElementChild);
      }
      btn.onclick = function(e) {
        e.preventDefault();
        e.stopPropagation();
        window.toggleDeskToolbarMode();
      };

      window.applyDeskToolbarCollapseUI();
    };

    window.ChekiBootstrap.register('deskToolbarCollapse', 300, window.initDeskToolbarCollapsePlugin);
  // =========================================================================
    // 👆 大圖檢視「左右滑動 (Swipe) 切換上/下一張」＋ 🪵 桌布「🔍 放大檢視」模組
    // =========================================================================
    function getInspectNavigationList() {
      // 若在卡冊分頁，依目前卡冊篩選結果順序切換；否則依搜尋條件或全部相片順序切換
      if (currentTab === 'binder' && typeof getFilteredCards === 'function') {
        const filtered = getFilteredCards();
        if (filtered.length > 0) return filtered;
      }
      const q = (document.getElementById('searchInput')?.value || '').trim();
      if (q && typeof cardMatchesSearchQuery === 'function') {
        const matched = cards.filter(c => cardMatchesSearchQuery(c, q));
        if (matched.length > 0) return matched;
      }
      return cards;
    }

    window.navigateInspectCard = function(direction) {
      if (!inspectingCardId) return;
      const list = getInspectNavigationList();
      if (!list || list.length <= 1) return;

      const curIdx = list.findIndex(c => c.id === inspectingCardId);
      const nextIdx = curIdx === -1
        ? 0
        : (curIdx + direction + list.length) % list.length;
      const nextCard = list[nextIdx];
      if (!nextCard) return;

      // 記住目前是否處於「背面」狀態，切換相片時保持正面/背面一致
      const flipInner = document.getElementById('inspectFlipInner');
      const wasFlipped = flipInner ? flipInner.classList.contains('rotate-y-180') : false;

      // 播放輕微滑動過渡動畫
      if (flipInner) {
        flipInner.style.transition = 'opacity 0.12s ease, transform 0.5s cubic-bezier(0.4, 0, 0.2, 1)';
        flipInner.style.opacity = '0.35';
      }

      openInspectModal(nextCard.id);

      if (flipInner) {
        if (wasFlipped) {
          flipInner.classList.add('rotate-y-180');
        } else {
          flipInner.classList.remove('rotate-y-180');
        }
        requestAnimationFrame(() => {
          flipInner.style.opacity = '1';
        });
      }
    };

    window.openSelectedDeskCardInspect = function() {
      let targetId = selectedDeskCardId;
      if (!targetId && cards.length > 0) {
        targetId = cards[0].id;
      }
      if (!targetId) {
        alert('請先在桌布上點選一張拍立得！');
        return;
      }
      openInspectModal(targetId);
    };

    function updateInspectCounterUI() {
      const titleEl = document.getElementById('inspectMemberTitle');
      if (!titleEl || !inspectingCardId) return;
      const card = cards.find(c => c.id === inspectingCardId);
      if (!card) return;
      const list = getInspectNavigationList();
      const idx = list.findIndex(c => c.id === inspectingCardId);
      if (idx !== -1 && list.length > 0) {
        titleEl.textContent = `${card.member || '未命名'} (${idx + 1}/${list.length})`;
      }
    }

    function initInspectSwipeAndDeskZoomPlugin() {
      // 1. 在桌布「🔄 翻面」按鈕旁邊加入「🔍 放大」按鈕，一鍵檢視或編輯桌布選中的相片
      const flipBtn = document.querySelector('button[onclick="flipSelectedDeskCard()"]');
      if (flipBtn && flipBtn.parentElement && !document.getElementById('deskQuickInspectBtn')) {
        const btnWrap = document.createElement('div');
        btnWrap.className = 'flex items-center gap-1 shrink-0';
        flipBtn.parentElement.insertBefore(btnWrap, flipBtn);

        const zoomBtn = document.createElement('button');
        zoomBtn.type = 'button';
        zoomBtn.id = 'deskQuickInspectBtn';
        zoomBtn.onclick = window.openSelectedDeskCardInspect;
        zoomBtn.className = 'px-2.5 py-1 rounded-full bg-amber-200 neo-btn text-xs font-black flex items-center gap-0.5 shrink-0';
        zoomBtn.innerHTML = '🔍 放大';
        btnWrap.appendChild(zoomBtn);
        btnWrap.appendChild(flipBtn);
      }

      // 2. 在大圖檢視視窗 (Inspect Modal) 加入左右切換按鈕與手指滑動 (Swipe) 手勢
      const inspectModal = document.getElementById('inspectModal');
      const flipInner = document.getElementById('inspectFlipInner');
      if (inspectModal && flipInner && !document.getElementById('inspectPrevBtn')) {
        const middleArea = flipInner.parentElement?.parentElement;
        if (middleArea) {
          middleArea.classList.add('relative');

          const prevBtn = document.createElement('button');
          prevBtn.type = 'button';
          prevBtn.id = 'inspectPrevBtn';
          prevBtn.onclick = (e) => { e.stopPropagation(); window.navigateInspectCard(-1); };
          prevBtn.className = 'absolute left-0 top-1/2 -translate-y-1/2 z-30 w-9 h-12 rounded-r-2xl bg-white/20 hover:bg-white/40 text-white border border-white/30 backdrop-blur-sm font-black text-sm flex items-center justify-center active:scale-90 transition';
          prevBtn.innerHTML = '◀';

          const nextBtn = document.createElement('button');
          nextBtn.type = 'button';
          nextBtn.id = 'inspectNextBtn';
          nextBtn.onclick = (e) => { e.stopPropagation(); window.navigateInspectCard(1); };
          nextBtn.className = 'absolute right-0 top-1/2 -translate-y-1/2 z-30 w-9 h-12 rounded-l-2xl bg-white/20 hover:bg-white/40 text-white border border-white/30 backdrop-blur-sm font-black text-sm flex items-center justify-center active:scale-90 transition';
          nextBtn.innerHTML = '▶';

          middleArea.appendChild(prevBtn);
          middleArea.appendChild(nextBtn);
        }

        // 綁定手機左右滑動 (Swipe Left / Right) 手勢與防誤觸翻面保護
        let touchStartX = 0;
        let touchStartY = 0;
        let lastSwipeTime = 0;

        const flipContainer = flipInner.parentElement;
        if (flipContainer) {
          flipContainer.addEventListener('click', (e) => {
            if (Date.now() - lastSwipeTime < 350) {
              e.stopPropagation();
              e.preventDefault();
            }
          }, true);
        }

        inspectModal.addEventListener('touchstart', (e) => {
          if (e.touches.length !== 1) return;
          touchStartX = e.touches[0].clientX;
          touchStartY = e.touches[0].clientY;
        }, { passive: true });

        inspectModal.addEventListener('touchend', (e) => {
          if (!e.changedTouches || e.changedTouches.length !== 1) return;
          const dx = e.changedTouches[0].clientX - touchStartX;
          const dy = e.changedTouches[0].clientY - touchStartY;
          // 水平滑動超過 48px 且大於垂直位移時，觸發上/下一張切換
          if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
            lastSwipeTime = Date.now();
            if (dx < 0) {
              window.navigateInspectCard(1); // 向左滑 -> 下一張
            } else {
              window.navigateInspectCard(-1); // 向右滑 -> 上一張
            }
          }
        }, { passive: true });

        // 支援電腦鍵盤左右方向鍵切換
        window.addEventListener('keydown', (e) => {
          if (inspectModal.classList.contains('hidden')) return;
          if (e.key === 'ArrowLeft') window.navigateInspectCard(-1);
          else if (e.key === 'ArrowRight') window.navigateInspectCard(1);
        });
      }

      // 3. 每次打開大圖預覽時，自動更新頂部張數進度 (例如：成員名稱 (1/108))
      const origOpenInspect = window.openInspectModal;
      if (typeof origOpenInspect === 'function' && !origOpenInspect._wrappedForSwipe) {
        window.openInspectModal = function(id) {
          origOpenInspect.apply(this, arguments);
          updateInspectCounterUI();
        };
        window.openInspectModal._wrappedForSwipe = true;
      }
    }

    window.ChekiBootstrap.register('inspectSwipeAndDeskZoom', 200, initInspectSwipeAndDeskZoomPlugin);
// =========================================================================
    // ⚡ 連續入相神器：「儲存並繼續新增（自動沿用同場日期、場地、相簿、標籤）」模組
    // =========================================================================
    let continuousAddCount = 0;

    window.saveAndAddAnotherCard = async function() {
      if (typeof _isSavingCard !== 'undefined' && _isSavingCard) return;
      if (!currentUploadDataUrl) {
        alert('請先拍攝或選擇一張拍立得相片！');
        return;
      }

      // 1. 先備份目前呢張相嘅所有「同場設定」
      const keptMember = (document.getElementById('cardMemberInput')?.value || '').trim() || ((typeof userOshiProfile !== 'undefined' && userOshiProfile?.defaultOshi) || '');
      const keptDate = document.getElementById('cardDateInput')?.value || '';
      const keptLocation = (document.getElementById('cardLocationInput')?.value || '').trim();
      const keptLat = editingLat;
      const keptLng = editingLng;
      const keptAlbums = new Set(editingSelectedAlbums);
      const keptTags = typeof editingChekiTags !== 'undefined' ? new Set(editingChekiTags) : new Set(['signed', '2shot']);
      const keptBackColor = selectedBackColor || '#60A5FA';

      // 2. 執行原本嘅儲存流程（寫入 IndexedDB 並更新統計與畫面）
      await window.saveCard();
      if (!window._lastSaveCardSucceeded) return;

      // 3. 重新打開視窗，並自動帶入剛才備份嘅同場設定
      cancelPendingFilterPreview();
      continuousAddCount += 1;
      editingCardId = null;
      uncroppedOriginalDataUrl = '';
      rawUploadDataUrl = '';
      currentUploadDataUrl = '';
      if (typeof _preRemasterTrueOriginal !== 'undefined') _preRemasterTrueOriginal = '';
      if (typeof _remasterMode !== 'undefined') _remasterMode = 0;

      editingSelectedAlbums = new Set(keptAlbums);
      if (typeof editingChekiTags !== 'undefined') {
        editingChekiTags = new Set(keptTags);
      }

      // 還原文字欄位與顏色、相簿、標籤
      if (document.getElementById('cardMemberInput')) document.getElementById('cardMemberInput').value = keptMember;
      if (document.getElementById('cardDateInput')) document.getElementById('cardDateInput').value = keptDate;
      if (document.getElementById('cardLocationInput')) document.getElementById('cardLocationInput').value = keptLocation;
      if (document.getElementById('cardNoteInput')) document.getElementById('cardNoteInput').value = '';

      // 還原地圖座標 Pin（如有設定座標）
      if (typeof keptLat === 'number' && typeof keptLng === 'number') {
        editingLat = keptLat;
        editingLng = keptLng;
        const coordText = document.getElementById('editCoordsText');
        if (coordText) coordText.textContent = `✅ 已沿用同場座標：${keptLat}, ${keptLng}`;
      } else {
        clearEditLocationPin();
      }
      toggleEditMapPicker(false);

      // 還原相片預覽區與濾鏡為初始狀態（等待揀選下一張相）
      initFilterHistory({ sharpen: 0, deglare: 0, brightness: 100, contrast: 100 });
      document.getElementById('previewContainer')?.classList.add('hidden');
      const previewImgEl = document.getElementById('editPreviewImg');
      if (previewImgEl) previewImgEl.removeAttribute('src');
      if (typeof updateRemasterButtonUI === 'function') updateRemasterButtonUI();

      renderEditAlbumPills();
      populateMemberSuggestions();
      renderQuickVenuePills();
      if (typeof renderEditChekiTagPills === 'function') renderEditChekiTagPills();
      selectBackColor(keptBackColor);

      // 確保新增視窗維持開啟並滾動返最頂端方便即刻揀下一張相
      const modal = document.getElementById('editCardModal');
      if (modal) {
        modal.classList.remove('hidden');
        const innerBox = modal.firstElementChild;
        if (innerBox) innerBox.scrollTo({ top: 0, behavior: 'smooth' });
      }

      // 顯示頂部連拍成功提示橫幅
      showContinuousToast(`✅ 已儲存第 ${continuousAddCount} 張！已自動保留【${keptDate || '同日'} · ${keptLocation || keptMember}】設定 ✨`);
    };

    function showContinuousToast(msg) {
      let toast = document.getElementById('continuousSaveToast');
      if (!toast) {
        const modalInner = document.querySelector('#editCardModal > div');
        if (!modalInner) return;
        toast = document.createElement('div');
        toast.id = 'continuousSaveToast';
        toast.className = 'px-3 py-2 rounded-2xl bg-emerald-300 border-2 border-cheki-dark text-cheki-dark text-xs font-black text-center shadow-md transition-all';
        modalInner.insertBefore(toast, modalInner.children[1]);
      }
      toast.textContent = msg;
      toast.classList.remove('hidden');
      if (toast._hideTimer) clearTimeout(toast._hideTimer);
      toast._hideTimer = setTimeout(() => {
        toast.classList.add('hidden');
      }, 4000);
    }

    function updateContinuousButtonsVisibility(isEditMode) {
      const nextBtn = document.getElementById('saveAndNextCardBtn');
      const mainSaveBtn = document.getElementById('mainSaveCardBtn');
      const toast = document.getElementById('continuousSaveToast');
      if (toast) toast.classList.add('hidden');

      if (nextBtn && mainSaveBtn) {
        if (isEditMode) {
          // 編輯現有相片時：只顯示單一「💾 儲存變更」掣
          nextBtn.classList.add('hidden');
          mainSaveBtn.textContent = '💾 儲存拍立得變更';
        } else {
          // 新增相片時：並列顯示「💾 儲存並關閉」與「⚡ 儲存並下一張」
          nextBtn.classList.remove('hidden');
          mainSaveBtn.textContent = '💾 儲存並關閉';
        }
      }
    }

    function initContinuousAddPlugin() {
      const saveBtn = document.querySelector('#editCardModal button[onclick="saveCard()"]');
      if (saveBtn && !document.getElementById('saveAndNextCardBtn')) {
        saveBtn.id = 'mainSaveCardBtn';
        saveBtn.className = 'flex-1 py-3 rounded-2xl bg-cheki-accent text-white font-black text-xs neo-box';
        saveBtn.textContent = '💾 儲存並關閉';

        const btnRow = document.createElement('div');
        btnRow.className = 'flex gap-2 mt-2';
        saveBtn.parentElement.insertBefore(btnRow, saveBtn);
        btnRow.appendChild(saveBtn);

        const nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.id = 'saveAndNextCardBtn';
        nextBtn.onclick = window.saveAndAddAnotherCard;
        nextBtn.className = 'flex-1 py-3 rounded-2xl bg-emerald-300 text-cheki-dark font-black text-xs neo-box flex items-center justify-center gap-1 active:scale-95 transition';
        nextBtn.innerHTML = '⚡ 儲存並下一張';
        btnRow.appendChild(nextBtn);
      }

      // 掛載於開啟新增與編輯視窗時，自動切換按鈕顯示狀態
      const origOpenAdd = window.openAddModal;
      if (typeof origOpenAdd === 'function' && !origOpenAdd._wrappedForCont) {
        window.openAddModal = function() {
          continuousAddCount = 0;
          origOpenAdd.apply(this, arguments);
          updateContinuousButtonsVisibility(false);
        };
        window.openAddModal._wrappedForCont = true;
      }

      const origOpenEdit = window.openEditFromInspect;
      if (typeof origOpenEdit === 'function' && !origOpenEdit._wrappedForCont) {
        window.openEditFromInspect = function() {
          origOpenEdit.apply(this, arguments);
          updateContinuousButtonsVisibility(true);
        };
        window.openEditFromInspect._wrappedForCont = true;
      }
    }

    window.ChekiBootstrap.register('continuousAdd', 250, initContinuousAddPlugin);
