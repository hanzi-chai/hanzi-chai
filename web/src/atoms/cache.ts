import type { 评估指标 } from "hanzi-chai";
import {
  err,
  GF0014映射,
  ok,
  type 元素,
  type Result,
  type 组装配置,
  决策图,
  分析拼音,
  动态组装,
  type 动态组装条目,
  type 原始词典,
  合并拼写运算,
  type 基本字形数据,
  字库,
  type 字形,
  字形库,
  字符,
  type 字符数据,
  序列化强类型决策,
  序列化强类型决策空间,
  序列化组装结果,
  type 强类型决策,
  type 强类型决策空间,
  归并组装结果,
  type 当量映射,
  来源排序,
  构建优先简码映射,
  构建强类型决策与决策空间,
  构建强类型自定义分析,
  构建组装配置,
  构建编码输入,
  添加优先简码,
  用户字形终止点,
  用户字形起始点,
  用户字符终止点,
  用户字符起始点,
  type 码表条目,
  组装,
  type 组装条目,
  type 自定义分析,
  计算全部合法元素与元素映射,
  计算拼音分析与元素映射,
  选取当前组装条目,
  type 键位分布目标,
} from "hanzi-chai";
import { atom, type createStore } from "jotai";
import { MiniDb } from "jotai-minidb";
import { sortBy } from "lodash-es";
import { 保存编码快照, 读取编码快照 } from "~/encoding-snapshot";
import { 结果签名 } from "~/母数据";
import { get预加载数据 } from "~/preload";
import { thread, type 编码条目, type 编码结果 } from "~/utils";
import {
  优先简码原子,
  决策原子,
  决策空间原子,
  分析配置原子,
  分类器原子,
  动态分析原子,
  动态自定义拆分原子,
  字形拼写运算列表原子,
  字形来源列表原子,
  字形自定义原子,
  字母表原子,
  字集指示原子,
  拼写运算自定义原子,
  数据配置原子,
  用户字形列表原子,
  用户字符列表原子,
  编码配置原子,
  自定义拆分原子,
  键盘原子,
  默认目标原子,
} from ".";
import { 位置原子, 方案序列号原子, 配置原子 } from "./config";

// 服务器资源

export const 远程原子 = atom((get) => {
  const location = get(位置原子);
  return ["admin", "algorithm"].some(
    (x) => location.pathname === `/${x}` || location.hash === `#/${x}`,
  );
});

export const 字符列表原子 = atom((): 字符数据[] => get预加载数据().字符列表);

export const 字形列表原子 = atom(
  (): 基本字形数据[] => get预加载数据().字形列表,
);

export const 可编辑字符列表原子 = atom([] as 字符数据[]);

export const 可编辑字形列表原子 = atom([] as 基本字形数据[]);

export const 默认原始词典原子 = atom((): 原始词典 => get预加载数据().原始词典);

export const 默认键位分布目标原子 = atom(
  (): 键位分布目标 => get预加载数据().键位分布目标,
);

export const 默认当量原子 = atom((): 当量映射 => get预加载数据().当量映射);

// 用户数据存储
const 用户原始词典数据库 = new MiniDb<原始词典>({ name: "原始词典" });

export const 用户原始词典原子 = 用户原始词典数据库.item("user_dictionary");

const 用户键位分布目标数据库 = new MiniDb<键位分布目标>({
  name: "键位分布目标",
});

export const 用户键位分布目标原子 =
  用户键位分布目标数据库.item("user_distribution");

const 用户当量映射数据库 = new MiniDb<当量映射>({ name: "当量映射" });

export const 用户当量映射原子 = 用户当量映射数据库.item("user_equivalence");

/** 当前生效的当量映射：用户自定义优先，否则用默认。 */
export const 当量映射原子 = atom(
  (get) => get(用户当量映射原子) ?? get(默认当量原子),
);

export const 自定义分析数据库 = new MiniDb<自定义分析>({ name: "自定义分析" });

export const 码表数据库 = new MiniDb<码表条目[]>({ name: "码表" });

export const 原始词典原子 = atom((get) => {
  return get(用户原始词典原子) ?? get(默认原始词典原子);
});

export const 词典原子 = atom((get) => {
  const 原始词典 = get(原始词典原子);
  const 字库 = get(字库原子);
  return 字库.校验词典(原始词典);
});

