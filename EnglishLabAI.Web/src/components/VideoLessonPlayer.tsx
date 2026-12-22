"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;

export function extractYouTubeVideoId(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  const match = trimmed.match(
    /(?:youtube\.com\/(?:watch\?.*v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i,
  );
  return match ? match[1] : null;
}

interface YTPlayerInstance {
  destroy?: () => void;
  getCurrentTime?: () => number;
  getDuration?: () => number;
  getPlayerState?: () => number;
  seekTo?: (seconds: number, allowSeekAhead?: boolean) => void;
  setPlaybackRate?: (rate: number) => void;
  playVideo?: () => void;
  pauseVideo?: () => void;
}

interface YTGlobal {
  Player: new (
    elementId: string | HTMLElement,
    options: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onError?: () => void;
      };
    },
  ) => YTPlayerInstance;
  PlayerState?: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
  };
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
    __englishLabYtApiPromise?: Promise<YTGlobal>;
  }
}

function loadYouTubeIframeApi(): Promise<YTGlobal> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("SSR"));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (window.__englishLabYtApiPromise) {
    return window.__englishLabYtApiPromise;
  }

  window.__englishLabYtApiPromise = new Promise<YTGlobal>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      reject(new Error("YouTube IFrame API timeout"));
    }, 6500);

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      prevReady?.();
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        reject(new Error("YouTube API unavailable"));
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    if (!existingScript) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error("Blocked YouTube script"));
      };
      document.head.appendChild(script);
    } else if (window.YT?.Player) {
      window.clearTimeout(timeout);
      resolve(window.YT);
    }
  }).catch((err) => {
    delete window.__englishLabYtApiPromise;
    throw err;
  });

  return window.__englishLabYtApiPromise;
}

export interface VideoProgressTick {
  positionSeconds: number;
  watchedPercent: number;
  markCompleted: boolean;
}

export interface VideoLessonPlayerProps {
  lessonId: number;
  title: string;
  videoSourceType?: string;
  videoUrl: string | null;
  youTubeVideoId?: string | null;
  durationSeconds: number;
  initialPositionSeconds: number;
  canTrackProgress: boolean;
  onProgress: (tick: VideoProgressTick) => void;
}

