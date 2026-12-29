// =========================================================================
// ChekiPocket Trilingual i18n Engine (zh-Hant / ja / en)
// =========================================================================
(function initChekiI18n() {
  const STORAGE_KEY = 'cheki_app_lang';
  const SUPPORTED_LANGS = ['zh-Hant', 'ja', 'en'];

  const DICT = {
    'zh-Hant': {
      'app.docTitle': 'ChekiPocket - 推活拍立得卡冊',
      'app.title': 'ChekiPocket',
      'lang.label': '🌐 介面語言 / 言語 / Language',
      'lang.zhHant': '繁體中文',
      'lang.ja': '日本語',
      'lang.en': 'English',
      'lang.switched': '✅ 已切換至繁體中文介面',

      'header.stats': '總計 {count} 張 · ★ {fav} 最愛',
      'header.modeCards': '🃏 小卡',
      'header.modeCheki': '📸 拍立得',
      'header.memo': '備忘',
      'header.backupTitle': '備份與還原',
      'header.searchTitle': '搜尋',
      'header.moreToolsTitle': '更多工具（主題 / 抽卡 / 帳本 / 備份）',

      'search.placeholder': '搜尋偶像名稱、地點、相簿、背面筆記...',
      'search.btn': '搜尋',
      'search.clear': '清除',
      'search.found': '🎯 找到 {count} 張相片',
      'search.binderBtn': '🎴 卡冊檢視',
      'search.deskBtn': '🪵 桌布排列',
      'search.collapseBtn': '🔼 收起',
      'search.compactPrefix': '篩選中：「{q}」',
      'search.expandBtn': '🖼️ 展開預覽 / 改字',

      'nav.albums': '相簿',
      'nav.binder': '卡冊',
      'nav.calendar': '日曆',
      'nav.stats': '統計',
      'nav.desk': '桌布',

      'albums.title': '📚 我的相簿分類',
      'albums.sub': '點「➕ 加入/調動」可隨意勾選現有拍立得入相簿',
      'albums.addBtn': '+ 新增相簿',
      'albums.poseTitle': '🧩 連拍 Pose & 主題套組收藏館',
      'albums.poseSub': '將連拍字母 Pose 或同場全員相片按順序並排展示 ✨',
      'albums.hallBtn': '🏆 殿堂',
      'albums.addSetBtn': '+ 新增套組',

      'binder.favBtn': '★ 最愛',
      'binder.albumBarTitle': '📁 相簿管理',
      'binder.albumBarSub': '可從現有收藏中自由勾選相片加入或移出此相簿',
      'binder.albumAssignBtn': '➕ 加入/調動相片',
      'binder.unnamed': '未命名',
      'binder.allAlbums': '全部',
      'tag.all': '🏷️ 全部類型',
      'tag.signed': '✍️ 有簽名',
      'tag.unsigned': '📷 無簽名',
      'tag.2shot': '👫 雙人 2S',
      'tag.solo': '👤 單人 Solo',
      'binder.filterBtn': '🎛️ 篩選',
      'binder.resetBtn': '✕ 重設',
      'binder.sortDateDesc': '📅 新➔舊',
      'binder.sortDateAsc': '📅 舊➔新',
      'binder.sortCreatedDesc': '📥 最新入',
      'binder.posterBtn': '🖼️ 海報',
      'binder.colsLabel': '{n}欄',
      'binder.filterByAlbum': '📁 依相簿篩選：',
      'binder.filterByTag': '🏷️ 依類型標籤篩選：',
      'binder.favActive': '★ 只看最愛中',
      'binder.favInactive': '☆ 篩選最愛',
      'binder.batchTagBtn': '⚡ 批次加標籤',
      'binder.randomBtn': '🎲 隨機抽 ({count}張)',
      'binder.showingCount': '🎴 目前顯示 {count} 張拍立得',
      'binder.multiSelectBtn': '多選標價 / 改場地日期',
      'binder.selectedCount': '☑️ 已選 {count} 張',
      'binder.reselectBtn': '↺ 一鍵取消重選',
      'binder.tapToSelect': '點選卡片打勾',
      'binder.exitBtn': '✕ 退出',
      'binder.selectAllFiltered': '☑️ 全選篩選 ({count})',
      'binder.selectRange': '↔️ 區間連選',
      'binder.selectSameDate': '📅 選同日',
      'binder.emptyFiltered': '此分類或搜尋條件下尚無拍立得',
      'theme.popoverTitle': '🎨 切換全 App 應援主題色',
      'theme.pink': '甜美櫻粉',
      'theme.blue': '晴空天藍',
      'theme.mint': '薄荷翠綠',
      'theme.purple': '夢幻薰紫',
      'theme.yellow': '閃耀檸檬',
      'theme.dark': '演唱會深色',

      'cal.weekdays': ['日', '一', '二', '三', '四', '五', '六'],
      'cal.titleFmt': '{year} 年 {month} 月',
      'cal.allMonthEventsFmt': '{year}年{month}月 全部活動紀錄',

      'stats.totalCards': '總相片數',
      'stats.totalIdols': '成員人數',
      'stats.totalFavs': '最愛珍藏',
      'stats.totalLocs': '地圖足跡',
      'stats.mapTitle': '🗺️ 應援足跡地圖',
      'stats.mapSub': '點擊地圖上的標記可預覽該地拍攝的相片',
      'stats.showAllMarkers': '🔍 顯示全部標記',
      'stats.idolTitle': '📊 各成員收藏數量統計',
      'stats.idolSub': '點擊成員可檢視相片',
      'stats.monthlyTitle': '🗓️ 每月拍攝數量統計',
      'stats.subIdol': '👑 偶像排行',
      'stats.subTags': '🏷️ 類型標籤',
      'stats.subActivity': '🔥 參戰足跡',
      'stats.rangeLabel': '統計範圍：',
      'stats.rangeAll': '全部時間',
      'stats.wrappedBtn': '📸 總結報告圖',
      'stats.ledgerTitle': '應援開支統計帳本',
      'stats.openLedgerBtn': '📖 打開帳本',

      'desk.scatterBtn': '🎲 隨機灑落',
      'desk.arrangeBtn': '🗂️ 整齊排列',
      'desk.themeBtn': '🎨 預設主題',
      'desk.customBgBtn': '🖼️ 自訂背景',
      'desk.allScaleLabel': '🎴 全部卡片大小',
      'desk.denseArrangeBtn': '✨ 密集重排',
      'desk.bgZoomLabel': '🖼️ 背景縮放',
      'desk.changeBgLabel': '📁 換背景',
      'desk.selectedPrompt': '點擊相片操作',
      'desk.singleScaleLabel': '單張大小:',
      'desk.flipBtn': '🔄 翻面',
      'desk.bgModalTitle': '🖼️ 自定義桌布背景與縮放',
      'desk.bgModalStep1': '1️⃣ 選擇自訂背景相片：',
      'desk.pickFromAlbum': '📱 從手機相簿揀相',
      'desk.pickFromCards': '🎴 從已存相片揀選',
      'desk.perfShowing': '⚡ 顯示 {shown}/{total} 張',
      'desk.limit50': '⚡ 50張',
      'desk.limit100': '100張',
      'desk.limitAll': '全部',
      'desk.allAlbums': '📁 全部相簿',
      'desk.favOnly': '⭐ 最愛',

      'edit.addTitle': '✨ 新增拍立得',
      'edit.editTitle': '✏️ 編輯拍立得',
      'edit.memberLabel': '成員 / 對象名稱',
      'edit.memberPlaceholder': '例如：成員名稱',
      'edit.notePlaceholder': '可自由輸入筆記，或點上方按鈕記錄對話：\n我：今日現場氣氛超好！💙\n推し：謝謝來玩！下次再見✨',

      'inspect.memoryBanner': 'CHEKIPOCKET MEMORY',

      'backup.modalTitle': '資料安全備份 & 個人應援設定',
      'backup.modalSub': '本機離線優先儲存 · Google Play 合規架構',
      'backup.tabStorage': '📦 備份與容量保護',
      'backup.tabProfile': '👤 個人檔案 & 私隱',
      'backup.cleanCacheBtn': '🧹 釋放修圖暫存空間',
      'backup.exportBtn': '⬇️ 匯出完整備份檔 (.json · 含拍立得 / 小卡 / 帳本)',
      'backup.importBtn': '⬆️ 選取備份檔匯入還原 (.json)',
      'backup.defaultOshiLabel': '👑 預設主推名稱（新增相片時自動帶入）',
      'backup.defaultOshiPlaceholder': '例如：成員名稱（留空則由您手動填寫）',
      'backup.nicknameLabel': '📢 特典會大字報與分享卡署名',
      'backup.nicknamePlaceholder': '例如：你的應援暱稱',
      'backup.defaultColorLabel': '🎨 新增相片預設背面應援色',
      'backup.saveProfileBtn': '💾 儲存個人應援設定',
      'backup.privacyTitle': '🔒 私隱權與資料安全聲明 (Privacy Policy)',
      'backup.privacy1': '1. 本機離線優先儲存：ChekiPocket 內所有拍立得相片、小卡圖鑑、筆記、應援帳本與行程均預設儲存在您的裝置本機資料庫 (IndexedDB) 與瀏覽器離線快取 (Service Worker)，未經使用者主動操作絕不會自動上傳。',
      'backup.privacy2': '2. 用戶主動啟用的外部連線服務：開發者不設任何中轉伺服器亦不收集個人資料；僅在您主動觸發以下功能時，裝置才會直接連線至對應第三方服務：(a) OpenStreetMap 場地查詢與地圖圖磚（搜尋地名或瀏覽足跡地圖）；(b) Gemini API 影像增強（僅在您自行填入 API Key 並點擊 AI 修復時傳送選取相片）；(c) Google Drive 雲端同步（網頁版選用功能，Android v1.0 改採本機檔案匯出）。',
      'backup.privacy3': '3. 相機與位置權限：相機僅用於拍攝與防反光掃描（關閉視窗或離開頁面即自動停用串流）；前景 GPS 定位僅於您手動查詢／標記場地時觸發（不存取背景位置）。',
      'backup.privacyLinkText': '🌐 開啟完整公開私隱權政策網頁 (privacy.html)',
      'backup.disclaimerText': 'ℹ️ 本應用程式為獨立開發之個人收藏與應援紀錄工具，與富士軟片（FUJIFILM）、INSTAX 或任何藝能事務所無關。',

      'more.title': '🧰 更多應援工具與設定',
      'more.themeTitle': '應援主題色',
      'more.themeSub': '切換色系・深色模式',
      'more.gachaTitle': '幸運抽卡機',
      'more.gachaSub': '每日命定相片運勢',
      'more.ledgerTitle': '應援開支帳本',
      'more.ledgerSub': '特典券・門票雙幣記帳',
      'more.backupTitle': '備份與設定',
      'more.backupSub': '本機保護・個人檔案',
      'more.unbacked': '未備份',
      'more.cloudBtn': '☁️ Google Drive 雲端增量備份',
      'more.cloudNativeHint': '📦 Android v1.0 請使用「備份與設定」匯出／分享本機備份檔（雲端同步預計 v1.1 原生支援）',

      'cd.modalTitle': '應援倒數 & 特典會小本本',
      'cd.modalSub': '記錄下一場見面日與想傾計的話題 ✨',
      'cd.heroTag': '👑 應援行程倒數',
      'cd.heroDefaultEvent': '下一場應援活動',
      'cd.addEventBtn': '+ 新增行程',
      'cd.tabCountdown': '⏳ 應援倒數計時',
      'cd.tabMemo': '💌 話題 & Pose 備忘',
      'cd.daysUnit': 'DAYS 日',
      'cd.hoursUnit': 'HOURS 時',
      'cd.minsUnit': 'MINS 分',
      'cd.formTitle': '✨ 新增 / 修改應援倒數行程',
      'cd.eventTitleLabel': '活動 / 見面名稱 *',
      'cd.eventTitlePlaceholder': '例：週末 Live / 簽名會',
      'cd.idolLabel': '應援對象',
      'cd.idolPlaceholder': '例：成員名稱',
      'cd.dateLabel': '活動日期 *',
      'cd.locLabel': '地點 / 場地',
      'cd.locPlaceholder': '例：東京 / 台北 / 香港',
      'cd.saveBtn': '💾 儲存行程',
      'cd.listTitle': '🗓️ 我的應援倒數清單（點選可切換主顯示）',
      'cd.talkTitle': '💌 特典會話題 & Pose 備忘錄',
      'cd.talkSub': '點「📢 大字報」可全螢幕放大給偶像看！',
      'cd.talkPlaceholder': '輸入想講的內容、話題或拍照姿勢...',
      'cd.addTopicBtn': '+ 加入',
      'cd.flashcardTitle': '💙 特典會應援大字報',
      'cd.flashcardTapClose': '點擊畫面任意處關閉 ✕',

      'pc.newSeriesBtn': '＋新系列',
      'pc.scanCardBtn': '📷 拍真卡入冊',
      'pc.slicerBtn': '✂️ 預覽圖切格墊底',
      'pc.sharedBackBtn': '🎴 設定共用卡背',
      'pc.posterBtn': '🖼️ 下載圖鑑',
      'pc.tradeBtn': '🔁 讓/求換卡',
      'pc.backupBtn': '💾 備份同步',
      'pc.filterAll': '📁 全部',
      'pc.filterOwned': '✨ 已擁有',
      'pc.filterMissing': '🔒 未點亮',
      'pc.filterDup': '🔁 複數/求換',
      'pc.emptyTitle': '還沒有建立小卡圖鑑系列！',
      'pc.emptySub': '貼上官網小卡一覽圖自動切格，或輸入成員人數自動生成空白格位 🃏',
      'pc.quickCountBtn': '⚡ 快速點數',
      'pc.quickCountActive': '⚡ 點數中',
      'pc.toolsBtn': '⚙️ 系列管理與備份工具 ▾',
      'pc.searchPlaceholder': '🔍 跨系列搜尋成員／款式...',
      'pc.tradeOnlyMarked': '🎯 只顯示有「譲／求」嘅小卡（精簡版）',
      'pc.tradeDefaultNote': '面交 / 郵寄交換歡迎 DM ✨',
      'pc.showLabels': '🏷️ 顯示成員名稱與款式',
      'pc.saveAndScanNext': '⏭️ 儲存並掃下一張',
      'pc.filterUnscanned': '📸 未掃真卡',
      'pc.tradeCopyText': '📋 複製文字版【譲／求】',
      'pc.tradeWatermarkPlaceholder': '浮水印 / 聯絡 ID（例：@ig_handle）',
      'pc.editColVariants': '🏷️ 各直排款式名稱（改動即套用整欄）',
      'pc.renameGroupTitle': '✏️ 修改橫排成員名稱',

      'showcase.modalTitle': 'No.1 最愛應援 · ONLY ONE',
      'showcase.countLabel': '至今已累積收藏',
      'showcase.countUnit': '張',

      'native.backExitToast': '再按一次返回鍵即可退出 ChekiPocket',
      'native.cloudV11Title': 'Google Drive 雲端同步將於 v1.1 原生支援',
      'native.cloudV11Msg': '📦 為符合 Android 系統瀏覽器登入安全規範，v1.0 請先使用「📦 備份與設定 -> 匯出完整備份檔 (.json)」透過系統分享保存或轉移資料；原生 Google 登入雲端同步將於 v1.1 推出！',
      'native.shareDone': '✅ 已準備檔案分享 / 儲存',
      'edit.camInAppBtn': '📸 內建相機拍照（不彈回首頁）',
      'edit.galleryBtn': '🖼️ 從相簿選取原圖',
      'edit.camSystemBtn': '📱 改用手機系統相機（備用）',
      'edit.camReloadRecoveredToast': '🔄 系統相機剛才佔用過多記憶體令頁面重整，已自動幫你還原編輯畫面！建議改用「📸 內建相機拍照」就不會彈回首頁。',
      'edit.camPermDeniedToast': '⚠️ 未取得相機權限，請於瀏覽器設定允許相機，或改用「🖼️ 從相簿選取原圖」。',
      'edit.camPhotoRestoredToast': '📸 已自動還原剛才拍攝的相片！',
      'edit.photoDecodeError': '❌ 無法讀取或解碼這張相片（檔案可能過大或格式不支援），請重試或改用內建相機。',
    },

    'ja': {
      'app.docTitle': 'ChekiPocket - 推し活フォト＆トレカバインダー',
      'app.title': 'ChekiPocket',
      'lang.label': '🌐 言語設定 / 介面語言 / Language',
      'lang.zhHant': '繁體中文',
      'lang.ja': '日本語',
      'lang.en': 'English',
      'lang.switched': '✅ 表示言語を日本語に切り替えました',

      'header.stats': '合計 {count} 枚 · ★ {fav}',
      'header.modeCards': '🃏 トレカ',
      'header.modeCheki': '📸 フォト',
      'header.memo': '予定',
      'header.backupTitle': 'バックアップ・設定',
      'header.searchTitle': '検索',
      'header.moreToolsTitle': 'ツール・設定（テーマ / ガチャ / 家計簿 / バックアップ）',

      'search.placeholder': 'メンバー名、会場、アルバム、裏メモを検索...',
      'search.btn': '検索',
      'search.clear': 'クリア',
      'search.found': '🎯 {count} 枚見つかりました',
      'search.binderBtn': '🎴 バインダー表示',
      'search.deskBtn': '🪵 デスクに並べる',
      'search.collapseBtn': '🔼 閉じる',
      'search.compactPrefix': '絞り込み：「{q}」',
      'search.expandBtn': '🖼️ プレビュー / 条件変更',

      'nav.albums': 'アルバム',
      'nav.binder': 'バインダー',
      'nav.calendar': 'カレンダー',
      'nav.stats': '統計',
      'nav.desk': 'デスク',

      'albums.title': '📚 マイアルバム一覧',
      'albums.sub': '「➕ 追加・整理」から既存フォトを自由に分類できます',
      'albums.addBtn': '+ 新規アルバム',
      'albums.poseTitle': '🧩 連写ポーズ・テーマセット館',
      'albums.poseSub': '連写文字ポーズや集合ショットを順番に並べて飾れます ✨',
      'albums.hallBtn': '🏆 記念館',
      'albums.addSetBtn': '+ セット作成',

      'binder.favBtn': '★ お気に入り',
      'binder.albumBarTitle': '📁 アルバム管理',
      'binder.albumBarSub': 'コレクションからこのアルバムへ追加・整理できます',
      'binder.albumAssignBtn': '➕ 追加・整理',
      'binder.unnamed': '未設定',
      'binder.allAlbums': 'すべて',
      'tag.all': '🏷️ すべて',
      'tag.signed': '✍️ サイン有',
      'tag.unsigned': '📷 サイン無',
      'tag.2shot': '👫 2ショット',
      'tag.solo': '👤 ソロ',
      'binder.filterBtn': '🎛️ 絞込',
      'binder.resetBtn': '✕ リセット',
      'binder.sortDateDesc': '📅 新→古',
      'binder.sortDateAsc': '📅 古→新',
      'binder.sortCreatedDesc': '📥 追加順',
      'binder.posterBtn': '🖼️ ポスター',
      'binder.colsLabel': '{n}列',
      'binder.filterByAlbum': '📁 アルバムで絞り込み：',
      'binder.filterByTag': '🏷️ タグで絞り込み：',
      'binder.favActive': '★ お気に入りのみ',
      'binder.favInactive': '☆ お気に入り',
      'binder.batchTagBtn': '⚡ 一括タグ付け',
      'binder.randomBtn': '🎲 ランダム ({count}枚)',
      'binder.showingCount': '🎴 表示中 {count} 枚',
      'binder.multiSelectBtn': '複数選択・価格/日時',
      'binder.selectedCount': '☑️ {count} 枚選択中',
      'binder.reselectBtn': '↺ 選択解除',
      'binder.tapToSelect': 'カードをタップして選択',
      'binder.exitBtn': '✕ 終了',
      'binder.selectAllFiltered': '☑️ すべて選択 ({count})',
      'binder.selectRange': '↔️ 範囲選択',
      'binder.selectSameDate': '📅 同日選択',
      'binder.emptyFiltered': '該当するチェキがありません',
      'theme.popoverTitle': '🎨 テーマカラー切替',
      'theme.pink': 'チェリーピンク',
      'theme.blue': 'スカイブルー',
      'theme.mint': 'ミントグリーン',
      'theme.purple': 'ラベンダー',
      'theme.yellow': 'シトラスイエロー',
      'theme.dark': 'ライブダーク',

      'cal.weekdays': ['日', '月', '火', '水', '木', '金', '土'],
      'cal.titleFmt': '{year}年 {month}月',
      'cal.allMonthEventsFmt': '{year}年{month}月 すべての記録',

      'stats.totalCards': '総枚数',
      'stats.totalIdols': '推し人数',
      'stats.totalFavs': 'お気に入り',
      'stats.totalLocs': '会場スポット',
      'stats.mapTitle': '🗺️ 参戦マップ',
      'stats.mapSub': 'ピンをタップするとその会場のフォトを表示します',
      'stats.showAllMarkers': '🔍 すべて表示',
      'stats.idolTitle': '📊 メンバー別コレクション統計',
      'stats.idolSub': 'タップで一覧を表示',
      'stats.monthlyTitle': '🗓️ 月別撮影数トレンド',
      'stats.subIdol': '👑 ランキング',
      'stats.subTags': '🏷️ タグ別',
      'stats.subActivity': '🔥 参戦履歴',
      'stats.rangeLabel': '集計期間：',
      'stats.rangeAll': '全期間',
      'stats.wrappedBtn': '📸 まとめ画像',
      'stats.ledgerTitle': '推し活収支レポート',
      'stats.openLedgerBtn': '📖 帳簿を開く',

      'desk.scatterBtn': '🎲 ランダム配置',
      'desk.arrangeBtn': '🗂️ 整列',
      'desk.themeBtn': '🎨 デスク背景',
      'desk.customBgBtn': '🖼️ カスタム背景',
      'desk.allScaleLabel': '🎴 全体サイズ',
      'desk.denseArrangeBtn': '✨ 詰め直し',
      'desk.bgZoomLabel': '🖼️ 背景ズーム',
      'desk.changeBgLabel': '📁 背景変更',
      'desk.selectedPrompt': 'フォトを選択して操作',
      'desk.singleScaleLabel': '個別サイズ:',
      'desk.flipBtn': '🔄 裏返す',
      'desk.bgModalTitle': '🖼️ デスク背景とズーム設定',
      'desk.bgModalStep1': '1️⃣ 背景画像を選択：',
      'desk.pickFromAlbum': '📱 端末から選ぶ',
      'desk.pickFromCards': '🎴 保存済みフォトから選ぶ',
      'desk.perfShowing': '⚡ {shown}/{total} 枚表示',
      'desk.limit50': '⚡ 50枚',
      'desk.limit100': '100枚',
      'desk.limitAll': 'すべて',
      'desk.allAlbums': '📁 全アルバム',
      'desk.favOnly': '⭐ お気に入り',

      'edit.addTitle': '✨ フォトを追加',
      'edit.editTitle': '✏️ フォトを編集',
      'edit.memberLabel': 'メンバー名',
      'edit.memberPlaceholder': '例：メンバー名',
      'edit.notePlaceholder': '裏面のメモや特典会レポを自由に記録：\n自分：今日のライブ最高でした！💙\n推し：来てくれてありがとう！✨',

      'inspect.memoryBanner': 'CHEKIPOCKET MEMORY',

      'backup.modalTitle': 'データバックアップ & 個人設定',
      'backup.modalSub': '端末ローカル保存優先 · オフライン対応',
      'backup.tabStorage': '📦 バックアップ・容量',
      'backup.tabProfile': '👤 プロフィール・規約',
      'backup.cleanCacheBtn': '🧹 編集一時キャッシュを削除',
      'backup.exportBtn': '⬇️ バックアップを書き出す (.json · フォト/トレカ/収支)',
      'backup.importBtn': '⬆️ バックアップから復元 (.json)',
      'backup.defaultOshiLabel': '👑 デフォルト推しメンバー（新規登録時に自動入力）',
      'backup.defaultOshiPlaceholder': '例：メンバー名（空欄なら毎回手入力）',
      'backup.nicknameLabel': '📢 カンペ・シェアカード用の署名',
      'backup.nicknamePlaceholder': '例：あなたのニックネーム',
      'backup.defaultColorLabel': '🎨 デフォルトのカード裏面カラー',
      'backup.saveProfileBtn': '💾 プロフィール設定を保存',
      'backup.privacyTitle': '🔒 プライバシーポリシー・データ安全について',
      'backup.privacy1': '1. 端末ローカル優先保存：ChekiPocket内の写真・トレカ図鑑・メモ・収支・予定データはすべて端末内(IndexedDB)およびオフラインキャッシュ(Service Worker)に保存され、利用者の操作なしに自動送信されることはありません。',
      'backup.privacy2': '2. ユーザー操作による外部通信：開発者の独自サーバーでのデータ収集は行いません。以下の機能を自ら実行した場合のみ、ブラウザから該当サービスへ直接接続します：(a) OpenStreetMap（地名検索やマップ表示）；(b) Gemini API（ご自身でAPIキーを入力しAI補正を実行した選択画像のみ送信）；(c) Google Drive同期（Web版オプション・Android v1.0はローカル書き出しを使用）。',
      'backup.privacy3': '3. カメラ・位置情報権限：カメラは撮影・スキャン時のみ使用し、画面を閉じると自動停止します。GPS位置情報は「現在地取得」を押したときのみフォアグラウンドで取得します（バックグラウンド取得なし）。',
      'backup.privacyLinkText': '🌐 公開プライバシーポリシーページを開く (privacy.html)',
      'backup.disclaimerText': 'ℹ️ 本アプリは個人開発の推し活コレクション管理ツールであり、富士フイルム株式会社、INSTAX / チェキ、または特定の芸能事務所とは一切関係のない非公式アプリです。',

      'more.title': '🧰 ツール・表示設定メニュー',
      'more.themeTitle': '推しカラーテーマ',
      'more.themeSub': '配色・ダークモード切替',
      'more.gachaTitle': '今日のラッキーガチャ',
      'more.gachaSub': '思い出の1枚をピックアップ',
      'more.ledgerTitle': '推し活収支帳簿',
      'more.ledgerSub': '特典券・チケット管理',
      'more.backupTitle': 'バックアップ・設定',
      'more.backupSub': '端末保護・プロフィール',
      'more.unbacked': '未バックアップ',
      'more.cloudBtn': '☁️ Google Drive クラウド同期',
      'more.cloudNativeHint': '📦 Android v1.0 は「バックアップ・設定」からJSONファイルを共有保存してください（クラウド同期はv1.1対応予定）',

      'cd.modalTitle': '推し活カウントダウン & トークメモ',
      'cd.modalSub': '次のライブ予定と話したい話題をまとめて管理 ✨',
      'cd.heroTag': '👑 次回イベント',
      'cd.heroDefaultEvent': '次の推し活イベント',
      'cd.addEventBtn': '+ 予定追加',
      'cd.tabCountdown': '⏳ カウントダウン',
      'cd.tabMemo': '💌 トーク＆ポーズメモ',
      'cd.daysUnit': 'DAYS 日',
      'cd.hoursUnit': 'HOURS 時間',
      'cd.minsUnit': 'MINS 分',
      'cd.formTitle': '✨ イベント予定の追加・編集',
      'cd.eventTitleLabel': 'イベント名 *',
      'cd.eventTitlePlaceholder': '例：週末ライブ / リリイベ',
      'cd.idolLabel': '推しメンバー',
      'cd.idolPlaceholder': '例：メンバー名',
      'cd.dateLabel': '開催日 *',
      'cd.locLabel': '会場・エリア',
      'cd.locPlaceholder': '例：東京 / 大阪 / 福岡',
      'cd.saveBtn': '💾 予定を保存',
      'cd.listTitle': '🗓️ カウントダウン一覧（タップで切り替え）',
      'cd.talkTitle': '💌 特典会トーク＆ポーズメモ',
      'cd.talkSub': '「📢 カンペ」ボタンで全画面表示できます！',
      'cd.talkPlaceholder': '話したい話題や撮りたいポーズを入力...',
      'cd.addTopicBtn': '+ 追加',
      'cd.flashcardTitle': '💙 特典会カンペボード',
      'cd.flashcardTapClose': '画面のどこかをタップして閉じる ✕',

      'pc.newSeriesBtn': '＋新規シリーズ',
      'pc.scanCardBtn': '📷 実物スキャン登録',
      'pc.slicerBtn': '✂️ 画像から一括切り出し',
      'pc.sharedBackBtn': '🎴 共通裏面を設定',
      'pc.posterBtn': '🖼️ 図鑑画像書き出し',
      'pc.tradeBtn': '🔁 交換リスト作成',
      'pc.backupBtn': '💾 バックアップ',
      'pc.filterAll': '📁 すべて',
      'pc.filterOwned': '✨ 所持済み',
      'pc.filterMissing': '🔒 未所持',
      'pc.filterDup': '🔁 ダブり・交換',
      'pc.emptyTitle': 'まだトレカ図鑑シリーズがありません',
      'pc.emptySub': '公式リスト画像から自動切り出し、または枠数を入力してバインダーを作成できます 🃏',
      'pc.quickCountBtn': '⚡ クイック計数',
      'pc.quickCountActive': '⚡ 計数中',
      'pc.toolsBtn': '⚙️ シリーズ管理・バックアップ ▾',
      'pc.searchPlaceholder': '🔍 全シリーズからメンバー・柄を検索...',
      'pc.tradeOnlyMarked': '🎯 「譲／求」のカードのみ表示（コンパクト版）',
      'pc.tradeDefaultNote': '手渡し / 郵送での交換歓迎、DMください ✨',
      'pc.showLabels': '🏷️ メンバー名と種類を表示',
      'pc.saveAndScanNext': '⏭️ 保存して次をスキャン',
      'pc.filterUnscanned': '📸 実物未撮影',
      'pc.tradeCopyText': '📋 テキスト版【譲／求】をコピー',
      'pc.tradeWatermarkPlaceholder': '透かし / 連絡先ID（例：@x_handle）',
      'pc.editColVariants': '🏷️ 列ごとの種類名（変更した列全体に適用）',
      'pc.renameGroupTitle': '✏️ メンバー名を編集',

      'showcase.modalTitle': 'No.1 最推し · ONLY ONE',
      'showcase.countLabel': 'これまでに集めた枚数',
      'showcase.countUnit': '枚',

      'native.backExitToast': 'もう一度「戻る」を押すと終了します',
      'native.cloudV11Title': 'Google Drive クラウド同期は v1.1 で対応予定です',
      'native.cloudV11Msg': '📦 Androidの認証セキュリティ仕様のため、v1.0では「📦 バックアップ・設定 → バックアップを書き出す (.json)」から端末保存・共有をご利用ください。ネイティブGoogle連携はv1.1にて対応予定です！',
      'native.shareDone': '✅ ファイル共有・保存の準備が完了しました',
      'edit.camInAppBtn': '📸 内蔵カメラで撮影（安定）',
      'edit.galleryBtn': '🖼️ アルバムから選択',
      'edit.camSystemBtn': '📱 端末の標準カメラを使う（予備）',
      'edit.camReloadRecoveredToast': '🔄 標準カメラ起動中にページが再読み込みされたため、入力内容を復元しました。「📸 内蔵カメラで撮影」を使うとホームに戻らず安定します。',
      'edit.camPermDeniedToast': '⚠️ カメラ権限がありません。設定で許可するか「🖼️ アルバムから選択」をご利用ください。',
      'edit.camPhotoRestoredToast': '📸 先ほど撮影した写真を自動で復元しました！',
      'edit.photoDecodeError': '❌ この写真を読み込めませんでした（サイズ過大または未対応形式）。もう一度お試しください。',
    },

    'en': {
      'app.docTitle': 'ChekiPocket - Instant Photo & Card Binder',
      'app.title': 'ChekiPocket',
      'lang.label': '🌐 App Language / 介面語言 / 言語',
      'lang.zhHant': '繁體中文',
      'lang.ja': '日本語',
      'lang.en': 'English',
      'lang.switched': '✅ Switched interface language to English',

      'header.stats': '{count} total · ★ {fav}',
      'header.modeCards': '🃏 Cards',
      'header.modeCheki': '📸 Photos',
      'header.memo': 'Events',
      'header.backupTitle': 'Backup & Settings',
      'header.searchTitle': 'Search',
      'header.moreToolsTitle': 'More Tools (Theme / Gacha / Ledger / Backup)',

      'search.placeholder': 'Search idol, venue, album, or back notes...',
      'search.btn': 'Search',
      'search.clear': 'Clear',
      'search.found': '🎯 Found {count} photos',
      'search.binderBtn': '🎴 Binder View',
      'search.deskBtn': '🪵 Desk Layout',
      'search.collapseBtn': '🔼 Collapse',
      'search.compactPrefix': 'Filter: "{q}"',
      'search.expandBtn': '🖼️ Expand / Edit',

      'nav.albums': 'Albums',
      'nav.binder': 'Binder',
      'nav.calendar': 'Calendar',
      'nav.stats': 'Stats',
      'nav.desk': 'Desk',

      'albums.title': '📚 My Photo Albums',
      'albums.sub': 'Tap "➕ Assign" to organize existing instant photos into albums',
      'albums.addBtn': '+ New Album',
      'albums.poseTitle': '🧩 Pose Sets & Collections',
      'albums.poseSub': 'Arrange multi-shot pose letters or group photos side by side ✨',
      'albums.hallBtn': '🏆 Hall',
      'albums.addSetBtn': '+ New Set',

      'binder.favBtn': '★ Favs',
      'binder.albumBarTitle': '📁 Album Manager',
      'binder.albumBarSub': 'Select or remove existing photos for this album',
      'binder.albumAssignBtn': '➕ Add / Move Photos',
      'binder.unnamed': 'Unnamed',
      'binder.allAlbums': 'All',
      'tag.all': '🏷️ All',
      'tag.signed': '✍️ Signed',
      'tag.unsigned': '📷 Unsigned',
      'tag.2shot': '👫 2-Shot',
      'tag.solo': '👤 Solo',
      'binder.filterBtn': '🎛️ Filter',
      'binder.resetBtn': '✕ Reset',
      'binder.sortDateDesc': '📅 Newest',
      'binder.sortDateAsc': '📅 Oldest',
      'binder.sortCreatedDesc': '📥 Recent',
      'binder.posterBtn': '🖼️ Poster',
      'binder.colsLabel': '{n}x',
      'binder.filterByAlbum': '📁 Filter by album:',
      'binder.filterByTag': '🏷️ Filter by tag:',
      'binder.favActive': '★ Favorites Only',
      'binder.favInactive': '☆ Favorites',
      'binder.batchTagBtn': '⚡ Batch Tag',
      'binder.randomBtn': '🎲 Random ({count})',
      'binder.showingCount': '🎴 Showing {count} photos',
      'binder.multiSelectBtn': 'Batch Edit / Price',
      'binder.selectedCount': '☑️ {count} selected',
      'binder.reselectBtn': '↺ Clear',
      'binder.tapToSelect': 'Tap cards to select',
      'binder.exitBtn': '✕ Done',
      'binder.selectAllFiltered': '☑️ Select All ({count})',
      'binder.selectRange': '↔️ Range',
      'binder.selectSameDate': '📅 Same Day',
      'binder.emptyFiltered': 'No photos match this filter',
      'theme.popoverTitle': '🎨 App Theme Color',
      'theme.pink': 'Sakura Pink',
      'theme.blue': 'Sky Blue',
      'theme.mint': 'Mint Green',
      'theme.purple': 'Lavender',
      'theme.yellow': 'Lemon Glow',
      'theme.dark': 'Concert Dark',

      'cal.weekdays': ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      'cal.titleFmt': '{year}-{month}',
      'cal.allMonthEventsFmt': 'All Records ({year}-{month})',

      'stats.totalCards': 'Total Photos',
      'stats.totalIdols': 'Members',
      'stats.totalFavs': 'Favorites',
      'stats.totalLocs': 'Venues',
      'stats.mapTitle': '🗺️ Venue Footprint Map',
      'stats.mapSub': 'Tap markers on the map to preview photos taken there',
      'stats.showAllMarkers': '🔍 Fit All Pins',
      'stats.idolTitle': '📊 Collection Count by Member',
      'stats.idolSub': 'Tap a member to inspect',
      'stats.monthlyTitle': '🗓️ Monthly Photo Count',
      'stats.subIdol': '👑 Ranking',
      'stats.subTags': '🏷️ Tags',
      'stats.subActivity': '🔥 Footprints',
      'stats.rangeLabel': 'Range: ',
      'stats.rangeAll': 'All Time',
      'stats.wrappedBtn': '📸 Summary Image',
      'stats.ledgerTitle': 'Fan Expense Ledger',
      'stats.openLedgerBtn': '📖 Open Ledger',

      'desk.scatterBtn': '🎲 Scatter',
      'desk.arrangeBtn': '🗂️ Tidy Grid',
      'desk.themeBtn': '🎨 Desk Theme',
      'desk.customBgBtn': '🖼️ Custom BG',
      'desk.allScaleLabel': '🎴 All Cards Size',
      'desk.denseArrangeBtn': '✨ Pack Grid',
      'desk.bgZoomLabel': '🖼️ BG Zoom',
      'desk.changeBgLabel': '📁 Photo BG',
      'desk.selectedPrompt': 'Tap a photo',
      'desk.singleScaleLabel': 'Size:',
      'desk.flipBtn': '🔄 Flip',
      'desk.bgModalTitle': '🖼️ Desk Background & Zoom',
      'desk.bgModalStep1': '1️⃣ Choose custom background photo:',
      'desk.pickFromAlbum': '📱 Pick from Gallery',
      'desk.pickFromCards': '🎴 Pick from Saved Photos',
      'desk.perfShowing': '⚡ {shown}/{total}',
      'desk.limit50': '⚡ 50',
      'desk.limit100': '100',
      'desk.limitAll': 'All',
      'desk.allAlbums': '📁 All Albums',
      'desk.favOnly': '⭐ Favs',

      'edit.addTitle': '✨ Add Photo',
      'edit.editTitle': '✏️ Edit Photo',
      'edit.memberLabel': 'Member Name',
      'edit.memberPlaceholder': 'e.g. Member Name',
      'edit.notePlaceholder': 'Write back notes or conversation logs:\nMe: Amazing live today! 💙\nOshi: Thank you for coming! ✨',

      'inspect.memoryBanner': 'CHEKIPOCKET MEMORY',

      'backup.modalTitle': 'Backup, Storage & Profile',
      'backup.modalSub': 'Local-First Offline Storage · Google Play Compliant',
      'backup.tabStorage': '📦 Backup & Storage',
      'backup.tabProfile': '👤 Profile & Privacy',
      'backup.cleanCacheBtn': '🧹 Clear Redundant Temp Caches',
      'backup.exportBtn': '⬇️ Export Full Backup (.json · Photos / Cards / Ledger)',
      'backup.importBtn': '⬆️ Import & Restore Backup (.json)',
      'backup.defaultOshiLabel': '👑 Default Favorite Member (auto-filled for new photos)',
      'backup.defaultOshiPlaceholder': 'e.g. Member Name (optional)',
      'backup.nicknameLabel': '📢 Fan Board & Share Card Signature',
      'backup.nicknamePlaceholder': 'e.g. Your Fan Nickname',
      'backup.defaultColorLabel': '🎨 Default Card Back Color',
      'backup.saveProfileBtn': '💾 Save Profile Settings',
      'backup.privacyTitle': '🔒 Privacy Policy & Data Safety',
      'backup.privacy1': '1. Local-First Offline Storage: All photos, trading card sets, notes, expenses, and event countdowns are stored locally on your device (IndexedDB & Service Worker offline cache). Nothing is uploaded automatically.',
      'backup.privacy2': '2. User-Initiated External Services: We operate no developer relay server and collect zero personal telemetry. External requests only occur when you actively use: (a) OpenStreetMap Nominatim/tiles (venue lookup or footprint map); (b) Gemini API enhancement (only sends the chosen image using your own API key); (c) Google Drive Sync (Web option; Android v1.0 uses local file export/share).',
      'backup.privacy3': '3. Camera & Location Permissions: Camera is used solely for photo capture/anti-glare scanning and stops immediately when closed. Foreground GPS runs only when you tap location lookup (never in background).',
      'backup.privacyLinkText': '🌐 Open Public Privacy Policy Page (privacy.html)',
      'backup.disclaimerText': 'ℹ️ Independent personal fan collection organizer. Not affiliated with or endorsed by FUJIFILM Corporation, INSTAX, or any talent agency.',

      'more.title': '🧰 More Tools & Settings',
      'more.themeTitle': 'Theme & Dark Mode',
      'more.themeSub': 'Accent colors & concert dark mode',
      'more.gachaTitle': 'Lucky Memory Gacha',
      'more.gachaSub': 'Daily random photo fortune',
      'more.ledgerTitle': 'Expense Ledger',
      'more.ledgerSub': 'Tickets, merch & multi-currency',
      'more.backupTitle': 'Backup & Settings',
      'more.backupSub': 'Local backup & profile',
      'more.unbacked': 'No Backup',
      'more.cloudBtn': '☁️ Google Drive Incremental Sync',
      'more.cloudNativeHint': '📦 Android v1.0: export/share JSON backups via Backup & Settings (Native Drive sync planned for v1.1)',

      'cd.modalTitle': 'Event Countdown & Talk Memo',
      'cd.modalSub': 'Track upcoming shows and conversation prompts ✨',
      'cd.heroTag': '👑 Next Event',
      'cd.heroDefaultEvent': 'Next Fan Event',
      'cd.addEventBtn': '+ Add Event',
      'cd.tabCountdown': '⏳ Countdown',
      'cd.tabMemo': '💌 Talk & Pose Memo',
      'cd.daysUnit': 'DAYS',
      'cd.hoursUnit': 'HOURS',
      'cd.minsUnit': 'MINS',
      'cd.formTitle': '✨ Add / Edit Event Countdown',
      'cd.eventTitleLabel': 'Event Name *',
      'cd.eventTitlePlaceholder': 'e.g. Weekend Live / Fan Sign',
      'cd.idolLabel': 'Member',
      'cd.idolPlaceholder': 'e.g. Member Name',
      'cd.dateLabel': 'Date *',
      'cd.locLabel': 'Location / Venue',
      'cd.locPlaceholder': 'e.g. Tokyo / Taipei / HK',
      'cd.saveBtn': '💾 Save Event',
      'cd.listTitle': '🗓️ Countdown Events (tap to feature)',
      'cd.talkTitle': '💌 Talk Prompts & Pose Checklist',
      'cd.talkSub': 'Tap "📢 Board" for full-screen message display!',
      'cd.talkPlaceholder': 'Type a message, topic, or pose idea...',
      'cd.addTopicBtn': '+ Add',
      'cd.flashcardTitle': '💙 Fan Message Board',
      'cd.flashcardTapClose': 'Tap anywhere to close ✕',

      'pc.newSeriesBtn': '+ New Series',
      'pc.scanCardBtn': '📷 Scan Card',
      'pc.slicerBtn': '✂️ Sheet Slicer',
      'pc.sharedBackBtn': '🎴 Shared Back',
      'pc.posterBtn': '🖼️ Export Grid',
      'pc.tradeBtn': '🔁 Trade List',
      'pc.backupBtn': '💾 Backup/Sync',
      'pc.filterAll': '📁 All',
      'pc.filterOwned': '✨ Owned',
      'pc.filterMissing': '🔒 Missing',
      'pc.filterDup': '🔁 Duplicates',
      'pc.emptyTitle': 'No Photocard Series Yet!',
      'pc.emptySub': 'Auto-slice an official preview sheet or create slots for each member 🃏',
      'pc.quickCountBtn': '⚡ Quick Count',
      'pc.quickCountActive': '⚡ Counting',
      'pc.toolsBtn': '⚙️ Series & Backup Tools ▾',
      'pc.searchPlaceholder': '🔍 Search members or cards across series...',
      'pc.tradeOnlyMarked': '🎯 Show only "Trade / Want" cards (compact)',
      'pc.tradeDefaultNote': 'In-person or mail trades welcome — DM ✨',
      'pc.showLabels': '🏷️ Show member names & variants',
      'pc.saveAndScanNext': '⏭️ Save & scan next',
      'pc.filterUnscanned': '📸 Unscanned',
      'pc.tradeCopyText': '📋 Copy text list',
      'pc.tradeWatermarkPlaceholder': 'Watermark / Contact ID (e.g. @handle)',
      'pc.editColVariants': '🏷️ Column variant names (applies down column)',
      'pc.renameGroupTitle': '✏️ Rename row member',

      'showcase.modalTitle': 'No.1 Favorite · ONLY ONE',
      'showcase.countLabel': 'Total Collected So Far',
      'showcase.countUnit': 'Cards',

      'native.backExitToast': 'Press back again to exit ChekiPocket',
      'native.cloudV11Title': 'Google Drive Sync Coming in v1.1',
      'native.cloudV11Msg': '📦 Due to Android WebView OAuth restrictions, v1.0 uses local JSON export/share in Backup & Settings. Native Google Sign-In Drive sync will arrive in v1.1!',
      'native.shareDone': '✅ File ready to share or save',
      'edit.camInAppBtn': '📸 In-App Camera (Stable)',
      'edit.galleryBtn': '🖼️ Pick from Gallery',
      'edit.camSystemBtn': '📱 Use System Camera (Fallback)',
      'edit.camReloadRecoveredToast': '🔄 The OS reloaded the tab during System Camera capture — your draft has been restored! Use "In-App Camera" to avoid reloads.',
      'edit.camPermDeniedToast': '⚠️ Camera permission denied. Allow camera access in settings or pick a photo from Gallery.',
      'edit.camPhotoRestoredToast': '📸 Automatically restored your captured photo!',
      'edit.photoDecodeError': '❌ Could not load or decode this photo. Please retry or use the in-app camera.',
    }
  };

  function detectInitialLang() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && SUPPORTED_LANGS.includes(saved)) return saved;
    } catch (_) {}
    try {
      const navLang = (typeof navigator !== 'undefined' && (navigator.language || (Array.isArray(navigator.languages) && navigator.languages[0]))) || 'zh-Hant';
      if (/^ja/i.test(navLang)) return 'ja';
      if (/^zh/i.test(navLang)) return 'zh-Hant';
      return 'en';
    } catch (_) {
      return 'zh-Hant';
    }
  }

  let currentLang = detectInitialLang();

  function formatStr(str, vars) {
    if (!vars || typeof str !== 'string') return str;
    return str.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : ''));
  }

  function t(key, vars) {
    const pack = DICT[currentLang] || DICT['zh-Hant'];
    let val = pack[key];
    if (val === undefined) val = DICT['zh-Hant'][key];
    if (val === undefined) return key;
    if (typeof val === 'string') return formatStr(val, vars);
    return val;
  }

  function syncHtmlAttributes() {
    try {
      if (typeof document === 'undefined') return;
      if (document.documentElement) {
        document.documentElement.lang = currentLang === 'ja' ? 'ja' : (currentLang === 'en' ? 'en' : 'zh-HK');
      }
      document.title = t('app.docTitle');
    } catch (_) {}
  }

  function applyDom() {
    syncHtmlAttributes();
    if (typeof document === 'undefined') return;

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const k = el.getAttribute('data-i18n');
      if (!k) return;
      const v = t(k);
      if (typeof v === 'string') el.textContent = v;
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const k = el.getAttribute('data-i18n-placeholder');
      if (!k) return;
      const v = t(k);
      if (typeof v === 'string') el.placeholder = v;
    });

    document.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const k = el.getAttribute('data-i18n-title');
      if (!k) return;
      const v = t(k);
      if (typeof v === 'string') el.title = v;
    });

    const weekRow = document.getElementById('calendarWeekdaysRow');
    if (weekRow) {
      const days = t('cal.weekdays');
      if (Array.isArray(days) && days.length === 7) {
        [...weekRow.children].forEach((c, idx) => {
          if (days[idx] !== undefined) c.textContent = days[idx];
        });
      }
    }

    document.querySelectorAll('[data-lang-pill]').forEach((btn) => {
      const l = btn.getAttribute('data-lang-pill');
      const active = l === currentLang;
      btn.classList.toggle('bg-cheki-accent', active);
      btn.classList.toggle('text-white', active);
      btn.classList.toggle('bg-white', !active);
      btn.classList.toggle('text-zinc-700', !active);
    });

    const topBadge = typeof document.getElementById === 'function' ? document.getElementById('topLangBadge') : null;
    if (topBadge) {
      topBadge.textContent = currentLang === 'ja' ? '日' : (currentLang === 'en' ? 'EN' : '中');
    }

    if (typeof document.querySelectorAll === 'function') {
      document.querySelectorAll('[data-lang-check]').forEach((el) => {
        const l = el.getAttribute('data-lang-check');
        el.classList.toggle('opacity-0', l !== currentLang);
      });
    }
  }

  function closeQuickLangPopover() {
    const wrap = typeof document.getElementById === 'function' ? document.getElementById('quickLangPopoverWrap') : null;
    if (wrap) wrap.classList.add('hidden');
  }

  function ensureQuickLangPopover() {
    if (typeof document === 'undefined' || !document.body || typeof document.createElement !== 'function') return null;
    let wrap = document.getElementById('quickLangPopoverWrap');
    if (wrap) return wrap;

    wrap = document.createElement('div');
    wrap.id = 'quickLangPopoverWrap';
    wrap.className = 'hidden fixed inset-0 z-50 bg-transparent';
    wrap.innerHTML = `
      <div class="fixed inset-0" onclick="window.closeQuickLangPopover?.()"></div>
      <div id="quickLangPopoverCard" onclick="event.stopPropagation()" class="fixed w-56 rounded-2xl bg-white border-[2.5px] border-cheki-dark shadow-[4px_4px_0_#1e1b18] p-2.5 space-y-2 z-10">
        <div class="flex items-center justify-between border-b-2 border-cheki-dark pb-1.5 px-0.5 gap-1">
          <span data-i18n="lang.label" class="text-[11px] font-black text-zinc-800 truncate">🌐 介面語言 / 言語 / Language</span>
          <button type="button" onclick="window.closeQuickLangPopover?.()" class="w-6 h-6 rounded-full bg-pink-100 border border-cheki-dark text-[11px] font-black leading-none flex items-center justify-center shrink-0">✕</button>
        </div>
        <div class="flex flex-col gap-1.5" id="quickLangPopoverOptions">
          <button type="button" data-lang-pill="zh-Hant" onclick="window.setChekiLanguage?.('zh-Hant')" class="w-full px-3 py-2 rounded-xl border-2 border-cheki-dark text-xs font-black flex items-center justify-between transition bg-white text-zinc-700 active:scale-95">
            <span>🇹🇼 繁體中文</span>
            <span data-lang-check="zh-Hant" class="text-xs font-black">✓</span>
          </button>
          <button type="button" data-lang-pill="ja" onclick="window.setChekiLanguage?.('ja')" class="w-full px-3 py-2 rounded-xl border-2 border-cheki-dark text-xs font-black flex items-center justify-between transition bg-white text-zinc-700 active:scale-95">
            <span>🇯🇵 日本語</span>
            <span data-lang-check="ja" class="text-xs font-black opacity-0">✓</span>
          </button>
          <button type="button" data-lang-pill="en" onclick="window.setChekiLanguage?.('en')" class="w-full px-3 py-2 rounded-xl border-2 border-cheki-dark text-xs font-black flex items-center justify-between transition bg-white text-zinc-700 active:scale-95">
            <span>🇺🇸 English</span>
            <span data-lang-check="en" class="text-xs font-black opacity-0">✓</span>
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
    return wrap;
  }

  function toggleQuickLangPopover(e) {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    if (typeof window.closeTopMoreToolsMenu === 'function') window.closeTopMoreToolsMenu();
    const wrap = ensureQuickLangPopover();
    if (!wrap) return;
    const willOpen = wrap.classList.contains('hidden');
    if (!willOpen) {
      closeQuickLangPopover();
      return;
    }
    const card = document.getElementById('quickLangPopoverCard');
    const btn = document.getElementById('topLangSwitchBtn');
    if (card) {
      if (btn && typeof btn.getBoundingClientRect === 'function' && typeof window !== 'undefined') {
        const r = btn.getBoundingClientRect();
        card.style.top = `${Math.round(r.bottom + 8)}px`;
        card.style.right = `${Math.max(12, Math.round(window.innerWidth - r.right))}px`;
      } else {
        card.style.top = '58px';
        card.style.right = '12px';
      }
    }
    applyDom();
    wrap.classList.remove('hidden');
  }

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('keydown', (e) => {
      if (e && e.key === 'Escape') closeQuickLangPopover();
    });
  }

  function refreshDynamicViews() {
    try {
      if (typeof window.updateHeaderStats === 'function') window.updateHeaderStats();
      if (typeof window.applyUserOshiProfileToApp === 'function') window.applyUserOshiProfileToApp();
      if (typeof window.renderBinder === 'function' && document.getElementById('tab-binder')) window.renderBinder();
      if (typeof window.renderCurrentTab === 'function') window.renderCurrentTab();
      if (typeof window.renderOshiThemePopoverUI === 'function') window.renderOshiThemePopoverUI();
      const backupModal = document.getElementById('backupModal');
      if (backupModal && !backupModal.classList.contains('hidden') && typeof window.renderUpgradedBackupModalUI === 'function') {
        window.renderUpgradedBackupModalUI();
      }
      const cdModal = document.getElementById('countdownModal');
      if (cdModal && !cdModal.classList.contains('hidden') && typeof window.updateCountdownDisplays === 'function') {
        window.updateCountdownDisplays();
      }
      if (window.PCApp) {
        const pcBtn = document.getElementById('topPcModeSwitchBtn');
        if (pcBtn) {
          pcBtn.textContent = window.PCApp.state?.mode === 'pc' ? t('header.modeCheki') : t('header.modeCards');
        }
        if (window.PCApp.state?.mode === 'pc' && typeof window.PCApp.renderDex === 'function') {
          window.PCApp.renderDex();
        }
      }
      if (window.OshiShowcase && typeof window.OshiShowcase.upgradeStatsView === 'function') {
        window.OshiShowcase.upgradeStatsView();
      }
    } catch (err) {
      console.warn('[ChekiI18n] refresh error:', err);
    }
  }

  window.ChekiI18n = {
    SUPPORTED_LANGS,
    DICT,
    getLang() { return currentLang; },
    setLang(lang, showToast = true) {
      if (!SUPPORTED_LANGS.includes(lang)) return currentLang;
      currentLang = lang;
      try { localStorage.setItem(STORAGE_KEY, lang); } catch (_) {}
      closeQuickLangPopover();
      applyDom();
      refreshDynamicViews();
      if (showToast && typeof window.showChekiToast === 'function') {
        window.showChekiToast(t('lang.switched'), 2000);
      }
      return currentLang;
    },
    t,
    applyDom,
    refreshDynamicViews,
    getDefaultCurrency() {
      return currentLang === 'zh-Hant' ? 'HKD' : 'JPY';
    },
    listLanguages() {
      return [...SUPPORTED_LANGS];
    },
    checkCompleteness() {
      const baseKeys = Object.keys(DICT['zh-Hant']);
      const missing = {};
      for (const l of SUPPORTED_LANGS) {
        missing[l] = baseKeys.filter(k => DICT[l]?.[k] === undefined);
      }
      return { baseCount: baseKeys.length, missing };
    }
  };

  window.t = t;
  window.setChekiLanguage = (lang) => window.ChekiI18n.setLang(lang, true);
  window.toggleQuickLangPopover = toggleQuickLangPopover;
  window.closeQuickLangPopover = closeQuickLangPopover;
  syncHtmlAttributes();
})();
