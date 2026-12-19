/* =========================================================================
   KateCademy 題目練習器｜多科目題庫切換＆正式 GAS 抓題引擎
   100% 對接你的 Code.gs：
   - 支援在彈窗下拉選單切換不同科目試算表（社會／自然／地理…）
   - 支援網址參數直連：?bank=science&unit=3003 或 ?bank=social&ids=...
   - 本機自動記憶上次使用的科目題庫
   ========================================================================= */

const state = {
  currentBankId: '',       // 目前選中的科目題庫 id
  queryLabel: '',          // 目前載入的代碼／單元／題號標籤
  statusText: '尚未載入',   // 頂部狀態徽章文字
  statusOk: false,
  errorMessage: '',        // 若載入失敗或未開放，直接顯示在主畫面
  questions: [],
  currentIndex: 0,
  pickedOptionIndex: null, // 老師點選記錄學生猜測的選項
  isRevealed: false,       // 是否揭示答案與詳解
  fontScale: 1
};

const LETTERS = ['A', 'B', 'C', 'D'];

/* =========================================================================
   0. 多科目題庫管理工具
   ========================================================================= */
function getBanksList() {
  if (typeof QUESTION_BANKS !== 'undefined' && Array.isArray(QUESTION_BANKS) && QUESTION_BANKS.length > 0) {
    return QUESTION_BANKS;
  }
  // 向下相容舊版單一網址設定
  if (typeof QUIZ_SLIDES_CONFIG !== 'undefined' && QUIZ_SLIDES_CONFIG.GAS_API_URL) {
    return [{ id: 'default', icon: '📚', name: '預設題庫', apiUrl: QUIZ_SLIDES_CONFIG.GAS_API_URL }];
  }
  return [];
}

function getCurrentBank() {
  const list = getBanksList();
  return list.find((b) => b.id === state.currentBankId) || list[0] || null;
}

function setCurrentBank(bankId) {
  const list = getBanksList();
  const target = list.find((b) => b.id === bankId);
  if (!target) return;
  state.currentBankId = target.id;
  try {
    if (QUIZ_SLIDES_CONFIG.BANK_STORAGE_KEY) {
      localStorage.setItem(QUIZ_SLIDES_CONFIG.BANK_STORAGE_KEY, target.id);
    }
  } catch (e) {}
  const sel = document.getElementById('selectQuestionBank');
  if (sel) sel.value = target.id;
  updateHeaderStatus();
}

function renderBankSelector() {
  const sel = document.getElementById('selectQuestionBank');
  if (!sel) return;
  const list = getBanksList();
  sel.innerHTML = list
    .map((b) => {
      const readyTag = (b.apiUrl || '').trim() ? '' : '（尚未填入網址）';
      return `<option value="${b.id}" ${b.id === state.currentBankId ? 'selected' : ''}>${b.icon || '📚'} ${b.name}${readyTag}</option>`;
    })
    .join('');
}

/* =========================================================================
   1. 題目格式解析器（100% 對應你的 Code.gs 欄位與選項物件結構）
   ========================================================================= */
function answerToIndex(ans, optionKeys) {
  const str = String(ans || '').trim().toUpperCase();
  if (Array.isArray(optionKeys) && optionKeys.includes(str)) {
    return optionKeys.indexOf(str);
  }
  if (LETTERS.includes(str)) return LETTERS.indexOf(str);
  if (['1', '2', '3', '4'].includes(str)) return Number(str) - 1;
  return 0;
}

