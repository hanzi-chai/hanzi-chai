import {
  ok,
  反序列化,
  是强类型归并,
  type 元素,
  type 强类型非空安排,
} from "hanzi-chai";
import { Button, Flex, Modal, Radio, Table, Tooltip, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  全部合法元素原子,
  字母表原子,
  决策图原子,
  字根显示顺序原子,
  方案序列号原子,
  强类型决策原子,
  强类型翻转决策原子,
  强类型线性化决策原子,
  映射冻结原子,
  母数据签名原子,
  联合结果原子,
  当量映射原子,
  选重透视原子,
  模拟移除字根,
  type 联合条目,
} from "~/atoms";
import { 默认排序表, 默认起始方向, 用多重排序 } from "~/components/多重排序";
import { CodePositionDisplay, ElementDisplay } from "~/components/Utils";
import { 用列宽 } from "~/components/列宽可调";
import { 全角无色空格, 全角无色空格连接 } from "~/components/组间分隔";

import {
  差手感标签,
  手感统计标签,
  type 差手感标签 as 差手感类,
  type 手感统计标签 as 标签,
} from "~/fingering";
import { 读点击, 读洞察外观, 写点击, 写洞察外观 } from "~/userSettings";
import {
  读子数据,
  记子数据,
} from "~/母数据";
import {
  type 手感行,
  type 预测行,
  type 树项,
  取字根树,
  树名集,
  统计字根手感,
  统计字根重码,
  预测字根落键,
} from "~/insights";
import { 选重口径, 选重口径项, type 重码行, type 选重模式 } from "~/selection";

export const 洞察类型们 = ["选重", "手感", "预测"] as const;

export type 洞察类型 = (typeof 洞察类型们)[number];

/** 「编辑决策」标题右边的三个入口。 */
/** 展开后一行可能很高，短内容一律顶对齐，否则会被垂直居中甩到看不见的地方。 */
const 顶对齐 = () => ({ style: { verticalAlign: "top" as const } });

/** 数字列：顶对齐且不折行，免得九位数的差手感被挤成两行。 */
const 数对齐 = () => ({
  style: { verticalAlign: "top" as const, whiteSpace: "nowrap" as const },
});

/**
 * 换首键：只换落键，后面的位号保持不动。
 * 归并子根（安排是 { element: 父 }）或压根没安排，就直接落到这个键上当一级字根。
 */
const 换首键 = (
  原: 强类型非空安排 | undefined,
  键: string,
): 强类型非空安排 => {
  if (!原 || 是强类型归并(原)) return 键;
  return typeof 原 === "string" ? 键 + 原.slice(1) : [键, ...原.slice(1)];
};

/**
 * 每个字根「搬走之前」的原位，按 `方案:字根名` 记，跨弹窗保留：
 * 关掉弹窗再打开，把它搬回原来的键时仍然能还原成原来的层级
 * （「川」还回去仍是「水」下面的二级字根），而不是变成一级字根。
 */
const 原位表 = new Map<
  string,
  {
    键: string;
    安排: 强类型非空安排 | undefined;
    行名单: string[] | null;
    父名: string | null;
  }
>();

/** 手感六列的判定规则，列头说明里复用。 */
const 手感规则: Record<标签, string> = {
  同手: "两个键在同一只手",
  大跨: "同一根手指上下跨两行及以上",
  小跨: "同一根手指上下相邻一行，或左右相邻一列",
  干扰: "小指与中指、无名指之间的组合",
  错手: "中指或无名指要向上翻两行以上",
  三连: "连续三个相同键字母",
};

/**
 * 把字根渲染成「元素→字根」页里那种形状：私用区字根画成笔画图，其余显示本字。
 * 优先用现成的元素对象，没有就用名字从映射里取（映射 key 就是获取名称()）。
 */
const 字根形状 = ({
  元,
  名,
  名称映射,
}: {
  元?: 元素 | null;
  名?: string;
  名称映射: Map<string, 元素>;
}) => {
  const 元素 = 元 ?? (名 ? 名称映射.get(名) : undefined);
  return 元素 ? (
    <ElementDisplay element={元素} />
  ) : (
    <span>{名?.trim() ? 名 : "?"}</span>
  );
};

/** 一对字根（"甲 乙"，可含 #位置 占位），中间用间隔号连起来。 */
const 字根对形状 = ({
  对,
  名称映射,
}: {
  对: string;
  名称映射: Map<string, 元素>;
}) => (
  <span style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
    {对.split(" ").map((名, i) => (
      <span key={i}>
        {i > 0 && "・"}
        <字根形状 名={名} 名称映射={名称映射} />
      </span>
    ))}
  </span>
);

/** 表头文字：说明放在悬停提示里，平时不占版面。 */
const 列头 = (文字: string, 说明: string) => (
  <Tooltip title={说明} styles={{ root: { maxWidth: 320 } }}>
    <span
      style={{
        cursor: "help",
        whiteSpace: "nowrap",
        borderBottom: "1px dashed rgba(0, 0, 0, 0.35)",
      }}
    >
      {文字}
    </span>
  </Tooltip>
);

/**
 * 「预测」的两种口径：只把这一个字根搬走，还是连它下面的整棵字根树一起搬。
 * 字根树＝该字根及其以下各级字根，不含同一行里的其它一级字根。
 */
const 预测模式们 = ["单字根", "字根树"] as const;

type 预测模式 = (typeof 预测模式们)[number];

/** 一行的一级字根按元素页记下的显示顺序排；名单里没有的排在最后。 */
const 按顺序排根 = <T extends { 元素: 元素 }>(
  列表: T[],
  名单: string[] | undefined,
): T[] => {
  if (!名单?.length) return 列表;
  const 位置 = new Map(名单.map((名, i) => [名, i]));
  return [...列表].sort(
    (a, b) =>
      (位置.get(a.元素.获取名称()) ?? Number.MAX_SAFE_INTEGER) -
      (位置.get(b.元素.获取名称()) ?? Number.MAX_SAFE_INTEGER),
  );
};

/** 把一棵字根树摆出来：父在子前，二级以下收小一号，随列宽自动换行。 */
const 字根树显示 = ({ 树 }: { 树: 树项[] }) => (
  <span
    style={{
      display: "flex",
      flexWrap: "wrap",
      alignItems: "center",
      rowGap: 2,
      flex: "1 1 auto",
      minWidth: 0,
    }}
  >
    {树.map((项, i) => (
      <ElementDisplay
        key={`${项.元素.获取名称()}/${i}`}
        element={项.元素}
        style={项.级 > 1 ? { fontSize: "0.85em", opacity: 0.85 } : undefined}
      />
    ))}
  </span>
);


/**
 * 三张表里的长文本列统一用这个盒子：
 * 默认宽 10 个汉字（10em），也可传 100% 让它跟随单元格宽度；
 * 最多 3 行、高度随内容自适应，超过 3 行时右下角出现箭头，点开才显示完整。
 *
 * 「几行」按真实排出来的行盒数点，不按 3 × line-height 估：行里夹着字根形状
 * （inline-flex，比行高略高几个像素）、可点的词还带一条下划虚线，三行实际有
 * 3 × 22px 左右，按 3 × 21px 估就会误判成「还有第四行」，明明只排了三行也冒箭头。
 *
 * 高度上限也按真实行盒算，并且特意把最后那条下划虚线的余量算进去——紧凑显示时
 * 虚线同样要露出来，不能为省 1px 把它裁掉。
 */
