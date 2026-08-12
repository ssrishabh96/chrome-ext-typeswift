/**
 * TypeSwift — Engagement Tracker
 * Tracks usage metrics locally via chrome.storage.local.
 * No data is sent externally. All metrics stay on-device.
 */

(() => {
  'use strict';

  const STORAGE_KEY = 'typeswift_engagement';

  function getToday() {
    return new Date().toISOString().split('T')[0];
  }

  async function loadData() {
    try {
      const result = await chrome.storage.local.get(STORAGE_KEY);
      return result[STORAGE_KEY] || { daily: {}, totals: {} };
    } catch {
      return { daily: {}, totals: {} };
    }
  }

  async function saveData(data) {
    try {
      await chrome.storage.local.set({ [STORAGE_KEY]: data });
    } catch (err) {
      console.error('TypeSwift Engagement: Failed to save:', err);
    }
  }

  async function track(event, metadata = {}) {
    const data = await loadData();
    const today = getToday();

    if (!data.daily[today]) {
      data.daily[today] = {};
    }

    const eventKey = metadata.trigger
      ? `${event}_${metadata.trigger}`
      : event;

    data.daily[today][eventKey] = (data.daily[today][eventKey] || 0) + 1;
    data.totals[eventKey] = (data.totals[eventKey] || 0) + 1;

    // Prune daily data older than 30 days
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 30);
    const cutoffStr = cutoff.toISOString().split('T')[0];
    for (const date of Object.keys(data.daily)) {
      if (date < cutoffStr) delete data.daily[date];
    }

    await saveData(data);
  }

  async function getSummary() {
    const data = await loadData();
    const today = getToday();
    return {
      today: data.daily[today] || {},
      totals: data.totals || {},
      daysActive: Object.keys(data.daily).length
    };
  }

  window.EngagementTracker = { track, getSummary };
})();
