// CORS allowlist. Default: the platform's own origins + localhost dev.
// CORS_ORIGIN (comma-separated) extends the list; it never re-opens the
// old "reflect any origin with credentials" behaviour. Requests with no
// Origin header (same-origin navigation, webhooks, curl) are unaffected —
// CORS only governs browser cross-origin reads.
const DEFAULT_ORIGINS = [
  "https://www.gritandgigs.in",
  "https://gritandgigs.in",
  "http://localhost:3000",
  "http://localhost:5173",
  "http://localhost:8080",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:8080",
];

export function allowedCorsOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const extra = (env.CORS_ORIGIN ?? "")
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean);
  return [...new Set([...DEFAULT_ORIGINS, ...extra])];
}

export function isAllowedCorsOrigin(
  origin: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (!origin) return true; // non-browser / same-origin request
  return allowedCorsOrigins(env).includes(origin.replace(/\/$/, ""));
}

/** cors-package / socket.io compatible origin option. */
export function corsOriginOption(env: NodeJS.ProcessEnv = process.env) {
  return (
    origin: string | undefined,
    callback: (err: Error | null, allow?: boolean) => void,
  ): void => {
    // Disallowed origins simply get no CORS headers (browser blocks the
    // read); never throw, so the request itself is not errored server-side.
    callback(null, isAllowedCorsOrigin(origin, env));
  };
}
