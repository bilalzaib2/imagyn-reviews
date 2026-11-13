import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { isLocalDatabaseUrl } from "../../scripts/dev-migrate-guard.mjs";

// The guard decides whether a dev session may run `prisma migrate deploy`. A wrong "yes" here
// migrates production, so every ambiguous case must come out as "no".
describe("dev migrate guard", () => {
  it.each([
    "postgresql://postgres:postgres@localhost:5432/imagyn",
    "postgresql://postgres:postgres@127.0.0.1:5432/imagyn",
    "postgresql://postgres:postgres@[::1]:5432/imagyn",
    "postgresql://postgres:postgres@db.localhost:5432/imagyn",
    "postgresql://postgres:postgres@host.docker.internal:5432/imagyn",
  ])("allows a database on this machine: %s", (url) => {
    expect(isLocalDatabaseUrl(url)).toBe(true);
  });

  it.each([
    "postgresql://postgres:secret@postgres.railway.internal:5432/railway",
    "postgresql://postgres:secret@monorail.proxy.rlwy.net:41234/railway",
    "postgresql://postgres:secret@localhost.example.com:5432/imagyn",
    "postgresql://postgres:secret@10.0.0.12:5432/imagyn",
    "not a url",
    "",
    undefined,
  ])("refuses anything else: %s", (url) => {
    expect(isLocalDatabaseUrl(url)).toBe(false);
  });

  it("is what the dev command actually runs, with no unguarded migrate left beside it", () => {
    const toml = readFileSync("shopify.web.toml", "utf8");

    expect(toml).toContain("node scripts/dev-migrate-guard.mjs");
    expect(toml).not.toMatch(/dev\s*=\s*".*prisma migrate deploy/);
  });
});
