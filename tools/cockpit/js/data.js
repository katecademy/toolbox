/* =========================================================================
   KateCademy 上課駕駛艙｜純資料設定檔
   ★ 存放位置：toolbox/tools/cockpit/js/data.js ★
   日後新增簡報、改班級選單，通通改這個檔案即可！
   ========================================================================= */

const COCKPIT_CONFIG = {
  // 本機進度暫存鍵值（各自記住每班的簡報、備忘與秩序星）
  STORAGE_KEY: 'katecademy_cockpit_state_v1',

  // 秩序星閃爍滿幾毫秒後再點會恢復（10000 = 10 秒）
  STAR_RECOVER_MS: 7000,

  // 預設啟動班級（須對應下方 COCKPIT_CLASSES 的代碼）
  DEFAULT_CLASS: '301',

  // 選配：點擊「🔄 掃描」時自動偵測 GitHub slides/ 新簡報用
  GITHUB_OWNER: 'katecademy',
  GITHUB_REPO: 'toolbox',
  SLIDES_DIR: 'slides'
};

// 👇 班級切換選單（依你本學期任教班級自由增減）
const COCKPIT_CLASSES = [
  { id: '301', label: '301 班' },
  { id: '302', label: '302 班' },
  { id: '303', label: '303 班' },
  { id: '601', label: '601 班' },
  { id: '602', label: '602 班' },
  { id: '603', label: '603 班' }
];

// 👇 slides/ 資料夾簡報清單（相對於 toolbox/tools/cockpit/ 的路徑）
// 新增簡報時，複製下方 { ... } 貼上並改好路徑即可！
const SLIDES_LIST = [
  {
    id: 'social_norms',
    category: '公民',
    icon: '⚖️',
    short: '社會規範',
    url: '../../slides/civics/social_norms/'
  }
];

// 四大內建工具路徑（相對於 toolbox/tools/cockpit/）
const TOOLS_CONFIG = {
  quiz: {
    icon: '📽️',
    title: '題目練習',
    url: '../quiz_slides/?embed=1'
  },
  lottery: {
    icon: '🎱',
    title: '抽籤機',
    url: '../lottery/?embed=1'
  },
  notes: {
    icon: '📝',
    title: '大字報',
    url: '../notes/?embed=1'
  },
  points: {
    icon: '⭐',
    title: '課堂積分系統',
    url: '../points/'
  }
};