export const 过滤词典原子 = atom((get) => {
  const 词典 = get(词典原子);
  const 字库 = get(字库原子);
  const 字集指示 = get(字集指示原子);
  return 字库.过滤词典(词典, 字集指示);
});

export const 自定义元素映射原子 = atom((get) => {
  const 自定义元素集合 = get(自定义分析数据库.entries);
  const 字库 = get(字库原子);
  return 字库.校验自定义映射(Object.fromEntries(自定义元素集合));
});

export const 汉字集合原子 = atom((get) => {
  const 词典 = get(过滤词典原子);
  const 字库 = get(字库原子);
  return 字库.获取汉字集合(词典);
});

export const 统一字形列表原子 = atom((get) => {
  const 远程 = get(远程原子);
  if (!远程) return get(字形列表原子);
  const 可编辑字形列表 = get(可编辑字形列表原子);
  return 可编辑字形列表;
});

export const 字形库原子 = atom((get) => {
  const 远程 = get(远程原子);
  if (远程) {
    const 字形列表 = get(可编辑字形列表原子);
    return new 字形库(字形列表);
  }
  const 字形列表 = get(字形列表原子);
  const 用户字形列表 = get(用户字形列表原子);
  const 变换器列表 = get(字形拼写运算列表原子);
  return new 字形库([...字形列表, ...用户字形列表], 变换器列表);
});

export const 字库原子 = atom((get) => {
  const 远程 = get(远程原子);
  const 字形库 = get(字形库原子);
  if (远程) {
    const 字符列表 = get(可编辑字符列表原子);
    return new 字库(字符列表, 字形库, Array.from(来源排序));
  }
  const 字符列表 = get(字符列表原子);
  const 用户字符列表 = get(用户字符列表原子);
  const 字形自定义 = get(字形自定义原子);
  const 字形来源列表 = get(字形来源列表原子);
  return new 字库(
    [...字符列表, ...用户字符列表],
    字形库,
    字形来源列表,
    字形自定义,
  );
});

export const GF0014映射原子 = atom((get) => {
  const tsv = get预加载数据().GF0014;
  const map = new Map<number, { gf0014_id: number; pinyin: string[] }>();
  const 字形列表 = get(字形列表原子);
  for (const { id } of 字形列表) {
    const gf0014_id = GF0014映射.get(id);
    if (gf0014_id !== undefined) {
      map.set(id, { gf0014_id, pinyin: tsv[gf0014_id - 1] ?? [] });
    }
  }
  return map;
});

export const 如按笔顺排序字符原子 = atom((get) => {
  const 字库 = get(字库原子);
  const 全部字符 = [...字库].map(([_, x]) => x.character);
  const result = sortBy(全部字符, (c) => {
    const 首个字形 = 字库.查询字符的字形(c)?.[0];
    // 排序只需要笔画数量，不读取标准笔顺以免触发字形排版。
    return 首个字形?.笔画数() ?? 0;
  });
  return ok(result);
});

export const 字形字符映射原子 = atom((get) => {
  const 字库 = get(字库原子);
  const map = new Map<number, Set<字符>>();
  for (const [_, 字符数据] of 字库) {
    for (const { id } of 字符数据.final_extended_glyphs) {
      if (!map.has(id)) map.set(id, new Set());
      map.get(id)!.add(字符数据.character);
    }
  }
  return map;
});

export const 全部来源原子 = atom((get) => {
  const 字库 = get(字库原子);
  const 全部来源集合 = new Set<string>();
  for (const [_, { glyphs }] of 字库) {
    for (const { sources } of glyphs) {
      if (!sources) continue;
      for (const source of sources) {
        全部来源集合.add(source);
      }
    }
  }
  return sortBy(Array.from(全部来源集合), (s) => 来源排序.indexOf(s));
});

export const 下一个用户字符码位原子 = atom((get) => {
  const 用户字符列表 = get(用户字符列表原子);
  const codes = new Set(用户字符列表.map((x) => x.unicode));
  for (let i = 用户字符起始点; i <= 用户字符终止点; ++i) {
    if (!codes.has(i)) return i;
  }
  throw new Error("用户字符码位已用尽");
});

