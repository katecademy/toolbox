/* =========================================================================
   KateCademy 物理扭蛋球抽籤機｜2D 物理碰撞引擎、固定配色與互動主程式
   依賴 js/data.js 提供的 LOTTERY_CONFIG
   支援：
   1. 每顆球為獨立真實物件（一球一號、同班同號永久固定顏色）
   2. 網址加上 ?embed=1 可無縫嵌入未來「三合一上課駕駛艙」
   3. 預留 fetchRemoteClassesIfConfigured() 供未來集中串接 GAS 班級名單
   ========================================================================= */

let appConfig = {
  currentClassId: LOTTERY_CONFIG.DEFAULT_CLASS_ID,
  classes: JSON.parse(JSON.stringify(LOTTERY_CONFIG.DEFAULT_CLASSES))
};

const state = {
  balls: [],          // 畫面上的物理球物件陣列
  drawnNumbers: [],   // 本輪已抽出的號碼（不重複）
  selectedBall: null, // 目前正在開獎特寫的那一顆球
  hoveredBall: null,  // 滑鼠懸停的球
  soundEnabled: false,
  canvasWidth: 800,
  canvasHeight: 600,
  dpr: 1
};

let canvas = null;
let ctx = null;

/* =========================================================================
   1. Web Audio 可愛塑膠球碰撞／開獎音效（零外部檔案）
   ========================================================================= */
let audioCtx = null;
let lastBounceSoundAt = 0;

function ensureAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
}

function playPopSound(freq = 360, duration = 0.06, volume = 0.14) {
  if (!state.soundEnabled) return;
  try {
    ensureAudio();
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.45, now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration);
  } catch (e) {}
}

function playBounceClick(speed) {
  if (!state.soundEnabled) return;
  const nowMs = performance.now();
  if (nowMs - lastBounceSoundAt < 45 || speed < 2.2) return;
  lastBounceSoundAt = nowMs;
  const pitch = 240 + Math.min(260, speed * 22) + Math.random() * 60;
  playPopSound(pitch, 0.035, Math.min(0.11, speed * 0.01));
}

function playRevealChime() {
  if (!state.soundEnabled) return;
  playPopSound(440, 0.09, 0.16);
  setTimeout(() => playPopSound(660, 0.14, 0.16), 80);
}

/* =========================================================================
   2. 班級名單存取與未來後端（GAS）擴充接口
   ========================================================================= */
function loadLocalConfig() {
  try {
    const raw = localStorage.getItem(LOTTERY_CONFIG.STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.classes) {
      // 以 data.js 的預設班級為底，疊加老師在網頁上微調過的請假與空號
      appConfig.classes = {
        ...JSON.parse(JSON.stringify(LOTTERY_CONFIG.DEFAULT_CLASSES)),
        ...parsed.classes
      };
      if (parsed.currentClassId && appConfig.classes[parsed.currentClassId]) {
        appConfig.currentClassId = parsed.currentClassId;
      }
    }
  } catch (e) {}
}

function saveLocalConfig() {
  try {
    localStorage.setItem(LOTTERY_CONFIG.STORAGE_KEY, JSON.stringify(appConfig));
  } catch (e) {}
}

/**
 * 🔮【未來擴充接口】集中式後端班級名單同步
 * 當 LOTTERY_CONFIG.ROSTER_API_URL 留空時，此函式會直接略過（0 延遲、純本機運作）。
 * 未來若填入 GAS API 網址，預期後端回傳格式為：
 * { ok: true, classes: { "601": { name: "601 班", maxSeat: 26, missingSeats: [7, 19] }, ... } }
 * 或直接相容積分系統的 { ok: true, data: { classes: { "601": { students: [{seat: 1}, ...] } } } }
 */
