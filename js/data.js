/* =========================================================================
   上課工具箱｜純資料設定檔
   ★ 日常維護只需要修改這個檔案！★
   想新增工具時，複製下方 { ... } 區塊貼到陣列裡即可。
   ========================================================================= */

const TOOLBOX_CONFIG = {
  title: 'KAYTOOLBOX',
  searchPlaceholder: '搜尋工具名稱、說明或標籤...',
  footerText: '© 2026 Classroom Toolbox',
  openLinksInNewTab: true // 設為 true 時，點擊工具卡片會自動另開分頁
};

/* =========================================================================
   工具清單資料庫
   欄位說明：
   - id: 唯一識別碼（英文小寫不重複即可）
   - icon: 顯示的 Emoji 圖示
   - title: 工具名稱
   - desc: 工具簡短說明（支援使用 \n 直接換行）
   - url: 工具網址（尚未上線請填 '#'）
   - tags: 關鍵字標籤陣列（方便搜尋，例如 ['計分', '小組']）
   - status: 'ready'（已上線）或 'coming-soon'（建置中，會自動顯示標章）
   ========================================================================= */
const TOOLS_DATA = [
   {
    id: 'points',
    icon: '🚀',
    title: '開火箭囉駕駛艙',
    desc: '待補',
    url: './tools/cockpit/',
    tags: ['上課', '火箭', '簡報'],
    status: 'ready'
  },
   {
    id: 'points',
    icon: '⭐️',
    title: '積分與商店',
    desc: '待補',
    url: './tools/points/',
    tags: ['積分', '兌換'],
    status: 'ready'
  },
    {
    id: 'quiz_slides',
    icon: '📽️',
    title: '題目練習',
    desc: '全班一起練習題目，抽人回答',
    url: './tools/quiz_slides/',
    tags: ['投影', '題庫', '複習'],
    status: 'ready'
  }, 
    {
    id: 'lottery',
    icon: '🌠',
    title: '抽抽誰',
    desc: '待補',
    url: './tools/lottery/',
    tags: ['隨機', '抽籤'],
    status: 'ready'
  },
   {
    id: 'notes',
    icon: '🈂️',
    title: '大字報',
    desc: '待補',
    url: './tools/notes/',
    tags: ['打字', '破喉嚨專用'],
    status: 'ready'
  },
   {
    id: 'child_rights_rpg_games',
    icon: '👧',
    title: '兒童權利',
    desc: '待補',
    url: './games/civics/child_rights_rpg/',
    tags: ['文字遊戲', '模擬', '互動', '歷史', '公民'],
    status: 'ready'
  },
   {
    id: 'illiteracy_rpg_games',
    icon: '📝',
    title: '文盲體驗',
    desc: '待補',
    url: './games/history/illiteracy_rpg/',
    tags: ['文字遊戲', '模擬', '互動', '歷史', '公民'],
    status: 'ready'
  },
   {
    id: 'precipitation_types_games',
    icon: '☔️',
    title: '降雨製造機',
    desc: '三種主要降水類型互動動畫。',
    url: './games/geography/precipitation_types/',
    tags: ['動畫', '模擬', '互動','地理'],
    status: 'ready'
  },
   {
    id: 'stock_simulator_games',
    icon: '📈',
    title: '股票交易模擬器',
    desc: '待補',
    url: './games/civics/stock_simulator/',
    tags: ['理財', '模擬', '互動', '公民'],
    status: 'ready'
  },
   {
    id: 'social_norms_slides',
    icon: '🎤',
    title: '簡報｜社會規範',
    desc: '說明待新增',
    url: './slides/civics/social_norms/',
    tags: ['簡報', '公民'],
    status: 'ready'
  },
    {
    id: 'respect_unique_work_slides',
    icon: '🎤',
    title: '習作｜尊重他人題目',
    desc: '說明待新增',
    url: './slides/SEL/respect_unique_work/',
    tags: ['簡報', '公民'],
    status: 'ready'
  },
   {
    id: 'privacy_rights_slides',
    icon: '🎤',
    title: '隱私',
    desc: '說明待新增',
    url: './slides/civics/privacy_rights/',
    tags: ['簡報', '公民'],
    status: 'ready'
  },
     {
    id: 'privacy_rights_slides',
    icon: '🎤',
    title: '隱私',
    desc: '說明待新增',
    url: './slides/SEL/bully/',
    tags: ['簡報', '公民'],
    status: 'ready'
  },
   
    {
    id: 'tribal_theater_slides',
    icon: '🎤',
    title: '社會契約劇場',
    desc: '說明待新增',
    url: './slides/civics/tribal_theater/',
    tags: ['簡報', '歷史', '公民'],
    status: 'ready'
  },
   {
    id: 'writing_practice_slides',
    icon: '🎤',
    title: '寫問答題訣竅｜尊重',
    desc: '說明待新增',
    url: './slides/SEL/writing_practice/',
    tags: ['簡報', '歷史', '公民'],
    status: 'ready'
  },
   {
    id: 'constitution_slides',
    icon: '🎤',
    title: '憲法',
    desc: '說明待新增',
    url: './slides/civics/constitution/',
    tags: ['簡報', '歷史', '公民'],
    status: 'ready'
  },
  {
    id: 'coming-soon-slot',
    icon: '🛠️',
    title: '工具建置中...',
    desc: '未來開發的新工具可以放在這裡。',
    url: '#',
    tags: ['規劃中'],
    status: 'coming-soon'
  }
];
