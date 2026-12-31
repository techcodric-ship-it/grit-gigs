// Notifications must never show raw links. Legacy share text pasted into
// chat ("Barter by Ajith Kumar on Grit&Gigs https://…/explore.html?post=…")
// used to land verbatim in the notification body. Clean it to a label, and
// strip any other URL from notification text (the tap target is linkUrl).

const KIND_LABEL: Record<string, string> = {
  barter: "Shared a Barter post",
  gig: "Shared a Gig post",
  win: "Shared a Win post",
  tips: "Shared a Tips post",
  tip: "Shared a Tips post",
  clip: "Shared a clip",
  reel: "Shared a clip",
  project: "Shared a Project post",
  post: "Shared a post",
  profile: "Shared a profile",
};

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi;
const BARE_SITE_RE = /\b(?:[a-z0-9-]+\.)*gritandgigs\.in(?:\/[^\s<>"')\]]*)?/gi;
// "<Kind> by <Name> on Grit&Gigs" share boilerplate, with or without the URL.
const SHARE_BOILERPLATE_RE =
  /\b(Barter|Gig|Win|Tips?|Clip|Reel|Project|Post|Profile)\s+by\s+.+?\s+on\s+Grit&Gigs\b/gi;
const CHECK_BOILERPLATE_RE = /\bCheck this(?:\s+out)?\s+on\s+Grit&Gigs\b/gi;

function labelForUrl(url: string): string | null {
  const u = url.toLowerCase();
  if (!u.includes("gritandgigs")) return null;
  if (/profile/.test(u)) return "Shared a profile";
  if (/score|gritscore/.test(u)) return "Shared a GritScore card";
  if (/explore|feed|post/.test(u)) return "Shared a post";
  return "Shared a Grit&Gigs link";
}

const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
export function cleanNotificationText(input: unknown): string {
  let text = String(input ?? "").replace(/\s+/g, " ").trim();
  // Never show raw record IDs or "Rs" in notifications (brand-yellow-68).
  text = text.replace(UUID_RE, "").replace(/\bRs\.?\s*(?=[\d])/g, "\u20B9")
    .replace(/\s{2,}/g, " ").replace(/\s+([,.;:!?])/g, "$1").trim();
  if (!text) return text;

  let sharedLabel: string | null = null;
  text = text.replace(SHARE_BOILERPLATE_RE, (_m, kind: string) => {
    sharedLabel = KIND_LABEL[kind.toLowerCase()] ?? "Shared a post";
    return "";
  });
  text = text.replace(CHECK_BOILERPLATE_RE, () => {
    sharedLabel = sharedLabel ?? "Shared a post";
    return "";
  });

  text = text.replace(URL_RE, (url) => {
    sharedLabel = sharedLabel ?? labelForUrl(url);
    return "";
  });
  text = text.replace(BARE_SITE_RE, (url) => {
    sharedLabel = sharedLabel ?? labelForUrl(url);
    return "";
  });

  text = text.replace(/\s+/g, " ").replace(/^[\s:–—-]+|[\s:–—-]+$/g, "").trim();
  if (sharedLabel) return text ? `${sharedLabel}: ${text}` : sharedLabel;
  return text;
}

export function cleanNotificationRow<T extends { title?: unknown; message?: unknown }>(row: T): T {
  return {
    ...row,
    title: cleanNotificationText(row.title),
    message: cleanNotificationText(row.message),
  };
}
