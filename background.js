// TypeSwift — Background Service Worker
// Handles side panel, context menus, onboarding, snippet sync, and message routing

'use strict';

/* ── Constants ──────────────────────────────────────────────────── */

const STORAGE_KEYS = {
  SNIPPETS: 'typeswift_snippets',
  CATEGORIES: 'typeswift_categories',
  SETTINGS: 'typeswift_settings',
  STATS: 'typeswift_stats'
};

const DEFAULT_CATEGORIES = [
  { id: 'general', name: 'General', icon: '📝', color: '#6366f1' },
  { id: 'email', name: 'Email', icon: '📧', color: '#06b6d4' },
  { id: 'code', name: 'Code', icon: '💻', color: '#f59e0b' },
  { id: 'social', name: 'Social', icon: '💬', color: '#ec4899' }
];

const DEFAULT_SNIPPETS = [
  {
    id: 'snip_welcome_1',
    trigger: '/hello',
    title: 'Friendly Greeting',
    content: 'Hi there! 👋 Hope you\'re having a great {{dayofweek}}!',
    category: 'general',
    description: 'A friendly greeting with the current day',
    tags: ['greeting', 'friendly'],
    useCount: 0,
    createdAt: Date.now(),
    updatedAt: Date.now()
  },
  {
    id: 'snip_welcome_2',
    trigger: '/sig',
    title: 'Email Signature',
    content: 'Best regards,\n{{cursor}}\n\nSent on {{date}} at {{time}}',
    category: 'email',
    description: 'Professional email sign-off with date',
    tags: ['email', 'signature'],
    useCount: 0,
    createdAt: Date.now(),
    updatedAt: Date.now()
  },
  {
    id: 'snip_welcome_3',
    trigger: '/thanks',
    title: 'Thank You Reply',
    content: 'Thank you so much for your message! I really appreciate you taking the time to reach out. I\'ll get back to you by {{tomorrow}}.\n\nBest,\n{{cursor}}',
    category: 'email',
    description: 'Gracious thank-you reply template',
    tags: ['email', 'thank you', 'reply'],
    useCount: 0,
    createdAt: Date.now(),
    updatedAt: Date.now()
  },
  {
    id: 'snip_welcome_4',
    trigger: '/log',
    title: 'Console Log Template',
    content: 'console.log(\'[{{time}}] {{clipboard}}:\', {{clipboard}});',
    category: 'code',
    description: 'Quick console.log with timestamp',
    tags: ['code', 'debug', 'javascript'],
    useCount: 0,
    createdAt: Date.now(),
    updatedAt: Date.now()
  },
  {
    id: 'snip_welcome_5',
    trigger: '/lgtm',
    title: 'Code Review Approval',
    content: 'LGTM! ✅ Clean implementation. Reviewed on {{date}}.',
    category: 'code',
    description: 'Quick code review approval',
    tags: ['code', 'review'],
    useCount: 0,
    createdAt: Date.now(),
    updatedAt: Date.now()
  }
];

const DEFAULT_SETTINGS = {
  triggerPrefix: '/',
  expandOnSpace: true,
  expandOnTab: true,
  expandOnEnter: false,
  caseSensitive: false,
  showNotification: true,
  notificationDuration: 2000,
  soundEnabled: false,
  theme: 'system',
  maxHistory: 100
};

/* ── Installation & Onboarding ──────────────────────────────────── */

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    // Open onboarding page
    chrome.tabs.create({ url: 'onboarding.html' });

    // Initialize default data
    await chrome.storage.local.set({
      [STORAGE_KEYS.SNIPPETS]: DEFAULT_SNIPPETS,
      [STORAGE_KEYS.CATEGORIES]: DEFAULT_CATEGORIES,
      [STORAGE_KEYS.SETTINGS]: DEFAULT_SETTINGS,
      [STORAGE_KEYS.STATS]: {
        totalExpansions: 0,
        totalCharsSaved: 0,
        expansionHistory: [],
        dailyStats: {}
      }
    });
  }

  // Create context menus
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'typeswift-create-snippet',
      title: 'Create snippet from selection',
      contexts: ['selection']
    });

    chrome.contextMenus.create({
      id: 'typeswift-expand-snippet',
      title: 'Insert snippet…',
      contexts: ['editable']
    });
  });
});

