-- AI chat: one row per question, holding what it cost and how it ended.
-- It never holds the question, the answer, a name or an IP address.
-- Safe to run more than once. Existing tables and CMS content are untouched.
CREATE SCHEMA IF NOT EXISTS enerqa_connectors;
CREATE TABLE IF NOT EXISTS enerqa_connectors.ai_search_requests (
  request_id uuid PRIMARY KEY,           -- the same question sent twice finds this row, so it is never paid twice
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  settled_at timestamptz,                -- empty while an answer is being prepared
  reserved_usd numeric(10,6) NOT NULL CHECK (reserved_usd >= 0), -- the most it could cost
  actual_usd numeric(10,6) CHECK (actual_usd >= 0),              -- what it did cost; empty if that is not known
  model text NOT NULL,
  outcome text,
  input_tokens integer,
  cached_tokens integer,
  output_tokens integer,
  searches integer,
  session_hash text,                     -- salted codes for the usage limits, blanked after two days
  visitor_hash text,
  helpful boolean
);
CREATE INDEX IF NOT EXISTS ai_search_requests_time ON enerqa_connectors.ai_search_requests(created_at);
-- Internal evidence, not a public endpoint. infra/digitalocean/grant-app.sql lets the application in.
ALTER TABLE enerqa_connectors.ai_search_requests ENABLE ROW LEVEL SECURITY;
