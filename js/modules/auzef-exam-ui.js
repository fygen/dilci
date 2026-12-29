/**
 * js/modules/auzef-exam-ui.js - AUZEF 70 Resmi Sınav Sorusu (Pratik + Süreli Deneme) & 14 Ünite Dilbilgisi
 */
(function (root) {
  'use strict';

  function core() { return root.DilciCore; }

  function formatDuration(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function stopExamTimer() {
    const c = core();
    if (c && c.state.exam.timerId) {
      clearInterval(c.state.exam.timerId);
      c.state.exam.timerId = null;
    }
  }

  function initExamTab() {
    const c = core();
    updateExamOverallBadge();
    renderExamHistory();
    if (!c.state.exam.questions.length) {
      startExam(c.state.scope.startsWith('unit:') ? 'unit' : 'vize');
    }
  }

  function setExamStyle(style) {
    const c = core();
    c.state.examStyle = style === 'mock' ? 'mock' : 'practice';
    document.getElementById('btnExamPractice').classList.toggle('active-pill', c.state.examStyle === 'practice');
    document.getElementById('btnExamMock').classList.toggle('active-pill', c.state.examStyle === 'mock');
    if (c.state.exam.questions.length) startExam(c.state.exam.mode);
  }

  function updateExamOverallBadge() {
    const c = core();
    const bank = window.AUZEF_EXAM || [];
    const correctCount = bank.filter(q => c.state.examStatsMap[q.id] && c.state.examStatsMap[q.id].correct > 0 && !c.state.examStatsMap[q.id].lastWrong).length;
    const el = document.getElementById('examOverallBadge');
    if (el) el.textContent = `${correctCount} / ${bank.length}`;
  }

  function startExam(mode = 'vize', explicitUnit = null) {
    const c = core();
    stopExamTimer();
    const bank = window.AUZEF_EXAM || [];
    let pool = [];

    if (mode === 'unit') {
      const u = explicitUnit || (c.state.scope.startsWith('unit:') ? Number(c.state.scope.slice(5)) : 1);
      pool = bank.filter(q => q.unit === u);
    } else if (mode === 'vize') {
      pool = c.fisherYates(bank.filter(q => q.term === 'vize')).slice(0, 20);
    } else if (mode === 'final') {
      pool = c.fisherYates(bank).slice(0, 20);
    } else if (mode === 'full') {
      pool = bank.slice();
    } else if (mode === 'wrong') {
      pool = bank.filter(q => c.state.examStatsMap[q.id] && c.state.examStatsMap[q.id].lastWrong);
      if (pool.length === 0) {
        c.showToast(window.I18N.t('examNoWrong'));
        return;
      }
    }

    const style = c.state.examStyle || 'practice';
    const limitSec = mode === 'unit' ? 7 * 60 : (mode === 'full' ? 90 * 60 : (mode === 'wrong' ? Math.max(5, Math.ceil(pool.length * 1.5)) * 60 : 30 * 60));

    c.state.exam = {
      mode, style, questions: pool, index: 0, score: 0, answered: false,
      userAnswers: {}, results: [], startedAt: Date.now(),
      durationLimitSec: limitSec, remainingSec: limitSec, timerId: null
    };

    const badge = document.getElementById('examTimerBadge');
    if (style === 'mock') {
      if (badge) {
        badge.classList.remove('hidden', 'urgent');
        badge.textContent = `⏱️ ${formatDuration(limitSec)}`;
      }
      c.state.exam.timerId = setInterval(() => {
        c.state.exam.remainingSec--;
        if (badge) {
          badge.textContent = `⏱️ ${formatDuration(c.state.exam.remainingSec)}`;
          badge.classList.toggle('urgent', c.state.exam.remainingSec <= 60);
        }
        if (c.state.exam.remainingSec <= 0) submitMockExam(true);
      }, 1000);
    } else if (badge) {
      badge.classList.add('hidden');
    }

    document.getElementById('examPlayingView').classList.remove('hidden');
    document.getElementById('examResultView').classList.add('hidden');
    renderExamQuestion();
  }

  function renderExamPalette() {
    const c = core();
    const pal = document.getElementById('examPalette');
    if (!pal) return;
    if (c.state.exam.style !== 'mock') { pal.classList.add('hidden'); return; }
    pal.classList.remove('hidden');
    pal.innerHTML = c.state.exam.questions.map((_, i) => {
      const cls = ['palette-btn', i === c.state.exam.index ? 'current' : '', c.state.exam.userAnswers[i] !== undefined ? 'answered' : ''].filter(Boolean).join(' ');
      return `<button type="button" class="${cls}" onclick="window.app.jumpToExamQuestion(${i})">${i + 1}</button>`;
    }).join('');
  }

  function renderExamQuestion() {
    const c = core();
    const q = c.state.exam.questions[c.state.exam.index];
    const isMock = c.state.exam.style === 'mock';
    c.state.exam.answered = false;

    document.getElementById('examCounter').textContent = `${c.state.exam.index + 1} / ${c.state.exam.questions.length}`;
    document.getElementById('examUnitTag').textContent = `${window.I18N.t('scopeUnitPrefix')} ${q.unit}: ${q.unitTitle}`;
    document.getElementById('examScore').classList.toggle('hidden', isMock);
    document.getElementById('examScore').textContent = `Skor: ${c.state.exam.score}`;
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
      hintBox.innerHTML = `<strong>${c.escapeHtml(t.title)}</strong><p style="margin-top:4px;">${c.escapeHtml(t.summary)}</p>` +
        (t.tip ? `<p style="margin-top:4px;font-style:italic;">💡 ${c.escapeHtml(t.tip)}</p>` : '');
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
      if (isMock && c.state.exam.userAnswers[c.state.exam.index] === i) btn.classList.add('selected');
      btn.innerHTML = `<strong>${String.fromCharCode(65 + i)})</strong> ${c.escapeHtml(optText)}`;
      btn.onclick = () => onSelectExamOption(btn, i);
      optsEl.appendChild(btn);
    });
    renderExamPalette();
  }

  function toggleExamGrammarHint() {
    document.getElementById('examGrammarHintBox').classList.toggle('hidden');
  }

  async function onSelectExamOption(btnEl, optIndex) {
    const c = core();
    const q = c.state.exam.questions[c.state.exam.index];
    const btns = document.querySelectorAll('#examOptions .quiz-opt-btn');

    if (c.state.exam.style === 'mock') {
      c.state.exam.userAnswers[c.state.exam.index] = optIndex;
      btns.forEach((b, i) => b.classList.toggle('selected', i === optIndex));
      renderExamPalette();
      return;
    }

    if (c.state.exam.answered) return;
    c.state.exam.answered = true;
    const isCorrect = optIndex === q.correctIndex;
    btns.forEach(b => { b.disabled = true; });

    const fb = document.getElementById('examFeedback');
    if (isCorrect) {
      btnEl.classList.add('correct');
      c.state.exam.score++;
      fb.innerHTML = `<span style="color:var(--success);">✅ ${c.escapeHtml(q.answer)}</span>`;
    } else {
      btnEl.classList.add('wrong');
      btns.forEach(b => { if (b.dataset.correct === 'true') b.classList.add('correct'); });
      fb.innerHTML = `<span style="color:var(--danger);">❌ ${c.escapeHtml(q.answer)}</span>`;
    }

    const prev = c.state.examStatsMap[q.id] || { questionId: q.id, unit: q.unit, attempts: 0, correct: 0, lastWrong: false, lastAt: null };
    prev.attempts++;
    if (isCorrect) prev.correct++;
    prev.lastWrong = !isCorrect;
    prev.lastAt = Date.now();
    c.state.examStatsMap[q.id] = prev;
    await window.DilciDB.put('examStats', prev);

    c.state.exam.results.push({ question: q, userIdx: optIndex, correct: isCorrect });
    document.getElementById('examScore').textContent = `Skor: ${c.state.exam.score}`;
    document.getElementById('examNextBtn').classList.remove('hidden');
    updateExamOverallBadge();
  }

  function jumpToExamQuestion(idx) {
    const c = core();
    if (idx >= 0 && idx < c.state.exam.questions.length) {
      c.state.exam.index = idx;
      renderExamQuestion();
    }
  }

  function prevExamQuestion() {
    const c = core();
    if (c.state.exam.index > 0) {
      c.state.exam.index--;
      renderExamQuestion();
    }
  }

  function nextExamQuestion() {
    const c = core();
    if (c.state.exam.index + 1 < c.state.exam.questions.length) {
      c.state.exam.index++;
      renderExamQuestion();
    } else if (c.state.exam.style === 'mock') {
      submitMockExam(false);
    } else {
      finishExam();
    }
  }

  async function submitMockExam(autoSubmitted) {
    const c = core();
    stopExamTimer();
    if (autoSubmitted) c.showToast(window.I18N.t('examTimeUp'));

    c.state.exam.score = 0;
    c.state.exam.results = [];
    const updates = [];
    for (let i = 0; i < c.state.exam.questions.length; i++) {
      const q = c.state.exam.questions[i];
      const uIdx = c.state.exam.userAnswers[i];
      const isCorrect = uIdx === q.correctIndex;
      if (isCorrect) c.state.exam.score++;
      c.state.exam.results.push({ question: q, userIdx: uIdx, correct: isCorrect });

      const prev = c.state.examStatsMap[q.id] || { questionId: q.id, unit: q.unit, attempts: 0, correct: 0, lastWrong: false, lastAt: null };
      prev.attempts++;
      if (isCorrect) prev.correct++;
      prev.lastWrong = !isCorrect;
      prev.lastAt = Date.now();
      c.state.examStatsMap[q.id] = prev;
      updates.push(prev);
    }
    await window.DilciDB.putMany('examStats', updates);
    updateExamOverallBadge();
    await finishExam();
  }

  async function finishExam() {
    const c = core();
    stopExamTimer();
    document.getElementById('examPlayingView').classList.add('hidden');
    document.getElementById('examResultView').classList.remove('hidden');
    const total = c.state.exam.questions.length;
    const pct = total ? Math.round((c.state.exam.score / total) * 100) : 0;
    document.getElementById('examFinalScore').textContent = `%${pct}`;
    document.getElementById('examFinalDetail').textContent = `${c.state.exam.score} / ${total}`;

    const elapsedSec = Math.max(1, Math.round((Date.now() - (c.state.exam.startedAt || Date.now())) / 1000));
    const session = {
      id: `sess-${Date.now()}`, workspace: 'auzef', mode: c.state.exam.mode, style: c.state.exam.style,
      score: c.state.exam.score, total, percent: pct, durationSec: elapsedSec, finishedAt: Date.now()
    };
    c.state.examSessions.unshift(session);
    c.state.examSessions = c.state.examSessions.slice(0, 30);
    await window.DilciDB.put('examSessions', session);
    renderExamHistory();

    const byUnit = {};
    c.state.exam.results.forEach(r => {
      const u = r.question.unit;
      if (!byUnit[u]) byUnit[u] = { ok: 0, tot: 0 };
      byUnit[u].tot++;
      if (r.correct) byUnit[u].ok++;
    });

    document.getElementById('examBreakdown').innerHTML = Object.keys(byUnit)
      .sort((a, b) => Number(a) - Number(b))
      .map(u => `<div class="breakdown-item"><span>${window.I18N.t('scopeUnitPrefix')} ${u}</span><strong>${byUnit[u].ok} / ${byUnit[u].tot}</strong></div>`)
      .join('');

    const missed = c.state.exam.results.filter(r => !r.correct);
    const reviewWrap = document.getElementById('examReviewWrap');
    const reviewList = document.getElementById('examReviewList');
    if (missed.length > 0 && reviewWrap && reviewList) {
      reviewWrap.classList.remove('hidden');
      reviewList.innerHTML = missed.map(r => {
        const yours = r.userIdx !== undefined ? r.question.options[r.userIdx] : window.I18N.t('examBlankAnswer');
        return `<div class="exam-review-item">
          <div><strong>${window.I18N.t('scopeUnitPrefix')} ${r.question.unit}:</strong> ${c.escapeHtml(r.question.question)}</div>
          <div style="margin-top:4px;font-size:0.8rem;">
            <span style="color:var(--danger);">${c.escapeHtml(window.I18N.t('examYourAnswer'))}: ${c.escapeHtml(yours)}</span> •
            <span style="color:var(--success);font-weight:700;">${c.escapeHtml(window.I18N.t('examCorrectAnswer'))}: ${c.escapeHtml(r.question.answer)}</span>
          </div>
        </div>`;
      }).join('');
    } else if (reviewWrap) {
      reviewWrap.classList.add('hidden');
    }
    document.getElementById('examRetryWrongBtn').classList.toggle('hidden', missed.length === 0);
  }

  function renderExamHistory() {
    const c = core();
    const el = document.getElementById('examHistoryList');
    if (!el) return;
    const auzefSessions = (c.state.examSessions || []).filter(s => !s.workspace || s.workspace === 'auzef');
    if (auzefSessions.length === 0) {
      el.innerHTML = `<p class="muted">${c.escapeHtml(window.I18N.t('examNoHistory'))}</p>`;
      return;
    }
    el.innerHTML = auzefSessions.slice(0, 10).map(s => {
      const d = new Date(s.finishedAt || Date.now());
      const dateStr = `${d.toLocaleDateString()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      return `<div class="exam-history-row">
        <span><strong>${c.escapeHtml(s.mode.toUpperCase())}</strong> • <span class="badge-pill ${s.style === 'mock' ? 'badge-learning' : 'badge-due'}">${s.style === 'mock' ? '⏱️ MOCK' : '📖 PRATİK'}</span></span>
        <span>${dateStr} • ${formatDuration(s.durationSec || 0)}</span>
        <strong style="color:${s.percent >= 70 ? 'var(--success)' : 'var(--danger)'};">%${s.percent} (${s.score}/${s.total})</strong>
      </div>`;
    }).join('');
  }

  function renderGrammarTab() {
    const c = core();
    const list = document.getElementById('grammarList');
    if (!list) return;
    let units = window.AUZEF_GRAMMAR || [];
    if (c.state.scope === 'vize') units = units.filter(u => u.term === 'vize');
    else if (c.state.scope === 'final') units = units.filter(u => u.term === 'final');
    else if (c.state.scope.startsWith('unit:')) {
      const n = Number(c.state.scope.slice(5));
      units = units.filter(u => u.unit === n);
    }

    document.getElementById('grammarScopeLabel').textContent = `${units.length} ${window.I18N.t('scopeUnitPrefix')}`;
    list.innerHTML = units.map(g => `
      <article class="grammar-card">
        <div class="grammar-card-head">
          <h3>${window.I18N.t('scopeUnitPrefix')} ${g.unit}: ${c.escapeHtml(g.unitTitle)}</h3>
          <span class="badge-pill ${g.term === 'vize' ? 'badge-due' : 'badge-learning'}">${g.term.toUpperCase()}</span>
        </div>
        ${g.topics.map(t => `
          <div class="grammar-topic">
            <h4>${c.escapeHtml(t.title)}</h4>
            <p>${c.escapeHtml(t.summary)}</p>
            ${t.formula ? `<div class="grammar-formula">${c.escapeHtml(t.formula)}</div>` : ''}
            ${t.examples && t.examples.length ? `<ul class="grammar-examples">${t.examples.map(ex => `<li><strong>${c.escapeHtml(ex.en)}</strong> — <span>${c.escapeHtml(ex.tr)}</span></li>`).join('')}</ul>` : ''}
            ${t.tip ? `<div class="grammar-tip">💡 <strong>${c.escapeHtml(window.I18N.t('grammarTipLabel'))}:</strong> ${c.escapeHtml(t.tip)}</div>` : ''}
          </div>
        `).join('')}
        <div class="grammar-actions">
          <button type="button" class="btn btn-xs" onclick="window.app.focusUnitAndTab(${g.unit}, 'table')">📋 ${c.escapeHtml(window.I18N.t('grammarActionWords'))}</button>
          <button type="button" class="btn btn-xs" onclick="window.app.focusUnitAndTab(${g.unit}, 'flashcard')">🎴 ${c.escapeHtml(window.I18N.t('grammarActionFlashcard'))}</button>
          <button type="button" class="btn btn-xs btn-primary" onclick="window.app.focusUnitExam(${g.unit})">📝 ${c.escapeHtml(window.I18N.t('grammarActionExam'))}</button>
        </div>
      </article>
    `).join('');
  }

  function focusUnitAndTab(unit, tab) {
    const c = core();
    c.state.workspace = 'auzef';
    c.state.scope = `unit:${unit}`;
    c.updateWorkspaceUI();
    c.renderSelectors();
    c.switchTab(tab);
  }

  function focusUnitExam(unit) {
    const c = core();
    c.state.workspace = 'auzef';
    c.state.scope = `unit:${unit}`;
    c.updateWorkspaceUI();
    c.renderSelectors();
    c.switchTab('exam');
    startExam('unit', unit);
  }

  root.DilciAuzefExam = {
    initExamTab,
    setExamStyle,
    stopExamTimer,
    startExam,
    toggleExamGrammarHint,
    jumpToExamQuestion,
    prevExamQuestion,
    nextExamQuestion,
    submitMockExam,
    renderGrammarTab,
    focusUnitAndTab,
    focusUnitExam
  };
}(typeof self !== 'undefined' ? self : this));
