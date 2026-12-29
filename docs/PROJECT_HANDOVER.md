# ChekiPocket — Project Handover & Engineering Guide

Last updated: `2026-12-29` (baseline commit: `d10cb12` + Photocard trade/filter pack)

## 1. Project Overview & Live URLs
- **Name**: ChekiPocket (`chekipocket`, `v1.0.1` / Android `versionCode 2`)
- **Type**: Offline-first Idol Cheki & Photocard Binder — **Web PWA + Capacitor 8 Android wrapper**
- **Repository**: `woingwcp-hash/cheki1234` (`main` branch, public repo)
- **Live PWA (auto-deploys on `git push origin main`)**: `https://woingwcp-hash.github.io/cheki1234/`
- **Companion Android Release Guide**: [`docs/PLAY_STORE_RELEASE_GUIDE.md`](./PLAY_STORE_RELEASE_GUIDE.md)

## 2. Repository & Module Architecture
- **`index.html`** (< 1,500 lines): App shell loading **exact 8 synchronous modules** in strict order:
  1. `./js/cheki-i18n.js` — trilingual dictionary (`zh-Hant` / `ja` / `en`, 100% key parity)
  2. `./js/cheki-core.js` — IndexedDB v2 engine, thumbnail cache, card CRUD, unified `blob:` display helpers
  3. `./js/cheki-native-bridge.js` — Web no-op / Capacitor Android bridge (`Camera`, `Filesystem`, `Share`, `App`, `StatusBar`)
  4. `./js/cheki-cheer-tags.js` — cheer tags & batch/venue helpers
  5. `./js/cheki-remaster-poster.js` — remaster/poster export pipelines
  6. `./js/cheki-ui-pro.js` — Desk/Binder/Calendar/Stats UI, Dark Mode CSS overrides, search/filter bar
  7. `./js/cheki-stats-batch.js` — statistics, analytics & batch operations
  8. `./js/cheki-sync-ledger.js` — Google Drive incremental sync & ledger backup
  - Followed by deferred **`photocard.js`** (Photocard Dex v2.0 + Slicer + Quad Scanner + Gemini AI HD + Export/Trade/Backup) and **`oshi-showcase.js`**.
  - Deterministic startup registers **26 `ChekiBootstrap.register(...)` plugins** (no legacy `setTimeout` boot chains).
- **`assets/tailwind.css`**: Precompiled local Tailwind CSS (NO online CDN; source config in `tailwind.config.js`).
- **`sw.js`**: Offline Service Worker (`.nojekyll` enabled for GitHub Pages). Current cache: **`chekipocket-offline-v13`**.
- **`scripts/prepare-web-dist.mjs`**: Allowlists only runtime web files (`index.html`, `privacy.html`, `manifest.json`, `sw.js`, `photocard.js`, `oshi-showcase.js`, `js/`, `assets/`) into `dist/` for Capacitor Android sync (`docs/`, `tests/`, `store-assets/` are excluded from `dist/`).
- **`tests/`**: Portable Node verification runner (`npm test` → `tests/run-all.mjs`) running syntax checks + all 18 `tests/verify_*.mjs` suites.

## 3. Storage & Performance Architecture
- **Cheki (`ChekiPocketDB`, `DB_VERSION = 2`)**:
  - Split object stores: `cards` (lightweight metadata), `cardImages` (full-res lazy-loaded images with bounded LRU `FULL_IMG_LRU_MAX = 12`), `cardThumbs` (per-card thumbnails rendered via unified `window.getCardDisplaySrc(card)` `blob:` URLs across all 5 tabs), `meta`.
  - Atomic background v1 → v2 migration + single-transaction batch writes (120-card benchmark reduced `cards` JSON/RAM from `11.97 MB` → `72.5 KB`, cold start `254 ms`).
- **Photocard (`ChekiPocket_PhotocardDB`, `PC_DB_VERSION = 2`)**:
  - Split object stores: `series` (lightweight metadata + `_imgFlags` / `_v2Split`), `slotBlobs` (on-demand full-resolution slot & series images keyed by `seriesId|slotIdx|field` / `seriesId|__series__|field`), `slotThumbs` (persisted 240px JPEG thumbnails rendered via `getSlotDisplayThumb` `blob:` URLs on cold reload).
  - Atomic silent v1 → v2 migration (`migratePhotocardV1ToV2`), `metaOnly` fast saves (0 `slotBlobs`/`slotThumbs` writes for qty/wish/rarity/rename/note updates), targeted saves (`dirtySlotIdx`, `dirtySeriesBack`, `removedSlotIdxs`), bounded LRU hydration (`MAX_HYDRATED_SLOTS = 16`, keeps currently open slot hydrated), orphan cleanup on slot/series deletion, v2-aware cache stats/cleanup (`getRedundantCacheStatsAsync`), and 100% v1-compatible full JSON export & Google Drive sync (`buildFullSeriesForExport`).
  - 30-card Chrome 158 benchmark: `series` metadata shrunk **`1.45 MB` → `10.3 KB` (`-99.3%`)**; Node v2 mock benchmark: `-99.8%`.

