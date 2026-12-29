/**
 * js/app.js - Dilci İnce Çekirdek Koordinatör
 * İki bağımsız çalışma alanını yönetir:
 *   - 'auzef'  : AUZEF Yabancı Dil I (klasik ferah 4 sütunlu tablo, 70 soru, 14 dilbilgisi)
 *   - 'studio' : Dil Stüdyosu (22+ dil, dinamik N-sütunlu tablo, web/URL/Bookmarklet, paylaşım)
 * Sıfır boş ekran garantisi: İlk çizim IndexedDB beklenmeden senkron olarak yapılır.
 */
(function (root) {
  'use strict';

  const BUILT_IN_DECKS = [
    {
      id: 'auzef-yd1',
      name: 'AUZEF Yabancı Dil I (Ü1–14)',
      targetLang: 'en-US',
      nativeLang: 'tr-TR',
      description: 'İstanbul Üniversitesi AUZEF Yabancı Dil I — 14 ünite kelime, 70 resmi soru, 14 dilbilgisi özeti',
      isBuiltIn: true,
      hasExam: true,
      hasGrammar: true
    },
    {
      id: 'core-100',
      name: '100 Temel Kelime',
      targetLang: 'en-US',
      nativeLang: 'tr-TR',
      description: 'En sık kullanılan 100 İngilizce kelime',
      isBuiltIn: true,
      hasExam: false,
      hasGrammar: false
    },
    {
      id: 'yds-en',
      name: 'YDS Akademik Kelimeler (2013–2026)',
      targetLang: 'en-US',
      nativeLang: 'tr-TR',
      description: 'YDS çıkmış sınavlardan frekans sıralı akademik kelimeler, şıklar ve phrasal verb’ler',
      isBuiltIn: true,
      hasExam: true,
      hasGrammar: true
    },
    {
      id: 'kpds-en',
      name: 'KPDS Akademik Kelimeler (2006–2012)',
      targetLang: 'en-US',
      nativeLang: 'tr-TR',
      description: 'KPDS çıkmış sınavlardan frekans sıralı akademik kelimeler, şıklar ve phrasal verb’ler',
      isBuiltIn: true,
      hasExam: true,
      hasGrammar: true
    }
  ];

  const state = {
    workspace: 'auzef', // 'auzef' | 'yds' | 'studio'
    ydsSource: 'yds',   // 'yds' | 'kpds' | 'both'
    ydsDataLoaded: false,
    ydsLoadPromise: null,
    ydsCombinedCache: null,
    studioDeckId: 'core-100',
    uiLang: 'tr',
    theme: 'light',
    scope: 'all',
    direction: 't2n',
    activeTab: 'table',
    statusFilter: 'all',
    categoryFilter: 'all',
    searchQuery: '',
    isMeaningsVisible: false,
    isExamplesVisible: false,
    revealedRows: new Set(),

    customDecks: [],
    customWords: [],
    wordOverridesMap: {},
    deckOverridesMap: {},
    progressMap: {},
    answersMap: {},
    examStatsMap: {},
    examSessions: [],
    examStyle: 'practice',
    dailyActivity: null,
    prefetchController: null,
    suppressFlipUntil: 0,

    importGrid: null,
    draftColumns: [],
    editingWordId: null,
    editingWordIsBuiltIn: false,

    flashcard: { filter: 'all', deck: [], index: 0, isFlipped: false },
    quiz: { mode: 'mc', questions: [], index: 0, score: 0, answered: false, missedItems: [], hintStep: 0 },
    exam: {
      mode: 'unit', style: 'practice', questions: [], index: 0, score: 0, answered: false,
      userAnswers: {}, results: [], startedAt: null, durationLimitSec: 0, remainingSec: 0, timerId: null
    },
    deferredInstallPrompt: null
  };

  // ==========================================================================
  // HELPERS & CORE BRIDGE (window.DilciCore)
  // ==========================================================================
  function getAllDecks() {
    return [...BUILT_IN_DECKS, ...state.customDecks];
  }

  function getStudioDecks() {
    return [BUILT_IN_DECKS[1], ...state.customDecks];
  }

  function getDeckById(deckId) {
    return getAllDecks().find(d => d.id === deckId) || BUILT_IN_DECKS[0];
  }

  function getActiveDeckId() {
    if (state.workspace === 'auzef') return 'auzef-yd1';
    if (state.workspace === 'yds') return state.ydsSource === 'kpds' ? 'kpds-en' : 'yds-en';
    if (getStudioDecks().some(d => d.id === state.studioDeckId)) return state.studioDeckId;
    return 'core-100';
  }

  function applyWordOverride(item) {
    const ov = state.wordOverridesMap[item.id];
    if (!ov) return item;
    if (ov.deleted) return null;
    return Object.assign({}, item, ov, { extra: Object.assign({}, item.extra || {}, ov.extra || {}) });
  }

  function getYdsCombinedData() {
    if (state.ydsCombinedCache) return state.ydsCombinedCache;
    const yw = root.YDS_WORDS || [];
    const kw = root.KPDS_WORDS || [];
    const byKey = new Map();
    const catPrio = { 'Phrasal Verb': 3, 'Soru Şıkkı': 2, 'Akademik Metin': 1 };

    function ingest(list) {
      for (const item of list) {
        const key = item.word.toLowerCase();
        if (!byKey.has(key)) {
          byKey.set(key, Object.assign({}, item, {
            freq: item.freq || 0,
            examCount: item.examCount || 1
          }));
        } else {
          const cur = byKey.get(key);
          cur.freq += (item.freq || 0);
          cur.examCount += (item.examCount || 1);
          if ((catPrio[item.category] || 0) > (catPrio[cur.category] || 0)) cur.category = item.category;
          if (!cur.meaning && item.meaning) cur.meaning = item.meaning;
          if (!cur.example && item.example) cur.example = item.example;
        }
      }
    }
    ingest(yw); // YDS ingested first so canonical ID stays yds-w-* when shared
    ingest(kw);

    const merged = Array.from(byKey.values()).sort((a, b) => (b.freq - a.freq) || (b.examCount - a.examCount) || a.word.localeCompare(b.word));
    const packSize = 50;
    const packs = [];
    for (let i = 0; i < merged.length; i += packSize) {
      const chunk = merged.slice(i, i + packSize);
      const u = Math.floor(i / packSize) + 1;
      chunk.forEach(w => { w.unit = u; });
      packs.push({
        unit: u,
        title: u === 1 ? `#1–${chunk.length} En Sık` : `#${i + 1}–${i + chunk.length}`,
        count: chunk.length,
        minFreq: chunk[chunk.length - 1].freq,
        maxFreq: chunk[0].freq
      });
    }
    state.ydsCombinedCache = { packs, words: merged };
    return state.ydsCombinedCache;
  }

  function getActiveYdsPacks() {
    if (!state.ydsDataLoaded) return [];
    if (state.ydsSource === 'yds') return root.YDS_PACKS || [];
    if (state.ydsSource === 'kpds') return root.KPDS_PACKS || [];
    return getYdsCombinedData().packs;
  }

  function getWordsForDeckId(deckId) {
    let raw = [];
    if (deckId === 'auzef-yd1') {
      raw = [...(root.AUZEF_WORDS || []), ...state.customWords.filter(w => w.deckId === 'auzef-yd1')];
    } else if (deckId === 'core-100') {
      raw = [...(root.INITIAL_WORDS || []), ...state.customWords.filter(w => w.deckId === 'core-100')];
    } else if (deckId === 'yds-en') {
      raw = state.ydsSource === 'both' ? getYdsCombinedData().words : (root.YDS_WORDS || []);
    } else if (deckId === 'kpds-en') {
      raw = root.KPDS_WORDS || [];
    } else if (deckId === 'all') {
      raw = [
        ...(root.AUZEF_WORDS || []),
        ...(root.INITIAL_WORDS || []),
        ...(root.YDS_WORDS || []),
        ...(root.KPDS_WORDS || []),
        ...state.customWords
      ];
    } else {
      raw = state.customWords.filter(w => w.deckId === deckId);
    }
    return raw.map(applyWordOverride).filter(Boolean);
  }

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) { resolve(); return; }
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Failed to load ' + src));
      document.head.appendChild(s);
    });
  }

  function ensureYdsDataLoaded() {
    if (state.ydsDataLoaded) return Promise.resolve();
    if (state.ydsLoadPromise) return state.ydsLoadPromise;
    const files = [
      './js/data/yds-words.js',
      './js/data/kpds-words.js',
      './js/data/yds-exam.js',
      './js/data/kpds-exam.js',
      './js/data/yds-grammar.js'
    ];
    state.ydsLoadPromise = Promise.all(files.map(loadScriptOnce)).then(() => {
      state.ydsDataLoaded = true;
      state.ydsCombinedCache = null;
      if (state.workspace === 'yds') {
        renderSelectors();
        refreshActiveTab();
        updateGlobalStats();
      }
    }).catch((err) => {
      console.error('YDS lazy-load error:', err);
      state.ydsLoadPromise = null;
      showToast('YDS / KPDS veri dosyaları yüklenemedi.');
    });
    return state.ydsLoadPromise;
  }

  function getDefaultColumns(direction) {
    const isT2N = direction === 't2n';
    return [
      { key: 'word', label: root.I18N.t('thPromptTarget'), mode: isT2N ? 'visible' : 'verify', speak: true, lang: 'target' },
      { key: 'meaning', label: root.I18N.t('thAnswerNative'), mode: isT2N ? 'verify' : 'visible', speak: false, lang: 'native' },
      { key: 'example', label: root.I18N.t('thExample'), mode: 'hidden', speak: false, lang: 'target' }
    ];
  }

  function getActiveDeckColumns() {
    if (state.workspace === 'auzef' || state.workspace === 'yds') return getDefaultColumns(state.direction);
    const deck = getDeckById(getActiveDeckId());
    const ov = state.deckOverridesMap[deck.id];
    if (ov && Array.isArray(ov.columns) && ov.columns.length > 0) return ov.columns;
    if (Array.isArray(deck.columns) && deck.columns.length > 0) return deck.columns;
    return getDefaultColumns(state.direction);
  }

  function getItemColumnValue(item, colKey) {
    if (!item) return '';
    if (colKey.startsWith('col_')) return (item.extra && item.extra[colKey]) || '';
    return item[colKey] != null ? String(item[colKey]) : '';
  }

  function getColAnswer(wordId, colKey) {
    const newKey = `${wordId}:col:${colKey}`;
    if (state.answersMap[newKey] !== undefined) return state.answersMap[newKey];
    if (colKey === 'meaning' && state.answersMap[`${wordId}:t2n`] !== undefined) return state.answersMap[`${wordId}:t2n`];
    if (colKey === 'word' && state.answersMap[`${wordId}:n2t`] !== undefined) return state.answersMap[`${wordId}:n2t`];
    return '';
  }

  function getActiveLangMeta() {
    const deck = getDeckById(getActiveDeckId());
    return {
      target: root.getLanguage(deck.targetLang || 'en-US'),
      native: root.getLanguage(deck.nativeLang || 'tr-TR')
    };
  }

  function getScopedWords() {
    const deckWords = getWordsForDeckId(getActiveDeckId());
    const sc = state.scope;
    if (sc === 'all') return deckWords;
    if (sc === 'vize') return deckWords.filter(w => w.unit >= 1 && w.unit <= 7);
    if (sc === 'final') return deckWords.filter(w => w.unit >= 8 && w.unit <= 14);
    if (sc.startsWith('unit:')) return deckWords.filter(w => w.unit === Number(sc.slice(5)));
    if (sc.startsWith('cat:')) return deckWords.filter(w => (w.category || '') === sc.slice(4));
    return deckWords;
  }

  function getProgress(wordId) {
    return state.progressMap[wordId] || root.SRS.createEmptyProgress(wordId);
  }

  async function saveReview(wordId, quality) {
    const updated = root.SRS.recordReview(getProgress(wordId), quality);
    state.progressMap[wordId] = updated;
    if (root.DilciDB) root.DilciDB.put('progress', updated);

    state.dailyActivity = root.SRS.updateDailyActivity(state.dailyActivity);
    if (root.DilciDB) root.DilciDB.setMeta('dailyActivity', state.dailyActivity);
    updateGlobalStats();
    return updated;
  }

  function findWordById(id) {
    return getWordsForDeckId('all').find(w => w.id === id) || null;
  }

  function isBuiltInWordId(id) {
    const s = String(id || '');
    return s.startsWith('auzef-') || s.startsWith('core-') || s.startsWith('yds-w-') || s.startsWith('kpds-w-');
  }

  function evaluateColumnValue(val, targetVal, colLangRole) {
    const { target, native } = getActiveLangMeta();
    if (colLangRole === 'native' && native.code.toLowerCase().startsWith('tr')) {
      return root.SemanticSimilarity.evaluate(val, targetVal);
    }
    return root.SemanticSimilarity.evaluateTarget(val, targetVal, colLangRole === 'native' ? native.code : target.code);
  }

  function evaluateAnswer(val, item, direction) {
    const { target } = getActiveLangMeta();
    const deck = item.deckId ? getDeckById(item.deckId) : null;
    if (direction === 't2n') return root.SemanticSimilarity.evaluate(val, item.meaning);
    return root.SemanticSimilarity.evaluateTarget(val, item.word, (deck && deck.targetLang) || target.code || 'en-US');
  }

  function fisherYates(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function getStatusLabel(status) {
    if (status === 'mastered') return root.I18N.t('statusMastered');
    if (status === 'learning') return root.I18N.t('statusLearning');
    return root.I18N.t('statusNew');
  }

  function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  }

  function escapeHtml(text) {
    if (!text) return '';
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  function escapeAttr(text) { return escapeHtml(text); }
  function escapeJsAttr(text) { return escapeHtml(String(text || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'")); }
  function cssEscape(str) { return String(str).replace(/["\\]/g, '\\$&'); }

  let toastTimer = null;
  function showToast(msg) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
  }

  function updateRowDot(wordId, status) {
    const tr = document.querySelector(`#vocabTableBody tr[data-id="${cssEscape(wordId)}"]`);
    if (!tr) return;
    const dot = tr.querySelector('.status-dot');
    if (dot) dot.className = `status-dot dot-${status}`;
  }

  // ==========================================================================
  // INSTANT TWO-PHASE BOOT (Zero Blank-Screen Guarantee!)
  // ==========================================================================
  function safeStorageGet(k, fallback) {
    try { return (typeof localStorage !== 'undefined' && localStorage.getItem(k)) || fallback; } catch (e) { return fallback; }
  }
  function safeStorageSet(k, v) {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(k, String(v)); } catch (e) {}
  }

  document.addEventListener('DOMContentLoaded', () => {
    // Phase A: Synchronous instant render using built-in data (0ms!)
    state.uiLang = safeStorageGet('dilci_lang', 'tr');
    state.theme = safeStorageGet('dilci_theme', 'light');
    state.workspace = ['auzef', 'yds', 'studio'].includes(safeStorageGet('dilci_ws', 'auzef')) ? safeStorageGet('dilci_ws', 'auzef') : 'auzef';
    state.ydsSource = ['yds', 'kpds', 'both'].includes(safeStorageGet('dilci_yds_source', 'yds')) ? safeStorageGet('dilci_yds_source', 'yds') : 'yds';
    state.dailyActivity = root.SRS.normalizeDailyActivity(null);

    applyTheme();
    root.I18N.setLang(state.uiLang);
    root.I18N.apply();
    populateLanguageSelects();
    setupEventListeners();
    if (root.DilciPractice) root.DilciPractice.setupFlashcardSwipe();
    updateWorkspaceUI();
    renderSelectors();
    updateDirectionUI();
    updateColumnToggleButtons();
    if (state.workspace === 'yds') {
      renderYdsLoadingState();
      ensureYdsDataLoaded();
    } else {
      renderTable();
      updateGlobalStats();
    }

    // Phase B: Async hydrate from IndexedDB (never blocks UI, guaranteed ≤2s)
    hydrateFromDB().catch(err => console.error('Hydrate error:', err));
    registerServiceWorker();
  });

  async function hydrateFromDB() {
    await root.DilciDB.openDB();
    await root.DilciDB.migrateLegacyV2();

    const [savedLang, savedTheme, savedWs, savedYdsSource, savedStudioDeck, ttsRate, onlineAudio, voicesByLang, savedActivity] = await Promise.all([
      root.DilciDB.getMeta('uiLang', null),
      root.DilciDB.getMeta('theme', null),
      root.DilciDB.getMeta('workspace', null),
      root.DilciDB.getMeta('ydsSource', null),
      root.DilciDB.getMeta('studioDeckId', 'core-100'),
      root.DilciDB.getMeta('ttsRate', 0.9),
      root.DilciDB.getMeta('onlineAudio', true),
      root.DilciDB.getMeta('ttsVoicesByLang', {}),
      root.DilciDB.getMeta('dailyActivity', null)
    ]);

    if (savedLang) state.uiLang = savedLang;
    if (savedTheme) state.theme = savedTheme;
    if (['auzef', 'yds', 'studio'].includes(savedWs)) state.workspace = savedWs;
    if (['yds', 'kpds', 'both'].includes(savedYdsSource)) state.ydsSource = savedYdsSource;
    state.studioDeckId = savedStudioDeck || 'core-100';
    state.dailyActivity = root.SRS.normalizeDailyActivity(savedActivity);
    root.TTS.configure({ rate: Number(ttsRate) || 0.9, onlineAudio: onlineAudio !== false, voicesByLang: voicesByLang || {} });

    const [decks, words, progressList, answerList, examList, wordOvList, deckOvList, sessionList] = await Promise.all([
      root.DilciDB.getAll('decks'),
      root.DilciDB.getAll('words'),
      root.DilciDB.getAll('progress'),
      root.DilciDB.getAll('answers'),
      root.DilciDB.getAll('examStats'),
      root.DilciDB.getAll('wordOverrides'),
      root.DilciDB.getAll('deckOverrides'),
      root.DilciDB.getAll('examSessions')
    ]);

    state.customDecks = decks || [];
    state.customWords = words || [];
    state.wordOverridesMap = {};
    (wordOvList || []).forEach(o => { state.wordOverridesMap[o.id] = o; });
    state.deckOverridesMap = {};
    (deckOvList || []).forEach(o => { state.deckOverridesMap[o.id] = o; });
    state.examSessions = (sessionList || []).sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0));
    state.progressMap = {};
    (progressList || []).forEach(p => { state.progressMap[p.wordId] = p; });
    state.answersMap = {};
    (answerList || []).forEach(a => { state.answersMap[a.key] = a.value; });
    state.examStatsMap = {};
    (examList || []).forEach(e => { state.examStatsMap[e.questionId] = e; });

    applyTheme();
    root.I18N.setLang(state.uiLang);
    root.I18N.apply();
    const rateSel = document.getElementById('rateSelect');
    if (rateSel) rateSel.value = String(root.TTS.getSettings().rate);
    const onlineToggle = document.getElementById('onlineAudioToggle');
    if (onlineToggle) onlineToggle.checked = root.TTS.getSettings().onlineAudio;

    populateLanguageSelects();
    populateVoiceSelect();
    root.TTS.onVoicesChanged(() => populateVoiceSelect());
    refreshAudioCacheCount();

    updateWorkspaceUI();
    renderSelectors();
    updateDirectionUI();
    updateColumnToggleButtons();
    if (state.workspace === 'yds' && !state.ydsDataLoaded) {
      ensureYdsDataLoaded();
    } else {
      refreshActiveTab();
      updateGlobalStats();
    }

    if (root.DilciStudioImport) root.DilciStudioImport.handleUrlHash();
  }

  function registerServiceWorker() {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        state.deferredInstallPrompt = e;
        const btn = document.getElementById('btnInstallPwa');
        if (btn) btn.classList.remove('hidden');
      });
      window.addEventListener('hashchange', () => {
        if (root.DilciStudioImport) root.DilciStudioImport.handleUrlHash();
      });
    }
  }

  async function installPwa() {
    if (!state.deferredInstallPrompt) return;
    state.deferredInstallPrompt.prompt();
    try { await state.deferredInstallPrompt.userChoice; } catch (e) {}
    state.deferredInstallPrompt = null;
    const btn = document.getElementById('btnInstallPwa');
    if (btn) btn.classList.add('hidden');
  }

  // ==========================================================================
  // WORKSPACE SWITCHING & NAVIGATION
  // ==========================================================================
  function updateWorkspaceUI() {
    const isAuzef = state.workspace === 'auzef';
    const isYds = state.workspace === 'yds';
    const isStudio = state.workspace === 'studio';
    const hasExamGrammar = isAuzef || isYds;

    document.getElementById('wsBtnAuzef')?.classList.toggle('active', isAuzef);
    document.getElementById('wsBtnYds')?.classList.toggle('active', isYds);
    document.getElementById('wsBtnStudio')?.classList.toggle('active', isStudio);

    const sub = document.getElementById('appSubtitleText');
    if (sub) sub.textContent = root.I18N.t(isAuzef ? 'wsAuzefSub' : (isYds ? 'wsYdsSub' : 'wsStudioSub'));

    document.getElementById('ydsSourceWrap')?.classList.toggle('hidden', !isYds);
    const ydsSel = document.getElementById('ydsSourceSelect');
    if (ydsSel && isYds) ydsSel.value = state.ydsSource;

    document.getElementById('deckSelectWrap')?.classList.toggle('hidden', !isStudio);
    document.getElementById('btnColumnsModal')?.classList.toggle('hidden', !isStudio);

    document.getElementById('auzefExamPanel')?.classList.toggle('hidden', !isAuzef);
    document.getElementById('ydsExamPanel')?.classList.toggle('hidden', !isYds);

    const examBtn = document.getElementById('tabBtnExam');
    if (examBtn) examBtn.textContent = root.I18N.t(isYds ? 'tabExamYds' : 'tabExam');
    const gramBtn = document.getElementById('tabBtnGrammar');
    if (gramBtn) gramBtn.textContent = root.I18N.t(isYds ? 'tabGrammarYds' : 'tabGrammar');

    ['tabBtnExam', 'tabBtnGrammar', 'mobTabBtnExam', 'mobTabBtnGrammar'].forEach(id => {
      document.getElementById(id)?.classList.toggle('hidden', !hasExamGrammar);
    });

    if (!hasExamGrammar && (state.activeTab === 'exam' || state.activeTab === 'grammar')) {
      state.activeTab = 'table';
      document.querySelectorAll('.tab-btn, .mob-nav-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-tab') === 'table');
      });
      document.querySelectorAll('.tab-content').forEach(c => {
        c.classList.toggle('active', c.id === 'tab-table');
      });
    }

    // Reset exam passage split class when returning to AUZEF
    if (isAuzef) {
      document.getElementById('examSplitLayout')?.classList.remove('has-passage');
      document.getElementById('examPassageBox')?.classList.add('hidden');
    }
  }

  function renderYdsLoadingState() {
    const tbody = document.getElementById('vocabTableBody');
    if (tbody) tbody.innerHTML = `<tr><td colspan="9" class="yds-loading-card">⏳ ${escapeHtml(root.I18N.t('ydsLoading'))}</td></tr>`;
  }

  function switchWorkspace(ws) {
    const next = ['auzef', 'yds', 'studio'].includes(ws) ? ws : 'auzef';
    if (root.DilciAuzefExam) root.DilciAuzefExam.stopExamTimer();
    if (root.DilciYdsExam) root.DilciYdsExam.stopExamTimer();
    state.workspace = next;
    state.scope = 'all';
    state.categoryFilter = 'all';
    state.revealedRows.clear();
    safeStorageSet('dilci_ws', next);
    if (root.DilciDB) root.DilciDB.setMeta('workspace', next);
    updateWorkspaceUI();
    renderSelectors();
    populateVoiceSelect();
    if (next === 'yds' && !state.ydsDataLoaded) {
      renderYdsLoadingState();
      ensureYdsDataLoaded();
      return;
    }
    refreshActiveTab();
    updateGlobalStats();
  }

  async function onYdsSourceChange(src) {
    const next = ['yds', 'kpds', 'both'].includes(src) ? src : 'yds';
    if (root.DilciYdsExam) root.DilciYdsExam.stopExamTimer();
    state.ydsSource = next;
    state.scope = 'all';
    state.categoryFilter = 'all';
    state.revealedRows.clear();
    safeStorageSet('dilci_yds_source', next);
    if (root.DilciDB) await root.DilciDB.setMeta('ydsSource', next);
    if (!state.ydsDataLoaded) {
      renderYdsLoadingState();
      await ensureYdsDataLoaded();
      return;
    }
    if (state.ydsExam) state.ydsExam.questions = [];
    renderSelectors();
    refreshActiveTab();
    updateGlobalStats();
  }

  function toggleActiveExamHint() {
    if (state.workspace === 'yds' && root.DilciYdsExam) root.DilciYdsExam.toggleHint();
    else if (root.DilciAuzefExam) root.DilciAuzefExam.toggleExamGrammarHint();
  }
  function nextActiveExamQuestion() {
    if (state.workspace === 'yds' && root.DilciYdsExam) root.DilciYdsExam.nextQuestion();
    else if (root.DilciAuzefExam) root.DilciAuzefExam.nextExamQuestion();
  }
  function prevActiveExamQuestion() {
    if (state.workspace === 'yds' && root.DilciYdsExam) root.DilciYdsExam.prevQuestion();
    else if (root.DilciAuzefExam) root.DilciAuzefExam.prevExamQuestion();
  }
  function submitActiveMockExam(auto) {
    if (state.workspace === 'yds' && root.DilciYdsExam) root.DilciYdsExam.submitMockExam(auto);
    else if (root.DilciAuzefExam) root.DilciAuzefExam.submitMockExam(auto);
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.tab-btn, .mob-nav-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tabName);
    });
    document.querySelectorAll('.tab-content').forEach(c => {
      c.classList.toggle('active', c.id === `tab-${tabName}`);
    });
    refreshActiveTab();
    updateGlobalStats();
  }

  function refreshActiveTab() {
    if (state.workspace === 'yds' && !state.ydsDataLoaded) {
      renderYdsLoadingState();
      ensureYdsDataLoaded();
      return;
    }
    if (state.activeTab === 'table') renderTable();
    else if (state.activeTab === 'flashcard' && root.DilciPractice) root.DilciPractice.initFlashcards(state.flashcard.filter);
    else if (state.activeTab === 'quiz' && root.DilciPractice) root.DilciPractice.startQuizFromControls();
    else if (state.activeTab === 'exam') {
      if (state.workspace === 'yds' && root.DilciYdsExam) root.DilciYdsExam.initExamTab();
      else if (root.DilciAuzefExam) root.DilciAuzefExam.initExamTab();
    } else if (state.activeTab === 'grammar') {
      if (state.workspace === 'yds' && root.DilciYdsExam) root.DilciYdsExam.renderGrammarTab();
      else if (root.DilciAuzefExam) root.DilciAuzefExam.renderGrammarTab();
    } else if (state.activeTab === 'stats') renderStatsTab();
  }

  function renderSelectors() {
    const isAuzef = state.workspace === 'auzef';
    const isYds = state.workspace === 'yds';
    const deckSel = document.getElementById('deckSelect');
    if (deckSel && !isAuzef && !isYds) {
      const studioDecks = getStudioDecks();
      deckSel.innerHTML = studioDecks.map(d => {
        const name = d.id === 'core-100' ? root.I18N.t('deckCore') : d.name;
        return `<option value="${escapeAttr(d.id)}">${escapeHtml(name)} (${getWordsForDeckId(d.id).length})</option>`;
      }).join('');
      deckSel.value = getActiveDeckId();
    }

    const { target, native } = getActiveLangMeta();
    const chip = document.getElementById('activeLangChip');
    if (chip) chip.textContent = `${target.flag} ${target.short} → ${native.short}`;

    const scopeSel = document.getElementById('scopeSelect');
    const wrap = document.getElementById('scopeSelectWrap');
    if (!scopeSel || !wrap) return;

    if (isAuzef) {
      wrap.classList.remove('hidden');
      const uPrefix = root.I18N.t('scopeUnitPrefix');
      let html = `<option value="all">${escapeHtml(root.I18N.t('scopeAll'))} (1–14)</option>`;
      html += `<option value="vize">${escapeHtml(root.I18N.t('scopeVize'))}</option>`;
      html += `<option value="final">${escapeHtml(root.I18N.t('scopeFinal'))}</option>`;
      (root.AUZEF_UNITS || []).forEach(u => {
        html += `<option value="unit:${u.unit}">${uPrefix} ${u.unit}: ${escapeHtml(u.title)}</option>`;
      });
      scopeSel.innerHTML = html;
      scopeSel.value = scopeSel.querySelector && !scopeSel.querySelector(`option[value="${state.scope}"]`) ? 'all' : state.scope;
      if (!scopeSel.value) scopeSel.value = 'all';
      state.scope = scopeSel.value;
    } else if (isYds) {
      wrap.classList.remove('hidden');
      const packs = getActiveYdsPacks();
      const pPrefix = root.I18N.t('ydsPackPrefix');
      let html = `<option value="all">${escapeHtml(root.I18N.t('scopeAll'))} (${getWordsForDeckId(getActiveDeckId()).length})</option>`;
      packs.forEach(p => {
        html += `<option value="unit:${p.unit}">${escapeHtml(pPrefix)} ${p.unit}: ${escapeHtml(p.title)} (×${p.minFreq}–${p.maxFreq})</option>`;
      });
      scopeSel.innerHTML = html;
      if (!scopeSel.querySelector || !scopeSel.querySelector(`option[value="${state.scope}"]`)) state.scope = 'all';
      scopeSel.value = state.scope;
    } else {
      const cats = Array.from(new Set(getWordsForDeckId(getActiveDeckId()).map(w => w.category).filter(Boolean)));
      if (cats.length > 1) {
        wrap.classList.remove('hidden');
        scopeSel.innerHTML = `<option value="all">${escapeHtml(root.I18N.t('scopeAll'))}</option>` +
          cats.map(cat => `<option value="cat:${escapeAttr(cat)}">${escapeHtml(cat)}</option>`).join('');
        scopeSel.value = state.scope.startsWith('cat:') ? state.scope : 'all';
        state.scope = scopeSel.value;
      } else {
        wrap.classList.add('hidden');
        state.scope = 'all';
      }
    }
    populateCategoryFilter();
  }

  function populateCategoryFilter() {
    const sel = document.getElementById('categoryFilterSelect');
    if (!sel) return;
    const cats = Array.from(new Set(getScopedWords().map(w => w.category).filter(Boolean)));
    sel.innerHTML = `<option value="all">${escapeHtml(root.I18N.t('categoryAll'))}</option>` +
      cats.map(cat => `<option value="${escapeAttr(cat)}">${escapeHtml(cat)}</option>`).join('');
    sel.value = cats.includes(state.categoryFilter) ? state.categoryFilter : 'all';
    state.categoryFilter = sel.value;
  }

  // ==========================================================================
  // TABLE DISPATCH (Classic for AUZEF, Dynamic N-Col for Studio)
  // ==========================================================================
  function getFilteredTableWords() {
    const q = (state.searchQuery || '').toLowerCase().trim();
    return getScopedWords().filter(item => {
      const prog = getProgress(item.id);
      if (state.statusFilter === 'favorites' && !item.favorite) return false;
      if (state.statusFilter === 'due' && !root.SRS.isDue(prog)) return false;
      if (state.statusFilter !== 'all' && state.statusFilter !== 'due' && state.statusFilter !== 'favorites' && prog.status !== state.statusFilter) return false;
      if (state.categoryFilter !== 'all' && (item.category || '') !== state.categoryFilter) return false;
      if (q) {
        const extraStr = item.extra ? Object.values(item.extra).join(' ') : '';
        const hay = `${item.word} ${item.meaning} ${item.example || ''} ${item.category || ''} ${item.note || ''} ${extraStr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderTable() {
    const rows = getFilteredTableWords();
    if ((state.workspace === 'auzef' || state.workspace === 'yds') && root.DilciTableClassic) {
      root.DilciTableClassic.render(rows);
    } else if (root.DilciTableDynamic) {
      root.DilciTableDynamic.render(rows);
    }
  }

  function onTableFilterChange() {
    state.statusFilter = document.getElementById('statusFilterSelect').value;
    state.categoryFilter = document.getElementById('categoryFilterSelect').value;
    renderTable();
  }

  function onInputKeydown(event, colKey) {
    if (event.key === 'Enter') {
      event.preventDefault();
      const sel = colKey ? `#vocabTableBody .student-input[data-col="${cssEscape(colKey)}"]` : '#vocabTableBody .student-input';
      const inputs = Array.from(document.querySelectorAll(sel));
      const i = inputs.indexOf(event.target);
      if (i !== -1 && i + 1 < inputs.length) inputs[i + 1].focus();
    }
  }

  function toggleRowPeek(wordId) {
    if (state.revealedRows.has(wordId)) state.revealedRows.delete(wordId);
    else state.revealedRows.add(wordId);
    const tr = document.querySelector(`#vocabTableBody tr[data-id="${cssEscape(wordId)}"]`);
    if (!tr) return;
    const rev = state.revealedRows.has(wordId);
    tr.querySelectorAll('[data-cell="meaning"]').forEach(el => {
      el.classList.toggle('cell-revealed', state.isMeaningsVisible || rev);
      el.classList.toggle('cell-masked', !state.isMeaningsVisible && !rev);
    });
    tr.querySelectorAll('[data-cell="example"]').forEach(el => {
      el.classList.toggle('cell-revealed', state.isExamplesVisible || rev);
      el.classList.toggle('cell-masked', !state.isExamplesVisible && !rev);
    });
  }

  function toggleAllMeanings() {
    state.isMeaningsVisible = !state.isMeaningsVisible;
    updateColumnToggleButtons();
    renderTable();
  }

  function toggleAllExamples() {
    state.isExamplesVisible = !state.isExamplesVisible;
    updateColumnToggleButtons();
    renderTable();
  }

  function updateColumnToggleButtons() {
    setText('txtMeaningToggle', root.I18N.t(state.isMeaningsVisible ? 'hideMeanings' : 'showMeanings'));
    setText('txtExampleToggle', root.I18N.t(state.isExamplesVisible ? 'hideExamples' : 'showExamples'));
  }

  function toggleDirection() {
    state.direction = state.direction === 't2n' ? 'n2t' : 't2n';
    updateDirectionUI();
    refreshActiveTab();
  }

  function updateDirectionUI() {
    const label = root.I18N.t(state.direction === 't2n' ? 'dirTargetToNative' : 'dirNativeToTarget');
    ['txtDirection', 'fcDirLabel', 'quizDirLabel'].forEach(id => setText(id, label));
  }

  async function toggleFavorite(wordId) {
    const item = findWordById(wordId);
    if (!item) return;
    const nextFav = !item.favorite;
    if (isBuiltInWordId(wordId)) {
      const ov = Object.assign({ id: wordId }, state.wordOverridesMap[wordId] || {}, { favorite: nextFav });
      state.wordOverridesMap[wordId] = ov;
      await root.DilciDB.put('wordOverrides', ov);
    } else {
      const custom = state.customWords.find(w => w.id === wordId);
      if (custom) {
        custom.favorite = nextFav;
        await root.DilciDB.put('words', custom);
      }
    }
    if (state.activeTab === 'table') renderTable();
    else if (state.activeTab === 'flashcard' && root.DilciPractice) root.DilciPractice.renderCurrentFlashcard();
  }

  async function markWordReview(wordId) {
    const rec = await saveReview(wordId, 'again');
    updateRowDot(wordId, rec.status);
    showToast(root.I18N.t('statusLearning'));
  }

  async function clearAllAnswers() {
    const msg = state.uiLang === 'en' ? 'Clear all typed table answers?' : 'Tablodaki tüm yazılı cevapları temizlemek istiyor musunuz?';
    if (!confirm(msg)) return;
    state.answersMap = {};
    await root.DilciDB.clearStore('answers');
    renderTable();
    showToast(root.I18N.t('toastClearedAnswers'));
  }

  // ==========================================================================
  // THEME, I18N, AUDIO & EVENTS
  // ==========================================================================
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.theme);
    const btn = document.getElementById('btnTheme');
    if (btn) btn.textContent = state.theme === 'dark' ? '☀️' : '🌙';
  }

  async function toggleTheme() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    safeStorageSet('dilci_theme', state.theme);
    if (root.DilciDB) await root.DilciDB.setMeta('theme', state.theme);
  }

  async function toggleUiLang() {
    state.uiLang = state.uiLang === 'tr' ? 'en' : 'tr';
    root.I18N.setLang(state.uiLang);
    root.I18N.apply();
    safeStorageSet('dilci_lang', state.uiLang);
    if (root.DilciDB) await root.DilciDB.setMeta('uiLang', state.uiLang);
    populateLanguageSelects();
    updateWorkspaceUI();
    renderSelectors();
    updateDirectionUI();
    updateColumnToggleButtons();
    if (state.workspace === 'yds' && !state.ydsDataLoaded) {
      ensureYdsDataLoaded();
    } else {
      refreshActiveTab();
      updateGlobalStats();
    }
  }

  function populateLanguageSelects() {
    const opts = (root.LANGUAGES || []).map(l => `<option value="${l.code}">${l.flag} ${escapeHtml(state.uiLang === 'en' ? l.labelEn : l.labelTr)} (${l.code})</option>`).join('');
    ['newDeckTargetLang', 'newDeckNativeLang'].forEach((id, idx) => {
      const el = document.getElementById(id);
      if (el) {
        const prev = el.value || (idx === 0 ? 'de-DE' : 'tr-TR');
        el.innerHTML = opts;
        el.value = prev;
      }
    });
  }

  function populateVoiceSelect() {
    const sel = document.getElementById('voiceSelect');
    if (!sel || !root.TTS) return;
    const { target } = getActiveLangMeta();
    const voices = root.TTS.getVoicesForLang(target.code);
    sel.innerHTML = `<option value="">${escapeHtml(root.I18N.t('audioVoiceAuto'))}</option>` +
      voices.map(v => `<option value="${escapeAttr(v.name)}">${escapeHtml(v.name)} (${escapeHtml(v.lang)})${v.localService ? ' •' : ''}</option>`).join('');
    sel.value = root.TTS.getSettings().voicesByLang[target.code] || '';
  }

  async function refreshAudioCacheCount() {
    if (!root.DilciDB) return;
    setText('audioCacheCount', await root.DilciDB.countAudioCache());
  }

  function toggleAudioPopover(e) {
    if (e) e.stopPropagation();
    const pop = document.getElementById('audioPopover');
    if (pop) {
      pop.classList.toggle('open');
      if (pop.classList.contains('open')) { populateVoiceSelect(); refreshAudioCacheCount(); }
    }
  }

  async function clearAudioCache() {
    await root.DilciDB.clearAudioCache();
    refreshAudioCacheCount();
    showToast(root.I18N.t('toastSaved'));
  }

  async function startAudioPrefetch() {
    if (state.prefetchController) return;
    const words = getScopedWords();
    const { target } = getActiveLangMeta();
    const btnStart = document.getElementById('btnPrefetchAudio');
    const btnCancel = document.getElementById('btnCancelPrefetch');
    const statusEl = document.getElementById('audioPrefetchStatus');

    state.prefetchController = new AbortController();
    if (btnStart) btnStart.disabled = true;
    if (btnCancel) btnCancel.classList.remove('hidden');
    if (statusEl) { statusEl.classList.remove('hidden'); statusEl.textContent = `0 / ${words.length}…`; }

    try {
      const res = await root.TTS.prefetchWords(words, target.code, {
        signal: state.prefetchController.signal,
        onProgress: (p) => { if (statusEl) statusEl.textContent = `${p.done} / ${p.total} • +${p.fetched} • ⚡${p.cached}`; }
      });
      await refreshAudioCacheCount();
      const msg = root.I18N.t('audioPrefetchDone', { fetched: res.fetched, cached: res.cached });
      if (statusEl) statusEl.textContent = msg;
      showToast(msg);
    } finally {
      state.prefetchController = null;
      if (btnStart) btnStart.disabled = false;
      if (btnCancel) btnCancel.classList.add('hidden');
    }
  }

  function cancelAudioPrefetch() {
    if (state.prefetchController) { state.prefetchController.abort(); state.prefetchController = null; }
  }

  function testAudio() {
    const { target } = getActiveLangMeta();
    const samples = { en: 'Hello, welcome to Dilci!', de: 'Hallo, willkommen!', fr: 'Bonjour!', es: '¡Hola!', it: 'Ciao!', ru: 'Привет!', ja: 'こんにちは', ko: '안녕하세요', zh: '你好', ar: 'مرحبا' };
    speakText(samples[target.code.split('-')[0]] || 'Hello', target.code);
  }

  async function speakText(text, langCode) {
    await root.TTS.speak(text, langCode || getActiveLangMeta().target.code, {
      onUnsupported: () => showToast(root.I18N.t('toastNoSpeech'))
    });
    refreshAudioCacheCount();
  }

  function speakWordById(wordId) {
    const item = findWordById(wordId);
    if (!item) return;
    const deck = item.deckId ? getDeckById(item.deckId) : null;
    speakText(item.word, (deck && deck.targetLang) || getActiveLangMeta().target.code);
  }

  function setupEventListeners() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
    });

    const deckSel = document.getElementById('deckSelect');
    if (deckSel) deckSel.addEventListener('change', async (e) => {
      state.studioDeckId = e.target.value;
      state.scope = 'all';
      state.categoryFilter = 'all';
      state.revealedRows.clear();
      if (root.DilciDB) await root.DilciDB.setMeta('studioDeckId', state.studioDeckId);
      renderSelectors();
      populateVoiceSelect();
      refreshActiveTab();
      updateGlobalStats();
    });

    const scopeSel = document.getElementById('scopeSelect');
    if (scopeSel) scopeSel.addEventListener('change', (e) => {
      state.scope = e.target.value;
      state.categoryFilter = 'all';
      state.revealedRows.clear();
      populateCategoryFilter();
      refreshActiveTab();
      updateGlobalStats();
    });

    const searchInp = document.getElementById('searchInput');
    if (searchInp) searchInp.addEventListener('input', (e) => { state.searchQuery = e.target.value || ''; renderTable(); });

    const rateSel = document.getElementById('rateSelect');
    if (rateSel) rateSel.addEventListener('change', async (e) => {
      const rate = Number(e.target.value) || 0.9;
      root.TTS.configure({ rate });
      if (root.DilciDB) await root.DilciDB.setMeta('ttsRate', rate);
    });

    const voiceSel = document.getElementById('voiceSelect');
    if (voiceSel) voiceSel.addEventListener('change', async (e) => {
      const { target } = getActiveLangMeta();
      const map = Object.assign({}, root.TTS.getSettings().voicesByLang);
      map[target.code] = e.target.value;
      root.TTS.configure({ voicesByLang: map });
      if (root.DilciDB) await root.DilciDB.setMeta('ttsVoicesByLang', map);
    });

    const onlineToggle = document.getElementById('onlineAudioToggle');
    if (onlineToggle) onlineToggle.addEventListener('change', async (e) => {
      root.TTS.configure({ onlineAudio: e.target.checked });
      if (root.DilciDB) await root.DilciDB.setMeta('onlineAudio', e.target.checked);
    });

    document.addEventListener('click', (e) => {
      const pop = document.getElementById('audioPopover');
      if (pop && (!e.target.closest || !e.target.closest('.popover-wrap'))) pop.classList.remove('open');
    });

    const importTa = document.getElementById('importInput');
    if (importTa) {
      importTa.addEventListener('paste', (e) => {
        const html = e.clipboardData ? e.clipboardData.getData('text/html') : '';
        if (html && /<table/i.test(html) && root.DilciStudioImport) {
          const grid = root.Importer.parseRawGrid('', html);
          if (grid.rawRows.length > 0) {
            e.preventDefault();
            importTa.value = grid.rawRows.map(r => r.join('\t')).join('\n');
            root.DilciStudioImport.loadImportGrid(grid);
            return;
          }
        }
        setTimeout(() => root.DilciStudioImport && root.DilciStudioImport.runImportPreviewFromTextarea(), 20);
      });
      importTa.addEventListener('input', () => root.DilciStudioImport && root.DilciStudioImport.runImportPreviewFromTextarea());
    }

    const dz = document.getElementById('importDropzone');
    if (dz) {
      dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
      dz.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('dragover');
        const file = e.dataTransfer && e.dataTransfer.files ? e.dataTransfer.files[0] : null;
        if (file && root.DilciStudioImport) root.DilciStudioImport.handleImportFile(file);
      });
    }

    const qt = document.getElementById('quizTypeInput');
    if (qt) qt.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (!root.DilciPractice) return;
        if (state.quiz.answered) root.DilciPractice.nextQuizQuestion();
        else root.DilciPractice.checkTypingQuiz();
      }
    });

    if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (root.DilciStudioImport) { root.DilciStudioImport.closeImportModal(); root.DilciStudioImport.closeWordModal(); }
        if (root.DilciTableDynamic) root.DilciTableDynamic.closeColumnsModal();
        closeShortcutsModal();
        const pop = document.getElementById('audioPopover');
        if (pop) pop.classList.remove('open');
        return;
      }
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (document.getElementById('importModal')?.classList.contains('active')) return;
      if (document.getElementById('shortcutsModal')?.classList.contains('active')) return;
      if (document.getElementById('columnsModal')?.classList.contains('active')) return;
      if (document.getElementById('wordModal')?.classList.contains('active')) return;

      if (e.key === '?' || (e.shiftKey && e.key === '/')) { e.preventDefault(); openShortcutsModal(); return; }
      if (state.activeTab === 'flashcard' && root.DilciPractice) {
        if (e.code === 'Space' || e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); root.DilciPractice.flipFlashcard(); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); root.DilciPractice.nextFlashcard(); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); root.DilciPractice.prevFlashcard(); }
        else if (e.key === '1' || e.key.toLowerCase() === 'z') root.DilciPractice.rateFlashcard('again');
        else if (e.key === '2') root.DilciPractice.rateFlashcard('hard');
        else if (e.key === '3' || e.key.toLowerCase() === 'k') root.DilciPractice.rateFlashcard('good');
      } else if (state.activeTab === 'quiz' && root.DilciPractice) {
        if (state.quiz.mode === 'mc') {
          if (!state.quiz.answered) {
            const idx = ({ '1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3 })[e.key.toLowerCase()];
            if (idx !== undefined) {
              const btns = document.querySelectorAll('#quizOptions .quiz-opt-btn');
              if (btns[idx]) btns[idx].click();
            }
          } else if (e.key === 'Enter') root.DilciPractice.nextQuizQuestion();
        } else if (state.quiz.mode === 'dictation' && e.key.toLowerCase() === 'r') {
          e.preventDefault(); root.DilciPractice.speakDictation(false);
        } else if (state.quiz.answered && e.key === 'Enter') root.DilciPractice.nextQuizQuestion();
      }
    });
  }

  function openShortcutsModal() { document.getElementById('shortcutsModal')?.classList.add('active'); }
  function closeShortcutsModal() { document.getElementById('shortcutsModal')?.classList.remove('active'); }

  // ==========================================================================
  // STATS, DECK MANAGEMENT & BACKUP
  // ==========================================================================
  function updateGlobalStats() {
    const words = getScopedWords();
    let mastered = 0, learning = 0, newCount = 0, due = 0;
    words.forEach(w => {
      const p = getProgress(w.id);
      if (p.status === 'mastered') mastered++;
      else if (p.status === 'learning') learning++;
      else newCount++;
      if (root.SRS.isDue(p)) due++;
    });

    const act = root.SRS.normalizeDailyActivity(state.dailyActivity);
    state.dailyActivity = act;
    setText('globalGoalBadge', `🔥 ${act.todayCount} / ${act.dailyGoal} ${root.I18N.t('dailyGoal')}`);
    setText('globalDueBadge', `⏰ ${due} ${root.I18N.t('dueBadge')}`);
    setText('globalNewCount', `${newCount} ${root.I18N.t('newCount')}`);
    setText('globalLearningCount', `${learning} ${root.I18N.t('learningCount')}`);
    setText('globalMasteredCount', `${mastered} ${root.I18N.t('masteredCount')}`);

    const total = words.length;
    const pct = total ? Math.round((mastered / total) * 100) : 0;
    const fill = document.getElementById('progressFill');
    if (fill) fill.style.width = `${pct}%`;
    setText('progressText', `%${pct} (${mastered}/${total})`);
  }

  function renderStatsTab() {
    const words = getScopedWords();
    let mastered = 0, learning = 0, newCount = 0, due = 0;
    words.forEach(w => {
      const p = getProgress(w.id);
      if (p.status === 'mastered') mastered++;
      else if (p.status === 'learning') learning++;
      else newCount++;
      if (root.SRS.isDue(p)) due++;
    });

    setText('statTotalWords', words.length);
    setText('statMastered', mastered);
    setText('statLearning', learning);
    setText('statDue', due);
    setText('statNew', newCount);
    setText('statStreak', state.dailyActivity ? (state.dailyActivity.streakDays || 0) : 0);

    const isAuzef = state.workspace === 'auzef';
    const isYds = state.workspace === 'yds';
    const weakUnitsSec = document.getElementById('weakUnitsSection');
    const weakUnitsGrid = document.getElementById('weakUnitsGrid');
    const mapSection = document.getElementById('unitMasterySection');
    const mapGrid = document.getElementById('unitMapGrid');
    const mapTitle = mapSection ? mapSection.querySelector('h3') : null;

    if (isAuzef) {
      if (mapTitle) mapTitle.textContent = root.I18N.t('statsUnitMap');
      mapSection?.classList.remove('hidden');
      weakUnitsSec?.classList.remove('hidden');
      const auzefWords = root.AUZEF_WORDS || [];
      const examBank = root.AUZEF_EXAM || [];
      const scores = (root.AUZEF_UNITS || []).map(u => {
        const uw = auzefWords.filter(w => w.unit === u.unit);
        const um = uw.filter(w => getProgress(w.id).status === 'mastered').length;
        const vocabPct = uw.length ? Math.round((um / uw.length) * 100) : 0;
        const uq = examBank.filter(q => q.unit === u.unit);
        const uqAtt = uq.filter(q => state.examStatsMap[q.id]?.attempts > 0).length;
        const uqOk = uq.filter(q => state.examStatsMap[q.id]?.correct > 0 && !state.examStatsMap[q.id].lastWrong).length;
        const examPct = uq.length ? Math.round((uqOk / uq.length) * 100) : 0;
        const combined = uqAtt > 0 ? Math.round(vocabPct * 0.6 + examPct * 0.4) : vocabPct;
        return { u, um, totalW: uw.length, uqOk, totalQ: uq.length, vocabPct, combined };
      });

      if (weakUnitsGrid) {
        const weakest = scores.filter(x => x.combined < 85).sort((a, b) => a.combined - b.combined).slice(0, 3);
        weakUnitsGrid.innerHTML = weakest.length
          ? weakest.map(x => `<div class="weak-unit-card">
              <div class="unit-map-top"><span>${root.I18N.t('scopeUnitPrefix')} ${x.u.unit}: ${escapeHtml(x.u.title)}</span><span class="badge-pill badge-learning">%${x.combined}</span></div>
              <div class="button-group">
                <button type="button" class="btn btn-xs" onclick="window.app.focusUnitAndTab(${x.u.unit}, 'table')">📋 ${escapeHtml(root.I18N.t('statsStudyBtn'))}</button>
                <button type="button" class="btn btn-xs btn-primary" onclick="window.app.focusUnitExam(${x.u.unit})">📝 5 Q</button>
              </div>
            </div>`).join('')
          : `<p class="muted">${escapeHtml(root.I18N.t('statsAllStrong'))}</p>`;
      }

      if (mapGrid) mapGrid.innerHTML = scores.map(x => `<div class="unit-map-card">
        <div class="unit-map-top"><span>${root.I18N.t('scopeUnitPrefix')} ${x.u.unit}: ${escapeHtml(x.u.title)}</span><span class="badge-pill ${x.vocabPct >= 80 ? 'badge-mastered' : 'badge-due'}">%${x.vocabPct}</span></div>
        <div class="progress-bar-bg"><div class="progress-bar-fill" style="width:${x.vocabPct}%"></div></div>
        <div class="unit-map-meta"><span>${x.um}/${x.totalW}</span><span>Sınav: ${x.uqOk}/${x.totalQ}</span><button type="button" class="btn btn-xs" onclick="window.app.focusUnitAndTab(${x.u.unit}, 'table')">${escapeHtml(root.I18N.t('statsStudyBtn'))}</button></div>
      </div>`).join('');
    } else if (isYds && state.ydsDataLoaded && root.DilciYdsExam) {
      if (mapTitle) mapTitle.textContent = root.I18N.t('ydsStatsPackMap');
      mapSection?.classList.remove('hidden');
      weakUnitsSec?.classList.remove('hidden');
      const allW = getWordsForDeckId(getActiveDeckId());
      const packs = getActiveYdsPacks();
      const bank = root.DilciYdsExam.getActiveExamBank();
      const pPrefix = root.I18N.t('ydsPackPrefix');

      const packScores = packs.map(p => {
        const pw = allW.filter(w => w.unit === p.unit);
        const pm = pw.filter(w => getProgress(w.id).status === 'mastered').length;
        const pct = pw.length ? Math.round((pm / pw.length) * 100) : 0;
        return { p, pm, totalW: pw.length, pct };
      });

      if (weakUnitsGrid) {
        const weakest = packScores.filter(x => x.pct < 85).slice(0, 3);
        const secPerf = root.DilciYdsExam.SECTION_ORDER.map(sec => {
          const qs = bank.questions.filter(q => q.section === sec);
          const att = qs.filter(q => state.examStatsMap[q.id]?.attempts > 0);
          const ok = att.filter(q => !state.examStatsMap[q.id]?.lastWrong).length;
          return { sec, total: qs.length, att: att.length, ok };
        }).filter(x => x.total > 0);
        weakUnitsGrid.innerHTML = weakest.map(x => `<div class="weak-unit-card">
            <div class="unit-map-top"><span>${escapeHtml(pPrefix)} ${x.p.unit} (${escapeHtml(x.p.title)})</span><span class="badge-pill badge-learning">%${x.pct}</span></div>
            <div class="button-group">
              <button type="button" class="btn btn-xs" onclick="window.app.focusYdsPackAndTab(${x.p.unit}, 'table')">📋 ${escapeHtml(root.I18N.t('statsStudyBtn'))}</button>
              <button type="button" class="btn btn-xs btn-primary" onclick="window.app.focusYdsPackAndTab(${x.p.unit}, 'flashcard')">🎴</button>
            </div>
          </div>`).join('') +
          `<div class="weak-unit-card" style="grid-column: 1 / -1; background: var(--surface); border-color: var(--border);">
            <div class="unit-map-top"><span><strong>${escapeHtml(root.I18N.t('ydsStatsSectionPerf'))}</strong></span></div>
            <div class="breakdown-grid">${secPerf.map(sp => `<div class="breakdown-item"><span>${escapeHtml(root.DilciYdsExam.sectionLabel(sp.sec))}</span><strong>${sp.att ? `${sp.ok}/${sp.att}` : `0/${sp.total}`}</strong></div>`).join('')}</div>
          </div>`;
      }

      if (mapGrid) {
        mapGrid.innerHTML = packScores.slice(0, 18).map(x => `<div class="unit-map-card">
          <div class="unit-map-top"><span>${escapeHtml(pPrefix)} ${x.p.unit}: ${escapeHtml(x.p.title)}</span><span class="badge-pill ${x.pct >= 80 ? 'badge-mastered' : 'badge-due'}">%${x.pct}</span></div>
          <div class="progress-bar-bg"><div class="progress-bar-fill" style="width:${x.pct}%"></div></div>
          <div class="unit-map-meta"><span>${x.pm}/${x.totalW}</span><span>×${x.p.minFreq}–${x.p.maxFreq}</span><button type="button" class="btn btn-xs" onclick="window.app.focusYdsPackAndTab(${x.p.unit}, 'table')">${escapeHtml(root.I18N.t('statsStudyBtn'))}</button></div>
        </div>`).join('');
      }
    } else {
      mapSection?.classList.add('hidden');
      weakUnitsSec?.classList.add('hidden');
    }

    const weak = getWordsForDeckId(getActiveDeckId())
      .map(w => ({ word: w, prog: getProgress(w.id) }))
      .filter(x => (x.prog.wrongCount || 0) > 0)
      .sort((a, b) => b.prog.wrongCount - a.prog.wrongCount).slice(0, 15);
    const weakEl = document.getElementById('weakWordsList');
    if (weakEl) weakEl.innerHTML = weak.length
      ? weak.map(x => `<div class="weak-item"><span><strong>${escapeHtml(x.word.word)}</strong> — ${escapeHtml(x.word.meaning)}</span><span class="badge-pill badge-new">×${x.prog.wrongCount}</span></div>`).join('')
      : `<p class="muted">${escapeHtml(root.I18N.t('statsNoWeak'))}</p>`;

    const decksEl = document.getElementById('decksList');
    if (decksEl) decksEl.innerHTML = getAllDecks().map(d => {
      const lang = root.getLanguage(d.targetLang || 'en-US');
      const count = getWordsForDeckId(d.id).length;
      const safeId = escapeAttr(d.id);
      const name = d.id === 'auzef-yd1' ? root.I18N.t('deckAuzef') : (d.id === 'core-100' ? root.I18N.t('deckCore') : d.name);
      return `<div class="deck-item">
        <div class="deck-item-info"><strong>${lang.flag} ${escapeHtml(name)}</strong><span>${count} • ${escapeHtml(d.targetLang)} → ${escapeHtml(d.nativeLang)}</span></div>
        <div class="button-group">
          <button type="button" class="btn btn-xs" title="${escapeAttr(root.I18N.t('btnShareDeck'))}" onclick="window.app.shareDeckById('${safeId}', false)">🔗</button>
          <button type="button" class="btn btn-xs btn-primary" onclick="window.app.selectDeck('${safeId}')">${escapeHtml(root.I18N.t('statsStudyBtn'))}</button>
          ${!d.isBuiltIn ? `<button type="button" class="btn btn-xs btn-danger" onclick="window.app.deleteDeck('${safeId}')">${escapeHtml(root.I18N.t('statsDeleteBtn'))}</button>` : ''}
        </div>
      </div>`;
    }).join('');
  }

  async function selectDeck(deckId) {
    if (deckId === 'auzef-yd1') {
      switchWorkspace('auzef');
    } else if (deckId === 'yds-en') {
      state.ydsSource = 'yds';
      switchWorkspace('yds');
    } else if (deckId === 'kpds-en') {
      state.ydsSource = 'kpds';
      switchWorkspace('yds');
    } else {
      state.studioDeckId = deckId;
      if (root.DilciDB) await root.DilciDB.setMeta('studioDeckId', deckId);
      switchWorkspace('studio');
    }
    switchTab('table');
  }

  async function deleteDeck(deckId) {
    const msg = state.uiLang === 'en' ? 'Delete this deck and all its words?' : 'Bu desteyi ve içindeki tüm kelimeleri silmek istiyor musunuz?';
    if (!confirm(msg)) return;
    await root.DilciDB.deleteDeckWithWords(deckId);
    state.customDecks = state.customDecks.filter(d => d.id !== deckId);
    state.customWords = state.customWords.filter(w => w.deckId !== deckId);
    if (state.studioDeckId === deckId) state.studioDeckId = 'core-100';
    renderSelectors();
    renderStatsTab();
    updateGlobalStats();
  }

  function practiceWeakWords() {
    const weak = getWordsForDeckId(getActiveDeckId()).filter(w => (getProgress(w.id).wrongCount || 0) > 0 || getProgress(w.id).status === 'learning');
    if (weak.length === 0) { showToast(root.I18N.t('statsNoWeak')); return; }
    switchTab('flashcard');
    if (root.DilciPractice) root.DilciPractice.initFlashcards('all', weak);
  }

  async function exportFullBackup() {
    const data = await root.DilciDB.exportBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dilci-backup-${root.SRS.getTodayDateStr()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(root.I18N.t('toastBackupExported'));
  }

  async function importFullBackupFile(inputEl) {
    const file = inputEl.files && inputEl.files[0];
    if (!file) return;
    try {
      await root.DilciDB.importBackup(JSON.parse(await file.text()));
      showToast(root.I18N.t('toastBackupRestored'));
      setTimeout(() => location.reload(), 600);
    } catch (e) {
      showToast(root.I18N.t('toastInvalidBackup'));
    }
    inputEl.value = '';
  }

  async function resetAllProgress() {
    const msg = state.uiLang === 'en' ? 'Reset all learning progress and exam stats? (Custom decks are kept)' : 'Tüm öğrenme ilerlemesi ve sınav istatistikleri sıfırlansın mı? (Özel desteler korunur)';
    if (!confirm(msg)) return;
    state.progressMap = {}; state.examStatsMap = {}; state.answersMap = {}; state.examSessions = [];
    state.dailyActivity = root.SRS.createEmptyDailyActivity();
    await Promise.all([
      root.DilciDB.clearStore('progress'),
      root.DilciDB.clearStore('examStats'),
      root.DilciDB.clearStore('examSessions'),
      root.DilciDB.clearStore('answers'),
      root.DilciDB.setMeta('dailyActivity', state.dailyActivity)
    ]);
    refreshActiveTab();
    updateGlobalStats();
  }

  // Expose internal core bridge for js/modules/*.js
  root.DilciCore = {
    state, getAllDecks, getDeckById, getActiveDeckId, getWordsForDeckId, getActiveDeckColumns,
    getItemColumnValue, getColAnswer, getActiveLangMeta, getScopedWords, getProgress, saveReview,
    findWordById, isBuiltInWordId, evaluateColumnValue, evaluateAnswer, fisherYates, getStatusLabel,
    setText, escapeHtml, escapeAttr, escapeJsAttr, cssEscape, showToast, updateRowDot,
    renderSelectors, updateWorkspaceUI, refreshActiveTab, updateGlobalStats, switchTab, switchWorkspace,
    speakText, speakWordById, toggleFavorite
  };

  // Expose unified public UI API (delegating cleanly to modules)
  root.app = {
    installPwa, toggleTheme, toggleUiLang, toggleAudioPopover, clearAudioCache, testAudio,
    startAudioPrefetch, cancelAudioPrefetch, speakText, speakWordById,
    switchWorkspace, switchTab, toggleDirection,
    onTableFilterChange, onInputKeydown, toggleRowPeek, toggleAllMeanings, toggleAllExamples,
    toggleFavorite, markWordReview, clearAllAnswers,
    onTableInput: (el, id) => root.DilciTableClassic && root.DilciTableClassic.onInput(el, id),
    onTableColInput: (el, id, col, lang) => root.DilciTableDynamic && root.DilciTableDynamic.onColInput(el, id, col, lang),
    openColumnsModal: () => root.DilciTableDynamic && root.DilciTableDynamic.openColumnsModal(),
    closeColumnsModal: () => root.DilciTableDynamic && root.DilciTableDynamic.closeColumnsModal(),
    updateDraftColumn: (i, f, v) => root.DilciTableDynamic && root.DilciTableDynamic.updateDraftColumn(i, f, v),
    addDraftColumn: () => root.DilciTableDynamic && root.DilciTableDynamic.addDraftColumn(),
    moveDraftColumn: (i, d) => root.DilciTableDynamic && root.DilciTableDynamic.moveDraftColumn(i, d),
    removeDraftColumn: (i) => root.DilciTableDynamic && root.DilciTableDynamic.removeDraftColumn(i),
    resetDeckColumns: () => root.DilciTableDynamic && root.DilciTableDynamic.resetDeckColumns(),
    saveDeckColumns: () => root.DilciTableDynamic && root.DilciTableDynamic.saveDeckColumns(),
    initFlashcards: (f, d) => root.DilciPractice && root.DilciPractice.initFlashcards(f, d),
    shuffleFlashcards: () => root.DilciPractice && root.DilciPractice.shuffleFlashcards(),
    flipFlashcard: () => root.DilciPractice && root.DilciPractice.flipFlashcard(),
    nextFlashcard: () => root.DilciPractice && root.DilciPractice.nextFlashcard(),
    prevFlashcard: () => root.DilciPractice && root.DilciPractice.prevFlashcard(),
    speakCurrentFlashcard: (s) => root.DilciPractice && root.DilciPractice.speakCurrentFlashcard(s),
    rateFlashcard: (q) => root.DilciPractice && root.DilciPractice.rateFlashcard(q),
    toggleFlashcardFavorite: () => root.DilciPractice && root.DilciPractice.toggleFlashcardFavorite(),
    startQuizFromControls: () => root.DilciPractice && root.DilciPractice.startQuizFromControls(),
    speakQuizPrompt: () => root.DilciPractice && root.DilciPractice.speakQuizPrompt(),
    speakDictation: (s) => root.DilciPractice && root.DilciPractice.speakDictation(s),
    revealQuizHint: () => root.DilciPractice && root.DilciPractice.revealQuizHint(),
    checkTypingQuiz: () => root.DilciPractice && root.DilciPractice.checkTypingQuiz(),
    nextQuizQuestion: () => root.DilciPractice && root.DilciPractice.nextQuizQuestion(),
    retryMissedQuiz: () => root.DilciPractice && root.DilciPractice.retryMissedQuiz(),
    setExamStyle: (s) => root.DilciAuzefExam && root.DilciAuzefExam.setExamStyle(s),
    startExam: (m, u) => root.DilciAuzefExam && root.DilciAuzefExam.startExam(m, u),
    toggleExamGrammarHint: () => root.DilciAuzefExam && root.DilciAuzefExam.toggleExamGrammarHint(),
    jumpToExamQuestion: (i) => root.DilciAuzefExam && root.DilciAuzefExam.jumpToExamQuestion(i),
    prevExamQuestion: () => root.DilciAuzefExam && root.DilciAuzefExam.prevExamQuestion(),
    nextExamQuestion: () => root.DilciAuzefExam && root.DilciAuzefExam.nextExamQuestion(),
    submitMockExam: (a) => root.DilciAuzefExam && root.DilciAuzefExam.submitMockExam(a),
    focusUnitAndTab: (u, t) => root.DilciAuzefExam && root.DilciAuzefExam.focusUnitAndTab(u, t),
    focusUnitExam: (u) => root.DilciAuzefExam && root.DilciAuzefExam.focusUnitExam(u),
    onYdsSourceChange,
    setYdsExamStyle: (s) => root.DilciYdsExam && root.DilciYdsExam.setExamStyle(s),
    startYdsExam: (m, p) => root.DilciYdsExam && root.DilciYdsExam.startExam(m, p),
    toggleYdsPassage: () => root.DilciYdsExam && root.DilciYdsExam.togglePassage(),
    jumpToYdsExamQuestion: (i) => root.DilciYdsExam && root.DilciYdsExam.jumpToQuestion(i),
    focusYdsPackAndTab: (p, t) => root.DilciYdsExam && root.DilciYdsExam.focusPackAndTab(p, t),
    focusYdsSectionExam: (s) => root.DilciYdsExam && root.DilciYdsExam.focusSectionExam(s),
    toggleActiveExamHint, nextActiveExamQuestion, prevActiveExamQuestion, submitActiveMockExam,
    openImportModal: (f) => root.DilciStudioImport && root.DilciStudioImport.openImportModal(f),
    closeImportModal: () => root.DilciStudioImport && root.DilciStudioImport.closeImportModal(),
    onImportDestChange: () => root.DilciStudioImport && root.DilciStudioImport.onImportDestChange(),
    handleImportFile: (f) => root.DilciStudioImport && root.DilciStudioImport.handleImportFile(f),
    onImportColChange: (i, f, v) => root.DilciStudioImport && root.DilciStudioImport.onImportColChange(i, f, v),
    onImportOptionChange: () => root.DilciStudioImport && root.DilciStudioImport.onImportOptionChange(),
    excludeImportRow: (i) => root.DilciStudioImport && root.DilciStudioImport.excludeImportRow(i),
    swapImportPreview: () => root.DilciStudioImport && root.DilciStudioImport.swapImportPreview(),
    saveImportData: () => root.DilciStudioImport && root.DilciStudioImport.saveImportData(),
    shareActiveDeck: () => root.DilciStudioImport && root.DilciStudioImport.shareActiveDeck(),
    shareDeckById: (id, sc) => root.DilciStudioImport && root.DilciStudioImport.shareDeckById(id, sc),
    fetchImportUrl: () => root.DilciStudioImport && root.DilciStudioImport.fetchImportUrl(),
    copyBookmarkletCode: () => root.DilciStudioImport && root.DilciStudioImport.copyBookmarkletCode(),
    openWordModal: (id) => root.DilciStudioImport && root.DilciStudioImport.openWordModal(id),
    closeWordModal: () => root.DilciStudioImport && root.DilciStudioImport.closeWordModal(),
    saveWordModal: () => root.DilciStudioImport && root.DilciStudioImport.saveWordModal(),
    deleteEditingWord: () => root.DilciStudioImport && root.DilciStudioImport.deleteEditingWord(),
    resetEditingWordOverride: () => root.DilciStudioImport && root.DilciStudioImport.resetEditingWordOverride(),
    openShortcutsModal, closeShortcutsModal,
    selectDeck, deleteDeck, practiceWeakWords, exportFullBackup, importFullBackupFile, resetAllProgress
  };
}(typeof self !== 'undefined' ? self : this));
