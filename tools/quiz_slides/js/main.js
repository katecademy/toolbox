/* =========================================================================
   KateCademy 題目練習器｜主邏輯與 GAS 題庫串接引擎
   依賴 js/data.js 提供的 QUIZ_SLIDES_CONFIG、QUICK_QUIZ_CONFIGS、BUILTIN_QUESTIONS
   ========================================================================= */

const state = {
  quizCode: QUIZ_SLIDES_CONFIG.DEFAULT_CODE || 'T002',
  quizTitle: '載入中...',
  isOnlineSource: false,
  questions: [],
  currentIndex: 0,
  pickedOptionIndex: null, // 老師點選記錄學生猜測的選項
  isRevealed: false,       // 是否揭示答案與詳解
  fontScale: 1
};

const LETTERS = ['A', 'B', 'C', 'D'];

/* =========================================================================
   1. 題目格式萬用解析器（同時相容試算表中文欄位與常見 JSON 英文欄位）
   ========================================================================= */
function answerToIndex(ans) {
  if (typeof ans === 'number') return ans;
  const str = String(ans || '').trim().toUpperCase();
  if (LETTERS.includes(str)) return LETTERS.indexOf(str);
  if (['1', '2', '3', '4'].includes(str)) return Number(str) - 1;
  return 0;
}

