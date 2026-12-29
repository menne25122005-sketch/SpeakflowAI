"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;
export const LESSON_COMPLETION_THRESHOLD_PERCENT = 90;

export function extractYouTubeVideoId(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  const match = trimmed.match(
    /(?:youtube\.com\/(?:watch\?.*v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i,
  );
  return match ? match[1] : null;
}

function getWatchedStorageKey(lessonId: number): string {
  return `englishlab_watched_secs_${lessonId}`;
}

function loadPersistedWatchedSeconds(lessonId: number): Set<number> {
  if (typeof window === "undefined") return new Set<number>();
  try {
    const raw = window.localStorage.getItem(getWatchedStorageKey(lessonId));
    if (!raw) return new Set<number>();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set<number>();
    const set = new Set<number>();
    for (const item of parsed) {
      if (typeof item === "number" && Number.isInteger(item) && item >= 0) {
        set.add(item);
      }
    }
    return set;
  } catch {
    return new Set<number>();
  }
}

function persistWatchedSeconds(lessonId: number, watched: Set<number>): void {
  if (typeof window === "undefined") return;
  try {
    // Giới hạn hợp lý tối đa 14.400 giây (4 giờ) để tránh đầy localStorage
    const arr = Array.from(watched).slice(0, 14400);
    window.localStorage.setItem(getWatchedStorageKey(lessonId), JSON.stringify(arr));
  } catch {
    // Bỏ qua lỗi quota localStorage
  }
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
  /** true khi video vừa chạy hết nhưng số giây xem thực tế chưa đủ 90% do tua cóc */
  endedUnderThreshold?: boolean;
}

export interface VideoLessonPlayerProps {
  lessonId: number;
  title: string;
  videoSourceType?: string;
  videoUrl: string | null;
  youTubeVideoId?: string | null;
  durationSeconds: number;
  initialPositionSeconds: number;
  initialProgressPercent?: number;
  canTrackProgress: boolean;
  onProgress: (tick: VideoProgressTick) => void;
  onFallbackModeChange?: (isFallback: boolean) => void;
}

export function VideoLessonPlayer({
  lessonId,
  title,
  videoSourceType,
  videoUrl,
  youTubeVideoId,
  durationSeconds,
  initialPositionSeconds,
  initialProgressPercent = 0,
  canTrackProgress,
  onProgress,
  onFallbackModeChange,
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

  // Theo dõi giây đã xem thực tế (cho phép tua tự do nhưng tua cóc không được cộng %)
  const watchedSecondsRef = useRef<Set<number>>(new Set());
  const baselinePercentRef = useRef<number>(initialProgressPercent);
  const lastSampledTimeRef = useRef<number | null>(null);
  const lastSampledWallRef = useRef<number>(0);
  const playbackRateRef = useRef<number>(1);
  const lastPeriodicSyncRef = useRef<number>(0);
  const latestPositionRef = useRef<number>(initialPositionSeconds);
  const effectiveDurationRef = useRef<number>(durationSeconds);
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

  useEffect(() => {
    playbackRateRef.current = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    onFallbackModeChange?.(ytFallbackIframe);
  }, [ytFallbackIframe, onFallbackModeChange]);

  // Nạp lại tập giây đã xem thực tế mỗi khi chuyển sang bài học khác
  useEffect(() => {
    watchedSecondsRef.current = loadPersistedWatchedSeconds(lessonId);
    baselinePercentRef.current = initialProgressPercent;
    effectiveDurationRef.current = durationSeconds;
    latestPositionRef.current = initialPositionSeconds;
    lastSampledTimeRef.current = null;
    lastSampledWallRef.current = 0;
    lastPeriodicSyncRef.current = 0;
    hasPlayedRef.current = false;
  }, [lessonId, initialProgressPercent, durationSeconds, initialPositionSeconds]);

  // Ghi nhận các giây phát liên tục thực tế; nếu phát hiện tua nhảy cóc thì bỏ qua đoạn nhảy
  const recordPlaybackSample = useCallback((currentTime: number, totalDuration: number) => {
    if (!Number.isFinite(currentTime) || currentTime < 0) return;
    if (Number.isFinite(totalDuration) && totalDuration > 0) {
      effectiveDurationRef.current = totalDuration;
    }

    const now = Date.now();
    const prevTime = lastSampledTimeRef.current;
    const prevWall = lastSampledWallRef.current;

    if (prevTime !== null && prevWall > 0) {
      const deltaVideo = currentTime - prevTime;
      const deltaWallSec = Math.max(0.1, (now - prevWall) / 1000);
      const effectiveRate = Math.min(2, Math.max(0.75, playbackRateRef.current));
      // Nếu độ nhảy video khớp với thời gian thực × tốc độ phát (+ dung sai 1.5s) -> xem thật
      const maxContinuousStep = Math.max(2.5, deltaWallSec * effectiveRate + 1.5);

      if (deltaVideo > 0 && deltaVideo <= maxContinuousStep) {
        const startSec = Math.max(0, Math.floor(prevTime));
        const endSec = Math.max(startSec, Math.floor(currentTime));
        const maxDurSec =
          effectiveDurationRef.current > 0
            ? Math.ceil(effectiveDurationRef.current)
            : endSec;
        for (let s = startSec; s <= Math.min(endSec, maxDurSec); s += 1) {
          watchedSecondsRef.current.add(s);
        }
      }
      // Nếu deltaVideo > maxContinuousStep hoặc deltaVideo < 0: đây là thao tác tua cóc -> không cộng giây nhảy qua
    }

    lastSampledTimeRef.current = currentTime;
    lastSampledWallRef.current = now;
    latestPositionRef.current = Math.floor(currentTime);
  }, []);

  const resetPlaybackSampleAnchor = useCallback((newPosition?: number) => {
    lastSampledTimeRef.current =
      typeof newPosition === "number" && Number.isFinite(newPosition) ? newPosition : null;
    lastSampledWallRef.current = Date.now();
  }, []);

  const computeActualWatchedPercent = useCallback((dur: number): number => {
    const effectiveDur =
      Number.isFinite(dur) && dur > 0 ? dur : effectiveDurationRef.current;
    const measuredPct =
      effectiveDur > 0
        ? Math.min(
            100,
            Math.max(
              0,
              Number(((watchedSecondsRef.current.size / effectiveDur) * 100).toFixed(2)),
            ),
          )
        : 0;
    // Giữ mức sàn từ dữ liệu server (nếu học viên chuyển thiết bị) và luôn không giảm
    return Math.max(baselinePercentRef.current, measuredPct);
  }, []);

  const emitProgress = useCallback(
    (pos: number, dur: number, isEndedEvent: boolean) => {
      if (!canTrackRef.current) return;
      const safePos = Math.max(0, Math.floor(pos));
      const actualPct = computeActualWatchedPercent(dur);
      const reachedThreshold = actualPct >= LESSON_COMPLETION_THRESHOLD_PERCENT;

      persistWatchedSeconds(lessonId, watchedSecondsRef.current);
      latestPositionRef.current = safePos;
      if (actualPct > baselinePercentRef.current) {
        baselinePercentRef.current = actualPct;
      }

      onProgressRef.current({
        positionSeconds: safePos,
        watchedPercent: reachedThreshold ? 100 : actualPct,
        markCompleted: reachedThreshold,
        endedUnderThreshold: isEndedEvent && !reachedThreshold,
      });
    },
    [computeActualWatchedPercent, lessonId],
  );

  // Sync MP4 / YouTube playback rate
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

  // YouTube IFrame Player API lifecycle (mẫu 1s đo giây xem thực tế + sync API mỗi 10s)
  useEffect(() => {
    if (!isYouTube || !resolvedYouTubeId) return;

    let cancelled = false;
    let sampleTimer: number | null = null;
    hasPlayedRef.current = false;

    const clearSampleTimer = () => {
      if (sampleTimer !== null) {
        window.clearInterval(sampleTimer);
        sampleTimer = null;
      }
    };

    const startSampling = (player: YTPlayerInstance) => {
      clearSampleTimer();
      try {
        const cur = player.getCurrentTime?.() ?? 0;
        resetPlaybackSampleAnchor(cur);
      } catch {
        resetPlaybackSampleAnchor();
      }

      sampleTimer = window.setInterval(() => {
        if (cancelled) return;
        try {
          const state = player.getPlayerState?.();
          if (state === 1) {
            const cur = player.getCurrentTime?.() ?? 0;
            const dur = player.getDuration?.() ?? durationSeconds;
            recordPlaybackSample(cur, dur);

            const now = Date.now();
            if (now - lastPeriodicSyncRef.current >= 10_000) {
              lastPeriodicSyncRef.current = now;
              emitProgress(cur, dur, false);
            }
          }
        } catch {
          // ignore transient YT read error
        }
      }, 1_000);
    };

    void loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !ytContainerRef.current) return;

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
                startSampling(ev.target);
              } else if (state === 2) {
                clearSampleTimer();
                if (hasPlayedRef.current) {
                  recordPlaybackSample(cur, dur);
                  emitProgress(cur, dur, false);
                }
                resetPlaybackSampleAnchor();
              } else if (state === 0) {
                clearSampleTimer();
                if (hasPlayedRef.current) {
                  recordPlaybackSample(dur > 0 ? dur : cur, dur);
                }
                emitProgress(dur > 0 ? dur : cur, dur, true);
                resetPlaybackSampleAnchor();
              } else if (state === 3) {
                // Buffering (thường xảy ra ngay khi tua) -> đặt lại mốc neo để tránh cộng giây nhảy cóc
                resetPlaybackSampleAnchor();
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
      clearSampleTimer();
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
  }, [
    isYouTube,
    resolvedYouTubeId,
    ytMountId,
    initialPositionSeconds,
    durationSeconds,
    emitProgress,
    recordPlaybackSample,
    resetPlaybackSampleAnchor,
  ]);

  // Save final MP4 position when switching lessons / unmounting
  useEffect(() => {
    if (isYouTube) return;

    return () => {
      if (hasPlayedRef.current && latestPositionRef.current > 0) {
        emitProgress(latestPositionRef.current, effectiveDurationRef.current, false);
      }
    };
  }, [isYouTube, lessonId, emitProgress]);

  const handleSeekBy = useCallback(
    (deltaSeconds: number) => {
      if (!isYouTube && videoRef.current) {
        const video = videoRef.current;
        const maxDur =
          Number.isFinite(video.duration) && video.duration > 0
            ? video.duration
            : durationSeconds;
        const next = Math.max(
          0,
          Math.min(maxDur || video.currentTime + deltaSeconds, video.currentTime + deltaSeconds),
        );
        video.currentTime = next;
        resetPlaybackSampleAnchor(next);
        latestPositionRef.current = Math.floor(next);
      } else if (isYouTube && ytPlayerRef.current?.seekTo && ytPlayerRef.current?.getCurrentTime) {
        try {
          const cur = ytPlayerRef.current.getCurrentTime();
          const dur = ytPlayerRef.current.getDuration?.() ?? durationSeconds;
          const next = Math.max(
            0,
            Math.min(dur > 0 ? dur : cur + deltaSeconds, cur + deltaSeconds),
          );
          ytPlayerRef.current.seekTo(next, true);
          resetPlaybackSampleAnchor(next);
          latestPositionRef.current = Math.floor(next);
        } catch {
          // ignore
        }
      }
    },
    [isYouTube, durationSeconds, resetPlaybackSampleAnchor],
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
    if (Number.isFinite(video.duration) && video.duration > 0) {
      effectiveDurationRef.current = video.duration;
    }
    if (
      initialPositionSeconds > 2 &&
      Number.isFinite(video.duration) &&
      video.duration > 0 &&
      initialPositionSeconds < video.duration - 4
    ) {
      video.currentTime = initialPositionSeconds;
      resetPlaybackSampleAnchor(initialPositionSeconds);
    }
  }

  function handleMp4Seeking() {
    const video = videoRef.current;
    resetPlaybackSampleAnchor(video?.currentTime);
  }

  function handleMp4Seeked() {
    const video = videoRef.current;
    resetPlaybackSampleAnchor(video?.currentTime);
  }

  function handleMp4Play() {
    const video = videoRef.current;
    if (video) {
      resetPlaybackSampleAnchor(video.currentTime);
    }
  }

  function handleMp4TimeUpdate() {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
    if (video.paused || video.seeking) return;

    hasPlayedRef.current = true;
    recordPlaybackSample(video.currentTime, video.duration);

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
      recordPlaybackSample(video.currentTime, video.duration);
      emitProgress(video.currentTime, video.duration, false);
    }
    resetPlaybackSampleAnchor();
  }

  function handleMp4Ended() {
    const video = videoRef.current;
    const dur =
      video && Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : durationSeconds;
    if (hasPlayedRef.current) {
      recordPlaybackSample(dur, dur);
    }
    emitProgress(dur, dur, true);
    resetPlaybackSampleAnchor();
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
            onPlay={handleMp4Play}
            onSeeking={handleMp4Seeking}
            onSeeked={handleMp4Seeked}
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
