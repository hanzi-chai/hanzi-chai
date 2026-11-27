import { describe, expect, it } from "bun:test";
import { 归并平笔 } from "../src/classifier.js";
import { 部件 } from "../src/component.js";
import type { 矢量笔画数据, 向量 } from "../src/data.js";
import { 字符 } from "../src/unicode.js";

/** 造一条「平」笔画：`z` 命令 = 平撇/平点/平捺，朝向会被记成水平 */
const 造曲线 = (
  名称: 矢量笔画数据["feature"],
  命令: "c" | "z",
  起点: 向量,
  终点: 向量,
): 矢量笔画数据 => {
  const [dx, dy] = [终点[0] - 起点[0], 终点[1] - 起点[1]];
  const 参数列表: [number, number, number, number, number, number] = [
    dx / 3,
    dy / 3,
    (dx * 2) / 3,
    (dy * 2) / 3,
    dx,
    dy,
  ];
  return {
    feature: 名称,
    start: 起点,
    curveList: [{ command: 命令, parameterList: 参数列表 }],
  };
};

const 造平笔 = (
  名称: "平撇" | "平点" | "平捺",
  起点: 向量,
  终点: 向量,
) => 造曲线(名称, "z", 起点, 终点);

const 造横 = (起点: 向量, 终点: 向量): 矢量笔画数据 => ({
  feature: "横",
  start: 起点,
  curveList: [{ command: "h", parameterList: [终点[0] - 起点[0]] }],
});

const 字 = (() => {
  const r = 字符.从码位创建(0x4e00);
  if (!r.ok) throw r.error;
  return r.value;
})();

const 造部件 = (笔画列表: 矢量笔画数据[], 不分平笔: boolean) =>
  new 部件(字, new Set(["G"] as const), false, 笔画列表, 不分平笔);

describe("归并平笔", () => {
  it("平撇/平点/平捺 分别折成撇/点/捺，z 命令改为等价的 c", () => {
    for (const [平笔, 普通] of [
      ["平撇", "撇"],
      ["平点", "点"],
      ["平捺", "捺"],
    ] as const) {
      const 折后 = 归并平笔(造平笔(平笔, [0, 0], [10, 10]));
      expect(折后.feature).toBe(普通);
      expect(折后.curveList[0]!.command).toBe("c");
    }
  });

  it("普通笔画原样返回（同一对象，不做复制）", () => {
    const 横 = 造横([0, 0], [10, 0]);
    expect(归并平笔(横)).toBe(横);
  });
});

describe("不分平笔", () => {
  // 平点在上、横在下，两者不相接
  const 笔画列表 = [造平笔("平点", [0, 0], [6, 12]), 造横([0, 20], [40, 20])];

  it("关闭时：平点算水平，与横同向 → 平行关系", () => {
    const 关系 = 造部件(笔画列表, false).查询拓扑关系(0, 1)!;
    expect(关系.map((x) => x.type)).toEqual(["平行"]);
  });

  it("打开时：平点折成点（竖直），与横 → 垂直关系，且与普通「点」件件一致", () => {
    const 关 = 造部件(笔画列表, true).查询拓扑关系(0, 1)!;
    const 普通点 = 造部件(
      [造曲线("点", "c", [0, 0], [6, 12]), 造横([0, 20], [40, 20])],
      false,
    ).查询拓扑关系(0, 1)!;
    expect(关.map((x) => x.type)).toEqual(["垂直"]);
    expect(关).toEqual(普通点);
  });

  it("打开时字形数据本身不再出现平笔", () => {
    const 部 = 造部件(笔画列表, true);
    expect(部.矢量图形.map((x) => x.feature)).toEqual(["点", "横"]);
    expect(部._笔画列表().map((x) => x.feature)).toEqual(["点", "横"]);
  });
});
