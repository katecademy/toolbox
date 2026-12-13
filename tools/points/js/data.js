/* =========================================================================
   KateCademy 積分系統｜純設定與商品資料庫
   ★ 上線前只需要把 Step 3 拿到的 GAS 網址貼進下方 GAS_API_URL 即可！★
   日後要調整商品價格、新增加減分快捷理由，也都只要改這個檔案。
   ========================================================================= */

const POINTS_CONFIG = {
  // 👇 請把你在 Step 3 部署拿到的網頁應用程式網址（/exec 結尾）貼在引號裡面！
  // 例如：'https://script.google.com/macros/s/AKfycbxxxx.../exec'
  GAS_API_URL: 'https://script.google.com/macros/s/AKfycbyXUjOPbRm_tidm0fDoRrepBgwnTatosPH4xO6odDYHZVj8vdO-HUZulBhnHciKC_IZTw/exec',

  // 秩序星閃爍滿幾毫秒後再點擊會恢復原狀（10000 = 10 秒）
  STAR_RECOVER_MS: 7000,

  // 本機暫存鍵值（存今日分組與斷網待補傳佇列）
  GROUPS_STORAGE_KEY: 'katecademy_points_groups_v1',
  QUEUE_STORAGE_KEY: 'katecademy_points_offline_queue_v1',
  PIN_SESSION_KEY: 'katecademy_points_pin_v1'
};

// 8 組專屬幾何花紋與配色（對應 index.html 內的 SVG Pattern）
const GROUP_THEMES = [
  { name: '活力橘點', color: '#e86c3a', soft: '#fff1eb', pattern: 'pat-dot' },
  { name: '芥末斜紋', color: '#f7c53b', soft: '#fffbeb', pattern: 'pat-stripe' },
  { name: '薄荷山形', color: '#8ec7b7', soft: '#effaf6', pattern: 'pat-chevron' },
  { name: '櫻粉圓環', color: '#f4a8b8', soft: '#fff2f5', pattern: 'pat-ring' },
  { name: '丹寧直條', color: '#3d6b99', soft: '#edf4fa', pattern: 'pat-border' },
  { name: '珊瑚波浪', color: '#e05a5a', soft: '#fff0f0', pattern: 'pat-wave' },
  { name: '柔薰方塊', color: '#c9b3e0', soft: '#f7f3fc', pattern: 'pat-lavender' },
  { name: '晴空斜點', color: '#6ab7e6', soft: '#eef8fe', pattern: 'pat-sky' }
];

// 個人加減分快捷按鈕清單（可自由增刪與改分）
const QUICK_REASONS = {
  positive: [
    { icon: '🙋', label: '踴躍發言', delta: 1, bg: '#8ec7b7' },
    { icon: '🤝', label: '幫助同學', delta: 2, bg: '#f7c53b' },
    { icon: '📝', label: '任務完成', delta: 1, bg: '#e9f1f8' },
    { icon: '🌟', label: '表現優異', delta: 3, bg: '#c9b3e0' }
  ],
  negative: [
    { icon: '💬', label: '干擾秩序', delta: -1, bg: '#f4a8b8' },
    { icon: '🎒', label: '未帶用品', delta: -1, bg: '#f4a8b8' }
  ]
};

// 積分商店商品清單（可自由改價、改名或新增品項）
const SHOP_ITEMS = [
  {
    id: 'quiz_boss',
    icon: '😈',
    name: '出題大魔王',
    cost: 10,
    desc: '在「考考人」系統裡親自出一題考大家！',
    color: '#e86c3a',
    pattern: 'pat-dot'
  },
  {
    id: 'one_min_stage',
    icon: '🎤',
    name: '一分鐘舞台',
    cost: 15,
    desc: '上課擁有專屬一分鐘，唱歌、講笑話或分享自由發揮！',
    color: '#f7c53b',
    pattern: 'pat-stripe'
  },
  {
    id: 'game_streamer',
    icon: '🎮',
    name: '遊戲實況主',
    cost: 12,
    desc: '上課玩老師的互動教學遊戲時，由你上台當操作員！',
    color: '#8ec7b7',
    pattern: 'pat-chevron'
  },
  {
    id: 'skip_one_q',
    icon: '✂️',
    name: '學單少一題',
    cost: 8,
    desc: '指定本次學習單免寫一題（基本題或指定題目適用）。',
    color: '#f4a8b8',
    pattern: 'pat-ring'
  },
  {
    id: 'shield_pass',
    icon: '🛡️',
    name: '單次免罰券',
    cost: 10,
    desc: '免除一次小處罰或補寫作業，關鍵時刻救命神卡！',
    color: '#c9b3e0',
    pattern: 'pat-lavender'
  }
];

/* =========================================================================
   自然課固定分組名單（一學期換分組時，直接改這裡的座號即可！）
   格式：'班級代碼': [ { label: '第 1 桌', members: [座號陣列] }, ... ]
   💡 班級代碼（如 '601'）要跟試算表「名單與總分」A 欄的班級名稱一樣喔！
   ========================================================================= */
const FIXED_GROUPS = {
  '301': [
    { label: '第 1 組', members: [12, 23, 18, 9] },
    { label: '第 2 組', members: [5, 7, 15, 14, 11, 19] },
    { label: '第 3 組', members: [4, 13, 17, 6] },
    { label: '第 4 組', members: [1, 22, 24] },
    { label: '第 5 組', members: [20, 10, 21, 25] },
    { label: '第 6 組', members: [16, 2, 3, 8] }
  ],
  '909': [
    { label: '第 1 組', members: [1, 2, 3, 4] },
    { label: '第 2 組', members: [5, 6, 7, 8] },
    { label: '第 3 組', members: [9, 10, 11, 12] },
    { label: '第 4 組', members: [13, 14, 15, 16] },
    { label: '第 5 組', members: [17, 18, 19, 20] },
    { label: '第 6 組', members: [21, 22, 23, 24, 25, 26] }
  ]
};