async function fetchRemoteClassesIfConfigured() {
  const apiUrl = (LOTTERY_CONFIG.ROSTER_API_URL || '').trim();
  if (!apiUrl) return false;

  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'get_roster',
        pin: LOTTERY_CONFIG.ROSTER_API_PIN || ''
      })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = await res.json();
    if (!payload || !payload.ok) return false;

    const remoteClasses = payload.classes || (payload.data && payload.data.classes);
    if (!remoteClasses || typeof remoteClasses !== 'object') return false;

    Object.entries(remoteClasses).forEach(([id, info]) => {
      const existing = appConfig.classes[id] || {};
      // 相容兩種結構：直接給 maxSeat/missingSeats，或給 students 座號陣列
      if (Array.isArray(info.students) && info.students.length > 0) {
        const seats = info.students.map((s) => Number(s.seat)).filter((n) => !Number.isNaN(n));
        const maxSeat = Math.max(...seats);
        const seatSet = new Set(seats);
        const missingSeats = [];
        for (let i = 1; i <= maxSeat; i++) {
          if (!seatSet.has(i)) missingSeats.push(i);
        }
        appConfig.classes[id] = {
          name: info.name || `${id} 班`,
          maxSeat,
          missingSeats,
          absentSeats: existing.absentSeats || []
        };
      } else if (info.maxSeat) {
        appConfig.classes[id] = {
          name: info.name || `${id} 班`,
          maxSeat: Number(info.maxSeat),
          missingSeats: Array.isArray(info.missingSeats) ? info.missingSeats : [],
          absentSeats: existing.absentSeats || []
        };
      }
    });

    saveLocalConfig();
    return true;
  } catch (err) {
    console.warn('雲端班級名單同步失敗，已自動沿用本機名單：', err);
    return false;
  }
}

function getCurrentClass() {
  return appConfig.classes[appConfig.currentClassId] || Object.values(appConfig.classes)[0];
}

function parseSeatList(str, maxSeat) {
  if (!str) return [];
  const unique = new Set(
    str
      .split(/[,，、\s]+/)
      .map((n) => parseInt(n, 10))
      .filter((n) => !Number.isNaN(n) && n >= 1 && n <= maxSeat)
  );
  return [...unique].sort((a, b) => a - b);
}

function getActiveNumbersForCurrentClass() {
  const cls = getCurrentClass();
  const excludeSet = new Set([...(cls.missingSeats || []), ...(cls.absentSeats || [])]);
  const nums = [];
  for (let i = 1; i <= cls.maxSeat; i++) {
    if (!excludeSet.has(i)) nums.push(i);
  }
  return nums;
}

/* =========================================================================
   3. 2D 物理扭蛋球引擎（一球一號、同班同號固定色、碰撞反彈、旋轉）
   ========================================================================= */
function resizeCanvas() {
  if (!canvas || !ctx) return;
  const rect = canvas.parentElement.getBoundingClientRect();
  state.dpr = Math.min(window.devicePixelRatio || 1, 2);
  state.canvasWidth = rect.width;
  state.canvasHeight = rect.height;
  canvas.width = Math.floor(rect.width * state.dpr);
  canvas.height = Math.floor(rect.height * state.dpr);
  ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);

  const floorY = getFloorY();
  state.balls.forEach((b) => {
    b.x = Math.max(b.r + 12, Math.min(state.canvasWidth - b.r - 12, b.x));
    b.y = Math.max(b.r + 70, Math.min(floorY - b.r, b.y));
  });
}

function getFloorY() {
  return Math.max(220, state.canvasHeight - 108);
}

function computeBallRadius(count) {
  const usableW = Math.max(300, state.canvasWidth - 40);
  const usableH = Math.max(220, getFloorY() - 90);
  const ideal = Math.sqrt((usableW * usableH * 0.27) / (Math.max(count, 1) * Math.PI));
  return Math.max(23, Math.min(54, ideal));
}

/**
 * 依「班級代號＋座號」算出固定不變的球體顏色（FNV-1a 雜湊）
 * 確保同班同座號永遠同一色，且不照 1~7 規律循環
 */
function getFixedBallColor(classId, num) {
  const colors = LOTTERY_CONFIG.BALL_COLORS;
  const key = `${classId}::${num}`;
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return colors[Math.abs(hash) % colors.length];
}

