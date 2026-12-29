import { bisectLeft, bisectRight } from "d3-array";
import { isEqual, range } from "lodash-es";
import { 图形盒子 } from "./affine.js";
import {
  type 分析执行环境,
  字根存在,
  推导动态分析,
  选择分析,
} from "./analysis-execution.js";
import { 区间, 拓扑, 笔画图形 } from "./bezier.js";
import { type 分类器, type 笔画名称, 默认分类器 } from "./classifier.js";
import type { 条件, 退化配置 } from "./config.js";
import type { 基本部件数据, 矢量图形数据, 结构描述字符 } from "./data.js";
import { 二笔, type 元素, 未知元素, 笔画 } from "./element.js";
import { 格式化字形ID } from "./glyph-id.js";
import { 排序, 是共线, 是小于 } from "./math.js";
import { 获取注册表 } from "./registry.js";
import type { 字形分析配置 } from "./repertoire.js";
import type { 拆分方式, 拆分环境 } from "./selector.js";
import {
  default_err,
  ok,
  type Result,
  优先表,
  type 字根,
  存在,
  type 强类型安排描述,
  type 强类型条件,
  是强类型归并,
  部件字根,
} from "./utils.js";

export interface 基本部件分析 {
  字根序列: 字根[];
  部件: 部件;
}

export const 默认退化配置: 退化配置 = {
  feature: {
    提: "横",
    捺: "点",
  } as Record<笔画名称, 笔画名称>,
  no_cross: false,
};

const 笔画名称等价 = (退化器: 退化配置, s1: 笔画名称, s2: 笔画名称) => {
  const 合并 = 退化器.feature ?? ({} as Record<笔画名称, 笔画名称>);
  const d1 = 合并[s1] ?? s1;
  const d2 = 合并[s2] ?? s2;
  return d1 === d2;
};

type 曲线位置 = [笔画索引: number, 曲线索引: number];
type 穿心区域 = [上横: 曲线位置, 下横: 曲线位置, 连笔: 曲线位置];
const 穿心区域缓存 = new WeakMap<部件, 穿心区域[]>();

function 获取穿心区域(字根: 部件) {
  const 缓存 = 穿心区域缓存.get(字根);
  if (缓存) return 缓存;
  const 曲线列表 = 字根.笔画列表.flatMap((笔画, i) =>
    笔画.curveList.map((曲线, j) => {
      const [x, y] = 曲线.获取区间();
      return {
        曲线,
        位置: [i, j] as 曲线位置,
        是横画:
          x.长度() > y.长度() &&
          (曲线.获取类型() === "linear" || 笔画.feature === "平撇"),
      };
    }),
  );
  const 横画列表 = 曲线列表.filter((x) => x.是横画);
  const 区域: 穿心区域[] = [];
  for (const 连笔 of 曲线列表.filter((x) => !x.是横画)) {
    // 框边只连横画的端点，和孤立横画一样，不构成穿心位置。
    const 相连横画 = 横画列表.filter((横画) => {
      const 关系 = 横画.曲线.计算关系(连笔.曲线);
      return 关系.type === "交" || (关系.type === "连" && 关系.first === "中");
    });
    for (const [i, a] of 相连横画.entries()) {
      for (const b of 相连横画.slice(i + 1)) {
        if (a.位置[0] !== b.位置[0]) 区域.push([a.位置, b.位置, 连笔.位置]);
      }
    }
  }
  穿心区域缓存.set(字根, 区域);
  return 区域;
}

/**
 * 计算后的部件
 *
 * 在基本部件 BasicComponent 的基础上，将 SVG 命令转换为参数曲线
 * 再基于参数曲线计算拓扑
 */
class 部件 {
  public readonly type = "component";
  public id: number;
  public name: string | undefined;
  public 笔画列表: 笔画图形[];
  public 矢量图形: 矢量图形数据;
  public 拓扑: 拓扑;
  private 图形盒子缓存?: 图形盒子;
  public 标准笔顺: string;

  constructor(数据: 基本部件数据) {
    this.id = 数据.id;
    this.name = 数据.name;
    this.矢量图形 = 数据.strokes;
    this.笔画列表 = 数据.strokes.map((x) => new 笔画图形(x));
    this.拓扑 = new 拓扑(this.笔画列表);
    this.标准笔顺 = this.获取笔画序列(默认分类器).join("");
  }

  get 图形盒子(): 图形盒子 {
    this.图形盒子缓存 ??= 图形盒子.从笔画列表构建(this.矢量图形);
    return this.图形盒子缓存;
  }

  获取名称() {
    return `字形-${格式化字形ID(this.id)}`;
  }

  _笔画列表() {
    return this.笔画列表;
  }

  _拓扑() {
    return this.拓扑;
  }

  笔画数() {
    return this.笔画列表.length;
  }

  获取笔画序列(classifier: 分类器): number[] {
    return this.笔画列表.map((stroke) => classifier[stroke.feature]);
  }

  查询拓扑关系(i: number, j: number) {
    if (i <= j) {
      return this.拓扑.关系矩阵[j]?.[i];
    } else {
      return this.拓扑.关系矩阵[i]?.[j];
    }
  }

  具有同向笔画(i: number, j: number) {
    const [smaller, larger] = 排序(i, j);
    return this.拓扑.同向笔画对.some((x) => isEqual(x, [larger, smaller]));
  }

