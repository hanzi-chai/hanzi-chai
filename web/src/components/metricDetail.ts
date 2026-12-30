import { 指法标签列表, type 部分目标类型 } from "hanzi-chai";
import { type 联合条目, 部分目标类型名称映射 } from "~/atoms";
import { 取指法集合 } from "~/fingering";

/** 一段可着色的详情文字；灰色表示「该字词不在当前层级内」。 */
export interface 详情片段 {
  文本: string;
  灰色: boolean;
}

/** 一个单元格的详情：网页只显示前 200 行；完整数据只在点「复制」时按需生成。 */
export interface 单元格详情 {
  标题: string;
  副标题: string;
  // 纯文本，用于宽度估算与校验（与网页显示一致）
  正文: string;
  // 结构化正文，渲染时逐段着色
  行: 详情片段[][];
  // 与「行」一一对应的重码字数；只有离散分组有，供弹窗按重码数重排行间顺序
  行重码数?: number[];
  // 不受 200 行限制的完整数据，用户点「复制」时才执行。
  // 传 true 时按重码数从多到少排列，与弹窗当前显示顺序一致。
  复制(按重码数?: boolean): string;
}

export type 详情分组 = "效率" | "离散" | "手感";

/** 按「全码 / 简码」类别共享的投影：三张表只需各投影一次，不重复遍历字库。 */
export interface 条目 {
  词: string;
  码: string;
  长: number;
  频率: number;
  排名: number;
  单字: boolean;
}

export interface 共享投影 {
  // 全部条目按频率降序（即频率全序），组内也天然保持降序
  全部条目: 条目[];
  码组: Map<string, 条目[]>;
}

export interface 详情参数 {
  type: 部分目标类型;
  tiers: { top?: number }[];
  lengths: number[];
  投影: 共享投影;
  // 表格里实际显示的子列（全零列已隐藏），含列头用的「整组」
  可见子列?: Partial<Record<详情分组, string[]>>;
  // 引擎实际使用的当量映射（用户自定义优先），用于「当量」明细里的单键对数值
  当量映射?: Map<string, number>;
}

export interface 详情查询 {
  取(tier: string, group: string, subtype: string): 单元格详情;
  取键(key: string): 单元格详情;
}

// 与 libchai 的默认指法标签一致，只取实际启用的前六项
const 标签顺序 = 指法标签列表.slice(0, 6);
// 网页详情正文最多 200 行；第 201 行起既不显示，也不在后台生成
const 最大正文行数 = 200;
// 每行按不超过 40 字估算，留一点余量避免浏览器再次折行
const 每行估算字数 = 38;
const 分隔符 = "\u0001";

const 纯文本片段 = (文本: string): 详情片段[] => [{ 文本, 灰色: false }];

export const 单元格键 = (tier: string, group: string, subtype: string) =>
  `${tier}${分隔符}${group}${分隔符}${subtype}`;

const 解析键 = (key: string) => {
  const [tier = "", group = "", subtype = ""] = key.split(分隔符);
  return { tier, group, subtype };
};

const 默认子列 = (lengths: number[]): Record<详情分组, string[]> => ({
  效率: [...lengths.map((l) => `${l} 键`), "整组"],
  离散: [...lengths.map((l) => `${l} 键`), "合计", "整组"],
  手感: ["当量", ...标签顺序, "整组"],
});

