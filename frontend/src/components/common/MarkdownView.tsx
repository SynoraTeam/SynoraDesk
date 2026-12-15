import React from 'react';
import { openSafeExternalUrl } from '../../utils/safeUrl';

interface MarkdownViewProps {
  content: string;
}

/**
 * Lightweight, XSS-safe Markdown renderer for GitHub Release notes.
 * Renders headings, lists, blockquotes, fenced code blocks, horizontal rules,
 * bold, italic, strikethrough, inline code, and safe external links.
 */
export const MarkdownView: React.FC<MarkdownViewProps> = ({ content }) => {
  const renderInline = (text: string, keyPrefix: string): React.ReactNode[] => {
    const nodes: React.ReactNode[] = [];
    // Matches: [label](url) | `code` | **bold** | ~~strike~~ | *italic* | bare https://...
    const pattern =
      /(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|~~([^~]+)~~|\*([^*]+)\*|(https?:\/\/[^\s<>()]+))/g;

    let lastIdx = 0;
    let match: RegExpExecArray | null;
    let partIdx = 0;

    while ((match = pattern.exec(text)) !== null) {
      if (match.index > lastIdx) {
        nodes.push(text.slice(lastIdx, match.index));
      }
      const key = `${keyPrefix}-${partIdx++}`;

      if (match[2] && match[3]) {
        const href = match[3];
        nodes.push(
          <a
            key={key}
            href={href}
            onClick={(e) => {
              e.preventDefault();
              openSafeExternalUrl(href);
            }}
            style={{
              color: 'var(--color-primary-light)',
              textDecoration: 'underline',
              textUnderlineOffset: '2px',
              cursor: 'pointer',
            }}
          >
            {match[2]}
          </a>
        );
      } else if (match[4] !== undefined) {
        nodes.push(
          <code
            key={key}
            style={{
              padding: '1px 5px',
              borderRadius: '4px',
              backgroundColor: 'var(--color-surface-hover)',
              border: '1px solid var(--color-border-subtle)',
              color: 'var(--color-text)',
              fontSize: '11px',
              fontFamily: 'var(--font-mono)',
            }}
          >
            {match[4]}
          </code>
        );
      } else if (match[5] !== undefined) {
        nodes.push(
          <strong key={key} style={{ color: 'var(--color-text)', fontWeight: 600 }}>
            {renderInline(match[5], `${key}-b`)}
          </strong>
        );
      } else if (match[6] !== undefined) {
        nodes.push(
          <del key={key} style={{ opacity: 0.7 }}>
            {match[6]}
          </del>
        );
      } else if (match[7] !== undefined) {
        nodes.push(
          <em key={key} style={{ fontStyle: 'italic' }}>
            {match[7]}
          </em>
        );
      } else if (match[8]) {
        const href = match[8];
        nodes.push(
          <a
            key={key}
            href={href}
            onClick={(e) => {
              e.preventDefault();
              openSafeExternalUrl(href);
            }}
            style={{
              color: 'var(--color-primary-light)',
              textDecoration: 'underline',
              textUnderlineOffset: '2px',
              cursor: 'pointer',
              wordBreak: 'break-all',
            }}
          >
            {href}
          </a>
        );
      }

      lastIdx = pattern.lastIndex;
    }

    if (lastIdx < text.length) {
      nodes.push(text.slice(lastIdx));
    }
    return nodes;
  };

  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <pre
          key={`code-${i}`}
          style={{
            margin: '6px 0',
            padding: '8px 10px',
            borderRadius: '6px',
            backgroundColor: 'var(--color-bg)',
            border: '1px solid var(--color-border-subtle)',
            overflowX: 'auto',
            fontSize: '11px',
            fontFamily: 'var(--font-mono)',
            color: 'var(--color-text)',
            lineHeight: 1.5,
          }}
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(
        <hr
          key={`hr-${i}`}
          style={{
            border: 'none',
            borderTop: '1px solid var(--color-border)',
            margin: '10px 0',
          }}
        />
      );
      i++;
      continue;
    }

    // Headings (# .. ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const fontSize = level === 1 ? '15px' : level === 2 ? '13.5px' : '12.5px';
      blocks.push(
        <div
          key={`h-${i}`}
          style={{
            fontSize,
            fontWeight: 700,
            color: 'var(--color-text)',
            marginTop: blocks.length > 0 ? '10px' : '2px',
            marginBottom: '4px',
            lineHeight: 1.35,
          }}
        >
          {renderInline(headingMatch[2], `h-${i}`)}
        </div>
      );
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          style={{
            margin: '6px 0',
            padding: '4px 10px',
            borderLeft: '3px solid var(--color-primary)',
            backgroundColor: 'var(--color-primary-muted)',
            borderRadius: '0 4px 4px 0',
            color: 'var(--color-text-secondary)',
          }}
        >
          {renderInline(quoteLines.join(' '), `bq-${i}`)}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul
          key={`ul-${i}`}
          style={{
            margin: '4px 0 6px',
            paddingLeft: '18px',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
          }}
        >
          {items.map((item, idx) => (
            <li key={idx} style={{ lineHeight: 1.55 }}>
              {renderInline(item, `ul-${i}-${idx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol
          key={`ol-${i}`}
          style={{
            margin: '4px 0 6px',
            paddingLeft: '18px',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
          }}
        >
          {items.map((item, idx) => (
            <li key={idx} style={{ lineHeight: 1.55 }}>
              {renderInline(item, `ol-${i}-${idx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph
    const paraLines: string[] = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4}\s+|[-*+]\s+|\d+\.\s+|```|>|-{3,}|\*{3,}|_{3,})/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push(
      <p key={`p-${i}`} style={{ margin: '4px 0', lineHeight: 1.6 }}>
        {renderInline(paraLines.join(' '), `p-${i}`)}
      </p>
    );
  }

  return <div style={{ fontSize: '12.5px', color: 'var(--color-text-secondary)' }}>{blocks}</div>;
};
