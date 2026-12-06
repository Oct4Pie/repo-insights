ALTER TABLE repositories ADD COLUMN available boolean NOT NULL DEFAULT true;
ALTER TABLE sessions ADD COLUMN kind text NOT NULL DEFAULT 'browser' CHECK (kind IN ('browser', 'mobile'));