  /**
   * 给定一个部件和一个字根，找出这个部件所有包含这个字根的方式
   * 如果部件不包含这个字根，就返回空列表
   *
   * @param 字根 - 字根
   * @param 退化配置 - 退化器
   */
  生成二进制切片列表(字根: 部件字根, 退化配置: 退化配置) {
    const { 笔画列表: 部件笔画列表, 拓扑: 部件拓扑 } = this;
    const { 笔画列表: 字根笔画列表, 拓扑: 字根拓扑 } = 字根.获取部件();
    if (部件笔画列表.length < 字根笔画列表.length) return [];
    let 切片队列: number[][] = [[]];
    for (const [字根索引, 字根笔画] of 字根笔画列表.entries()) {
      const 字根笔画前向关系列表 = 字根拓扑.关系矩阵[字根索引]?.slice(
        0,
        字根索引,
      );
      const 搜索终止 = 部件笔画列表.length - 字根笔画列表.length + 字根索引 + 1;
      for (let _ = 切片队列.length; _ !== 0; --_) {
        const 切片 = 切片队列.shift()!;
        const 搜索起始 = 切片.length ? 切片.at(-1)! + 1 : 0;
        for (const [部件索引, 部件笔画] of 部件笔画列表.entries()) {
          if (部件索引 < 搜索起始 || 部件索引 >= 搜索终止) continue;
          if (!笔画名称等价(退化配置, 部件笔画.feature, 字根笔画.feature))
            continue;
          const 部件笔画前向关系列表 = 部件拓扑.关系矩阵[部件索引]?.filter(
            (_, i) => 切片.includes(i),
          );
          if (!isEqual(部件笔画前向关系列表, 字根笔画前向关系列表)) continue;
          切片队列.push(切片.concat(部件索引));
        }
      }
      if (切片队列.length === 0) return [];
    }
    if (退化配置.no_cross) {
      const allindices = [...Array(部件笔画列表.length).keys()];
      切片队列 = 切片队列.filter((indices) => {
        const others = allindices.filter((x) => !indices.includes(x));
        const allCombinations = indices.flatMap((x) =>
          others.map((y) => 排序(x, y)),
        );
        return allCombinations.every(([x, y]) => {
          const relation = 部件拓扑.关系矩阵[y]![x]!;
          return relation.every((cr) => cr.type !== "交");
        });
      });
    }
    return 切片队列
      .filter((x) => this.验证特殊字根(字根, x, 退化配置))
      .map(this.索引转二进制.bind(this));
  }

  /**
   * 给定一个部件和一个字根，找出这个部件所有包含这个字根的方式
   * 如果部件不包含这个字根，就返回空列表
   *
   * @param 字根 - 字根
   * @param 退化配置 - 退化器
   */
  生成新二进制切片列表(字根: 部件字根, 退化配置: 退化配置) {
    const { 笔画列表: 部件笔画列表, 拓扑: 部件拓扑 } = this;
    const { 笔画列表: 字根笔画列表, 拓扑: 字根拓扑 } = 字根.获取部件();
    if (部件笔画列表.length < 字根笔画列表.length) return [];
    let 切片队列: number[][] = [[]];
    for (const [字根索引, 字根笔画] of 字根笔画列表.entries()) {
      const 字根笔画前向关系列表 = 字根拓扑.新关系矩阵[字根索引]?.slice(
        0,
        字根索引,
      );
      const 搜索终止 = 部件笔画列表.length - 字根笔画列表.length + 字根索引 + 1;
      for (let _ = 切片队列.length; _ !== 0; --_) {
        const 切片 = 切片队列.shift()!;
        const 搜索起始 = 切片.length ? 切片.at(-1)! + 1 : 0;
        for (const [部件索引, 部件笔画] of 部件笔画列表.entries()) {
          if (部件索引 < 搜索起始 || 部件索引 >= 搜索终止) continue;
          if (!笔画名称等价(退化配置, 部件笔画.feature, 字根笔画.feature))
            continue;
          const 部件笔画前向关系列表 = 部件拓扑.新关系矩阵[部件索引]?.filter(
            (_, i) => 切片.includes(i),
          );
          if (!isEqual(部件笔画前向关系列表, 字根笔画前向关系列表)) continue;
          切片队列.push(切片.concat(部件索引));
        }
      }
      if (切片队列.length === 0) return [];
    }
    切片队列 = 切片队列.filter((indices) =>
      字根拓扑.验证子图关系(部件笔画列表, 部件拓扑, indices),
    );
    if (退化配置.no_cross) {
      const allindices = [...Array(部件笔画列表.length).keys()];
      切片队列 = 切片队列.filter((indices) => {
        const others = allindices.filter((x) => !indices.includes(x));
        const allCombinations = indices.flatMap((x) =>
          others.map((y) => 排序(x, y)),
        );
        return allCombinations.every(([x, y]) => {
          const relation = 部件拓扑.新关系矩阵[y]![x]!;
          return relation?.type !== "交";
        });
      });
    }
    return 切片队列
      .filter((x) => this.验证特殊字根(字根, x, 退化配置))
      .map(this.索引转二进制.bind(this));
  }

