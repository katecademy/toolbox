/* =========================================================================
   上課工具箱｜主程式邏輯（畫面渲染、即時搜尋、提示互動）
   依賴 js/data.js 提供的 TOOLBOX_CONFIG 與 TOOLS_DATA
   ========================================================================= */

document.addEventListener('DOMContentLoaded', () => {
  try {
    initPageMeta();
    renderTools(TOOLS_DATA);
    bindSearchEvents();
  } catch (error) {
    console.error('上課工具箱初始化失敗：', error);
  }
});

/**
 * 1. 套用基本頁面文字設定（標題、搜尋提示、頁尾）
 */
function initPageMeta() {
  const titleEl = document.getElementById('siteTitle');
  const searchEl = document.getElementById('searchInput');
  const footerEl = document.getElementById('siteFooter');

  if (titleEl && TOOLBOX_CONFIG.title) {
    titleEl.textContent = TOOLBOX_CONFIG.title;
    document.title = TOOLBOX_CONFIG.title;
  }
  if (searchEl && TOOLBOX_CONFIG.searchPlaceholder) {
    searchEl.placeholder = TOOLBOX_CONFIG.searchPlaceholder;
  }
  if (footerEl && TOOLBOX_CONFIG.footerText) {
    footerEl.textContent = TOOLBOX_CONFIG.footerText;
  }
}

/**
 * 2. 根據資料陣列動態生成工具卡片
 * @param {Array} list - 要渲染的工具物件陣列
 */
function renderTools(list) {
  const gridEl = document.getElementById('toolsGrid');
  const emptyEl = document.getElementById('emptyState');
  if (!gridEl) return;

  gridEl.innerHTML = '';

  // 若篩選後沒有任何符合的工具，顯示空狀態提示
  if (!list || list.length === 0) {
    if (emptyEl) emptyEl.classList.remove('hidden');
    return;
  }
  if (emptyEl) emptyEl.classList.add('hidden');

  list.forEach((tool) => {
    const isComingSoon = tool.status === 'coming-soon' || !tool.url || tool.url === '#';

    const card = document.createElement('a');
    card.className = `tool-card${isComingSoon ? ' is-coming-soon' : ''}`;
    card.href = isComingSoon ? 'javascript:void(0)' : tool.url;

    // 已上線的工具預設另開分頁，避免離開工具箱主頁
    if (!isComingSoon && TOOLBOX_CONFIG.openLinksInNewTab) {
      card.target = '_blank';
      card.rel = 'noopener noreferrer';
    }

    // 建置中卡片點擊時顯示輕量提示，不跳頁
    if (isComingSoon) {
      card.addEventListener('click', (e) => {
        e.preventDefault();
        showToast(`「${tool.title}」正在準備中，敬請期待！`);
      });
    }

    // 狀態標章（僅建置中顯示）
    if (isComingSoon) {
      const badge = document.createElement('span');
      badge.className = 'tool-status-badge';
      badge.textContent = '準備中';
      card.appendChild(badge);
    }

    // 圖示
    const iconEl = document.createElement('div');
    iconEl.className = 'tool-icon';
    iconEl.textContent = tool.icon || '🧰';
    card.appendChild(iconEl);

    // 標題
    const titleEl = document.createElement('div');
    titleEl.className = 'tool-title';
    titleEl.textContent = tool.title;
    card.appendChild(titleEl);

    // 說明
    const descEl = document.createElement('div');
    descEl.className = 'tool-desc';
    descEl.textContent = tool.desc;
    card.appendChild(descEl);

    // 關鍵字標籤（若有設定）
    if (Array.isArray(tool.tags) && tool.tags.length > 0) {
      const tagsWrap = document.createElement('div');
      tagsWrap.className = 'tool-tags';
      tool.tags.forEach((tagText) => {
        const tag = document.createElement('span');
        tag.className = 'tool-tag';
        tag.textContent = `#${tagText}`;
        tagsWrap.appendChild(tag);
      });
      card.appendChild(tagsWrap);
    }

    gridEl.appendChild(card);
  });
}

/**
 * 3. 綁定搜尋列即時過濾事件（同時搜尋標題、說明與標籤）
 */
function bindSearchEvents() {
  const searchEl = document.getElementById('searchInput');
  if (!searchEl) return;

  searchEl.addEventListener('input', (e) => {
    const keyword = e.target.value.trim().toLowerCase();

    if (!keyword) {
      renderTools(TOOLS_DATA);
      return;
    }

    const filtered = TOOLS_DATA.filter((tool) => {
      const inTitle = (tool.title || '').toLowerCase().includes(keyword);
      const inDesc = (tool.desc || '').toLowerCase().includes(keyword);
      const inTags = Array.isArray(tool.tags) && tool.tags.some((t) => t.toLowerCase().includes(keyword));
      return inTitle || inDesc || inTags;
    });

    renderTools(filtered);
  });
}

/**
 * 4. 顯示底部輕量提示吐司（取代瀏覽器原生 alert）
 * @param {string} message - 提示文字
 */
function showToast(message) {
  const toastEl = document.getElementById('toast');
  if (!toastEl) return;

  toastEl.textContent = message;
  toastEl.classList.add('show');

  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toastEl.classList.remove('show');
  }, 2200);
}
