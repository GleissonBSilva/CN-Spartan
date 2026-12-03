/**
 * Gerenciador Leve de Foco do Player Web
 * - Não bloqueia requisições externas nem sobrescreve window.open (evitando erros 500 / anti-sandbox nos provedores).
 * - Quando há interação no container do player / <iframe> e a janela principal perde foco (blur) nos próximos 1500ms,
 *   executa window.focus() em 60ms, 180ms e 350ms para devolver o foco automaticamente à aba do Cine Spartan.
 */
let initialized = false;

export function initAntiAdShield() {
  if (typeof window === 'undefined' || typeof document === 'undefined' || initialized) return;
  initialized = true;

  try {
    let lastPlayerActivityTs = 0;

    const isInsidePlayerZone = (target: EventTarget | null): boolean => {
      if (!(target instanceof Element)) return false;
      // Ignora cliques explícitos em links externos legítimos fora do iframe (ex.: botão Nova Aba)
      if (target.closest('a[target="_blank"]')) return false;
      return Boolean(
        target.tagName === 'IFRAME' ||
          target.closest('.cinespartan-player-container') ||
          target.querySelector?.('iframe')
      );
    };

    const recordIfPlayerZone = (e: Event) => {
      if (isInsidePlayerZone(e.target)) {
        lastPlayerActivityTs = Date.now();
      }
    };

    document.addEventListener('pointerdown', recordIfPlayerZone, { capture: true, passive: true });
    document.addEventListener('touchstart', recordIfPlayerZone, { capture: true, passive: true });
    document.addEventListener('focusin', recordIfPlayerZone, { capture: true, passive: true });
    document.addEventListener(
      'pointerover',
      (e) => {
        if (e.target instanceof Element && e.target.tagName === 'IFRAME') {
          lastPlayerActivityTs = Date.now();
        }
      },
      { capture: true, passive: true }
    );

      window.addEventListener('blur', () => {
      const now = Date.now();
      const activeEl = document.activeElement;
      const focusedIframe = activeEl instanceof HTMLIFrameElement;

      if (focusedIframe) {
        // Não rouba o foco do próprio iframe enquanto o usuário resolve desafios legítimos
        // (ex.: Cloudflare Turnstile no SuperFlix); só recupera foco se uma aba externa abrir
        const src = (focusedIframe.getAttribute('src') || '').toLowerCase();
        if (src.includes('superflixapi')) {
          return;
        }
        lastPlayerActivityTs = now;
      }

      if (now - lastPlayerActivityTs <= 1500 && document.visibilityState === 'hidden') {
        for (const delay of [60, 180, 350]) {
          setTimeout(() => {
            try {
              window.focus();
            } catch {}
          }, delay);
        }
      }
    });
  } catch (err) {
    console.warn('[AntiAdShield]:', err);
  }
}