function normalizeQuestionItem(raw, idx) {
  const tagsRaw = raw.tags ?? raw['標籤 (用逗號分隔)'] ?? raw['標籤'] ?? [];
  const tags = Array.isArray(tagsRaw)
    ? tagsRaw
    : String(tagsRaw).split(/[,，、]+/).map((s) => s.trim()).filter(Boolean);

  const options = Array.isArray(raw.options)
    ? raw.options
    : [
        raw['選項A'] ?? raw.optionA ?? raw.A ?? '',
        raw['選項B'] ?? raw.optionB ?? raw.B ?? '',
        raw['選項C'] ?? raw.optionC ?? raw.C ?? '',
        raw['選項D'] ?? raw.optionD ?? raw.D ?? ''
      ].filter((s) => String(s).trim() !== '');

  return {
    id: raw.id ?? raw['題號'] ?? `Q${idx + 1}`,
    tags,
    question: String(raw.question ?? raw['題目內容'] ?? raw.title ?? ''),
    options,
    answerIndex: answerToIndex(raw.answerIndex ?? raw.answer ?? raw['正確答案']),
    explanation: String(raw.explanation ?? raw['詳解'] ?? ''),
    image: String(raw.image ?? raw['圖片來源'] ?? '').trim()
  };
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/* =========================================================================
   2. 題庫載入引擎（依代碼或標籤向 GAS 抓題；未設定網址或離線時自動備援）
   ========================================================================= */
async function fetchFromGas(paramsObj) {
  const baseUrl = (QUIZ_SLIDES_CONFIG.GAS_API_URL || '').trim();
  if (!baseUrl) return null;

  const qs = new URLSearchParams(paramsObj).toString();
  const sep = baseUrl.includes('?') ? '&' : '?';
  const res = await fetch(`${baseUrl}${sep}${qs}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const payload = await res.json();
  const rawList = Array.isArray(payload)
    ? payload
    : (payload.questions || payload.data || payload.items || []);

  if (!Array.isArray(rawList) || rawList.length === 0) {
    throw new Error(payload.error || '雲端查無符合條件的題目');
  }

  return {
    title: payload.title || payload.quizName || '',
    questions: rawList.map(normalizeQuestionItem)
  };
}

async function loadQuizByCode(rawCode) {
  const code = String(rawCode || '').trim().toUpperCase() || QUIZ_SLIDES_CONFIG.DEFAULT_CODE || 'T002';
  state.quizCode = code;

  // 1. 若已在 js/data.js 填入 GAS_API_URL，優先從雲端試算表抓題
  if ((QUIZ_SLIDES_CONFIG.GAS_API_URL || '').trim()) {
    showToast(`☁️ 正在載入 ${code}...`);
    try {
      const remote = await fetchFromGas({ code });
      if (remote) {
        state.questions = remote.questions;
        state.quizTitle = remote.title || `測驗 ${code}`;
        state.isOnlineSource = true;
        state.currentIndex = 0;
        state.pickedOptionIndex = null;
        state.isRevealed = false;
        renderAll();
        showToast(`🟢 已載入「${state.quizTitle}」（${state.questions.length} 題）`);
        return true;
      }
    } catch (err) {
      console.error('雲端題庫讀取失敗：', err);
      showToast(`⚠️ 雲端載入失敗（${err.message}），先切換備援題庫`);
    }
  }

  // 2. 離線備援／示範題庫查詢
  const cfg = QUICK_QUIZ_CONFIGS.find((c) => c.code === code) || QUICK_QUIZ_CONFIGS[0];
  let matched = BUILTIN_QUESTIONS.filter((q) =>
    cfg.tags.every((reqTag) => q.tags.some((t) => t.toLowerCase() === reqTag.toLowerCase()))
  );
  if (matched.length === 0) matched = [...BUILTIN_QUESTIONS];
  if (cfg.mode === '隨機') matched = shuffleArray(matched);

  state.questions = matched.slice(0, cfg.count).map(normalizeQuestionItem);
  state.quizCode = cfg.code;
  state.quizTitle = cfg.title;
  state.isOnlineSource = false;
  state.currentIndex = 0;
  state.pickedOptionIndex = null;
  state.isRevealed = false;
  renderAll();
  return true;
}

async function loadQuizByTag(tagText) {
  const kw = String(tagText || '').trim();
  if (!kw) return;

  // 1. 若已設定 GAS_API_URL，先嘗試以 tag 參數向雲端抓題
  if ((QUIZ_SLIDES_CONFIG.GAS_API_URL || '').trim()) {
    showToast(`☁️ 正在依標籤「${kw}」抓題...`);
    try {
      const remote = await fetchFromGas({ tag: kw });
      if (remote) {
        state.questions = remote.questions;
        state.quizCode = `TAG:${kw}`;
        state.quizTitle = remote.title || `標籤：${kw}`;
        state.isOnlineSource = true;
        state.currentIndex = 0;
        state.pickedOptionIndex = null;
        state.isRevealed = false;
        renderAll();
        showToast(`🟢 已依標籤載入 ${state.questions.length} 題`);
        return;
      }
    } catch (err) {
      console.warn('雲端標籤查詢未命中或未支援，改於本機題庫篩選：', err);
    }
  }

  // 2. 本機備援題庫篩選
  const kwLower = kw.toLowerCase();
  const pool = BUILTIN_QUESTIONS.map(normalizeQuestionItem);
  const matched = pool.filter((q) => q.tags.some((t) => t.toLowerCase().includes(kwLower)));

  if (matched.length === 0) {
    showToast(`找不到包含「${kw}」標籤的題目`);
    return;
  }

  state.questions = matched;
  state.quizCode = `TAG:${kw}`;
  state.quizTitle = `標籤：${kw}`;
  state.isOnlineSource = false;
  state.currentIndex = 0;
  state.pickedOptionIndex = null;
  state.isRevealed = false;
  renderAll();
  showToast(`🏷️ 已篩選出 ${matched.length} 題`);
}

/* =========================================================================
   3. 答題簡報主舞台渲染
   ========================================================================= */
function renderAll() {
  const total = state.questions.length;
  const q = state.questions[state.currentIndex];

  document.getElementById('currentQuizTitle').textContent = `${state.quizCode}｜${state.quizTitle}`;

  const badge = document.getElementById('sourceBadge');
  badge.textContent = state.isOnlineSource ? '🟢 雲端題庫' : '本機示範';
  badge.style.backgroundColor = state.isOnlineSource ? '#e2f5ea' : '#f6eedc';
  badge.style.color = state.isOnlineSource ? '#266b47' : '#8a7262';

  document.getElementById('progressCounter').textContent = total > 0 ? `${state.currentIndex + 1} / ${total}` : '0 / 0';
  document.getElementById('btnPrev').disabled = state.currentIndex <= 0;
  document.getElementById('btnNext').disabled = state.currentIndex >= total - 1;

  if (!q) {
    document.getElementById('questionText').textContent = '目前沒有題目，請點左上角載入題庫。';
    document.getElementById('optionsGrid').innerHTML = '';
    document.getElementById('explanationBox').classList.add('hidden');
    return;
  }

  // 題號與標籤徽章
  const tagsRow = document.getElementById('tagsRow');
  const idChip = `<span class="px-3 py-1 rounded-full bg-[#4b3629] text-[#fcf6e8] font-display text-xs sm:text-sm tracking-wide">${q.id}</span>`;
  const tagChips = q.tags
    .map((t) => `<span class="px-2.5 py-0.5 rounded-full bg-[#f6eedc] border-[1.5px] border-[#4b3629] text-xs font-black text-[#4b3629]">#${t}</span>`)
    .join('');
  tagsRow.innerHTML = idChip + tagChips;

  document.getElementById('btnClearPick').classList.toggle('hidden', state.pickedOptionIndex === null || state.isRevealed);

  // 題幹文字與附圖
  document.getElementById('questionText').textContent = q.question;
  const imgWrap = document.getElementById('questionImageWrap');
  const imgEl = document.getElementById('questionImage');
  if (q.image) {
    imgEl.src = q.image;
    imgEl.onerror = () => imgWrap.classList.add('hidden');
    imgWrap.classList.remove('hidden');
  } else {
    imgWrap.classList.add('hidden');
  }

  // 四大選項渲染
  const grid = document.getElementById('optionsGrid');
  grid.innerHTML = q.options
    .map((optText, idx) => {
      let extraCls = '';
      let statusMark = '';

      if (state.isRevealed) {
        if (idx === q.answerIndex) {
          extraCls = 'is-correct';
          statusMark = '<span class="ml-auto font-display text-xl shrink-0">✓</span>';
        } else if (idx === state.pickedOptionIndex) {
          extraCls = 'is-wrong-picked';
          statusMark = '<span class="ml-auto font-display text-xl text-[#e56256] shrink-0">✕</span>';
        } else {
          extraCls = 'is-dimmed';
        }
      } else if (idx === state.pickedOptionIndex) {
        extraCls = 'is-picked';
      }

      return `
        <button
          type="button"
          data-opt-idx="${idx}"
          class="option-btn ${extraCls} p-4 sm:p-5 flex items-start gap-3.5 w-full"
        >
          <span class="opt-badge shrink-0 w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#fcf6e8] border-2 border-[#4b3629] flex items-center justify-center font-display font-bold text-base sm:text-lg">
            ${LETTERS[idx] || idx + 1}
          </span>
          <span class="pt-0.5 flex-1">${optText}</span>
          ${statusMark}
        </button>`;
    })
    .join('');

  // 揭示答案與詳解狀態
  const expBox = document.getElementById('explanationBox');
  const expText = document.getElementById('explanationText');
  const revealBtn = document.getElementById('btnReveal');

  if (state.isRevealed) {
    expText.textContent = q.explanation || `正確答案為（${LETTERS[q.answerIndex]}）。`;
    expBox.classList.remove('hidden');
    revealBtn.innerHTML = '<span>🙈</span><span>隱藏答案</span>';
    revealBtn.classList.remove('bg-[#f7cf54]');
    revealBtn.classList.add('bg-[#fffdf8]');
  } else {
    expBox.classList.add('hidden');
    revealBtn.innerHTML = '<span>👁️</span><span>顯示答案與詳解</span>';
    revealBtn.classList.add('bg-[#f7cf54]');
    revealBtn.classList.remove('bg-[#fffdf8]');
  }
}

function triggerSlideAnim() {
  const card = document.getElementById('slideCard');
  card.classList.remove('slide-enter');
  void card.offsetWidth;
  card.classList.add('slide-enter');
}

function goToQuestion(idx) {
  if (idx < 0 || idx >= state.questions.length) return;
  state.currentIndex = idx;
  state.pickedOptionIndex = null;
  state.isRevealed = false;
  triggerSlideAnim();
  renderAll();
}

function renderQuickCodeChips() {
  const wrap = document.getElementById('quickCodeChips');
  wrap.innerHTML = QUICK_QUIZ_CONFIGS.map(
    (c) => `
      <button
        type="button"
        data-quick-code="${c.code}"
        class="quick-code-btn px-3 py-1 rounded-full bg-[#fcf6e8] hover:bg-[#f7cf54] border-2 border-[#4b3629] text-xs font-black text-[#4b3629] transition cursor-pointer"
      >
        ${c.code} · ${c.title}
      </button>`
  ).join('');
}

function renderJumpGrid() {
  const grid = document.getElementById('jumpGrid');
  grid.innerHTML = state.questions
    .map((q, idx) => {
      const isCurrent = idx === state.currentIndex;
      return `
        <button
          type="button"
          data-jump-idx="${idx}"
          class="jump-item-btn retro-btn py-2.5 rounded-xl font-display text-base ${
            isCurrent ? 'bg-[#f7cf54] text-[#4b3629]' : 'bg-[#fffdf8] text-[#4b3629]'
          }"
        >
          ${idx + 1}
        </button>`;
    })
    .join('');
}

/* =========================================================================
   4. 輕量提示吐司與彈窗控制
   ========================================================================= */
let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('opacity-0');
  el.classList.add('opacity-100');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('opacity-100');
    el.classList.add('opacity-0');
  }, 2200);
}

