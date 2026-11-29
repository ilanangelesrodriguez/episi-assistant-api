CREATE SCHEMA IF NOT EXISTS episi;

CREATE TABLE IF NOT EXISTS episi.users (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  email text UNIQUE,
  password_hash text,
  role text NOT NULL CHECK (role IN ('admin', 'user', 'guest')),
  active boolean NOT NULL DEFAULT true,
  must_change_password boolean NOT NULL DEFAULT false,
  guest_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (
      role = 'guest'
      AND email IS NULL
      AND password_hash IS NULL
      AND guest_expires_at IS NOT NULL
    )
    OR (
      role <> 'guest'
      AND email IS NOT NULL
      AND password_hash IS NOT NULL
      AND guest_expires_at IS NULL
    )
  )
);

CREATE TABLE IF NOT EXISTS episi.sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES episi.users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS sessions_user ON episi.sessions (user_id);

CREATE TABLE IF NOT EXISTS episi.conversations (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES episi.users (id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'Nueva conversación',
  dify_id uuid UNIQUE,
  state text NOT NULL DEFAULT 'ready' CHECK (state IN ('ready', 'uncertain')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS conversations_user ON episi.conversations (user_id, updated_at DESC, id);

CREATE TABLE IF NOT EXISTS episi.messages (
  id uuid PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES episi.conversations (id) ON DELETE CASCADE,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  sources jsonb NOT NULL DEFAULT '[]',
  dify_message_id text,
  request_id uuid NOT NULL,
  status text NOT NULL CHECK (
    status IN ('pending', 'complete', 'failed', 'uncertain')
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conversation_id, request_id, role)
);

CREATE INDEX IF NOT EXISTS messages_conversation ON episi.messages (conversation_id, seq);

CREATE TABLE IF NOT EXISTS episi.counters (
  bucket text NOT NULL,
  period text NOT NULL,
  count integer NOT NULL CHECK (count >= 0),
  PRIMARY KEY (bucket, period)
);
