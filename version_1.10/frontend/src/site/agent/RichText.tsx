import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { katexNow, loadKatex, renderTex } from '../../lib/syncbot/math';
import { parseBlocks, type Block, type EntitySpan, type Span } from '../../lib/syncbot/richText';
import { Icon, type IconName } from '../ui/Icons';

const ENTITY_ICON: Record<EntitySpan['type'], IconName> = { url: 'external', email: 'mail', phone: 'phone' };

/** Links, emails and phone numbers as chips: on a phone, tapping them is the point. */
function Entity({ span }: { span: EntitySpan }) {
  const external = span.type === 'url';
  return (
    <a
      className="md-chip"
      href={span.href}
      title={span.href}
      target={external ? '_blank' : undefined}
      rel={external ? 'noreferrer' : undefined}
    >
      <Icon name={ENTITY_ICON[span.type]} size={13} />
      <span>{span.label}</span>
    </a>
  );
}

function useKatex(needed: boolean) {
  const [ready, setReady] = useState(() => katexNow() !== null);
  useEffect(() => {
    if (!needed || ready) return;
    let alive = true;
    loadKatex(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, [needed, ready]);
  return ready;
}

function Tex({ tex, display }: { tex: string; display: boolean }) {
  const html = renderTex(tex, display);
  if (html === null) return display ? <pre className="md-tex-src"><code>{tex}</code></pre> : <code>{tex}</code>;
  return display ? (
    <div className="md-math" dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <span className="md-math-inline" dangerouslySetInnerHTML={{ __html: html }} />
  );
}

function Spans({ spans }: { spans: Span[] }) {
  return (
    <>
      {spans.map((span, index) => {
        switch (span.kind) {
          case 'strong':
            return <strong key={index}>{span.text}</strong>;
          case 'em':
            return <em key={index}>{span.text}</em>;
          case 'code':
            return <code key={index}>{span.text}</code>;
          case 'math':
            return <Tex key={index} tex={span.tex} display={false} />;
          case 'entity':
            return <Entity key={index} span={span} />;
          default:
            return <Fragment key={index}>{span.text}</Fragment>;
        }
      })}
    </>
  );
}

function CodeBlock({ text, lang, open }: { text: string; lang: string; open: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="md-code">
      <div className="md-code-bar">
        <span>{lang === 'output' ? 'output' : lang || 'code'}</span>
        {!open && (
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(text).then(() => {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1400);
              });
            }}
          >
            <Icon name={copied ? 'check' : 'copy'} size={13} />
            {copied ? 'Copied' : 'Copy'}
          </button>
        )}
      </div>
      <pre>
        <code>{text}</code>
      </pre>
    </div>
  );
}

function hasMath(blocks: Block[]) {
  const inSpans = (spans: Span[]) => spans.some((span) => span.kind === 'math');
  return blocks.some((block) => {
    switch (block.kind) {
      case 'math':
        return true;
      case 'paragraph':
      case 'heading':
      case 'quote':
        return inSpans(block.spans);
      case 'list':
        return block.items.some(inSpans);
      case 'table':
        return block.head.some(inSpans) || block.rows.some((row) => row.some(inSpans));
      default:
        return false;
    }
  });
}

export function RichText({ content, trailing }: { content: string; trailing?: ReactNode }) {
  const blocks = useMemo(() => parseBlocks(content), [content]);
  useKatex(useMemo(() => hasMath(blocks), [blocks]));

  return (
    <div className="md">
      {blocks.map((block, index) => {
        const tail = index === blocks.length - 1 ? trailing : null;
        switch (block.kind) {
          case 'heading':
            return (
              <h4 key={index}>
                <Spans spans={block.spans} />
                {tail}
              </h4>
            );
          case 'pre':
            return (
              <Fragment key={index}>
                <CodeBlock text={block.text} lang={block.lang} open={block.open} />
                {tail}
              </Fragment>
            );
          case 'math':
            return (
              <Fragment key={index}>
                <Tex tex={block.tex} display />
                {tail}
              </Fragment>
            );
          case 'table':
            return (
              <Fragment key={index}>
                <div className="md-table">
                  <table>
                    <thead>
                      <tr>
                        {block.head.map((cell, c) => (
                          <th key={c}>
                            <Spans spans={cell} />
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {block.rows.map((row, r) => (
                        <tr key={r}>
                          {row.map((cell, c) => (
                            <td key={c}>
                              <Spans spans={cell} />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {tail}
              </Fragment>
            );
          case 'quote':
            return (
              <blockquote key={index}>
                <Spans spans={block.spans} />
                {tail}
              </blockquote>
            );
          case 'rule':
            return <hr key={index} />;
          case 'list': {
            const items = block.items.map((spans, i) => (
              <li key={i}>
                <Spans spans={spans} />
                {tail && i === block.items.length - 1 ? tail : null}
              </li>
            ));
            return block.ordered ? <ol key={index}>{items}</ol> : <ul key={index}>{items}</ul>;
          }
          default:
            return (
              <p key={index}>
                <Spans spans={block.spans} />
                {tail}
              </p>
            );
        }
      })}
      {blocks.length === 0 && trailing}
    </div>
  );
}
