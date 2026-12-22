-- Barter flow fixes. Idempotent; run outside a transaction block
-- (ALTER TYPE ... ADD VALUE cannot run inside one).
ALTER TYPE community_order_status ADD VALUE IF NOT EXISTS 'REJECTED';
-- One classic barter review per (match, reviewer). Fails if duplicate rows
-- already exist — dedupe first in that case.
CREATE UNIQUE INDEX IF NOT EXISTS barter_reviews_match_reviewer_unique
  ON barter_reviews (match_id, reviewer_id);
