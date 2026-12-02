import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { FaCheck } from 'react-icons/fa';

/**
 * Seletor discreto e opcional de Áudio e Legendas (estilo Netflix / Prime Video).
 * - Botão único compacto na barra inferior do HUD (oculta junto com os controles).
 * - Menu Popover em 2 colunas (Áudio | Legendas) com suporte a mouse, toque e D-Pad (TV Box).
 * - Fallback limpo: nunca exibe faixas fictícias; quando há só 1 áudio e 0 legendas,
 *   mostra "Padrão" e "Desativada".
 */
function AudioSubtitleSelector({
  audioOptions = [],
  activeAudioId = 'default',
  onSelectAudio,
  subtitleOptions = [],
  activeSubtitleId = -1,
  onSelectSubtitle,
  onOpenChange,
  compact = false,
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);

  const toggleOpen = (e) => {
    if (e) e.stopPropagation();
    setOpen((prev) => {
      const next = !prev;
      onOpenChange?.(next);
      return next;
    });
  };

  const closeMenu = () => {
    setOpen(false);
    onOpenChange?.(false);
  };

  // Fecha ao clicar fora ou pressionar Escape / Voltar no controle da TV Box
  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        closeMenu();
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'GoBack') {
        e.stopPropagation();
        closeMenu();
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  // Navegação D-Pad (setas) entre os itens do menu quando aberto
  const handlePanelKeyDown = (e) => {
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const panel = rootRef.current;
    if (!panel) return;
    const items = Array.from(panel.querySelectorAll('[data-menu-item="true"]'));
    if (items.length === 0) return;

    const currentIdx = items.indexOf(document.activeElement);
    e.preventDefault();
    e.stopPropagation();

    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      const nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length;
      items[nextIdx]?.focus();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      const prevIdx = currentIdx <= 0 ? items.length - 1 : currentIdx - 1;
      items[prevIdx]?.focus();
    }
  };

  // Fallback limpo: se não houver faixas múltiplas, exibe apenas "Padrão"
  const effectiveAudioOptions =
    Array.isArray(audioOptions) && audioOptions.length > 0
      ? audioOptions
      : [{ id: 'default', label: 'Padrão' }];

  const resolvedActiveAudioId = effectiveAudioOptions.some((o) => o.id === activeAudioId)
    ? activeAudioId
    : effectiveAudioOptions[0].id;

  const isSubOff = activeSubtitleId === -1 || activeSubtitleId === null || activeSubtitleId === undefined;

  return (
    <div
      ref={rootRef}
      className="relative inline-flex items-center"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Botão Único Discreto (Estilo Netflix / Prime Video) */}
      <button
        ref={triggerRef}
        type="button"
        onClick={toggleOpen}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Áudio e Legendas"
        className={`group flex items-center gap-1.5 rounded-xl font-semibold transition-all cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 ${
          compact ? 'px-2.5 py-2 text-xs' : 'px-3 py-2 text-xs'
        } ${
          open
            ? 'bg-white/20 text-white border border-white/30 shadow-lg'
            : 'bg-black/65 hover:bg-white/15 text-gray-200 hover:text-white border border-white/10 backdrop-blur-md'
        }`}
      >
        {/* Ícone Netflix Speech-Bubble / Legendas */}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-4 h-4 shrink-0 text-gray-200 group-hover:text-white"
          aria-hidden="true"
        >
          <path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          <line x1="7" y1="9" x2="17" y2="9" />
          <line x1="7" y1="13" x2="13" y2="13" />
        </svg>
        <span className="hidden xs:inline sm:inline whitespace-nowrap">Áudio e Legendas</span>
      </button>

      {/* Popover Translúcido em 2 Colunas (Aberto Apenas Sob Demanda) */}
      {open && (
        <div
          role="dialog"
          aria-label="Opções de Áudio e Legendas"
          onKeyDown={handlePanelKeyDown}
          className="absolute bottom-full right-0 mb-2.5 z-50 w-[290px] sm:w-[360px] max-w-[92vw] rounded-2xl bg-[#0b0e16]/95 backdrop-blur-md border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.9)] p-3.5 sm:p-4 text-white animate-fadeIn"
        >
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            {/* Coluna 1: Áudio */}
            <div className="flex flex-col min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400 border-b border-white/10 pb-1.5 mb-1.5">
                Áudio
              </span>
              <div className="flex flex-col gap-0.5 max-h-48 overflow-y-auto pr-0.5">
                {effectiveAudioOptions.map((opt) => {
                  const isActive = opt.id === resolvedActiveAudioId;
                  const canSwitch = effectiveAudioOptions.length > 1 && typeof onSelectAudio === 'function';
                  return (
                    <button
                      key={String(opt.id)}
                      type="button"
                      data-menu-item="true"
                      onClick={() => {
                        if (canSwitch) {
                          onSelectAudio(opt);
                        }
                        closeMenu();
                      }}
                      className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 ${
                        isActive
                          ? 'bg-white/10 text-white font-bold'
                          : canSwitch
                            ? 'text-gray-300 hover:bg-white/5 hover:text-white cursor-pointer'
                            : 'text-gray-300 cursor-default'
                      }`}
                    >
                      <span className="w-3.5 shrink-0 flex items-center justify-center text-red-500">
                        {isActive && <FaCheck className="text-[10px]" />}
                      </span>
                      <span className="truncate">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Coluna 2: Legendas */}
            <div className="flex flex-col min-w-0 border-l border-white/10 pl-3 sm:pl-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400 border-b border-white/10 pb-1.5 mb-1.5">
                Legendas
              </span>
              <div className="flex flex-col gap-0.5 max-h-48 overflow-y-auto pr-0.5">
                <button
                  type="button"
                  data-menu-item="true"
                  onClick={() => {
                    onSelectSubtitle?.({ id: -1, label: 'Desativada', lang: '' });
                    closeMenu();
                  }}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 ${
                    isSubOff
                      ? 'bg-white/10 text-white font-bold'
                      : 'text-gray-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span className="w-3.5 shrink-0 flex items-center justify-center text-red-500">
                    {isSubOff && <FaCheck className="text-[10px]" />}
                  </span>
                  <span className="truncate">Desativada</span>
                </button>

                {Array.isArray(subtitleOptions) &&
                  subtitleOptions.map((sub) => {
                    const isActive = !isSubOff && sub.id === activeSubtitleId;
                    return (
                      <button
                        key={String(sub.id)}
                        type="button"
                        data-menu-item="true"
                        onClick={() => {
                          onSelectSubtitle?.(sub);
                          closeMenu();
                        }}
                        className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 ${
                          isActive
                            ? 'bg-white/10 text-white font-bold'
                            : 'text-gray-300 hover:bg-white/5 hover:text-white'
                        }`}
                      >
                        <span className="w-3.5 shrink-0 flex items-center justify-center text-red-500">
                          {isActive && <FaCheck className="text-[10px]" />}
                        </span>
                        <span className="truncate">{sub.label}</span>
                      </button>
                    );
                  })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

AudioSubtitleSelector.propTypes = {
  audioOptions: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
      label: PropTypes.string.isRequired,
      lang: PropTypes.string,
    })
  ),
  activeAudioId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onSelectAudio: PropTypes.func,
  subtitleOptions: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
      label: PropTypes.string.isRequired,
      lang: PropTypes.string,
    })
  ),
  activeSubtitleId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onSelectSubtitle: PropTypes.func,
  onOpenChange: PropTypes.func,
  compact: PropTypes.bool,
};

export default AudioSubtitleSelector;