  /**
   * 根据一个部件中包含的所有字根的情况，导出所有可能的拆分方案
   *
   * @param 全部字根二进制列表 - 部件包含的字根列表，其中每个字根用二进制表示
   * @param 必要字根二进制集合 - 部件必须包含的字根列表，其中每个字根用二进制表示
   * @param 二进制字根映射 - 从二进制表示到字根名称的映射
   *
   * 函数通过递归的方式，每次选取剩余部分的第一笔，然后在字根列表中找到包含这个笔画的所有字根
   * 将这些可能性与此前已经拆分的部分组合，得到新的拆分方案
   * 直到所有的笔画都使用完毕
   */
  生成拆分列表(
    全部字根二进制列表: number[],
    必要字根二进制集合: Set<number>,
    二进制字根映射: Map<number, 字根>,
    剪枝 = false,
  ) {
    const 拆分方式列表: 拆分方式[] = [];
    const 全部二进制 = (1 << this.笔画数()) - 1;
    const 区间和 = this.生成区间和(必要字根二进制集合);
    const 寻找下一个字根 = (
      部分和: number,
      拆分方式: number[],
      逆向累积和: number[],
    ) => {
      const 剩余和 = 全部二进制 - 部分和;
      const 剩余部分第一笔 = 1 << (31 - Math.clz32(剩余和));
      const 起始 = bisectLeft(全部字根二进制列表, 剩余部分第一笔);
      const 终止 = bisectRight(全部字根二进制列表, 剩余和);
      for (const 字根 of 全部字根二进制列表.slice(起始, 终止)) {
        if ((部分和 & 字根) !== 0) continue;
        const 新部分和 = 部分和 + 字根;
        const 新逆向累积和 = 逆向累积和.map((x) => x + 字根);
        const 新拆分方式 = 拆分方式.concat(字根);
        if (剪枝 && 新逆向累积和.some((x) => 区间和.has(x))) {
          continue;
        }
        新逆向累积和.push(字根);
        if (新部分和 === 全部二进制) {
          const res = 新拆分方式.map((v) => ({
            字根: 二进制字根映射.get(v)!,
            笔画索引: this.二进制转索引(v),
            笔画二进制表示: v,
          }));
          拆分方式列表.push(res);
        } else {
          寻找下一个字根(新部分和, 新拆分方式, 新逆向累积和);
        }
      }
    };
    寻找下一个字根(0, [], []);
    return 拆分方式列表;
  }

  生成区间和(字根集合: Set<number>) {
    const strokes = this.笔画数();
    const array = range(strokes)
      .map((x) => 1 << x)
      .reverse();
    const intervalSums = new Set<number>();
    for (let start = 0; start !== strokes - 1; ++start) {
      let sum = array[start]!;
      for (let end = start + 1; end !== strokes; ++end) {
        sum += array[end]!;
        if (字根集合.has(sum)) {
          intervalSums.add(sum);
        }
      }
    }
    return intervalSums;
  }

  索引转二进制(indices: number[]) {
    const n = this.笔画数();
    let binaryCode = 0;
    for (const index of indices) {
      binaryCode += 1 << (n - index - 1);
    }
    return binaryCode;
  }

  二进制转索引(binary: number) {
    const n = this.笔画数();
    const indices = [...Array(n).keys()];
    return indices.filter((index) => binary & (1 << (n - index - 1)));
  }

  /**
   * 对于一些特殊的字根，一般性的字根认同规则可能不足以区分它们，需要特殊处理
   * 这里判断了待拆分部件中的某些笔画究竟是不是这个字根
   *
   * @param root - 字根
   * @param indices - 笔画索引列表
   */
  验证特殊字根(root: 部件字根, indices: number[], 配置?: 退化配置) {
    if (
      配置?.no_insert_between_heng &&
      this.有横间穿心(root.获取部件(), indices)
    ) {
      return false;
    }
    const id = root.获取部件().id;
    if ([0x0020e, 0x0020f].includes(id)) {
      const [i1, _, i3] = indices as [number, number, number];
      const upperHeng = this.笔画列表[i1]!.curveList[0]!;
      const lowerHeng = this.笔画列表[i3]!.curveList[0]!;
      const lowerIsLonger = upperHeng.长度() < lowerHeng.长度();
      return id === 0x0020e ? lowerIsLonger : !lowerIsLonger;
    }
    if ([0x0040a, 0x0040c].includes(id)) {
      const [i1, i2] = indices as [number, number];
      const upperHeng = this.笔画列表[i1]!.curveList[0]!;
      const lowerHeng = this.笔画列表[i2]!.curveList[0]!;
      const lowerIsLonger = upperHeng.长度() < lowerHeng.长度();
      return id === 0x0040a ? lowerIsLonger : !lowerIsLonger;
    }
    if ([0x00258 /* 口 */, 0x00259 /* 囗 */].includes(id)) {
      // 如果大框里面没有东西，理论上无法通过图形来判断。所以这里直接比对部件 id
      if ([0x00259, 0x003a7 /* 囱字框 */].includes(this.id)) {
        return id === 0x00259;
      }
      const [i1, _, i3] = indices as [number, number, number];
      const upperLeft = this.笔画列表[i1]!.curveList[0]!.求值(0);
      const lowerRight = this.笔画列表[i3]!.curveList[0]!.求值(1);
      const xrange = new 区间(upperLeft[0], lowerRight[0]);
      const yrange = new 区间(upperLeft[1], lowerRight[1]);
      const otherStrokes = this.笔画列表.filter(
        (_, index) => !indices.includes(index),
      );
      const containsStroke = otherStrokes.some((stroke) =>
        stroke.isBoundedBy(xrange, yrange),
      );
      return id === 0x00259 ? containsStroke : !containsStroke;
    }
    if ([0x00149 /* 木无十 */, 0x00146 /* 全字头 */].includes(id)) {
      const [i1] = indices as [number];
      const attachPoint = this.笔画列表[i1]!.curveList[0]!.求值(0);
      const otherStrokes = this.笔画列表.filter(
        (_, index) => !indices.includes(index),
      );
      const otherCurves = otherStrokes.flatMap((s) => s.curveList);
      const pieAndNaIsSeparated = otherCurves.some(
        (x) =>
          x.获取类型() === "linear" &&
          是共线(x.求值(0), x.求值(1), attachPoint),
      );
      return id === 0x00149 ? pieAndNaIsSeparated : !pieAndNaIsSeparated;
    }
    return true;
  }

