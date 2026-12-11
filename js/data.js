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
    id: 'classroom-projector',
    icon: '🍓',
    title: '考考人來襲',
    desc: '題目投影｜文字輸入框｜抽籤系統',
    url: './tools/projector/',
    tags: ['投影', '題庫', '抽籤', '複習'],
    status: 'ready'
  }, 
  {
    id: 'social-scoreboard',
    icon: '📊',
    title: '小組計分板',
    desc: '紀錄各組加扣分，具備本機暫存功能，重新整理不消失。',
    url: 'https://你的帳號.github.io/social-scoreboard/',
    tags: ['計分', '小組', '競賽'],
    status: '規劃中'
  },
  {
    id: 'science-randomizer',
    icon: '🎲',
    title: '隨機抽籤機',
    desc: '輸入名單進行隨機抽籤，適合課堂問答與分配任務。',
    url: 'https://你的帳號.github.io/science-randomizer/',
    tags: ['抽籤', '點名', '互動'],
    status: '規劃中'
  },
  {
    id: 'classroom-timer',
    icon: '⏳',
    title: '活動計時器',
    desc: '大字體倒數計時器，時間到會發出提示音。',
    url: 'https://你的帳號.github.io/classroom-timer/',
    tags: ['計時', '倒數', '控時'],
    status: '規劃中'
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
