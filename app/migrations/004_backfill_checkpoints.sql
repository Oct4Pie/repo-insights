ALTER TABLE repositories ADD COLUMN issues_page text;
CREATE TABLE star_acquisitions (
  repo_id uuid REFERENCES repositories ON DELETE CASCADE,
  starred_at timestamptz,
  actor_id bigint,
  PRIMARY KEY (repo_id, starred_at, actor_id)
);
INSERT INTO star_acquisitions
  SELECT repo_id,starred_at,actor_id FROM stars WHERE starred_at IS NOT NULL;
