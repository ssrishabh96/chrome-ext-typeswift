// TypeSwift — Side Panel Controller
// Manages snippets, categories, stats, settings, import/export

'use strict';

(() => {
  /* ── State ────────────────────────────────────────────────────── */

  let snippets = [];
  let categories = [];
  let settings = {};
  let stats = {};
  let activeTab = 'snippets';
  let activeCategory = 'all';
  let searchQuery = '';
  let editingSnippet = null;
  let editingCategory = null;

  /* ── DOM References ───────────────────────────────────────────── */

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  /* ── Initialize ───────────────────────────────────────────────── */

  async function init() {
    await loadAllData();
    bindEvents();
    renderAll();

    // Track panel open
    if (window.EngagementTracker) {
      window.EngagementTracker.track('panel_opened');
    }

    // Listen for messages from background
    chrome.runtime.onMessage.addListener((message) => {
      if (message.type === 'CREATE_SNIPPET_FROM_SELECTION') {
        openSnippetEditor(null, message.text);
      }
      if (message.type === 'OPEN_SNIPPET_SEARCH') {
        $('#search-input').focus();
      }
    });
  }

  async function loadAllData() {
    try {
      const [snippetRes, catRes, settingsRes, statsRes] = await Promise.all([
        sendMessage({ type: 'GET_ALL_SNIPPETS' }),
        sendMessage({ type: 'GET_CATEGORIES' }),
        sendMessage({ type: 'GET_SETTINGS' }),
        sendMessage({ type: 'GET_STATS' })
      ]);

      snippets = snippetRes?.snippets || [];
      categories = catRes?.categories || [];
      settings = settingsRes?.settings || {};
      stats = statsRes?.stats || {};
    } catch (err) {
      console.error('TypeSwift: Failed to load data:', err);
    }
  }

  function sendMessage(msg) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(msg, resolve);
    });
  }

  /* ── Event Binding ────────────────────────────────────────────── */

  function bindEvents() {
    // Tabs
    $$('.ts-tab').forEach(tab => {
      tab.addEventListener('click', () => switchTab(tab.dataset.tab));
    });

    // Header buttons
    $('#btn-add').addEventListener('click', () => openSnippetEditor());
    $('#btn-import').addEventListener('click', handleImport);
    $('#btn-export').addEventListener('click', handleExport);
    $('#btn-settings').addEventListener('click', openSettings);

    // Empty state add button
    $('#btn-empty-add').addEventListener('click', () => openSnippetEditor());

    // Search
    $('#search-input').addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderSnippets();
    });

    // Category management
    $('#btn-add-category').addEventListener('click', () => openCategoryEditor());

    // Modal close buttons
    $('#settings-close').addEventListener('click', closeSettings);
    $('#editor-close').addEventListener('click', closeSnippetEditor);
    $('#category-close').addEventListener('click', closeCategoryEditor);

    // Modal overlays close on click
    $('#settings-modal').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeSettings();
    });
    $('#editor-modal').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeSnippetEditor();
    });
    $('#category-modal').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeCategoryEditor();
    });

    // File input for import
    $('#import-file').addEventListener('change', handleFileSelected);

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeSettings();
        closeSnippetEditor();
        closeCategoryEditor();
      }
    });
  }

  /* ── Tab Switching ────────────────────────────────────────────── */

  function switchTab(tab) {
    activeTab = tab;

    // Update tab buttons
    $$('.ts-tab').forEach(t => {
      const isActive = t.dataset.tab === tab;
      t.classList.toggle('active', isActive);
      t.setAttribute('aria-selected', isActive);
    });

    // Show/hide panels
    $('#panel-snippets').style.display = tab === 'snippets' ? '' : 'none';
    $('#panel-categories').style.display = tab === 'categories' ? '' : 'none';
    $('#panel-stats').style.display = tab === 'stats' ? '' : 'none';

    // Show/hide search and category filter
    $('#search-bar').style.display = tab === 'snippets' ? '' : 'none';
    $('#category-filter').style.display = tab === 'snippets' ? '' : 'none';

    // Refresh active panel
    if (tab === 'stats') renderStats();
    if (tab === 'categories') renderCategories();
  }

  /* ── Render All ───────────────────────────────────────────────── */

  function renderAll() {
    renderCategoryFilter();
    renderSnippets();
    renderCategories();
    renderStats();
  }

  /* ── Category Filter Chips ────────────────────────────────────── */

  function renderCategoryFilter() {
    const container = $('#category-filter');
    const allCount = snippets.length;

    let html = `
      <button class="ts-filter-chip ${activeCategory === 'all' ? 'active' : ''}"
              data-cat="all" role="radio" aria-checked="${activeCategory === 'all'}">
        All <span class="chip-count">${allCount}</span>
      </button>
    `;

    for (const cat of categories) {
      const count = snippets.filter(s => s.category === cat.id).length;
      html += `
        <button class="ts-filter-chip ${activeCategory === cat.id ? 'active' : ''}"
                data-cat="${cat.id}" role="radio" aria-checked="${activeCategory === cat.id}">
          ${cat.icon} ${cat.name} <span class="chip-count">${count}</span>
        </button>
      `;
    }

    container.innerHTML = html;

    // Bind filter clicks
    container.querySelectorAll('.ts-filter-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        activeCategory = chip.dataset.cat;
        renderCategoryFilter();
        renderSnippets();
      });
    });
  }

  /* ── Snippets List ────────────────────────────────────────────── */

  function renderSnippets() {
    const container = $('#snippets-list');
    const emptyState = $('#empty-state');

    let filtered = [...snippets];

    // Filter by category
    if (activeCategory !== 'all') {
      filtered = filtered.filter(s => s.category === activeCategory);
    }

    // Filter by search
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter(s =>
        s.title.toLowerCase().includes(q) ||
        s.trigger.toLowerCase().includes(q) ||
        s.content.toLowerCase().includes(q) ||
        (s.description || '').toLowerCase().includes(q) ||
        (s.tags || []).some(t => t.toLowerCase().includes(q))
      );
    }

    // Update search count
    const countEl = $('#search-count');
    if (searchQuery || activeCategory !== 'all') {
      countEl.textContent = `${filtered.length} of ${snippets.length}`;
    } else {
      countEl.textContent = '';
    }

    // Sort: most used first, then by title
    filtered.sort((a, b) => (b.useCount || 0) - (a.useCount || 0) || a.title.localeCompare(b.title));

    if (filtered.length === 0 && snippets.length === 0) {
      container.innerHTML = '';
      emptyState.style.display = '';
      return;
    }

    emptyState.style.display = 'none';

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="ts-empty-state">
          <span class="ts-empty-icon">🔍</span>
          <h3>No matches</h3>
          <p>Try a different search or category filter.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = filtered.map(s => {
      const cat = categories.find(c => c.id === s.category);
      const catName = cat ? cat.name : 'Uncategorized';
      const catColor = cat ? cat.color : '#6b7280';
      const catIcon = cat ? cat.icon : '📝';
      const preview = s.content.replace(/\n/g, ' ').substring(0, 80);
      const usedText = s.useCount ? `Used ${s.useCount}×` : 'Never used';

      return `
        <div class="ts-snippet-card" role="listitem" data-id="${s.id}">
          <div class="ts-snippet-top">
            <code class="ts-snippet-trigger">${escapeHtml(s.trigger)}</code>
            <div class="ts-snippet-actions">
              <button class="ts-icon-btn ts-snippet-edit" data-id="${s.id}" aria-label="Edit snippet" title="Edit">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
              <button class="ts-icon-btn ts-snippet-copy" data-id="${s.id}" aria-label="Copy content" title="Copy">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>
              </button>
              <button class="ts-icon-btn ts-snippet-delete" data-id="${s.id}" aria-label="Delete snippet" title="Delete">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>
              </button>
            </div>
          </div>
          <div class="ts-snippet-title">${escapeHtml(s.title)}</div>
          <div class="ts-snippet-preview">${escapeHtml(preview)}${s.content.length > 80 ? '…' : ''}</div>
          ${s.tags && s.tags.length ? `
            <div class="ts-tags">
              ${s.tags.map(t => `<span class="ts-tag">${escapeHtml(t)}</span>`).join('')}
            </div>
          ` : ''}
          <div class="ts-snippet-footer">
            <div class="ts-snippet-category">
              <span class="cat-dot" style="background:${catColor}"></span>
              ${catIcon} ${escapeHtml(catName)}
            </div>
            <span class="ts-snippet-meta">${usedText}</span>
          </div>
        </div>
      `;
    }).join('');

    // Bind snippet card events
    container.querySelectorAll('.ts-snippet-card').forEach(card => {
      card.addEventListener('click', (e) => {
        // Don't open editor if clicking action buttons
        if (e.target.closest('.ts-snippet-actions')) return;
        const id = card.dataset.id;
        const snippet = snippets.find(s => s.id === id);
        if (snippet) openSnippetEditor(snippet);
      });
    });

    container.querySelectorAll('.ts-snippet-edit').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const snippet = snippets.find(s => s.id === btn.dataset.id);
        if (snippet) openSnippetEditor(snippet);
      });
    });

    container.querySelectorAll('.ts-snippet-copy').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const snippet = snippets.find(s => s.id === btn.dataset.id);
        if (snippet) {
          try {
            await navigator.clipboard.writeText(snippet.content);
            showToast('Copied to clipboard!', 'success');
          } catch {
            showToast('Failed to copy', 'error');
          }
        }
      });
    });

    container.querySelectorAll('.ts-snippet-delete').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = btn.dataset.id;
        const snippet = snippets.find(s => s.id === id);
        if (snippet && confirm(`Delete "${snippet.title}"?`)) {
          await sendMessage({ type: 'DELETE_SNIPPET', id });
          snippets = snippets.filter(s => s.id !== id);
          renderCategoryFilter();
          renderSnippets();
          showToast('Snippet deleted', 'success');
        }
      });
    });
  }

  /* ── Snippet Editor ───────────────────────────────────────────── */

  function openSnippetEditor(snippet = null, prefillContent = '') {
    editingSnippet = snippet;
    const isNew = !snippet;

    $('#editor-title').textContent = isNew ? 'New Snippet' : 'Edit Snippet';

    const body = $('#editor-body');
    body.innerHTML = `
      <div class="ts-form-group">
        <label class="ts-form-label" for="ed-trigger">Trigger</label>
        <input class="ts-input ts-input-mono" id="ed-trigger" type="text"
               placeholder="/trigger" value="${escapeHtml(snippet?.trigger || '/')}"
               aria-describedby="ed-trigger-hint" />
        <span class="ts-form-hint" id="ed-trigger-hint">Type this shortcut to expand the snippet</span>
      </div>

      <div class="ts-form-group">
        <label class="ts-form-label" for="ed-title">Title</label>
        <input class="ts-input" id="ed-title" type="text"
               placeholder="My Snippet" value="${escapeHtml(snippet?.title || '')}" />
      </div>

      <div class="ts-form-group">
        <label class="ts-form-label" for="ed-content">Content</label>
        <textarea class="ts-textarea" id="ed-content"
                  placeholder="Type your snippet content here…\nUse {{date}}, {{time}}, {{clipboard}}, {{cursor}} for variables"
                  aria-describedby="ed-content-hint">${escapeHtml(snippet?.content || prefillContent)}</textarea>
        <span class="ts-form-hint" id="ed-content-hint">Supports variables — click below to insert</span>
      </div>

      <div class="ts-vars-guide">
        <h4>Available Variables</h4>
        <div class="ts-var-list">
          <span class="ts-var-name" data-var="{{date}}">{{date}}</span>
          <span class="ts-var-desc">Full date (August 10, 2026)</span>
          <span class="ts-var-name" data-var="{{shortdate}}">{{shortdate}}</span>
          <span class="ts-var-desc">Short date (08/10/2026)</span>
          <span class="ts-var-name" data-var="{{isodate}}">{{isodate}}</span>
          <span class="ts-var-desc">ISO date (2026-08-10)</span>
          <span class="ts-var-name" data-var="{{time}}">{{time}}</span>
          <span class="ts-var-desc">Current time (02:30 PM)</span>
          <span class="ts-var-name" data-var="{{time24}}">{{time24}}</span>
          <span class="ts-var-desc">24h time (14:30)</span>
          <span class="ts-var-name" data-var="{{timestamp}}">{{timestamp}}</span>
          <span class="ts-var-desc">ISO timestamp</span>
          <span class="ts-var-name" data-var="{{dayofweek}}">{{dayofweek}}</span>
          <span class="ts-var-desc">Day name (Monday)</span>
          <span class="ts-var-name" data-var="{{month}}">{{month}}</span>
          <span class="ts-var-desc">Month name (August)</span>
          <span class="ts-var-name" data-var="{{year}}">{{year}}</span>
          <span class="ts-var-desc">Year (2026)</span>
          <span class="ts-var-name" data-var="{{tomorrow}}">{{tomorrow}}</span>
          <span class="ts-var-desc">Tomorrow's date</span>
          <span class="ts-var-name" data-var="{{nextweek}}">{{nextweek}}</span>
          <span class="ts-var-desc">Date in 7 days</span>
          <span class="ts-var-name" data-var="{{clipboard}}">{{clipboard}}</span>
          <span class="ts-var-desc">Clipboard contents</span>
          <span class="ts-var-name" data-var="{{cursor}}">{{cursor}}</span>
          <span class="ts-var-desc">Cursor position after expand</span>
          <span class="ts-var-name" data-var="{{domain}}">{{domain}}</span>
          <span class="ts-var-desc">Current website domain</span>
          <span class="ts-var-name" data-var="{{url}}">{{url}}</span>
          <span class="ts-var-desc">Current page URL</span>
          <span class="ts-var-name" data-var="{{title}}">{{title}}</span>
          <span class="ts-var-desc">Current page title</span>
          <span class="ts-var-name" data-var="{{random}}">{{random}}</span>
          <span class="ts-var-desc">Random string</span>
          <span class="ts-var-name" data-var="{{uuid}}">{{uuid}}</span>
          <span class="ts-var-desc">UUID v4</span>
        </div>
      </div>

      <div class="ts-form-group">
        <label class="ts-form-label" for="ed-category">Category</label>
        <select class="ts-select" id="ed-category">
          ${categories.map(c => `
            <option value="${c.id}" ${snippet?.category === c.id ? 'selected' : ''}>
              ${c.icon} ${c.name}
            </option>
          `).join('')}
        </select>
      </div>

      <div class="ts-form-group">
        <label class="ts-form-label" for="ed-desc">Description (optional)</label>
        <input class="ts-input" id="ed-desc" type="text"
               placeholder="What this snippet is for"
               value="${escapeHtml(snippet?.description || '')}" />
      </div>

      <div class="ts-form-group">
        <label class="ts-form-label" for="ed-tags">Tags (comma-separated)</label>
        <input class="ts-input" id="ed-tags" type="text"
               placeholder="email, greeting, work"
               value="${escapeHtml((snippet?.tags || []).join(', '))}" />
      </div>

      <div class="ts-modal-footer">
        <button class="ts-btn ts-btn-secondary" id="ed-cancel">Cancel</button>
        <button class="ts-btn ts-btn-primary" id="ed-save">
          ${isNew ? 'Create Snippet' : 'Save Changes'}
        </button>
      </div>
    `;

    // Bind variable insertion
    body.querySelectorAll('.ts-var-name').forEach(el => {
      el.addEventListener('click', () => {
        const textarea = body.querySelector('#ed-content');
        const varText = el.dataset.var;
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        textarea.value = textarea.value.substring(0, start) + varText + textarea.value.substring(end);
        textarea.selectionStart = textarea.selectionEnd = start + varText.length;
        textarea.focus();
      });
    });

    // Bind save/cancel
    body.querySelector('#ed-cancel').addEventListener('click', closeSnippetEditor);
    body.querySelector('#ed-save').addEventListener('click', saveSnippet);

    // Show modal
    $('#editor-modal').style.display = '';

    // Focus trigger field
    setTimeout(() => {
      const triggerInput = body.querySelector('#ed-trigger');
      triggerInput.focus();
      if (isNew) triggerInput.select();
    }, 100);
  }

  async function saveSnippet() {
    const trigger = $('#ed-trigger').value.trim();
    const title = $('#ed-title').value.trim();
    const content = $('#ed-content').value;
    const category = $('#ed-category').value;
    const description = $('#ed-desc').value.trim();
    const tagsRaw = $('#ed-tags').value.trim();
    const tags = tagsRaw ? tagsRaw.split(',').map(t => t.trim()).filter(Boolean) : [];

    // Validation
    if (!trigger) {
      showToast('Trigger is required', 'error');
      return;
    }
    if (!title) {
      showToast('Title is required', 'error');
      return;
    }
    if (!content) {
      showToast('Content is required', 'error');
      return;
    }

    // Check for duplicate triggers (exclude current snippet if editing)
    const duplicate = snippets.find(s =>
      s.trigger.toLowerCase() === trigger.toLowerCase() &&
      (!editingSnippet || s.id !== editingSnippet.id)
    );
    if (duplicate) {
      showToast(`Trigger "${trigger}" already exists (${duplicate.title})`, 'error');
      return;
    }

    const snippet = {
      id: editingSnippet?.id || undefined,
      trigger,
      title,
      content,
      category,
      description,
      tags,
      useCount: editingSnippet?.useCount || 0,
      createdAt: editingSnippet?.createdAt || Date.now()
    };

    const result = await sendMessage({ type: 'SAVE_SNIPPET', snippet });
    if (result?.success) {
      await loadAllData();
      renderAll();
      closeSnippetEditor();
      showToast(editingSnippet ? 'Snippet updated!' : 'Snippet created!', 'success');
    } else {
      showToast('Failed to save snippet', 'error');
    }
  }

  function closeSnippetEditor() {
    $('#editor-modal').style.display = 'none';
    editingSnippet = null;
  }

  /* ── Categories ───────────────────────────────────────────────── */

  function renderCategories() {
    const grid = $('#categories-grid');

    grid.innerHTML = categories.map(cat => {
      const count = snippets.filter(s => s.category === cat.id).length;
      const isDefault = ['general', 'email', 'code', 'social'].includes(cat.id);

      return `
        <div class="ts-category-card" data-id="${cat.id}" style="border-left: 3px solid ${cat.color}">
          ${!isDefault ? `
            <div class="cat-actions">
              <button class="ts-icon-btn ts-cat-edit" data-id="${cat.id}" aria-label="Edit category" title="Edit">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
              <button class="ts-icon-btn ts-cat-delete" data-id="${cat.id}" aria-label="Delete category" title="Delete">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>
              </button>
            </div>
          ` : ''}
          <span class="cat-icon">${cat.icon}</span>
          <div class="cat-name">${escapeHtml(cat.name)}</div>
          <div class="cat-count">${count} snippet${count !== 1 ? 's' : ''}</div>
        </div>
      `;
    }).join('');

    // Bind events
    grid.querySelectorAll('.ts-cat-edit').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cat = categories.find(c => c.id === btn.dataset.id);
        if (cat) openCategoryEditor(cat);
      });
    });

    grid.querySelectorAll('.ts-cat-delete').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const cat = categories.find(c => c.id === btn.dataset.id);
        if (cat && confirm(`Delete category "${cat.name}"? Snippets will become uncategorized.`)) {
          await sendMessage({ type: 'DELETE_CATEGORY', id: cat.id });
          // Move snippets to general
          for (const snip of snippets.filter(s => s.category === cat.id)) {
            snip.category = 'general';
            await sendMessage({ type: 'SAVE_SNIPPET', snippet: snip });
          }
          await loadAllData();
          renderAll();
          showToast('Category deleted', 'success');
        }
      });
    });
  }

  function openCategoryEditor(category = null) {
    editingCategory = category;
    const isNew = !category;

    $('#category-editor-title').textContent = isNew ? 'New Category' : 'Edit Category';

    const body = $('#category-editor-body');
    const emojiOptions = ['📝', '📧', '💻', '💬', '📊', '🎨', '🔧', '📚', '🏢', '🎯', '🛒', '🌐', '📱', '🎮', '🎵', '⚡', '🔒', '📋', '✈️', '🍕'];
    const colorOptions = ['#6366f1', '#06b6d4', '#f59e0b', '#ec4899', '#22c55e', '#ef4444', '#8b5cf6', '#f97316', '#14b8a6', '#64748b'];

    body.innerHTML = `
      <div class="ts-form-group">
        <label class="ts-form-label" for="cat-name">Name</label>
        <input class="ts-input" id="cat-name" type="text"
               placeholder="Category name" value="${escapeHtml(category?.name || '')}" />
      </div>

      <div class="ts-form-group">
        <label class="ts-form-label">Icon</label>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${emojiOptions.map(emoji => `
            <button class="ts-icon-btn cat-emoji-btn ${category?.icon === emoji ? 'active' : ''}"
                    data-emoji="${emoji}" style="font-size:18px;width:36px;height:36px;
                    ${category?.icon === emoji ? 'background:var(--ts-primary-bg);border:1px solid var(--ts-primary-border);' : ''}">
              ${emoji}
            </button>
          `).join('')}
        </div>
        <input type="hidden" id="cat-icon" value="${category?.icon || '📝'}" />
      </div>

      <div class="ts-form-group">
        <label class="ts-form-label">Color</label>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${colorOptions.map(color => `
            <button class="ts-icon-btn cat-color-btn"
                    data-color="${color}"
                    style="width:28px;height:28px;border-radius:50%;background:${color};
                    ${category?.color === color ? 'outline:2px solid var(--ts-primary);outline-offset:2px;' : ''}">
            </button>
          `).join('')}
        </div>
        <input type="hidden" id="cat-color" value="${category?.color || '#6366f1'}" />
      </div>

      <div class="ts-modal-footer">
        <button class="ts-btn ts-btn-secondary" id="cat-cancel">Cancel</button>
        <button class="ts-btn ts-btn-primary" id="cat-save">
          ${isNew ? 'Create Category' : 'Save Changes'}
        </button>
      </div>
    `;

    // Bind emoji selection
    body.querySelectorAll('.cat-emoji-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        body.querySelectorAll('.cat-emoji-btn').forEach(b => {
          b.style.background = '';
          b.style.border = '';
        });
        btn.style.background = 'var(--ts-primary-bg)';
        btn.style.border = '1px solid var(--ts-primary-border)';
        body.querySelector('#cat-icon').value = btn.dataset.emoji;
      });
    });

    // Bind color selection
    body.querySelectorAll('.cat-color-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        body.querySelectorAll('.cat-color-btn').forEach(b => {
          b.style.outline = '';
          b.style.outlineOffset = '';
        });
        btn.style.outline = '2px solid var(--ts-primary)';
        btn.style.outlineOffset = '2px';
        body.querySelector('#cat-color').value = btn.dataset.color;
      });
    });

    // Bind save/cancel
    body.querySelector('#cat-cancel').addEventListener('click', closeCategoryEditor);
    body.querySelector('#cat-save').addEventListener('click', saveCategory);

    $('#category-modal').style.display = '';
    setTimeout(() => body.querySelector('#cat-name').focus(), 100);
  }

  async function saveCategory() {
    const name = $('#cat-name').value.trim();
    const icon = $('#cat-icon').value;
    const color = $('#cat-color').value;

    if (!name) {
      showToast('Category name is required', 'error');
      return;
    }

    const category = {
      id: editingCategory?.id || undefined,
      name,
      icon,
      color
    };

    const result = await sendMessage({ type: 'SAVE_CATEGORY', category });
    if (result?.success) {
      await loadAllData();
      renderAll();
      closeCategoryEditor();
      showToast(editingCategory ? 'Category updated!' : 'Category created!', 'success');
    } else {
      showToast('Failed to save category', 'error');
    }
  }

  function closeCategoryEditor() {
    $('#category-modal').style.display = 'none';
    editingCategory = null;
  }

  /* ── Stats ────────────────────────────────────────────────────── */

  function renderStats() {
    // Summary cards
    const grid = $('#stats-grid');
    const totalExpansions = stats.totalExpansions || 0;
    const totalCharsSaved = stats.totalCharsSaved || 0;
    const totalSnippets = snippets.length;

    // Calculate time saved (assuming 40 WPM = 200 chars/min)
    const minutesSaved = Math.round(totalCharsSaved / 200);
    const timeSavedText = minutesSaved >= 60
      ? `${Math.floor(minutesSaved / 60)}h ${minutesSaved % 60}m`
      : `${minutesSaved}m`;

    grid.innerHTML = `
      <div class="ts-stat-card">
        <span class="stat-value">${formatNumber(totalExpansions)}</span>
        <span class="stat-label">Expansions</span>
      </div>
      <div class="ts-stat-card">
        <span class="stat-value">${formatNumber(totalCharsSaved)}</span>
        <span class="stat-label">Chars Saved</span>
      </div>
      <div class="ts-stat-card">
        <span class="stat-value">${timeSavedText}</span>
        <span class="stat-label">Time Saved</span>
      </div>
      <div class="ts-stat-card">
        <span class="stat-value">${totalSnippets}</span>
        <span class="stat-label">Snippets</span>
      </div>
    `;

    // Chart — last 14 days
    renderChart();

    // History
    renderHistory();
  }

  function renderChart() {
    const chartContainer = $('#stats-chart');
    const dailyStats = stats.dailyStats || {};

    // Get last 14 days
    const days = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().split('T')[0];
      days.push({
        date: key,
        label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        shortLabel: d.toLocaleDateString('en-US', { day: 'numeric' }),
        expansions: dailyStats[key]?.expansions || 0
      });
    }

    const maxVal = Math.max(1, ...days.map(d => d.expansions));
    const barWidth = 18;
    const gap = 6;
    const chartWidth = days.length * (barWidth + gap);
    const chartHeight = 100;
    const labelHeight = 16;

    let svg = `
      <div class="ts-chart-title">Daily Expansions (14 days)</div>
      <svg width="100%" viewBox="0 0 ${chartWidth} ${chartHeight + labelHeight + 20}" preserveAspectRatio="xMidYMid meet">
    `;

    days.forEach((day, i) => {
      const x = i * (barWidth + gap);
      const barHeight = (day.expansions / maxVal) * chartHeight;
      const y = chartHeight - barHeight + 10;

      svg += `
        <rect class="ts-chart-bar" x="${x}" y="${y}" width="${barWidth}" height="${barHeight}" rx="3" />
        ${day.expansions > 0 ? `
          <text class="ts-chart-value" x="${x + barWidth / 2}" y="${y - 4}">${day.expansions}</text>
        ` : ''}
        <text class="ts-chart-label" x="${x + barWidth / 2}" y="${chartHeight + labelHeight + 10}" text-anchor="middle">${day.shortLabel}</text>
      `;
    });

    svg += '</svg>';
    chartContainer.innerHTML = svg;
  }

  function renderHistory() {
    const container = $('#history-list');
    const history = stats.expansionHistory || [];

    if (history.length === 0) {
      container.innerHTML = `
        <div style="text-align:center;padding:24px;color:var(--ts-text-muted);font-size:12px;">
          No expansion history yet. Start typing your triggers!
        </div>
      `;
      return;
    }

    container.innerHTML = history.slice(0, 20).map(h => {
      const time = formatTimeAgo(h.timestamp);
      return `
        <div class="ts-history-item" role="listitem">
          <div class="ts-history-item-left">
            <code class="ts-history-trigger">${escapeHtml(h.trigger)}</code>
            <span class="ts-history-title">${escapeHtml(h.title)}</span>
          </div>
          <span class="ts-history-time">${time}</span>
        </div>
      `;
    }).join('');
  }

  /* ── Settings ─────────────────────────────────────────────────── */

  function openSettings() {
    const body = $('#settings-body');

    body.innerHTML = `
      <div class="ts-toggle-row">
        <div class="ts-toggle-info">
          <span class="ts-toggle-label">Expand on Space</span>
          <span class="ts-toggle-desc">Expand snippets when you press Space after the trigger</span>
        </div>
        <label class="ts-toggle">
          <input type="checkbox" id="set-expand-space" ${settings.expandOnSpace ? 'checked' : ''} />
          <span class="ts-toggle-slider"></span>
        </label>
      </div>

      <div class="ts-toggle-row">
        <div class="ts-toggle-info">
          <span class="ts-toggle-label">Expand on Tab</span>
          <span class="ts-toggle-desc">Expand snippets when you press Tab after the trigger</span>
        </div>
        <label class="ts-toggle">
          <input type="checkbox" id="set-expand-tab" ${settings.expandOnTab ? 'checked' : ''} />
          <span class="ts-toggle-slider"></span>
        </label>
      </div>

      <div class="ts-toggle-row">
        <div class="ts-toggle-info">
          <span class="ts-toggle-label">Expand on Enter</span>
          <span class="ts-toggle-desc">Expand snippets when you press Enter after the trigger</span>
        </div>
        <label class="ts-toggle">
          <input type="checkbox" id="set-expand-enter" ${settings.expandOnEnter ? 'checked' : ''} />
          <span class="ts-toggle-slider"></span>
        </label>
      </div>

      <div class="ts-toggle-row">
        <div class="ts-toggle-info">
          <span class="ts-toggle-label">Case Sensitive</span>
          <span class="ts-toggle-desc">Triggers must match exact case</span>
        </div>
        <label class="ts-toggle">
          <input type="checkbox" id="set-case-sensitive" ${settings.caseSensitive ? 'checked' : ''} />
          <span class="ts-toggle-slider"></span>
        </label>
      </div>

      <div class="ts-toggle-row">
        <div class="ts-toggle-info">
          <span class="ts-toggle-label">Show Notifications</span>
          <span class="ts-toggle-desc">Show a brief notification when a snippet is expanded</span>
        </div>
        <label class="ts-toggle">
          <input type="checkbox" id="set-notification" ${settings.showNotification ? 'checked' : ''} />
          <span class="ts-toggle-slider"></span>
        </label>
      </div>

      <div class="ts-form-group" style="margin-top:12px;">
        <label class="ts-form-label" for="set-max-history">Max History Entries</label>
        <input class="ts-input" id="set-max-history" type="number" min="10" max="1000"
               value="${settings.maxHistory || 100}" />
      </div>

      <div class="ts-modal-footer">
        <button class="ts-btn ts-btn-danger ts-btn-sm" id="set-reset-stats">Reset Stats</button>
        <button class="ts-btn ts-btn-primary" id="set-save">Save Settings</button>
      </div>
    `;

    // Bind save
    body.querySelector('#set-save').addEventListener('click', async () => {
      const newSettings = {
        ...settings,
        expandOnSpace: body.querySelector('#set-expand-space').checked,
        expandOnTab: body.querySelector('#set-expand-tab').checked,
        expandOnEnter: body.querySelector('#set-expand-enter').checked,
        caseSensitive: body.querySelector('#set-case-sensitive').checked,
        showNotification: body.querySelector('#set-notification').checked,
        maxHistory: parseInt(body.querySelector('#set-max-history').value) || 100
      };

      await sendMessage({ type: 'SAVE_SETTINGS', settings: newSettings });
      settings = newSettings;
      closeSettings();
      showToast('Settings saved!', 'success');
    });

    // Bind reset stats
    body.querySelector('#set-reset-stats').addEventListener('click', async () => {
      if (confirm('Reset all statistics? This cannot be undone.')) {
        await sendMessage({ type: 'RESET_STATS' });
        stats = { totalExpansions: 0, totalCharsSaved: 0, expansionHistory: [], dailyStats: {} };
        renderStats();
        showToast('Stats reset', 'success');
      }
    });

    $('#settings-modal').style.display = '';
  }

  function closeSettings() {
    $('#settings-modal').style.display = 'none';
  }

  /* ── Import/Export ────────────────────────────────────────────── */

  function handleImport() {
    $('#import-file').click();
  }

  async function handleFileSelected(e) {
    const file = e.target.files[0];
    if (!file) return;

    try {
      const text = await file.text();
      const data = JSON.parse(text);

      if (!data.snippets || !Array.isArray(data.snippets)) {
        showToast('Invalid import file — missing snippets array', 'error');
        return;
      }

      const result = await sendMessage({
        type: 'IMPORT_SNIPPETS',
        snippets: data.snippets,
        categories: data.categories || []
      });

      if (result?.success) {
        await loadAllData();
        renderAll();
        showToast(`Imported ${result.imported} snippets (${result.skipped} skipped)`, 'success');
      } else {
        showToast('Import failed', 'error');
      }
    } catch (err) {
      showToast('Invalid JSON file', 'error');
    }

    // Reset file input
    e.target.value = '';
  }

  async function handleExport() {
    const result = await sendMessage({ type: 'EXPORT_DATA' });
    if (!result?.success) {
      showToast('Export failed', 'error');
      return;
    }

    const blob = new Blob([JSON.stringify(result.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `typeswift-export-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);

    showToast('Exported successfully!', 'success');
  }

  /* ── Utilities ────────────────────────────────────────────────── */

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str || '';
    return div.innerHTML;
  }

  function formatNumber(num) {
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return String(num);
  }

  function formatTimeAgo(timestamp) {
    const diff = Date.now() - timestamp;
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 7) return `${days}d ago`;
    return new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  function showToast(message, type = 'success') {
    const existing = document.querySelector('.ts-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = `ts-toast ts-toast-${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add('visible'));

    setTimeout(() => {
      toast.classList.remove('visible');
      setTimeout(() => toast.remove(), 300);
    }, 2500);
  }

  /* ── Start ────────────────────────────────────────────────────── */

  init();
})();
