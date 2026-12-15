/* =========================================================================
   KateCademy 上課駕駛艙｜主控邏輯
   依賴 js/data.js 提供的 COCKPIT_CONFIG、COCKPIT_CLASSES、SLIDES_LIST、TOOLS_CONFIG
   新增：
   1. 秩序星與「課堂積分系統 (iframe-points)」雙向 0 秒同步
   2. 懸浮工具列支援「下 → 右 → 上 → 左」四向切換與本機記憶
   ========================================================================= */

let slidesCatalog = [...SLIDES_LIST];

const DOCK_POSITIONS = ['bottom', 'right', 'top', 'left'];
const DOCK_POS_LABELS = {
  bottom: '底部',
  right: '右側',
  top: '頂部',
  left: '左側'
};

function createDefaultClassRecord() {
  return {
    stage: 'slides', // 'slides' | 'quiz'
    slideId: slidesCatalog[0] ? slidesCatalog[0].id : '',
    customUrl: '',
    note: '',
    stars: Array.from({ length: 5 }, () => ({ status: 'active', warnAt: null }))
  };
}

let cockpitData = {
  currentClass: COCKPIT_CONFIG.DEFAULT_CLASS || (COCKPIT_CLASSES[0] ? COCKPIT_CLASSES[0].id : 'default'),
  starsPos: null,
  dockPos: 'bottom',
  byClass: {}
};

const uiState = {
  activeTool: null, // null | 'lottery' | 'notes' | 'points'
  popoverOpen: false,
  stopwatchTimer: null
};

/* =========================================================================
   1. 本機分班級進度存取
   ========================================================================= */
function getClassRec(classId = cockpitData.currentClass) {
  if (!cockpitData.byClass[classId]) {
    cockpitData.byClass[classId] = createDefaultClassRecord();
  }
  return cockpitData.byClass[classId];
}

function getClassLabel(classId) {
  const found = COCKPIT_CLASSES.find((c) => c.id === classId);
  return found ? found.label : `${classId} 班`;
}

function loadStorage() {
  try {
    const raw = localStorage.getItem(COCKPIT_CONFIG.STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      cockpitData = {
        ...cockpitData,
        ...parsed,
        byClass: parsed.byClass || {}
      };
      if (!DOCK_POSITIONS.includes(cockpitData.dockPos)) {
        cockpitData.dockPos = 'bottom';
      }
    }
  } catch (e) {}
}

function saveStorage() {
  try {
    localStorage.setItem(COCKPIT_CONFIG.STORAGE_KEY, JSON.stringify(cockpitData));
  } catch (e) {}
}

/* =========================================================================
   2. 零重整 iframe 載入器 ＋ 秩序星雙向同步橋接（postMessage）
   ========================================================================= */
function ensureIframeLoaded(iframeId, url) {
  const el = document.getElementById(iframeId);
  if (!el || !url) return;
  if (el.dataset.loadedUrl !== url) {
    el.src = url;
    el.dataset.loadedUrl = url;
  }
}

function reloadActiveToolIframe() {
  if (!uiState.activeTool) return;
  const el = document.getElementById(`iframe-${uiState.activeTool}`);
  const cfg = TOOLS_CONFIG[uiState.activeTool];
  if (!el || !cfg) return;
  el.src = cfg.url;
  el.dataset.loadedUrl = cfg.url;
  showToast(`↻ 已重新載入${cfg.title}`);
}

/**
 * 將目前班級的秩序星狀態即時推送給積分系統 iframe
 */
function pushStarsToPointsIframe() {
  try {
    const iframe = document.getElementById('iframe-points');
    if (!iframe || !iframe.contentWindow) return;
    const rec = getClassRec();
    iframe.contentWindow.postMessage(
      {
        type: 'KATE_SYNC_STARS',
        source: 'cockpit',
        classId: cockpitData.currentClass,
        stars: rec.stars.map((s) => ({ status: s.status, warnAt: s.warnAt || null }))
      },
      '*'
    );
  } catch (e) {}
}

