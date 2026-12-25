# ChekiPocket v1.0.0 — Google Play Store Release Guide

> **App ID**: `com.chekipocket.app`  
> **Version**: `1.0.1` (`versionCode: 2`)  
> **Monetization**: Free (no ads, no IAP in v1.0)  
> **Privacy Policy URL**: `https://woingwcp-hash.github.io/cheki1234/privacy.html`  
> **Support Email**: `support@chekipocket.app`

---

## 1. Enable GitHub Pages for `privacy.html` (Required Before Submitting)

Because Google Play requires a publicly accessible, live HTTPS URL for your privacy policy:

1. Open `https://github.com/woingwcp-hash/cheki1234/settings/pages` on GitHub.
2. Under **Build and deployment → Source**, select **Deploy from a branch**.
3. Set **Branch** to `main` and folder to `/ (root)`, then click **Save**.
4. Wait ~1–2 minutes and confirm `https://woingwcp-hash.github.io/cheki1234/privacy.html` returns HTTP `200 OK`.
   - Note: `privacy.html` already supports `?lang=zh-Hant`, `?lang=ja`, and `?lang=en` as well as in-page switching and browser language auto-detection.

---

## 2. Generate Upload Keystore & Build Signed `.aab`

> **CRITICAL SECURITY RULE — PUBLIC REPOSITORY**:  
> `woingwcp-hash/cheki1234` is a **public** GitHub repository.  
> `.gitignore` blocks `*.jks`, `*.keystore`, `*.p12`, `keystore.properties`, `android/app/build/`, `*.aab`, and `*.apk`, **never force-add (`git add -f`) them**. Keep your `.jks` file and passwords backed up securely offline / in a password manager.

### Step 2A: Create your Upload Keystore (run once on your trusted machine)
```bash
bash scripts/gen-upload-keystore.sh
```
This creates `chekipocket-upload.jks` and `keystore.properties` (with `chmod 600`).

### Step 2B: Build & Verify Signed Play Store Bundle (`.aab`)
```bash
npm run android:bundle
```
Or explicitly via:
```bash
bash scripts/build-release-aab.sh
```
The script:
1. Stages clean offline web files into `dist/` (`scripts/prepare-web-dist.mjs`)
2. Runs `npx cap sync android`
3. Compiles and minifies R8 + ShrinkResources release bundle at `android/app/build/outputs/bundle/release/app-release.aab`
4. Verifies signature with `jarsigner -verify -strict`

Need a sideloadable test APK for testers outside Play Console?
```bash
npm run android:debug
# Output: android/app/build/outputs/apk/debug/app-debug.apk
```

---

## 3. Store Graphics & Screenshots Inventory

| Asset | Path | Spec | Notes |
|---|---|---|---|
| **App Icon** | `store-assets/icon-512.png` | 512 × 512 px RGB PNG | Ready for Play Console |
| **Feature Graphic (繁中)** | `store-assets/feature-graphic-zh.png` | 1024 × 500 px RGB PNG | Upload under `zh-TW` / `zh-HK` |
| **Feature Graphic (日本語)** | `store-assets/feature-graphic-ja.png` | 1024 × 500 px RGB PNG | Upload under `ja-JP` |
| **Feature Graphic (English)** | `store-assets/feature-graphic-en.png` | 1024 × 500 px RGB PNG | Upload under `en-US` / Default |
| **Phone Screenshots** | `store-assets/screenshots/{zh-Hant,ja,en}/` | 1080 × 1920 px PNG | Min 2 per language (5 recommended) |

---

## 4. Play Console Store Listing Copy (Ready to Paste)

### 4.1 繁體中文（`zh-TW` / `zh-HK`）

- **應用程式名稱（App name，≤ 30 字元）**：
  `ChekiPocket 偶像拍立得小卡冊`
- **簡短說明（Short description，≤ 80 字元）**：
  `100% 離線地庫可用！3D 雙面翻轉偶像拍立得、小卡圖鑑收集冊、Live 應援大字報與推し消費帳本。`