## 4. Completed Milestones (through Desk modal GPU compositing fix)
- **`e29f2ed`**: Fixes #3–#13 (IndexedDB error/retry handling, storage slimming, iOS < 18 pixel filter fallback, dark mode fixes, XSS escaping, modular 8-script split, offline PWA).
- **`b8b0f21` / `f49edc3` / `da97a5d` / `aef8a94` / `f2ecb05`**: Play Store `v1.0.0` → `v1.0.1` (`versionCode 2`) packaging, trilingual `zh-Hant`/`ja`/`en`, privacy policy, Capacitor 8 Android wrapper, in-app camera + draft recovery, header language picker, `.nojekyll`.
- **`354f1ce` → `3388035`**: Cheki Desk & Storage v2 split-store overhaul (`blob:` thumbnails, viewport culling, progressive render, batch IDB saves).
- **`dfe08d0`**: Photocard quad scanner aspect-ratio preservation, borderless full-bleed back card, dedicated back-side Gemini HD prompts.
- **`40f420c`**: Photocard Detail Modal consolidation (linked Front/Back 3D switcher, 2×2 action grid, collapsible export & management drawers, compact ownership card, Dark Mode).
- **`19437ef`**: Gemini AI Remaster modal 2-step simplification (Apply bar moved right below preview, auto-collapsed workflow/align drawers, direct drag-on-preview compare, Dark Mode).
- **`c3e326a`**: 4-worker Swarm optimization & QA repair:
  - Fixed P0 camera reload bug (`restorePendingCameraSession` checking `state.seriesList` instead of `state.series`, with legacy mock fallback).
  - Simplified Dex header (3 high-frequency buttons + collapsible `#pcDexToolsDetails`).
  - Added Fast Count Mode (`toggleQuickCountMode` / `quickAdjustSlotQty` with `＋1` tap, `－`, `🔍`), cross-series search (`#pcCrossSearchInput` / XSS-escaped results), and 250-entry LRU thumbnail cache.
  - Simplified Slicer (default `grid` mode, auto-prefilled Rows/Cols, collapsed gap/trim drawer, fixed empty-state canvas squish) & Scanner (2-button capture row, collapsed ratio/mode & advanced sliders).
  - Upgraded Trade Sheet (persisted `pc_trade_note`, `onlyMarked` filter + empty-state canvas) & simplified Backup modal (`#pcBackupAdvancedDetails` + `#pcBackupAdvBadge`).
  - Completed Dark Mode coverage across all `#pc*Modal` modals and new controls (fixed `#pcQuickCountBanner` opaque contrast, duplicate WebKit search cancel button, Trade column button padding).
- **`c013e02`**: Handover doc (`docs/PROJECT_HANDOVER.md`), portable `tests/` runner (`npm test`), privacy-safe test sanitization, and `chekipocket-handover` skill.
- **`f4b2709`**: PhotocardDB v2 & UX Upgrades (`sw.js` `v11`, `17/17` tests):
  - Upgraded `ChekiPocket_PhotocardDB` to `v2` split storage (`series`, `slotBlobs`, `slotThumbs`) with silent migration, `metaOnly` fast saves, 16-slot LRU hydration, real-vs-sample thumb guard, orphan cleanup, v2 cache cleanup/stats, and 100% v1-compatible full JSON export & Google Drive sync.
  - Added Detail Modal `◀` / `▶` Prev/Next card navigation (`stepOpenSlot` with unsaved-draft prompt).
  - Added Scanner `⏭️ 儲存並掃下一張` continuous scanning (`saveScannedCard({ scanNext: true })` / `findNextScanSlot`).
  - Added member name + variant label pills & toggles (`#pcPosterShowLabelsCb`, `#pcTradeShowLabelsCb`) on Showcase Poster and Trade Sheet canvases.
  - Added inline Dark-Mode-friendly `#pcRenameGroupModal` (retaining `prompt()` fallback when modal is absent) and fixed `#pcEditSeriesModal` / `#pcRenameGroupModal` backdrop utility (`bg-black/85`).
  - Fixed stale Gemini fallback alert text (`備用：存圖＋複製指令`) and added trilingual `zh-Hant`/`ja`/`en` keys (`pc.showLabels`, `pc.saveAndScanNext`, `pc.renameGroupTitle`).
