-- The browser keeps a random key. Only its board-specific digest reaches this table.
CREATE TABLE scores (
  day TEXT NOT NULL,
  board TEXT NOT NULL,
  player TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(name) <= 16),
  hops INTEGER NOT NULL CHECK (hops BETWEEN 1 AND 64),
  PRIMARY KEY (day, board, player)
) WITHOUT ROWID;
CREATE INDEX leaders ON scores(day, board, hops, player);

-- Bound rank reads to 64 buckets even when the same puzzle goes viral.
CREATE TABLE counts (
  day TEXT NOT NULL, board TEXT NOT NULL, hops INTEGER NOT NULL, n INTEGER NOT NULL CHECK (n >= 0),
  PRIMARY KEY (day, board, hops)
) WITHOUT ROWID;
CREATE TRIGGER joined AFTER INSERT ON scores BEGIN
  INSERT INTO counts VALUES (NEW.day, NEW.board, NEW.hops, 1)
    ON CONFLICT DO UPDATE SET n=n+1;
END;
CREATE TRIGGER improved AFTER UPDATE OF hops ON scores WHEN OLD.hops <> NEW.hops BEGIN
  UPDATE counts SET n=n-1 WHERE day=OLD.day AND board=OLD.board AND hops=OLD.hops;
  INSERT INTO counts VALUES (NEW.day, NEW.board, NEW.hops, 1)
    ON CONFLICT DO UPDATE SET n=n+1;
END;
CREATE TRIGGER withdrew AFTER DELETE ON scores BEGIN
  UPDATE counts SET n=n-1 WHERE day=OLD.day AND board=OLD.board AND hops=OLD.hops;
  DELETE FROM counts WHERE day=OLD.day AND board=OLD.board AND hops=OLD.hops AND n=0;
END;
