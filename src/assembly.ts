import type { 分类器 } from "./classifier.js";
import type { 默认部件分析 } from "./component.js";
import type { 星空键道复合体分析 } from "./compound.js";
import {
  是归并,
  type 条件节点配置,
  type 构词规则,
  type 源节点配置,
  type 键盘配置,
} from "./config.js";
import {
  type 元素,
  取码器,
  type 拼音元素,
  type 自定义元素,
} from "./element.js";
import type { 拼音分析结果 } from "./pinyin.js";
import { 获取注册表 } from "./registry.js";
import type {
  动态字形分析结果,
  基本分析,
  基本复合体分析,
  基本字符字形分析,
  基本部件分析,
  字形分析结果,
  来源和兼容标记,
} from "./repertoire.js";
import type { 字符 } from "./unicode.js";
import {
  default_err,
  ok,
  type Result,
  优先表,
  type 带条件,
  type 强类型元素位或编码,
  type 强类型决策,
  type 强类型决策空间,
  总序列化,
  排列组合,
  type 自定义分析映射,
  贝叶斯推断,
  部件字根,
} from "./utils.js";

/**
 * 代表了一个有字音、有字形的汉字的中间结果
 * 由拆分结果 [`ComponentResult`](#componentresult) 或 [`CompoundResult`](#compoundresult) 与字音组成
 */
type 基本汉字分析 = 基本字符字形分析 & {
  汉字: 字符;
  拼写运算: Map<string, 拼音元素>;
  自定义元素: Map<string, 自定义元素[]>;
};

interface 组装条目 {
  词: 字符[];
  拼音来源列表: string[][];
  元素序列: 元素序列;
  频率: number;
}

interface 动态组装条目 extends Omit<组装条目, "元素序列"> {
  元素序列: 优先表<元素序列>;
}

const 匹配词长 = (rule: 构词规则, length: number) =>
  "length_equal" in rule
    ? length === rule.length_equal
    : length >= rule.length_in_range[0] && length <= rule.length_in_range[1];

class 组词器 {
  constructor(private rules: 构词规则[]) {}

  static signedIndex = <T>(elements: T[], index: string) => {
    const order = index.codePointAt(0)! - "a".codePointAt(0)!;
    const signedOrder = order < 13 ? order : order - 26;
    return elements.at(signedOrder);
  };

  组词(全部码位: 元素序列[]) {
    const result: 强类型元素位或编码[] = [];
    let matched = false;
    for (const rule of this.rules) {
      if ("length_equal" in rule) {
        matched = 全部码位.length === rule.length_equal;
      } else if ("length_in_range" in rule) {
        matched =
          全部码位.length >= rule.length_in_range[0]! &&
          全部码位.length <= rule.length_in_range[1]!;
      }
      if (matched) {
        const tokens = Array.from(rule.formula);
        for (let i = 0; i < tokens.length; i = i + 2) {
          const charIndex = tokens[i]!.toLowerCase();
          const elementIndex = tokens[i + 1]!;
          const elements = 组词器.signedIndex(全部码位, charIndex);
          if (elements === undefined) continue;
          const element = 组词器.signedIndex(elements.元素序列, elementIndex);
          if (element === undefined) continue;
          result.push(element);
        }
        break;
      }
    }
    if (matched) return ok({ 元素序列: result, sources: [], compatible: true });
    else return default_err("没有匹配的组词规则");
  }
}

interface 组装配置 {
  决策: 强类型决策;
  决策空间: 强类型决策空间;
  线性化决策: Map<元素, string>;
  源映射: Record<string, 源节点配置>;
  条件映射: Record<string, 条件节点配置>;
  构词规则列表: 构词规则[];
  最大码长: number;
  组装器?: string;
  键盘配置: 键盘配置;
  自定义分析映射: 自定义分析映射;
  分类器: 分类器;
  来源列表: string[];
  记录取码元素?: (元素: 元素) => void;
}

interface 元素序列 extends 来源和兼容标记 {
  元素序列: 强类型元素位或编码[];
}

