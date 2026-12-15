/* =========================================================================
   KateCademy 上課駕駛艙｜主互動邏輯與 GAS 輕量雲端同步引擎
   依賴 js/data.js 提供的 POINTS_CONFIG、GROUP_THEMES、QUICK_REASONS、SHOP_ITEMS、FIXED_GROUPS
   新增：支援與「上課駕駛艙 (cockpit)」秩序星 0 秒雙向同步
   ========================================================================= */

const appState = {
  pin: '',
  isCloudMode: false,
  currentClass: '',
  classes: {}, // { "601": { students: [{seat, name, points}], vouchers: [...] } }
  groupsByClass: {}, // 儲存在 localStorage，重整不掉當節分組
  pendingQueue: [],  // 斷網待補傳請求佇列
  inFlightCount: 0
};

const uiState = {
  activeTab: 'groups',
  stars: Array.from({ length: 5 }, () => ({ status: 'active', warnAt: null, justLost: false })),
  stopwatchTimer: null,
  showNames: true,
  batchMode: false,
  selectedSeats: new Set(),
  sortMode: 'seat',
  modalTargetSeats: [],
  settleSelectedGroups: new Set(),
  settleBonus: 1,
  shopSelectedSeat: null,
  confirmCallback: null
};

/* =========================================================================
   0. 與「上課駕駛艙」秩序星雙向同步（獨立開啟時自動略過，不影響原功能）
   ========================================================================= */
function notifyCockpitStars() {
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'KATE_SYNC_STARS',
          source: 'points',
          classId: appState.currentClass,
          stars: uiState.stars.map((s) => ({ status: s.status, warnAt: s.warnAt || null }))
        },
        '*'
      );
    }
  } catch (e) {}
}

function initCockpitBridge() {
  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || msg.type !== 'KATE_SYNC_STARS' || msg.source !== 'cockpit') return;

    // 若駕駛艙切換了班級，且積分系統內有該班，一併同步切換過去
    if (msg.classId && appState.classes[msg.classId] && appState.currentClass !== msg.classId) {
      appState.currentClass = msg.classId;
      uiState.selectedSeats.clear();
      uiState.shopSelectedSeat = null;
      const sel = document.getElementById('classSelect');
      if (sel) sel.value = msg.classId;
      syncGroupCountInputToClass();
      renderGroups();
      renderStudents();
      renderShop();
    }

    if (Array.isArray(msg.stars)) {
      uiState.stars = msg.stars.slice(0, 5).map((s) => ({
        status: s.status || 'active',
        warnAt: s.warnAt || null,
        justLost: false
      }));
      renderStars();
    }
  });

  // 通知駕駛艙：積分系統已就緒，可推送最新秩序星過來
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'KATE_POINTS_READY' }, '*');
    }
  } catch (e) {}
}

/* =========================================================================
   1. GAS 雲端通訊與離線補傳引擎
   ========================================================================= */
async function callGasApi(payload) {
  const url = (POINTS_CONFIG.GAS_API_URL || '').trim();
  if (!url) throw new Error('尚未設定 GAS_API_URL');

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...payload, pin: appState.pin })
  });

  if (!res.ok) {
    throw new Error(`HTTP 錯誤 (${res.status})`);
  }

  const data = await res.json();
  if (!data.ok) {
    throw new Error(data.error || '後端回傳錯誤');
  }
  return data;
}

function loadLocalCaches() {
  try {
    const gRaw = localStorage.getItem(POINTS_CONFIG.GROUPS_STORAGE_KEY);
    if (gRaw) appState.groupsByClass = JSON.parse(gRaw) || {};
  } catch (e) {
    appState.groupsByClass = {};
  }

  try {
    const qRaw = localStorage.getItem(POINTS_CONFIG.QUEUE_STORAGE_KEY);
    if (qRaw) appState.pendingQueue = JSON.parse(qRaw) || [];
  } catch (e) {
    appState.pendingQueue = [];
  }
}

function saveGroupsCache() {
  try {
    localStorage.setItem(POINTS_CONFIG.GROUPS_STORAGE_KEY, JSON.stringify(appState.groupsByClass));
  } catch (e) {}
}

function saveQueueCache() {
  try {
    localStorage.setItem(POINTS_CONFIG.QUEUE_STORAGE_KEY, JSON.stringify(appState.pendingQueue));
  } catch (e) {}
}

function updateSyncBadge() {
  const dot = document.getElementById('syncDot');
  const text = document.getElementById('syncText');
  if (!dot || !text) return;

  if (!appState.isCloudMode) {
    dot.style.backgroundColor = '#f7c53b';
    text.textContent = '未接網址（展示）';
    return;
  }

  if (appState.inFlightCount > 0) {
    dot.style.backgroundColor = '#f7c53b';
    text.textContent = '同步中...';
    return;
  }

  if (appState.pendingQueue.length > 0) {
    dot.style.backgroundColor = '#e04f4f';
    text.textContent = `待補傳 (${appState.pendingQueue.length})`;
    return;
  }

  dot.style.backgroundColor = '#8ec7b7';
  text.textContent = '已同步雲端';
}

async function enqueueCloudWrite(payload) {
  if (!appState.isCloudMode) return;

  appState.inFlightCount++;
  updateSyncBadge();

  try {
    await callGasApi(payload);
  } catch (err) {
    console.error('雲端寫入失敗，已轉入待補傳佇列：', err);
    if (String(err.message || '').includes('通行碼錯誤')) {
      handlePinInvalid('通行碼已失效，請重新輸入');
    } else {
      appState.pendingQueue.push(payload);
      saveQueueCache();
      showToast('⚠️ 網路不穩，已暫存本機（可點右上紅燈補傳）');
    }
  } finally {
    appState.inFlightCount = Math.max(0, appState.inFlightCount - 1);
    updateSyncBadge();
  }
}

