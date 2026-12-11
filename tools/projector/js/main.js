/* =========================================================================
   KateCademy 教室投影練習｜主程式與互動邏輯
   依賴 js/data.js 提供的 APP_CONFIG 與 MOCK_QUESTION_BANK
   ========================================================================= */

/* ================= 1. 應用程式狀態管理 ================= */
const state = {
  // 題庫狀態
  bankCode: APP_CONFIG.DEFAULT_BANK_CODE,
  sectionFilter: 'ALL',
  questions: [],
  currentIndex: 0,
  selectedOption: null,
  isRevealed: false,
  notesByQuestionId: {},

  // 抽籤筒狀態
  drawMode: 'seat', // 'seat' | 'group' | 'manual'
  maxSeat: APP_CONFIG.DEFAULT_MAX_SEAT,
  groupSeats: APP_CONFIG.DEFAULT_GROUP_SEATS,
  pool: [],
  drawnHistory: [],
  currentDrawn: null,
  isShaking: false,

  // 音效狀態（預設靜音）
  soundEnabled: false
};

/* ================= 2. 簡易木頭音效（Web Audio API，零外部檔案） ================= */
let audioCtx = null;

function playWoodClick(freq = 320, duration = 0.045) {
  if (!state.soundEnabled) return;
  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.45, audioCtx.currentTime + duration);
    gain.gain.setValueAtTime(0.18, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch (err) {
    // 若瀏覽器阻擋自動播放則靜默略過
  }
}

/* ================= 3. 輕量提示吐司（取代 alert） ================= */
function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('opacity-0');
  el.classList.add('opacity-100');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    el.classList.remove('opacity-100');
    el.classList.add('opacity-0');
  }, 2200);
}

