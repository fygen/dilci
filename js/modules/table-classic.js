/**
 * js/modules/table-classic.js - AUZEF Yabancı Dil I Klasik Ferah Tablo Motoru
 * Ayrı sütunlar: No | Durum | ⭐ | Ünite/Kat. | İngilizce Kelime (🔊) | Cevabınız | Türkçe Çevirisi (blur) | Örnek Kullanım (blur) | İşlem
 */
(function (root) {
  'use strict';

  function core() { return root.DilciCore; }

  function render(rows) {
    const c = core();
    const thead = document.getElementById('vocabTableHead');
    const tbody = document.getElementById('vocabTableBody');
    if (!thead || !tbody) return;

    const isT2N = c.state.direction === 't2n';
    const promptHeader = isT2N ? window.I18N.t('thPromptTarget') : window.I18N.t('thPromptNative');
    const answerHeader = isT2N ? window.I18N.t('thAnswerNative') : window.I18N.t('thAnswerTarget');

    thead.innerHTML = `<tr>
      <th class="col-no">${c.escapeHtml(window.I18N.t('thNo'))}</th>
      <th class="col-status-dot">${c.escapeHtml(window.I18N.t('thStatus'))}</th>
      <th class="col-star">⭐</th>
      <th class="col-unit">${c.escapeHtml(window.I18N.t('thUnit'))}</th>
      <th class="col-word" id="thPrompt">${c.escapeHtml(promptHeader)}</th>
      <th class="col-input">${c.escapeHtml(window.I18N.t('thInput'))}</th>
      <th class="col-meaning" id="thAnswer">${c.escapeHtml(answerHeader)}</th>
      <th class="col-example" id="thExample">${c.escapeHtml(window.I18N.t('thExample'))}</th>
      <th class="col-actions">${c.escapeHtml(window.I18N.t('thActions'))}</th>
    </tr>`;

    if (!rows || rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:32px;color:var(--text-muted);">${c.escapeHtml(window.I18N.t('emptyTable'))}</td></tr>`;
      return;
    }

    const placeholder = isT2N ? window.I18N.t('inputPlaceholderTr') : window.I18N.t('inputPlaceholderTarget');
    const uLetter = window.I18N.t('scopeUnitPrefix').charAt(0);

    tbody.innerHTML = rows.map((item, idx) => {
      const prog = c.getProgress(item.id);
      const ansKey = `${item.id}:${c.state.direction}`;
      const ans = c.state.answersMap[ansKey] !== undefined
        ? c.state.answersMap[ansKey]
        : (c.state.answersMap[`${item.id}:col:${isT2N ? 'meaning' : 'word'}`] || '');
      const revealed = c.state.revealedRows.has(item.id);
      const answerMaskCls = (!c.state.isMeaningsVisible && !revealed) ? 'cell-masked' : 'cell-revealed';
      const exampleMaskCls = (!c.state.isExamplesVisible && !revealed) ? 'cell-masked' : 'cell-revealed';

      const promptText = isT2N ? item.word : item.meaning;
      const answerText = isT2N ? item.meaning : item.word;
      const safeId = c.escapeAttr(item.id);

      let simClass = '';
      let scoreBadge = '';
      if (ans.trim().length > 0) {
        const sim = c.evaluateAnswer(ans, item, c.state.direction);
        if (sim.level !== 'none') {
          simClass = sim.colorClass;
          scoreBadge = `<span class="sim-score-badge ${sim.colorClass} show">%${sim.score}</span>`;
        }
      }

      const isYds = Boolean(item.freq);
      const unitBadge = isYds
        ? `<span class="unit-tag">P${item.unit}</span> <span class="freq-badge" title="${c.escapeAttr(window.I18N.t('ydsFreqTitle'))}">×${item.freq}</span>`
        : (item.unit ? `<span class="unit-tag">${uLetter}${item.unit}</span>` : `<span class="unit-tag">—</span>`);
      const catText = item.category ? `<span class="cat-sub">${c.escapeHtml(item.category)}</span>` : '';
      const noteHtml = item.note
        ? `<span class="note-indicator" title="${c.escapeAttr(item.note)}">💡 ${c.escapeHtml(item.note)}</span>`
        : '';

      return `
        <tr data-id="${safeId}">
          <td class="col-no">${idx + 1}</td>
          <td class="col-status-dot"><span class="status-dot dot-${prog.status}" title="${c.escapeAttr(c.getStatusLabel(prog.status))}"></span></td>
          <td class="col-star"><button type="button" class="star-btn ${item.favorite ? 'is-fav' : ''}" title="Favorite" onclick="window.app.toggleFavorite('${safeId}')">${item.favorite ? '⭐' : '☆'}</button></td>
          <td class="col-unit">${unitBadge}${catText}</td>
          <td class="col-word">
            <div class="word-cell">
              <span>${c.escapeHtml(promptText)}</span>
              ${isT2N ? `<button type="button" class="btn-audio" title="Listen" onclick="window.app.speakWordById('${safeId}')">🔊</button>` : ''}
            </div>
            ${noteHtml}
          </td>
          <td class="col-input">
            <div class="input-wrapper">
              <input type="text" class="student-input ${simClass}" data-id="${safeId}" data-col="classic"
                value="${c.escapeAttr(ans)}" placeholder="${c.escapeAttr(placeholder)}"
                oninput="window.app.onTableInput(this, '${safeId}')"
                onkeydown="window.app.onInputKeydown(event, 'classic')">
              ${scoreBadge}
            </div>
          </td>
          <td class="col-meaning ${answerMaskCls}" data-cell="meaning" onclick="window.app.toggleRowPeek('${safeId}')">
            ${c.escapeHtml(answerText)}${!isT2N ? ` <button type="button" class="btn-audio" title="Listen" onclick="event.stopPropagation(); window.app.speakWordById('${safeId}')">🔊</button>` : ''}
          </td>
          <td class="col-example ${exampleMaskCls}" data-cell="example" onclick="window.app.toggleRowPeek('${safeId}')">
            ${c.escapeHtml(item.example || '')}
          </td>
          <td class="col-actions">
            <button type="button" class="btn btn-icon btn-xs" title="Peek" onclick="window.app.toggleRowPeek('${safeId}')">👁️</button>
            <button type="button" class="btn btn-icon btn-xs" title="Edit / Note" onclick="window.app.openWordModal('${safeId}')">✏️</button>
            <button type="button" class="btn btn-icon btn-xs" title="Review" onclick="window.app.markWordReview('${safeId}')">🔁</button>
          </td>
        </tr>
      `;
    }).join('');
  }

  async function onInput(inputElem, wordId) {
    const c = core();
    const val = inputElem.value;
    const ansKey = `${wordId}:${c.state.direction}`;
    c.state.answersMap[ansKey] = val;
    window.DilciDB.put('answers', { key: ansKey, value: val });

    const item = c.findWordById(wordId);
    if (!item) return;

    const wrapper = inputElem.parentElement;
    let badge = wrapper.querySelector('.sim-score-badge');

    if (val.trim().length > 0) {
      const sim = c.evaluateAnswer(val, item, c.state.direction);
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

  root.DilciTableClassic = { render, onInput };
}(typeof self !== 'undefined' ? self : this));
