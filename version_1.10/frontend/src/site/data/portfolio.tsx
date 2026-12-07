import { createContext, useContext } from 'react';
import { configureApi } from '../../lib/api';
import type { GamingData } from '../../types/gaming';
import type { Portfolio, Project } from './types';

export async function loadPortfolio(): Promise<Portfolio> {
  const response = await fetch('/data/portfolio.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Failed to load portfolio data (${response.status})`);
  const data = (await response.json()) as Portfolio;
  configureApi({ profileId: data.site.profile_id, baseUrl: data.site.base_url });
  return data;
}

export async function loadGamingVideos(): Promise<GamingData> {
  const response = await fetch('/data/gaming_videos.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Failed to load gaming data (${response.status})`);
  return response.json();
}

export const PortfolioContext = createContext<Portfolio | null>(null);

export function usePortfolio(): Portfolio {
  const data = useContext(PortfolioContext);
  if (!data) throw new Error('usePortfolio must be used inside <PortfolioContext.Provider>');
  return data;
}

/** Projects of a group, in their set order. */
export function projectsIn(data: Portfolio, group: Project['group']): Project[] {
  return data.projects
    .filter((project) => project.group === group)
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
}

export function featured(data: Portfolio): Project[] {
  return data.projects.filter((project) => project.featured).sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
}
