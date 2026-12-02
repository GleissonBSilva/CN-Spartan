import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import Hls from 'hls.js';
import { FaPlay, FaPause, FaVolumeUp, FaVolumeMute, FaExpand, FaCompress } from 'react-icons/fa';
import AudioSubtitleSelector from './AudioSubtitleSelector';
import {
  getPreferredAudioLang,
  setPreferredAudioLang,
  getSubtitlesEnabled,
  setSubtitlesEnabled,
  getPreferredSubtitleLang,
  langMatchesPreference,
  formatTrackLabel,
} from '../lib/mediaPreferences';

/**
 * Player HLS nativo Spartan com HUD inferior discreto e seletor em 2 colunas de Áudio e Legendas.
 */
function MultiAudioPlayer({ src, poster, title, autoPlay = false }) {
  const containerRef = useRef(null);
  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const hudTimerRef = useRef(null);
  const recoverRef = useRef({ network: 0, media: 0 });

  const [audioTracks, setAudioTracks] = useState([]);
  const [currentAudio, setCurrentAudio] = useState(0);
  const [subtitleTracks, setSubtitleTracks] = useState([]);
  const [currentSub, setCurrentSub] = useState(-1);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [showHud, setShowHud] = useState(true);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const revealHud = useCallback(() => {
    setShowHud(true);
    if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
    hudTimerRef.current = setTimeout(() => {
      setShowHud(false);
    }, 3000);
  }, []);

  useEffect(() => {
    revealHud();
    return () => {
      if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
    };
  }, [revealHud]);

  const pickInitialAudio = useCallback((tracks, getLang) => {
    const wanted = getPreferredAudioLang('pt-BR');
    const idx = tracks.findIndex((t) => langMatchesPreference(getLang(t), wanted));
    return idx >= 0 ? idx : 0;
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return undefined;

    setError('');
    setIsLoading(true);
    setAudioTracks([]);
    setSubtitleTracks([]);
    setCurrentAudio(0);
    setCurrentSub(-1);
    recoverRef.current = { network: 0, media: 0 };

    let nativeCleanup = null;

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        manifestLoadingTimeOut: 10000,
        fragLoadingTimeOut: 20000,
        manifestLoadingMaxRetry: 1,
      });
      hlsRef.current = hls;

      const applySubPref = (subs) => {
        const list = Array.isArray(subs) ? subs : [];
        setSubtitleTracks(list);
        const wantsSubs = getSubtitlesEnabled();
        if (!wantsSubs || list.length === 0) {
          hls.subtitleDisplay = false;
          hls.subtitleTrack = -1;
          setCurrentSub(-1);
          return;
        }
        const wantedLang = getPreferredSubtitleLang('pt-BR');
        const idx = list.findIndex(
          (t) => langMatchesPreference(t.lang, wantedLang) || langMatchesPreference(t.name, wantedLang)
        );
        const chosen = idx >= 0 ? idx : 0;
        hls.subtitleDisplay = true;
        hls.subtitleTrack = chosen;
        setCurrentSub(chosen);
      };

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        setIsLoading(false);
        const tracks = hls.audioTracks || [];
        setAudioTracks(tracks);
        if (tracks.length > 0) {
          const idx = pickInitialAudio(tracks, (t) => t.lang || t.name);
          hls.audioTrack = idx;
          setCurrentAudio(idx);
        }
        applySubPref(hls.subtitleTracks || []);
        if (autoPlay) video.play().catch(() => {});
      });

      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_e, data) => {
        setAudioTracks(data?.audioTracks || []);
      });

      hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, (_e, data) => {
        if (typeof data?.id === 'number') setCurrentAudio(data.id);
      });

      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_e, data) => {
        applySubPref(data?.subtitleTracks || []);
      });

      hls.on(Hls.Events.SUBTITLE_TRACK_SWITCH, (_e, data) => {
        if (typeof data?.id === 'number') setCurrentSub(data.id);
      });

      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (!data?.fatal) return;
        const status = data.response?.code;

        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          if (data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR && status === 404) {
            setIsLoading(false);
            setError('Arquivo de vídeo não encontrado. Gere o HLS com scripts/dub/package-hls.mjs.');
            hls.destroy();
            hlsRef.current = null;
            return;
          }
          if (recoverRef.current.network < 2) {
            recoverRef.current.network += 1;
            hls.startLoad();
            return;
          }
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          if (recoverRef.current.media < 2) {
            recoverRef.current.media += 1;
            hls.recoverMediaError();
            return;
          }
        }

        setIsLoading(false);
        setError('Não foi possível reproduzir este vídeo.');
        hls.destroy();
        hlsRef.current = null;
      });

      hls.loadSource(src);
      hls.attachMedia(video);
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;

      const syncNativeTracks = () => {
        const list = video.audioTracks ? Array.from(video.audioTracks) : [];
        setAudioTracks(list.map((t) => ({ name: t.label, lang: t.language })));
        if (list.length > 0) {
          const idx = pickInitialAudio(list, (t) => t.language || t.label);
          list.forEach((t, i) => {
            t.enabled = i === idx;
          });
          setCurrentAudio(idx);
        }
        const subs = video.textTracks
          ? Array.from(video.textTracks).filter((t) => t.kind === 'subtitles' || t.kind === 'captions')
          : [];
        setSubtitleTracks(subs.map((t) => ({ name: t.label, lang: t.language })));
        const wantsSubs = getSubtitlesEnabled();
        if (!wantsSubs || subs.length === 0) {
          subs.forEach((t) => {
            t.mode = 'disabled';
          });
          setCurrentSub(-1);
        } else {
          const wantedSub = getPreferredSubtitleLang('pt-BR');
          const sIdx = subs.findIndex((t) => langMatchesPreference(t.language || t.label, wantedSub));
          const chosen = sIdx >= 0 ? sIdx : 0;
          subs.forEach((t, i) => {
            t.mode = i === chosen ? 'showing' : 'disabled';
          });
          setCurrentSub(chosen);
        }
      };

      const onLoaded = () => {
        setIsLoading(false);
        syncNativeTracks();
        if (autoPlay) video.play().catch(() => {});
      };
      const onError = () => {
        setIsLoading(false);
        setError('Não foi possível reproduzir este vídeo.');
      };

      video.addEventListener('loadedmetadata', onLoaded);
      video.addEventListener('error', onError);
      nativeCleanup = () => {
        video.removeEventListener('loadedmetadata', onLoaded);
        video.removeEventListener('error', onError);
      };
    } else {
      setIsLoading(false);
      setError('Seu navegador não suporta streaming HLS.');
    }

    return () => {
      if (nativeCleanup) nativeCleanup();
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      video.removeAttribute('src');
      video.load();
    };
  }, [src, autoPlay, pickInitialAudio]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onTime = () => {
      setProgress(video.currentTime || 0);
      setDuration(video.duration || 0);
    };
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);

    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('timeupdate', onTime);
    video.addEventListener('loadedmetadata', onTime);
    document.addEventListener('fullscreenchange', onFs);

    return () => {
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('timeupdate', onTime);
      video.removeEventListener('loadedmetadata', onTime);
      document.removeEventListener('fullscreenchange', onFs);
    };
  }, []);

  const handleSelectAudio = (opt) => {
    const idx = Number(opt.id);
    if (Number.isNaN(idx)) return;
    const hls = hlsRef.current;
    const video = videoRef.current;
    if (hls) {
      hls.audioTrack = idx;
    } else if (video?.audioTracks) {
      Array.from(video.audioTracks).forEach((t, i) => {
        t.enabled = i === idx;
      });
    }
    setCurrentAudio(idx);
    if (opt.lang) setPreferredAudioLang(opt.lang);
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
      setCurrentSub(-1);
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
    setCurrentSub(idx);
    setSubtitlesEnabled(true, sub.lang || sub.label || 'pt-BR');
  };

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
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
    const el = containerRef.current;
    if (!document.fullscreenElement) {
      el?.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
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
    if (!Array.isArray(subtitleTracks) || subtitleTracks.length === 0) return [];
    return subtitleTracks.map((t, i) => ({
      id: i,
      label: formatTrackLabel(t, i, subtitleTracks.length),
      lang: t.lang || t.name || '',
    }));
  }, [subtitleTracks]);

  const formatTime = (secs) => {
    if (!Number.isFinite(secs) || secs < 0) return '0:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const hudVisible = showHud || !isPlaying || isMenuOpen;

  return (
    <div
      ref={containerRef}
      onMouseMove={revealHud}
      onTouchStart={revealHud}
      onKeyDown={revealHud}
      className="relative w-full aspect-video bg-black rounded-2xl overflow-hidden ring-1 ring-white/10 shadow-2xl"
    >
      <video
        ref={videoRef}
        className="w-full h-full object-contain cursor-pointer"
        onClick={togglePlay}
        playsInline
        poster={poster}
        title={title}
        crossOrigin="anonymous"
      />

      {isLoading && !error && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-10 h-10 border-4 border-white/30 border-t-red-600 rounded-full animate-spin" />
        </div>
      )}

      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/80 p-6 text-center">
          <p className="text-sm text-gray-200">{error}</p>
        </div>
      )}

      {!error && (
        <div
          className={`absolute inset-x-0 bottom-0 p-3 sm:p-4 bg-gradient-to-t from-black/90 via-black/50 to-transparent flex flex-col gap-2 transition-opacity duration-300 z-20 ${
            hudVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          }`}
        >
          {duration > 0 && (
            <input
              type="range"
              min={0}
              max={duration}
              step={0.5}
              value={progress}
              onChange={(e) => {
                const next = Number(e.target.value);
                if (videoRef.current) videoRef.current.currentTime = next;
                setProgress(next);
              }}
              className="w-full h-1 accent-red-600 cursor-pointer"
              aria-label="Progresso do vídeo"
            />
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={togglePlay}
                className="p-2.5 rounded-xl bg-black/65 hover:bg-white/20 text-white border border-white/10 transition-all backdrop-blur-md"
                title={isPlaying ? 'Pausar' : 'Reproduzir'}
              >
                {isPlaying ? <FaPause className="text-xs" /> : <FaPlay className="text-xs ml-0.5" />}
              </button>

              <button
                type="button"
                onClick={toggleMute}
                className="p-2.5 rounded-xl bg-black/65 hover:bg-white/20 text-white border border-white/10 transition-all backdrop-blur-md"
                title={isMuted ? 'Ativar Som' : 'Silenciar'}
              >
                {isMuted ? <FaVolumeMute className="text-xs" /> : <FaVolumeUp className="text-xs" />}
              </button>

              {duration > 0 && (
                <span className="text-[11px] font-mono text-gray-300 select-none">
                  {formatTime(progress)} / {formatTime(duration)}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <AudioSubtitleSelector
                audioOptions={audioOptions}
                activeAudioId={audioTracks.length > 1 ? currentAudio : 0}
                onSelectAudio={handleSelectAudio}
                subtitleOptions={subtitleOptions}
                activeSubtitleId={currentSub}
                onSelectSubtitle={handleSelectSubtitle}
                onOpenChange={(open) => {
                  setIsMenuOpen(open);
                  if (open && hudTimerRef.current) clearTimeout(hudTimerRef.current);
                  else if (!open) revealHud();
                }}
              />

              <button
                type="button"
                onClick={toggleFullscreen}
                className="p-2.5 rounded-xl bg-black/65 hover:bg-white/20 text-white border border-white/10 transition-all backdrop-blur-md"
                title={isFullscreen ? 'Sair da Tela Cheia' : 'Tela Cheia'}
              >
                {isFullscreen ? <FaCompress className="text-xs" /> : <FaExpand className="text-xs" />}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

MultiAudioPlayer.propTypes = {
  src: PropTypes.string.isRequired,
  poster: PropTypes.string,
  title: PropTypes.string,
  autoPlay: PropTypes.bool,
};

export default MultiAudioPlayer;