/** 后台需要预先备好的所有单元格键（隐藏的全零列不预计算）。 */
export const 生成详情键列表 = (参数: 详情参数): string[] => {
  // 「加权」行的明细与「全部」完全重复，界面上已取消它的弹窗，
  // 这里也不再为它准备数据（手感分组每层都要扫一遍全表，省下的是实打实的开销）。
  const 层级列表 = [
    ...参数.tiers.map((t) => (t.top === undefined ? "全部" : `前 ${t.top}`)),
  ];
  const 默认 = 默认子列(参数.lengths);
  const 子列: Record<详情分组, string[]> = {
    效率: 参数.可见子列?.效率 ?? 默认.效率,
    离散: 参数.可见子列?.离散 ?? 默认.离散,
    手感: 参数.可见子列?.手感 ?? 默认.手感,
  };
  const keys: string[] = [];
  // 数据格优先，「整组」列头只在「全部」层级准备，用户更容易先点到前者
  for (const tier of 层级列表) {
    for (const group of ["效率", "离散", "手感"] as const) {
      for (const sub of 子列[group]) {
        if (sub === "整组" && tier !== "全部") continue;
        keys.push(单元格键(tier, group, sub));
      }
    }
  }
  return keys;
};

/** 一次映射出某个编码类别的全部条目，三张表复用同一份。 */
export const 构建共享投影 = (
  combined: 联合条目[],
  是全码: boolean,
): 共享投影 => {
  const 全部条目: 条目[] = combined
    .map((x) => {
      const 码 = 是全码 ? x.全码 : x.简码;
      return {
        词: x.词.map((c) => c.获取名称()).join(""),
        码,
        长: 码.length,
        频率: x.频率,
        排名: 是全码 ? x.全码排名 : x.简码排名,
        单字: x.词.length === 1,
      };
    })
    .filter((x) => x.长 > 0)
    .sort((a, b) => b.频率 - a.频率);

  // 遍历顺序已是频率降序，push 进去的组自然也是降序，无需逐组再排一次
  const 码组 = new Map<string, 条目[]>();
  for (const x of 全部条目) {
    const 组 = 码组.get(x.码) ?? [];
    组.push(x);
    码组.set(x.码, 组);
  }
  return { 全部条目, 码组 };
};

// 指法判定与元素页的「手感 / 预测」弹窗共用一份，见 ~/fingering

const 层级上限 = (tier: string, 总数: number) => {
  const 匹配 = /^前\s*(\d+)$/.exec(tier);
  return 匹配 ? Math.min(Number(匹配[1]), 总数) : 总数;
};

const 估算宽度 = (文本: string) => {
  let 宽 = 0;
  for (const 字符 of 文本) 宽 += 字符.charCodeAt(0) < 128 ? 0.6 : 1;
  return 宽;
};

/**
 * 字频是词库里的原始计数，绝大多数是整数（如「的」92123018）。
 * 整数直接输出，避免出现无意义的小数尾巴；非整数保留两位，便于粘贴进表格。
 */
const 格式字频 = (值: number) =>
  Number.isInteger(值) ? String(值) : String(Number(值.toFixed(2)));

/**
 * 单个键对的当量（词库里通常是一位小数，如 1.4）。
 * 缺项按 0 处理，与表格「当量」列的累加口径保持一致。
 */
const 格式当量 = (值: number | undefined) =>
  Number.isFinite(值) ? String(Number((值 as number).toFixed(3))) : "0";

interface 平铺桶 {
  行: string[];
  当前: string;
  剩余: number;
  数量: number;
  有更多: boolean;
  满: boolean;
}

interface 分组桶 {
  行: 详情片段[][];
  /** 与「行」一一对应的重码字数（同码的字词个数），供弹窗按重码数重排行间顺序。 */
  重码数们: number[];
  数量: number;
  有更多: boolean;
  满: boolean;
}

const 新平铺桶 = (): 平铺桶 => ({
  行: [],
  当前: "",
  剩余: 每行估算字数,
  数量: 0,
  有更多: false,
  满: false,
});

const 新分组桶 = (): 分组桶 => ({
  行: [],
  重码数们: [],
  数量: 0,
  有更多: false,
  满: false,
});

