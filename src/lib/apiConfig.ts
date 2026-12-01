// Centralized API configuration & robust multi-origin failover for Web and Native APK / TV Box
export const OFFICIAL_APK_DOWNLOAD_URL =
  'https://github.com/GleissonBSilva/CN-Spartan/releases/latest/download/CineSpartan.apk';

const ENV_API_ORIGIN =
  typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_API_ORIGIN
    ? String((import.meta as any).env.VITE_API_ORIGIN).replace(/\/+$/, '')
    : '';

export const PROD_API_ORIGINS: string[] = Array.from(
  new Set(
    [
      ENV_API_ORIGIN,
      'https://cn-spartan.pages.dev',
      'https://cn-spartan.vercel.app',
    ].filter(Boolean)
  )
);

export const PROD_API_ORIGIN = PROD_API_ORIGINS[0] || 'https://cn-spartan.pages.dev';

export const normalizeApkDownloadUrl = (url?: string | null): string => {
  if (!url || typeof url !== 'string') return OFFICIAL_APK_DOWNLOAD_URL;
  const trimmed = url.trim();
  if (
    !trimmed ||
    trimmed.includes('.vercel.app/cinespartan.apk') ||
    trimmed.includes('.vercel.app/CineSpartan') ||
    trimmed.includes('.vercel.app/downloads/') ||
    trimmed === '/cinespartan.apk' ||
    trimmed === '/downloads/CineSpartan.apk'
  ) {
    return OFFICIAL_APK_DOWNLOAD_URL;
  }
  return trimmed;
};

export const isNativePlatform = (): boolean => {
  if (typeof window === 'undefined') return false;
  return Boolean(
    (window as any)?.Capacitor?.isNativePlatform?.() === true ||
    (window as any)?.Capacitor?.getPlatform?.() === 'android' ||
    (window as any)?.Capacitor?.getPlatform?.() === 'ios' ||
    window.location.protocol === 'capacitor:' ||
    window.location.protocol === 'file:' ||
    (window.location.hostname === 'localhost' && !window.location.port)
  );
};

export const getApiUrl = (endpoint: string): string => {
  const clean = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  if (isNativePlatform()) {
    return `${PROD_API_ORIGIN}${clean}`;
  }
  return clean;
};

export const fetchApi = async (endpoint: string, init?: RequestInit): Promise<Response> => {
  const clean = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const candidates: string[] = isNativePlatform()
    ? PROD_API_ORIGINS.map((origin) => `${origin}${clean}`)
    : [clean, ...PROD_API_ORIGINS.map((origin) => `${origin}${clean}`)];

  let lastResponse: Response | null = null;
  let lastError: unknown = null;

  for (const url of candidates) {
    try {
      const res = await fetch(url, init);
      if (res.ok) return res;
      // 400/401/403/404/422 de regra de negócio não precisam tentar outro servidor, exceto 402/5xx/404 de rota ausente
      if (res.status !== 402 && res.status !== 404 && res.status < 500) {
        return res;
      }
      lastResponse = res;
    } catch (err) {
      lastError = err;
    }
  }

  if (lastResponse) return lastResponse;
  throw lastError || new Error(`Failed to fetch ${clean}`);
};
