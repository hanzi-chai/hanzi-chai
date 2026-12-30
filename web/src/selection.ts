import { 序列化 } from "hanzi-chai";
import { sumBy } from "lodash-es";
import type { 联合条目 } from "~/atoms";

/** 重码统计的词长范围：多字词指二字及二字以上的词。 */
export const 词长范围选项 = [
  { value: "一字词", label: "一字词" },
  { value: "多字词", label: "多字词" },
  { value: "字词混合", label: "字词混合" },
] as const;

export type 词长范围 = (typeof 词长范围选项)[number]["value"];

/** 按统计范围筛词：一字词只要单字，多字词只要两字及以上。 */
export const 符合范围 = (范围: 词长范围, 词长: number) => {
  if (范围 === "一字词") return 词长 === 1;
  if (范围 === "多字词") return 词长 >= 2;
  return true;
};

/** 一组重码里的一对词，词频高的排在前面。 */
export interface 重码对 {
  甲: string;
  乙: string;
  /** 两个词的频率，前一个不低于后一个。 */
  频: [number, number];
}

/** 重码分布表的一行：一对字根撞出来的全部重码对。 */
export interface 重码行 {
  /** 原始标识：两个序列化字根以空格相连，如「口.0 白.0」。 */
  key: string;
  /** 碰撞所在的键字母，如「k」。 */
  键: string;
  /** 字根1、字根2：key 里两个字根的名字，如「口」「白」。 */
  字根1: string;
  字根2: string;
  count: number;
  /** 各行里「较低词频」那个词的总频率：这些词在输入法里都要选重才打得出来。 */
  选重词频: number;
  items: 重码对[];
}

export interface 重码统计 {
  /** 行间按「数量」降序，同数量时按「选重词频」降序。 */
  行们: 重码行[];
  /** 每个码位上多出来的词数之和。 */
  重码总数: number;
}

/**
 * 把联合结果按「哪两个字根撞了」拆成重码分布的每一行。
 * 统计二的重码分布表与元素页的选重透视都用这一份，口径必须完全一致。
 */
/**
 * 重码对的统一排序：按「较冷那个词」的词频从高到低，同频时「较热那个词」在前的在前。
 * 统计二的「重码分布→对象」列与预测「重码字根」悬浮词对共用此函数，保证两处顺序完全一致。
 */
export const 排重码对 = (对们: 重码对[]): 重码对[] =>
  [...对们].sort((a, b) => b.频[1] - a.频[1] || b.频[0] - a.频[0]);

export function 统计重码(
  combined: 联合条目[],
  范围: 词长范围,
): 重码统计 {
  const 按码分组 = new Map<string, 联合条目[]>();
  for (const item of combined) {
    if (!符合范围(范围, item.词.length)) continue;
    const key = item.全码;
    const previous = 按码分组.get(key) ?? [];
    previous.push(item);
    按码分组.set(key, previous);
  }

  const 对表 = new Map<string, 重码对[]>();
  // 每个字根对撞出来时，记下它所在的键字母（碰撞码位的全码字母）与两个字根名。
  // key 形如「口.0 白.0」，字根名去掉「.序号」后缀；键取碰撞词全码在该码位的字母。
  const 键表 = new Map<string, { 键: string; 字根1: string; 字根2: string }>();
  let 重码总数 = 0;
  for (const 组 of 按码分组.values()) {
    if (组.length < 2) continue;
    重码总数 += 组.length - 1;
    for (const [iFirst, first] of 组.entries()) {
      for (const [iSecond, second] of 组.entries()) {
        if (iFirst >= iSecond) continue;
        // 词频高的词放前面
        const [高, 低] =
          first.频率 >= second.频率 ? [first, second] : [second, first];
        const pair: 重码对 = {
          甲: 高.词.map((c) => c.获取名称()).join(""),
          乙: 低.词.map((c) => c.获取名称()).join(""),
          频: [高.频率, 低.频率],
        };
        const length = Math.max(
          first.元素序列.元素序列.length,
          second.元素序列.元素序列.length,
        );
        for (let i = 0; i < length; i++) {
          const k1 = 序列化(first.元素序列.元素序列[i]);
          const k2 = 序列化(second.元素序列.元素序列[i]);
          if (k1 === k2) continue;
          const [ck1, ck2] = [k1, k2].sort() as [string, string];
          const key = `${ck1} ${ck2}`;
          if (!键表.has(key)) {
            键表.set(key, {
              键: first.全码[i] ?? "",
              字根1: ck1.split(".")[0] ?? "",
              字根2: ck2.split(".")[0] ?? "",
            });
          }
          const previous = 对表.get(key) ?? [];
          previous.push(pair);
          对表.set(key, previous);
        }
      }
    }
  }

  const 行们 = [...对表]
    .map(([key, value]) => {
      // 对与对之间按「较冷那个词的词频」从高到低；同频时热的那个在前
      const items = 排重码对(value);
      const { 键, 字根1, 字根2 } = 键表.get(key) ?? {
        键: "",
        字根1: "",
        字根2: "",
      };
      return {
        key,
        键,
        字根1,
        字根2,
        count: items.length,
        // 同一个词撞了两个键就是两次选重，按对累加，不去重
        选重词频: sumBy(items, (对) => 对.频[1]),
        items,
      };
    })
    .sort((a, b) => b.count - a.count || b.选重词频 - a.选重词频);

  return { 行们, 重码总数 };
}

/** 选重透视的三种口径，各自对应重码分布表里的一个词长范围。 */
export type 选重模式 = "字词" | "单字" | "词语";

export const 选重口径: Record<选重模式, 词长范围> = {
  字词: "字词混合",
  单字: "一字词",
  词语: "多字词",
};

