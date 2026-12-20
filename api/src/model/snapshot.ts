/** 离线发布与 Worker 增量更新共用同一套字段、排序与分段规则。 */
export const 数据集 = {
  characters: { 主键: "unicode", 列: "unicode, tygf, gb2312, glyphs" },
  glyphs: { 主键: "id", 列: "id, type, name, operator, `references`, strokes" },
  repertoire: { 主键: "unicode", 列: "unicode, tygf, gb2312, glyphs, name" },
} as const;
export type 表名 = keyof typeof 数据集;
export type 行 = Record<string, string | number | null>;
export interface 文件 {
  key: string;
  // 每 256 个编号一段。长度按 UTF-8 字节计算，不含两端方括号和段间逗号。
  lengths: Record<number, number>;
}
export type 清单 = Record<表名, 文件>;

export function 查询(表: 表名) {
  const { 主键, 列 } = 数据集[表];
  return `SELECT ${列} FROM ${表} WHERE ${主键} BETWEEN ? AND ? ORDER BY ${主键}`;
}

export function 序列化(表: 表名, row: 行) {
  if (表 === "repertoire") return JSON.stringify(row);
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (value === null) continue;
    result[key] =
      typeof value === "string" &&
      ["references", "strokes", "glyphs"].includes(key)
        ? JSON.parse(value)
        : value;
  }
  return JSON.stringify(result);
}

export function 对象名(表: 表名) {
  return `snapshots/v1/${表}/${crypto.randomUUID()}.json`;
}