  private 有横间穿心(字根: 部件, 切片: number[]) {
    if (切片.length === this.笔画数()) return false;
    const 查询曲线 = ([i, j]: 曲线位置) =>
      this.笔画列表[切片[i]!]!.curveList[j];
    for (const [a, b, c] of 获取穿心区域(字根)) {
      const 前横 = 查询曲线(a);
      const 后横 = 查询曲线(b);
      const 连笔 = 查询曲线(c);
      if (!前横 || !后横 || !连笔) continue;
      const [ax, ay] = 前横.获取区间();
      const [bx, by] = 后横.获取区间();
      const 左 = Math.max(ax.起点(), bx.起点());
      const 右 = Math.min(ax.终点(), bx.终点());
      const 上 = Math.min(ay.终点(), by.终点());
      const 下 = Math.max(ay.起点(), by.起点());
      if (左 >= 右 || 上 >= 下) continue;
      const 连笔关系 = this.拓扑.关系矩阵[切片[c[0]]!]!;
      for (const [i, 笔画] of this.笔画列表.entries()) {
        if (切片.includes(i)) continue;
        // 每个矩阵单元依次记录连笔各曲线与外笔各曲线的关系。
        const 偏移 = c[1] * 笔画.curveList.length;
        for (const [j, 曲线] of 笔画.curveList.entries()) {
          if (连笔关系[i]![偏移 + j]?.type !== "交") continue;
          const 交点 = 连笔.寻找交点(曲线);
          if (!交点) continue;
          const [x, y] = 交点;
          if (左 < x && x < 右 && 上 < y && y < 下) return true;
        }
      }
    }
    return false;
  }

  生成二进制字根映射(
    部件字根列表: 部件字根[],
    退化配置: 退化配置,
    分类器: 分类器,
    匹配部件字根?: 字形分析配置["匹配部件字根"],
  ) {
    const 二进制字根映射 = new Map<number, 字根>(
      this.笔画列表.map((stroke, index) => {
        const 二进制数 = 1 << (this.笔画数() - 1 - index);
        return [二进制数, 笔画.创建(分类器[stroke.feature])];
      }),
    );
    for (const 字根部件 of 部件字根列表) {
      const 二进制列表 = 匹配部件字根
        ? 匹配部件字根(this, 字根部件)
        : this.生成新二进制切片列表(字根部件, 退化配置);
      二进制列表.map((二进制数) => 二进制字根映射.set(二进制数, 字根部件));
    }
    return 二进制字根映射;
  }

  /**
   * 通过自动拆分算法，给定字根列表，对部件进行拆分
   * 如果拆分唯一，则返回拆分结果；否则返回错误
   *
   * @param 配置 - 拆分配置
   *
   * @returns 拆分结果或错误
   */
  给出部件分析(配置: 字形分析配置): Result<默认部件分析, Error> {
    const 当前字根 = new Set(配置.字根决策.keys());
    const 必要字根 = new Set(
      [...当前字根].filter((字根) => !配置.可选字根.has(字根)),
    );
    const 退化配置 = 配置.退化配置;
    const 二进制字根映射 = this.生成二进制字根映射(
      配置.部件字根列表,
      退化配置,
      配置.分类器,
      配置.匹配部件字根,
    );
    const 字根笔画索引映射 = new Map<字根, number[][]>();
    for (const [二进制数, 字根] of 二进制字根映射) {
      const 索引 = this.二进制转索引(二进制数);
      if (索引.length === 1) continue;
      if (!字根笔画索引映射.has(字根)) 字根笔画索引映射.set(字根, [索引]);
      else 字根笔画索引映射.get(字根)!.push(索引);
    }
    const 字根二进制列表 = Array.from(二进制字根映射.keys()).sort(
      (a, b) => a - b,
    );
    const 必要字根二进制集合: Set<number> = new Set();
    for (const [二进制数, 字根] of 二进制字根映射) {
      if (必要字根.has(字根)) 必要字根二进制集合.add(二进制数);
    }
    const 拆分方式列表 = this.生成拆分列表(
      字根二进制列表,
      必要字根二进制集合,
      二进制字根映射,
    );
    const 全部拆分方式 = this.选择(
      配置,
      拆分方式列表,
      二进制字根映射,
      必要字根,
    );
    const 当前拆分方式 = 全部拆分方式.find((x) =>
      x.拆分方式.every((y) => 当前字根.has(y.字根)),
    )!;
    if (当前拆分方式 === undefined) {
      return default_err("无法找到符合当前字根集合的拆分方式");
    }
    const 字根序列 = 当前拆分方式.拆分方式.map((x) => x.字根);
    return ok({
      类型: "部件" as const,
      字根序列,
      部件: this,
      字根笔画映射: 字根笔画索引映射,
      当前拆分方式,
      全部拆分方式,
    });
  }

