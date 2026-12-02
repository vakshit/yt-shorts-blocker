// ==UserScript==
// @name         Hide YouTube Shorts Everywhere
// @namespace    hide-youtube-shorts
// @version      1.0
// @description  Removes Shorts from the sidebar, homepage (including infinite scroll), search, subscriptions, watch page, channels and notifications, and blocks /shorts/ pages.
// @match        *://www.youtube.com/*
// @match        *://youtube.com/*
// @match        *://m.youtube.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(() => {
  'use strict';

  // ================= SETTINGS =================
  // What happens if a /shorts/... page is opened anyway (shared link, typed URL, new tab):
  //   'home'  -> bounce to the YouTube homepage (strictest)
  //   'watch' -> open the same video in the normal player instead
  const SHORTS_URL_ACTION = 'home';

  // YouTube labels Shorts as "Shorts" in almost every language.
  const SHORTS_LABEL = /^shorts$/i;
  // ============================================

  // ---------- 1. CSS: hides Shorts instantly, including anything loaded later ----------
  // CSS rules apply to new content automatically, so Shorts shelves that appear
  // after scrolling the homepage for a long time are hidden before they paint.
  const SHORT_LINK = 'a[href*="/shorts/"]';
  const HIDE_SELECTORS = [
    // Sidebar: full guide + collapsed mini guide
    'ytd-guide-entry-renderer:has(a[title="Shorts"])',
    'ytd-guide-entry-renderer:has(a[href*="/shorts"])',
    'ytd-mini-guide-entry-renderer[aria-label="Shorts"]',
    'ytd-mini-guide-entry-renderer:has(a[href*="/shorts"])',

    // Shorts shelves (home, subscriptions, search, watch page, history)
    'ytd-reel-shelf-renderer',
    'ytd-rich-shelf-renderer[is-shorts]',
    'ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts])',
    'ytd-rich-section-renderer:has(ytd-reel-shelf-renderer)',
    'ytd-rich-section-renderer:has(ytm-shorts-lockup-view-model)',
    'ytd-rich-section-renderer:has(ytm-shorts-lockup-view-model-v2)',
    'grid-shelf-view-model:has(ytm-shorts-lockup-view-model)',
    'grid-shelf-view-model:has(ytm-shorts-lockup-view-model-v2)',
    'ytm-shorts-lockup-view-model',
    'ytm-shorts-lockup-view-model-v2',

    // Individual Shorts mixed into normal video grids and lists
    `ytd-rich-item-renderer:has(${SHORT_LINK})`,
    `ytd-video-renderer:has(${SHORT_LINK})`,
    `ytd-grid-video-renderer:has(${SHORT_LINK})`,
    `ytd-compact-video-renderer:has(${SHORT_LINK})`,
    `ytd-playlist-video-renderer:has(${SHORT_LINK})`,
    `ytd-playlist-panel-video-renderer:has(${SHORT_LINK})`,
    `yt-lockup-view-model:has(${SHORT_LINK})`,
    'ytd-rich-item-renderer:has([overlay-style="SHORTS"])',
    'ytd-video-renderer:has([overlay-style="SHORTS"])',
    'ytd-grid-video-renderer:has([overlay-style="SHORTS"])',
    'ytd-compact-video-renderer:has([overlay-style="SHORTS"])',

    // Notifications that open a Short
    `ytd-notification-renderer:has(${SHORT_LINK})`,

    // "Shorts" tab on channel pages
    'yt-tab-shape[tab-title="Shorts"]',

    // The Shorts player itself (in case the redirect is a split second late)
    'ytd-shorts',

    // Mobile site (m.youtube.com)
    'ytm-reel-shelf-renderer',
    'ytm-rich-section-renderer:has(ytm-reel-shelf-renderer)',
    'ytm-rich-section-renderer:has(ytm-shorts-lockup-view-model)',
    'ytm-rich-section-renderer:has(ytm-shorts-lockup-view-model-v2)',
    `ytm-rich-item-renderer:has(${SHORT_LINK})`,
    `ytm-video-with-context-renderer:has(${SHORT_LINK})`,
    `ytm-compact-video-renderer:has(${SHORT_LINK})`,
    'ytm-pivot-bar-item-renderer:has(.pivot-shorts)',

    // Anything tagged by the text scanner below
    '[data-shorts-hidden]',
  ];

  // One rule per selector, so if YouTube/the browser rejects one, the rest still work.
  const style = document.createElement('style');
  style.id = 'hide-youtube-shorts';
  style.textContent = HIDE_SELECTORS.map(s => `${s}{display:none!important}`).join('\n');

  function ensureStyle() {
    if (!style.isConnected) (document.head || document.documentElement).appendChild(style);
  }
  ensureStyle();

  // ---------- 2. Text scanner: catches things CSS can't identify by structure ----------
  // Small UI items labelled "Shorts": sidebar entries, filter chips, channel tabs, mobile bottom bar
  const LABELLED_ITEMS = [
    'ytd-guide-entry-renderer',
    'ytd-mini-guide-entry-renderer',
    'yt-chip-cloud-chip-renderer',
    'chip-view-model',
    'yt-tab-shape',
    'tp-yt-paper-tab',
    'ytd-search-filter-renderer',
    'ytm-pivot-bar-item-renderer',
    'ytm-chip-cloud-chip-renderer',
  ].join(',');

  // Shelves/sections whose heading says "Shorts"
  const SHELVES = [
    'ytd-rich-section-renderer',
    'ytd-rich-shelf-renderer',
    'ytd-shelf-renderer',
    'grid-shelf-view-model',
    'ytm-rich-section-renderer',
  ].join(',');
  const SHELF_TITLE = 'h2, #title, .yt-shelf-header-layout__title';

  const clean = s => (s || '').replace(/\s+/g, ' ').trim();

  function looksLikeShorts(el) {
    const link = el.querySelector('a');
    const candidates = [
      el.getAttribute('aria-label'),
      el.getAttribute('title'),
      el.getAttribute('tab-title'),
      link && link.getAttribute('title'),
      el.querySelector('.title, #title, yt-formatted-string, .yt-core-attributed-string')?.textContent,
      el.textContent,
    ];
    return candidates.some(t => SHORTS_LABEL.test(clean(t)));
  }

  // Toggle (not just set) so recycled YouTube elements get un-hidden if their label changes.
  function tag(el, hide) {
    if (hide) {
      if (!el.hasAttribute('data-shorts-hidden')) el.setAttribute('data-shorts-hidden', '');
    } else if (el.hasAttribute('data-shorts-hidden')) {
      el.removeAttribute('data-shorts-hidden');
    }
  }

  function scan() {
    document.querySelectorAll(LABELLED_ITEMS).forEach(el => tag(el, looksLikeShorts(el)));
    document.querySelectorAll(SHELVES).forEach(el => {
      const heading = el.querySelector(SHELF_TITLE);
      tag(el, !!heading && SHORTS_LABEL.test(clean(heading.textContent)));
    });
  }

  // ---------- 3. Block Shorts pages (direct links, new tabs, back button) ----------
  function redirectTargetFor(url) {
    let path;
    try { path = new URL(url, location.origin).pathname; } catch { return null; }

    const shortMatch = path.match(/^\/shorts\/([\w-]+)/);
    if (shortMatch) return SHORTS_URL_ACTION === 'watch' ? `/watch?v=${shortMatch[1]}` : '/';

    const channelTab = path.match(/^(\/(?:@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+))\/shorts\/?$/);
    if (channelTab) return `${channelTab[1]}/videos`;

    return null;
  }

  let redirecting = false;
  function checkUrl() {
    if (redirecting) return;
    const target = redirectTargetFor(location.href);
    if (!target) return;
    redirecting = true;
    document.querySelectorAll('video').forEach(v => { try { v.muted = true; v.pause(); } catch {} });
    location.replace(target);
  }

  // Stop clicks on any Shorts link before YouTube's own router handles them.
  window.addEventListener('click', e => {
    const a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    const target = redirectTargetFor(a.href);
    if (!target) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (target !== '/') location.assign(target); // 'home' mode: just ignore the click
  }, true);

  // ---------- 4. Keep everything applied as YouTube loads more content ----------
  let queued = false;
  function queueScan() {
    if (queued) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      ensureStyle();
      scan();
      checkUrl();
    }, 100);
  }

  new MutationObserver(queueScan).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('yt-navigate-finish', () => { checkUrl(); queueScan(); });
  window.addEventListener('popstate', checkUrl);
  setInterval(checkUrl, 500); // cheap fallback for YouTube's in-page navigation

  checkUrl();
  queueScan();
})();
