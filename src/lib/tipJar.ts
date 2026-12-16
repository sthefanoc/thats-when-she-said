export const DEFAULT_KOFI_URL = 'https://ko-fi.com/sthefanoc';

export interface TipJarCopy {
  readonly badge: string;
  readonly heading: string;
  readonly description: string;
  readonly linkLabel: string;
  readonly footerPrefix: string;
  readonly footerLinkLabel: string;
}

export const TIP_JAR_COPY: TipJarCopy = Object.freeze({
  badge: 'Breakroom Coffee Fund · Voluntary Tip Jar',
  heading: 'Enjoying the daily memos?',
  description:
    'Voluntary support helps cover hosting and creator upkeep. Every daily puzzle, streak tracker, and archived memo stays 100% free.',
  linkLabel: 'Buy the developer a coffee on Ko-fi',
  footerPrefix: 'Enjoying the game?',
  footerLinkLabel: 'Buy me a coffee from the Dunder Mifflin break room.',
});

const ALLOWED_KOFI_HOSTS = new Set(['ko-fi.com', 'www.ko-fi.com']);

export function resolveKofiUrl(rawUrl?: string): string {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return DEFAULT_KOFI_URL;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return DEFAULT_KOFI_URL;
    }
    if (parsed.username || parsed.password || parsed.port) {
      return DEFAULT_KOFI_URL;
    }
    if (!ALLOWED_KOFI_HOSTS.has(parsed.hostname.toLowerCase())) {
      return DEFAULT_KOFI_URL;
    }

    const cleanPathname = parsed.pathname.replace(/\/+$/, '');
    if (!cleanPathname) {
      return DEFAULT_KOFI_URL;
    }

    const segments = cleanPathname.split('/').slice(1);
    if (
      segments.length === 0 ||
      segments.some((segment) => {
        const decoded = decodeURIComponent(segment);
        return decoded.length === 0 || /\s/.test(decoded);
      })
    ) {
      return DEFAULT_KOFI_URL;
    }

    parsed.pathname = cleanPathname;
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return DEFAULT_KOFI_URL;
  }
}

export const KOFI_URL: string = resolveKofiUrl(import.meta.env.VITE_KOFI_URL);
