// Shows guide.md in the Help box. It reads only the Markdown that guide.md uses: ## headings, paragraphs, lists, tables, code blocks, **bold** and `code`.
const make = (tag, ...content) => { const e = document.createElement(tag); e.append(...content); return e };
const words = text => text.split(/(\*\*.+?\*\*|`.+?`)/).filter(Boolean).map(t => /^\*\*.+\*\*$/.test(t) ? make('b', t.slice(2, -2)) : /^`.+`$/.test(t) ? make('code', t.slice(1, -1)) : t);
const cells = (line, tag) => make('tr', ...line.split('|').slice(1, -1).map(c => make(tag, ...words(c.trim()))));

function block(text) {
  const lines = text.split('\n');
  if (text.startsWith('```')) return make('pre', lines.slice(1, -1).join('\n'));
  if (text.startsWith('|')) return make('table', make('thead', cells(lines[0], 'th')), make('tbody', ...lines.slice(2).map(l => cells(l, 'td'))));
  if (/^(- |\d+\. )/.test(text)) return make(text.startsWith('- ') ? 'ul' : 'ol', ...lines.map(l => make('li', ...words(l.replace(/^(- |\d+\. )/, '')))));
  return make('p', ...words(lines.join(' ')));
}

// Each ## heading becomes a topic to open. The title and the line under it are for GitHub, so they are left out here.
export function topics(text) {
  return text.replace(/\r/g, '').split(/^## /m).slice(1).map(part => {
    const [title, ...rest] = part.split('\n'), topic = make('details', make('summary', title), ...rest.join('\n').trim().split(/\n{2,}/).map(block));
    topic.open = title === 'Shortcuts'; return topic;
  });
}
