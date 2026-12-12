import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Agent } from './site/agent/Agent';
import { loadPortfolio, PortfolioContext } from './site/data/portfolio';
import type { Portfolio } from './site/data/types';
import { scrollToElement, startSmoothScroll } from './site/motion/motion';
import { HomePage } from './site/pages/Home';
import { AboutPage, HobbiesPage, NotFoundPage, SyncBotPage } from './site/pages/Pages';
import { CaseStudyPage, WorkPage } from './site/pages/Work';
import { stage } from './site/stage/director';
import { baseOf, currentTheme, ensureFonts, themeInfo, useTheme } from './site/theme';
import { AnimeScene } from './site/ui/AnimeScene';
import { Footer, Nav, PageTransition, ScrollTopButton, StageCanvas } from './site/ui/Layout';

/** "/#contact" and friends: scroll there once the page has rendered. */
function HashScroll() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) return;
    const timer = window.setTimeout(() => scrollToElement(hash), pathname === '/' ? 450 : 150);
    return () => window.clearTimeout(timer);
  }, [pathname, hash]);
  return null;
}

export function App() {
  const [data, setData] = useState<Portfolio | null>(null);
  const [failed, setFailed] = useState(false);
  const theme = useTheme();

  // The base look's particle style, with the skin's own palette over it.
  useEffect(() => {
    stage.setStyle(baseOf(theme));
    stage.setSkin(themeInfo(theme).particles ?? null);
  }, [theme]);

  useEffect(() => {
    // The saved look's fonts must be in before any text is split into lines.
    Promise.all([loadPortfolio(), ensureFonts(currentTheme())])
      .then(([value]) => setData(value))
      .catch((error) => {
        console.error(error);
        setFailed(true);
      });
    return startSmoothScroll();
  }, []);

  useEffect(() => {
    if (data) document.getElementById('boot')?.classList.add('is-gone');
  }, [data]);

  if (failed) {
    return (
      <div className="boot-fail">
        <p>The site couldn't load its content. Please refresh in a moment.</p>
      </div>
    );
  }
  if (!data) return null;

  return (
    <PortfolioContext.Provider value={data}>
      {/* The Anime look's landscape, under the particles. */}
      {theme === 'anime' && <AnimeScene />}
      <StageCanvas />
      <div className="grain" aria-hidden="true" />
      <Nav />
      <HashScroll />
      {/* A new look re-mounts the page, so every reveal plays again in that style. */}
      <Routes key={theme}>
        <Route path="/" element={<HomePage />} />
        <Route path="/work" element={<WorkPage />} />
        <Route path="/work/:slug" element={<CaseStudyPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/hobbies" element={<HobbiesPage />} />
        <Route path="/syncbot" element={<SyncBotPage />} />
        {/* Addresses from the previous site. */}
        <Route path="/works" element={<Navigate to="/work" replace />} />
        <Route path="/expertise" element={<Navigate to="/about" replace />} />
        <Route path="/art" element={<Navigate to="/hobbies#art" replace />} />
        <Route path="/gaming" element={<Navigate to="/hobbies#gaming" replace />} />
        <Route path="/403" element={<Navigate to="/" replace />} />
        <Route path="/500" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <FooterGate />
      <ScrollTopButton />
      <Agent />
      <PageTransition />
    </PortfolioContext.Provider>
  );
}

/** The chat page is all chat: no footer under it. */
function FooterGate() {
  const { pathname } = useLocation();
  return pathname === '/syncbot' ? null : <Footer />;
}