function normalizeQuestionItem(raw, idx) {
  let options = [];
  if (Array.isArray(raw.options)) {
    options = raw.options
      .map((opt, i) => {
        if (opt && typeof opt === 'object') {
          return {
            key: String(opt.key || LETTERS[i] || i + 1).trim().toUpperCase(),
            text: String(opt.text ?? '').trim()
          };
        }
        return {
          key: LETTERS[i] || String(i + 1),
          text: String(opt ?? '').trim()
        };
      })
      .filter((o) => o.text !== '');
  }

  const optionKeys = options.map((o) => o.key);

  const rawTag = raw.tag ?? raw.tags ?? '';
  const tags = Array.isArray(rawTag)
    ? rawTag.map((s) => String(s).trim()).filter(Boolean)
    : String(rawTag).split(/[,，、]+/).map((s) => s.trim()).filter(Boolean);

  return {
    id: String(raw.id || `Q${idx + 1}`).trim(),
    unit: String(raw.unit || '').trim(),
    tags,
    difficulty: String(raw.difficulty || '').trim(),
    question: String(raw.question || '').trim(),
    options,
    answerIndex: answerToIndex(raw.answer, optionKeys),
    answerLetter: String(raw.answer || '').trim().toUpperCase(),
    explanation: String(raw.explanation || '').trim(),
    image: String(raw.image || '').trim()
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
   2. 正式 GAS 抓題引擎（依目前選中的科目題庫抓取）
   ========================================================================= */
async function fetchQuestionsFromGas(paramsObj, label) {
  const bank = getCurrentBank();
  const baseUrl = bank ? String(bank.apiUrl || '').trim() : '';

  if (!bank || !baseUrl) {
    const bankName = bank ? bank.name : '此題庫';
    state.questions = [];
    state.statusOk = false;
    state.statusText = '未設定網址';
    state.errorMessage = `「${bankName}」尚未在 js/data.js 填入 GAS 網址（apiUrl）喔！`;
    renderAll();
    showToast(`⚠️ ${bankName} 尚未設定網址`);
    return false;
  }

  state.queryLabel = label;
  state.statusOk = false;
  state.statusText = '載入中...';
  state.errorMessage = '';
  document.getElementById('questionText').textContent = `☁️ 正在從【${bank.name}】抓取「${label}」...`;
  document.getElementById('optionsGrid').innerHTML = '';
  document.getElementById('explanationBox').classList.add('hidden');
  updateHeaderStatus();

  try {
    const qs = new URLSearchParams({ action: 'getQuestions', ...paramsObj }).toString();
    const sep = baseUrl.includes('?') ? '&' : '?';
    const res = await fetch(`${baseUrl}${sep}${qs}`);
    if (!res.ok) throw new Error(`HTTP 錯誤（${res.status}）`);

    const payload = await res.json();

    if (payload.status === 'closed') {
      state.questions = [];
      state.statusOk = false;
      state.statusText = '未開放';
      state.errorMessage = payload.message || '這份測驗目前尚未開放。';
      renderAll();
      showToast(`🔒 ${state.errorMessage}`);
      return false;
    }

    if (payload.status !== 'success') {
      throw new Error(payload.message || '後端回傳錯誤');
    }

    const rawList = Array.isArray(payload.data) ? payload.data : [];
    if (rawList.length === 0) {
      state.questions = [];
      state.statusOk = false;
      state.statusText = '查無題目';
      state.errorMessage = `在【${bank.name}】中找不到「${label}」的題目（請確認科目是否選對，且題庫「狀態」欄為「已審核」）。`;
      renderAll();
      showToast('⚠️ 查無符合條件的題目');
      return false;
    }

    state.questions = rawList.map(normalizeQuestionItem);
    state.currentIndex = 0;
    state.pickedOptionIndex = null;
    state.isRevealed = false;
    state.statusOk = true;
    state.statusText = `🟢 ${bank.name} · ${state.questions.length} 題`;
    state.errorMessage = '';
    renderAll();
    showToast(`🟢 已從【${bank.name}】載入「${label}」（共 ${state.questions.length} 題）`);
    return true;
  } catch (err) {
    console.error('雲端題庫抓取失敗：', err);
    state.questions = [];
    state.statusOk = false;
    state.statusText = '讀取失敗';
    state.errorMessage = `【${bank.name}】讀取失敗：${err.message || err}`;
    renderAll();
    showToast(`⚠️ ${state.errorMessage}`);
    return false;
  }
}

async function loadByUnitOrCode(rawInput) {
  const value = String(rawInput || '').trim();
  if (!value) {
    showToast('請先輸入測驗代碼或單元代碼');
    return false;
  }

  const countEl = document.getElementById('selectQuestionCount');
  const diffEl = document.getElementById('selectDifficulty');
  const orderEl = document.getElementById('selectOrder');

  const paramsObj = { unit: value };
  const countVal = countEl ? countEl.value.trim() : 'all';
  const diffVal = diffEl ? diffEl.value.trim() : '';
  const orderVal = orderEl ? orderEl.value.trim() : 'random';

  if (countVal) paramsObj.count = countVal;
  if (diffVal) paramsObj.difficulty = diffVal;
  if (orderVal) paramsObj.order = orderVal;

  const labelSuffix = diffVal ? `（${diffVal}）` : '';
  return fetchQuestionsFromGas(paramsObj, `${value}${labelSuffix}`);
}

async function loadByIds(rawIds) {
  const value = String(rawIds || '').trim();
  if (!value) {
    showToast('請先輸入題號（例如：3-3-0-001, 3-3-0-002）');
    return false;
  }
  const orderEl = document.getElementById('selectOrder');
  const paramsObj = { ids: value };
  if (orderEl && orderEl.value) paramsObj.order = orderEl.value;
  return fetchQuestionsFromGas(paramsObj, `指定題號`);
}

/* =========================================================================
   3. 答題簡報主舞台渲染
   ========================================================================= */
function updateHeaderStatus() {
  const bank = getCurrentBank();
  const iconEl = document.getElementById('currentBankIcon');
  if (iconEl) iconEl.textContent = bank ? (bank.icon || '📚') : '📚';

  const bankPrefix = bank ? bank.name.replace(/題庫$/, '') : '';
  document.getElementById('currentQuizTitle').textContent = state.queryLabel
    ? `${bankPrefix}｜${state.queryLabel}`
    : (bank ? `${bank.name}（點此載入）` : '點此載入題庫');

  const badge = document.getElementById('sourceBadge');
  badge.textContent = state.statusText;
  if (state.statusOk) {
    badge.style.backgroundColor = '#e2f5ea';
    badge.style.color = '#266b47';
  } else if (state.errorMessage) {
    badge.style.backgroundColor = '#fde8e6';
    badge.style.color = '#b53e34';
  } else {
    badge.style.backgroundColor = '#f6eedc';
    badge.style.color = '#8a7262';
  }
}

function renderAll() {
  const total = state.questions.length;
  const q = state.questions[state.currentIndex];

  updateHeaderStatus();
  document.getElementById('progressCounter').textContent = total > 0 ? `${state.currentIndex + 1} / ${total}` : '0 / 0';
  document.getElementById('btnPrev').disabled = total === 0 || state.currentIndex <= 0;
  document.getElementById('btnNext').disabled = total === 0 || state.currentIndex >= total - 1;
  document.getElementById('btnReveal').disabled = total === 0;

  if (!q) {
    document.getElementById('tagsRow').innerHTML = '';
    document.getElementById('btnClearPick').classList.add('hidden');
    document.getElementById('questionImageWrap').classList.add('hidden');
    document.getElementById('questionText').textContent =
      state.errorMessage || '請點選左上角按鈕，選擇科目題庫並輸入測驗代碼、單元代碼或指定題號。';
    document.getElementById('optionsGrid').innerHTML = '';
    document.getElementById('explanationBox').classList.add('hidden');
    return;
  }

  const chips = [];
  chips.push(`<span class="px-3 py-1 rounded-full bg-[#4b3629] text-[#fcf6e8] font-display text-xs sm:text-sm tracking-wide">${q.id}</span>`);
  if (q.unit) {
    chips.push(`<span class="px-2.5 py-0.5 rounded-full bg-[#fef4cc] border-[1.5px] border-[#4b3629] text-xs font-black text-[#4b3629]">${q.unit}</span>`);
  }
  q.tags.forEach((t) => {
    chips.push(`<span class="px-2.5 py-0.5 rounded-full bg-[#f6eedc] border-[1.5px] border-[#4b3629] text-xs font-black text-[#4b3629]">#${t}</span>`);
  });
  if (q.difficulty) {
    const diffBg = q.difficulty === '易' ? '#e2f5ea' : q.difficulty === '中' ? '#e7f3fc' : '#fde8e6';
    chips.push(`<span class="px-2.5 py-0.5 rounded-full border-[1.5px] border-[#4b3629] text-xs font-black text-[#4b3629]" style="background-color:${diffBg};">難度：${q.difficulty}</span>`);
  }
  document.getElementById('tagsRow').innerHTML = chips.join('');

  document.getElementById('btnClearPick').classList.toggle('hidden', state.pickedOptionIndex === null || state.isRevealed);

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

  const grid = document.getElementById('optionsGrid');
  grid.innerHTML = q.options
    .map((opt, idx) => {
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
            ${opt.key}
          </span>
          <span class="pt-0.5 flex-1">${opt.text}</span>
          ${statusMark}
        </button>`;
    })
    .join('');

  const expBox = document.getElementById('explanationBox');
  const expText = document.getElementById('explanationText');
  const revealBtn = document.getElementById('btnReveal');

  if (state.isRevealed) {
    const ansKey = q.options[q.answerIndex]?.key || q.answerLetter || LETTERS[q.answerIndex];
    expText.textContent = q.explanation || `正確答案為（${ansKey}）。`;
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
  if (!wrap) return;
  if (typeof QUICK_CODES === 'undefined' || !Array.isArray(QUICK_CODES) || QUICK_CODES.length === 0) {
    wrap.innerHTML = '';
    return;
  }
  wrap.innerHTML = QUICK_CODES.map(
    (c) => `
      <button
        type="button"
        data-quick-code="${c.code}"
        data-quick-bank="${c.bankId || ''}"
        class="quick-code-btn px-3 py-1 rounded-full bg-[#fcf6e8] hover:bg-[#f7cf54] border-2 border-[#4b3629] text-xs font-black text-[#4b3629] transition cursor-pointer"
      >
        ${c.code}${c.label ? ' · ' + c.label : ''}
      </button>`
  ).join('');
}

function renderJumpGrid() {
  const grid = document.getElementById('jumpGrid');
  if (state.questions.length === 0) {
    grid.innerHTML = '<div class="col-span-5 text-center py-4 text-sm font-bold text-[#8a7262]">尚未載入題目</div>';
    return;
  }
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
  }, 2400);
}

function closeAllModals() {
  document.getElementById('bankModal').classList.add('hidden');
  document.getElementById('jumpModal').classList.add('hidden');
}

function openBankModal() {
  renderBankSelector();
  document.getElementById('bankModal').classList.remove('hidden');
  setTimeout(() => document.getElementById('inputQuizCode').focus(), 50);
}

/* =========================================================================
   5. 事件綁定（支援鍵鼠、簡報翻頁筆與平板觸控）
   ========================================================================= */
function bindEvents() {
  document.getElementById('btnPrev').addEventListener('click', () => goToQuestion(state.currentIndex - 1));
  document.getElementById('btnNext').addEventListener('click', () => goToQuestion(state.currentIndex + 1));
  document.getElementById('btnReveal').addEventListener('click', () => {
    if (state.questions.length === 0) return;
    state.isRevealed = !state.isRevealed;
    renderAll();
  });

  // 切換科目題庫
  document.getElementById('selectQuestionBank').addEventListener('change', (e) => {
    setCurrentBank(e.target.value);
  });

  // 選項點擊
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
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!document.getElementById('bankModal').classList.contains('hidden')) return;
    if (!document.getElementById('jumpModal').classList.contains('hidden')) return;
    if (state.questions.length === 0) return;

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
  document.getElementById('btnOpenBankModal').addEventListener('click', openBankModal);

  document.getElementById('btnLoadByCode').addEventListener('click', async () => {
    const val = document.getElementById('inputQuizCode').value.trim();
    if (!val) {
      showToast('請先輸入測驗代碼或單元代碼');
      return;
    }
    closeAllModals();
    await loadByUnitOrCode(val);
  });

  document.getElementById('inputQuizCode').addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = e.target.value.trim();
      if (!val) return;
      closeAllModals();
      await loadByUnitOrCode(val);
    }
  });

  document.getElementById('quickCodeChips').addEventListener('click', async (e) => {
    const btn = e.target.closest('.quick-code-btn');
    if (!btn) return;
    if (btn.dataset.quickBank) {
      setCurrentBank(btn.dataset.quickBank);
    }
    closeAllModals();
    await loadByUnitOrCode(btn.dataset.quickCode);
  });

  document.getElementById('btnLoadByIds').addEventListener('click', async () => {
    const val = document.getElementById('inputIdsFilter').value.trim();
    if (!val) {
      showToast('請先輸入題號');
      return;
    }
    closeAllModals();
    await loadByIds(val);
  });

  document.getElementById('inputIdsFilter').addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = e.target.value.trim();
      if (!val) return;
      closeAllModals();
      await loadByIds(val);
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

    // 決定初始科目題庫（優先順序：網址 ?bank=... > 本機上次記憶 > DEFAULT_BANK_ID）
    const list = getBanksList();
    let savedBankId = '';
    try {
      savedBankId = localStorage.getItem(QUIZ_SLIDES_CONFIG.BANK_STORAGE_KEY) || '';
    } catch (e) {}

    const urlBank = params.get('bank') || '';
    const candidate = urlBank || savedBankId || QUIZ_SLIDES_CONFIG.DEFAULT_BANK_ID || (list[0] ? list[0].id : '');
    state.currentBankId = list.some((b) => b.id === candidate) ? candidate : (list[0] ? list[0].id : '');

    renderBankSelector();
    renderQuickCodeChips();
    bindEvents();

    // 若網址有帶彈性參數（?count=20&difficulty=中&order=seq），自動同步至下拉選單
    const urlCount = params.get('count');
    const urlDiff = params.get('difficulty');
    const urlOrder = params.get('order');
    if (urlCount !== null && document.getElementById('selectQuestionCount')) {
      document.getElementById('selectQuestionCount').value = urlCount;
    }
    if (urlDiff !== null && document.getElementById('selectDifficulty')) {
      document.getElementById('selectDifficulty').value = urlDiff;
    }
    if (urlOrder !== null && document.getElementById('selectOrder')) {
      document.getElementById('selectOrder').value = urlOrder;
    }

    const initIds = params.get('ids');
    const initUnit = params.get('unit') || params.get('code') || QUIZ_SLIDES_CONFIG.DEFAULT_CODE;

    if (initIds) {
      await loadByIds(initIds);
    } else if (initUnit) {
      await loadByUnitOrCode(initUnit);
    } else {
      renderAll();
      openBankModal();
    }
  } catch (err) {
    console.error('題目練習器初始化失敗：', err);
  }
};
