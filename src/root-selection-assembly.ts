import { isEqual } from "lodash-es";
import { 组装, type 组装条目, type 组装配置 } from "./assembly.js";
import { 归并组装结果 } from "./dispersion.js";
import type { 元素 } from "./element.js";
import type { 拼音分析 } from "./pinyin.js";
import type { 字形分析结果 } from "./repertoire.js";
import type { 方案上下文 } from "./scheme.js";
import { 计算当前或潜在长度 } from "./utils.js";

interface 词组 {
  词: 拼音分析["词"];
  拼音条目: 拼音分析[];
}

interface 组装变动 {
  移除: 组装条目[];
  加入: 组装条目[];
  比较词序: (甲: 组装条目, 乙: 组装条目) => number;
}

interface 组装缓存 {
  条目: { 序号: number; 条目: 组装条目 }[];
  依赖: Set<元素>;
}

/** 按词重组受影响的拼音条目。跨读音去重后，保留每个输出首次出现的原始行号。 */
export function 创建静态选根组装(方案: 方案上下文) {
  const 词组表 = new Map<string, 词组>();
  const 行号 = new Map<拼音分析, number>();
  const 所属词组 = new Map<拼音分析, 词组>();
  for (const [i, 项] of 方案.拼音分析结果.entries()) {
    const 名 = 项.词.map((字) => 字.获取名称()).join("");
    let 词组 = 词组表.get(名);
    if (!词组) {
      词组 = { 词: 项.词, 拼音条目: [] };
      词组表.set(名, 词组);
    }
    词组.拼音条目.push(项);
    行号.set(项, i);
    所属词组.set(项, 词组);
  }
  const 字到词组 = new Map<元素, Set<词组>>();
  const 条目次序 = new WeakMap<组装条目, readonly [number, number]>();
  for (const 词组 of 词组表.values()) {
    for (const 字 of 词组.词) 加入索引(字到词组, 字, 词组);
  }
  const 比较词序 = (甲: 组装条目, 乙: 组装条目) => {
    const [甲行, 甲位] = 条目次序.get(甲)!;
    const [乙行, 乙位] = 条目次序.get(乙)!;
    return 甲行 - 乙行 || 甲位 - 乙位;
  };
  let 基态:
    | {
        组装: Map<词组, 组装缓存>;
        分析: 字形分析结果;
        配置: 组装配置;
        长度: Map<元素, number>;
        依赖索引: Map<元素, Set<词组>>;
        条目数: number;
      }
    | undefined;
  return (
    {
      决策,
      决策空间,
      线性化决策,
    }: Pick<组装配置, "决策" | "决策空间" | "线性化决策">,
    分析: 字形分析结果,
  ) => {
    const 配置 = { ...方案.组装配置, 决策, 决策空间, 线性化决策 };
    const 长度 = 计算当前或潜在长度(配置.决策, 配置.决策空间);
    if (!长度.ok) throw 长度.error;
    const 当前基态 = 基态;
    const 待重组 = new Set<词组>();
    if (当前基态) {
      const 原 = 当前基态;
      for (const 元素 of new Set([...原.长度.keys(), ...长度.value.keys()])) {
        if (
          原.长度.get(元素) !== 长度.value.get(元素) ||
          原.配置.线性化决策.get(元素) !== 配置.线性化决策.get(元素) ||
          !isEqual(原.配置.决策.get(元素), 决策.get(元素))
        ) {
          for (const 词组 of 原.依赖索引.get(元素) ?? []) 待重组.add(词组);
        }
      }
      for (const [字, 条目] of 分析.分析结果) {
        if (原.分析.分析结果.get(字) !== 条目) {
          for (const 词组 of 字到词组.get(字) ?? []) 待重组.add(词组);
        }
      }
    }
    const 重组: 拼音分析[] = [];
    const 变体组装 = new Map<词组, 组装缓存>();
    for (const 词组 of 当前基态 ? 待重组 : 词组表.values()) {
      变体组装.set(词组, { 条目: [], 依赖: new Set() });
      for (const 项 of 词组.拼音条目) 重组.push(项);
    }
    重组.sort((甲, 乙) => 行号.get(甲)! - 行号.get(乙)!);
    let 依赖: Set<元素>;
    const 结果 = 组装(
      { ...配置, 记录取码元素: (元素) => 依赖.add(元素) },
      重组,
      分析,
      {
        开始: (项) => {
          依赖 = 变体组装.get(所属词组.get(项)!)!.依赖;
        },
        输出: (条目, 项) => {
          if (!条目.元素序列.元素序列.length) return;
          const 缓存 = 变体组装.get(所属词组.get(项)!)!;
          const [归并条目] = 归并组装结果([条目], 配置.决策, (元素) =>
            缓存.依赖.add(元素),
          );
          const 序号 = 行号.get(项)!;
          条目次序.set(归并条目!, [序号, 缓存.条目.length]);
          缓存.条目.push({ 序号, 条目: 归并条目! });
        },
      },
    );
    if (!结果.ok) throw 结果.error;

    const 变动: 组装变动 = { 移除: [], 加入: [], 比较词序 };
    for (const [词组, 缓存] of 变体组装) {
      const 原组装 = 当前基态?.组装.get(词组);
      if (原组装) {
        const 新读音 = new Set(各读音(缓存));
        if (各读音(原组装).some((拼音) => !新读音.has(拼音))) {
          throw new Error("此变体会使部分条目失去编码");
        }
        for (const { 条目 } of 原组装.条目) 变动.移除.push(条目);
      }
      for (const { 条目 } of 缓存.条目) 变动.加入.push(条目);
    }
    const 条目数 =
      (当前基态?.条目数 ?? 0) - 变动.移除.length + 变动.加入.length;
    let 输出: 组装条目[] | undefined;
    return {
      条目数,
      变动: 当前基态 ? 变动 : undefined,
      get 条目() {
        if (输出) return 输出;
        const 按行: 组装条目[][] = [];
        for (const 词组 of 词组表.values()) {
          const 缓存 = 变体组装.get(词组) ?? 当前基态?.组装.get(词组);
          for (const { 序号, 条目 } of 缓存?.条目 ?? []) {
            按行[序号] ??= [];
            按行[序号].push(条目);
          }
        }
        输出 = 按行.flat();
        return 输出;
      },
      采用: () => {
        const 组装 = new Map(当前基态?.组装);
        const 依赖索引 = new Map(当前基态?.依赖索引);
        const 已复制 = new Set<元素>();
        const 可写词组 = (元素: 元素) => {
          let 词组列表 = 依赖索引.get(元素);
          if (!已复制.has(元素) || !词组列表) {
            词组列表 = new Set(词组列表);
            依赖索引.set(元素, 词组列表);
            已复制.add(元素);
          }
          return 词组列表;
        };
        for (const [词组, 缓存] of 变体组装) {
          for (const 元素 of 组装.get(词组)?.依赖 ?? []) {
            const 词组列表 = 可写词组(元素);
            词组列表.delete(词组);
            if (词组列表.size === 0) 依赖索引.delete(元素);
          }
          for (const 元素 of 缓存.依赖) 可写词组(元素).add(词组);
          组装.set(词组, 缓存);
        }
        基态 = { 组装, 分析, 配置, 长度: 长度.value, 依赖索引, 条目数 };
      },
    };
  };
}

function 加入索引<K>(索引: Map<K, Set<词组>>, 键: K, 词组: 词组) {
  let 词组列表 = 索引.get(键);
  if (!词组列表) {
    词组列表 = new Set();
    索引.set(键, 词组列表);
  }
  词组列表.add(词组);
}

const 各读音 = (组: 组装缓存) =>
  组.条目.flatMap(({ 条目 }) =>
    条目.拼音来源列表.map((拼音) => JSON.stringify(拼音)),
  );