- **`d10cb12` — Desk Modal GPU Compositing Fix (`sw.js` `v12`)**:
  - Isolated `#tab-desk` / `#deskCanvas` (`position: relative; z-index: 0; isolation: isolate;`) and paused `#deskCardsLayer` paint/GPU tiles (`visibility: hidden !important`) via `body.cheki-modal-open` (plus `:has()` fallback and lightweight `MutationObserver` in `window.syncDeskModalPauseState`) whenever any of the 22 full-screen modals is open — excluding `#deskBgModal` so live Desk preview stays visible.
  - Removed permanent `forwards` transform pinning on `.tab-enter-active`, `modalSpringPop` (ending at `transform: none`), and `.cheki-popover-anim`; removed `backdrop-blur-[1px]` from `#topMoreToolsModalWrap` backdrop; cleared identity `transform` on `#deskCardsLayer` at default `(pan=0, zoom=100)`.
- **Photocard Trade & Sorting Productivity Pack (`sw.js` `v13`, `18/18` tests)**:
  - Added one-tap text-format trade list copy (`buildTradeListText` / `copyTradeListText`, `#pcTradeCopyTextBtn`) respecting `seekMode` (`missing` / `wish`), grouping extras (`×extra`), watermark ID, and trade note.
  - Added persisted trade watermark / contact ID (`tradeCfg.watermark`, `localStorage` `pc_trade_watermark`, `#pcTradeWatermarkInput`) rendered diagonally over the card grid area and in the footer of `renderTradeSheetCanvas()`.
  - Added vertical column variant batch rename inside `#pcEditSeriesModal` (`#pcEditSeriesVariantsWrap` / `#pcEditSeriesVariantsGrid`, `renderEditSeriesVariantInputs`, `batchRenameVariantColumn`) with `metaOnly: true` fast saves and draft/custom-name preservation (`dataset.origVal`).
  - Added `'UNSCANNED'` filter pill (`!hasSlotImg(x, 'realImg')`, works on unhydrated v2 `_imgFlags`) in `renderDex()` plus trilingual `zh-Hant`/`ja`/`en` keys (`pc.filterUnscanned`, `pc.tradeCopyText`, `pc.tradeWatermarkPlaceholder`, `pc.editColVariants`).

## 5. Non-Negotiable Engineering Invariants
1. **Local Tailwind CSS only**: Never add Tailwind CDN. Verify any new utility class exists in `assets/tailwind.css` before using it (or write custom CSS inside `#pcDexCleanStyle` / rebuild `assets/tailwind.css`).
2. **Modular Script & Bootstrap Contract**: Keep exact 8 `./js/cheki-*.js` `<script>` tags in `index.html` and exact 26 `ChekiBootstrap.register(...)` plugins.
3. **Photocard DOM Contracts**:
   - Keep `id="pcDownloadCenterModal"` directly after `#pcAiRemasterModal` and before `#pcTradeModal`.
   - Render `id="pcClearSeriesBackBtn"` inside `renderDex()` only when `hasSeriesImg(s, 'backImage')` is true.
   - Preserve scanner/AI element IDs checked by `tests/verify_camera_fix.mjs`, `tests/verify_fix6.mjs`, `tests/verify_fix7.mjs`, `tests/verify_photocard_fixes.mjs`, `tests/verify_pc_swarm.mjs`, and `tests/verify_pc_storage_v2.mjs`.
4. **Privacy, Trademark & XSS Safety**:
   - Never commit personal names, personal default profiles, or disallowed trademarks into web files (`tests/verify_playstore.mjs` enforces this using base64-encoded guards so the public repo stays clean).
   - Always escape dynamic user data in `innerHTML` (`this.esc(...)` / `escapeHtml`).
   - Maintain 100% `zh-Hant` / `ja` / `en` key parity in `js/cheki-i18n.js`.
5. **Release & Git Hygiene**:
   - Every web code change must bump `sw.js` `CACHE_NAME` (`chekipocket-offline-vN`) and run `npm run cap:sync`.
   - Never commit `node_modules/`, `dist/`, `*.jks`, `*.keystore`, `keystore.properties`, `android/app/build/`, `*.apk`, `*.aab`, or `android/app/src/main/assets/public`.

## 6. Verification & Release SOP
```bash
# 1. Run JS syntax checks + all 18 Node test suites
npm test

# 2. Rebuild allowlisted web bundle and sync Android Capacitor assets
npm run cap:sync

# 3. For UI changes, verify in mobile headless browser (412x915, Light & Dark Mode, 0 app console errors)
# 4. Commit only intended source/docs/tests files, then push:
git push origin main   # auto-deploys GitHub Pages PWA (refresh twice to pick up new SW cache)
```

## 7. Next Planned Priorities (Backlog)
- **Photocard trilingual coverage**: Wire remaining hardcoded Traditional Chinese labels inside `photocard.js` modals to `js/cheki-i18n.js` (`zh-Hant` / `ja` / `en`).
- **Play Store production release**: Sign & upload release AAB following [`docs/PLAY_STORE_RELEASE_GUIDE.md`](./PLAY_STORE_RELEASE_GUIDE.md).