/** 平铺桶追加一个字词；凑满 200 行即封桶，后面的词不再处理。 */
const 追加平铺 = (b: 平铺桶, 词: string, 宽: number) => {
  if (b.满) return;
  const 需宽 = 宽 + (b.当前 ? 0.35 : 0);
  if (b.当前 && 需宽 > b.剩余) {
    b.行.push(b.当前);
    if (b.行.length >= 最大正文行数) {
      b.满 = true;
      b.有更多 = true;
      b.当前 = "";
      return;
    }
    b.当前 = 词;
    b.剩余 = 每行估算字数 - 宽;
  } else {
    b.当前 += (b.当前 ? " " : "") + 词;
    b.剩余 -= 需宽;
  }
  b.数量 += 1;
};

/** 分组桶追加一行；第 201 行只用于判定「还有更多」，不写进正文。 */
const 追加分组 = (b: 分组桶, 片段: 详情片段[], 重码数?: number) => {
  if (b.满) return;
  if (b.行.length >= 最大正文行数) {
    b.满 = true;
    b.有更多 = true;
    return;
  }
  b.行.push(片段);
  b.重码数们.push(重码数 ?? 0);
  b.数量 += 1;
};

/** 一组桶共用一次遍历；用活跃计数避免每轮都重建数组判断「是否全满」。 */
const 建分组桶集 = (subs: string[], on满?: () => void) => {
  const 桶 = new Map(subs.map((s) => [s, 新分组桶()]));
  let 活跃 = 桶.size;
  const 追加 = (sub: string | undefined, 片段: 详情片段[], 重码数?: number) => {
    const b = sub === undefined ? undefined : 桶.get(sub);
    if (!b || b.满) return;
    追加分组(b, 片段, 重码数);
    if (b.满) {
      活跃 -= 1;
      on满?.();
    }
  };
  return { 桶, 追加, 全满: () => 活跃 === 0 };
};

const 建平铺桶集 = (subs: string[]) => {
  const 桶 = new Map(subs.map((s) => [s, 新平铺桶()]));
  let 活跃 = 桶.size;
  const 追加 = (sub: string | undefined, 词: string, 宽: number) => {
    const b = sub === undefined ? undefined : 桶.get(sub);
    if (!b || b.满) return;
    追加平铺(b, 词, 宽);
    if (b.满) 活跃 -= 1;
  };
  const 收尾 = () => {
    for (const b of 桶.values()) if (!b.满 && b.当前) b.行.push(b.当前);
  };
  return { 桶, 追加, 收尾, 全满: () => 活跃 === 0 };
};

interface 候选组 {
  码: string;
  长: number;
  组: 条目[];
  // 排序权重：只累加「本表词长、排名 > 0（即选重）」成员的字频，不含首选
  权重: number;
  // 同权重时按「选重成员里频率最高者」的频率全序位置稳定排序
  选重首序: number;
  // 本层级内存在选重成员所需的最小「前 N」上限
  触发序号: number;
}

