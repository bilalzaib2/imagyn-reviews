// Opening and closing a Polaris overlay (`s-modal`, `s-popover`) from React.
//
// Polaris web components are not controlled by an `open` prop the way Polaris React's <Modal>
// was. The element owns its own open state and exposes showOverlay()/hideOverlay(); the
// declarative route is `commandFor` on a trigger button, which works only when the trigger
// does nothing else. A row action that first has to decide *which* record the overlay is about
// needs the imperative one.
//
// So the element stays mounted and React drives its contents, while this opens and closes it.
import { useCallback, useMemo } from "react";

/** The two methods Polaris's overlay elements expose for this. */
interface OverlayElement extends HTMLElement {
  showOverlay: () => void;
  hideOverlay: () => void;
}

export interface OverlayControls {
  show: () => void;
  hide: () => void;
}

/**
 * The overlay element with this id, or null if it is not usable yet.
 *
 * Resolved per call rather than held in a ref: the element is a custom element, so between the
 * first render and Polaris's script defining it there is a window in which it exists in the DOM
 * but has no methods. Looking it up at the moment of use — and checking for the method, not
 * just the node — means a click during that window is a no-op instead of a thrown TypeError.
 */
export function overlayElement(id: string): OverlayElement | null {
  if (typeof document === "undefined") return null;

  const node = document.getElementById(id);
  return node && typeof (node as OverlayElement).showOverlay === "function" ? (node as OverlayElement) : null;
}

/** Controls for the overlay element with this id. */
export function useOverlay(id: string): OverlayControls {
  const resolve = useCallback(() => overlayElement(id), [id]);

  return useMemo(
    () => ({
      show: () => resolve()?.showOverlay(),
      hide: () => resolve()?.hideOverlay(),
    }),
    [resolve],
  );
}
