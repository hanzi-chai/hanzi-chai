import { atom } from "jotai";
import type { 选重模式, 透视指标 } from "~/selection";

/** 当前透视口径；空表示没开透视，字根保持原色。 */
export const 选重透视原子 = atom<选重模式 | null>(null);

/** 当前透视的指标（选重 / 手感）；空表示没开透视。 */
export const 透视指标原子 = atom<透视指标 | null>(null);

/**
 * 字根名 → 颜色，只是「现在屏上显示的」那一份。
 *
 * 真正算出来的色表是母数据的子数据（见 母数据.ts 与 SelectionInsight.tsx）：
 * 按「签名 + 口径 + 指标」挂在那一份母数据上，同一份落位再点同一个组合直接取用，
 * 不再重算。这里只放当前显示的那一份，挪字根时不会跟着变（看到的是点下去那一刻的分布）。
 */
export const 选重色原子 = atom<ReadonlyMap<string, string>>(new Map());

/** 洞察弹窗打开时标记背景映射冻结；官方元素页暂不消费，仅保持接口兼容。 */
export const 映射冻结原子 = atom(false);