/* ================= 4. 題庫載入與渲染邏輯 ================= */
async function loadQuestions() {
  const code = document.getElementById('bankCodeInput').value.trim() || APP_CONFIG.DEFAULT_BANK_CODE;
  const section = document.getElementById('bankSectionSelect').value;
  const limit = Math.max(1, parseInt(document.getElementById('bankLimitInput').value, 10) || 10);
  const randomize = document.getElementById('bankRandomCheck').checked;

  state.bankCode = code;
  state.sectionFilter = section;

  let rawList = [];

  // 若未來在 js/data.js 填入了 GAS_API_URL，將自動從線上題庫抓取
  if (APP_CONFIG.GAS_API_URL) {
    try {
      const url = `${APP_CONFIG.GAS_API_URL}?code=${encodeURIComponent(code)}&section=${encodeURIComponent(section)}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('題庫連線失敗');
      rawList = await res.json();
    } catch (err) {
      showToast('線上題庫讀取失敗，改用本機備援題庫');
      rawList = MOCK_QUESTION_BANK;
    }
  } else {
    rawList = MOCK_QUESTION_BANK;
  }

  let list = rawList.filter(q => section === 'ALL' || q.section === section);
  if (randomize) {
    list = [...list].sort(() => Math.random() - 0.5);
  }

  state.questions = list.slice(0, limit);
  state.currentIndex = 0;
  state.selectedOption = null;
  state.isRevealed = false;

  const secLabel = section === 'ALL' ? '全部' : section;
  document.getElementById('currentBankLabel').textContent = `代號：${code}（${secLabel}）`;
  renderQuestion();
}

function renderQuestion() {
  const q = state.questions[state.currentIndex];
  const optionsGrid = document.getElementById('optionsGrid');
  const expBox = document.getElementById('explanationBox');

  if (!q) {
    document.getElementById('questionText').textContent = '找不到符合條件的題目，請重新設定篩選條件。';
    optionsGrid.innerHTML = '';
    expBox.classList.add('hidden');
    return;
  }

  document.getElementById('qSectionTag').textContent = q.section;
  document.getElementById('qCounter').textContent = `第 ${state.currentIndex + 1} / ${state.questions.length} 題`;
  document.getElementById('questionText').textContent = q.question;

  document.getElementById('prevQBtn').disabled = state.currentIndex === 0;
  document.getElementById('nextQBtn').disabled = state.currentIndex === state.questions.length - 1;

  const letters = ['A', 'B', 'C', 'D'];
  optionsGrid.innerHTML = '';

  q.options.forEach((optText, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'option-card p-3.5 sm:p-4 flex items-start gap-3 text-base sm:text-lg font-bold';

    if (state.isRevealed) {
      if (idx === q.answerIndex) btn.classList.add('is-correct');
      else if (idx === state.selectedOption) btn.classList.add('is-wrong');
    } else if (idx === state.selectedOption) {
      btn.classList.add('is-selected');
    }

    btn.innerHTML = `
      <span class="shrink-0 w-8 h-8 rounded-lg bg-[#fbf3dc] border-2 border-[#462c1f] text-[#462c1f] flex items-center justify-center font-black text-sm">
        ${letters[idx]}
      </span>
      <span class="leading-snug pt-0.5">${optText}</span>
    `;

    btn.addEventListener('click', () => {
      state.selectedOption = idx;
      renderQuestion();
    });

    optionsGrid.appendChild(btn);
  });

  if (state.isRevealed) {
    expBox.textContent = `💡 解析：${q.explanation}`;
    expBox.classList.remove('hidden');
    document.getElementById('revealAnsBtn').textContent = '🙈 隱藏正解';
  } else {
    expBox.classList.add('hidden');
    document.getElementById('revealAnsBtn').textContent = '👁️ 揭示正解';
  }

  // 切換對應題目的老師紀錄並重新計算字體大小
  const noteEl = document.getElementById('teacherNote');
  noteEl.value = state.notesByQuestionId[q.id] || '';
  autoScaleNoteFont();
}

/* ================= 5. 老師即時紀錄框：自動縮放字級＋暫存 ================= */
function loadSavedNotes() {
  try {
    const raw = localStorage.getItem(APP_CONFIG.NOTE_STORAGE_KEY);
    if (raw) state.notesByQuestionId = JSON.parse(raw);
  } catch (e) {
    state.notesByQuestionId = {};
  }
}

function saveNotes() {
  const q = state.questions[state.currentIndex];
  if (!q) return;
  state.notesByQuestionId[q.id] = document.getElementById('teacherNote').value;
  try {
    localStorage.setItem(APP_CONFIG.NOTE_STORAGE_KEY, JSON.stringify(state.notesByQuestionId));
  } catch (e) {
    // 忽略無痕模式儲存限制
  }
}

function autoScaleNoteFont() {
  const el = document.getElementById('teacherNote');
  if (!el) return;
  let size = 34;
  el.style.fontSize = `${size}px`;
  while (el.scrollHeight > el.clientHeight && size > 15) {
    size -= 2;
    el.style.fontSize = `${size}px`;
  }
}

/* ================= 6. 手繪抽籤筒邏輯（搖晃、抽籤、放回、抽出、重置） ================= */
function initDrawPool() {
  state.pool = [];
  state.drawnHistory = [];
  state.currentDrawn = null;

  if (state.drawMode === 'seat') {
    for (let i = 1; i <= state.maxSeat; i++) {
      state.pool.push({ id: String(i), label: `${i} 號`, mini: String(i) });
    }
    document.getElementById('drawModeDesc').textContent = `座號 1～${state.maxSeat} 號`;
  } else if (state.drawMode === 'group') {
    for (let i = 1; i <= state.groupSeats; i++) {
      state.pool.push({ id: `g-${i}`, label: `每組 ${i} 號`, mini: `${i}號` });
    }
    document.getElementById('drawModeDesc').textContent = `每組 1～${state.groupSeats} 號輪流`;
  }

  hideDrawnOverlay();
  updateDrawUI();
}

function updateDrawUI() {
  const total = state.drawMode === 'seat' ? state.maxSeat : state.groupSeats;
  document.getElementById('poolStatusBadge').textContent = `筒內剩餘：${state.pool.length} / ${total} 支`;

  const histEl = document.getElementById('drawnHistoryList');
  if (state.drawnHistory.length === 0) {
    histEl.innerHTML = '<span class="opacity-65">尚無紀錄</span>';
  } else {
    histEl.innerHTML = state.drawnHistory
      .map(item => `<span class="px-2 py-0.5 rounded-md bg-[#e6eed1] border border-[#462c1f] text-[#462c1f]">${item.label}</span>`)
      .join('');
  }

  const empty = state.pool.length === 0;
  document.getElementById('drawBtn').disabled = empty;
  document.getElementById('shakeBtn').disabled = empty;
}

function triggerShake(durationMs = 750, onDone = null) {
  if (state.isShaking || state.pool.length === 0) return;
  state.isShaking = true;
  const cup = document.getElementById('cupContainer');
  cup.classList.add('shaking');

  let clicks = 0;
  const soundTimer = setInterval(() => {
    playWoodClick(280 + Math.random() * 140, 0.04);
    clicks++;
    if (clicks > 7) clearInterval(soundTimer);
  }, 90);

  setTimeout(() => {
    cup.classList.remove('shaking');
    clearInterval(soundTimer);
    state.isShaking = false;
    if (onDone) onDone();
  }, durationMs);
}

function drawOneStick() {
  if (state.pool.length === 0 || state.isShaking) return;

  triggerShake(420, () => {
    const idx = Math.floor(Math.random() * state.pool.length);
    state.currentDrawn = state.pool[idx];

    const colors = APP_CONFIG.STICK_COLORS;
    const color = colors[Math.floor(Math.random() * colors.length)];
    document.getElementById('drawnStickTip').style.backgroundColor = color;
    document.getElementById('drawnStickMini').textContent = state.currentDrawn.mini;
    document.getElementById('drawnResultBig').textContent = state.currentDrawn.label;

    const card = document.getElementById('drawnStickCard');
    card.classList.remove('pop-stick');
    void card.offsetWidth;
    card.classList.add('pop-stick');

    playWoodClick(540, 0.09);
    document.getElementById('drawnOverlay').classList.remove('hidden');
  });
}

function hideDrawnOverlay() {
  document.getElementById('drawnOverlay').classList.add('hidden');
}

function switchDrawMode(mode) {
  state.drawMode = mode;
  document.querySelectorAll('.mode-tab').forEach(btn => {
    const active = btn.dataset.mode === mode;
    btn.classList.toggle('bg-[#b5c689]', active);
    btn.classList.toggle('text-[#462c1f]', active);
    btn.classList.toggle('font-black', active);
    btn.classList.toggle('border', active);
    btn.classList.toggle('border-[#462c1f]', active);
    btn.classList.toggle('text-[#7c5c4a]', !active);
  });

  const isManual = mode === 'manual';
  document.getElementById('manualPanel').classList.toggle('hidden', !isManual);
  document.getElementById('tubeStage').classList.toggle('hidden', isManual);
  document.getElementById('tubeFooterControls').classList.toggle('hidden', isManual);
  document.getElementById('poolStatusBadge').classList.toggle('hidden', isManual);

  if (isManual) {
    document.getElementById('drawModeDesc').textContent = '老師手動指定回答對象';
  } else {
    initDrawPool();
  }
}

/* ================= 7. 事件綁定與初始化 ================= */
function bindEvents() {
  // 題目導覽與揭示正解
  document.getElementById('prevQBtn').addEventListener('click', () => {
    if (state.currentIndex > 0) {
      state.currentIndex--;
      state.selectedOption = null;
      state.isRevealed = false;
      renderQuestion();
    }
  });

  document.getElementById('nextQBtn').addEventListener('click', () => {
    if (state.currentIndex < state.questions.length - 1) {
      state.currentIndex++;
      state.selectedOption = null;
      state.isRevealed = false;
      renderQuestion();
    }
  });

  document.getElementById('revealAnsBtn').addEventListener('click', () => {
    state.isRevealed = !state.isRevealed;
    renderQuestion();
  });

  // 鍵盤切題（打字時自動鎖定，按 Esc 跳出）
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement.tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') {
      if (e.key === 'Escape') {
        document.activeElement.blur();
        showToast('已跳出輸入框，可用方向鍵切題');
      }
      return;
    }
    if (e.key === 'ArrowRight') document.getElementById('nextQBtn').click();
    if (e.key === 'ArrowLeft') document.getElementById('prevQBtn').click();
  });

  // 老師紀錄框輸入、清空與匯出
  const noteEl = document.getElementById('teacherNote');
  noteEl.addEventListener('input', () => {
    autoScaleNoteFont();
    saveNotes();
  });
  window.addEventListener('resize', autoScaleNoteFont);

  document.getElementById('clearNoteBtn').addEventListener('click', () => {
    noteEl.value = '';
    autoScaleNoteFont();
    saveNotes();
    showToast('已清空本題紀錄');
  });

  document.getElementById('exportNoteBtn').addEventListener('click', () => {
    const lines = state.questions.map((q, i) => {
      const note = state.notesByQuestionId[q.id] || '（無紀錄）';
      return `【第 ${i + 1} 題｜${q.section}】${q.question}\n課堂紀錄：\n${note}\n`;
    });
    const blob = new Blob([lines.join('\n--------------------\n\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `KateCademy_${state.bankCode}_課堂紀錄.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已匯出課堂紀錄文字檔！');
  });

  // 音效開關
  document.getElementById('toggleSoundBtn').addEventListener('click', (e) => {
    state.soundEnabled = !state.soundEnabled;
    e.currentTarget.textContent = state.soundEnabled ? '🔊' : '🔇';
    showToast(state.soundEnabled ? '已開啟籤筒音效' : '已切換為靜音');
  });

  // 抽籤模式切換與手動指定
  document.querySelectorAll('.mode-tab').forEach(btn => {
    btn.addEventListener('click', () => switchDrawMode(btn.dataset.mode));
  });

  document.getElementById('applyManualBtn').addEventListener('click', () => {
    const val = document.getElementById('manualInput').value.trim();
    if (!val) return;
    document.getElementById('manualDisplay').textContent = val;
    document.getElementById('manualInput').value = '';
  });

  document.querySelectorAll('.quick-manual').forEach(btn => {
    btn.addEventListener('click', () => {
      document.getElementById('manualDisplay').textContent = btn.dataset.val;
    });
  });

  // 抽籤筒按鈕（搖晃、抽籤、放回、抽出）
  document.getElementById('shakeBtn').addEventListener('click', () => triggerShake(750));
  document.getElementById('drawBtn').addEventListener('click', drawOneStick);

  document.getElementById('putBackBtn').addEventListener('click', () => {
    hideDrawnOverlay();
    showToast(`已將「${state.currentDrawn.label}」放回籤筒`);
    state.currentDrawn = null;
  });

  document.getElementById('takeOutBtn').addEventListener('click', () => {
    if (!state.currentDrawn) return;
    state.pool = state.pool.filter(item => item.id !== state.currentDrawn.id);
    state.drawnHistory.push(state.currentDrawn);
    hideDrawnOverlay();
    updateDrawUI();
    showToast(`已抽出「${state.currentDrawn.label}」（本輪不再重複）`);
    state.currentDrawn = null;
  });

  // 彈窗控制
  const bankModal = document.getElementById('bankModal');
  const drawSettingsModal = document.getElementById('drawSettingsModal');
  const resetModal = document.getElementById('resetModal');

  document.getElementById('openBankBtn').addEventListener('click', () => bankModal.classList.remove('hidden'));
  document.getElementById('openDrawSettingsBtn').addEventListener('click', () => drawSettingsModal.classList.remove('hidden'));
  document.getElementById('openResetModalBtn').addEventListener('click', () => resetModal.classList.remove('hidden'));

  document.querySelectorAll('.close-modal').forEach(btn => {
    btn.addEventListener('click', () => {
      bankModal.classList.add('hidden');
      drawSettingsModal.classList.add('hidden');
      resetModal.classList.add('hidden');
    });
  });

  document.getElementById('applyBankBtn').addEventListener('click', async () => {
    await loadQuestions();
    bankModal.classList.add('hidden');
    showToast(`已載入 ${state.questions.length} 題！`);
  });

  document.getElementById('saveDrawSettingsBtn').addEventListener('click', () => {
    state.maxSeat = Math.max(2, Math.min(60, parseInt(document.getElementById('maxSeatInput').value, 10) || APP_CONFIG.DEFAULT_MAX_SEAT));
    state.groupSeats = Math.max(2, Math.min(10, parseInt(document.getElementById('groupSeatsInput').value, 10) || APP_CONFIG.DEFAULT_GROUP_SEATS));
    initDrawPool();
    drawSettingsModal.classList.add('hidden');
    showToast('籤筒設定已更新並重置');
  });

  document.getElementById('confirmResetBtn').addEventListener('click', () => {
    initDrawPool();
    resetModal.classList.add('hidden');
    showToast('籤筒已重置！');
  });
}

// 視窗載入完成後啟動
window.onload = function () {
  loadSavedNotes();
  bindEvents();
  loadQuestions();
  initDrawPool();
};
