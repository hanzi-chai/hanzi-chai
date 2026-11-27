import { 决策图, 合并分类器, 构建强类型决策与决策空间, 获取拼音分析与元素映射,
  获取自定义分析与元素映射, 计算全部合法元素与元素映射, 读取配置, 根形变 } from "../src/index.js";
import { 获取数据 } from "./index.js";
const 配置 = 读取配置(process.argv[2]!);
const { 原始字库, 字库, 词典, 部件图形库 } = 获取数据();
const 分类器 = 合并分类器(配置.analysis?.classifier);
const { 拼音元素映射 } = 获取拼音分析与元素映射(配置, 词典);
const { 自定义元素映射 } = 获取自定义分析与元素映射({}, 原始字库);
const { 名称映射 } = 计算全部合法元素与元素映射([...字库].map(({ 字符 }) => 字符), 分类器, 拼音元素映射, 自定义元素映射);
const { 决策, 决策空间 } = 构建强类型决策与决策空间(配置.form.mapping, 配置.form.mapping_space ?? {}, 名称映射);
const 线性化 = new 决策图(决策).线性化();
if (!线性化.ok) throw new Error("x");
const r = 字库.准备字形分析配置(配置.analysis ?? {}, 决策, 决策空间, 线性化.value, new Map(), new Map());
if (!r.ok) throw new Error(r.error);
const 分析配置 = r.value;
const 可读 = (s: string) => {
  if (s.length !== 1) return s || "#";
  const cp = s.codePointAt(0)!;
  return cp >= 0xe000 && cp <= 0xf8ff ? `U${cp.toString(16).toUpperCase()}` : s;
};
const 名 = (x: any) => 可读(x.字根.获取名称() ?? "");
const 测 = new 根形变();
const 罚 = (部: any, 方式: any[]) => 测.评价(方式, { 部件图形: 部, ...分析配置 } as any)[0]!;
const 比较 = (a: number[], b: number[]) => {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; ++i) { const x = a[i] ?? 0, y = b[i] ?? 0; if (x < y) return -1; if (x > y) return 1; }
  return 0;
};
for (const [字, 部] of Object.entries(部件图形库)) {
  const a = (部 as any).给出部件分析(分析配置);
  if (!a.ok) continue;
  const 方式 = a.value.当前拆分方式.拆分方式 as any[];
  console.log(`${可读(字)}\t${方式.map(名).join(" ")}\t${罚(部, 方式)}`);
}
