export function openAnswerSheet(setItems) {
  if (!Array.isArray(setItems) || setItems.length === 0) {
    return;
  }

  const popup = window.open('', '_blank');
  if (!popup) {
    alert('ポップアップがブロックされました。ブラウザ設定を確認してください。');
    return;
  }

  const now = new Date().toLocaleString('ja-JP');
  const rows = setItems
    .map(
      (item, idx) => `
      <section class="question-block">
        <h2>${idx + 1}. ${escapeHtml(item.title)}</h2>
        <p>
          <strong>${escapeHtml(item.university)}</strong> / ${item.year} / ${escapeHtml(item.subject)} / ${escapeHtml(item.section)}<br>
          目安時間: ${item.timeMin}分 / 難易度: ${item.difficulty}<br>
          タグ: ${item.tags.map(escapeHtml).join(', ') || 'なし'}<br>
          URL: <a href="${escapeAttr(item.source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.source.url)}</a>
        </p>
        <div class="answer-lines">
          ${'<div class="line"></div>'.repeat(16)}
        </div>
      </section>`
    )
    .join('');

  popup.document.write(`<!doctype html>
  <html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <title>Crest 解答用紙</title>
    <style>
      @page { size: A4; margin: 12mm; }
      body { font-family: sans-serif; color: #1f2937; margin: 0; }
      .header { margin-bottom: 16px; border-bottom: 2px solid #e5e7eb; padding-bottom: 8px; }
      .question-block { page-break-inside: avoid; margin-bottom: 20px; }
      h1 { margin: 0; font-size: 22px; }
      h2 { margin: 0 0 6px; font-size: 17px; }
      p { margin: 0 0 10px; font-size: 12px; line-height: 1.4; }
      .line { border-bottom: 1px solid #cbd5e1; height: 24px; }
      a { color: #0f766e; text-decoration: none; }
    </style>
  </head>
  <body>
    <header class="header">
      <h1>Crest 解答用紙</h1>
      <p>生成日時: ${escapeHtml(now)} / セット数: ${setItems.length}</p>
    </header>
    ${rows}
  </body>
  </html>`);

  popup.document.close();
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function escapeAttr(value) {
  return escapeHtml(value).replaceAll('`', '&#96;');
}
