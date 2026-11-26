import { defineConfig, type Plugin, type ViteDevServer } from "vite";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

// Design-review harness.
//
// The embedded app cannot be opened locally: every route calls authenticate.admin(), and the
// only deployed build is production, which must not be redeployed to look at a layout. So this
// mounts the REAL route components, with the REAL stylesheets and design tokens, against
// fixture data — which is enough to inspect layout, typography, density, responsive behaviour
// and empty/loading states in a browser.
//
// What it does NOT prove: anything touching a loader, an action, App Bridge or Shopify. Those
// stay verified by tests and by the real admin.
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  // No @vitejs/plugin-react: Vite compiles TSX with esbuild already, and the plugin only
  // adds Fast Refresh. Not worth a new dependency for a review harness.
  esbuild: { jsx: "automatic" },
  plugins: [
    {
      // Route modules import *.server files at top level for their loaders. The component
      // never calls them, so each resolves to a stub here rather than dragging Prisma into a
      // browser bundle.
      //
      // The stub has to export the SAME NAMES as the real module: a bundler resolves named
      // imports statically, so `export default` alone fails the build with "is not exported
      // by". So the real file is read and its export names are mirrored as no-ops.
      name: "stub-server-modules",
      enforce: "pre",
      async resolveId(source, importer) {
        if (!/\.server$/.test(source) && !/\.server\.tsx?$/.test(source)) return null;
        const resolved = await this.resolve(source, importer, { skipSelf: true });
        if (!resolved) return null;
        return "\0stub:" + resolved.id;
      },
      load(id) {
        if (!id.startsWith("\0stub:")) return null;

        const real = id.slice("\0stub:".length);
        let source = "";
        try {
          source = readFileSync(real, "utf8");
        } catch {
          // Nothing to mirror; a bare default still covers default-only importers.
        }

        const names = new Set<string>();
        for (const match of source.matchAll(/export\s+(?:async\s+)?(?:function|const|let|var|class)\s+(\w+)/g)) {
          names.add(match[1]);
        }
        // `export { a, b as c }` — the exported (right-hand) name is what importers use.
        for (const match of source.matchAll(/export\s*\{([^}]*)\}/g)) {
          for (const part of match[1].split(",")) {
            const name = part.trim().split(/\s+as\s+/).pop()?.trim();
            if (name && /^\w+$/.test(name) && name !== "default") names.add(name);
          }
        }

        const body = [...names].map((name) => `export const ${name} = noop;`).join("\n");
        return `const noop = new Proxy(function () {}, { get: () => noop, apply: () => noop });
export default noop;
${body}`;
      },
    },
    previewRoutesPlugin(fileURLToPath(new URL("../../", import.meta.url))),
  ],
  server: { port: 5199, strictPort: true },
});

/**
 * Serves the widget preview routes, and the storefront assets they load.
 *
 * The Review Carousel editor previews through an iframe pointed at /widget-preview/carousel,
 * a resource route whose loader returns a complete HTML document. Without this the iframe
 * 404s here and the browser suite cannot see the preview at all — which is the one part of
 * that screen worth testing, since it is the whole reason for the rebuild.
 *
 * The route's loader is loaded through Vite's own SSR pipeline rather than reimplemented, so
 * what the harness serves is byte-for-byte what the app serves. /appearance-preview/* is the
 * generated copy of the real theme-extension CSS (scripts/copy-preview-assets.mjs), served
 * from the project's own public directory, which is outside this harness's root.
 */
function previewRoutesPlugin(appRoot: string): Plugin {
  const MIME: Record<string, string> = {
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
  };

  return {
    name: "serve-widget-preview-routes",
    configureServer(server: ViteDevServer) {
      server.middlewares.use(async (request, response, next) => {
        const url = (request.url || "").split("?")[0];

        // Both preview documents. The Brand screen's frame is appearance-preview.tsx, the
        // carousel editor's is widget-preview.carousel.tsx; neither reads the request.
        const PREVIEW_ROUTES: Record<string, string> = {
          "/widget-preview/carousel": "app/routes/widget-preview.carousel.tsx",
          "/appearance-preview": "app/routes/appearance-preview.tsx",
        };

        if (PREVIEW_ROUTES[url]) {
          const module = (await server.ssrLoadModule(join(appRoot, PREVIEW_ROUTES[url]))) as {
            loader: (args?: unknown) => Promise<Response>;
          };
          const result = await module.loader({ request: new Request(`http://localhost${url}`) });
          const html = await result.text();
          response.statusCode = 200;
          response.setHeader("Content-Type", "text/html; charset=utf-8");
          response.end(html);
          return;
        }

        if (url.startsWith("/appearance-preview/")) {
          // normalize + a prefix check, so a "../" in the URL cannot read outside the
          // generated asset directory.
          const base = join(appRoot, "public/appearance-preview");
          const file = normalize(join(appRoot, "public", url));
          if (!file.startsWith(base) || !existsSync(file) || !statSync(file).isFile()) {
            response.statusCode = 404;
            response.end("Not found");
            return;
          }

          response.statusCode = 200;
          response.setHeader("Content-Type", MIME[extname(file)] ?? "application/octet-stream");
          createReadStream(file).pipe(response);
          return;
        }

        next();
      });
    },
  };
}


