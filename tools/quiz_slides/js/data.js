/* =========================================================================
   KateCademy 題目練習器｜後端資料庫設定
   直接對接你的《KATE老師線上測驗系統 Code.gs》
   ========================================================================= */

const QUIZ_SLIDES_CONFIG = {
  // 你的正式題庫 GAS Web App 網址（/exec 結尾）
  GAS_API_URL: 'https://script.google.com/macros/s/AKfycby59CVtdnD0htFlOFLxQ_Bltkd6xqnzr-OuSwUbjSJqqetaJSaXErR0N9LGv9pielfU/exec',

  // 預設啟動時自動載入的「測驗代碼」或「單元名稱」
  // 留空字串 '' 時，開啟網頁會直接彈出輸入框讓你填代碼／單元／題號
  DEFAULT_CODE: ''
};

// （選用）常用測驗代碼或單元快選按鈕，留空就不會顯示假按鈕
// 之後想放自己常用的真實代碼時，照這樣填進去即可：
// const QUICK_CODES = [
//   { code: '你的真實測驗代碼', label: '按鈕顯示名稱' }
// ];
const QUICK_CODES = [];
