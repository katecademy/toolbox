/* =========================================================================
   KateCademy 草莓抹茶抽籤筒｜主互動邏輯與 Web Audio 木頭音效
   依賴 js/data.js 提供的 LOTTERY_CONFIG
   支援網址加上 ?embed=1 供未來「三合一上課駕駛艙」無縫嵌入
   ========================================================================= */

const state = {
  drawMode: 'seat', // 'seat' | 'group' | 'manual'
  maxSeat: LOTTERY_CONFIG.DEFAULT_MAX_SEAT,
  groupSeats: LOTTERY_CONFIG.DEFAULT_GROUP_SEATS,
  absentSeats: [],  // 請假排除座號陣列
  pool: [],
  drawnHistory: [],
  currentDrawn: null,
  isShaking: false,
  soundEnabled: false // 預設靜音，避免在安靜教室嚇到人
};

/* ================= 1. Web Audio API 簡易木頭音效（零外部檔案） ================= */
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
    // 忽略瀏覽器自動播放限制
  }
}

/* ================= 2. 輕量提示吐司（取代 alert） ================= */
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

/* ================= 3. 本機儲存與讀取老師偏好設定 ================= */
function loadSettings() {
  try {
    const raw = localStorage.getItem(LOTTERY_CONFIG.SETTINGS_STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (saved.maxSeat) state.maxSeat = saved.maxSeat;
    if (saved.groupSeats) state.groupSeats = saved.groupSeats;
    if (Array.isArray(saved.absentSeats)) state.absentSeats = saved.absentSeats;
  } catch (err) {
    // 忽略本機儲存讀取失敗
  }
}

function saveSettings() {
  try {
    localStorage.setItem(
      LOTTERY_CONFIG.SETTINGS_STORAGE_KEY,
      JSON.stringify({
        maxSeat: state.maxSeat,
        groupSeats: state.groupSeats,
        absentSeats: state.absentSeats
      })
    );
  } catch (err) {}
}

function syncSettingsInputs() {
  const maxInput = document.getElementById('maxSeatInput');
  const grpInput = document.getElementById('groupSeatsInput');
  const absInput = document.getElementById('absentSeatsInput');
  if (maxInput) maxInput.value = state.maxSeat;
  if (grpInput) grpInput.value = state.groupSeats;
  if (absInput) absInput.value = state.absentSeats.join(', ');
}

/* ================= 4. 抽籤池初始化與畫面更新 ================= */
function renderQuickManualButtons() {
  const grid = document.getElementById('quickManualGrid');
  if (!grid) return;

  const btns = [];
  for (let i = 1; i <= state.groupSeats; i++) {
    btns.push(
      `<button type="button" class="quick-manual retro-btn btn-cream py-1.5 rounded-lg text-xs" data-val="每組 ${i} 號">每組 ${i} 號</button>`
    );
  }
  grid.innerHTML = btns.join('');
}

function initDrawPool() {
  state.pool = [];
  state.drawnHistory = [];
  state.currentDrawn = null;

  const absentSet = new Set(state.absentSeats);

  if (state.drawMode === 'seat') {
    for (let i = 1; i <= state.maxSeat; i++) {
      if (!absentSet.has(i)) {
        state.pool.push({ id: String(i), label: `${i} 號`, mini: String(i) });
      }
    }
    const absentText = state.absentSeats.length > 0 ? `（排除 ${state.absentSeats.length} 人）` : '';
    document.getElementById('drawModeDesc').textContent = `座號 1～${state.maxSeat} 號${absentText}`;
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
  const total = state.pool.length + state.drawnHistory.length;
  document.getElementById('poolStatusBadge').textContent = `筒內剩餘：${state.pool.length} / ${total} 支`;

  const histEl = document.getElementById('drawnHistoryList');
  if (state.drawnHistory.length === 0) {
    histEl.innerHTML = '<span class="opacity-65">尚無紀錄</span>';
  } else {
    histEl.innerHTML = state.drawnHistory
      .map((item) => `<span class="px-2 py-0.5 rounded-md bg-[#e6eed1] border border-[#462c1f] text-[#462c1f]">${item.label}</span>`)
      .join('');
  }

  const empty = state.pool.length === 0;
  document.getElementById('drawBtn').disabled = empty;
  document.getElementById('shakeBtn').disabled = empty;
}

/* ================= 5. 搖晃、抽籤、放回與抽出 ================= */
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

    const colors = LOTTERY_CONFIG.STICK_COLORS;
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

    // 預留通知給未來的「三合一上課駕駛艙」外殼（獨立開啟時無影響）
    notifyParentCockpit(state.currentDrawn);
  });
}