async function flushPendingQueue() {
  if (!appState.isCloudMode || appState.pendingQueue.length === 0) return;

  appState.inFlightCount++;
  updateSyncBadge();

  const remaining = [];
  for (const item of appState.pendingQueue) {
    try {
      await callGasApi(item);
    } catch (err) {
      remaining.push(item);
    }
  }

  appState.pendingQueue = remaining;
  saveQueueCache();
  appState.inFlightCount = Math.max(0, appState.inFlightCount - 1);
  updateSyncBadge();

  if (remaining.length === 0) {
    showToast('🟢 離線資料已全數補傳完成！');
  } else {
    showToast(`🔴 仍有 ${remaining.length} 筆待補傳，請確認網路連線`);
  }
}

async function fetchInitialDataFromCloud(showSuccessToast = false) {
  appState.inFlightCount++;
  updateSyncBadge();

  try {
    const res = await callGasApi({ action: 'init' });
    const classesObj = (res.data && res.data.classes) ? res.data.classes : {};
    const classNames = Object.keys(classesObj);

    if (classNames.length === 0) {
      showToast('⚠️ 試算表「名單與總分」目前沒有學生資料');
      appState.classes = {};
      appState.currentClass = '';
    } else {
      appState.classes = classesObj;
      if (!appState.currentClass || !appState.classes[appState.currentClass]) {
        appState.currentClass = classNames[0];
      }
    }

    renderClassDropdown();
    syncGroupCountInputToClass();
    renderAllViews();

    // 載入完雲端班級後，請駕駛艙再同步一次目前班級與秩序星
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'KATE_POINTS_READY' }, '*');
      }
    } catch (e) {}

    if (showSuccessToast) {
      showToast('🟢 已從 Google 試算表同步最新積分！');
    }

    if (appState.pendingQueue.length > 0) {
      flushPendingQueue();
    }
    return true;
  } catch (err) {
    console.error('雲端載入失敗：', err);
    if (String(err.message || '').includes('通行碼錯誤')) {
      handlePinInvalid('通行碼錯誤，請再試一次');
    } else {
      showToast(`連線失敗：${err.message}`);
    }
    return false;
  } finally {
    appState.inFlightCount = Math.max(0, appState.inFlightCount - 1);
    updateSyncBadge();
  }
}

/* =========================================================================
   2. PIN 碼驗證與未接網址時的展示模式
   ========================================================================= */
function openPinModal(errMsg = '') {
  const modal = document.getElementById('modalPin');
  const input = document.getElementById('pinInput');
  const errEl = document.getElementById('pinErrorMsg');

  if (errMsg) {
    errEl.textContent = errMsg;
    errEl.classList.remove('hidden');
  } else {
    errEl.classList.add('hidden');
  }

  modal.classList.remove('hidden');
  input.value = '';
  setTimeout(() => input.focus(), 60);
}

function handlePinInvalid(msg) {
  appState.pin = '';
  try {
    sessionStorage.removeItem(POINTS_CONFIG.PIN_SESSION_KEY);
  } catch (e) {}
  openPinModal(msg);
}

function initDemoFallbackData() {
  appState.isCloudMode = false;
  appState.classes = {
    '601': {
      students: Array.from({ length: 12 }, (_, i) => ({
        seat: i + 1,
        name: `測試生${i + 1}`,
        points: 10
      })),
      vouchers: []
    }
  };
  appState.currentClass = '601';
  renderClassDropdown();
  syncGroupCountInputToClass();
  renderAllViews();
  updateSyncBadge();
}

/* =========================================================================
   3. 共用工具與班級選單
   ========================================================================= */
function getCurrentClassObj() {
  return appState.classes[appState.currentClass] || { students: [], vouchers: [] };
}

function getCurrentGroups() {
  if (!appState.currentClass) return [];
  return appState.groupsByClass[appState.currentClass] || [];
}

function setCurrentGroups(groups) {
  if (!appState.currentClass) return;
  appState.groupsByClass[appState.currentClass] = groups;
  saveGroupsCache();
}

function renderClassDropdown() {
  const select = document.getElementById('classSelect');
  if (!select) return;
  const names = Object.keys(appState.classes);

  if (names.length === 0) {
    select.innerHTML = '<option value="">尚無班級</option>';
    return;
  }

  select.innerHTML = names
    .map((clsName) => {
      const count = appState.classes[clsName].students.length;
      return `<option value="${clsName}" ${clsName === appState.currentClass ? 'selected' : ''}>${clsName} 班（${count}人）</option>`;
    })
    .join('');
}

function syncGroupCountInputToClass() {
  const cls = getCurrentClassObj();
  const input = document.getElementById('groupStudentCount');
  if (input && cls.students.length > 0) {
    input.value = cls.students.length;
  }
}

function renderAllViews() {
  renderStars();
  renderGroups();
  renderStudents();
  renderShop();
}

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

function openConfirmModal(title, desc, onConfirm) {
  document.getElementById('confirmTitle').textContent = title;
  document.getElementById('confirmDesc').textContent = desc;
  uiState.confirmCallback = onConfirm;
  document.getElementById('modalConfirm').classList.remove('hidden');
}

function closeAllModals() {
  ['modalPoints', 'modalGroupSettle', 'modalClassSettle', 'modalVoucher', 'modalConfirm'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.add('hidden');
  });
}

/* =========================================================================
   4. 5 顆星恐嚇機制（與駕駛艙雙向同步）
   ========================================================================= */