/**
 * 監聽來自積分系統 iframe 的雙向同步訊息
 */
function initCrossIframeSync() {
  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;

    // 積分系統剛載入完成 → 駕駛艙立刻把目前班級與秩序星同步過去
    if (msg.type === 'KATE_POINTS_READY') {
      pushStarsToPointsIframe();
      return;
    }

    // 積分系統裡點了星星或重置了星星 → 駕駛艙浮動條即時更新
    if (msg.type === 'KATE_SYNC_STARS' && msg.source === 'points' && Array.isArray(msg.stars)) {
      const targetClassId = msg.classId && cockpitData.byClass[msg.classId] ? msg.classId : cockpitData.currentClass;
      const rec = getClassRec(targetClassId);
      rec.stars = msg.stars.slice(0, 5).map((s) => ({
        status: s.status || 'active',
        warnAt: s.warnAt || null
      }));
      saveStorage();
      if (targetClassId === cockpitData.currentClass) {
        renderStars();
      }
    }
  });
}

/* =========================================================================
   3. 秩序星小條（秘密碼錶 ＋ 自由拖曳並記住座標）
   ========================================================================= */
function updateStopwatch() {
  const rec = getClassRec();
  const badge = document.getElementById('starStopwatch');
  const secEl = document.getElementById('starStopwatchSec');
  const warningStars = rec.stars.filter((s) => s.status === 'warning' && s.warnAt);

  if (warningStars.length === 0) {
    badge.classList.add('hidden');
    badge.classList.remove('inline-flex');
    if (uiState.stopwatchTimer) {
      clearInterval(uiState.stopwatchTimer);
      uiState.stopwatchTimer = null;
    }
    return;
  }

  const latest = Math.max(...warningStars.map((s) => s.warnAt));
  secEl.textContent = String(Math.floor((Date.now() - latest) / 1000));
  badge.classList.remove('hidden');
  badge.classList.add('inline-flex');

  if (!uiState.stopwatchTimer) {
    uiState.stopwatchTimer = setInterval(updateStopwatch, 200);
  }
}

function renderStars() {
  const rec = getClassRec();
  const wrap = document.getElementById('starsContainer');
  wrap.innerHTML = rec.stars
    .map((star, idx) => {
      const isLost = star.status === 'lost';
      const isWarn = star.status === 'warning';
      const fill = isLost ? '#cbd5e1' : isWarn ? '#e86c3a' : '#f7cf54';
      const stroke = isLost ? '#94a3b8' : '#4b3629';
      return `
        <button type="button" data-star-idx="${idx}" class="star-btn ${isWarn ? 'is-warning' : ''} ${isLost ? 'is-lost' : ''}" aria-label="第 ${idx + 1} 顆秩序星">
          <svg class="w-7 h-7 sm:w-8 sm:h-8" viewBox="0 0 48 48">
            <path d="M24 4 L29.8 16.2 L43.2 18 L33.4 27.3 L35.8 40.6 L24 34.1 L12.2 40.6 L14.6 27.3 L4.8 18 L18.2 16.2 Z"
              fill="${fill}" stroke="${stroke}" stroke-width="3.2" stroke-linejoin="round" />
          </svg>
        </button>`;
    })
    .join('');
  updateStopwatch();
}

function handleStarClick(idx) {
  const rec = getClassRec();
  const star = rec.stars[idx];
  if (!star || star.status === 'lost') return;

  if (star.status === 'active') {
    star.status = 'warning';
    star.warnAt = Date.now();
  } else if (star.status === 'warning') {
    const elapsed = Date.now() - (star.warnAt || 0);
    if (elapsed < COCKPIT_CONFIG.STAR_RECOVER_MS) {
      star.status = 'lost';
      star.warnAt = null;
      const remain = rec.stars.filter((s) => s.status !== 'lost').length;
      showToast(`💥 扣掉一顆星（剩 ${remain} 顆）`);
    } else {
      star.status = 'active';
      star.warnAt = null;
      showToast('✨ 星星恢復囉！');
    }
  }
  saveStorage();
  renderStars();
  pushStarsToPointsIframe();
}

