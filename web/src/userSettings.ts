/**
 * 本机浏览器里的用户习惯设置：排序、点击记忆、洞察弹窗外观。
 * 官方版目前只用 localStorage 保存这些偏好，不涉及方案配置或计算结果。
 */

export type 排序对象 = "选重" | "手感" | "预测" | "编码" | "统计二";
export type 排序方向 = "ascend" | "descend";

export interface 排序项 {
  列: string;
  方向: 排序方向;
}

/** 洞察弹窗里点过之后记住的习惯。值用 string 存，避免和别处类型互相依赖。 */
export interface 点击状态 {
  洞察口径?: string;
  洞察类型?: string;
  /** 元素页「透视」最后一次选的口径与指标。 */
  透视口径?: string;
  透视指标?: string;
}

/** 洞察弹窗的外观习惯：宽 / body 高 / 各表列宽（表名→列 key→像素）。 */
export interface 洞察外观 {
  宽?: number;
  高?: number;
  列宽?: Record<string, Record<string, number>>;
}

interface 用户设置 {
  排序: Partial<Record<排序对象, 排序项[]>>;
  点击: 点击状态;
  洞察外观: 洞察外观;
}

const 存储键 = "chai:userSettings";

const 空设置 = (): 用户设置 => ({
  排序: {},
  点击: {},
  洞察外观: {},
});

let 内存: 用户设置 | null = null;

const 读设置 = (): 用户设置 => {
  if (内存) return 内存;
  try {
    const 原文 = localStorage.getItem(存储键);
    if (原文) {
      const 存 = JSON.parse(原文) as Partial<用户设置>;
      内存 = { ...空设置(), ...存 };
      return 内存;
    }
  } catch {
    // 存储不可用或内容损坏时，退回默认设置
  }
  内存 = 空设置();
  return 内存;
};

const 改设置 = (改: (旧: 用户设置) => 用户设置) => {
  const 新 = 改(读设置());
  内存 = 新;
  try {
    localStorage.setItem(存储键, JSON.stringify(新));
  } catch {
    // 隐私模式或空间满时，只保留内存里的设置
  }
};

export const 读排序 = (对象: 排序对象): 排序项[] | undefined =>
  读设置().排序[对象];

export const 写排序 = (对象: 排序对象, 项们: 排序项[]) =>
  改设置((旧) => ({
    ...旧,
    排序: { ...旧.排序, [对象]: 项们 },
  }));

export const 读点击 = (): 点击状态 => 读设置().点击;

export const 写点击 = (
  键: keyof 点击状态,
  值: 点击状态[keyof 点击状态],
) =>
  改设置((旧) => {
    const 新 = { ...旧.点击 };
    if (值 === undefined) delete 新[键];
    else 新[键] = 值;
    return { ...旧, 点击: 新 };
  });

export const 读洞察外观 = (): 洞察外观 => 读设置().洞察外观;

export const 写洞察外观 = (改: (旧: 洞察外观) => 洞察外观) =>
  改设置((旧) => ({ ...旧, 洞察外观: 改(旧.洞察外观) }));
