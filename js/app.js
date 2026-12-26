/**
 * js/app.js - Dilci Ana Uygulama Motoru
 * Çok dilli deste yönetimi, IndexedDB/SRS, Hibrit TTS, Akıllı Tablo (Blur mask),
 * 3D Flashcard, Kelime Quizi (Çoktan seçmeli + Yazarak), Resmi AUZEF Ünite Sınavı,
 * Dilbilgisi Özetleri, İstatistik Haritası ve Akıllı İçe Aktarma.
 */
(function () {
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
    }
  ];

  const state = {
    uiLang: 'tr',
    theme: 'light',
    activeDeckId: 'auzef-yd1',
    scope: 'all', // 'all' | 'vize' | 'final' | 'unit:N' | 'cat:NAME'
    direction: 't2n', // 't2n' (Hedef -> Anadil) | 'n2t' (Anadil -> Hedef)
    activeTab: 'table',
    statusFilter: 'all',
    categoryFilter: 'all',
    searchQuery: '',
    isMeaningsVisible: false,
    isExamplesVisible: false,
    revealedRows: new Set(),

    customDecks: [],
    customWords: [],
    wordOverridesMap: {}, // wordId -> override object
    deckOverridesMap: {}, // deckId -> { id, columns }
    progressMap: {}, // wordId -> progress object
    answersMap: {},  // `${wordId}:col:${key}` or legacy `${wordId}:${dir}` -> string
    examStatsMap: {}, // questionId -> stats object
    examSessions: [], // recent completed mock/practice sessions
    examStyle: 'practice', // 'practice' | 'mock'
    dailyActivity: null,
    prefetchController: null,
    suppressFlipUntil: 0,

    importGrid: null, // { format, hasHeader, headers, rawRows, columnConfigs, excludedRows: Set }
    draftColumns: [],
    editingWordId: null,
    editingWordIsBuiltIn: false,

    flashcard: {
      filter: 'all',
      deck: [],
      index: 0,
      isFlipped: false
    },

    quiz: {
      mode: 'mc',
      questions: [],
      index: 0,
      score: 0,
      answered: false,
      missedItems: [],
      hintStep: 0
    },

    exam: {
      mode: 'unit',
      style: 'practice',
      questions: [],
      index: 0,
      score: 0,
      answered: false,
      userAnswers: {},
      results: [], // { question, correct }
      wrongIds: [],
      startedAt: null,
      durationLimitSec: 0,
      remainingSec: 0,
      timerId: null
    },

    importPreviewRows: [],
    deferredInstallPrompt: null
  };

  // ==========================================================================
  // INITIALIZATION
  // ==========================================================================
  document.addEventListener('DOMContentLoaded', () => {
    initApp().catch(err => console.error('Init error:', err));
  });

  async function initApp() {
    await window.DilciDB.openDB();
    await window.DilciDB.migrateLegacyV2();

    // Load settings
    state.uiLang = await window.DilciDB.getMeta('uiLang', 'tr');
    state.theme = await window.DilciDB.getMeta('theme', 'light');
    state.activeDeckId = await window.DilciDB.getMeta('activeDeckId', 'auzef-yd1');
    const ttsRate = await window.DilciDB.getMeta('ttsRate', 0.9);
    const onlineAudio = await window.DilciDB.getMeta('onlineAudio', true);
    const voicesByLang = await window.DilciDB.getMeta('ttsVoicesByLang', {});
    const savedActivity = await window.DilciDB.getMeta('dailyActivity', null);
    state.dailyActivity = window.SRS.normalizeDailyActivity(savedActivity);

    window.TTS.configure({ rate: Number(ttsRate) || 0.9, onlineAudio: onlineAudio !== false, voicesByLang: voicesByLang || {} });

    // Load data stores
    const [decks, words, progressList, answerList, examList, wordOvList, deckOvList, sessionList] = await Promise.all([
      window.DilciDB.getAll('decks'),
      window.DilciDB.getAll('words'),
      window.DilciDB.getAll('progress'),
      window.DilciDB.getAll('answers'),
      window.DilciDB.getAll('examStats'),
      window.DilciDB.getAll('wordOverrides'),
      window.DilciDB.getAll('deckOverrides'),
      window.DilciDB.getAll('examSessions')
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

    // Validate activeDeckId
    if (state.activeDeckId !== 'all' && !getAllDecks().some(d => d.id === state.activeDeckId)) {
      state.activeDeckId = 'auzef-yd1';
    }

    // Apply theme & i18n
    applyTheme();
    window.I18N.setLang(state.uiLang);
    window.I18N.apply();

    // Sync audio UI
    const rateSel = document.getElementById('rateSelect');
    if (rateSel) rateSel.value = String(window.TTS.getSettings().rate);
    const onlineToggle = document.getElementById('onlineAudioToggle');
    if (onlineToggle) onlineToggle.checked = window.TTS.getSettings().onlineAudio;
    populateLanguageSelects();
    populateVoiceSelect();
    window.TTS.onVoicesChanged(() => populateVoiceSelect());
    refreshAudioCacheCount();

    setupEventListeners();
    setupFlashcardSwipe();
    registerServiceWorker();

    renderSelectors();
    updateContextTabVisibility();
    updateDirectionUI();
    updateColumnToggleButtons();
    renderTable();
    updateGlobalStats();
    window.addEventListener('hashchange', () => handleUrlHash());
    handleUrlHash();
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      const btn = document.getElementById('btnInstallPwa');
      if (btn) btn.classList.remove('hidden');
    });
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
  // DATA HELPERS
  // ==========================================================================
  function getAllDecks() {
    return [...BUILT_IN_DECKS, ...state.customDecks];
  }

  function getDeckById(deckId) {
    return getAllDecks().find(d => d.id === deckId) || BUILT_IN_DECKS[0];
  }

  function applyWordOverride(item) {
    const ov = state.wordOverridesMap[item.id];
    if (!ov) return item;
    if (ov.deleted) return null;
    return Object.assign({}, item, ov, {
      extra: Object.assign({}, item.extra || {}, ov.extra || {})
    });
  }

  function getWordsForDeckId(deckId) {
    let raw = [];
    if (deckId === 'auzef-yd1') {
      const custom = state.customWords.filter(w => w.deckId === 'auzef-yd1');
      raw = [...(window.AUZEF_WORDS || []), ...custom];
    } else if (deckId === 'core-100') {
      const custom = state.customWords.filter(w => w.deckId === 'core-100');
      raw = [...(window.INITIAL_WORDS || []), ...custom];
    } else if (deckId === 'all') {
      raw = [...(window.AUZEF_WORDS || []), ...(window.INITIAL_WORDS || []), ...state.customWords];
    } else {
      raw = state.customWords.filter(w => w.deckId === deckId);
    }
    return raw.map(applyWordOverride).filter(Boolean);
  }

  function getDefaultColumns(direction) {
    const isT2N = direction === 't2n';
    return [
      { key: 'word', label: window.I18N.t('thPromptTarget'), mode: isT2N ? 'visible' : 'verify', speak: true, lang: 'target' },
      { key: 'meaning', label: window.I18N.t('thAnswerNative'), mode: isT2N ? 'verify' : 'visible', speak: false, lang: 'native' },
      { key: 'example', label: window.I18N.t('thExample'), mode: 'hidden', speak: false, lang: 'target' }
    ];
  }

  function getActiveDeckColumns() {
    if (state.activeDeckId === 'all') return getDefaultColumns(state.direction);
    const deck = getDeckById(state.activeDeckId);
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
    const deck = state.activeDeckId === 'all' ? BUILT_IN_DECKS[0] : getDeckById(state.activeDeckId);
    const target = window.getLanguage(deck.targetLang || 'en-US');
    const native = window.getLanguage(deck.nativeLang || 'tr-TR');
    return { target, native };
  }

  function getScopedWords() {
    const deckWords = getWordsForDeckId(state.activeDeckId);
    const sc = state.scope;
    if (sc === 'all') return deckWords;
    if (sc === 'vize') return deckWords.filter(w => w.unit >= 1 && w.unit <= 7);
    if (sc === 'final') return deckWords.filter(w => w.unit >= 8 && w.unit <= 14);
    if (sc.startsWith('unit:')) {
      const u = Number(sc.slice(5));
      return deckWords.filter(w => w.unit === u);
    }
    if (sc.startsWith('cat:')) {
      const cat = sc.slice(4);
      return deckWords.filter(w => (w.category || '') === cat);
    }
    return deckWords;
  }

  function getProgress(wordId) {
    return state.progressMap[wordId] || window.SRS.createEmptyProgress(wordId);
  }

  async function saveReview(wordId, quality) {
    const updated = window.SRS.recordReview(getProgress(wordId), quality);
    state.progressMap[wordId] = updated;
    await window.DilciDB.put('progress', updated);

    state.dailyActivity = window.SRS.updateDailyActivity(state.dailyActivity);
    await window.DilciDB.setMeta('dailyActivity', state.dailyActivity);
    updateGlobalStats();
    return updated;
  }

  function hasExamPack() {
    return state.activeDeckId === 'auzef-yd1' || state.activeDeckId === 'all';
  }

  function fisherYates(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ==========================================================================
  // EVENT LISTENERS & NAVIGATION
  // ==========================================================================
  function setupEventListeners() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
    });

    document.getElementById('deckSelect').addEventListener('change', async (e) => {
      state.activeDeckId = e.target.value;
      state.scope = 'all';
      state.categoryFilter = 'all';
      state.revealedRows.clear();
      await window.DilciDB.setMeta('activeDeckId', state.activeDeckId);
      renderSelectors();
      updateContextTabVisibility();
      populateVoiceSelect();
      refreshActiveTab();
      updateGlobalStats();
    });

    document.getElementById('scopeSelect').addEventListener('change', (e) => {
      state.scope = e.target.value;
      state.categoryFilter = 'all';
      state.revealedRows.clear();
      populateCategoryFilter();
      refreshActiveTab();
      updateGlobalStats();
    });

    document.getElementById('searchInput').addEventListener('input', (e) => {
      state.searchQuery = e.target.value || '';
      renderTable();
    });

    // Audio controls
    document.getElementById('rateSelect').addEventListener('change', async (e) => {
      const rate = Number(e.target.value) || 0.9;
      window.TTS.configure({ rate });
      await window.DilciDB.setMeta('ttsRate', rate);
    });

    document.getElementById('voiceSelect').addEventListener('change', async (e) => {
      const { target } = getActiveLangMeta();
      const map = Object.assign({}, window.TTS.getSettings().voicesByLang);
      map[target.code] = e.target.value;
      window.TTS.configure({ voicesByLang: map });
      await window.DilciDB.setMeta('ttsVoicesByLang', map);
    });

    document.getElementById('onlineAudioToggle').addEventListener('change', async (e) => {
      window.TTS.configure({ onlineAudio: e.target.checked });
      await window.DilciDB.setMeta('onlineAudio', e.target.checked);
    });

    // Close popover when clicking outside
    document.addEventListener('click', (e) => {
      const pop = document.getElementById('audioPopover');
      const wrap = e.target.closest('.popover-wrap');
      if (pop && !wrap) pop.classList.remove('open');
    });

    // Smart paste HTML table detection
    const importTa = document.getElementById('importInput');
    if (importTa) {
      importTa.addEventListener('paste', (e) => {
        const html = e.clipboardData ? e.clipboardData.getData('text/html') : '';
        if (html && /<table/i.test(html)) {
          const grid = window.Importer.parseRawGrid('', html);
          if (grid.rawRows.length > 0) {
            e.preventDefault();
            importTa.value = grid.rawRows.map(r => r.join('\t')).join('\n');
            loadImportGrid(grid);
            return;
          }
        }
        setTimeout(() => runImportPreviewFromTextarea(), 20);
      });
      importTa.addEventListener('input', () => runImportPreviewFromTextarea());
    }

    // Drag & Drop zone
    const dz = document.getElementById('importDropzone');
    if (dz) {
      dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
      dz.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('dragover');
        const file = e.dataTransfer && e.dataTransfer.files ? e.dataTransfer.files[0] : null;
        if (file) handleImportFile(file);
      });
    }

    // Typing quiz enter key
    const qt = document.getElementById('quizTypeInput');
    if (qt) {
      qt.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (state.quiz.answered) nextQuizQuestion();
          else checkTypingQuiz();
        }
      });
    }

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeImportModal();
        closeShortcutsModal();
        closeColumnsModal();
        closeWordModal();
        const pop = document.getElementById('audioPopover');
        if (pop) pop.classList.remove('open');
        return;
      }

      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
      if (document.getElementById('importModal').classList.contains('active')) return;
      if (document.getElementById('shortcutsModal').classList.contains('active')) return;
      if (document.getElementById('columnsModal').classList.contains('active')) return;
      if (document.getElementById('wordModal').classList.contains('active')) return;

      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        openShortcutsModal();
        return;
      }

      if (state.activeTab === 'flashcard') {
        if (e.code === 'Space' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault(); flipFlashcard();
        } else if (e.key === 'ArrowRight') {
          e.preventDefault(); nextFlashcard();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault(); prevFlashcard();
        } else if (e.key === '1' || e.key.toLowerCase() === 'z') {
          rateFlashcard('again');
        } else if (e.key === '2') {
          rateFlashcard('hard');
        } else if (e.key === '3' || e.key.toLowerCase() === 'k') {
          rateFlashcard('good');
        }
      } else if (state.activeTab === 'quiz') {
        if (state.quiz.mode === 'mc') {
          if (!state.quiz.answered) {
            const map = { '1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3 };
            const idx = map[e.key.toLowerCase()];
            if (idx !== undefined) {
              const btns = document.querySelectorAll('#quizOptions .quiz-opt-btn');
              if (btns[idx]) btns[idx].click();
            }
          } else if (e.key === 'Enter') {
            nextQuizQuestion();
          }
        } else if (state.quiz.mode === 'dictation' && e.key.toLowerCase() === 'r') {
          e.preventDefault();
          speakDictation(false);
        } else if (state.quiz.answered && e.key === 'Enter') {
          nextQuizQuestion();
        }
      }
    });
  }

  function updateContextTabVisibility() {
    const show = hasExamPack();
    const examBtn = document.getElementById('tabBtnExam');
    const gramBtn = document.getElementById('tabBtnGrammar');
    const mobExamBtn = document.getElementById('mobTabBtnExam');
    const mobGramBtn = document.getElementById('mobTabBtnGrammar');
    if (examBtn) examBtn.classList.toggle('hidden', !show);
    if (gramBtn) gramBtn.classList.toggle('hidden', !show);
    if (mobExamBtn) mobExamBtn.classList.toggle('hidden', !show);
    if (mobGramBtn) mobGramBtn.classList.toggle('hidden', !show);
    if (!show && (state.activeTab === 'exam' || state.activeTab === 'grammar')) {
      switchTab('table');
    }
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
    if (state.activeTab === 'table') renderTable();
    else if (state.activeTab === 'flashcard') initFlashcards(state.flashcard.filter);
    else if (state.activeTab === 'quiz') startQuizFromControls();
    else if (state.activeTab === 'exam') initExamTab();
    else if (state.activeTab === 'grammar') renderGrammarTab();
    else if (state.activeTab === 'stats') renderStatsTab();
  }

  // ==========================================================================
  // THEME, I18N & SELECTORS
  // ==========================================================================
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.theme);
    const btn = document.getElementById('btnTheme');
    if (btn) btn.textContent = state.theme === 'dark' ? '☀️' : '🌙';
  }

  async function toggleTheme() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    await window.DilciDB.setMeta('theme', state.theme);
  }

  async function toggleUiLang() {
    state.uiLang = state.uiLang === 'tr' ? 'en' : 'tr';
    window.I18N.setLang(state.uiLang);
    window.I18N.apply();
    await window.DilciDB.setMeta('uiLang', state.uiLang);
    populateLanguageSelects();
    renderSelectors();
    updateDirectionUI();
    updateColumnToggleButtons();
    refreshActiveTab();
    updateGlobalStats();
  }

  function renderSelectors() {
    const deckSel = document.getElementById('deckSelect');
    const decks = getAllDecks();
    deckSel.innerHTML = decks.map(d => {
      const name = d.id === 'auzef-yd1'
        ? window.I18N.t('deckAuzef')
        : (d.id === 'core-100' ? window.I18N.t('deckCore') : d.name);
      const count = getWordsForDeckId(d.id).length;
      return `<option value="${escapeHtml(d.id)}">${escapeHtml(name)} (${count})</option>`;
    }).join('') + `<option value="all">${escapeHtml(window.I18N.t('deckAll'))} (${getWordsForDeckId('all').length})</option>`;
    deckSel.value = state.activeDeckId;

    // Active language chip
    const { target, native } = getActiveLangMeta();
    const chip = document.getElementById('activeLangChip');
    if (chip) {
      chip.textContent = state.activeDeckId === 'all'
        ? '🌐 Multi'
        : `${target.flag} ${target.short} → ${native.short}`;
    }

    // Scope selector
    const scopeSel = document.getElementById('scopeSelect');
    const wrap = document.getElementById('scopeSelectWrap');
    const deckWords = getWordsForDeckId(state.activeDeckId);
    const hasUnits = deckWords.some(w => w.unit >= 1 && w.unit <= 14);
    const cats = Array.from(new Set(deckWords.map(w => w.category).filter(Boolean)));

    if (hasUnits) {
      wrap.classList.remove('hidden');
      const uPrefix = window.I18N.t('scopeUnitPrefix');
      let html = `<option value="all">${escapeHtml(window.I18N.t('scopeAll'))} (1–14)</option>`;
      html += `<option value="vize">${escapeHtml(window.I18N.t('scopeVize'))}</option>`;
      html += `<option value="final">${escapeHtml(window.I18N.t('scopeFinal'))}</option>`;
      (window.AUZEF_UNITS || []).forEach(u => {
        html += `<option value="unit:${u.unit}">${uPrefix} ${u.unit}: ${escapeHtml(u.title)}</option>`;
      });
      scopeSel.innerHTML = html;
      scopeSel.value = scopeSel.querySelector(`option[value="${state.scope}"]`) ? state.scope : 'all';
      state.scope = scopeSel.value;
    } else if (cats.length > 1) {
      wrap.classList.remove('hidden');
      let html = `<option value="all">${escapeHtml(window.I18N.t('scopeAll'))}</option>`;
      cats.forEach(c => {
        html += `<option value="cat:${escapeHtml(c)}">${escapeHtml(c)}</option>`;
      });
      scopeSel.innerHTML = html;
      scopeSel.value = scopeSel.querySelector(`option[value="${state.scope}"]`) ? state.scope : 'all';
      state.scope = scopeSel.value;
    } else {
      wrap.classList.add('hidden');
      state.scope = 'all';
    }

    populateCategoryFilter();
  }

  function populateCategoryFilter() {
    const sel = document.getElementById('categoryFilterSelect');
    if (!sel) return;
    const words = getScopedWords();
    const cats = Array.from(new Set(words.map(w => w.category).filter(Boolean)));
    sel.innerHTML = `<option value="all">${escapeHtml(window.I18N.t('categoryAll'))}</option>` +
      cats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    sel.value = cats.includes(state.categoryFilter) ? state.categoryFilter : 'all';
    state.categoryFilter = sel.value;
  }

  function populateLanguageSelects() {
    const langOpts = (window.LANGUAGES || []).map(l => {
      const label = state.uiLang === 'en' ? l.labelEn : l.labelTr;
      return `<option value="${l.code}">${l.flag} ${escapeHtml(label)} (${l.code})</option>`;
    }).join('');
    const tSel = document.getElementById('newDeckTargetLang');
    const nSel = document.getElementById('newDeckNativeLang');
    if (tSel) {
      const prev = tSel.value || 'de-DE';
      tSel.innerHTML = langOpts;
      tSel.value = prev;
    }
    if (nSel) {
      const prev = nSel.value || 'tr-TR';
      nSel.innerHTML = langOpts;
      nSel.value = prev;
    }
  }

  function populateVoiceSelect() {
    const sel = document.getElementById('voiceSelect');
    if (!sel) return;
    const { target } = getActiveLangMeta();
    const voices = window.TTS.getVoicesForLang(target.code);
    const saved = window.TTS.getSettings().voicesByLang[target.code] || '';
    sel.innerHTML = `<option value="">${escapeHtml(window.I18N.t('audioVoiceAuto'))}</option>` +
      voices.map(v => `<option value="${escapeHtml(v.name)}">${escapeHtml(v.name)} (${escapeHtml(v.lang)})${v.localService ? ' •' : ''}</option>`).join('');
    sel.value = saved;
  }

  async function refreshAudioCacheCount() {
    const el = document.getElementById('audioCacheCount');
    if (!el) return;
    const count = await window.DilciDB.countAudioCache();
    el.textContent = String(count);
  }

  function toggleAudioPopover(e) {
    if (e) e.stopPropagation();
    const pop = document.getElementById('audioPopover');
    if (pop) {
      pop.classList.toggle('open');
      if (pop.classList.contains('open')) {
        populateVoiceSelect();
        refreshAudioCacheCount();
      }
    }
  }

  async function clearAudioCache() {
    await window.DilciDB.clearAudioCache();
    refreshAudioCacheCount();
    showToast(window.I18N.t('toastSaved'));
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
    if (statusEl) {
      statusEl.classList.remove('hidden');
      statusEl.textContent = `0 / ${words.length}…`;
    }

    try {
      const res = await window.TTS.prefetchWords(words, target.code, {
        signal: state.prefetchController.signal,
        onProgress: (p) => {
          if (statusEl) {
            statusEl.textContent = `${p.done} / ${p.total} • +${p.fetched} • ⚡${p.cached}`;
          }
        }
      });
      await refreshAudioCacheCount();
      if (statusEl) {
        statusEl.textContent = window.I18N.t('audioPrefetchDone', { fetched: res.fetched, cached: res.cached });
      }
      showToast(window.I18N.t('audioPrefetchDone', { fetched: res.fetched, cached: res.cached }));
    } finally {
      state.prefetchController = null;
      if (btnStart) btnStart.disabled = false;
      if (btnCancel) btnCancel.classList.add('hidden');
    }
  }

  function cancelAudioPrefetch() {
    if (state.prefetchController) {
      state.prefetchController.abort();
      state.prefetchController = null;
    }
  }

  function testAudio() {
    const { target } = getActiveLangMeta();
    const sample = {
      en: 'Hello, welcome to Dilci!',
      de: 'Hallo, willkommen bei Dilci!',
      fr: 'Bonjour, bienvenue!',
      es: '¡Hola, bienvenido!',
      it: 'Ciao, benvenuto!',
      ru: 'Привет, добро пожаловать!',
      ja: 'こんにちは',
      ko: '안녕하세요',
      zh: '你好',
      ar: 'مرحبا'
    }[target.code.split('-')[0]] || 'Hello';
    speakText(sample, target.code);
  }

  async function speakText(text, langCode) {
    const { target } = getActiveLangMeta();
    await window.TTS.speak(text, langCode || target.code, {
      onUnsupported: () => showToast(window.I18N.t('toastNoSpeech'))
    });
    refreshAudioCacheCount();
  }

  function toggleDirection() {
    state.direction = state.direction === 't2n' ? 'n2t' : 't2n';
    updateDirectionUI();
    refreshActiveTab();
  }

  function updateDirectionUI() {
    const label = state.direction === 't2n'
      ? window.I18N.t('dirTargetToNative')
      : window.I18N.t('dirNativeToTarget');
    ['txtDirection', 'fcDirLabel', 'quizDirLabel'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = label;
    });
    const thPrompt = document.getElementById('thPrompt');
    const thAnswer = document.getElementById('thAnswer');
    if (thPrompt && thAnswer) {
      thPrompt.textContent = state.direction === 't2n'
        ? window.I18N.t('thPromptTarget')
        : window.I18N.t('thPromptNative');
      thAnswer.textContent = state.direction === 't2n'
        ? window.I18N.t('thAnswerNative')
        : window.I18N.t('thAnswerTarget');
    }
  }

  // ==========================================================================
  // SEKME 1: AKILLI TABLO (Blur-mask fix for column shift!)
  // ==========================================================================
  function onTableFilterChange() {
    state.statusFilter = document.getElementById('statusFilterSelect').value;
    state.categoryFilter = document.getElementById('categoryFilterSelect').value;
    renderTable();
  }

  function getFilteredTableWords() {
    const q = (state.searchQuery || '').toLowerCase().trim();
    return getScopedWords().filter(item => {
      const prog = getProgress(item.id);
      if (state.statusFilter === 'favorites' && !item.favorite) return false;
      if (state.statusFilter === 'due' && !window.SRS.isDue(prog)) return false;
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
    const thead = document.getElementById('vocabTableHead');
    const tbody = document.getElementById('vocabTableBody');
    if (!tbody || !thead) return;

    const cols = getActiveDeckColumns();
    const rows = getFilteredTableWords();
    const { target, native } = getActiveLangMeta();
    const showUnitCol = state.activeDeckId === 'auzef-yd1' || state.activeDeckId === 'all' ||
      getWordsForDeckId(state.activeDeckId).some(w => (w.unit || 0) > 0 || Boolean(w.category));

    // Render dynamic header
    thead.innerHTML = `<tr>
      <th class="col-no">${escapeHtml(window.I18N.t('thNo'))}</th>
      <th class="col-status-dot">${escapeHtml(window.I18N.t('thStatus'))}</th>
      <th class="col-star">⭐</th>
      ${showUnitCol ? `<th class="col-unit">${escapeHtml(window.I18N.t('thUnit'))}</th>` : ''}
      ${cols.map(c => `<th class="${c.mode === 'verify' ? 'col-input' : (c.key === 'example' ? 'col-example' : 'col-word')}">${escapeHtml(c.label)}${c.mode === 'verify' ? ' ✍️' : (c.mode === 'hidden' ? ' 🙈' : '')}</th>`).join('')}
      <th class="col-actions">${escapeHtml(window.I18N.t('thActions'))}</th>
    </tr>`;

    const colSpan = 4 + (showUnitCol ? 1 : 0) + cols.length;
    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${colSpan}" style="text-align:center;padding:32px;color:var(--text-muted);">${escapeHtml(window.I18N.t('emptyTable'))}</td></tr>`;
      return;
    }

    tbody.innerHTML = rows.map((item, idx) => {
      const prog = getProgress(item.id);
      const revealed = state.revealedRows.has(item.id);
      const safeId = escapeAttr(item.id);
      const unitBadge = item.unit
        ? `<span class="unit-tag">${window.I18N.t('scopeUnitPrefix').charAt(0)}${item.unit}</span>`
        : `<span class="unit-tag">—</span>`;
      const catText = item.category ? `<span class="cat-sub">${escapeHtml(item.category)}</span>` : '';

      const dynamicCells = cols.map(c => {
        const val = getItemColumnValue(item, c.key);
        const dir = c.lang === 'native' ? native.dir : target.dir;
        const langCode = c.lang === 'native' ? native.code : target.code;
        const safeKey = escapeAttr(c.key);
        const speakBtn = (c.speak && val)
          ? `<button type="button" class="btn-audio" title="Listen" onclick="window.app.speakText('${escapeJsAttr(val)}', '${escapeAttr(langCode)}')">🔊</button>`
          : '';

        if (c.mode === 'visible') {
          const noteHtml = (c.key === 'word' && item.note)
            ? `<span class="note-indicator" title="${escapeAttr(item.note)}">💡 ${escapeHtml(item.note)}</span>`
            : '';
          return `<td class="col-word" dir="${dir}"><div class="word-cell"><span>${escapeHtml(val)}</span>${speakBtn}</div>${noteHtml}</td>`;
        }

        if (c.mode === 'verify') {
          const ans = getColAnswer(item.id, c.key);
          let simClass = '';
          let scoreBadge = '';
          if (ans.trim().length > 0) {
            const sim = evaluateColumnValue(ans, val, c.lang);
            if (sim.level !== 'none') {
              simClass = sim.colorClass;
              scoreBadge = `<span class="sim-score-badge ${sim.colorClass} show">%${sim.score}</span>`;
            }
          }
          const maskCls = (!state.isMeaningsVisible && !revealed) ? 'cell-masked' : 'cell-revealed';
          const ph = c.lang === 'native' ? window.I18N.t('inputPlaceholderTr') : window.I18N.t('inputPlaceholderTarget');
          return `<td class="col-input">
            <div class="verify-cell">
              <div class="input-wrapper">
                <input type="text" class="student-input ${simClass}" data-id="${safeId}" data-col="${safeKey}" dir="${dir}"
                  value="${escapeAttr(ans)}" placeholder="${escapeAttr(ph)}"
                  oninput="window.app.onTableColInput(this, '${safeId}', '${safeKey}', '${escapeAttr(c.lang)}')"
                  onkeydown="window.app.onInputKeydown(event, '${safeKey}')">
                ${scoreBadge}
              </div>
              <div class="verify-answer-peek ${maskCls}" data-cell="meaning" dir="${dir}" onclick="window.app.toggleRowPeek('${safeId}')">${escapeHtml(val)}${speakBtn}</div>
            </div>
          </td>`;
        }

        // hidden (blur)
        const isEx = c.key === 'example';
        const isVisibleGlobally = isEx ? state.isExamplesVisible : state.isMeaningsVisible;
        const maskCls = (!isVisibleGlobally && !revealed) ? 'cell-masked' : 'cell-revealed';
        return `<td class="${isEx ? 'col-example' : 'col-meaning'} ${maskCls}" data-cell="${isEx ? 'example' : 'meaning'}" dir="${dir}" onclick="window.app.toggleRowPeek('${safeId}')">${escapeHtml(val)}${speakBtn}</td>`;
      }).join('');

      return `
        <tr data-id="${safeId}">
          <td class="col-no">${idx + 1}</td>
          <td class="col-status-dot"><span class="status-dot dot-${prog.status}" title="${escapeAttr(getStatusLabel(prog.status))}"></span></td>
          <td class="col-star"><button type="button" class="star-btn ${item.favorite ? 'is-fav' : ''}" title="Favorite" onclick="window.app.toggleFavorite('${safeId}')">${item.favorite ? '⭐' : '☆'}</button></td>
          ${showUnitCol ? `<td class="col-unit">${unitBadge}${catText}</td>` : ''}
          ${dynamicCells}
          <td class="col-actions">
            <button type="button" class="btn btn-icon btn-xs" title="Peek" onclick="window.app.toggleRowPeek('${safeId}')">👁️</button>
            <button type="button" class="btn btn-icon btn-xs" title="Edit" onclick="window.app.openWordModal('${safeId}')">✏️</button>
            <button type="button" class="btn btn-icon btn-xs" title="Review" onclick="window.app.markWordReview('${safeId}')">🔁</button>
          </td>
        </tr>
      `;
    }).join('');
  }

  function evaluateColumnValue(val, targetVal, colLangRole) {
    const { target, native } = getActiveLangMeta();
    if (colLangRole === 'native' && native.code.toLowerCase().startsWith('tr')) {
      return window.SemanticSimilarity.evaluate(val, targetVal);
    }
    const langCode = colLangRole === 'native' ? native.code : target.code;
    return window.SemanticSimilarity.evaluateTarget(val, targetVal, langCode);
  }

  async function onTableColInput(inputElem, wordId, colKey, colLang) {
    const val = inputElem.value;
    const ansKey = `${wordId}:col:${colKey}`;
    state.answersMap[ansKey] = val;
    window.DilciDB.put('answers', { key: ansKey, value: val });

    const item = findWordById(wordId);
    if (!item) return;
    const targetVal = getItemColumnValue(item, colKey);

    const wrapper = inputElem.parentElement;
    let badge = wrapper.querySelector('.sim-score-badge');

    if (val.trim().length > 0) {
      const sim = evaluateColumnValue(val, targetVal, colLang);
      inputElem.classList.remove('sim-perfect', 'sim-good', 'sim-partial', 'sim-low');
      if (sim.colorClass) inputElem.classList.add(sim.colorClass);
      if (!badge) {
        badge = document.createElement('span');
        wrapper.appendChild(badge);
      }
      badge.className = `sim-score-badge ${sim.colorClass} show`;
      badge.textContent = `%${sim.score}`;

      if (sim.score >= 85) {
        const rec = await saveReview(wordId, 'easy');
        updateRowDot(wordId, rec.status);
      } else if (sim.score >= 45) {
        const rec = getProgress(wordId);
        if (rec.status === 'new') {
          const updated = await saveReview(wordId, 'hard');
          updateRowDot(wordId, updated.status);
        }
      }
    } else {
      inputElem.classList.remove('sim-perfect', 'sim-good', 'sim-partial', 'sim-low');
      if (badge) badge.classList.remove('show');
    }
  }

  async function onTableInput(inputElem, wordId) {
    const colKey = state.direction === 't2n' ? 'meaning' : 'word';
    const colLang = state.direction === 't2n' ? 'native' : 'target';
    return onTableColInput(inputElem, wordId, colKey, colLang);
  }

  function updateRowDot(wordId, status) {
    const tr = document.querySelector(`#vocabTableBody tr[data-id="${cssEscape(wordId)}"]`);
    if (!tr) return;
    const dot = tr.querySelector('.status-dot');
    if (dot) dot.className = `status-dot dot-${status}`;
  }

  function onInputKeydown(event, colKey) {
    if (event.key === 'Enter') {
      event.preventDefault();
      const selector = colKey ? `#vocabTableBody .student-input[data-col="${cssEscape(colKey)}"]` : '#vocabTableBody .student-input';
      const inputs = Array.from(document.querySelectorAll(selector));
      const i = inputs.indexOf(event.target);
      if (i !== -1 && i + 1 < inputs.length) inputs[i + 1].focus();
    }
  }

  function toggleRowPeek(wordId) {
    if (state.revealedRows.has(wordId)) state.revealedRows.delete(wordId);
    else state.revealedRows.add(wordId);
    const tr = document.querySelector(`#vocabTableBody tr[data-id="${cssEscape(wordId)}"]`);
    if (!tr) return;
    const revealed = state.revealedRows.has(wordId);
    tr.querySelectorAll('[data-cell="meaning"]').forEach(el => {
      el.classList.toggle('cell-revealed', state.isMeaningsVisible || revealed);
      el.classList.toggle('cell-masked', !state.isMeaningsVisible && !revealed);
    });
    tr.querySelectorAll('[data-cell="example"]').forEach(el => {
      el.classList.toggle('cell-revealed', state.isExamplesVisible || revealed);
      el.classList.toggle('cell-masked', !state.isExamplesVisible && !revealed);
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
    const m = document.getElementById('txtMeaningToggle');
    const e = document.getElementById('txtExampleToggle');
    if (m) m.textContent = state.isMeaningsVisible ? window.I18N.t('hideMeanings') : window.I18N.t('showMeanings');
    if (e) e.textContent = state.isExamplesVisible ? window.I18N.t('hideExamples') : window.I18N.t('showExamples');
  }

  async function markWordReview(wordId) {
    const rec = await saveReview(wordId, 'again');
    updateRowDot(wordId, rec.status);
    showToast(window.I18N.t('statusLearning'));
  }

  function speakWordById(wordId) {
    const item = findWordById(wordId);
    if (!item) return;
    const deck = item.deckId ? getDeckById(item.deckId) : null;
    speakText(item.word, (deck && deck.targetLang) || getActiveLangMeta().target.code);
  }

  async function clearAllAnswers() {
    const msg = state.uiLang === 'en' ? 'Clear all typed table answers?' : 'Tablodaki tüm yazılı cevapları temizlemek istiyor musunuz?';
    if (!confirm(msg)) return;
    state.answersMap = {};
    await window.DilciDB.clearStore('answers');
    renderTable();
    showToast(window.I18N.t('toastClearedAnswers'));
  }

  // ==========================================================================
  // SEKME 2: 3D FLASHCARD (Fixed deck removal/requeue & badge alignment)
  // ==========================================================================
  function initFlashcards(filter = 'all', customDeckWords = null) {
    state.flashcard.filter = filter;
    document.querySelectorAll('#fcFilterGroup [data-fc-filter]').forEach(btn => {
      btn.classList.toggle('active-pill', btn.getAttribute('data-fc-filter') === filter);
    });

    const base = customDeckWords || getScopedWords();
    if (filter === 'all') {
      state.flashcard.deck = base.slice();
    } else if (filter === 'due') {
      state.flashcard.deck = base.filter(w => window.SRS.isDue(getProgress(w.id)));
    } else if (filter === 'favorites') {
      state.flashcard.deck = base.filter(w => Boolean(w.favorite));
    } else {
      state.flashcard.deck = base.filter(w => getProgress(w.id).status === filter);
    }
    state.flashcard.index = 0;
    state.flashcard.isFlipped = false;
    renderCurrentFlashcard();
  }

  function shuffleFlashcards() {
    state.flashcard.deck = fisherYates(state.flashcard.deck);
    state.flashcard.index = 0;
    renderCurrentFlashcard();
  }

  function renderCurrentFlashcard() {
    const deck = state.flashcard.deck;
    const scene = document.getElementById('fcScene');
    const empty = document.getElementById('fcEmptyMsg');
    const ctrls = document.getElementById('fcControls');
    const counter = document.getElementById('fcCounter');

    if (!deck || deck.length === 0) {
      scene.classList.add('hidden');
      ctrls.classList.add('hidden');
      empty.classList.remove('hidden');
      counter.textContent = '0 / 0';
      return;
    }

    scene.classList.remove('hidden');
    ctrls.classList.remove('hidden');
    empty.classList.add('hidden');

    if (state.flashcard.index >= deck.length) state.flashcard.index = 0;
    const item = deck[state.flashcard.index];
    counter.textContent = `${state.flashcard.index + 1} / ${deck.length}`;

    const card = document.getElementById('fcCard');
    card.classList.remove('is-flipped');
    state.flashcard.isFlipped = false;

    const isT2N = state.direction === 't2n';
    const { target, native } = getActiveLangMeta();
    const cols = getActiveDeckColumns();
    const firstVis = cols.find(c => c.mode === 'visible') || cols[0];
    const firstVer = cols.find(c => c.mode === 'verify') || cols.find(c => c.key !== firstVis.key) || cols[0];
    const hasCustomCols = cols.some(c => c.key.startsWith('col_'));

    const frontVal = hasCustomCols ? getItemColumnValue(item, firstVis.key) : (isT2N ? item.word : item.meaning);
    const backVal = hasCustomCols ? getItemColumnValue(item, firstVer.key) : (isT2N ? item.meaning : item.word);

    const frontEl = document.getElementById('fcFrontText');
    const backEl = document.getElementById('fcBackText');
    frontEl.textContent = frontVal;
    frontEl.dir = (hasCustomCols ? (firstVis.lang === 'native' ? native.dir : target.dir) : (isT2N ? target.dir : native.dir));
    backEl.textContent = backVal;
    backEl.dir = (hasCustomCols ? (firstVer.lang === 'native' ? native.dir : target.dir) : (isT2N ? native.dir : target.dir));

    const favBtn = document.getElementById('fcFavBtn');
    if (favBtn) {
      favBtn.textContent = item.favorite ? '⭐' : '☆';
      favBtn.classList.toggle('is-fav', Boolean(item.favorite));
    }

    const extraEl = document.getElementById('fcExtraFields');
    if (extraEl) {
      const extras = cols
        .filter(c => c.key !== firstVis.key && c.key !== firstVer.key && c.key !== 'example')
        .map(c => ({ label: c.label, value: getItemColumnValue(item, c.key) }))
        .filter(x => x.value);
      if (extras.length > 0) {
        extraEl.classList.remove('hidden');
        extraEl.innerHTML = extras.map(x => `<div class="fc-extra-row"><span>${escapeHtml(x.label)}</span><strong>${escapeHtml(x.value)}</strong></div>`).join('');
      } else {
        extraEl.classList.add('hidden');
        extraEl.innerHTML = '';
      }
    }

    const noteEl = document.getElementById('fcNoteBox');
    if (noteEl) {
      if (item.note) {
        noteEl.classList.remove('hidden');
        noteEl.textContent = `💡 ${item.note}`;
      } else {
        noteEl.classList.add('hidden');
        noteEl.textContent = '';
      }
    }

    const listenFront = document.getElementById('fcListenFrontBtn');
    if (listenFront) listenFront.classList.toggle('hidden', !isT2N && !firstVis.speak);

    const exEl = document.getElementById('fcExample');
    exEl.textContent = item.example || '';
    exEl.classList.toggle('hidden', !item.example);

    const prog = getProgress(item.id);
    const badge = document.getElementById('fcStatusBadge');
    badge.className = `badge-pill fc-badge badge-${prog.status}`;
    badge.textContent = getStatusLabel(prog.status);

    const unitText = item.unit ? `${window.I18N.t('scopeUnitPrefix')} ${item.unit}` : (item.category || '');
    document.getElementById('fcUnitBadge').textContent = unitText;
    document.getElementById('fcBackUnitBadge').textContent = unitText;

    const autoSpeak = document.getElementById('fcAutoSpeak');
    if (autoSpeak && autoSpeak.checked && isT2N && state.activeTab === 'flashcard') {
      speakWordById(item.id);
    }
  }

  function flipFlashcard() {
    if (Date.now() < state.suppressFlipUntil) return;
    const card = document.getElementById('fcCard');
    state.flashcard.isFlipped = !state.flashcard.isFlipped;
    card.classList.toggle('is-flipped', state.flashcard.isFlipped);
  }

  function setupFlashcardSwipe() {
    const scene = document.getElementById('fcScene');
    if (!scene) return;
    let startX = 0, startY = 0, dx = 0, dy = 0, active = false;

    scene.addEventListener('touchstart', (e) => {
      if (!e.touches || e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      dx = 0; dy = 0; active = true;
    }, { passive: true });

    scene.addEventListener('touchmove', (e) => {
      if (!active || !e.touches || e.touches.length !== 1) return;
      dx = e.touches[0].clientX - startX;
      dy = e.touches[0].clientY - startY;
      const card = document.getElementById('fcCard');
      const ov = document.getElementById('fcSwipeOverlay');
      if (!card || !ov) return;
      if (Math.abs(dx) > 14 || dy < -18) {
        const rot = Math.max(-14, Math.min(14, dx / 18));
        const flipPart = state.flashcard.isFlipped ? ' rotateY(180deg)' : '';
        card.style.transition = 'none';
        card.style.transform = `translate(${dx * 0.6}px, ${Math.min(0, dy * 0.5)}px) rotate(${rot}deg)${flipPart}`;
        ov.className = 'fc-swipe-overlay';
        if (Math.abs(dx) > Math.abs(dy) && dx > 35) {
          ov.textContent = '✅'; ov.classList.add('swipe-good');
        } else if (Math.abs(dx) > Math.abs(dy) && dx < -35) {
          ov.textContent = '❌'; ov.classList.add('swipe-again');
        } else if (dy < -40) {
          ov.textContent = '🤔'; ov.classList.add('swipe-hard');
        } else {
          ov.textContent = '';
        }
      }
    }, { passive: true });

    scene.addEventListener('touchend', () => {
      if (!active) return;
      active = false;
      const card = document.getElementById('fcCard');
      const ov = document.getElementById('fcSwipeOverlay');
      if (card) { card.style.transition = ''; card.style.transform = ''; }
      if (ov) { ov.className = 'fc-swipe-overlay'; ov.textContent = ''; }

      if (Math.abs(dx) > 75 && Math.abs(dx) > Math.abs(dy)) {
        state.suppressFlipUntil = Date.now() + 300;
        rateFlashcard(dx > 0 ? 'good' : 'again');
      } else if (dy < -75 && Math.abs(dy) > Math.abs(dx)) {
        state.suppressFlipUntil = Date.now() + 300;
        rateFlashcard('hard');
      }
    }, { passive: true });
  }

  function nextFlashcard() {
    const len = state.flashcard.deck.length;
    if (len === 0) return;
    state.flashcard.index = (state.flashcard.index + 1) % len;
    renderCurrentFlashcard();
  }

  function prevFlashcard() {
    const len = state.flashcard.deck.length;
    if (len === 0) return;
    state.flashcard.index = (state.flashcard.index - 1 + len) % len;
    renderCurrentFlashcard();
  }

  function speakCurrentFlashcard(side) {
    const item = state.flashcard.deck[state.flashcard.index];
    if (!item) return;
    if (side === 'target' || state.direction === 't2n') {
      speakWordById(item.id);
    }
  }

  async function rateFlashcard(quality) {
    const deck = state.flashcard.deck;
    if (!deck.length) return;
    const idx = state.flashcard.index;
    const item = deck[idx];
    const updated = await saveReview(item.id, quality);

    if (quality === 'again') {
      // Re-queue current card near the end for reinforcement in the same session
      deck.splice(idx, 1);
      deck.push(item);
      if (state.flashcard.index >= deck.length) state.flashcard.index = 0;
    } else if (state.flashcard.filter !== 'all') {
      // Remove card if it no longer matches the active filter (bug fix!)
      const matches = (state.flashcard.filter === 'due' && window.SRS.isDue(updated)) ||
        (state.flashcard.filter === updated.status);
      if (!matches) {
        deck.splice(idx, 1);
        if (state.flashcard.index >= deck.length) state.flashcard.index = 0;
      } else {
        state.flashcard.index = (idx + 1) % deck.length;
      }
    } else {
      state.flashcard.index = (idx + 1) % deck.length;
    }

    renderCurrentFlashcard();
  }

  // ==========================================================================
  // SEKME 3: KELİME QUİZİ (MC with data-correct fix + Typing mode)
  // ==========================================================================
  function startQuizFromControls(overrideItems = null) {
    const mode = document.getElementById('quizModeSelect').value;
    const focus = document.getElementById('quizFocusSelect').value;
    const count = Number(document.getElementById('quizCountSelect').value) || 10;

    let pool = overrideItems ? overrideItems.slice() : getScopedWords();
    if (!overrideItems) {
      if (focus === 'weak') {
        pool = pool.filter(w => {
          const p = getProgress(w.id);
          return p.status === 'learning' || (p.wrongCount || 0) > 0;
        });
      } else if (focus === 'due') {
        pool = pool.filter(w => window.SRS.isDue(getProgress(w.id)));
      } else if (focus === 'new') {
        pool = pool.filter(w => getProgress(w.id).status === 'new');
      } else if (focus === 'favorites') {
        pool = pool.filter(w => Boolean(w.favorite));
      }
    }

    const playView = document.getElementById('quizPlayingView');
    const resView = document.getElementById('quizResultView');
    resView.classList.add('hidden');
    playView.classList.remove('hidden');

    if (mode === 'cloze') {
      pool = pool
        .map(item => ({ item, cloze: window.SemanticSimilarity.buildCloze(item.word, item.example) }))
        .filter(x => Boolean(x.cloze));
      if (pool.length === 0) {
        document.getElementById('quizTargetWordRow').classList.add('hidden');
        document.getElementById('quizClozeSentence').classList.add('hidden');
        document.getElementById('quizDictationControls').classList.add('hidden');
        document.getElementById('quizOptions').innerHTML = '';
        document.getElementById('quizTypingWrap').classList.add('hidden');
        document.getElementById('quizHintRow').classList.add('hidden');
        document.getElementById('quizFeedback').textContent = window.I18N.t('quizNoClozeWords');
        document.getElementById('quizCounter').textContent = '0 / 0';
        return;
      }
      const selected = fisherYates(pool).slice(0, Math.min(count, pool.length));
      state.quiz = {
        mode: 'cloze',
        index: 0,
        score: 0,
        answered: false,
        missedItems: [],
        hintStep: 0,
        questions: selected.map(({ item, cloze }) => ({ item, cloze, options: [], isT2N: false }))
      };
      renderQuizQuestion();
      return;
    }

    if (pool.length === 0 || (mode === 'mc' && getWordsForDeckId(state.activeDeckId).length < 4)) {
      document.getElementById('quizTargetWord').textContent = '—';
      document.getElementById('quizTargetWordRow').classList.remove('hidden');
      document.getElementById('quizClozeSentence').classList.add('hidden');
      document.getElementById('quizDictationControls').classList.add('hidden');
      document.getElementById('quizOptions').innerHTML = '';
      document.getElementById('quizTypingWrap').classList.add('hidden');
      document.getElementById('quizHintRow').classList.add('hidden');
      document.getElementById('quizFeedback').textContent = window.I18N.t('quizNoWords');
      document.getElementById('quizCounter').textContent = '0 / 0';
      return;
    }

    const selected = fisherYates(pool).slice(0, Math.min(count, pool.length));
    const distractorSource = getWordsForDeckId(state.activeDeckId).length >= 4
      ? getWordsForDeckId(state.activeDeckId)
      : pool;

    const cleanOpt = (s) => String(s || '').replace(/\(.*?\)/g, '').split(/[,;]/)[0].trim();

    state.quiz = {
      mode,
      index: 0,
      score: 0,
      answered: false,
      missedItems: [],
      hintStep: 0,
      questions: selected.map(item => {
        const isT2N = mode === 'dictation' ? false : state.direction === 't2n';
        const correctText = cleanOpt(isT2N ? item.meaning : item.word);
        const others = mode === 'mc'
          ? fisherYates(distractorSource.filter(w => w.id !== item.id))
              .map(o => cleanOpt(isT2N ? o.meaning : o.word))
              .filter(t => t && t.toLowerCase() !== correctText.toLowerCase())
          : [];
        const uniqueOthers = Array.from(new Set(others)).slice(0, 3);
        const options = mode === 'mc'
          ? fisherYates([
              { text: correctText, isCorrect: true },
              ...uniqueOthers.map(t => ({ text: t, isCorrect: false }))
            ])
          : [];
        return { item, options, isT2N };
      })
    };

    renderQuizQuestion();
  }

  function renderQuizQuestion() {
    const q = state.quiz.questions[state.quiz.index];
    state.quiz.answered = false;
    state.quiz.hintStep = 0;

    document.getElementById('quizCounter').textContent = `${state.quiz.index + 1} / ${state.quiz.questions.length}`;
    document.getElementById('quizScore').textContent = `Skor: ${state.quiz.score}`;
    document.getElementById('quizUnitTag').textContent = q.item.unit
      ? `${window.I18N.t('scopeUnitPrefix')} ${q.item.unit}`
      : (q.item.category || '');
    document.getElementById('quizFeedback').innerHTML = '';
    document.getElementById('quizNextBtn').classList.add('hidden');
    document.getElementById('quizHintText').textContent = '';

    const wordRow = document.getElementById('quizTargetWordRow');
    const clozeEl = document.getElementById('quizClozeSentence');
    const dictEl = document.getElementById('quizDictationControls');
    const optsEl = document.getElementById('quizOptions');
    const typeWrap = document.getElementById('quizTypingWrap');
    const hintRow = document.getElementById('quizHintRow');
    const hintLabel = document.getElementById('quizHintBtnLabel');
    const labelEl = document.getElementById('quizLabel');

    if (state.quiz.mode === 'mc') {
      labelEl.textContent = q.isT2N ? window.I18N.t('quizQuestionLabelTarget') : window.I18N.t('quizQuestionLabelNative');
      wordRow.classList.remove('hidden');
      document.getElementById('quizTargetWord').textContent = q.isT2N ? q.item.word : q.item.meaning;
      document.getElementById('quizAudioBtn').classList.toggle('hidden', !q.isT2N);
      clozeEl.classList.add('hidden');
      dictEl.classList.add('hidden');
      typeWrap.classList.add('hidden');
      hintRow.classList.add('hidden');
      optsEl.classList.remove('hidden');
      optsEl.innerHTML = '';
      q.options.forEach((opt, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'quiz-opt-btn';
        btn.dataset.correct = opt.isCorrect ? 'true' : 'false';
        btn.innerHTML = `<strong>${String.fromCharCode(65 + i)})</strong> ${escapeHtml(opt.text)}`;
        btn.onclick = () => onSelectQuizOption(btn, opt.isCorrect);
        optsEl.appendChild(btn);
      });
    } else {
      optsEl.classList.add('hidden');
      typeWrap.classList.remove('hidden');
      hintRow.classList.remove('hidden');

      if (state.quiz.mode === 'cloze') {
        labelEl.textContent = window.I18N.t('quizClozeLabel');
        wordRow.classList.add('hidden');
        dictEl.classList.add('hidden');
        clozeEl.classList.remove('hidden');
        const safeMasked = escapeHtml(q.cloze.maskedSentence).replace('_____', '<span class="cloze-blank">_____</span>');
        const hintLine = q.cloze.translationHint
          ? `<div class="cloze-hint">${escapeHtml(q.cloze.translationHint)}</div>`
          : `<div class="cloze-hint">${escapeHtml(q.item.meaning)}</div>`;
        clozeEl.innerHTML = safeMasked + hintLine;
        hintLabel.textContent = window.I18N.t('quizFirstLetterHint');
      } else if (state.quiz.mode === 'dictation') {
        labelEl.textContent = window.I18N.t('quizDictationLabel');
        wordRow.classList.add('hidden');
        clozeEl.classList.add('hidden');
        dictEl.classList.remove('hidden');
        hintLabel.textContent = window.I18N.t('quizMeaningHint');
        speakDictation(false);
      } else {
        labelEl.textContent = q.isT2N ? window.I18N.t('quizQuestionLabelTarget') : window.I18N.t('quizQuestionLabelNative');
        wordRow.classList.remove('hidden');
        document.getElementById('quizTargetWord').textContent = q.isT2N ? q.item.word : q.item.meaning;
        document.getElementById('quizAudioBtn').classList.toggle('hidden', !q.isT2N);
        clozeEl.classList.add('hidden');
        dictEl.classList.add('hidden');
        hintLabel.textContent = window.I18N.t('quizFirstLetterHint');
      }

      const inp = document.getElementById('quizTypeInput');
      inp.value = '';
      inp.disabled = false;
      inp.className = 'student-input quiz-type-input';
      inp.placeholder = state.quiz.mode === 'type' && q.isT2N
        ? window.I18N.t('inputPlaceholderTr')
        : window.I18N.t('inputPlaceholderTarget');
      inp.focus();
      document.getElementById('quizCheckBtn').disabled = false;
    }
  }

  function speakDictation(slow) {
    const q = state.quiz.questions[state.quiz.index];
    if (!q) return;
    const deck = q.item.deckId ? getDeckById(q.item.deckId) : null;
    const langCode = (deck && deck.targetLang) || getActiveLangMeta().target.code;
    window.TTS.speak(q.item.word, langCode, {
      rate: slow ? 0.7 : undefined,
      forceWebSpeech: Boolean(slow),
      onUnsupported: () => showToast(window.I18N.t('toastNoSpeech'))
    });
  }

  function revealQuizHint() {
    const q = state.quiz.questions[state.quiz.index];
    if (!q) return;
    state.quiz.hintStep++;
    const hintEl = document.getElementById('quizHintText');
    if (state.quiz.mode === 'dictation') {
      hintEl.textContent = state.quiz.hintStep === 1
        ? q.item.meaning
        : `${q.item.meaning} • ${q.item.word.slice(0, Math.min(q.item.word.length, state.quiz.hintStep))}…`;
      return;
    }
    const target = state.quiz.mode === 'cloze'
      ? q.cloze.matchedWord
      : (q.isT2N ? q.item.meaning : q.item.word);
    const n = Math.min(target.length, state.quiz.hintStep);
    const noteSuffix = q.item.note ? `  •  💡 ${q.item.note}` : '';
    hintEl.textContent = target.slice(0, n) + (n < target.length ? '…' : '') + noteSuffix;
  }

  function speakQuizPrompt() {
    const q = state.quiz.questions[state.quiz.index];
    if (q) speakWordById(q.item.id);
  }

  async function onSelectQuizOption(btnEl, isCorrect) {
    if (state.quiz.answered) return;
    state.quiz.answered = true;
    const q = state.quiz.questions[state.quiz.index];
    const allBtns = document.querySelectorAll('#quizOptions .quiz-opt-btn');
    allBtns.forEach(b => { b.disabled = true; });

    const fb = document.getElementById('quizFeedback');
    if (isCorrect) {
      btnEl.classList.add('correct');
      state.quiz.score++;
      await saveReview(q.item.id, 'good');
      fb.innerHTML = `<span style="color:var(--success);">✅ ${escapeHtml(q.item.word)} = ${escapeHtml(q.item.meaning)}</span>`;
    } else {
      btnEl.classList.add('wrong');
      // Exact data-correct match — fixes substring collision bug!
      allBtns.forEach(b => {
        if (b.dataset.correct === 'true') b.classList.add('correct');
      });
      state.quiz.missedItems.push(q.item);
      await saveReview(q.item.id, 'again');
      fb.innerHTML = `<span style="color:var(--danger);">❌ ${escapeHtml(q.item.word)} = ${escapeHtml(q.item.meaning)}</span>`;
    }

    document.getElementById('quizScore').textContent = `Skor: ${state.quiz.score}`;
    document.getElementById('quizNextBtn').classList.remove('hidden');
  }

  async function checkTypingQuiz() {
    if (state.quiz.answered) return;
    const q = state.quiz.questions[state.quiz.index];
    const inp = document.getElementById('quizTypeInput');
    const val = inp.value.trim();
    if (!val) return;
    state.quiz.answered = true;
    inp.disabled = true;
    document.getElementById('quizCheckBtn').disabled = true;

    let sim;
    if (state.quiz.mode === 'cloze' && q.cloze) {
      const deck = q.item.deckId ? getDeckById(q.item.deckId) : null;
      const tLang = (deck && deck.targetLang) || getActiveLangMeta().target.code || 'en-US';
      const s1 = window.SemanticSimilarity.evaluateTarget(val, q.cloze.matchedWord, tLang);
      const s2 = window.SemanticSimilarity.evaluateTarget(val, q.item.word, tLang);
      sim = s1.score >= s2.score ? s1 : s2;
    } else {
      sim = evaluateAnswer(val, q.item, (state.quiz.mode === 'dictation' || !q.isT2N) ? 'n2t' : 't2n');
    }
    const isOk = sim.score >= 80;
    const fb = document.getElementById('quizFeedback');
    const detail = state.quiz.mode === 'cloze' && q.cloze
      ? `${q.cloze.fullSentence} (${q.item.word})`
      : `${q.item.word} = ${q.item.meaning}`;

    if (isOk) {
      inp.classList.add('sim-perfect');
      state.quiz.score++;
      await saveReview(q.item.id, 'good');
      fb.innerHTML = `<span style="color:var(--success);">✅ %${sim.score} — ${escapeHtml(detail)}</span>`;
    } else {
      inp.classList.add('sim-low');
      state.quiz.missedItems.push(q.item);
      await saveReview(q.item.id, 'again');
      fb.innerHTML = `<span style="color:var(--danger);">❌ %${sim.score} — ${escapeHtml(detail)}</span>`;
    }
    document.getElementById('quizScore').textContent = `Skor: ${state.quiz.score}`;
    document.getElementById('quizNextBtn').classList.remove('hidden');
  }

  function nextQuizQuestion() {
    if (state.quiz.index + 1 < state.quiz.questions.length) {
      state.quiz.index++;
      renderQuizQuestion();
    } else {
      finishQuiz();
    }
  }

  function finishQuiz() {
    document.getElementById('quizPlayingView').classList.add('hidden');
    document.getElementById('quizResultView').classList.remove('hidden');
    const total = state.quiz.questions.length;
    const pct = total ? Math.round((state.quiz.score / total) * 100) : 0;
    document.getElementById('quizFinalScore').textContent = `%${pct}`;
    document.getElementById('quizFinalDetail').textContent = `${state.quiz.score} / ${total}`;

    const missedEl = document.getElementById('quizMissedList');
    const retryBtn = document.getElementById('quizRetryWrongBtn');
    if (state.quiz.missedItems.length > 0) {
      retryBtn.classList.remove('hidden');
      missedEl.innerHTML = state.quiz.missedItems.map(m =>
        `<div class="missed-item"><strong>${escapeHtml(m.word)}</strong><span>${escapeHtml(m.meaning)}</span></div>`
      ).join('');
    } else {
      retryBtn.classList.add('hidden');
      missedEl.innerHTML = '';
    }
    updateGlobalStats();
  }

  function retryMissedQuiz() {
    if (!state.quiz.missedItems.length) return;
    startQuizFromControls(state.quiz.missedItems);
  }

  // ==========================================================================
  // SEKME 4: RESMİ AUZEF ÜNİTE SINAVI (70 Soru) — Pratik & Süreli Gerçek Sınav
  // ==========================================================================
  function initExamTab() {
    updateExamOverallBadge();
    renderExamHistory();
    if (!state.exam.questions.length) {
      startExam(state.scope.startsWith('unit:') ? 'unit' : 'vize');
    }
  }

  function setExamStyle(style) {
    state.examStyle = style === 'mock' ? 'mock' : 'practice';
    document.getElementById('btnExamPractice').classList.toggle('active-pill', state.examStyle === 'practice');
    document.getElementById('btnExamMock').classList.toggle('active-pill', state.examStyle === 'mock');
    if (state.exam.questions.length) {
      startExam(state.exam.mode);
    }
  }

  function stopExamTimer() {
    if (state.exam.timerId) {
      clearInterval(state.exam.timerId);
      state.exam.timerId = null;
    }
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function updateExamOverallBadge() {
    const bank = window.AUZEF_EXAM || [];
    const correctCount = bank.filter(q => state.examStatsMap[q.id] && state.examStatsMap[q.id].correct > 0 && !state.examStatsMap[q.id].lastWrong).length;
    const el = document.getElementById('examOverallBadge');
    if (el) el.textContent = `${correctCount} / ${bank.length}`;
  }

  function startExam(mode = 'vize', explicitUnit = null) {
    stopExamTimer();
    const bank = window.AUZEF_EXAM || [];
    let pool = [];

    if (mode === 'unit') {
      const u = explicitUnit || (state.scope.startsWith('unit:') ? Number(state.scope.slice(5)) : 1);
      pool = bank.filter(q => q.unit === u);
    } else if (mode === 'vize') {
      pool = fisherYates(bank.filter(q => q.term === 'vize')).slice(0, 20);
    } else if (mode === 'final') {
      pool = fisherYates(bank).slice(0, 20);
    } else if (mode === 'full') {
      pool = bank.slice();
    } else if (mode === 'wrong') {
      pool = bank.filter(q => state.examStatsMap[q.id] && state.examStatsMap[q.id].lastWrong);
      if (pool.length === 0) {
        showToast(window.I18N.t('examNoWrong'));
        return;
      }
    }

    const style = state.examStyle || 'practice';
    const limitSec = mode === 'unit' ? 7 * 60 : (mode === 'full' ? 90 * 60 : (mode === 'wrong' ? Math.max(5, Math.ceil(pool.length * 1.5)) * 60 : 30 * 60));

    state.exam = {
      mode,
      style,
      questions: pool,
      index: 0,
      score: 0,
      answered: false,
      userAnswers: {},
      results: [],
      startedAt: Date.now(),
      durationLimitSec: limitSec,
      remainingSec: limitSec,
      timerId: null
    };

    if (style === 'mock') {
      const badge = document.getElementById('examTimerBadge');
      if (badge) {
        badge.classList.remove('hidden', 'urgent');
        badge.textContent = `⏱️ ${formatDuration(limitSec)}`;
      }
      state.exam.timerId = setInterval(() => {
        state.exam.remainingSec--;
        if (badge) {
          badge.textContent = `⏱️ ${formatDuration(state.exam.remainingSec)}`;
          badge.classList.toggle('urgent', state.exam.remainingSec <= 60);
        }
        if (state.exam.remainingSec <= 0) {
          submitMockExam(true);
        }
      }, 1000);
    } else {
      const badge = document.getElementById('examTimerBadge');
      if (badge) badge.classList.add('hidden');
    }

    document.getElementById('examPlayingView').classList.remove('hidden');
    document.getElementById('examResultView').classList.add('hidden');
    renderExamQuestion();
  }

  function renderExamPalette() {
    const pal = document.getElementById('examPalette');
    if (!pal) return;
    if (state.exam.style !== 'mock') {
      pal.classList.add('hidden');
      return;
    }
    pal.classList.remove('hidden');
    pal.innerHTML = state.exam.questions.map((_, i) => {
      const cls = [
        'palette-btn',
        i === state.exam.index ? 'current' : '',
        state.exam.userAnswers[i] !== undefined ? 'answered' : ''
      ].filter(Boolean).join(' ');
      return `<button type="button" class="${cls}" onclick="window.app.jumpToExamQuestion(${i})">${i + 1}</button>`;
    }).join('');
  }

  function renderExamQuestion() {
    const q = state.exam.questions[state.exam.index];
    const isMock = state.exam.style === 'mock';
    state.exam.answered = false;

    document.getElementById('examCounter').textContent = `${state.exam.index + 1} / ${state.exam.questions.length}`;
    document.getElementById('examUnitTag').textContent = `${window.I18N.t('scopeUnitPrefix')} ${q.unit}: ${q.unitTitle}`;
    document.getElementById('examScore').classList.toggle('hidden', isMock);
    document.getElementById('examScore').textContent = `Skor: ${state.exam.score}`;
    document.getElementById('examQuestionText').textContent = q.question;
    document.getElementById('examPromptTr').textContent = q.promptTr || '';
    document.getElementById('examFeedback').innerHTML = '';
    document.getElementById('examNextBtn').classList.add('hidden');
    document.getElementById('examMockNav').classList.toggle('hidden', !isMock);
    document.getElementById('examHintWrap').classList.toggle('hidden', isMock);

    const hintBox = document.getElementById('examGrammarHintBox');
    hintBox.classList.add('hidden');
    const gram = (window.AUZEF_GRAMMAR || []).find(g => g.unit === q.unit);
    if (gram && gram.topics.length) {
      const t = gram.topics[0];
      hintBox.innerHTML = `<strong>${escapeHtml(t.title)}</strong><p style="margin-top:4px;">${escapeHtml(t.summary)}</p>` +
        (t.tip ? `<p style="margin-top:4px;font-style:italic;">💡 ${escapeHtml(t.tip)}</p>` : '');
    } else {
      hintBox.innerHTML = '';
    }

    const optsEl = document.getElementById('examOptions');
    optsEl.innerHTML = '';
    q.options.forEach((optText, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quiz-opt-btn';
      btn.dataset.correct = (i === q.correctIndex) ? 'true' : 'false';
      if (isMock && state.exam.userAnswers[state.exam.index] === i) {
        btn.classList.add('selected');
      }
      btn.innerHTML = `<strong>${String.fromCharCode(65 + i)})</strong> ${escapeHtml(optText)}`;
      btn.onclick = () => onSelectExamOption(btn, i);
      optsEl.appendChild(btn);
    });

    renderExamPalette();
  }

  function toggleExamGrammarHint() {
    document.getElementById('examGrammarHintBox').classList.toggle('hidden');
  }

  async function onSelectExamOption(btnEl, optIndex) {
    const q = state.exam.questions[state.exam.index];
    const btns = document.querySelectorAll('#examOptions .quiz-opt-btn');

    if (state.exam.style === 'mock') {
      state.exam.userAnswers[state.exam.index] = optIndex;
      btns.forEach((b, i) => b.classList.toggle('selected', i === optIndex));
      renderExamPalette();
      return;
    }

    if (state.exam.answered) return;
    state.exam.answered = true;
    const isCorrect = optIndex === q.correctIndex;
    btns.forEach(b => { b.disabled = true; });

    const fb = document.getElementById('examFeedback');
    if (isCorrect) {
      btnEl.classList.add('correct');
      state.exam.score++;
      fb.innerHTML = `<span style="color:var(--success);">✅ ${escapeHtml(q.answer)}</span>`;
    } else {
      btnEl.classList.add('wrong');
      btns.forEach(b => { if (b.dataset.correct === 'true') b.classList.add('correct'); });
      fb.innerHTML = `<span style="color:var(--danger);">❌ ${escapeHtml(q.answer)}</span>`;
    }

    const prev = state.examStatsMap[q.id] || { questionId: q.id, unit: q.unit, attempts: 0, correct: 0, lastWrong: false, lastAt: null };
    prev.attempts++;
    if (isCorrect) prev.correct++;
    prev.lastWrong = !isCorrect;
    prev.lastAt = Date.now();
    state.examStatsMap[q.id] = prev;
    await window.DilciDB.put('examStats', prev);

    state.exam.results.push({ question: q, userIdx: optIndex, correct: isCorrect });
    document.getElementById('examScore').textContent = `Skor: ${state.exam.score}`;
    document.getElementById('examNextBtn').classList.remove('hidden');
    updateExamOverallBadge();
  }

  function jumpToExamQuestion(idx) {
    if (idx < 0 || idx >= state.exam.questions.length) return;
    state.exam.index = idx;
    renderExamQuestion();
  }

  function prevExamQuestion() {
    if (state.exam.index > 0) {
      state.exam.index--;
      renderExamQuestion();
    }
  }

  function nextExamQuestion() {
    if (state.exam.index + 1 < state.exam.questions.length) {
      state.exam.index++;
      renderExamQuestion();
    } else if (state.exam.style === 'mock') {
      submitMockExam(false);
    } else {
      finishExam();
    }
  }

  async function submitMockExam(autoSubmitted) {
    stopExamTimer();
    if (autoSubmitted) showToast(window.I18N.t('examTimeUp'));

    state.exam.score = 0;
    state.exam.results = [];
    const updates = [];
    for (let i = 0; i < state.exam.questions.length; i++) {
      const q = state.exam.questions[i];
      const uIdx = state.exam.userAnswers[i];
      const isCorrect = uIdx === q.correctIndex;
      if (isCorrect) state.exam.score++;
      state.exam.results.push({ question: q, userIdx: uIdx, correct: isCorrect });

      const prev = state.examStatsMap[q.id] || { questionId: q.id, unit: q.unit, attempts: 0, correct: 0, lastWrong: false, lastAt: null };
      prev.attempts++;
      if (isCorrect) prev.correct++;
      prev.lastWrong = !isCorrect;
      prev.lastAt = Date.now();
      state.examStatsMap[q.id] = prev;
      updates.push(prev);
    }
    await window.DilciDB.putMany('examStats', updates);
    updateExamOverallBadge();
    await finishExam();
  }

  async function finishExam() {
    stopExamTimer();
    document.getElementById('examPlayingView').classList.add('hidden');
    document.getElementById('examResultView').classList.remove('hidden');
    const total = state.exam.questions.length;
    const pct = total ? Math.round((state.exam.score / total) * 100) : 0;
    document.getElementById('examFinalScore').textContent = `%${pct}`;
    document.getElementById('examFinalDetail').textContent = `${state.exam.score} / ${total}`;

    const elapsedSec = Math.max(1, Math.round((Date.now() - (state.exam.startedAt || Date.now())) / 1000));
    const session = {
      id: `sess-${Date.now()}`,
      mode: state.exam.mode,
      style: state.exam.style,
      score: state.exam.score,
      total,
      percent: pct,
      durationSec: elapsedSec,
      finishedAt: Date.now()
    };
    state.examSessions.unshift(session);
    state.examSessions = state.examSessions.slice(0, 30);
    await window.DilciDB.put('examSessions', session);
    renderExamHistory();

    const byUnit = {};
    state.exam.results.forEach(r => {
      const u = r.question.unit;
      if (!byUnit[u]) byUnit[u] = { ok: 0, tot: 0 };
      byUnit[u].tot++;
      if (r.correct) byUnit[u].ok++;
    });

    document.getElementById('examBreakdown').innerHTML = Object.keys(byUnit)
      .sort((a, b) => Number(a) - Number(b))
      .map(u => `<div class="breakdown-item"><span>${window.I18N.t('scopeUnitPrefix')} ${u}</span><strong>${byUnit[u].ok} / ${byUnit[u].tot}</strong></div>`)
      .join('');

    const missed = state.exam.results.filter(r => !r.correct);
    const reviewWrap = document.getElementById('examReviewWrap');
    const reviewList = document.getElementById('examReviewList');
    if (missed.length > 0 && reviewWrap && reviewList) {
      reviewWrap.classList.remove('hidden');
      reviewList.innerHTML = missed.map(r => {
        const yours = r.userIdx !== undefined ? r.question.options[r.userIdx] : window.I18N.t('examBlankAnswer');
        return `<div class="exam-review-item">
          <div><strong>${window.I18N.t('scopeUnitPrefix')} ${r.question.unit}:</strong> ${escapeHtml(r.question.question)}</div>
          <div style="margin-top:4px;font-size:0.8rem;">
            <span style="color:var(--danger);">${escapeHtml(window.I18N.t('examYourAnswer'))}: ${escapeHtml(yours)}</span> •
            <span style="color:var(--success);font-weight:700;">${escapeHtml(window.I18N.t('examCorrectAnswer'))}: ${escapeHtml(r.question.answer)}</span>
          </div>
        </div>`;
      }).join('');
    } else if (reviewWrap) {
      reviewWrap.classList.add('hidden');
    }

    document.getElementById('examRetryWrongBtn').classList.toggle('hidden', missed.length === 0);
  }

  function renderExamHistory() {
    const el = document.getElementById('examHistoryList');
    if (!el) return;
    if (!state.examSessions || state.examSessions.length === 0) {
      el.innerHTML = `<p class="muted">${escapeHtml(window.I18N.t('examNoHistory'))}</p>`;
      return;
    }
    el.innerHTML = state.examSessions.slice(0, 10).map(s => {
      const d = new Date(s.finishedAt || Date.now());
      const dateStr = `${d.toLocaleDateString()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      return `<div class="exam-history-row">
        <span><strong>${escapeHtml(s.mode.toUpperCase())}</strong> • <span class="badge-pill ${s.style === 'mock' ? 'badge-learning' : 'badge-due'}">${s.style === 'mock' ? '⏱️ MOCK' : '📖 PRATİK'}</span></span>
        <span>${dateStr} • ${formatDuration(s.durationSec || 0)}</span>
        <strong style="color:${s.percent >= 70 ? 'var(--success)' : 'var(--danger)'};">%${s.percent} (${s.score}/${s.total})</strong>
      </div>`;
    }).join('');
  }

  // ==========================================================================
  // SEKME 5: DİLBİLGİSİ
  // ==========================================================================
  function renderGrammarTab() {
    const list = document.getElementById('grammarList');
    if (!list) return;
    let units = window.AUZEF_GRAMMAR || [];
    if (state.scope === 'vize') units = units.filter(u => u.term === 'vize');
    else if (state.scope === 'final') units = units.filter(u => u.term === 'final');
    else if (state.scope.startsWith('unit:')) {
      const n = Number(state.scope.slice(5));
      units = units.filter(u => u.unit === n);
    }

    document.getElementById('grammarScopeLabel').textContent = `${units.length} ${window.I18N.t('scopeUnitPrefix')}`;
    list.innerHTML = units.map(g => `
      <article class="grammar-card">
        <div class="grammar-card-head">
          <h3>${window.I18N.t('scopeUnitPrefix')} ${g.unit}: ${escapeHtml(g.unitTitle)}</h3>
          <span class="badge-pill ${g.term === 'vize' ? 'badge-due' : 'badge-learning'}">${g.term.toUpperCase()}</span>
        </div>
        ${g.topics.map(t => `
          <div class="grammar-topic">
            <h4>${escapeHtml(t.title)}</h4>
            <p>${escapeHtml(t.summary)}</p>
            ${t.formula ? `<div class="grammar-formula">${escapeHtml(t.formula)}</div>` : ''}
            ${t.examples && t.examples.length ? `<ul class="grammar-examples">${t.examples.map(ex => `<li><strong>${escapeHtml(ex.en)}</strong> — <span>${escapeHtml(ex.tr)}</span></li>`).join('')}</ul>` : ''}
            ${t.tip ? `<div class="grammar-tip">💡 <strong>${escapeHtml(window.I18N.t('grammarTipLabel'))}:</strong> ${escapeHtml(t.tip)}</div>` : ''}
          </div>
        `).join('')}
        <div class="grammar-actions">
          <button type="button" class="btn btn-xs" onclick="window.app.focusUnitAndTab(${g.unit}, 'table')">📋 ${escapeHtml(window.I18N.t('grammarActionWords'))}</button>
          <button type="button" class="btn btn-xs" onclick="window.app.focusUnitAndTab(${g.unit}, 'flashcard')">🎴 ${escapeHtml(window.I18N.t('grammarActionFlashcard'))}</button>
          <button type="button" class="btn btn-xs btn-primary" onclick="window.app.focusUnitExam(${g.unit})">📝 ${escapeHtml(window.I18N.t('grammarActionExam'))}</button>
        </div>
      </article>
    `).join('');
  }

  function focusUnitAndTab(unit, tab) {
    state.activeDeckId = 'auzef-yd1';
    state.scope = `unit:${unit}`;
    renderSelectors();
    updateContextTabVisibility();
    switchTab(tab);
  }

  function focusUnitExam(unit) {
    state.activeDeckId = 'auzef-yd1';
    state.scope = `unit:${unit}`;
    renderSelectors();
    updateContextTabVisibility();
    switchTab('exam');
    startExam('unit', unit);
  }

  // ==========================================================================
  // SEKME 6: İSTATİSTİKLER & DESTE YÖNETİMİ
  // ==========================================================================
  function updateGlobalStats() {
    const words = getScopedWords();
    let mastered = 0, learning = 0, newCount = 0, due = 0;
    words.forEach(w => {
      const p = getProgress(w.id);
      if (p.status === 'mastered') mastered++;
      else if (p.status === 'learning') learning++;
      else newCount++;
      if (window.SRS.isDue(p)) due++;
    });

    const act = window.SRS.normalizeDailyActivity(state.dailyActivity);
    state.dailyActivity = act;

    setText('globalGoalBadge', `🔥 ${act.todayCount} / ${act.dailyGoal} ${window.I18N.t('dailyGoal')}`);
    setText('globalDueBadge', `⏰ ${due} ${window.I18N.t('dueBadge')}`);
    setText('globalNewCount', `${newCount} ${window.I18N.t('newCount')}`);
    setText('globalLearningCount', `${learning} ${window.I18N.t('learningCount')}`);
    setText('globalMasteredCount', `${mastered} ${window.I18N.t('masteredCount')}`);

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
      if (window.SRS.isDue(p)) due++;
    });

    setText('statTotalWords', words.length);
    setText('statMastered', mastered);
    setText('statLearning', learning);
    setText('statDue', due);
    setText('statNew', newCount);
    setText('statStreak', state.dailyActivity ? (state.dailyActivity.streakDays || 0) : 0);

    // Weak units recommendation + 14-unit mastery map
    const weakUnitsSec = document.getElementById('weakUnitsSection');
    const weakUnitsGrid = document.getElementById('weakUnitsGrid');
    const mapSection = document.getElementById('unitMasterySection');
    const mapGrid = document.getElementById('unitMapGrid');
    if (hasExamPack()) {
      mapSection.classList.remove('hidden');
      if (weakUnitsSec) weakUnitsSec.classList.remove('hidden');
      const auzefWords = window.AUZEF_WORDS || [];
      const examBank = window.AUZEF_EXAM || [];
      const unitScores = (window.AUZEF_UNITS || []).map(u => {
        const uw = auzefWords.filter(w => w.unit === u.unit);
        const um = uw.filter(w => getProgress(w.id).status === 'mastered').length;
        const vocabPct = uw.length ? Math.round((um / uw.length) * 100) : 0;
        const uq = examBank.filter(q => q.unit === u.unit);
        const uqAttempted = uq.filter(q => state.examStatsMap[q.id] && state.examStatsMap[q.id].attempts > 0).length;
        const uqOk = uq.filter(q => state.examStatsMap[q.id] && state.examStatsMap[q.id].correct > 0 && !state.examStatsMap[q.id].lastWrong).length;
        const examPct = uq.length ? Math.round((uqOk / uq.length) * 100) : 0;
        const combined = uqAttempted > 0 ? Math.round(vocabPct * 0.6 + examPct * 0.4) : vocabPct;
        return { u, um, totalW: uw.length, uqOk, totalQ: uq.length, vocabPct, examPct, combined };
      });

      if (weakUnitsGrid) {
        const weakest = unitScores.filter(x => x.combined < 85).sort((a, b) => a.combined - b.combined).slice(0, 3);
        weakUnitsGrid.innerHTML = weakest.length
          ? weakest.map(x => `
            <div class="weak-unit-card">
              <div class="unit-map-top">
                <span>${window.I18N.t('scopeUnitPrefix')} ${x.u.unit}: ${escapeHtml(x.u.title)}</span>
                <span class="badge-pill badge-learning">%${x.combined}</span>
              </div>
              <div class="button-group">
                <button type="button" class="btn btn-xs" onclick="window.app.focusUnitAndTab(${x.u.unit}, 'table')">📋 ${escapeHtml(window.I18N.t('statsStudyBtn'))}</button>
                <button type="button" class="btn btn-xs btn-primary" onclick="window.app.focusUnitExam(${x.u.unit})">📝 5 Q</button>
              </div>
            </div>
          `).join('')
          : `<p class="muted">${escapeHtml(window.I18N.t('statsAllStrong'))}</p>`;
      }

      mapGrid.innerHTML = unitScores.map(x => `
          <div class="unit-map-card">
            <div class="unit-map-top">
              <span>${window.I18N.t('scopeUnitPrefix')} ${x.u.unit}: ${escapeHtml(x.u.title)}</span>
              <span class="badge-pill ${x.vocabPct >= 80 ? 'badge-mastered' : 'badge-due'}">%${x.vocabPct}</span>
            </div>
            <div class="progress-bar-bg"><div class="progress-bar-fill" style="width:${x.vocabPct}%"></div></div>
            <div class="unit-map-meta">
              <span>${x.um}/${x.totalW}</span>
              <span>Sınav: ${x.uqOk}/${x.totalQ}</span>
              <button type="button" class="btn btn-xs" onclick="window.app.focusUnitAndTab(${x.u.unit}, 'table')">${escapeHtml(window.I18N.t('statsStudyBtn'))}</button>
            </div>
          </div>
      `).join('');
    } else {
      mapSection.classList.add('hidden');
      if (weakUnitsSec) weakUnitsSec.classList.add('hidden');
    }

    // Weak words
    const weak = getWordsForDeckId(state.activeDeckId)
      .map(w => ({ word: w, prog: getProgress(w.id) }))
      .filter(x => (x.prog.wrongCount || 0) > 0)
      .sort((a, b) => b.prog.wrongCount - a.prog.wrongCount)
      .slice(0, 15);

    const weakEl = document.getElementById('weakWordsList');
    weakEl.innerHTML = weak.length
      ? weak.map(x => `<div class="weak-item"><span><strong>${escapeHtml(x.word.word)}</strong> — ${escapeHtml(x.word.meaning)}</span><span class="badge-pill badge-new">×${x.prog.wrongCount}</span></div>`).join('')
      : `<p class="muted">${escapeHtml(window.I18N.t('statsNoWeak'))}</p>`;

    // Deck management
    const decksEl = document.getElementById('decksList');
    decksEl.innerHTML = getAllDecks().map(d => {
      const lang = window.getLanguage(d.targetLang || 'en-US');
      const count = getWordsForDeckId(d.id).length;
      const safeId = escapeAttr(d.id);
      const name = d.id === 'auzef-yd1' ? window.I18N.t('deckAuzef') : (d.id === 'core-100' ? window.I18N.t('deckCore') : d.name);
      return `
        <div class="deck-item">
          <div class="deck-item-info">
            <strong>${lang.flag} ${escapeHtml(name)}</strong>
            <span>${count} kelime • ${escapeHtml(d.targetLang)} → ${escapeHtml(d.nativeLang)}</span>
          </div>
          <div class="button-group">
            <button type="button" class="btn btn-xs" title="${escapeAttr(window.I18N.t('btnShareDeck'))}" onclick="window.app.shareDeckById('${safeId}', false)">🔗</button>
            <button type="button" class="btn btn-xs btn-primary" onclick="window.app.selectDeck('${safeId}')">${escapeHtml(window.I18N.t('statsStudyBtn'))}</button>
            ${!d.isBuiltIn ? `<button type="button" class="btn btn-xs btn-danger" onclick="window.app.deleteDeck('${safeId}')">${escapeHtml(window.I18N.t('statsDeleteBtn'))}</button>` : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  async function selectDeck(deckId) {
    state.activeDeckId = deckId;
    state.scope = 'all';
    await window.DilciDB.setMeta('activeDeckId', deckId);
    renderSelectors();
    updateContextTabVisibility();
    switchTab('table');
  }

  async function deleteDeck(deckId) {
    const msg = state.uiLang === 'en' ? 'Delete this deck and all its words?' : 'Bu desteyi ve içindeki tüm kelimeleri silmek istiyor musunuz?';
    if (!confirm(msg)) return;
    await window.DilciDB.deleteDeckWithWords(deckId);
    state.customDecks = state.customDecks.filter(d => d.id !== deckId);
    state.customWords = state.customWords.filter(w => w.deckId !== deckId);
    if (state.activeDeckId === deckId) state.activeDeckId = 'auzef-yd1';
    renderSelectors();
    updateContextTabVisibility();
    renderStatsTab();
    updateGlobalStats();
  }

  function practiceWeakWords() {
    const weak = getWordsForDeckId(state.activeDeckId)
      .filter(w => (getProgress(w.id).wrongCount || 0) > 0 || getProgress(w.id).status === 'learning');
    if (weak.length === 0) {
      showToast(window.I18N.t('statsNoWeak'));
      return;
    }
    switchTab('flashcard');
    initFlashcards('all', weak);
  }

  async function exportFullBackup() {
    const data = await window.DilciDB.exportBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dilci-backup-${window.SRS.getTodayDateStr()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(window.I18N.t('toastBackupExported'));
  }

  async function importFullBackupFile(inputEl) {
    const file = inputEl.files && inputEl.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await window.DilciDB.importBackup(parsed);
      showToast(window.I18N.t('toastBackupRestored'));
      setTimeout(() => location.reload(), 600);
    } catch (e) {
      showToast(window.I18N.t('toastInvalidBackup'));
    }
    inputEl.value = '';
  }

  async function resetAllProgress() {
    const msg = state.uiLang === 'en' ? 'Reset all learning progress and exam stats? (Custom decks are kept)' : 'Tüm öğrenme ilerlemesi ve sınav istatistikleri sıfırlansın mı? (Özel desteler korunur)';
    if (!confirm(msg)) return;
    state.progressMap = {};
    state.examStatsMap = {};
    state.answersMap = {};
    state.dailyActivity = window.SRS.createEmptyDailyActivity();
    await Promise.all([
      window.DilciDB.clearStore('progress'),
      window.DilciDB.clearStore('examStats'),
      window.DilciDB.clearStore('answers'),
      window.DilciDB.setMeta('dailyActivity', state.dailyActivity)
    ]);
    refreshActiveTab();
    updateGlobalStats();
  }

  // ==========================================================================
  // SMART IMPORT & NEW DECK MODAL
  // ==========================================================================
  function openImportModal(forceNewDeck = false) {
    const sel = document.getElementById('importDestSelect');
    const decks = getAllDecks();
    sel.innerHTML = `<option value="__new__">${escapeHtml(window.I18N.t('modalNewDeckOpt'))}</option>` +
      decks.map(d => `<option value="${escapeAttr(d.id)}">${escapeHtml(d.name)}</option>`).join('');
    sel.value = forceNewDeck ? '__new__' : (state.activeDeckId === 'all' ? '__new__' : state.activeDeckId);
    onImportDestChange();
    state.importGrid = null;
    state.importPreviewRows = [];
    document.getElementById('importInput').value = '';
    const urlInp = document.getElementById('importUrlInput');
    if (urlInp) urlInp.value = '';
    const bm = document.getElementById('bookmarkletLink');
    if (bm && window.Share) {
      bm.setAttribute('href', window.Share.buildBookmarkletCode());
    }
    document.getElementById('importPreviewSection').classList.add('hidden');
    document.getElementById('importModal').classList.add('active');
  }

  function loadImportGrid(grid) {
    if (!grid || !grid.rawRows || grid.rawRows.length === 0) {
      state.importGrid = null;
      document.getElementById('importPreviewSection').classList.add('hidden');
      return;
    }
    state.importGrid = {
      format: grid.format,
      hasHeader: grid.hasHeader,
      headers: grid.headers.slice(),
      rawRows: grid.rawRows.slice(),
      columnConfigs: grid.suggestedColumns.map(c => Object.assign({}, c)),
      excludedRows: new Set()
    };
    const hdrCb = document.getElementById('importHasHeader');
    if (hdrCb) hdrCb.checked = Boolean(grid.hasHeader);
    renderImportGridPreview();
  }

  function renderImportGridPreview() {
    const g = state.importGrid;
    const sec = document.getElementById('importPreviewSection');
    if (!g || g.rawRows.length === 0) {
      sec.classList.add('hidden');
      return;
    }
    sec.classList.remove('hidden');

    const skipFirst = Boolean(document.getElementById('importHasHeader')?.checked);
    const dedupe = document.getElementById('importDedupe')?.checked !== false;
    const destId = document.getElementById('importDestSelect').value;
    const existingSet = new Set(
      destId !== '__new__' ? getWordsForDeckId(destId).map(w => w.word.toLowerCase()) : []
    );

    const mapped = window.Importer.buildMappedImport(g.rawRows, g.columnConfigs, {
      skipFirstRow: skipFirst,
      deduplicate: dedupe,
      existingWordsSet: existingSet,
      excludedRowIndices: g.excludedRows
    });

    const dupNote = mapped.skippedDuplicates > 0
      ? ` • ${window.I18N.t('importDupSkipped', { count: mapped.skippedDuplicates })}`
      : '';
    document.getElementById('previewMeta').textContent = `${g.format} • ${mapped.rows.length} kayıt${dupNote}`;

    const roleOpts = [
      ['visible', window.I18N.t('roleVisible')],
      ['verify', window.I18N.t('roleVerify')],
      ['hidden', window.I18N.t('roleHidden')],
      ['meta:category', window.I18N.t('roleCategory')],
      ['meta:unit', window.I18N.t('roleUnit')],
      ['meta:note', window.I18N.t('roleNote')],
      ['ignore', window.I18N.t('roleIgnore')]
    ];

    const headEl = document.getElementById('importPreviewHead');
    headEl.innerHTML = `<tr>
      <th>#</th>
      ${g.columnConfigs.map((cfg, idx) => `
        <th class="col-mapper-th">
          <div class="col-mapper-box">
            <input type="text" class="col-mapper-name" value="${escapeAttr(cfg.label)}" onchange="window.app.onImportColChange(${idx}, 'label', this.value)">
            <select class="col-mapper-role" onchange="window.app.onImportColChange(${idx}, 'role', this.value)">
              ${roleOpts.map(([val, lbl]) => `<option value="${val}" ${cfg.role === val ? 'selected' : ''}>${escapeHtml(lbl)}</option>`).join('')}
            </select>
            <label class="col-mapper-speak">
              <input type="checkbox" ${cfg.speak ? 'checked' : ''} onchange="window.app.onImportColChange(${idx}, 'speak', this.checked)">
              <span>🔊 ${escapeHtml(window.I18N.t('importSpeakShort'))}</span>
            </label>
          </div>
        </th>
      `).join('')}
      <th>×</th>
    </tr>`;

    const bodyEl = document.getElementById('importPreviewBody');
    const startIdx = skipFirst ? 1 : 0;
    let shown = 0;
    const trs = [];
    for (let r = startIdx; r < g.rawRows.length && shown < 10; r++) {
      if (g.excludedRows.has(r)) continue;
      shown++;
      trs.push(`<tr>
        <td>${shown}</td>
        ${g.columnConfigs.map(cfg => `<td>${escapeHtml(g.rawRows[r][cfg.index] || '')}</td>`).join('')}
        <td><button type="button" class="preview-del-btn" title="Remove" onclick="window.app.excludeImportRow(${r})">×</button></td>
      </tr>`);
    }
    const remaining = g.rawRows.length - startIdx - g.excludedRows.size - shown;
    if (remaining > 0) {
      trs.push(`<tr><td colspan="${g.columnConfigs.length + 2}" style="text-align:center;color:var(--text-muted);">+${remaining} ...</td></tr>`);
    }
    bodyEl.innerHTML = trs.join('');
  }

  function onImportColChange(idx, field, val) {
    if (!state.importGrid || !state.importGrid.columnConfigs[idx]) return;
    state.importGrid.columnConfigs[idx][field] = val;
    if (field === 'role' && val === 'verify' && idx > 0) {
      state.importGrid.columnConfigs[idx].lang = 'native';
    } else if (field === 'role' && val === 'visible') {
      state.importGrid.columnConfigs[idx].lang = 'target';
    }
    renderImportGridPreview();
  }

  function onImportOptionChange() {
    renderImportGridPreview();
  }

  function excludeImportRow(rowIdx) {
    if (!state.importGrid) return;
    state.importGrid.excludedRows.add(rowIdx);
    renderImportGridPreview();
  }

  // ==========================================================================
  // STAGE 2: SERVERLESS SHARE (#share=...), REMOTE URL, BOOKMARKLET & SHORTCUTS
  // ==========================================================================
  async function handleUrlHash() {
    const hash = (typeof location !== 'undefined' && location.hash) ? location.hash : '';
    if (!hash || !window.Share) return;

    if (hash.startsWith('#share=')) {
      const token = hash.slice(7);
      try {
        const deck = await window.Share.decodeTokenToDeck(token);
        openImportModal(true);
        document.getElementById('newDeckName').value = deck.name;
        document.getElementById('newDeckTargetLang').value = window.getLanguage(deck.targetLang).code;
        document.getElementById('newDeckNativeLang').value = window.getLanguage(deck.nativeLang).code;
        setImportPreview('Paylaşılan Deste', deck.rows, 0);
        showToast(window.I18N.t('toastShareImported'));
      } catch (e) {
        showToast(window.I18N.t('toastUrlError'));
      }
      clearUrlHash();
    } else if (hash.startsWith('#import=')) {
      const token = hash.slice(8);
      try {
        const payload = window.Share.decodeImportPayload(token);
        openImportModal(true);
        document.getElementById('newDeckName').value = payload.source || 'Web Import';
        document.getElementById('importInput').value = payload.text;
        runImportPreviewFromTextarea();
        showToast(window.I18N.t('toastImportReceived', { source: payload.source || 'web' }));
      } catch (e) {
        showToast(window.I18N.t('toastUrlError'));
      }
      clearUrlHash();
    }
  }

  function clearUrlHash() {
    if (typeof history !== 'undefined' && history.replaceState) {
      history.replaceState(null, '', location.pathname + location.search);
    }
  }

  async function shareActiveDeck() {
    const deckId = state.activeDeckId === 'all' ? 'auzef-yd1' : state.activeDeckId;
    await shareDeckById(deckId, true);
  }

  async function shareDeckById(deckId, useCurrentScope) {
    if (!window.Share) return;
    const deck = getDeckById(deckId);
    let words = getWordsForDeckId(deckId);
    let shareName = deck.name;

    if (useCurrentScope && state.scope !== 'all') {
      words = getScopedWords();
      shareName = `${deck.name} — ${state.scope}`;
    }

    if (!words.length) return;
    const token = await window.Share.encodeDeckToToken({
      name: shareName,
      targetLang: deck.targetLang,
      nativeLang: deck.nativeLang
    }, words);

    if (token.length > window.Share.MAX_SHARE_TOKEN_LEN) {
      showToast(window.I18N.t('toastShareTooLarge', { len: token.length }));
      return;
    }

    const url = window.Share.buildShareUrl(null, token);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(url);
        showToast(window.I18N.t('toastLinkCopied', { count: words.length }));
        return;
      } catch (e) {}
    }
    prompt(window.I18N.t('btnShareDeck'), url);
  }

  async function fetchImportUrl() {
    const urlInp = document.getElementById('importUrlInput');
    const rawUrl = urlInp ? urlInp.value.trim() : '';
    if (!rawUrl) return;
    const btn = document.getElementById('btnFetchUrl');
    if (btn) btn.disabled = true;
    try {
      const res = await window.Importer.fetchFromUrl(rawUrl);
      document.getElementById('importInput').value = res.rawText;
      setImportPreview(res.format, res.rows, res.skipped);
      const nameInp = document.getElementById('newDeckName');
      if (nameInp && !nameInp.value.trim()) {
        try {
          const u = new URL(res.url);
          nameInp.value = decodeURIComponent(u.pathname.split('/').pop() || u.hostname).replace(/\.(csv|tsv|txt|json)$/i, '');
        } catch (e) {}
      }
      showToast(window.I18N.t('toastUrlFetched', { count: res.rows.length }));
    } catch (e) {
      showToast(window.I18N.t('toastUrlError'));
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function copyBookmarkletCode() {
    if (!window.Share) return;
    const code = window.Share.buildBookmarkletCode();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(code);
        showToast(window.I18N.t('toastBookmarkletCopied'));
        return;
      } catch (e) {}
    }
    prompt('Bookmarklet:', code);
  }

  function openShortcutsModal() {
    document.getElementById('shortcutsModal').classList.add('active');
  }

  function closeShortcutsModal() {
    document.getElementById('shortcutsModal').classList.remove('active');
  }

  function closeImportModal() {
    document.getElementById('importModal').classList.remove('active');
  }

  function onImportDestChange() {
    const isNew = document.getElementById('importDestSelect').value === '__new__';
    document.getElementById('newDeckFields').classList.toggle('hidden', !isNew);
  }

  async function handleImportFile(file) {
    if (!file) return;
    const text = await file.text();
    document.getElementById('importInput').value = text;
    runImportPreviewFromTextarea();
  }

  function runImportPreviewFromTextarea() {
    const raw = document.getElementById('importInput').value;
    if (!raw.trim()) {
      document.getElementById('importPreviewSection').classList.add('hidden');
      state.importGrid = null;
      state.importPreviewRows = [];
      return;
    }
    const grid = window.Importer.parseRawGrid(raw);
    loadImportGrid(grid);
  }

  function setImportPreview(format, rows, skipped) {
    const rawRows = [['Word', 'Meaning', 'Example'], ...(rows || []).map(r => [r.word || '', r.meaning || '', r.example || ''])];
    loadImportGrid({
      format,
      hasHeader: true,
      headers: ['Kelime', 'Anlam', 'Örnek'],
      rawRows,
      suggestedColumns: [
        { index: 0, label: 'Kelime', role: 'visible', speak: true, lang: 'target' },
        { index: 1, label: 'Anlam', role: 'verify', speak: false, lang: 'native' },
        { index: 2, label: 'Örnek', role: 'hidden', speak: false, lang: 'target' }
      ]
    });
  }

  function swapImportPreview() {
    if (!state.importGrid || state.importGrid.columnConfigs.length < 2) return;
    const cfgs = state.importGrid.columnConfigs;
    const visIdx = cfgs.findIndex(c => c.role === 'visible');
    const verIdx = cfgs.findIndex(c => c.role === 'verify');
    if (visIdx !== -1 && verIdx !== -1) {
      cfgs[visIdx].role = 'verify';
      cfgs[visIdx].lang = 'native';
      cfgs[visIdx].speak = false;
      cfgs[verIdx].role = 'visible';
      cfgs[verIdx].lang = 'target';
      cfgs[verIdx].speak = true;
      renderImportGridPreview();
    }
  }

  async function saveImportData() {
    if (!state.importGrid) {
      runImportPreviewFromTextarea();
    }
    if (!state.importGrid) {
      showToast(state.uiLang === 'en' ? 'No words parsed.' : 'Ayrıştırılacak kelime bulunamadı.');
      return;
    }

    const skipFirst = Boolean(document.getElementById('importHasHeader')?.checked);
    const dedupe = document.getElementById('importDedupe')?.checked !== false;
    let targetDeckId = document.getElementById('importDestSelect').value;
    const existingSet = new Set(
      targetDeckId !== '__new__' ? getWordsForDeckId(targetDeckId).map(w => w.word.toLowerCase()) : []
    );

    const mapped = window.Importer.buildMappedImport(state.importGrid.rawRows, state.importGrid.columnConfigs, {
      skipFirstRow: skipFirst,
      deduplicate: dedupe,
      existingWordsSet: existingSet,
      excludedRowIndices: state.importGrid.excludedRows
    });

    if (mapped.rows.length === 0) {
      showToast(state.uiLang === 'en' ? 'No new words to import.' : 'İçe aktarılacak yeni kelime yok.');
      return;
    }

    if (targetDeckId === '__new__') {
      const name = document.getElementById('newDeckName').value.trim() || `Deste ${state.customDecks.length + 1}`;
      const customCode = document.getElementById('newDeckCustomCode').value.trim();
      const targetLang = customCode || document.getElementById('newDeckTargetLang').value || 'en-US';
      const nativeLang = document.getElementById('newDeckNativeLang').value || 'tr-TR';
      targetDeckId = 'deck-' + Date.now();
      const newDeck = {
        id: targetDeckId,
        name,
        targetLang,
        nativeLang,
        columns: mapped.deckColumns,
        description: '',
        isBuiltIn: false,
        hasExam: false,
        hasGrammar: false,
        createdAt: Date.now()
      };
      state.customDecks.push(newDeck);
      await window.DilciDB.put('decks', newDeck);
    } else if (mapped.deckColumns.some(c => c.key.startsWith('col_'))) {
      // Save custom column schema on existing deck if extra columns were mapped
      const deck = getDeckById(targetDeckId);
      if (deck.isBuiltIn) {
        const ov = { id: deck.id, columns: mapped.deckColumns };
        state.deckOverridesMap[deck.id] = ov;
        await window.DilciDB.put('deckOverrides', ov);
      } else {
        deck.columns = mapped.deckColumns;
        await window.DilciDB.put('decks', deck);
      }
    }

    const baseTs = Date.now();
    const newWords = mapped.rows.map((r, i) => ({
      id: `${targetDeckId}-${baseTs}-${i}`,
      deckId: targetDeckId,
      unit: Number(r.unit) || 0,
      category: r.category || '',
      word: r.word,
      meaning: r.meaning,
      example: r.example || '',
      note: r.note || '',
      favorite: false,
      extra: r.extra || {}
    }));

    state.customWords.push(...newWords);
    await window.DilciDB.putMany('words', newWords);

    state.activeDeckId = targetDeckId;
    state.scope = 'all';
    await window.DilciDB.setMeta('activeDeckId', targetDeckId);

    closeImportModal();
    renderSelectors();
    updateContextTabVisibility();
    populateVoiceSelect();
    switchTab('table');
    const msg = window.I18N.t('toastAddedWords', { count: newWords.length }) +
      (mapped.skippedDuplicates ? ` (${window.I18N.t('importDupSkipped', { count: mapped.skippedDuplicates })})` : '');
    showToast(msg);
  }

  // ==========================================================================
  // STAGE 3A: FAVORITES, WORD EDIT / ADD / DELETE & LIVE COLUMN CONFIG
  // ==========================================================================
  function findWordById(id) {
    return getWordsForDeckId('all').find(w => w.id === id) || null;
  }

  function isBuiltInWordId(id) {
    return String(id || '').startsWith('auzef-') || String(id || '').startsWith('core-');
  }

  async function toggleFavorite(wordId) {
    const item = findWordById(wordId);
    if (!item) return;
    const nextFav = !item.favorite;
    if (isBuiltInWordId(wordId)) {
      const ov = Object.assign({ id: wordId }, state.wordOverridesMap[wordId] || {}, { favorite: nextFav });
      state.wordOverridesMap[wordId] = ov;
      await window.DilciDB.put('wordOverrides', ov);
    } else {
      const custom = state.customWords.find(w => w.id === wordId);
      if (custom) {
        custom.favorite = nextFav;
        await window.DilciDB.put('words', custom);
      }
    }
    if (state.activeTab === 'table') renderTable();
    else if (state.activeTab === 'flashcard') renderCurrentFlashcard();
  }

  function toggleFlashcardFavorite() {
    const item = state.flashcard.deck[state.flashcard.index];
    if (item) toggleFavorite(item.id);
  }

  function openWordModal(wordId = null) {
    state.editingWordId = wordId;
    state.editingWordIsBuiltIn = wordId ? isBuiltInWordId(wordId) : false;
    const titleEl = document.getElementById('wordModalTitle');
    const delBtn = document.getElementById('btnWordDelete');
    const resetBtn = document.getElementById('btnWordResetOverride');

    const item = wordId ? findWordById(wordId) : null;
    titleEl.textContent = item ? `✏️ ${window.I18N.t('wordModalEditTitle')}` : `➕ ${window.I18N.t('wordModalAddTitle')}`;

    document.getElementById('wmWord').value = item ? (item.word || '') : '';
    document.getElementById('wmMeaning').value = item ? (item.meaning || '') : '';
    document.getElementById('wmExample').value = item ? (item.example || '') : '';
    document.getElementById('wmCategory').value = item ? (item.category || '') : '';
    document.getElementById('wmUnit').value = item ? (item.unit || 0) : 0;
    document.getElementById('wmNote').value = item ? (item.note || '') : '';
    document.getElementById('wmFavorite').checked = item ? Boolean(item.favorite) : false;

    const customWrap = document.getElementById('wordCustomFields');
    const extraCols = getActiveDeckColumns().filter(c => c.key.startsWith('col_'));
    customWrap.innerHTML = extraCols.map(c => `
      <div class="form-row">
        <label>${escapeHtml(c.label)}</label>
        <input type="text" class="text-input wm-extra-input" data-col-key="${escapeAttr(c.key)}" value="${escapeAttr(getItemColumnValue(item, c.key))}">
      </div>
    `).join('');

    delBtn.classList.toggle('hidden', !item || state.editingWordIsBuiltIn);
    resetBtn.classList.toggle('hidden', !item || !state.editingWordIsBuiltIn || !state.wordOverridesMap[wordId]);
    document.getElementById('wordModal').classList.add('active');
  }

  function closeWordModal() {
    document.getElementById('wordModal').classList.remove('active');
  }

  async function saveWordModal() {
    const word = document.getElementById('wmWord').value.trim();
    if (!word) return;
    const meaning = document.getElementById('wmMeaning').value.trim();
    const example = document.getElementById('wmExample').value.trim();
    const category = document.getElementById('wmCategory').value.trim();
    const unit = Number(document.getElementById('wmUnit').value) || 0;
    const note = document.getElementById('wmNote').value.trim();
    const favorite = document.getElementById('wmFavorite').checked;
    const extra = {};
    document.querySelectorAll('.wm-extra-input').forEach(inp => {
      extra[inp.dataset.colKey] = inp.value.trim();
    });

    if (state.editingWordId) {
      if (state.editingWordIsBuiltIn) {
        const ov = { id: state.editingWordId, word, meaning, example, category, unit, note, favorite, extra };
        state.wordOverridesMap[state.editingWordId] = ov;
        await window.DilciDB.put('wordOverrides', ov);
      } else {
        const custom = state.customWords.find(w => w.id === state.editingWordId);
        if (custom) {
          Object.assign(custom, { word, meaning, example, category, unit, note, favorite, extra: Object.assign({}, custom.extra || {}, extra) });
          await window.DilciDB.put('words', custom);
        }
      }
    } else {
      const targetDeckId = state.activeDeckId === 'all' ? 'auzef-yd1' : state.activeDeckId;
      const newWord = {
        id: `${targetDeckId}-manual-${Date.now()}`,
        deckId: targetDeckId,
        unit,
        category,
        word,
        meaning,
        example,
        note,
        favorite,
        extra
      };
      state.customWords.push(newWord);
      await window.DilciDB.put('words', newWord);
    }

    closeWordModal();
    renderSelectors();
    refreshActiveTab();
    updateGlobalStats();
    showToast(window.I18N.t('toastWordSaved'));
  }

  async function deleteEditingWord() {
    if (!state.editingWordId || state.editingWordIsBuiltIn) return;
    await window.DilciDB.remove('words', state.editingWordId);
    state.customWords = state.customWords.filter(w => w.id !== state.editingWordId);
    closeWordModal();
    refreshActiveTab();
    updateGlobalStats();
    showToast(window.I18N.t('toastWordDeleted'));
  }

  async function resetEditingWordOverride() {
    if (!state.editingWordId) return;
    await window.DilciDB.remove('wordOverrides', state.editingWordId);
    delete state.wordOverridesMap[state.editingWordId];
    closeWordModal();
    refreshActiveTab();
    updateGlobalStats();
    showToast(window.I18N.t('toastSaved'));
  }

  function openColumnsModal() {
    state.draftColumns = getActiveDeckColumns().map(c => Object.assign({}, c));
    renderColumnsModalList();
    document.getElementById('columnsModal').classList.add('active');
  }

  function closeColumnsModal() {
    document.getElementById('columnsModal').classList.remove('active');
  }

  function renderColumnsModalList() {
    const el = document.getElementById('colConfigList');
    if (!el) return;
    el.innerHTML = state.draftColumns.map((c, idx) => `
      <div class="col-config-row">
        <input type="text" class="text-input" value="${escapeAttr(c.label)}" onchange="window.app.updateDraftColumn(${idx}, 'label', this.value)">
        <select class="select-input select-sm" onchange="window.app.updateDraftColumn(${idx}, 'mode', this.value)">
          <option value="visible" ${c.mode === 'visible' ? 'selected' : ''}>${escapeHtml(window.I18N.t('roleVisible'))}</option>
          <option value="verify" ${c.mode === 'verify' ? 'selected' : ''}>${escapeHtml(window.I18N.t('roleVerify'))}</option>
          <option value="hidden" ${c.mode === 'hidden' ? 'selected' : ''}>${escapeHtml(window.I18N.t('roleHidden'))}</option>
        </select>
        <select class="select-input select-sm" onchange="window.app.updateDraftColumn(${idx}, 'lang', this.value)">
          <option value="target" ${c.lang !== 'native' ? 'selected' : ''}>${escapeHtml(window.I18N.t('colLangTarget'))}</option>
          <option value="native" ${c.lang === 'native' ? 'selected' : ''}>${escapeHtml(window.I18N.t('colLangNative'))}</option>
        </select>
        <label class="checkbox-inline"><input type="checkbox" ${c.speak ? 'checked' : ''} onchange="window.app.updateDraftColumn(${idx}, 'speak', this.checked)">🔊</label>
        <div class="button-group">
          <button type="button" class="btn btn-xs" onclick="window.app.moveDraftColumn(${idx}, -1)">↑</button>
          <button type="button" class="btn btn-xs" onclick="window.app.moveDraftColumn(${idx}, 1)">↓</button>
          ${c.key.startsWith('col_') ? `<button type="button" class="btn btn-xs btn-danger" onclick="window.app.removeDraftColumn(${idx})">×</button>` : ''}
        </div>
      </div>
    `).join('');
  }

  function updateDraftColumn(idx, field, val) {
    if (!state.draftColumns[idx]) return;
    state.draftColumns[idx][field] = val;
  }

  function addDraftColumn() {
    state.draftColumns.push({
      key: `col_${Date.now()}`,
      label: `Sütun ${state.draftColumns.length + 1}`,
      mode: 'verify',
      speak: false,
      lang: 'target'
    });
    renderColumnsModalList();
  }

  function moveDraftColumn(idx, delta) {
    const target = idx + delta;
    if (target < 0 || target >= state.draftColumns.length) return;
    const tmp = state.draftColumns[idx];
    state.draftColumns[idx] = state.draftColumns[target];
    state.draftColumns[target] = tmp;
    renderColumnsModalList();
  }

  function removeDraftColumn(idx) {
    if (state.draftColumns.length <= 1) return;
    state.draftColumns.splice(idx, 1);
    renderColumnsModalList();
  }

  async function resetDeckColumns() {
    const deckId = state.activeDeckId === 'all' ? 'auzef-yd1' : state.activeDeckId;
    const deck = getDeckById(deckId);
    if (deck.isBuiltIn) {
      await window.DilciDB.remove('deckOverrides', deckId);
      delete state.deckOverridesMap[deckId];
    } else {
      delete deck.columns;
      await window.DilciDB.put('decks', deck);
    }
    closeColumnsModal();
    refreshActiveTab();
    showToast(window.I18N.t('toastColumnsSaved'));
  }

  async function saveDeckColumns() {
    const deckId = state.activeDeckId === 'all' ? 'auzef-yd1' : state.activeDeckId;
    const deck = getDeckById(deckId);
    const cols = state.draftColumns.map(c => Object.assign({}, c));
    if (deck.isBuiltIn) {
      const ov = { id: deckId, columns: cols };
      state.deckOverridesMap[deckId] = ov;
      await window.DilciDB.put('deckOverrides', ov);
    } else {
      deck.columns = cols;
      await window.DilciDB.put('decks', deck);
    }
    closeColumnsModal();
    refreshActiveTab();
    showToast(window.I18N.t('toastColumnsSaved'));
  }

  // ==========================================================================
  // UTILITIES
  // ==========================================================================
  function getStatusLabel(status) {
    if (status === 'mastered') return window.I18N.t('statusMastered');
    if (status === 'learning') return window.I18N.t('statusLearning');
    return window.I18N.t('statusNew');
  }

  function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  }

  function escapeHtml(text) {
    if (!text) return '';
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function escapeAttr(text) {
    return escapeHtml(text);
  }

  function escapeJsAttr(text) {
    return escapeHtml(String(text || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
  }

  function cssEscape(str) {
    return String(str).replace(/["\\]/g, '\\$&');
  }

  let toastTimer = null;
  function showToast(msg) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
  }

  window.app = {
    installPwa,
    toggleTheme,
    toggleUiLang,
    toggleAudioPopover,
    clearAudioCache,
    testAudio,
    toggleDirection,
    switchTab,
    onTableFilterChange,
    onTableInput,
    onTableColInput,
    onInputKeydown,
    speakText,
    toggleRowPeek,
    toggleAllMeanings,
    toggleAllExamples,
    markWordReview,
    speakWordById,
    clearAllAnswers,
    toggleFavorite,
    toggleFlashcardFavorite,
    openWordModal,
    closeWordModal,
    saveWordModal,
    deleteEditingWord,
    resetEditingWordOverride,
    openColumnsModal,
    closeColumnsModal,
    updateDraftColumn,
    addDraftColumn,
    moveDraftColumn,
    removeDraftColumn,
    resetDeckColumns,
    saveDeckColumns,
    onImportColChange,
    onImportOptionChange,
    excludeImportRow,
    initFlashcards,
    shuffleFlashcards,
    flipFlashcard,
    nextFlashcard,
    prevFlashcard,
    speakCurrentFlashcard,
    rateFlashcard,
    startQuizFromControls,
    speakQuizPrompt,
    checkTypingQuiz,
    nextQuizQuestion,
    retryMissedQuiz,
    startExam,
    toggleExamGrammarHint,
    nextExamQuestion,
    focusUnitAndTab,
    focusUnitExam,
    selectDeck,
    deleteDeck,
    practiceWeakWords,
    exportFullBackup,
    importFullBackupFile,
    resetAllProgress,
    openImportModal,
    closeImportModal,
    onImportDestChange,
    handleImportFile,
    swapImportPreview,
    saveImportData,
    shareActiveDeck,
    shareDeckById,
    fetchImportUrl,
    copyBookmarkletCode,
    openShortcutsModal,
    closeShortcutsModal,
    speakDictation,
    revealQuizHint,
    setExamStyle,
    jumpToExamQuestion,
    prevExamQuestion,
    submitMockExam,
    startAudioPrefetch,
    cancelAudioPrefetch
  };
})();