interface 组装器<
  部件分析 extends 基本分析 = 基本分析,
  复合体分析 extends 基本分析 = 基本分析,
> {
  一字词组装(
    汉字: 字符,
    字形分析: 部件分析 | 复合体分析,
    拼写运算: Map<string, 拼音元素>,
  ): Result<元素序列, Error>;

  多字词组装(
    词: 字符[],
    字形分析: (部件分析 | 复合体分析)[],
    拼写运算: Map<string, 拼音元素>[],
  ): Result<元素序列, Error>;
}

abstract class 按规则构词<
  A extends 基本分析 = 基本分析,
  B extends 基本分析 = 基本分析,
> implements 组装器<A, B>
{
  private 组词器: 组词器;
  constructor(配置: 组装配置) {
    this.组词器 = new 组词器(配置.构词规则列表);
  }

  abstract 一字词组装(
    汉字: 字符,
    字形分析: A | B,
    拼写运算: Map<string, 拼音元素>,
  ): Result<元素序列, Error>;

  多字词组装(
    词: 字符[],
    字形分析: (A | B)[],
    拼写运算: Map<string, 拼音元素>[],
  ) {
    const 汉字列表 = Array.from(词);
    const 全部元素序列: 元素序列[] = [];
    for (const [i, 汉字] of 汉字列表.entries()) {
      const 元素序列 = this.一字词组装(汉字, 字形分析[i]!, 拼写运算[i]!);
      if (!元素序列.ok) return 元素序列;
      全部元素序列.push(元素序列.value);
    }
    return this.组词器.组词(全部元素序列);
  }
}

class 默认组装器 extends 按规则构词 {
  static readonly type = "默认";
  private 取码器: 取码器;

  constructor(private 配置: 组装配置) {
    super(配置);
    this.取码器 = new 取码器(
      this.配置.决策,
      this.配置.决策空间,
      this.配置.线性化决策,
      this.配置.源映射,
      this.配置.条件映射,
      this.配置.最大码长,
      this.配置.分类器,
      this.配置.记录取码元素,
    );
  }

  一字词组装(
    汉字: 字符,
    字形分析: 基本字符字形分析,
    拼写运算: Map<string, 拼音元素>,
  ) {
    const 汉字分析: 基本汉字分析 = {
      汉字,
      拼写运算,
      ...字形分析,
      自定义元素: this.配置.自定义分析映射.get(汉字) ?? new Map(),
    };
    return ok({
      元素序列: this.取码器.取码(汉字分析),
      sources: 字形分析.sources,
    });
  }
}

class 星空键道组装器 extends 按规则构词<默认部件分析, 星空键道复合体分析> {
  static readonly type = "星空键道";
  constructor(private 配置: 组装配置) {
    super(配置);
  }

  编码长度(元素: 元素) {
    const 键盘映射 = this.配置.键盘配置.mapping;
    let value = 键盘映射[元素.获取名称()]!;
    while (是归并(value)) {
      value = 键盘映射[value.element]!;
    }
    return value.length;
  }