const 限宽三行 = ({
  内容,
  children,
  宽 = "10em",
}: {
  内容: string;
  children: ReactNode;
  宽?: string;
}) => {
  const [展开, set展开] = useState(false);
  /** 折叠高度＝第四行的顶边（含前三行的下划虚线）；null＝三行以内，不折叠。 */
  const [三行高, set三行高] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const 量 = () => {
      const 范围 = document.createRange();
      范围.selectNodeContents(el);
      const 框们: 顶底[] = [];
      for (const r of 范围.getClientRects())
        if (r.height > 0) 框们.push({ 顶: r.top, 底: r.bottom });
      // 嵌套结构里 Range 给矩形的顺序不一定跟着视觉行，先按上边排好再归行
      框们.sort((甲, 乙) => 甲.顶 - 乙.顶 || 甲.底 - 乙.底);
      const 行们: 顶底[] = [];
      for (const 框 of 框们) {
        const 末 = 行们[行们.length - 1];
        // 竖向中心相差不超过较高者的半个高度，就算同一行里的不同东西
        const 同线 =
          末 !== undefined &&
          Math.abs((框.顶 + 框.底) / 2 - (末.顶 + 末.底) / 2) <=
            Math.max(末.底 - 末.顶, 框.底 - 框.顶) / 2;
        if (末 && 同线) {
          末.顶 = Math.min(末.顶, 框.顶);
          末.底 = Math.max(末.底, 框.底);
        } else 行们.push({ 顶: 框.顶, 底: 框.底 });
      }
      const 首行 = 行们[0];
      const 第四行 = 行们[3];
      // 折叠就在第四行的顶边：前三行连同最后那条下划虚线整整齐齐露出来，
      // 不多不少。行距按实测的行盒算，不按 CSS 的 line-height 估。
      set三行高((旧) => {
        const 新 =
          首行 === undefined || 第四行 === undefined
            ? null
            : Math.ceil(第四行.顶 - 首行.顶);
        return 旧 === 新 ? 旧 : 新;
      });
    };
    量();
    // 拖动列宽、换字号都会让内容重新折行，量一次不够
    const 观察 = new ResizeObserver(量);
    观察.observe(el);
    return () => 观察.disconnect();
  }, [内容, 宽]);

  return (
    <div style={{ position: "relative", width: 宽 }}>
      <div
        ref={ref}
        style={{
          lineHeight: 1.5,
          maxHeight: 展开 || 三行高 === null ? undefined : 三行高,
          overflow: "hidden",
          overflowWrap: "anywhere",
        }}
      >
        {children}
      </div>
      {三行高 !== null && (
        <button
          type="button"
          aria-label={展开 ? "收起" : "展开"}
          onClick={() => set展开((旧) => !旧)}
          style={{
            position: "absolute",
            right: 0,
            bottom: 0,
            padding: "0 3px",
            border: 0,
            background: "#fff",
            color: "#1677ff",
            cursor: "pointer",
            lineHeight: 1.2,
          }}
        >
          {展开 ? "↑" : "↓"}
        </button>
      )}
    </div>
  );
};

/** 一行内容的上下边；量行数时用。 */
interface 顶底 {
  顶: number;
  底: number;
}

/**
 * 逐行浮层：每条独占一行（不带顿号），宽高随内容自适应、最多用到视口边界；
 * 视口高度放不下时只渲染放得下的条数，末行补「…共 n 条」，全程不出现滚动条。
 */
