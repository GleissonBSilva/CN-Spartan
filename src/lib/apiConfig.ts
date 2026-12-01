// Centralized API configuration & robust URL resolution for Web and Native APK / TV Box
export const PROD_API_ORIGIN = 'https://cn-spartan.vercel.app';

export const OFFICIAL_APK_DOWNLOAD_URL =
  'https://github.com/GleissonBSilva/CN-Spartan/releases/latest/download/CineSpartan.apk';

export const PROD_API_ORIGINS: string[] = [PROD_API_ORIGIN];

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
  const primaryUrl = getApiUrl(endpoint);
  try {
    const res = await fetch(primaryUrl, init);
    if (!res.ok && !primaryUrl.startsWith('http')) {
      const fallbackRes = await fetch(`${PROD_API_ORIGIN}${primaryUrl}`, init).catch(() => null);
      if (fallbackRes && fallbackRes.ok) return fallbackRes;
    }
    return res;
  } catch (err) {
    if (!primaryUrl.startsWith('http')) {
      return await fetch(`${PROD_API_ORIGIN}${primaryUrl}`, init);
    }
    throw err;
  }
};