- **完整說明（Full description，≤ 4000 字元）**：
```text
ChekiPocket 是專為偶像粉絲與地下偶像現場文化打造的「100% 離線優先」數位拍立得（Cheki）與小卡收藏冊。無論是在沒有網路訊號的 B1/B2 地下 Livehouse 會場外排隊、物販區點算存貨，還是整理主推的珍貴簽名拍立得，打開即用！

【主要功能亮點】
✦ 3D 雙面拍立得卡冊（正面寫真＋背面手寫日期／台詞模擬）
- 支援自訂卡冊封面、標籤分類、手寫背面紀念台詞與場次記錄。
- 內建現場拍立得翻拍裁切器、陰影矯正及閃光還原功能。
- 一鍵切換「🖤 演唱會深色」主題，在暗場與夜間閱覽同樣護眼清晰。

✦ 完整偶像小卡圖鑑收集冊（Photocard Binder）
- 自由建立各團體／個人系列圖鑑，清楚標記「已持有」、「交換中」、「目標收購」。
- 支援單張防呆邊角透視校正掃描，以及 AI 重繪／解析度提升（可搭配個人 Gemini API Key 或直接複製整理好的提示詞）。

✦ 推し活應援工具與消費帳本
- 應援大字報／手舉牌模式：現場舉機瞬間切換全螢幕高亮標語與應援色。
- Live 巡迴日曆與場館地圖標記：可選用一次性的「場館座標查地址」功能，快速紀錄演出場地（僅於點按時向 OpenStreetMap 查詢一次，平時絕無背景定位）。
- 推し應援帳本與統計圓餅圖：清晰統計每位成員的拍立得張數、周邊支出與活動里程碑。

✦ 隱私優先設計，你的推活資料完全屬於你
- 不須註冊帳號、無廣告、無追蹤器。
- 所有照片、備忘錄與開支明細皆預設儲存於本機裝置內，支援一鍵匯出/分享 JSON 完整備份檔。

【免責聲明】
ChekiPocket 為獨立開發的粉絲收藏與個人記錄工具，與 FUJIFILM Corporation 或 INSTAX 品牌沒有任何關聯、贊助或官方授權關係。
```

---

### 4.2 日本語（`ja-JP`）

- **アプリ名（≤ 30 文字）**：
  `ChekiPocket 推しチェキ・トレカ収納`
- **簡単な説明（≤ 80 文字）**：
  `地下ライブ会場でも完全オフライン対応！両面フリップ対応のチェキアルバム、トレカ収集図鑑、応援ボード＆推し活家計簿。`
- **詳しい説明（≤ 4000 文字）**：
```text
ChekiPocket は、アイドルファンやライブ現場のカルチャーのために作られた「完全オフライン優先」のチェキ・トレカ専用デジタルバインダーアプリです。電波の届きにくい地下ライブハウス（B1/B2）の物販待機列でも、いつでも快適にコレクションを確認・整理できます。

【主な機能】
✦ 両面3Dフリップ対応チェキアルバム
- 表面のチェキ写真だけでなく、裏面の手書き風メモ・日付・会場名・一言コメントまでまとめてアーカイブ。
- 斜め撮り補正スキャナー搭載で、物販直後のチェキもその場でまっすぐ取り込み。
- 暗所でも目に優しい「ライブダークモード」対応。

✦ トレカ（フォトカード）収集図鑑＆交換管理
- シリーズ・バージョンごとにバインダーを作成し、「所持」「交換出し」「求め」をひと目で管理。
- 透視補正トリミング＆明るさ調整に対応。外部の AI 画像補正（ご自身の Gemini API キー設定またはプロンプトコピー）連携も可能です。

✦ ライブ応援ボード＆推し活収支カレンダー
- 全画面で目立つメンバーカラー対応の「応援ボード／大文字メッセージ」表示機能。
- カレンダービュー＆グラフ統計で、現場ごとの枚数や推し活予算をわかりやすく可視化。
- ライブ会場の現在地メモ機能（タップ時のみOpenStreetMapで会場名を取得、バックグラウンド追跡なし）。

✦ アカウント登録不要・プライバシー重視
- ログイン不要、広告なし、外部トラッキングなし。
- すべての写真やメモ・金額データは端末内にのみ保存され、JSONファイルとして安全にエクスポート・共有できます。

【免責事項】
ChekiPocket は個人ファン向けの独立コレクション管理ツールであり、富士フイルム株式会社（FUJIFILM）および INSTAX ブランドとは一切関係・提携・承認のない非公式アプリです。
```

---

### 4.3 English（`en-US`）

