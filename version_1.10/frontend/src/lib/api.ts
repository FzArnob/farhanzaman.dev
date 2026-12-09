/**
 * Development-only override, so a local XAMPP backend can be used without touching
 * portfolio.json. Production builds call the backend on the page's own origin (see
 * configureApi).
 */
const ENV_HOST = import.meta.env.DEV
  ? (import.meta.env.VITE_API_HOST as string | undefined)
  : undefined;

let apiHost = ENV_HOST ?? '';
let profileId = '';

/** Called once, as soon as portfolio.json is loaded and before anything is rendered. */
export function configureApi(site: { profileId: string; baseUrl: string }): void {
  profileId = site.profileId;
  if (!ENV_HOST) {
    // The backend ships in the same folder as the site, so it is called on the
    // page's own origin: www.fzarnob.com and fzarnob.com each talk to themselves.
    // A call across the two is cross-origin, and the host's bot check answers it
    // with a challenge page that has no CORS headers, so it would always fail.
    const sameOrigin = typeof window !== 'undefined' && /^https?:$/.test(window.location.protocol);
    apiHost = (sameOrigin ? window.location.origin : site.baseUrl.replace(/\/+$/, '')) + '/backend/api';
  }
}

export function getApiHost(): string {
  return apiHost;
}

export function getProfileId(): string {
  return profileId;
}

export interface DirectMessagePayload {
  name: string;
  email: string;
  subject: string;
  message: string;
}

/** Posts the contact form to the direct-message API. Rejects with the server's message on failure. */
export async function sendDirectMessage(payload: DirectMessagePayload): Promise<unknown> {
  const header = new Headers();
  header.append('Content-Type', 'application/x-www-form-urlencoded');

  const urlencoded = new URLSearchParams();
  urlencoded.append('profile_id', profileId);
  urlencoded.append('name', payload.name);
  urlencoded.append('email', payload.email);
  urlencoded.append('subject', payload.subject);
  urlencoded.append('message', payload.message);

  const response = await fetch(apiHost + '/send-direct-message.php', {
    method: 'POST',
    headers: header,
    body: urlencoded,
    redirect: 'follow',
  });

  const result = await response.json();
  if (!response.ok) {
    throw new Error(result?.message ?? 'Request failed');
  }
  return result;
}

export interface VisitorTags {
  page_tag: string;
  feature_tag: string;
  activity_tag: string;
  action_tag: string;
}

/** A random id kept in this browser, so one visitor counts once even without the cookie. */
export function visitorId(): string {
  try {
    let id = localStorage.getItem('visitor.id');
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem('visitor.id', id);
    }
    return id;
  } catch {
    return '';
  }
}

/** Posts one visitor action to the tracking API. */
export function postVisitorAction(tags: VisitorTags, keepalive = false): Promise<unknown> {
  const screen_resolution = window.screen.width + 'x' + window.screen.height;
  const color_depth = window.screen.colorDepth ? String(window.screen.colorDepth) : 'None';
  const timezone_offset = String(new Date().getTimezoneOffset());
  const language = navigator.language || 'None';

  const myHeaders = new Headers();
  myHeaders.append('Content-Type', 'application/json');

  const raw = JSON.stringify({
    profile_id: profileId,
    ...tags,
    referrer: document.referrer || 'direct',
    visitor_id: visitorId(),
    screen_resolution,
    color_depth,
    timezone_offset,
    language,
  });

  return fetch(apiHost + '/track-visitor.php', {
    method: 'POST',
    headers: myHeaders,
    body: raw,
    redirect: 'follow',
    keepalive,
  }).then((response) => {
    if (!response.ok) {
      throw new Error(`HTTP error! Status: ${response.status}`);
    }
    return response.json();
  });
}