function updateStarStopwatch() {
  const badge = document.getElementById('starStopwatch');
  const secEl = document.getElementById('starStopwatchSec');
  if (!badge || !secEl) return;

  const warningStars = uiState.stars.filter((s) => s.status === 'warning' && s.warnAt);
  if (warningStars.length === 0) {
    badge.classList.add('hidden');
    badge.classList.remove('inline-flex');
    if (uiState.stopwatchTimer) {
      clearInterval(uiState.stopwatchTimer);
      uiState.stopwatchTimer = null;
    }
    return;
  }

  const latestWarnAt = Math.max(...warningStars.map((s) => s.warnAt));
  const elapsedSec = Math.floor((Date.now() - latestWarnAt) / 1000);
  secEl.textContent = String(elapsedSec);
  badge.classList.remove('hidden');
  badge.classList.add('inline-flex');

  if (!uiState.stopwatchTimer) {
    uiState.stopwatchTimer = setInterval(updateStarStopwatch, 200);
  }
}

function renderStars() {
  const wrap = document.getElementById('starsContainer');
  if (!wrap) return;

  wrap.innerHTML = uiState.stars
    .map((star, idx) => {
      const isLost = star.status === 'lost';
      const isWarn = star.status === 'warning';
      const fillColor = isLost ? '#cbd5e1' : isWarn ? '#e86c3a' : '#f7c53b';
      const strokeColor = isLost ? '#94a3b8' : '#2b3340';
      const cls = `star-btn ${isWarn ? 'is-warning' : ''} ${isLost ? 'is-lost' : ''} ${star.justLost ? 'just-lost' : ''}`;

      return `
        <button type="button" class="${cls}" data-star-idx="${idx}" aria-label="第 ${idx + 1} 顆星">
          <svg class="w-9 h-9 sm:w-11 sm:h-11" viewBox="0 0 48 48" aria-hidden="true">
            <path
              d="M24 4 L29.8 16.2 L43.2 18 L33.4 27.3 L35.8 40.6 L24 34.1 L12.2 40.6 L14.6 27.3 L4.8 18 L18.2 16.2 Z"
              fill="${fillColor}"
              stroke="${strokeColor}"
              stroke-width="3"
              stroke-linejoin="round"
            />
          </svg>
        </button>`;
    })
    .join('');

  updateStarStopwatch();
}

function handleStarClick(idx) {
  const star = uiState.stars[idx];
  if (!star || star.status === 'lost') return;

  if (star.status === 'active') {
    star.status = 'warning';
    star.warnAt = Date.now();
    star.justLost = false;
    renderStars();
    notifyCockpitStars();
    return;
  }

  if (star.status === 'warning') {
    const elapsed = Date.now() - (star.warnAt || 0);
    if (elapsed < POINTS_CONFIG.STAR_RECOVER_MS) {
      star.status = 'lost';
      star.warnAt = null;
      star.justLost = true;
      const remain = uiState.stars.filter((s) => s.status !== 'lost').length;
      showToast(`💥 扣掉一顆星（剩餘 ${remain} 顆）`);
    } else {
      star.status = 'active';
      star.warnAt = null;
      star.justLost = false;
      showToast('✨ 星星恢復囉！');
    }
    renderStars();
    notifyCockpitStars();
  }
}

function resetStarsForNewPeriod() {
  uiState.stars = Array.from({ length: 5 }, () => ({ status: 'active', warnAt: null, justLost: false }));
  renderStars();
  notifyCockpitStars();
  showToast('✨ 5 顆星已重置');
}

/* =========================================================================
   5. 隨機分組、自然課固定分組與小組結算
   ========================================================================= */
function generateRandomGroups() {
  const cls = getCurrentClassObj();
  const inputCount = parseInt(document.getElementById('groupStudentCount').value, 10) || cls.students.length;
  const groupCount = Math.max(2, Math.min(8, parseInt(document.getElementById('groupCountInput').value, 10) || 6));

  const absentRaw = document.getElementById('absentInput').value.trim();
  const absentSet = new Set(
    absentRaw
      .split(/[,，\s]+/)
      .map((n) => parseInt(n, 10))
      .filter((n) => !Number.isNaN(n))
  );

  let seats = [];
  if (cls.students.length > 0 && inputCount === cls.students.length) {
    seats = cls.students.map((s) => s.seat).filter((s) => !absentSet.has(s));
  } else {
    for (let i = 1; i <= inputCount; i++) {
      if (!absentSet.has(i)) seats.push(i);
    }
  }

  for (let i = seats.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [seats[i], seats[j]] = [seats[j], seats[i]];
  }

  const groups = Array.from({ length: groupCount }, (_, idx) => ({
    id: idx + 1,
    label: `第 ${idx + 1} 組`,
    members: [],
    score: 0,
    themeIndex: idx % GROUP_THEMES.length
  }));

  seats.forEach((seat, idx) => {
    groups[idx % groupCount].members.push(seat);
  });

  groups.forEach((g) => g.members.sort((a, b) => a - b));

  setCurrentGroups(groups);
  renderGroups();
  showToast(`🎲 已將 ${seats.length} 位同學分成 ${groupCount} 組`);
}

function loadFixedGroups() {
  const clsName = appState.currentClass;
  const preset = (typeof FIXED_GROUPS !== 'undefined' && FIXED_GROUPS[clsName]) ? FIXED_GROUPS[clsName] : null;

  if (!preset || preset.length === 0) {
    showToast(`尚未在 data.js 設定 ${clsName || '此班'} 的自然課分組喔！`);
    return;
  }

  const absentRaw = document.getElementById('absentInput').value.trim();
  const absentSet = new Set(
    absentRaw
      .split(/[,，\s]+/)
      .map((n) => parseInt(n, 10))
      .filter((n) => !Number.isNaN(n))
  );

  const groups = preset.map((item, idx) => ({
    id: idx + 1,
    label: item.label || `第 ${idx + 1} 組`,
    members: (item.members || []).filter((seat) => !absentSet.has(seat)).sort((a, b) => a - b),
    score: 0,
    themeIndex: idx % GROUP_THEMES.length
  }));

  setCurrentGroups(groups);
  renderGroups();
  showToast(`🧪 已載入 ${clsName} 班自然課固定分組（共 ${groups.length} 組）`);
}

