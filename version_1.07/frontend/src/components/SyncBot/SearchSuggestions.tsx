import { useEffect, useRef } from 'react';

/**
 * Google's "Search Suggestions" chip row, which its terms require alongside any
 * answer grounded with Google Search — shown as Google renders it, unmodified.
 *
 * It arrives as an HTML fragment with its own <style>, so it lives in a shadow
 * root: its CSS cannot leak into the page and the page's cannot restyle it.
 * Its links open in a new tab so the conversation is not lost.
 */
export function SearchSuggestions({ html }: { html: string }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    root.innerHTML = html;

    const open = (event: Event) => {
      const anchor = event
        .composedPath()
        .find((node): node is HTMLAnchorElement => node instanceof HTMLAnchorElement);
      if (!anchor?.href) return;
      event.preventDefault();
      window.open(anchor.href, '_blank', 'noopener,noreferrer');
    };
    root.addEventListener('click', open);
    return () => root.removeEventListener('click', open);
  }, [html]);

  return <div className="syncbot-gsearch" ref={hostRef} />;
}
