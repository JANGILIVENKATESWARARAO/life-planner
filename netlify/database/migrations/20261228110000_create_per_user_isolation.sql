-- New, empty per-user tables. This migration does not copy or alter the existing owner record.
-- Passwords and Identity sessions remain managed by Netlify Identity, not these tables.
CREATE SCHEMA IF NOT EXISTS planner_private;

CREATE TABLE planner_private.accounts (
  user_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  identity_subject text NOT NULL UNIQUE CHECK (length(identity_subject) BETWEEN 1 AND 200),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- This connection is for the planner sheet only. Calendar accounts remain separate.
-- Application code must verify Google's subject and encrypt credentials before inserting.
CREATE TABLE planner_private.sheet_google_connections (
  connection_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES planner_private.accounts(user_id) ON DELETE CASCADE,
  google_subject text NOT NULL CHECK (length(google_subject) BETWEEN 1 AND 255),
  oauth_client_ref text NOT NULL DEFAULT 'default' CHECK (length(oauth_client_ref) BETWEEN 1 AND 200),
  token_ciphertext bytea,
  token_nonce bytea,
  token_tag bytea,
  token_key_version integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id),
  UNIQUE (user_id, connection_id),
  CHECK (
    (token_ciphertext IS NULL AND token_nonce IS NULL AND token_tag IS NULL AND token_key_version IS NULL)
    OR
    (token_ciphertext IS NOT NULL AND octet_length(token_ciphertext) > 0
      AND token_nonce IS NOT NULL AND octet_length(token_nonce) = 12
      AND token_tag IS NOT NULL AND octet_length(token_tag) = 16
      AND token_key_version IS NOT NULL AND token_key_version > 0)
  )
);

-- There is at most one linked sheet per user and a sheet cannot be linked to two users.
-- The composite foreign key also prevents a link to another user's Google connection.
CREATE TABLE planner_private.sheet_links (
  user_id uuid PRIMARY KEY REFERENCES planner_private.accounts(user_id) ON DELETE CASCADE,
  connection_id uuid NOT NULL,
  spreadsheet_id text NOT NULL UNIQUE CHECK (spreadsheet_id ~ '^[A-Za-z0-9_-]{20,200}$'),
  link_version bigint NOT NULL DEFAULT 1 CHECK (link_version > 0),
  linked_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (user_id, connection_id)
    REFERENCES planner_private.sheet_google_connections(user_id, connection_id) ON DELETE CASCADE
);

CREATE TABLE planner_private.user_settings (
  user_id uuid PRIMARY KEY REFERENCES planner_private.accounts(user_id) ON DELETE CASCADE,
  google_client_id text NOT NULL DEFAULT '' CHECK (length(google_client_id) <= 255),
  microsoft jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(microsoft) = 'array'),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- OAuth state and session bindings are hashes only. Never put raw tokens in this table.
CREATE TABLE planner_private.setup_attempts (
  attempt_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES planner_private.accounts(user_id) ON DELETE CASCADE,
  state_digest bytea NOT NULL UNIQUE CHECK (octet_length(state_digest) = 32),
  session_digest bytea NOT NULL CHECK (octet_length(session_digest) = 32),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'exchanging', 'cancelled', 'completed')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at)
);
CREATE INDEX planner_setup_attempts_by_user ON planner_private.setup_attempts(user_id, status);
