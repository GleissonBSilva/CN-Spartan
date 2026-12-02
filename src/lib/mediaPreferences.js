// Preferências opcionais e persistentes de Áudio e Legendas do usuário
const AUDIO_LANG_KEY = 'preferredAudioLang';
const SUBTITLES_ENABLED_KEY = 'subtitlesEnabled';
const SUBTITLE_LANG_KEY = 'preferredSubtitleLang';

const LANG_LABELS = {
  pt: 'Português',
  'pt-br': 'Português (Brasil)',
  por: 'Português',
  'pt-pt': 'Português (Portugal)',
  en: 'Inglês (Original)',
  'en-us': 'Inglês (Original)',
  'en-gb': 'Inglês',
  eng: 'Inglês (Original)',
  es: 'Espanhol',
  'es-419': 'Espanhol (Latino)',
  spa: 'Espanhol',
  fr: 'Francês',
  fra: 'Francês',
  fre: 'Francês',
  de: 'Alemão',
  deu: 'Alemão',
  ger: 'Alemão',
  it: 'Italiano',
  ita: 'Italiano',
  ja: 'Japonês',
  jpn: 'Japonês',
  ko: 'Coreano',
  kor: 'Coreano',
  zh: 'Chinês',
  zho: 'Chinês',
  chi: 'Chinês',
  und: 'Padrão',
};

export function getPreferredAudioLang(defaultLang = 'pt-BR') {
  try {
    return localStorage.getItem(AUDIO_LANG_KEY) || defaultLang;
  } catch {
    return defaultLang;
  }
}

export function setPreferredAudioLang(lang) {
  try {
    if (lang) {
      localStorage.setItem(AUDIO_LANG_KEY, String(lang));
    }
  } catch {}
}

export function getSubtitlesEnabled() {
  try {
    return localStorage.getItem(SUBTITLES_ENABLED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setSubtitlesEnabled(enabled, lang = '') {
  try {
    localStorage.setItem(SUBTITLES_ENABLED_KEY, enabled ? 'true' : 'false');
    if (enabled && lang) {
      localStorage.setItem(SUBTITLE_LANG_KEY, String(lang));
    }
  } catch {}
}

export function getPreferredSubtitleLang(defaultLang = 'pt-BR') {
  try {
    return localStorage.getItem(SUBTITLE_LANG_KEY) || defaultLang;
  } catch {
    return defaultLang;
  }
}

export function normalizeLangBase(code) {
  if (!code) return '';
  const c = String(code).trim().toLowerCase();
  if (c === 'por' || c.startsWith('pt') || c.includes('dub')) return 'pt';
  if (c === 'eng' || c.startsWith('en') || c === 'original') return 'en';
  if (c === 'spa' || c.startsWith('es')) return 'es';
  if (c === 'jpn' || c.startsWith('ja')) return 'ja';
  if (c === 'kor' || c.startsWith('ko')) return 'ko';
  if (c === 'fra' || c === 'fre' || c.startsWith('fr')) return 'fr';
  return c.split('-')[0];
}

export function langMatchesPreference(trackLangOrName, preferred) {
  if (!trackLangOrName || !preferred) return false;
  const a = String(trackLangOrName).trim().toLowerCase();
  const b = String(preferred).trim().toLowerCase();
  if (a === b) return true;
  const baseA = normalizeLangBase(a);
  const baseB = normalizeLangBase(b);
  return Boolean(baseA && baseB && baseA === baseB);
}

export function formatTrackLabel(track, idx = 0, total = 1) {
  if (!track) return total <= 1 ? 'Padrão' : `Faixa ${idx + 1}`;

  const rawName = String(track.name || track.label || '').replace(/_/g, ' ').trim();
  const rawLang = String(track.lang || track.language || '').trim().toLowerCase();

  // Se houver apenas 1 faixa sem metadado descritivo real, exibe "Padrão"
  if (
    total <= 1 &&
    (!rawName || /^track\s*\d*$|^audio\s*\d*$|^default$|^und$/i.test(rawName)) &&
    (!rawLang || rawLang === 'und')
  ) {
    return 'Padrão';
  }

  if (rawName && !/^track\s*\d*$|^audio\s*\d*$|^und$/i.test(rawName)) {
    // Se o nome for só um código ISO (ex.: "pt-BR" ou "eng"), traduz para rótulo amigável
    const mappedFromName = LANG_LABELS[rawName.toLowerCase()];
    if (mappedFromName) return mappedFromName;
    return rawName;
  }

  if (rawLang && LANG_LABELS[rawLang]) {
    return LANG_LABELS[rawLang];
  }

  const base = normalizeLangBase(rawLang);
  if (base && LANG_LABELS[base]) {
    return LANG_LABELS[base];
  }

  return total <= 1 ? 'Padrão' : `Faixa ${idx + 1}`;
}
