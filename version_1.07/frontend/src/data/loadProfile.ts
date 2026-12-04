import { configureApi } from '../lib/api';
import type { GamingData } from '../types/gaming';
import type { Profile, ProfileData } from '../types/profile';
import { resolveSiteTokens } from './siteTokens';

/** Profile content, previously shipped as the profile_data.js global. */
export async function loadProfile(): Promise<Profile> {
  const response = await fetch('/data/profile.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Failed to load profile data (${response.status})`);
  const data: ProfileData = await response.json();

  const profile = resolveSiteTokens(data.profile);
  // The API host and profile id come from the same file, so there is one place to edit.
  configureApi(profile.info);
  return profile;
}

/** YouTube listing for the gaming page, previously the gaming_yt_data.js global. */
export async function loadGamingVideos(): Promise<GamingData> {
  const response = await fetch('/data/gaming_videos.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Failed to load gaming data (${response.status})`);
  return response.json();
}