  /**
   * 选择最优的拆分方案
   *
   * @param 配置 - 配置
   * @param 拆分方式列表 - 拆分方案列表
   * @param 二进制字根映射 - 字根映射，从切片的二进制表示到字根名称的映射
   */
  选择(
    配置: 字形分析配置,
    拆分方式列表: 拆分方式[],
    二进制字根映射: Map<number, 字根>,
    必要字根: Set<字根>,
  ): 拆分方式与评价[] {
    const environment: 拆分环境 = {
      部件图形: this,
      二进制字根映射,
      ...配置,
    };
    const 拆分方式与评价列表 = 拆分方式列表.map((拆分方式) => {
      const 评价: Map<string, number[]> = new Map();
      for (const [name, 筛选器] of 配置.筛选器列表) {
        const 取值 = 筛选器.评价(拆分方式, environment);
        评价.set(name, 取值);
      }
      return { 拆分方式, 评价, 可用: false };
    });
    拆分方式与评价列表.sort((a, b) => {
      for (const [name, _] of 配置.筛选器列表) {
        const aValue = a.评价.get(name)!;
        const bValue = b.评价.get(name)!;
        if (是小于(aValue, bValue)) return -1;
        if (是小于(bValue, aValue)) return 1;
      }
      return 0;
    });
    const 包含可选字根列表 = 拆分方式与评价列表.map((x) =>
      x.拆分方式.map((y) => y.字根).filter((y) => !必要字根.has(y)),
    );
    for (const [index, 拆分方式与评价] of 拆分方式与评价列表.entries()) {
      拆分方式与评价.可用 = true;
      for (let prevIndex = 0; prevIndex !== index; ++prevIndex) {
        const current = 包含可选字根列表[index]!;
        const previous = 包含可选字根列表[prevIndex]!;
        if (previous.every((x) => current.includes(x))) {
          拆分方式与评价.可用 = false;
          break;
        }
      }
      if (拆分方式与评价.拆分方式.every((x) => 必要字根.has(x.字根))) {
        break;
      }
    }
    return 拆分方式与评价列表;
  }
}

interface 拆分方式与评价 {
  拆分方式: 拆分方式;
  评价: Map<string, number[]>;
  可用: boolean;
}

abstract class 部件分析器<部件分析 extends 基本部件分析 = 基本部件分析> {
  constructor(protected 配置: 字形分析配置) {}

  protected 基本分析(部件: 部件, 环境?: 分析执行环境) {
    return new 默认部件分析器(this.配置).分析(部件, 环境);
  }

  分析(_: 部件, _环境?: 分析执行环境): Result<部件分析, Error> {
    return default_err("分析未实现");
  }

  动态分析(部件: 部件): Result<优先表<部件分析>, Error> {
    return 推导动态分析((环境) => this.分析(部件, 环境));
  }
}

/**
 * 部件通过自动拆分算法分析得到的拆分结果的全部细节
 */
interface 默认部件分析 extends 基本部件分析 {
  字根笔画映射: Map<字根, number[][]>;
  当前拆分方式: 拆分方式与评价;
  全部拆分方式: 拆分方式与评价[];
  // 用于存储因为自定义而被覆盖的拆分方式
  被覆盖拆分方式?: 拆分方式与评价;
}

function 伪造拆分方式(字根序列: 字根[]): 拆分方式与评价 {
  return {
    拆分方式: 字根序列.map((字根) => ({
      字根,
      笔画索引: [0], // 自定义拆分没有笔画对应，用首笔位置兼容复合体笔顺。
      笔画二进制表示: 0,
    })),
    评价: new Map(),
    可用: true,
  };
}

class 默认部件分析器 extends 部件分析器<默认部件分析> {
  static readonly type = "默认";

  覆盖自定义(分析: 默认部件分析, 字根序列: 字根[]): 默认部件分析 {
    const 当前拆分方式 =
      分析.全部拆分方式.find((x) =>
        isEqual(
          x.拆分方式.map((y) => y.字根.获取名称()),
          字根序列.map((y) => y.获取名称()),
        ),
      ) ?? 伪造拆分方式(字根序列);
    return { ...分析, 当前拆分方式, 字根序列 };
  }

  分析(部件: 部件, 环境?: 分析执行环境): Result<默认部件分析, Error> {
    if (环境) {
      const 候选 = 环境.缓存(this.配置, 部件, () => this.动态分析(部件));
      if (!候选.ok) return 候选;
      const { 条件列表, ...分析 } = 选择分析(候选.value, 环境);
      return ok(分析);
    }
    const 如分析 = 部件.给出部件分析(this.配置);
    if (!如分析.ok) return 如分析;
    const 分析 = 如分析.value;
    const 自定义 = this.配置.自定义分析映射.get(部件);
    return ok(
      自定义 === undefined
        ? 分析
        : {
            ...this.覆盖自定义(分析, 自定义),
            被覆盖拆分方式: 分析.当前拆分方式,
          },
    );
  }