/* ── Side Panel Behavior ────────────────────────────────────────── */

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
  .catch((err) => console.error('TypeSwift: setPanelBehavior error:', err));

chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.sidePanel.open({ tabId: tab.id });
  } catch (err) {
    console.error('TypeSwift: Failed to open side panel:', err);
  }
});

/* ── Context Menu Handlers ──────────────────────────────────────── */

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'typeswift-create-snippet' && info.selectionText) {
    try {
      await chrome.sidePanel.open({ tabId: tab.id });
      setTimeout(() => {
        chrome.runtime.sendMessage({
          type: 'CREATE_SNIPPET_FROM_SELECTION',
          text: info.selectionText
        });
      }, 600);
    } catch (err) {
      console.error('TypeSwift: Create snippet error:', err);
    }
  }

  if (info.menuItemId === 'typeswift-expand-snippet') {
    try {
      await chrome.sidePanel.open({ tabId: tab.id });
      setTimeout(() => {
        chrome.runtime.sendMessage({
          type: 'OPEN_SNIPPET_SEARCH'
        });
      }, 600);
    } catch (err) {
      console.error('TypeSwift: Expand snippet error:', err);
    }
  }
});

/* ── Command Handlers ───────────────────────────────────────────── */

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'quick-search') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      try {
        chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE_QUICK_SEARCH' });
      } catch (err) {
        console.error('TypeSwift: Quick search toggle error:', err);
      }
    }
  }
});

/* ── Message Router ─────────────────────────────────────────────── */

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.type) {
    case 'GET_ALL_SNIPPETS':
      handleGetAllSnippets().then(sendResponse);
      return true;

    case 'SAVE_SNIPPET':
      handleSaveSnippet(message.snippet).then(sendResponse);
      return true;

    case 'DELETE_SNIPPET':
      handleDeleteSnippet(message.id).then(sendResponse);
      return true;

    case 'GET_CATEGORIES':
      handleGetCategories().then(sendResponse);
      return true;

    case 'SAVE_CATEGORY':
      handleSaveCategory(message.category).then(sendResponse);
      return true;

    case 'DELETE_CATEGORY':
      handleDeleteCategory(message.id).then(sendResponse);
      return true;

    case 'GET_SETTINGS':
      handleGetSettings().then(sendResponse);
      return true;

    case 'SAVE_SETTINGS':
      handleSaveSettings(message.settings).then(sendResponse);
      return true;

    case 'GET_STATS':
      handleGetStats().then(sendResponse);
      return true;

    case 'RECORD_EXPANSION':
      handleRecordExpansion(message.data).then(sendResponse);
      return true;

    case 'IMPORT_SNIPPETS':
      handleImportSnippets(message.snippets, message.categories).then(sendResponse);
      return true;

    case 'EXPORT_DATA':
      handleExportData().then(sendResponse);
      return true;

    case 'RESET_STATS':
      handleResetStats().then(sendResponse);
      return true;

    case 'GET_EXTENSION_INFO':
      sendResponse({
        version: chrome.runtime.getManifest().version,
        name: chrome.runtime.getManifest().name
      });
      return false;

    case 'SYNC_SNIPPETS_TO_CONTENT':
      broadcastSnippetsToContent();
      sendResponse({ success: true });
      return false;
  }
});

/* ── Data Handlers ──────────────────────────────────────────────── */

async function handleGetAllSnippets() {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.SNIPPETS);
    return { success: true, snippets: result[STORAGE_KEYS.SNIPPETS] || [] };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

