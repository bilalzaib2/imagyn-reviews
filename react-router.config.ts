import type { Config } from "@react-router/dev/config";

// React Router 7.18.3+ rejects an action (any form POST) whose Origin header does not match the
// request URL's full origin, scheme included. Railway terminates TLS at its proxy, so this server
// sees http://app.imagyn.co while the browser sends Origin: https://app.imagyn.co: every admin save
// failed with "Bad Request" (the Widget settings "Something went wrong"). react-router-serve has no
// trust-proxy option, so the app's own host is allowed explicitly. Every other origin is still
// rejected. SHOPIFY_APP_URL also covers the `shopify app dev` tunnel.
const APP_HOSTS = ["app.imagyn.co"];

const configuredHost = (() => {
  try {
    return new URL(process.env.SHOPIFY_APP_URL ?? "").host;
  } catch {
    return "";
  }
})();

export default {
  ssr: true,
  allowedActionOrigins: Array.from(new Set([...APP_HOSTS, configuredHost].filter(Boolean))),
} satisfies Config;
