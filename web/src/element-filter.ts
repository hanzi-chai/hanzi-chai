import {
  复合体,
  type 字库,
  字符,
  type 强类型元素位或编码,
  格式化字形ID,
  部件,
} from "hanzi-chai";

/** 提取一个元素可用于筛选搜索的文本，例如名称、ID 与笔顺。 */
export function 获取元素搜索候选(
  键: string,
  位置: 强类型元素位或编码 | undefined,
  字库: 字库,
): string[] {
  const 候选 = new Set<string>();
  const 添加 = (文本?: string) => {
    if (文本) 候选.add(文本);
  };
  添加(键);
  if (位置 === undefined) return [...候选];
  if (typeof 位置 === "string") {
    添加(位置);
    return [...候选];
  }
  const 元素 = 位置.element;
  添加(元素.获取名称());
  if (元素 instanceof 字符) {
    const 十六进制 = 元素.toNumber().toString(16);
    添加(十六进制);
    添加(十六进制.toUpperCase());
    添加(元素.十六进制());
    添加(元素.toNumber().toString(10));
    for (const 字形 of 字库.查询字符的字形(元素) ?? []) {
      添加(字形.标准笔顺);
    }
  } else if (元素 instanceof 部件 || 元素 instanceof 复合体) {
    const 编号 = 格式化字形ID(元素.id);
    添加(元素.name);
    添加(元素.标准笔顺);
    添加(编号);
    添加(`0x${编号}`);
  }
  return [...候选];
}

export function 匹配元素搜索(候选项: readonly string[], 搜索: string) {
  if (搜索 === "") return true;
  let 正则: RegExp | undefined;
  try {
    正则 = new RegExp(搜索, "iu");
  } catch {
    // 非法正则仍按普通文本查找。
  }
  if (正则) return 候选项.some((文本) => 正则.test(文本));
  return 候选项.some((文本) => 文本.includes(搜索));
}