const 逐行内容 = ({
  标题,
  条目们,
}: {
  标题: ReactNode;
  条目们: ReactNode[];
}) => {
  const 行高 = 20;
  const 标题占 = 26;
  const 可容纳 = Math.max(
    1,
    Math.floor((window.innerHeight - 32 - 标题占) / 行高),
  );
  const 全显 = 条目们.length <= 可容纳;
  // 放不下时给末行的「…共 n 条」留一个位置
  const 显示数 = 全显 ? 条目们.length : 可容纳 - 1;
  return (
    <div>
      <div style={{ fontWeight: 600, marginBottom: 4, lineHeight: "20px" }}>
        {标题}
      </div>
      {条目们.slice(0, 显示数).map((条, i) => (
        <div
          key={i}
          style={{
            height: 行高,
            lineHeight: `${行高}px`,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {条}
        </div>
      ))}
      {!全显 && (
        <div style={{ height: 行高, lineHeight: `${行高}px`, color: "#888" }}>
          …共 {条目们.length} 条
        </div>
      )}
    </div>
  );
};

/**
 * 悬停时在鼠标下方浮出一小块，并跟着鼠标走。
 * 默认模式宽度固定、可滚动；传「逐行」则宽高随内容自适应、视口内截断不滚动。
 * 不用 antd Tooltip：那个锚在元素上，这里要的是跟着鼠标、且能多行显示词对。
 * 浮层不吃鼠标事件，免得指针移到浮层上时反复触发离开/进入。
 */
const 鼠标下方提示 = ({
  内容,
  children,
  宽 = 320,
  逐行,
}: {
  内容?: ReactNode;
  children: ReactNode;
  宽?: number;
  逐行?: { 标题: ReactNode; 条目们: ReactNode[] };
}) => {
  const [点, set点] = useState<{ x: number; y: number } | null>(null);
  const 浮层 = useRef<HTMLDivElement>(null);
  const [尺寸, set尺寸] = useState<{ w: number; h: number } | null>(null);
  const 跟随 = (e: MouseEvent) => set点({ x: e.clientX, y: e.clientY });
  const 已显示 = 点 !== null;

  // 逐行模式下浮层尺寸由内容决定，量一次用于把它夹在视口内；尺寸不变时不触发重渲染
  useLayoutEffect(() => {
    if (!已显示) return;
    const el = 浮层.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    set尺寸((旧) =>
      旧 && 旧.w === r.width && 旧.h === r.height
        ? 旧
        : { w: r.width, h: r.height },
    );
  }, [已显示, 内容, 逐行]);

  let left = 8;
  let top = 8;
  if (点) {
    const 用宽 = 尺寸?.w ?? (逐行 ? 240 : 宽);
    const 用高 = 尺寸?.h ?? 226;
    left = 点.x + 14;
    if (left + 用宽 > window.innerWidth - 8) left = 点.x - 用宽 - 14;
    left = Math.max(8, left);
    top = 点.y + 22;
    if (top + 用高 > window.innerHeight - 8) top = window.innerHeight - 用高 - 8;
    top = Math.max(8, top);
  }

  return (
    <>
      <button
        type="button"
        onMouseEnter={跟随}
        onMouseMove={跟随}
        onMouseLeave={() => set点(null)}
        style={{
          cursor: "help",
          padding: 0,
          border: 0,
          borderBottom: "1px dashed rgba(0,0,0,.35)",
          background: "transparent",
          font: "inherit",
          color: "inherit",
        }}
      >
        {children}
      </button>
      {点 &&
        createPortal(
          <div
            ref={浮层}
            style={{
              position: "fixed",
              left,
              top,
              zIndex: 2000,
              ...(逐行
                ? { width: "max-content", maxWidth: window.innerWidth - 24 }
                : { width: 宽, maxHeight: 226, overflow: "auto" }),
              padding: "8px 10px",
              background: "#fff",
              border: "1px solid #d9d9d9",
              borderRadius: 6,
              boxShadow: "0 6px 16px rgba(0,0,0,.12)",
              fontSize: 12,
              lineHeight: 1.6,
              pointerEvents: "none",
            }}
          >
            {逐行 ? (
              <逐行内容 标题={逐行.标题} 条目们={逐行.条目们} />
            ) : (
              内容
            )}
          </div>,
          document.body,
        )}
    </>
  );
};

/**
 * 浮层里的词对列表：词对之间用全角空格相连（与程序内其它组间分隔一致），
 * 词对自身不拆开，超出浮层宽度时只在全角空格之后换行。
 */
const 词对列表 = ({
  条目们,
  上限 = 30,
}: {
  条目们: ReactNode[];
  上限?: number;
}) => {
  const 显示 = 条目们.slice(0, 上限);
  return (
    <div style={{ lineHeight: 1.7, overflowWrap: "normal" }}>
      {显示.map((条, i) => (
        <span key={i}>
          {i > 0 && <全角无色空格 />}
          <span style={{ whiteSpace: "nowrap" }}>{条}</span>
        </span>
      ))}
      {条目们.length > 显示.length && (
        <div style={{ color: "#888" }}>…共 {条目们.length} 条</div>
      )}
    </div>
  );
};

/** 三个入口按钮；弹窗标题里复用，当前项高亮。 */
const 洞察按钮组 = ({
  当前,
  on选,
}: {
  当前: 洞察类型 | null;
  on选: (类型: 洞察类型) => void;
}) => (
  <Flex gap={4} align="center" style={{ display: "inline-flex" }}>
    {洞察类型们.map((类型) => (
      <Button
        key={类型}
        size="small"
        type={类型 === 当前 ? "primary" : "default"}
        onClick={() => on选(类型)}
      >
        {类型}
      </Button>
    ))}
  </Flex>
);

/** 弹窗顶端的三个口径按钮：空心高亮，和右侧实心的表类型按钮区分开。 */
const 口径按钮组 = ({
  当前,
  on选,
}: {
  当前: 选重模式;
  on选: (模式: 选重模式) => void;
}) => (
  <Flex gap={4} align="center" style={{ display: "inline-flex" }}>
    {选重口径项.map((项) => (
      <Button
        key={项.key}
        size="small"
        color={项.key === 当前 ? "primary" : "default"}
        variant="outlined"
        onClick={() => on选(项.key)}
      >
        {项.短名}
      </Button>
    ))}
  </Flex>
);

export const ElementInsightsButtons = ({
  onOpen,
  onGroup,
}: {
  onOpen: (类型: 洞察类型) => void;
  onGroup: () => void;
}) => (
  <Flex gap={4} align="center" style={{ display: "inline-flex" }}>
    <Button size="small" onClick={onGroup}>
      组字
    </Button>
    <洞察按钮组 当前={null} on选={onOpen} />
  </Flex>
);

/** 「预测」专用的两个按钮：搬单个字根，还是一整棵字根树。 */
const 预测模式按钮组 = ({
  当前,
  on选,
}: {
  当前: 预测模式;
  on选: (模式: 预测模式) => void;
}) => (
  <Flex gap={4} align="center" style={{ display: "inline-flex" }}>
    {预测模式们.map((模式) => (
      <Button
        key={模式}
        size="small"
        color={模式 === 当前 ? "primary" : "default"}
        variant="outlined"
        onClick={() => on选(模式)}
      >
        {模式}
      </Button>
    ))}
  </Flex>
);

type 状态 =
  | { 阶段: "加载" }
  | { 阶段: "错"; 消息: string }
  | { 阶段: "选重"; 行们: 重码行[] }
  | { 阶段: "手感"; 行们: 手感行[] }
  | { 阶段: "预测"; 行们: 预测行[]; 移除拆分: string[] | null };

/**
 * 三个入口的弹窗。指标数据在挂载（＝用户点击）时算一次；换口径、换「单字根/字根树」
 * 或点了预测里的单选（真的改了映射）时重算。关掉就丢。
 */
export const ElementInsightsDialog = ({
  element,
  类型: 初始类型,
  onClose,
}: {
  element: 元素;
  类型: 洞察类型;
  onClose: () => void;
}) => {
  const store = useStore();
  /**
   * 弹窗盖住的元素页冻结在打开那一刻：弹窗里搬字根改的是活原子，
   * 背景那 480 个字根标签不必跟着重渲染（它看不见）。关窗时解除，
   * 背景一次性更新成搬动之后的字根位。
   */
  const 设置冻结 = useSetAtom(映射冻结原子);
  useEffect(() => {
    设置冻结(true);
    return () => 设置冻结(false);
  }, [设置冻结]);
  const 全局口径 = useAtomValue(选重透视原子);
  const 当量映射 = useAtomValue(当量映射原子);
  const 字母表 = useAtomValue(字母表原子);
  // 字根形状要用：名字串还原成元素。此原子页面早已订阅、值已缓存，读它不算「那三项重算」。
  const 全部合法 = useAtomValue(全部合法元素原子);
  const 名称映射 = 全部合法.ok ? 全部合法.value.名称映射 : new Map<string, 元素>();
  /** 手感表的字根对后面要标出对应的键：线性化编码的首字母就是字根当前落的键。 */
  const 线性化结果 = useAtomValue(强类型线性化决策原子);
  const 根键表 = useMemo(() => {
    const 表 = new Map<string, string>();
    if (线性化结果.ok) {
      for (const [元, 码] of 线性化结果.value) {
        const 键 = 码[0];
        if (键) 表.set(元.获取名称(), 键);
      }
    }
    return 表;
  }, [线性化结果]);
  const [状态, set状态] = useState<状态>({ 阶段: "加载" });
  /** 弹窗顶端也有三个按钮，可以就地切换；切换＝用户重新点了一次，才重算。 */
  const [类型, set类型] = useState<洞察类型>(初始类型);
  // 从「编辑决策」换了入口就跟着换表，弹窗内自己点的那次不受影响
  const [外部类型, set外部类型] = useState<洞察类型>(初始类型);
  if (初始类型 !== 外部类型) {
    set外部类型(初始类型);
    set类型(初始类型);
  }
  /**
   * 弹窗里的口径只影响这三张表，不改页面上的选重透视。
   * 记住上次点过的口径作为习惯：没记过时跟随顶栏已选口径，再没有就是单字。
   */
  const [口径, set口径] = useState<选重模式>(() => {
    const 记住 = 读点击().洞察口径;
    if (记住 && 选重口径项.some((项) => 项.key === 记住))
      return 记住 as 选重模式;
    return 全局口径 ?? "单字";
  });
  const 选口径 = (值: 选重模式) => {
    set口径(值);
    写点击("洞察口径", 值);
  };

  const 范围 = 选重口径[口径];
  const 字根名 = element.获取名称();

  /**
   * 「单字根 / 字根树」只对预测有意义，默认字根树。
   * 换模式或换字根时把单选复位到当前键位。
   */
  const [模式, set模式] = useState<预测模式>("字根树");
  /** 用户在预测表里点选的目标键；默认是字根当前所在的键。 */
  const [选中键, set选中键] = useState<string | null>(null);
  /** 字根已被「移除」行删掉。删掉后「当前键」会变，不能靠选中键判断还原状态。 */
  const [已移除, set已移除] = useState(false);
  /** 指标计算的版本号：后发起的盖掉先发起的，省得旧结果又在屏幕上跳一下。 */
  const 算号 = useRef(0);
  /**
   * 搬走之前的原位记在模块级的 原位表 里（跨弹窗保留）：
   * 搬回原键时按它恢复——归并子还挂回原来的父，一级字根还回到原来那个位次。
   */

  /**
   * 弹窗自己的宽高。右边缘、下边缘和右下角都能拖，松手后记进用户设置，
   * 下次打开还是这个大小。
   */
  const [窗宽, set窗宽] = useState(() => 读洞察外观().宽 ?? 1060);
  /**
   * 上限＝视口高度减掉弹窗顶部固定留的 100px、标题与内边距约 72px，再留一点余量：
   * 再高下去，下边缘和右下角两个把手就落到视口外，抓都抓不到。
   */
  const 窗高上限 = Math.max(240, window.innerHeight - 190);
  const [窗高, set窗高] = useState(() =>
    Math.min(读洞察外观().高 ?? Math.round(window.innerHeight * 0.72), 窗高上限),
  );
  const 尺寸 = useRef({ 宽: 窗宽, 高: 窗高 });
  const 起拖 = (轴: "宽" | "高" | "角") => (事件: ReactPointerEvent<HTMLDivElement>) => {
    事件.preventDefault();
    事件.stopPropagation();
    const 起X = 事件.clientX;
    const 起Y = 事件.clientY;
    const 原 = { ...尺寸.current };
    const 移 = (ev: globalThis.PointerEvent) => {
      if (轴 !== "高")
        尺寸.current.宽 = Math.min(
          Math.max(560, Math.round(原.宽 + ev.clientX - 起X)),
          window.innerWidth - 32,
        );
      if (轴 !== "宽")
        尺寸.current.高 = Math.min(
          Math.max(200, Math.round(原.高 + ev.clientY - 起Y)),
          窗高上限,
        );
      set窗宽(尺寸.current.宽);
      set窗高(尺寸.current.高);
    };
    const 放 = () => {
      window.removeEventListener("pointermove", 移);
      window.removeEventListener("pointerup", 放);
      window.removeEventListener("pointercancel", 放);
      写洞察外观((旧) => ({ ...旧, 宽: 尺寸.current.宽, 高: 尺寸.current.高 }));
    };
    // 挂在 window 上：加宽时指针会跑到弹窗外面（弹窗居中，宽度只跟上位移的一半），
    // 手一离开把手也不该断掉拖动
    window.addEventListener("pointermove", 移);
    window.addEventListener("pointerup", 放);
    window.addEventListener("pointercancel", 放);
  };

  /** 决策图与翻转决策：画「这个键上现在是哪一串字根」，改映射也走这里。 */
  const 决策图 = useAtomValue(决策图原子);
  const 翻转 = useAtomValue(强类型翻转决策原子);
  const 决策 = useAtomValue(强类型决策原子);
  const 设置决策 = useSetAtom(强类型决策原子);
  const 方案 = useAtomValue(方案序列号原子);
  /**
   * 母数据签名：落位或配置任何一处变就换一份。
   * 故意不进 effect 的依赖——搬字根不算「会引起数据变化的地方」，
   * 只在切表 / 换口径时读一次当次的签名。
   */
  const 签名 = useAtomValue(母数据签名原子);
  const 签名引用 = useRef(签名);
  签名引用.current = 签名;
  const 顺序 = useAtomValue(字根显示顺序原子);
  const 设置顺序 = useSetAtom(字根显示顺序原子);
  const 图 = 决策图.ok ? 决策图.value : null;

  /** 每个键目视的第一个一级字根：按元素页记下的行顺序取，空行是 null。 */
  const 行首根 = useMemo(() => {
    const 表 = new Map<string, 元素 | null>();
    for (const 键 of 字母表) 表.set(键, null);
    if (翻转.ok) {
      for (const [行, 根们] of 翻转.value) {
        const 排 = 按顺序排根(根们, 顺序.行[行]);
        表.set(行, 排[0]?.元素 ?? null);
      }
    }
    return 表;
  }, [翻转, 顺序, 字母表]);

  /** 字根（含它下面的各级）现在落在哪个键；不在映射里时是 null。 */
  const 当前键 = useMemo(() => {
    if (!翻转.ok) return null;
    for (const [行, 根们] of 翻转.value) {
      for (const 根 of 根们) {
        const 树 = 取字根树(根.元素, 图, 顺序.组);
        if (树.some((项) => 项.元素.获取名称() === 字根名)) return 行;
      }
    }
    return null;
  }, [翻转, 图, 顺序.组, 字根名]);

  /** 每个键要显示的那一棵树：本键的目视第一根，加上字根自己。 */
  const 树表 = useMemo(() => {
    const 表 = new Map<string, 树项[]>();
    for (const 根 of [...行首根.values(), element]) {
      if (!根) continue;
      const 名 = 根.获取名称();
      if (!表.has(名)) 表.set(名, 取字根树(根, 图, 顺序.组));
    }
    return 表;
  }, [行首根, element, 图, 顺序.组]);

  const 元素树 = useMemo(
    () => 树表.get(字根名) ?? [{ 元素: element, 级: 1 }],
    [树表, 字根名, element],
  );

  /** 标题处显示的那一棵：就是「当前键的这个字根」，单字根口径时只有它自己。 */
  const 标题树 = useMemo(
    () => (模式 === "单字根" ? [{ 元素: element, 级: 1 }] : 元素树),
    [模式, element, 元素树],
  );

  /** 这次预测要一起搬走的字根：单字根只有它自己，字根树是整棵树。 */
  const 名集 = useMemo(
    () => 树名集(模式 === "单字根" ? [{ 元素: element, 级: 1 }] : 元素树),
    [模式, element, 元素树],
  );
  /**
   * 名集的内容签名。搬字根只改位置、不改树里的成员，用签名当依赖，
   * 免得一次拖动把主计算打回「计算中」。
   */
  const 名集键 = useMemo(() => [...名集].sort().join("\u0000"), [名集]);
  /** 当量映射的轻量签名：换了当量映射要重算预测，也不能命中旧子数据缓存。 */
  const 当量键 = useMemo(() => {
    let 哈希 = 0x811c9dc5;
    for (const [对, 值] of 当量映射) {
      for (let i = 0; i < 对.length; i++) {
        哈希 = Math.imul(哈希 ^ 对.charCodeAt(i), 0x01000193);
      }
      哈希 = Math.imul(哈希 ^ Math.round(值 * 10000), 0x01000193);
    }
    return `${当量映射.size}:${(哈希 >>> 0).toString(36)}`;
  }, [当量映射]);

  /** 键列要多宽才放得下最长的字根树：一条树最多占三行，再长就加宽列。 */
  const 键宽 = useMemo(() => {
    let 最多 = 1;
    for (const 键 of 字母表) {
      const 根 = 行首根.get(键) ?? null;
      const 数 =
        模式 === "单字根" || !根
          ? 1
          : (树表.get(根.获取名称())?.length ?? 1);
      最多 = Math.max(最多, 数);
    }
    return Math.min(460, Math.max(150, 46 + Math.ceil(最多 / 3) * 21));
  }, [字母表, 行首根, 树表, 模式]);

  /**
   * 点单选＝真的搬，效果跟把它（或整棵树）拖到那个键上一样：
   * 改它自己的安排落到目标键，原来的归并关系就此解除；它下面各级归并子根
   * 本来就跟父走，一起过去；原来那一组剩下的字根由决策图重新算级别。
   * 再把它排到目标行最后（行顺序只影响目视，不影响编码）。
   *
   * 搬字根不重算，跟拖动一样：用户可能要连着搬好几个，重算一次十几秒太慢。
   * 弹窗里的预测数字保持原样，等切到别的页面时才跟着映射重算。
   *
   * 点回它原来的键时按搬走前的原位还原：归并子重新挂回原来的父（如「川」还回
   * 「水」下面当二级字根），一级字根回到原来那个位次。
   */
  const 移到键 = (键: string) => {
    set已移除(false);
    set选中键(键);
    if (!决策.ok || 键 === 当前键) return;
    const 原 = 决策.value.get(element);
    const 原位键 = `${方案}:${字根名}`;
    const 记 = 原位表.get(原位键);

    // 回到原键：原父那边还认得出它，就照原位还回去
    if (记 && 键 === 记.键) {
      const 父还在 =
        !记.父名 ||
        (翻转.ok &&
          (翻转.value.get(键) ?? []).some((x) =>
            取字根树(x.元素, 图, 顺序.组).some(
              (项) => 项.元素.获取名称() === 记.父名,
            ),
          ));
      if (父还在) {
        const 新决策 = new Map(决策.value);
        if (记.安排 === undefined) 新决策.delete(element);
        else 新决策.set(element, 记.安排);
        设置决策(新决策);
        // 归并子不属于任何一行：把它从搬入时加的末尾位置去掉就行；
        // 一级字根则整行恢复成搬走前的样子。
        const 恢复行 =
          记.安排 && 是强类型归并(记.安排)
            ? (顺序.行[键] ?? []).filter((x) => x !== 字根名)
            : (记.行名单 ?? 顺序.行[键] ?? []);
        设置顺序({ 组: 顺序.组, 行: { ...顺序.行, [键]: 恢复行 } });
        return;
      }
    }

    // 第一次离开原键：把原位记下来
    if (!记) {
      原位表.set(原位键, {
        键: 当前键 ?? 键,
        安排: 原,
        行名单: 当前键 ? [...(顺序.行[当前键] ?? [])] : null,
        父名: 原 && 是强类型归并(原) ? 原.element.获取名称() : null,
      });
    }

    const 新决策 = new Map(决策.value);
    新决策.set(element, 换首键(原, 键));
    设置决策(新决策);
    // 目标行现在的一级字根（搬之前的样子），用来拼出「其余保持原序、它排最后」
    const 行内 = (翻转.ok ? (翻转.value.get(键) ?? []) : []).map((x) =>
      x.元素.获取名称(),
    );
    const 记下 = (顺序.行[键] ?? []).filter(
      (x) => x !== 字根名 && 行内.includes(x),
    );
    const 其余 = 行内.filter((x) => x !== 字根名 && !记下.includes(x));
    设置顺序({
      组: 顺序.组,
      行: { ...顺序.行, [键]: [...记下, ...其余, 字根名] },
    });
  };

  /** 点「移除」行的单选只作标记：关窗时才真的删，期间改选别的键就取消。 */
  const 选移除 = () => {
    set选中键("移除");
    set已移除(true);
  };

  /** 关窗时执行：按当前口径把字根（或整棵树）从方案里删掉。 */
  const 执行移除 = () => {
    if (!已移除 || !决策.ok) return;
    const 新决策 = new Map(决策.value);
    for (const 名 of 名集) {
      const 元 = 名称映射.get(名);
      if (元) 新决策.delete(元);
    }
    设置决策(新决策);
    设置顺序({
      行: Object.fromEntries(
        Object.entries(顺序.行).map(([键, 名单]) => [
          键,
          名单.filter((名) => !名集.has(名)),
        ]),
      ),
      组: Object.fromEntries(
        Object.entries(顺序.组)
          .filter(([父]) => !名集.has(父))
          .map(([父, 名单]) => [父, 名单.filter((名) => !名集.has(名))]),
      ),
    });
  };

  // 单选默认落在当前键位（换模式也复位）
  useEffect(() => {
    set选中键(当前键);
  }, [当前键, 模式]);

  // 让 loading 先画出来，再开始算（重码与预测都不算轻）。
  // 签名故意不进依赖：搬字根不算「会引起数据变化的地方」，搬走搬回更不该重算；
  // 只在换表 / 换口径时读一次当次的签名，母数据里有就直接用。
  // 预测 / 选重 / 手感是母数据的子数据：没点过不算，点一次就并入同一份母数据。
  useEffect(() => {
    const 我 = ++算号.current;
    void (async () => {
      const 签名 = 签名引用.current;
      const 子键 = `${类型}|${JSON.stringify(范围)}|${字根名}|${名集键}|${当量键}`;
      const 已算 = 读子数据<状态>(签名, 子键);
      if (已算 !== undefined) {
        set状态(已算);
        return;
      }
      // 换范围/换口径/换字根后，上一份表已经作废：宁可先摆「计算中」，
      // 也不能让人读着旧范围的数据当新结果（尤其预测要跑一次真实重拆，比较慢）。
      // 只有子数据缓存命中才会走上面的 return，所以这里一定是真要重算。
      set状态((旧) => (旧.阶段 === "加载" ? 旧 : { 阶段: "加载" }));
      try {
        const 联合 = await store.get(联合结果原子);
        if (我 !== 算号.current) return;
        if (!联合.ok) {
          set状态({ 阶段: "错", 消息: 联合.error.message });
          return;
        }
        await new Promise((r) => setTimeout(() => r(null), 0));
        if (我 !== 算号.current) return;
        // 预测表的「移除」行不能靠删码位近似：删掉字根映射后，引擎会把这个
        // 字根拆成更细的字根/笔画，受影响汉字换拆法。这里真按删掉后的决策
        // 重拆、重编码一遍再预测；算不出来才让预测函数退回近似。
        let 移除后联合: 联合条目[] | undefined;
        // 顺手让引擎给出「这个字根自己会被拆成哪几个字根」，显示在「移除」行。
        let 移除拆分: string[] | null = null;
        if (类型 === "预测") {
          try {
            const 模拟 = await 模拟移除字根(store, 名集, 字根名);
            if (模拟.ok) {
              移除后联合 = 模拟.value.联合;
              移除拆分 = 模拟.value.拆分;
            } else console.warn("移除字根模拟失败，退回删码位近似：", 模拟.error);
          } catch (错误) {
            console.warn("移除字根模拟失败，退回删码位近似：", 错误);
          }
          if (我 !== 算号.current) return;
        }
        const 新状态: 状态 =
          类型 === "选重"
            ? {
                阶段: "选重",
                行们: 统计字根重码(联合.value, 范围, 字根名),
              }
            : 类型 === "手感"
              ? {
                  阶段: "手感",
                  行们: 统计字根手感(联合.value, 范围, 字根名),
                }
              : {
                  阶段: "预测",
                  行们: 预测字根落键(
                    联合.value,
                    范围,
                    名集,
                    [...字母表],
                    当量映射,
                    移除后联合,
                  ),
                  移除拆分,
                };
        set状态(新状态);
        记子数据(签名, 子键, 新状态);
      } catch {
        // 重算被下一次改动打断，交给新的那次
      }
    })();
  }, [store, 类型, 范围, 字根名, 字母表, 名集键, 当量键]);

  const 标题 = (
    <Flex
      gap="small"
      align="center"
      justify="space-between"
      style={{ width: "100%", paddingRight: 30 }}
    >
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          minWidth: 0,
          maxWidth: "46%",
        }}
      >
        {类型 === "预测" ? (
          <字根树显示 树={标题树} />
        ) : (
          <ElementDisplay element={element} />
        )}
      </span>
      <Flex gap={8} align="center">
        {类型 === "预测" && (
          <>
            <预测模式按钮组 当前={模式} on选={set模式} />
            <span style={{ color: "rgba(0, 0, 0, 0.25)" }}>|</span>
          </>
        )}
        <口径按钮组 当前={口径} on选={选口径} />
        <span style={{ color: "rgba(0, 0, 0, 0.25)" }}>|</span>
        <洞察按钮组 当前={类型} on选={set类型} />
      </Flex>
    </Flex>
  );

  /** 三条看不见的拖动把手：右边缘改宽、下边缘改高、右下角一起改。 */
  const 把手 = (轴: "宽" | "高" | "角") => (
    <div
      onPointerDown={起拖(轴)}
      onClick={(e) => e.stopPropagation()}
      style={{
        position: "absolute",
        zIndex: 20,
        touchAction: "none",
        ...(轴 === "宽"
          ? { top: 0, right: 0, width: 6, height: "100%", cursor: "ew-resize" }
          : 轴 === "高"
            ? { left: 0, bottom: 0, width: "100%", height: 6, cursor: "ns-resize" }
            : {
                right: 0,
                bottom: 0,
                width: 16,
                height: 16,
                cursor: "nwse-resize",
                // 右下角画几道斜纹，让人看得出这里能拖
                background:
                  "repeating-linear-gradient(135deg, transparent 0 3px, #c9c9c9 3px 4px)",
                borderBottomRightRadius: 8,
                opacity: 0.75,
              }),
      }}
    />
  );

  return (
    <Modal
      open
      className="insight-dialog"
      title={标题}
      footer={null}
      width={窗宽}
      onCancel={() => {
        执行移除();
        onClose();
      }}
      destroyOnHidden
      // 点遮罩不关（拖宽时松手容易落到遮罩上，会误关）；右上角 × 和 Esc 都能关
      maskClosable={false}
      // 浮在上层的「编辑决策」气泡层级比默认 Modal 高，这里压过去
      zIndex={1100}
      // 换口径时要重算，给个最小高度，免得窗口先塌下去再弹回来
      styles={{
        content: { position: "relative" },
        body: { maxHeight: 窗高, overflow: "auto", minHeight: 240 },
      }}
    >
      {状态.阶段 === "加载" && (
        <Flex align="center" justify="center" style={{ padding: 32 }}>
          <Typography.Text type="secondary">计算中…</Typography.Text>
        </Flex>
      )}
      {状态.阶段 === "错" && (
        <Typography.Text type="danger">{状态.消息}</Typography.Text>
      )}
      {状态.阶段 === "选重" && (
        <选重表 行们={状态.行们} 名称映射={名称映射} />
      )}
      {状态.阶段 === "手感" && (
        <手感表 行们={状态.行们} 名称映射={名称映射} 根键表={根键表} />
      )}
      {状态.阶段 === "预测" && (
        <预测表
          行们={状态.行们}
          名称映射={名称映射}
          模式={模式}
          行首根={行首根}
          树表={树表}
          键宽={键宽}
          选中键={选中键}
          on选键={移到键}
          是否移除={已移除}
          on移除={选移除}
          移除拆分={状态.移除拆分 ?? null}
        />
      )}
      {把手("宽")}
      {把手("高")}
      {把手("角")}
    </Modal>
  );
};

