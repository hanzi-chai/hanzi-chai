import { describe, expect, it } from "bun:test";
import { 部件 } from "../src/component.js";
import type { 矢量笔画数据 } from "../src/data.js";
import { 字符 } from "../src/unicode.js";

const 字 = (() => {
  const r = 字符.从码位创建(0x4e00);
  if (!r.ok) throw r.error;
  return r.value;
})();

const 造 = (笔画列表: 矢量笔画数据[]) =>
  new 部件(字, new Set(["G"] as const), false, 笔画列表);

const 横 = (x0: number, x1: number, y: number): 矢量笔画数据 => ({
  feature: "横",
  start: [x0, y],
  curveList: [{ command: "h", parameterList: [x1 - x0] }],
});

const 竖 = (x: number, y0: number, y1: number): 矢量笔画数据 => ({
  feature: "竖",
  start: [x, y0],
  curveList: [{ command: "v", parameterList: [y1 - y0] }],
});

/** 一个开口框：三笔互相连着，自身切不开；两个上下叠起来就是 吕 那种散件 */
const 框 = (y: number): 矢量笔画数据[] => [
  竖(10, y, y + 20),
  横(10, 40, y + 20),
  竖(40, y, y + 20),
];

const 切 = (容器: 部件, 根: 部件, 退化: Record<string, unknown>) =>
  容器
    .生成二进制切片列表(根, 退化 as never)
    .map((b) => 容器.二进制转索引(b));

describe("散件不隔开", () => {
  // 散件：两横上下叠放
  const 两横根 = 造([横(10, 90, 0), 横(10, 90, 20)]);

  it("空隙里夹着一条与根不相交的短竖 → 算隔开，不许跨笔（瓦 里 乓下）", () => {
    const 容器 = 造([横(10, 90, 0), 竖(50, 5, 15), 横(10, 90, 20)]);
    expect(切(容器, 两横根, {})).toEqual([[0, 2]]);
    expect(切(容器, 两横根, { 散件不隔开: true })).toEqual([]);
  });

  it("长竖从空隙中穿过去（与两横相交）→ 不算隔开（勤 里 革 的竖穿过 二 的两横）", () => {
    const 容器 = 造([横(10, 90, 0), 竖(50, -40, 60), 横(10, 90, 20)]);
    expect(切(容器, 两横根, { 散件不隔开: true })).toEqual([[0, 2]]);
  });

  it("只看「有一段落在缝里」，不看整笔是否都在缝里（切向无限长，长笔也算）", () => {
    const 超长 = 造([横(10, 90, 0), 横(-2000, 2000, 10), 横(10, 90, 20)]);
    const 结果 = 切(超长, 两横根, { 散件不隔开: true });
    expect(结果.some((x) => x.join() === "0,2")).toBe(false); // [0,2] 仍被拦
    expect(结果.some((x) => x.join() === "0,1")).toBe(true); // 相邻的一对不受影响
  });

  it("只从端点挂下去、不与根相交（连）→ 仍算隔开（瓦 里 乓下：竖提挂在顶横端点上）", () => {
    const 容器 = 造([横(10, 90, 0), 竖(10, 0, 60), 横(10, 90, 20)]);
    expect(切(容器, 两横根, { 散件不隔开: true })).toEqual([]);
  });

  it("两横落在相邻笔画上 → 照常认", () => {
    const 容器 = 造([横(10, 90, 0), 横(10, 90, 20)]);
    expect(切(容器, 两横根, { 散件不隔开: true })).toEqual([[0, 1]]);
  });

  it("每一刀都要过：三 的空隙里各夹一条整横 → 拦", () => {
    const 三根 = 造([横(10, 90, 0), 横(10, 90, 20), 横(10, 90, 40)]);
    const 被隔 = 造([
      横(10, 90, 0),
      竖(50, 5, 15),
      横(10, 90, 20),
      竖(50, 25, 35),
      横(10, 90, 40),
    ]);
    const 含 = (列表: number[][], 目标: number[]) =>
      列表.some((x) => x.join() === 目标.join());
    expect(含(切(被隔, 三根, {}), [0, 2, 4])).toBe(true);
    expect(含(切(被隔, 三根, { 散件不隔开: true }), [0, 2, 4])).toBe(false);
    const 连续 = 造([横(10, 90, 0), 横(10, 90, 20), 横(10, 90, 40)]);
    expect(切(连续, 三根, { 散件不隔开: true })).toEqual([[0, 1, 2]]);
  });

  it("吕 这种「每块内部都连着」的叠放也算散件：中间插一笔就拦", () => {
    const 吕根 = 造([...框(0), ...框(40)]);
    const 干净 = 造([...框(0), ...框(40)]);
    const 夹一笔 = 造([...框(0), 横(10, 40, 30), ...框(40)]);
    expect(切(干净, 吕根, { 散件不隔开: true })).toEqual([
      [0, 1, 2, 3, 4, 5],
    ]);
    expect(切(夹一笔, 吕根, {})).toEqual([[0, 1, 2, 4, 5, 6]]);
    expect(切(夹一笔, 吕根, { 散件不隔开: true })).toEqual([]);
  });

  it("只有斜线切得开的根也算散件；夹在中间的笔画不在它的缝里 → 照常放行", () => {
    // 两笔都是 45° 斜笔，x、y 范围都交叠，只有 135° 斜线切得开
    const 斜甲: 矢量笔画数据 = {
      feature: "撇",
      start: [40, 20],
      curveList: [{ command: "c", parameterList: [10, 10, 30, 30, 40, 40] }],
    };
    const 斜乙: 矢量笔画数据 = {
      feature: "撇",
      start: [10, 40],
      curveList: [{ command: "c", parameterList: [10, 10, 20, 20, 30, 30] }],
    };
    const 根 = 造([斜甲, 斜乙]);
    const 容器 = 造([斜甲, 竖(50, 44, 56), 斜乙]);
    expect(切(容器, 根, { 散件不隔开: true })).toEqual([[0, 2]]);
  });

  it("切不开的根（人：两笔共用起点）不是散件，跨笔不拦", () => {
    const 撇: 矢量笔画数据 = {
      feature: "撇",
      start: [50, 0],
      curveList: [{ command: "c", parameterList: [-10, 20, -20, 30, -30, 40] }],
    };
    const 捺: 矢量笔画数据 = {
      feature: "捺",
      start: [50, 0],
      curveList: [{ command: "c", parameterList: [10, 20, 20, 30, 30, 40] }],
    };
    const 人根 = 造([撇, 捺]);
    const 容器 = 造([撇, 横(10, 90, 50), 捺]);
    expect(切(容器, 人根, { 散件不隔开: true })).toEqual([[0, 2]]);
  });
});