function renderGroups() {
  const cls = getCurrentClassObj();
  const grid = document.getElementById('groupsGrid');
  if (!grid) return;

  const groups = getCurrentGroups();
  if (groups.length === 0) {
    if (cls.students.length > 0) {
      generateRandomGroups();
    } else {
      grid.innerHTML = `<div class="col-span-full text-center py-10 text-sm font-bold text-[#647082]">尚無學生名單</div>`;
    }
    return;
  }

  const maxScore = Math.max(...groups.map((g) => g.score));

  grid.innerHTML = groups
    .map((g, idx) => {
      const theme = GROUP_THEMES[g.themeIndex % GROUP_THEMES.length];
      const isLeading = g.score > 0 && g.score === maxScore;

      const memberChips = g.members
        .map((seat) => {
          const stu = cls.students.find((s) => s.seat === seat);
          const label = uiState.showNames && stu ? `${seat} ${stu.name}` : `${seat}號`;
          return `<span class="px-2 py-0.5 rounded-lg bg-white border border-[#2b3340]/30 text-xs font-bold text-[#2b3340]">${label}</span>`;
        })
        .join('');

      return `
        <article class="pop-card pop-card-interactive overflow-hidden flex flex-col">
          <div class="h-7 w-full border-b-2 border-[#2b3340] relative">
            <svg class="w-full h-full"><rect width="100%" height="100%" fill="url(#${theme.pattern})" /></svg>
            ${
              isLeading
                ? `<span class="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-full bg-[#f7c53b] border-2 border-[#2b3340] text-[11px] font-black text-[#2b3340]">👑 領先</span>`
                : ''
            }
          </div>

          <div class="p-4 flex-1 flex flex-col justify-between gap-4" style="background-color: ${theme.soft};">
            <div>
              <div class="flex items-center justify-between mb-3">
                <div class="flex items-center gap-2">
                  <span class="w-3.5 h-3.5 rounded-full border-2 border-[#2b3340]" style="background-color: ${theme.color};"></span>
                  <h3 class="text-lg font-black text-[#2b3340]">${g.label}</h3>
                </div>
                <div id="grp-score-${idx}" class="font-display text-3xl font-bold text-[#2b3340] bg-white px-3.5 py-0.5 rounded-xl border-2 border-[#2b3340]">
                  ${g.score}
                </div>
              </div>
              <div class="flex flex-wrap gap-1.5">${memberChips}</div>
            </div>

            <div class="grid grid-cols-3 gap-2 pt-2 border-t-2 border-dashed border-[#2b3340]/20">
              <button type="button" class="grp-delta-btn pop-btn bg-white text-[#e86c3a] py-2.5 rounded-xl text-base" data-group-idx="${idx}" data-delta="-1">−1</button>
              <button type="button" class="grp-delta-btn pop-btn bg-[#8ec7b7] text-[#2b3340] py-2.5 rounded-xl text-base" data-group-idx="${idx}" data-delta="1">+1</button>
              <button type="button" class="grp-delta-btn pop-btn bg-[#f7c53b] text-[#2b3340] py-2.5 rounded-xl text-base" data-group-idx="${idx}" data-delta="2">+2</button>
            </div>
          </div>
        </article>`;
    })
    .join('');
}

function adjustGroupScore(groupIdx, delta) {
  const groups = getCurrentGroups();
  const g = groups[groupIdx];
  if (!g) return;
  g.score += delta;
  setCurrentGroups(groups);
  renderGroups();
  const scoreEl = document.getElementById(`grp-score-${groupIdx}`);
  if (scoreEl) scoreEl.classList.add('score-pop');
}

function applyGroupRankRule(rule) {
  const groups = getCurrentGroups();
  if (groups.length === 0) return;

  const uniqueScores = [...new Set(groups.map((g) => g.score))].sort((a, b) => b - a);
  const topN = rule === 'top1' ? 1 : rule === 'top2' ? 2 : 3;
  const cutoffScore = uniqueScores[Math.min(topN - 1, uniqueScores.length - 1)];

  uiState.settleSelectedGroups.clear();
  groups.forEach((g, idx) => {
    if (g.score >= cutoffScore) uiState.settleSelectedGroups.add(idx);
  });

  document.querySelectorAll('.group-rule-btn').forEach((btn) => {
    const active = btn.dataset.rule === rule;
    btn.classList.toggle('bg-[#f7c53b]', active);
    btn.classList.toggle('bg-white', !active);
  });

  renderGroupSettleModalBody();
}

function renderGroupSettleModalBody() {
  const groups = getCurrentGroups();
  const listEl = document.getElementById('groupSettleCheckList');
  let totalStudents = 0;

  listEl.innerHTML = groups
    .map((g, idx) => {
      const checked = uiState.settleSelectedGroups.has(idx);
      if (checked) totalStudents += g.members.length;
      return `
        <button
          type="button"
          data-settle-grp="${idx}"
          class="settle-grp-toggle p-2.5 rounded-xl border-2 text-left transition cursor-pointer ${
            checked ? 'bg-[#fff8df] border-[#e86c3a] shadow-[2px_2px_0_#e86c3a]' : 'bg-white border-[#2b3340]/30 opacity-70'
          }"
        >
          <div class="flex items-center justify-between font-black text-sm">
            <span>${checked ? '✅' : '⬜'} ${g.label}</span>
            <span class="font-display text-base">${g.score}分</span>
          </div>
          <div class="text-[11px] font-bold text-[#647082] mt-1">${g.members.length} 位組員</div>
        </button>`;
    })
    .join('');

  document.getElementById('groupSettleSummary').textContent =
    `將發放給 ${uiState.settleSelectedGroups.size} 組、共 ${totalStudents} 位學生，每人個人積分 +${uiState.settleBonus}`;
}