export const 下一个用户字形ID原子 = atom((get) => {
  const 用户字形列表 = get(用户字形列表原子);
  const ids = new Set(用户字形列表.map((x) => x.id));
  for (let i = 用户字形起始点; i <= 用户字形终止点; ++i) {
    if (!ids.has(i)) return i;
  }
  throw new Error("用户字形ID已用尽");
});

export const 全部合法元素原子 = atom((get) => {
  const 分类器 = get(分类器原子);
  const { 拼音元素映射 } = get(拼音元素映射原子);
  const { 自定义元素映射 } = get(自定义元素映射原子);
  const 如字符列表 = get(如按笔顺排序字符原子);
  if (!如字符列表.ok) return 如字符列表;
  const 字符列表 = 如字符列表.value;
  const 字形列表: 字形[] = [];
  for (const [_, 字形] of get(字库原子).字形迭代器()) {
    字形列表.push(字形);
  }
  return ok(
    计算全部合法元素与元素映射(
      字符列表,
      字形列表,
      分类器,
      拼音元素映射,
      自定义元素映射,
    ),
  );
});

export const 当前元素原子 = atom<元素 | undefined>(undefined);

export const 强类型决策与决策空间原子 = atom((get) => {
  const 决策 = get(决策原子);
  const 决策空间 = get(决策空间原子);
  const 全部合法元素 = get(全部合法元素原子);
  if (!全部合法元素.ok) return 全部合法元素;
  return ok(
    构建强类型决策与决策空间(决策, 决策空间, 全部合法元素.value.名称映射),
  );
});

export const 强类型决策原子 = atom(
  (get) => {
    const r = get(强类型决策与决策空间原子);
    return r.ok ? ok(r.value.决策) : r;
  },
  (_, set, action: 强类型决策) => {
    set(决策原子, 序列化强类型决策(action));
  },
);

/**
 * 母数据的签名：方案 + 每个字根的落位 + 影响数值的配置。
 * 任何一处变（搬字根、改词规则、改码表）签名就变，绝不误用旧数据。
 */
export const 母数据签名原子 = atom((get) => {
  const 决策 = get(强类型决策原子);
  return 结果签名(
    get(方案序列号原子),
    get(配置原子),
    决策.ok ? 决策.value : null,
  );
});

export const 强类型决策空间原子 = atom(
  (get) => {
    const r = get(强类型决策与决策空间原子);
    return r.ok ? ok(r.value.决策空间) : r;
  },
  (_, set, action: 强类型决策空间) => {
    set(决策空间原子, 序列化强类型决策空间(action));
  },
);

export const 决策图原子 = atom((get) => {
  const 决策 = get(强类型决策与决策空间原子);
  if (!决策.ok) return 决策;
  return ok(new 决策图(决策.value.决策));
});

export const 强类型线性化决策原子 = atom((get) => {
  const 图 = get(决策图原子);
  if (!图.ok) return 图;
  return 图.value.线性化();
});

export const 强类型翻转决策原子 = atom((get) => {
  const 决策图结果 = get(决策图原子);
  if (!决策图结果.ok) return 决策图结果;
  const 字母表 = get(字母表原子);
  return 决策图结果.value.生成翻转决策(字母表);
});

export const 拼写运算查找表原子 = atom((get) => {
  const 拼写运算自定义 = get(拼写运算自定义原子);
  return 合并拼写运算(拼写运算自定义);
});

export const 拼音元素映射原子 = atom((get) => {
  const 词典 = get(词典原子);
  const 拼写运算查找表 = get(拼写运算查找表原子);
  return 计算拼音分析与元素映射(词典, 拼写运算查找表);
});

export const 强类型自定义分析原子 = atom((get) => {
  const 字库 = get(字库原子);
  const 全部合法元素 = get(全部合法元素原子);
  if (!全部合法元素.ok) return 全部合法元素;
  const { 名称映射 } = 全部合法元素.value;
  const 自定义分析 = get(自定义拆分原子);
  const 动态自定义拆分 = get(动态自定义拆分原子);
  const 结果 = 构建强类型自定义分析(
    字库,
    名称映射,
    自定义分析,
    动态自定义拆分,
    get(分析配置原子),
    get(数据配置原子),
  );
  return ok(结果);
});