function initDraggableStarsBar() {
  const bar = document.getElementById('starsFloatingBar');
  const handle = document.getElementById('starsDragHandle');

  if (cockpitData.starsPos && typeof cockpitData.starsPos.left === 'number') {
    bar.style.transform = 'none';
    bar.style.left = `${Math.max(8, Math.min(window.innerWidth - 180, cockpitData.starsPos.left))}px`;
    bar.style.top = `${Math.max(8, Math.min(window.innerHeight - 60, cockpitData.starsPos.top))}px`;
  }

  let dragging = false;
  let offsetX = 0;
  let offsetY = 0;

  handle.addEventListener('pointerdown', (e) => {
    dragging = true;
    handle.setPointerCapture(e.pointerId);
    const rect = bar.getBoundingClientRect();
    bar.style.transform = 'none';
    bar.style.left = `${rect.left}px`;
    bar.style.top = `${rect.top}px`;
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
    bar.classList.add('is-dragging');
  });

  handle.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const rect = bar.getBoundingClientRect();
    const maxLeft = window.innerWidth - rect.width - 8;
    const maxTop = window.innerHeight - rect.height - 8;
    bar.style.left = `${Math.max(8, Math.min(maxLeft, e.clientX - offsetX))}px`;
    bar.style.top = `${Math.max(8, Math.min(maxTop, e.clientY - offsetY))}px`;
  });

  const stopDrag = () => {
    if (!dragging) return;
    dragging = false;
    bar.classList.remove('is-dragging');
    const rect = bar.getBoundingClientRect();
    cockpitData.starsPos = { left: Math.round(rect.left), top: Math.round(rect.top) };
    saveStorage();
  };

  handle.addEventListener('pointerup', stopDrag);
  handle.addEventListener('pointercancel', stopDrag);
}

/* =========================================================================
   4. 四向工具列位置控制（下 → 右 → 上 → 左）
   ========================================================================= */
function applyDockPosition() {
  const pos = DOCK_POSITIONS.includes(cockpitData.dockPos) ? cockpitData.dockPos : 'bottom';
  document.body.setAttribute('data-dock-pos', pos);
}

function cycleDockPosition() {
  const idx = DOCK_POSITIONS.indexOf(cockpitData.dockPos);
  cockpitData.dockPos = DOCK_POSITIONS[(idx + 1) % DOCK_POSITIONS.length];
  saveStorage();
  applyDockPosition();
  closeSlidesPopover();
  showToast(`📍 工具列已移至：${DOCK_POS_LABELS[cockpitData.dockPos]}`);
}

/* =========================================================================
   5. 主舞台、簡報選單與浮窗工具切換
   ========================================================================= */
function renderClassSelect() {
  const sel = document.getElementById('cockpitClassSelect');
  sel.innerHTML = COCKPIT_CLASSES.map(
    (c) => `<option value="${c.id}" ${c.id === cockpitData.currentClass ? 'selected' : ''}>${c.label}</option>`
  ).join('');
}

function renderStageAndDock() {
  const rec = getClassRec();
  const isSlides = rec.stage === 'slides';

  document.getElementById('stage-slides').classList.toggle('hidden', !isSlides);
  document.getElementById('stage-quiz').classList.toggle('hidden', isSlides);

  if (isSlides) {
    let targetUrl = '';
    let shortName = '簡報';

    if (rec.slideId === 'custom' && rec.customUrl) {
      targetUrl = rec.customUrl;
      shortName = '臨時網頁';
    } else {
      const slide = slidesCatalog.find((s) => s.id === rec.slideId) || slidesCatalog[0];
      if (slide) {
        targetUrl = slide.url;
        shortName = slide.short;
      }
    }

    const emptyEl = document.getElementById('slidesEmptyState');
    if (targetUrl) {
      emptyEl.classList.add('hidden');
      ensureIframeLoaded('iframe-slides', targetUrl);
    } else {
      emptyEl.classList.remove('hidden');
    }

    document.getElementById('dockSlideShortName').textContent = rec.note ? `${shortName}·${rec.note}` : shortName;
  } else {
    ensureIframeLoaded('iframe-quiz', TOOLS_CONFIG.quiz.url);
  }

  document.getElementById('btnDockSlides').classList.toggle('is-active', isSlides && !uiState.activeTool);
  document.getElementById('btnDockQuiz').classList.toggle('is-active', !isSlides && !uiState.activeTool);

  document.querySelectorAll('.dock-tool-btn').forEach((btn) => {
    btn.classList.toggle('is-tool-open', btn.dataset.tool === uiState.activeTool);
  });
}

