-- Grit&Gigs PULSE tables (also auto-created on first API use)

CREATE TABLE IF NOT EXISTS pulse_communities (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS pulse_community_members (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), community_slug TEXT NOT NULL, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(community_slug,user_id));
CREATE TABLE IF NOT EXISTS pulse_posts (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), community_slug TEXT NOT NULL, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL DEFAULT 'POST', title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', flair TEXT, media JSONB NOT NULL DEFAULT '[]', poll JSONB, like_count INT NOT NULL DEFAULT 0, vote_score INT NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'ACTIVE', created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS pulse_post_votes (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), post_id UUID NOT NULL REFERENCES pulse_posts(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, value INT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(post_id,user_id));
CREATE TABLE IF NOT EXISTS pulse_post_likes (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), post_id UUID NOT NULL REFERENCES pulse_posts(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(post_id,user_id));
CREATE TABLE IF NOT EXISTS pulse_comments (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), post_id UUID NOT NULL REFERENCES pulse_posts(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, parent_id UUID, content TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS pulse_missions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), business_user_id UUID REFERENCES users(id) ON DELETE SET NULL, business_name TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT 'research', reward_inr INT NOT NULL, slots INT NOT NULL DEFAULT 1, slots_filled INT NOT NULL DEFAULT 0, location TEXT NOT NULL DEFAULT 'Online', deadline TIMESTAMPTZ, status TEXT NOT NULL DEFAULT 'OPEN', created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS pulse_submissions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), mission_id UUID NOT NULL REFERENCES pulse_missions(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, status TEXT NOT NULL DEFAULT 'ACCEPTED', evidence JSONB NOT NULL DEFAULT '{}', review_note TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(mission_id,user_id));
CREATE TABLE IF NOT EXISTS pulse_campaigns (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), business_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, mission_id UUID REFERENCES pulse_missions(id) ON DELETE SET NULL, name TEXT NOT NULL, budget_inr REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'ACTIVE', created_at TIMESTAMPTZ NOT NULL DEFAULT now());
-- No seeded communities: every community is created by a real user.

