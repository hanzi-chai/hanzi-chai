/**
 * 三张表共用的多重排序：最后点击的列优先级最高，逐列比较；每列三态循环。
 * 排序状态存在统一的用户设置文件里，按「排序对象」分区，各表互不干扰。
 *
 * 每列的三态顺序：默认方向 → 反方向 → 无排序 → 默认方向……
 * 以编码「频率」为例：默认降序（红下箭头），点一下升序，再点无排序（箭头不红），
 * 再点回到降序。用户没存过时用「默认」作为初始态，箭头如实显示当前方向。
 */
import { Tooltip } from "antd";
import { useMemo, useState, type ReactNode } from "react";
import {
  读排序,
  写排序,
  type 排序对象,
  type 排序方向,
  type 排序项,
} from "~/userSettings";

/** 各表首次点击前的默认排序（用户没存过时用）。 */
export const 默认排序表: Record<排序对象, 排序项[]> = {
  // 选重原始按数量降序；手感原始按得分降序；预测默认重码率升序；编码原按频率降序。
  选重: [{ 列: "count", 方向: "descend" }],
  手感: [{ 列: "得分", 方向: "descend" }],
  预测: [{ 列: "加权重码率", 方向: "ascend" }],
  编码: [{ 列: "频率", 方向: "descend" }],
  统计二: [{ 列: "数量", 方向: "descend" }],
};

/** 每列第一次点击的方向：越小越好的列先升序，数量、得分这类先降序。 */
export const 默认起始方向: Record<排序对象, Record<string, 排序方向>> = {
  选重: { 选重词频: "descend", count: "descend" },
  手感: { 得分: "descend", 大跨: "descend", 小跨: "descend", 干扰: "descend", 错手: "descend" },
  预测: {
    键: "ascend",
    加权重码率: "ascend",
    静态重码数: "descend",
    当量: "ascend",
    同手: "ascend",
    大跨: "ascend",
    小跨: "ascend",
    干扰: "ascend",
    错手: "ascend",
    三连: "ascend",
  },
  编码: { 频率: "descend" },
  统计二: {
    键: "ascend",
    根1: "ascend",
    根2: "ascend",
    选重词频: "descend",
    数量: "descend",
  },
};

/** 排序三角与优先级数字统一用蓝色。 */
const 排序蓝 = "#1677ff";

/**
 * 可排序列的表头：文字后跟一对上下三角标明方向，三角后跟数字标明优先级。
 * 命中排序时，生效方向的三角染蓝，数字＝优先级（最后点的为 1，依次递增）；
 * 未命中时两个三角都是淡灰、不显示数字。
 */
const 排序列头 = (
  排序: 排序项[],
  点排序: (列: string) => void,
  列: string,
  文字: string,
  说明: string,
): ReactNode => {
  const 级 = 排序.findIndex((x) => x.列 === 列);
  const 项 = 级 >= 0 ? 排序[级] : null;
  const 三角 = (朝上: boolean, 亮: boolean) => (
    <span
      style={{
        display: "block",
        width: 0,
        height: 0,
        borderLeft: "4px solid transparent",
        borderRight: "4px solid transparent",
        ...(朝上
          ? { borderBottom: `5px solid ${亮 ? 排序蓝 : "#d9d9d9"}` }
          : { borderTop: `5px solid ${亮 ? 排序蓝 : "#d9d9d9"}` }),
      }}
    />
  );
  return (
    <Tooltip title={说明} styles={{ root: { maxWidth: 320 } }}>
      <button
        type="button"
        onClick={() => 点排序(列)}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 3,
          border: 0,
          background: "none",
          padding: 0,
          margin: 0,
          font: "inherit",
          color: "inherit",
          cursor: "pointer",
        }}
      >
        <span style={{ borderBottom: "1px dashed rgba(0, 0, 0, 0.35)" }}>
          {文字}
        </span>
        <span style={{ display: "inline-flex", flexDirection: "column", gap: 1 }}>
          {三角(true, 项?.方向 === "ascend")}
          {三角(false, 项?.方向 === "descend")}
        </span>
        {项 && (
          <span
            style={{
              color: 排序蓝,
              fontSize: 10,
              lineHeight: 1,
              fontWeight: 600,
            }}
          >
            {级 + 1}
          </span>
        )}
      </button>
    </Tooltip>
  );
};

/**
 * 用多重排序：传入这张表的标识、默认值、原始行与每列取值函数，
 * 返回可塞进表头的 排序列头 和排好序的行。
 *
 * 「起始方向」决定某列第一次点击是升序还是降序：键、重码率这类越小越好的列
 * 先升序，数量类先降序；没写的列按升序。之后的点击在这两个方向之间来回，
 * 第三次取消该列。
 */
export const 用多重排序 = <T,>({
  对象,
  默认,
  行们,
  取值,
  起始方向,
}: {
  对象: 排序对象;
  默认: 排序项[];
  行们: T[];
  取值: (行: T, 列: string) => string | number;
  起始方向?: Record<string, 排序方向>;
}) => {
  // 没存过时以「默认」为初始态，让表头如实显示默认方向（如频率红下箭头）。
  // 三态循环：默认方向 → 反方向 → 无排序 → 默认方向。
  const [排序, set排序] = useState<排序项[]>(() => 读排序(对象) ?? 默认);
  const 点排序 = (列: string) => {
    set排序((旧) => {
      const 原项 = 旧.find((x) => x.列 === 列);
      const 其余 = 旧.filter((x) => x.列 !== 列);
      // 该列的默认方向：配置里写了用它，没写就按默认排序表里这一列的方向，再兜底升序
      const 首 =
        起始方向?.[列] ??
        默认.find((x) => x.列 === 列)?.方向 ??
        "ascend";
      const 次 = 首 === "ascend" ? "descend" : "ascend";
      let 下: 排序项[];
      if (!原项) 下 = [{ 列, 方向: 首 }, ...其余]; // 无排序 → 默认方向
      else if (原项.方向 === 首) 下 = [{ 列, 方向: 次 }, ...其余]; // 默认方向 → 反方向
      else 下 = 其余; // 反方向 → 无排序
      写排序(对象, 下);
      return 下;
    });
  };

  // 表头箭头与数据排序都用真实排序状态：无排序时该列不在数组里，箭头不亮（不红）。
  const 生效排序 = 排序;

  /** 上一列相等才看下一列；全部相等时稳定保留原始次序。 */
  const 行们排序后 = useMemo(() => {
    if (生效排序.length === 0) return 行们;
    return [...行们].sort((a, b) => {
      for (const { 列, 方向 } of 生效排序) {
        const av = 取值(a, 列);
        const bv = 取值(b, 列);
        let 比 = 0;
        if (typeof av === "number" && typeof bv === "number") 比 = av - bv;
        else 比 = String(av).localeCompare(String(bv));
        if (比 !== 0) return 方向 === "ascend" ? 比 : -比;
      }
      return 0;
    });
  }, [行们, 生效排序, 取值]);

  const 表头 = (列: string, 文字: string, 说明: string) =>
    排序列头(生效排序, 点排序, 列, 文字, 说明);

  return { 表头, 行们排序后 };
};
