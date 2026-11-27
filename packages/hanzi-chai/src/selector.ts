import type { 曲线关系 } from "./bezier.js";
import type { 部件 } from "./component.js";
import type { 字根 } from "./repertoire.js";
import { type 强类型安排, 是强类型归并 } from "./utils.js";

const 默认筛选器列表: string[] = [
  "结构完整",
  "根少优先",
  "能连不交",
  "能散不连",
  "全符笔顺",
  "根形变",
  "取大优先",
];

interface 拆分字根信息 {
  字根: 字根;
  笔画索引: number[];
  笔画二进制表示: number;
}

type 拆分方式 = 拆分字根信息[];

interface 拆分环境 {
  部件图形: 部件;
  二进制字根映射: Map<number, 字根>;
  字根决策: Map<字根, 强类型安排>;
  强字根列表: 字根[];
  弱字根列表: 字根[];
}

interface 筛选器 {
  评价: (scheme: 拆分方式, environment: 拆分环境) => number[];
}

class 根少优先 implements 筛选器 {
  static readonly type = "根少优先";
  评价(scheme: 拆分方式) {
    return [scheme.length];
  }
}

/**
 * 规则：取大优先
 *
 * 让顺序靠前的字根尽量取到更多的笔画
 */
class 取大优先 implements 筛选器 {
  static readonly type = "取大优先";
  评价(scheme: 拆分方式) {
    return scheme.map((x) => -x.笔画索引.length);
  }
}

/**
 * 规则：倒序取大
 *
 * 让顺序靠后的字根尽量取到更多的笔画
 */
class 倒序取大 implements 筛选器 {
  static readonly type = "倒序取大";
  评价(scheme: 拆分方式) {
    const reversedScheme = [...scheme].reverse();
    return reversedScheme.map((x) => -x.笔画索引.length);
  }
}

/**
 * 规则：首末取大
 *
 * 让顺序首位和末位的字根尽量取到更多的笔画，其余次之
 */
class 首末取大 implements 筛选器 {
  static readonly type = "首末取大";
  评价(scheme: 拆分方式) {
    let rearrangedScheme = [...scheme];
    if (rearrangedScheme.length > 2) {
      const first = rearrangedScheme.shift()!;
      const last = rearrangedScheme.pop()!;
      rearrangedScheme = [first, last, ...rearrangedScheme];
    }
    return rearrangedScheme.map((x) => -x.笔画索引.length);
  }
}

/**
 * 规则：取小优先
 *
 * 让顺序靠前的字根尽量取到更少的笔画
 */
class 取小优先 implements 筛选器 {
  static readonly type = "取小优先";
  评价(scheme: 拆分方式) {
    return scheme.map((x) => x.笔画索引.length);
  }
}

/**
 * 规则：全符笔顺
 *
 * 各个字根中笔画的顺序连在一起是否与整个部件的笔顺相同，相同者优先
 * 该规则采集自三码郑码的文档
 *
 * @see https://www.yuque.com/smzm/zhengma/otb32d
 */
class 全符笔顺 implements 筛选器 {
  static readonly type = "全符笔顺";
  评价(scheme: 拆分方式) {
    const indices = scheme.flatMap((x) => x.笔画索引);
    const isSorted = indices.every((value, index) => value === index);
    return [Number(!isSorted)];
  }
}

/**
 * 规则：连续笔顺
 *
 * 字根是否由部件中连续的几个笔画构成，不符合此特点的字根数量少者优先。该规则采集自宇浩输入法的文档。
 *
 * @see https://shurufa.app/learn/division#符合笔顺
 */
class 连续笔顺 implements 筛选器 {
  static readonly type = "连续笔顺";
  评价(scheme: 拆分方式) {
    let unsorted = 0;
    // 如果一个字根不是由连续的笔画构成，那么称它是不连续的
    // 让不连续的字根数量少者优先
    for (const { 笔画索引 } of scheme) {
      const sortedIndices = [...笔画索引].sort((a, b) => a - b);
      const diff = (sortedIndices.at(-1) ?? 0) - (sortedIndices[0] ?? 0);
      if (sortedIndices.length !== diff + 1) {
        unsorted += 1;
      }
    }
    return [unsorted];
  }
}

