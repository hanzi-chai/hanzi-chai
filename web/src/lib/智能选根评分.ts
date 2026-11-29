import { 下转换, 筛选组装结果, type 组装条目 } from "hanzi-chai";

interface 表配置 {
  类型: "all" | "single" | "multi";
  top: number;
  模式: number[][];
}

interface 模式基态 {
  组数: Map<string, number>;
  分子: number;
}

interface 表基态 {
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

  return (条目: 组装条目[], 采用 = false) => {
    const 评分域 = new Map<string, Map<string, number>>();
    const 新基态: 表基态[] = [];
    const 表 = 表配置.map((表, ti) => {
      const 域键 = `${表.类型}:${表.top}`;
      let 序列数 = 评分域.get(域键);
      if (!序列数) {
        序列数 = new Map();
        const 对象 = 表.top
          ? 筛选组装结果(条目, { type: 表.类型, top: 表.top })
          : 条目;
        for (const 项 of 对象) {
          if (
            !表.top &&
            表.类型 !== "all" &&
            (项.词.length === 1) !== (表.类型 === "single")
          )
            continue;
          const 键 = 取序列键(项);
          序列数.set(键, (序列数.get(键) ?? 0) + 1);
        }
        评分域.set(域键, 序列数);
      }
      const 原表 = 基态?.[ti];
      const 序列差: [unknown[], number][] = [];
      for (const [键, 数] of 序列数) {
        const 差 = 数 - (原表?.序列数.get(键) ?? 0);
        if (差) 序列差.push([JSON.parse(键), 差]);
      }
      for (const [键, 数] of 原表?.序列数 ?? []) {
        if (!序列数.has(键)) 序列差.push([JSON.parse(键), -数]);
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
      if (采用) 新基态.push({ 序列数, 模式 });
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
