import {
  字形归部检索,
  type 字形数据,
  字形溢出表,
  溢出字形终点,
  溢出字形起点,
  type 矢量图形数据,
  type 结构描述字符,
  规划新增字形ID,
  解析字形ID,
} from "hanzi-chai";
import type { IRequest } from "itty-router";
import type { Env } from "../dto/context";
import {
  type 字形写入,
  读取字形,
  读取字形删除,
  读取字形批量创建,
  读取字形批量更新,
  读取替换ID,
} from "../dto/requests";
import { Err, ErrCode, Ok } from "../error/error";
import { 读取快照 } from "../snapshots";

const table = "glyphs";

interface 字形模型 extends Pick<字形数据, "id" | "type"> {
  name: string | null;
  operator: 结构描述字符 | null;
  references: string | null; // JSON 字符串
  strokes: string | null; // JSON 字符串
}

function 转数据(数据: 字形模型): 字形数据 {
  const { references, strokes } = 数据;
  return {
    id: 数据.id,
    type: 数据.type,
    name: 数据.name ?? undefined,
    operator: 数据.operator ?? undefined,
    references: references
      ? (JSON.parse(references) as 字形数据["references"])
      : undefined,
    strokes: strokes ? (JSON.parse(strokes) as 字形数据["strokes"]) : undefined,
  } as 字形数据;
}

function 转模型(数据: 字形写入) {
  return {
    ...数据,
    name: 数据.name ?? null,
    operator: 数据.operator ?? null,
    references: 数据.references ? JSON.stringify(数据.references) : null,
    strokes: 数据.strokes ? JSON.stringify(数据.strokes) : null,
  };
}

/** GET:/glyphs */
export async function List(_request: Request, env: Env) {
  return 读取快照(env, "glyphs");
}

/** GET:/enclosure-outlines */
export async function ListEnclosureOutlines(_request: Request, env: Env) {
  const { results } = await env.CHAI.prepare(
    "SELECT id, strokes FROM enclosure_outlines",
  ).all<{ id: number; strokes: string }>();
  return Object.fromEntries(
    results.map(({ id, strokes }) => [id, JSON.parse(strokes) as 矢量图形数据]),
  );
}

/** GET:/glyphs/:id */
export async function Info(request: IRequest, env: Env) {
  const id = 解析字形ID(request.params.id);
  if (id === undefined) return new Err(ErrCode.ParamInvalid, "ID不正确");
  const res = await env.CHAI.prepare(
    `SELECT * FROM ${table} WHERE id=? LIMIT 1`,
  )
    .bind(id)
    .first<字形模型>();
  if (!res) return new Err(ErrCode.RecordNotFound, "字形不存在");
  return 转数据(res);
}

// 冻结区连续。缺口也必须视为动态溢出，所以只跳过连续的前缀。
function 动态起点() {
  let id = 溢出字形起点;
  while (字形溢出表[id.toString(16)]) id++;
  return id;
}
const 起点 = 动态起点();

async function 分配编号(env: Env, body: 字形写入[]) {
  // 只加载本批及动态溢出字形依赖的实际引用树。UNION 同时防止循环引用无限递归。
  const roots = body.flatMap((g) => g.references?.map((r) => r.id) ?? []);
  const { results } = await env.CHAI.prepare(`
    WITH RECURSIVE tree(id) AS (
      SELECT value FROM json_each(?)
      UNION SELECT id FROM glyphs WHERE id BETWEEN ? AND ?
      UNION SELECT json_extract(j.value, '$.id')
        FROM tree t JOIN glyphs g ON g.id=t.id, json_each(g."references") j
    )
    SELECT g.* FROM glyphs g JOIN tree t ON g.id=t.id
  `)
    .bind(JSON.stringify(roots), 起点, 溢出字形终点)
    .all<字形模型>();
  const existing = results.map(转数据);
  const pending = body.map((item, i) => ({ ...item, id: -i - 1 }) as 字形数据);
  const lookup = new 字形归部检索([...existing, ...pending]);
  const groups = new Set(
    pending.map((g) => {
      const { radical_number, stroke_bucket } = lookup.获取编号分组(g.id);
      return radical_number * 16 + stroke_bucket;
    }),
  );
  // 分配器只需要对应分组已占用的最大 ID，其余组不会参与本批追加。
  const peaks = await env.CHAI.prepare(`
    SELECT * FROM glyphs WHERE id IN (
      SELECT (SELECT max(id) FROM glyphs WHERE id BETWEEN value*256 AND value*256+255)
      FROM json_each(?)
    )
  `)
    .bind(JSON.stringify([...groups]))
    .all<字形模型>();
  const known = new Set(existing.map((g) => g.id));
  for (const row of peaks.results)
    if (!known.has(row.id)) existing.push(转数据(row));
  return 规划新增字形ID(existing, body);
}

async function createGlyphs(env: Env, body: 字形写入[]): Promise<number[]> {
  if (!body.length) return [];
  // 分配只读取本次快照；并发写入导致主键冲突时重新读取并整批分配。
  for (let attempt = 0; ; attempt++) {
    const allocations = await 分配编号(env, body);
    const statement = env.CHAI.prepare(
      `INSERT INTO ${table} (id, name, type, operator, \`references\`, strokes) VALUES (?, ?, ?, ?, ?, ?)`,
    );
    try {
      await env.CHAI.batch(
        body.map((item, index) => {
          const { name, type, operator, references, strokes } = 转模型(item);
          return statement.bind(
            allocations[index]!.id,
            name,
            type,
            operator,
            references,
            strokes,
          );
        }),
      );
      return allocations.map(({ id }) => id);
    } catch (err) {
      if (
        attempt >= 2 ||
        !String(err).includes("UNIQUE constraint failed: glyphs.id")
      )
        throw err;
    }
  }
}

