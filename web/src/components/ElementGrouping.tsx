import { 二笔, 字符, 是强类型归并, 笔画, 部件, type 元素 } from "hanzi-chai";
import { Flex, Modal, Spin } from "antd";
import { useEffect, useState } from "react";
import {
  useStore,
  如字形分析结果原子,
  强类型决策原子,
  过滤词典原子,
} from "~/atoms";
import { ElementDisplay } from "~/components/Utils";

interface 分析条目 {
  类型: string;
  字根序列: unknown[];
  复合体?: { 部分列表: unknown[] };
}

/** 字根 / 复合体都能取出名字；笔画、二笔（单笔画）返回 null。 */
function 取名(字形: unknown): string | null {
  if (字形 instanceof 笔画 || 字形 instanceof 二笔) return null;
  if (字形 instanceof 部件) return 字形.获取名称();
  const 字符实例 = (字形 as { 字符?: { 获取名称(): string } }).字符;
  return 字符实例 ? 字符实例.获取名称() : null;
}

/** 词库里的原始计数，整数直接输出，避免出现无意义的小数尾巴。 */
function 格式字频(值: number): string {
  return Number.isInteger(值) ? String(值) : String(Number(值.toFixed(2)));
}

/**
 * 按当前方案列出「用到该字根的字」。
 *
 * 口径：沿引擎对当前方案给出的那一条拆法往下走（复合体用「部分列表」，部件用「字根序列」），
 * 归并的字根（本 → 木）顺带算到它的上级；任何层级出现该字根都算用到——
 * 字根本身就是自己的字，所以自己也在表里。
 * 只认词库里带字频的单字，按字频降序。
 */
function 计算组字(
  分析结果: Map<字符, 分析条目[]>,
  归并父: Map<string, string>,
  字频表: Map<string, number>,
  目标名: string,
): string[] {
  const 名表 = new Map<string, 分析条目[]>();
  for (const [字, 列表] of 分析结果) 名表.set(字.获取名称(), 列表);

  const 子项缓存 = new Map<string, string[]>();
  const 子项 = (名: string): string[] => {
    const 已 = 子项缓存.get(名);
    if (已) return 已;
    let 结果: string[] = [];
    for (const 分析 of 名表.get(名) ?? []) {
      const 源 =
        分析.类型 === "复合体" && 分析.复合体
          ? 分析.复合体.部分列表
          : 分析.字根序列;
      const 子 = 源.map(取名).filter((x): x is string => !!x);
      if (子.length) {
        结果 = 子;
        break;
      }
    }
    子项缓存.set(名, 结果);
    return 结果;
  };

  const 含 = (名: string, 栈: Set<string>): boolean => {
    if (名 === 目标名) return true;
    if (栈.has(名)) return false;
    栈.add(名);
    // 归并到这个字根的字（本 → 木）也算用到：它的字形里本来就有这一根
    const 父 = 归并父.get(名);
    const 有 =
      (父 !== undefined && 含(父, 栈)) ||
      子项(名).some((子) => 子 !== 名 && 含(子, 栈));
    栈.delete(名);
    return 有;
  };

  const 命中: [string, number][] = [];
  for (const [字, 频] of 字频表) if (含(字, new Set())) 命中.push([字, 频]);
  命中.sort((甲, 乙) => 乙[1] - 甲[1] || (甲[0] < 乙[0] ? -1 : 1));
  return 命中.map(([字, 频]) => `${字}\u3000${格式字频(频)}`);
}

type 状态 =
  | { 阶段: "加载" }
  | { 阶段: "错"; 消息: string }
  | { 阶段: "好"; 行们: string[] };

/** 「组字」弹窗：列出用到这个字根的字与字频，一行一个。点开时算一次，关掉就丢。 */
export const ElementGroupingDialog = ({
  element,
  onClose,
}: {
  element: 元素;
  onClose: () => void;
}) => {
  const store = useStore();
  const [状态, set状态] = useState<状态>({ 阶段: "加载" });

  useEffect(() => {
    void (async () => {
      // 让转圈先画出来，再开始跑引擎
      await new Promise((r) => setTimeout(() => r(null), 0));
      try {
        const 分析 = store.get(如字形分析结果原子);
        if (!分析.ok) throw 分析.error;
        const 决策 = store.get(强类型决策原子);
        if (!决策.ok) throw 决策.error;
        const 归并父 = new Map<string, string>();
        for (const [元素, 安排] of 决策.value) {
          if (!(元素 instanceof 字符) || !是强类型归并(安排)) continue;
          归并父.set(元素.获取名称(), 安排.element.获取名称());
        }
        const 词典 = store.get(过滤词典原子);
        const 字频表 = new Map<string, number>();
        for (const { 词, 频率 } of 词典) {
          if (词.length !== 1 || !(频率 > 0)) continue;
          字频表.set(词[0]!.获取名称(), 频率);
        }
        set状态({
          阶段: "好",
          行们: 计算组字(
            分析.value.分析结果 as unknown as Map<字符, 分析条目[]>,
            归并父,
            字频表,
            element.获取名称(),
          ),
        });
      } catch (错误) {
        set状态({
          阶段: "错",
          消息: 错误 instanceof Error ? 错误.message : String(错误),
        });
      }
    })();
  }, [store, element]);

  return (
    <Modal
      open
      footer={null}
      width={320}
      onCancel={onClose}
      title={<ElementDisplay element={element} />}
      // 与「选重 / 手感 / 预测」一致：点遮罩不关，右上角 × 与 Esc 都能关；
      // 层级压在「编辑决策」气泡之上，否则弹窗会被气泡挡住
      maskClosable={false}
      zIndex={1100}
    >
      {状态.阶段 === "加载" ? (
        <Flex justify="center" className="py-4">
          <Spin />
        </Flex>
      ) : 状态.阶段 === "错" ? (
        <span className="text-red-500">{状态.消息}</span>
      ) : (
        <div
          style={{
            whiteSpace: "pre-wrap",
            lineHeight: 1.8,
            maxHeight: "60vh",
            overflow: "auto",
          }}
        >
          {状态.行们.join("\n")}
        </div>
      )}
    </Modal>
  );
};
