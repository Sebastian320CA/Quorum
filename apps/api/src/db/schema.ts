/**
 * Esquema PostgreSQL de Quorum.
 *
 * Anonimato: `voting_codes` solo guarda el HASH del código y si fue usado.
 * `ballots` y `ballot_choices` no guardan código, fecha ni nada que los una con una persona.
 *
 * El script es idempotente: crea lo que falta y migra bases de datos de la
 * versión anterior (un solo cargo por votación) al modelo con varios cargos.
 */
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS organizers (
  id                uuid PRIMARY KEY,
  email             text NOT NULL UNIQUE,
  password_hash     text NOT NULL,
  org_name          text NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  token_version     integer NOT NULL DEFAULT 0,
  terms_accepted_at timestamptz
);
ALTER TABLE organizers ADD COLUMN IF NOT EXISTS token_version integer NOT NULL DEFAULT 0;
ALTER TABLE organizers ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;

CREATE TABLE IF NOT EXISTS password_resets (
  id           uuid PRIMARY KEY,
  organizer_id uuid NOT NULL REFERENCES organizers(id) ON DELETE CASCADE,
  token_hash   text NOT NULL UNIQUE,
  expires_at   timestamptz NOT NULL,
  used_at      timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS password_resets_org_idx ON password_resets(organizer_id);

CREATE TABLE IF NOT EXISTS elections (
  id           uuid PRIMARY KEY,
  organizer_id uuid NOT NULL REFERENCES organizers(id) ON DELETE CASCADE,
  slug         text NOT NULL UNIQUE,
  title        text NOT NULL,
  description  text NOT NULL DEFAULT '',
  position     text NOT NULL DEFAULT '',
  starts_at    timestamptz NOT NULL,
  ends_at      timestamptz NOT NULL,
  closed_at    timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS elections_organizer_idx ON elections(organizer_id);

CREATE TABLE IF NOT EXISTS positions (
  id          uuid PRIMARY KEY,
  election_id uuid NOT NULL REFERENCES elections(id) ON DELETE CASCADE,
  title       text NOT NULL,
  description text NOT NULL DEFAULT '',
  sort_order  integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS positions_election_idx ON positions(election_id);

CREATE TABLE IF NOT EXISTS candidates (
  id          uuid PRIMARY KEY,
  election_id uuid NOT NULL REFERENCES elections(id) ON DELETE CASCADE,
  position_id uuid REFERENCES positions(id) ON DELETE CASCADE,
  name        text NOT NULL,
  description text NOT NULL DEFAULT '',
  sort_order  integer NOT NULL DEFAULT 0
);
ALTER TABLE candidates ADD COLUMN IF NOT EXISTS position_id uuid REFERENCES positions(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS candidates_election_idx ON candidates(election_id);
CREATE INDEX IF NOT EXISTS candidates_position_idx ON candidates(position_id);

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
  receipt_hash text NOT NULL
);
CREATE INDEX IF NOT EXISTS ballots_election_idx ON ballots(election_id);
CREATE INDEX IF NOT EXISTS ballots_receipt_idx ON ballots(election_id, receipt_hash);

CREATE TABLE IF NOT EXISTS ballot_choices (
  id           uuid PRIMARY KEY,
  ballot_id    uuid NOT NULL REFERENCES ballots(id) ON DELETE CASCADE,
  position_id  uuid NOT NULL REFERENCES positions(id) ON DELETE CASCADE,
  candidate_id uuid REFERENCES candidates(id)
);
CREATE INDEX IF NOT EXISTS ballot_choices_ballot_idx ON ballot_choices(ballot_id);
CREATE INDEX IF NOT EXISTS ballot_choices_position_idx ON ballot_choices(position_id, candidate_id);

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

-- Migración desde la versión de un solo cargo por votación.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'ballots' AND column_name = 'candidate_id'
  ) THEN
    INSERT INTO positions (id, election_id, title, description, sort_order)
      SELECT gen_random_uuid(), e.id, CASE WHEN e.position = '' THEN e.title ELSE e.position END, '', 0
      FROM elections e
      WHERE NOT EXISTS (SELECT 1 FROM positions p WHERE p.election_id = e.id);
    UPDATE candidates c
      SET position_id = (SELECT p.id FROM positions p WHERE p.election_id = c.election_id ORDER BY p.sort_order LIMIT 1)
      WHERE c.position_id IS NULL;
    INSERT INTO ballot_choices (id, ballot_id, position_id, candidate_id)
      SELECT gen_random_uuid(), b.id,
             (SELECT p.id FROM positions p WHERE p.election_id = b.election_id ORDER BY p.sort_order LIMIT 1),
             b.candidate_id
      FROM ballots b;
    ALTER TABLE ballots DROP COLUMN candidate_id;
  END IF;
END
$$;
`;
