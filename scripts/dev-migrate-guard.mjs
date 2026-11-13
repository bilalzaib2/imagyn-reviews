// Runs `prisma migrate deploy` for a dev session ONLY when DATABASE_URL points at this machine.
//
// shopify.web.toml used to run `npx prisma migrate deploy` unconditionally before every
// `shopify app dev`. This project's DATABASE_URL is production unless proven otherwise (see
// DATABASE_SAFETY.md), so starting a dev session with a pending migration on the branch
// applied that migration to production. Nothing announced it and nothing asked.
//
// Now a remote database is left alone: the dev server still starts, the migration is skipped,
// and the reason is printed. Applying a migration to a remote database is a deliberate act
// with its own approval and backup steps, not a side effect of `npm run dev`.
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "host.docker.internal"]);

/** True only for a URL that parses and whose host is this machine. Anything unparseable or
 *  missing counts as NOT local: when in doubt, do not migrate. */
export function isLocalDatabaseUrl(databaseUrl) {
  if (!databaseUrl) return false;

  try {
    const { hostname } = new URL(databaseUrl);
    return LOCAL_HOSTS.has(hostname) || hostname.endsWith(".localhost");
  } catch {
    return false;
  }
}

function main() {
  const databaseUrl = process.env.DATABASE_URL;

  if (!isLocalDatabaseUrl(databaseUrl)) {
    console.warn(
      [
        "",
        "[dev-migrate-guard] Skipping `prisma migrate deploy`.",
        "[dev-migrate-guard] DATABASE_URL is not a local database, and a dev session must never migrate a remote one.",
        "[dev-migrate-guard] To apply migrations to a remote database, follow DATABASE_SAFETY.md.",
        "",
      ].join("\n"),
    );
    return 0;
  }

  const result = spawnSync("npx", ["prisma", "migrate", "deploy"], { stdio: "inherit" });
  return result.status ?? 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  process.exit(main());
}
