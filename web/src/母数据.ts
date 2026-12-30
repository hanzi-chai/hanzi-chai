/**
 * 元素页洞察（选重 / 手感 / 预测）与透视的子数据缓存。
 *
 * 这里只在内存里保存结果，按「方案 + 每个字根的落位 + 影响数值的配置」得到的
 * 签名分区，每份签名下按子键（指标、口径、字根名等）缓存；最多保留 30 份，
 * 超出时挤掉最久未用的那一份。改动字根落位或配置就换一份签名，不会误用旧结果。
 */
import {
  是强类型归并,
  type 元素,
  type 强类型非空安排,
} from "hanzi-chai";

export const 快照上限 = 30;
const 内存 = new Map<string, Map<string, unknown>>();

const 取桶 = (签名: string): Map<string, unknown> => {
  const 有 = 内存.get(签名);
  if (有 !== undefined) {
    内存.delete(签名);
    内存.set(签名, 有);
    return 有;
  }
  const 新 = new Map<string, unknown>();
  内存.set(签名, 新);
  while (内存.size > 快照上限) {
    const 最旧 = 内存.keys().next().value;
    if (最旧 === undefined) break;
    内存.delete(最旧);
  }
  return 新;
};

/** 读子数据；没算过就是 undefined。 */
export const 读子数据 = <T,>(签名: string, 键: string): T | undefined =>
  内存.get(签名)?.get(键) as T | undefined;

/** 把算好的子数据挂到对应签名的桶里；桶满了会挤掉最旧的一份。 */
export const 记子数据 = (签名: string, 键: string, 值: unknown): void => {
  取桶(签名).set(键, 值);
};

/** 长文本压成 16 位十六进制，作为缓存的轻量签名。 */
const 签名哈希 = (文本: string): string => {
  let 甲 = 0x811c9dc5;
  let 乙 = 0x9e3779b9;
  for (let i = 0; i < 文本.length; i++) {
    const 字 = 文本.charCodeAt(i);
    甲 = Math.imul(甲 ^ 字, 0x01000193) >>> 0;
    乙 = Math.imul(乙 + 字, 0x85ebca6b) >>> 0;
    乙 = ((乙 << 13) | (乙 >>> 19)) >>> 0;
  }
  return 甲.toString(16).padStart(8, "0") + 乙.toString(16).padStart(8, "0");
};

/** 一条安排压成一个字符串：裸键是 "b"、带位号是 "b.2"、归并是 "挂水"。 */
const 安排签名 = (安排: 强类型非空安排 | undefined): string => {
  if (安排 === undefined) return "";
  if (是强类型归并(安排)) return `挂${安排.element.获取名称()}`;
  return typeof 安排 === "string" ? 安排 : 安排.join(".");
};

/** 整份映射的签名：只看「哪个字根落在哪」，与 Map 的引用无关。 */
const 决策签名 = (
  方案: string,
  决策: Map<元素, 强类型非空安排> | null,
): string =>
  `${方案}\u0001${[...(决策 ?? [])]
    .map(([元, 安]) => `${元.获取名称()}=${安排签名(安)}`)
    .sort()
    .join("\u0000")}`;

/**
 * 配置里会影响数值的那部分文本：去掉纯展示的 info / diagram，
 * 以及已经由 决策签名 覆盖的 form.mapping。
 */
const 结果输入文本 = (配置: unknown): string => {
  const 副本: Record<string, unknown> = {};
  for (const [键, 值] of Object.entries((配置 ?? {}) as Record<string, unknown>))
    if (键 !== "info" && 键 !== "diagram") 副本[键] = 值;
  const form = (副本.form ?? {}) as Record<string, unknown>;
  const 无映射: Record<string, unknown> = {};
  for (const [键, 值] of Object.entries(form))
    if (键 !== "mapping") 无映射[键] = 值;
  副本.form = 无映射;
  return JSON.stringify(副本);
};

/** 母数据的签名：方案 + 每个字根的落位 + 影响数值的配置。 */
export const 结果签名 = (
  方案: string,
  配置: unknown,
  决策: Map<元素, 强类型非空安排> | null,
): string =>
  签名哈希(`${决策签名(方案, 决策)}\u0001${结果输入文本(配置)}`);
