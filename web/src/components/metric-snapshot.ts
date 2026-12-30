import type { 部分目标类型 } from "hanzi-chai";

/**
 * 指标表对照快照：只存每格指标数值 + 当前配置摘要（用于说明改了什么），
 * 最多保留最近 30 次改动前的那一份，按方案存 localStorage。
 */

export interface 单元格行 {
  tier: string;
  type: string;
  subtype: string;
  value?: number;
}

const 列分隔符 = "\u0001";

export const 单元格键 = (row: 单元格行) =>
  `${row.tier}${列分隔符}${row.type}${列分隔符}${row.subtype}`;

export const 最多快照数 = 30;

const 快照存盘版本 = 1;
const 快照存盘键前缀 = "chai:metricSnapshots:";
const 存盘字符上限 = 3_000_000;

/** 一项配置的摘要：标量给出可读值，结构体给指纹（能逐条比的另外留着原结构）。 */
export interface 配置项 {
  标签: string;
  值?: string;
  指纹: string;
  结构?: unknown;
  逐条比?: boolean;
}

/** 只挑和统计结果直接相关的几项，避免把整份配置塞进快照。 */
export interface 摘要用配置 {
  encoder?: {
    assembler?: string;
    max_length?: number;
    auto_select_length?: number;
    auto_select_pattern?: string;
    select_keys?: string[];
    rules?: unknown[];
    short_code?: unknown[];
    sources?: unknown;
    conditions?: unknown;
    short_code_list?: unknown[];
  };
  form?: {
    alphabet?: string;
    mapping_type?: number;
    mapping?: unknown;
    mapping_space?: unknown;
    mapping_variables?: unknown;
    mapping_generators?: unknown;
  };
  algebra?: unknown;
  analysis?: unknown;
  data?: unknown;
}

export interface 摘要用资源 {
  词典?: unknown;
  当量?: unknown;
  分布目标?: unknown;
}

const 标量项 = (标签: string, 值: string): 配置项 => ({
  标签,
  值: 值 === "" ? "（空）" : 值,
  指纹: 值,
});

const 哈希 = (文本: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < 文本.length; i++) {
    h ^= 文本.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
};

const 结构项 = (标签: string, 结构: unknown, 逐条比 = false): 配置项 => ({
  标签,
  指纹: 哈希(JSON.stringify(结构 ?? null)),
  结构,
  逐条比,
});

const 是映射表 = (结构: unknown): 结构 is Record<string, unknown> =>
  !!结构 && typeof 结构 === "object" && !Array.isArray(结构);

const 取键串 = (值: unknown): string | undefined => {
  if (值 === null) return "（空）";
  if (typeof 值 === "string") return 值.toUpperCase() || "（空）";
  if (Array.isArray(值) && 值.every((x) => typeof x === "string")) {
    return 值.join("").toUpperCase() || "（空）";
  }
  return undefined;
};

/** 「这次改了什么」里的一段：普通文字，或需要照元素页画出来的字根。 */
export type 改动片段 = { 文字: string } | { 字根: string };

const 描述记录 = (旧: unknown, 新: unknown, 最多 = 5): 改动片段[][] => {
  const 旧表 = (旧 ?? {}) as Record<string, unknown>;
  const 新表 = (新 ?? {}) as Record<string, unknown>;
  const 条: 改动片段[][] = [];
  for (const 键 of new Set([...Object.keys(旧表), ...Object.keys(新表)])) {
    const 前有 = 键 in 旧表;
    const 后有 = 键 in 新表;
    const 前值 = 旧表[键];
    const 后值 = 新表[键];
    if (前有 && 后有 && JSON.stringify(前值) === JSON.stringify(后值)) continue;
    const 前串 = 前有 ? 取键串(前值) : undefined;
    const 后串 = 后有 ? 取键串(后值) : undefined;
    if (!前有) {
      const 说明 = 后串 ? `（新增 ${后串}）` : "（新增）";
      条.push([{ 字根: 键 }, { 文字: 说明 }]);
    } else if (!后有) {
      const 说明 = 前串 ? `（删除，原 ${前串}）` : "（删除）";
      条.push([{ 字根: 键 }, { 文字: 说明 }]);
    } else if (前串 && 后串) {
      条.push([{ 字根: 键 }, { 文字: `（${前串}→${后串}）` }]);
    } else {
      条.push([{ 字根: 键 }, { 文字: "（有改动）" }]);
    }
  }
  if (条.length > 最多) {
    const 总数 = 条.length;
    return [...条.slice(0, 最多), [{ 文字: `等 ${总数} 项` }]];
  }
  return 条;
};

