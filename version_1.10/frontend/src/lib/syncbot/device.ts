/**
 * Who this visitor is, as far as a web page can tell without asking: two
 * SHA-256 hashes, sent once to SyncBot's Worker to get a visitor pass.
 *
 *  - machine: hardware traits only (screen, GPU, cores, memory, time zone),
 *    which read the same in every browser on one computer or phone, so a
 *    private window or a second browser is still the same machine;
 *  - device: those plus this browser's own traits (how it draws text and
 *    shapes, its fonts and languages), which tell apart two people on
 *    identical laptops.
 *
 * Nothing here is stored or sent anywhere else, and nothing personal is read.
 */

type Traits = Record<string, string | number | boolean | null>;

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function gpu(): { vendor: string; renderer: string } {
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl') ?? canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    if (!gl) return { vendor: '', renderer: '' };
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const vendor = String(gl.getParameter(info ? info.UNMASKED_VENDOR_WEBGL : gl.VENDOR) ?? '');
    const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { vendor, renderer };
  } catch {
    return { vendor: '', renderer: '' };
  }
}

/** How this browser rasterises text, an emoji and a curve: differs by engine, OS, fonts and GPU. */
function canvasPrint(): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 280;
    canvas.height = 60;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#f60';
    ctx.fillRect(100, 1, 62, 20);
    ctx.fillStyle = '#069';
    ctx.font = '15px "Times New Roman", serif';
    ctx.fillText('SyncBot, fz \u{1F916} 1.10 <canvas>', 4, 22);
    ctx.fillStyle = 'rgba(102, 204, 0, 0.7)';
    ctx.font = '18px Arial, sans-serif';
    ctx.fillText('Cwm fjord bank glyphs vext quiz', 6, 48);
    ctx.globalCompositeOperation = 'multiply';
    ctx.beginPath();
    ctx.arc(220, 30, 24, 0, Math.PI * 2);
    ctx.fillStyle = 'rgb(255, 0, 255)';
    ctx.fill();
    return canvas.toDataURL();
  } catch {
    return '';
  }
}

const FONTS = [
  'Arial Black', 'Bahnschrift', 'Calibri', 'Cambria', 'Candara', 'Comic Sans MS', 'Consolas', 'Constantia', 'Corbel',
  'Courier New', 'Franklin Gothic Medium', 'Futura', 'Garamond', 'Geneva', 'Georgia', 'Gill Sans', 'Helvetica Neue',
  'Impact', 'Lucida Console', 'Lucida Grande', 'Menlo', 'Monaco', 'Noto Sans', 'Optima', 'Palatino', 'Roboto',
  'Segoe UI', 'SF Pro Text', 'Tahoma', 'Trebuchet MS', 'Ubuntu', 'Verdana',
];

/** Which common fonts are installed, by whether text in them measures differently from the fallback. */
function fonts(): string {
  try {
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) return '';
    const sample = 'mmmmmmmmmmlli10OQ@#';
    const width = (font: string) => {
      ctx.font = `72px ${font}`;
      return ctx.measureText(sample).width;
    };
    const bases = ['monospace', 'serif', 'sans-serif'].map((base) => [base, width(base)] as const);
    return FONTS.filter((name) => bases.some(([base, w]) => width(`"${name}", ${base}`) !== w)).join(',');
  } catch {
    return '';
  }
}

/** "Win32", "Windows", "MacIntel", "macOS"… → one name per OS, as every browser would agree. */
function os(): string {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const text = `${nav.userAgentData?.platform ?? ''} ${nav.platform ?? ''} ${nav.userAgent}`;
  if (/android/i.test(text)) return 'android';
  if (/iphone|ipad|ipod/i.test(text)) return 'ios';
  if (/win/i.test(text)) return 'windows';
  if (/mac/i.test(text)) return 'mac';
  if (/cros/i.test(text)) return 'chromeos';
  if (/linux/i.test(text)) return 'linux';
  return 'other';
}

/*
 * Only what every browser on one machine reports alike. Memory is left out:
 * only Chromium browsers report it.
 */
function machineTraits(): Traits {
  const { vendor, renderer } = gpu();
  // Short side first: a phone turned sideways is the same phone.
  const size = (a: number, b: number) => `${Math.min(a, b)}x${Math.max(a, b)}`;
  return {
    screen: size(screen.width, screen.height),
    avail: size(screen.availWidth, screen.availHeight),
    depth: screen.colorDepth,
    cores: navigator.hardwareConcurrency ?? null,
    touch: navigator.maxTouchPoints ?? 0,
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? '',
    os: os(),
    gpuVendor: vendor,
    gpu: renderer,
  };
}

function browserTraits(): Traits {
  return {
    agent: navigator.userAgent,
    languages: (navigator.languages ?? [navigator.language]).join(','),
    canvas: canvasPrint(),
    fonts: fonts(),
    cookies: navigator.cookieEnabled,
    pdf: (navigator as Navigator & { pdfViewerEnabled?: boolean }).pdfViewerEnabled ?? null,
  };
}

let cached: Promise<{ device: string; machine: string }> | null = null;

/** The device and machine fingerprints, computed once per page load. */
export function fingerprints(): Promise<{ device: string; machine: string }> {
  cached ??= (async () => {
    const machine = machineTraits();
    const browser = browserTraits();
    return {
      machine: await sha256(JSON.stringify(machine)),
      device: await sha256(JSON.stringify({ ...machine, ...browser })),
    };
  })();
  return cached;
}
