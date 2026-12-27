export const NEWEST_3_LIMIT = 3;
export type AdminEmailSegment = "all" | "no-kyc" | "newest-3";
export function parseAdminEmailSegment(filter: unknown): AdminEmailSegment {
  if (filter === "no-kyc") return "no-kyc";
  if (filter === "newest-3") return "newest-3";
  return "all";
}
export function capAdminEmailRecipients(segment: AdminEmailSegment, emails: string[]): string[] {
  const unique = [...new Set(emails.map(e => e.trim().toLowerCase()).filter(Boolean))];
  return segment === "newest-3" ? unique.slice(0, NEWEST_3_LIMIT) : unique;
}
