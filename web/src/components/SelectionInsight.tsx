import { Button, Divider, Flex } from "antd";
import { useAtom, useAtomValue, useSetAtom, useStore } from "jotai";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import {
  强类型决策原子,
  母数据签名原子,
  联合结果原子,
  透视指标原子,
  选重色原子,
  选重透视原子,
} from "~/atoms";
import { 计算手感色表 } from "~/insights";
import { 记子数据, 读子数据 } from "~/母数据";
import {
  计算根频色表,
  计算选重色表,
  透视指标项,
  选重口径项,
  type 透视指标,
  type 选重模式,
} from "~/selection";
import { 读点击, 写点击 } from "~/userSettings";
import { getCurrentId } from "~/utils";

/** 挂在母数据上的那份透视结果：只有色表，键里已经带了口径与指标。 */
interface 透视子 {
  色表: ReadonlyMap<string, string>;
}

const 子键 = (指标: 透视指标, 口径: 选重模式) => `透视|${指标}|${口径}`;

const 是选重模式 = (值: unknown): 值 is 选重模式 =>
  选重口径项.some((项) => 项.key === 值);

const 是透视指标 = (值: unknown): 值 is 透视指标 =>
  值 === "选重" || 值 === "手感" || 值 === "根频";

/**
 * 元素页的透视菜单，挂在「键盘映射」标题后面。
 *
 * 收起时就是一个「透视」按钮；点开以后，原位变成「取消透视」，后面隔一个全角
 * 空格弹出六个按钮：字词 / 单字 / 词语 | 选重 / 手感 / 根频 —— 左边选口径、右边选
 * 指标，组合出「字词选重」「单字手感」「词语根频」这样的九种透视。同一组合再点
 * 一次就用已算好的那份。
 *
 * 数据不进独立快照，而是母数据的子数据：按「签名（方案 + 每个字根的落位 + 配置）
 * + 口径 + 指标」挂在那份母数据上。没点过的组合不算；点过的写进去，下次点同一个
 * 组合（包括切走再回来）直接取，不再重算。挪字根换了签名，屏上的颜色照旧不动；
 * 再点同一组合才按新的落位另算一份。
 */