/** 重码分布里的一行：与统计二同一套列与排序。 */
const 选重表 = ({
  行们,
  名称映射,
}: {
  行们: 重码行[];
  名称映射: Map<string, 元素>;
}) => {
  const { 表头: 排序列头, 行们排序后 } = 用多重排序({
    对象: "选重",
    默认: 默认排序表.选重,
    起始方向: 默认起始方向.选重,
    行们,
    取值: 选重列值,
  });
  const { 宽, 可调 } = 用列宽("选重", {
    key: 132,
    选重词频: 96,
    count: 64,
    items: 0,
  });

  const columns: ColumnsType<重码行> = [
    {
      title: 可调(
        "key",
        列头(
          "字根对",
          "造成重码的两个字根。它们落在同一个编码上，同一串码只能出来其中一个。",
        ),
      ),
      dataIndex: "key",
      width: 宽("key"),
      onCell: 顶对齐,
      render: (key: string) => {
        const [甲, 乙] = key.split(" ").map((x) => 反序列化(x, 名称映射));
        if (!甲?.ok || !乙?.ok) return key;
        return (
          <span style={{ display: "inline-flex", alignItems: "center" }}>
            <CodePositionDisplay element={甲.value!} />・
            <CodePositionDisplay element={乙.value!} />
          </span>
        );
      },
    },
    {
      title: 可调(
        "选重词频",
        排序列头(
          "选重词频",
          "选重词频",
          "这组重码里词频较低那一侧的词频之和。这些词在输入法里要按数字选重才出得来；同一个词撞了两个键就算两次。点表头排序，多列排序时按点击先后定优先级。",
        ),
        "右",
      ),
      dataIndex: "选重词频",
      width: 宽("选重词频"),
      align: "right",
      onCell: 数对齐,
    },
    {
      title: 可调(
        "count",
        排序列头(
          "count",
          "数量",
          "这组字根造成了多少对重码词：每两个同码的词算一对。点表头排序，多列排序时按点击先后定优先级。",
        ),
        "中",
      ),
      dataIndex: "count",
      width: 宽("count"),
      align: "center",
      onCell: 数对齐,
    },
    {
      title: 可调(
        "items",
        列头(
          "对象",
          "具体是哪两个词撞在一起，词频高的在前；超过三行时点右下角箭头展开。",
        ),
      ),
      dataIndex: "items",
      width: 宽("items") || undefined,
      onCell: 顶对齐,
      render: (items: 重码行["items"]) => {
        const 文本 = items.map((对) => `${对.甲}/${对.乙}`).join("　");
        return (
          <限宽三行 内容={文本} 宽="100%">
            {items.map((对, i) => (
              <span key={`${对.甲}/${对.乙}/${i}`}>
                {i > 0 && <全角无色空格 />}
                {/* 整对重码词（甲 / 乙）是一个不可拆的整体：行末放不下就整对换到下一行，
                    绝不从词对中间断开；换行只发生在对与对之间的全角无色空格处。 */}
                <span style={{ whiteSpace: "nowrap" }}>
                  {对.甲} / {对.乙}
                </span>
              </span>
            ))}
          </限宽三行>
        );
      },
    },
  ];
  return (
    <Table
      dataSource={行们排序后}
      columns={columns}
      size="small"
      pagination={false}
      tableLayout="fixed"
      locale={{ emptyText: "没有相关重码" }}
    />
  );
};

