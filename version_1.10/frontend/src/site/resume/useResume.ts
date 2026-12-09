import type { MouseEvent } from 'react';
import { usePortfolio } from '../data/portfolio';
import { useTheme } from '../theme';
import { track } from '../track';

/**
 * For every Resume link: a click makes the PDF from the live data in the
 * look the visitor has on, and saves it. The link keeps the static PDF as
 * its href, so a modified click (new tab) or a failure still gets a resume.
 */
export function useResumeDownload(where: string) {
  const data = usePortfolio();
  const theme = useTheme();
  return (event: MouseEvent<HTMLAnchorElement>) => {
    track('RESUME', 'CLICK', where);
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const link = event.currentTarget;
    if (link.classList.contains('is-making')) return;
    link.classList.add('is-making');
    link.setAttribute('aria-busy', 'true');
    void import('./resume')
      .then(({ downloadResume }) => downloadResume(data, theme))
      .catch(() => {
        window.location.href = link.href;
      })
      .finally(() => {
        link.classList.remove('is-making');
        link.removeAttribute('aria-busy');
      });
  };
}
