/**
 * 键对的指法判定：与 libchai 的「指法标记」完全一致。
 * 统计表的「手感」明细使用。
 */

const 左手布局 = [
  ["5", "4", "3", "2", "1"],
  ["t", "r", "e", "w", "q"],
  ["g", "f", "d", "s", "a"],
  ["b", "v", "c", "x", "z"],
];
const 右手布局 = [
  ["6", "7", "8", "9", "0", "-", "="],
  ["y", "u", "i", "o", "p", "[", "]"],
  ["h", "j", "k", "l", ";", "'"],
  ["n", "m", ",", ".", "/"],
];
// 大拇指=0、食指=1、中指=2、无名指=3、小指=4
const 列对应手指 = [1, 1, 2, 3, 4, 4, 4];

const 构建指法集合 = (): Record<string, Set<string>> => {
  const 集合: Record<string, Set<string>> = {
    同手: new Set(),
    大跨: new Set(),
    小跨: new Set(),
    干扰: new Set(),
    错手: new Set(),
  };
  for (const 布局 of [左手布局, 右手布局]) {
    for (let r1 = 0; r1 < 布局.length; r1++) {
      for (let c1 = 0; c1 < 布局[r1]!.length; c1++) {
        for (let r2 = 0; r2 < 布局.length; r2++) {
          for (let c2 = 0; c2 < 布局[r2]!.length; c2++) {
            const 组合 = 布局[r1]![c1]! + 布局[r2]![c2]!;
            集合.同手!.add(组合);
            const f1 = 列对应手指[c1]!;
            const f2 = 列对应手指[c2]!;
            const 行差 = Math.abs(r1 - r2);
            const 列差 = Math.abs(c1 - c2);
            if (f1 === f2) {
              if (行差 >= 2) 集合.大跨!.add(组合);
              else if (行差 === 1 || 列差 === 1) 集合.小跨!.add(组合);
            }
            if ((f1 === 4 && f2 >= 2) || (f2 === 4 && f1 >= 2)) {
              集合.干扰!.add(组合);
            }
            const 是长指 = (f: number) => f === 2 || f === 3;
            if ((是长指(f1) && r1 > r2 + 1) || (是长指(f2) && r2 > r1 + 1)) {
              集合.错手!.add(组合);
            }
          }
        }
      }
    }
  }
  return 集合;
};

let 缓存: Record<string, Set<string>> | null = null;
export const 取指法集合 = () => (缓存 ??= 构建指法集合());

/** 「同手」不算差手感，只有这四类算。 */
export const 差手感标签 = ["大跨", "小跨", "干扰", "错手"] as const;

export type 差手感标签 = (typeof 差手感标签)[number];

/** 统计页「手感」六列的顺序（与引擎指法标签列表前六项一致）。 */
export const 手感统计标签 = [
  "同手",
  "大跨",
  "小跨",
  "干扰",
  "错手",
  "三连",
] as const;

export type 手感统计标签 = (typeof 手感统计标签)[number];

/** 键对能命中的五类（含同手、不含三连）；三连按连续三个相同字母另算。 */
export const 手感对标签 = ["同手", "大跨", "小跨", "干扰", "错手"] as const;

export type 手感对标签 = (typeof 手感对标签)[number];

/** 差手感的打分权重（用户指定）。 */
export const 差手感权重: Record<差手感标签, number> = {
  大跨: 5,
  小跨: 2,
  干扰: 4,
  错手: 5,
};

/** 一个两键组合命中了哪几类差手感；同一键对可能多类同时命中。 */
export const 判定差手感 = (键串: string): 差手感标签[] => {
  const 集合 = 取指法集合();
  return 差手感标签.filter((名) => 集合[名]!.has(键串));
};