async function handleSaveSnippet(snippet) {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.SNIPPETS);
    const snippets = result[STORAGE_KEYS.SNIPPETS] || [];

    const existingIdx = snippets.findIndex(s => s.id === snippet.id);
    if (existingIdx >= 0) {
      snippets[existingIdx] = { ...snippet, updatedAt: Date.now() };
    } else {
      snippet.id = snippet.id || `snip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      snippet.createdAt = snippet.createdAt || Date.now();
      snippet.updatedAt = Date.now();
      snippet.useCount = snippet.useCount || 0;
      snippets.push(snippet);
    }

    await chrome.storage.local.set({ [STORAGE_KEYS.SNIPPETS]: snippets });
    broadcastSnippetsToContent();
    return { success: true, snippet };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

async function handleDeleteSnippet(id) {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.SNIPPETS);
    let snippets = result[STORAGE_KEYS.SNIPPETS] || [];
    snippets = snippets.filter(s => s.id !== id);
    await chrome.storage.local.set({ [STORAGE_KEYS.SNIPPETS]: snippets });
    broadcastSnippetsToContent();
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

async function handleGetCategories() {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.CATEGORIES);
    return { success: true, categories: result[STORAGE_KEYS.CATEGORIES] || DEFAULT_CATEGORIES };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

async function handleSaveCategory(category) {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.CATEGORIES);
    const categories = result[STORAGE_KEYS.CATEGORIES] || [];

    const existingIdx = categories.findIndex(c => c.id === category.id);
    if (existingIdx >= 0) {
      categories[existingIdx] = category;
    } else {
      category.id = category.id || `cat_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      categories.push(category);
    }

    await chrome.storage.local.set({ [STORAGE_KEYS.CATEGORIES]: categories });
    return { success: true, category };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

