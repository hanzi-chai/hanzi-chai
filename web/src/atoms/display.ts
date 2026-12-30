import { atom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { 方案序列号原子 } from "./config";

/** 一行里一级字根的先后：键符号 → 字根名称。 */
type 行顺序 = Record<string, string[]>;

/** 一组里次级字根的先后：父字根名称 → 子字根名称。 */
type 组顺序 = Record<string, string[]>;

export interface 显示顺序 {
  行: 行顺序;
  组: 组顺序;
}

const 空顺序 = (): 显示顺序 => ({ 行: {}, 组: {} });

/** 同一个存储对象只换算一次，免得每次读都造个新对象让下面白重渲染。 */
const 换算过 = new WeakMap<object, 显示顺序>();

/** 早先只存了行顺序，读到老数据就当作「行」，别让人白排一遍。 */
const 规范 = (值: unknown): 显示顺序 => {
  if (!值 || typeof 值 !== "object") return 空顺序();
  const 旧 = 换算过.get(值);
  if (旧) return 旧;
  const 记录 = 值 as Record<string, unknown>;
  const 结果 =
    "行" in 记录 || "组" in 记录
      ? {
          行: (记录.行 ?? {}) as 行顺序,
          组: (记录.组 ?? {}) as 组顺序,
        }
      : { 行: 记录 as 行顺序, 组: {} };
  换算过.set(值, 结果);
  return 结果;
};

/** 元素页拖拽排序的总开关。 */
export const 可拖拽原子 = atomWithStorage("chai.draggable", true);

/**
 * 这个顺序只用来看，不写进配置。
 *
 * 按方案分开记在 localStorage：刷新或关掉浏览器后再打开仍在，
 * 也不影响任何编码计算结果。早先官方版单独存过 `chai.row-order:<方案>`，
 * 读到新键还没有记录时，把旧的行顺序接过来当「行」。
 */
const 顺序存储 = atomWithStorage<Record<string, unknown>>(
  "chai:elementRowOrder",
  {},
  undefined,
  { getOnInit: true },
);

/** 当前方案在旧版官方版里保存过的行顺序（只读兼容）。 */
const 旧行顺序原子 = atom((get) => {
  const id = get(方案序列号原子);
  if (!id || typeof localStorage === "undefined") return {} as 行顺序;
  try {
    const raw = localStorage.getItem(`chai.row-order:${id}`);
    if (!raw) return {} as 行顺序;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as 行顺序;
    }
  } catch {
    // 旧数据坏了就当没有
  }
  return {} as 行顺序;
});

export const 字根显示顺序原子 = atom(
  (get) => {
    const id = get(方案序列号原子);
    const 记录 = get(顺序存储) ?? {};
    const 新值 = 记录[id];
    if (新值 !== undefined) return 规范(新值);
    const 旧 = get(旧行顺序原子);
    if (Object.keys(旧).length > 0) return { 行: 旧, 组: {} };
    return 空顺序();
  },
  (get, set, 值: 显示顺序) => {
    const id = get(方案序列号原子);
    set(顺序存储, { ...(get(顺序存储) ?? {}), [id]: 值 });
  },
);

/** 与旧版代码保持同名，指向同一个只读顺序。 */
export const 显示顺序原子 = 字根显示顺序原子;