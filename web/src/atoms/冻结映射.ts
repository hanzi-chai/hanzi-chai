import { atom, type Atom } from "jotai";
import {
  决策图原子,
  强类型决策空间原子,
  强类型决策原子,
  强类型翻转决策原子,
} from "./cache";
import { 字根显示顺序原子 } from "./display";
import { 映射冻结原子 } from "./selection";

/**
 * 洞察弹窗（选重 / 手感 / 预测）打开时，背景的元素页冻结在打开那一刻的映射。
 *
 * 弹窗里每搬一次字根都会改 `决策原子`；如果不冻结，背景整页字根标签都会
 * 跟着重渲染。冻结期间这些「显示」原子返回同一份引用，下游不重渲染；
 * 底层活原子照常更新，弹窗自己读活原子。关窗解除冻结后背景一次性更新。
 */
const 冻结镜像 = <T,>(活: Atom<T>) => {
  let 上次: T;
  let 有上次 = false;
  return atom((get) => {
    const 冻 = get(映射冻结原子);
    const 值 = get(活);
    if (!冻) {
      上次 = 值;
      有上次 = true;
      return 值;
    }
    return 有上次 ? 上次 : 值;
  });
};

export const 显示决策原子 = 冻结镜像(强类型决策原子);
export const 显示决策图原子 = 冻结镜像(决策图原子);
export const 显示翻转决策原子 = 冻结镜像(强类型翻转决策原子);
export const 显示决策空间原子 = 冻结镜像(强类型决策空间原子);
export const 显示冻结顺序原子 = 冻结镜像(字根显示顺序原子);
