// TypeSwift — Content Script
// Text expansion engine: monitors typing, detects triggers, expands snippets
// Also provides quick-search overlay for inserting snippets from a popup

'use strict';

(() => {
  /* ── State ────────────────────────────────────────────────────── */

  let snippets = [];
  let settings = {
    triggerPrefix: '/',
    expandOnSpace: true,
    expandOnTab: true,
    expandOnEnter: false,
    caseSensitive: false,
    showNotification: true,
    notificationDuration: 2000,
    soundEnabled: false
  };
  let typingBuffer = '';
  let activeElement = null;
  let quickSearchOverlay = null;
  let isQuickSearchOpen = false;

  /* ── Variable Engine ──────────────────────────────────────────── */

  const VARIABLE_PROCESSORS = {
    date: () => {
      const d = new Date();
      return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    },
    shortdate: () => {
      const d = new Date();
      return d.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' });
    },
    isodate: () => new Date().toISOString().split('T')[0],
    time: () => {
      const d = new Date();
      return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    },
    time24: () => {
      const d = new Date();
      return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
    },
    timestamp: () => new Date().toISOString(),
    dayofweek: () => new Date().toLocaleDateString('en-US', { weekday: 'long' }),
    month: () => new Date().toLocaleDateString('en-US', { month: 'long' }),
    year: () => String(new Date().getFullYear()),
    tomorrow: () => {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    },
    nextweek: () => {
      const d = new Date();
      d.setDate(d.getDate() + 7);
      return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    },
    random: () => Math.random().toString(36).slice(2, 10),
    uuid: () => crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    domain: () => window.location.hostname,
    url: () => window.location.href,
    title: () => document.title,
    clipboard: () => '__CLIPBOARD__',
    cursor: () => '__CURSOR__'
  };

  /**
   * Process variables in snippet content
   * @param {string} content - Raw snippet content with {{variable}} placeholders
   * @returns {Promise<{text: string, cursorOffset: number}>}
   */
  async function processVariables(content) {
    let text = content;
    let cursorOffset = -1;

    // Get clipboard content if needed
    let clipboardText = '';
    if (text.includes('{{clipboard}}')) {
      try {
        clipboardText = await navigator.clipboard.readText();
      } catch {
        clipboardText = '[clipboard unavailable]';
      }
    }

    // Replace all variables
    text = text.replace(/\{\{(\w+)\}\}/g, (match, varName) => {
      const lower = varName.toLowerCase();
      if (lower === 'clipboard') return clipboardText;
      const processor = VARIABLE_PROCESSORS[lower];
      return processor ? processor() : match;
    });

    // Handle cursor position
    const cursorIdx = text.indexOf('__CURSOR__');
    if (cursorIdx >= 0) {
      text = text.replace('__CURSOR__', '');
      cursorOffset = cursorIdx;
    }

    return { text, cursorOffset };
  }

  /* ── Text Expansion Engine ────────────────────────────────────── */

  /**
   * Check if the current typing buffer matches any snippet trigger
   * @returns {Object|null} Matching snippet or null
   */
  function findMatchingSnippet() {
    for (const snippet of snippets) {
      const trigger = snippet.trigger;
      const bufferEnd = settings.caseSensitive ? typingBuffer : typingBuffer.toLowerCase();
      const triggerCheck = settings.caseSensitive ? trigger : trigger.toLowerCase();

      if (bufferEnd.endsWith(triggerCheck)) {
        // Make sure the trigger is preceded by a word boundary or start of buffer
        const charBefore = typingBuffer[typingBuffer.length - trigger.length - 1];
        if (!charBefore || /[\s\n\r\t,;:!?()[\]{}<>]/.test(charBefore)) {
          return snippet;
        }
      }
    }
    return null;
  }

  /**
   * Expand a snippet in the active element
   * @param {HTMLElement} element - The input/textarea/contenteditable element
   * @param {Object} snippet - The snippet to expand
   * @param {string} triggerKey - The key that activated expansion (space/tab/enter)
   */
  async function expandSnippet(element, snippet, triggerKey) {
    const { text, cursorOffset } = await processVariables(snippet.content);
    const triggerLen = snippet.trigger.length;

    if (element.isContentEditable) {
      expandInContentEditable(element, text, triggerLen, cursorOffset, triggerKey);
    } else if (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA') {
      expandInInput(element, text, triggerLen, cursorOffset, triggerKey);
    }

    // Record stats
    const charsSaved = text.length - triggerLen;
    try {
      chrome.runtime.sendMessage({
        type: 'RECORD_EXPANSION',
        data: {
          snippetId: snippet.id,
          trigger: snippet.trigger,
          title: snippet.title,
          charsSaved,
          url: window.location.href
        }
      });
    } catch { /* background might not be ready */ }

    // Track engagement
    if (window.EngagementTracker) {
      window.EngagementTracker.track('snippet_expanded', { trigger: snippet.trigger });
    }

    // Show notification
    if (settings.showNotification) {
      showExpansionNotification(snippet.title, charsSaved);
    }

    // Clear typing buffer
    typingBuffer = '';
  }

  /**
   * Expand snippet in an input or textarea element
   */
  function expandInInput(element, expandedText, triggerLen, cursorOffset, triggerKey) {
    const selStart = element.selectionStart;
    const value = element.value;

    // Calculate the extra character (space/tab that triggered expansion)
    const extraLen = (triggerKey === 'Tab') ? 0 : 1; // Tab doesn't insert a character
    
    // Remove the trigger text + trailing trigger key character
    const beforeTrigger = value.substring(0, selStart - triggerLen - extraLen);
    const afterCursor = value.substring(selStart);

    // Build new value
    const newValue = beforeTrigger + expandedText + afterCursor;

    // Use native input setter to ensure React/Vue/Angular detect the change
    const nativeInputSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype, 'value'
    )?.set || Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype, 'value'
    )?.set;

    if (nativeInputSetter) {
      nativeInputSetter.call(element, newValue);
    } else {
      element.value = newValue;
    }

    // Fire input event for frameworks
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));

    // Set cursor position
    let newCursorPos;
    if (cursorOffset >= 0) {
      newCursorPos = beforeTrigger.length + cursorOffset;
    } else {
      newCursorPos = beforeTrigger.length + expandedText.length;
    }

    requestAnimationFrame(() => {
      element.selectionStart = newCursorPos;
      element.selectionEnd = newCursorPos;
    });
  }

  /**
   * Expand snippet in a contenteditable element
   */
  function expandInContentEditable(element, expandedText, triggerLen, cursorOffset, triggerKey) {
    const sel = window.getSelection();
    if (!sel.rangeCount) return;

    const range = sel.getRangeAt(0);
    const node = range.startContainer;

    if (node.nodeType !== Node.TEXT_NODE) return;

    const text = node.textContent;
    const offset = range.startOffset;

    // Remove trigger text (and the extra space/char if present)
    const extraLen = (triggerKey === 'Tab') ? 0 : 1;
    const start = offset - triggerLen - extraLen;
    if (start < 0) return;

    // Split the text node
    const before = text.substring(0, start);
    const after = text.substring(offset);

    node.textContent = before + expandedText + after;

    // Set cursor
    const newRange = document.createRange();
    let cursorPos;
    if (cursorOffset >= 0) {
      cursorPos = start + cursorOffset;
    } else {
      cursorPos = start + expandedText.length;
    }

    try {
      newRange.setStart(node, Math.min(cursorPos, node.textContent.length));
      newRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(newRange);
    } catch { /* ignore cursor positioning errors */ }

    // Fire input event
    element.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /* ── Expansion Notification ───────────────────────────────────── */

  function showExpansionNotification(title, charsSaved) {
    // Remove existing notifications
    const existing = document.querySelector('.typeswift-notification');
    if (existing) existing.remove();

    const notification = document.createElement('div');
    notification.className = 'typeswift-notification';
    notification.setAttribute('role', 'status');
    notification.setAttribute('aria-live', 'polite');
    notification.innerHTML = `
      <div class="typeswift-notif-icon">⚡</div>
      <div class="typeswift-notif-text">
        <strong>${escapeHtml(title)}</strong>
        <span>${charsSaved > 0 ? `Saved ${charsSaved} characters` : 'Expanded'}</span>
      </div>
    `;

    document.body.appendChild(notification);

    // Animate in
    requestAnimationFrame(() => {
      notification.classList.add('typeswift-notif-visible');
    });

    // Remove after duration
    setTimeout(() => {
      notification.classList.remove('typeswift-notif-visible');
      setTimeout(() => notification.remove(), 300);
    }, settings.notificationDuration || 2000);
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  /* ── Quick Search Overlay ─────────────────────────────────────── */

  function createQuickSearchOverlay() {
    if (quickSearchOverlay) return;

    quickSearchOverlay = document.createElement('div');
    quickSearchOverlay.className = 'typeswift-quick-search';
    quickSearchOverlay.setAttribute('role', 'dialog');
    quickSearchOverlay.setAttribute('aria-label', 'TypeSwift quick snippet search');
    quickSearchOverlay.innerHTML = `
      <div class="typeswift-qs-backdrop"></div>
      <div class="typeswift-qs-panel">
        <div class="typeswift-qs-header">
          <div class="typeswift-qs-icon">⚡</div>
          <input type="text" class="typeswift-qs-input" placeholder="Search snippets…" autofocus
                 aria-label="Search snippets" />
          <kbd class="typeswift-qs-kbd">ESC</kbd>
        </div>
        <div class="typeswift-qs-results" role="listbox" aria-label="Snippet results"></div>
        <div class="typeswift-qs-footer">
          <span>↑↓ Navigate</span>
          <span>↵ Insert</span>
          <span>ESC Close</span>
        </div>
      </div>
    `;

    document.body.appendChild(quickSearchOverlay);

    // Event listeners
    const input = quickSearchOverlay.querySelector('.typeswift-qs-input');
    const results = quickSearchOverlay.querySelector('.typeswift-qs-results');
    const backdrop = quickSearchOverlay.querySelector('.typeswift-qs-backdrop');

    input.addEventListener('input', () => {
      renderQuickSearchResults(input.value, results);
    });

    input.addEventListener('keydown', (e) => {
      handleQuickSearchKeydown(e, results);
    });

    backdrop.addEventListener('click', closeQuickSearch);

    // Initial render
    renderQuickSearchResults('', results);
  }

  function renderQuickSearchResults(query, container) {
    const filtered = query
      ? snippets.filter(s => {
          const q = query.toLowerCase();
          return s.title.toLowerCase().includes(q)
            || s.trigger.toLowerCase().includes(q)
            || (s.description || '').toLowerCase().includes(q)
            || (s.tags || []).some(t => t.toLowerCase().includes(q));
        })
      : [...snippets].sort((a, b) => (b.useCount || 0) - (a.useCount || 0));

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="typeswift-qs-empty">
          <span>🔍</span>
          <p>No snippets found${query ? ` for "${escapeHtml(query)}"` : ''}</p>
        </div>
      `;
      return;
    }

    container.innerHTML = filtered.slice(0, 10).map((s, i) => `
      <div class="typeswift-qs-item${i === 0 ? ' typeswift-qs-selected' : ''}"
           role="option" data-snippet-id="${s.id}" tabindex="-1"
           aria-selected="${i === 0 ? 'true' : 'false'}">
        <div class="typeswift-qs-item-left">
          <code class="typeswift-qs-trigger">${escapeHtml(s.trigger)}</code>
          <span class="typeswift-qs-title">${escapeHtml(s.title)}</span>
        </div>
        <div class="typeswift-qs-item-right">
          <span class="typeswift-qs-preview">${escapeHtml(s.content.substring(0, 50))}${s.content.length > 50 ? '…' : ''}</span>
        </div>
      </div>
    `).join('');

    // Click handler on items
    container.querySelectorAll('.typeswift-qs-item').forEach(item => {
      item.addEventListener('click', () => {
        const snippetId = item.dataset.snippetId;
        const snippet = snippets.find(s => s.id === snippetId);
        if (snippet) insertSnippetFromQuickSearch(snippet);
      });
    });
  }

  function handleQuickSearchKeydown(e, resultsContainer) {
    const items = resultsContainer.querySelectorAll('.typeswift-qs-item');
    const selected = resultsContainer.querySelector('.typeswift-qs-selected');
    let selectedIdx = Array.from(items).indexOf(selected);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (selectedIdx < items.length - 1) {
        items[selectedIdx]?.classList.remove('typeswift-qs-selected');
        items[selectedIdx]?.setAttribute('aria-selected', 'false');
        items[selectedIdx + 1]?.classList.add('typeswift-qs-selected');
        items[selectedIdx + 1]?.setAttribute('aria-selected', 'true');
        items[selectedIdx + 1]?.scrollIntoView({ block: 'nearest' });
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (selectedIdx > 0) {
        items[selectedIdx]?.classList.remove('typeswift-qs-selected');
        items[selectedIdx]?.setAttribute('aria-selected', 'false');
        items[selectedIdx - 1]?.classList.add('typeswift-qs-selected');
        items[selectedIdx - 1]?.setAttribute('aria-selected', 'true');
        items[selectedIdx - 1]?.scrollIntoView({ block: 'nearest' });
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const current = resultsContainer.querySelector('.typeswift-qs-selected');
      if (current) {
        const snippetId = current.dataset.snippetId;
        const snippet = snippets.find(s => s.id === snippetId);
        if (snippet) insertSnippetFromQuickSearch(snippet);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeQuickSearch();
    }
  }

  async function insertSnippetFromQuickSearch(snippet) {
    closeQuickSearch();

    if (!activeElement) return;

    const { text, cursorOffset } = await processVariables(snippet.content);

    if (activeElement.isContentEditable) {
      // Insert at current position in contenteditable
      const sel = window.getSelection();
      if (sel.rangeCount) {
        const range = sel.getRangeAt(0);
        range.deleteContents();
        const textNode = document.createTextNode(text);
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      }
      activeElement.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (activeElement.tagName === 'INPUT' || activeElement.tagName === 'TEXTAREA') {
      const start = activeElement.selectionStart || 0;
      const end = activeElement.selectionEnd || 0;
      const value = activeElement.value;
      const newValue = value.substring(0, start) + text + value.substring(end);

      const nativeSetter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype, 'value'
      )?.set || Object.getOwnPropertyDescriptor(
        window.HTMLTextAreaElement.prototype, 'value'
      )?.set;

      if (nativeSetter) {
        nativeSetter.call(activeElement, newValue);
      } else {
        activeElement.value = newValue;
      }

      activeElement.dispatchEvent(new Event('input', { bubbles: true }));

      let pos;
      if (cursorOffset >= 0) {
        pos = start + cursorOffset;
      } else {
        pos = start + text.length;
      }
      activeElement.selectionStart = pos;
      activeElement.selectionEnd = pos;
    }

    // Record stats
    try {
      chrome.runtime.sendMessage({
        type: 'RECORD_EXPANSION',
        data: {
          snippetId: snippet.id,
          trigger: snippet.trigger,
          title: snippet.title,
          charsSaved: text.length,
          url: window.location.href
        }
      });
    } catch { /* background might not be ready */ }

    if (settings.showNotification) {
      showExpansionNotification(snippet.title, text.length);
    }

    // Focus back on the element
    activeElement.focus();
  }

  function openQuickSearch() {
    activeElement = document.activeElement;
    createQuickSearchOverlay();
    isQuickSearchOpen = true;
    quickSearchOverlay.classList.add('typeswift-qs-visible');
    const input = quickSearchOverlay.querySelector('.typeswift-qs-input');
    if (input) {
      input.value = '';
      input.focus();
      renderQuickSearchResults('', quickSearchOverlay.querySelector('.typeswift-qs-results'));
    }
  }

  function closeQuickSearch() {
    if (!quickSearchOverlay) return;
    isQuickSearchOpen = false;
    quickSearchOverlay.classList.remove('typeswift-qs-visible');
    if (activeElement) {
      try { activeElement.focus(); } catch { /* ignore */ }
    }
  }

  function toggleQuickSearch() {
    if (isQuickSearchOpen) {
      closeQuickSearch();
    } else {
      openQuickSearch();
    }
  }

  /* ── Keyboard Event Handler ───────────────────────────────────── */

  function handleKeyDown(e) {
    // Skip if quick search is open
    if (isQuickSearchOpen) return;

    const el = e.target;
    const isEditable = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable;
    if (!isEditable) return;

    // Track active element for quick search insertion
    activeElement = el;

    // Check if this is a trigger key (space, tab, enter)
    let isTriggerKey = false;
    if (e.key === ' ' && settings.expandOnSpace) isTriggerKey = true;
    if (e.key === 'Tab' && settings.expandOnTab) isTriggerKey = true;
    if (e.key === 'Enter' && settings.expandOnEnter) isTriggerKey = true;

    if (isTriggerKey) {
      const match = findMatchingSnippet();
      if (match) {
        e.preventDefault();
        e.stopPropagation();
        expandSnippet(el, match, e.key);
        return;
      }
    }

    // Update typing buffer
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      typingBuffer += e.key;
      // Keep buffer reasonable size
      if (typingBuffer.length > 100) {
        typingBuffer = typingBuffer.slice(-50);
      }
    } else if (e.key === 'Backspace') {
      typingBuffer = typingBuffer.slice(0, -1);
    } else if (e.key === 'Escape' || e.key === 'ArrowLeft' || e.key === 'ArrowRight' ||
               e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Home' || e.key === 'End') {
      typingBuffer = '';
    }
  }

  /* ── Focus tracking ───────────────────────────────────────────── */

  document.addEventListener('focusin', (e) => {
    const el = e.target;
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable) {
      activeElement = el;
      typingBuffer = '';
    }
  });

  /* ── Initialization ───────────────────────────────────────────── */

  function init() {
    // Listen for keydown events at document level
    document.addEventListener('keydown', handleKeyDown, true);

    // Load snippets and settings from background
    try {
      chrome.runtime.sendMessage({ type: 'GET_ALL_SNIPPETS' }, (response) => {
        if (response?.success) snippets = response.snippets;
      });

      chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }, (response) => {
        if (response?.success) settings = { ...settings, ...response.settings };
      });
    } catch { /* extension context might not be available */ }

    // Listen for snippet/settings updates from background
    chrome.runtime.onMessage.addListener((message) => {
      if (message.type === 'SNIPPETS_UPDATED') {
        snippets = message.snippets || [];
        if (message.settings) settings = { ...settings, ...message.settings };
      }
      if (message.type === 'SETTINGS_UPDATED') {
        settings = { ...settings, ...message.settings };
      }
      if (message.type === 'TOGGLE_QUICK_SEARCH') {
        toggleQuickSearch();
      }
    });

    // Inject styles
    injectStyles();
  }

  /* ── Injected Styles ──────────────────────────────────────────── */

  function injectStyles() {
    if (document.getElementById('typeswift-styles')) return;

    const style = document.createElement('style');
    style.id = 'typeswift-styles';
    style.textContent = `
      /* TypeSwift Notification */
      .typeswift-notification {
        position: fixed;
        bottom: 24px;
        right: 24px;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 16px;
        background: #1e1e2e;
        color: #cdd6f4;
        border-radius: 10px;
        box-shadow: 0 8px 32px rgba(0,0,0,0.3);
        border: 1px solid rgba(99, 102, 241, 0.3);
        font-family: Inter, system-ui, -apple-system, sans-serif;
        font-size: 13px;
        z-index: 2147483647;
        transform: translateY(100px);
        opacity: 0;
        transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.3s ease;
        pointer-events: none;
      }
      .typeswift-notification.typeswift-notif-visible {
        transform: translateY(0);
        opacity: 1;
      }
      .typeswift-notif-icon {
        font-size: 18px;
        flex-shrink: 0;
      }
      .typeswift-notif-text {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .typeswift-notif-text strong {
        color: #a5b4fc;
        font-weight: 600;
        font-size: 13px;
      }
      .typeswift-notif-text span {
        color: #9ca3af;
        font-size: 11px;
      }

      /* Quick Search Overlay */
      .typeswift-quick-search {
        position: fixed;
        inset: 0;
        z-index: 2147483646;
        display: flex;
        align-items: flex-start;
        justify-content: center;
        padding-top: 15vh;
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.2s ease;
      }
      .typeswift-quick-search.typeswift-qs-visible {
        opacity: 1;
        pointer-events: auto;
      }
      .typeswift-qs-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.5);
        backdrop-filter: blur(4px);
      }
      .typeswift-qs-panel {
        position: relative;
        width: 560px;
        max-width: 90vw;
        background: #1e1e2e;
        border-radius: 14px;
        box-shadow: 0 24px 64px rgba(0, 0, 0, 0.5);
        border: 1px solid rgba(99, 102, 241, 0.2);
        overflow: hidden;
        font-family: Inter, system-ui, -apple-system, sans-serif;
        transform: scale(0.95) translateY(-10px);
        transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
      }
      .typeswift-qs-visible .typeswift-qs-panel {
        transform: scale(1) translateY(0);
      }
      .typeswift-qs-header {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 14px 16px;
        border-bottom: 1px solid rgba(255,255,255,0.08);
      }
      .typeswift-qs-icon {
        font-size: 20px;
        flex-shrink: 0;
      }
      .typeswift-qs-input {
        flex: 1;
        background: transparent;
        border: none;
        outline: none;
        color: #e4e4e7;
        font-size: 16px;
        font-family: inherit;
      }
      .typeswift-qs-input::placeholder {
        color: #6b7280;
      }
      .typeswift-qs-kbd {
        background: rgba(255,255,255,0.08);
        color: #9ca3af;
        padding: 3px 8px;
        border-radius: 5px;
        font-size: 11px;
        font-family: inherit;
        border: 1px solid rgba(255,255,255,0.1);
      }
      .typeswift-qs-results {
        max-height: 320px;
        overflow-y: auto;
        scrollbar-width: thin;
        scrollbar-color: rgba(255,255,255,0.1) transparent;
      }
      .typeswift-qs-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 10px 16px;
        cursor: pointer;
        transition: background 0.15s ease;
      }
      .typeswift-qs-item:hover,
      .typeswift-qs-item.typeswift-qs-selected {
        background: rgba(99, 102, 241, 0.15);
      }
      .typeswift-qs-item-left {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-shrink: 0;
      }
      .typeswift-qs-trigger {
        background: rgba(99, 102, 241, 0.2);
        color: #a5b4fc;
        padding: 2px 8px;
        border-radius: 4px;
        font-size: 12px;
        font-family: Menlo, Consolas, monospace;
        white-space: nowrap;
      }
      .typeswift-qs-title {
        color: #e4e4e7;
        font-size: 13px;
        font-weight: 500;
        white-space: nowrap;
      }
      .typeswift-qs-item-right {
        flex: 1;
        min-width: 0;
        text-align: right;
        margin-left: 12px;
      }
      .typeswift-qs-preview {
        color: #6b7280;
        font-size: 12px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        display: block;
      }
      .typeswift-qs-empty {
        padding: 32px;
        text-align: center;
        color: #6b7280;
      }
      .typeswift-qs-empty span {
        font-size: 28px;
        display: block;
        margin-bottom: 8px;
      }
      .typeswift-qs-empty p {
        font-size: 13px;
        margin: 0;
      }
      .typeswift-qs-footer {
        display: flex;
        gap: 16px;
        padding: 10px 16px;
        border-top: 1px solid rgba(255,255,255,0.08);
        color: #6b7280;
        font-size: 11px;
      }

      @media (prefers-color-scheme: light) {
        .typeswift-notification {
          background: #ffffff;
          color: #1f2937;
          border-color: rgba(99, 102, 241, 0.2);
          box-shadow: 0 8px 32px rgba(0,0,0,0.12);
        }
        .typeswift-notif-text strong { color: #6366f1; }
        .typeswift-notif-text span { color: #6b7280; }
        .typeswift-qs-panel {
          background: #ffffff;
          border-color: rgba(0,0,0,0.1);
          box-shadow: 0 24px 64px rgba(0,0,0,0.2);
        }
        .typeswift-qs-header {
          border-color: rgba(0,0,0,0.08);
        }
        .typeswift-qs-input { color: #1f2937; }
        .typeswift-qs-item:hover,
        .typeswift-qs-item.typeswift-qs-selected {
          background: rgba(99, 102, 241, 0.08);
        }
        .typeswift-qs-trigger {
          background: rgba(99, 102, 241, 0.1);
          color: #6366f1;
        }
        .typeswift-qs-title { color: #1f2937; }
        .typeswift-qs-footer {
          border-color: rgba(0,0,0,0.08);
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .typeswift-notification,
        .typeswift-qs-panel,
        .typeswift-quick-search {
          transition: none !important;
        }
      }
    `;

    document.head.appendChild(style);
  }

  /* ── Start ────────────────────────────────────────────────────── */

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
