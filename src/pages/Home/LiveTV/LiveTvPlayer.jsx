import React, { useEffect, useRef, useState, useCallback, useMemo, memo } from 'react';
import PropTypes from 'prop-types';
import Hls from 'hls.js';
import {
  FaPlay,
  FaPause,
  FaVolumeUp,
  FaVolumeMute,
  FaExpand,
  FaCompress,
  FaRedoAlt,
  FaTv,
  FaInfoCircle,
  FaStepForward,
  FaStepBackward,
  FaExternalLinkAlt,
  FaTrash,
} from 'react-icons/fa';
import { isNativePlatform, PROD_API_ORIGIN } from '../../../lib/apiConfig';
import AudioSubtitleSelector from '../../../components/AudioSubtitleSelector';
import {
  getPreferredAudioLang,
  setPreferredAudioLang,
  getSubtitlesEnabled,
  setSubtitlesEnabled,
  getPreferredSubtitleLang,
  langMatchesPreference,
  formatTrackLabel,
} from '../../../lib/mediaPreferences';

const STREAM_PROXY_ENV =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_STREAM_PROXY_URL
    ? String(import.meta.env.VITE_STREAM_PROXY_URL).replace(/\/+$/, '')
    : '';

const getProxyBase = () => {
  if (STREAM_PROXY_ENV) return STREAM_PROXY_ENV;
  return isNativePlatform() ? `${PROD_API_ORIGIN}/api/proxy-stream` : '/api/proxy-stream';
};

const resolveStreamUrl = (url, forceProxy = false) => {
  if (!url) return '';
  if (
    url.includes('youtube.com') ||
    url.includes('embed') ||
    url.includes('multiembed') ||
    url.includes('/api/proxy-stream')
  ) {
    return url;
  }

  const isNative = isNativePlatform();
  const proxyBase = getProxyBase();

  if (forceProxy) {
    return `${proxyBase}?url=${encodeURIComponent(url)}`;
  }

  if (url.includes('jmp2.uk') || url.includes('pluto.tv')) {
    return `${proxyBase}?url=${encodeURIComponent(url)}`;
  }

  if (!isNative && url.startsWith('http://')) {
    return `${proxyBase}?url=${encodeURIComponent(url)}`;
  }

  return url;
};

