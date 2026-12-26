/**
 * js/modules/table-dynamic.js - Dil Stüdyosu Dinamik Çok Sütunlu Tablo & Sütun Ayarları Motoru
 * Her sütun: Açık (visible), Doğrula + Altında Blur Cevap (verify), Gizli Blur (hidden)
 */
(function (root) {
  'use strict';

  function core() { return root.DilciCore; }

  function render(rows) {
    const c = core();
    const thead = document.getElementById('vocabTableHead');
    const tbody = document.getElementById('vocabTableBody');
    if (!thead || !tbody) return;

    const cols = c.getActiveDeckColumns();
    const { target, native } = c.getActiveLangMeta();
    const deckId = c.getActiveDeckId();
    const showUnitCol = c.getWordsForDeckId(deckId).some(w => (w.unit || 0) > 0 || Boolean(w.category));

    thead.innerHTML = `<tr>
      <th class="col-no">${c.escapeHtml(window.I18N.t('thNo'))}</th>
      <th class="col-status-dot">${c.escapeHtml(window.I18N.t('thStatus'))}</th>
      <th class="col-star">⭐</th>
      ${showUnitCol ? `<th class="col-unit">${c.escapeHtml(window.I18N.t('thUnit'))}</th>` : ''}
      ${cols.map(col => `<th class="${col.mode === 'verify' ? 'col-input' : (col.key === 'example' ? 'col-example' : 'col-word')}">${c.escapeHtml(col.label)}${col.mode === 'verify' ? ' ✍️' : (col.mode === 'hidden' ? ' 🙈' : '')}</th>`).join('')}
      <th class="col-actions">${c.escapeHtml(window.I18N.t('thActions'))}</th>
    </tr>`;

    const colSpan = 4 + (showUnitCol ? 1 : 0) + cols.length;
    if (!rows || rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${colSpan}" style="text-align:center;padding:32px;color:var(--text-muted);">${c.escapeHtml(window.I18N.t('emptyTable'))}</td></tr>`;
      return;
    }

    const uLetter = window.I18N.t('scopeUnitPrefix').charAt(0);
    tbody.innerHTML = rows.map((item, idx) => {
      const prog = c.getProgress(item.id);
      const revealed = c.state.revealedRows.has(item.id);
      const safeId = c.escapeAttr(item.id);
      const unitBadge = item.unit
        ? `<span class="unit-tag">${uLetter}${item.unit}</span>`
        : `<span class="unit-tag">—</span>`;
      const catText = item.category ? `<span class="cat-sub">${c.escapeHtml(item.category)}</span>` : '';

      const dynamicCells = cols.map(col => {
        const val = c.getItemColumnValue(item, col.key);
        const dir = col.lang === 'native' ? native.dir : target.dir;
        const langCode = col.lang === 'native' ? native.code : target.code;
        const safeKey = c.escapeAttr(col.key);
        const speakBtn = (col.speak && val)
          ? `<button type="button" class="btn-audio" title="Listen" onclick="event.stopPropagation(); window.app.speakText('${c.escapeJsAttr(val)}', '${c.escapeAttr(langCode)}')">🔊</button>`
          : '';

        if (col.mode === 'visible') {
          const noteHtml = (col.key === 'word' && item.note)
            ? `<span class="note-indicator" title="${c.escapeAttr(item.note)}">💡 ${c.escapeHtml(item.note)}</span>`
            : '';
          return `<td class="col-word" dir="${dir}"><div class="word-cell"><span>${c.escapeHtml(val)}</span>${speakBtn}</div>${noteHtml}</td>`;
        }

        if (col.mode === 'verify') {
          const ans = c.getColAnswer(item.id, col.key);
          let simClass = '';
          let scoreBadge = '';
          if (ans.trim().length > 0) {
            const sim = c.evaluateColumnValue(ans, val, col.lang);
            if (sim.level !== 'none') {
              simClass = sim.colorClass;
              scoreBadge = `<span class="sim-score-badge ${sim.colorClass} show">%${sim.score}</span>`;
            }
          }
          const maskCls = (!c.state.isMeaningsVisible && !revealed) ? 'cell-masked' : 'cell-revealed';
          const ph = col.lang === 'native' ? window.I18N.t('inputPlaceholderTr') : window.I18N.t('inputPlaceholderTarget');
          return `<td class="col-input">
            <div class="verify-cell">
              <div class="input-wrapper">
                <input type="text" class="student-input ${simClass}" data-id="${safeId}" data-col="${safeKey}" dir="${dir}"
                  value="${c.escapeAttr(ans)}" placeholder="${c.escapeAttr(ph)}"
                  oninput="window.app.onTableColInput(this, '${safeId}', '${safeKey}', '${c.escapeAttr(col.lang)}')"
                  onkeydown="window.app.onInputKeydown(event, '${safeKey}')">
                ${scoreBadge}
              </div>
              <div class="verify-answer-peek ${maskCls}" data-cell="meaning" dir="${dir}" onclick="window.app.toggleRowPeek('${safeId}')">${c.escapeHtml(val)}${speakBtn}</div>
            </div>
          </td>`;
        }

        const isEx = col.key === 'example';
        const isVis = isEx ? c.state.isExamplesVisible : c.state.isMeaningsVisible;
        const maskCls = (!isVis && !revealed) ? 'cell-masked' : 'cell-revealed';
        return `<td class="${isEx ? 'col-example' : 'col-meaning'} ${maskCls}" data-cell="${isEx ? 'example' : 'meaning'}" dir="${dir}" onclick="window.app.toggleRowPeek('${safeId}')">${c.escapeHtml(val)}${speakBtn}</td>`;
      }).join('');

      return `
        <tr data-id="${safeId}">
          <td class="col-no">${idx + 1}</td>
          <td class="col-status-dot"><span class="status-dot dot-${prog.status}" title="${c.escapeAttr(c.getStatusLabel(prog.status))}"></span></td>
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

  async function onColInput(inputElem, wordId, colKey, colLang) {
    const c = core();
    const val = inputElem.value;
    const ansKey = `${wordId}:col:${colKey}`;
    c.state.answersMap[ansKey] = val;
    window.DilciDB.put('answers', { key: ansKey, value: val });

    const item = c.findWordById(wordId);
    if (!item) return;
    const targetVal = c.getItemColumnValue(item, colKey);

    const wrapper = inputElem.parentElement;
    let badge = wrapper.querySelector('.sim-score-badge');

    if (val.trim().length > 0) {
      const sim = c.evaluateColumnValue(val, targetVal, colLang);
      inputElem.classList.remove('sim-perfect', 'sim-good', 'sim-partial', 'sim-low');
      if (sim.colorClass) inputElem.classList.add(sim.colorClass);
      if (!badge) {
        badge = document.createElement('span');
        wrapper.appendChild(badge);
      }
      badge.className = `sim-score-badge ${sim.colorClass} show`;
      badge.textContent = `%${sim.score}`;

      if (sim.score >= 85) {
        const rec = await c.saveReview(wordId, 'easy');
        c.updateRowDot(wordId, rec.status);
      } else if (sim.score >= 45) {
        const rec = c.getProgress(wordId);
        if (rec.status === 'new') {
          const updated = await c.saveReview(wordId, 'hard');
          c.updateRowDot(wordId, updated.status);
        }
      }
    } else {
      inputElem.classList.remove('sim-perfect', 'sim-good', 'sim-partial', 'sim-low');
      if (badge) badge.classList.remove('show');
    }
  }

  function openColumnsModal() {
    const c = core();
    c.state.draftColumns = c.getActiveDeckColumns().map(col => Object.assign({}, col));
    renderColumnsModalList();
    document.getElementById('columnsModal').classList.add('active');
  }

  function closeColumnsModal() {
    document.getElementById('columnsModal').classList.remove('active');
  }

  function renderColumnsModalList() {
    const c = core();
    const el = document.getElementById('colConfigList');
    if (!el) return;
    el.innerHTML = c.state.draftColumns.map((col, idx) => `
      <div class="col-config-row">
        <input type="text" class="text-input" value="${c.escapeAttr(col.label)}" onchange="window.app.updateDraftColumn(${idx}, 'label', this.value)">
        <select class="select-input select-sm" onchange="window.app.updateDraftColumn(${idx}, 'mode', this.value)">
          <option value="visible" ${col.mode === 'visible' ? 'selected' : ''}>${c.escapeHtml(window.I18N.t('roleVisible'))}</option>
          <option value="verify" ${col.mode === 'verify' ? 'selected' : ''}>${c.escapeHtml(window.I18N.t('roleVerify'))}</option>
          <option value="hidden" ${col.mode === 'hidden' ? 'selected' : ''}>${c.escapeHtml(window.I18N.t('roleHidden'))}</option>
        </select>
        <select class="select-input select-sm" onchange="window.app.updateDraftColumn(${idx}, 'lang', this.value)">
          <option value="target" ${col.lang !== 'native' ? 'selected' : ''}>${c.escapeHtml(window.I18N.t('colLangTarget'))}</option>
          <option value="native" ${col.lang === 'native' ? 'selected' : ''}>${c.escapeHtml(window.I18N.t('colLangNative'))}</option>
        </select>
        <label class="checkbox-inline"><input type="checkbox" ${col.speak ? 'checked' : ''} onchange="window.app.updateDraftColumn(${idx}, 'speak', this.checked)">🔊</label>
        <div class="button-group">
          <button type="button" class="btn btn-xs" onclick="window.app.moveDraftColumn(${idx}, -1)">↑</button>
          <button type="button" class="btn btn-xs" onclick="window.app.moveDraftColumn(${idx}, 1)">↓</button>
          ${col.key.startsWith('col_') ? `<button type="button" class="btn btn-xs btn-danger" onclick="window.app.removeDraftColumn(${idx})">×</button>` : ''}
        </div>
      </div>
    `).join('');
  }

  function updateDraftColumn(idx, field, val) {
    const c = core();
    if (c.state.draftColumns[idx]) c.state.draftColumns[idx][field] = val;
  }

  function addDraftColumn() {
    const c = core();
    c.state.draftColumns.push({
      key: `col_${Date.now()}`,
      label: `Sütun ${c.state.draftColumns.length + 1}`,
      mode: 'verify',
      speak: false,
      lang: 'target'
    });
    renderColumnsModalList();
  }

  function moveDraftColumn(idx, delta) {
    const c = core();
    const t = idx + delta;
    if (t < 0 || t >= c.state.draftColumns.length) return;
    const tmp = c.state.draftColumns[idx];
    c.state.draftColumns[idx] = c.state.draftColumns[t];
    c.state.draftColumns[t] = tmp;
    renderColumnsModalList();
  }

  function removeDraftColumn(idx) {
    const c = core();
    if (c.state.draftColumns.length <= 1) return;
    c.state.draftColumns.splice(idx, 1);
    renderColumnsModalList();
  }

  async function resetDeckColumns() {
    const c = core();
    const deckId = c.getActiveDeckId();
    const deck = c.getDeckById(deckId);
    if (deck.isBuiltIn) {
      await window.DilciDB.remove('deckOverrides', deckId);
      delete c.state.deckOverridesMap[deckId];
    } else {
      delete deck.columns;
      await window.DilciDB.put('decks', deck);
    }
    closeColumnsModal();
    c.refreshActiveTab();
    c.showToast(window.I18N.t('toastColumnsSaved'));
  }

  async function saveDeckColumns() {
    const c = core();
    const deckId = c.getActiveDeckId();
    const deck = c.getDeckById(deckId);
    const cols = c.state.draftColumns.map(col => Object.assign({}, col));
    if (deck.isBuiltIn) {
      const ov = { id: deckId, columns: cols };
      c.state.deckOverridesMap[deckId] = ov;
      await window.DilciDB.put('deckOverrides', ov);
    } else {
      deck.columns = cols;
      await window.DilciDB.put('decks', deck);
    }
    closeColumnsModal();
    c.refreshActiveTab();
    c.showToast(window.I18N.t('toastColumnsSaved'));
  }

  root.DilciTableDynamic = {
    render,
    onColInput,
    openColumnsModal,
    closeColumnsModal,
    updateDraftColumn,
    addDraftColumn,
    moveDraftColumn,
    removeDraftColumn,
    resetDeckColumns,
    saveDeckColumns
  };
}(typeof self !== 'undefined' ? self : this));