export const 取配置摘要 = (
  配置: 摘要用配置,
  资源: 摘要用资源 = {},
): 配置项[] => {
  const 编码 = 配置.encoder ?? {};
  const 键盘 = 配置.form ?? {};
  return [
    标量项("组装器", 编码.assembler ?? "默认"),
    标量项("最大码长", String(编码.max_length ?? "-")),
    标量项("顶屏码长", String(编码.auto_select_length ?? "-")),
    标量项("顶屏模式", 编码.auto_select_pattern ?? ""),
    标量项("选择键", (编码.select_keys ?? []).join(" ")),
    结构项("多字词规则", 编码.rules),
    结构项("简码规则", 编码.short_code),
    结构项("优先简码", 编码.short_code_list),
    结构项("取码来源", 编码.sources),
    结构项("取码条件", 编码.conditions),
    标量项("字母表", 键盘.alphabet ?? ""),
    标量项("映射类型", String(键盘.mapping_type ?? "-")),
    结构项("元素映射", 键盘.mapping, true),
    结构项("映射变量", 键盘.mapping_variables),
    结构项("映射生成器", 键盘.mapping_generators),
    结构项("拆分规则", 配置.analysis),
    结构项("拼写运算", 配置.algebra),
    结构项("字库数据", 配置.data),
    结构项("上传词典", 资源.词典),
    结构项("上传当量", 资源.当量),
    结构项("键位分布目标", 资源.分布目标),
  ];
};

export const 描述改动 = (旧: 配置项[], 新: 配置项[]): 改动片段[][] => {
  const 新表 = new Map(新.map((项) => [项.标签, 项]));
  const 条: 改动片段[][] = [];
  for (const 前 of 旧) {
    const 后 = 新表.get(前.标签);
    if (!后 || 前.指纹 === 后.指纹) continue;
    if (前.值 !== undefined && 后.值 !== undefined) {
      条.push([{ 文字: `${前.标签} ${前.值} → ${后.值}` }]);
      continue;
    }
    const 明细 =
      前.逐条比 && 后.逐条比 && 是映射表(前.结构) && 是映射表(后.结构)
        ? 描述记录(前.结构, 后.结构)
        : [];
    if (明细.length) 条.push(...明细);
    else 条.push([{ 文字: `${前.标签}有改动` }]);
  }
  return 条;
};

export const 段落文本 = (段落: 改动片段[][]) =>
  段落
    .map((条) => 条.map((段) => ("文字" in 段 ? 段.文字 : 段.字根)).join(""))
    .join("；");

const 数据相同 = (a: 单元格行[], b: 单元格行[]) => {
  if (a.length !== b.length) return false;
  const 值 = new Map(a.map((row) => [单元格键(row), row.value]));
  for (const row of b) {
    const key = 单元格键(row);
    if (!值.has(key) || 值.get(key) !== row.value) return false;
  }
  return true;
};

interface 快照项 {
  行: 单元格行[];
  改动: 改动片段[][];
}

interface 表格快照 {
  当前: { 行: 单元格行[]; 配置: 配置项[] };
  历史: 快照项[];
  /** 指标还没算完时先变了的配置，等新表出来再拿它比对，避免漏掉改动说明。 */
  待比配置?: 配置项[];
}

const 快照表 = new Map<部分目标类型, 表格快照>();

type 存盘格 = [string, string, string, number | undefined];

interface 存盘项 {
  行: 存盘格[];
  改: 改动片段[][];
}

interface 存盘配置项 {
  标签: string;
  值?: string;
  指纹: string;
  逐条比?: boolean;
  结构?: unknown;
}

interface 存盘表 {
  行: 存盘格[];
  配: 存盘配置项[];
  历: 存盘项[];
  待?: 存盘配置项[];
}

const 压数值 = (行: 单元格行[]): 存盘格[] =>
  行.map(({ tier, type, subtype, value }) => [tier, type, subtype, value]);

const 解数值 = (格: 存盘格[]): 单元格行[] =>
  格.map(([tier, type, subtype, value]) => ({ tier, type, subtype, value }));

const 压配置 = (配置: 配置项[]): 存盘配置项[] =>
  配置.map((项) => ({
    标签: 项.标签,
    值: 项.值,
    指纹: 项.指纹,
    逐条比: 项.逐条比,
    结构: 项.逐条比 ? 项.结构 : undefined,
  }));