CREATE TABLE IF NOT EXISTS pulse_messages (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, body TEXT NOT NULL, read_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
ALTER TABLE pulse_messages ADD COLUMN IF NOT EXISTS reply_to_id UUID REFERENCES pulse_messages(id) ON DELETE SET NULL;
ALTER TABLE pulse_messages ADD COLUMN IF NOT EXISTS attachment JSONB;
ALTER TABLE pulse_messages ADD COLUMN IF NOT EXISTS forwarded BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS pulse_message_reactions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), message_id UUID NOT NULL REFERENCES pulse_messages(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, reaction TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(message_id,user_id));
CREATE INDEX IF NOT EXISTS pulse_message_reactions_message_idx ON pulse_message_reactions(message_id);
CREATE TABLE IF NOT EXISTS pulse_settings (user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, prefs JSONB NOT NULL DEFAULT '{}', updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS pulse_payments (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), campaign_id UUID REFERENCES pulse_campaigns(id) ON DELETE CASCADE, mission_id UUID REFERENCES pulse_missions(id) ON DELETE CASCADE, business_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, amount_inr REAL NOT NULL, method TEXT NOT NULL, gateway_order_id TEXT, gateway_payment_id TEXT, status TEXT NOT NULL DEFAULT 'PENDING', created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
ALTER TABLE pulse_missions ADD COLUMN IF NOT EXISTS escrow_inr REAL NOT NULL DEFAULT 0;
ALTER TABLE pulse_missions ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'UNPAID';
ALTER TABLE pulse_campaigns ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'UNPAID';

-- PULSE expansion: ledger, social, business, moderation, polls, uploads

ALTER TABLE pulse_communities ADD COLUMN IF NOT EXISTS creator_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE pulse_communities ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE pulse_communities ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT '';
ALTER TABLE pulse_communities ADD COLUMN IF NOT EXISTS city TEXT;
ALTER TABLE pulse_communities ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE pulse_communities ADD COLUMN IF NOT EXISTS banner_url TEXT;
CREATE INDEX IF NOT EXISTS pulse_communities_city_idx ON pulse_communities(lower(city));
ALTER TABLE pulse_posts ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE pulse_missions ADD COLUMN IF NOT EXISTS min_grit_score INT NOT NULL DEFAULT 0;
ALTER TABLE pulse_missions ADD COLUMN IF NOT EXISTS campaign_type TEXT NOT NULL DEFAULT 'Online';
ALTER TABLE pulse_missions ADD COLUMN IF NOT EXISTS type_config JSONB NOT NULL DEFAULT '{}';
ALTER TABLE pulse_missions ADD COLUMN IF NOT EXISTS cover_url TEXT;
ALTER TABLE pulse_campaigns ADD COLUMN IF NOT EXISTS business_profile_id UUID;
ALTER TABLE pulse_campaigns ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;
ALTER TABLE pulse_campaigns ADD COLUMN IF NOT EXISTS refunded_inr REAL NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS pulse_ledger (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID REFERENCES users(id) ON DELETE SET NULL, campaign_id UUID, mission_id UUID, submission_id UUID, kind TEXT NOT NULL, amount_inr REAL NOT NULL, method TEXT, reference TEXT, note TEXT, metadata JSONB NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS pulse_ledger_user_idx ON pulse_ledger(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS pulse_ledger_campaign_idx ON pulse_ledger(campaign_id, created_at DESC);
CREATE TABLE IF NOT EXISTS pulse_follows (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), follower_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, followee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(follower_id,followee_id), CHECK(follower_id<>followee_id));
ALTER TABLE pulse_follows ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ACCEPTED';
ALTER TABLE pulse_follows ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE pulse_follows ADD COLUMN IF NOT EXISTS responded_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS pulse_follows_followee_status_idx ON pulse_follows(followee_id,status);
CREATE INDEX IF NOT EXISTS pulse_follows_follower_status_idx ON pulse_follows(follower_id,status);
CREATE TABLE IF NOT EXISTS pulse_saves (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, post_id UUID NOT NULL REFERENCES pulse_posts(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(user_id,post_id));
CREATE TABLE IF NOT EXISTS pulse_reports (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, target_type TEXT NOT NULL, target_id TEXT NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'OPEN', resolution TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), resolved_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS pulse_disputes (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), submission_id UUID NOT NULL REFERENCES pulse_submissions(id) ON DELETE CASCADE, raised_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'OPEN', resolution TEXT, refund_inr REAL NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), resolved_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS pulse_business_profiles (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), owner_user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE, brand_name TEXT NOT NULL, brand_name_lower TEXT NOT NULL UNIQUE, description TEXT NOT NULL DEFAULT '', website TEXT, city TEXT, logo_url TEXT, verification_status TEXT NOT NULL DEFAULT 'PENDING', created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS pulse_business_team (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), business_profile_id UUID NOT NULL REFERENCES pulse_business_profiles(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, role TEXT NOT NULL DEFAULT 'MEMBER', created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(business_profile_id,user_id));
CREATE TABLE IF NOT EXISTS pulse_business_team_invites (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), business_profile_id UUID NOT NULL REFERENCES pulse_business_profiles(id) ON DELETE CASCADE, email TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'MEMBER', token_hash TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'PENDING', invited_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, accepted_user_id UUID REFERENCES users(id) ON DELETE SET NULL, expires_at TIMESTAMPTZ NOT NULL, last_sent_at TIMESTAMPTZ, responded_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS pulse_team_invites_pending_uidx ON pulse_business_team_invites(business_profile_id,lower(email)) WHERE status='PENDING';
CREATE INDEX IF NOT EXISTS pulse_team_invites_business_status_idx ON pulse_business_team_invites(business_profile_id,status,expires_at);
CREATE INDEX IF NOT EXISTS pulse_team_invites_email_status_idx ON pulse_business_team_invites(lower(email),status);
CREATE TABLE IF NOT EXISTS pulse_subscriptions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), business_profile_id UUID REFERENCES pulse_business_profiles(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, plan TEXT NOT NULL, amount_inr REAL NOT NULL, status TEXT NOT NULL DEFAULT 'ACTIVE', starts_at TIMESTAMPTZ NOT NULL DEFAULT now(), expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS pulse_audit_logs (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL, action TEXT NOT NULL, target_type TEXT, target_id TEXT, detail JSONB NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS pulse_audit_created_idx ON pulse_audit_logs(created_at DESC);
CREATE TABLE IF NOT EXISTS pulse_poll_votes (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), post_id UUID NOT NULL REFERENCES pulse_posts(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, option_index INT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(post_id,user_id));
CREATE TABLE IF NOT EXISTS pulse_uploads (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, original_name TEXT NOT NULL, stored_name TEXT NOT NULL, mime_type TEXT NOT NULL, size_bytes INT NOT NULL DEFAULT 0, purpose TEXT NOT NULL DEFAULT 'media', created_at TIMESTAMPTZ NOT NULL DEFAULT now());

-- Zip-UI screens: saved missions/communities + indexes for tab/filter queries
CREATE TABLE IF NOT EXISTS pulse_saved_missions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, mission_id UUID NOT NULL REFERENCES pulse_missions(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(user_id,mission_id));
CREATE TABLE IF NOT EXISTS pulse_saved_communities (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, community_slug TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(user_id,community_slug));
CREATE INDEX IF NOT EXISTS pulse_posts_status_kind_created_idx ON pulse_posts(status,kind,created_at DESC);
CREATE INDEX IF NOT EXISTS pulse_submissions_user_status_idx ON pulse_submissions(user_id,status);
CREATE INDEX IF NOT EXISTS pulse_missions_status_category_idx ON pulse_missions(status,category);
CREATE INDEX IF NOT EXISTS pulse_messages_pair_created_idx ON pulse_messages(sender_id,recipient_id,created_at DESC);
CREATE INDEX IF NOT EXISTS pulse_members_user_idx ON pulse_community_members(user_id);
CREATE TABLE IF NOT EXISTS pulse_community_join_requests (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), community_slug TEXT NOT NULL, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, status TEXT NOT NULL DEFAULT 'PENDING', requested_at TIMESTAMPTZ NOT NULL DEFAULT now(), responded_at TIMESTAMPTZ, responded_by UUID REFERENCES users(id) ON DELETE SET NULL, UNIQUE(community_slug,user_id));
CREATE INDEX IF NOT EXISTS pulse_hub_join_requests_slug_status_idx ON pulse_community_join_requests(community_slug,status,requested_at DESC);
CREATE INDEX IF NOT EXISTS pulse_hub_join_requests_user_status_idx ON pulse_community_join_requests(user_id,status);

-- Communities are user-created only. Remove the exact placeholder rows that
-- earlier builds seeded (creator_id IS NULL + exact slug/name/title/description),
-- so a real community a user later creates with a similar name is never touched.
WITH seed(slug,name,title,description) AS (VALUES
  ('chennai','r/chennai','Chennai','Local prices, places, transport and real city information.'),
  ('freelancers','r/freelancersindia','Freelancers India','Clients, portfolio proof, pricing and honest work stories.'),
  ('students','r/studentsindia','Students India','Courses, internships, campus life and earning skills.'),
  ('startups','r/indianstartups','Indian Startups','Founder lessons, product feedback and market research.'),
  ('shopping','r/dealsindia','Deals India','Verified prices and availability from people on the ground.')),
target AS (
  SELECT c.slug FROM pulse_communities c JOIN seed s
    ON c.slug=s.slug AND c.name=s.name AND c.title=s.title AND c.description=s.description
   WHERE c.creator_id IS NULL),
removed_saves AS (
  DELETE FROM pulse_saved_communities WHERE community_slug IN (SELECT slug FROM target) RETURNING 1),
removed_join_requests AS (
  DELETE FROM pulse_community_join_requests WHERE community_slug IN (SELECT slug FROM target) RETURNING 1),
removed_members AS (
  DELETE FROM pulse_community_members WHERE community_slug IN (SELECT slug FROM target) RETURNING 1),
removed_posts AS (
  UPDATE pulse_posts SET status='REMOVED'
   WHERE community_slug IN (SELECT slug FROM target) AND status='ACTIVE' RETURNING 1)
DELETE FROM pulse_communities WHERE slug IN (SELECT slug FROM target);

-- Fresh start requested 2026-12-31: no fake/test platform data and every
-- wallet starts again at Rs 0. This is deliberately one-time (marker row +
-- advisory lock): later deploys/API calls must never erase real earnings.
-- Real user accounts/profiles/auth, legacy barter/GritScore proof and PULSE
-- settings are preserved. PULSE activity/content, business/mission/payment
-- records, wallet history/withdrawals/transactions, exact legacy seed posts
-- and demo+@example.invalid accounts are cleared.
CREATE TABLE IF NOT EXISTS pulse_platform_resets (
  id TEXT PRIMARY KEY,
  summary JSONB NOT NULL DEFAULT '{}',
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS freelance_wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  bonus_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_earned NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_spent NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_withdrawn NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE freelance_wallets ADD COLUMN IF NOT EXISTS bonus_balance NUMERIC(12,2) DEFAULT 0 NOT NULL;
ALTER TABLE freelance_wallets ADD COLUMN IF NOT EXISTS total_earned NUMERIC(12,2) DEFAULT 0 NOT NULL;
ALTER TABLE freelance_wallets ADD COLUMN IF NOT EXISTS total_spent NUMERIC(12,2) DEFAULT 0 NOT NULL;
ALTER TABLE freelance_wallets ADD COLUMN IF NOT EXISTS total_withdrawn NUMERIC(12,2) DEFAULT 0 NOT NULL;
ALTER TABLE freelance_wallets ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now() NOT NULL;
DO $$
DECLARE
  summary JSONB;
  wallet_balance_before NUMERIC := 0;
  wallet_rows_before BIGINT := 0;
  withdrawal_rows_before BIGINT := 0;
  transaction_rows_before BIGINT := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('gritgigs-pulse-fresh-start-2026-12-31'));
  IF EXISTS (SELECT 1 FROM pulse_platform_resets WHERE id='pulse-fresh-start-2026-12-31') THEN
    RETURN;
  END IF;

  SELECT COALESCE(SUM(balance),0), COUNT(*) INTO wallet_balance_before, wallet_rows_before
    FROM freelance_wallets;
  IF to_regclass('public.withdrawal_requests') IS NOT NULL THEN
    EXECUTE 'SELECT COUNT(*) FROM withdrawal_requests' INTO withdrawal_rows_before;
  END IF;
  IF to_regclass('public.transactions') IS NOT NULL THEN
    EXECUTE 'SELECT COUNT(*) FROM transactions' INTO transaction_rows_before;
  END IF;

  summary := jsonb_build_object(
    'real_users_preserved', (SELECT COUNT(*) FROM users WHERE email NOT LIKE 'demo+%@example.invalid'),
    'demo_users_cleared', (SELECT COUNT(*) FROM users WHERE email LIKE 'demo+%@example.invalid'),
    'communities_cleared', (SELECT COUNT(*) FROM pulse_communities),
    'posts_cleared', (SELECT COUNT(*) FROM pulse_posts),
    'missions_cleared', (SELECT COUNT(*) FROM pulse_missions),
    'campaigns_cleared', (SELECT COUNT(*) FROM pulse_campaigns),
    'pulse_ledger_cleared', (SELECT COUNT(*) FROM pulse_ledger),
    'wallet_rows_before', wallet_rows_before,
    'wallet_balance_before', wallet_balance_before,
    'withdrawals_cleared', withdrawal_rows_before,
    'transactions_cleared', transaction_rows_before,
    'preserved', 'real users, profiles, auth, legacy barter/GritScore proof, PULSE settings'
  );

  -- Exact starter posts from scripts/seed-community.ts (fake wins, prices,
  -- likes and comments attributed to the earliest real users), plus demo
  -- marketplace posts. A real post with different text is never touched.
  IF to_regclass('public.community_posts') IS NOT NULL THEN
    EXECUTE $seed$
      DELETE FROM community_posts WHERE content IN (
        'Just closed my first ₹15,000 freelance logo project. 3 days of work, 1 happy client. If I can do it from my hostel room, so can you.',
        'Logo + full brand kit for small businesses. 3 revisions, PNG + SVG + social media pack. DM to order.',
        'I can teach spoken English and interview practice if you teach me Excel + Google Sheets for my gig work. 2 sessions, fully remote.',
        'Biggest lesson after 6 months of gig work: never send your deliverable before payment. Escrow or upfront 50%. Saved me from 3 deadbeat clients already.',
        'Cleared a full day of gig deliveries this week. ₹2,100 in one day. Not much, but it is mine. Building steady.',
        'Content writing for websites + Instagram. ₹999 per blog post, SEO friendly, unlimited small edits. 3 days delivery.',
        'Took a small loan to buy a second-hand laptop just for gig work. 2 months later, it has already paid itself off. Invest in your own hustle first.'
      ) OR user_id IN (SELECT id FROM users WHERE email LIKE 'demo+%@example.invalid')
    $seed$;
  END IF;
  IF to_regclass('public.barter_matches') IS NOT NULL THEN
    EXECUTE $seed$
      DELETE FROM barter_matches
       WHERE user1_id IN (SELECT id FROM users WHERE email LIKE 'demo+%@example.invalid')
          OR user2_id IN (SELECT id FROM users WHERE email LIKE 'demo+%@example.invalid')
    $seed$;
  END IF;

  -- Clear all pre-launch PULSE activity in foreign-key order. Settings stay,
  -- so a real user's preferences/UPI choice are not lost in the fresh start.
  DELETE FROM pulse_disputes;
  DELETE FROM pulse_reports;
  DELETE FROM pulse_poll_votes;
  DELETE FROM pulse_saves;
  DELETE FROM pulse_post_likes;
  DELETE FROM pulse_post_votes;
  DELETE FROM pulse_comments;
  DELETE FROM pulse_saved_missions;
  DELETE FROM pulse_submissions;
  DELETE FROM pulse_payments;
  DELETE FROM pulse_campaigns;
  DELETE FROM pulse_missions;
  DELETE FROM pulse_posts;
  DELETE FROM pulse_saved_communities;
  DELETE FROM pulse_community_join_requests;
  DELETE FROM pulse_community_members;
  DELETE FROM pulse_communities;
  DELETE FROM pulse_messages;
  DELETE FROM pulse_follows;
  DELETE FROM pulse_subscriptions;
  DELETE FROM pulse_business_team_invites;
  DELETE FROM pulse_business_team;
  DELETE FROM pulse_business_profiles;
  DELETE FROM pulse_uploads;
  DELETE FROM pulse_ledger;
  DELETE FROM pulse_audit_logs;

  IF to_regclass('public.notifications') IS NOT NULL THEN
    EXECUTE 'DELETE FROM notifications WHERE left(type,6)=''PULSE_''';
  END IF;
  IF to_regclass('public.withdrawal_requests') IS NOT NULL THEN
    EXECUTE 'DELETE FROM withdrawal_requests';
  END IF;
  IF to_regclass('public.transactions') IS NOT NULL THEN
    EXECUTE 'DELETE FROM transactions';
  END IF;

  -- Only fabricated demo accounts are removed; every real user stays.
  DELETE FROM users WHERE email LIKE 'demo+%@example.invalid';

  -- Every remaining real user gets an explicit Rs 0 wallet.
  UPDATE freelance_wallets
     SET balance=0, bonus_balance=0, total_earned=0, total_spent=0,
         total_withdrawn=0, updated_at=now();
  INSERT INTO freelance_wallets
    (user_id,balance,bonus_balance,total_earned,total_spent,total_withdrawn,updated_at)
  SELECT u.id,0,0,0,0,0,now() FROM users u
   WHERE NOT EXISTS (SELECT 1 FROM freelance_wallets w WHERE w.user_id=u.id);

  INSERT INTO pulse_audit_logs (actor_user_id,action,target_type,target_id,detail)
  VALUES (NULL,'FRESH_START','platform','pulse-fresh-start-2026-12-31',summary);
  INSERT INTO pulse_platform_resets (id,summary)
  VALUES ('pulse-fresh-start-2026-12-31',summary);
END $$;

-- Wallet-first split campaign payments (brand-yellow-53): wallet portion
-- already debited into escrow while the Razorpay shortfall is pending.
ALTER TABLE pulse_campaigns ADD COLUMN IF NOT EXISTS wallet_reserved_inr REAL NOT NULL DEFAULT 0;
DELETE FROM pulse_payments a USING pulse_payments b
 WHERE a.campaign_id=b.campaign_id AND a.method='razorpay' AND b.method='razorpay'
   AND a.status='PENDING' AND b.status='PENDING' AND a.created_at<b.created_at;
CREATE UNIQUE INDEX IF NOT EXISTS pulse_payments_one_pending_razorpay_idx
  ON pulse_payments(campaign_id) WHERE method='razorpay' AND status='PENDING';
-- PULSE Campaign Service Fee (brand-lime-101): tiered by total reward budget
-- + owner plan, charged on top to the owner, snapshotted per campaign.
ALTER TABLE pulse_campaigns ADD COLUMN IF NOT EXISTS platform_fee_pct REAL;
ALTER TABLE pulse_campaigns ALTER COLUMN platform_fee_pct TYPE REAL;
ALTER TABLE pulse_campaigns ADD COLUMN IF NOT EXISTS platform_fee_inr REAL NOT NULL DEFAULT 0;
ALTER TABLE pulse_campaigns ADD COLUMN IF NOT EXISTS platform_fee_plan TEXT;
CREATE TABLE IF NOT EXISTS pulse_platform_settings (key TEXT PRIMARY KEY, value JSONB NOT NULL DEFAULT '{}', updated_by UUID REFERENCES users(id) ON DELETE SET NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
