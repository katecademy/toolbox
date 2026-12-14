/* =========================================================================
   KateCademy 物理扭蛋球抽籤機｜班級名單與系統參數檔
   ★ 日常修改班級、人數、轉出空號，只需要改這個檔案裡的 DEFAULT_CLASSES！★
   ========================================================================= */

const LOTTERY_CONFIG = {
  // 瀏覽器本機暫存鍵值（會記住老師在網頁上臨時調整過的請假與空號）
  STORAGE_KEY: 'katecademy_capsule_lottery_v1',

  // =========================================================================
  // 🔮【未來擴充預留】集中式雲端班級名單 API（現階段請保持空字串 ''）
  // 未來若想讓「積分系統、抽籤機、其他教具」共用同一份 Google 試算表名單，
  // 只要把 GAS Web App 網址貼進來，main.js 裡的 fetchRemoteClassesIfConfigured()
  // 就會自動接手讀取雲端班級名單！
  // =========================================================================
  ROSTER_API_URL: '',
  ROSTER_API_PIN: '',

  // 預設啟動時顯示的班級代號（需對應下方 DEFAULT_CLASSES 的鍵值）
  DEFAULT_CLASS_ID: '301',

  // 復古扭蛋球 7 種配色（每班每個座號會依雜湊值永久綁定其中一色）
  BALL_COLORS: [
    '#e56256', // 珊瑚紅
    '#f29f4b', // 蜜柑橘
    '#f6cf4d', // 奶油黃
    '#63b77a', // 草地綠
    '#589ee0', // 天空藍
    '#d972a6', // 草莓粉
    '#9d84d1'  // 葡萄紫
  ],

  /* =======================================================================
     👇 班級名單設定區（開學或換班時直接改這裡即可！）
     欄位說明：
     - name：下拉選單顯示名稱
     - maxSeat：班級最大座號（會產生 1 ～ maxSeat）
     - missingSeats：固定空號／轉出座號陣列（例如 [7, 19]，代表永遠不會掉出這幾顆球）
     - absentSeats：預設請假座號（平常保持 []，上課時直接在畫面按「設定」填即可）
     ======================================================================= */
  DEFAULT_CLASSES: {
     '301': { name: '301 班', maxSeat: 25, missingSeats: [], absentSeats: [] },
     '302': { name: '302 班', maxSeat: 24, missingSeats: [], absentSeats: [] },
     '303': { name: '303 班', maxSeat: 23, missingSeats: [], absentSeats: [] },
     '601': { name: '601 班', maxSeat: 23, missingSeats: [9], absentSeats: [] },
     '602': { name: '602 班', maxSeat: 22, missingSeats: [], absentSeats: [] },
     '603': { name: '603 班', maxSeat: 23, missingSeats: [], absentSeats: [] },
     'group6': { name: '每組 1～6 號', maxSeat: 6, missingSeats: [], absentSeats: [] },
     'custom': { name: '自訂數字1-50', maxSeat: 50, missingSeats: [], absentSeats: [] }
  }
};