  动态分析(部件: 部件): Result<优先表<默认部件分析>, Error> {
    const 如分析 = 部件.给出部件分析(this.配置);
    if (!如分析.ok) return 如分析;
    const 分析 = 如分析.value;
    const 静态自定义 = this.配置.自定义分析映射.get(部件);
    const 自定义 =
      this.配置.动态自定义分析映射.get(部件) ??
      (静态自定义 ? [静态自定义] : undefined);
    const 候选 = 自定义
      ? 自定义.map((序列) => this.覆盖自定义(分析, 序列))
      : 分析.全部拆分方式
          .filter((x) => x.可用)
          .map((当前拆分方式) => ({
            ...分析,
            当前拆分方式,
            字根序列: 当前拆分方式.拆分方式.map((x) => x.字根),
          }));
    return ok(
      new 优先表(
        候选.map((分析) => ({
          ...分析,
          条件列表: [...new Set(分析.字根序列)]
            .filter((根) => this.配置.可选字根.has(根))
            .map(存在),
        })),
      ),
    );
  }
}

interface 首末取大部件分析 extends 基本部件分析 {
  正序取大字根序列: 字根[];
  逆序取大字根序列: 字根[];
}

class 首末取大部件分析器 extends 部件分析器<首末取大部件分析> {
  static readonly type = "首末取大";
  private 正序取大分析器: 默认部件分析器;
  private 逆序取大分析器: 默认部件分析器;

  constructor(配置: 字形分析配置) {
    super(配置);
    const 注册表 = 获取注册表();
    const 正序取大配置: 字形分析配置 = {
      ...配置,
      筛选器列表: 配置.筛选器列表.map(([name, 筛选器]) => {
        if (name === "首末取大")
          return ["取大优先", 注册表.创建筛选器("取大优先")!];
        return [name, 筛选器];
      }),
    };
    const 逆序取大配置: 字形分析配置 = {
      ...配置,
      筛选器列表: 配置.筛选器列表.map(([name, 筛选器]) => {
        if (name === "首末取大")
          return ["倒序取大", 注册表.创建筛选器("倒序取大")!];
        return [name, 筛选器];
      }),
    };
    this.正序取大分析器 = new 默认部件分析器(正序取大配置);
    this.逆序取大分析器 = new 默认部件分析器(逆序取大配置);
  }

  分析(部件: 部件, 环境?: 分析执行环境) {
    const 如结果 = this.基本分析(部件, 环境);
    if (!如结果.ok) return 如结果;
    const 分析 = 如结果.value;
    const 如正序取大分析 = this.正序取大分析器.分析(部件, 环境);
    if (!如正序取大分析.ok) return 如正序取大分析;
    const 如逆序取大分析 = this.逆序取大分析器.分析(部件, 环境);
    if (!如逆序取大分析.ok) return 如逆序取大分析;
    const 结果: 首末取大部件分析 = {
      ...分析,
      正序取大字根序列: 如正序取大分析.value.字根序列,
      逆序取大字根序列: 如逆序取大分析.value.字根序列,
    };
    return ok(结果);
  }
}

class 二笔部件分析器 extends 部件分析器<基本部件分析> {
  static readonly type = "二笔";

  前两笔和末笔(部件: 部件) {
    const 笔画列表 = 部件.获取笔画序列(this.配置.分类器);
    const [第一笔, 第二笔] = 笔画列表;
    if (!第一笔) return default_err("部件没有笔画，无法进行二笔分析");
    const 字根序列: 字根[] = [二笔.创建(第一笔, 第二笔 ?? 0)];
    if (笔画列表.length > 2) {
      const 末笔 = 笔画列表.at(-1)!;
      字根序列.push(笔画.创建(末笔));
    }
    return ok(字根序列);
  }

  分析(部件: 部件, 环境?: 分析执行环境) {
    const 静态自定义 = this.配置.自定义分析映射.get(部件);
    if (!环境 && 静态自定义) {
      return ok({ 部件, 字根序列: 静态自定义 });
    }
    const 自定义 =
      this.配置.动态自定义分析映射.get(部件) ??
      (静态自定义 ? [静态自定义] : undefined);
    if (环境 && 自定义) {
      const { 字根序列 } = 选择分析(
        自定义.map((字根序列) => ({
          字根序列,
          条件列表: [...new Set(字根序列)]
            .filter((根) => this.配置.可选字根.has(根))
            .map(存在),
        })),
        环境,
      );
      return ok({ 部件, 字根序列 });
    }
    const 根 = this.配置.部件字根列表.find((x) => x.获取部件() === 部件);
    if (根 && 字根存在(this.配置, 根, 环境)) {
      return ok({ 部件, 字根序列: [根] });
    }
    const 序列 = this.前两笔和末笔(部件);
    return 序列.ok ? ok({ 部件, 字根序列: 序列.value }) : 序列;
  }
}

function 计算张码补码(
  字根序列: 字根[],
  分类器: 分类器,
  结构符?: 结构描述字符,
): 二笔 {
  // 在补码时，竖钩视为竖，横折弯钩视为折
  const 笔画合并 = [0, 1, 2, 3, 4, 5, 2, 5];
  const 首根笔顺 = 字根序列[0]!.获取笔画序列(分类器);
  const 末根笔顺 = 字根序列.at(-1)!.获取笔画序列(分类器);
  const 首根首笔 = 笔画合并[首根笔顺[0]!]!;
  const 末根末笔 = 笔画合并[末根笔顺.at(-1)!]!;
  // 单笔画补码用 61 表示
  if (字根序列.length === 1 && 首根笔顺.length === 1) {
    return 二笔.创建(6, 1);
  }
  // 并型和左下围，首 + 末；其他情况，末 + 首
  const 补码顺取 = /[⿰⿲⿺]/.test(结构符 ?? "");
  return 补码顺取
    ? 二笔.创建(首根首笔, 末根末笔)
    : 二笔.创建(末根末笔, 首根首笔);
}