- **App name (≤ 30 chars)**:
  `ChekiPocket: Cheki & PC Binder`
- **Short description (≤ 80 chars)**:
  `Offline-first 3D flip Idol Cheki album, photocard binder, cheer board & ledger.`
- **Full description (≤ 4000 chars)**:
```text
ChekiPocket is an offline-first digital Cheki polaroid album and photocard binder built specifically for idol fans and live-venue culture. Keep every signed instant print, photocard set, venue memory, and oshi budget organized — even in zero-signal basement livehouses.

KEY FEATURES:
• 3D Flip Cheki Album (Front & Handwritten Backside Memory):
  Archive both the front photo and your handwritten note, member tag, date, and venue on the simulated card back. Includes perspective corner-crop scanning and Concert Dark Mode for low-light venues.

• Custom Photocard Binder & Dex:
  Organize idol series cleanly with Owned / For-Trade / Wishlist statuses. Cleanly capture photocards via live viewfinder overlays, plus optional AI remaster prompts via your own Gemini API key.

• Livehouse Cheer Board & Oshi Budget Ledger:
  Full-screen LED-style cheer placard in your idol's penlight color, concert countdown, event calendar, one-tap foreground venue name lookup via OpenStreetMap, and visual spend analytics.

• 100% Local-First Privacy:
  No account registration, no ads, and no background tracking. All images and records remain stored privately inside your device with one-tap JSON backup export via Android Share.

DISCLAIMER:
ChekiPocket is an independent fan archiving utility and is not affiliated with, endorsed by, or sponsored by FUJIFILM Corporation or the INSTAX brand.
```

---

## 5. Google Play Console Declarations Checklist

### 5.1 App Content & Policy Forms
1. **Privacy Policy**: `https://woingwcp-hash.github.io/cheki1234/privacy.html`
2. **App Access**: *"All functionality in this app is available without special access / login."*
3. **Ads**: *"No, my app does not contain ads."* (`ChekiMonetization` seam is disabled in v1.0).
4. **Content Rating (IARC)**:
   - Category: **Utility, Productivity, Communication, or Other** (or Photo & Video)
   - Violence / Sexual / Profanity / Gambling / User-to-User social sharing: **No**
   - Shares user's current physical location with other users: **No**
   - Recommended rating: **PEGI 3 / Everyone**
5. **Target Audience and Content**:
   - Check **`13–15`**, **`16–17`**, and **`18 and over`** (do **NOT** select ages under 13 — avoids COPPA / Families Policy review triggers).
   - Appeal to children question: **No** (intended for teen/adult concert attendees & collectors).
6. **News Apps / COVID-19 / Financial Features / Health / Government**: **No** for all.

### 5.2 Data Safety Form
- **"Does your app collect or share any of the required user data types?"** → **Yes** (strictly because optional user-triggered features transmit temporary inputs: foreground GPS coordinates → OpenStreetMap Nominatim when checking in a venue, OR user-selected image/prompt → Google Gemini API if the user supplies their own API key).
  - Or review details cleanly in Data Safety:
    - **Location → Approximate location / Precise location**: Collected = Yes (only user-initiated venue lookup), Shared = No, **Processed ephemerally**, **Optional (user controlled)**. Purpose: App functionality.
    - **Photos and videos**: Personal card photos stay strictly on-device in IndexedDB; only sent ephemerally to Google Gemini if the user explicitly triggers AI Remaster using their own API key (`Optional`).
    - **Data encryption in transit**: Yes (HTTPS for OpenStreetMap & Gemini API).
    - **Account creation / Data deletion**: No account exists; uninstalling the app or using **Clear Local Cache** inside settings permanently deletes all local data (`privacy.html` explains this explicitly).

### 5.3 App Permissions & Play Review Notes
Declare ONLY these 3 non-install-time permissions in Console if prompted:
- **`android.permission.CAMERA`**: Used for the in-app Cheki / Photocard perspective scanner and live silhouette guide (`required="false"`).
- **`android.permission.ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION`**: Foreground-only, triggered exclusively when the user taps the venue lookup button on an edit card form to resolve the nearby livehouse address via OpenStreetMap. **Zero background location.**

---

## 6. 14-Day × 12-Tester Closed Testing Playbook (Personal Accounts)

