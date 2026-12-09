// ============================================================================
// 👑 ChekiPocket - Oshi No.1 Podium & Idol Showcase Mode (給偶像看專屬展示模組)
// ============================================================================
window.OshiShowcase = {
  observer: null,
  _rafId: null,
  heroData: null,
  lang: 'ja',      // 'ja' (日文給偶像看) | 'zh' (中文)
  showShare: false, // 預設隱藏總數佔比，只聚焦主推張數

  esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },

  isStatsVisible() {
    const mainEl = document.querySelector('main');
    const statsEl = document.getElementById('tab-stats');
    return Boolean(mainEl && !mainEl.classList.contains('hidden') && statsEl && !statsEl.classList.contains('hidden'));
  },

  injectStylesAndModal() {
    if (document.getElementById('oshiShowcaseStyle')) return;
    const st = document.createElement('style');
    st.id = 'oshiShowcaseStyle';
    st.textContent = `
      @keyframes oshiPulseGlow {
        0%, 100% { box-shadow: 0 0 24px rgba(56,189,248,0.35), 0 0 48px rgba(244,114,182,0.22); }
        50% { box-shadow: 0 0 34px rgba(250,204,21,0.55), 0 0 64px rgba(56,189,248,0.38); }
      }
      .oshi-stage-card { animation: oshiPulseGlow 3.2s ease-in-out infinite; }
    `;
    document.head.appendChild(st);

    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <input id="oshiCustomPicInput" type="file" accept="image/*" class="hidden" onchange="OshiShowcase.onPickCustomPhoto(event)">
      <div id="oshiIdolShowModal" class="hidden fixed inset-0 z-[160] bg-zinc-950/95 backdrop-blur-md flex flex-col items-center justify-center p-4 select-none">
        <div class="w-full max-w-sm rounded-[28px] border-4 border-amber-300 bg-gradient-to-b from-sky-950 via-indigo-950 to-zinc-950 p-5 text-center text-white space-y-3.5 oshi-stage-card relative">
          <button type="button" onclick="OshiShowcase.closeModal()" class="absolute top-3.5 right-3.5 w-9 h-9 rounded-full bg-white/15 border border-white/30 font-black text-base text-white active:scale-95">✕</button>

          <div class="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 text-zinc-950 font-black text-xs shadow">
            <span>👑</span><span id="oshiModalBadge">${typeof window.t === 'function' ? window.t('showcase.modalTitle') : 'No.1 最推し · ONLY ONE'}</span>
          </div>

          <h2 id="oshiModalName" class="font-black text-3xl tracking-wide text-white drop-shadow"></h2>

          <div class="flex justify-center py-0.5">
            <div onclick="document.getElementById('oshiCustomPicInput').click()" class="relative w-48 aspect-[3/4] rounded-2xl bg-white p-2 shadow-2xl rotate-[-1deg] cursor-pointer active:scale-95 transition flex items-center justify-center" title="點擊可更換展示用代表相片">
              <img id="oshiModalImg" src="" class="hidden w-full h-full object-contain rounded-lg bg-zinc-100">
              <span id="oshiModalImgFallback" class="hidden text-6xl">👑</span>
              <span class="absolute -bottom-2.5 right-2 px-2 py-0.5 rounded-full bg-zinc-900/90 border border-white/30 text-[9px] font-bold text-zinc-200">🖼️ 點相片可換圖</span>
            </div>
          </div>

          <!-- 超大張數展示框 -->
          <div class="rounded-2xl bg-white/10 border-2 border-amber-300/80 py-3 px-4 space-y-0.5 backdrop-blur-sm">
            <p id="oshiModalCountLabel" class="text-xs font-black text-sky-200 tracking-wider">これまでに集めたチェキ</p>
            <div class="flex items-baseline justify-center gap-1.5">
              <span id="oshiModalBigNum" class="font-black text-6xl leading-none text-amber-300 drop-shadow-[0_3px_10px_rgba(250,204,21,0.45)]">0</span>
              <span id="oshiModalUnit" class="font-black text-2xl text-white">枚</span>
            </div>
            <p id="oshiModalSubMeta" class="hidden text-[11px] font-bold text-zinc-300 pt-1"></p>
          </div>

          <div class="flex items-center justify-center gap-2 pt-0.5">
            <button type="button" id="oshiLangBtn" onclick="OshiShowcase.toggleLang()" class="px-3 py-1.5 rounded-full bg-white/15 border border-white/25 text-[11px] font-black text-white active:scale-95">🌐 日本語 / 中文</button>
            <button type="button" id="oshiShareToggleBtn" onclick="OshiShowcase.toggleShareMeta()" class="px-3 py-1.5 rounded-full bg-white/10 border border-white/20 text-[11px] font-bold text-zinc-300 active:scale-95">🔒 隱藏佔比</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
  },

  parseHeroCard() {
    const card = document.getElementById('topOshiHighlightCard');
    if (!card || card.classList.contains('hidden')) return null;
    if (card.querySelector('[data-oshi-hero-inner="1"]')) return null;

    const raw = card.textContent || '';
    if (!raw.includes('最愛主推')) return null;

    const lines = raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const badgeIdx = lines.findIndex(l => l.includes('最愛主推'));
    const nameEl = card.querySelector('h4');
    const name = (nameEl?.textContent || '').trim()
      || lines.find((l, i) => i > badgeIdx && !l.includes('累積收藏') && !l.includes('最新') && !l.includes('最愛：'))
      || '最愛主推';

    const cntMatch = raw.match(/累積收藏[：:\s]*([\d,]+)\s*張/);
    const pctMatch = raw.match(/佔比\s*([\d.]+%)/);
    const favMatch = raw.match(/最愛[：:\s]*([\d,]+)\s*張/);
    const dateMatch = raw.match(/最新[：:\s]*([\d\-/.]+)/);
    const imgSrc = card.querySelector('img')?.getAttribute('src') || '';
    const preservedOnclick = card.firstElementChild?.getAttribute?.('onclick') || card.getAttribute?.('onclick') || '';

    return {
      card,
      name,
      count: cntMatch ? Number(cntMatch[1].replace(/,/g, '')) : 0,
      pct: pctMatch ? pctMatch[1] : '',
      fav: favMatch ? Number(favMatch[1].replace(/,/g, '')) : 0,
      latest: dateMatch ? dateMatch[1] : '',
      imgSrc,
      preservedOnclick
    };
  },

  upgradeStatsView() {
    if (!this.isStatsVisible()) return;

    this.observer?.disconnect();
    try {
      const topCardEl = document.getElementById('topOshiHighlightCard');
      if (topCardEl && !(topCardEl.textContent || '').trim()) {
        this.heroData = null;
      }

      // 1. 升級頂部「最愛主推 No.1」大卡（保留原本點擊打開成績單事件與隱藏狀態）
      const info = this.parseHeroCard();
      if (info && info.card) {
        this.heroData = info;
        let savedCustomPic = '';
        try { savedCustomPic = localStorage.getItem(`oshi_showcase_pic_${info.name}`) || ''; } catch (_) {}
        const customPic = savedCustomPic || info.imgSrc;
        const wasHidden = info.card.classList.contains('hidden');
        delete info.card.dataset.oshiHero;
        info.card.className = `${wasHidden ? 'hidden ' : ''}neo-box rounded-3xl p-4 bg-gradient-to-br from-sky-50 via-white to-amber-50 space-y-3 relative overflow-hidden`;
        info.card.innerHTML = `
          <div data-oshi-hero-inner="1" class="flex items-center gap-3.5 cursor-pointer active:opacity-85 transition" title="點擊檢視主推專屬應援成績單">
            <div class="relative w-28 sm:w-32 aspect-[3/4] rounded-2xl border-2 border-cheki-dark bg-white p-1.5 shadow-md shrink-0">
              <div data-oshi-hero-media="1" class="w-full h-full flex items-center justify-center overflow-hidden rounded-xl bg-zinc-50">
                ${customPic
                  ? `<img data-oshi-hero-img="1" src="${this.esc(customPic)}" class="w-full h-full object-contain rounded-xl bg-zinc-50">`
                  : `<span class="text-4xl">👑</span>`}
              </div>
              <span class="absolute -top-2 -left-2 px-2 py-0.5 rounded-full bg-amber-300 border-2 border-cheki-dark text-[10px] font-black text-zinc-950 shadow">👑 No.1</span>
            </div>
            <div class="flex-1 min-w-0 space-y-1.5">
              <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-600 text-white text-[11px] font-black">💙 最愛主推 No.1</span>
              <h3 class="font-black text-xl text-zinc-900 truncate leading-tight">${this.esc(info.name)}</h3>
              <div class="rounded-2xl border-2 border-cheki-dark bg-white px-3 py-2 shadow-sm">
                <div class="text-[10px] font-black text-zinc-500">累積收藏 Cheki</div>
                <div class="flex items-baseline gap-1.5 flex-wrap">
                  <span class="font-black text-4xl text-blue-600 leading-none tracking-tight">${info.count}</span>
                  <span class="font-black text-sm text-zinc-800">張 (枚)</span>
                  ${info.pct ? `<span class="ml-auto px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-black text-[10px]">佔 ${this.esc(info.pct)}</span>` : ''}
                </div>
              </div>
              <div class="text-[11px] font-bold text-zinc-500 flex items-center gap-2 flex-wrap">
                ${info.fav > 0 ? `<span>⭐ 最愛：${info.fav} 張</span>` : ''}
                ${info.latest ? `<span>📅 最新：${this.esc(info.latest)}</span>` : ''}
              </div>
            </div>
          </div>
          <button type="button" id="oshiShowModalBtn" onclick="event.stopPropagation(); OshiShowcase.openModal()" class="w-full py-2.5 rounded-2xl bg-gradient-to-r from-sky-500 via-indigo-500 to-pink-500 text-white neo-btn font-black text-xs flex items-center justify-center gap-1.5 active:scale-95">
            <span>💖</span><span>給偶像看 · 全屏大字展示（${info.count} 枚）</span>
          </button>
        `;

        const heroInner = info.card.firstElementChild;
        if (heroInner) {
          if (info.preservedOnclick) {
            heroInner.setAttribute('onclick', info.preservedOnclick);
          } else {
            const memberName = info.name;
            heroInner.onclick = () => {
              if (typeof window.openIdolReportCardModal === 'function') window.openIdolReportCardModal(memberName);
              else if (typeof window.filterByMemberInBinder === 'function') window.filterByMemberInBinder(memberName);
            };
          }
        }
      }

      // 2. 升級「偶像應援排行榜」圖鑑格：第 1 名全寬殿堂大卡 + 第 2、3 名並列雙欄（不再重複追加張數徽章）
      const leaderboardEl = document.getElementById('idolStatsLeaderboard');
      const leaderboardCard = leaderboardEl?.closest('.neo-box');
      if (leaderboardEl && (!leaderboardCard || !leaderboardCard.classList.contains('hidden'))) {
        const gridEl = [...leaderboardEl.children].find(
          el => el.classList?.contains('grid') && el.children.length > 0 && (el.firstElementChild?.textContent || '').includes('No.1')
        );
        if (gridEl && gridEl.firstElementChild?.dataset?.oshiPodium !== '1') {
          gridEl.style.gridTemplateColumns = 'repeat(6, minmax(0, 1fr))';
          const cards = [...gridEl.children];

          cards.forEach((cEl, idx) => {
            cEl.style.gridColumn = idx === 0
              ? 'span 6 / span 6'
              : (cards.length === 2 ? 'span 6 / span 6' : (idx <= 2 ? 'span 3 / span 3' : 'span 2 / span 2'));
          });

          const no1Card = cards[0];
          const hData = this.heroData;
          const cText = no1Card.textContent || '';
          const pTags = [...no1Card.querySelectorAll('p')].map(p => (p.textContent || '').trim()).filter(Boolean);
          const cCountMatch = cText.match(/([\d,]+)\s*(?:張|枚)/);
          const pctMatch = cText.match(/(\d+(?:\.\d+)?%)/);
          const pName = (hData && hData.name && cText.includes(hData.name))
            ? hData.name
            : (pTags.find(t => !/(?:張|枚)/.test(t)) || hData?.name || 'No.1');
          const pCount = cCountMatch
            ? Number(cCountMatch[1].replace(/,/g, ''))
            : (pName === hData?.name ? hData.count : 0);
          const pPct = pctMatch ? pctMatch[1] : ((pName === hData?.name && hData?.pct) ? hData.pct : '');
          const pImg = no1Card.querySelector('img')?.getAttribute('src') || hData?.imgSrc || '';

          no1Card.dataset.oshiPodium = '1';
          no1Card.className = 'rounded-3xl border-2 border-amber-400 bg-gradient-to-r from-amber-50 via-yellow-50/70 to-sky-50 p-3.5 shadow-md cursor-pointer active:scale-[0.99] transition';
          no1Card.innerHTML = `
            <div class="flex items-center gap-3.5">
              <div class="w-28 sm:w-32 aspect-[3/4] rounded-2xl bg-white border-2 border-amber-400 p-1.5 shadow shrink-0 flex items-center justify-center overflow-hidden">
                ${pImg
                  ? `<img src="${this.esc(pImg)}" class="w-full h-full object-contain rounded-xl">`
                  : `<span class="text-3xl">👑</span>`}
              </div>
              <div class="flex-1 min-w-0 text-left space-y-1.5">
                <div class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-zinc-900 text-amber-300 text-xs font-black">🥇 殿堂 No.1</div>
                <div class="font-black text-xl text-zinc-900 truncate">${this.esc(pName)}</div>
                <div class="inline-flex items-baseline gap-1.5 bg-white border-2 border-cheki-dark rounded-2xl px-3.5 py-1.5 shadow-sm">
                  <span class="font-black text-3xl text-amber-600 leading-none">${pCount}</span>
                  <span class="font-black text-xs text-zinc-800">張 Cheki</span>
                </div>
                ${pPct ? `<div class="text-[11px] font-black text-indigo-600">📊 佔全體收藏 ${this.esc(pPct)}</div>` : ''}
              </div>
            </div>
          `;
        }
      }
    } finally {
      this.observeStats();
    }
  },

  openModal() {
    const d = this.heroData;
    if (!d) return;
    this.injectStylesAndModal();
    this.renderModalText();
    document.getElementById('oshiIdolShowModal')?.classList.remove('hidden');
    if (typeof window.fireCheerConfetti === 'function') window.fireCheerConfetti();

    // 0.45 秒流暢跳字動畫，俾偶像睇時更有儀式感
    const numEl = document.getElementById('oshiModalBigNum');
    const target = d.count || 0;
    const start = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - start) / 450);
      const eased = 1 - Math.pow(1 - p, 3);
      if (numEl) numEl.textContent = String(Math.round(target * eased));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  },

  renderModalText() {
    const d = this.heroData;
    if (!d) return;
    const isJa = this.lang === 'ja';
    let savedCustomPic = '';
    try { savedCustomPic = localStorage.getItem(`oshi_showcase_pic_${d.name}`) || ''; } catch (_) {}
    const customPic = savedCustomPic || d.imgSrc;

    const nameEl = document.getElementById('oshiModalName');
    const imgEl = document.getElementById('oshiModalImg');
    const fallbackEl = document.getElementById('oshiModalImgFallback');
    const badgeEl = document.getElementById('oshiModalBadge');
    const labelEl = document.getElementById('oshiModalCountLabel');
    const unitEl = document.getElementById('oshiModalUnit');
    const numEl = document.getElementById('oshiModalBigNum');

    if (nameEl) nameEl.textContent = d.name;
    if (imgEl) {
      if (customPic) {
        imgEl.src = customPic;
        imgEl.classList.remove('hidden');
        fallbackEl?.classList.add('hidden');
      } else {
        imgEl.removeAttribute('src');
        imgEl.classList.add('hidden');
        fallbackEl?.classList.remove('hidden');
      }
    }
    if (badgeEl) badgeEl.textContent = isJa ? 'No.1 最推し · ONLY ONE' : '最愛主推 No.1';
    if (labelEl) labelEl.textContent = isJa ? 'これまでに集めたチェキ合計' : '累積收藏拍立得總數';
    if (unitEl) unitEl.textContent = isJa ? '枚！' : '張！';
    if (numEl) numEl.textContent = String(d.count);

    const sub = document.getElementById('oshiModalSubMeta');
    const shareBtn = document.getElementById('oshiShareToggleBtn');
    if (sub) {
      sub.classList.toggle('hidden', !this.showShare);
      sub.textContent = isJa
        ? `全体の ${d.pct || '-'}  ·  最新 ${d.latest || '-'}`
        : `佔總數 ${d.pct || '-'}  ·  最新 ${d.latest || '-'}`;
    }
    if (shareBtn) {
      shareBtn.textContent = this.showShare ? '👁️ 已顯示佔比' : '🔒 已隱藏佔比';
    }
  },

  toggleLang() {
    this.lang = this.lang === 'ja' ? 'zh' : 'ja';
    this.renderModalText();
  },

  toggleShareMeta() {
    this.showShare = !this.showShare;
    this.renderModalText();
  },

  onPickCustomPhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !this.heroData) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const im = new Image();
      im.onload = () => {
        const c = document.createElement('canvas');
        const s = Math.min(1, 900 / Math.max(im.width, im.height));
        c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        const dataUrl = c.toDataURL('image/jpeg', 0.88);
        try {
          localStorage.setItem(`oshi_showcase_pic_${this.heroData.name}`, dataUrl);
        } catch (_) {}
        this.heroData.imgSrc = dataUrl;
        this.renderModalText();
        const mediaWrap = document.querySelector('#topOshiHighlightCard [data-oshi-hero-media="1"]');
        if (mediaWrap) {
          mediaWrap.innerHTML = `<img data-oshi-hero-img="1" src="${this.esc(dataUrl)}" class="w-full h-full object-contain rounded-xl bg-zinc-50">`;
        }
      };
      im.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  },

  closeModal() {
    document.getElementById('oshiIdolShowModal')?.classList.add('hidden');
  },

  observeStats() {
    if (typeof MutationObserver === 'undefined') return;
    if (!this.observer) {
      this.observer = new MutationObserver(() => {
        if (!this.isStatsVisible() || this._rafId) return;
        this._rafId = requestAnimationFrame(() => {
          this._rafId = null;
          this.upgradeStatsView();
        });
      });
    }
    this.observer.disconnect();
    const tabStats = document.getElementById('tab-stats');
    const heroCard = document.getElementById('topOshiHighlightCard');
    const leaderboardEl = document.getElementById('idolStatsLeaderboard');
    if (tabStats) this.observer.observe(tabStats, { attributes: true, attributeFilter: ['class'] });
    if (heroCard) this.observer.observe(heroCard, { childList: true, attributes: true, attributeFilter: ['class'] });
    if (leaderboardEl) this.observer.observe(leaderboardEl, { childList: true });
  },

  observeMain() {
    return this.observeStats();
  },

  start() {
    this.injectStylesAndModal();
    this.upgradeStatsView();
    this.observeStats();
  }
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => OshiShowcase.start());
} else {
  OshiShowcase.start();
}
