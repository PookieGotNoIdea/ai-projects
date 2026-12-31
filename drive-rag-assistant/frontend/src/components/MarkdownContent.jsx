import { Fragment } from 'react';

const CITATION_GROUP_RE = /\[(\d+(?:\s*[-–]\s*\d+)?(?:\s*[,;]\s*\d+(?:\s*[-–]\s*\d+)?)*)\]/g;

function sanitizeCitations(text, sourcesCount) {
  return String(text || '')
    .replace(CITATION_GROUP_RE, (full, inner) => {
      if (!sourcesCount || sourcesCount <= 0) return '';
      const valid = inner
        .split(/[,;]/)
        .map((s) => Number.parseInt(s.trim(), 10))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= sourcesCount);
      if (!valid.length) return '';
      return valid.map((n) => `[${n}]`).join('');
    })
    .replace(/[ \t]+([.,;:!?])/g, '$1');
}

function renderInline(text) {
  const parts = [];
  const tokenRe = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[\d+\])/g;
  let last = 0;
  let match;
  let key = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > last) {
      parts.push(
        <Fragment key={key++}>{text.slice(last, match.index)}</Fragment>
      );
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="font-semibold text-bark">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key++}
          className="rounded bg-beige px-1.5 py-0.5 font-mono text-[12.5px] text-bark"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (/^\[\d+\]$/.test(token)) {
      parts.push(
        <span
          key={key++}
          className="ml-0.5 inline-flex items-center rounded-md border border-sage-border bg-sage-soft px-1.5 py-0.5 align-baseline font-mono text-[11px] font-semibold text-forest"
        >
          {token}
        </span>
      );
    }
    last = tokenRe.lastIndex;
  }

  if (last < text.length) {
    parts.push(<Fragment key={key++}>{text.slice(last)}</Fragment>);
  }
  return parts;
}

export default function MarkdownContent({ content, sourcesCount = 0 }) {
  const raw = sanitizeCitations(content, sourcesCount).replace(/\r\n/g, '\n');
  const blocks = [];
  const fenceRe = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let last = 0;
  let match;

  while ((match = fenceRe.exec(raw)) !== null) {
    if (match.index > last) {
      blocks.push({ type: 'text', value: raw.slice(last, match.index) });
    }
    blocks.push({
      type: 'code',
      lang: match[1] || 'text',
      value: match[2].replace(/\n$/, ''),
    });
    last = fenceRe.lastIndex;
  }
  if (last < raw.length) {
    blocks.push({ type: 'text', value: raw.slice(last) });
  }

  const elements = [];
  let key = 0;

  for (const block of blocks) {
    if (block.type === 'code') {
      elements.push(
        <pre
          key={key++}
          className="my-2 overflow-x-auto rounded-xl border border-line bg-beige/80 p-3 font-mono text-xs text-bark"
        >
          <code>{block.value}</code>
        </pre>
      );
      continue;
    }

    const lines = block.value.split('\n');
    let listType = null;
    let listItems = [];

    const flushList = () => {
      if (!listItems.length) return;
      if (listType === 'ul') {
        elements.push(
          <ul key={key++} className="my-2 list-disc space-y-1 pl-5">
            {listItems.map((item, idx) => (
              <li key={idx}>{renderInline(item)}</li>
            ))}
          </ul>
        );
      } else {
        elements.push(
          <ol key={key++} className="my-2 list-decimal space-y-1 pl-5">
            {listItems.map((item, idx) => (
              <li key={idx}>{renderInline(item)}</li>
            ))}
          </ol>
        );
      }
      listType = null;
      listItems = [];
    };

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        flushList();
        continue;
      }

      const heading = trimmed.match(/^(#{1,4})\s+(.*)$/);
      if (heading) {
        flushList();
        const level = heading[1].length;
        const sizeClass =
          level === 1
            ? 'mt-3 mb-1.5 font-serif text-lg font-semibold text-bark'
            : level === 2
              ? 'mt-3 mb-1 font-serif text-base font-semibold text-bark'
              : 'mt-2.5 mb-1 text-sm font-semibold text-bark';
        elements.push(
          <div key={key++} className={sizeClass}>
            {renderInline(heading[2])}
          </div>
        );
        continue;
      }

      const quote = trimmed.match(/^>\s?(.*)$/);
      if (quote) {
        flushList();
        elements.push(
          <blockquote
            key={key++}
            className="my-2 border-l-2 border-forest pl-3 text-bark-muted italic"
          >
            {renderInline(quote[1])}
          </blockquote>
        );
        continue;
      }

      const ul = trimmed.match(/^[-*•]\s+(.*)$/);
      if (ul) {
        if (listType && listType !== 'ul') flushList();
        listType = 'ul';
        listItems.push(ul[1]);
        continue;
      }

      const ol = trimmed.match(/^\d+\.\s+(.*)$/);
      if (ol) {
        if (listType && listType !== 'ol') flushList();
        listType = 'ol';
        listItems.push(ol[1]);
        continue;
      }

      flushList();
      elements.push(
        <p key={key++} className="my-1.5 leading-relaxed">
          {renderInline(trimmed)}
        </p>
      );
    }

    flushList();
  }

  return (
    <div className="space-y-1 text-sm leading-relaxed text-bark [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
      {elements}
    </div>
  );
}