/* =========================================================================
   6. 個人積分牆與加減分（含樂觀更新＋背景寫入 GAS）
   ========================================================================= */
function renderQuickReasons() {
  const posEl = document.getElementById('positiveReasonsGrid');
  const negEl = document.getElementById('negativeReasonsGrid');

  if (posEl) {
    posEl.innerHTML = QUICK_REASONS.positive
      .map(
        (r) => `
        <button type="button" class="quick-reason pop-btn py-2.5 px-3 rounded-xl text-sm flex justify-between items-center text-[#2b3340]" style="background-color:${r.bg};" data-delta="${r.delta}" data-reason="${r.label}">
          <span>${r.icon} ${r.label}</span><span class="font-display">+${r.delta}</span>
        </button>`
      )
      .join('');
  }

  if (negEl) {
    negEl.innerHTML = QUICK_REASONS.negative
      .map(
        (r) => `
        <button type="button" class="quick-reason pop-btn py-2.5 px-3 rounded-xl text-sm flex justify-between items-center text-[#2b3340]" style="background-color:${r.bg};" data-delta="${r.delta}" data-reason="${r.label}">
          <span>${r.icon} ${r.label}</span><span class="font-display">${r.delta}</span>
        </button>`
      )
      .join('');
  }
}

function renderStudents() {
  const cls = getCurrentClassObj();
  const grid = document.getElementById('studentsGrid');
  if (!grid) return;

  const list = [...cls.students];
  if (uiState.sortMode === 'points') {
    list.sort((a, b) => b.points - a.points || a.seat - b.seat);
  } else {
    list.sort((a, b) => a.seat - b.seat);
  }

  const avatarColors = ['#e86c3a', '#f7c53b', '#8ec7b7', '#f4a8b8', '#c9b3e0', '#3d6b99'];

  grid.innerHTML = list
    .map((stu) => {
      const isSelected = uiState.batchMode && uiState.selectedSeats.has(stu.seat);
      const badgeBg = avatarColors[(stu.seat - 1) % avatarColors.length];
      const textColor = badgeBg === '#3d6b99' || badgeBg === '#e86c3a' ? '#ffffff' : '#2b3340';

      return `
        <button
          type="button"
          data-seat="${stu.seat}"
          class="student-card pop-card pop-card-interactive p-3.5 text-center flex flex-col items-center justify-between gap-2 relative cursor-pointer ${
            isSelected ? 'is-selected' : ''
          }"
        >
          ${uiState.batchMode ? `<span class="absolute top-2 right-2 text-sm">${isSelected ? '✅' : '⬜'}</span>` : ''}
          <div class="w-11 h-11 rounded-full border-2 border-[#2b3340] flex items-center justify-center font-display font-bold text-lg" style="background-color: ${badgeBg}; color: ${textColor};">
            ${stu.seat}
          </div>
          <div class="font-black text-sm text-[#2b3340] truncate w-full">
            ${uiState.showNames ? stu.name : `${stu.seat} 號`}
          </div>
          <div class="w-full py-1 rounded-xl bg-[#fcfbf8] border border-[#e2dfd7] font-display font-bold text-xl text-[#3d6b99]">
            ${stu.points} <span class="text-[11px] font-sans text-[#647082]">積分</span>
          </div>
        </button>`;
    })
    .join('');

  updateBatchBar();
}

function updateBatchBar() {
  const bar = document.getElementById('batchActionBar');
  const btn = document.getElementById('btnToggleBatch');
  bar.classList.toggle('hidden', !uiState.batchMode);
  btn.classList.toggle('bg-[#f7c53b]', uiState.batchMode);
  btn.classList.toggle('bg-[#e9f1f8]', !uiState.batchMode);
  document.getElementById('batchCountLabel').textContent = `已選 ${uiState.selectedSeats.size} 位`;
}

function applyPointsToSeats(seats, delta, reason, type = '個人調整') {
  const cls = getCurrentClassObj();
  const isAll = seats.length === 1 && seats[0] === 'ALL';

  if (isAll) {
    cls.students.forEach((stu) => {
      stu.points = Math.max(0, stu.points + delta);
    });
  } else {
    seats.forEach((seat) => {
      const stu = cls.students.find((s) => s.seat === seat);
      if (stu) stu.points = Math.max(0, stu.points + delta);
    });
  }

  renderStudents();
  renderShop();

  const sign = delta > 0 ? `+${delta}` : `${delta}`;
  const targetText = isAll ? `${appState.currentClass} 全班` : seats.length === 1 ? `${seats[0]} 號` : `${seats.length} 位學生`;
  showToast(`✨ ${targetText}（${reason} ${sign} 積分）`);

  enqueueCloudWrite({
    action: 'add_points',
    className: appState.currentClass,
    seats: seats,
    type: type,
    delta: delta,
    reason: reason
  });
}

/* =========================================================================
   7. 積分商店與票券核銷（串接 GAS）
   ========================================================================= */
