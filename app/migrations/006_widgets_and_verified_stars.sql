CREATE TABLE widget_snapshots (
  key text PRIMARY KEY,
  card jsonb,
  checked_at timestamptz,
  next_refresh timestamptz NOT NULL DEFAULT now(),
  lease uuid,
  missing boolean NOT NULL DEFAULT false
);
CREATE INDEX widget_snapshot_expiry ON widget_snapshots(next_refresh);

CREATE TABLE widget_http_cache (
  path text PRIMARY KEY,
  etag text,
  body jsonb NOT NULL,
  next_page boolean NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX widget_http_expiry ON widget_http_cache(checked_at);

CREATE TABLE widget_requests (requested_at timestamptz NOT NULL DEFAULT now(), repo text NOT NULL);
CREATE INDEX widget_request_time ON widget_requests(requested_at);
CREATE TABLE widget_backoff (slot boolean PRIMARY KEY DEFAULT true CHECK(slot), until_at timestamptz NOT NULL);

CREATE TABLE verified_stars (
  repo_id uuid PRIMARY KEY REFERENCES repositories(id) ON DELETE CASCADE,
  generation uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  next_scan timestamptz NOT NULL DEFAULT now(),
  scan_lease uuid,
  report jsonb,
  status text NOT NULL DEFAULT 'pending'
);
CREATE INDEX verified_stars_due ON verified_stars(next_scan);

CREATE FUNCTION revoke_verified_stars_on_repo_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT NEW.available OR NEW.installation_id <> OLD.installation_id OR NEW.full_name <> OLD.full_name THEN
    DELETE FROM verified_stars WHERE repo_id=NEW.id;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER revoke_verified_stars_on_repo_change AFTER UPDATE OF available,installation_id,full_name
ON repositories FOR EACH ROW EXECUTE FUNCTION revoke_verified_stars_on_repo_change();