interface 张码部件分析 extends 默认部件分析 {
  补码: 二笔;
  准码元: 未知元素;
}

class 张码部件分析器 extends 部件分析器<张码部件分析> {
  static readonly type = "张码";

  添加张码特殊分析(分析: 默认部件分析) {
    const 补码 = 计算张码补码(分析.字根序列, this.配置.分类器);
    const 存在相交 = 分析.当前拆分方式.评价.get("能连不交")?.[0] ?? 0;
    const 准码元 = 分析.当前拆分方式.拆分方式.length === 2 && 存在相交 > 0;
    return ok({
      ...分析,
      补码,
      准码元: 准码元 ? new 未知元素("true") : new 未知元素("false"),
    });
  }

  分析(部件: 部件, 环境?: 分析执行环境) {
    const 分析 = this.基本分析(部件, 环境);
    return 分析.ok ? this.添加张码特殊分析(分析.value) : 分析;
  }
}

interface 逸码拆分方式 {
  字根: 字根[];
  补码: 字根[];
}

interface 逸码部件分析 extends 基本部件分析 {
  余二拆分方式: 逸码拆分方式;
  余一拆分方式: 逸码拆分方式;
  笔画拆分方式: 逸码拆分方式;
}

class 逸码部件分析器 extends 部件分析器<逸码部件分析> {
  static readonly type = "逸码";

  private 限制字根数量(拆分方式: 拆分方式, n: number, 图形: 部件) {
    const get = (i: number) =>
      二笔.创建(this.配置.分类器[图形._笔画列表()[i]!.feature]!, 0);
    const 新拆分方式 = {
      字根: 拆分方式.slice(0, n).map((x) => x.字根),
      补码: [] as 字根[],
    };
    if (拆分方式.length <= n) {
      for (const 笔画 of 拆分方式.at(-1)!.笔画索引) {
        新拆分方式.补码.push(get(笔画));
      }
      while (新拆分方式.补码.length < 6) {
        新拆分方式.补码.push(新拆分方式.补码.at(-1)!);
      }
    } else {
      const 全部笔画 = range(图形.笔画数());
      const 已用笔画 = new Set(拆分方式.slice(0, n).flatMap((x) => x.笔画索引));
      const 未用笔画 = 全部笔画.filter((x) => !已用笔画.has(x));
      未用笔画.map((x) => 新拆分方式.字根.push(get(x)));
      while (新拆分方式.补码.length < 6) {
        新拆分方式.补码.push(新拆分方式.字根.at(-1)!);
      }
    }
    return 新拆分方式;
  }

  private 自定义限制字根数量(字根序列: 字根[], n: number) {
    const 新拆分方式 = {
      字根: 字根序列.slice(0, n),
      补码: [] as 字根[],
    };
    if (字根序列.length <= n) {
      for (const 笔画 of 字根序列.at(-1)!.获取笔画序列(this.配置.分类器)) {
        新拆分方式.补码.push(二笔.创建(笔画, 0));
      }
      while (新拆分方式.补码.length < 6) {
        新拆分方式.补码.push(新拆分方式.补码.at(-1)!);
      }
    } else {
      const 未用笔画 = 字根序列
        .slice(n)
        .flatMap((x) => x.获取笔画序列(this.配置.分类器));
      未用笔画.map((x) => 新拆分方式.字根.push(二笔.创建(x, 0)));
      while (新拆分方式.补码.length < 6) {
        新拆分方式.补码.push(新拆分方式.字根.at(-1)!);
      }
    }
    return 新拆分方式;
  }

  分析(部件: 部件, 环境?: 分析执行环境) {
    const 可选分析 = this.基本分析(部件, 环境);
    if (!可选分析.ok) return 可选分析;
    const 分析 = 可选分析.value;
    let 余二拆分方式: 逸码拆分方式,
      余一拆分方式: 逸码拆分方式,
      笔画拆分方式: 逸码拆分方式;
    const 拆分方式 = 分析.当前拆分方式.拆分方式;
    if (
      isEqual(
        拆分方式.map((x) => x.字根),
        分析.字根序列,
      )
    ) {
      余二拆分方式 = this.限制字根数量(拆分方式, 2, 部件);
      余一拆分方式 = this.限制字根数量(拆分方式, 1, 部件);
      笔画拆分方式 = this.限制字根数量(拆分方式, 0, 部件);
    } else {
      余二拆分方式 = this.自定义限制字根数量(分析.字根序列, 2);
      余一拆分方式 = this.自定义限制字根数量(分析.字根序列, 1);
      笔画拆分方式 = this.自定义限制字根数量(分析.字根序列, 0);
    }
    const result = {
      ...分析,
      字根序列: 余二拆分方式.字根.concat(余二拆分方式.补码),
      余二拆分方式,
      余一拆分方式,
      笔画拆分方式,
    };
    return ok(result);
  }
}

interface 冰雪飞花部件分析 extends 默认部件分析 {
  全集合当前拆分方式: 拆分方式与评价;
  全集合字根序列: 字根[];
}