  一字词组装(
    _: 字符,
    字形分析: (默认部件分析 | 星空键道复合体分析) & 来源和兼容标记,
    拼写运算: Map<string, 拼音元素>,
  ) {
    const 元素序列: 强类型元素位或编码[] = [
      { element: 拼写运算.get("键道声母")!, index: 0 },
      { element: 拼写运算.get("键道韵母")!, index: 0 },
    ];
    if (
      "首部字根序列" in 字形分析 &&
      字形分析.首部字根序列.length > 0 &&
      字形分析.余部字根序列.length > 0
    ) {
      for (const 字根 of 字形分析.首部字根序列) {
        const 名称 = 字根 instanceof 部件字根 ? 字根.元素 : 字根;
        for (let i = 0; i < this.编码长度(名称); i++) {
          元素序列.push({ element: 名称, index: i });
        }
      }
      元素序列.splice(2 + 2); // 首部最多取两个形码
      for (const 字根 of 字形分析.余部字根序列) {
        const 名称 = 字根 instanceof 部件字根 ? 字根.元素 : 字根;
        for (let i = 0; i < this.编码长度(名称); i++) {
          元素序列.push({ element: 名称, index: i });
        }
      }
      元素序列.splice(2 + 4); // 一共最多取四个形码
    } else {
      for (const 字根 of 字形分析.字根序列) {
        const 名称 = 字根 instanceof 部件字根 ? 字根.元素 : 字根;
        for (let i = 0; i < this.编码长度(名称); i++) {
          元素序列.push({ element: 名称, index: i });
        }
      }
      元素序列.splice(2 + 4); // 一共最多取四个形码
    }
    // 不足四个形码时补一次末码（双编码字根补其第二码）。
    if (元素序列.length > 2 && 元素序列.length < 6) {
      元素序列.push(元素序列[元素序列.length - 1]!);
    }
    return ok({
      元素序列,
      sources: 字形分析.sources,
    });
  }
}

const 组装 = (
  配置: 组装配置,
  拼音分析结果: 拼音分析结果,
  字形分析结果: 字形分析结果,
  追踪?: {
    开始: (拼音条目: 拼音分析结果[number]) => void;
    输出: (项: 组装条目, 来源: 拼音分析结果[number]) => void;
  },
) => {
  const { 分析结果 } = 字形分析结果;
  const 组装结果: 组装条目[] = [];
  const 来源列表: 拼音分析结果 = [];
  const 组装器 = 获取注册表().创建组装器(配置.组装器 || "默认", 配置)!;
  for (const 拼音条目 of 拼音分析结果) {
    const { 词, 拼音, 频率, 元素映射 } = 拼音条目;
    if (
      词.length > 1 &&
      !配置.构词规则列表.some((rule) => 匹配词长(rule, 词.length))
    )
      continue;
    追踪?.开始(拼音条目);
    const 元素序列列表: 元素序列[] = [];
    if (词.length === 1) {
      const 字 = 词[0]!;
      for (const 字形分析 of 分析结果.get(字) ?? []) {
        const 元素序列 = 组装器.一字词组装(字, 字形分析!, 元素映射[0]!);
        if (!元素序列.ok) return 元素序列;
        元素序列列表.push(元素序列.value);
      }
    } else {
      const 单一来源元素序列列表: (元素序列 & { hash: string })[] = [];
      for (const 来源 of 配置.来源列表) {
        const 各字字形分析: 基本字符字形分析[][] = [];
        for (const 字 of 词) {
          const 分析列表 = 分析结果.get(字) ?? [];
          const 有效分析列表 = 分析列表.filter((x) => x.sources.includes(来源));
          if (有效分析列表.length === 0)
            有效分析列表.push(...分析列表.slice(0, 1));
          各字字形分析.push(有效分析列表);
        }
        for (const 组合 of 排列组合(各字字形分析)) {
          const 元素序列 = 组装器.多字词组装(词, 组合, 元素映射);
          if (!元素序列.ok) return 元素序列;
          单一来源元素序列列表.push({
            ...元素序列.value,
            sources: [来源],
            hash: 总序列化(元素序列.value.元素序列),
          });
        }
      }
      const 索引映射 = new Map<string, number>();
      for (const { hash, ...rest } of 单一来源元素序列列表) {
        const 索引 = 索引映射.get(hash);
        if (索引 !== undefined) {
          const 上一个结果 = 元素序列列表[索引]!;
          上一个结果.sources.push(...rest.sources);
        } else {
          索引映射.set(hash, 元素序列列表.length);
          元素序列列表.push(rest);
        }
      }
    }
    for (const 元素序列 of 元素序列列表) {
      组装结果.push({ 词, 元素序列, 频率, 拼音来源列表: [拼音] });
      if (追踪) 来源列表.push(拼音条目);
    }
  }
  const 去重后组装结果: 组装条目[] = [];
  const 去重后来源: 拼音分析结果 = [];
  const 索引映射 = new Map<string, number>();
  for (const [i, 组装] of 组装结果.entries()) {
    const hash = `${组装.词.map((x) => x.获取名称()).join("")}:${总序列化(组装.元素序列.元素序列)}`;
    const 索引 = 索引映射.get(hash);
    if (索引 !== undefined) {
      const 上一个组装 = 去重后组装结果[索引]!;
      上一个组装.频率 += 组装.频率;
      上一个组装.拼音来源列表.push(...组装.拼音来源列表);
    } else {
      索引映射.set(hash, 去重后组装结果.length);
      去重后组装结果.push(组装);
      if (追踪) 去重后来源.push(来源列表[i]!);
    }
  }
  if (追踪) {
    for (const [i, 项] of 去重后组装结果.entries()) {
      追踪.输出(项, 去重后来源[i]!);
    }
  }
  return ok(去重后组装结果);
};

