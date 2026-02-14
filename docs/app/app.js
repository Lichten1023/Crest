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
  clearHistoryBtn: document.querySelector('#clear-history'),
  exportHistoryBtn: document.querySelector('#export-history'),
  importHistoryInput: document.querySelector('#import-history'),
  historyInfo: document.querySelector('#history-info'),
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

  const parsed = await response.json();
  const validation = validateProblems(parsed);
  if (validation.errors.length) {
    elements.status.textContent = `データ検証エラー: ${validation.errors[0]}（他${validation.errors.length - 1}件）`;
  }

  state.problems = validation.valid;
  hydrateFilters(state.problems);

  elements.form.addEventListener('submit', onSubmit);
  elements.openSheetBtn.addEventListener('click', () => openAnswerSheet(state.currentSet));
  elements.clearHistoryBtn.addEventListener('click', clearHistory);
  elements.exportHistoryBtn.addEventListener('click', exportHistory);
  elements.importHistoryInput.addEventListener('change', importHistory);

  elements.status.textContent = `問題データ ${state.problems.length} 件を読み込みました。`;
  updateHistoryInfo();
}

function validateProblems(list) {
  const errors = [];
  const valid = [];

  for (const item of Array.isArray(list) ? list : []) {
    const required = item?.id && item?.university && item?.subject && item?.title && item?.source?.url;
    const typed = Number.isFinite(item?.difficulty) && Number.isFinite(item?.timeMin) && Number.isFinite(item?.year);
    if (!required || !typed || item.difficulty < 1 || item.difficulty > 5 || item.timeMin <= 0) {
      errors.push(`不正レコード: ${item?.id ?? 'unknown'}`);
      continue;
    }
    valid.push(item);
  }

  return { valid, errors };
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

  const picked = buildSet(candidates, filters.duration, filters.motivation, filters.tag);
  state.currentSet = picked;
  renderResult(picked, filters, candidateCountWithFilters(filters), recentIds.size);
}

function candidateCountWithFilters(filters) {
  return state.problems.filter((problem) => {
    if (filters.university && problem.university !== filters.university) return false;
    if (filters.group && problem.group !== filters.group) return false;
    if (filters.subject && problem.subject !== filters.subject) return false;
    if (filters.tag && !(problem.tags || []).includes(filters.tag)) return false;
    if (problem.difficulty > filters.difficultyMax) return false;
    return true;
  }).length;
}

function buildSet(candidates, duration, motivation, tag) {
  const factor = motivation === 'low' ? 0.8 : motivation === 'high' ? 1.2 : 1;
  const target = Math.max(10, Math.round(duration * factor));

  const sorted = [...candidates].sort((a, b) => {
    const tagBoostA = tag && (a.tags || []).includes(tag) ? -1 : 0;
    const tagBoostB = tag && (b.tags || []).includes(tag) ? -1 : 0;
    if (tagBoostA !== tagBoostB) return tagBoostA - tagBoostB;
    if (a.difficulty !== b.difficulty) return a.difficulty - b.difficulty;
    return a.timeMin - b.timeMin;
  });

  const picked = [];
  let sum = 0;

  for (const problem of sorted) {
    if (sum >= target) break;
    if (sum + problem.timeMin <= target + 5 || picked.length === 0) {
      picked.push(problem);
      sum += problem.timeMin;
    }
  }

  return picked;
}

function renderResult(items, filters, candidateCount, excludedCount) {
  const doneIds = new Set(readHistory().map((entry) => entry.problemId));
  elements.resultList.innerHTML = '';

  if (items.length === 0) {
    elements.summary.textContent = `条件に一致する問題が見つかりませんでした。候補: ${candidateCount}件 / 除外ID: ${excludedCount}件`;
    elements.openSheetBtn.disabled = true;
    return;
  }

  const total = items.reduce((acc, cur) => acc + cur.timeMin, 0);
  elements.summary.textContent = `生成 ${items.length}件（合計目安 ${total}分） | 候補: ${candidateCount}件 | 重複回避ID: ${excludedCount}件`;

  items.forEach((item) => {
    const alreadyDone = doneIds.has(item.id);
    const card = document.createElement('article');
    card.className = `result-card ${alreadyDone ? 'done' : ''}`;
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
        <button type="button" data-id="${item.id}" ${alreadyDone ? 'disabled' : ''}>${alreadyDone ? '実施済み' : 'やった'}</button>
      </div>
    `;

    card.querySelector('button').addEventListener('click', () => {
      saveHistory(item, filters);
      card.classList.add('done');
      const btn = card.querySelector('button');
      btn.disabled = true;
      btn.textContent = '保存済み';
      updateHistoryInfo();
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
    subject: filters.subject || 'all',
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

function clearHistory() {
  if (!window.confirm('履歴を削除しますか？')) return;
  localStorage.removeItem(STORAGE_KEY);
  updateHistoryInfo();
}

function exportHistory() {
  const blob = new Blob([JSON.stringify(readHistory(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'crest-history.json';
  a.click();
  URL.revokeObjectURL(url);
}

function importHistory(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      if (!Array.isArray(parsed)) throw new Error('配列ではありません');
      localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed.slice(0, 500)));
      updateHistoryInfo();
    } catch (error) {
      alert(`履歴インポート失敗: ${error.message}`);
    }
  };
  reader.readAsText(file, 'utf-8');
}

function updateHistoryInfo() {
  const history = readHistory();
  elements.historyInfo.textContent = `履歴件数: ${history.length} 件`;
}
