ALTER TABLE links
  ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_links_is_pinned_created_at
  ON links(is_pinned, created_at DESC);