/* AI PPT Studio —— 侧栏 + 同页切换的交互逻辑 */
(function () {
  'use strict';

  const STORAGE_KEY = 'ai-ppt-studio-v2';
  const layoutNames = {
    title: '封面', bullets: '要点', section: '章节', two_column: '对比',
    quote: '引用', table: '表格', kpi: '数据', image: '图片', closing: '收尾'
  };

  const defaults = {
    projectName: '未命名演示',
    topic: '',
    audience: '',
    theme: 'midnight',
    paletteMode: 'auto',
    customBg: '0B1020',
    customAccent: '5B8CFF',
    style: 'soft',
    pages: 8,
    showPageNumbers: true,
    outline: [],
    background: { type: 'theme', color: '0B1020', imageData: null, imageName: '' },
    editPolicy: { textOnly: true, noNewImages: true }
  };

  const stored = readLegacyStore();
  const state = Object.assign({}, defaults, stored);
  state.background = Object.assign({}, defaults.background, stored.background || {});
  state.editPolicy = Object.assign({}, defaults.editPolicy, stored.editPolicy || {});
  if (state.background.type === 'image' && !state.background.imageData) {
    state.background.type = 'theme';
  }
  let lastConfig = null;
  let lastResult = null;
  let generating = false;
  const history = [];
  let pendingImage = null;
  let pendingImageW = 0;
  let pendingImageH = 0;
  let importedFile = null;
  let outlineRefreshTimer = null;
  let resizeTimer = null;
  let canvasIndex = null;
  let canvasElements = [];
  let canvasSelected = null;
  let currentSlideIndex = 0;

  function refreshOutlineSoon() {
    clearTimeout(outlineRefreshTimer);
    outlineRefreshTimer = setTimeout(function () {
      if (state.outline.length) renderOutline();
    }, 250);
  }

  const $ = function (id) { return document.getElementById(id); };

  // ---------- 草稿存储（IndexedDB，可存图片与生成文件） ----------

  const DB_NAME = 'ai-ppt-studio';
  const DB_STORE = 'drafts';
  const LIBRARY_STORE = 'library';
  const CLEANUP_DAYS = 7;
  let dbPromise = null;
  let saveTimer = null;
  let restoredAt = null;
  let pendingCleanupIds = [];

  function readLegacyStore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (error) {
      return {};
    }
  }

  function openDb() {
    if (!('indexedDB' in window)) return Promise.resolve(null);
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve) {
      let request;
      try {
        request = indexedDB.open(DB_NAME, 2);
      } catch (error) {
        resolve(null);
        return;
      }
      request.onupgradeneeded = function () {
        const db = request.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
        if (!db.objectStoreNames.contains(LIBRARY_STORE)) {
          db.createObjectStore(LIBRARY_STORE, { keyPath: 'id' });
        }
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { resolve(null); };
      request.onblocked = function () { resolve(null); };
    });
    return dbPromise;
  }

  function writeDraft(draft) {
    return openDb().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          const tx = db.transaction(DB_STORE, 'readwrite');
          tx.objectStore(DB_STORE).put(draft, 'current');
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
          tx.onabort = function () { resolve(false); };
        } catch (error) {
          resolve(false);
        }
      });
    });
  }

  function readDraft() {
    return openDb().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          const tx = db.transaction(DB_STORE, 'readonly');
          const request = tx.objectStore(DB_STORE).get('current');
          request.onsuccess = function () { resolve(request.result || null); };
          request.onerror = function () { resolve(null); };
        } catch (error) {
          resolve(null);
        }
      });
    });
  }

  // ---------- 生成文件库与定期清理 ----------

  function libraryPut(record) {
    return openDb().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          const tx = db.transaction(LIBRARY_STORE, 'readwrite');
          tx.objectStore(LIBRARY_STORE).put(record);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (error) {
          resolve(false);
        }
      });
    });
  }

  function libraryAll() {
    return openDb().then(function (db) {
      if (!db) return [];
      return new Promise(function (resolve) {
        try {
          const tx = db.transaction(LIBRARY_STORE, 'readonly');
          const request = tx.objectStore(LIBRARY_STORE).getAll();
          request.onsuccess = function () { resolve(request.result || []); };
          request.onerror = function () { resolve([]); };
        } catch (error) {
          resolve([]);
        }
      });
    });
  }

  function libraryDelete(ids) {
    return openDb().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          const tx = db.transaction(LIBRARY_STORE, 'readwrite');
          const store = tx.objectStore(LIBRARY_STORE);
          ids.forEach(function (id) { store.delete(id); });
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (error) {
          resolve(false);
        }
      });
    });
  }

  function expiredRecords(records) {
    const cutoff = Date.now() - CLEANUP_DAYS * 86400000;
    return records.filter(function (record) {
      return (record.createdAt || 0) < cutoff;
    });
  }

  async function checkCleanup(force) {
    const records = await libraryAll();
    const expired = expiredRecords(records);
    if (!expired.length) {
      if (force) toast('没有超过 ' + CLEANUP_DAYS + ' 天的文件');
      return;
    }
    const bytes = expired.reduce(function (sum, record) {
      return sum + (record.blob ? record.blob.size : 0);
    }, 0);
    $('cleanup-text').textContent =
      '发现 ' + expired.length + ' 份超过 ' + CLEANUP_DAYS + ' 天生成的 PPT（共 ' +
      (bytes / 1048576).toFixed(1) + ' MB）。清理后不可恢复，是否清理？';
    pendingCleanupIds = expired.map(function (record) { return record.id; });
    $('cleanup-modal').hidden = false;
  }

  async function confirmCleanup() {
    await libraryDelete(pendingCleanupIds);
    const cutoff = Date.now() - CLEANUP_DAYS * 86400000;

    for (let index = history.length - 1; index >= 0; index -= 1) {
      if ((history[index].at || 0) < cutoff) history.splice(index, 1);
    }
    if (lastResult && lastResult.at < cutoff) {
      lastResult = null;
      persist();
      renderDone();
    }

    pendingCleanupIds = [];
    $('cleanup-modal').hidden = true;
    sessionStorage.setItem('cleanup-asked', '1');
    refreshStorageInfo();
    toast('已清理过期文件');
  }

  function dismissCleanup() {
    pendingCleanupIds = [];
    $('cleanup-modal').hidden = true;
    sessionStorage.setItem('cleanup-asked', '1');
  }

  async function refreshStorageInfo() {
    const records = await libraryAll();
    const expired = expiredRecords(records);
    $('storage-info').textContent =
      '本地已保存 ' + records.length + ' 份生成文件，其中 ' + expired.length + ' 份超过 ' + CLEANUP_DAYS + ' 天。';
  }

  function captureDraft() {
    return {
      version: 3,
      savedAt: Date.now(),
      projectName: state.projectName,
      topic: state.topic,
      audience: state.audience,
      theme: state.theme,
      paletteMode: state.paletteMode,
      customBg: state.customBg,
      customAccent: state.customAccent,
      style: state.style,
      pages: state.pages,
      showPageNumbers: state.showPageNumbers,
      outline: state.outline,
      background: state.background,
      editPolicy: state.editPolicy,
      importedFile: importedFile ? { name: importedFile.name, blob: importedFile.blob } : null,
      lastResult: lastResult && lastResult.blob ? {
        title: lastResult.title,
        pages: lastResult.pages,
        filename: lastResult.filename,
        at: lastResult.at,
        blob: lastResult.blob
      } : null
    };
  }

  function applyDraft(draft) {
    if (!draft) return;
    ['projectName', 'topic', 'audience', 'theme', 'paletteMode', 'customBg', 'customAccent',
      'style', 'pages', 'showPageNumbers'].forEach(function (key) {
      if (draft[key] !== undefined) state[key] = draft[key];
    });
    if (Array.isArray(draft.outline)) state.outline = draft.outline;
    if (draft.background) state.background = Object.assign({}, defaults.background, draft.background);
    if (draft.editPolicy) state.editPolicy = Object.assign({}, defaults.editPolicy, draft.editPolicy);
    if (state.background.type === 'image' && !state.background.imageData) state.background.type = 'theme';

    if (draft.importedFile && draft.importedFile.blob) {
      importedFile = {
        name: draft.importedFile.name || '原文件.pptx',
        blob: draft.importedFile.blob
      };
    }

    if (draft.lastResult && draft.lastResult.blob) {
      lastResult = {
        title: draft.lastResult.title || '上次生成',
        pages: draft.lastResult.pages || 0,
        filename: draft.lastResult.filename || '演示稿.pptx',
        at: draft.lastResult.at || Date.now(),
        url: URL.createObjectURL(draft.lastResult.blob),
        blob: draft.lastResult.blob
      };
      history.unshift(lastResult);
    }
    restoredAt = draft.savedAt || Date.now();
  }

  function setDraftStatus(text) {
    const node = $('draft-status');
    if (node) node.textContent = text;
  }

  async function saveNow(showTip) {
    setDraftStatus('保存中…');
    const ok = await writeDraft(captureDraft());
    if (ok) {
      setDraftStatus('已保存 ' + formatTime(Date.now()));
      if (showTip) toast('草稿已保存');
    } else {
      setDraftStatus('保存失败');
      if (showTip) toast('保存失败，浏览器可能禁用了本地存储');
    }
  }

  function scheduleSave() {
    setDraftStatus('有未保存修改');
    if (state.paletteMode === 'auto') syncPalette();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { saveNow(false); }, 700);
  }

  function persist() { scheduleSave(); }

  // ---------- 通用 ----------

  function toast(message) {
    const node = $('toast');
    node.textContent = message;
    node.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { node.classList.remove('show'); }, 2200);
  }

  function showView(name) {
    document.querySelectorAll('.view').forEach(function (view) {
      view.hidden = view.id !== ('view-' + name);
    });
    document.body.classList.toggle('outline-mode', name === 'outline');
    document.querySelectorAll('.nav button[data-view]').forEach(function (button) {
      button.classList.toggle('active', button.dataset.view === name);
    });
    if (name === 'outline') renderOutline();
    if (name === 'done') renderDone();
    if (name === 'settings') fillSettings();
    if (name === 'image') renderImagePanel();
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function filenameFor(name) {
    const safe = (name || '演示稿').replace(/[\\/:*?"<>|]/g, '').slice(0, 24) || '演示稿';
    return safe + '.pptx';
  }

  // ---------- 背景 ----------

  function hexLuminance(hex) {
    const clean = String(hex || '').replace('#', '');
    if (!/^[0-9A-Fa-f]{6}$/.test(clean)) return 0;
    const channels = [0, 2, 4].map(function (start) {
      const value = parseInt(clean.slice(start, start + 2), 16) / 255;
      return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  }

  /** 只改软件界面背景，不影响导出的 PPT。 */
  function applyUiBackground() {
    const body = document.body;
    const background = state.background || { type: 'theme' };

    body.classList.remove('ui-light');
    body.style.background = '';
    body.style.backgroundImage = '';
    body.style.backgroundColor = '';
    body.style.backgroundSize = '';
    body.style.backgroundPosition = '';
    body.style.backgroundAttachment = '';

    if (background.type === 'image' && background.imageData) {
      body.style.backgroundColor = '#070a12';
      body.style.backgroundImage =
        'linear-gradient(rgba(7,10,18,.72), rgba(7,10,18,.88)), url("' + background.imageData + '")';
      body.style.backgroundSize = 'cover';
      body.style.backgroundPosition = 'center';
      body.style.backgroundAttachment = 'fixed';
      return;
    }

    if (background.type === 'color') {
      const color = '#' + String(background.color || '0B1020').replace('#', '');
      body.style.background = color;
      if (hexLuminance(color) > 0.55) body.classList.add('ui-light');
    }
  }

  function syncBackground() {
    const background = state.background;
    document.querySelectorAll('#bg-chips .chip').forEach(function (chip) {
      chip.classList.toggle('active', chip.dataset.bg === background.type);
    });
    $('bg-color').hidden = background.type !== 'color';
    $('bg-image').hidden = background.type !== 'image';

    const color = background.color || '0B1020';
    $('bg-color-input').value = '#' + color.toLowerCase();
    $('bg-color-hex').value = color;
    $('bg-image-name').textContent = background.imageData
      ? (background.imageName || '已选择图片')
      : '未选择图片';
    $('bg-image-clear').hidden = !background.imageData;
    applyUiBackground();
  }

  // ---------- 开始 ----------

  function currentPalette() {
    if (state.paletteMode === 'custom') {
      return window.AIPptGenerator.buildCustomPalette(state.customBg, state.customAccent);
    }
    const typed = $('topic') ? $('topic').value.trim() : '';
    return window.AIPptGenerator.buildAutoPalette(typed || state.topic, state.outline);
  }

  function syncPalette() {
    const custom = state.paletteMode === 'custom';
    document.querySelectorAll('#palette-chips .chip').forEach(function (chip) {
      chip.classList.toggle('active', chip.dataset.palette === state.paletteMode);
    });
    $('palette-auto').hidden = custom;
    $('palette-custom').hidden = !custom;

    const palette = currentPalette();
    $('palette-label').textContent = '识别：' + (palette.label || '通用');
    $('swatch-bg').style.background = '#' + palette.bg;
    $('swatch-accent').style.background = '#' + palette.accent;

    if (custom) {
      $('palette-bg').value = '#' + String(state.customBg).toLowerCase();
      $('palette-accent').value = '#' + String(state.customAccent).toLowerCase();
    }
  }

  function makeOutline() {
    const topic = $('topic').value.trim();
    if (!topic) {
      toast('先写一句主题');
      $('topic').focus();
      return;
    }
    state.topic = topic;
    state.audience = $('audience').value.trim();

    const config = {
      topic: state.topic,
      audience: state.audience,
      slides: state.pages
    };
    state.outline = window.AIPptGenerator.buildDeck(config);
    lastConfig = config;
    currentSlideIndex = 0;
    syncPalette();
    persist();
    renderOutline();
    showView('outline');
    toast('大纲已生成，共 ' + state.outline.length + ' 页');
  }

  // ---------- 导入已有 PPT ----------

  async function importPptx(file) {
    if (!file) return;
    if (!/\.pptx$/i.test(file.name)) {
      toast('请选择 .pptx 文件');
      return;
    }
    try {
      const slides = await window.AIPptImport.parsePptx(file, window.JSZip);
      if (!slides.length) {
        toast('没有读到文字，可能是纯图片或扫描版 PPT');
        return;
      }
      await Promise.all(slides.map(async function (slide) {
        const source = slide.layout === 'image'
          ? slide.imageData
          : (slide.images && slide.images[0]);
        if (!source) return;
        const size = await loadImageSize(source);
        if (size) {
          slide.imageW = size.w;
          slide.imageH = size.h;
        }
      }));
      state.outline = slides;
      state.editPolicy = { textOnly: true, noNewImages: true };
      currentSlideIndex = 0;
      state.topic = file.name.replace(/\.pptx$/i, '').slice(0, 60);
      state.projectName = state.topic.slice(0, 24) || '导入的演示';
      importedFile = { name: file.name, blob: file };
      $('project-name').value = state.projectName;
      $('topic').value = state.topic;
      syncPalette();
      persist();
      renderOutline();
      showView('outline');
      toast('已导入 ' + slides.length + ' 页，可逐页修改');
    } catch (error) {
      console.error(error);
      toast('解析失败：' + (error && error.message ? error.message : '未知错误'));
    }
  }

  function downloadSource() {
    if (!importedFile) return;
    const url = URL.createObjectURL(importedFile.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = importedFile.name;
    link.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  // ---------- 每张思路 ----------

  function textLocked() {
    return !!importedFile && !!state.editPolicy.textOnly;
  }

  function imageLocked() {
    return !!importedFile && (!!state.editPolicy.noNewImages || !!state.editPolicy.textOnly);
  }

  function renderOutline() {
    const hasOutline = state.outline.length > 0;
    $('outline-empty').hidden = hasOutline;
    $('outline-workspace').hidden = !hasOutline;
    $('outline-meta').textContent = hasOutline
      ? '共 ' + state.outline.length + ' 页 · 配色：' + (currentPalette().label || '自动')
      : '还没有大纲，先回「开始」写主题。';
    $('download-source').hidden = !importedFile;

    const showPolicy = !!importedFile;
    $('edit-policy').hidden = !showPolicy;
    if (showPolicy) {
      $('policy-text-only').checked = !!state.editPolicy.textOnly;
      $('policy-no-images').checked = !!state.editPolicy.noNewImages;
    }

    if (!hasOutline) {
      $('thumb-rail').replaceChildren();
      $('stage-preview').replaceChildren();
      $('outline-panel').replaceChildren();
      return;
    }

    if (currentSlideIndex >= state.outline.length) currentSlideIndex = state.outline.length - 1;
    if (currentSlideIndex < 0) currentSlideIndex = 0;

    const palette = currentPalette();
    renderThumbs(palette);
    renderStage(palette);
    renderPanel(palette);
    fillImageTargets();
  }

  function renderThumbs(palette) {
    const rail = $('thumb-rail');
    rail.replaceChildren();
    state.outline.forEach(function (slide, index) {
      const item = el('div', 'thumb-item' + (index === currentSlideIndex ? ' active' : ''));
      item.appendChild(el('div', 'thumb-no', String(index + 1).padStart(2, '0')));
      const canvas = el('div', 'slide-preview');
      paintPreview(canvas, slide, palette);
      item.appendChild(canvas);
      item.addEventListener('click', function () {
        currentSlideIndex = index;
        renderOutline();
      });
      rail.appendChild(item);
    });
  }

  function renderStage(palette) {
    const slide = state.outline[currentSlideIndex];
    ensureImageSize(slide);
    paintPreview($('stage-preview'), slide, palette);
    $('stage-up').disabled = textLocked() || currentSlideIndex === 0;
    $('stage-down').disabled = textLocked() || currentSlideIndex === state.outline.length - 1;
    $('stage-delete').disabled = textLocked();
    $('stage-add').disabled = textLocked();
  }

  function autoSizeTextarea(area) {
    if (!area) return;
    area.style.height = 'auto';
    const max = Math.round(window.innerHeight * 0.68);
    area.style.height = Math.min(max, Math.max(200, area.scrollHeight + 2)) + 'px';
  }

  function autoSizePanelTextareas() {
    document.querySelectorAll('#outline-panel textarea').forEach(autoSizeTextarea);
  }

  // ---------- 思路栏宽度：按当前页文字量自动决定 ----------

  let measureCtx = null;

  function textWidthPx(text) {
    if (!measureCtx) {
      measureCtx = document.createElement('canvas').getContext('2d');
    }
    measureCtx.font = '13px ' + (getComputedStyle(document.body).fontFamily || 'sans-serif');
    return measureCtx.measureText(String(text || '')).width;
  }

  function panelLines(slide) {
    const lines = [slide.title || ''];
    ['bullets', 'left', 'right'].forEach(function (key) {
      (slide[key] || []).forEach(function (line) { lines.push(line); });
    });
    (slide.rows || []).forEach(function (row) { lines.push(row.join(' | ')); });
    (slide.stats || []).forEach(function (item) { lines.push(item.join(' | ')); });
    if (slide.quote) lines.push(slide.quote);
    if (slide.subtitle) lines.push(slide.subtitle);
    return lines.filter(Boolean);
  }

  function fitPanelWidth() {
    const workspace = $('outline-workspace');
    const slide = state.outline[currentSlideIndex];
    if (!workspace || !slide) return;
    const lines = panelLines(slide);
    let longest = 0;
    let total = 0;
    lines.forEach(function (line) {
      longest = Math.max(longest, textWidthPx(line));
      total += String(line).length;
    });
    // 单行越长越宽；整页文字越多再补一点，避免频繁折行
    let content = Math.max(250, Math.min(520, longest + 34));
    if (total > 320) content = Math.min(540, content + 50);
    if (total > 700) content = Math.min(560, content + 50);
    const limit = Math.max(300, window.innerWidth - 640);
    workspace.style.setProperty('--panel-w', Math.round(Math.min(content + 34, limit)) + 'px');
  }

  function renderPanel(palette) {
    const panel = $('outline-panel');
    const slide = state.outline[currentSlideIndex];
    panel.replaceChildren();

    const head = el('div', 'slide-card-head');
    head.appendChild(el('span', 'page-no', String(currentSlideIndex + 1).padStart(2, '0')));
    head.appendChild(el('span', 'layout-tag', layoutNames[slide.layout] || slide.layout));
    if (slide.decor) head.appendChild(el('span', 'layout-tag', '美化：' + slide.decor.label));
    if (slide.canvas && slide.canvas.length) head.appendChild(el('span', 'layout-tag', '画布'));
    panel.appendChild(head);

    panel.appendChild(textField('标题', slide.title || '', function (value) {
      slide.title = value;
      syncCanvasText(slide);
      persist();
    }));

    if (slide.layout === 'bullets') {
      panel.appendChild(areaField('要点（每行一条）', (slide.bullets || []).join('\n'), function (value) {
        slide.bullets = value.split('\n').map(function (line) { return line.trim(); }).filter(Boolean);
        syncCanvasText(slide);
        persist();
      }));
    } else if (slide.layout === 'two_column') {
      panel.appendChild(textField('左栏标题', slide.leftTitle || '', function (value) { slide.leftTitle = value; persist(); }));
      panel.appendChild(areaField('左栏要点', (slide.left || []).join('\n'), function (value) {
        slide.left = value.split('\n').map(function (line) { return line.trim(); }).filter(Boolean);
        persist();
      }));
      panel.appendChild(textField('右栏标题', slide.rightTitle || '', function (value) { slide.rightTitle = value; persist(); }));
      panel.appendChild(areaField('右栏要点', (slide.right || []).join('\n'), function (value) {
        slide.right = value.split('\n').map(function (line) { return line.trim(); }).filter(Boolean);
        persist();
      }));
    } else if (slide.layout === 'table') {
      panel.appendChild(textField('表头（用 | 分隔）', (slide.headers || []).join(' | '), function (value) {
        slide.headers = value.split('|').map(function (part) { return part.trim(); }).filter(Boolean);
        persist();
      }));
      panel.appendChild(areaField('表格行（每行用 | 分隔）', (slide.rows || []).map(function (row) {
        return row.join(' | ');
      }).join('\n'), function (value) {
        slide.rows = value.split('\n').map(function (line) {
          return line.split('|').map(function (part) { return part.trim(); });
        }).filter(function (row) { return row.length && row[0]; });
        persist();
      }));
    } else if (slide.layout === 'kpi') {
      panel.appendChild(areaField('数字（每行：数值 | 说明）', (slide.stats || []).map(function (item) {
        return item.join(' | ');
      }).join('\n'), function (value) {
        slide.stats = value.split('\n').map(function (line) {
          const parts = line.split('|');
          return parts.length >= 2 ? [parts[0].trim(), parts[1].trim()] : null;
        }).filter(Boolean);
        persist();
      }));
      panel.appendChild(textField('补充说明', slide.subtitle || '', function (value) { slide.subtitle = value; persist(); }));
    } else if (slide.layout === 'quote') {
      panel.appendChild(areaField('引用内容', slide.quote || '', function (value) { slide.quote = value; persist(); }));
      panel.appendChild(textField('出处', slide.quoteBy || '', function (value) { slide.quoteBy = value; persist(); }));
    } else if (slide.layout === 'image') {
      if (slide.imageData) {
        const image = el('img', 'thumb');
        image.src = slide.imageData;
        image.alt = '页面配图';
        panel.appendChild(image);
      } else {
        panel.appendChild(el('div', 'note', '这一页还没有配图，去「AI配图」上传或替换。'));
      }
    } else {
      panel.appendChild(textField('副标题', slide.subtitle || '', function (value) { slide.subtitle = value; persist(); }));
    }

    if (slide.images && slide.images.length) {
      const gallery = el('div', 'pv-gallery');
      slide.images.slice(0, 2).forEach(function (source) {
        const image = el('img', 'thumb');
        image.src = source;
        image.alt = '原 PPT 配图';
        gallery.appendChild(image);
      });
      panel.appendChild(gallery);
      panel.appendChild(el('div', 'meta', '来自原 PPT 的配图，会随本页一起重新生成'));
    }

    autoSizePanelTextareas();
    fitPanelWidth();
  }

  function shiftSlide(delta) {
    if (textLocked()) return;
    const target = currentSlideIndex + delta;
    if (target < 0 || target >= state.outline.length) return;
    const swap = state.outline[target];
    state.outline[target] = state.outline[currentSlideIndex];
    state.outline[currentSlideIndex] = swap;
    currentSlideIndex = target;
    persist();
    renderOutline();
  }

  function syncCanvasText(slide) {
    if (!slide.canvas || !slide.canvas.length) return;
    slide.canvas.forEach(function (element) {
      if (element.role === 'title') element.text = slide.title || '';
      if (element.role === 'body') element.text = (slide.bullets || []).join('\n');
    });
  }

  // 旧草稿没有记录图片尺寸，用到了再补一次，避免小图被拉大
  function ensureImageSize(slide) {
    if (!slide || (slide.imageW && slide.imageH)) return;
    const source = slide.layout === 'image'
      ? slide.imageData
      : (slide.images && slide.images[0]);
    if (!source) return;
    if (sizeProbed.has(source)) return;
    sizeProbed.add(source);
    loadImageSize(source).then(function (size) {
      if (!size) return;
      slide.imageW = size.w;
      slide.imageH = size.h;
      persist();
      renderOutline();
    });
  }

  // 预览里的田径装饰：跑道线 + 跑动人影，与导出的矢量装饰保持同一意象
  function trackDecorSvg(color) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'pv-decor');
    svg.setAttribute('viewBox', '0 0 200 120');
    svg.setAttribute('aria-hidden', 'true');
    const paint = '#' + color;
    const add = function (tag, attrs) {
      const node = document.createElementNS(ns, tag);
      Object.keys(attrs).forEach(function (key) { node.setAttribute(key, attrs[key]); });
      svg.appendChild(node);
    };
    for (let index = 0; index < 6; index += 1) {
      add('rect', {
        x: 92, y: 64 + index * 10, width: 112, height: 1.4,
        fill: paint, opacity: .18, transform: 'rotate(-7 148 ' + (64 + index * 10) + ')'
      });
    }
    add('circle', { cx: 128, cy: 30, r: 6, fill: paint, opacity: .3 });
    add('rect', { x: 121, y: 39, width: 7.5, height: 23, rx: 3.5, fill: paint, opacity: .3, transform: 'rotate(18 124.7 50.5)' });
    add('rect', { x: 123, y: 43, width: 21, height: 6, rx: 3, fill: paint, opacity: .3, transform: 'rotate(-24 133.5 46)' });
    add('rect', { x: 104, y: 47, width: 19, height: 6, rx: 3, fill: paint, opacity: .3, transform: 'rotate(30 113.5 50)' });
    add('rect', { x: 125, y: 61, width: 23, height: 6, rx: 3, fill: paint, opacity: .3, transform: 'rotate(52 136.5 64)' });
    add('rect', { x: 108, y: 65, width: 21, height: 6, rx: 3, fill: paint, opacity: .3, transform: 'rotate(-30 118.5 68)' });
    return svg;
  }

  function paintPreview(container, slide, palette) {    container.replaceChildren();
    container.style.background = '#' + palette.bg;
    container.style.color = '#' + palette.fg;
    container.style.backgroundImage = '';
    container.style.backgroundSize = '';
    container.style.backgroundPosition = '';

    const accent = slide.decor && slide.decor.accent ? slide.decor.accent : palette.accent;

    if (slide.decor && slide.decor.motif === 'track') {
      container.appendChild(trackDecorSvg(accent));
    }

    let bleed = true;
    if (slide.layout === 'image' && slide.imageData) {
      const small = slide.imageW && slide.imageH &&
        (slide.imageW < 1280 || slide.imageH < 720);
      if (small) {
        // 小图按原始像素尺寸居中，不拉大
        const photo = document.createElement('img');
        photo.className = 'pv-bleed';
        photo.src = slide.imageData;
        photo.alt = '';
        photo.style.width = Math.min(100, slide.imageW / 12.8) + '%';
        photo.style.height = Math.min(100, slide.imageH / 7.2) + '%';
        container.appendChild(photo);
        bleed = false;
      } else {
        container.style.backgroundImage =
          'linear-gradient(rgba(0,0,0,.35), rgba(0,0,0,.7)), url("' + slide.imageData + '")';
        container.style.backgroundSize = 'cover';
        container.style.backgroundPosition = 'center';
      }
    }

    const title = el('div', 'pv-title', slide.title || '');
    title.style.color = slide.layout === 'image' && bleed ? '#FFFFFF' : '#' + palette.fg;
    title.style.fontSize = (slide.layout === 'title' || slide.layout === 'closing') ? '2.3em' : '1.7em';
    container.appendChild(title);

    if (['title', 'section', 'closing'].indexOf(slide.layout) !== -1 && slide.subtitle) {
      const sub = el('div', 'pv-sub', slide.subtitle);
      sub.style.color = '#' + palette.muted;
      container.appendChild(sub);
    }

    const body = el('div', 'pv-body');
    let items = [];
    if (slide.layout === 'two_column') {
      items = (slide.left || []).concat(slide.right || []);
    } else if (slide.layout === 'table') {
      items = (slide.rows || []).slice(0, 3).map(function (row) { return row.join(' · '); });
    } else if (slide.layout === 'kpi') {
      items = (slide.stats || []).slice(0, 3).map(function (item) { return item[0] + '  ' + item[1]; });
    } else if (slide.layout === 'quote') {
      items = [slide.quote || ''];
    } else {
      items = slide.bullets || [];
    }

    items.slice(0, 5).forEach(function (item) {
      const text = String(item || '');
      const line = el('div', 'pv-line', text.length > 46 ? text.slice(0, 46) + '…' : text);
      line.style.color = slide.layout === 'image' && bleed ? '#E9EDF7' : '#' + palette.fg;
      body.appendChild(line);
    });
    container.appendChild(body);

    if (slide.images && slide.images[0] && slide.layout !== 'image') {
      const image = document.createElement('img');
      image.className = 'pv-image';
      image.src = slide.images[0];
      image.alt = '';
      const photoW = Number(slide.imageW) || 0;
      const photoH = Number(slide.imageH) || 0;
      if (photoW && photoH && (photoW / 12.8 < 42 || photoH / 7.2 < 62)) {
        image.style.width = Math.min(42, photoW / 12.8) + '%';
        image.style.height = Math.min(62, photoH / 7.2) + '%';
        image.style.objectFit = 'contain';
      }
      container.appendChild(image);
    }
  }

  function buildSlideCard(slide, index, palette) {
    const card = el('article', 'slide-card');
    const preview = el('div', 'slide-preview');
    paintPreview(preview, slide, palette);
    card.appendChild(preview);

    const content = el('div', 'slide-card-body');
    const head = el('div', 'slide-card-head');
    head.appendChild(el('span', 'page-no', String(index + 1).padStart(2, '0')));
    head.appendChild(el('span', 'layout-tag', layoutNames[slide.layout] || slide.layout));
    if (slide.decor) {
      head.appendChild(el('span', 'layout-tag', '美化：' + slide.decor.label));
    }
    if (slide.canvas && slide.canvas.length) {
      head.appendChild(el('span', 'layout-tag', '画布'));
    }
    head.appendChild(el('span', 'grow'));

    const up = el('button', 'icon-btn', '上');
    up.title = '上移';
    up.addEventListener('click', function () { moveSlide(index, -1); });
    const down = el('button', 'icon-btn', '下');
    down.title = '下移';
    down.addEventListener('click', function () { moveSlide(index, 1); });
    const remove = el('button', 'icon-btn', '删');
    remove.title = '删除本页';
    remove.addEventListener('click', function () {
      state.outline.splice(index, 1);
      persist();
      renderOutline();
    });
    head.append(up, down, remove);
    const canvasBtn = el('button', 'icon-btn', '画');
    canvasBtn.title = '画布编辑';
    canvasBtn.addEventListener('click', function () { openCanvas(index); });
    head.insertBefore(canvasBtn, up);
    if (textLocked()) {
      [up, down, remove].forEach(function (button) {
        button.disabled = true;
        button.title = '已开启「只改文字」';
      });
    }
    content.appendChild(head);

    content.appendChild(textField('标题', slide.title || '', function (value) {
      slide.title = value;
      syncCanvasText(slide);
      persist();
    }));

    if (slide.layout === 'bullets') {
      content.appendChild(areaField('要点（每行一条）', (slide.bullets || []).join('\n'), function (value) {
        slide.bullets = value.split('\n').map(function (line) { return line.trim(); }).filter(Boolean);
        syncCanvasText(slide);
        persist();
      }));
    } else if (slide.layout === 'two_column') {
      content.appendChild(textField('左栏标题', slide.leftTitle || '', function (value) { slide.leftTitle = value; persist(); }));
      content.appendChild(areaField('左栏要点', (slide.left || []).join('\n'), function (value) {
        slide.left = value.split('\n').map(function (line) { return line.trim(); }).filter(Boolean);
        persist();
      }));
      content.appendChild(textField('右栏标题', slide.rightTitle || '', function (value) { slide.rightTitle = value; persist(); }));
      content.appendChild(areaField('右栏要点', (slide.right || []).join('\n'), function (value) {
        slide.right = value.split('\n').map(function (line) { return line.trim(); }).filter(Boolean);
        persist();
      }));
    } else if (slide.layout === 'table') {
      content.appendChild(textField('表头（用 | 分隔）', (slide.headers || []).join(' | '), function (value) {
        slide.headers = value.split('|').map(function (part) { return part.trim(); }).filter(Boolean);
        persist();
      }));
      content.appendChild(areaField('表格行（每行用 | 分隔）', (slide.rows || []).map(function (row) {
        return row.join(' | ');
      }).join('\n'), function (value) {
        slide.rows = value.split('\n').map(function (line) {
          return line.split('|').map(function (part) { return part.trim(); });
        }).filter(function (row) { return row.length && row[0]; });
        persist();
      }));
    } else if (slide.layout === 'kpi') {
      content.appendChild(areaField('数字（每行：数值 | 说明）', (slide.stats || []).map(function (item) {
        return item.join(' | ');
      }).join('\n'), function (value) {
        slide.stats = value.split('\n').map(function (line) {
          const parts = line.split('|');
          return parts.length >= 2 ? [parts[0].trim(), parts[1].trim()] : null;
        }).filter(Boolean);
        persist();
      }));
      content.appendChild(textField('补充说明', slide.subtitle || '', function (value) { slide.subtitle = value; persist(); }));
    } else if (slide.layout === 'quote') {
      content.appendChild(areaField('引用内容', slide.quote || '', function (value) { slide.quote = value; persist(); }));
      content.appendChild(textField('出处', slide.quoteBy || '', function (value) { slide.quoteBy = value; persist(); }));
    } else if (slide.layout === 'image') {
      if (slide.imageData) {
        const img = el('img', 'thumb');
        img.src = slide.imageData;
        img.alt = '页面配图';
        content.appendChild(img);
      } else {
        content.appendChild(el('div', 'note', '这一页的图片只在本次会话有效，刷新后需要重新插入。'));
      }
      const replace = el('button', 'btn', '换一张图');
      replace.addEventListener('click', function () {
        state.imageTarget = index;
        showView('image');
      });
      content.appendChild(replace);
    } else {
      content.appendChild(textField('副标题', slide.subtitle || '', function (value) { slide.subtitle = value; persist(); }));
    }

    card.appendChild(content);
    card.addEventListener('input', function () { paintPreview(preview, slide, palette); });

    if (slide.images && slide.images.length) {
      const gallery = el('div', 'pv-gallery');
      slide.images.slice(0, 2).forEach(function (source) {
        const image = el('img', 'thumb');
        image.src = source;
        image.alt = '原 PPT 配图';
        gallery.appendChild(image);
      });
      content.appendChild(gallery);
      content.appendChild(el('div', 'meta', '来自原 PPT 的配图，会随本页一起重新生成'));
    }

    return card;
  }

  function textField(label, value, onChange) {
    const wrap = el('div', 'field');
    wrap.appendChild(el('label', '', label));
    const input = document.createElement('input');
    input.value = value || '';
    input.addEventListener('input', function () { onChange(input.value); });
    wrap.appendChild(input);
    return wrap;
  }

  function areaField(label, value, onChange) {
    const wrap = el('div', 'field');
    wrap.appendChild(el('label', '', label));
    const area = document.createElement('textarea');
    area.value = value || '';
    area.addEventListener('input', function () { onChange(area.value); });
    wrap.appendChild(area);
    return wrap;
  }

  function moveSlide(index, delta) {
    const target = index + delta;
    if (target < 0 || target >= state.outline.length) return;
    const current = state.outline[index];
    state.outline[index] = state.outline[target];
    state.outline[target] = current;
    persist();
    renderOutline();
  }

  function addSlide() {
    if (textLocked()) {
      toast('已开启「只改文字」，先到修改边界里关闭');
      return null;
    }
    const created = {
      layout: 'bullets',
      title: '新页面',
      bullets: ['要点一', '要点二', '要点三'],
      notes: ''
    };
    const last = state.outline[state.outline.length - 1];
    let insertAt;
    if (last && last.layout === 'closing') {
      insertAt = state.outline.length - 1;
      state.outline.splice(insertAt, 0, created);
    } else {
      insertAt = state.outline.length;
      state.outline.push(created);
    }
    persist();
    toast('已添加一页');
    return insertAt;
  }

  // ---------- AI配图 ----------

  function renderImagePanel() {
    const wrap = $('preview-wrap');
    wrap.hidden = !pendingImage;
    if (pendingImage) $('image-preview').src = pendingImage;
    fillImageTargets();

    const index = Number($('beautify-target').value || 0);
    const slide = state.outline[index];
    if (slide && slide.decor) {
      updateBeautifyNote('本页当前：' + slide.decor.label);
    }
  }

  function updateBeautifyNote(text) {
    $('beautify-note').textContent = text;
  }

  function fillImageTargets() {
    const select = $('image-target');
    const beauty = $('beautify-target');
    select.replaceChildren();
    beauty.replaceChildren();

    if (!state.outline.length) {
      [select, beauty].forEach(function (node) {
        const option = document.createElement('option');
        option.textContent = '先生成大纲，再选择页面';
        option.value = '';
        node.appendChild(option);
        node.disabled = true;
      });
      return;
    }

    state.outline.forEach(function (slide, index) {
      const label = '第 ' + (index + 1) + ' 页 · ' + (slide.title || layoutNames[slide.layout] || '未命名');
      [select, beauty].forEach(function (node) {
        const option = document.createElement('option');
        option.value = String(index);
        option.textContent = label;
        node.appendChild(option);
      });
    });

    select.disabled = false;
    beauty.disabled = false;

    if (typeof state.imageTarget === 'number' && state.imageTarget < state.outline.length) {
      select.value = String(state.imageTarget);
    }
  }

  function slideText(slide) {
    const parts = [slide.title, slide.subtitle, slide.quote, slide.leftTitle, slide.rightTitle];
    ['bullets', 'left', 'right', 'headers', 'table_headers'].forEach(function (key) {
      (slide[key] || []).forEach(function (item) { parts.push(String(item)); });
    });
    (slide.rows || []).forEach(function (row) {
      (row || []).forEach(function (cell) { parts.push(String(cell)); });
    });
    (slide.stats || []).forEach(function (item) {
      (item || []).forEach(function (cell) { parts.push(String(cell)); });
    });
    return parts.filter(Boolean).join(' ');
  }

  function beautifyPage() {
    if (imageLocked()) { toast('修改边界已锁定配图与美化'); return; }
    if (!state.outline.length) { toast('先生成大纲'); return; }
    const index = Number($('beautify-target').value);
    const slide = state.outline[index];
    if (!slide) return;

    const decor = window.AIPptGenerator.analyzeDecor(slideText(slide), state.topic);
    slide.decor = decor;
    persist();
    renderOutline();
    updateBeautifyNote('已应用：' + decor.label + ' · 主题装饰');
    toast('第 ' + (index + 1) + ' 页已美化：' + decor.label);
  }

  function beautifyAll() {
    if (imageLocked()) { toast('修改边界已锁定配图与美化'); return; }
    if (!state.outline.length) { toast('先生成大纲'); return; }
    let count = 0;
    state.outline.forEach(function (slide) {
      if (['title', 'closing', 'image', 'section'].indexOf(slide.layout) !== -1) return;
      if (slide.title === '目录') return;
      slide.decor = window.AIPptGenerator.analyzeDecor(slideText(slide), state.topic);
      count += 1;
    });
    persist();
    renderOutline();
    updateBeautifyNote('已美化 ' + count + ' 页内容页，可逐页再调整');
    toast('已美化 ' + count + ' 页');
  }

  function clearBeautify() {
    const index = Number($('beautify-target').value);
    const slide = state.outline[index];
    if (!slide) { toast('先选择页面'); return; }
    delete slide.decor;
    persist();
    renderOutline();
    updateBeautifyNote('已清除本页美化');
    toast('已清除第 ' + (index + 1) + ' 页的美化');
  }

  // 记录图片原始像素尺寸，用于避免把小图拉大成马赛克
  const imageSizeCache = new Map();
  const sizeProbed = new Set();

  function loadImageSize(source) {
    if (!source) return Promise.resolve(null);
    if (imageSizeCache.has(source)) return Promise.resolve(imageSizeCache.get(source));
    return new Promise(function (resolve) {
      const probe = new Image();
      probe.onload = function () {
        const size = { w: probe.naturalWidth, h: probe.naturalHeight };
        imageSizeCache.set(source, size);
        resolve(size);
      };
      probe.onerror = function () { resolve(null); };
      probe.src = source;
    });
  }

  function readImageFile(file) {
    if (!file) return;
    if (!/^image\//.test(file.type)) {
      toast('请选择图片文件');
      return;
    }
    const reader = new FileReader();
    reader.onload = function () {
      const source = String(reader.result);
      pendingImage = source;
      pendingImageW = 0;
      pendingImageH = 0;
      renderImagePanel();
      loadImageSize(source).then(function (size) {
        if (!size || pendingImage !== source) return;
        pendingImageW = size.w;
        pendingImageH = size.h;
      });
      toast('图片已就绪');
    };
    reader.readAsDataURL(file);
  }

  function applyImage() {
    if (imageLocked()) { toast('修改边界已锁定配图与美化'); return; }
    if (!pendingImage) { toast('先选择一张图片'); return; }
    if (!state.outline.length) { toast('先生成大纲'); return; }
    const index = Number($('image-target').value);
    if (Number.isNaN(index) || !state.outline[index]) { toast('选择要插入的页面'); return; }

    const slide = state.outline[index];
    slide.layout = 'image';
    slide.imageData = pendingImage;
    if (pendingImageW && pendingImageH) {
      slide.imageW = pendingImageW;
      slide.imageH = pendingImageH;
    }
    if (!slide.title) slide.title = '配图页';
    persist();
    renderOutline();
    showView('outline');
    toast('已插入到第 ' + (index + 1) + ' 页');
  }

  // ---------- 画布编辑 ----------

  function defaultCanvas(slide) {
    const elements = [];
    elements.push({
      id: 'title', type: 'text', role: 'title', text: slide.title || '',
      x: 7, y: 13, w: 86, h: 14, size: 34, bold: true, color: 'fg'
    });
    const body = (slide.bullets || []).join('\n');
    const source = slide.imageData || (slide.images && slide.images[0]);
    if (body) {
      elements.push({
        id: 'body', type: 'text', role: 'body', text: body,
        x: 7, y: 34, w: source ? 54 : 86, h: 50, size: 20, bold: false, color: 'fg'
      });
    }
    if (source) {
      elements.push({ id: 'image', type: 'image', src: source, x: 64, y: 30, w: 30, h: 48 });
    }
    return elements;
  }

  function resolveColor(role, palette) {
    if (role === 'accent') return palette.accent;
    if (role === 'muted') return palette.muted;
    return palette.fg;
  }

  function applyGeometry(node, element) {
    node.style.left = element.x + '%';
    node.style.top = element.y + '%';
    node.style.width = element.w + '%';
    node.style.height = element.h + '%';
  }

  function selectCanvasElement(node) {
    document.querySelectorAll('.canvas-el.selected').forEach(function (item) {
      item.classList.remove('selected');
    });
    node.classList.add('selected');
    canvasSelected = Number(node.dataset.index);
  }

  function bindDrag(node, handle, element) {
    handle.addEventListener('pointerdown', function (event) {
      event.preventDefault();
      event.stopPropagation();
      selectCanvasElement(node);
      const stage = $('canvas-stage').getBoundingClientRect();
      const startX = event.clientX;
      const startY = event.clientY;
      const startLeft = element.x;
      const startTop = element.y;

      const move = function (moveEvent) {
        const dx = (moveEvent.clientX - startX) / stage.width * 100;
        const dy = (moveEvent.clientY - startY) / stage.height * 100;
        element.x = Math.max(0, Math.min(100 - element.w, startLeft + dx));
        element.y = Math.max(0, Math.min(100 - element.h, startTop + dy));
        applyGeometry(node, element);
      };
      const stop = function () {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', stop);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', stop);
    });
  }

  function bindResize(node, handle, element) {
    handle.addEventListener('pointerdown', function (event) {
      event.preventDefault();
      event.stopPropagation();
      selectCanvasElement(node);
      const stage = $('canvas-stage').getBoundingClientRect();
      const startX = event.clientX;
      const startY = event.clientY;
      const startW = element.w;
      const startH = element.h;

      const move = function (moveEvent) {
        const dx = (moveEvent.clientX - startX) / stage.width * 100;
        const dy = (moveEvent.clientY - startY) / stage.height * 100;
        element.w = Math.max(8, Math.min(100 - element.x, startW + dx));
        element.h = Math.max(6, Math.min(100 - element.y, startH + dy));
        applyGeometry(node, element);
      };
      const stop = function () {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', stop);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', stop);
    });
  }

  function renderCanvas() {
    const stage = $('canvas-stage');
    const palette = currentPalette();
    stage.replaceChildren();
    stage.style.background = '#' + palette.bg;
    canvasSelected = null;

    canvasElements.forEach(function (element, index) {
      const node = el('div', 'canvas-el');
      node.dataset.index = String(index);
      applyGeometry(node, element);
      node.addEventListener('pointerdown', function () { selectCanvasElement(node); });

      if (element.type === 'image') {
        const image = document.createElement('img');
        image.src = element.src;
        image.alt = '';
        node.appendChild(image);
      } else {
        const text = el('div', 'el-text');
        text.contentEditable = 'true';
        text.textContent = element.text || '';
        text.style.fontSize = (element.size || 20) * 0.94 + 'px';
        text.style.fontWeight = element.bold ? '700' : '400';
        text.style.color = '#' + resolveColor(element.color, palette);
        text.style.lineHeight = '1.35';
        text.addEventListener('input', function () { element.text = text.innerText; });
        node.appendChild(text);
      }

      const drag = el('span', 'drag');
      const resize = el('span', 'resize');
      node.append(drag, resize);
      bindDrag(node, drag, element);
      bindResize(node, resize, element);
      stage.appendChild(node);
    });
  }

  function openCanvas(index) {
    const slide = state.outline[index];
    if (!slide) return;
    canvasIndex = index;
    canvasElements = slide.canvas && slide.canvas.length
      ? JSON.parse(JSON.stringify(slide.canvas))
      : defaultCanvas(slide);
    $('canvas-title').textContent = '画布编辑 · 第 ' + (index + 1) + ' 页';
    $('canvas-modal').hidden = false;
    renderCanvas();
  }

  function closeCanvas() {
    $('canvas-modal').hidden = true;
    canvasIndex = null;
    canvasElements = [];
  }

  function saveCanvas() {
    if (canvasIndex == null) return;
    const pageLabel = canvasIndex + 1;
    const slide = state.outline[canvasIndex];
    slide.canvas = canvasElements.map(function (element) { return Object.assign({}, element); });

    const titleElement = canvasElements.filter(function (element) { return element.role === 'title'; })[0];
    const bodyElement = canvasElements.filter(function (element) { return element.role === 'body'; })[0];
    if (titleElement) slide.title = String(titleElement.text || '').split('\n')[0].slice(0, 80);
    if (bodyElement) {
      slide.bullets = String(bodyElement.text || '').split('\n')
        .map(function (line) { return line.trim(); }).filter(Boolean);
    }

    persist();
    renderOutline();
    closeCanvas();
    toast('第 ' + pageLabel + ' 页画布已保存');
  }

  // ---------- 生成 ----------

  async function generate() {
    if (!state.outline.length) {
      toast('还没有大纲，先生成大纲');
      showView('welcome');
      return;
    }
    if (generating) return;

    const config = {
      topic: state.topic || $('topic').value.trim() || state.projectName,
      audience: state.audience,
      palette: currentPalette(),
      style: state.style,
      pages: state.pages,
      showPageNumbers: state.showPageNumbers,
      outline: state.outline
    };

    generating = true;
    renderDone();
    showView('done');
    await new Promise(function (resolve) {
      requestAnimationFrame(function () { requestAnimationFrame(resolve); });
    });

    try {
      const result = await window.AIPptGenerator.generate(window.PptxGenJS, config);
      const filename = filenameFor(state.projectName);
      const url = URL.createObjectURL(result.blob);
      lastConfig = config;
      lastResult = {
        title: config.topic,
        pages: result.count,
        url: url,
        filename: filename,
        at: Date.now(),
        blob: result.blob,
        paletteLabel: currentPalette().label || '自动配色'
      };
      history.unshift(lastResult);
      libraryPut({
        id: 'deck-' + lastResult.at,
        title: lastResult.title,
        pages: lastResult.pages,
        filename: lastResult.filename,
        paletteLabel: lastResult.paletteLabel,
        createdAt: lastResult.at,
        blob: result.blob
      });
      saveNow(false);
      toast('生成完成，可以下载');
    } catch (error) {
      console.error(error);
      toast('生成失败：' + (error && error.message ? error.message : '未知错误'));
    } finally {
      generating = false;
      renderDone();
    }
  }

  function regenerate() {
    if (!lastConfig) {
      toast('还没有生成记录，先生成一版');
      showView('welcome');
      return;
    }
    generate();
  }

  // ---------- AI生成 ----------

  function renderDone() {
    const last = $('last-result');
    const list = $('history');
    last.replaceChildren();
    list.replaceChildren();

    if (generating) {
      const card = el('div', 'result-card');
      card.appendChild(el('h3', 'result-title', '正在生成…'));
      card.appendChild(el('p', 'loading-note', '正在按大纲排版并写入 PPTX，请稍候。'));
      card.appendChild(el('div', 'loading-bar'));
      last.appendChild(card);
      return;
    }

    if (!lastResult) {
      last.appendChild(el('div', 'empty', '还没有生成结果。完成大纲后点「开始生成」。'));
      return;
    }

    const card = el('div', 'result-card');
    card.appendChild(el('h3', 'result-title', lastResult.title));
    const meta = el('div', 'result-meta');
    meta.appendChild(el('span', 'pill', lastResult.pages + ' 页'));
    meta.appendChild(el('span', 'pill', lastResult.paletteLabel || '自动配色'));
    meta.appendChild(el('span', 'pill', formatTime(lastResult.at)));
    card.appendChild(meta);

    const link = document.createElement('a');
    link.className = 'download';
    link.href = lastResult.url;
    link.download = lastResult.filename;
    link.textContent = '下载 PPTX';
    card.appendChild(link);
    last.appendChild(card);

    const head = el('div', 'section-head');
    head.appendChild(el('div', 'meta', '本次会话记录'));
    list.appendChild(head);

    const box = el('div', 'list');
    history.forEach(function (item) {
      const row = el('div', 'list-item');
      const grow = el('div', 'grow');
      grow.appendChild(el('div', '', item.title));
      grow.appendChild(el('div', 'sub', item.pages + ' 页 · ' + formatTime(item.at)));
      row.appendChild(grow);
      const link = document.createElement('a');
      link.href = item.url;
      link.download = item.filename;
      link.textContent = '下载';
      row.appendChild(link);
      box.appendChild(row);
    });
    list.appendChild(box);
  }

  function formatTime(timestamp) {
    const date = new Date(timestamp);
    return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  }

  function formatSavedAt(timestamp) {
    const date = new Date(timestamp);
    const now = new Date();
    const time = date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    if (date.toDateString() === now.toDateString()) return time;
    return (date.getMonth() + 1) + '/' + date.getDate() + ' ' + time;
  }

  // ---------- 设置 ----------

  function fillSettings() {
    $('set-style').value = state.style;
    $('set-pages').value = state.pages;
    $('set-pagenum').checked = state.showPageNumbers;
    refreshStorageInfo();
  }

  function saveSettings() {
    state.style = $('set-style').value;
    const pages = Number($('set-pages').value) || 8;
    state.pages = Math.max(4, Math.min(pages, 20));
    state.showPageNumbers = $('set-pagenum').checked;
    syncPalette();
    persist();
    toast('设置已保存');
  }

  function resetSettings() {
    state.paletteMode = defaults.paletteMode;
    state.customBg = defaults.customBg;
    state.customAccent = defaults.customAccent;
    state.style = defaults.style;
    state.pages = defaults.pages;
    state.showPageNumbers = defaults.showPageNumbers;
    fillSettings();
    syncPalette();
    persist();
    toast('已恢复默认设置');
  }

  // ---------- 绑定 ----------

  function bind() {
    $('project-name').value = state.projectName;
    $('topic').value = state.topic;
    $('audience').value = state.audience;

    $('project-name').addEventListener('input', function (event) {
      state.projectName = event.target.value.trim() || '未命名演示';
      persist();
    });

    document.querySelectorAll('.nav button[data-view]').forEach(function (button) {
      button.addEventListener('click', function () { showView(button.dataset.view); });
    });

    $('nav-generate').addEventListener('click', generate);
    $('nav-regenerate').addEventListener('click', regenerate);
    $('generate-from-outline').addEventListener('click', generate);
    $('make-outline').addEventListener('click', makeOutline);

    $('stage-canvas').addEventListener('click', function () { openCanvas(currentSlideIndex); });
    $('stage-toggle-panel').addEventListener('click', function () {
      const workspace = $('outline-workspace');
      const collapsed = workspace.classList.toggle('panel-collapsed');
      $('stage-toggle-panel').textContent = collapsed ? '展开思路' : '收起思路';
    });
    $('stage-up').addEventListener('click', function () { shiftSlide(-1); });
    $('stage-down').addEventListener('click', function () { shiftSlide(1); });
    $('stage-delete').addEventListener('click', function () {
      if (textLocked()) { toast('已开启「只改文字」'); return; }
      state.outline.splice(currentSlideIndex, 1);
      if (currentSlideIndex >= state.outline.length) {
        currentSlideIndex = Math.max(0, state.outline.length - 1);
      }
      persist();
      renderOutline();
    });
    $('stage-add').addEventListener('click', function () {
      const index = addSlide();
      if (typeof index === 'number') currentSlideIndex = index;
      renderOutline();
    });

    $('outline-panel').addEventListener('input', function (event) {
      const slide = state.outline[currentSlideIndex];
      if (!slide) return;
      const palette = currentPalette();
      paintPreview($('stage-preview'), slide, palette);
      const active = document.querySelector('.thumb-item.active .slide-preview');
      if (active) paintPreview(active, slide, palette);
      if (event.target && event.target.tagName === 'TEXTAREA') autoSizeTextarea(event.target);
      fitPanelWidth();
    });

    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        fitPanelWidth();
        autoSizePanelTextareas();
      }, 120);
    });

    $('import-pptx').addEventListener('click', function () { $('import-file').click(); });
    $('import-file').addEventListener('change', function (event) {
      const file = event.target.files && event.target.files[0];
      event.target.value = '';
      importPptx(file);
    });
    $('download-source').addEventListener('click', downloadSource);

    $('policy-text-only').addEventListener('change', function (event) {
      state.editPolicy.textOnly = event.target.checked;
      persist();
      renderOutline();
      toast(event.target.checked ? '已锁定页数与页面顺序' : '已允许增删页面');
    });

    $('policy-no-images').addEventListener('change', function (event) {
      state.editPolicy.noNewImages = event.target.checked;
      persist();
      toast(event.target.checked ? '已锁定图片与装饰' : '已允许新增图片与装饰');
    });

    $('canvas-close').addEventListener('click', closeCanvas);
    $('canvas-save').addEventListener('click', saveCanvas);
    $('canvas-delete').addEventListener('click', function () {
      if (canvasSelected == null) { toast('先选中一个元素'); return; }
      canvasElements.splice(canvasSelected, 1);
      renderCanvas();
    });
    $('canvas-add-text').addEventListener('click', function () {
      canvasElements.push({
        id: 'text-' + Date.now(), type: 'text', role: 'body', text: '双击编辑文字',
        x: 20, y: 40, w: 40, h: 12, size: 20, bold: false, color: 'fg'
      });
      renderCanvas();
    });
    $('canvas-add-image').addEventListener('click', function () { $('canvas-image-file').click(); });
    $('canvas-image-file').addEventListener('change', function (event) {
      const file = event.target.files && event.target.files[0];
      event.target.value = '';
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        canvasElements.push({
          id: 'image-' + Date.now(), type: 'image', src: String(reader.result),
          x: 30, y: 30, w: 30, h: 40
        });
        renderCanvas();
      };
      reader.readAsDataURL(file);
    });
    $('canvas-modal').addEventListener('click', function (event) {
      if (event.target === $('canvas-modal')) closeCanvas();
    });

    $('check-cleanup').addEventListener('click', function () { checkCleanup(true); });
    $('cleanup-confirm').addEventListener('click', confirmCleanup);
    $('cleanup-later').addEventListener('click', dismissCleanup);
    $('cleanup-modal').addEventListener('click', function (event) {
      if (event.target === $('cleanup-modal')) dismissCleanup();
    });

    document.querySelectorAll('#palette-chips .chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        state.paletteMode = chip.dataset.palette;
        syncPalette();
        refreshOutlineSoon();
        persist();
      });
    });

    $('palette-bg').addEventListener('input', function (event) {
      state.customBg = event.target.value.replace('#', '').toUpperCase();
      syncPalette();
      refreshOutlineSoon();
      persist();
    });

    $('palette-accent').addEventListener('input', function (event) {
      state.customAccent = event.target.value.replace('#', '').toUpperCase();
      syncPalette();
      refreshOutlineSoon();
      persist();
    });

    $('topic').addEventListener('input', function () {
      if (state.paletteMode === 'auto') syncPalette();
    });

    document.querySelectorAll('.suggestions button').forEach(function (button) {
      button.addEventListener('click', function () {
        $('topic').value = button.dataset.topic;
        $('topic').focus();
      });
    });

    $('topic').addEventListener('keydown', function (event) {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') makeOutline();
    });

    const dropzone = $('dropzone');
    const fileInput = $('image-file');
    dropzone.addEventListener('click', function () { fileInput.click(); });
    dropzone.addEventListener('dragover', function (event) {
      event.preventDefault();
      dropzone.style.borderColor = 'var(--accent)';
    });
    dropzone.addEventListener('dragleave', function () {
      dropzone.style.borderColor = 'var(--line)';
    });
    dropzone.addEventListener('drop', function (event) {
      event.preventDefault();
      dropzone.style.borderColor = 'var(--line)';
      readImageFile(event.dataTransfer.files && event.dataTransfer.files[0]);
    });
    fileInput.addEventListener('change', function (event) {
      readImageFile(event.target.files && event.target.files[0]);
      fileInput.value = '';
    });
    $('apply-image').addEventListener('click', applyImage);
    $('beautify-page').addEventListener('click', beautifyPage);
    $('beautify-all').addEventListener('click', beautifyAll);
    $('clear-beautify').addEventListener('click', clearBeautify);

    $('save-settings').addEventListener('click', saveSettings);
    $('reset-settings').addEventListener('click', resetSettings);
    $('save-draft').addEventListener('click', function () { saveNow(true); });

    document.querySelectorAll('#bg-chips .chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        state.background.type = chip.dataset.bg;
        if (chip.dataset.bg === 'image' && !state.background.imageData) {
          toast('再选一张图片才会生效');
        }
        syncBackground();
        persist();
      });
    });

    $('bg-color-input').addEventListener('input', function (event) {
      state.background.color = event.target.value.replace('#', '').toUpperCase();
      syncBackground();
      persist();
    });

    $('bg-color-hex').addEventListener('input', function (event) {
      const value = event.target.value.replace('#', '').toUpperCase();
      if (/^[0-9A-F]{6}$/.test(value)) {
        state.background.color = value;
        $('bg-color-input').value = '#' + value.toLowerCase();
        persist();
      }
    });

    $('bg-image-pick').addEventListener('click', function () { $('bg-image-file').click(); });
    $('bg-image-file').addEventListener('change', function (event) {
      const file = event.target.files && event.target.files[0];
      event.target.value = '';
      if (!file) return;
      if (!/^image\//.test(file.type)) {
        toast('请选择图片文件');
        return;
      }
      const reader = new FileReader();
      reader.onload = function () {
        state.background.imageData = String(reader.result);
        state.background.imageName = file.name;
        state.background.type = 'image';
        syncBackground();
        persist();
        toast('背景图片已设置');
      };
      reader.readAsDataURL(file);
    });

    $('bg-image-clear').addEventListener('click', function () {
      state.background.imageData = null;
      state.background.imageName = '';
      syncBackground();
      persist();
      toast('背景图片已清除');
    });

    syncPalette();
    fillSettings();
    syncBackground();
    renderOutline();

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') {
        clearTimeout(saveTimer);
        saveNow(false);
      }
    });
  }

  async function init() {
    let draft = null;
    try {
      draft = await readDraft();
    } catch (error) {
      draft = null;
    }

    if (draft) {
      applyDraft(draft);
    } else {
      const legacy = readLegacyStore();
      if (legacy && Array.isArray(legacy.outline) && legacy.outline.length) {
        applyDraft(legacy);
      }
    }

    bind();

    if (restoredAt) {
      setDraftStatus('已恢复 ' + formatSavedAt(restoredAt));
      toast('已恢复 ' + formatSavedAt(restoredAt) + ' 保存的草稿');
    } else {
      setDraftStatus('未保存');
    }
    if (lastResult) renderDone();

    setTimeout(function () {
      if (!sessionStorage.getItem('cleanup-asked')) checkCleanup(false);
    }, 1200);
  }

  init();
})();
