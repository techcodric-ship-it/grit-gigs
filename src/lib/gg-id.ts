/** Public unique GG ID shown on every profile: G&G-XXXXXXXX derived
 *  deterministically from the user UUID (same format admin already used),
 *  so it is stable, unique per account and searchable. */
export function ggId(id: string): string {
  return "G&G-" + String(id || "").replace(/-/g, "").slice(0, 8).toUpperCase();
}

/** SQL expression producing the same GG ID for a uuid column. */
export function ggIdSql(col: string): string {
  return `'G&G-' || upper(substr(replace(${col}::text,'-',''),1,8))`;
}

/** Normalise a search query that may be a GG ID (G&G-AB12, GG-AB12, AB12). */
export function ggIdSearchTerm(q: string): string {
  return String(q || "").trim().toLowerCase().replace(/^g&g-?/, "").replace(/^gg-/, "");
}
