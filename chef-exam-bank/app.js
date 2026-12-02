(() => {
  'use strict';

  const db = window.EXAM_DB;
  if (!db || !Array.isArray(db.questions)) {
    document.getElementById('app').innerHTML = '<div class="empty-state">题库数据未加载，请先运行 scripts/extract-docx.ps1。</div>';
    return;
  }

  const STORAGE_KEY = 'chef-exam-study-v1';
  const PAGE_SIZE = 20;
  const state = {
    bankPage: 1,
    bankFilters: { search: '', category: 'all', type: 'all', source: 'all' },
    quiz: null,
    storage: loadStorage()
  };

  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const byId = new Map(db.questions.map(q => [q.id, q]));
  const categories = [...new Set(db.questions.map(q => q.category))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  const sources = [...new Set(db.questions.flatMap(q => q.sources))].sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }));

  function emptyStorage() {
    return { mistakes: {}, stats: { attempted: 0, correct: 0, sessions: 0 } };
  }

  function loadStorage() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return {
        mistakes: saved?.mistakes || {},
        stats: { ...emptyStorage().stats, ...(saved?.stats || {}) }
      };
    } catch (_) { return emptyStorage(); }
  }

  function saveStorage() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.storage));
    updateMistakeBadges();
  }

  function escapeHtml(value = '') {
    return String(value).replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char]);
  }

  function typeName(type) { return type === 'single' ? '单选题' : '判断题'; }
  function answerText(q) {
    const item = q.options.find(option => option.key === q.answer);
    return item ? `${item.key === 'T' || item.key === 'F' ? '' : `${item.key}、`}${item.text}` : q.answer;
  }
  function shuffle(items) {
    const array = [...items];
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
  }
  function toast(message) {
    const el = $('#toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  function fillSelects() {
    const categoryOptions = categories.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
    $('#categoryFilter').insertAdjacentHTML('beforeend', categoryOptions);
    $('#practiceCategory').insertAdjacentHTML('beforeend', categoryOptions);
    $('#sourceFilter').insertAdjacentHTML('beforeend', sources.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name.replace('初级中式面点师', '试卷 '))}</option>`).join(''));
  }

  function updateMistakeBadges() {
    const count = Object.keys(state.storage.mistakes).filter(id => byId.has(id)).length;
    $('#navMistakeCount').textContent = count;
    $('#reviewMessage').textContent = count ? `错题本已有 ${count} 道题，趁热再练一次。` : '答错的题会自动收进错题本，随时再次练习。';
  }

  function renderHome() {
    const mistakeCount = Object.keys(state.storage.mistakes).length;
    const accuracy = state.storage.stats.attempted ? Math.round(state.storage.stats.correct / state.storage.stats.attempted * 100) : 0;
    $('#statsGrid').innerHTML = [
      [db.meta.questionCount, '去重后题目'],
      [db.meta.types.single, '单选题'],
      [db.meta.types.judge, '判断题'],
      [state.storage.stats.attempted ? `${accuracy}%` : '—', '我的练习正确率']
    ].map(([value, label]) => `<div class="stat-card"><strong>${escapeHtml(value)}</strong><span>${label}</span></div>`).join('');
    $('#categoryCards').innerHTML = db.meta.categories.map((item, index) => `
      <button class="category-card" type="button" data-category="${escapeHtml(item.name)}">
        <span class="index">${String(index + 1).padStart(2, '0')}</span>
        <span><h3>${escapeHtml(item.name)}</h3><p>${item.count} 道题 · 点击查看目录</p></span>
      </button>`).join('');
    $('#categoryCards').onclick = event => {
      const button = event.target.closest('[data-category]');
      if (!button) return;
      state.bankFilters.category = button.dataset.category;
      $('#categoryFilter').value = button.dataset.category;
      location.hash = 'bank';
    };
    updateMistakeBadges();
    if (mistakeCount === 0) $('[data-review-mistakes]').title = '完成练习后，错题会出现在这里';
  }

  function filteredQuestions() {
    const { search, category, type, source } = state.bankFilters;
    const needle = search.trim().toLowerCase();
    return db.questions.filter(q =>
      (category === 'all' || q.category === category) &&
      (type === 'all' || q.type === type) &&
      (source === 'all' || q.sources.includes(source)) &&
      (!needle || `${q.question} ${q.options.map(o => o.text).join(' ')}`.toLowerCase().includes(needle))
    );
  }

  function renderBank() {
    $('#searchInput').value = state.bankFilters.search;
    $('#categoryFilter').value = state.bankFilters.category;
    $('#typeFilter').value = state.bankFilters.type;
    $('#sourceFilter').value = state.bankFilters.source;
    const items = filteredQuestions();
    const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
    state.bankPage = Math.min(state.bankPage, totalPages);
    const start = (state.bankPage - 1) * PAGE_SIZE;
    const pageItems = items.slice(start, start + PAGE_SIZE);
    $('#bankCount').textContent = `共 ${items.length} 道题`;
    if (!pageItems.length) {
      $('#questionList').innerHTML = '<div class="empty-state"><h3>没有找到对应题目</h3><p>可以换一个关键词或筛选条件。</p></div>';
      return;
    }
    $('#questionList').innerHTML = pageItems.map((q, index) => `
      <article class="question-card">
        <div class="question-meta"><span class="pill">${typeName(q.type)}</span><span>${escapeHtml(q.category)}</span><span>题号 ${start + index + 1}</span></div>
        <h3>${escapeHtml(q.question)}</h3>
        <div>${q.options.map(o => `<span class="pill">${escapeHtml(o.key)} ${escapeHtml(o.text)}</span>`).join(' ')}</div>
        <details class="answer-details"><summary>查看答案</summary><p>正确答案：${escapeHtml(answerText(q))}${q.explanation ? `<br>解析：${escapeHtml(q.explanation)}` : ''}</p></details>
      </article>`).join('') + `
      <div class="pagination"><button type="button" data-page="prev" ${state.bankPage === 1 ? 'disabled' : ''}>上一页</button><span>${state.bankPage} / ${totalPages}</span><button type="button" data-page="next" ${state.bankPage === totalPages ? 'disabled' : ''}>下一页</button></div>`;
  }

  function startQuiz(pool, requestedCount) {
    if (!pool.length) { toast('当前范围内没有可练习的题目'); return; }
    const count = requestedCount === 'all' ? pool.length : Math.min(Number(requestedCount), pool.length);
    state.quiz = { questions: shuffle(pool).slice(0, count), index: 0, selected: null, revealed: false, correct: 0, answers: [] };
    state.storage.stats.sessions += 1;
    saveStorage();
    history.pushState(null, '', '#quiz');
    showView('quiz');
    renderQuiz();
  }

  function renderQuiz() {
    const quiz = state.quiz;
    if (!quiz) { location.hash = 'practice'; return; }
    if (quiz.index >= quiz.questions.length) { renderResult(); return; }
    const q = quiz.questions[quiz.index];
    const optionHtml = q.options.map(option => {
      const selected = quiz.selected === option.key;
      const classes = ['option'];
      if (selected) classes.push('selected');
      if (quiz.revealed && option.key === q.answer) classes.push('correct');
      if (quiz.revealed && selected && option.key !== q.answer) classes.push('wrong');
      const displayKey = q.type === 'judge' ? (option.key === 'T' ? '对' : '错') : option.key;
      return `<button type="button" class="${classes.join(' ')}" data-answer="${escapeHtml(option.key)}" ${quiz.revealed ? 'disabled' : ''}><span class="option-key">${escapeHtml(displayKey)}</span><span>${escapeHtml(option.text)}</span></button>`;
    }).join('');
    const feedback = quiz.revealed ? `<div class="feedback ${quiz.selected === q.answer ? '' : 'wrong'}"><strong>${quiz.selected === q.answer ? '回答正确' : '回答错误'}</strong><div>正确答案：${escapeHtml(answerText(q))}${q.explanation ? `<br>${escapeHtml(q.explanation)}` : ''}</div></div>` : '';
    $('#quizRoot').innerHTML = `<div class="quiz-shell">
      <div class="quiz-top"><span>第 <strong>${quiz.index + 1}</strong> / ${quiz.questions.length} 题</span><button type="button" data-quit>退出练习</button></div>
      <div class="progress-track"><div class="progress-bar" style="width:${((quiz.index + (quiz.revealed ? 1 : 0)) / quiz.questions.length) * 100}%"></div></div>
      <article class="quiz-card"><div class="question-meta"><span class="pill">${typeName(q.type)}</span><span>${escapeHtml(q.category)}</span></div><h2>${escapeHtml(q.question)}</h2><div class="options">${optionHtml}</div>${feedback}
      <div class="quiz-actions">${quiz.revealed ? `<button type="button" class="button primary" data-next>${quiz.index === quiz.questions.length - 1 ? '查看结果' : '下一题'}</button>` : '<span>选择答案后自动判题</span>'}</div></article>
    </div>`;
  }

  function chooseAnswer(key) {
    const quiz = state.quiz;
    if (!quiz || quiz.revealed) return;
    const q = quiz.questions[quiz.index];
    quiz.selected = key;
    quiz.revealed = true;
    const correct = key === q.answer;
    if (correct) quiz.correct += 1;
    quiz.answers.push({ id: q.id, selected: key, correct });
    state.storage.stats.attempted += 1;
    if (correct) state.storage.stats.correct += 1;
    else {
      const existing = state.storage.mistakes[q.id] || { count: 0 };
      state.storage.mistakes[q.id] = { count: existing.count + 1, lastWrong: new Date().toISOString() };
    }
    saveStorage();
    renderQuiz();
  }

  function renderResult() {
    const quiz = state.quiz;
    const total = quiz.questions.length;
    const percent = Math.round(quiz.correct / total * 100);
    $('#quizRoot').innerHTML = `<div class="result-card"><div class="score-ring" style="--score:${percent}%"><strong>${percent} 分</strong></div><p class="eyebrow">本次练习完成</p><h1>${percent >= 90 ? '稳扎稳打，状态很好' : percent >= 60 ? '基础不错，继续巩固' : '别急，错题正是进步入口'}</h1>
      <div class="result-stats"><div><strong>${total}</strong><span>总题数</span></div><div><strong>${quiz.correct}</strong><span>答对</span></div><div><strong>${total - quiz.correct}</strong><span>答错</span></div></div>
      <div class="result-actions"><button class="button primary" type="button" data-retry>再练一组</button><button class="button ghost" type="button" data-result-mistakes>查看错题本</button></div></div>`;
    renderHome();
  }

  function renderMistakes() {
    const entries = Object.entries(state.storage.mistakes).map(([id, info]) => ({ q: byId.get(id), info })).filter(item => item.q).sort((a, b) => String(b.info.lastWrong).localeCompare(String(a.info.lastWrong)));
    $('#clearMistakes').hidden = entries.length === 0;
    if (!entries.length) {
      $('#mistakesContent').innerHTML = '<div class="empty-state"><h2>错题本还是空的</h2><p>开始一次随机练习，答错的题会自动记录在这里。</p><a class="button primary" href="#practice">去练习</a></div>';
      return;
    }
    $('#mistakesContent').innerHTML = `<div class="mistake-list">${entries.map(({ q, info }) => `<article class="mistake-item"><div class="question-meta"><span class="pill">${typeName(q.type)}</span><span>${escapeHtml(q.category)}</span></div><h3>${escapeHtml(q.question)}</h3><details class="answer-details"><summary>查看正确答案</summary><p>${escapeHtml(answerText(q))}</p></details><footer><span>累计答错 ${info.count} 次</span><button class="remove-mistake" type="button" data-remove-mistake="${q.id}">已掌握，移出错题本</button></footer></article>`).join('')}</div><div style="max-width:980px;margin:22px auto"><button class="button primary" type="button" data-practice-mistakes>随机复习全部错题</button></div>`;
  }

  function showView(name) {
    const map = { home: 'homeView', bank: 'bankView', practice: 'setupView', quiz: 'quizView', mistakes: 'mistakesView' };
    $$('.view').forEach(view => view.classList.toggle('active', view.id === map[name]));
    $$('.main-nav a').forEach(link => link.classList.toggle('active', link.dataset.view === name));
    if (name === 'home') renderHome();
    if (name === 'bank') renderBank();
    if (name === 'quiz') renderQuiz();
    if (name === 'mistakes') renderMistakes();
    $('#app').focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function route() {
    const name = location.hash.slice(1) || 'home';
    if (name === 'quiz' && !state.quiz) { location.replace('#practice'); return; }
    showView(['home', 'bank', 'practice', 'quiz', 'mistakes'].includes(name) ? name : 'home');
    $('.main-nav').classList.remove('open');
    $('.mobile-menu').setAttribute('aria-expanded', 'false');
  }

  function bindEvents() {
    window.addEventListener('hashchange', route);
    $('.mobile-menu').addEventListener('click', event => {
      const open = $('.main-nav').classList.toggle('open');
      event.currentTarget.setAttribute('aria-expanded', String(open));
    });
    ['searchInput', 'categoryFilter', 'typeFilter', 'sourceFilter'].forEach(id => {
      const eventName = id === 'searchInput' ? 'input' : 'change';
      $(`#${id}`).addEventListener(eventName, event => {
        const key = ({ searchInput: 'search', categoryFilter: 'category', typeFilter: 'type', sourceFilter: 'source' })[id];
        state.bankFilters[key] = event.target.value;
        state.bankPage = 1;
        renderBank();
      });
    });
    $('#questionList').addEventListener('click', event => {
      const button = event.target.closest('[data-page]');
      if (!button) return;
      state.bankPage += button.dataset.page === 'next' ? 1 : -1;
      renderBank();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    $('#startFiltered').addEventListener('click', () => startQuiz(filteredQuestions(), 20));
    $('#practiceForm').addEventListener('submit', event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const type = data.get('practiceType');
      const category = $('#practiceCategory').value;
      const pool = db.questions.filter(q => (type === 'all' || q.type === type) && (category === 'all' || q.category === category));
      startQuiz(pool, data.get('count'));
    });
    document.addEventListener('click', event => {
      const answer = event.target.closest('[data-answer]');
      if (answer) chooseAnswer(answer.dataset.answer);
      if (event.target.closest('[data-next]')) { state.quiz.index += 1; state.quiz.selected = null; state.quiz.revealed = false; renderQuiz(); }
      if (event.target.closest('[data-quit]') && confirm('确定退出本次练习吗？当前已答题记录仍会保留。')) { state.quiz = null; location.hash = 'practice'; }
      if (event.target.closest('[data-start-quick]')) startQuiz(db.questions, 20);
      if (event.target.closest('[data-review-mistakes], [data-practice-mistakes]')) {
        const pool = Object.keys(state.storage.mistakes).map(id => byId.get(id)).filter(Boolean);
        if (pool.length) startQuiz(pool, 'all'); else toast('错题本还是空的，先做一组练习吧');
      }
      if (event.target.closest('[data-retry]')) { state.quiz = null; location.hash = 'practice'; }
      if (event.target.closest('[data-result-mistakes]')) { state.quiz = null; location.hash = 'mistakes'; }
      const remove = event.target.closest('[data-remove-mistake]');
      if (remove) { delete state.storage.mistakes[remove.dataset.removeMistake]; saveStorage(); renderMistakes(); toast('已移出错题本'); }
    });
    $('#clearMistakes').addEventListener('click', () => {
      if (!confirm('确定清空全部错题吗？此操作无法撤销。')) return;
      state.storage.mistakes = {};
      saveStorage();
      renderMistakes();
      toast('错题本已清空');
    });
  }

  fillSelects();
  bindEvents();
  route();
})();