const 解配置 = (项: 存盘配置项[]): 配置项[] =>
  项.map((x) => ({
    标签: x.标签,
    值: x.值,
    指纹: x.指纹,
    逐条比: x.逐条比,
    结构: x.结构,
  }));

const 快照存盘键 = (方案: string) => `${快照存盘键前缀}${方案}`;

const 序列化快照 = (类型: 部分目标类型[], 保留: number) => {
  const 表: Record<string, 存盘表> = {};
  for (const type of 类型) {
    const 记录 = 快照表.get(type);
    if (!记录) continue;
    表[type] = {
      行: 压数值(记录.当前.行),
      配: 压配置(记录.当前.配置),
      历: 记录.历史
        .slice(0, 保留)
        .map((项) => ({ 行: 压数值(项.行), 改: 项.改动 })),
      待: 记录.待比配置 ? 压配置(记录.待比配置) : undefined,
    };
  }
  return 表;
};

const 写入存盘 = (方案: string) => {
  try {
    const 类型 = [...快照表.keys()];
    const 键 = 快照存盘键(方案);
    if (!类型.length) {
      localStorage.removeItem(键);
      return;
    }
    for (const 保留 of [最多快照数, 15, 8, 3, 0]) {
      const 内容 = JSON.stringify({
        v: 快照存盘版本,
        表: 序列化快照(类型, 保留),
      });
      if (内容.length > 存盘字符上限 && 保留 > 0) continue;
      try {
        localStorage.setItem(键, 内容);
        return;
      } catch {
        // 配额不够，换更小的一份再试
      }
    }
    localStorage.removeItem(键);
  } catch {
    // 隐私模式 / 禁用存储：本次会话内仍能对照，只是关掉页面就没了
  }
};

let 已恢复方案: string | null = null;

const 确保已恢复 = (方案: string) => {
  if (已恢复方案 === 方案) return;
  已恢复方案 = 方案;
  快照表.clear();
  try {
    const 原始 = JSON.parse(
      localStorage.getItem(快照存盘键(方案)) ?? "null",
    ) as { v?: number; 表?: Record<string, 存盘表> } | null;
    if (原始?.v !== 快照存盘版本 || !原始.表) return;
    for (const [type, 存] of Object.entries(原始.表)) {
      if (!Array.isArray(存?.行) || !Array.isArray(存?.历)) continue;
      const 当前行 = 解数值(存.行);
      const 历史 = 存.历
        .filter((项) => Array.isArray(项?.行) && Array.isArray(项?.改))
        .map((项) => ({ 行: 解数值(项.行), 改动: 项.改 }));
      快照表.set(type as 部分目标类型, {
        当前: { 行: 当前行, 配置: 解配置(存.配 ?? []) },
        历史,
        待比配置: 存.待 ? 解配置(存.待) : undefined,
      });
    }
  } catch {
    // 存盘损坏就当没有，不影响本次会话继续记
  }
};

export type { 快照项 };

export const 清空对照历史 = (方案: string) => {
  确保已恢复(方案);
  for (const 记录 of 快照表.values()) 记录.历史 = [];
  写入存盘(方案);
};

export const 记录数值 = (
  type: 部分目标类型,
  行: 单元格行[],
  配置: 配置项[],
  方案: string,
): 快照项[] => {
  确保已恢复(方案);
  const 记录 = 快照表.get(type);
  if (!记录) {
    快照表.set(type, { 当前: { 行, 配置 }, 历史: [] });
    写入存盘(方案);
    return [];
  }
  if (记录.当前.行 === 行) return 记录.历史;
  if (数据相同(记录.当前.行, 行)) {
    if (记录.当前.配置 !== 配置) {
      记录.待比配置 ??= 记录.当前.配置;
      记录.当前 = { 行, 配置 };
      写入存盘(方案);
    } else {
      记录.当前 = { 行, 配置 };
    }
    return 记录.历史;
  }
  const 改动说明 = 描述改动(记录.待比配置 ?? 记录.当前.配置, 配置);
  记录.历史 = [
    {
      行: 记录.当前.行,
      改动: 改动说明,
    },
    ...记录.历史,
  ].slice(0, 最多快照数);
  记录.待比配置 = undefined;
  记录.当前 = { 行, 配置 };
  写入存盘(方案);
  return 记录.历史;
};