function spawnBallsForCurrentClass() {
  const numbers = getActiveNumbersForCurrentClass();
  state.drawnNumbers = [];
  state.selectedBall = null;
  state.hoveredBall = null;
  hideRevealOverlay();

  // 洗牌讓每顆球掉落的位置隨機，不洩漏號碼順序
  const shuffled = [...numbers];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const r = computeBallRadius(shuffled.length);
  const marginX = r + 24;
  const spanX = Math.max(60, state.canvasWidth - marginX * 2);

  state.balls = shuffled.map((num, idx) => {
    const spreadX = marginX + Math.random() * spanX;
    const startY = 70 - (idx % 6) * (r * 1.45) - Math.random() * 40;
    return {
      id: `ball-${num}`,
      number: num,
      x: spreadX,
      y: startY,
      vx: (Math.random() - 0.5) * 6,
      vy: Math.random() * 2,
      r: r,
      angle: Math.random() * Math.PI * 2,
      vAngle: (Math.random() - 0.5) * 0.14,
      color: getFixedBallColor(appConfig.currentClassId, num)
    };
  });

  updateStatusUI();
}

function shakeAllBalls() {
  if (state.balls.length === 0) return;
  state.balls.forEach((b) => {
    b.vx += (Math.random() - 0.5) * 20;
    b.vy = -(11 + Math.random() * 11);
    b.vAngle = (Math.random() - 0.5) * 0.35;
  });
  playPopSound(310, 0.08, 0.15);
}

function stepPhysics() {
  const balls = state.balls;
  if (balls.length === 0) return;

  const subSteps = 3;
  const gravity = 0.46 / subSteps;
  const wallLeft = 16;
  const wallRight = state.canvasWidth - 16;
  const ceilingY = 66;
  const floorY = getFloorY();

  for (let step = 0; step < subSteps; step++) {
    // 1. 移動與邊界反彈
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      b.vy += gravity;
      b.x += b.vx / subSteps;
      b.y += b.vy / subSteps;
      b.angle += b.vAngle / subSteps;

      b.vx *= 0.996;
      b.vy *= 0.997;
      b.vAngle *= 0.985;

      if (b.x - b.r < wallLeft) {
        b.x = wallLeft + b.r;
        b.vx = Math.abs(b.vx) * 0.72;
        b.vAngle = b.vy * 0.015;
        playBounceClick(Math.abs(b.vx));
      }
      if (b.x + b.r > wallRight) {
        b.x = wallRight - b.r;
        b.vx = -Math.abs(b.vx) * 0.72;
        b.vAngle = -b.vy * 0.015;
        playBounceClick(Math.abs(b.vx));
      }
      if (b.y - b.r < ceilingY && b.vy < 0) {
        b.y = ceilingY + b.r;
        b.vy = Math.abs(b.vy) * 0.65;
      }
      if (b.y + b.r > floorY) {
        b.y = floorY - b.r;
        if (Math.abs(b.vy) > 1.8) {
          playBounceClick(Math.abs(b.vy));
          b.vy = -Math.abs(b.vy) * 0.58;
        } else {
          b.vy = 0;
        }
        b.vx *= 0.955;
        b.vAngle = b.vx / b.r;
        if (Math.abs(b.vx) < 0.04) b.vx = 0;
      }
    }

    // 2. 球與球彈性碰撞
    for (let i = 0; i < balls.length; i++) {
      for (let j = i + 1; j < balls.length; j++) {
        const a = balls[i];
        const b = balls[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy;
        const minDist = a.r + b.r + 1.5;

        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq) || 0.01;
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minDist - dist) * 0.5;

          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;

          if (velAlongNormal < 0) {
            const restitution = 0.66;
            const impulse = -(1 + restitution) * velAlongNormal * 0.5;
            a.vx -= impulse * nx;
            a.vy -= impulse * ny;
            b.vx += impulse * nx;
            b.vy += impulse * ny;

            const spinKick = (rvx * ny - rvy * nx) * 0.008;
            a.vAngle -= spinKick;
            b.vAngle += spinKick;

            playBounceClick(Math.abs(velAlongNormal));
          }
        }
      }
    }
  }
}