async function handleDeleteCategory(id) {
  try {
    if (['general', 'email', 'code', 'social'].includes(id)) {
      return { success: false, error: 'Cannot delete default categories' };
    }
    const result = await chrome.storage.local.get(STORAGE_KEYS.CATEGORIES);
    let categories = result[STORAGE_KEYS.CATEGORIES] || [];
    categories = categories.filter(c => c.id !== id);
    await chrome.storage.local.set({ [STORAGE_KEYS.CATEGORIES]: categories });
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

async function handleGetSettings() {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
    return { success: true, settings: { ...DEFAULT_SETTINGS, ...(result[STORAGE_KEYS.SETTINGS] || {}) } };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

async function handleSaveSettings(settings) {
  try {
    await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: settings });
    broadcastSettingsToContent(settings);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

async function handleGetStats() {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.STATS);
    return { success: true, stats: result[STORAGE_KEYS.STATS] || { totalExpansions: 0, totalCharsSaved: 0, expansionHistory: [], dailyStats: {} } };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

async function handleRecordExpansion(data) {
  try {
    const result = await chrome.storage.local.get([STORAGE_KEYS.STATS, STORAGE_KEYS.SNIPPETS]);
    const stats = result[STORAGE_KEYS.STATS] || { totalExpansions: 0, totalCharsSaved: 0, expansionHistory: [], dailyStats: {} };
    const snippets = result[STORAGE_KEYS.SNIPPETS] || [];

    // Update totals
    stats.totalExpansions++;
    stats.totalCharsSaved += (data.charsSaved || 0);

    // Update daily stats
    const today = new Date().toISOString().split('T')[0];
    if (!stats.dailyStats[today]) {
      stats.dailyStats[today] = { expansions: 0, charsSaved: 0 };
    }
    stats.dailyStats[today].expansions++;
    stats.dailyStats[today].charsSaved += (data.charsSaved || 0);

    // Add to history (keep last N)
    stats.expansionHistory.unshift({
      snippetId: data.snippetId,
      trigger: data.trigger,
      title: data.title,
      timestamp: Date.now(),
      charsSaved: data.charsSaved || 0,
      url: data.url || ''
    });

    // Prune history
    const settingsResult = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
    const settings = settingsResult[STORAGE_KEYS.SETTINGS] || DEFAULT_SETTINGS;
    stats.expansionHistory = stats.expansionHistory.slice(0, settings.maxHistory);

    // Prune daily stats older than 90 days
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 90);
    const cutoffStr = cutoff.toISOString().split('T')[0];
    for (const date of Object.keys(stats.dailyStats)) {
      if (date < cutoffStr) delete stats.dailyStats[date];
    }

    // Update snippet use count
    const snippetIdx = snippets.findIndex(s => s.id === data.snippetId);
    if (snippetIdx >= 0) {
      snippets[snippetIdx].useCount = (snippets[snippetIdx].useCount || 0) + 1;
      snippets[snippetIdx].lastUsedAt = Date.now();
    }

    await chrome.storage.local.set({
      [STORAGE_KEYS.STATS]: stats,
      [STORAGE_KEYS.SNIPPETS]: snippets
    });

    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

async function handleImportSnippets(newSnippets, newCategories) {
  try {
    const result = await chrome.storage.local.get([STORAGE_KEYS.SNIPPETS, STORAGE_KEYS.CATEGORIES]);
    let snippets = result[STORAGE_KEYS.SNIPPETS] || [];
    let categories = result[STORAGE_KEYS.CATEGORIES] || [];

    // Merge categories
    if (newCategories && newCategories.length) {
      for (const cat of newCategories) {
        if (!categories.find(c => c.id === cat.id)) {
          categories.push(cat);
        }
      }
    }

    // Merge snippets — skip if same trigger already exists
    let imported = 0;
    let skipped = 0;
    for (const snip of newSnippets) {
      const exists = snippets.find(s => s.trigger === snip.trigger);
      if (exists) {
        skipped++;
      } else {
        snip.id = `snip_import_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        snip.createdAt = Date.now();
        snip.updatedAt = Date.now();
        snip.useCount = 0;
        snippets.push(snip);
        imported++;
      }
    }

    await chrome.storage.local.set({
      [STORAGE_KEYS.SNIPPETS]: snippets,
      [STORAGE_KEYS.CATEGORIES]: categories
    });
    broadcastSnippetsToContent();

    return { success: true, imported, skipped };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

async function handleExportData() {
  try {
    const result = await chrome.storage.local.get([STORAGE_KEYS.SNIPPETS, STORAGE_KEYS.CATEGORIES, STORAGE_KEYS.SETTINGS, STORAGE_KEYS.STATS]);
    return {
      success: true,
      data: {
        version: '1.0.0',
        exportedAt: new Date().toISOString(),
        snippets: result[STORAGE_KEYS.SNIPPETS] || [],
        categories: result[STORAGE_KEYS.CATEGORIES] || [],
        settings: result[STORAGE_KEYS.SETTINGS] || DEFAULT_SETTINGS,
        stats: result[STORAGE_KEYS.STATS] || {}
      }
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

async function handleResetStats() {
  try {
    await chrome.storage.local.set({
      [STORAGE_KEYS.STATS]: {
        totalExpansions: 0,
        totalCharsSaved: 0,
        expansionHistory: [],
        dailyStats: {}
      }
    });
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/* ── Broadcasting ───────────────────────────────────────────────── */

async function broadcastSnippetsToContent() {
  try {
    const result = await chrome.storage.local.get([STORAGE_KEYS.SNIPPETS, STORAGE_KEYS.SETTINGS]);
    const snippets = result[STORAGE_KEYS.SNIPPETS] || [];
    const settings = result[STORAGE_KEYS.SETTINGS] || DEFAULT_SETTINGS;

    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      try {
        chrome.tabs.sendMessage(tab.id, {
          type: 'SNIPPETS_UPDATED',
          snippets,
          settings
        });
      } catch { /* tab might not have content script */ }
    }
  } catch (err) {
    console.error('TypeSwift: Broadcast error:', err);
  }
}

async function broadcastSettingsToContent(settings) {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      try {
        chrome.tabs.sendMessage(tab.id, {
          type: 'SETTINGS_UPDATED',
          settings
        });
      } catch { /* tab might not have content script */ }
    }
  } catch (err) {
    console.error('TypeSwift: Settings broadcast error:', err);
  }
}