function notifyParentCockpit(item) {
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'KATE_LOTTERY_DRAWN',
          mode: state.drawMode,
          id: item.id,
          label: item.label
        },
        '*'
      );
    }
  } catch (err) {}
}

function hideDrawnOverlay() {
  document.getElementById('drawnOverlay').classList.add('hidden');
}

function switchDrawMode(mode) {
  state.drawMode = mode;

  document.querySelectorAll('.mode-tab').forEach((btn) => {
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

/* ================= 6. 事件綁定與啟動 ================= */
function bindEvents() {
  // 模式分頁切換
  document.querySelectorAll('.mode-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchDrawMode(btn.dataset.mode));
  });

  // 手動指定輸入（支援 Enter 送出）
  const applyManual = () => {
    const input = document.getElementById('manualInput');
    const val = input.value.trim();
    if (!val) return;
    document.getElementById('manualDisplay').textContent = val;
    input.value = '';
  };

  document.getElementById('applyManualBtn').addEventListener('click', applyManual);
  document.getElementById('manualInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') applyManual();
  });

  // 快捷組別位點擊（事件委派）
  document.getElementById('quickManualGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('.quick-manual');
    if (!btn) return;
    document.getElementById('manualDisplay').textContent = btn.dataset.val;
  });

  // 音效開關
  document.getElementById('toggleSoundBtn').addEventListener('click', (e) => {
    state.soundEnabled = !state.soundEnabled;
    e.currentTarget.textContent = state.soundEnabled ? '🔊' : '🔇';
    showToast(state.soundEnabled ? '已開啟籤筒音效' : '已切換為靜音');
  });

  // 搖晃、抽籤、放回、抽出
  document.getElementById('shakeBtn').addEventListener('click', () => triggerShake(750));
  document.getElementById('drawBtn').addEventListener('click', drawOneStick);

  document.getElementById('putBackBtn').addEventListener('click', () => {
    if (!state.currentDrawn) return;
    hideDrawnOverlay();
    showToast(`已將「${state.currentDrawn.label}」放回籤筒`);
    state.currentDrawn = null;
  });

  document.getElementById('takeOutBtn').addEventListener('click', () => {
    if (!state.currentDrawn) return;
    state.pool = state.pool.filter((item) => item.id !== state.currentDrawn.id);
    state.drawnHistory.push(state.currentDrawn);
    hideDrawnOverlay();
    updateDrawUI();
    showToast(`已抽出「${state.currentDrawn.label}」（本輪不再重複）`);
    state.currentDrawn = null;
  });

  // 彈窗控制
  const drawSettingsModal = document.getElementById('drawSettingsModal');
  const resetModal = document.getElementById('resetModal');

  document.getElementById('openDrawSettingsBtn').addEventListener('click', () => {
    syncSettingsInputs();
    drawSettingsModal.classList.remove('hidden');
  });

  document.getElementById('openResetModalBtn').addEventListener('click', () => {
    resetModal.classList.remove('hidden');
  });

  document.querySelectorAll('.close-modal').forEach((btn) => {
    btn.addEventListener('click', () => {
      drawSettingsModal.classList.add('hidden');
      resetModal.classList.add('hidden');
    });
  });

  document.getElementById('saveDrawSettingsBtn').addEventListener('click', () => {
    const maxVal = parseInt(document.getElementById('maxSeatInput').value, 10);
    const grpVal = parseInt(document.getElementById('groupSeatsInput').value, 10);
    const absRaw = document.getElementById('absentSeatsInput').value.trim();

    state.maxSeat = Math.max(2, Math.min(60, Number.isNaN(maxVal) ? LOTTERY_CONFIG.DEFAULT_MAX_SEAT : maxVal));
    state.groupSeats = Math.max(2, Math.min(10, Number.isNaN(grpVal) ? LOTTERY_CONFIG.DEFAULT_GROUP_SEATS : grpVal));
    state.absentSeats = absRaw
      .split(/[,，\s]+/)
      .map((n) => parseInt(n, 10))
      .filter((n) => !Number.isNaN(n) && n >= 1 && n <= state.maxSeat);

    saveSettings();
    renderQuickManualButtons();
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

window.onload = function () {
  try {
    // 若未來由三合一駕駛艙加上 ?embed=1 載入，自動切換為滿版無外框模式
    const params = new URLSearchParams(window.location.search);
    if (params.get('embed') === '1') {
      document.body.classList.add('is-embedded');
    }

    loadSettings();
    syncSettingsInputs();
    renderQuickManualButtons();
    bindEvents();
    initDrawPool();
  } catch (err) {
    console.error('草莓抹茶抽籤筒初始化失敗：', err);
  }
};