/**
 * 规则：根形变
 *
 * 每个字根取「每一笔的重心」，按包围盒对齐到该字根的标准字形，再看重心的偏移。
 * 因为只对齐包围盒、只看重心，以下都不计入：整体放大、上下拉长、左右拉长、
 * 笔画本身的长短与弧度。剩下的只有笔与笔之间的相对位置，也就是「空隙」比例。
 * 偏移超过阈值的字根各计一分。
 */
class 根形变 implements 筛选器 {
  static readonly type = "根形变";
  /** 偏移达到该值即认为该根失真 */
  static 阈值 = 0.12;

  评价(scheme: 拆分方式, { 部件图形: component }: 拆分环境) {
    const 笔画列表 = component._笔画列表();
    let 失真根数 = 0;
    for (const { 字根, 笔画索引 } of scheme) {
      const 标准笔画列表 = (字根 as { _笔画列表?: () => unknown[] })
        ._笔画列表;
      // 复合体与单笔根不参与：前者有天然分隔线，后者只有一个点，必然对齐
      if (typeof 标准笔画列表 !== "function") continue;
      const 本 = 根几何(笔画索引.map((i) => 笔画列表[i]!));
      const 标 = 根几何(标准笔画列表.call(字根) as never[]);
      if (本.重心.length !== 标.重心.length) continue;
      if (本.重心.length < 2) continue;
      const 本宽 = 本.盒.x1 - 本.盒.x0;
      const 本高 = 本.盒.y1 - 本.盒.y0;
      const 标宽 = 标.盒.x1 - 标.盒.x0;
      const 标高 = 标.盒.y1 - 标.盒.y0;
      // 某个方向没有延展时（纯竖、纯横）不缩放，否则会把点全压到一边
      const 横比 = 本宽 > 0.5 ? 本宽 / Math.max(标宽, 0.001) : 1;
      const 纵比 = 本高 > 0.5 ? 本高 / Math.max(标高, 0.001) : 1;
      const 尺度 = Math.max(本宽, 本高, 1);
      for (const [i, 重心] of 本.重心.entries()) {
        const 原 = 标.重心[i]!;
        const x = 本.盒.x0 + (原[0] - 标.盒.x0) * 横比;
        const y = 本.盒.y0 + (原[1] - 标.盒.y0) * 纵比;
        const 偏移 = Math.hypot(重心[0] - x, 重心[1] - y) / 尺度;
        if (偏移 > 根形变.阈值) {
          失真根数 += 1;
          break;
        }
      }
    }
    return [失真根数];
  }
}

type 点 = [number, number];

/** 取每一笔的重心，以及全部采样点的包围盒 */
const 根几何 = (笔画列表: { curveList: { 求值(t: number): 点 }[] }[]) => {
  const 重心: 点[] = [];
  const 采样: 点[] = [];
  for (const 笔 of 笔画列表) {
    let sx = 0;
    let sy = 0;
    let n = 0;
    for (const 曲线 of 笔.curveList) {
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        const p = 曲线.求值(t);
        sx += p[0];
        sy += p[1];
        n += 1;
        采样.push(p);
      }
    }
    重心.push([sx / n, sy / n]);
  }
  const xs = 采样.map((p) => p[0]);
  const ys = 采样.map((p) => p[1]);
  return {
    重心,
    盒: {
      x0: Math.min(...xs),
      x1: Math.max(...xs),
      y0: Math.min(...ys),
      y1: Math.max(...ys),
    },
  };
};

/**
 * 规则：非形近根
 *
 * 尽量少使用被归并到其他字根的字根。该规则采集自三码郑码的文档
 *
 * @see https://www.yuque.com/smzm/zhengma/otb32d
 */
class 非形近根 implements 筛选器 {
  static readonly type = "非形近根";
  评价(scheme: 拆分方式, { 字根决策 }: 拆分环境) {
    let 形近根数量 = 0;
    for (const { 字根 } of scheme) {
      const value = 字根决策.get(字根);
      if (value && 是强类型归并(value)) {
        形近根数量 += 1;
      }
    }
    return [形近根数量];
  }
}

/**
 * 规则：强字根
 *
 * 尽量多使用特定的一些字根。该规则采集自郑码的文档
 */
class 多强字根 implements 筛选器 {
  static readonly type = "多强字根";
  评价(scheme: 拆分方式, { 强字根列表 }: 拆分环境) {
    const count = scheme.filter((x) => 强字根列表.includes(x.字根)).length;
    return [-count];
  }
}

