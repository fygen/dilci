/**
 * js/modules/flashcard-quiz.js - 3D Flashcard (Swipe + SRS) ve 4 Modlu Kelime Quizi
 * Modlar: Çoktan Seçmeli (mc), Yazarak Test (type), Boşluk Doldurma (cloze), Dinle & Yaz (dictation)
 */
(function (root) {
  'use strict';

  function core() { return root.DilciCore; }

  // ==========================================================================
  // 3D FLASHCARD
  // ==========================================================================
  function initFlashcards(filter = 'all', customDeckWords = null) {
    const c = core();
    c.state.flashcard.filter = filter;
    document.querySelectorAll('#fcFilterGroup [data-fc-filter]').forEach(btn => {
      btn.classList.toggle('active-pill', btn.getAttribute('data-fc-filter') === filter);
    });

    const base = customDeckWords || c.getScopedWords();
    if (filter === 'all') {
      c.state.flashcard.deck = base.slice();
    } else if (filter === 'due') {
      c.state.flashcard.deck = base.filter(w => window.SRS.isDue(c.getProgress(w.id)));
    } else if (filter === 'favorites') {
      c.state.flashcard.deck = base.filter(w => Boolean(w.favorite));
    } else {
      c.state.flashcard.deck = base.filter(w => c.getProgress(w.id).status === filter);
    }
    c.state.flashcard.index = 0;
    c.state.flashcard.isFlipped = false;
    renderCurrentFlashcard();
  }

  function shuffleFlashcards() {
    const c = core();
    c.state.flashcard.deck = c.fisherYates(c.state.flashcard.deck);
    c.state.flashcard.index = 0;
    renderCurrentFlashcard();
  }

  function renderCurrentFlashcard() {
    const c = core();
    const deck = c.state.flashcard.deck;
    const scene = document.getElementById('fcScene');
    const empty = document.getElementById('fcEmptyMsg');
    const ctrls = document.getElementById('fcControls');
    const counter = document.getElementById('fcCounter');
    if (!scene || !empty || !ctrls || !counter) return;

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

    if (c.state.flashcard.index >= deck.length) c.state.flashcard.index = 0;
    const item = deck[c.state.flashcard.index];
    counter.textContent = `${c.state.flashcard.index + 1} / ${deck.length}`;

    const card = document.getElementById('fcCard');
    card.classList.remove('is-flipped');
    c.state.flashcard.isFlipped = false;

    const isT2N = c.state.direction === 't2n';
    const { target, native } = c.getActiveLangMeta();
    const cols = c.state.workspace === 'studio' ? c.getActiveDeckColumns() : [];
    const hasCustomCols = cols.some(col => col.key.startsWith('col_'));
    const firstVis = hasCustomCols ? (cols.find(col => col.mode === 'visible') || cols[0]) : null;
    const firstVer = hasCustomCols ? (cols.find(col => col.mode === 'verify') || cols.find(col => col.key !== firstVis.key) || cols[0]) : null;

    const frontVal = hasCustomCols ? c.getItemColumnValue(item, firstVis.key) : (isT2N ? item.word : item.meaning);
    const backVal = hasCustomCols ? c.getItemColumnValue(item, firstVer.key) : (isT2N ? item.meaning : item.word);

    const frontEl = document.getElementById('fcFrontText');
    const backEl = document.getElementById('fcBackText');
    frontEl.textContent = frontVal;
    frontEl.dir = hasCustomCols ? (firstVis.lang === 'native' ? native.dir : target.dir) : (isT2N ? target.dir : native.dir);
    backEl.textContent = backVal;
    backEl.dir = hasCustomCols ? (firstVer.lang === 'native' ? native.dir : target.dir) : (isT2N ? native.dir : target.dir);

    const favBtn = document.getElementById('fcFavBtn');
    if (favBtn) {
      favBtn.textContent = item.favorite ? '⭐' : '☆';
      favBtn.classList.toggle('is-fav', Boolean(item.favorite));
    }

    const extraEl = document.getElementById('fcExtraFields');
    if (extraEl) {
      const extras = hasCustomCols
        ? cols
            .filter(col => col.key !== firstVis.key && col.key !== firstVer.key && col.key !== 'example')
            .map(col => ({ label: col.label, value: c.getItemColumnValue(item, col.key) }))
            .filter(x => x.value)
        : [];
      if (extras.length > 0) {
        extraEl.classList.remove('hidden');
        extraEl.innerHTML = extras.map(x => `<div class="fc-extra-row"><span>${c.escapeHtml(x.label)}</span><strong>${c.escapeHtml(x.value)}</strong></div>`).join('');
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
    if (listenFront) listenFront.classList.toggle('hidden', !isT2N && !(firstVis && firstVis.speak));

    const exEl = document.getElementById('fcExample');
    exEl.textContent = item.example || '';
    exEl.classList.toggle('hidden', !item.example);

    const prog = c.getProgress(item.id);
    const badge = document.getElementById('fcStatusBadge');
    badge.className = `badge-pill fc-badge badge-${prog.status}`;
    badge.textContent = c.getStatusLabel(prog.status);

    const unitText = item.freq
      ? `${window.I18N.t('ydsPackPrefix')} ${item.unit} • ×${item.freq}`
      : (item.unit ? `${window.I18N.t('scopeUnitPrefix')} ${item.unit}` : (item.category || ''));
    document.getElementById('fcUnitBadge').textContent = unitText;
    document.getElementById('fcBackUnitBadge').textContent = unitText;

    const autoSpeak = document.getElementById('fcAutoSpeak');
    if (autoSpeak && autoSpeak.checked && isT2N && c.state.activeTab === 'flashcard') {
      c.speakWordById(item.id);
    }
  }

  function flipFlashcard() {
    const c = core();
    if (Date.now() < c.state.suppressFlipUntil) return;
    const card = document.getElementById('fcCard');
    c.state.flashcard.isFlipped = !c.state.flashcard.isFlipped;
    card.classList.toggle('is-flipped', c.state.flashcard.isFlipped);
  }

  function setupFlashcardSwipe() {
    const c = core();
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
        const flipPart = c.state.flashcard.isFlipped ? ' rotateY(180deg)' : '';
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
        c.state.suppressFlipUntil = Date.now() + 300;
        rateFlashcard(dx > 0 ? 'good' : 'again');
      } else if (dy < -75 && Math.abs(dy) > Math.abs(dx)) {
        c.state.suppressFlipUntil = Date.now() + 300;
        rateFlashcard('hard');
      }
    }, { passive: true });
  }

  function nextFlashcard() {
    const c = core();
    const len = c.state.flashcard.deck.length;
    if (len === 0) return;
    c.state.flashcard.index = (c.state.flashcard.index + 1) % len;
    renderCurrentFlashcard();
  }

  function prevFlashcard() {
    const c = core();
    const len = c.state.flashcard.deck.length;
    if (len === 0) return;
    c.state.flashcard.index = (c.state.flashcard.index - 1 + len) % len;
    renderCurrentFlashcard();
  }

  function speakCurrentFlashcard(side) {
    const c = core();
    const item = c.state.flashcard.deck[c.state.flashcard.index];
    if (!item) return;
    if (side === 'target' || c.state.direction === 't2n') {
      c.speakWordById(item.id);
    }
  }

  async function rateFlashcard(quality) {
    const c = core();
    const deck = c.state.flashcard.deck;
    if (!deck.length) return;
    const idx = c.state.flashcard.index;
    const item = deck[idx];
    const updated = await c.saveReview(item.id, quality);

    if (quality === 'again') {
      deck.splice(idx, 1);
      deck.push(item);
      if (c.state.flashcard.index >= deck.length) c.state.flashcard.index = 0;
    } else if (c.state.flashcard.filter !== 'all') {
      const matches = (c.state.flashcard.filter === 'due' && window.SRS.isDue(updated)) ||
        (c.state.flashcard.filter === updated.status) ||
        (c.state.flashcard.filter === 'favorites' && Boolean(item.favorite));
      if (!matches) {
        deck.splice(idx, 1);
        if (c.state.flashcard.index >= deck.length) c.state.flashcard.index = 0;
      } else {
        c.state.flashcard.index = (idx + 1) % deck.length;
      }
    } else {
      c.state.flashcard.index = (idx + 1) % deck.length;
    }
    renderCurrentFlashcard();
  }

  function toggleFlashcardFavorite() {
    const c = core();
    const item = c.state.flashcard.deck[c.state.flashcard.index];
    if (item) c.toggleFavorite(item.id);
  }

  // ==========================================================================
  // KELİME QUİZİ
  // ==========================================================================
  function startQuizFromControls(overrideItems = null) {
    const c = core();
    const mode = document.getElementById('quizModeSelect').value;
    const focus = document.getElementById('quizFocusSelect').value;
    const count = Number(document.getElementById('quizCountSelect').value) || 10;

    let pool = overrideItems ? overrideItems.slice() : c.getScopedWords();
    if (!overrideItems) {
      if (focus === 'weak') {
        pool = pool.filter(w => {
          const p = c.getProgress(w.id);
          return p.status === 'learning' || (p.wrongCount || 0) > 0;
        });
      } else if (focus === 'due') {
        pool = pool.filter(w => window.SRS.isDue(c.getProgress(w.id)));
      } else if (focus === 'new') {
        pool = pool.filter(w => c.getProgress(w.id).status === 'new');
      } else if (focus === 'favorites') {
        pool = pool.filter(w => Boolean(w.favorite));
      }
    }

    document.getElementById('quizResultView').classList.add('hidden');
    document.getElementById('quizPlayingView').classList.remove('hidden');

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
      const selected = c.fisherYates(pool).slice(0, Math.min(count, pool.length));
      c.state.quiz = {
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

    const deckWords = c.getWordsForDeckId(c.getActiveDeckId());
    if (pool.length === 0 || (mode === 'mc' && deckWords.length < 4)) {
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

    const selected = c.fisherYates(pool).slice(0, Math.min(count, pool.length));
    const distractorSource = deckWords.length >= 4 ? deckWords : pool;
    const cleanOpt = (s) => String(s || '').replace(/\(.*?\)/g, '').split(/[,;]/)[0].trim();

    c.state.quiz = {
      mode,
      index: 0,
      score: 0,
      answered: false,
      missedItems: [],
      hintStep: 0,
      questions: selected.map(item => {
        const isT2N = mode === 'dictation' ? false : c.state.direction === 't2n';
        const correctText = cleanOpt(isT2N ? item.meaning : item.word);
        const others = mode === 'mc'
          ? c.fisherYates(distractorSource.filter(w => w.id !== item.id))
              .map(o => cleanOpt(isT2N ? o.meaning : o.word))
              .filter(t => t && t.toLowerCase() !== correctText.toLowerCase())
          : [];
        const uniqueOthers = Array.from(new Set(others)).slice(0, 3);
        const options = mode === 'mc'
          ? c.fisherYates([{ text: correctText, isCorrect: true }, ...uniqueOthers.map(t => ({ text: t, isCorrect: false }))])
          : [];
        return { item, options, isT2N };
      })
    };
    renderQuizQuestion();
  }

  function renderQuizQuestion() {
    const c = core();
    const q = c.state.quiz.questions[c.state.quiz.index];
    c.state.quiz.answered = false;
    c.state.quiz.hintStep = 0;

    document.getElementById('quizCounter').textContent = `${c.state.quiz.index + 1} / ${c.state.quiz.questions.length}`;
    document.getElementById('quizScore').textContent = `Skor: ${c.state.quiz.score}`;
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

    if (c.state.quiz.mode === 'mc') {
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
        btn.innerHTML = `<strong>${String.fromCharCode(65 + i)})</strong> ${c.escapeHtml(opt.text)}`;
        btn.onclick = () => onSelectQuizOption(btn, opt.isCorrect);
        optsEl.appendChild(btn);
      });
    } else {
      optsEl.classList.add('hidden');
      typeWrap.classList.remove('hidden');
      hintRow.classList.remove('hidden');

      if (c.state.quiz.mode === 'cloze') {
        labelEl.textContent = window.I18N.t('quizClozeLabel');
        wordRow.classList.add('hidden');
        dictEl.classList.add('hidden');
        clozeEl.classList.remove('hidden');
        const safeMasked = c.escapeHtml(q.cloze.maskedSentence).replace('_____', '<span class="cloze-blank">_____</span>');
        const hintLine = q.cloze.translationHint
          ? `<div class="cloze-hint">${c.escapeHtml(q.cloze.translationHint)}</div>`
          : `<div class="cloze-hint">${c.escapeHtml(q.item.meaning)}</div>`;
        clozeEl.innerHTML = safeMasked + hintLine;
        hintLabel.textContent = window.I18N.t('quizFirstLetterHint');
      } else if (c.state.quiz.mode === 'dictation') {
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
      inp.placeholder = c.state.quiz.mode === 'type' && q.isT2N
        ? window.I18N.t('inputPlaceholderTr')
        : window.I18N.t('inputPlaceholderTarget');
      inp.focus();
      document.getElementById('quizCheckBtn').disabled = false;
    }
  }

  function speakQuizPrompt() {
    const c = core();
    const q = c.state.quiz.questions[c.state.quiz.index];
    if (q) c.speakWordById(q.item.id);
  }

  function speakDictation(slow) {
    const c = core();
    const q = c.state.quiz.questions[c.state.quiz.index];
    if (!q) return;
    const deck = q.item.deckId ? c.getDeckById(q.item.deckId) : null;
    const langCode = (deck && deck.targetLang) || c.getActiveLangMeta().target.code;
    window.TTS.speak(q.item.word, langCode, {
      rate: slow ? 0.7 : undefined,
      forceWebSpeech: Boolean(slow),
      onUnsupported: () => c.showToast(window.I18N.t('toastNoSpeech'))
    });
  }

  function revealQuizHint() {
    const c = core();
    const q = c.state.quiz.questions[c.state.quiz.index];
    if (!q) return;
    c.state.quiz.hintStep++;
    const hintEl = document.getElementById('quizHintText');
    if (c.state.quiz.mode === 'dictation') {
      hintEl.textContent = c.state.quiz.hintStep === 1
        ? q.item.meaning
        : `${q.item.meaning} • ${q.item.word.slice(0, Math.min(q.item.word.length, c.state.quiz.hintStep))}…`;
      return;
    }
    const target = c.state.quiz.mode === 'cloze'
      ? q.cloze.matchedWord
      : (q.isT2N ? q.item.meaning : q.item.word);
    const n = Math.min(target.length, c.state.quiz.hintStep);
    const noteSuffix = q.item.note ? `  •  💡 ${q.item.note}` : '';
    hintEl.textContent = target.slice(0, n) + (n < target.length ? '…' : '') + noteSuffix;
  }

  async function onSelectQuizOption(btnEl, isCorrect) {
    const c = core();
    if (c.state.quiz.answered) return;
    c.state.quiz.answered = true;
    const q = c.state.quiz.questions[c.state.quiz.index];
    const allBtns = document.querySelectorAll('#quizOptions .quiz-opt-btn');
    allBtns.forEach(b => { b.disabled = true; });

    const fb = document.getElementById('quizFeedback');
    if (isCorrect) {
      btnEl.classList.add('correct');
      c.state.quiz.score++;
      await c.saveReview(q.item.id, 'good');
      fb.innerHTML = `<span style="color:var(--success);">✅ ${c.escapeHtml(q.item.word)} = ${c.escapeHtml(q.item.meaning)}</span>`;
    } else {
      btnEl.classList.add('wrong');
      allBtns.forEach(b => { if (b.dataset.correct === 'true') b.classList.add('correct'); });
      c.state.quiz.missedItems.push(q.item);
      await c.saveReview(q.item.id, 'again');
      fb.innerHTML = `<span style="color:var(--danger);">❌ ${c.escapeHtml(q.item.word)} = ${c.escapeHtml(q.item.meaning)}</span>`;
    }
    document.getElementById('quizScore').textContent = `Skor: ${c.state.quiz.score}`;
    document.getElementById('quizNextBtn').classList.remove('hidden');
  }

  async function checkTypingQuiz() {
    const c = core();
    if (c.state.quiz.answered) return;
    const q = c.state.quiz.questions[c.state.quiz.index];
    const inp = document.getElementById('quizTypeInput');
    const val = inp.value.trim();
    if (!val) return;
    c.state.quiz.answered = true;
    inp.disabled = true;
    document.getElementById('quizCheckBtn').disabled = true;

    let sim;
    if (c.state.quiz.mode === 'cloze' && q.cloze) {
      const deck = q.item.deckId ? c.getDeckById(q.item.deckId) : null;
      const tLang = (deck && deck.targetLang) || c.getActiveLangMeta().target.code || 'en-US';
      const s1 = window.SemanticSimilarity.evaluateTarget(val, q.cloze.matchedWord, tLang);
      const s2 = window.SemanticSimilarity.evaluateTarget(val, q.item.word, tLang);
      sim = s1.score >= s2.score ? s1 : s2;
    } else {
      sim = c.evaluateAnswer(val, q.item, (c.state.quiz.mode === 'dictation' || !q.isT2N) ? 'n2t' : 't2n');
    }
    const isOk = sim.score >= 80;
    const fb = document.getElementById('quizFeedback');
    const detail = c.state.quiz.mode === 'cloze' && q.cloze
      ? `${q.cloze.fullSentence} (${q.item.word})`
      : `${q.item.word} = ${q.item.meaning}`;

    if (isOk) {
      inp.classList.add('sim-perfect');
      c.state.quiz.score++;
      await c.saveReview(q.item.id, 'good');
      fb.innerHTML = `<span style="color:var(--success);">✅ %${sim.score} — ${c.escapeHtml(detail)}</span>`;
    } else {
      inp.classList.add('sim-low');
      c.state.quiz.missedItems.push(q.item);
      await c.saveReview(q.item.id, 'again');
      fb.innerHTML = `<span style="color:var(--danger);">❌ %${sim.score} — ${c.escapeHtml(detail)}</span>`;
    }
    document.getElementById('quizScore').textContent = `Skor: ${c.state.quiz.score}`;
    document.getElementById('quizNextBtn').classList.remove('hidden');
  }

  function nextQuizQuestion() {
    const c = core();
    if (c.state.quiz.index + 1 < c.state.quiz.questions.length) {
      c.state.quiz.index++;
      renderQuizQuestion();
    } else {
      finishQuiz();
    }
  }

  function finishQuiz() {
    const c = core();
    document.getElementById('quizPlayingView').classList.add('hidden');
    document.getElementById('quizResultView').classList.remove('hidden');
    const total = c.state.quiz.questions.length;
    const pct = total ? Math.round((c.state.quiz.score / total) * 100) : 0;
    document.getElementById('quizFinalScore').textContent = `%${pct}`;
    document.getElementById('quizFinalDetail').textContent = `${c.state.quiz.score} / ${total}`;

    const missedEl = document.getElementById('quizMissedList');
    const retryBtn = document.getElementById('quizRetryWrongBtn');
    if (c.state.quiz.missedItems.length > 0) {
      retryBtn.classList.remove('hidden');
      missedEl.innerHTML = c.state.quiz.missedItems.map(m =>
        `<div class="missed-item"><strong>${c.escapeHtml(m.word)}</strong><span>${c.escapeHtml(m.meaning)}</span></div>`
      ).join('');
    } else {
      retryBtn.classList.add('hidden');
      missedEl.innerHTML = '';
    }
    c.updateGlobalStats();
  }

  function retryMissedQuiz() {
    const c = core();
    if (c.state.quiz.missedItems.length) startQuizFromControls(c.state.quiz.missedItems);
  }

  root.DilciPractice = {
    initFlashcards,
    shuffleFlashcards,
    renderCurrentFlashcard,
    flipFlashcard,
    setupFlashcardSwipe,
    nextFlashcard,
    prevFlashcard,
    speakCurrentFlashcard,
    rateFlashcard,
    toggleFlashcardFavorite,
    startQuizFromControls,
    renderQuizQuestion,
    speakQuizPrompt,
    speakDictation,
    revealQuizHint,
    checkTypingQuiz,
    nextQuizQuestion,
    retryMissedQuiz
  };
}(typeof self !== 'undefined' ? self : this));
