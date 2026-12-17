/* =========================================================================
   KateCademy 題目練習器｜多科目題庫設定檔
   ★ 日常新增科目（自然、地理、家教等），只需要在 QUESTION_BANKS 多加一行！★
   ========================================================================= */

const QUIZ_SLIDES_CONFIG = {
  // 預設選中的科目題庫 id（須對應下方 QUESTION_BANKS 的 id）
  DEFAULT_BANK_ID: 'social',

  // 預設啟動時自動載入的「測驗代碼」或「單元名稱」
  // 留空字串 '' 時，開啟網頁會直接彈出視窗讓你選科目＋輸入代碼
  DEFAULT_CODE: '',

  // 本機記憶上次選中的科目題庫
  BANK_STORAGE_KEY: 'katecademy_quiz_slides_bank_v1'
};

// 👇 多科目題庫清單（每個科目各自綁定自己的 Google 試算表 GAS 網址）
const QUESTION_BANKS = [
  {
    id: 'social',
    icon: '🌍',
    name: '社會科題庫',
    apiUrl: 'https://script.google.com/macros/s/AKfycby59CVtdnD0htFlOFLxQ_Bltkd6xqnzr-OuSwUbjSJqqetaJSaXErR0N9LGv9pielfU/exec'
  },
  {
    id: 'science',
    icon: '🔬',
    name: '自然科題庫',
    apiUrl: 'https://script.google.com/macros/s/AKfycbzoh2GBt8tGfeeze4L4HFUfdbHtY9G3TsB2iT170ufanzgRAk5KBxPQRXfZZ4oRvTTz/exec'
  }
];

// （選用）常用測驗代碼或單元快選按鈕
// 若有填 bankId，點擊時會自動切換到該科目題庫再抓題
// 範例：
// const QUICK_CODES = [
//   { bankId: 'social', code: '6401', label: '六上 4-1 社會規範' },
//   { bankId: 'science', code: '3003', label: '三上 U3 奇妙的空氣' }
// ];
const QUICK_CODES = [];
