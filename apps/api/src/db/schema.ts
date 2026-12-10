/**
 * Esquema PostgreSQL de Quorum.
 *
 * Anonimato: `voting_codes` solo guarda el HASH del código y si fue usado.
 * `ballots` no guarda ni código, ni fecha, ni nada que lo una con una persona.
 */
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS organizers (
  id            uuid PRIMARY KEY,
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  org_name      text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS elections (
  id           uuid PRIMARY KEY,
  organizer_id uuid NOT NULL REFERENCES organizers(id) ON DELETE CASCADE,
  slug         text NOT NULL UNIQUE,
  title        text NOT NULL,
  description  text NOT NULL DEFAULT '',
  position     text NOT NULL,
  starts_at    timestamptz NOT NULL,
  ends_at      timestamptz NOT NULL,
  closed_at    timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS elections_organizer_idx ON elections(organizer_id);

CREATE TABLE IF NOT EXISTS candidates (
  id          uuid PRIMARY KEY,
  election_id uuid NOT NULL REFERENCES elections(id) ON DELETE CASCADE,
  name        text NOT NULL,
  description text NOT NULL DEFAULT '',
  sort_order  integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS candidates_election_idx ON candidates(election_id);

CREATE TABLE IF NOT EXISTS voting_codes (
  id          uuid PRIMARY KEY,
  election_id uuid NOT NULL REFERENCES elections(id) ON DELETE CASCADE,
  code_hash   text NOT NULL UNIQUE,
  used        boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS voting_codes_election_idx ON voting_codes(election_id);

CREATE TABLE IF NOT EXISTS ballots (
  id           uuid PRIMARY KEY,
  election_id  uuid NOT NULL REFERENCES elections(id) ON DELETE CASCADE,
  candidate_id uuid REFERENCES candidates(id) ON DELETE RESTRICT,
  receipt_hash text NOT NULL
);
CREATE INDEX IF NOT EXISTS ballots_election_idx ON ballots(election_id);
CREATE INDEX IF NOT EXISTS ballots_receipt_idx ON ballots(election_id, receipt_hash);

CREATE TABLE IF NOT EXISTS audit_log (
  id          bigserial PRIMARY KEY,
  election_id uuid NOT NULL REFERENCES elections(id) ON DELETE CASCADE,
  event       text NOT NULL,
  detail      text NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL,
  prev_hash   text NOT NULL,
  hash        text NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_election_idx ON audit_log(election_id, id);
`;