function closeAllModals() {
  document.getElementById('bankModal').classList.add('hidden');
  document.getElementById('jumpModal').classList.add('hidden');
}

/* =========================================================================
   5. 事件綁定（支援鍵鼠、簡報翻頁筆與平板觸控）
   ========================================================================= */
function bindEvents() {
  document.getElementById('btnPrev').addEventListener('click', () => goToQuestion(state.currentIndex - 1));
  document.getElementById('btnNext').addEventListener('click', () => goToQuestion(state.currentIndex + 1));
  document.getElementById('btnReveal').addEventListener('click', () => {
    state.isRevealed = !state.isRevealed;
    renderAll();
  });

  // 選項點擊（記錄學生猜測，再點一次可取消）
  document.getElementById('optionsGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('.option-btn');
    if (!btn) return;
    const idx = Number(btn.dataset.optIdx);
    state.pickedOptionIndex = state.pickedOptionIndex === idx ? null : idx;
    renderAll();
  });

  document.getElementById('btnClearPick').addEventListener('click', () => {
    state.pickedOptionIndex = null;
    renderAll();
  });

  // 字級縮放
  document.getElementById('btnFontDown').addEventListener('click', () => {
    state.fontScale = Math.max(0.75, +(state.fontScale - 0.1).toFixed(2));
    document.documentElement.style.setProperty('--q-scale', String(state.fontScale));
  });

  document.getElementById('btnFontUp').addEventListener('click', () => {
    state.fontScale = Math.min(1.45, +(state.fontScale + 0.1).toFixed(2));
    document.documentElement.style.setProperty('--q-scale', String(state.fontScale));
  });

  // 打亂題序
  document.getElementById('btnShuffleNow').addEventListener('click', () => {
    if (state.questions.length <= 1) return;
    state.questions = shuffleArray(state.questions);
    goToQuestion(0);
    showToast('🔀 已重新打亂題目順序');
  });

  // 全螢幕
  document.getElementById('btnFullscreen').addEventListener('click', async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch (err) {
      showToast('目前視窗不支援全螢幕切換');
    }
  });

  // 鍵盤與簡報筆快捷鍵
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (!document.getElementById('bankModal').classList.contains('hidden')) return;
    if (!document.getElementById('jumpModal').classList.contains('hidden')) return;

    if (e.key === 'ArrowRight' || e.key === 'PageDown') {
      e.preventDefault();
      goToQuestion(state.currentIndex + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
      e.preventDefault();
      goToQuestion(state.currentIndex - 1);
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      state.isRevealed = !state.isRevealed;
      renderAll();
    }
  });

  // 題庫載入彈窗
  document.getElementById('btnOpenBankModal').addEventListener('click', () => {
    document.getElementById('inputQuizCode').value = state.quizCode.startsWith('TAG:') ? '' : state.quizCode;
    document.getElementById('bankModal').classList.remove('hidden');
  });

  document.getElementById('btnLoadByCode').addEventListener('click', async () => {
    const codeVal = document.getElementById('inputQuizCode').value.trim();
    closeAllModals();
    await loadQuizByCode(codeVal);
  });

  document.getElementById('inputQuizCode').addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const codeVal = e.target.value.trim();
      closeAllModals();
      await loadQuizByCode(codeVal);
    }
  });

  document.getElementById('quickCodeChips').addEventListener('click', async (e) => {
    const btn = e.target.closest('.quick-code-btn');
    if (!btn) return;
    closeAllModals();
    await loadQuizByCode(btn.dataset.quickCode);
  });

  document.getElementById('btnFilterByTag').addEventListener('click', async () => {
    const tagVal = document.getElementById('inputTagFilter').value.trim();
    if (!tagVal) return;
    closeAllModals();
    await loadQuizByTag(tagVal);
  });

  document.getElementById('inputTagFilter').addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const tagVal = e.target.value.trim();
      if (!tagVal) return;
      closeAllModals();
      await loadQuizByTag(tagVal);
    }
  });

  // 跳題九宮格彈窗
  document.getElementById('btnOpenJumpModal').addEventListener('click', () => {
    renderJumpGrid();
    document.getElementById('jumpModal').classList.remove('hidden');
  });

  document.getElementById('jumpGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('.jump-item-btn');
    if (!btn) return;
    closeAllModals();
    goToQuestion(Number(btn.dataset.jumpIdx));
  });

  // 關閉彈窗
  document.querySelectorAll('.close-modal').forEach((btn) => {
    btn.addEventListener('click', closeAllModals);
  });
}

/* =========================================================================
   6. 啟動初始化
   ========================================================================= */
window.onload = async function () {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('embed') === '1') {
      document.body.classList.add('is-embedded');
    }

    renderQuickCodeChips();
    bindEvents();

    const initTag = params.get('tag');
    const initCode = params.get('code') || QUIZ_SLIDES_CONFIG.DEFAULT_CODE || 'T002';

    if (initTag) {
      await loadQuizByTag(initTag);
    } else {
      await loadQuizByCode(initCode);
    }
  } catch (err) {
    console.error('題目練習器初始化失敗：', err);
  }
};