/** POST:/glyphs */
export async function Create(request: IRequest, env: Env) {
  const body = await 读取字形(request);
  if (!Ok(body)) return body;
  try {
    const [id] = await createGlyphs(env, [body]);
    return id;
  } catch (err) {
    return new Err(
      ErrCode.DataCreateFailed,
      `创建失败（${(err as Error).message}）`,
    );
  }
}

/** POST:/glyphs/batch */
export async function CreateBatch(request: IRequest, env: Env) {
  const body = await 读取字形批量创建(request);
  if (!Ok(body)) return body;
  try {
    await createGlyphs(env, body);
  } catch (err) {
    return new Err(
      ErrCode.DataCreateFailed,
      `批量创建失败（${(err as Error).message}）`,
    );
  }
  return true;
}

/** PUT:/glyphs/:id */
export async function Update(request: IRequest, env: Env) {
  const id = 解析字形ID(request.params.id);
  if (id === undefined) return new Err(ErrCode.ParamInvalid, "ID不正确");

  const body = await 读取字形(request);
  if (!Ok(body)) return body;
  try {
    if (body.id !== id)
      return new Err(ErrCode.ParamInvalid, "路径与请求中的字形 ID 不一致");
    const { name, type, operator, references, strokes } = 转模型(body);
    await env.CHAI.prepare(
      `UPDATE ${table} SET name=?, type=?, operator=?, \`references\`=?, strokes=? WHERE id=?`,
    )
      .bind(name, type, operator, references, strokes, id)
      .run();
  } catch (err) {
    return new Err(
      ErrCode.DataUpdateFailed,
      `更新失败（${(err as Error).message}）`,
    );
  }
  return true;
}

export async function UpdateBatch(request: IRequest, env: Env) {
  const body = await 读取字形批量更新(request);
  if (!Ok(body)) return body;
  try {
    const statement = env.CHAI.prepare(
      `UPDATE ${table} SET name=?, type=?, operator=?, \`references\`=?, strokes=? WHERE id=?`,
    );
    await env.CHAI.batch(
      body.map((item) => {
        const { name, type, operator, references, strokes } = 转模型(item);
        const { id } = item;
        return statement.bind(name, type, operator, references, strokes, id);
      }),
    );
  } catch (err) {
    return new Err(
      ErrCode.DataUpdateFailed,
      `批量更新失败（${(err as Error).message}）`,
    );
  }
  return true;
}

async function 删除字形(env: Env, ids: number[]) {
  // 条件与删除在同一条 SQL 内，任一 ID 被引用时整批不删。
  const args = JSON.stringify(ids);
  const blocked =
    "SELECT target FROM glyph_usage WHERE target IN (SELECT value FROM json_each(?1)) LIMIT 1";
  try {
    const result = await env.CHAI.prepare(`
      DELETE FROM glyphs WHERE id IN (SELECT value FROM json_each(?1))
        AND NOT EXISTS (${blocked})
    `)
      .bind(args)
      .run();
    if (!result.meta.changes) {
      const hit = await env.CHAI.prepare(blocked)
        .bind(args)
        .first<{ target: number }>();
      if (hit)
        return new Err(
          ErrCode.DataDeleteFailed,
          `删除失败：字形 ${hit.target} 被其他字形或字符引用`,
        );
    }
    return true;
  } catch (err) {
    return new Err(
      ErrCode.DataDeleteFailed,
      `删除失败（${(err as Error).message}）`,
    );
  }
}

export async function Delete(request: IRequest, env: Env) {
  const id = 解析字形ID(request.params.id);
  if (id === undefined) return new Err(ErrCode.ParamInvalid, "ID不正确");
  return 删除字形(env, [id]);
}

export async function DeleteBatch(request: IRequest, env: Env) {
  const body = await 读取字形删除(request);
  if (!Ok(body)) return body;
  return 删除字形(env, body.ids);
}

export async function DeleteAll(_request: IRequest, env: Env) {
  try {
    await env.CHAI.prepare(`DELETE FROM ${table}`).run();
  } catch (err) {
    return new Err(
      ErrCode.DataDeleteFailed,
      `删除所有字形失败（${(err as Error).message}）`,
    );
  }
  return true;
}

/** PUT:/glyphs/replace-id */
export async function ReplaceId(request: IRequest, env: Env) {
  const body = await 读取替换ID(request);
  if (!Ok(body)) return body;
  const { oldId, newId } = body;
  if (oldId === newId) return true;
  if (
    !(await env.CHAI.prepare("SELECT 1 FROM glyphs WHERE id=?")
      .bind(newId)
      .first())
  ) {
    return new Err(ErrCode.RecordNotFound, "替换目标字形不存在");
  }

  // 同一事务更新两张表，按反向索引定位宿主，保留布局、来源等其余字段。
  const statements = [
    ["characters", "unicode", "glyphs", "-owner-1", "owner<0"],
    ["glyphs", "id", '"references"', "owner", "owner>=0 AND owner!=?1"],
  ].map(([table, pk, column, owner, condition]) =>
    env.CHAI.prepare(`
      UPDATE ${table} SET ${column}=(
        SELECT json_group_array(json(CASE WHEN json_extract(value,'$.id')=?1
          THEN json_set(value,'$.id',?2) ELSE value END))
        FROM json_each(${table}.${column})
      ) WHERE ${pk} IN (SELECT ${owner} FROM glyph_usage WHERE target=?1 AND ${condition})
    `).bind(oldId, newId),
  );
  await env.CHAI.batch(statements);
  return true;
}
