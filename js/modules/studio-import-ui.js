/**
 * js/modules/studio-import-ui.js - N-Sütunlu İçe Aktarma, URL, Bookmarklet, #share= ve Kelime Düzenleyici
 */
(function (root) {
  'use strict';

  function core() { return root.DilciCore; }

  // ==========================================================================
  // SMART IMPORT MODAL
  // ==========================================================================
  function openImportModal(forceNewDeck = false) {
    const c = core();
    const sel = document.getElementById('importDestSelect');
    const decks = c.getAllDecks();
    sel.innerHTML = `<option value="__new__">${c.escapeHtml(window.I18N.t('modalNewDeckOpt'))}</option>` +
      decks.map(d => `<option value="${c.escapeAttr(d.id)}">${c.escapeHtml(d.name)}</option>`).join('');
    sel.value = forceNewDeck ? '__new__' : c.getActiveDeckId();
    onImportDestChange();
    c.state.importGrid = null;
    document.getElementById('importInput').value = '';
    const urlInp = document.getElementById('importUrlInput');
    if (urlInp) urlInp.value = '';
    const bm = document.getElementById('bookmarkletLink');
    if (bm && window.Share) bm.setAttribute('href', window.Share.buildBookmarkletCode());
    document.getElementById('importPreviewSection').classList.add('hidden');
    document.getElementById('importModal').classList.add('active');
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

  function loadImportGrid(grid) {
    const c = core();
    if (!grid || !grid.rawRows || grid.rawRows.length === 0) {
      c.state.importGrid = null;
      document.getElementById('importPreviewSection').classList.add('hidden');
      return;
    }
    c.state.importGrid = {
      format: grid.format,
      hasHeader: grid.hasHeader,
      headers: grid.headers.slice(),
      rawRows: grid.rawRows.slice(),
      columnConfigs: grid.suggestedColumns.map(col => Object.assign({}, col)),
      excludedRows: new Set()
    };
    const hdrCb = document.getElementById('importHasHeader');
    if (hdrCb) hdrCb.checked = Boolean(grid.hasHeader);
    renderImportGridPreview();
  }

  function renderImportGridPreview() {
    const c = core();
    const g = c.state.importGrid;
    const sec = document.getElementById('importPreviewSection');
    if (!g || g.rawRows.length === 0) { sec.classList.add('hidden'); return; }
    sec.classList.remove('hidden');

    const skipFirst = Boolean(document.getElementById('importHasHeader')?.checked);
    const dedupe = document.getElementById('importDedupe')?.checked !== false;
    const destId = document.getElementById('importDestSelect').value;
    const existingSet = new Set(destId !== '__new__' ? c.getWordsForDeckId(destId).map(w => w.word.toLowerCase()) : []);

    const mapped = window.Importer.buildMappedImport(g.rawRows, g.columnConfigs, {
      skipFirstRow: skipFirst, deduplicate: dedupe, existingWordsSet: existingSet, excludedRowIndices: g.excludedRows
    });

    const dupNote = mapped.skippedDuplicates > 0 ? ` • ${window.I18N.t('importDupSkipped', { count: mapped.skippedDuplicates })}` : '';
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

    document.getElementById('importPreviewHead').innerHTML = `<tr>
      <th>#</th>
      ${g.columnConfigs.map((cfg, idx) => `
        <th class="col-mapper-th">
          <div class="col-mapper-box">
            <input type="text" class="col-mapper-name" value="${c.escapeAttr(cfg.label)}" onchange="window.app.onImportColChange(${idx}, 'label', this.value)">
            <select class="col-mapper-role" onchange="window.app.onImportColChange(${idx}, 'role', this.value)">
              ${roleOpts.map(([val, lbl]) => `<option value="${val}" ${cfg.role === val ? 'selected' : ''}>${c.escapeHtml(lbl)}</option>`).join('')}
            </select>
            <label class="col-mapper-speak">
              <input type="checkbox" ${cfg.speak ? 'checked' : ''} onchange="window.app.onImportColChange(${idx}, 'speak', this.checked)">
              <span>🔊 ${c.escapeHtml(window.I18N.t('importSpeakShort'))}</span>
            </label>
          </div>
        </th>
      `).join('')}
      <th>×</th>
    </tr>`;

    const startIdx = skipFirst ? 1 : 0;
    let shown = 0;
    const trs = [];
    for (let r = startIdx; r < g.rawRows.length && shown < 10; r++) {
      if (g.excludedRows.has(r)) continue;
      shown++;
      trs.push(`<tr>
        <td>${shown}</td>
        ${g.columnConfigs.map(cfg => `<td>${c.escapeHtml(g.rawRows[r][cfg.index] || '')}</td>`).join('')}
        <td><button type="button" class="preview-del-btn" title="Remove" onclick="window.app.excludeImportRow(${r})">×</button></td>
      </tr>`);
    }
    const remaining = g.rawRows.length - startIdx - g.excludedRows.size - shown;
    if (remaining > 0) {
      trs.push(`<tr><td colspan="${g.columnConfigs.length + 2}" style="text-align:center;color:var(--text-muted);">+${remaining} ...</td></tr>`);
    }
    document.getElementById('importPreviewBody').innerHTML = trs.join('');
  }

  function onImportColChange(idx, field, val) {
    const c = core();
    if (!c.state.importGrid || !c.state.importGrid.columnConfigs[idx]) return;
    c.state.importGrid.columnConfigs[idx][field] = val;
    if (field === 'role' && val === 'verify' && idx > 0) c.state.importGrid.columnConfigs[idx].lang = 'native';
    else if (field === 'role' && val === 'visible') c.state.importGrid.columnConfigs[idx].lang = 'target';
    renderImportGridPreview();
  }

  function onImportOptionChange() { renderImportGridPreview(); }

  function excludeImportRow(rowIdx) {
    const c = core();
    if (!c.state.importGrid) return;
    c.state.importGrid.excludedRows.add(rowIdx);
    renderImportGridPreview();
  }

  function runImportPreviewFromTextarea() {
    const c = core();
    const raw = document.getElementById('importInput').value;
    if (!raw.trim()) {
      document.getElementById('importPreviewSection').classList.add('hidden');
      c.state.importGrid = null;
      return;
    }
    loadImportGrid(window.Importer.parseRawGrid(raw));
  }

  function setImportPreview(format, rows) {
    const rawRows = [['Word', 'Meaning', 'Example'], ...(rows || []).map(r => [r.word || '', r.meaning || '', r.example || ''])];
    loadImportGrid({
      format, hasHeader: true, headers: ['Kelime', 'Anlam', 'Örnek'], rawRows,
      suggestedColumns: [
        { index: 0, label: 'Kelime', role: 'visible', speak: true, lang: 'target' },
        { index: 1, label: 'Anlam', role: 'verify', speak: false, lang: 'native' },
        { index: 2, label: 'Örnek', role: 'hidden', speak: false, lang: 'target' }
      ]
    });
  }

  function swapImportPreview() {
    const c = core();
    if (!c.state.importGrid || c.state.importGrid.columnConfigs.length < 2) return;
    const cfgs = c.state.importGrid.columnConfigs;
    const visIdx = cfgs.findIndex(col => col.role === 'visible');
    const verIdx = cfgs.findIndex(col => col.role === 'verify');
    if (visIdx !== -1 && verIdx !== -1) {
      cfgs[visIdx].role = 'verify'; cfgs[visIdx].lang = 'native'; cfgs[visIdx].speak = false;
      cfgs[verIdx].role = 'visible'; cfgs[verIdx].lang = 'target'; cfgs[verIdx].speak = true;
      renderImportGridPreview();
    }
  }

  async function saveImportData() {
    const c = core();
    if (!c.state.importGrid) runImportPreviewFromTextarea();
    if (!c.state.importGrid) {
      c.showToast(c.state.uiLang === 'en' ? 'No words parsed.' : 'Ayrıştırılacak kelime bulunamadı.');
      return;
    }

    const skipFirst = Boolean(document.getElementById('importHasHeader')?.checked);
    const dedupe = document.getElementById('importDedupe')?.checked !== false;
    let targetDeckId = document.getElementById('importDestSelect').value;
    const existingSet = new Set(targetDeckId !== '__new__' ? c.getWordsForDeckId(targetDeckId).map(w => w.word.toLowerCase()) : []);

    const mapped = window.Importer.buildMappedImport(c.state.importGrid.rawRows, c.state.importGrid.columnConfigs, {
      skipFirstRow: skipFirst, deduplicate: dedupe, existingWordsSet: existingSet, excludedRowIndices: c.state.importGrid.excludedRows
    });

    if (mapped.rows.length === 0) {
      c.showToast(c.state.uiLang === 'en' ? 'No new words to import.' : 'İçe aktarılacak yeni kelime yok.');
      return;
    }

    if (targetDeckId === '__new__') {
      const name = document.getElementById('newDeckName').value.trim() || `Deste ${c.state.customDecks.length + 1}`;
      const customCode = document.getElementById('newDeckCustomCode').value.trim();
      const targetLang = customCode || document.getElementById('newDeckTargetLang').value || 'en-US';
      const nativeLang = document.getElementById('newDeckNativeLang').value || 'tr-TR';
      targetDeckId = 'deck-' + Date.now();
      const newDeck = {
        id: targetDeckId, name, targetLang, nativeLang,
        columns: mapped.deckColumns, description: '',
        isBuiltIn: false, hasExam: false, hasGrammar: false, createdAt: Date.now()
      };
      c.state.customDecks.push(newDeck);
      await window.DilciDB.put('decks', newDeck);
    } else if (mapped.deckColumns.some(col => col.key.startsWith('col_'))) {
      const deck = c.getDeckById(targetDeckId);
      if (deck.isBuiltIn) {
        const ov = { id: deck.id, columns: mapped.deckColumns };
        c.state.deckOverridesMap[deck.id] = ov;
        await window.DilciDB.put('deckOverrides', ov);
      } else {
        deck.columns = mapped.deckColumns;
        await window.DilciDB.put('decks', deck);
      }
    }

    const baseTs = Date.now();
    const newWords = mapped.rows.map((r, i) => ({
      id: `${targetDeckId}-${baseTs}-${i}`, deckId: targetDeckId,
      unit: Number(r.unit) || 0, category: r.category || '',
      word: r.word, meaning: r.meaning, example: r.example || '',
      note: r.note || '', favorite: false, extra: r.extra || {}
    }));

    c.state.customWords.push(...newWords);
    await window.DilciDB.putMany('words', newWords);

    closeImportModal();
    if (targetDeckId === 'auzef-yd1') {
      c.state.workspace = 'auzef';
    } else {
      c.state.workspace = 'studio';
      c.state.studioDeckId = targetDeckId;
    }
    c.state.scope = 'all';
    await window.DilciDB.setMeta('workspace', c.state.workspace);
    await window.DilciDB.setMeta('studioDeckId', c.state.studioDeckId);
    c.updateWorkspaceUI();
    c.renderSelectors();
    c.switchTab('table');
    c.showToast(window.I18N.t('toastAddedWords', { count: newWords.length }) +
      (mapped.skippedDuplicates ? ` (${window.I18N.t('importDupSkipped', { count: mapped.skippedDuplicates })})` : ''));
  }

  // ==========================================================================
  // URL HASH (#share= / #import=), REMOTE URL & BOOKMARKLET
  // ==========================================================================
  async function handleUrlHash() {
    const c = core();
    const hash = (typeof location !== 'undefined' && location.hash) ? location.hash : '';
    if (!hash || !window.Share) return;

    if (hash.startsWith('#share=')) {
      try {
        const deck = await window.Share.decodeTokenToDeck(hash.slice(7));
        c.switchWorkspace('studio');
        openImportModal(true);
        document.getElementById('newDeckName').value = deck.name;
        document.getElementById('newDeckTargetLang').value = window.getLanguage(deck.targetLang).code;
        document.getElementById('newDeckNativeLang').value = window.getLanguage(deck.nativeLang).code;
        setImportPreview('Paylaşılan Deste', deck.rows);
        c.showToast(window.I18N.t('toastShareImported'));
      } catch (e) {
        c.showToast(window.I18N.t('toastUrlError'));
      }
      clearUrlHash();
    } else if (hash.startsWith('#import=')) {
      try {
        const payload = window.Share.decodeImportPayload(hash.slice(8));
        c.switchWorkspace('studio');
        openImportModal(true);
        document.getElementById('newDeckName').value = payload.source || 'Web Import';
        document.getElementById('importInput').value = payload.text;
        runImportPreviewFromTextarea();
        c.showToast(window.I18N.t('toastImportReceived', { source: payload.source || 'web' }));
      } catch (e) {
        c.showToast(window.I18N.t('toastUrlError'));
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
    const c = core();
    await shareDeckById(c.getActiveDeckId(), true);
  }

  async function shareDeckById(deckId, useCurrentScope) {
    const c = core();
    if (!window.Share) return;
    const deck = c.getDeckById(deckId);
    let words = c.getWordsForDeckId(deckId);
    let shareName = deck.name;
    if (useCurrentScope && c.state.scope !== 'all') {
      words = c.getScopedWords();
      shareName = `${deck.name} — ${c.state.scope}`;
    }
    if (!words.length) return;

    const token = await window.Share.encodeDeckToToken({
      name: shareName, targetLang: deck.targetLang, nativeLang: deck.nativeLang
    }, words);

    if (token.length > window.Share.MAX_SHARE_TOKEN_LEN) {
      c.showToast(window.I18N.t('toastShareTooLarge', { len: token.length }));
      return;
    }

    const url = window.Share.buildShareUrl(null, token);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(url);
        c.showToast(window.I18N.t('toastLinkCopied', { count: words.length }));
        return;
      } catch (e) {}
    }
    prompt(window.I18N.t('btnShareDeck'), url);
  }

  async function fetchImportUrl() {
    const c = core();
    const urlInp = document.getElementById('importUrlInput');
    const rawUrl = urlInp ? urlInp.value.trim() : '';
    if (!rawUrl) return;
    const btn = document.getElementById('btnFetchUrl');
    if (btn) btn.disabled = true;
    try {
      const res = await window.Importer.fetchFromUrl(rawUrl);
      document.getElementById('importInput').value = res.rawText;
      loadImportGrid(window.Importer.parseRawGrid(res.rawText));
      const nameInp = document.getElementById('newDeckName');
      if (nameInp && !nameInp.value.trim()) {
        try {
          const u = new URL(res.url);
          nameInp.value = decodeURIComponent(u.pathname.split('/').pop() || u.hostname).replace(/\.(csv|tsv|txt|json)$/i, '');
        } catch (e) {}
      }
      c.showToast(window.I18N.t('toastUrlFetched', { count: res.rows.length }));
    } catch (e) {
      c.showToast(window.I18N.t('toastUrlError'));
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function copyBookmarkletCode() {
    const c = core();
    if (!window.Share) return;
    const code = window.Share.buildBookmarkletCode();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(code);
        c.showToast(window.I18N.t('toastBookmarkletCopied'));
        return;
      } catch (e) {}
    }
    prompt('Bookmarklet:', code);
  }

  // ==========================================================================
  // WORD EDIT / ADD / DELETE / RESET OVERRIDE
  // ==========================================================================
  function openWordModal(wordId = null) {
    const c = core();
    c.state.editingWordId = wordId;
    c.state.editingWordIsBuiltIn = wordId ? c.isBuiltInWordId(wordId) : false;
    const item = wordId ? c.findWordById(wordId) : null;

    document.getElementById('wordModalTitle').textContent = item
      ? `✏️ ${window.I18N.t('wordModalEditTitle')}`
      : `➕ ${window.I18N.t('wordModalAddTitle')}`;
    document.getElementById('wmWord').value = item ? (item.word || '') : '';
    document.getElementById('wmMeaning').value = item ? (item.meaning || '') : '';
    document.getElementById('wmExample').value = item ? (item.example || '') : '';
    document.getElementById('wmCategory').value = item ? (item.category || '') : '';
    document.getElementById('wmUnit').value = item ? (item.unit || 0) : 0;
    document.getElementById('wmNote').value = item ? (item.note || '') : '';
    document.getElementById('wmFavorite').checked = item ? Boolean(item.favorite) : false;

    const customWrap = document.getElementById('wordCustomFields');
    const extraCols = c.state.workspace === 'studio'
      ? c.getActiveDeckColumns().filter(col => col.key.startsWith('col_'))
      : [];
    customWrap.innerHTML = extraCols.map(col => `
      <div class="form-row">
        <label>${c.escapeHtml(col.label)}</label>
        <input type="text" class="text-input wm-extra-input" data-col-key="${c.escapeAttr(col.key)}" value="${c.escapeAttr(c.getItemColumnValue(item, col.key))}">
      </div>
    `).join('');

    document.getElementById('btnWordDelete').classList.toggle('hidden', !item || c.state.editingWordIsBuiltIn);
    document.getElementById('btnWordResetOverride').classList.toggle('hidden', !item || !c.state.editingWordIsBuiltIn || !c.state.wordOverridesMap[wordId]);
    document.getElementById('wordModal').classList.add('active');
  }

  function closeWordModal() {
    document.getElementById('wordModal').classList.remove('active');
  }

  async function saveWordModal() {
    const c = core();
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

    if (c.state.editingWordId) {
      if (c.state.editingWordIsBuiltIn) {
        const ov = { id: c.state.editingWordId, word, meaning, example, category, unit, note, favorite, extra };
        c.state.wordOverridesMap[c.state.editingWordId] = ov;
        await window.DilciDB.put('wordOverrides', ov);
      } else {
        const custom = c.state.customWords.find(w => w.id === c.state.editingWordId);
        if (custom) {
          Object.assign(custom, { word, meaning, example, category, unit, note, favorite, extra: Object.assign({}, custom.extra || {}, extra) });
          await window.DilciDB.put('words', custom);
        }
      }
    } else {
      const targetDeckId = c.getActiveDeckId();
      const newWord = {
        id: `${targetDeckId}-manual-${Date.now()}`, deckId: targetDeckId,
        unit, category, word, meaning, example, note, favorite, extra
      };
      c.state.customWords.push(newWord);
      await window.DilciDB.put('words', newWord);
    }

    closeWordModal();
    c.renderSelectors();
    c.refreshActiveTab();
    c.updateGlobalStats();
    c.showToast(window.I18N.t('toastWordSaved'));
  }

  async function deleteEditingWord() {
    const c = core();
    if (!c.state.editingWordId || c.state.editingWordIsBuiltIn) return;
    await window.DilciDB.remove('words', c.state.editingWordId);
    c.state.customWords = c.state.customWords.filter(w => w.id !== c.state.editingWordId);
    closeWordModal();
    c.refreshActiveTab();
    c.updateGlobalStats();
    c.showToast(window.I18N.t('toastWordDeleted'));
  }

  async function resetEditingWordOverride() {
    const c = core();
    if (!c.state.editingWordId) return;
    await window.DilciDB.remove('wordOverrides', c.state.editingWordId);
    delete c.state.wordOverridesMap[c.state.editingWordId];
    closeWordModal();
    c.refreshActiveTab();
    c.updateGlobalStats();
    c.showToast(window.I18N.t('toastSaved'));
  }

  root.DilciStudioImport = {
    openImportModal,
    closeImportModal,
    onImportDestChange,
    handleImportFile,
    loadImportGrid,
    renderImportGridPreview,
    onImportColChange,
    onImportOptionChange,
    excludeImportRow,
    runImportPreviewFromTextarea,
    swapImportPreview,
    saveImportData,
    handleUrlHash,
    shareActiveDeck,
    shareDeckById,
    fetchImportUrl,
    copyBookmarkletCode,
    openWordModal,
    closeWordModal,
    saveWordModal,
    deleteEditingWord,
    resetEditingWordOverride
  };
}(typeof self !== 'undefined' ? self : this));
