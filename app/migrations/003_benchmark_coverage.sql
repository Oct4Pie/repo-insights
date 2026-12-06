ALTER TABLE benchmarks ADD COLUMN observed_hours timestamptz[] NOT NULL DEFAULT '{}';