const 手感表 = ({
  行们,
  名称映射,
  根键表,
}: {
  行们: 手感行[];
  名称映射: Map<string, 元素>;
  根键表: Map<string, string>;
}) => {
  const 数字 = (值: number) =>
    值 === 0 ? "—" : 值.toLocaleString("en-US", { maximumFractionDigits: 0 });

  const { 表头: 排序列头, 行们排序后 } = 用多重排序({
    对象: "手感",
    默认: 默认排序表.手感,
    起始方向: 默认起始方向.手感,
    行们,
    取值: 手感列值,
  });
  const { 宽, 可调 } = 用列宽("手感", {
    key: 132,
    得分: 96,
    大跨: 56,
    小跨: 56,
    干扰: 56,
    错手: 56,
    词们: 0,
  });

  const columns: ColumnsType<手感行> = [
    {
      title: 可调(
        "key",
        列头(
          "字根对",
          "在同一个词里相邻、且这两个键位构成差手感的一对字根。",
        ),
      ),
      dataIndex: "key",
      width: 宽("key"),
      onCell: 顶对齐,
      render: (_: unknown, 行: 手感行) => (
        <span style={{ display: "inline-flex", alignItems: "center" }}>
          <字根对形状 对={`${行.甲} ${行.乙}`} 名称映射={名称映射} />
          {`(${根键表.get(行.甲) ?? "?"}${根键表.get(行.乙) ?? "?"})`}
        </span>
      ),
    },
    {
      title: 可调(
        "得分",
        排序列头(
          "得分",
          "差手感",
          "手感越差得分越高，同一处可能同时命中多类，此时得分只统计得分最高的组合。点表头排序，多列排序时按点击先后定优先级。",
        ),
        "右",
      ),
      dataIndex: "得分",
      width: 宽("得分"),
      align: "right",
      onCell: 数对齐,
      render: (值: number) => 数字(值),
    },
    ...差手感标签.map((标) => ({
      title: 可调(
        标,
        排序列头(
          标,
          标,
          `${手感规则[标]}的处数。一对字根在一个词里命中一次算一处，不带词频。点表头排序，多列排序时按点击先后定优先级。`,
        ),
        "右",
      ),
      key: 标,
      width: 宽(标),
      align: "right" as const,
      onCell: 数对齐,
      render: (_: unknown, 行: 手感行) => 数字(行.次数[标]),
    })),
    {
      title: 可调(
        "词们",
        列头(
          "对象",
          "这对字根造成差手感的词，按词频从高到低；超过三行时点右下角箭头展开。鼠标停在词上，会在鼠标下方显示它的词频、编码与命中的差手感类别。",
        ),
      ),
      dataIndex: "词们",
      width: 宽("词们") || undefined,
      onCell: 顶对齐,
      render: (词们: 手感行["词们"]) => {
        const 文本 = 词们.map((x) => x.词).join("　");
        return (
          <限宽三行 内容={文本} 宽="100%">
            {词们.map((x, i) => {
              const 提示 = (
                <div>
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>{x.词}</div>
                  <div>词频 {数字(x.频)}</div>
                  <div>编码 {x.码}</div>
                  <div>命中：{全角无色空格连接(x.标签)}</div>
                </div>
              );
              return (
                <span key={`${x.词}/${i}`}>
                  {i > 0 && <全角无色空格 />}
                  {/* 分隔空格必须放在 nowrap 外面：否则换行时空格会跟着词一起
                      被搬到下一行行首，造成第二行起整体缩进一个全角空格。 */}
                  <span style={{ whiteSpace: "nowrap" }}>
                    <鼠标下方提示 内容={提示}>
                      {x.词}
                    </鼠标下方提示>
                  </span>
                </span>
              );
            })}
          </限宽三行>
        );
      },
    },
  ];
  return (
    <Table
      dataSource={行们排序后}
      columns={columns}
      size="small"
      pagination={false}
      rowKey="key"
      tableLayout="fixed"
      locale={{ emptyText: "没有相关差手感" }}
    />
  );
};