export const 创建详情查询 = (参数: 详情参数): 详情查询 => {
  const { 投影, type } = 参数;
  const 是单字 = type.includes("character");
  const 表名 = 部分目标类型名称映射[type];
  // 当前目标类型分组内按频率降序的序号（不写在共享条目上，避免三表互相污染）
  const 条目组 = 投影.全部条目.filter((x) => x.单字 === 是单字);
  const 序号 = new Map<条目, number>();
  条目组.forEach((x, i) => {
    序号.set(x, i);
  });
  const 总数 = 条目组.length;
  const 指法集合 = 取指法集合();
  const 标签名 = 标签顺序.slice(0, 5);
  const 当量映射 = 参数.当量映射;

  const 缓存 = new Map<string, 单元格详情>();
  const 已生成组 = new Set<string>();
  // 表内实际层级（多字表是前 2000 / 前 5000…，单字表是前 300 / 前 500…）
  const 标准离散层级 = [
    ...new Set([
      ...参数.tiers.map((t) => (t.top === undefined ? "全部" : `前 ${t.top}`)),
      "全部",
      "加权",
    ]),
  ];
  const 已生成离散层级 = new Set<string>();
  let 已生成离散 = false;
  let 缓存候选组: 候选组[] | null = null;

  /**
   * 网页正文的一行：编码列 + 制表符，组内字词仍用空格分隔；
   * 不在本层级（或不同词长）的字词标灰。
   */
  const 组转片段 = (
    码: string,
    组: 条目[],
    上限: number,
  ): { 片段: 详情片段[]; 重码数: number } => {
    const 片段: 详情片段[] = [{ 文本: `${码}\t`, 灰色: false }];
    for (let i = 0; i < 组.length; i++) {
      const m = 组[i]!;
      if (i > 0) 片段.push({ 文本: " ", 灰色: false });
      const 位置 = 序号.get(m);
      const 在本层 = m.单字 === 是单字 && 位置 !== undefined && 位置 < 上限;
      片段.push({ 文本: m.词, 灰色: !在本层 });
    }
    // 重码字数＝这个码组里的全部字词（含灰色的越界成员，它们同样撞在这一码上）
    return { 片段, 重码数: 组.length };
  };

  /**
   * 离散的行顺序按「组内选重字词字频之和」降序。
   * 必须考虑所有编码分组才能取到真正的前 200 行，所以这里只做数值权重的
   * 一次扫描与排序；正文片段只给最终入桶的前 200 行生成，后面的行不构造。
   */
  const 取候选组 = (): 候选组[] => {
    if (缓存候选组) return 缓存候选组;
    const 全序 = new Map<条目, number>();
    for (let i = 0; i < 投影.全部条目.length; i++) {
      全序.set(投影.全部条目[i]!, i);
    }
    const 列表: 候选组[] = [];
    const 已见 = new Set<string>();
    for (const x of 投影.全部条目) {
      if (已见.has(x.码)) continue;
      已见.add(x.码);
      const 组 = 投影.码组.get(x.码) ?? [];
      let 权重 = 0;
      let 选重首序 = Infinity;
      let 触发序号 = Infinity;
      for (const m of 组) {
        // 首选（排名 0）不参与排序权重；跨词长成员不属于本表统计口径
        if (m.单字 !== 是单字 || m.排名 <= 0) continue;
        权重 += m.频率;
        选重首序 = Math.min(选重首序, 全序.get(m) ?? Infinity);
        const 位置 = 序号.get(m) ?? Infinity;
        if (位置 < 触发序号) 触发序号 = 位置;
      }
      if (权重 <= 0) continue;
      列表.push({ 码: x.码, 长: x.长, 组, 权重, 选重首序, 触发序号 });
    }
    列表.sort(
      (a, b) =>
        b.权重 - a.权重 ||
        a.选重首序 - b.选重首序 ||
        (a.码 < b.码 ? -1 : a.码 > b.码 ? 1 : 0),
    );
    缓存候选组 = 列表;
    return 列表;
  };

  /**
   * 「复制」用的完整数据，不受网页 200 行限制，只在点击时生成一次：
   * 效率每个字词占一行；离散 / 手感各字段用制表符分列，便于粘贴进 Excel。
   */
  const 生成完整文本 = (
    tier: string,
    group: string,
    subtype: string,
    按重码数 = false,
  ): string => {
    const 上限 = 层级上限(tier, 总数);
    const 码长匹配 = /^(\d+) 键$/.exec(subtype);
    const 码长 = 码长匹配 ? Number(码长匹配[1]) : undefined;
    const 行: string[] = [];

    if (group === "效率") {
      for (let i = 0; i < 上限; i++) {
        const x = 条目组[i]!;
        if (码长 !== undefined && x.长 !== 码长) continue;
        行.push(x.词);
      }
      return 行.join("\n");
    }

    // 「类型」列（层级行头）：每行「字词 + 制表符 + 字频」
    if (group === "类型") {
      for (let i = 0; i < 上限; i++) {
        const x = 条目组[i]!;
        行.push(`${x.词}\t${格式字频(x.频率)}`);
      }
      return 行.join("\n");
    }

    if (group === "离散") {
      // 「按重码数排」与网页同一口径：重码多的组在前，同数量时保持原来的权重顺序
      const 候选 = 按重码数
        ? [...取候选组()].sort((a, b) => b.组.length - a.组.length)
        : 取候选组();
      for (const c of 候选) {
        if (c.触发序号 >= 上限) continue;
        if (码长 !== undefined && c.长 !== 码长) continue;
        // 复制只保留「本层级范围内」的字词：网页里显示为灰色的
        // （不在本层级或不同词长）成员不进入剪贴板；首选仍照常保留。
        const 组内 = c.组.filter((m) => {
          const 位置 = 序号.get(m);
          return m.单字 === 是单字 && 位置 !== undefined && 位置 < 上限;
        });
        if (组内.length === 0) continue;
        行.push(`${c.码}\t${组内.map((m) => m.词).join("\t")}`);
      }
      return 行.join("\n");
    }

    if (group === "手感") {
      const 全部键对 = subtype === "当量" || subtype === "整组";
      // 「当量」列每行四列：字词、编码、词频、当量，与网页显示一致
      const 带当量 = subtype === "当量";
      // 各指法标签（同手 / 大跨 / 小跨 / 干扰 / 错手）与「三连」每行三列：字词、编码、词频
      const 带字频 =
        带当量 || subtype === "三连" || 指法集合[subtype] !== undefined;
      const 集合 = 指法集合[subtype];
      for (let i = 0; i < 上限; i++) {
        const x = 条目组[i]!;
        const 码 = x.码;
        if (subtype === "三连") {
          for (let j = 0; j + 2 < 码.length; j++) {
            const 键串 = 码.slice(j, j + 3);
            if (键串[0] === 键串[1] && 键串[1] === 键串[2]) {
              行.push(`${x.词}\t${键串}\t${格式字频(x.频率)}`);
            }
          }
          continue;
        }
        for (let j = 0; j + 1 < 码.length; j++) {
          const 键串 = 码.slice(j, j + 2);
          if (!全部键对 && !集合?.has(键串)) continue;
          行.push(
            带当量
              ? `${x.词}\t${键串}\t${格式字频(x.频率)}\t${格式当量(当量映射?.get(键串))}`
              : 带字频
                ? `${x.词}\t${键串}\t${格式字频(x.频率)}`
                : `${键串}\t${x.词}`,
          );
        }
      }
      return 行.join("\n");
    }
    return 行.join("\n");
  };

  const 写入 = (
    tier: string,
    group: string,
    subtype: string,
    行: 详情片段[][],
    有更多: boolean,
    数量: number,
    单位: string,
    行重码数?: number[],
  ) => {
    const 标题 = `${表名} · ${group} · ${subtype === "整组" ? "整列" : subtype} · ${tier}`;
    const 顺序说明 =
      group === "离散"
        ? "按组内选重字词字频之和从高到低排列"
        : "按字频从高到低排列";
    const 灰色说明 =
      group === "离散" ? " · 灰字为不在本层级的字词，只显示、不复制" : "";
    // 手感各列的行格式（复制出来的格式与网页一致）：当量四列，指法 / 三连三列
    const 格式说明 =
      group !== "手感" || subtype === "整组"
        ? ""
        : subtype === "当量"
          ? " · 每行「字词 + 编码 + 词频 + 当量」"
          : " · 每行「字词 + 编码 + 词频」";
    const 副标题 = 有更多
      ? `${顺序说明} · 仅显示前 ${最大正文行数} 行 · 点「复制」获取完整数据${灰色说明}${格式说明}`
      : `共 ${数量} ${单位} · ${顺序说明}${group === "离散" ? " · 已含首选" : ""}${灰色说明}${格式说明}`;
    const 内容 = 行.length ? 行 : [纯文本片段("（无）")];
    // 占位行「（无）」没有重码数，长度对不上就不带，弹窗自然不出排序按钮
    const 重码数们 =
      行重码数 && 行.length > 0 && 行重码数.length === 内容.length
        ? 行重码数
        : undefined;
    缓存.set(单元格键(tier, group, subtype), {
      标题,
      副标题,
      正文: 行.length
        ? 行.map((r) => r.map((s) => s.文本).join("")).join("\n")
        : "（无）",
      行: 内容,
      行重码数: 重码数们,
      复制: (按重码数?: boolean) =>
        生成完整文本(tier, group, subtype, 按重码数),
    });
  };

  /** 效率：一次遍历同时给所有码长分桶 + 整列分桶。 */
  const 生成效率组 = (tier: string, 上限: number) => {
    const { 桶, 追加, 收尾, 全满 } = 建平铺桶集([
      ...参数.lengths.map((l) => `${l} 键`),
      "整组",
    ]);
    for (let i = 0; i < 上限 && !全满(); i++) {
      const x = 条目组[i]!;
      const 宽 = 估算宽度(x.词);
      追加("整组", x.词, 宽);
      追加(`${x.长} 键`, x.词, 宽);
    }
    收尾();
    for (const [sub, b] of 桶) {
      写入(tier, "效率", sub, b.行.map(纯文本片段), b.有更多, b.数量, "个字词");
    }
  };

  /**
   * 「类型」列（左侧层级行头）的详情：该层级包含的全部字词，
   * 每行「字词 + 制表符 + 字频」，一组占一行，方便直接粘贴进表格。
   * 与「效率 · 整列」各自独立，互不影响。
   */
  const 生成类型组 = (tier: string, 上限: number) => {
    const 行: 详情片段[][] = [];
    for (let i = 0; i < 上限 && 行.length < 最大正文行数; i++) {
      const x = 条目组[i]!;
      行.push(纯文本片段(`${x.词}\t${格式字频(x.频率)}`));
    }
    写入(tier, "类型", "字频", 行, 行.length < 上限, 上限, "个字词");
  };

  /**
   * 离散：所有层级共用一份按权重排好的候选组，一次遍历分发到各层级的
   * 码长桶 / 合计 / 整列，避免每个层级都重扫一遍全表。
   */
  const 生成离散组 = (层级列表: string[]) => {
    const 上限表 = 层级列表.map((t) => 层级上限(t, 总数));
    const subs = [...参数.lengths.map((l) => `${l} 键`), "合计", "整组"];
    let 剩余桶 = 层级列表.length * subs.length;
    const 组桶 = 层级列表.map(() =>
      建分组桶集(subs, () => {
        剩余桶 -= 1;
      }),
    );
    for (const c of 取候选组()) {
      if (剩余桶 <= 0) break;
      const 命中: number[] = [];
      for (let i = 0; i < 层级列表.length; i++) {
        // 只有「本层级内确实存在被选重的同词长成员」才算一组，
        // 与表格里的离散数值口径保持一致
        if (c.触发序号 >= 上限表[i]!) continue;
        const { 桶 } = 组桶[i]!;
        const 目标 = [`${c.长} 键`, "合计", "整组"];
        if (目标.some((s) => 桶.get(s) && !桶.get(s)!.满)) 命中.push(i);
      }
      if (命中.length === 0) continue;
      for (const i of 命中) {
        const { 片段, 重码数 } = 组转片段(c.码, c.组, 上限表[i]!);
        const { 追加 } = 组桶[i]!;
        追加(`${c.长} 键`, 片段, 重码数);
        追加("合计", 片段, 重码数);
        追加("整组", 片段, 重码数);
      }
    }
    for (const [i, { 桶 }] of 组桶.entries()) {
      for (const [sub, b] of 桶) {
        写入(
          层级列表[i]!,
          "离散",
          sub,
          b.行,
          b.有更多,
          b.数量,
          "组",
          b.重码数们,
        );
      }
    }
  };

  /**
   * 手感：一次遍历拆键对，按指法位图分发到各标签桶，三连单独成桶。
   *
   * 各指法标签与「三连」的行格式为「字词 + 编码 + 词频」三列（与「当量」同款，
   * 只是少了当量那一列）；「当量」四列；「整组」沿用原来的「键对 + 字词」。
   */
  const 生成手感组 = (tier: string, 上限: number) => {
    const { 桶, 追加, 全满 } = 建分组桶集(["当量", ...标签顺序, "整组"]);
    for (let i = 0; i < 上限 && !全满(); i++) {
      const x = 条目组[i]!;
      const 码 = x.码;
      for (let j = 0; j + 2 < 码.length && !全满(); j++) {
        const 键串 = 码.slice(j, j + 3);
        if (键串[0] === 键串[1] && 键串[1] === 键串[2]) {
          追加("三连", 纯文本片段(`${x.词}\t${键串}\t${格式字频(x.频率)}`));
        }
      }
      for (let j = 0; j + 1 < 码.length && !全满(); j++) {
        const 键串 = 码.slice(j, j + 2);
        let 位图 = 0;
        for (const [k, 名称] of 标签名.entries()) {
          if (指法集合[名称]!.has(键串)) 位图 |= 1 << k;
        }
        const 片段 = 纯文本片段(`${键串}\t${x.词}`);
        // 「当量」列每行四列：字词、编码（该行的两个键）、词频、当量
        追加(
          "当量",
          纯文本片段(
            `${x.词}\t${键串}\t${格式字频(x.频率)}\t${格式当量(当量映射?.get(键串))}`,
          ),
        );
        追加("整组", 片段);
        // 同一个键对可能同时命中多个指法标签，三列片段可共用
        let 三列片段: 详情片段[] | undefined;
        for (const [k, 名称] of 标签名.entries()) {
          if ((位图 & (1 << k)) === 0) continue;
          三列片段 ??= 纯文本片段(`${x.词}\t${键串}\t${格式字频(x.频率)}`);
          追加(名称, 三列片段);
        }
      }
    }
    for (const [sub, b] of 桶) {
      写入(tier, "手感", sub, b.行, b.有更多, b.数量, "行");
    }
  };

  /** 同一「层级 × 分组」的所有子列共用一次遍历，避免逐格重复扫描全表。 */
  const 确保组 = (tier: string, group: string) => {
    if (group === "离散") {
      // 首次把表内所有层级一次性算完；之后若有表外层级被点开，只补该层级
      const 待生成 = 已生成离散
        ? 已生成离散层级.has(tier)
          ? []
          : [tier]
        : [...new Set([...标准离散层级, tier])];
      if (待生成.length) {
        生成离散组(待生成);
        for (const t of 待生成) 已生成离散层级.add(t);
        已生成离散 = true;
      }
      return;
    }
    const 键 = `${tier}${分隔符}${group}`;
    if (已生成组.has(键)) return;
    已生成组.add(键);
    const 上限 = 层级上限(tier, 总数);
    if (group === "效率") 生成效率组(tier, 上限);
    else if (group === "类型") 生成类型组(tier, 上限);
    else if (group === "手感") 生成手感组(tier, 上限);
  };

  const 取 = (tier: string, group: string, subtype: string) => {
    const key = 单元格键(tier, group, subtype);
    const 命中 = 缓存.get(key);
    if (命中) return 命中;
    确保组(tier, group);
    return (
      缓存.get(key) ?? {
        标题: `${表名} · ${group} · ${subtype} · ${tier}`,
        副标题: "按字频从高到低排列",
        正文: "（无）",
        行: [纯文本片段("（无）")],
        复制: () => "",
      }
    );
  };

  return {
    取,
    取键: (key) => {
      const { tier, group, subtype } = 解析键(key);
      return 取(tier, group, subtype);
    },
  };
};
