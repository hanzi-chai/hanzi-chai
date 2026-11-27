import {
  type 分析配置,
  合并分类器,
  type 笔画名称,
  type 退化配置,
} from "hanzi-chai";
import { atom } from "jotai";
import { focusAtom } from "jotai-optics";
import { 分析配置原子 } from "./config";

export const 退化配置原子 = focusAtom(分析配置原子, (o) =>
  o.prop("degenerator").valueOr({} as 退化配置),
);

export const 笔画归并原子 = focusAtom(退化配置原子, (o) =>
  o.prop("feature").valueOr({} as NonNullable<退化配置["feature"]>),
);

export const 相交不拆原子 = focusAtom(退化配置原子, (o) =>
  o.prop("no_cross").valueOr(false),
);

/** 不分平笔（缺省 true）：字库构造时把平撇/平点/平捺折成撇/点/捺，见 退化配置.不分平笔 */
export const 不分平笔原子 = focusAtom(退化配置原子, (o) =>
  o.prop("不分平笔").valueOr(true),
);

/** 散件不隔开（缺省 true）：横线或竖线能切成两半的根不许被别的笔画隔开去拼，见 退化配置.散件不隔开 */
export const 散件不隔开原子 = focusAtom(退化配置原子, (o) =>
  o.prop("散件不隔开").valueOr(true),
);

export const 过滤器列表原子 = focusAtom(分析配置原子, (o) =>
  o.prop("selector").valueOr([] as string[]),
);

export const 强字根原子 = focusAtom(分析配置原子, (o) =>
  o.prop("strong").valueOr([] as string[]),
);

export const 弱字根原子 = focusAtom(分析配置原子, (o) =>
  o.prop("weak").valueOr([] as string[]),
);

export const 自定义拆分原子 = focusAtom(分析配置原子, (o) =>
  o.prop("customize").valueOr({} as NonNullable<分析配置["customize"]>),
);

export const 动态自定义拆分原子 = focusAtom(分析配置原子, (o) =>
  o
    .prop("dynamic_customize")
    .valueOr({} as NonNullable<分析配置["dynamic_customize"]>),
);

export const 分类器自定义原子 = focusAtom(分析配置原子, (o) =>
  o.prop("classifier").valueOr({} as Record<笔画名称, number>),
);

export const 分类器原子 = atom((get) => {
  const customization = get(分类器自定义原子);
  return 合并分类器(customization);
});

export const 部件分析器原子 = focusAtom(分析配置原子, (o) =>
  o.prop("component_analyzer").valueOr("默认"),
);

export const 复合体分析器原子 = focusAtom(分析配置原子, (o) =>
  o.prop("compound_analyzer").valueOr("默认"),
);

export const 动态分析原子 = focusAtom(分析配置原子, (o) =>
  o.prop("dynamic").valueOr(false),
);