/** 选重表列取值：键是两字根名按字典序；其余是数值。 */
const 选重列值 = (行: 重码行, 列: string): string | number => {
  if (列 === "key") return 行.key;
  if (列 === "选重词频") return 行.选重词频;
  if (列 === "count") return 行.count;
  return 0;
};

/** 手感表列取值：字根对按字典序；得分与四类处数是数值。 */
const 手感列值 = (行: 手感行, 列: string): string | number => {
  if (列 === "key") return 行.key;
  if (列 === "得分") return 行.得分;
  return 行.次数[列 as 差手感类] ?? 0;
};

/** 预测表列取值：键是字典序；当量与六类手感率取对齐统计页后的字段。 */
const 预测列值 = (行: 预测行, 列: string): string | number => {
  if (列 === "键") return 行.键;
  if (列 === "加权重码率") return 行.加权重码率;
  if (列 === "静态重码数") return 行.静态重码数;
  if (列 === "当量") return 行.当量;
  if ((手感统计标签 as readonly string[]).includes(列))
    return 行.手感率[列 as 标签] ?? 0;
  return 0;
};

const 预测表 = ({
  行们,
  名称映射,
  模式,
  行首根,
  树表,
  键宽,
  选中键,
  on选键,
  是否移除,
  on移除,
  移除拆分,
}: {
  行们: 预测行[];
  名称映射: Map<string, 元素>;
  模式: 预测模式;
  行首根: Map<string, 元素 | null>;
  树表: Map<string, 树项[]>;
  键宽: number;
  选中键: string | null;
  on选键: (键: string) => void;
  是否移除: boolean;
  on移除: () => void;
  /** 该字根移除后引擎把它拆成的字根名（按书写顺序）；null＝没算出来，不显示。 */
  移除拆分: string[] | null;
}) => {
  const 整数 = (值: number) =>
    值 === 0 ? "—" : 值.toLocaleString("en-US", { maximumFractionDigits: 0 });
  const 比率 = (值: number) => `${(值 * 10000).toFixed(2)}‱`;
  // 「移除」行是「移除后 − 当前」的变化量：增加带 +、减少带 −，方便一眼看出好坏。
  const 差值比率 = (值: number) =>
    值 === 0 ? "—" : `${值 > 0 ? "+" : ""}${(值 * 10000).toFixed(2)}‱`;
  const 差值整数 = (值: number) =>
    值 === 0 ? "—" : `${值 > 0 ? "+" : ""}${值.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  // 当量单字根搬动的影响常在万分之一量级，留 5 位小数才看得出非零
  const 当量小数位 = 5;
  const 当量值 = (值: number) => 值.toFixed(当量小数位);
  const 差值当量 = (值: number) => {
    const 文本 = 值.toFixed(当量小数位);
    if (Number(文本) === 0) return "—";
    return `${值 > 0 ? "+" : ""}${文本}`;
  };
  // 六类手感率与重码率统一用万分号（‱），原位两位小数、变化量同样保留两位
  const 手感率值 = (值: number) => `${(值 * 10000).toFixed(2)}‱`;
  const 差值手感率 = (值: number) => {
    const 文本 = (值 * 10000).toFixed(2);
    if (Number(文本) === 0) return "—";
    return `${值 > 0 ? "+" : ""}${文本}‱`;
  };
  // 原位行照旧显示真实值：重码率带万分号、当量与手感率是绝对值；其余行是变化量。
  const 本行比率 = (行: 预测行) =>
    行.原位原值 ? 比率(行.原位原值.加权重码率) : 差值比率(行.加权重码率);
  const 本行整数 = (行: 预测行) => {
    const 值 = 行.原位原值 ? 行.原位原值.静态重码数 : 行.静态重码数;
    return 行.原位原值 ? 整数(值) : 差值整数(值);
  };
  const 本行当量 = (行: 预测行) =>
    行.原位原值 ? 当量值(行.原位原值.当量) : 差值当量(行.当量);
  const 本行手感率 = (行: 预测行, 标: 标签) =>
    行.原位原值
      ? 手感率值(行.原位原值.手感率[标])
      : 差值手感率(行.手感率[标]);

  // 移除行也有重码率等数值，跟 26 个键行一起按同一套规则排序（默认重码率升序）。
  // 与其他三表共用同一套多重排序，只是用自己的分区与默认。
  const { 表头: 排序列头, 行们排序后 } = 用多重排序({
    对象: "预测",
    默认: 默认排序表.预测,
    起始方向: 默认起始方向.预测,
    行们,
    取值: 预测列值,
  });

  // 指标列尽量紧凑，剩下的宽度全给「重码字根」。
  // 列宽要给「表头文字 + 排序三角 + 优先级数字」留足位置，否则「重码率」会折成两行。
  const { 宽, 可调 } = 用列宽("预测", {
    键: 键宽,
    加权重码率: 96,
    静态重码数: 92,
    撞根们: 0,
    当量: 96,
    同手: 76,
    大跨: 76,
    小跨: 76,
    干扰: 76,
    错手: 76,
    三连: 76,
  });

  const columns: ColumnsType<预测行> = [
    {
      title: 可调(
        "键",
        排序列头(
          "键",
          "键",
          "每个键后面是该行目视的第一个字根（「字根树」时连同它下面各级）；浅蓝底是它当前所在的键，这一行显示当前真实值，其余行显示搬到这里后相对当前的变化量：增加为正、减少为负。每行前面都有一个单选：选键行＝把这个字根（或整棵字根树）搬到这里，成为本行最后的一级字根；选「移除」＝标记删除，关掉弹窗时才真正删掉，期间改选别的键即取消。「移除」行的数值也是变化量，跟其他行一起参与排序。点表头排序，多列排序时按点击先后定优先级。",
        ),
      ),
      dataIndex: "键",
      key: "键",
      width: 宽("键"),
      onCell: 顶对齐,
      render: (_: string, 行: 预测行) => {
        if (行.是移除) {
          return (
            <span
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                columnGap: 6,
                rowGap: 2,
                minHeight: 22,
              }}
            >
              <span
                style={{
                  display: "flex",
                  alignItems: "center",
                  columnGap: 2,
                  flex: "none",
                }}
              >
                <Radio
                  checked={是否移除}
                  onChange={on移除}
                  style={{ marginInlineEnd: 0, flex: "none", lineHeight: "22px" }}
                />
                <span style={{ fontWeight: 600, lineHeight: "22px" }}>移除</span>
              </span>
              {/* 移除不是把码位挖空：这个字根会被引擎拆成更细的字根，这里如实列出。
                  能挤在「移除」后面就并排，挤不下整段换到第二行，不拆散这一组。 */}
              {Array.isArray(移除拆分) && 移除拆分.length > 0 && (
                <span
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    columnGap: 2,
                    rowGap: 1,
                    minWidth: 0,
                    lineHeight: "20px",
                  }}
                >
                  {移除拆分.map((名, i) => (
                    <字根形状 key={`${名}/${i}`} 名={名} 名称映射={名称映射} />
                  ))}
                </span>
              )}
            </span>
          );
        }
        const 根 = 行首根.get(行.键) ?? null;
        const 树 = !根
          ? []
          : 模式 === "单字根"
            ? [{ 元素: 根, 级: 1 }]
            : (树表.get(根.获取名称()) ?? [{ 元素: 根, 级: 1 }]);
        return (
          <span
            style={{
              display: "flex",
              alignItems: "flex-start",
              columnGap: 2,
              minHeight: 22,
            }}
          >
            <Radio
              checked={选中键 === 行.键}
              onChange={() => on选键(行.键)}
              style={{ marginInlineEnd: 0, flex: "none", lineHeight: "22px" }}
            />
            <span style={{ fontWeight: 600, lineHeight: "22px", flex: "none" }}>
              {行.键}
            </span>
            <span
              style={{
                flex: 1,
                minWidth: 0,
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                columnGap: 4,
                rowGap: 2,
              }}
            >
              {树.length > 0 ? (
                <字根树显示 树={树} />
              ) : (
                <span style={{ color: "#bbb" }}>—</span>
              )}
            </span>
          </span>
        );
      },
    },
    {
      title: 可调(
        "加权重码率",
        排序列头(
          "加权重码率",
          "重码率",
          "搬到这里后总重码率相对当前的变化（万分点 ‱，1‱＝0.01%）：先按全码把全部词分组、组内最高频的一个作首选，再累加本口径范围内被选重词的词频 ÷ 范围内总词频，与统计页「离散→合计」加权行同口径；再减去当前键的值。正数＝重码变多，负数＝变少。点表头排序，多列排序时按点击先后定优先级。",
        ),
        "右",
      ),
      dataIndex: "加权重码率",
      key: "加权重码率",
      align: "right",
      width: 宽("加权重码率"),
      onCell: 数对齐,
      render: (_: number, 行: 预测行) => 本行比率(行),
    },
    {
      title: 可调(
        "静态重码数",
        排序列头(
          "静态重码数",
          "重码数",
          "搬到这里后，与该字根相关的重码对数相对当前的变化（每对词、每个字根不同的位各记一次）。「移除」行改用全表重算：让引擎按删掉该字根后重新拆字、重新编码，所有词重新分组，因此包含移除后新产生的重码；同一对词在多个字根位上都不同时只算一次，所以本列不等于右边「重码字根」各项之和。点表头排序，多列排序时按点击先后定优先级。",
        ),
        "右",
      ),
      dataIndex: "静态重码数",
      key: "静态重码数",
      align: "right",
      width: 宽("静态重码数"),
      onCell: 数对齐,
      render: (_: number, 行: 预测行) => 本行整数(行),
    },
    {
      title: 可调(
        "撞根们",
        列头(
          "重码字根",
          "搬到这里后，跟它撞码的其他字根相对当前的对数增减：正数＝新增撞码，负数＝减少；加得最多的排最前，减得最多的排最后。「移除」行按引擎删掉该字根后重新拆字、重新编码的结果全表重算，所以既有减少的旧撞根，也有移除后新撞出来的正项。这里同一个词对在多个字根位上各记一次，因此各项之和不等于左边「重码数」（那边按词对去重）。超过三行时点右下角箭头展开。鼠标停在某根上，会列出撞出的词对。",
        ),
      ),
      dataIndex: "撞根们",
      width: 宽("撞根们") || undefined,
      onCell: 顶对齐,
      render: (_: 预测行["撞根们"], 行: 预测行) => {
        // 原位行显示真实撞根与真实对数；其余行是对齐基准后的增减
        const 撞根们 = 行.原位原值?.撞根们 ?? 行.撞根们;
        if (撞根们.length === 0) return "—";
        const 显示对数 = (值: number) =>
          行.原位原值 ? 整数(值) : 差值整数(值);
        // 名字串只作限宽三行量高度的代理，真正显示的是下面的字根形状
        const 文本 = 撞根们.map((x) => `${x.名}${显示对数(x.对数)}`).join("　");
        return (
          <限宽三行 内容={文本} 宽="100%">
            {撞根们.map((x, i) => {
              const 形状 = (
                <字根形状 元={x.元素} 名={x.名} 名称映射={名称映射} />
              );
              // 数据层已按较冷词频降序（同频再按热词频），浮层直接照序渲染
              const 提示 = (
                <div>
                  <div
                    style={{
                      fontWeight: 600,
                      marginBottom: 4,
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    {形状} · {显示对数(x.对数)} 对
                  </div>
                  <词对列表
                    条目们={x.词们.map((对) => `${对.甲} / ${对.乙}`)}
                  />
                </div>
              );
              return (
                <span
                  key={`${x.名}/${i}`}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 2,
                  }}
                >
                  {i > 0 && <全角无色空格 />}
                  <鼠标下方提示 内容={提示}>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 2,
                      }}
                    >
                      {形状}
                      {显示对数(x.对数)}
                    </span>
                  </鼠标下方提示>
                </span>
              );
            })}
          </限宽三行>
        );
      },
    },
    {
      title: 可调(
        "当量",
        排序列头(
          "当量",
          "当量",
          "搬到这里后全表的手感当量相对当前的变化（同统计页「手感→当量」加权行）：Σ(词频 × 各相邻键对当量) ÷ Σ(词频 × 键对数)，再减去当前键的值；正数＝变差，负数＝变好。原位行显示当前真实值。点表头排序，多列排序时按点击先后定优先级。",
        ),
        "右",
      ),
      dataIndex: "当量",
      key: "当量",
      align: "right",
      width: 宽("当量"),
      onCell: 数对齐,
      render: (_: number, 行: 预测行) => 本行当量(行),
    },
    ...手感统计标签.map((标) => ({
      title: 可调(
        标,
        排序列头(
          标,
          标,
          `搬到这里后全表的「${标}」占比相对当前的变化（同统计页「手感→${标}」加权行）：${手感规则[标]}；Σ(词频 × 命中处数) ÷ Σ(词频 × 键对数)，再减去当前键的值。原位行显示当前真实值；鼠标停在数字上看相对当前新增或消失的词。点表头排序，多列排序时按点击先后定优先级。`,
        ),
        "右",
      ),
      key: 标,
      align: "right" as const,
      width: 宽(标),
      onCell: 数对齐,
      render: (_: unknown, 行: 预测行) => {
        const 文本 = 本行手感率(行, 标);
        const 变动们 = 行.手感变动们[标];
        if (文本 === "—" || 行.是移除 || 变动们.length === 0) return 文本;
        const 展示 = 变动们.slice(0, 120);
        // 每条独占一行、按词频降序（数据层已排好），宽高随内容自适应、视口内截断不滚动
        return (
          <鼠标下方提示
            逐行={{
              标题: `${标} · ${文本}${变动们.length > 展示.length ? ` · 共 ${变动们.length} 条` : ""}`,
              条目们: 展示.map((处, 序) => (
                <span
                  key={`${处.词}/${序}`}
                  style={{ display: "inline-flex", alignItems: "center" }}
                >
                  {处.增 !== 0 && (
                    <span
                      style={{
                        color: 处.增 > 0 ? "#c0392b" : "#1f6fb2",
                        fontWeight: 600,
                        marginRight: 3,
                      }}
                    >
                      {处.增 > 0 ? "+" : "−"}
                    </span>
                  )}
                  {处.词}
                  <span
                    style={{
                      color: "#888",
                      marginLeft: 4,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 2,
                    }}
                  >
                    <字根对形状 对={处.字根对} 名称映射={名称映射} />
                    ({处.键位})·频{整数(处.频)}
                  </span>
                </span>
              )),
            }}
          >
            {文本}
          </鼠标下方提示>
        );
      },
    })),
  ];
  return (
    <Table
      dataSource={行们排序后}
      columns={columns}
      size="small"
      pagination={false}
      rowKey="键"
      tableLayout="fixed"
      rowClassName={(行) =>
        行.是移除 ? "bg-[#f5f5f5]" : 行.是原位 ? "bg-[#e6f4ff]" : ""
      }
    />
  );
};
