import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import {
  对象名,
  序列化,
  数据集,
  查询,
  type 清单,
  type 行,
  type 表名,
} from "../api/src/model/snapshot";
import { validateData } from "./assets";

const args = process.argv.slice(2);
if (args.length !== 1 || !["--local", "--remote"].includes(args[0]!)) {
  throw new Error("请显式选择 --local 或 --remote");
}
const remote = args[0] === "--remote";
const local = process.env.CHAI_LOCAL_STATE;
const flags = [
  "--config",
  "api/wrangler.toml",
  ...args,
  ...(!remote && local ? ["--persist-to", local] : []),
];
async function wrangler(...command: string[]) {
  // 同一个上传重试时复用随机对象名，避免重复占用空间。版本切换不可盲目重试。
  const retries = remote && command[0] === "r2" ? 2 : 0;
  for (let i = 0; ; i++) {
    try {
      return await execute(command);
    } catch (error) {
      if (i >= retries) throw error;
      console.warn(`R2 传输失败，准备重试 ${i + 1}/${retries}`);
      await Bun.sleep(1000 * (i + 1));
    }
  }
}
async function execute(command: string[]) {
  const proc = Bun.spawn(
    ["api/node_modules/.bin/wrangler", ...command, ...flags],
    {
      stdout: "pipe",
      stderr: "inherit",
      env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    },
  );
  const text = await new Response(proc.stdout).text();
  if ((await proc.exited) !== 0)
    throw new Error(`Wrangler 执行失败：${command.slice(0, 3).join(" ")}`);
  return text;
}

async function sql(query: string): Promise<行[]> {
  const [result] = JSON.parse(
    await wrangler("d1", "execute", "chai", "--json", "--command", query),
  );
  if (!result?.success) throw new Error("D1 查询失败");
  return result.results;
}

const [state] = await sql("SELECT revision FROM snapshot_state WHERE id=1");
if (!state || !Number.isSafeInteger(state.revision))
  throw new Error("请先应用快照迁移");
const manifest = {} as 清单;
const ids = new Set<number>();
const refs = new Set<number>();
await mkdir("output", { recursive: true });
const dir = await mkdtemp("output/publish-");
async function prepare(table: 表名) {
  const pk = 数据集[table].主键;
  const parts = new Map<number, string[]>();
  let last = -1;
  const step = 15000;
  for (;;) {
    const rows = await sql(
      `${查询(table)
        .replace("?", String(last + 1))
        .replace("?", "1114111")} LIMIT ${step}`,
    );
    for (const row of rows) {
      const id = row[pk] as number;
      if (!Number.isSafeInteger(id) || id <= last)
        throw new Error("主键顺序异常");
      last = id;
      if (table === "glyphs") ids.add(id);
      if (table === "repertoire") {
        if (!Array.isArray(JSON.parse(String(row.glyphs))))
          throw new Error("旧字库数据无效");
      } else {
        for (const { id } of JSON.parse(
          String(row.references ?? row.glyphs ?? "[]"),
        ))
          refs.add(id);
      }
      const part = id >> 8;
      if (!parts.has(part)) parts.set(part, []);
      parts.get(part)!.push(序列化(table, row));
    }
    if (rows.length < step) break;
  }
  const lengths: Record<number, number> = {};
  const chunks = Array.from(parts, ([part, rows]) => {
    const data = rows.join(",");
    lengths[part] = Buffer.byteLength(data);
    return data;
  });
  if (!chunks.length) throw new Error(`${table} 没有数据`);
  const bytes = Buffer.from(`[${chunks.join(",")}]`);
  if (table !== "repertoire") validateData(`${table}.json`, bytes);
  const file = join(dir, `${table}.json`);
  await Bun.write(file, bytes);
  manifest[table] = { key: 对象名(table), lengths };
  console.log(table, bytes.length, "bytes", Bun.SHA256.hash(bytes, "hex"));
}

const tables = Object.keys(数据集) as 表名[];
try {
  for (const table of tables) await prepare(table);
  for (const id of refs)
    if (!ids.has(id)) throw new Error(`缺失字形引用 ${id}`);
  for (const table of tables) {
    const file = join(dir, `${table}.json`);
    const object = `chai/${manifest[table].key}`;
    await wrangler(
      "r2",
      "object",
      "put",
      object,
      "--file",
      file,
      "--content-type",
      "application/json",
    );
    await wrangler("r2", "object", "get", object, "--file", `${file}.check`);
    const hash = async (path: string) =>
      Bun.SHA256.hash(await Bun.file(path).bytes(), "hex");
    if ((await hash(file)) !== (await hash(`${file}.check`)))
      throw new Error(`${object} 校验失败`);
    console.log("已回读校验", object);
  }
  const publication = `full-${crypto.randomUUID()}`;
  const [updated] =
    await sql(`UPDATE snapshot_state SET previous=live,live='${JSON.stringify(manifest)}',
    staging=NULL,revision=revision+1,publication='${publication}'
    WHERE id=1 AND revision=${state.revision} RETURNING revision`);
  if (!updated) throw new Error("发布期间字库已变动，未切换版本，请重新执行");
  console.log("已发布", publication, updated.revision);
} finally {
  await rm(dir, { recursive: true, force: true });
}