function renderShop() {
  const cls = getCurrentClassObj();
  if (cls.students.length === 0) return;

  let buyer = cls.students.find((s) => s.seat === uiState.shopSelectedSeat);
  if (!buyer) {
    buyer = cls.students[0];
    uiState.shopSelectedSeat = buyer.seat;
  }

  document.getElementById('shopBuyerName').textContent = uiState.showNames
    ? `${buyer.seat} 號 ${buyer.name}`
    : `${buyer.seat} 號`;
  document.getElementById('shopBuyerPoints').textContent = `${buyer.points} 積分`;

  const stuListEl = document.getElementById('shopStudentList');
  stuListEl.innerHTML = cls.students
    .map((stu) => {
      const active = stu.seat === buyer.seat;
      return `
        <button
          type="button"
          data-shop-seat="${stu.seat}"
          class="shop-stu-btn p-2.5 rounded-xl border-2 text-left flex items-center justify-between transition cursor-pointer ${
            active
              ? 'bg-[#f7c53b] border-[#2b3340] shadow-[2px_2px_0_#2b3340]'
              : 'bg-[#fcfbf8] border-[#e2dfd7] hover:border-[#2b3340]'
          }"
        >
          <span class="font-bold text-xs sm:text-sm truncate">${stu.seat} ${uiState.showNames ? stu.name : '號'}</span>
          <span class="font-display font-bold text-sm text-[#3d6b99] shrink-0 ml-1">${stu.points}</span>
        </button>`;
    })
    .join('');

  const itemsGrid = document.getElementById('shopItemsGrid');
  itemsGrid.innerHTML = SHOP_ITEMS.map((item) => {
    const canAfford = buyer.points >= item.cost;
    return `
      <article class="pop-card overflow-hidden flex flex-col justify-between ${canAfford ? '' : 'opacity-65'}">
        <div class="h-5 w-full border-b-2 border-[#2b3340]">
          <svg class="w-full h-full"><rect width="100%" height="100%" fill="url(#${item.pattern})" /></svg>
        </div>
        <div class="p-4 flex-1 flex flex-col justify-between gap-3">
          <div>
            <div class="flex items-start justify-between gap-2 mb-1.5">
              <div class="flex items-center gap-2">
                <span class="text-3xl">${item.icon}</span>
                <h3 class="font-black text-base sm:text-lg text-[#2b3340]">${item.name}</h3>
              </div>
              <span class="px-2.5 py-0.5 rounded-full border-2 border-[#2b3340] font-display font-bold text-sm shrink-0" style="background-color: ${item.color}; color: ${item.color === '#e86c3a' ? '#fff' : '#2b3340'};">
                ${item.cost} 積分
              </span>
            </div>
            <p class="text-xs sm:text-sm text-[#647082] leading-relaxed">${item.desc}</p>
          </div>
          <button
            type="button"
            data-buy-id="${item.id}"
            ${canAfford ? '' : 'disabled'}
            class="buy-item-btn pop-btn w-full py-2.5 rounded-xl text-sm ${
              canAfford ? 'bg-[#8ec7b7] text-[#2b3340]' : 'bg-gray-200 text-gray-500'
            }"
          >
            ${canAfford ? `🎟️ 兌換（扣 ${item.cost} 積分）` : `積分不足（還差 ${item.cost - buyer.points}）`}
          </button>
        </div>
      </article>`;
  }).join('');

  const vouchers = cls.vouchers || [];
  document.getElementById('voucherCountBadge').textContent = `共 ${vouchers.length} 筆`;
  const histEl = document.getElementById('voucherHistoryList');

  if (vouchers.length === 0) {
    histEl.innerHTML = `<div class="text-center py-6 text-sm font-bold text-[#647082] bg-[#fcfbf8] rounded-xl border-2 border-dashed border-[#e2dfd7]">尚無兌換紀錄</div>`;
  } else {
    histEl.innerHTML = vouchers
      .map(
        (v) => `
        <div class="p-3 rounded-xl border-2 border-[#2b3340]/20 bg-[#fcfbf8] flex flex-wrap items-center justify-between gap-2 ${
          v.used ? 'opacity-55' : ''
        }">
          <div class="flex items-center gap-2.5">
            <span class="text-2xl">${v.icon}</span>
            <div>
              <div class="font-black text-sm text-[#2b3340] ${v.used ? 'line-through' : ''}">
                ${v.seat}號 ${uiState.showNames ? v.studentName : ''} － ${v.itemName}
              </div>
              <div class="text-[11px] font-bold text-[#647082]">${v.time}｜花費 ${v.cost} 積分</div>
            </div>
          </div>
          <button
            type="button"
            data-toggle-voucher="${v.id}"
            class="toggle-voucher-btn px-3 py-1 rounded-lg border-2 border-[#2b3340] text-xs font-black cursor-pointer ${
              v.used ? 'bg-gray-200 text-[#647082]' : 'bg-[#f7c53b] text-[#2b3340]'
            }"
          >
            ${v.used ? '✅ 已核銷' : '標記已使用'}
          </button>
        </div>`
      )
      .join('');
  }
}

function buyShopItem(itemId) {
  const cls = getCurrentClassObj();
  const buyer = cls.students.find((s) => s.seat === uiState.shopSelectedSeat);
  const item = SHOP_ITEMS.find((i) => i.id === itemId);
  if (!buyer || !item) return;

  if (buyer.points < item.cost) {
    showToast('積分不足喔！');
    return;
  }

  const voucherId = 'v_' + Date.now();
  const nowStr = new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' });

  buyer.points -= item.cost;
  cls.vouchers.unshift({
    id: voucherId,
    seat: buyer.seat,
    studentName: buyer.name,
    itemName: item.name,
    icon: item.icon,
    cost: item.cost,
    time: nowStr,
    used: false
  });

  renderStudents();
  renderShop();

  document.getElementById('voucherIcon').textContent = item.icon;
  document.getElementById('voucherItemName').textContent = item.name;
  document.getElementById('voucherItemDesc').textContent = item.desc;
  document.getElementById('voucherStudentName').textContent = uiState.showNames
    ? `${buyer.seat} 號 ${buyer.name}`
    : `${buyer.seat} 號`;
  document.getElementById('voucherCostTag').textContent = `-${item.cost} 積分`;
  document.getElementById('modalVoucher').classList.remove('hidden');

  enqueueCloudWrite({
    action: 'redeem',
    className: appState.currentClass,
    seat: buyer.seat,
    studentName: buyer.name,
    itemName: item.name,
    icon: item.icon,
    cost: item.cost,
    voucherId: voucherId
  });
}

/* =========================================================================
   8. 頁籤切換與全域事件綁定
   ========================================================================= */