const 动态组装 = (
  配置: 组装配置,
  拼音分析结果: 拼音分析结果,
  字形分析结果: 动态字形分析结果,
) => {
  const { 分析结果 } = 字形分析结果;
  const 组装结果: 动态组装条目[] = [];
  const 组装器 = 获取注册表().创建组装器(配置.组装器 || "默认", 配置)!;
  for (const { 词, 拼音, 频率, 元素映射 } of 拼音分析结果) {
    if (
      词.length > 1 &&
      !配置.构词规则列表.some((rule) => 匹配词长(rule, 词.length))
    )
      continue;
    const 元素序列列表: 优先表<元素序列>[] = [];
    if (词.length === 1) {
      const 汉字 = 词[0]!;
      for (const 分析优先表 of 分析结果.get(汉字) ?? []) {
        const tmp: 带条件<元素序列>[] = [];
        for (const 字形分析 of 分析优先表) {
          const 元素序列 = 组装器.一字词组装(汉字, 字形分析, 元素映射[0]!);
          if (!元素序列.ok) continue;
          tmp.push({ ...元素序列.value, 条件列表: 字形分析.条件列表 });
        }
        元素序列列表.push(
          new 优先表(tmp, 分析优先表.sources, 分析优先表.compatible),
        );
      }
    } else {
      const 各字字形分析: (优先表<基本部件分析> | 优先表<基本复合体分析>)[][] =
        [];
      for (const 字 of 词) {
        各字字形分析.push(分析结果.get(字) ?? []);
      }
      for (const 组合 of 排列组合(各字字形分析)) {
        const tmp = 贝叶斯推断(
          组合.map((x) => [...x]),
          (组合一) => {
            const 组装值 = 组装器.多字词组装(词, 组合一, 元素映射);
            return 组装值.ok
              ? 组装值.value
              : { 元素序列: [], sources: [], compatible: true };
          },
        );
        元素序列列表.push(new 优先表(tmp));
      }
    }
    for (const 元素序列 of 元素序列列表) {
      组装结果.push({ 词, 元素序列, 频率, 拼音来源列表: [拼音] });
    }
  }
  const 去重后组装结果: 动态组装条目[] = [];
  const 索引映射 = new Map<string, number>();
  for (const 组装 of 组装结果) {
    const hash = `${组装.词.map((x) => x.获取名称()).join("")}:${[...组装.元素序列].map((x) => 总序列化(x.元素序列)).join(",")}`;
    const 索引 = 索引映射.get(hash);
    if (索引 !== undefined) {
      const 上一个组装 = 去重后组装结果[索引]!;
      上一个组装.频率 += 组装.频率;
      上一个组装.拼音来源列表.push(...组装.拼音来源列表);
    } else {
      索引映射.set(hash, 去重后组装结果.length);
      去重后组装结果.push(组装);
    }
  }
  return ok(去重后组装结果);
};

export type { 动态组装条目, 基本汉字分析, 组装器, 组装条目, 组装配置 };
export { 动态组装, 星空键道组装器, 组装, 默认组装器 };
