// Community barter lifecycle events land in the two parties' chat as system
// cards. The client (public/assets/messages.js parseBarterSystemMessage)
// recognises ONLY exact anchored templates, so every builder below must
// stay byte-compatible with that parser — messages-system.test.ts pins it.
// Pure module (no DB import) so tests can exercise the builders directly.

export function deliverSystemText(opts: {
  note?: string | null;
  link?: string | null;
  fileCount?: number;
  redelivered?: boolean;
}): string {
  const head = opts.redelivered ? "📦 *Project Re-delivered!*" : "📦 *Project Delivered!*";
  const note = (opts.note || "").trim()
    || (opts.fileCount ? `Delivered with ${opts.fileCount} file${opts.fileCount === 1 ? "" : "s"} — open Orders to view.` : "No description provided.");
  return `${head}\n\n${note}${opts.link ? `\n\n🔗 Deliverable: ${opts.link}` : ""}\n\n_Please review the delivery and respond._`;
}

export function revisionSystemText(note?: string | null): string {
  const body = (note || "").trim() || "The other side has requested a revision. Please check the order for details.";
  return `🔄 *Revision Requested*\n\n${body}\n\n_Please submit the revised work when ready._`;
}

export function completeSystemText(): string {
  // Word-joiner marked classic-exchange template the parser recognises.
  return "\u2060\u2060\u2060Exchange completed! Leave a review for your partner.";
}

export function cancelSystemText(): string {
  return "🚫 Exchange cancelled.";
}

export function disputeSystemText(reason?: string | null): string {
  const body = (reason || "").trim().slice(0, 500);
  return body ? `⚖️ Dispute raised: ${body}` : "⚖️ Dispute raised. Our team will review it shortly.";
}

