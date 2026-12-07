import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { katexNow, loadKatex, renderTex } from '../../lib/syncbot/math';
import { parseBlocks, type Block, type EntitySpan, type Span } from '../../lib/syncbot/richText';
import { Icon, type IconName } from '../Icon/Icon';

const ENTITY_ICON: Record<EntitySpan['type'], IconName> = {
  url: 'link',
  email: 'mail',
  phone: 'call',
};

/**
 * Contact details and links render as tappable chips rather than inline text:
 * on a phone `tel:` and `mailto:` are the whole point, and a chip gives the
 * target a hit area instead of a five-word underline mid-sentence.
 */
function Entity({ span }: { span: EntitySpan }) {
  const external = span.type === 'url';
  return (
    <a
      className={`syncbot-ent syncbot-ent-${span.type}`}
      href={span.href}
      title={span.href}
      target={external ? '_blank' : undefined}
      rel={external ? 'noreferrer' : undefined}
    >
      {span.glyph ? (
        // Material Symbols has no brand marks; icons-font carries the site's own.
        <span className="ico-gen syncbot-ent-brand" aria-hidden="true">
          {span.glyph}
        </span>
      ) : (
        <Icon name={ENTITY_ICON[span.type]} size={14} />
      )}
      <span className="syncbot-ent-label">{span.label}</span>
      {external && <Icon name="open_in_new" size={12} className="syncbot-ent-out" />}
    </a>
  );
}

/** Re-renders its subtree once KaTeX has arrived. */
function useKatex(needed: boolean): boolean {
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
  if (html === null) {
    // Still loading: the source is readable on its own.
    return display ? (
      <pre className="syncbot-tex-src">
        <code>{tex}</code>
      </pre>
    ) : (
      <code>{tex}</code>
    );
  }
  return display ? (
    <div className="syncbot-math" dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <span className="syncbot-math-inline" dangerouslySetInnerHTML={{ __html: html }} />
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

/** Code with its language and a copy button; "output" blocks are code-execution results. */
function CodeBlock({ text, lang, open }: { text: string; lang: string; open: boolean }) {
  const [copied, setCopied] = useState(false);
  const label = lang === 'output' ? 'output' : lang || 'code';
  return (
    <div className={`syncbot-code ${lang === 'output' ? 'syncbot-code-output' : ''}`}>
      <div className="syncbot-code-bar">
        <span>{lang === 'output' ? 'ran · output' : label}</span>
        {!open && (
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(text).then(() => {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1400);
              });
            }}
            aria-label="Copy code"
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

function hasMath(blocks: Block[]): boolean {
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

interface RichTextProps {
  content: string;
  /** Streaming caret, tucked onto the end of the last block so it reads inline. */
  trailing?: ReactNode;
}

export function RichText({ content, trailing }: RichTextProps) {
  const blocks = useMemo(() => parseBlocks(content), [content]);
  // Subscribing is enough: when KaTeX lands this re-renders and Tex finds it.
  useKatex(useMemo(() => hasMath(blocks), [blocks]));

  return (
    <div className="syncbot-md">
      {blocks.map((block, index) => {
        const last = index === blocks.length - 1;
        const tail = last ? trailing : null;

        switch (block.kind) {
          case 'heading':
            return (
              <h3 key={index}>
                <Spans spans={block.spans} />
                {tail}
              </h3>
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
                <div className="syncbot-table">
                  <table>
                    <thead>
                      <tr>
                        {block.head.map((cell, column) => (
                          <th key={column}>
                            <Spans spans={cell} />
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {block.rows.map((row, rowIndex) => (
                        <tr key={rowIndex}>
                          {row.map((cell, column) => (
                            <td key={column}>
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
            const items = block.items.map((spans, item) => (
              <li key={item}>
                {/* The marker is a flex item; the body must stay one inline run,
                    or every span and chip becomes its own un-wrapping column. */}
                <span className="syncbot-li-body">
                  <Spans spans={spans} />
                  {last && item === block.items.length - 1 ? tail : null}
                </span>
              </li>
            ));
            return block.ordered ? (
              <ol key={index}>{items}</ol>
            ) : (
              <ul key={index}>{items}</ul>
            );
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
      {/* An empty message still has to hold the caret. */}
      {blocks.length === 0 && trailing}
    </div>
  );
}
