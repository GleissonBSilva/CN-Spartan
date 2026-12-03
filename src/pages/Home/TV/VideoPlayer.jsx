import { memo, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import {
  FaPlay,
  FaExpand,
  FaCompress,
  FaVolumeUp,
  FaSyncAlt,
  FaQuestionCircle,
  FaTimes,
  FaStepForward,
} from 'react-icons/fa';
import { useAuthProfile } from '../../../hooks/useAuthProfile';
import SubscriptionLockGate from '../../../components/SubscriptionLockGate';
import { useScreenLimiter } from '../../../hooks/useScreenLimiter';
import AudioSubtitleSelector from '../../../components/AudioSubtitleSelector';
import { fetchApi } from '../../../lib/apiConfig';
import {
  getPreferredAudioLang,
  setPreferredAudioLang,
  setSubtitlesEnabled,
  normalizeLangBase,
} from '../../../lib/mediaPreferences';

// Servidores Spartan verificados e limpos
const serverShortLabel = (srv) => {
  const m = /^SuperFlix.*BR (\d)/.exec(srv.name);
  return m ? `SuperFlix ${m[1]}` : srv.name.replace(/\s*\(.*\)/, '').trim();
};

const SERVERS = [
  {
    id: 'superflix',
    isDubbed: true,
    name: 'SuperFlix (Dublado BR 1)',
    url: (id, s, e) => `https://superflixapi.lat/serie/${id}/${s}/${e}`,
  },
  {
    id: 'superflix_lat',
    isDubbed: true,
    name: 'SuperFlix (Dublado BR 2)',
    url: (id, s, e) => `https://superflixapi.boats/serie/${id}/${s}/${e}`,
  },
  {
    id: 'warezcdn',
    isDubbed: true,
    name: 'WarezCDN Séries (Dublado / Legendado)',
    url: (id, s, e) => `https://embed.warezcdn.net/serie/${id}/${s}/${e}`,
  },
  {
    id: 'vidlink',
    isDubbed: false,
    name: 'VidLink Séries (Original / Multi-Legendas)',
    url: (id, s, e) =>
      `https://vidlink.pro/tv/${id}/${s}/${e}?autoplay=true&primaryColor=ef4444&secondaryColor=1f2937&icons=vid`,
  },
  {
    id: 'vidsrc_sh',
    isDubbed: false,
    name: 'VidSrc SH Séries (HD / Legendado)',
    url: (id, s, e) => `https://vidsrc.sh/embed/tv?tmdb=${id}&season=${s}&episode=${e}`,
  },
  {
    id: 'multiembed',
    isDubbed: false,
    name: 'MultiEmbed Séries (HD / Legendado)',
    url: (id, s, e) => `https://multiembed.mov/?video_id=${id}&tmdb=1&s=${s}&e=${e}`,
  },
  {
    id: 'twoembed',
    isDubbed: false,
    name: '2Embed Séries (HD / Legendado)',
    url: (id, s, e) => `https://www.2embed.cc/embedtv/${id}&s=${s}&e=${e}`,
  },
];

const VideoPlayer = ({
  tvId,
  season = 1,
  episode = 1,
  title,
  backdrop,
  poster,
  hasNextEpisode = false,
  nextEpisodeTitle = '',
  onNextEpisode,
}) => {
  const { isActive, isAdmin, isSuspended, isExpired, refreshProfile } = useAuthProfile();
  const [hasStarted, setHasStarted] = useState(false);
  const [showAudioHelp, setShowAudioHelp] = useState(false);
  const [isTrackMenuOpen, setIsTrackMenuOpen] = useState(false);

  const resolvePreferredServerIdx = useCallback((healthMap = {}) => {
    const prefBase = normalizeLangBase(getPreferredAudioLang('pt-BR'));
    if (prefBase === 'en') {
      const origIdx = SERVERS.findIndex((s) => !s.isDubbed && healthMap[s.id] !== false);
      if (origIdx >= 0) return origIdx;
    } else {
      const dubIdx = SERVERS.findIndex((s) => s.isDubbed && healthMap[s.id] !== false);
      if (dubIdx >= 0) return dubIdx;
    }
    const anyOnlineIdx = SERVERS.findIndex((s) => healthMap[s.id] !== false);
    return anyOnlineIdx >= 0 ? anyOnlineIdx : 0;
  }, []);

  const [sourceIdx, setSourceIdx] = useState(() => resolvePreferredServerIdx());
  const [serverHealthMap, setServerHealthMap] = useState({});
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isCssFullscreen, setIsCssFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [toastMessage, setToastMessage] = useState('');
  const [nextCountdown, setNextCountdown] = useState(null);

  const playerContainerRef = useRef(null);
  const hideControlsTimerRef = useRef(null);
  const toastTimerRef = useRef(null);
  const countdownTimerRef = useRef(null);

  const activeServer = SERVERS[sourceIdx] || SERVERS[0];

  const showToast = useCallback((msg) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage('');
    }, 3500);
  }, []);

  // Suporte direto a controle remoto de TV Box (Enter, OK, D-Pad Center)
  useEffect(() => {
    const handleRemoteKeyDown = (e) => {
      const code = e.keyCode || e.which;
      if (code === 13 || code === 23 || code === 66 || code === 85 || code === 126) {
        if (!hasStarted) {
          e.preventDefault();
          setHasStarted(true);
        }
      }
    };
    window.addEventListener('keydown', handleRemoteKeyDown);
    return () => window.removeEventListener('keydown', handleRemoteKeyDown);
  }, [hasStarted]);

  useEffect(() => {
    setSourceIdx(resolvePreferredServerIdx(serverHealthMap));
    setHasStarted(false);
    refreshProfile?.();

    let cancelled = false;
    const controller = new AbortController();
    fetchApi(
      `/api/check-servers?type=tv&id=${encodeURIComponent(String(tvId))}&s=${encodeURIComponent(String(season))}&e=${encodeURIComponent(String(episode))}`,
      { signal: controller.signal }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.statusMap) return;
        setServerHealthMap(data.statusMap);
        setSourceIdx((currentIdx) => {
          const currentSrv = SERVERS[currentIdx];
          if (currentSrv && data.statusMap[currentSrv.id] === false) {
            return resolvePreferredServerIdx(data.statusMap);
          }
          return currentIdx;
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [tvId, season, episode, resolvePreferredServerIdx]);

  const canPlay = !isSuspended && !isExpired && (isAdmin || isActive);
  const { isScreenBlocked, activeDevices, maxScreens, disconnectOtherDevices } = useScreenLimiter(
    canPlay && hasStarted
  );

  const triggerNextEpisodeCountdown = useCallback(() => {
    if (!hasNextEpisode || typeof onNextEpisode !== 'function') return;
    setNextCountdown(5);
  }, [hasNextEpisode, onNextEpisode]);

  useEffect(() => {
    if (nextCountdown === null) return undefined;
    if (nextCountdown <= 0) {
      setNextCountdown(null);
      onNextEpisode?.();
      return undefined;
    }
    countdownTimerRef.current = setTimeout(() => {
      setNextCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);

    return () => {
      if (countdownTimerRef.current) clearTimeout(countdownTimerRef.current);
    };
  }, [nextCountdown, onNextEpisode]);

  useEffect(() => {
    if (!hasStarted) return undefined;
    const handlePlayerMessage = (e) => {
      try {
        let data = e.data;
        if (typeof data === 'string') {
          try {
            data = JSON.parse(data);
          } catch {}
        }
        if (!data) return;
        const isEnded =
          data.event === 'ended' ||
          data.type === 'ended' ||
          data === 'ended' ||
          data.status === 'ended' ||
          data.action === 'ended';
        if (isEnded) {
          triggerNextEpisodeCountdown();
        }
      } catch {}
    };

    window.addEventListener('message', handlePlayerMessage);
    return () => window.removeEventListener('message', handlePlayerMessage);
  }, [hasStarted, triggerNextEpisodeCountdown]);

  const resetControlsTimer = useCallback(() => {
    setShowControls(true);
    if (hideControlsTimerRef.current) {
      clearTimeout(hideControlsTimerRef.current);
    }
    if (hasStarted && !isTrackMenuOpen) {
      hideControlsTimerRef.current = setTimeout(() => {
        setShowControls(false);
      }, 3000);
    }
  }, [hasStarted, isTrackMenuOpen]);

  useEffect(() => {
    resetControlsTimer();
    return () => {
      if (hideControlsTimerRef.current) {
        clearTimeout(hideControlsTimerRef.current);
      }
    };
  }, [resetControlsTimer]);

  const audioOptions = useMemo(
    () => [
      { id: 'pt-BR-1', label: 'Português (Dublado 1)', lang: 'pt-BR' },
      { id: 'pt-BR-2', label: 'Português (Dublado 2)', lang: 'pt-BR' },
      { id: 'pt-BR-3', label: 'Português (WarezCDN)', lang: 'pt-BR' },
      { id: 'original', label: 'Original / Legendado', lang: 'en' },
    ],
    []
  );

  const handleSelectAudio = (opt) => {
    if (opt.id === 'pt-BR-1' || opt.id === 'pt-BR-2' || opt.id === 'pt-BR-3') {
      setPreferredAudioLang('pt-BR');
      const targetServerId =
        opt.id === 'pt-BR-3'
          ? 'warezcdn'
          : opt.id === 'pt-BR-2'
            ? 'superflix_lat'
            : 'superflix';
      const dubIdx = SERVERS.findIndex((s) => s.id === targetServerId);
      const fallbackDubIdx = SERVERS.findIndex(
        (s) => s.isDubbed && serverHealthMap[s.id] !== false
      );
      const next =
        dubIdx >= 0 && serverHealthMap[targetServerId] !== false
          ? dubIdx
          : fallbackDubIdx >= 0
            ? fallbackDubIdx
            : Math.max(0, dubIdx);
      setSourceIdx(next);
      setHasStarted(true);
      showToast(`Áudio: ${SERVERS[next].name}`);
    } else {
      setPreferredAudioLang('original');
      const origIdx = SERVERS.findIndex((s) => !s.isDubbed && serverHealthMap[s.id] !== false);
      const anyOrigIdx = SERVERS.findIndex((s) => !s.isDubbed);
      const next = origIdx >= 0 ? origIdx : anyOrigIdx >= 0 ? anyOrigIdx : 3;
      setSourceIdx(next);
      setHasStarted(true);
      showToast(`Áudio: ${SERVERS[next].name}`);
    }
  };

  const handleNextServer = (e) => {
    if (e) e.stopPropagation();
    let next = (sourceIdx + 1) % SERVERS.length;
    for (let i = 0; i < SERVERS.length; i++) {
      const candidate = (sourceIdx + 1 + i) % SERVERS.length;
      if (serverHealthMap[SERVERS[candidate].id] !== false) {
        next = candidate;
        break;
      }
    }
    setPreferredAudioLang(SERVERS[next].isDubbed ? 'pt-BR' : 'original');
    setSourceIdx(next);
    setHasStarted(true);
    showToast(`Rota ativa: ${SERVERS[next].name}`);
  };

  const toggleFullscreen = async (e) => {
    if (e) e.stopPropagation();
    const el = playerContainerRef.current;
    const hasNativeFs = Boolean(
      document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement
    );
    const isCurrentlyFullscreen = hasNativeFs || isFullscreen || isCssFullscreen;

    if (!isCurrentlyFullscreen) {
      if (hideControlsTimerRef.current) clearTimeout(hideControlsTimerRef.current);
      setShowControls(false);
      try {
        if (el?.requestFullscreen) {
          await el.requestFullscreen();
          setIsFullscreen(true);
        } else if (el?.webkitRequestFullscreen) {
          await el.webkitRequestFullscreen();
          setIsFullscreen(true);
        } else if (el?.mozRequestFullScreen) {
          await el.mozRequestFullScreen();
          setIsFullscreen(true);
        } else if (el?.msRequestFullscreen) {
          await el.msRequestFullscreen();
          setIsFullscreen(true);
        } else {
          setIsCssFullscreen(true);
          setIsFullscreen(true);
        }
      } catch {
        setIsCssFullscreen(true);
        setIsFullscreen(true);
      }
    } else {
      try {
        if (hasNativeFs) {
          if (document.exitFullscreen) await document.exitFullscreen();
          else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
          else if (document.mozCancelFullScreen) await document.mozCancelFullScreen();
          else if (document.msExitFullscreen) await document.msExitFullscreen();
        }
      } catch {}
      setIsCssFullscreen(false);
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    document.body.classList.toggle('cinespartan-fullscreen', isFullscreen);
    if (isFullscreen) setShowControls(false);
    return () => {
      document.body.classList.remove('cinespartan-fullscreen');
    };
  }, [isFullscreen]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const isFs = Boolean(
        document.fullscreenElement ||
          document.webkitFullscreenElement ||
          document.mozFullScreenElement ||
          document.msFullscreenElement
      );
      setIsFullscreen(isFs);
      if (!isFs) setIsCssFullscreen(false);
      else setShowControls(false);
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && (isFullscreen || isCssFullscreen) && !isTrackMenuOpen) {
        setIsCssFullscreen(false);
        setIsFullscreen(false);
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFullscreen, isCssFullscreen, isTrackMenuOpen]);

  if (!tvId) return null;

  if (!canPlay || isSuspended) {
    return <SubscriptionLockGate title={title} />;
  }

  if (isScreenBlocked) {
    return (
      <SubscriptionLockGate
        title={title}
        isScreenLimit={true}
        maxScreens={maxScreens}
        activeDevices={activeDevices}
        onDisconnectOthers={disconnectOtherDevices}
      />
    );
  }

  const iframeSrc = activeServer.url(tvId, season, episode);
  const bgImage = backdrop || poster;
  const hudVisible = showControls || !hasStarted || isTrackMenuOpen;

  return (
    <div className="w-full flex flex-col">
      {/* Container do Player */}
      <div
        ref={playerContainerRef}
        onMouseMove={resetControlsTimer}
        onTouchStart={resetControlsTimer}
        onClick={!hasStarted ? undefined : resetControlsTimer}
        style={
          isCssFullscreen
            ? {
                position: 'fixed',
                top: 0,
                left: 0,
                width: '100vw',
                height: '100dvh',
                zIndex: 999999,
                margin: 0,
                borderRadius: 0,
              }
            : {}
        }
        className={`cinespartan-player-container relative w-full bg-black overflow-hidden shadow-[0_0_50px_rgba(0,0,0,0.8)] flex items-center justify-center ${
          isCssFullscreen
            ? 'is-css-fullscreen !fixed !inset-0 !z-[999999] !h-[100dvh] !w-screen !rounded-none !ring-0'
            : 'w-full aspect-video min-h-[340px] xs:min-h-[380px] sm:min-h-[440px] md:min-h-[520px] rounded-xl sm:rounded-2xl ring-1 ring-white/15'
        }`}
      >
        {/* Sensor discreto de topo para reexibir o HUD quando oculto */}
        {hasStarted && !hudVisible && (
          <div
            onMouseEnter={resetControlsTimer}
            onMouseMove={resetControlsTimer}
            onTouchStart={resetControlsTimer}
            className="absolute top-0 left-0 right-0 h-8 z-30"
          />
        )}

        {/* Notificação Toast Flutuante */}
        {toastMessage && (
          <div className="absolute top-5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-full bg-black/90 border border-white/15 text-white text-[11px] sm:text-xs font-medium shadow-2xl backdrop-blur-md animate-fadeIn text-center max-w-[90%] pointer-events-none">
            <span className="truncate">{toastMessage}</span>
          </div>
        )}

        {/* Modal / Painel de Ajuda de Áudio */}
        {showAudioHelp && (
          <div className="absolute inset-0 z-50 bg-black/90 backdrop-blur-md p-3 sm:p-6 flex flex-col items-center justify-center animate-fadeIn text-left overflow-y-auto">
            <div className="max-w-md w-full bg-[#111319] border border-white/20 rounded-xl sm:rounded-2xl p-4 sm:p-5 shadow-2xl relative text-gray-200">
              <button
                type="button"
                onClick={() => setShowAudioHelp(false)}
                className="absolute top-3 right-3 text-gray-400 hover:text-white p-1 rounded-full hover:bg-white/10 transition-colors"
              >
                <FaTimes className="text-base" />
              </button>

              <div className="flex items-center gap-2 mb-2.5 sm:mb-3 text-blue-400 font-bold text-sm sm:text-base">
                <FaVolumeUp className="text-base sm:text-lg" />
                <h3>Dicas de Áudio e Reprodução</h3>
              </div>

              <ul className="space-y-2 text-[11px] sm:text-sm leading-relaxed text-gray-300">
                <li className="flex items-start gap-2">
                  <span className="font-bold text-amber-400">1.</span>
                  <span>
                    <strong>Desmutar o Player:</strong> Navegadores iniciam vídeos externos sem som
                    por padrão. Clique no ícone de alto-falante dentro do vídeo para ativar.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-amber-400">2.</span>
                  <span>
                    <strong>Trocar Idioma:</strong> Use o botão <strong>Áudio e Legendas</strong> na
                    barra inferior para alternar entre <em>Português (Dublado)</em> e{' '}
                    <em>Original</em>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-amber-400">3.</span>
                  <span>
                    <strong>Rota Alternativa:</strong> Caso o servidor atual oscile, clique no ícone
                    de alternar rota (🔄) na barra inferior.
                  </span>
                </li>
              </ul>

              <button
                type="button"
                onClick={() => setShowAudioHelp(false)}
                className="mt-3 sm:mt-4 w-full py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs transition-all shadow-md"
              >
                Voltar ao episódio
              </button>
            </div>
          </div>
        )}

        {/* Overlay de Contagem Regressiva de 5 Segundos para o Próximo Episódio (Estilo Netflix) */}
        {nextCountdown !== null && hasNextEpisode && (
          <div className="absolute inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-4 text-center animate-fadeIn select-none">
            <div className="max-w-sm w-full bg-[#11131c] border border-white/20 rounded-2xl p-6 shadow-2xl flex flex-col items-center">
              <span className="text-[11px] font-bold text-red-400 uppercase tracking-widest mb-1">
                Próximo Episódio
              </span>
              <h4 className="text-sm sm:text-base font-black text-white line-clamp-1 mb-4">
                {nextEpisodeTitle
                  ? `Ep. ${Number(episode) + 1} • ${nextEpisodeTitle}`
                  : `Episódio ${Number(episode) + 1}`}
              </h4>

              <div className="relative w-20 h-20 flex items-center justify-center mb-5">
                <div className="w-20 h-20 rounded-full border-4 border-red-600/30 flex items-center justify-center">
                  <span className="text-3xl font-black text-white font-mono animate-pulse">
                    {nextCountdown}
                  </span>
                </div>
              </div>

              <p className="text-xs text-gray-300 mb-5">
                Iniciando automaticamente em{' '}
                <strong className="text-red-400">{nextCountdown}s</strong>...
              </p>

              <div className="flex items-center gap-2.5 w-full">
                <button
                  type="button"
                  onClick={() => {
                    setNextCountdown(null);
                    onNextEpisode?.();
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs transition-all shadow-lg shadow-red-900/40 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FaPlay className="text-[10px]" />
                  <span>Assistir Agora</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNextCountdown(null)}
                  className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-gray-300 hover:text-white font-semibold text-xs transition-all border border-white/10 cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        )}

        {!hasStarted ? (
          /* Tela Pré-Play Limpa */
          <div
            onClick={() => setHasStarted(true)}
            className="relative w-full h-full flex flex-col items-center justify-center px-3 cursor-pointer group select-none"
          >
            {bgImage ? (
              <img
                src={bgImage}
                alt={title || 'Série'}
                className="absolute inset-0 w-full h-full object-cover object-center opacity-60 group-hover:opacity-75 transition-all duration-700 group-hover:scale-105"
              />
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-red-950/50 via-black to-black" />
            )}

            <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-black/60" />

            <div className="relative z-10 flex flex-col items-center gap-2.5 max-w-full">
              <button
                type="button"
                autoFocus
                onClick={() => setHasStarted(true)}
                className="w-14 h-14 sm:w-20 sm:h-20 md:w-24 md:h-24 rounded-full bg-red-600 hover:bg-red-500 text-white flex items-center justify-center shadow-[0_0_40px_rgba(239,68,68,0.85)] group-hover:shadow-[0_0_60px_rgba(239,68,68,1)] group-hover:scale-110 active:scale-95 transition-all duration-300 ring-4 ring-white/20 cursor-pointer"
                title="Clique para Assistir"
              >
                <FaPlay className="text-lg sm:text-2xl md:text-3xl translate-x-0.5 sm:translate-x-1" />
              </button>

              <h3 className="text-xs sm:text-base md:text-lg font-black text-white uppercase tracking-wider drop-shadow-lg text-center px-3 line-clamp-1 sm:line-clamp-2 max-w-[92vw]">
                {title
                  ? `${title} • T${season}:E${episode}`
                  : `Temporada ${season} • Episódio ${episode}`}
              </h3>
            </div>
          </div>
        ) : (
          <iframe
            key={`${tvId}-${season}-${episode}-${activeServer.id}`}
            src={iframeSrc}
            referrerPolicy="no-referrer-when-downgrade"
            allowFullScreen
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture; clipboard-write"
            onError={() => {
              setServerHealthMap((prev) => {
                const updated = { ...prev, [activeServer.id]: false };
                setSourceIdx(resolvePreferredServerIdx(updated));
                return updated;
              });
            }}
            title={title || 'Player de Série'}
            className="w-full h-full border-0"
          />
        )}

        {/* Barra Inferior de Controles (Auto-hide junto com o HUD + Botão Único "Áudio e Legendas") */}
        <div
          className={`absolute left-0 right-0 z-40 px-3 sm:px-4 flex items-center justify-between gap-2 pointer-events-none transition-all duration-300 ${
            hasStarted ? 'bottom-11 sm:bottom-12' : 'bottom-3 sm:bottom-4'
          } ${hudVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'}`}
        >
          <div
            className={`flex items-center gap-1.5 min-w-0 ${
              hudVisible ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            {hasNextEpisode && hasStarted && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  triggerNextEpisodeCountdown();
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-black/65 hover:bg-white/15 text-gray-200 hover:text-white border border-white/10 backdrop-blur-md transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                title="Avançar para o próximo episódio"
              >
                <FaStepForward className="text-[10px]" />
                <span>Próximo Ep.</span>
              </button>
            )}
          </div>

          <div
            className={`flex items-center gap-1.5 sm:gap-2 ml-auto shrink-0 ${
              hudVisible ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            {hasStarted && (
              <button
                type="button"
                onClick={handleNextServer}
                className="flex items-center px-2.5 py-2 rounded-xl bg-black/65 hover:bg-white/15 text-gray-300 hover:text-white border border-white/10 backdrop-blur-md transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                title="Trocar Servidor"
              >
                <FaSyncAlt className="text-xs" />
                <span className="ml-1.5 text-[11px] font-semibold hidden sm:inline">Trocar Servidor: {serverShortLabel(activeServer)}</span>
                <span className="ml-1.5 text-[11px] font-semibold sm:hidden">{serverShortLabel(activeServer)}</span>
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowAudioHelp((prev) => !prev);
              }}
              className="p-2 rounded-xl bg-black/65 hover:bg-white/15 text-gray-300 hover:text-white border border-white/10 backdrop-blur-md transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
              title="Ajuda de áudio"
            >
              <FaQuestionCircle className="text-xs" />
            </button>

            <AudioSubtitleSelector
              audioOptions={audioOptions}
              activeAudioId={
                  activeServer.id === 'warezcdn'
                    ? 'pt-BR-3'
                    : activeServer.id === 'superflix_lat'
                      ? 'pt-BR-2'
                      : activeServer.isDubbed
                        ? 'pt-BR-1'
                        : 'original'
                }
              onSelectAudio={handleSelectAudio}
              subtitleOptions={[]}
              activeSubtitleId={-1}
              onSelectSubtitle={() => setSubtitlesEnabled(false)}
              onOpenChange={(open) => {
                setIsTrackMenuOpen(open);
                if (open && hideControlsTimerRef.current) {
                  clearTimeout(hideControlsTimerRef.current);
                }
              }}
            />

            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Sair da Tela Cheia' : 'Tela Cheia'}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-black/65 hover:bg-white/15 text-gray-200 hover:text-white border border-white/10 transition-all cursor-pointer backdrop-blur-md focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
            >
              {isFullscreen ? (
                <FaCompress className="text-xs" />
              ) : (
                <FaExpand className="text-xs" />
              )}
              <span className="hidden sm:inline">{isFullscreen ? 'Sair' : 'Tela Cheia'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

VideoPlayer.propTypes = {
  tvId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  season: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  episode: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  title: PropTypes.string,
  backdrop: PropTypes.string,
  poster: PropTypes.string,
  hasNextEpisode: PropTypes.bool,
  nextEpisodeTitle: PropTypes.string,
  onNextEpisode: PropTypes.func,
};

export default memo(VideoPlayer);
