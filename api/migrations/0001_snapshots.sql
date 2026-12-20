-- 版本号与字库写入同事务变化，发布者只能切换自己读取的版本。
CREATE TABLE IF NOT EXISTS snapshot_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL DEFAULT 0,
  live TEXT NOT NULL DEFAULT '{}',
  previous TEXT NOT NULL DEFAULT '{}',
  staging TEXT,
  publication TEXT
);
INSERT OR IGNORE INTO snapshot_state (id) VALUES (1);

CREATE TABLE IF NOT EXISTS snapshot_dirty (
  dataset TEXT NOT NULL,
  part INTEGER NOT NULL,
  PRIMARY KEY (dataset, part)
) WITHOUT ROWID;

-- owner 非负为字形 ID，负数为字符的 -unicode-1。重复引用只登记一次。
CREATE TABLE IF NOT EXISTS glyph_usage (
  target INTEGER NOT NULL,
  owner INTEGER NOT NULL,
  PRIMARY KEY (target, owner)
) WITHOUT ROWID;

CREATE TRIGGER IF NOT EXISTS snapshot_characters_insert AFTER INSERT ON characters BEGIN
  UPDATE snapshot_state SET revision=revision+1 WHERE id=1;
  INSERT OR REPLACE INTO snapshot_dirty VALUES ('characters', NEW.unicode >> 8);
  INSERT OR IGNORE INTO glyph_usage SELECT json_extract(j.value, '$.id'), -NEW.unicode-1 FROM json_each(NEW.glyphs) j;
END;

CREATE TRIGGER IF NOT EXISTS snapshot_characters_update AFTER UPDATE ON characters BEGIN
  UPDATE snapshot_state SET revision=revision+1 WHERE id=1;
  INSERT OR REPLACE INTO snapshot_dirty VALUES ('characters', OLD.unicode >> 8);
  INSERT OR REPLACE INTO snapshot_dirty VALUES ('characters', NEW.unicode >> 8);
  DELETE FROM glyph_usage WHERE owner=-OLD.unicode-1 AND target IN
    (SELECT json_extract(j.value, '$.id') FROM json_each(OLD.glyphs) j);
  INSERT OR IGNORE INTO glyph_usage SELECT json_extract(j.value, '$.id'), -NEW.unicode-1 FROM json_each(NEW.glyphs) j;
END;

CREATE TRIGGER IF NOT EXISTS snapshot_characters_delete AFTER DELETE ON characters BEGIN
  UPDATE snapshot_state SET revision=revision+1 WHERE id=1;
  INSERT OR REPLACE INTO snapshot_dirty VALUES ('characters', OLD.unicode >> 8);
  DELETE FROM glyph_usage WHERE owner=-OLD.unicode-1 AND target IN
    (SELECT json_extract(j.value, '$.id') FROM json_each(OLD.glyphs) j);
END;

CREATE TRIGGER IF NOT EXISTS snapshot_glyphs_insert AFTER INSERT ON glyphs BEGIN
  UPDATE snapshot_state SET revision=revision+1 WHERE id=1;
  INSERT OR REPLACE INTO snapshot_dirty VALUES ('glyphs', NEW.id >> 8);
  INSERT OR IGNORE INTO glyph_usage SELECT json_extract(j.value, '$.id'), NEW.id FROM json_each(NEW.`references`) j;
END;

CREATE TRIGGER IF NOT EXISTS snapshot_glyphs_update AFTER UPDATE ON glyphs BEGIN
  UPDATE snapshot_state SET revision=revision+1 WHERE id=1;
  INSERT OR REPLACE INTO snapshot_dirty VALUES ('glyphs', OLD.id >> 8);
  INSERT OR REPLACE INTO snapshot_dirty VALUES ('glyphs', NEW.id >> 8);
  DELETE FROM glyph_usage WHERE owner=OLD.id AND target IN
    (SELECT json_extract(j.value, '$.id') FROM json_each(OLD.`references`) j);
  INSERT OR IGNORE INTO glyph_usage SELECT json_extract(j.value, '$.id'), NEW.id FROM json_each(NEW.`references`) j;
END;

CREATE TRIGGER IF NOT EXISTS snapshot_glyphs_delete AFTER DELETE ON glyphs BEGIN
  UPDATE snapshot_state SET revision=revision+1 WHERE id=1;
  INSERT OR REPLACE INTO snapshot_dirty VALUES ('glyphs', OLD.id >> 8);
  DELETE FROM glyph_usage WHERE owner=OLD.id AND target IN
    (SELECT json_extract(j.value, '$.id') FROM json_each(OLD.`references`) j);
END;

CREATE TRIGGER IF NOT EXISTS snapshot_repertoire_insert AFTER INSERT ON repertoire BEGIN
  UPDATE snapshot_state SET revision=revision+1 WHERE id=1;
  INSERT OR REPLACE INTO snapshot_dirty VALUES ('repertoire', NEW.unicode >> 8);
END;

CREATE TRIGGER IF NOT EXISTS snapshot_repertoire_update AFTER UPDATE ON repertoire BEGIN
  UPDATE snapshot_state SET revision=revision+1 WHERE id=1;
  INSERT OR REPLACE INTO snapshot_dirty VALUES ('repertoire', OLD.unicode >> 8);
  INSERT OR REPLACE INTO snapshot_dirty VALUES ('repertoire', NEW.unicode >> 8);
END;

CREATE TRIGGER IF NOT EXISTS snapshot_repertoire_delete AFTER DELETE ON repertoire BEGIN
  UPDATE snapshot_state SET revision=revision+1 WHERE id=1;
  INSERT OR REPLACE INTO snapshot_dirty VALUES ('repertoire', OLD.unicode >> 8);
END;

INSERT OR IGNORE INTO glyph_usage
SELECT json_extract(j.value, '$.id'), -c.unicode-1 FROM characters c, json_each(c.glyphs) j;
INSERT OR IGNORE INTO glyph_usage
SELECT json_extract(j.value, '$.id'), g.id FROM glyphs g, json_each(g.`references`) j;

-- 完整发布读取了同一 revision 下的全部数据，增量发布只清掉已处理的段。
CREATE TRIGGER IF NOT EXISTS snapshot_full_publish AFTER UPDATE OF live ON snapshot_state
WHEN NEW.publication LIKE 'full-%' BEGIN
  DELETE FROM snapshot_dirty;
END;