export const 字形分析配置原子 = atom((get) => {
  const 分析配置 = get(分析配置原子);
  const 强类型决策与决策空间 = get(强类型决策与决策空间原子);
  if (!强类型决策与决策空间.ok) return 强类型决策与决策空间;
  const 字形来源列表 = get(字形来源列表原子);
  const { 决策, 决策空间 } = 强类型决策与决策空间.value;
  const 强类型自定义分析 = get(强类型自定义分析原子);
  if (!强类型自定义分析.ok) return 强类型自定义分析;
  const { 自定义分析映射, 动态自定义分析映射 } = 强类型自定义分析.value;
  const 如线性化决策 = get(强类型线性化决策原子);
  if (!如线性化决策.ok) return 如线性化决策;
  const 线性化决策 = 如线性化决策.value;
  return ok({
    分析配置,
    数据配置: get(数据配置原子),
    决策,
    决策空间,
    线性化决策,
    自定义分析映射,
    动态自定义分析映射,
    字形来源列表,
  });
});

export const 如字形分析结果原子 = atom((get) => {
  const 字库 = get(字库原子);
  const 字形分析配置 = get(字形分析配置原子);
  if (!字形分析配置.ok) return 字形分析配置;
  const 汉字集合 = get(汉字集合原子);
  return 字库.分析(字形分析配置.value, 汉字集合);
});

export const 如动态字形分析结果原子 = atom((get) => {
  const 字库 = get(字库原子);
  const 字形分析配置 = get(字形分析配置原子);
  if (!字形分析配置.ok) return 字形分析配置;
  const 汉字集合 = get(汉字集合原子);
  return 字库.动态分析(字形分析配置.value, 汉字集合);
});

export const 拼音分析结果原子 = atom((get) => {
  const { 拼音分析映射: 音节表 } = get(拼音元素映射原子);
  const 词典 = get(过滤词典原子);
  return 分析拼音(音节表, 词典);
});

export const 组装配置原子 = atom((get) => {
  const { 自定义分析映射 } = get(自定义元素映射原子);
  const 决策与决策空间 = get(强类型决策与决策空间原子);
  if (!决策与决策空间.ok) return 决策与决策空间;
  const 分类器 = get(分类器原子);
  const { 决策, 决策空间 } = 决策与决策空间.value;
  const 如线性化决策 = get(强类型线性化决策原子);
  if (!如线性化决策.ok) return 如线性化决策;
  const 线性化决策 = 如线性化决策.value;
  const config = 构建组装配置(
    {
      encoder: get(编码配置原子),
      form: get(键盘原子),
      analysis: { classifier: 分类器 },
      data: { glyph_sources: get(字形来源列表原子) },
    },
    决策,
    决策空间,
    线性化决策,
    自定义分析映射,
  );
  return ok(config);
});

export const 如组装结果原子 = atom((get) => {
  const 拼音分析结果 = get(拼音分析结果原子);
  const 如字形分析结果 = get(如字形分析结果原子);
  if (!如字形分析结果.ok) return 如字形分析结果;
  const 字形分析结果 = 如字形分析结果.value;
  const config = get(组装配置原子);
  if (!config.ok) return config;
  const result = 组装(config.value, 拼音分析结果, 字形分析结果);
  return result;
});

export const 如带归并组装结果原子 = atom((get) => {
  const 如组装结果 = get(如组装结果原子);
  if (!如组装结果.ok) return 如组装结果;
  const 决策与决策空间 = get(强类型决策与决策空间原子);
  if (!决策与决策空间.ok) return 决策与决策空间;
  return ok(归并组装结果(如组装结果.value, 决策与决策空间.value.决策));
});

export const 如动态组装结果原子 = atom((get) => {
  const 拼音分析结果 = get(拼音分析结果原子);
  const 如字形分析结果 = get(如动态字形分析结果原子);
  if (!如字形分析结果.ok) return 如字形分析结果;
  const 字形分析结果 = 如字形分析结果.value;
  const config = get(组装配置原子);
  if (!config.ok) return config;
  const result = 动态组装(config.value, 拼音分析结果, 字形分析结果);
  return result;
});

export const 优先简码映射原子 = atom((get) =>
  构建优先简码映射(get(字库原子), get(优先简码原子)),
);

export const 如组装结果与优先简码原子 = atom((get) => {
  const 如组装结果 = get(如组装结果原子);
  if (!如组装结果.ok) return 如组装结果;
  const 优先简码映射 = get(优先简码映射原子);
  return ok(添加优先简码(如组装结果.value, 优先简码映射));
});

