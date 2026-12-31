CREATE TABLE IF NOT EXISTS questions (
 id TEXT PRIMARY KEY,
 speaker TEXT NOT NULL,
 question TEXT NOT NULL,
 created INTEGER NOT NULL,
 answered INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS by_session ON questions(speaker,answered,created);

CREATE TABLE IF NOT EXISTS moderation (
 id TEXT PRIMARY KEY REFERENCES questions(id),
 state TEXT NOT NULL CHECK(state IN ('pending','approved','hidden','answered'))
);
CREATE TABLE IF NOT EXISTS votes (
 id TEXT NOT NULL REFERENCES questions(id),
 voter TEXT NOT NULL,
 value INTEGER NOT NULL CHECK(value IN (-1,1)),
 PRIMARY KEY(id,voter)
);