function switchTab(tabName) {
  uiState.activeTab = tabName;
  document.querySelectorAll('.tab-view').forEach((v) => v.classList.add('hidden'));
  document.getElementById(`view-${tabName}`).classList.remove('hidden');

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('bg-[#f7c53b]', active);
    btn.classList.toggle('bg-white', !active);
  });

  if (tabName === 'groups') renderGroups();
  if (tabName === 'students') renderStudents();
  if (tabName === 'shop') renderShop();
}

function bindEvents() {
  document.getElementById('pinForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('pinInput');
    const btn = document.getElementById('btnPinSubmit');
    const pinVal = input.value.trim();
    if (!pinVal) return;

    btn.disabled = true;
    btn.textContent = '驗證中...';
    appState.pin = pinVal;

    const ok = await fetchInitialDataFromCloud(true);
    btn.disabled = false;
    btn.textContent = '進入系統';

    if (ok) {
      try {
        sessionStorage.setItem(POINTS_CONFIG.PIN_SESSION_KEY, pinVal);
      } catch (err) {}
      document.getElementById('modalPin').classList.add('hidden');
    }
  });

  document.getElementById('syncBadge').addEventListener('click', () => {
    if (!appState.isCloudMode) {
      showToast('請至 js/data.js 填入 GAS_API_URL 以啟用雲端同步');
      return;
    }
    if (appState.pendingQueue.length > 0) {
      flushPendingQueue();
    } else {
      fetchInitialDataFromCloud(true);
    }
  });

  document.getElementById('btnRefreshCloud').addEventListener('click', () => {
    if (appState.isCloudMode) {
      fetchInitialDataFromCloud(true);
    } else {
      showToast('目前為本機展示模式');
    }
  });

  document.getElementById('btnLockApp').addEventListener('click', () => {
    if (!appState.isCloudMode) return;
    handlePinInvalid('');
  });

  document.getElementById('classSelect').addEventListener('change', (e) => {
    appState.currentClass = e.target.value;
    uiState.selectedSeats.clear();
    uiState.shopSelectedSeat = null;
    syncGroupCountInputToClass();
    renderAllViews();
    showToast(`已切換至 ${appState.currentClass} 班`);
  });

  document.getElementById('starsContainer').addEventListener('click', (e) => {
    const btn = e.target.closest('.star-btn');
    if (!btn) return;
    handleStarClick(Number(btn.dataset.starIdx));
  });

  document.getElementById('btnNewPeriodStars').addEventListener('click', () => {
    openConfirmModal('開始新的一節課？', '將重新點亮 5 顆秩序星（不影響已累積的個人積分）。', resetStarsForNewPeriod);
  });

  document.getElementById('btnSettleClass').addEventListener('click', () => {
    const remain = uiState.stars.filter((s) => s.status !== 'lost').length;
    const confirmBtn = document.getElementById('btnConfirmClassSettle');
    if (remain > 0) {
      document.getElementById('settleStarsEmoji').textContent = '🎉';
      document.getElementById('settleModalTitle').textContent = `恭喜守住 ${remain} 顆星！`;
      document.getElementById('settleModalDesc').textContent = `確定要為 ${appState.currentClass} 班全班每位同學的個人積分 +1 嗎？`;
      confirmBtn.classList.remove('hidden');
    } else {
      document.getElementById('settleStarsEmoji').textContent = '🥲';
      document.getElementById('settleModalTitle').textContent = '本節課星星已歸零';
      document.getElementById('settleModalDesc').textContent = '這節課沒有剩餘星星，因此沒有全班保底加分。';
      confirmBtn.classList.add('hidden');
    }
    document.getElementById('modalClassSettle').classList.remove('hidden');
  });

  document.getElementById('btnConfirmClassSettle').addEventListener('click', () => {
    const remain = uiState.stars.filter((s) => s.status !== 'lost').length;
    applyPointsToSeats(['ALL'], 1, `下課秩序星達標（剩餘${remain}顆）`, '全班秩序星');
    closeAllModals();
  });

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.getElementById('btnShuffleGroups').addEventListener('click', generateRandomGroups);
  const btnFixed = document.getElementById('btnLoadFixedGroups');
  if (btnFixed) btnFixed.addEventListener('click', loadFixedGroups);
  document.getElementById('groupsGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('.grp-delta-btn');
    if (!btn) return;
    adjustGroupScore(Number(btn.dataset.groupIdx), Number(btn.dataset.delta));
  });

  document.getElementById('btnOpenGroupSettle').addEventListener('click', () => {
    applyGroupRankRule('top1');
    document.getElementById('modalGroupSettle').classList.remove('hidden');
  });

  document.querySelectorAll('.group-rule-btn').forEach((btn) => {
    btn.addEventListener('click', () => applyGroupRankRule(btn.dataset.rule));
  });

  document.getElementById('groupSettleCheckList').addEventListener('click', (e) => {
    const btn = e.target.closest('.settle-grp-toggle');
    if (!btn) return;
    const idx = Number(btn.dataset.settleGrp);
    if (uiState.settleSelectedGroups.has(idx)) uiState.settleSelectedGroups.delete(idx);
    else uiState.settleSelectedGroups.add(idx);
    renderGroupSettleModalBody();
  });

  document.querySelectorAll('.bonus-pick').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.settleBonus = Number(btn.dataset.bonus);
      document.querySelectorAll('.bonus-pick').forEach((b) => {
        const active = Number(b.dataset.bonus) === uiState.settleBonus;
        b.classList.toggle('bg-[#8ec7b7]', active);
        b.classList.toggle('bg-white', !active);
      });
      renderGroupSettleModalBody();
    });
  });

  document.getElementById('btnConfirmGroupSettle').addEventListener('click', () => {
    if (uiState.settleSelectedGroups.size === 0) {
      showToast('請至少勾選一個組別');
      return;
    }
    const groups = getCurrentGroups();
    const targetSeats = [];
    uiState.settleSelectedGroups.forEach((idx) => {
      const g = groups[idx];
      if (g) targetSeats.push(...g.members);
    });
    if (targetSeats.length > 0) {
      applyPointsToSeats(targetSeats, uiState.settleBonus, '分組競賽勝出', '分組勝出');
    }
    closeAllModals();
  });

  document.getElementById('btnTogglePrivacy').addEventListener('click', (e) => {
    uiState.showNames = !uiState.showNames;
    e.currentTarget.textContent = uiState.showNames ? '👁️ 顯示綽號' : '🙈 只顯示座號';
    renderGroups();
    renderStudents();
    renderShop();
  });

  document.getElementById('btnToggleBatch').addEventListener('click', () => {
    uiState.batchMode = !uiState.batchMode;
    if (!uiState.batchMode) uiState.selectedSeats.clear();
    renderStudents();
  });

  document.getElementById('studentSortSelect').addEventListener('change', (e) => {
    uiState.sortMode = e.target.value;
    renderStudents();
  });

  document.getElementById('btnBatchSelectAll').addEventListener('click', () => {
    getCurrentClassObj().students.forEach((s) => uiState.selectedSeats.add(s.seat));
    renderStudents();
  });

  document.getElementById('btnBatchClear').addEventListener('click', () => {
    uiState.selectedSeats.clear();
    renderStudents();
  });

  document.getElementById('btnBatchApply').addEventListener('click', () => {
    if (uiState.selectedSeats.size === 0) {
      showToast('請先點選至少一位學生');
      return;
    }
    uiState.modalTargetSeats = [...uiState.selectedSeats];
    document.getElementById('modalPointsTitle').textContent = `批次加減分（已選 ${uiState.modalTargetSeats.length} 位）`;
    document.getElementById('modalPoints').classList.remove('hidden');
  });

  document.getElementById('studentsGrid').addEventListener('click', (e) => {
    const card = e.target.closest('.student-card');
    if (!card) return;
    const seat = Number(card.dataset.seat);

    if (uiState.batchMode) {
      if (uiState.selectedSeats.has(seat)) uiState.selectedSeats.delete(seat);
      else uiState.selectedSeats.add(seat);
      renderStudents();
    } else {
      const stu = getCurrentClassObj().students.find((s) => s.seat === seat);
      uiState.modalTargetSeats = [seat];
      document.getElementById('modalPointsTitle').textContent = uiState.showNames && stu ? `${seat} 號 ${stu.name}` : `${seat} 號`;
      document.getElementById('modalPoints').classList.remove('hidden');
    }
  });

  document.getElementById('modalPoints').addEventListener('click', (e) => {
    const btn = e.target.closest('.quick-reason');
    if (!btn) return;
    const type = uiState.modalTargetSeats.length > 1 ? '批次調整' : '個人調整';
    applyPointsToSeats(uiState.modalTargetSeats, Number(btn.dataset.delta), btn.dataset.reason, type);
    if (uiState.batchMode) uiState.selectedSeats.clear();
    closeAllModals();
  });

  document.getElementById('btnApplyCustomDelta').addEventListener('click', () => {
    const delta = parseInt(document.getElementById('customDeltaInput').value, 10);
    if (Number.isNaN(delta) || delta === 0) {
      showToast('請輸入非 0 的分數');
      return;
    }
    const reason = document.getElementById('customReasonInput').value.trim() || '老師自訂調整';
    const type = uiState.modalTargetSeats.length > 1 ? '批次調整' : '個人調整';
    applyPointsToSeats(uiState.modalTargetSeats, delta, reason, type);
    document.getElementById('customReasonInput').value = '';
    if (uiState.batchMode) uiState.selectedSeats.clear();
    closeAllModals();
  });

  document.getElementById('shopStudentList').addEventListener('click', (e) => {
    const btn = e.target.closest('.shop-stu-btn');
    if (!btn) return;
    uiState.shopSelectedSeat = Number(btn.dataset.shopSeat);
    renderShop();
  });

  document.getElementById('shopItemsGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('.buy-item-btn');
    if (!btn || btn.disabled) return;
    buyShopItem(btn.dataset.buyId);
  });

  document.getElementById('voucherHistoryList').addEventListener('click', (e) => {
    const btn = e.target.closest('.toggle-voucher-btn');
    if (!btn) return;
    const vid = btn.dataset.toggleVoucher;
    const v = getCurrentClassObj().vouchers.find((item) => item.id === vid);
    if (!v) return;

    v.used = !v.used;
    renderShop();
    showToast(v.used ? '✅ 已標記為核銷使用' : '已恢復為待使用狀態');

    enqueueCloudWrite({
      action: 'toggle_voucher',
      voucherId: v.id,
      used: v.used
    });
  });

  document.querySelectorAll('.close-modal').forEach((btn) => {
    btn.addEventListener('click', closeAllModals);
  });

  document.getElementById('btnConfirmOk').addEventListener('click', () => {
    const fn = uiState.confirmCallback;
    closeAllModals();
    if (typeof fn === 'function') fn();
  });
}

/* =========================================================================
   9. 啟動流程
   ========================================================================= */
window.onload = async function () {
  try {
    loadLocalCaches();
    renderQuickReasons();
    bindEvents();
    renderStars();
    initCockpitBridge();

    const apiUrl = (POINTS_CONFIG.GAS_API_URL || '').trim();
    if (!apiUrl) {
      initDemoFallbackData();
      return;
    }

    appState.isCloudMode = true;
    let savedPin = '';
    try {
      savedPin = sessionStorage.getItem(POINTS_CONFIG.PIN_SESSION_KEY) || '';
    } catch (e) {}

    if (savedPin) {
      appState.pin = savedPin;
      await fetchInitialDataFromCloud(false);
    } else {
      openPinModal();
    }
  } catch (err) {
    console.error('積分系統啟動失敗：', err);
  }
};