export const 如动态组装结果与优先简码原子 = atom((get) => {
  const 如动态组装结果 = get(如动态组装结果原子);
  if (!如动态组装结果.ok) return 如动态组装结果;
  const 优先简码映射 = get(优先简码映射原子);
  return ok(添加优先简码(如动态组装结果.value, 优先简码映射));
});

export const 如导出组装结果原子 = atom((get) => {
  const 词列表 = get(如组装结果与优先简码原子);
  if (!词列表.ok) return 词列表;
  return ok(序列化组装结果(词列表.value));
});

export const 如导出动态组装结果原子 = atom((get) => {
  const 词列表 = get(如动态组装结果与优先简码原子);
  if (!词列表.ok) return 词列表;
  return ok(序列化组装结果(词列表.value));
});

export const 如前端输入原子 = atom((get) => {
  const 配置 = get(配置原子);
  const 动态分析 = get(动态分析原子);
  const 序列化词列表 = 动态分析
    ? get(如导出动态组装结果原子)
    : get(如导出组装结果原子);
  if (!序列化词列表.ok) return 序列化词列表;

  return ok(
    构建编码输入(
      配置,
      序列化词列表.value,
      get(用户键位分布目标原子) ?? get(默认键位分布目标原子),
      get(用户当量映射原子) ?? get(默认当量原子),
    ),
  );
});

export const 如编码结果原子 = atom(async (get) => {
  const 默认目标 = get(默认目标原子);
  const 如前端输入 = get(如前端输入原子);
  if (!如前端输入.ok) return 如前端输入;
  const 方案 = get(方案序列号原子);
  const 输入 = 如前端输入.value;
  const { key, result: 已存结果 } = await 读取编码快照(方案, 输入, 默认目标);
  if (已存结果) return ok(已存结果);
  const result = await thread.spawn<[编码结果, 评估指标]>("encode", [
    输入,
    默认目标,
  ]);
  if (key) void 保存编码快照(方案, key, result);
  return ok(result);
});

export interface 联合条目 extends 组装条目, Omit<编码条目, "词"> {}

export const 联合结果原子 = atom(async (get) => {
  const 动态 = get(动态分析原子);
  const 如线性化 = 动态 ? get(强类型决策原子) : undefined;
  if (如线性化 && !如线性化.ok) return 如线性化;
  const 如组装 = 动态 ? get(如动态组装结果原子) : get(如组装结果原子);
  if (!如组装.ok) return 如组装;
  const 组装结果 = 如线性化?.ok
    ? 选取当前组装条目(如组装.value as 动态组装条目[], 如线性化.value)
    : (如组装.value as 组装条目[]);
  const 如编码结果 = await get(如编码结果原子);
  if (!如编码结果.ok) return 如编码结果;
  const [编码结果] = 如编码结果.value;
  if (组装结果.length !== 编码结果.length) {
    return err(new Error("编码结果与组装条目数量不一致"));
  }
  const combined: 联合条目[] = [];
  for (const [i, 编码] of 编码结果.entries()) {
    const 组装 = 组装结果[i];
    if (!组装 || 组装.词.map((x) => x.获取名称()).join("") !== 编码.词) {
      return err(new Error(`找不到「${编码.词}」对应的组装条目`));
    }
    const { 词: _, ...码 } = 编码;
    combined.push({ ...组装, ...码 });
  }
  return ok(combined);
});

/**
 * 预测表「移除」行用：真按用户删掉字根映射那样重拆一遍字。
 *
 * 删除一个字根不是把它占的那几位码删掉：字根会从决策树里消失，原来靠它
 * 拆开的字会被引擎拆成更细的字根/笔画，整条编码都会变。所以这里复制一份
 * 决策、删掉名集里的字根，用新决策重新做字形分析、重新组装、重新编码。
 *
 * 只在预测弹窗里算一次，不写回任何原子、不污染缓存；与当前方案的原子
 * 完全隔离，算完直接丢掉。
 */
export interface 移除模拟结果 {
  /** 删掉映射后重新分析、组装、编码的全量联合，供「移除」行三列做全表重算。 */
  联合: 联合条目[];
  /**
   * 被移除的那个字根自身，在删掉映射后被引擎拆成了哪几个字根（按书写顺序）。
   * 传了拆字、且分析结果里找得到时才有值；找不到是 null（界面就不显示）。
   */
  拆分: string[] | null;
}

