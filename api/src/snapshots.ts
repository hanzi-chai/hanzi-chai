import type { Env } from "./dto/context";
import {
  对象名,
  序列化,
  type 文件,
  查询,
  type 清单,
  type 行,
  type 表名,
} from "./model/snapshot";

export async function 读取快照(env: Env, table: 表名) {
  const path = `$.${table}.key`;
  const keys = await env.CHAI.prepare(
    "SELECT json_extract(live, ?1) AS current_key, json_extract(previous, ?1) AS previous_key, EXISTS(SELECT 1 FROM snapshot_dirty) AS pending FROM snapshot_state WHERE id=1",
  )
    .bind(path)
    .first<{
      current_key: string | null;
      previous_key: string | null;
      pending: number;
    }>();
  for (const key of new Set([keys?.current_key, keys?.previous_key])) {
    if (!key) continue;
    const object = await env.SNAPSHOTS.get(key);
    if (object)
      return new Response(object.body, {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-cache",
          ETag: object.httpEtag,
          "X-Snapshot-Key": key,
          ...(keys?.pending || key !== keys?.current_key
            ? { "X-Snapshot-Pending": "1" }
            : {}),
        },
      });
    console.error("字库快照缺失", key);
  }
  return Response.json(
    { err: "SnapshotUnavailable", msg: "字库快照尚未就绪" },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}

type 范围 = { offset: number; length: number };
const 编码器 = new TextEncoder();

// 只替换修改过的编号段，连续未改动的段合并为一个 R2 范围读取。
function 拼接计划(old: 文件, changes: Map<number, Uint8Array>) {
  const lengths = { ...old.lengths };
  const pieces: (范围 | Uint8Array)[] = [];
  let offset = 1;
  let size = 2;
  const parts = new Set([
    ...Object.keys(lengths).map(Number),
    ...changes.keys(),
  ]);
  for (const part of [...parts].sort((a, b) => a - b)) {
    const length = old.lengths[part] ?? 0;
    const changed = changes.get(part);
    const last = pieces.at(-1);
    if (changed) {
      if (changed.length) {
        pieces.push(changed);
        lengths[part] = changed.length;
      } else delete lengths[part];
    } else if (
      last &&
      "offset" in last &&
      last.offset + last.length + 1 === offset
    ) {
      last.length += length + 1;
    } else {
      pieces.push({ offset, length });
    }
    if (length) offset += length + 1;
    size += lengths[part] ?? 0;
  }
  size += Math.max(0, Object.keys(lengths).length - 1);
  return { pieces, lengths, size };
}

async function 合成(
  env: Env,
  old: 文件,
  table: 表名,
  changes: Map<number, Uint8Array>,
) {
  const { pieces, lengths, size } = 拼接计划(old, changes);
  const key = 对象名(table);
  const { readable, writable } = new FixedLengthStream(size);
  async function write(bytes: Uint8Array) {
    const writer = writable.getWriter();
    try {
      await writer.write(bytes);
    } finally {
      writer.releaseLock();
    }
  }
  async function copy() {
    try {
      await write(编码器.encode("["));
      for (const [index, piece] of pieces.entries()) {
        if (index) await write(编码器.encode(","));
        if ("offset" in piece) {
          const src = await env.SNAPSHOTS.get(old.key, { range: piece });
          if (!src) throw new Error(`缺失字库快照 ${old.key}`);
          await src.body.pipeTo(writable, { preventClose: true });
        } else await write(piece);
      }
      await write(编码器.encode("]"));
      await writable.close();
    } catch (error) {
      await writable.abort(error);
      throw error;
    }
  }
  const [saved] = await Promise.all([
    env.SNAPSHOTS.put(key, readable, {
      httpMetadata: { contentType: "application/json" },
    }),
    copy(),
  ]);
  if (saved.size !== size) throw new Error("快照字节数不匹配");
  return { key, lengths };
}

type 变动 = { dataset: 表名; part: number };
interface 状态 {
  revision: number;
  live: string;
  previous: string;
  staging: string | null;
}

// 一批涉及多个文件时先暂存。所有段都完成后，才在同一个 D1 事务中切换整套文件。
export async function 更新快照(env: Env) {
  const db = env.CHAI;
  const state = await db
    .prepare(
      "SELECT revision, live, previous, staging FROM snapshot_state WHERE id=1 AND EXISTS (SELECT 1 FROM snapshot_dirty)",
    )
    .first<状态>();
  if (!state) return;
  const { results } = await db
    .prepare(
      "SELECT dataset, part FROM snapshot_dirty ORDER BY dataset,part LIMIT 9",
    )
    .all<变动>();
  if (!results.length) return;
  const todo = results.slice(0, 8);
  const complete = todo.length === results.length;
  const next: 清单 = JSON.parse(state.staging ?? state.live);
  const rows = await db.batch<行>(
    todo.map(({ dataset, part }) =>
      db.prepare(查询(dataset)).bind(part * 256, part * 256 + 255),
    ),
  );
  const changes = new Map<表名, Map<number, Uint8Array>>();
  for (const [i, { dataset, part }] of todo.entries()) {
    if (!changes.has(dataset)) changes.set(dataset, new Map());
    const data = rows[i].results.map((row) => 序列化(dataset, row)).join(",");
    changes.get(dataset)!.set(part, 编码器.encode(data));
  }

  const created: string[] = [];
  for (const [table, parts] of changes) {
    next[table] = await 合成(env, next[table], table, parts);
    created.push(next[table].key);
  }
  const publication = crypto.randomUUID();
  const [result] = await db.batch([
    db
      .prepare(`UPDATE snapshot_state SET revision=revision+1, publication=?,
      ${complete ? "previous=live, live=?, staging=NULL" : "staging=?"} WHERE id=1 AND revision=?`)
      .bind(publication, JSON.stringify(next), state.revision),
    ...todo.map(({ dataset, part }) =>
      db
        .prepare(
          "DELETE FROM snapshot_dirty WHERE dataset=? AND part=? AND EXISTS (SELECT 1 FROM snapshot_state WHERE id=1 AND publication=?)",
        )
        .bind(dataset, part, publication),
    ),
  ]);
  // 并发编辑使版本失效时只丢弃本次上传。始终保留线上版及上一整版。
  if (!result.meta.changes) {
    await env.SNAPSHOTS.delete(created);
    return;
  }
  const keys = (text: string | null) =>
    Object.values<文件>(JSON.parse(text ?? "{}")).map((f) => f.key);
  const keep = new Set([
    ...keys(state.live),
    ...keys(complete ? null : state.previous),
    ...Object.values(next).map((f) => f.key),
  ]);
  const expired = [...keys(state.previous), ...keys(state.staging)].filter(
    (key) => !keep.has(key) && key.startsWith("snapshots/v1/"),
  );
  if (expired.length) await env.SNAPSHOTS.delete([...new Set(expired)]);
}
