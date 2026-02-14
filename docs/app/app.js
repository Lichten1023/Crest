import { openAnswerSheet } from './sheet.js';

const STORAGE_KEY = 'crest.history.v1';

const state = {
  problems: [],
  currentSet: [],
};

const elements = {
  form: document.querySelector('#generator-form'),
  university: document.querySelector('#university'),
  group: document.querySelector('#group'),
  subject: document.querySelector('#subject'),
  difficulty: document.querySelector('#difficulty'),
  duration: document.querySelector('#duration'),
  motivation: document.querySelector('#motivation'),
  tag: document.querySelector('#tag'),
  avoidRecent: document.querySelector('#avoidRecent'),
  resultList: document.querySelector('#result-list'),
  summary: document.querySelector('#result-summary'),
  status: document.querySelector('#status'),
  openSheetBtn: document.querySelector('#open-sheet'),
};

init().catch((error) => {
  console.error(error);
  elements.status.textContent = `データ読み込み失敗: ${error.message}`;
});

async function init() {
  const response = await fetch('./data/problems.json');
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  state.problems = await response.json();
  hydrateFilters(state.problems);

  elements.form.addEventListener('submit', onSubmit);
  elements.openSheetBtn.addEventListener('click', () => openAnswerSheet(state.currentSet));

  elements.status.textContent = `問題データ ${state.problems.length} 件を読み込みました。`;
}

function hydrateFilters(problems) {
  fillSelect(elements.university, uniqueValues(problems, (p) => p.university));
  fillSelect(elements.group, uniqueValues(problems, (p) => p.group));
  fillSelect(elements.subject, uniqueValues(problems, (p) => p.subject));
  fillSelect(elements.tag, [...new Set(problems.flatMap((p) => p.tags || []))].sort((a, b) => a.localeCompare(b, 'ja')));
}

function fillSelect(selectEl, values) {
  values.forEach((value) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value;
    selectEl.appendChild(option);
  });
}

function uniqueValues(list, mapper) {
  return [...new Set(list.map(mapper).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ja'));
}

function onSubmit(event) {
  event.preventDefault();

  const filters = {
    university: elements.university.value,
    group: elements.group.value,
    subject: elements.subject.value,
    difficultyMax: Number(elements.difficulty.value) || 5,
    duration: Number(elements.duration.value) || 45,
    motivation: elements.motivation.value,
    tag: elements.tag.value,
    avoidRecent: Number(elements.avoidRecent.value) || 0,
  };

  const recentIds = getRecentIds(filters.avoidRecent);
  const candidates = state.problems.filter((problem) => {
    if (filters.university && problem.university !== filters.university) return false;
    if (filters.group && problem.group !== filters.group) return false;
    if (filters.subject && problem.subject !== filters.subject) return false;
    if (filters.tag && !(problem.tags || []).includes(filters.tag)) return false;
    if (problem.difficulty > filters.difficultyMax) return false;
    if (recentIds.has(problem.id)) return false;
    return true;
  });

  const picked = buildSet(candidates, filters.duration, filters.motivation);
  state.currentSet = picked;
  renderResult(picked, filters, candidates.length, recentIds.size);
}

function buildSet(candidates, duration, motivation) {
  const factor = motivation === 'low' ? 0.8 : motivation === 'high' ? 1.2 : 1;
  const target = Math.max(10, Math.round(duration * factor));

  const sorted = [...candidates].sort((a, b) => {
    if (a.difficulty !== b.difficulty) return a.difficulty - b.difficulty;
    return a.timeMin - b.timeMin;
  });

  const picked = [];
  let sum = 0;

  for (const problem of sorted) {
    if (sum >= target) break;
    if (sum + problem.timeMin <= target + 10 || picked.length === 0) {
      picked.push(problem);
      sum += problem.timeMin;
    }
  }

  return picked;
}

function renderResult(items, filters, candidateCount, excludedCount) {
  elements.resultList.innerHTML = '';

  if (items.length === 0) {
    elements.summary.textContent = `条件に一致する問題が見つかりませんでした。候補: ${candidateCount}件 / 除外ID: ${excludedCount}件`;
    elements.openSheetBtn.disabled = true;
    return;
  }

  const total = items.reduce((acc, cur) => acc + cur.timeMin, 0);
  elements.summary.textContent = `生成 ${items.length}件（合計目安 ${total}分） | 候補: ${candidateCount}件 | 重複回避ID: ${excludedCount}件`;

  items.forEach((item) => {
    const card = document.createElement('article');
    card.className = 'result-card';
    card.innerHTML = `
      <h3>${item.title}</h3>
      <dl>
        <div><dt>年度</dt><dd>${item.year}</dd></div>
        <div><dt>大学</dt><dd>${item.university}</dd></div>
        <div><dt>教科</dt><dd>${item.subject}</dd></div>
        <div><dt>大問</dt><dd>${item.section}</dd></div>
        <div><dt>目安</dt><dd>${item.timeMin}分</dd></div>
        <div><dt>難度</dt><dd>${item.difficulty}</dd></div>
        <div><dt>タグ</dt><dd>${(item.tags || []).join(', ') || 'なし'}</dd></div>
      </dl>
      <div class="card-actions">
        <a href="${item.source.url}" target="_blank" rel="noopener noreferrer">問題ページを開く</a>
        <button type="button" data-id="${item.id}">やった</button>
      </div>
    `;

    card.querySelector('button').addEventListener('click', () => {
      saveHistory(item, filters);
      card.classList.add('done');
      card.querySelector('button').disabled = true;
      card.querySelector('button').textContent = '保存済み';
    });

    elements.resultList.appendChild(card);
  });

  elements.openSheetBtn.disabled = false;
}

function saveHistory(problem, filters) {
  const list = readHistory();
  list.unshift({
    problemId: problem.id,
    createdAt: new Date().toISOString(),
    subject: filters.subject,
    duration: filters.duration,
    motivation: filters.motivation,
  });
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 500)));
}

function readHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function getRecentIds(n) {
  const list = readHistory();
  return new Set(list.slice(0, Math.max(0, n)).map((entry) => entry.problemId).filter(Boolean));
}