export async function 模拟移除字根(
  store: ReturnType<typeof createStore>,
  名集: ReadonlySet<string>,
  拆字?: string,
): Promise<Result<移除模拟结果, Error>> {
  const 如决策 = store.get(强类型决策原子);
  if (!如决策.ok) return 如决策;
  const 新决策: 强类型决策 = new Map(如决策.value);
  for (const 元素 of [...新决策.keys()]) {
    if (名集.has(元素.获取名称())) 新决策.delete(元素);
  }
  const 如空间 = store.get(强类型决策空间原子);
  if (!如空间.ok) return 如空间;
  const 图 = new 决策图(新决策);
  const 如线性 = 图.线性化();
  if (!如线性.ok) return 如线性;

  const 字库 = store.get(字库原子);
  const 如字形配置 = store.get(字形分析配置原子);
  if (!如字形配置.ok) return 如字形配置;
  const 新字形配置 = {
    ...如字形配置.value,
    决策: 新决策,
    决策空间: 如空间.value,
    线性化决策: 如线性.value,
  };
  // 想要「这个字根自己会被拆成什么」，就得把它纳入这次字形分析：分析只覆盖
  // 汉字集合里的字和它们用到的部件，像「齒」这种只在映射里当字根、词表里根本
  // 不出现的字本来不在集合里，查不到就成了空白。多分析一个字只多一点开销，
  // 组装只按词表取字，所以不会影响下面算出来的联合。
  const 汉字集合 = store.get(汉字集合原子);
  let 拆字字符: 字符 | undefined;
  if (拆字 !== undefined) {
    const 如全部 = store.get(全部合法元素原子);
    const 元素 = 如全部.ok ? 如全部.value.名称映射.get(拆字) : undefined;
    if (元素 instanceof 字符) 拆字字符 = 元素;
  }
  const 分析集合 =
    拆字字符 !== undefined && !汉字集合.has(拆字字符)
      ? new Set(汉字集合).add(拆字字符)
      : 汉字集合;
  const 如字形分析 = 字库.分析(新字形配置, 分析集合);
  if (!如字形分析.ok) return 如字形分析;

  // 被移除的字根自己会怎么拆：直接取删掉映射后分析结果里的首选拆分。
  let 拆分: string[] | null = null;
  if (拆字 !== undefined) {
    const 分析们 =
      拆字字符 !== undefined
        ? 如字形分析.value.分析结果.get(拆字字符)
        : // 字库里查不到这个字时（没有字形数据）退回按名字找，找得到就用
          [...如字形分析.value.分析结果].find(
            ([字]) => 字.获取名称() === 拆字,
          )?.[1];
    const 首选 = 分析们?.[0];
    if (首选) 拆分 = 首选.字根序列.map((根) => 根.获取名称());
  }

  const 如组装配置 = store.get(组装配置原子);
  if (!如组装配置.ok) return 如组装配置;
  const 新组装配置: 组装配置 = {
    ...如组装配置.value,
    决策: 新决策,
    决策空间: 如空间.value,
    线性化决策: 如线性.value,
  };
  const 如组装 = 组装(
    新组装配置,
    store.get(拼音分析结果原子),
    如字形分析.value,
  );
  if (!如组装.ok) return 如组装;
  const 原始词列表 = 如组装.value;
  const 优先简码映射 = store.get(优先简码映射原子);
  const 词列表 = 添加优先简码(原始词列表, 优先简码映射);

  const 序列化词列表 = 序列化组装结果(词列表);
  const 输入 = 构建编码输入(
    store.get(配置原子),
    序列化词列表,
    store.get(用户键位分布目标原子) ?? store.get(默认键位分布目标原子),
    store.get(用户当量映射原子) ?? store.get(默认当量原子),
  );
  const 结果 = await thread.spawn<[编码结果, 评估指标]>("encode", [
    输入,
    store.get(默认目标原子),
  ]);
  const [编码表] = 结果;
  return ok({
    拆分,
    联合: 词列表.map((词条, i) => {
      const { 词, ...码 } = 编码表[i] ?? {
        全码: "",
        简码: "",
        全码排名: 0,
        简码排名: 0,
      };
      return {
        ...(原始词列表[i] ?? { ...词条, 拼音来源列表: [] }),
        ...码,
      };
    }),
  });
}
