import {
  type 元素,
  复合体,
  type 字库,
  type 字形,
  字符,
  部件,
} from "hanzi-chai";

export const 字符字形偏好列表 = [
  "显示字符和字形",
  "显示字符和不能被字符唯一对应的字形",
  "仅显示字形",
] as const;

export type 字符字形偏好 = (typeof 字符字形偏好列表)[number];

export interface 元素搜索设置 {
  字符字形偏好: 字符字形偏好;
  显示康熙部首: boolean;
  显示部首补充: boolean;
  隐藏旧版私用区: boolean;
}

interface 字符搜索记录 {
  类型: "字符";
  元素: 字符;
  名称: string;
  笔画列表: string[];
}

interface 字形搜索记录 {
  类型: "字形";
  元素: 字形;
  编号: number;
  名称: string;
  笔画: string;
  关联字符?: ReadonlySet<字符>;
  因偏好隐藏: boolean;
}

type 搜索记录 = 字符搜索记录 | 字形搜索记录;

export interface 元素搜索索引 {
  记录列表: 搜索记录[];
  可见元素: 元素[];
}

function 获取唯一对应字形ID集合(字库: 字库) {
  const 结果 = new Set<number>();
  for (const [, 字符数据] of 字库) {
    if (!字符数据.character.是私用区() && 字符数据.final_glyphs.length === 1) {
      结果.add(字符数据.final_glyphs[0]!.id);
    }
  }
  return 结果;
}

/** 将与查询无关的显示条件提前写入索引；搜索时只比较笔画与名称字段。 */
export function 构建元素搜索索引(
  content: readonly 元素[],
  字库: 字库,
  字形字符映射: ReadonlyMap<number, Set<字符>>,
  设置: 元素搜索设置,
): 元素搜索索引 {
  const 唯一对应字形ID集合 = 获取唯一对应字形ID集合(字库);
  const 记录列表: 搜索记录[] = [];
  const 可见元素: 元素[] = [];
  for (const 元素 of content) {
    if (元素 instanceof 字符) {
      if (设置.字符字形偏好 === "仅显示字形") continue;
      if (!设置.显示康熙部首 && 元素.区块() === "kangxi") continue;
      if (!设置.显示部首补充 && 元素.区块() === "radicals-sup") continue;
      if (设置.隐藏旧版私用区 && 元素.是私用区()) continue;
      if (!字库.查询字符(元素)) continue;
      const 字形列表 = 字库.查询字符的字形(元素) ?? [];
      const 笔画列表 = 字形列表.map((字形) => 字形.标准笔顺);
      // 不允许单笔字根
      if (!笔画列表.length || 笔画列表.some((笔画) => 笔画.length === 1)) {
        continue;
      }
      记录列表.push({
        类型: "字符",
        元素,
        名称: 元素.获取名称(),
        笔画列表,
      });
      可见元素.push(元素);
    } else if (元素 instanceof 部件 || 元素 instanceof 复合体) {
      const 笔画 = 元素.标准笔顺;
      if (笔画.length === 1) continue;
      const 因偏好隐藏 =
        设置.字符字形偏好 === "显示字符和不能被字符唯一对应的字形" &&
        唯一对应字形ID集合.has(元素.id);
      记录列表.push({
        类型: "字形",
        元素,
        编号: 元素.id,
        名称: 元素.name ?? "",
        笔画,
        关联字符: 字形字符映射.get(元素.id),
        因偏好隐藏,
      });
      if (!因偏好隐藏) 可见元素.push(元素);
    }
  }
  return { 记录列表, 可见元素 };
}

/** 无正则语法且含非笔顺数字的字面量不可能匹配只由 1–5 组成的笔顺。 */
function 不可能匹配笔顺的字面量(输入: string) {
  return !/[\\^$.*+?()[\]{}|]/u.test(输入) && /[^1-5]/u.test(输入);
}

/** 按笔画、名称或字形 ID 匹配索引记录，保持 content 中的相对顺序。 */
export function 搜索元素(
  索引: 元素搜索索引,
  输入: string,
  搜索字形ID: number | undefined,
  字库: 字库,
): readonly 元素[] {
  const 纯数字笔画 = /^[1-5]+$/u.test(输入);
  let 正则: RegExp | undefined;
  if (输入 !== "") {
    try {
      正则 = new RegExp(输入, "u");
    } catch {
      // 与字符字形过滤器一致：不合法的正则视作没有笔画条件。
      return 索引.可见元素;
    }
  }
  if (正则 === undefined) return 索引.可见元素;

  const 仅字面匹配 = 不可能匹配笔顺的字面量(输入);
  const 查询字符 = 字库.校验字符(输入)?.character;
  const 名称匹配 = (名称: string, 关联字符?: ReadonlySet<字符>) =>
    名称.includes(输入) || (查询字符 && 关联字符?.has(查询字符)) === true;
  const 结果: 元素[] = [];
  for (const 记录 of 索引.记录列表) {
    if (记录.类型 === "字符") {
      if (纯数字笔画) {
        if (
          记录.名称.includes(输入) ||
          记录.笔画列表.some((笔画) => 笔画.includes(输入))
        ) {
          结果.push(记录.元素);
        }
      } else if (仅字面匹配) {
        if (记录.名称.includes(输入)) 结果.push(记录.元素);
      } else if (
        记录.名称.includes(输入) ||
        记录.笔画列表.some((笔画) => 正则.test(笔画))
      ) {
        结果.push(记录.元素);
      }
      continue;
    }

    const 按ID显示 = 记录.编号 === 搜索字形ID;
    if (记录.因偏好隐藏 && !按ID显示) continue;
    if (按ID显示) {
      结果.push(记录.元素);
    } else if (纯数字笔画) {
      if (记录.笔画.includes(输入) || 名称匹配(记录.名称, 记录.关联字符)) {
        结果.push(记录.元素);
      }
    } else if (仅字面匹配) {
      if (名称匹配(记录.名称, 记录.关联字符)) 结果.push(记录.元素);
    } else if (名称匹配(记录.名称, 记录.关联字符) || 正则.test(记录.笔画)) {
      结果.push(记录.元素);
    }
  }
  return 结果;
}
