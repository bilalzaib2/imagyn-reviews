declare module "*.css";

// App Bridge's navigation element.
//
// @shopify/polaris-types declares every `s-*` Polaris element into React's JSX namespace, but
// `s-app-nav` is App Bridge's, not Polaris's. @shopify/app-bridge-types does declare it — into
// the *global* `JSX` namespace, which React 19 no longer reads (it moved to `React.JSX`). So
// the element exists at runtime, is documented, and simply has no React 19 typing yet.
//
// Declared here rather than cast at the call site so there is one place to delete when
// upstream catches up. `rel` is on the link because App Bridge uses `rel="home"` to mark the
// app's landing page, which it then hides from the rendered menu.
import type { ReactNode } from "react";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "s-app-nav": { children?: ReactNode };
    }
  }
}