function drawBalls() {
  if (!ctx) return;
  ctx.clearRect(0, 0, state.canvasWidth, state.canvasHeight);
  const floorY = getFloorY();

  // 1. 地面柔和陰影
  for (const b of state.balls) {
    const heightAboveFloor = Math.max(0, floorY - (b.y + b.r));
    const shadowScale = Math.max(0.25, 1 - heightAboveFloor / 360);
    const shadowAlpha = Math.max(0.05, 0.22 * shadowScale);

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(b.x, floorY + 4, b.r * 0.78 * shadowScale, b.r * 0.2 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(176, 146, 98, ${shadowAlpha})`;
    ctx.fill();
    ctx.restore();
  }

  // 2. 雙色扭蛋球本體（預設不顯示號碼）
  for (const b of state.balls) {
    const isHover = state.hoveredBall === b;
    const drawR = isHover ? b.r * 1.06 : b.r;

    ctx.save();
    ctx.translate(b.x, b.y);

    if (isHover) {
      ctx.beginPath();
      ctx.arc(0, 0, drawR + 5, 0, Math.PI * 2);
      ctx.strokeStyle = '#e56256';
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }

    ctx.rotate(b.angle);

    ctx.beginPath();
    ctx.arc(0, 0, drawR, 0, Math.PI * 2);
    ctx.save();
    ctx.clip();

    // 上半白殼
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-drawR, -drawR, drawR * 2, drawR * 2);

    // 下半彩殼
    ctx.fillStyle = b.color;
    ctx.fillRect(-drawR, 0, drawR * 2, drawR);

    // 反光弧線
    ctx.beginPath();
    ctx.arc(-drawR * 0.22, -drawR * 0.22, drawR * 0.55, Math.PI * 1.08, Math.PI * 1.48);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = Math.max(2.5, drawR * 0.1);
    ctx.lineCap = 'round';
    ctx.stroke();

    // 中央分界線
    ctx.beginPath();
    ctx.moveTo(-drawR, 0);
    ctx.lineTo(drawR, 0);
    ctx.strokeStyle = '#4b3629';
    ctx.lineWidth = Math.max(2, drawR * 0.065);
    ctx.stroke();

    ctx.restore();

    // 外圍粗描邊
    ctx.beginPath();
    ctx.arc(0, 0, drawR, 0, Math.PI * 2);
    ctx.strokeStyle = '#4b3629';
    ctx.lineWidth = Math.max(2.6, drawR * 0.09);
    ctx.stroke();

    ctx.restore();
  }
}

function animateLoop() {
  if (!state.selectedBall) {
    stepPhysics();
  }
  drawBalls();
  requestAnimationFrame(animateLoop);
}

/* =========================================================================
   4. 點擊選球、隨機抽球、放回、抽出與駕駛艙通訊
   ========================================================================= */
function hitTestBall(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;

  for (let i = state.balls.length - 1; i >= 0; i--) {
    const b = state.balls[i];
    const dx = x - b.x;
    const dy = y - b.y;
    if (dx * dx + dy * dy <= (b.r + 6) * (b.r + 6)) {
      return b;
    }
  }
  return null;
}

function openBall(ball) {
  if (!ball) return;
  state.selectedBall = ball;
  state.hoveredBall = null;
  canvas.style.cursor = 'default';

  document.getElementById('revealBallHalf').setAttribute('fill', ball.color);
  document.getElementById('revealNumberText').textContent = `${ball.number} 號`;

  const graphic = document.getElementById('revealBallGraphic');
  graphic.classList.remove('pop-reveal');
  void graphic.offsetWidth;
  graphic.classList.add('pop-reveal');

  document.getElementById('revealOverlay').classList.remove('hidden');
  playRevealChime();
  notifyParentCockpit(ball);
}

// 預留通知給未來的「三合一上課駕駛艙」外殼（獨立開啟時無影響）
function notifyParentCockpit(ball) {
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'KATE_LOTTERY_DRAWN',
          classId: appConfig.currentClassId,
          number: ball.number,
          label: `${ball.number} 號`
        },
        '*'
      );
    }
  } catch (e) {}
}

function hideRevealOverlay() {
  document.getElementById('revealOverlay').classList.add('hidden');
}

function putBackSelectedBall() {
  if (!state.selectedBall) return;
  const b = state.selectedBall;
  b.vy = -8;
  b.vx = (Math.random() - 0.5) * 6;
  state.selectedBall = null;
  hideRevealOverlay();
  showToast(`已將「${b.number} 號」放回球池`);
}

function takeOutSelectedBall() {
  if (!state.selectedBall) return;
  const b = state.selectedBall;
  state.balls = state.balls.filter((item) => item.id !== b.id);
  state.drawnNumbers.push(b.number);
  state.selectedBall = null;
  hideRevealOverlay();
  updateStatusUI();
  showToast(`已抽出「${b.number} 號」`);
}

function randomDrawOneBall() {
  if (state.balls.length === 0 || state.selectedBall) return;
  shakeAllBalls();
  setTimeout(() => {
    if (state.balls.length === 0 || state.selectedBall) return;
    const idx = Math.floor(Math.random() * state.balls.length);
    openBall(state.balls[idx]);
  }, 360);
}

/* =========================================================================
   5. 介面狀態更新與彈窗控制
   ========================================================================= */
function renderClassSelect() {
  const sel = document.getElementById('classSelect');
  sel.innerHTML = Object.entries(appConfig.classes)
    .map(([id, cls]) => `<option value="${id}" ${id === appConfig.currentClassId ? 'selected' : ''}>${cls.name}</option>`)
    .join('');
}

function updateStatusUI() {
  const total = state.balls.length + state.drawnNumbers.length;
  document.getElementById('poolBadge').textContent = `剩餘 ${state.balls.length} / ${total} 顆`;

  const cls = getCurrentClass();
  const allExcluded = [...new Set([...(cls.missingSeats || []), ...(cls.absentSeats || [])])].sort((a, b) => a - b);
  const exBadge = document.getElementById('excludedBadge');
  if (allExcluded.length > 0) {
    exBadge.textContent = `排除：${allExcluded.join(', ')}`;
    exBadge.classList.remove('hidden');
  } else {
    exBadge.classList.add('hidden');
  }

  const histBar = document.getElementById('historyBar');
  const histList = document.getElementById('historyList');
  if (state.drawnNumbers.length === 0) {
    histBar.classList.add('hidden');
  } else {
    histBar.classList.remove('hidden');
    histList.innerHTML = state.drawnNumbers
      .map((n) => `<span class="px-2.5 py-0.5 rounded-full bg-white border-2 border-[#4b3629] text-xs font-black text-[#4b3629]">${n} 號</span>`)
      .join('');
  }

  const isEmpty = state.balls.length === 0;
  document.getElementById('emptyArenaOverlay').classList.toggle('hidden', !isEmpty);
  document.getElementById('btnShake').disabled = isEmpty;
  document.getElementById('btnRandomDraw').disabled = isEmpty;
}

function openSettingsModal() {
  const cls = getCurrentClass();
  document.getElementById('settingsModalTitle').textContent = `⚙️ ${cls.name} 座號設定`;
  document.getElementById('inputMaxSeat').value = cls.maxSeat;
  document.getElementById('inputMissingSeats').value = (cls.missingSeats || []).join(', ');
  document.getElementById('inputAbsentSeats').value = (cls.absentSeats || []).join(', ');
  document.getElementById('settingsModal').classList.remove('hidden');
}

function closeAllModals() {
  document.getElementById('settingsModal').classList.add('hidden');
  document.getElementById('resetModal').classList.add('hidden');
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
  }, 2000);
}

/* =========================================================================
   6. 事件綁定與初始化啟動
   ========================================================================= */
function bindEvents() {
  window.addEventListener('resize', resizeCanvas);

  canvas.addEventListener('mousemove', (e) => {
    if (state.selectedBall) return;
    const hit = hitTestBall(e.clientX, e.clientY);
    state.hoveredBall = hit;
    canvas.style.cursor = hit ? 'pointer' : 'default';
  });

  canvas.addEventListener('mouseleave', () => {
    state.hoveredBall = null;
    canvas.style.cursor = 'default';
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (state.selectedBall) return;
    const hit = hitTestBall(e.clientX, e.clientY);
    if (hit) openBall(hit);
  });

  document.getElementById('classSelect').addEventListener('change', (e) => {
    appConfig.currentClassId = e.target.value;
    saveLocalConfig();
    spawnBallsForCurrentClass();
    showToast(`已切換至 ${getCurrentClass().name}`);
  });

  document.getElementById('excludedBadge').addEventListener('click', openSettingsModal);

  document.getElementById('soundToggleBtn').addEventListener('click', (e) => {
    state.soundEnabled = !state.soundEnabled;
    e.currentTarget.textContent = state.soundEnabled ? '🔊' : '🔇';
    if (state.soundEnabled) playPopSound(520, 0.08, 0.14);
    showToast(state.soundEnabled ? '已開啟球球音效' : '已靜音');
  });

  document.getElementById('btnShake').addEventListener('click', shakeAllBalls);
  document.getElementById('btnRandomDraw').addEventListener('click', randomDrawOneBall);
  document.getElementById('btnOpenSettings').addEventListener('click', openSettingsModal);
  document.getElementById('btnOpenReset').addEventListener('click', () => {
    document.getElementById('resetModal').classList.remove('hidden');
  });
  document.getElementById('emptyResetBtn').addEventListener('click', spawnBallsForCurrentClass);

  document.getElementById('btnPutBack').addEventListener('click', putBackSelectedBall);
  document.getElementById('btnTakeOut').addEventListener('click', takeOutSelectedBall);

  document.getElementById('btnClearAbsent').addEventListener('click', () => {
    document.getElementById('inputAbsentSeats').value = '';
  });

  document.getElementById('btnSaveSettings').addEventListener('click', () => {
    const cls = getCurrentClass();
    const maxVal = parseInt(document.getElementById('inputMaxSeat').value, 10);
    cls.maxSeat = Math.max(2, Math.min(60, Number.isNaN(maxVal) ? cls.maxSeat : maxVal));
    cls.missingSeats = parseSeatList(document.getElementById('inputMissingSeats').value, cls.maxSeat);
    cls.absentSeats = parseSeatList(document.getElementById('inputAbsentSeats').value, cls.maxSeat);

    saveLocalConfig();
    closeAllModals();
    spawnBallsForCurrentClass();
    showToast(`${cls.name} 設定已更新！`);
  });

  document.getElementById('btnConfirmReset').addEventListener('click', () => {
    closeAllModals();
    spawnBallsForCurrentClass();
    showToast('球池已重置！');
  });

  document.querySelectorAll('.close-modal').forEach((btn) => {
    btn.addEventListener('click', closeAllModals);
  });
}

window.onload = async function () {
  try {
    // 若由未來「三合一上課駕駛艙」加上 ?embed=1 載入，套用精簡邊距樣式
    const params = new URLSearchParams(window.location.search);
    if (params.get('embed') === '1') {
      document.body.classList.add('is-embedded');
    }

    canvas = document.getElementById('arenaCanvas');
    ctx = canvas.getContext('2d');

    loadLocalConfig();
    // 預留的雲端班級名單同步（ROSTER_API_URL 留空時會瞬間跳過，不影響速度）
    await fetchRemoteClassesIfConfigured();

    renderClassSelect();
    resizeCanvas();
    bindEvents();
    spawnBallsForCurrentClass();
    animateLoop();
  } catch (err) {
    console.error('物理扭蛋球抽籤機初始化失敗：', err);
  }
};
