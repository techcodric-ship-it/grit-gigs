-- Daily Match Drop. Idempotent; also applied at server startup (src/index.ts).

        CREATE TABLE IF NOT EXISTS daily_drop_entries (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          drop_date TEXT NOT NULL,
          offer TEXT NOT NULL,
          need TEXT NOT NULL,
          description TEXT,
          status TEXT NOT NULL DEFAULT 'QUEUED',
          is_priority BOOLEAN NOT NULL DEFAULT false,
          barter_request_id UUID REFERENCES barter_requests(id) ON DELETE SET NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE UNIQUE INDEX IF NOT EXISTS daily_drop_entries_user_date_unique ON daily_drop_entries(user_id, drop_date);
        CREATE INDEX IF NOT EXISTS idx_daily_drop_entries_date_status ON daily_drop_entries(drop_date, status);
        CREATE TABLE IF NOT EXISTS daily_drop_matches (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          drop_date TEXT NOT NULL,
          entry1_id UUID NOT NULL REFERENCES daily_drop_entries(id) ON DELETE CASCADE,
          entry2_id UUID NOT NULL REFERENCES daily_drop_entries(id) ON DELETE CASCADE,
          user1_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          user2_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          status TEXT NOT NULL DEFAULT 'REVEALED',
          accepted_by_user1 BOOLEAN NOT NULL DEFAULT false,
          accepted_by_user2 BOOLEAN NOT NULL DEFAULT false,
          revealed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          expires_at TIMESTAMPTZ NOT NULL,
          deadline_at TIMESTAMPTZ,
          barter_match_id UUID REFERENCES barter_matches(id) ON DELETE SET NULL,
          conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_daily_drop_matches_entry1 ON daily_drop_matches(entry1_id);
        CREATE INDEX IF NOT EXISTS idx_daily_drop_matches_entry2 ON daily_drop_matches(entry2_id);
        CREATE INDEX IF NOT EXISTS idx_daily_drop_matches_users ON daily_drop_matches(user1_id, user2_id);
      

ALTER TABLE daily_drop_entries ADD COLUMN IF NOT EXISTS description TEXT;
