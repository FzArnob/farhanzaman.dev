import type { Profile } from '../types/profile';

/**
 * `{{base_url}}` and `{{domain}}` may be used anywhere in profile.json. They are
 * replaced with website_base_url / website_domain_name from the same file, so the
 * site's own address is written once and every link follows it.
 *
 * Kept free of browser APIs: the SyncBot worker imports it too.
 */
export function resolveSiteTokens(profile: Profile): Profile {
  const baseUrl = profile.info.website_base_url.replace(/\/+$/, '');
  const domain = profile.info.website_domain_name;

  const replace = (value: string) =>
    value
      .replace(/\{\{\s*base_url\s*\}\}/g, baseUrl)
      .replace(/\{\{\s*domain\s*\}\}/g, domain);

  const walk = (value: unknown): unknown => {
    if (typeof value === 'string') return replace(value);
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, walk(item)]));
    }
    return value;
  };

  return walk(profile) as Profile;
}