function openTool(toolId) {
  if (uiState.activeTool === toolId) {
    closeToolOverlay();
    return;
  }

  const cfg = TOOLS_CONFIG[toolId];
  if (!cfg) return;

  closeSlidesPopover();
  uiState.activeTool = toolId;

  document.getElementById('toolWindowIcon').textContent = cfg.icon;
  document.getElementById('toolWindowTitle').textContent = cfg.title;

  document.querySelectorAll('.tool-iframe').forEach((f) => f.classList.add('hidden'));
  const targetIframeId = `iframe-${toolId}`;
  ensureIframeLoaded(targetIframeId, cfg.url);
  document.getElementById(targetIframeId).classList.remove('hidden');

  document.getElementById('toolOverlayBackdrop').classList.remove('hidden');
  renderStageAndDock();

  // 打開積分系統時，順手同步最新秩序星與班級狀態過去
  if (toolId === 'points') {
    pushStarsToPointsIframe();
  }
}

function closeToolOverlay() {
  uiState.activeTool = null;
  document.getElementById('toolOverlayBackdrop').classList.add('hidden');
  renderStageAndDock();
}

function renderSlidesPopover() {
  const rec = getClassRec();
  document.getElementById('popoverClassLabel').textContent = getClassLabel(cockpitData.currentClass);
  document.getElementById('inputCustomUrl').value = rec.customUrl || '';
  document.getElementById('inputClassNote').value = rec.note || '';

  const listEl = document.getElementById('slidesMenuList');
  if (slidesCatalog.length === 0) {
    listEl.innerHTML = `<div class="text-center py-4 text-xs font-bold text-[#8a7262]">尚無簡報清單</div>`;
    return;
  }

  listEl.innerHTML = slidesCatalog
    .map((s) => {
      const active = rec.slideId === s.id;
      return `
        <button
          type="button"
          data-slide-id="${s.id}"
          class="slide-choice-btn w-full p-2.5 rounded-xl border-2 text-left flex items-center justify-between gap-2 transition cursor-pointer ${
            active ? 'bg-[#fef4cc] border-[#4b3629]' : 'bg-white border-[#4b3629]/25 hover:border-[#4b3629]'
          }"
        >
          <div class="truncate">
            <span class="text-xs font-black px-2 py-0.5 rounded-md bg-[#f6eedc] mr-1.5">${s.category}</span>
            <span class="text-sm font-black text-[#4b3629]">${s.icon} ${s.short}</span>
          </div>
          ${active ? '<span class="text-xs font-black text-[#e56256] shrink-0">使用中</span>' : ''}
        </button>`;
    })
    .join('');
}

function toggleSlidesPopover() {
  uiState.popoverOpen = !uiState.popoverOpen;
  if (uiState.popoverOpen) {
    renderSlidesPopover();
    document.getElementById('slidesPopover').classList.remove('hidden');
  } else {
    document.getElementById('slidesPopover').classList.add('hidden');
  }
}

function closeSlidesPopover() {
  uiState.popoverOpen = false;
  document.getElementById('slidesPopover').classList.add('hidden');
}

/* =========================================================================
   6. 選配：自動掃描 GitHub slides/ 目錄下的所有 index.html
   ========================================================================= */