For personal Google Play Developer accounts registered after November 2023, Google requires a Closed Test before unlocking Production access:

1. **Create Closed Testing Track**:
   - Play Console → **Testing → Closed testing** → Create track (e.g., `Closed Alpha v1.0`).
   - Select Target Countries / Regions (recommend **All countries/regions**, or at least Hong Kong, Taiwan, Japan, US).
2. **Upload `app-release.aab`**:
   - Accept **Google Play App Signing** (`Let Google manage and protect your app signing key`).
   - Upload `android/app/build/outputs/bundle/release/app-release.aab` (version `1` / `1.0.0`) and add brief release notes.
3. **Add Testers (≥ 12 Opted-In Testers)**:
   - Under **Testers**, create a Google Group or email list containing **14–16 Gmail accounts** (buffer above 12 in case someone leaves early).
   - Save changes and send the release for Closed Testing review (usually takes 1–3 days).
4. **Run the 14-Day Continuous Opt-In Window**:
   - Once approved, share the **Play Console "Join on Android / Join on the Web" opt-in URL**.
   - Ensure **at least 12 testers click "Become a tester" AND install the app on Android** continuously for **14 consecutive days**.
   - Encourage testers to open the binder, scan/import a sample photo, switch between `繁中 / 日本語 / EN`, and test dark mode + JSON export.
5. **Apply for Production Access (Day 14+)**:
   - Click **Apply for production** once the 12-tester / 14-day timer unlocks.
   - Sample concise answers for the Google Play Production Access form:
     - *How did you recruit testers?* Friends & fellow live-event collectors across HK/TW/JP/US testing real hardware.
     - *Feedback received & changes made?* Verified offline performance in basement venues, Android hardware back-button stacked modal closing, Edge-to-Edge status bar padding, and native Share sheet JSON export.
     - *Why is your app ready for production?* Zero crash reports, all core features work completely offline, and privacy disclosures match data handling 1:1.

---

## 7. Publishing Updates (`v1.0.1` / `versionCode 2+`)

> **CRITICAL**: Do **NOT** re-run `scripts/gen-upload-keystore.sh` for updates. Always sign updates with the **same** `chekipocket-upload.jks` and `keystore.properties` that signed `v1.0.0`.

### Step 7A: Pull Latest Code & Build Signed `.aab` (on the machine holding your keystore)
```bash
git pull origin main
npm install
npm run android:bundle
```
Upload `android/app/build/outputs/bundle/release/app-release.aab` (`versionCode: 2`, `versionName: "1.0.1"`) to **Play Console → Testing → Closed testing → Create new release** (updating during the 14-day closed test does **not** reset the 14-day timer).

### Step 7B: Ready-to-Paste `v1.0.1` Release Notes ("What's new")

- **繁體中文（`zh-TW` / `zh-HK`）**：
```text
• 修正拍照後按確定偶爾彈回首頁的問題（改用內建相機優先、加強記憶體解碼保護與草稿自動還原）。
• 頂部工具列新增常駐「🌐」中／日／英快速語言切換掣，並將語言選項移至設定視窗第一頁頂部。
• 全面優化桌布流暢度：改用 Blob 輕量縮圖快取、視口裁剪與分批漸進渲染，並新增 50／100／全部、最愛及相簿篩選列，大量相片同樣順滑流暢。
```

- **日本語（`ja-JP`）**：
```text
• 撮影確定後にホームへ戻ってしまう不具合を修正（アプリ内カメラ優先・省メモリデコード・下書き自動復元）。
• ヘッダーに「🌐」言語切替ボタン（繁中／日本語／English）を常設し、設定モーダルの1ページ目上部にも配置。
• デスク画面の動作を大幅に高速化：Blobサムネイルキャッシュ、ビューポートカリング、段階的描画、および 50／100／すべて・お気に入り・アルバム絞り込みバーを追加。
```

- **English（`en-US`）**：
```text
• Fixed an issue where confirming a captured photo could bounce back to Home (in-app camera first, safer memory decoding, and draft auto-recovery).
• Added an always-visible header 🌐 quick language picker (Traditional Chinese / Japanese / English) and moved the switcher to the top of Settings Tab 1.
• Major Desk performance upgrade: Blob thumbnail caching, viewport culling, progressive rendering, batch saves, and a smart 50 / 100 / All, Favorites & Album filter bar.
```