const LiveTvPlayer = ({ channel, onNextChannel, onPrevChannel, onDeleteChannel }) => {
  const videoRef = useRef(null);
  const containerRef = useRef(null);
  const hlsRef = useRef(null);
  const hudTimerRef = useRef(null);

  const [sourceIdx, setSourceIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Estado das faixas reais de Áudio e Legendas detectadas no stream
  const [audioTracks, setAudioTracks] = useState([]);
  const [activeAudioIdx, setActiveAudioIdx] = useState(0);
  const [subtitleTracks, setSubtitleTracks] = useState([]);
  const [activeSubtitleIdx, setActiveSubtitleIdx] = useState(-1);

  // Estado do HUD inferior (auto-hide em reprodução)
  const [showHud, setShowHud] = useState(true);
  const [isTrackMenuOpen, setIsTrackMenuOpen] = useState(false);

  const sources = channel?.sources || [];
  const currentSource = sources[sourceIdx] || sources[0];
  const isEmbed = Boolean(
    currentSource?.url?.includes('multiembed.mov') ||
      currentSource?.url?.includes('embedsports.me') ||
      currentSource?.url?.includes('youtube.com/embed') ||
      currentSource?.url?.includes('embed') ||
      currentSource?.url?.includes('live=')
  );

  const revealHud = useCallback(() => {
    setShowHud(true);
    if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
    hudTimerRef.current = setTimeout(() => {
      setShowHud(false);
    }, 3200);
  }, []);

  useEffect(() => {
    revealHud();
    return () => {
      if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
    };
  }, [revealHud, channel?.id]);

  // Reset state when channel changes
  useEffect(() => {
    setSourceIdx(0);
    setHasError(false);
    setIsLoading(true);
    setIsPlaying(false);
    setAudioTracks([]);
    setActiveAudioIdx(0);
    setSubtitleTracks([]);
    setActiveSubtitleIdx(-1);
  }, [channel?.id]);

  // Video element event listeners to reliably track playback state
  useEffect(() => {
    const video = videoRef.current;
    if (!video || isEmbed) return undefined;

    const handlePlaying = () => {
      setIsLoading(false);
      setIsPlaying(true);
      setHasError(false);
    };

    const handleWaiting = () => {
      setIsLoading(true);
    };

    const handleCanPlay = () => {
      setIsLoading(false);
    };

    video.addEventListener('playing', handlePlaying);
    video.addEventListener('waiting', handleWaiting);
    video.addEventListener('canplay', handleCanPlay);

    return () => {
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('waiting', handleWaiting);
      video.removeEventListener('canplay', handleCanPlay);
    };
  }, [isEmbed, currentSource?.url]);

  // Watchdog timer to ensure the player NEVER hangs indefinitely on "Carregando"
  useEffect(() => {
    let timer;
    if (isLoading && !hasError && !isEmbed) {
      timer = setTimeout(() => {
        if (isLoading && !isPlaying) {
          console.warn('[LiveTvPlayer] Stream load timeout (15s) for:', currentSource?.url);
          if (sources.length > 1 && sourceIdx < sources.length - 1) {
            setSourceIdx((prev) => prev + 1);
          } else {
            setIsLoading(false);
            setHasError(true);
            setErrorMessage(
              'O sinal deste canal está demorando para responder ou em intervalo. Clique em "Rota Alternativa" ou escolha outro canal.'
            );
          }
        }
      }, 15000);
    }
    return () => clearTimeout(timer);
  }, [isLoading, isPlaying, hasError, isEmbed, sourceIdx, sources.length, currentSource?.url]);

  // Sincroniza preferências iniciais nas instâncias HLS
  const bindHlsTracks = useCallback((hlsInstance) => {
    const applyAudioPreference = (tracks) => {
      const list = Array.isArray(tracks) ? tracks : [];
      setAudioTracks(list);
      if (list.length > 0) {
        const wanted = getPreferredAudioLang('pt-BR');
        const matchIdx = list.findIndex(
          (t) => langMatchesPreference(t.lang, wanted) || langMatchesPreference(t.name, wanted)
        );
        const targetIdx = matchIdx >= 0 ? matchIdx : Math.max(0, hlsInstance.audioTrack);
        if (hlsInstance.audioTrack !== targetIdx && targetIdx < list.length) {
          hlsInstance.audioTrack = targetIdx;
        }
        setActiveAudioIdx(targetIdx);
      } else {
        setActiveAudioIdx(0);
      }
    };

    const applySubtitlePreference = (subs) => {
      const list = Array.isArray(subs) ? subs : [];
      setSubtitleTracks(list);
      const wantsSubs = getSubtitlesEnabled();
      if (!wantsSubs || list.length === 0) {
        hlsInstance.subtitleDisplay = false;
        hlsInstance.subtitleTrack = -1;
        setActiveSubtitleIdx(-1);
        return;
      }
      const wantedSubLang = getPreferredSubtitleLang('pt-BR');
      const subIdx = list.findIndex(
        (t) => langMatchesPreference(t.lang, wantedSubLang) || langMatchesPreference(t.name, wantedSubLang)
      );
      const chosen = subIdx >= 0 ? subIdx : 0;
      hlsInstance.subtitleDisplay = true;
      hlsInstance.subtitleTrack = chosen;
      setActiveSubtitleIdx(chosen);
    };

    hlsInstance.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_e, data) => {
      applyAudioPreference(data?.audioTracks || hlsInstance.audioTracks || []);
    });

    hlsInstance.on(Hls.Events.AUDIO_TRACK_SWITCHED, (_e, data) => {
      if (typeof data?.id === 'number') setActiveAudioIdx(data.id);
    });

    hlsInstance.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_e, data) => {
      applySubtitlePreference(data?.subtitleTracks || hlsInstance.subtitleTracks || []);
    });

    hlsInstance.on(Hls.Events.SUBTITLE_TRACK_SWITCH, (_e, data) => {
      if (typeof data?.id === 'number') setActiveSubtitleIdx(data.id);
    });

    return { applyAudioPreference, applySubtitlePreference };
  }, []);

  // Handle stream loading (HLS or Native)
  useEffect(() => {
    if (!currentSource?.url || isEmbed) {
      setIsLoading(false);
      return undefined;
    }

    const video = videoRef.current;
    if (!video) return undefined;

    setIsLoading(true);
    setHasError(false);
    setAudioTracks([]);
    setSubtitleTracks([]);
    setActiveAudioIdx(0);
    setActiveSubtitleIdx(-1);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const streamUrl = resolveStreamUrl(currentSource.url);

    if (Hls.isSupported()) {
      const hlsConfig = {
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 15,
        maxBufferLength: 20,
        maxMaxBufferLength: 40,
        liveSyncDurationCount: 2,
        liveMaxLatencyDurationCount: 3,
        maxLiveSyncPlaybackRate: 1.1,
        manifestLoadingTimeOut: 10000,
        levelLoadingTimeOut: 10000,
        fragLoadingTimeOut: 15000,
        fragLoadingMaxRetry: 2,
        fragLoadingRetryDelay: 1000,
        manifestLoadingMaxRetry: 1,
        manifestLoadingRetryDelay: 1000,
      };

      const hls = new Hls(hlsConfig);
      hlsRef.current = hls;
      const { applyAudioPreference, applySubtitlePreference } = bindHlsTracks(hls);

      hls.loadSource(streamUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        setIsLoading(false);
        setHasError(false);
        applyAudioPreference(hls.audioTracks || []);
        applySubtitlePreference(hls.subtitleTracks || []);
        video.muted = true;
        setIsMuted(true);
        const playPromise = video.play();
        if (playPromise !== undefined) {
          playPromise
            .then(() => setIsPlaying(true))
            .catch(() => {
              setIsPlaying(false);
            });
        }
      });

      hls.on(Hls.Events.LEVEL_LOADED, () => {
        setIsLoading(false);
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (
          data.details === 'fragLoadError' &&
          (data.response?.code === 404 || data.response?.status === 404)
        ) {
          hls.startLoad();
          return;
        }

        if (!data.fatal) return;

        if (
          data.details === 'manifestIncompatibleCodecsError' ||
          data.details === 'bufferIncompatibleCodecsError'
        ) {
          hls.destroy();
          if (sources.length > 1 && sourceIdx < sources.length - 1) {
            setSourceIdx((prev) => prev + 1);
          } else {
            setIsLoading(false);
            setHasError(true);
            setErrorMessage('Codec de vídeo incompatível com o navegador atual.');
          }
          return;
        }

        switch (data.type) {
          case Hls.ErrorTypes.NETWORK_ERROR:
            hls.destroy();
            if (sources.length > 1 && sourceIdx < sources.length - 1) {
              setSourceIdx((prev) => prev + 1);
              return;
            }
            if (!streamUrl.includes('proxy-stream')) {
              const proxiedRetryUrl = resolveStreamUrl(currentSource.url, true);
              const retryHls = new Hls({ ...hlsConfig, manifestLoadingMaxRetry: 0 });
              hlsRef.current = retryHls;
              const retryHelpers = bindHlsTracks(retryHls);
              retryHls.loadSource(proxiedRetryUrl);
              retryHls.attachMedia(video);
              retryHls.on(Hls.Events.MANIFEST_PARSED, () => {
                setIsLoading(false);
                setHasError(false);
                retryHelpers.applyAudioPreference(retryHls.audioTracks || []);
                retryHelpers.applySubtitlePreference(retryHls.subtitleTracks || []);
                video.muted = true;
                setIsMuted(true);
                video.play().catch(() => {});
              });
              retryHls.on(Hls.Events.LEVEL_LOADED, () => {
                setIsLoading(false);
              });
              retryHls.on(Hls.Events.ERROR, (_evt, retryErr) => {
                if (retryErr.fatal) {
                  retryHls.destroy();
                  setIsLoading(false);
                  setHasError(true);
                  setErrorMessage('Não foi possível conectar ao servidor de streaming deste canal.');
                }
              });
              return;
            }
            setIsLoading(false);
            setHasError(true);
            setErrorMessage('Sinal temporariamente indisponível no servidor deste canal.');
            break;
          case Hls.ErrorTypes.MEDIA_ERROR:
            hls.recoverMediaError();
            break;
          default:
            hls.destroy();
            setIsLoading(false);
            setHasError(true);
            setErrorMessage('Falha ao reproduzir o sinal ao vivo.');
            break;
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = streamUrl;
      const onLoaded = () => {
        setIsLoading(false);
        setHasError(false);
        const nativeAudios = video.audioTracks ? Array.from(video.audioTracks) : [];
        setAudioTracks(nativeAudios.map((t) => ({ name: t.label, lang: t.language })));
        if (nativeAudios.length > 0) {
          const wanted = getPreferredAudioLang('pt-BR');
          const idx = nativeAudios.findIndex(
            (t) => langMatchesPreference(t.language, wanted) || langMatchesPreference(t.label, wanted)
          );
          const chosen = idx >= 0 ? idx : 0;
          nativeAudios.forEach((t, i) => {
            t.enabled = i === chosen;
          });
          setActiveAudioIdx(chosen);
        }

        const nativeSubs = video.textTracks
          ? Array.from(video.textTracks).filter((t) => t.kind === 'subtitles' || t.kind === 'captions')
          : [];
        setSubtitleTracks(nativeSubs.map((t) => ({ name: t.label, lang: t.language })));
        const wantsSubs = getSubtitlesEnabled();
        if (!wantsSubs || nativeSubs.length === 0) {
          nativeSubs.forEach((t) => {
            t.mode = 'disabled';
          });
          setActiveSubtitleIdx(-1);
        } else {
          const wantedSub = getPreferredSubtitleLang('pt-BR');
          const sIdx = nativeSubs.findIndex(
            (t) => langMatchesPreference(t.language, wantedSub) || langMatchesPreference(t.label, wantedSub)
          );
          const chosenSub = sIdx >= 0 ? sIdx : 0;
          nativeSubs.forEach((t, i) => {
            t.mode = i === chosenSub ? 'showing' : 'disabled';
          });
          setActiveSubtitleIdx(chosenSub);
        }

        video.play().then(() => setIsPlaying(true)).catch(() => {});
      };
      const onError = () => {
        setIsLoading(false);
        setHasError(true);
        setErrorMessage('Sinal temporariamente indisponível no navegador.');
      };

      video.addEventListener('loadedmetadata', onLoaded, { once: true });
      video.addEventListener('error', onError, { once: true });
    } else {
      setIsLoading(false);
      setHasError(true);
      setErrorMessage('Navegador não suporta streaming HLS nativo.');
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [currentSource?.url, isEmbed, sourceIdx, sources.length, bindHlsTracks]);

  // Fullscreen change listener
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const handleSelectAudio = (opt) => {
    const idx = Number(opt.id);
    if (Number.isNaN(idx)) return;
    const hls = hlsRef.current;
    const video = videoRef.current;
    if (hls && Array.isArray(hls.audioTracks) && idx < hls.audioTracks.length) {
      hls.audioTrack = idx;
    } else if (video?.audioTracks) {
      Array.from(video.audioTracks).forEach((t, i) => {
        t.enabled = i === idx;
      });
    }
    setActiveAudioIdx(idx);
    if (opt.lang) {
      setPreferredAudioLang(opt.lang);
    }
  };

  const handleSelectSubtitle = (sub) => {
    const idx = Number(sub.id);
    const hls = hlsRef.current;
    const video = videoRef.current;

    if (idx === -1 || Number.isNaN(idx)) {
      if (hls) {
        hls.subtitleDisplay = false;
        hls.subtitleTrack = -1;
      } else if (video?.textTracks) {
        Array.from(video.textTracks)
          .filter((t) => t.kind === 'subtitles' || t.kind === 'captions')
          .forEach((t) => {
            t.mode = 'disabled';
          });
      }
      setActiveSubtitleIdx(-1);
      setSubtitlesEnabled(false);
      return;
    }

    if (hls) {
      hls.subtitleDisplay = true;
      hls.subtitleTrack = idx;
    } else if (video?.textTracks) {
      const subs = Array.from(video.textTracks).filter(
        (t) => t.kind === 'subtitles' || t.kind === 'captions'
      );
      subs.forEach((t, i) => {
        t.mode = i === idx ? 'showing' : 'disabled';
      });
    }
    setActiveSubtitleIdx(idx);
    setSubtitlesEnabled(true, sub.lang || sub.label || 'pt-BR');
  };

  const audioOptions = useMemo(() => {
    if (!Array.isArray(audioTracks) || audioTracks.length <= 1) {
      return [{ id: 0, label: 'Padrão', lang: '' }];
    }
    return audioTracks.map((t, i) => ({
      id: i,
      label: formatTrackLabel(t, i, audioTracks.length),
      lang: t.lang || t.name || '',
    }));
  }, [audioTracks]);

  const subtitleOptions = useMemo(() => {
    if (!Array.isArray(subtitleTracks) || subtitleTracks.length === 0) {
      return [];
    }
    return subtitleTracks.map((t, i) => ({
      id: i,
      label: formatTrackLabel(t, i, subtitleTracks.length),
      lang: t.lang || t.name || '',
    }));
  }, [subtitleTracks]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      video.pause();
      setIsPlaying(false);
    }
    revealHud();
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
    revealHud();
  };

  const toggleFullscreen = () => {
    const nextState = !isFullscreen;
    setIsFullscreen(nextState);

    const el = containerRef.current;
    if (nextState) {
      try {
        if (el?.requestFullscreen) {
          el.requestFullscreen().catch(() => {});
        } else if (el?.webkitRequestFullscreen) {
          el.webkitRequestFullscreen();
        }
      } catch {}
    } else {
      try {
        if (document.fullscreenElement) {
          if (document.exitFullscreen) {
            document.exitFullscreen().catch(() => {});
          } else if (document.webkitExitFullscreen) {
            document.webkitExitFullscreen();
          }
        }
      } catch {}
    }
  };

  const handleNextServer = () => {
    if (sources.length <= 1) return;
    const nextIdx = (sourceIdx + 1) % sources.length;
    setSourceIdx(nextIdx);
    setHasError(false);
    setIsLoading(true);
  };

  const hudVisible = showHud || !isPlaying || isTrackMenuOpen;

  return (
    <div className="w-full flex flex-col gap-3">
      {/* Top Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-[#0f141f]/95 border border-white/10 shadow-xl backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-3 w-3 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-red-600"></span>
            </span>
            <span className="text-xs font-black uppercase tracking-wider text-red-500">
              AO VIVO
            </span>
          </div>

          <div className="h-4 w-px bg-white/20 hidden sm:block" />

          <div className="flex items-center gap-2">
            <span className="font-bold text-sm text-white">{channel.name}</span>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-white/10 text-gray-300 uppercase">
              {channel.resolution || 'HD'}
            </span>
            {isEmbed && (
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 uppercase hidden sm:inline">
                Web Embed
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 ml-auto">
          {onPrevChannel && (
            <button
              onClick={onPrevChannel}
              title="Canal Anterior"
              className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-gray-300 hover:text-white border border-white/10 transition-all text-xs"
            >
              <FaStepBackward />
            </button>
          )}

          {onNextChannel && (
            <button
              onClick={onNextChannel}
              title="Próximo Canal"
              className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-gray-300 hover:text-white border border-white/10 transition-all text-xs"
            >
              <FaStepForward />
            </button>
          )}

          {sources.length > 1 && (
            <button
              type="button"
              onClick={handleNextServer}
              title="Trocar para rota alternativa"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 hover:text-white border border-amber-500/30 transition-all shadow-sm"
            >
              <FaRedoAlt className="text-[10px]" />
              <span>Rota {sourceIdx + 1}/{sources.length}</span>
            </button>
          )}

          {isEmbed && currentSource?.url && (
            <a
              href={currentSource.url}
              target="_blank"
              rel="noopener noreferrer"
              title="Abrir player em nova aba"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/15 text-gray-300 hover:text-white transition-all border border-white/10"
            >
              <FaExternalLinkAlt className="text-[10px]" />
              <span className="hidden md:inline">Nova Aba</span>
            </a>
          )}

          <button
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Sair da Tela Cheia' : 'Abrir em Tela Cheia'}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/20 text-white transition-all shadow border border-white/10"
          >
            {isFullscreen ? <FaCompress className="text-xs" /> : <FaExpand className="text-xs" />}
            <span className="hidden sm:inline">{isFullscreen ? 'Sair' : 'Tela Cheia'}</span>
          </button>
        </div>
      </div>

      {/* Main Video Viewport */}
      <div
        ref={containerRef}
        onMouseMove={revealHud}
        onTouchStart={revealHud}
        onKeyDown={revealHud}
        onFocusCapture={revealHud}
        className={`relative w-full bg-black overflow-hidden shadow-[0_0_40px_rgba(0,0,0,0.6)] flex items-center justify-center transition-all ${
          isFullscreen
            ? 'fixed inset-0 z-[9999] h-screen w-screen rounded-none ring-0'
            : 'aspect-video rounded-2xl ring-1 ring-white/10'
        }`}
      >
        {isEmbed ? (
          <iframe
            key={currentSource.url}
            src={currentSource.url}
            allowFullScreen
            referrerPolicy="no-referrer"
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            title={channel.name}
            className="w-full h-full border-0"
          />
        ) : (
          <>
            <video
              ref={videoRef}
              className="w-full h-full object-contain cursor-pointer"
              onClick={togglePlay}
              playsInline
              muted={isMuted}
              controls={false}
            />

            {/* Central Play Button overlay when paused */}
            {!isPlaying && !isLoading && !hasError && (
              <button
                onClick={togglePlay}
                type="button"
                className="absolute inset-0 flex items-center justify-center bg-black/40 hover:bg-black/30 transition-all z-10 group"
                title="Clique para Reproduzir"
              >
                <div className="w-16 h-16 rounded-full bg-red-600/90 group-hover:bg-red-600 flex items-center justify-center text-white shadow-2xl transform group-hover:scale-110 transition-all">
                  <FaPlay className="text-xl ml-1" />
                </div>
              </button>
            )}

            {/* Unmute prompt banner */}
            {isPlaying && isMuted && (
              <button
                type="button"
                onClick={toggleMute}
                className="absolute top-4 left-4 z-20 flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/80 hover:bg-black text-amber-300 hover:text-white text-xs font-semibold backdrop-blur-md border border-amber-500/40 transition-all shadow-lg animate-pulse"
                title="Clique para ativar som"
              >
                <FaVolumeMute className="text-sm text-amber-400" />
                <span>Clique para ativar o áudio</span>
              </button>
            )}
          </>
        )}

        {/* Loading Spinner */}
        {isLoading && !hasError && !isEmbed && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 backdrop-blur-sm z-20 pointer-events-none">
            <div className="w-12 h-12 border-4 border-red-500/20 border-t-red-600 rounded-full animate-spin mb-3"></div>
            <p className="text-sm font-semibold text-white animate-pulse">
              Sintonizando {channel.name}...
            </p>
          </div>
        )}

        {/* Error Fallback Banner */}
        {hasError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/85 z-20 p-6 text-center">
            <FaTv className="text-4xl text-red-500 mb-3" />
            <h3 className="text-base font-bold text-white mb-1">
              Sinal Fora do Ar ou em Intervalo
            </h3>
            <p className="text-xs text-gray-400 max-w-md mb-4 leading-relaxed">
              {errorMessage ||
                'Este canal está fora do ar no momento ou em intervalo entre transmissões.'}
            </p>
            <div className="flex items-center gap-3">
              {sources.length > 1 && (
                <button
                  onClick={handleNextServer}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-lg transition-all"
                >
                  <FaRedoAlt />
                  <span>
                    Testar Rota Alternativa ({sourceIdx + 1}/{sources.length})
                  </span>
                </button>
              )}
              {onNextChannel && (
                <button
                  onClick={onNextChannel}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs transition-all border border-white/10"
                >
                  <FaStepForward />
                  <span>Próximo Canal</span>
                </button>
              )}
              {channel?.isCustom && onDeleteChannel && (
                <button
                  onClick={() => onDeleteChannel(channel.id)}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600/30 hover:bg-red-600 text-red-300 hover:text-white font-bold text-xs transition-all border border-red-500/40"
                  title="Remover canal quebrado da lista"
                >
                  <FaTrash className="text-xs" />
                  <span>Remover Canal</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Barra Inferior de Controles (Auto-hide com HUD + Seletor Discreto Áudio e Legendas) */}
        {!isEmbed && !hasError && (
          <div
            className={`absolute inset-x-0 bottom-0 p-3.5 sm:p-4 bg-gradient-to-t from-black/90 via-black/45 to-transparent flex items-center justify-between transition-opacity duration-300 z-20 ${
              hudVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={togglePlay}
                className="p-2.5 rounded-xl bg-black/65 hover:bg-white/20 text-white border border-white/10 transition-all backdrop-blur-md focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                title={isPlaying ? 'Pausar' : 'Reproduzir'}
              >
                {isPlaying ? <FaPause className="text-xs" /> : <FaPlay className="text-xs ml-0.5" />}
              </button>

              <button
                type="button"
                onClick={toggleMute}
                className="p-2.5 rounded-xl bg-black/65 hover:bg-white/20 text-white border border-white/10 transition-all backdrop-blur-md focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                title={isMuted ? 'Ativar Som' : 'Silenciar'}
              >
                {isMuted ? <FaVolumeMute className="text-xs" /> : <FaVolumeUp className="text-xs" />}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <AudioSubtitleSelector
                audioOptions={audioOptions}
                activeAudioId={audioTracks.length > 1 ? activeAudioIdx : 0}
                onSelectAudio={handleSelectAudio}
                subtitleOptions={subtitleOptions}
                activeSubtitleId={activeSubtitleIdx}
                onSelectSubtitle={handleSelectSubtitle}
                onOpenChange={(open) => {
                  setIsTrackMenuOpen(open);
                  if (open && hudTimerRef.current) {
                    clearTimeout(hudTimerRef.current);
                  } else if (!open) {
                    revealHud();
                  }
                }}
              />

              <button
                type="button"
                onClick={toggleFullscreen}
                className="p-2.5 rounded-xl bg-black/65 hover:bg-white/20 text-white border border-white/10 transition-all backdrop-blur-md focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                title={isFullscreen ? 'Sair da Tela Cheia' : 'Tela Cheia'}
              >
                {isFullscreen ? <FaCompress className="text-xs" /> : <FaExpand className="text-xs" />}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Helpful Tip */}
      <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-gray-300 text-xs">
        <FaInfoCircle className="text-red-500 shrink-0 text-sm" />
        <span>
          <strong>Dica Esportiva:</strong> Canais como <strong>Premiere</strong> e{' '}
          <strong>SporTV</strong> transmitem via Web Player e iniciam a cobertura minutos antes das
          partidas. Caso o player necessite, clique no botão de reprodução dentro do vídeo.
        </span>
      </div>
    </div>
  );
};

LiveTvPlayer.propTypes = {
  channel: PropTypes.object.isRequired,
  onNextChannel: PropTypes.func,
  onPrevChannel: PropTypes.func,
  onDeleteChannel: PropTypes.func,
};

export default memo(LiveTvPlayer);