export default function SelectionInsightMenu() {
  const 位置 = useLocation();
  const store = useStore();
  const [模式, set模式] = useAtom(选重透视原子);
  const [指标, set指标] = useAtom(透视指标原子);
  const 设色 = useSetAtom(选重色原子);
  /** 母数据的签名：落位或配置一变就换一份，子数据跟着换。 */
  const 签名 = useAtomValue(母数据签名原子);
  const [展开, set展开] = useState(模式 !== null && 指标 !== null);
  const [计算中, set计算中] = useState<透视指标 | null>(null);
  /** 左边三个口径的高亮项；没开透视时也记住用户挑的那个。 */
  const [口径, set口径] = useState<选重模式>(模式 ?? "字词");

  const 在元素页 = 位置.pathname.endsWith("/element");
  const 方案 = getCurrentId();
  /** 异步算完后要确认还停在同一个方案的同一个页面，别把颜色带到别处。 */
  const 当前 = useRef({ 在元素页, 方案 });
  useEffect(() => {
    当前.current = { 在元素页, 方案 };
  }, [在元素页, 方案]);

  /** 「方案 + 签名」只尝试恢复一次：搬字根换了签名，也不把已显示的透视收回去。 */
  const 试过 = useRef<string | null>(null);

  /** 把一份色表挂到屏上，并把这个组合记成下次的习惯。 */
  const 应用 = useCallback(
    (
      口径值: 选重模式,
      指标值: 透视指标,
      色表: ReadonlyMap<string, string>,
    ) => {
      set口径(口径值);
      set模式(口径值);
      set指标(指标值);
      设色(色表);
      set展开(true);
      写点击("透视口径", 口径值);
      写点击("透视指标", 指标值);
    },
    [set模式, set指标, 设色],
  );

  // 进元素页且还没开透视时，按上次点过的组合去母数据里找子数据：找到就原样恢复，
  // 找不到就照旧收着一个「透视」按钮（不预先算任何组合）。
  // 离开元素页只清屏上的颜色，母数据里的子数据留着。
  useEffect(() => {
    if (!在元素页) {
      设色(new Map());
      set模式(null);
      set指标(null);
      set展开(false);
      试过.current = null;
      return;
    }
    // 屏上已经挂着一份透视（切页回来，原子还在）：保持不动，只把菜单摊开
    if (模式 !== null && 指标 !== null) {
      if (!展开) set展开(true);
      return;
    }
    // 用户正把菜单摊开着等自己挑，不该被自动恢复打断
    if (展开) return;
    const 记号 = `${方案}|${签名}`;
    if (试过.current === 记号) return;
    试过.current = 记号;
    const 记 = 读点击();
    const 口径值 = 是选重模式(记.透视口径) ? 记.透视口径 : null;
    if (口径值) set口径(口径值);
    const 指标值 = 是透视指标(记.透视指标) ? 记.透视指标 : null;
    if (!口径值 || !指标值) return;
    const 子 = 读子数据<透视子>(签名, 子键(指标值, 口径值));
    if (子) 应用(口径值, 指标值, 子.色表);
  }, [在元素页, 方案, 签名, 展开, 模式, 指标, 应用, set模式, set指标, 设色]);

  // 外部（比如换成有记忆的方案）改了当前口径，左边高亮跟着走
  useEffect(() => {
    if (模式 !== null) set口径(模式);
  }, [模式]);

  if (!在元素页) return null;

  const 算一次 = async (口径值: 选重模式, 指标值: 透视指标) => {
    const 点击时 = { 在元素页, 方案 };
    const 签名值 = store.get(母数据签名原子);
    // 母数据里已经有这个组合：直接取，一次都不再算
    const 已算 = 读子数据<透视子>(签名值, 子键(指标值, 口径值));
    if (已算) {
      应用(口径值, 指标值, 已算.色表);
      return;
    }
    set计算中(指标值);
    try {
      // 直接问 store 要当前的重码数据与映射，取到的就是这一瞬间的
      const 联合 = await store.get(联合结果原子);
      const 决策 = await store.get(强类型决策原子);
      const 仍在原处 = 当前.current.在元素页 && 当前.current.方案 === 点击时.方案;
      if (!联合.ok || !决策.ok) {
        if (仍在原处) 应用(口径值, 指标值, new Map());
        return;
      }
      // 分母是方案里全部字根：字根表里的元素种类（同名只算一种）
      const 字根名们 = new Set(
        [...决策.value.keys()].map((元素) => 元素.获取名称()),
      );
      const 色表 =
        指标值 === "选重"
          ? 计算选重色表(联合.value, 字根名们, 口径值)
          : 指标值 === "手感"
            ? 计算手感色表(联合.value, 字根名们, 口径值)
            : 计算根频色表(联合.value, 字根名们, 口径值);
      // 挂到这份母数据上：下次点同一个组合直接取；母数据被挤掉时一起消失。
      // 按点击那一刻的签名挂，算的途中切走页面，回来照样能取到。
      记子数据(签名值, 子键(指标值, 口径值), { 色表 });
      if (仍在原处) 应用(口径值, 指标值, 色表);
    } finally {
      set计算中(null);
    }
  };

  /** 左边的口径：只高亮不算；已经开着透视时换口径等于按新口径取一份。 */
  const 点口径 = (值: 选重模式) => {
    if (计算中) return;
    set口径(值);
    if (指标 === null) return;
    void 算一次(值, 指标);
  };

  /** 右边的指标：与当前组合相同就是「再点一次」，取母数据里那份，没算过才算。 */
  const 点指标 = (指标值: 透视指标) => {
    if (计算中) return;
    void 算一次(口径, 指标值);
  };

  /** 取消透视：清掉颜色、收回成一个「透视」按钮；算好的子数据留在母数据里，
   *  但把「上次选的组合」这条习惯忘掉，免得回来又被自动恢复成开着。 */
  const 取消 = () => {
    set模式(null);
    set指标(null);
    设色(new Map());
    set展开(false);
    写点击("透视口径", undefined);
    写点击("透视指标", undefined);
  };

  // 收起：一个「透视」按钮，点开在它后面弹出五个
  if (!展开) return <Button onClick={() => set展开(true)}>透视</Button>;

  return (
    <Flex gap="small" align="center" wrap="wrap" style={{ rowGap: 4 }}>
      <Button onClick={取消}>取消透视</Button>
      {/* 与原按钮拉开一个全角空格的距离 */}
      <span aria-hidden>　</span>
      <Flex gap="small" align="center">
        {选重口径项.map((项) => (
          <Button
            key={项.key}
            type={口径 === 项.key ? "primary" : "default"}
            disabled={计算中 !== null}
            onClick={() => 点口径(项.key)}
          >
            {项.短名}
          </Button>
        ))}
        {/* 口径与指标之间的分隔线：只是视觉分界，不能点 */}
        <Divider
          type="vertical"
          style={{
            margin: 0,
            height: 20,
            borderInlineStartColor: "#c4c4c4",
          }}
        />
        {透视指标项.map((项) => (
          <Button
            key={项.key}
            type={指标 === 项.key ? "primary" : "default"}
            loading={计算中 === 项.key}
            disabled={计算中 !== null && 计算中 !== 项.key}
            onClick={() => 点指标(项.key)}
          >
            {项.label}
          </Button>
        ))}
      </Flex>
    </Flex>
  );
}