class 冰雪飞花分析器 {
  public 可选字根与必要一般字根 = new Set<字根>();
  public 小集合 = /^[eiuoav;/]$/;

  证明该字根只会出现在小集合(元素: 元素) {
    const 全部安排列表: 强类型安排描述[] = [];
    全部安排列表.push(...(this.配置.决策空间.get(元素) ?? []));
    const 当前安排 = this.配置.决策.get(元素);
    if (当前安排)
      全部安排列表.push({ value: 当前安排, score: 0, condition: [] });
    for (const { condition, value } of 全部安排列表) {
      if (typeof value === "string") {
        if (!this.小集合.test(value)) return false;
      } else if (是强类型归并(value)) {
        const 归并字根 = value.element;
        const 归并限制 =
          condition?.some((x) =>
            isEqual(x, {
              element: value.element,
              op: "是",
              value: "a",
            } satisfies 强类型条件),
          ) ?? false;
        if (!归并限制 && !this.证明该字根只会出现在小集合(归并字根))
          return false;
      } else if (Array.isArray(value)) {
        const c1 = value[0]!;
        if (!(typeof c1 === "object" && "variable" in c1)) return false;
        if (c1.variable !== "小集合") return false;
      } else {
        return false;
      }
    }
    return true;
  }

  在小集合(字根: 字根) {
    const 条件: 条件 = {
      element: 字根.获取名称(),
      op: "是" as const,
      value: "a",
    };
    return 条件;
  }

  当前在小集合(字根: 字根, 环境?: 分析执行环境) {
    if (环境) {
      return (
        字根存在(this.配置, 字根, 环境) &&
        (!this.可选字根与必要一般字根.has(字根) ||
          环境.判断(this.在小集合(字根)))
      );
    }
    const 元素 = 字根 instanceof 部件字根 ? 字根.元素 : 字根;
    return this.小集合.test(this.配置.线性化决策.get(元素) ?? "");
  }

  private constructor(private 配置: 字形分析配置) {
    // 小集合判定还要覆盖始终存在、但可能移到一般集合的字根。
    this.可选字根与必要一般字根 = new Set(配置.可选字根);
    for (const [字根] of 配置.字根决策.entries()) {
      const 元素 = 字根 instanceof 部件字根 ? 字根.元素 : 字根;
      if (!this.证明该字根只会出现在小集合(元素)) {
        this.可选字根与必要一般字根.add(字根);
      }
    }
  }

  static 创建(配置: 字形分析配置): 冰雪飞花分析器 {
    return new 冰雪飞花分析器(配置);
  }
}

class 冰雪飞花部件分析器 extends 部件分析器<冰雪飞花部件分析> {
  static readonly type = "冰雪飞花";
  private 分析器: 冰雪飞花分析器;

  constructor(配置: 字形分析配置) {
    super(配置);
    this.分析器 = 冰雪飞花分析器.创建(配置);
  }

  给出真实或自定义分析(部件: 部件) {
    const 如分析 = 部件.给出部件分析({
      ...this.配置,
      可选字根: this.分析器.可选字根与必要一般字根,
    });
    if (!如分析.ok) return 如分析;
    const 分析 = 如分析.value;
    const 自定义字根序列 = this.配置.动态自定义分析映射.get(部件);
    if (自定义字根序列 === undefined) return ok(分析);
    const 新分析: 默认部件分析 = {
      ...分析,
      全部拆分方式: 自定义字根序列.map(伪造拆分方式),
    };
    return ok(新分析);
  }

  分析(部件: 部件, 环境?: 分析执行环境) {
    const 分析 = 环境
      ? 环境.缓存(this.分析器, 部件, () => this.给出真实或自定义分析(部件))
      : this.给出真实或自定义分析(部件);
    if (!分析.ok) return 分析;
    const { 当前拆分方式, 字根序列, ...rest } = 分析.value;
    const 实际拆分方式 = rest.全部拆分方式.find((x) =>
      x.拆分方式.every((y) => this.分析器.当前在小集合(y.字根, 环境)),
    );
    const 全字根当前拆分方式 = rest.全部拆分方式.find(
      (x) =>
        (x.拆分方式.length === 1 &&
          字根存在(this.配置, x.拆分方式[0]!.字根, 环境)) ||
        x.拆分方式.every((y) => this.分析器.当前在小集合(y.字根, 环境)),
    );
    if (!实际拆分方式 || !全字根当前拆分方式) {
      return default_err("无法找到符合当前字根名称的拆分方式");
    }
    const 新分析: 冰雪飞花部件分析 = {
      ...rest,
      当前拆分方式: 实际拆分方式,
      字根序列: 实际拆分方式.拆分方式.map((y) => y.字根).slice(0, 3),
      全集合当前拆分方式: 全字根当前拆分方式,
      全集合字根序列: 全字根当前拆分方式.拆分方式
        .map((y) => y.字根)
        .slice(0, 3),
    };
    return ok(新分析);
  }
}

export type {
  冰雪飞花部件分析,
  张码部件分析,
  拆分方式与评价,
  逸码拆分方式,
  逸码部件分析,
  部件分析器,
  首末取大部件分析,
  默认部件分析,
};
export {
  二笔部件分析器,
  冰雪飞花分析器,
  冰雪飞花部件分析器,
  张码部件分析器,
  计算张码补码,
  逸码部件分析器,
  部件,
  首末取大部件分析器,
  默认部件分析器,
};
