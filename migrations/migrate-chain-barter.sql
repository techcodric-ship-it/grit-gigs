-- Chain Barter + Client Unlock (mirrors ensureChainDb in src/routes/chain.ts)
CREATE TABLE IF NOT EXISTS chain_barters (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        status TEXT NOT NULL DEFAULT 'PROPOSED',
        created_by_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        completed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS chain_members (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        chain_id UUID NOT NULL REFERENCES chain_barters(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        request_id UUID NOT NULL REFERENCES barter_requests(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        gives_skill TEXT NOT NULL,
        receives_skill TEXT NOT NULL,
        invite_status TEXT NOT NULL DEFAULT 'PENDING',
        delivered BOOLEAN NOT NULL DEFAULT FALSE,
        delivery_note TEXT, delivery_link TEXT, delivered_at TIMESTAMPTZ,
        delivery_accepted BOOLEAN NOT NULL DEFAULT FALSE,
        revision_requested BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(chain_id, user_id)
      );
      CREATE TABLE IF NOT EXISTS chain_reviews (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        chain_id UUID NOT NULL REFERENCES chain_barters(id) ON DELETE CASCADE,
        reviewer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        reviewee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        rating INTEGER NOT NULL, review TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(chain_id, reviewer_id)
      );
      CREATE TABLE IF NOT EXISTS client_work (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        client_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL, skill TEXT NOT NULL, description TEXT NOT NULL,
        budget_inr INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'OPEN',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS client_intros (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        work_id UUID NOT NULL REFERENCES client_work(id) ON DELETE CASCADE,
        freelancer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        client_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
        amount_inr INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'INTRO',
        delivery_note TEXT, delivery_link TEXT, delivered_at TIMESTAMPTZ, released_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(work_id, freelancer_id)
      );
