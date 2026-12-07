import { useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "../api.js";
import { mediaUrl } from "../utils/media.js";
import {
  preloadVideo,
  preloadedVideoUrl,
  subscribeVideoPreload,
  videoPreloadStatus
} from "../utils/videoPreloader.js";

const EXIT_MS = 700;

// Applica animazioni/effetti speciali sovrapposti al video
function EffectsLayer({ effects }) {
  const [activeEffects, setActiveEffects] = useState([]);

  useEffect(() => {
    const timers = [];
    (effects || []).forEach((fx, idx) => {
      const dur = fx.duration || 1200;
      const id = `${fx.type}-${idx}-${Date.now()}`;
      const t = setTimeout(() => {
        setActiveEffects((prev) => [...prev, id]);
      }, idx * 600);
      const t2 = setTimeout(() => {
        setActiveEffects((prev) => prev.filter((x) => x !== id));
      }, idx * 600 + dur);
      timers.push(t, t2);
    });
    return () => timers.forEach((t) => clearTimeout(t));
  }, [effects]);

  return (
    <div className="effects-layer">
      {activeEffects.map((id) => {
        const [type] = id.split("-");
        return <div key={id} className={`effect effect-${type}`} />;
      })}
    </div>
  );
}

export default function PublicBoardPopup({ narration, gameId, videos = [] }) {
  const active = Boolean(
    narration?.overlayActive && ["playing", "paused", "ended"].includes(narration?.player?.status)
  );
  const playing = active && narration?.player?.status === "playing";

  const [lastNarration, setLastNarration] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [needsGesture, setNeedsGesture] = useState(false);
  const [src, setSrc] = useState("");
  const rawTriedRef = useRef(false);
  const videoRef = useRef(null);

  const videoMap = useMemo(() => {
    const map = {};
    (videos || []).forEach((v) => {
      map[v._id] = v;
    });
    return map;
  }, [videos]);

  useEffect(() => {
    if (active) setLastNarration(narration);
  }, [active, narration]);

  useEffect(() => {
    if (active) {
      setMounted(true);
      setLeaving(false);
    }
  }, [active]);

  useEffect(() => {
    if (!active && mounted) {
      setLeaving(true);
      const t = setTimeout(() => setMounted(false), EXIT_MS);
      return () => clearTimeout(t);
    }
  }, [active, mounted]);

  const data = active ? narration : lastNarration;
  const video = data?.player?.videoId ? videoMap[data.player.videoId] : null;
  const videoId = video?._id || null;

  // Cambio video: azzera gli stati di ripiego/buffering del video precedente.
  // La sorgente viene "congelata" all'avvio: se il precaricamento termina
  // mentre il video sta già andando, non deve cambiare src a metà riproduzione.
  useEffect(() => {
    rawTriedRef.current = false;
    setBuffering(false);
    setNeedsGesture(false);
    if (!video) {
      setSrc("");
      return;
    }

    const abs = mediaUrl(video.source);
    const blob = preloadedVideoUrl(video.source);
    if (blob) {
      setSrc(blob);
      return;
    }

    const st = videoPreloadStatus(video.source);
    if (st.status === "error") {
      setSrc(abs);
      return;
    }

    // Loading o idle: aspetta/avvia il precaricamento e usa il Blob.
    // Evita il doppio download (fetch del preload + <video src>) che bloccava
    // la riproduzione su board/monitor.
    setSrc("");
    setBuffering(true);
    let cancelled = false;
    if (st.status === "idle") {
      preloadVideo(video.source).catch(() => {});
    }
    const unsub = subscribeVideoPreload(() => {
      if (cancelled) return;
      const b = preloadedVideoUrl(video.source);
      if (b) {
        setSrc(b);
        setBuffering(false);
        unsub();
        return;
      }
      const cur = videoPreloadStatus(video.source);
      if (cur.status === "error") {
        setSrc(abs);
        setBuffering(false);
        unsub();
      }
    });
    return () => {
      cancelled = true;
      unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  if (!mounted && !active) return null;

  function handleEnded() {
    const body = {};
    if (video) body.autoCloseOnEnd = video.autoCloseOnEnd;
    body.gameId = data?.gameId || gameId || null;
    apiRequest("/api/videos/ended", {
      method: "POST",
      body: JSON.stringify(body)
    }).catch(() => {});
  }

  function handleError() {
    // Blob non riproducibile (codec, memoria...) o URL diretto: riprova una
    // sola volta con la sorgente originale.
    if (!video || rawTriedRef.current) return;
    rawTriedRef.current = true;
    setSrc(mediaUrl(video.source));
  }

  async function tryPlay() {
    const el = videoRef.current;
    if (!el) return;
    try {
      el.muted = false;
      await el.play();
      setNeedsGesture(false);
    } catch (e) {
      // Autoplay con audio bloccato dal browser: avvia muto e chiedi un gesto
      // per riattivare l'audio (altrimenti lo schermo resta nero/fermo).
      try {
        el.muted = true;
        await el.play();
        setNeedsGesture(true);
      } catch {
        setNeedsGesture(true);
      }
    }
  }

  useEffect(() => {
    if (src) tryPlay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  const clockMs = data?.player?.clockMs || 0;

  return (
    <div className={`public-overlay ${leaving ? "leaving" : "entering"}`}>
      <EffectsLayer effects={video?.effects || []} />
      <div className="overlay-clock">
        {new Date(clockMs).toISOString().substr(11, 8)}
      </div>
      {video ? (
        src ? (
          <>
            <video
              key={videoId}
              ref={videoRef}
              className="overlay-video"
              src={src}
              autoPlay
              playsInline
              preload="auto"
              controls={false}
              muted={false}
              onEnded={handleEnded}
              onError={handleError}
              onLoadedData={tryPlay}
              onWaiting={() => setBuffering(true)}
              onStalled={() => setBuffering(true)}
              onPlaying={() => {
                setBuffering(false);
                setNeedsGesture(false);
              }}
              onCanPlay={() => setBuffering(false)}
            />
            {needsGesture && (
              <button
                type="button"
                className="overlay-unmute"
                onClick={() => {
                  const el = videoRef.current;
                  if (el) {
                    el.muted = false;
                    tryPlay();
                  }
                }}
              >
                ▶ Avvia video
              </button>
            )}
          </>
        ) : (
          <div className="overlay-placeholder">
            <h1>{data?.player?.videoName || "In riproduzione"}</h1>
            <p className="overlay-sub">Preparazione video…</p>
          </div>
        )
      ) : (
        <div className="overlay-placeholder">
          <h1>{data?.player?.videoName || "In riproduzione"}</h1>
        </div>
      )}
      {buffering && video && (
        <div className="overlay-buffering">
          <span className="overlay-buffering-dot" />
          Caricamento video…
        </div>
      )}
    </div>
  );
}
