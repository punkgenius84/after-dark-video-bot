// Turns our own simple Markdown into a page: headings, paragraphs, lists, bold and https links.
const safe = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const line = (s) => safe(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" rel="noreferrer">$1</a>');
export function toHtml(markdown) {
  return markdown.replace(/\r/g, '').split(/\n{2,}/).map((b) => b.trim()).filter(Boolean).map((b) => {
    const h = /^(#{1,3}) (.+)$/.exec(b.split('\n')[0]); if (h) { const rest = b.split('\n').slice(1).join('\n'); return `<h${h[1].length}>${line(h[2])}</h${h[1].length}>${rest ? toHtml(rest) : ''}`; }
    const rows = b.split('\n'); const first = rows.findIndex((r) => r.startsWith('- ')); if (first < 0) return `<p>${rows.map(line).join(' ')}</p>`;
    return `${first ? `<p>${rows.slice(0, first).map(line).join(' ')}</p>` : ''}<ul>${rows.slice(first).map((r) => `<li>${line(r.replace(/^- /, ''))}</li>`).join('')}</ul>`;
  }).join('\n');
}
export function plainPage(markdown, { head = '', bodyClass = '', back = '' } = {}) {
  const title = /^# (.+)$/m.exec(markdown)?.[1] ?? ''; return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${safe(title)}</title>${head}</head>\n<body class="${bodyClass}"><main>${back}\n${toHtml(markdown)}\n</main></body></html>\n`;
}
