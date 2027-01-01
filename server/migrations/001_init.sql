-- People. One person has one role.
CREATE TABLE users (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  full_name     text NOT NULL,
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role          text NOT NULL CHECK (role IN ('admin', 'project_manager', 'qa_lead', 'tester', 'developer', 'client')),
  is_active     boolean NOT NULL DEFAULT true,
  is_demo       boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE login_events (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email      text NOT NULL,
  success    boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX login_events_email ON login_events (email, created_at);

-- next_bug and next_case give each project its own numbers: BANK-1, BANK-2, BANK-T1 ...
CREATE TABLE projects (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key         text NOT NULL UNIQUE CHECK (key ~ '^[A-Z]{2,6}$'),
  name        text NOT NULL,
  description text NOT NULL DEFAULT '',
  next_bug    integer NOT NULL DEFAULT 1,
  next_case   integer NOT NULL DEFAULT 1,
  next_need   integer NOT NULL DEFAULT 1,
  token_hash  text UNIQUE,                 -- lets a test robot send results without a login
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE project_members (
  project_id integer NOT NULL REFERENCES projects ON DELETE CASCADE,
  user_id    integer NOT NULL REFERENCES users ON DELETE CASCADE,
  PRIMARY KEY (project_id, user_id)
);

CREATE TABLE releases (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id    integer NOT NULL REFERENCES projects ON DELETE CASCADE,
  name          text NOT NULL,
  due_on        date NOT NULL,
  min_pass      integer NOT NULL DEFAULT 95 CHECK (min_pass BETWEEN 0 AND 100),
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'released')),
  decided_by    integer REFERENCES users,
  decided_at    timestamptz,
  decision_note text NOT NULL DEFAULT '',
  UNIQUE (project_id, name)
);

-- What the software must do. Every requirement needs at least one test.
CREATE TABLE requirements (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id integer NOT NULL REFERENCES projects ON DELETE CASCADE,
  number     integer NOT NULL,
  title      text NOT NULL,
  UNIQUE (project_id, number)
);

CREATE TABLE test_cases (
  id             integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id     integer NOT NULL REFERENCES projects ON DELETE CASCADE,
  number         integer NOT NULL,
  title          text NOT NULL,
  area           text NOT NULL,
  priority       text NOT NULL DEFAULT 'medium' CHECK (priority IN ('high', 'medium', 'low')),
  before_start   text NOT NULL DEFAULT '',  -- what must be true before step 1
  steps          jsonb NOT NULL,            -- [{ "action": "...", "expected": "..." }]
  status         text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ready', 'retired')),
  automation_key text,                      -- the name of the automated test, if there is one
  created_by     integer NOT NULL REFERENCES users,
  version        integer NOT NULL DEFAULT 1,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, number),
  UNIQUE (project_id, automation_key)
);
CREATE TABLE case_requirements (
  case_id        integer NOT NULL REFERENCES test_cases ON DELETE CASCADE,
  requirement_id integer NOT NULL REFERENCES requirements ON DELETE CASCADE,
  PRIMARY KEY (case_id, requirement_id)
);

CREATE TABLE test_runs (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id  integer NOT NULL REFERENCES projects ON DELETE CASCADE,
  release_id  integer NOT NULL REFERENCES releases,
  name        text NOT NULL,
  environment text NOT NULL DEFAULT '',
  source      text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'automatic')),
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_by  integer REFERENCES users,
  created_at  timestamptz NOT NULL DEFAULT now(),
  closed_at   timestamptz
);
-- The title and steps are copied when the run starts. Changing a test case later never changes an old result.
CREATE TABLE run_items (
  id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  run_id       integer NOT NULL REFERENCES test_runs ON DELETE CASCADE,
  case_id      integer NOT NULL REFERENCES test_cases,
  title        text NOT NULL,
  before_start text NOT NULL DEFAULT '',
  steps        jsonb NOT NULL,
  assigned_to  integer REFERENCES users,
  result       text NOT NULL DEFAULT 'untested' CHECK (result IN ('untested', 'passed', 'failed', 'blocked', 'skipped')),
  note         text NOT NULL DEFAULT '',
  done_by      integer REFERENCES users,
  done_at      timestamptz,
  CHECK ((result = 'untested') = (done_at IS NULL)),
  UNIQUE (run_id, case_id)
);
CREATE INDEX run_items_case ON run_items (case_id, done_at DESC);

