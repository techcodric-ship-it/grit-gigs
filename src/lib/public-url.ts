/**
 * Normalize a user-submitted public web link to https.
 *
 * Accepted: example.in, www.example.com/path, http://example.co.in,
 * https://sub.example.org/path?q=1, //example.dev/path — any public TLD.
 * Rejected: non-web schemes (javascript:, data:, ftp:, mailto:), embedded
 * credentials, IP literals, localhost/private/internal hostnames and
 * non-default ports. PULSE links are opened in the browser and may be
 * checked server-side later, so this doubles as the SSRF guard: nothing
 * that can point at a private/local endpoint is ever stored.
 */
const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa", ".invalid"];
const BLOCKED_HOSTS = new Set(["localhost", "metadata.google.internal", "instance-data"]);

export function normalizePublicUrl(v: unknown, maxLength = 500): string | null {
  if (typeof v !== "string") return null;
  const raw = v.trim();
  if (!raw || raw.length > maxLength) return null;
  if (/[\s\\\u0000-\u001f\u007f]/.test(raw)) return null;

  let candidate: string;
  if (raw.startsWith("//")) candidate = "https:" + raw;
  else if (/^https?:\/\//i.test(raw)) candidate = raw.replace(/^https?/i, "https");
  // A bare host:port (example.com:8080) is not a scheme; anything else with
  // a scheme-like prefix (javascript:, data:, ftp://, mailto:) is rejected.
  else if (/^[a-z][a-z0-9+.-]*:/i.test(raw) &&
    !/^[a-z0-9-]+(\.[a-z0-9-]+)+:\d+(?:[/?#]|$)/i.test(raw)) return null;
  else candidate = "https://" + raw;

  let url: URL;
  try { url = new URL(candidate); } catch { return null; }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (url.port && url.port !== "80" && url.port !== "443") return null;
  url.port = "";

  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || host.length > 253) return null;
  if (BLOCKED_HOSTS.has(host) || BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) return null;
  const labels = host.split(".");
  if (labels.length < 2) return null; // need a dot: example.in, not "example"
  for (const label of labels) {
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) return null;
  }
  const tld = labels[labels.length - 1];
  // Any real TLD (.in, .com, .co.in, .dev, .museum, punycode xn--…), but
  // never a numeric last label — that is an IP literal, not a domain.
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(tld)) return null;
  url.hostname = host;
  return url.href;
}

export function isPublicUrl(v: unknown): boolean {
  return normalizePublicUrl(v) !== null;
}
