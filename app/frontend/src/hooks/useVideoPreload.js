import { useEffect, useMemo, useState } from "react";
import {
  getVideoPreloadSnapshot,
  preloadVideo,
  subscribeVideoPreload
} from "../utils/videoPreloader.js";
import { mediaUrl } from "../utils/media.js";

// Precarica in background (un video per volta, per non saturare la banda) tutti
// i video della lista. Ritorna lo stato dei soli video richiesti:
// { total, ready, loading, errors, loadedBytes, totalBytes }.
//
// L'avvio è ritardato al primo momento di inattività del browser, così non
// rallenta il primo render del tabellone.
export default function useVideoPreload(sources = []) {
  const [globalSnapshot, setGlobalSnapshot] = useState(getVideoPreloadSnapshot);

  useEffect(() => subscribeVideoPreload(setGlobalSnapshot), []);

  const urls = useMemo(
    () => [...new Set((sources || []).filter(Boolean).map((s) => mediaUrl(s)))],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [(sources || []).filter(Boolean).join("|")]
  );

  const snapshot = useMemo(() => {
    const byUrl = {};
    globalSnapshot.entries.forEach((e) => {
      byUrl[e.url] = e;
    });
    const list = urls.map((u) => byUrl[u] || { url: u, status: "idle", loaded: 0, total: 0 });
    return {
      entries: list,
      total: list.length,
      ready: list.filter((e) => e.status === "ready").length,
      loading: list.filter((e) => e.status === "loading").length,
      errors: list.filter((e) => e.status === "error").length,
      loadedBytes: list.reduce((sum, e) => sum + (e.loaded || 0), 0),
      totalBytes: list.reduce((sum, e) => sum + (e.total || 0), 0)
    };
  }, [globalSnapshot, urls]);

  useEffect(() => {
    if (urls.length === 0) return undefined;

    let cancelled = false;
    const controller = new AbortController();

    const run = async () => {
      for (const src of urls) {
        if (cancelled) return;
        // un tentativo di ripresa in caso di errore di rete transitorio
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            await preloadVideo(src, { signal: controller.signal });
            break;
          } catch (e) {
            if (cancelled) return;
            if (attempt === 0) {
              await new Promise((resolve) => setTimeout(resolve, 4000));
            }
          }
        }
      }
    };

    let handle = null;
    if (typeof window !== "undefined" && window.requestIdleCallback) {
      handle = window.requestIdleCallback(run, { timeout: 3000 });
    } else {
      handle = setTimeout(run, 800);
    }

    return () => {
      cancelled = true;
      if (handle != null) {
        if (typeof window !== "undefined" && window.cancelIdleCallback) {
          window.cancelIdleCallback(handle);
        } else {
          clearTimeout(handle);
        }
      }
      controller.abort();
    };
  }, [urls]);

  return snapshot;
}
