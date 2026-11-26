// A live preview of a storefront widget, rendered by the storefront's own CSS.
//
// WHY AN IFRAME
//
// The alternative is what the carousel editor did until now: a second React renderer with its
// own stylesheet, reproducing a storefront card in a different language. Two renderers for one
// widget drift, and the drift is invisible — the merchant sees a tidy preview and the shopper
// sees something else. An iframe loads the real component CSS, so there is one source of truth
// for how the widget looks.
//
// WHY POSTMESSAGE AND NOT A URL
//
// The frame must not reload on every keystroke: a reload throws away scroll position, restarts
// any transition, and flashes. The frame loads once and the editor posts the draft into it, so
// a slider drag updates it continuously. The frame announces itself when its script runs, so
// the first draft is never posted into a document that is not listening yet — that race showed
// up as a preview that stayed empty until the merchant happened to change something.
//
// SCALING, NOT REFLOWING
//
// The frame is always its true viewport width and is scaled down uniformly when the column is
// narrower. Reflowing instead would show the merchant a layout the storefront never produces,
// which is the one thing a preview must not do.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import styles from "./preview-frame.module.css";

export type PreviewViewport = "desktop" | "tablet" | "mobile";

/** The widths each option previews. Phone width matches the browser suite's narrowest case. */
export const PREVIEW_VIEWPORT_WIDTH: Record<PreviewViewport, number> = {
  desktop: 980,
  tablet: 680,
  mobile: 390,
};

/** The frame's own height, in its own pixels. Mirrored in preview-frame.module.css, because
 *  the scaled wrapper has to reserve the scaled height or the page leaves a gap under it. */
const FRAME_HEIGHT = 620;

const VIEWPORT_LABEL: Record<PreviewViewport, string> = {
  desktop: "Desktop",
  tablet: "Tablet",
  mobile: "Phone",
};

interface PreviewFrameProps {
  /** The preview route to load, e.g. "/widget-preview/carousel". */
  src: string;
  /**
   * What the frame should render. Posted on every change, and again as soon as the frame says
   * it is listening. Must carry its own `source` discriminator, which the frame checks.
   */
  message: Record<string, unknown>;
  /** The `source` value the frame announces when its script has run. */
  readySource: string;
  /** Names the frame for assistive technology. */
  title: string;
  /** Shown under the frame. For what the preview does not simulate, not for decoration. */
  caveat?: string;
  /** Starting width. The merchant's choice is not persisted — it is a way of looking, not a
   *  setting. */
  initialViewport?: PreviewViewport;
}

export function PreviewFrame({
  src,
  message,
  readySource,
  title,
  caveat,
  initialViewport = "desktop",
}: PreviewFrameProps) {
  const [viewport, setViewport] = useState<PreviewViewport>(initialViewport);
  const [ready, setReady] = useState(false);
  const [scale, setScale] = useState(1);

  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const width = PREVIEW_VIEWPORT_WIDTH[viewport];

  // Listens for the frame's own "I am listening" announcement. Same-origin only, for the same
  // reason the frame checks the sender's origin: this is a two-way channel between two routes
  // of one app, and nothing else has business on it.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!event.data || event.data.source !== readySource) return;
      setReady(true);
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [readySource]);

  // Posts the draft. Depends on `ready` as well as the message, so the first draft is posted
  // the moment the frame announces itself rather than being dropped into a document whose
  // script has not run.
  useEffect(() => {
    if (!ready) return;
    frameRef.current?.contentWindow?.postMessage(message, window.location.origin);
  }, [ready, message]);

  const measure = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    // The stage's own padding, so the frame is not flush against its border.
    const available = stage.clientWidth - 24;
    setScale(Math.min(1, available / width));
  }, [width]);

  useLayoutEffect(() => {
    measure();
    if (typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(measure);
    if (stageRef.current) observer.observe(stageRef.current);
    return () => observer.disconnect();
  }, [measure]);

  return (
    <div className={styles.wrap}>
      <div className={styles.toolbar}>
        <div className={styles.viewports} role="group" aria-label="Preview width">
          {(["desktop", "tablet", "mobile"] as const).map((option) => (
            <button
              key={option}
              type="button"
              className={viewport === option ? styles.viewportActive : styles.viewport}
              aria-pressed={viewport === option}
              onClick={() => setViewport(option)}
            >
              {VIEWPORT_LABEL[option]}
            </button>
          ))}
        </div>
        {/* The real width, stated, and the scale when it is not 1:1 — so a merchant judging
            spacing knows whether they are looking at full size. */}
        <span className={styles.width}>
          {width}px{scale < 1 ? ` · shown at ${Math.round(scale * 100)}%` : ""}
        </span>
      </div>

      <div className={styles.stage} ref={stageRef}>
        {/* Takes the scaled footprint, so the page does not reserve the frame's full height
            when it is scaled down. */}
        <div
          className={styles.scaler}
          style={{ width: width * scale, height: FRAME_HEIGHT * scale }}
        >
          <iframe
            ref={frameRef}
            className={styles.frame}
            src={src}
            title={title}
            style={{ width, transform: `scale(${scale})` }}
            // No sandbox attribute, deliberately. The two origin checks that guard this
            // channel — the frame's and this component's — both compare against
            // window.location.origin, and a sandbox without allow-same-origin gives the frame
            // an opaque origin, so every message either side posts would be discarded as
            // foreign. The frame is a route of this same app serving no data of its own.
          />
        </div>
      </div>

      {caveat ? <p className={styles.caveat}>{caveat}</p> : null}
    </div>
  );
}