export function VideoLessonPlayer({
  lessonId,
  title,
  videoSourceType,
  videoUrl,
  youTubeVideoId,
  durationSeconds,
  initialPositionSeconds,
  canTrackProgress,
  onProgress,
}: VideoLessonPlayerProps) {
  const resolvedYouTubeId =
    youTubeVideoId ||
    extractYouTubeVideoId(videoUrl) ||
    (videoSourceType === "YouTube" && videoUrl && /^[A-Za-z0-9_-]{11}$/.test(videoUrl.trim())
      ? videoUrl.trim()
      : null);

  const isYouTube = Boolean(resolvedYouTubeId);

  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [ytFallbackIframe, setYtFallbackIframe] = useState(false);
  const [ytReady, setYtReady] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const lastPeriodicSyncRef = useRef<number>(0);
  const latestPositionRef = useRef<number>(initialPositionSeconds);
  const latestPercentRef = useRef<number>(0);
  const hasPlayedRef = useRef<boolean>(false);
  const onProgressRef = useRef(onProgress);
  const canTrackRef = useRef(canTrackProgress);

  const reactId = useId();
  const ytMountId = `el-yt-player-${lessonId}-${reactId.replace(/[^a-zA-Z0-9]/g, "")}`;

  useEffect(() => {
    onProgressRef.current = onProgress;
  }, [onProgress]);

  useEffect(() => {
    canTrackRef.current = canTrackProgress;
  }, [canTrackProgress]);

  const emitProgress = useCallback(
    (pos: number, dur: number, markCompleted: boolean) => {
      if (!canTrackRef.current) return;
      const safePos = Math.max(0, Math.floor(pos));
      const effectiveDur = dur > 0 ? dur : durationSeconds;
      const pct = markCompleted
        ? 100
        : effectiveDur > 0
          ? Math.min(100, Math.max(0, Number(((safePos / effectiveDur) * 100).toFixed(2))))
          : 0;
      latestPositionRef.current = safePos;
      latestPercentRef.current = pct;
      onProgressRef.current({
        positionSeconds: safePos,
        watchedPercent: pct,
        markCompleted: markCompleted || pct >= 85,
      });
    },
    [durationSeconds],
  );

  // Sync MP4 playback rate
  useEffect(() => {
    if (!isYouTube && videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
    } else if (isYouTube && ytPlayerRef.current?.setPlaybackRate) {
      try {
        ytPlayerRef.current.setPlaybackRate(playbackRate);
      } catch {
        // ignore unsupported rate
      }
    }
  }, [playbackRate, isYouTube]);

  // YouTube IFrame Player API lifecycle
  useEffect(() => {
    if (!isYouTube || !resolvedYouTubeId) return;

    let cancelled = false;
    let pollTimer: number | null = null;
    hasPlayedRef.current = false;

    const clearPoll = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const startPolling = (player: YTPlayerInstance) => {
      clearPoll();
      pollTimer = window.setInterval(() => {
        if (cancelled) return;
        try {
          const state = player.getPlayerState?.();
          if (state === 1) {
            const cur = player.getCurrentTime?.() ?? 0;
            const dur = player.getDuration?.() ?? durationSeconds;
            latestPositionRef.current = Math.floor(cur);
            emitProgress(cur, dur, false);
          }
        } catch {
          // ignore transient YT read error
        }
      }, 10_000);
    };

    void loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !ytContainerRef.current) return;

        // Tạo node mount mới sạch cho YT.Player
        ytContainerRef.current.innerHTML = "";
        const mountDiv = document.createElement("div");
        mountDiv.id = ytMountId;
        mountDiv.className = "h-full w-full";
        ytContainerRef.current.appendChild(mountDiv);

        const startSec =
          initialPositionSeconds > 2 &&
          (durationSeconds <= 0 || initialPositionSeconds < durationSeconds - 5)
            ? Math.floor(initialPositionSeconds)
            : 0;

        const player = new YT.Player(mountDiv, {
          videoId: resolvedYouTubeId,
          width: "100%",
          height: "100%",
          playerVars: {
            start: startSec,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
          },
          events: {
            onReady: (ev) => {
              if (cancelled) return;
              ytPlayerRef.current = ev.target;
              setYtReady(true);
              setYtFallbackIframe(false);
            },
            onStateChange: (ev) => {
              if (cancelled) return;
              const state = ev.data;
              const cur = ev.target.getCurrentTime?.() ?? 0;
              const dur = ev.target.getDuration?.() ?? durationSeconds;
              if (state === 1) {
                hasPlayedRef.current = true;
                startPolling(ev.target);
              } else if (state === 2) {
                clearPoll();
                if (hasPlayedRef.current) {
                  emitProgress(cur, dur, false);
                }
              } else if (state === 0) {
                clearPoll();
                emitProgress(dur > 0 ? dur : cur, dur, true);
              }
            },
            onError: () => {
              if (!cancelled) {
                setYtFallbackIframe(true);
              }
            },
          },
        });

        ytPlayerRef.current = player;
      })
      .catch(() => {
        if (!cancelled) {
          setYtFallbackIframe(true);
        }
      });

    return () => {
      cancelled = true;
      clearPoll();
      const player = ytPlayerRef.current;
      if (player && hasPlayedRef.current) {
        try {
          const cur = player.getCurrentTime?.() ?? latestPositionRef.current;
          const dur = player.getDuration?.() ?? durationSeconds;
          emitProgress(cur, dur, false);
        } catch {
          // ignore
        }
      }
      try {
        player?.destroy?.();
      } catch {
        // ignore
      }
      ytPlayerRef.current = null;
      setYtReady(false);
    };
  }, [isYouTube, resolvedYouTubeId, ytMountId, initialPositionSeconds, durationSeconds, emitProgress]);

  // Save final MP4 position when switching lessons / unmounting
  useEffect(() => {
    if (isYouTube) return;
    hasPlayedRef.current = false;
    lastPeriodicSyncRef.current = 0;

    return () => {
      if (hasPlayedRef.current && latestPositionRef.current > 0) {
        emitProgress(latestPositionRef.current, durationSeconds, false);
      }
    };
  }, [isYouTube, lessonId, durationSeconds, emitProgress]);

  const handleSeekBy = useCallback(
    (deltaSeconds: number) => {
      if (!isYouTube && videoRef.current) {
        const video = videoRef.current;
        const maxDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : durationSeconds;
        const next = Math.max(0, Math.min(maxDur || video.currentTime + deltaSeconds, video.currentTime + deltaSeconds));
        video.currentTime = next;
        latestPositionRef.current = Math.floor(next);
      } else if (isYouTube && ytPlayerRef.current?.seekTo && ytPlayerRef.current?.getCurrentTime) {
        try {
          const cur = ytPlayerRef.current.getCurrentTime();
          const dur = ytPlayerRef.current.getDuration?.() ?? durationSeconds;
          const next = Math.max(0, Math.min(dur > 0 ? dur : cur + deltaSeconds, cur + deltaSeconds));
          ytPlayerRef.current.seekTo(next, true);
          latestPositionRef.current = Math.floor(next);
        } catch {
          // ignore
        }
      }
    },
    [isYouTube, durationSeconds],
  );

  const handleTogglePlayPause = useCallback(() => {
    if (!isYouTube && videoRef.current) {
      if (videoRef.current.paused) {
        void videoRef.current.play().catch(() => undefined);
      } else {
        videoRef.current.pause();
      }
    } else if (isYouTube && ytPlayerRef.current?.getPlayerState) {
      try {
        const state = ytPlayerRef.current.getPlayerState();
        if (state === 1) {
          ytPlayerRef.current.pauseVideo?.();
        } else {
          ytPlayerRef.current.playVideo?.();
        }
      } catch {
        // ignore
      }
    }
  }, [isYouTube]);

  // Keyboard shortcuts: Space (play/pause), ArrowLeft/ArrowRight (-10s/+10s) — an toàn khi đang nhập liệu & IME
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.tagName === "BUTTON" ||
          target.tagName === "A" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === " " || event.code === "Space") {
        event.preventDefault();
        handleTogglePlayPause();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        handleSeekBy(-10);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        handleSeekBy(10);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleTogglePlayPause, handleSeekBy]);

  function handleMp4LoadedMetadata() {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = playbackRate;
    if (
      initialPositionSeconds > 2 &&
      Number.isFinite(video.duration) &&
      video.duration > 0 &&
      initialPositionSeconds < video.duration - 4
    ) {
      video.currentTime = initialPositionSeconds;
    }
  }

  function handleMp4TimeUpdate() {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;

    hasPlayedRef.current = true;
    latestPositionRef.current = Math.floor(video.currentTime);

    const now = Date.now();
    if (now - lastPeriodicSyncRef.current >= 10_000) {
      lastPeriodicSyncRef.current = now;
      emitProgress(video.currentTime, video.duration, false);
    }
  }

  function handleMp4Pause() {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
    if (hasPlayedRef.current) {
      emitProgress(video.currentTime, video.duration, false);
    }
  }

  function handleMp4Ended() {
    const video = videoRef.current;
    const dur =
      video && Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : durationSeconds;
    emitProgress(dur, dur, true);
  }

  const hasVideo = Boolean(isYouTube ? resolvedYouTubeId : videoUrl);

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200/90 bg-slate-950">
      <div className="aspect-video w-full bg-slate-950">
        {isYouTube && resolvedYouTubeId ? (
          ytFallbackIframe ? (
            <iframe
              key={`yt-fallback-${lessonId}-${resolvedYouTubeId}`}
              src={`https://www.youtube.com/embed/${resolvedYouTubeId}?rel=0&start=${Math.max(0, Math.floor(initialPositionSeconds))}`}
              title={title}
              className="h-full w-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : (
            <div ref={ytContainerRef} className="h-full w-full" />
          )
        ) : videoUrl ? (
          <video
            key={`mp4-${lessonId}-${videoUrl}`}
            ref={videoRef}
            controls
            preload="metadata"
            src={videoUrl}
            onLoadedMetadata={handleMp4LoadedMetadata}
            onTimeUpdate={handleMp4TimeUpdate}
            onPause={handleMp4Pause}
            onEnded={handleMp4Ended}
            className="h-full w-full"
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center text-slate-300">
            <p className="font-heading text-sm font-semibold text-white">
              Bài học này chưa có tệp video đính kèm
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Bạn vẫn có thể xem mô tả bài học, tải tài liệu hoặc làm bài kiểm tra bên dưới.
            </p>
          </div>
        )}
      </div>

      {/* Compact Quick Control Bar (Seek ±10s + Playback Speed + Keyboard Hints) */}
      {hasVideo && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleSeekBy(-10)}
              disabled={isYouTube && !ytReady}
              title="Tua lùi 10 giây (Phím mũi tên trái)"
              className="inline-flex h-8 items-center rounded border border-slate-700 bg-slate-800 px-2.5 font-semibold text-slate-100 transition-colors hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40"
            >
              −10s
            </button>
            <button
              type="button"
              onClick={() => handleSeekBy(10)}
              disabled={isYouTube && !ytReady}
              title="Tua tiến 10 giây (Phím mũi tên phải)"
              className="inline-flex h-8 items-center rounded border border-slate-700 bg-slate-800 px-2.5 font-semibold text-slate-100 transition-colors hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40"
            >
              +10s
            </button>
            <span className="ml-2 hidden text-[11px] text-slate-400 sm:inline">
              Phím tắt: Space phát/dừng · ←/→ tua 10s
            </span>
          </div>

          <div className="flex items-center gap-1">
            <span className="mr-1 text-[11px] text-slate-400">Tốc độ:</span>
            {PLAYBACK_RATES.map((rate) => {
              const active = playbackRate === rate;
              return (
                <button
                  key={rate}
                  type="button"
                  disabled={isYouTube && !ytReady}
                  onClick={() => setPlaybackRate(rate)}
                  className={`inline-flex h-7 items-center rounded px-2 text-[11px] font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40 ${
                    active
                      ? "bg-blue-700 text-white"
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white"
                  }`}
                >
                  {rate}x
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
