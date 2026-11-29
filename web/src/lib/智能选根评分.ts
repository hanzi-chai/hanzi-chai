import {
  下转换,
  type 创建静态选根组装,
  筛选组装结果,
  type 组装条目,
} from "hanzi-chai";

interface 表配置 {
  类型: "all" | "single" | "multi";
  top: number;
  模式: number[][];
}

interface 模式基态 {
  组数: Map<string, number>;
  分子: number;
}

type 组装变动 = NonNullable<
  ReturnType<ReturnType<typeof 创建静态选根组装>>["变动"]
>;

interface 表基态 {
  排名?: 组装条目[];
  序列数: Map<string, number>;
  模式: 模式基态[];
}

/** 基态保留各表切片的序列和投影分组。频率或条目数改变时仍按变体重新取前 N。 */
export function 创建选根评分(表配置: 表配置[], 码长: number, 键数: number) {
  const 表模式 = 表配置.map((表) =>
    表.模式.map((空位) => {
      const 保留 = Array.from({ length: 码长 }, (_, i) => !空位.includes(i));
      const 阶 = 保留.filter((位) => !位).length;
      return {
        投影: (序列: unknown[]) =>
          JSON.stringify(保留.map((位, i) => (位 ? 序列[i] : "*"))),
        分子: (组数: number) => (阶 ? 组数 ** 2 : Math.max(0, 组数 - 1)),
        除数: 阶 ? 2 * 键数 ** 阶 : 1,
      };
    }),
  );
  let 基态: 表基态[] | undefined;
  const 序列缓存 = new WeakMap<组装条目, string>();
  const 取序列键 = (条目: 组装条目) => {
    let 键 = 序列缓存.get(条目);
    if (键 === undefined) {
      const { 元素序列 } = 条目.元素序列;
      键 = JSON.stringify(
        Array.from({ length: 码长 }, (_, i) => {
          const 位 = 元素序列[i];
          return 位 === undefined ? "ε" : 下转换(位);
        }),
      );
      序列缓存.set(条目, 键);
    }
    return 键;
  };

  return (取条目: () => 组装条目[], 采用 = false, 变动?: 组装变动) => {
    const 增量 = 采用 ? undefined : 变动;
    const 已移除 = 增量 && new Set(增量.移除);
    const 新条目可排序 = 增量?.加入.every(({ 频率 }) => Number.isFinite(频率));
    const 排名缓存 = new Map<表配置["类型"], 组装条目[]>();
    const 评分域 = new Map<string, Map<string, number>>();
    const 新基态: 表基态[] = [];
    const 表 = 表配置.map((表, ti) => {
      const 域键 = `${表.类型}:${表.top}`;
      const 截取 = 表.top > 0;
      const 原表 = 基态?.[ti];
      let 序列数 = 评分域.get(域键);
      let 排名: 组装条目[] | undefined;
      const 差值 = new Map<string, number>();
      const 计入 = (条目: 组装条目, 变化: number) => {
        const 键 = 取序列键(条目);
        差值.set(键, (差值.get(键) ?? 0) + 变化);
      };
      if (增量 && 原表 && (!截取 || (原表.排名 && 新条目可排序))) {
        if (原表.排名 && 截取) {
          const 新入榜 = 前若干(
            原表.排名,
            已移除!,
            增量.加入.filter((项) => 匹配类型(项, 表.类型)),
            Math.trunc(表.top),
            增量.比较词序,
          );
          const 原入榜 = new Set(原表.排名.slice(0, 表.top));
          for (const 项 of 新入榜) {
            if (!原入榜.delete(项)) 计入(项, 1);
          }
          for (const 项 of 原入榜) 计入(项, -1);
        } else {
          for (const 项 of 增量.移除) if (匹配类型(项, 表.类型)) 计入(项, -1);
          for (const 项 of 增量.加入) if (匹配类型(项, 表.类型)) 计入(项, 1);
        }
      } else {
        if (采用 && 截取) {
          排名 = 排名缓存.get(表.类型);
          if (!排名) {
            排名 = 筛选组装结果(取条目(), { type: 表.类型, top: 0 });
            排名缓存.set(表.类型, 排名);
          }
        }
        if (!序列数) {
          序列数 = new Map();
          const 对象 = 排名
            ? 排名.slice(0, 表.top)
            : 截取
              ? 筛选组装结果(取条目(), { type: 表.类型, top: 表.top })
              : 取条目();
          for (const 项 of 对象) {
            if (!截取 && !匹配类型(项, 表.类型)) continue;
            const 键 = 取序列键(项);
            序列数.set(键, (序列数.get(键) ?? 0) + 1);
          }
          评分域.set(域键, 序列数);
        }
        for (const [键, 数] of 序列数) {
          const 差 = 数 - (原表?.序列数.get(键) ?? 0);
          if (差) 差值.set(键, 差);
        }
        for (const [键, 数] of 原表?.序列数 ?? []) {
          if (!序列数.has(键)) 差值.set(键, -数);
        }
      }
      const 序列差: [unknown[], number][] = [];
      for (const [键, 差] of 差值) {
        if (差) 序列差.push([JSON.parse(键), 差]);
      }

      let 值 = 0;
      const 模式: 模式基态[] = [];
      for (const [mi, 统计] of 表模式[ti]!.entries()) {
        const 原模式 = 原表?.模式[mi];
        const 组差 = new Map<string, number>();
        for (const [序列, 差] of 序列差) {
          const 键 = 统计.投影(序列);
          组差.set(键, (组差.get(键) ?? 0) + 差);
        }
        let 分子 = 原模式?.分子 ?? 0;
        const 组数 = 采用 ? new Map(原模式?.组数) : undefined;
        for (const [键, 差] of 组差) {
          if (!差) continue;
          const 原数 = 原模式?.组数.get(键) ?? 0;
          const 新数 = 原数 + 差;
          分子 += 统计.分子(新数) - 统计.分子(原数);
          if (组数) {
            if (新数) 组数.set(键, 新数);
            else 组数.delete(键);
          }
        }
        值 += 分子 / 统计.除数;
        if (组数) 模式.push({ 组数, 分子 });
      }
      if (采用)
        新基态.push({
          序列数: 序列数!,
          模式,
          排名: 排名?.every(({ 频率 }) => Number.isFinite(频率))
            ? 排名
            : undefined,
        });
      return { 值 };
    });
    return {
      表,
      采用: () => {
        if (采用) 基态 = 新基态;
      },
    };
  };
}

const 匹配类型 = (条目: 组装条目, 类型: 表配置["类型"]) =>
  类型 === "all" || (条目.词.length === 1) === (类型 === "single");

/** 原有条目的相对次序固定，只需将换入条目合入排名前缀。 */
function 前若干(
  原排名: 组装条目[],
  已移除: ReadonlySet<组装条目>,
  加入: 组装条目[],
  上限: number,
  比较词序: 组装变动["比较词序"],
) {
  const 比较 = (甲: 组装条目, 乙: 组装条目) =>
    乙.频率 - 甲.频率 || 比较词序(甲, 乙);
  加入.sort(比较);
  const 入榜: 组装条目[] = [];
  let 原下标 = 0;
  let 新下标 = 0;
  while (入榜.length < 上限) {
    while (原下标 < 原排名.length && 已移除.has(原排名[原下标]!)) 原下标++;
    const 原 = 原排名[原下标];
    const 新 = 加入[新下标];
    if (新 && (!原 || 比较(新, 原) < 0)) {
      入榜.push(新);
      新下标++;
    } else if (原) {
      入榜.push(原);
      原下标++;
    } else break;
  }
  return 入榜;
}