async function scanGitHubSlides() {
  const { GITHUB_OWNER, GITHUB_REPO, SLIDES_DIR } = COCKPIT_CONFIG;
  if (!GITHUB_OWNER || !GITHUB_REPO) return;

  showToast('🔄 掃描簡報目錄中...');
  try {
    const apiUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/git/trees/main?recursive=1`;
    const res = await fetch(apiUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const tree = Array.isArray(data.tree) ? data.tree : [];

    const prefix = `${SLIDES_DIR}/`;
    const htmlFiles = tree.filter(
      (item) => item.type === 'blob' && item.path.startsWith(prefix) && item.path.endsWith('.html')
    );

    const existingUrls = new Set(slidesCatalog.map((s) => s.url));
    let addedCount = 0;

    htmlFiles.forEach((item) => {
      const relativeUrl = item.path.endsWith('/index.html')
        ? `../../${item.path.slice(0, -'index.html'.length)}`
        : `../../${item.path}`;

      if (existingUrls.has(relativeUrl)) return;

      const parts = item.path.split('/');
      const cat = parts[1] || '簡報';
      const nameRaw = item.path.endsWith('/index.html') ? parts[parts.length - 2] : parts[parts.length - 1].replace('.html', '');

      slidesCatalog.push({
        id: `auto_${item.path}`,
        category: cat,
        icon: '📄',
        short: nameRaw,
        url: relativeUrl
      });
      existingUrls.add(relativeUrl);
      addedCount++;
    });

    renderSlidesPopover();
    showToast(addedCount > 0 ? `✨ 新增偵測到 ${addedCount} 份簡報` : '目前已是最新簡報清單');
  } catch (err) {
    console.warn('GitHub 目錄掃描失敗：', err);
    showToast('無法自動掃描（請直接於 js/data.js 維護清單）');
  }
}

/* =========================================================================
   7. 輕量提示吐司與事件綁定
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
  }, 2000);
}

function bindEvents() {
  // 秩序星點擊與重置（同步至積分系統）
  document.getElementById('starsContainer').addEventListener('click', (e) => {
    const btn = e.target.closest('.star-btn');
    if (btn) handleStarClick(Number(btn.dataset.starIdx));
  });

  document.getElementById('btnResetStars').addEventListener('click', () => {
    const rec = getClassRec();
    rec.stars = Array.from({ length: 5 }, () => ({ status: 'active', warnAt: null }));
    saveStorage();
    renderStars();
    pushStarsToPointsIframe();
    showToast('✨ 5 顆星已重置');
  });

  // 切換班級（瞬間切換該班本機進度、秩序星並同步給積分系統）
  document.getElementById('cockpitClassSelect').addEventListener('change', (e) => {
    cockpitData.currentClass = e.target.value;
    saveStorage();
    closeSlidesPopover();
    renderStars();
    renderStageAndDock();
    pushStarsToPointsIframe();
    showToast(`🏫 已切換至 ${getClassLabel(cockpitData.currentClass)}`);
  });

  // 膠囊：簡報
  document.getElementById('btnDockSlides').addEventListener('click', () => {
    const rec = getClassRec();
    if (uiState.activeTool) {
      closeToolOverlay();
      if (rec.stage !== 'slides') {
        rec.stage = 'slides';
        saveStorage();
        renderStageAndDock();
      }
      return;
    }
    if (rec.stage !== 'slides') {
      rec.stage = 'slides';
      saveStorage();
      renderStageAndDock();
    } else {
      toggleSlidesPopover();
    }
  });

  // 膠囊：題目練習器
  document.getElementById('btnDockQuiz').addEventListener('click', () => {
    closeSlidesPopover();
    closeToolOverlay();
    const rec = getClassRec();
    rec.stage = 'quiz';
    saveStorage();
    renderStageAndDock();
  });

  // 膠囊：抽籤 / 大字報 / 積分
  document.querySelectorAll('.dock-tool-btn').forEach((btn) => {
    btn.addEventListener('click', () => openTool(btn.dataset.tool));
  });

  // 膠囊：切換上下左右位置
  const btnPos = document.getElementById('btnDockPos');
  if (btnPos) btnPos.addEventListener('click', cycleDockPosition);

  // 關閉與重整工具浮窗
  document.getElementById('btnCloseToolOverlay').addEventListener('click', closeToolOverlay);
  document.getElementById('btnReloadTool').addEventListener('click', reloadActiveToolIframe);
  document.getElementById('toolOverlayBackdrop').addEventListener('click', (e) => {
    if (e.target.id === 'toolOverlayBackdrop') closeToolOverlay();
  });

  // 簡報選單互動
  document.getElementById('btnClosePopover').addEventListener('click', closeSlidesPopover);
  document.getElementById('btnScanSlides').addEventListener('click', scanGitHubSlides);

  document.getElementById('slidesMenuList').addEventListener('click', (e) => {
    const btn = e.target.closest('.slide-choice-btn');
    if (!btn) return;
    const rec = getClassRec();
    rec.stage = 'slides';
    rec.slideId = btn.dataset.slideId;
    saveStorage();
    closeSlidesPopover();
    renderStageAndDock();
  });

  document.getElementById('btnLoadCustomUrl').addEventListener('click', () => {
    const url = document.getElementById('inputCustomUrl').value.trim();
    if (!url) return;
    const rec = getClassRec();
    rec.stage = 'slides';
    rec.slideId = 'custom';
    rec.customUrl = url;
    saveStorage();
    closeSlidesPopover();
    renderStageAndDock();
  });

  document.getElementById('inputClassNote').addEventListener('input', (e) => {
    const rec = getClassRec();
    rec.note = e.target.value;
    saveStorage();
    renderStageAndDock();
  });

  // 收合／展開工具膠囊
  document.getElementById('btnMinimizeDock').addEventListener('click', () => {
    closeSlidesPopover();
    document.getElementById('dockWrapper').classList.add('hidden');
    document.getElementById('dockMiniRestore').classList.remove('hidden');
  });

  document.getElementById('dockMiniRestore').addEventListener('click', () => {
    document.getElementById('dockMiniRestore').classList.add('hidden');
    document.getElementById('dockWrapper').classList.remove('hidden');
  });

  // 全螢幕
  document.getElementById('btnFullscreen').addEventListener('click', async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch (err) {
      showToast('目前視窗不支援全螢幕');
    }
  });

  // 鍵盤快捷鍵（1 簡報 / 2 題目 / 3 抽籤 / 4 大字報 / 5 積分 / Esc 關閉）
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      if (e.key === 'Escape') document.activeElement.blur();
      return;
    }
    if (e.key === 'Escape') {
      if (uiState.activeTool) closeToolOverlay();
      else if (uiState.popoverOpen) closeSlidesPopover();
    } else if (e.key === '1') {
      closeToolOverlay();
      closeSlidesPopover();
      getClassRec().stage = 'slides';
      saveStorage();
      renderStageAndDock();
    } else if (e.key === '2') {
      closeToolOverlay();
      closeSlidesPopover();
      getClassRec().stage = 'quiz';
      saveStorage();
      renderStageAndDock();
    } else if (e.key === '3') {
      openTool('lottery');
    } else if (e.key === '4') {
      openTool('notes');
    } else if (e.key === '5') {
      openTool('points');
    }
  });
}

/* =========================================================================
   8. 啟動初始化
   ========================================================================= */
window.onload = function () {
  try {
    loadStorage();
    if (!COCKPIT_CLASSES.some((c) => c.id === cockpitData.currentClass) && COCKPIT_CLASSES.length > 0) {
      cockpitData.currentClass = COCKPIT_CLASSES[0].id;
    }
    applyDockPosition();
    renderClassSelect();
    initDraggableStarsBar();
    initCrossIframeSync();
    bindEvents();
    renderStars();
    renderStageAndDock();
  } catch (err) {
    console.error('上課駕駛艙啟動失敗：', err);
  }
};
