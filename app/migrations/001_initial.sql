CREATE TABLE accounts (
  id bigint PRIMARY KEY, login text NOT NULL, email text
);
CREATE TABLE sessions (
  token_hash text PRIMARY KEY, account_id bigint NOT NULL REFERENCES accounts ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE repositories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id bigint NOT NULL REFERENCES accounts ON DELETE CASCADE,
  github_id bigint NOT NULL, installation_id bigint NOT NULL, full_name text NOT NULL,
  created_on date NOT NULL, public_id uuid UNIQUE,
  next_sync timestamptz NOT NULL DEFAULT now(), synced_at timestamptz,
  sync_error text, failures integer NOT NULL DEFAULT 0, star_page text DEFAULT 'initial',
  UNIQUE (account_id, github_id)
);
CREATE INDEX repositories_due ON repositories(next_sync);
CREATE INDEX repositories_installation ON repositories(installation_id, github_id);
CREATE TABLE traffic (
  repo_id uuid REFERENCES repositories ON DELETE CASCADE,
  day date, kind text CHECK (kind IN ('views', 'clones')),
  count integer NOT NULL CHECK (count >= 0), uniques integer NOT NULL CHECK (uniques >= 0),
  PRIMARY KEY (repo_id, day, kind)
);
CREATE TABLE rankings (
  repo_id uuid REFERENCES repositories ON DELETE CASCADE, day date, kind text,
  items jsonb NOT NULL, PRIMARY KEY (repo_id, kind, day)
);
CREATE TABLE release_downloads (
  repo_id uuid REFERENCES repositories ON DELETE CASCADE, day date, asset_id bigint,
  name text NOT NULL, downloads bigint NOT NULL, PRIMARY KEY (repo_id, day, asset_id)
);
CREATE TABLE stars (
  repo_id uuid REFERENCES repositories ON DELETE CASCADE, actor_id bigint,
  starred_at timestamptz, changed_at timestamptz NOT NULL, PRIMARY KEY (repo_id, actor_id)
);
CREATE INDEX stars_timeline ON stars(repo_id, starred_at);
CREATE TABLE conversations (
  repo_id uuid REFERENCES repositories ON DELETE CASCADE, kind text, number integer,
  opened_at timestamptz NOT NULL, response_at timestamptz,
  PRIMARY KEY (repo_id, kind, number)
);
CREATE INDEX conversations_timeline ON conversations(repo_id, opened_at);
CREATE TABLE deliveries (id text PRIMARY KEY, received_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE activity (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  repo_id uuid NOT NULL REFERENCES repositories ON DELETE CASCADE,
  kind text NOT NULL, action text NOT NULL, occurred_at timestamptz NOT NULL
);
CREATE INDEX activity_repo ON activity(repo_id, id DESC);
CREATE TABLE benchmarks (
  month date, age_band text, popularity text, sample_size integer NOT NULL,
  median_stars double precision NOT NULL, PRIMARY KEY (month, age_band, popularity)
);
CREATE TABLE alerts (
  repo_id uuid REFERENCES repositories ON DELETE CASCADE, day date, kind text,
  message text NOT NULL, email_sent_at timestamptz, push_sent_at timestamptz,
  PRIMARY KEY (repo_id, day, kind)
);
CREATE TABLE devices (
  token text PRIMARY KEY, account_id bigint NOT NULL REFERENCES accounts ON DELETE CASCADE
);