CREATE TABLE bugs (
  id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id   integer NOT NULL REFERENCES projects ON DELETE CASCADE,
  number       integer NOT NULL,
  title        text NOT NULL,
  steps        text NOT NULL DEFAULT '',
  expected     text NOT NULL DEFAULT '',
  actual       text NOT NULL DEFAULT '',
  environment  text NOT NULL DEFAULT '',
  area         text NOT NULL DEFAULT '',
  severity     text NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low')),  -- how bad it is
  priority     text NOT NULL DEFAULT 'medium' CHECK (priority IN ('high', 'medium', 'low')), -- how soon to fix it
  status       text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'confirmed', 'fixing', 'to_check', 'done')),
  resolution   text CHECK (resolution IN ('fixed', 'duplicate', 'not_a_bug', 'wont_fix')),
  duplicate_of integer REFERENCES bugs,
  release_id   integer REFERENCES releases,
  reported_by  integer NOT NULL REFERENCES users,
  assigned_to  integer REFERENCES users,
  fixed_by     integer REFERENCES users,
  reopened     integer NOT NULL DEFAULT 0,
  version      integer NOT NULL DEFAULT 1,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  done_at      timestamptz,
  UNIQUE (project_id, number),
  CHECK ((status = 'done') = (resolution IS NOT NULL)),
  CHECK ((status = 'done') = (done_at IS NOT NULL)),
  CHECK (duplicate_of IS NULL OR (resolution = 'duplicate' AND duplicate_of <> id))
);
CREATE INDEX bugs_board ON bugs (project_id, status);

-- The failed tests that found a bug. One bug can be the reason for several of them.
CREATE TABLE bug_tests (
  bug_id      integer NOT NULL REFERENCES bugs ON DELETE CASCADE,
  run_item_id integer NOT NULL REFERENCES run_items ON DELETE CASCADE,
  PRIMARY KEY (bug_id, run_item_id)
);
CREATE TABLE bug_comments (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bug_id     integer NOT NULL REFERENCES bugs ON DELETE CASCADE,
  user_id    integer NOT NULL REFERENCES users,
  body       text NOT NULL,
  for_client boolean NOT NULL DEFAULT false,  -- the client sees only these
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE bug_pictures (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bug_id     integer NOT NULL REFERENCES bugs ON DELETE CASCADE,
  name       text NOT NULL,
  type       text NOT NULL,
  data       bytea NOT NULL,
  marks      jsonb NOT NULL DEFAULT '[]',     -- boxes drawn on the picture, in percent
  added_by   integer NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users ON DELETE CASCADE,
  kind       text NOT NULL,                   -- the app turns kind + data into a sentence, in English or Bangla
  data       jsonb NOT NULL DEFAULT '{}',
  link       text NOT NULL DEFAULT '',
  is_read    boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user ON notifications (user_id, id DESC);

-- Who did what, and when. Nobody can change or delete a line, not even through the database.
CREATE TABLE history (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id integer,
  bug_id     integer,
  user_id    integer,
  action     text NOT NULL,
  data       jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX history_bug ON history (bug_id, id);
CREATE FUNCTION history_is_final() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'History cannot be changed.'; END $$;
CREATE TRIGGER history_final BEFORE UPDATE OR DELETE ON history FOR EACH ROW EXECUTE FUNCTION history_is_final();

CREATE TABLE session (sid varchar NOT NULL PRIMARY KEY, sess json NOT NULL, expire timestamp(6) NOT NULL);
CREATE INDEX session_expire_idx ON session (expire);