/**
 * 规则：弱字根
 *
 * 尽量避免使用特定的一些字根
 */
class 少弱字根 implements 筛选器 {
  static readonly type = "少弱字根";
  评价(scheme: 拆分方式, { 弱字根列表 }: 拆分环境) {
    const count = scheme.filter((x) => 弱字根列表.includes(x.字根)).length;
    return [count];
  }
}

const 计算出现次数 = (
  relationType: 曲线关系["type"],
  avoidRelationType: 曲线关系["type"][],
  scheme: 拆分方式,
  component: 部件,
) => {
  let count = 0;
  for (const [i, { 笔画索引: bi }] of scheme.entries()) {
    for (const [j, { 笔画索引: bj }] of scheme.entries()) {
      if (j >= i) continue;
      let r = false;
      let a = false;
      for (const k of bi) {
        for (const l of bj) {
          const relations = component.查询拓扑关系(k, l);
          if (!relations) continue;
          r ||= relations.some((v) => v.type === relationType);
          a ||= relations.some((v) => avoidRelationType.includes(v.type));
        }
      }
      if (!a) count += Number(r);
    }
  }
  return count;
};

/**
 * 规则：能连不交
 *
 * 尽量让字根不交叉。该规则采集自五笔
 */
class 能连不交 implements 筛选器 {
  static readonly type = "能连不交";
  评价(scheme: 拆分方式, { 部件图形: component }: 拆分环境) {
    const crosses = 计算出现次数("交", [], scheme, component);
    return [crosses];
  }
}

/**
 * 规则：能散不连
 *
 * 尽量让字根不相连。该规则采集自五笔
 */
class 能散不连 implements 筛选器 {
  static readonly type = "能散不连";
  评价(scheme: 拆分方式, { 部件图形: component }: 拆分环境) {
    const connects = 计算出现次数("连", ["交"], scheme, component);
    return [connects];
  }
}

/**
 * 规则：同向笔画
 *
 * 尽量让方向相同的笔画包含在同一个字根里。该规则采集自五笔
 */
class 同向笔画 implements 筛选器 {
  static readonly type = "同向笔画";
  评价(scheme: 拆分方式, { 部件图形: component }: 拆分环境) {
    let totalCrosses = 0;
    for (const [i, { 笔画索引: bi }] of scheme.entries()) {
      for (const [j, { 笔画索引: bj }] of scheme.entries()) {
        if (j >= i) continue;
        let r = false;
        for (const k of bi) {
          for (const l of bj) {
            const oriented = component.具有同向笔画(k, l);
            r ||= oriented;
          }
        }
        totalCrosses += Number(r);
      }
    }
    return [totalCrosses];
  }
}

/**
 * 规则：结构完整
 *
 * 避免框类部件被拆散。该规则采集自宇浩输入法的文档
 *
 * @see https://shurufa.app/learn/division#结构完整
 */
class 结构完整 implements 筛选器 {
  static readonly type = "结构完整";
  评价(scheme: 拆分方式, { 二进制字根映射 }: 拆分环境) {
    const priorities = [
      "口",
      "囗",
      "冂",
      "\ue439" /* 见二 */,
      "匚",
      "凵",
      "\ue009" /* 假右角 */,
      "勹",
      "尸",
      "\ue407" /* 央三 */,
    ];
    let 破坏结构完整 = 0;
    for (const [二进制表示, 字根] of 二进制字根映射) {
      if (priorities.includes(字根.获取名称())) {
        if (
          !scheme.some(({ 笔画二进制表示 }) =>
            结构完整.contains(笔画二进制表示, 二进制表示),
          )
        ) {
          破坏结构完整 += 1;
        }
      }
    }
    return [破坏结构完整];
  }

  /**
   * @param b1 - 以二进制数表示的切片
   * @param b2 - 同上
   * @returns 第一个切片是否包含第二个切片
   */
  static contains(b1: number, b2: number) {
    return (b1 | b2) === b1;
  }
}

export type { 拆分方式, 拆分环境, 筛选器 };
export {
  倒序取大,
  全符笔顺,
  取大优先,
  取小优先,
  同向笔画,
  多强字根,
  少弱字根,
  根少优先,
  根形变,
  结构完整,
  能散不连,
  能连不交,
  连续笔顺,
  非形近根,
  首末取大,
  默认筛选器列表,
};