/** 三个口径的按钮文案；元素页的透视菜单与洞察弹窗共用这一份。 */
export const 选重口径项: { key: 选重模式; label: string; 短名: string }[] = [
  { key: "字词", label: "字词选重", 短名: "字词" },
  { key: "单字", label: "单字选重", 短名: "单字" },
  { key: "词语", label: "词语选重", 短名: "词语" },
];

/** 透视的三个指标：选重看重码分布，手感看差手感得分，根频看字根使用频率。 */
export type 透视指标 = "选重" | "手感" | "根频";

export const 透视指标项: { key: 透视指标; label: string }[] = [
  { key: "选重", label: "选重" },
  { key: "手感", label: "手感" },
  { key: "根频", label: "根频" },
];

export const 选重红 = "#c0392b";
export const 浅红 = "#e3a49b";
export const 选重蓝 = "#1f6fb2";
export const 浅蓝 = "#a7c4dd";

/** 「添加禁用」的字根压成对应颜色的浅色。 */
export const 选重淡色 = (色: string) =>
  色 === 选重红 ? 浅红 : 色 === 选重蓝 ? 浅蓝 : 色;

/** 行键里的一个字根是「名称.序号」，取回名称；序号不是字根的一部分。 */
export const 解析字根名 = (键: string) => {
  const 点 = 键.lastIndexOf(".");
  return 点 < 0 ? 键 : 键.slice(0, 点);
};

/**
 * 按计数排名上色：只有计数为正的字根进排名，前 10% 红、10%–30% 蓝，
 * 其余不染色（渲染时仍是墨色）。分母只算「有这个计数的字根」。
 * 选重（重码数）与手感（差手感得分）共用这一套分档，口径完全一致。
 */
export function 按计数上色(
  计数: ReadonlyMap<string, number>,
  名表: ReadonlySet<string>,
): ReadonlyMap<string, string> {
  const 有名 = [...名表].filter((名) => (计数.get(名) ?? 0) > 0);
  const 总数 = 有名.length;
  const 红名额 = Math.max(1, Math.round(总数 * 0.1));
  const 蓝名额 = Math.max(红名额, Math.round(总数 * 0.3)) - 红名额;

  const 排名 = 有名.sort((a, b) => {
    const 差 = (计数.get(b) ?? 0) - (计数.get(a) ?? 0);
    return 差 !== 0 ? 差 : a < b ? -1 : a > b ? 1 : 0;
  });

  const 色表 = new Map<string, string>();
  排名.forEach((名, 序) => {
    if (序 < 红名额) 色表.set(名, 选重红);
    else if (序 < 红名额 + 蓝名额) 色表.set(名, 选重蓝);
  });
  return 色表;
}

/**
 * 选重透视：把重码分布表里每一行的「数量」记到造成它的两个字根头上，
 * 再按数量排名上色（分档见 按计数上色）。
 */
export function 计算选重色表(
  combined: 联合条目[],
  字根名们: Iterable<string>,
  模式: 选重模式,
): ReadonlyMap<string, string> {
  const { 行们 } = 统计重码(combined, 选重口径[模式]);
  const 名表 = new Set(字根名们);
  const 计数 = new Map<string, number>();
  for (const 行 of 行们) {
    // 一行是两个字根撞在一起，两边各记一次；同名（不同序号）只记一次
    const 名们 = new Set(行.key.split(" ").map(解析字根名));
    for (const 名 of 名们) {
      if (!名表.has(名)) continue;
      计数.set(名, (计数.get(名) ?? 0) + 行.count);
    }
  }
  return 按计数上色(计数, 名表);
}

/**
 * 根频透视：统计每个字根在编码里被用到的频率，按汉字（词）频率加权。
 * 与选重/手感相反，这里标的是「很少用到」的字根：按频率升序排名，
 * 最低 10% 红、次低 20% 蓝，其余不染色（渲染时仍是墨色）。
 *
 * 一个词里同一字根出现多次只记一次该词的频率，免得长词把同一条根反复堆高；
 * 名表里从没被用到的字根频率为 0，自然落进最低档。
 *
 * 「首字母-a」「二字母-e」这类音码字根名字里带「字母」，跟字形使用频率无关，
 * 一律排除在统计与分档之外：不累加、不染色，渲染时保持墨色。
 */
export function 计算根频色表(
  combined: 联合条目[],
  字根名们: Iterable<string>,
  模式: 选重模式,
): ReadonlyMap<string, string> {
  const 范围 = 选重口径[模式];
  const 名表 = new Set([...字根名们].filter((名) => !名.includes("字母")));
  const 频率 = new Map<string, number>();
  for (const 名 of 名表) 频率.set(名, 0);
  for (const item of combined) {
    if (!符合范围(范围, item.词.length)) continue;
    const 本词 = new Set<string>();
    for (const 位 of item.元素序列.元素序列) {
      if (typeof 位 === "string") continue;
      const 名 = 位.element.获取名称();
      if (名表.has(名)) 本词.add(名);
    }
    for (const 名 of 本词) 频率.set(名, (频率.get(名) ?? 0) + item.频率);
  }
  const 排名 = [...名表].sort((a, b) => {
    const 差 = (频率.get(a) ?? 0) - (频率.get(b) ?? 0);
    return 差 !== 0 ? 差 : a < b ? -1 : a > b ? 1 : 0;
  });
  const 红名额 = Math.max(1, Math.round(排名.length * 0.1));
  const 蓝名额 = Math.max(红名额, Math.round(排名.length * 0.3)) - 红名额;
  const 色表 = new Map<string, string>();
  排名.forEach((名, 序) => {
    if (序 < 红名额) 色表.set(名, 选重红);
    else if (序 < 红名额 + 蓝名额) 色表.set(名, 选重蓝);
  });
  return 色表;
}
