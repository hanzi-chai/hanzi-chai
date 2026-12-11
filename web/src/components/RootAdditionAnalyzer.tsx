import CaretDownOutlined from "@ant-design/icons/CaretDownOutlined";
import CaretUpOutlined from "@ant-design/icons/CaretUpOutlined";
import InfoCircleOutlined from "@ant-design/icons/InfoCircleOutlined";
import type { InputNumberProps, InputProps, SelectProps } from "antd";
import {
  Alert,
  Button,
  Cascader,
  Checkbox,
  Dropdown,
  Flex,
  Input,
  InputNumber,
  message,
  Popover,
  Progress,
  Radio,
  Select,
  Spin,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import type { 元素, 配置, 键盘配置, 非空安排 } from "hanzi-chai";
import {
  下转换,
  估计阶重码,
  准备方案,
  变更字根,
  字符 as 字符类型,
  序列化安排,
  type 强类型广义安排,
  归并组装结果,
  替换方案键盘,
  笔画,
  type 组装条目,
  组装选根方案,
  选取当前组装条目,
  默认分类器,
} from "hanzi-chai";
import { atom, useAtomValue, useSetAtom } from "jotai";
import { isEqual, range } from "lodash-es";
import {
  type FocusEvent,
  memo,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  useAtomValueUnwrapped,
  全部合法元素原子,
  决策原子,
  动态分析原子,
  原始词典原子,
  如动态组装结果原子,
  如带归并组装结果原子,
  字库原子,
  字母表原子,
  强类型决策原子,
  最大码长原子,
  编码类型原子,
  自定义分析数据库,
  配置原子,
  键盘原子,
} from "~/atoms";
import ElementSelect from "~/components/ElementSelect";
import CharacterSelect from "~/components/RootCandidateSelect";
import { DeleteButton, ElementDisplay } from "~/components/Utils";
import Value from "~/components/Value";
import { 按分隔拆分 } from "~/lib/分隔";
import { 汇总字频 } from "~/lib/字频";
import { 安排文本, 根安排描述 } from "~/lib/安排显示";
import { get预加载数据 } from "~/preload";
import {
  取手动指定白名单,
  字形同形键,
  type 字根表规则,
  展开表模式,
  type 挖掘结果项,
  type 搜索结果,
  是特殊字根,
  相似根分组,
  类型含,
  type 表类型,
  规范表类型,
  解析手动指定,
  type 评分表输入,
  type 轮结果,
  type 退化配置,
  选根字形,
  部件同形,
  type 重码根候选,
  type 重码组信息,
  默认退化配置,
} from "../lib/智能选根核心";
import { 抵消组变化, type 阶重变化组 } from "../lib/重码组抵消";

function 取选根字库() {
  const { 字符列表, 字形列表 } = get预加载数据();
  return { 字符列表, 字形列表 };
}

/** 自动搜索参数：随方案 yaml 走，存顶层 `autoselect` 块（键名与页面 state 一一对应，1:1 落盘）。
 *  只放"这次怎么跑"的旋钮；评分表仍在 `statistics.tables`，两者各司其职。 */
export interface 自动搜索配置 {
  轮数?: number;
  加根数?: number;
  /** 每轮同时应用改善最大的前 K 个减根动作（连带删掉的别名一起算），合并后整体合评 */
  减根数?: number;
  重建间隔?: number;
  占位安排?: string;
  /** 候选安排：给了就逐个试，每个候选根在每个安排上各评一次，「根 + 码」一起穷举取最优。
   *  不设上限、不做等价类归并。空/缺省 = 只用 占位安排。
   *  读 yaml 时可能是**单串**（手改 `占位安排候选: qq,qa` 的常见形态），故类型放宽；写回永远是数组。 */
  占位安排候选?: string[] | string;
  允许加根?: boolean;
  允许减根?: boolean;
  /** 没有改进时自动停止（缺省 true）。关掉 = 最优动作变差/不变也照样应用，一直跑到轮数上限 */
  自动停止?: boolean;
  /** 加根范围：正则，匹配到的根才允许进加根池（留空=全部可加） */
  加根范围?: string;
  减根范围?: string;
  罚分表达式?: string;
  /** 相似归并：组内任一成员在册就把整组拉进候选池（缺省关） */
  自动归并相似根?: boolean;
  字根表?: 字根表规则[];
  预置归并文本?: string;
}

type 智能选根配置 = 配置 & {
  statistics?: { tables?: 评分表输入[] };
  autoselect?: 自动搜索配置;
};

/** 按固定键序规整成串：用于「页面状态」与「方案里的 autoselect」比较，避免键序差异造成无谓写回 */
const 搜索配置串 = (o: 自动搜索配置 | undefined) =>
  JSON.stringify(
    (
      [
        "轮数",
        "加根数",
        "减根数",
        "重建间隔",
        "占位安排",
        "占位安排候选",
        "允许加根",
        "允许减根",
        "自动停止",
        "加根范围",
        "减根范围",
        "罚分表达式",
        "自动归并相似根",
        "字根表",
        "预置归并文本",
      ] as const
    ).map((k) => [k, o?.[k]]),
  );

export const combinations = (n: number, k: number): number[][] => {
  const result: number[][] = [];
  const dfs = (start: number, current: number[]) => {
    if (current.length === k) {
      result.push([...current]);
      return;
    }
    for (let i = start; i < n; i++) {
      dfs(i + 1, [...current, i]);
    }
  };
  dfs(0, []);
  return result;
};

const 数字标签 = (n: number) => "零一二三四五六七八九十"[n] ?? String(n);

/**
 * 生成「PUA 感知文本」渲染器：文本里的 PUA 码点（网站自定义字形、字体里没有的字）用 CharacterDisplay
 * 渲染字形，其余保持纯文本。手动分析页与智能选根页共用，各自传入自己的「名→字符」映射。
 */
const 建富文本 =
  (名到元素: ReadonlyMap<string, 元素> | undefined) =>
  (文本: string): ReactNode => {
    if (!文本) return 文本;
    const 匹配 = [
      ...文本.matchAll(
        /(字形-[\da-fA-F]{5}|[\uE000-\uF8FF\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}])/gu,
      ),
    ];
    if (匹配.length === 0) return 文本;
    const 段: ReactNode[] = [];
    let 光标 = 0;
    for (const m of 匹配) {
      const 起 = m.index!;
      const 码点 = m[1]!;
      if (起 > 光标) 段.push(文本.slice(光标, 起));
      const 元素 = 名到元素?.get(码点);
      段.push(
        元素 ? (
          <ElementDisplay key={`${起}-${码点}`} element={元素} title={码点} />
        ) : (
          <span key={`${起}-${码点}`}>{码点}</span>
        ),
      );
      光标 = 起 + 码点.length;
    }
    if (光标 < 文本.length) 段.push(文本.slice(光标));
    return 段;
  };

/** 模式名：空位显示 *（每个 * 后带空格），保留位显示位数 */
export const 模式名称 = (空位: number[], 总位数: number) => {
  const tokens = range(总位数).map((i) =>
    空位.includes(i) ? "* " : 数字标签(i + 1),
  );
  return tokens.join("").trimEnd() || "*".repeat(总位数);
};

/** 红加绿减：良性（重码减少）绿显示 −，恶性（重码增加）红显示 ＋。显示逻辑与搜索轨迹一致（Math.round(v*100)/100，不补零） */
const 变化显示 = (v: number) => {
  const x = Math.round(v * 100) / 100;
  if (x > 0) return { 文本: `−${x}`, 类: "text-green-600" };
  if (x < 0) return { 文本: `＋${Math.abs(x)}`, 类: "text-red-500" };
  return { 文本: "0", 类: "" };
};

interface 表配置 {
  id: number;
  /** 统计对象类型（照统计一）：all/single/multi，缺省 single */
  类型: string;
  /** 空位模式，序列化为 JSON 字符串数组 */
  模式: string[];
  top: number;
  权重: number;
  名称?: string;
}

/** 一张表的一行（= 一个空位模式）的统计结果，供表格渲染 */
interface 表行 {
  key: string;
  模式: string;
  阶: string;
  原始: number;
  加减根后: number | "—";
  变化: number | "—";
  变化组: {
    基线词: string[];
    候选词: string[];
    基线: number;
    候选: number;
  }[];
}

/** 单表分析结果（逐表缓存的最小单位：一张表 + 它的全部模式） */
interface 单表分析 {
  行: 表行[];
  原始: number;
  候选和: number;
  变化和: number;
}

/** 「统计前 N 条」的输入框：0 = 全部。
 *
 *  0 后面挂一枚小灰括号「（全部）」——只在 0 时出现，所以平时不占地方、也不跟数字抢宽度；
 *  值本身仍是数字（不从 0 改成文字），看得出来填的就是 0。
 *
 *  **必须恒返回一个元素，绝不能返回 undefined**：InputNumber 在「有后缀 ↔ 无后缀」之间切换时，
 *  rc-input 的 BaseInput 会把 input 包进／拿出 affix-wrapper（结构不同 → React 整棵卸载重建），
 *  输入框焦点当场丢掉。于是「删空 → 回填 0 → 冒括号」这一步自己就把焦点弄没了，
 *  失焦提交永远等不到，草稿里的 0 写不回配置（显示 0、内部还是原值、刷新还原）。
 *  非 0 时给空字符串即可：结构恒定，只有内容变。 */
const 全部后缀 = (top: number) => (
  <span className="text-gray-400">{top === 0 ? "（全部）" : ""}</span>
);

/** 数字框：**一律失焦才生效**（回车也算失焦），中途只改本地草稿。
 *
 *  原先一律写成 `onChange={(v) => 设n(v ?? 默认)}`：全选删除的那一瞬间就被填回默认值，
 *  光标还在框里，接着打的字直接接在默认值后面（12 → 删空 → 回填 12 → 打「3」变成 123），
 *  每改一次都得先清两遍。现在的语义：
 *    · 打字期间只更新草稿，不生效、也不回填，空着就空着；
 *    · 失焦（或回车）才把草稿交给上层：空 → 回填默认值，非空 → 就是它。
 *  外部改值（恢复默认、换方案、写回后重新读进来）会同步回草稿。 */
function 数字框({
  值,
  设值,
  回填,
  后缀,
  min,
  max,
  ...其余
}: {
  值: number;
  设值: (v: number) => void;
  /** 删空后失焦时填回去的数（一般就是默认值／原值） */
  回填: number;
  /** 按当前草稿渲染后缀（例如 0 后面的「（全部）」）：删空那一刻也跟着变，不留残影 */
  后缀?: (当前: number | null) => ReactNode;
} & Omit<InputNumberProps<number>, "value" | "onChange" | "suffix">) {
  const [草稿, 设草稿] = useState<number | null>(值);
  useEffect(() => {
    设草稿(值);
  }, [值]);
  /** 越界一律夹回 [min, max]。
   *  antd 的 InputNumber 在**打字期间**对越界值是**不回调 onChange 的**
   *  （`rc-input-number/lib/InputNumber.js:259`：`isRangeValidate = isInRange(v) || v.isEmpty()`，
   *  越界且非空 → 整个回调被跳过；只有失焦时 `flushInputValue(false)` 才夹一次并回调）。
   *  所以「2 → 打 -1 → 失焦」这条路径里，草稿从头到尾都是 2：读草稿只会读到 2，
   *  而我们又不设值，显示却被 antd 自己夹成 1 —— 就是「显示 1、实际还是 2」（2026-11-17 用户报）。
   *  真正的值只剩输入框里的**文本**可靠，所以失焦时读 DOM 文本，读不到/不是数才退回草稿。 */
  const 收拢 = (v: number) => {
    let x = v;
    if (typeof min === "number" && x < min) x = min;
    if (typeof max === "number" && x > max) x = max;
    return x;
  };
  const 提交 = (e?: FocusEvent<HTMLInputElement>) => {
    const 原文 =
      (e?.target as HTMLInputElement | undefined)?.value?.trim() ?? "";
    const 读数 = 原文 === "" ? null : Number(原文);
    const 候选 = 读数 == null || !Number.isFinite(读数) ? (草稿 ?? 回填) : 读数;
    const 最终 = 收拢(候选);
    设草稿(最终);
    if (最终 !== 值) 设值(最终);
  };
  return (
    <InputNumber
      {...其余}
      min={min}
      max={max}
      value={草稿}
      suffix={后缀?.(草稿)}
      onChange={设草稿}
      onBlur={提交}
      onPressEnter={(e) => (e.target as HTMLInputElement).blur()}
    />
  );
}

/** 文本输入框：**失焦（或回车）才提交**，打字期间只改本地草稿。
 *  与 数字框 同一套语义，只是没有"删空回填"——文本空着就是空着。
 *  参数类文本框逐键提交在界面上看不出任何区别（只是把配置写早了），所以统一压到失焦，
 *  全页只有一种"什么时候算数"的规则。 */
function 失焦输入框({
  值,
  设值,
  ...其余
}: {
  值: string;
  设值: (v: string) => void;
} & Omit<InputProps, "value" | "onChange">) {
  const [草稿, 设草稿] = useState(值);
  useEffect(() => {
    设草稿(值);
  }, [值]);
  return (
    <Input
      {...其余}
      value={草稿}
      onChange={(e) => 设草稿(e.target.value)}
      onBlur={() => {
        if (草稿 !== 值) 设值(草稿);
      }}
      onPressEnter={(e) => (e.target as HTMLInputElement).blur()}
    />
  );
}

/** 可收放的多行输入（预置归并 / 手动指定共用）：**失焦才提交**，回车留给换行。
 *  收起时是一行只读预览，点它展开并聚焦到末尾。 */
function 收放输入({
  原文,
  设原文,
  收起,
  设收起,
  占位,
  引用,
}: {
  原文: string;
  设原文: (v: string) => void;
  收起: boolean;
  设收起: (收: boolean) => void;
  占位: string;
  引用: { current: any };
}) {
  const [草稿, 设草稿] = useState(原文);
  useEffect(() => {
    设草稿(原文);
  }, [原文]);
  const 聚焦末尾 = () => {
    requestAnimationFrame(() => {
      const el: HTMLTextAreaElement | null =
        引用.current?.nativeElement ?? 引用.current;
      if (el) {
        el.focus();
        const 末 = 草稿.length;
        el.setSelectionRange(末, 末);
      }
    });
  };
  return (
    <Flex
      gap={4}
      style={{ flex: "1 1 280px", minWidth: 280 }}
      align="flex-start"
    >
      {收起 ? (
        <Input
          size="small"
          readOnly
          style={{ cursor: "text" }}
          value={草稿}
          placeholder={占位}
          onClick={() => {
            设收起(false);
            聚焦末尾();
          }}
        />
      ) : (
        <Input.TextArea
          size="small"
          ref={引用}
          style={{ resize: "none" }}
          placeholder={占位}
          autoSize={{ minRows: 1, maxRows: 5 }}
          value={草稿}
          onChange={(e) => 设草稿(e.target.value)}
          onBlur={() => {
            if (草稿 !== 原文) 设原文(草稿);
          }}
        />
      )}
      <Button
        size="small"
        type="text"
        icon={收起 ? <CaretDownOutlined /> : <CaretUpOutlined />}
        onClick={() => {
          设收起(!收起);
          if (!收起) 聚焦末尾();
        }}
      />
    </Flex>
  );
}

/** 两个字符串数组元素是否逐个相同（Select 的 value 每次都是新数组，比引用没意义） */
const 同数组 = (a: string[], b: string[]) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

/** 多选下拉：勾选期间只改本地草稿，**失焦才提交**（勾一半不该就重算）。 */
function 失焦多选框({
  值,
  设值,
  ...其余
}: {
  值: string[];
  设值: (v: string[]) => void;
} & Omit<SelectProps<string[]>, "value" | "onChange" | "mode">) {
  const [草稿, 设草稿] = useState(值);
  // 依赖用拼接串而不是数组：数组每次渲染都是新引用，父组件随便重渲染一下就会把
  // 用户正在勾的草稿冲掉。串相同 = 内容没变 = 别动草稿。
  const 值串 = 值.join("\u0001");
  useEffect(() => {
    设草稿(值串 ? 值串.split("\u0001") : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [值串]);
  return (
    <Select
      {...其余}
      mode="multiple"
      value={草稿}
      onChange={(vs) => 设草稿(vs)}
      onBlur={() => {
        if (!同数组(草稿, 值)) 设值(草稿);
      }}
    />
  );
}

/** 本页的两个本地存档键（都只影响本页交互，不进方案）。
 *  提到模块级：读和写共用同一份字符串，改名只改一处。**键名不能随手改**，改了等于把
 *  用户已有的自建表/开关丢掉。 */
const 自建表键 = "智能选根-手动分析自建表";
const 共享表键 = "智能选根-手动分析共享表";

type 操作类型 = "加" | "减";

interface 根操作 {
  id: number;
  类型: 操作类型;
  名: string;
  /** 加根时的安排：键位串 / 纯归并（{element}）/ 广义键位列表（字母键与归并引用混排） */
  安排?:
    | string
    | { element: string }
    | (string | { element: string; index: number })[];
}

let 表序号 = 0;
let 操作序号 = 0;

/** 预处理：按频率降序 + 逐位下转换缓存（不筛类型——类型过滤留给每张表的切片，与统计一
 *  「sort → 按类型过滤 → 取前 N」同序）。分组前公共开销只做一次——旧版每（表×模式）都重新
 *  sort 全量条目并逐条 JSON.stringify，60 次调用就是打字卡顿的大头。
 *  含词 = false 时先丢多字词再排序：没有任何表要统计词时，这些条目逐表都会被 类型含 滤掉，
 *  提前丢掉结果完全一致，但省掉全量数万条排序（带词库时 8230 → 77658 条的排序）。 */
const 预处理条目 = (条目列表: 组装条目[], maxLength: number, 含词 = true) =>
  [...(含词 ? 条目列表 : 条目列表.filter((x) => x.词.length === 1))]
    .sort((a, b) => b.频率 - a.频率)
    .map((条目) => {
      const 序列 = 条目.元素序列.元素序列;
      return {
        词: 条目.词.map((c) => c.获取名称()).join(""),
        码: range(maxLength).map((i) => {
          const v =
            序列[i] === undefined ? "ε" : (下转换(序列[i] as any) as any);
          return typeof v === "string" ? v : JSON.stringify(v);
        }),
      };
    });

/** 按模式分组：保留非空位的元素序列（布局无关），返回 键→词列表。
 *  键构造与 阶重统计.ts/阶重序列键（统计一、智能选根核心口径）严格一致：
 *  按 maxLength 补齐全部位（空位优先显示 *，序列越界补 "ε"）——
 *  短序列若不补位，尾部空位模式的通配符不会生成，会与同前缀长序列错误拆组。
 *  统计范围 = 「该类型的条目」按频率降序取前 top 条（0=全部），两条判定都在切片前做，
 *  与统计一的 阶重filterRelevant 完全同序。入参用 预处理条目 的结果（同一列表分多个
 *  模式/类型时排序与下转换不重复做）。 */
const 分组按模式 = (
  预处理: { 词: string; 码: string[] }[],
  空位: number[],
  top: number,
  类型: string,
  maxLength: number,
) => {
  const 类型内 =
    类型 === "all" ? 预处理 : 预处理.filter((x) => 类型含(类型, x.词));
  const scope = top > 0 ? 类型内.slice(0, top) : 类型内;
  const map = new Map<string, string[]>();
  for (const { 词, 码 } of scope) {
    const 键 = range(maxLength)
      .map((i) => (空位.includes(i) ? "*" : 码[i]!))
      .join("\u0001");
    // push 而非展开重建：全空位模式（如 ****）会把全部字放进同一组，
    // 展开写法是 O(n²)（8230 字 ≈ 3400 万次拷贝），是旧版单次重算的大头
    const 列表 = map.get(键);
    if (列表) 列表.push(词);
    else map.set(键, [词]);
  }
  return map;
};

/** 口径：n²/2÷按键数^阶（独立随机编码期望，含自身对；按键数=方案字母表大小，26 键方案即 26），与统计一、智能选根、CLI 统一（src/lib/阶重统计.ts） */
const 估计选重 = (
  分组: Map<string, string[]>,
  空位: number[],
  alphabetSize: number,
) => {
  return 估计阶重码(分组, 空位.length, alphabetSize);
};

// 安排显示文本改由 src/lib/安排显示.ts 提供（与智能选根核心共用同一份，轨迹与差异区同款写法）
// ——此处不再本地定义

/** 统计对象类型三档——字面与「统计一」的类型下拉完全一致（全部 / 一字词 / 多字词），
 *  取值 all/single/multi 与 智能选根核心.规范表类型 同源（2026-10-23 定案）。 */
const 类型选项 = [
  { label: "全部", value: "all" },
  { label: "一字词", value: "single" },
  { label: "多字词", value: "multi" },
];

/** 显示/计算用的类型：能识别就归一成英文值，识别不了就原样留着
 *  （下拉露空 + 点「分析」时报错点名，不静默按某个类型算） */
const 安全类型 = (v?: string) => {
  try {
    return 规范表类型({ type: v });
  } catch {
    return v ?? "single";
  }
};

/** 变化组的成员名单折叠：加一根常让整批字换组，名单动辄几百个，全列没法看 */
const 名单行 = (词: string[], 上限 = 10) =>
  词.length <= 上限
    ? 词.join("、")
    : `${词.slice(0, 上限).join("、")} 等 ${词.length} 字`;

/** 重码组挖掘的「字列表」在含词表时会有多字词（词与字同权后：能拆出该形状的词也算被它分离）。
 *  只报「N 字」会误导，故按字/词分开数；没有词时保持原来的纯数字读法。 */
const 字词数 = (列表: string[]) => {
  const 词数 = 列表.filter((x) => [...x].length > 1).length;
  return 词数 ? `${列表.length - 词数} 字、${词数} 词` : `${列表.length} 字`;
};

/** 变化组的弹层内容。抽成独立组件是为了**惰性**：这里每组要建两个 Set、跑三次 filter，
 *  有候选时变化组动辄上百组、每组几十字；而 Popover 的 content 是在 render 时就求值的
 *  （哪怕从没打开过），几百个单元格一起构建就是白烧的秒级开销。 */
const 变化组内容 = ({ 组列表 }: { 组列表: 表行["变化组"] }) => (
  <div className="max-w-130 max-h-96 overflow-y-auto">
    {组列表.length === 0 ? (
      <div>无组变化</div>
    ) : (
      组列表.map((组, gi) => {
        const 基线集 = new Set(组.基线词);
        const 候选集 = new Set(组.候选词);
        const 不变 = 组.基线词.filter((x) => 候选集.has(x));
        const 加入 = 组.候选词.filter((x) => !基线集.has(x));
        const 离开 = 组.基线词.filter((x) => !候选集.has(x));
        return (
          <div key={gi} className="mb-1">
            <div className="font-medium">
              组（{组.基线}→{组.候选}）：
            </div>
            {加入.length > 0 && (
              <div className="text-red-500">＋{名单行(加入)}</div>
            )}
            {离开.length > 0 && (
              <div className="text-green-600">－{名单行(离开)}</div>
            )}
            {不变.length > 0 &&
              (不变.length <= 8 ? (
                <div>＝{不变.join("、")}</div>
              ) : (
                <div className="text-gray-500">
                  ＝{不变.slice(0, 8).join("、")} 等 {不变.length} 字不变
                </div>
              ))}
          </div>
        );
      })
    )}
  </div>
);

/** 「变化」单元格：memo + 受控开关，弹层内容只在真正点开时才构建。 */
const 变化单元格 = memo(function 变化单元格({
  v,
  组列表,
}: {
  v: number;
  组列表: 表行["变化组"];
}) {
  const 显示 = 变化显示(v);
  return (
    // content 给的是**组件元素**而不是现算好的 JSX：antd 只在浮层真正打开时才渲染它，
    // 这样几百个单元格不会在每次重渲染时都把变化组跑一遍（每组两个 Set、三次 filter）。
    // 注意别改成「受控 open + 内容为空时传 null」：content 为空时浮层压根不会打开，
    // 点了没反应，等于把功能删了。
    <Popover trigger="click" content={<变化组内容 组列表={组列表} />}>
      <span className={显示.类} title={`精确 ${v}`}>
        {显示.文本}
      </span>
    </Popover>
  );
});

/** 单表统计结果表。
 *
 *  **memo 是这条路上的关键**：一张表的行由 表分析 的逐表缓存给出，没变过就是同一个数组
 *  引用 → props 不变 → 整张表跳过渲染。否则改一张表的 top，整套表都要重画一遍（实测
 *  20 张表就是 4 段 60~160ms 的长任务：数字已经显示出来之后，用户还要接着卡半秒）。
 *  columns 是纯静态的（render 里只调模块级的 变化显示 / 名单行），不必跟着重渲染重建。 */
const 表列: ColumnsType<表行> = [
  { title: "阶", dataIndex: "阶", key: "阶", width: 56 },
  { title: "模式", dataIndex: "模式", key: "模式", width: 130 },
  {
    title: "原始",
    dataIndex: "原始",
    key: "原始",
    width: 90,
    render: (v: number | string) =>
      typeof v === "number" ? (
        <span title={`精确 ${v}`}>{Math.round(v * 100) / 100}</span>
      ) : (
        v
      ),
  },
  {
    title: "加减根后",
    dataIndex: "加减根后",
    key: "加减根后",
    width: 100,
    render: (v: number | string) =>
      typeof v === "number" ? (
        <span title={`精确 ${v}`}>{Math.round(v * 100) / 100}</span>
      ) : (
        v
      ),
  },
  {
    title: (
      <Flex vertical>
        <span>变化</span>
        <Typography.Text
          type="secondary"
          className="text-xs! font-normal! whitespace-nowrap"
        >
          点击展开变化组
        </Typography.Text>
      </Flex>
    ),
    dataIndex: "变化",
    key: "变化",
    width: 120,
    render: (v, record) =>
      typeof v === "number" ? <变化单元格 v={v} 组列表={record.变化组} /> : "—",
  },
];

/** 没有结果时也返回同一个空数组：否则每次渲染都造新数组，memo 白设 */
const 空行: 表行[] = [];

const 表表格 = memo(function 表表格({ 行 }: { 行: 表行[] }) {
  return (
    <Table dataSource={行} columns={表列} size="small" pagination={false} />
  );
});

// ==================== 说明浮层的唯一形态（2026-10-30 定案） ====================

/** 术语/参数说明：**界面上不留任何标记**，点一下那几个字才出浮层。
 *
 *  为什么把 `title=` 和 `ⓘ` 都换掉：原生 title 有 1 秒延迟、长文本不换行、触屏无效；
 *  `ⓘ` 与点线下划线都是往界面上多加东西，而说明对象本来就是那几个字——点它自己最省。
 *  可发现性交给面板顶部那句「不懂的名词点一下」，不靠逐处标记。
 *
 *  `宽` 默认 320：浮层里只放**最要紧的那一句**。placeholder / 灰字已经说过的别再重复，
 *  否则一条说明就成了一条横条、还超格子。
 *  ⚠ 数值的「精确 xx」浮层不走这里：那是看完整精度、每个数字都有，不是术语解释。 */
const 点开提示 = ({
  内容,
  children,
  宽 = 320,
}: {
  内容: ReactNode;
  children: ReactNode;
  宽?: number;
}) => (
  <Popover
    trigger="click"
    placement="bottomLeft"
    content={
      // 高度上限是兜底：个别说明（预置归并那套状态机）行数多，浮层会一路向下长、
      // 把下面的控件全盖住；超了就自己滚，别指望每处都有人去精简。
      <div style={{ maxWidth: 宽, maxHeight: 340, overflowY: "auto" }}>
        {内容}
      </div>
    }
  >
    <span style={{ cursor: "pointer" }}>{children}</span>
  </Popover>
);

/** 轨迹里能显示的列。**默认只开四个**：动作 / 分数 / 变化 / 名次——其余默认关着，
 *  需要时在「列展示」里点开（2026-11-17 用户要求：信息太多，做成可选、别默认堆满）。
 *  说明走「点开提示」：点列名自己出浮层，不另加 ⓘ（与全页同一套规矩）。 */
const 轨迹列定义: { 键: string; 名: string; 默认: boolean; 说明: ReactNode }[] =
  [
    {
      键: "动作",
      名: "动作",
      默认: true,
      说明: "本轮应用的那一步：+X 加根、-X 删根，连带删掉的别名跟在后面。绿标=加根轮，红标=减根轮。",
    },
    {
      键: "分数",
      名: "分数",
      默认: true,
      说明: "这一步应用之后的加权总分（越小越好）。",
    },
    {
      键: "变化",
      名: "变化",
      默认: true,
      说明: "相对上一步的增减：负=变好（绿），正=变差（红），0=没动。",
    },
    {
      键: "名次",
      名: "榜单名次",
      默认: true,
      说明:
        "本轮加的根，在**它进池时那一张榜**上排第几：挖=重码组挖掘、频=字频、部=字内部件、" +
        "手=手动指定、归=归并补入（不入榜，没有名次）。" +
        "例「挖39」= 该榜第 39 名。名次是**完整名单**里的全局序号：取池按「第几个能加的」算，" +
        "前面早就是字根、被保护、同形的都跳过且不占名额，所以名次可以大于「根止」——" +
        "看到「挖320」而根止只有 200，说明前 200 名里有 120 个加不进来，一路顺延到它。",
    },
    {
      键: "前分",
      名: "前分",
      默认: false,
      说明: "应用这一步之前的总分。和「分数」同时开时并成「前分 → 分数」；「分数」关着时只显示前分。",
    },
    {
      键: "根数",
      名: "根数",
      默认: false,
      说明: "这一步做完后的方案根数（可删根口径：直接占键位的根；整体归并的别名不算根）。",
    },
    {
      键: "动作数",
      名: "动作数",
      默认: false,
      说明: "这一轮枚举并逐个评分的候选动作数。它大致就是这个轮次耗时的来源。",
    },
    { 键: "耗时", 名: "耗时", 默认: false, 说明: "这一轮评分花掉的秒数。" },
  ];
const 初始轨迹列: Record<string, boolean> = Object.fromEntries(
  轨迹列定义.map((c) => [c.键, c.默认]),
);

// ==================== 页签一：手动分析 ====================

const 手动分析基线原子 = atom((get) => {
  if (!get(动态分析原子)) {
    const 基线 = get(如带归并组装结果原子);
    return 基线.ok ? 基线.value : null;
  }
  const 如动态 = get(如动态组装结果原子);
  const 如强决策 = get(强类型决策原子);
  if (!如动态.ok || !如强决策.ok) return null;
  return 归并组装结果(
    选取当前组装条目(如动态.value, 如强决策.value).filter(
      (项): 项 is 组装条目 => !!项?.元素序列.元素序列.length,
    ),
    如强决策.value,
  );
});

function 手动分析面板() {
  const maxLength = useAtomValue(最大码长原子);
  const alphabet = useAtomValue(字母表原子);
  const 基线 = useAtomValue(手动分析基线原子);
  const 字库 = useAtomValue(字库原子);
  const 原始词典 = useAtomValue(原始词典原子);
  const 自定义元素集 = useAtomValue(自定义分析数据库.entries);
  const 如全部合法元素 = useAtomValue(全部合法元素原子);
  const 合法元素 = 如全部合法元素.ok ? 如全部合法元素.value : null;
  const 名称映射 = 合法元素?.名称映射;
  const 富文本 = 建富文本(名称映射);
  // 加根类别（与元素页元素选择器同分类）：字形/字音/自定义
  const [加根类别, 设加根类别] = useState<[string, string]>(["字形", "字根"]);
  const 加根类别选项 = useMemo(
    () => [
      {
        value: "字形",
        label: "字形",
        children: ["字根", "二笔", "笔画", "结构"].map((v) => ({
          value: v,
          label: v,
        })),
      },
      {
        value: "字音",
        label: "字音",
        children: [...(合法元素?.拼音元素映射?.keys() ?? [])].map((v) => ({
          value: v,
          label: v,
        })),
      },
      {
        value: "自定义",
        label: "自定义",
        children: [...(合法元素?.自定义元素映射?.keys() ?? [])].map((v) => ({
          value: v,
          label: v,
        })),
        disabled: (合法元素?.自定义元素映射?.size ?? 0) === 0,
      },
    ],
    [合法元素],
  );
  const 决策 = useAtomValue(决策原子);

  const [操作, 设操作] = useState<操作类型>("加");
  const 加根候选: 元素[] | undefined = (() => {
    if (!合法元素 || 操作 !== "加") return undefined;
    const [一级, 二级] = 加根类别;
    if (一级 === "字形") {
      if (二级 === "字根") return undefined; // 字根类别走 CharacterSelect 原路径
      if (二级 === "二笔") return 合法元素.二笔列表;
      if (二级 === "笔画") return 合法元素.笔画列表;
      if (二级 === "结构") return 合法元素.结构符元素列表;
      return [];
    }
    if (一级 === "字音") return 合法元素.拼音元素映射.get(二级) ?? [];
    return 合法元素.自定义元素映射.get(二级) ?? [];
  })();
  const 编码类型 = useAtomValue(编码类型原子);
  const [当前根, 设当前根] = useState("");
  // 单字符串码串（默认预填键盘前几位字母）；经 Value 编辑器可为广义键位列表或纯归并
  const [码串, 设码串] = useState<强类型广义安排>(() =>
    (alphabet[0] ?? "").repeat(编码类型),
  );
  const [操作列表, 设操作列表] = useState<根操作[]>([]);
  // 空操作两段式确认：第一次点「分析」提示，再点一次清空结果回到初态
  const [空操作确认, 设空操作确认] = useState(false);
  useEffect(() => {
    if (操作列表.length > 0) 设空操作确认(false);
  }, [操作列表.length]);
  const [运行中, 设运行中] = useState(false);
  const [错误, 设错误] = useState("");
  const [已完成, 设已完成] = useState("");
  const [候选, 设候选] = useState<组装条目[] | null>(null);
  /** 分析用的那份候选决策（就是 form.mapping 的格式）：留着给「应用到方案」用。
   *  与 候选 同生共死——分析成功才有，失败/清空一律置 null。 */
  const [候选mapping, 设候选mapping] = useState<{
    原: 键盘配置;
    新: 键盘配置;
  } | null>(null);
  // 自建表持久化（localStorage，跨刷新保留）。注意自动搜索参数早已改成只认方案 yaml 的
  // `autoselect` 块，不再走 localStorage——别拿它当"同款"照抄。
  const 初始自建表 = (() => {
    try {
      const 存 = JSON.parse(localStorage.getItem(自建表键) ?? "null") as
        | 表配置[]
        | null;
      if (存?.length) {
        表序号 = Math.max(表序号, ...存.map((t) => t.id + 1)); // 新建表 id 不与恢复数据冲突
        // 老存档没有 类型 字段：按统计一的口径补「一字词」（不是报错，存档不该拦人）
        return 存.map((t) => ({ ...t, 类型: 安全类型(t.类型) }));
      }
    } catch {
      // 存档损坏按无存档处理
    }
    return null;
  })();
  const [自建表, 设自建表] = useState<表配置[]>(
    初始自建表 ?? [
      {
        id: 表序号++,
        类型: "single",
        模式: [],
        top: 0,
        权重: 1,
        名称: `表${表序号}`,
      },
    ],
  );
  useEffect(() => {
    try {
      localStorage.setItem(自建表键, JSON.stringify(自建表));
    } catch {
      // 存储失败不影响本页使用
    }
  }, [自建表]);
  // 自建表：增删改一律立即落到 state（上面的 effect 负责写 localStorage）
  const 提交自建 = (新表: 表配置[]) => {
    设自建表(新表);
  };
  // 共享评分表开关：开 = 读写「评分表」页签的 statistics.tables
  const [共享表, 设共享表] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(共享表键) ?? "null") ?? true;
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(共享表键, JSON.stringify(共享表));
    } catch {
      // 存储失败不影响本页使用
    }
  }, [共享表]);
  const 配置 = useAtomValue(配置原子);
  const 设配置 = useSetAtom(配置原子);
  const 共享表数据 = (配置 as 智能选根配置).statistics?.tables ?? [];
  const 提交共享 = (新表: 评分表输入[]) => {
    设配置({
      ...配置,
      statistics: { ...(配置 as 智能选根配置).statistics, tables: 新表 },
    } as 智能选根配置);
  };
  const 删除共享表 = (索引: number) => {
    提交共享(共享表数据.filter((_, i) => i !== 索引));
  };

  /** 表列表：**显示和分析用的是同一份已提交值**。
   *  输入期间表格数字之所以不动，靠的是每个控件自己持草稿、失焦才写配置——配置没变，
   *  整条表分析链就不会重算。组件里不再维护一层"全表草稿"（那层曾和控件各持一份，
   *  两次提交容易互相覆盖）。 */
  const 表列表 = useMemo<表配置[]>(
    () => (共享表 ? 共享表数据.map(评分表到表配置) : 自建表),
    [共享表, 共享表数据, 自建表],
  );

  // —— 编辑写入的统一入口 ——
  // 表配置用中文名、statistics.tables 用英文字段名，两套名字只在这里对应一次。
  const 转评分表patch = (patch: Partial<表配置>): Partial<评分表输入> => ({
    ...(patch.名称 === undefined ? {} : { name: patch.名称 }),
    ...(patch.类型 === undefined ? {} : { type: patch.类型 as 表类型 }),
    ...(patch.top === undefined ? {} : { top: patch.top }),
    ...(patch.权重 === undefined ? {} : { weight: patch.权重 }),
    ...(patch.模式 === undefined
      ? {}
      : { patterns: patch.模式.map((v) => JSON.parse(v) as number[]) }),
  });
  /** 唯一写入入口：立即提交。数字框与「类型」选完就调；文本、多选在失焦那一刻调。 */
  const 写表 = (序: number, patch: Partial<表配置>) => {
    if (共享表) {
      提交共享(
        共享表数据.map((t, i) =>
          i === 序 ? { ...t, ...转评分表patch(patch) } : t,
        ),
      );
      return;
    }
    const 表 = 表列表[序];
    if (!表) return;
    提交自建(自建表.map((t) => (t.id === 表.id ? { ...t, ...patch } : t)));
  };
  const 删除表 = (序: number) => {
    if (共享表) {
      删除共享表(序);
      return;
    }
    const id = 表列表[序]?.id;
    提交自建(自建表.filter((t) => t.id !== id));
  };

  const 已映射元素集 = useMemo(
    () =>
      new Set(
        Object.keys(决策).map((名) => 名称映射?.get(名)?.获取名称() ?? 名),
      ),
    [决策, 名称映射],
  );
  useEffect(() => {
    设码串((alphabet[0] ?? "").repeat(编码类型));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [编码类型]);
  const 全部模式 = useMemo(
    () => range(maxLength + 1).flatMap((阶) => combinations(maxLength, 阶)),
    [maxLength],
  );

  const 添加操作 = () => {
    设错误("");
    if (!名称映射) {
      设错误("基础数据仍在加载中，请稍候再试");
      return;
    }
    if (!当前根) {
      设错误("请先选择字根");
      return;
    }
    if (!名称映射.has(当前根)) {
      设错误(`「${当前根}」不是字库中的合法元素`);
      return;
    }
    if (操作列表.some((x) => x.名 === 当前根 && x.类型 === 操作)) {
      设错误(
        操作 === "加"
          ? `「${当前根}」已有一条加根操作，删掉后重新添加即可修改安排`
          : `「${当前根}」已有一条减根操作`,
      );
      return;
    }
    if (操作 === "减") {
      if (!已映射元素集.has(当前根)) {
        设错误(`「${当前根}」不在当前方案的字根映射中，无法减去`);
        return;
      }
      设操作列表([...操作列表, { id: 操作序号++, 类型: "减", 名: 当前根 }]);
      设当前根("");
      return;
    }
    let 安排: 根操作["安排"];
    if (码串 === null) {
      设错误("安排不能为「禁用」");
      return;
    } else if (typeof 码串 === "string") {
      if (!码串) {
        设错误("请为字根指定至少一个键位");
        return;
      }
      if (
        码串.length > 编码类型 ||
        [...码串].some((c) => !alphabet.includes(c))
      ) {
        设错误(
          `键位串「${码串}」不能多于 ${编码类型} 个键，且每个键须属于字母表 ${alphabet}`,
        );
        return;
      }
      安排 = 码串;
    } else if (Array.isArray(码串)) {
      const 各位 = 序列化安排(码串);
      if (
        !Array.isArray(各位) ||
        !各位.every(
          (位) => typeof 位 === "string" || (位 !== null && "element" in 位),
        )
      ) {
        设错误("每个码位须指定键位或引用一个已有元素的码位");
        return;
      }
      安排 = 各位;
    } else {
      const 目标 = 码串.element.获取名称();
      const 目标已加 = 操作列表.some((x) => x.类型 === "加" && x.名 === 目标);
      if (!已映射元素集.has(目标) && !目标已加) {
        设错误(
          `归并目标「${目标}」尚未在方案映射中：请先添加一条「加 ${目标}」（定好键位安排）的操作，再添加本条归并`,
        );
        return;
      }
      if (操作列表.some((x) => x.类型 === "减" && x.名 === 目标)) {
        设错误(`归并目标「${目标}」正在被减去，不能作为归并目标`);
        return;
      }
      安排 = { element: 目标 };
    }
    设操作列表([...操作列表, { id: 操作序号++, 类型: "加", 名: 当前根, 安排 }]);
    设当前根("");
    设码串((alphabet[0] ?? "").repeat(编码类型));
  };

  const 分析 = async () => {
    设错误("");
    if (!名称映射 || !基线) {
      设错误("基础数据仍在加载中，请稍候再点分析");
      return;
    }
    // 表类型同「自动搜索」：缺省补一字词，无法识别的值当场报错（不静默按某个类型算）
    try {
      for (const t of 表列表) 规范表类型({ name: t.名称, type: t.类型 });
    } catch (e: any) {
      设错误(String(e?.message ?? e));
      return;
    }
    if (操作列表.length === 0) {
      // 空操作两段式：第一次点击提示，第二次点击清空对比结果，回到初态（只显示原始数据）
      if (!空操作确认) {
        设空操作确认(true);
        设错误(
          "当前没有加/减根操作：再点一次「分析」将清空对比结果，回到初态（只显示原始数据）",
        );
        return;
      }
      设空操作确认(false);
      设候选(null);
      设候选mapping(null);
      设已完成("");
      return;
    }
    设空操作确认(false);
    for (const op of 操作列表) {
      if (!名称映射.has(op.名)) {
        设错误(`「${op.名}」不是字库中的合法元素`);
        return;
      }
      if (op.类型 === "减" && !已映射元素集.has(op.名)) {
        设错误(`「${op.名}」不在当前方案的字根映射中，无法减去`);
        return;
      }
    }
    const 操作 = [
      ...操作列表.filter((x) => x.类型 === "减"),
      ...操作列表.filter((x) => x.类型 === "加"),
    ];
    设运行中(true);
    try {
      const 上下文 = 准备方案(配置, {
        字库,
        原始词典,
        自定义元素集合: Object.fromEntries(自定义元素集),
      });
      const form = 变更字根(
        上下文,
        操作.map((x) => ({
          name: x.名,
          value: x.类型 === "减" ? null : (x.安排 as 非空安排),
        })),
      );
      设候选(组装选根方案(替换方案键盘(上下文, form)));
      设候选mapping({ 原: 配置.form, 新: form });
      设已完成(
        操作列表
          .map((x) =>
            x.类型 === "减" ? `−${x.名}` : `＋${x.名}→${安排文本(x.安排)}`,
          )
          .join("、"),
      );
    } catch (e) {
      设错误(e instanceof Error ? e.message : String(e));
      设候选(null);
      设候选mapping(null);
    } finally {
      设运行中(false);
    }
  };

  /** 把这次分析用的候选决策写回方案的字根映射。
   *  写完基线就变了，原来那份对比不再成立，所以顺手清掉结果与操作列表——
   *  留着操作再点「分析」会报「根不在当前方案的字根映射中」（减根已经生效了）。 */
  const 应用 = () => {
    if (!候选mapping) return;
    if (!isEqual(候选mapping.原, 配置.form)) {
      设错误("方案的字根安排已变化，请重新分析");
      return;
    }
    设配置({ ...配置, form: 候选mapping.新 });
    设候选(null);
    设候选mapping(null);
    设已完成("");
    设操作列表([]);
    message.success("已把分析结果写入方案的字根映射");
  };

  /** 单个阶重模式的变化量与变化组（top 为统计范围前 N 条，0 为全部；类型 = 统计对象，
   *  与统计一的三档同义。入参为预处理后的全条目列表） */
  const 阶重变化 = (
    空位: number[],
    top: number,
    类型: string,
    基线预处理: { 词: string; 码: string[] }[],
    候选预处理: { 词: string; 码: string[] }[],
  ) => {
    const 基线分组 = 分组按模式(基线预处理, 空位, top, 类型, maxLength);
    const 候选分组 = 分组按模式(候选预处理, 空位, top, 类型, maxLength);
    const 基线值 = 估计选重(基线分组, 空位, alphabet.length);
    const 候选值 = 估计选重(候选分组, 空位, alphabet.length);
    // 成员构成发生变化（人数或成员互换）的组
    const 变化组: 阶重变化组[] = [];
    const 全部键 = new Set([...基线分组.keys(), ...候选分组.keys()]);
    全部键.forEach((键) => {
      const 基线词 = 基线分组.get(键);
      const 候选词 = 候选分组.get(键);
      const 基线数 = 基线词?.length ?? 0;
      const 候选数 = 候选词?.length ?? 0;
      if (基线数 < 2 && 候选数 < 2) return; // 两边都是单字组，无重码含义
      if (基线词 && 候选词) {
        const 候选集 = new Set(候选词);
        const 构成不变 =
          基线数 === 候选数 && 基线词.every((x) => 候选集.has(x));
        if (构成不变) return;
      }
      变化组.push({
        基线词: 基线词 ?? [],
        候选词: 候选词 ?? [],
        基线: 基线数,
        候选: 候选数,
      });
    });
    return {
      基线: 基线值,
      候选: 候选值,
      变化: 基线值 - 候选值,
      变化组: 抵消组变化(变化组),
    };
  };

  const 表模式 = (表: 表配置) =>
    表.模式.length > 0
      ? 表.模式.map((v) => JSON.parse(v) as number[])
      : 全部模式;

  // 分析基准 = 已提交的表（非编辑草稿）：手动分析页所有编辑（名称/权重/top/空位模式）统一失焦后才重算。
  // 键入期间草稿不进这里 → 表分析/总分行/逐表数字全部保持不动；失焦提交（或删除/新建等按钮）才更新。
  // 贵的公共开销（全量排序+逐位下转换）只在 基线/候选 变化时做一次，失焦重算时只剩廉价分组。
  // 含词 单独提出来当依赖：它只由「有没有非一字词的表」决定，与 top/权重/模式无关。
  // 否则依赖写在 表列表 上——那是一改任何表参数就换引用的新数组——改个 top 就把这几万条
  // 的全量排序+逐位下转换全部作废重做，白白多出一百多毫秒。
  const 含词 = useMemo(
    () => 表列表.some((t) => 安全类型(t.类型) !== "single"),
    [表列表],
  );
  const 表预处理 = useMemo(
    () => ({
      基线: 预处理条目(基线 ?? [], maxLength, 含词),
      候选: 候选 ? 预处理条目(候选, maxLength, 含词) : null,
    }),
    [基线, 候选, maxLength, 含词],
  );

  // 逐表缓存：签名 → 单表结果。改一张表的 top，只该重算那一张——没命中就得把
  // 每张表的每个空位模式都把全量条目重新分组一遍（默认四表就是 29 遍，实测一百多毫秒）。
  // 底料（预处理）或对比基准一变就整体作废，那时每张表的结果都会变。
  // 权重不进签名：它只在渲染层乘，改权重不必重算任何分组。
  const 表缓存 = useRef<{
    表预处理: typeof 表预处理 | null;
    候选: typeof 候选;
    字母数: number;
    码长: number;
    结果: Map<string, 单表分析>;
  }>({ 表预处理: null, 候选: null, 字母数: 0, 码长: 0, 结果: new Map() });

  /** 只参与计算的那部分字段拼成的串。
   *  表名是给人看的标签，不进任何计算——把它挡在 表分析 的依赖之外，改名字才不会让整套
   *  表分析白跑一轮（逐表缓存本来都命中，但那一轮循环本身就是多余的）。 */
  const 表计算串 = useMemo(
    () =>
      表列表
        .map((t) => `${t.类型}|${t.top}|${t.权重}|${t.模式.join(",")}`)
        .join("\n"),
    [表列表],
  );

  const 表分析 = useMemo(() => {
    const { 基线: 基线预处理, 候选: 候选预处理 } = 表预处理;
    const 行数据 = new Map<number, 表行[]>();
    const 原始和 = new Map<number, number>();
    const 候选和 = new Map<number, number>();
    const 变化和 = new Map<number, number>();

    const 算一张表 = (表: 表配置): 单表分析 => {
      let 原始合计 = 0;
      let 候选合计 = 0;
      let 变化合计 = 0;
      const 行 = 表模式(表).map((空位) => {
        const 变化结果 =
          候选预处理 && 候选
            ? 阶重变化(空位, 表.top, 表.类型, 基线预处理, 候选预处理)
            : null;
        // 有候选时复用 阶重变化 里已经算好的基态值：同一份 基线分组 原先在这里被
        // 分组按模式 建了两遍（每表每模式两遍），带词库时是实打实的重复开销。
        const 基线值 =
          变化结果?.基线 ??
          估计选重(
            分组按模式(基线预处理, 空位, 表.top, 表.类型, maxLength),
            空位,
            alphabet.length,
          );
        原始合计 += 基线值;
        if (变化结果) {
          候选合计 += 变化结果.候选;
          变化合计 += 变化结果.变化;
        }
        return {
          key: JSON.stringify(空位),
          模式: 模式名称(空位, maxLength),
          阶: 数字标签(空位.length),
          原始: 基线值,
          加减根后: 变化结果 ? 变化结果.候选 : ("—" as const),
          变化: 变化结果 ? 变化结果.变化 : ("—" as const),
          变化组: 变化结果?.变化组 ?? [],
        };
      });
      return { 行, 原始: 原始合计, 候选和: 候选合计, 变化和: 变化合计 };
    };

    const 旧 = 表缓存.current;
    const 可复用 =
      旧.表预处理 === 表预处理 &&
      旧.候选 === 候选 &&
      旧.字母数 === alphabet.length &&
      旧.码长 === maxLength;
    const 上次 = 可复用 ? 旧.结果 : new Map<string, 单表分析>();
    const 本轮 = new Map<string, 单表分析>();
    for (const 表 of 表列表) {
      const 签名 = `${表.类型}|${表.top}|${表.模式.join(",")}`;
      let 单 = 上次.get(签名);
      if (!单) {
        单 = 算一张表(表);
        本轮.set(签名, 单);
      } else {
        本轮.set(签名, 单);
      }
      行数据.set(表.id, 单.行);
      原始和.set(表.id, 单.原始);
      候选和.set(表.id, 单.候选和);
      变化和.set(表.id, 单.变化和);
    }
    表缓存.current = {
      表预处理,
      候选,
      字母数: alphabet.length,
      码长: maxLength,
      结果: 本轮,
    };
    return { 行数据, 原始和, 候选和, 变化和 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [表预处理, 表计算串, 候选, maxLength, alphabet]);

  // 「全部/多字词」表的统计范围由表自己的 top 决定；词库里有没有词不在这里判——
  // 整套表里留几张多字词表、有词时才生效，是正常用法，不提示。

  // 行数据直接来自逐表缓存：没变过的表拿到的是同一个数组引用，表表格 的 memo 会整表跳过
  const 渲染表 = (表: 表配置) => (
    <表表格 行={表分析.行数据.get(表.id) ?? 空行} />
  );

  const 表变化值 = (表: 表配置) => (候选 ? (表分析.变化和.get(表.id) ?? 0) : 0);
  // 初/末态取精确值（显示层负责舍入到 2 位 + 悬浮展示精确值）
  const 表初态 = (表: 表配置) => 表分析.原始和.get(表.id) ?? 0;
  const 表末态 = (表: 表配置) => 表分析.候选和.get(表.id) ?? 0;

  const { 总预期值, 总初态, 总末态 } = useMemo(() => {
    let 预期 = 0;
    let 初 = 0;
    let 末 = 0;
    for (const 表 of 表列表) {
      // 总分用未舍入的逐表和累加（与智能选根核心 Σ权重×未舍入表值 同口径），
      // 逐表四舍五入只用于表内显示，进总分会让手动初态与自动搜索分数差在小数位
      预期 += (候选 ? (表分析.变化和.get(表.id) ?? 0) : 0) * 表.权重;
      初 += (表分析.原始和.get(表.id) ?? 0) * 表.权重;
      末 += (候选 ? (表分析.候选和.get(表.id) ?? 0) : 0) * 表.权重;
    }
    return { 总预期值: 预期, 总初态: 初, 总末态: 末 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [表分析, 表列表, 候选]);

  return (
    <>
      <Typography.Title level={2}>加减根分析</Typography.Title>
      <Typography.Paragraph type="secondary">
        可以加根、改根、减根来查看阶重变化。注：给已有根设键位就相当于改根。
        <Popover
          trigger="click"
          content={
            <div style={{ maxWidth: 420 }}>
              候选支持笔画
              12345、汉字、别名检索；加根的安排可为键位或归并到已有字根（安排不影响阶重估计）。阶重估计口径：某空位模式下同码
              n 字的组，期望重码 =
              n²/(2·k^阶)，n=组内字数，k=键盘按键数（取方案字母表大小，通常
              26），阶=空位数；零阶按精确值 Σ(n−1)
              计。独立随机编码期望（含自身对），与统计一口径一致。
            </div>
          }
        >
          <InfoCircleOutlined style={{ marginLeft: 6, cursor: "pointer" }} />
        </Popover>
      </Typography.Paragraph>
      <Flex gap="small" align="center" wrap="wrap">
        <Radio.Group
          value={操作}
          onChange={(e) => 设操作(e.target.value)}
          optionType="button"
          buttonStyle="solid"
          options={[
            { label: "加根", value: "加" },
            { label: "减根", value: "减" },
          ]}
        />
        {操作 === "加" && (
          <Cascader
            className="min-w-36"
            placeholder={`${加根类别[0]} / ${加根类别[1]}`}
            value={加根类别}
            onChange={(x) => {
              设加根类别(x as [string, string]);
              设当前根("");
            }}
            options={加根类别选项}
          />
        )}
        {操作 === "加" ? (
          <CharacterSelect
            className="w-36"
            placeholder={加根类别[1]}
            候选元素={加根候选}
            value={当前根 || undefined}
            onChange={(v) => 设当前根(v ?? "")}
          />
        ) : (
          <ElementSelect
            className="w-52"
            allowClear
            placeholder="已映射元素（可减声韵等）"
            value={当前根 ? 名称映射?.get(当前根) : undefined}
            onChange={(e) => 设当前根(e.获取名称())}
            onClear={() => 设当前根("")}
          />
        )}
        {操作 === "加" && (
          <Flex gap="small" align="center" wrap="wrap">
            <Value
              value={码串}
              onChange={(v) => 设码串(v)}
              allowDisabled={false}
              extraMergeTargets={操作列表.flatMap((x) =>
                x.类型 === "加" && 名称映射?.has(x.名)
                  ? [名称映射.get(x.名)!]
                  : [],
              )}
            />
          </Flex>
        )}
        <Button onClick={添加操作}>添加</Button>
      </Flex>
      {操作列表.length > 0 && (
        <Flex gap="small" align="center" wrap="wrap" className="mt-2!">
          <Typography.Text type="secondary">操作列表：</Typography.Text>
          {操作列表.map((x) => (
            <Tag
              key={x.id}
              closable
              color={x.类型 === "减" ? "red" : "green"}
              onClose={() => 设操作列表(操作列表.filter((y) => y.id !== x.id))}
            >
              {x.类型 === "减"
                ? 富文本(`−${x.名}`)
                : 富文本(
                    `＋${x.名} → ${安排文本(x.安排).replace(/^归并→/, "并→")}`,
                  )}
            </Tag>
          ))}
          <Button size="small" danger onClick={() => 设操作列表([])}>
            清空
          </Button>
        </Flex>
      )}
      <Flex gap="small" align="center" wrap="wrap" style={{ marginTop: 24 }}>
        <Button type="primary" onClick={分析} loading={运行中}>
          分析
        </Button>
        <Button onClick={应用} disabled={!候选mapping || 运行中}>
          应用到方案
        </Button>
        {错误 && (
          <Typography.Text type="danger">{富文本(错误)}</Typography.Text>
        )}
      </Flex>
      {已完成 && !运行中 && 候选 && (
        <Typography.Text
          className="mt-1! block text-base!"
          style={{ color: "#059669", fontWeight: 600 }}
        >
          已分析：{富文本(已完成)}
        </Typography.Text>
      )}
      {运行中 && <Spin tip="正在重新拆分……" />}
      <Typography.Title level={3} className="mt-2!">
        {候选 ? (
          <>
            总分变化：
            <span className={变化显示(总预期值).类}>
              {变化显示(总预期值).文本}
            </span>
            <Typography.Text
              type="secondary"
              className="text-base! font-normal!"
            >
              （初{" "}
              <span title={`精确 ${总初态}`}>
                {Math.round(总初态 * 100) / 100}
              </span>{" "}
              → 末{" "}
              <span title={`精确 ${总末态}`}>
                {Math.round(总末态 * 100) / 100}
              </span>
              ）
            </Typography.Text>
          </>
        ) : (
          <>
            总初态：
            <span className="text-black" title={`精确 ${总初态}`}>
              {Math.round(总初态 * 100) / 100}
            </span>
            <Typography.Text
              type="secondary"
              className="text-base! font-normal!"
            >
              （添加加/减根操作并点「分析」后显示末态）
            </Typography.Text>
          </>
        )}
      </Typography.Title>
      <Flex gap="small" align="center" className="mb-2!">
        <Switch size="small" checked={共享表} onChange={设共享表} />
        <Typography.Text type="secondary">
          {共享表 ? "已共享「评分表」页签的表" : "使用本页自建阶重表"}
        </Typography.Text>
        {!共享表 && (
          <Button
            size="small"
            onClick={() =>
              提交自建([
                ...自建表,
                {
                  id: 表序号++,
                  类型: "single",
                  模式: [],
                  top: 0,
                  权重: 1,
                  名称: `表${表序号}`,
                },
              ])
            }
          >
            新建阶重表
          </Button>
        )}
      </Flex>
      <Flex vertical gap="middle">
        {表列表.map((表, 表序) => {
          const 本表变化 = 候选 ? 表变化值(表) : 0;
          const 本表贡献 = 候选 ? 本表变化 * 表.权重 : 0;
          return (
            <div key={表.id}>
              <Flex gap="small" align="center" wrap="wrap" className="mb-2!">
                {/* 表名已能表示身份；原先每张表名前都挂一枚「阶重」标签，纯噪声，已删 */}
                <失焦输入框
                  className="w-24! text-center"
                  placeholder="表名"
                  值={表.名称 ?? ""}
                  设值={(v) => 写表(表序, { 名称: v })}
                />
                <Typography.Text strong>
                  表变化{" "}
                  <span
                    className={变化显示(本表变化).类}
                    title={`精确 ${本表变化}`}
                  >
                    {变化显示(本表变化).文本}
                  </span>
                </Typography.Text>
                <Typography.Text type="secondary">
                  加权贡献{" "}
                  <span
                    className={变化显示(本表贡献).类}
                    title={`精确 ${本表贡献}`}
                  >
                    {变化显示(本表贡献).文本}
                  </span>
                </Typography.Text>
                <Typography.Text type="secondary">
                  {候选 ? (
                    <>
                      （初{" "}
                      <span title={`精确 ${表初态(表)}`}>
                        {Math.round(表初态(表) * 100) / 100}
                      </span>{" "}
                      → 末{" "}
                      <span title={`精确 ${表末态(表)}`}>
                        {Math.round(表末态(表) * 100) / 100}
                      </span>
                      ）
                    </>
                  ) : (
                    <>
                      （初{" "}
                      <span title={`精确 ${表初态(表)}`}>
                        {Math.round(表初态(表) * 100) / 100}
                      </span>
                      ）
                    </>
                  )}
                </Typography.Text>
                <失焦多选框
                  allowClear
                  placeholder="空位模式（置空为全选）"
                  值={表.模式}
                  className="min-w-80"
                  options={range(maxLength + 1).map((阶) => ({
                    label: `${数字标签(阶)}阶`,
                    options: combinations(maxLength, 阶).map((空位) => ({
                      label: 模式名称(空位, maxLength),
                      value: JSON.stringify(空位),
                    })),
                  }))}
                  设值={(vs) => 写表(表序, { 模式: vs })}
                />
                <Flex gap="small" align="center">
                  <Select
                    className="w-28!"
                    value={表.类型}
                    options={类型选项}
                    onChange={(v) => 写表(表序, { 类型: v as 表类型 })}
                  />
                  范围前
                  {/* 0=全部：0 后面挂一枚小灰括号「（全部）」，只在 0 时出现 */}
                  <数字框
                    className="w-28! top-input"
                    min={0}
                    值={表.top}
                    设值={(v) => 写表(表序, { top: v })}
                    回填={0}
                    后缀={(v) => 全部后缀(v ?? 0)}
                  />
                </Flex>
                <Flex gap="small" align="center">
                  权重
                  <数字框
                    step={0.1}
                    值={表.权重}
                    设值={(v) => 写表(表序, { 权重: v })}
                    回填={0}
                  />
                </Flex>
                <Button size="small" danger onClick={() => 删除表(表序)}>
                  删除
                </Button>
              </Flex>
              {渲染表(表)}
            </div>
          );
        })}
      </Flex>
    </>
  );
}

// ==================== 评分表（statistics.tables 查看/编辑，与 CLI 评分共用） ====================

/** 评分表里的一张表（配置 statistics.tables 的形状）→ 本页统一使用的 表配置。
 *  显示层（表列表，跟草稿走）和分析层（表列表，跟已提交值走）共用这一份映射，
 *  免得两处各写一遍、日后改一处忘一处。 */
const 评分表到表配置 = (t: 评分表输入, i: number): 表配置 => ({
  id: 10000 + i,
  类型: 安全类型(t.type),
  模式: (t.patterns ?? []).map((p) => JSON.stringify(p)),
  top: t.top ?? 0,
  权重: t.weight,
  名称: t.name,
});

const 默认四表 = (maxLength: number): 评分表输入[] => [
  { name: "必撞", type: "single", top: 0, weight: 9, patterns: [[]] },
  {
    name: "总阶重",
    type: "single",
    top: 0,
    weight: 1,
    patterns: range(Math.min(4, maxLength)).flatMap((阶) =>
      combinations(maxLength, 阶),
    ),
  },
  {
    name: "三简拥挤",
    type: "single",
    top: 1500,
    weight: 26,
    patterns: [[3], [0, 3], [1, 3], [2, 3], [0, 1, 3], [0, 2, 3], [1, 2, 3]],
  },
  {
    name: "二简拥挤",
    type: "single",
    top: 800,
    weight: 676,
    patterns: [
      [2, 3],
      [0, 2, 3],
      [1, 2, 3],
    ],
  },
];

function 评分表面板() {
  const 配置 = useAtomValue(配置原子);
  const 设配置 = useSetAtom(配置原子);
  const maxLength = useAtomValue(最大码长原子);
  const tables = (配置 as 智能选根配置).statistics?.tables ?? [];

  // 输入期间不重算：每个控件自己持草稿、失焦才提交，配置没变就不会触发重算。
  // 这里不再留第二层「全表草稿」——那层和控件各持一份，两次提交容易互相覆盖。
  const 提交 = (新表: 评分表输入[]) => {
    设配置({
      ...配置,
      statistics: { ...(配置 as 智能选根配置).statistics, tables: 新表 },
    } as 智能选根配置);
  };

  const 模式选项 = range(maxLength + 1).flatMap((阶) =>
    combinations(maxLength, 阶).map((空位) => ({
      label: `${数字标签(阶)}阶 ${模式名称(空位, maxLength)}`,
      value: JSON.stringify(空位),
    })),
  );

  return (
    <>
      <Typography.Paragraph type="secondary">
        此处是整个智能选根的核心，所有的分数都是基于评分表来计算。评分表的分数可以简单理解为重码数，越小越好。
        <Popover
          trigger="click"
          content={
            <div style={{ maxWidth: 460 }}>
              <p style={{ marginTop: 0 }}>
                类型：只统计哪类词——一字词 / 多字词 /
                全部（混排），口径与「统计一」的「类型」相同，缺省一字词。
              </p>
              <p>
                统计前 N：只算这类词里频率最高的前 N 条，0 =
                全算。字多的方案通常设成几百到一千五，免得低频词把分数淹没。
              </p>
              <p>
                空位模式：一行一组「哪几位相同」。例：「一二**」是前两码相同的那批字算一处拥挤；「*二**」是第二码相同的。想压哪种重码就加哪一行。
              </p>
              <p>权重：这样一处拥挤计多少分——越在意它，调得越大。</p>
            </div>
          }
        >
          <InfoCircleOutlined style={{ marginLeft: 6, cursor: "pointer" }} />
        </Popover>
      </Typography.Paragraph>
      <Flex gap="small" style={{ marginBottom: 16 }}>
        <Button
          onClick={() =>
            提交([
              ...tables,
              {
                name: `表${tables.length + 1}`,
                type: "single",
                weight: 1,
                top: 0,
                patterns: [],
              },
            ])
          }
        >
          新建表
        </Button>
        <Button onClick={() => 提交(默认四表(maxLength))}>恢复默认四表</Button>
        {tables.length > 0 && (
          <Button danger onClick={() => 提交([])}>
            清空
          </Button>
        )}
      </Flex>
      {tables.length === 0 && (
        <Alert
          type="warning"
          showIcon
          message="尚无评分表，请新建或恢复默认四表。"
        />
      )}
      <Flex vertical gap="middle">
        {tables.map((表, i) => (
          <div key={i}>
            <Flex gap="small" align="center" wrap="wrap">
              <失焦输入框
                className="w-32!"
                值={表.name}
                addonBefore="名"
                设值={(v) =>
                  提交(
                    tables.map((x, xi) => (xi === i ? { ...x, name: v } : x)),
                  )
                }
              />
              <Flex gap={4} align="center">
                权重
                <数字框
                  step={0.1}
                  值={表.weight}
                  设值={(v) =>
                    提交(
                      tables.map((x, xi) =>
                        xi === i ? { ...x, weight: v } : x,
                      ),
                    )
                  }
                  回填={0}
                />
              </Flex>
              <Flex gap={4} align="center">
                <Select
                  className="w-28!"
                  value={安全类型(表.type)}
                  options={类型选项}
                  onChange={(v) =>
                    提交(
                      tables.map((x, xi) =>
                        xi === i ? { ...x, type: v as 表类型 } : x,
                      ),
                    )
                  }
                />
                统计前
                {/* 与手动分析页的表行同一口径：0=全部，0 后面挂小灰括号「（全部）」 */}
                <数字框
                  className="w-28! top-input"
                  min={0}
                  值={表.top ?? 0}
                  设值={(v) =>
                    提交(
                      tables.map((x, xi) => (xi === i ? { ...x, top: v } : x)),
                    )
                  }
                  回填={0}
                  后缀={(v) => 全部后缀(v ?? 0)}
                />
              </Flex>
              <失焦多选框
                allowClear
                showSearch
                className="min-w-60"
                placeholder="空位模式（置空为全选）"
                值={(表.patterns ?? []).map((p) => JSON.stringify(p))}
                options={模式选项}
                设值={(vs) =>
                  提交(
                    tables.map((x, xi) =>
                      xi === i
                        ? { ...x, patterns: vs.map((s) => JSON.parse(s)) }
                        : x,
                    ),
                  )
                }
              />
              <Button
                danger
                size="small"
                onClick={() => 提交(tables.filter((_, ti) => ti !== i))}
              >
                删除
              </Button>
            </Flex>
            <Typography.Text type="secondary" className="text-xs!">
              展开为{" "}
              {
                展开表模式({
                  patterns: 表.patterns,
                  orders: 表.orders,
                  maxLength,
                }).length
              }{" "}
              个模式
            </Typography.Text>
          </div>
        ))}
      </Flex>
    </>
  );
}

// ==================== 页签二：自动搜索（智能选根） ====================

type 挖掘状态类型 = {
  进行中: boolean;
  阶段: string;
  结果: 挖掘结果项[] | null;
  按名: Map<string, 挖掘结果项> | null;
};

function 智能选根面板() {
  const 字母表 = useAtomValue(字母表原子);
  const 配置 = useAtomValue(配置原子);
  const 设配置 = useSetAtom(配置原子);
  const { 名称映射 } = useAtomValueUnwrapped(全部合法元素原子);
  const 字库 = useAtomValue(字库原子);
  const 原始词典 = useAtomValue(原始词典原子);
  // 自定义元素（自定义分析）存在 IndexedDB，不在方案 yaml 里。必须随 worker 一起传，
  // 否则自动搜索的装配与手动分析不同源（实测同一方案 必撞 1 vs 5）。
  const 自定义元素集 = useAtomValue(自定义分析数据库.entries);
  // entries 是 [名称, 映射] 的数组，核心要的是 Record。少包这一层 Object.fromEntries，
  // worker 就完全看不到自定义元素（结构码读不到 → 编码全走另一分支）：
  // 实测 手动分析 3555.67 / 自动搜索 4240.18 的差就是这么来的。
  const 自定义元素对象 = useMemo(
    () => Object.fromEntries(自定义元素集),
    [自定义元素集],
  );

  // 自动搜索参数：只认方案 yaml 里的顶层 `autoselect` 块（导出即带上、换机器也在）。
  // 历史上一度存在 localStorage（全局一份、不分方案），该做法已废弃，这里不做任何兼容读取。
  const 初始配置: 自动搜索配置 = (配置 as 智能选根配置).autoselect ?? {};
  const [轮数, 设轮数] = useState(初始配置.轮数 ?? 12);
  const [加根数, 设加根数] = useState(初始配置.加根数 ?? 1);
  // 减根数：每轮最多同时删几个（1 = 每轮删一个）
  const [减根数, 设减根数] = useState(初始配置.减根数 ?? 1);
  // 每隔 N 轮重建一次加根池：默认 10 轮；0（或删空）= 不重建
  const [重建间隔, 设重建间隔] = useState(初始配置.重建间隔 ?? 10);
  const [字根表, 设字根表] = useState<字根表规则[]>(初始配置.字根表 ?? []);
  // 手动指定输入域：收起索引集 + 打字中的原始文本（不即时归一，避免受控回写跳光标）
  const [手动收起集, 设手动收起集] = useState<Set<number>>(new Set());
  const [手动文本, 设手动文本] = useState<Record<number, string>>({});
  const 手动域引用 = useRef<any>(null);
  const [归并收起, 设归并收起] = useState(false);
  const [归并查看, 设归并查看] = useState(false);
  const 归并域引用 = useRef<any>(null);
  // 删除规则后重排按索引记录的临时状态
  const 重排索引记录 = (
    记录: Record<number, string>,
    删: number,
  ): Record<number, string> =>
    Object.fromEntries(
      Object.entries(记录)
        .filter(([j]) => Number(j) !== 删)
        .map(([j, v]) => [Number(j) > 删 ? Number(j) - 1 : Number(j), v]),
    );
  // 可收放的多行输入域（手动指定/预置归并共用渲染函数——直接调用返回 JSX，不产生新组件类型，避免失焦重挂）
  // 字根编码：一个框里写一到多个码，逗号/换行分隔（与预置归并、手动指定同一套分隔符，见 分隔.ts）。
  // **但这格是单行 Input**：回车打不进、粘贴带换行的文本也会被浏览器剥掉，
  // 所以提示只写「逗号分隔」——写「或换行」是骗人。多行框（手动指定 / 预置归并）才提换行。
  // **第一个是默认码**，其余是候选——搜索时每个候选根在每个码上各评一次，取最好的「根 + 码」入轮。
  // 带预置归并键位引用（`口 1=人 2`）的根同样参与：它的安排长度和未引用的位都由这一条码决定，
  // 短到装不下要引用的位的那几条码自动落选（所以不必再提示"候选对它不参与"）。
  // 不做「功能相同的码合并成一类」这类智能省略，用户自己决定试哪几个。
  // 一个字都没配时就是空的：不给缺省值，让用户自己填（留空点「开始」会报错）。
  // 「可多个」写在标题里而不是只放 placeholder（2026-10-30）：值会随参数写回方案，下次打开框里就有值，
  // placeholder 只有一个方案的首次曝光窗口，之后再没人看得到——而那恰恰是"想加第二个候选码"的时候。
  const [字根编码文本, 设字根编码文本] = useState(() =>
    [
      ...new Set(
        [
          ...(初始配置.占位安排 ? [初始配置.占位安排] : []),
          // 手改 yaml 可能把它写成单串：直接 spread 会逐字符展开成一堆垃圾，先归一
          ...(typeof 初始配置.占位安排候选 === "string"
            ? 按分隔拆分(初始配置.占位安排候选)
            : (初始配置.占位安排候选 ?? [])),
        ]
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ].join("，"),
  );
  const 码列表 = useMemo(
    () => [...new Set(按分隔拆分(字根编码文本))],
    [字根编码文本],
  );
  const 占位安排 = 码列表[0] ?? "";
  const 候选编码 = useMemo(() => (码列表.length > 1 ? 码列表 : []), [码列表]);
  const [罚分表达式, 设罚分表达式] = useState(初始配置.罚分表达式 ?? "");
  const [加根范围文本, 设加根范围文本] = useState(初始配置.加根范围 ?? "");
  const [减根范围文本, 设减根范围文本] = useState(初始配置.减根范围 ?? "");
  const [允许加根, 设允许加根] = useState(初始配置.允许加根 ?? true);
  const [允许减根, 设允许减根] = useState(初始配置.允许减根 ?? true);
  const [自动停止, 设自动停止] = useState(初始配置.自动停止 ?? true);
  const [自动归并相似根, 设自动归并相似根] = useState(
    初始配置.自动归并相似根 ?? false,
  );
  const [预置归并文本, 设预置归并文本] = useState(初始配置.预置归并文本 ?? "");
  // 参数写回方案（`autoselect` 块）：与 配置 的其余部分一起存，导出 yaml 时自然带上。
  // 口径与官方各段一致——**编辑才落盘**：打开面板不动参数不会凭空建块（focusAtom + valueOr 也是读时不建）。
  // 值没变则不写（`搜索配置串` 是固定键序的规整串，比对它即可）。
  // 原先这里套了 600ms 防抖来吸收逐键输入，2026-11-02 按用户要求去掉：参数是改一次就点「开始搜索」
  // 的东西，不值得单为它多一层"什么时候才算写完"的隐式状态。改一次就写一次。
  const 上次写入 = useRef("");
  const 初始搜索串 = useRef<string | null>(null);
  useEffect(() => {
    const 值: 自动搜索配置 = {
      轮数,
      加根数,
      减根数,
      重建间隔,
      占位安排,
      ...(候选编码.length ? { 占位安排候选: 候选编码 } : {}),
      允许加根,
      允许减根,
      自动停止,
      加根范围: 加根范围文本,
      减根范围: 减根范围文本,
      罚分表达式,
      自动归并相似根,
      字根表,
      预置归并文本,
    };
    const 串 = 搜索配置串(值);
    if (串 === 上次写入.current) return;
    上次写入.current = 串;
    // 第一次跑只记下「打开时」的参数快照；没动过就不写（含 StrictMode 的二次 effect）
    if (初始搜索串.current === null) {
      初始搜索串.current = 串;
      return;
    }
    // 一律以「方案里实际存的是什么」为准。不能再拿"打开时的快照"当挡箭牌：
    // 改 5 又改回 12 时，串确实回到了快照值，可文件里还留着 5——那样界面显示 12、
    // 配置却是 5，下次打开又跳回 5。方案里已是这组值才真的不必写。
    if (搜索配置串((配置 as 智能选根配置).autoselect) !== 串)
      设配置({ ...配置, autoselect: 值 } as 智能选根配置);
  }, [
    轮数,
    加根数,
    减根数,
    重建间隔,
    字根表,
    字根编码文本,
    允许加根,
    允许减根,
    自动停止,
    罚分表达式,
    加根范围文本,
    减根范围文本,
    自动归并相似根,
    预置归并文本,
    配置,
  ]);

  const [展开规则, 设展开规则] = useState<number[]>([]);
  const [运行中, 设运行中] = useState(false);
  const [阶段, 设阶段] = useState("");
  const [进度, 设进度] = useState<{
    已评: number;
    总数: number;
    最优: string;
    最优分: number;
    变化: number | null;
  } | null>(null);
  const [轮日志, 设轮日志] = useState<轮结果[]>([]);
  /** 加根池建好了却一个可加的根都没有——文案按具体原因分三种；搜完也留着，直到下次开始 */
  const [可加根为空文案, 设可加根为空] = useState("");
  // 轨迹列展示：纯前端偏好，不进方案配置（换方案/刷新回到默认那四列）
  const [轨迹列, 设轨迹列] = useState<Record<string, boolean>>(初始轨迹列);
  // 抓包用：实时镜像最新轮日志与最近一轮的 mapping 快照，强杀后据此合成已选好的根
  const 轮日志引用 = useRef<轮结果[]>([]);
  const 快照引用 = useRef<Record<string, any> | null>(null);
  const [结果, 设结果] = useState<搜索结果 | null>(null);
  const [错误, 设错误] = useState("");
  // 预置归并筛死 / 手动指定字库找不到 等警告，点开始搜索后由核心上报，常驻显示到下次搜索。
  // 按"实际处理顺序"自然排列：按发生先后 push，渲染即顺序（不强行调序）。
  // `轮` = 判定发生在哪一轮（1 起）；null = 第 1 轮开始前就判死（注入期让位/成环/在册、初态越界、初次建池）。
  // 分流见下方「顶部失败 / 按轮失败」。
  const [归并失败提示, 设归并失败提示] = useState<
    { 文本: string; 轮: number | null }[]
  >([]);

  const 表列表 = (配置 as 智能选根配置).statistics?.tables ?? [];
  const 键盘 = useAtomValue(键盘原子);
  const 起始安排引用 = useRef<键盘配置>();
  const 起始mapping = (键盘 as any).mapping as Record<string, any>;
  // 根身份 = string 键位安排 ∪ 数组逐位安排（键位引用把根从 string 改写成数组，仍是根——
  // 增删判定必须按根身份，只认 string 会把"改逐位安排"的根误报成"移除根"）
  const 是根身份 = (v: any) => typeof v === "string" || Array.isArray(v);

  // 候选预览与搜索池同尺子：形状签名与已有根相同的候选不会入池（如 PUA 变体），
  // 预览必须把这些标出来，否则"看着能加、实际被滤"就是显示与实际脱节
  const 名到字形 = useMemo(() => {
    const m = new Map<string, any>();
    if (字库) {
      for (const { 字符, 字形列表 } of 选根字形(字库)) {
        if (!m.has(字符.获取名称())) m.set(字符.获取名称(), 字形列表?.[0]);
      }
    }
    return m;
  }, [字库]);
  // 判同形用的退化配置：与引擎 智能选根核心.退化器 同源（方案 analysis.degenerator，缺省默认）
  const 退化器 = useMemo<退化配置>(
    () => 配置.analysis?.degenerator ?? 默认退化配置,
    [配置],
  );
  // 显式白名单 = 「手动指定」规则里的全部根，与引擎 搜索() / worker 挖榜用**同一个**提取函数。
  const 手动指定白名单 = useMemo(() => 取手动指定白名单(字根表), [字根表]);

  // —— 挖榜结果跟着白名单失效（2026-10-26）——
  // 两条挖榜 effect 原本是「有结果就 continue」，一次算完永不重算：白名单是挖掘的输入之一
  // （它决定谁在「候选构建」那一步不被同形合并），改了手动指定后**榜单内容**就过期了，
  // 不只是同形标注过期——必须重挖才准。
  // 但也不是任何变化都值得重挖：写进手动指定的根若本来就不受合并支配，候选集一个字都不会变。
  //   · 名字在 特殊字根名 → 无论写不写进白名单都自成一类，**严格无影响**，不重挖；
  //   · 名字此刻已经在榜上 → 它本来就是该形状的代表，按用户要求视为「本来就能正常生效」，不重挖。
  //     （近似：它若有被合并掉的兄弟，豁免后兄弟本该重新冒出来，这一次不会补，刷新后才补。兄弟们
  //      本来就不在榜上，用户此刻关注的是写进去的这个根，按此取舍。）
  // 删除一项则一定有效——它从「豁免」退回「受合并支配」，随时可能被兄弟吞掉。
  const 挖榜白名单引用 = useRef<Record<string, Set<string>>>({});
  const 组挖白名单引用 = useRef<Record<string, Set<string>>>({});
  const 挖榜定时引用 = useRef<Record<string, any>>({});
  const 组挖定时引用 = useRef<Record<string, any>>({});
  const 白名单变化有效 = (
    旧: Set<string> | undefined,
    新: Set<string>,
    榜上已有: Set<string> | null,
  ) => {
    if (!旧) return true; // 没有旧的基准（首次/刚被作废）→ 按需要挖
    for (const w of 旧)
      if (!新.has(w) && !是特殊字根(名到字形.get(w))) return true;
    for (const w of 新)
      if (!旧.has(w) && !是特殊字根(名到字形.get(w)) && !榜上已有?.has(w))
        return true;
    return false;
  };
  // 候选名 → 同形的已有根名（无碰撞则 undefined）。
  // **判据必须与引擎完全一致**：签名只是快筛，真同形还要双向切片互测（部件同形）。
  // 只比签名会把「土/士」「人/入」「目/且」「口/囗」当成同一个根——签名相同但互切不出，
  // 于是 土 会因为方案里有 士 而被误标灰、误说成"不进池"（2026-10-25 修，与引擎两处同步）。
  // **豁免**：名字在 特殊字根名（官方 验证特殊字根 按名字分流，同形变体能力不同）或手动指定白名单里
  // 的根，不判同形、也不作为"重复项"去拦别人（2026-10-26）。
  // 结果按名字缓存：部件同形 是几何计算（生成二进制切片列表），不能每次 render 重跑。
  const 同形已有根 = useMemo(() => {
    const 豁免 = (名: string) =>
      是特殊字根(名到字形.get(名)) || 手动指定白名单.has(名);
    // 签名 → 已有根（存列表：同一签名可能被多个根占用，判定时要能跳过候选自己）
    const 签名到已有 = new Map<string, { 名: string; 字形: any }[]>();
    for (const 名 of Object.keys(起始mapping)) {
      if (豁免(名)) continue;
      const 字形 = 名到字形.get(名);
      const 签名 = 字形同形键(字形);
      if (!签名) continue;
      const 列 = 签名到已有.get(签名);
      if (列) 列.push({ 名, 字形 });
      else 签名到已有.set(签名, [{ 名, 字形 }]);
    }
    const 缓存 = new Map<string, string | undefined>();
    return (名: string): string | undefined => {
      if (缓存.has(名)) return 缓存.get(名);
      let 结果: string | undefined;
      if (!豁免(名)) {
        const 字形 = 名到字形.get(名);
        const 签名 = 字形同形键(字形);
        // 必须排除自己：方案里每个根都按自己的签名登记，候选本身已在方案时一查就命中自己，
        // 那不是「同形」，是「已在方案」（灰的理由不同，说成「与它自己同形」就荒唐了）。
        if (签名) {
          结果 = 签名到已有
            .get(签名)
            ?.find((x) => x.名 !== 名 && 部件同形(x.字形, 字形, 退化器))?.名;
        }
      }
      缓存.set(名, 结果);
      return 结果;
    };
  }, [起始mapping, 名到字形, 退化器, 手动指定白名单]);

  // —— 候选字根的数据准备：全字库笔顺索引 ——
  // 字频按「同一个词的多行相加」（唯一实现 汇总字频）：直接 Map 直构是末行取胜，
  // 的/了/和/都 这类高频字的 0 频读法排在后面，整字会被当成 0 频排到最末。
  const 频率表 = useMemo(() => 汇总字频(原始词典), [原始词典]);
  const 笔顺索引 = useMemo(() => {
    const 串到代表 = new Map<string, { 名: string; 串: string; 频: number }>();
    const 名到串 = new Map<string, string>();
    const 名到字符 = new Map<string, any>();
    if (字库) {
      for (const { 字符, 字形列表 } of 选根字形(字库)) {
        const 字形 = 字形列表?.[0];
        if (!字形) continue;
        const 串 = 字形.获取笔画序列(默认分类器).join("");
        if (!串) continue;
        const 名 = 字符.获取名称();
        const 频 = 频率表.get(名) ?? -1;
        const 旧 = 串到代表.get(串);
        if (!旧 || 频 > 旧.频) 串到代表.set(串, { 名, 串, 频 });
        if (!名到串.has(名)) 名到串.set(名, 串);
        if (字符 instanceof 字符类型 && !名到字符.has(名))
          名到字符.set(名, 字符);
      }
    }
    return { 串到代表, 名到串, 名到字符 };
  }, [字库, 频率表]);

  // PUA 感知文本（与手动分析页共用 建富文本）：PUA 码点用字形组件渲染，其余纯文本
  const 富文本 = 建富文本(名称映射);

  // —— 字内部件挖掘：复/叶 双模式；与重码组挖掘共用一个后台 worker（带旗守卫防重复投递） ——
  const 空挖掘状态: 挖掘状态类型 = {
    进行中: false,
    阶段: "",
    结果: null,
    按名: null,
  };
  const [挖掘状态, 设挖掘状态] = useState<{
    复: 挖掘状态类型;
    叶: 挖掘状态类型;
  }>({
    复: 空挖掘状态,
    叶: 空挖掘状态,
  });
  // 挖榜与重码组挖掘各一个常驻 worker（**两个池：池间并行、池内串行**）。
  //  · 同一个池里的任务共用一份引擎（核心按「材料版本」复用），代价只是池内排队；
  //  · 两个池**不能**共用引擎：挖榜不碰基态，组挖掘每个任务都要重设基态，共用会互相踩状态。
  //  所以「能复用的复用，复用不了的各跑各的」——以前是每条重码组规则各起一个 worker
  //  （每个都在自己线程里重建整套引擎，实测一份 ~575MB、构建 4 秒，展开三条规则就 2GB+，
  //  多开几页必然「内存不足」）。现在最多两份常驻，且空闲 10 秒后各自还给浏览器。
  // 任务键 = 槽键#代次（挖:复#7 / 组:0:复#3），worker 原样带回，按前缀路由回各自的状态槽。
  type 挖掘池键 = "mine" | "组";
  type 挖掘池状态 = {
    worker: Worker | null;
    空闲定时: ReturnType<typeof setTimeout> | undefined;
  };
  /** 挖榜与组挖掘**共用一个 worker**：两者在同一个线程里任务串行、核心按材料版本复用。
   *  以前一个池一个 worker，两个榜单都选上就是两份完整核心（注释口径各 ~575MB），
   *  还没开始搜索就已经 1.15GB。队列本身支持 mine/组挖掘 混排，合并后内存只算一份。 */
  const 挖掘池 = useRef<挖掘池状态>({
    worker: null,
    空闲定时: undefined,
  });
  /** 槽键 → 池：挖榜（只读核心，不碰基态）一个池，组挖掘（每个任务重设基态）另一个池 */
  const 池名 = (槽键: string): 挖掘池键 =>
    槽键.startsWith("挖:") ? "mine" : "组";
  /** 在跑的任务（**带代次**的实例 id），按池分开记。用 id 而不是槽键，是为了让
   *  「作废后同槽重发」时旧任务的迟到消息一定落空，不会把旧榜当成新榜。 */
  const 挖掘在跑 = useRef<Record<挖掘池键, Set<string>>>({
    mine: new Set(),
    组: new Set(),
  });
  /** 槽键（挖:复 / 组:0:复）→ 该槽当前任务 id */
  const 槽任务 = useRef<Map<string, string>>(new Map());
  const 挖掘任务序号 = useRef(0);
  /** 点「停止」后暂时不自动重挖：刚 terminate 的搜索核心（~575MB）浏览器还没回收，
   *  立刻重建挖掘核心就是两份峰值，必然炸。等几秒再放开，让旧核心先释放。 */
  const 暂停挖掘 = useRef(false);
  const [挖掘重试, 设挖掘重试] = useState(0);
  /** 引擎原料版本：form/analysis/statistics/data、词典、自定义元素任一换了引用就 +1。
   *  「autoselect 参数回写」只换配置外壳、不动这几个子对象，所以不会误判成换料
   *  （否则每改一个数字就白重建一次 4 秒的核心）。worker 用它判断核心能不能复用。 */
  const 引擎版本计数 = useRef(0);
  const 引擎版本 = useMemo(
    () => ++引擎版本计数.current,
    [
      (配置 as any).form,
      配置.analysis,
      (配置 as 智能选根配置).statistics,
      (配置 as any).data,
      原始词典,
      自定义元素集,
    ],
  );
  const 更新挖掘 = (模式: "复" | "叶", 补丁: Partial<挖掘状态类型>) =>
    设挖掘状态((x) => ({ ...x, [模式]: { ...x[模式], ...补丁 } }));
  const 更新组挖掘 = (
    键: string,
    补丁: Partial<{
      进行中: boolean;
      阶段: string;
      结果: { 组: 重码组信息[]; 根: 重码根候选[] } | null;
    }>,
  ) =>
    设组挖掘状态((x) => ({
      ...x,
      [键]: { ...(x[键] ?? { 进行中: false, 阶段: "", 结果: null }), ...补丁 },
    }));
  /** 收掉挖掘 worker（挖榜与组挖掘共用同一个）：核心连同两份榜一起没了，槽位记录也一并作废。
   *  在跑任务必须在这里收尾，否则界面会永远停在「进行中」。 */
  const 收掉挖掘 = () => {
    const 池 = 挖掘池.current;
    clearTimeout(池.空闲定时);
    池.空闲定时 = undefined;
    // 防抖定时器也要清：否则搜索开始 500ms 后它照样投任务，又懒建出一份核心。
    // **清定时器必须同时把对应槽的「进行中」复位**——否则 effect 看到 进行中=true 就永远 continue，
    // 字根表会一直停在「准备中」（2026-12-06 用户报的就是这个）。
    for (const 模式 of Object.keys(挖榜定时引用.current)) {
      clearTimeout(挖榜定时引用.current[模式]);
      更新挖掘(模式 as "复" | "叶", { 进行中: false, 阶段: "" });
    }
    for (const 键 of Object.keys(组挖定时引用.current)) {
      clearTimeout(组挖定时引用.current[键]);
      更新组挖掘(键, { 进行中: false, 阶段: "" });
    }
    池.worker?.terminate();
    池.worker = null;
    for (const 任务键 of [...挖掘在跑.current.mine, ...挖掘在跑.current.组]) {
      const 槽键 = 任务键.split("#")[0]!;
      if (槽键.startsWith("挖:"))
        更新挖掘(槽键.slice(2) as "复" | "叶", { 进行中: false, 阶段: "" });
      else 更新组挖掘(槽键.slice(2), { 进行中: false, 阶段: "" });
    }
    挖掘在跑.current.mine.clear();
    挖掘在跑.current.组.clear();
    槽任务.current.clear();
  };

  /** 统一消息处理：挖掘任务按 `任务键` 路由；没有任务键的是搜索消息；`空闲` 触发回收。
   *  worker 绑定时捕获这一版函数，依赖的都是稳定 setter / ref，不会用到过期 state。 */
  const 处理消息 = (data: any) => {
    if (data.type === "空闲") {
      const 池 = 挖掘池.current;
      clearTimeout(池.空闲定时);
      // 队列空 = 挖榜/组挖掘/搜索都跑完了。等 10 秒再收核心：改「手动指定」是逐字输入的
      // （500ms 防抖），任务会接着来，不该每次重建；真没人用了就把这 ~575MB 还给浏览器。
      池.空闲定时 = setTimeout(() => {
        if (挖掘在跑.current.mine.size || 挖掘在跑.current.组.size) return;
        收掉挖掘();
      }, 10000);
      return;
    }

    if (data.任务键) {
      const 任务键: string = data.任务键;
      const 槽键 = 任务键.split("#")[0]!;
      const 池键 = 池名(槽键);
      // 已取消／已结束任务的迟到消息一律丢弃（任务键带代次，同槽重发不会认错）
      if (!挖掘在跑.current[池键].has(任务键)) return;
      const 是挖 = 槽键.startsWith("挖:");
      const 子键 = 槽键.slice(2);
      const 收尾 = () => {
        挖掘在跑.current[池键].delete(任务键);
        if (槽任务.current.get(槽键) === 任务键) 槽任务.current.delete(槽键);
      };
      switch (data.type) {
        case "阶段":
          if (是挖) 更新挖掘(子键 as "复" | "叶", { 阶段: data.文本 });
          else 更新组挖掘(子键, { 阶段: data.文本 });
          break;
        case "挖掘完成": {
          收尾();
          // 同一份材料下所有规则挖出的榜完全相同：worker 只算一次、只回传一次，
          // 这里按签名共享同一个数组，避免每条规则各存一份带字列表的大表。
          if (data.结果 && data.签名) 挖结果池.current.set(data.签名, data.结果);
          const 挖结果 =
            (data.结果 ??
              (data.签名 ? 挖结果池.current.get(data.签名) : undefined) ??
              null) as 挖掘结果项[] | null;
          更新挖掘(子键 as "复" | "叶", {
            进行中: false,
            阶段: "",
            结果: 挖结果,
            按名: 挖结果 ? 取按名(挖结果) : null,
          });
          break;
        }
        case "组挖掘完成": {
          收尾();
          // 同一份基态下组/根榜对所有规则完全相同：worker 只算一次、只回传一次，
          // 这里按签名复用同一个对象，几百条规则挂在 state 上其实只占一份内存。
          if (data.结果 && data.签名) 组结果池.current.set(data.签名, data.结果);
          const 组结果 =
            data.结果 ??
            (data.签名 ? 组结果池.current.get(data.签名) : undefined) ??
            null;
          更新组挖掘(子键, { 进行中: false, 阶段: "", 结果: 组结果 });
          break;
        }
        case "错误":
          收尾();
          设错误(`${是挖 ? "字内部件挖掘" : "重码组挖掘"}失败: ${data.错误}`);
          if (是挖) 更新挖掘(子键 as "复" | "叶", { 进行中: false });
          else 更新组挖掘(子键, { 进行中: false });
          break;
      }
      return;
    }

    // ---- 搜索消息（无任务键） ----
    switch (data.type) {
      case "阶段":
        设阶段(data.文本);
        break;
      case "轮进度":
        设进度({
          已评: data.已评,
          总数: data.总数,
          最优: data.最优,
          最优分: data.最优分,
          变化: data.变化,
        });
        break;
      case "轮": {
        const 新 = [...轮日志引用.current, data.轮结果];
        轮日志引用.current = 新;
        设轮日志(新);
        // worker 只回传增量：把「设/删」应用到主线程攒的那份映射上
        const 变 = data.轮结果?.变更;
        if (变) {
          const 基 = 快照引用.current ?? {};
          if (变.设) Object.assign(基, 变.设);
          for (const k of 变.删 ?? []) delete 基[k];
          快照引用.current = 基;
        }
        设进度(null);
        break;
      }
      case "预置归并失败":
        设归并失败提示((旧) => [
          ...旧,
          { 文本: data.文本, 轮: data.轮 ?? null },
        ]);
        break;
      case "手动指定问题":
        设归并失败提示((旧) => [...旧, { 文本: data.文本, 轮: null }]);
        break;
      case "可加根为空":
        设可加根为空(data.说明 as string);
        break;
      // 建池时顺带挖到的榜：直接填进界面状态，搜索期间「查看候选」立即可用，
      // 不用另排挖榜任务（这份结果本来就要算，同一份核心直接回传）
      case "挖掘结果": {
        const 模式 = data.模式 as "复" | "叶";
        更新挖掘(模式, {
          进行中: false,
          阶段: "",
          结果: data.结果,
          按名: new Map<string, 挖掘结果项>(
            (data.结果 as 挖掘结果项[]).map((x) => [x.名, x]),
          ),
        });
        break;
      }
      case "组挖掘结果":
        更新组挖掘(data.键 as string, {
          进行中: false,
          阶段: "",
          结果: data.结果,
        });
        break;
      case "完成":
        设结果(data.结果);
        设运行中(false);
        设阶段(data.结果?.备注 ? `搜索完成（${data.结果.备注}）` : "搜索完成");
        break;
      case "已停止":
        设结果(data.结果);
        设运行中(false);
        设阶段("已手动停止（当前结果仍可应用）");
        break;
      case "错误":
        设错误(data.错误);
        设运行中(false);
        break;
    }
  };

  /** 取（或懒建）挖掘 worker。**全局只有一个**，挖榜与组挖掘共用，核心按材料版本复用。 */
  const 取挖掘worker = (): 挖掘池状态 => {
    const 池 = 挖掘池.current;
    clearTimeout(池.空闲定时);
    if (池.worker) return 池;
    const w = new Worker(
      new URL("../lib/智能选根.worker.ts", import.meta.url),
      { type: "module" },
    );
    w.onmessage = ({ data }: { data: any }) => 处理消息(data);
    w.onerror = (e) => {
      设错误(
        `挖掘 Worker 加载/运行失败（${e.message || "无错误消息，多为页面版本过期"}）——请 Ctrl+Shift+R 强制刷新后重试`,
      );
      // 整个 worker 挂了：所有在跑任务按失败收尾，别让界面永远停在「进行中」
      收掉挖掘();
    };
    池.worker = w;
    return 池;
  };
  /** 作废一个槽上的挖掘任务，并把对应的槽清空。排队中的任务会被立刻摘掉；正在跑的那次
   *  引擎是同步长任务（中途不让出线程），打断不了——它会跑完、结果按「已作废」丢弃。 */
  const 取消挖掘 = (槽键: string, 是挖: boolean) => {
    const 任务键 = 槽任务.current.get(槽键);
    if (任务键) {
      挖掘在跑.current[池名(槽键)].delete(任务键);
      槽任务.current.delete(槽键);
      挖掘池.current.worker?.postMessage({ type: "取消", 任务键 });
    }
    if (是挖) 更新挖掘(槽键.slice(2) as "复" | "叶", { ...空挖掘状态 });
    else 更新组挖掘(槽键.slice(2), { 进行中: false, 阶段: "", 结果: null });
  };
  /** 投一个挖掘任务（材料版本随行，worker 据此复用核心；任务键带代次，重发不会认错旧结果）。 */
  const 发挖掘任务 = (槽键: string, 载荷: any) => {
    const 池键 = 池名(槽键);
    const 任务键 = `${槽键}#${++挖掘任务序号.current}`;
    槽任务.current.set(槽键, 任务键);
    挖掘在跑.current[池键].add(任务键);
    取挖掘worker().worker!.postMessage({ ...载荷, 任务键, 材料版本: 引擎版本 });
  };
  useEffect(
    () => () => {
      收掉挖掘();
    },
    [],
  );
  // 用户主动改字根表 / 展开候选 → 解除「停止后暂停」，按需补挖。
  // 停止本身不改这两项，所以不会误解除；不靠固定秒数猜浏览器回收时机。
  useEffect(() => {
    暂停挖掘.current = false;
    设挖掘重试((n) => n + 1);
  }, [字根表, 展开规则]);
  useEffect(() => {
    // 搜索期间不挖：搜索核心已经占着 ~575MB，再建挖掘核心就是两份并存，大词库必炸。
    // 搜索结束（运行中变 false）后 effect 重跑，没有结果的槽自动补挖。
    // 点「停止」后暂停挖掘，直到用户主动改表/展开候选才恢复（见上面解除暂停的 effect）。
    if (运行中 || 暂停挖掘.current) return;
    const 需要模式 = new Set<boolean>();
    for (const i of 展开规则) {
      const r = 字根表[i];
      if (r && (r.类型 === "字内部件" || r.类型 === "重码组挖掘")) {
        需要模式.add(r.允许复合体 !== false);
      } else {
        需要模式.add(true);
      }
    }
    for (const 允许复合体 of [true, false]) {
      if (!需要模式.has(允许复合体)) continue;
      const 模式 = 允许复合体 ? "复" : "叶";
      const 槽键 = `挖:${模式}`;
      // 白名单变了且这次变化真会改变候选集 → 作废旧榜重挖（判定见 白名单变化有效 注释）
      if (
        白名单变化有效(
          挖榜白名单引用.current[模式],
          手动指定白名单,
          挖掘状态[模式].按名 ? new Set(挖掘状态[模式].按名!.keys()) : null,
        )
      ) {
        挖榜白名单引用.current[模式] = new Set(手动指定白名单);
        clearTimeout(挖榜定时引用.current[模式]);
        取消挖掘(槽键, true);
      }
      if (
        挖掘状态[模式].结果 ||
        挖掘状态[模式].进行中 ||
        槽任务.current.has(槽键)
      )
        continue;
      挖榜白名单引用.current[模式] = new Set(手动指定白名单);
      设挖掘状态((x) => ({
        ...x,
        [模式]: { ...x[模式], 进行中: true, 阶段: "启动后台挖掘……" },
      }));
      // 防抖 500ms：「手动指定」是逐字输入的，每敲一个字白名单就变一次（作废→准备重挖）。
      // 不防抖的话，一个 U+F001 要起五次任务、每次都重建一遍字库。定时器按模式存 ref，
      // 新一轮先 clearTimeout，只有停手后那一次真的开工。
      clearTimeout(挖榜定时引用.current[模式]);
      挖榜定时引用.current[模式] = setTimeout(() => {
        发挖掘任务(槽键, {
          type: "mine",
          配置,
          内置字库数据: 取选根字库(),
          自定义元素集合: 自定义元素对象,
          原始词典,
          允许复合体,
          // worker 不跑 搜索()，白名单得靠字根表在那边自己算（取手动指定白名单 同一份实现）
          字根表列表: 字根表,
        });
      }, 500);
      return;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [展开规则, 挖掘状态, 字根表, 手动指定白名单, 运行中, 挖掘重试]);

  // —— 重码组挖掘：规则×复/叶 各一个任务，但**都投给同一个共享 worker**（串行，见上） ——
  const [组挖掘状态, 设组挖掘状态] = useState<
    Record<
      string,
      {
        进行中: boolean;
        阶段: string;
        结果: { 组: 重码组信息[]; 根: 重码根候选[] } | null;
      }
    >
  >({});
  /** 组挖掘结果池：同一份基态下所有重码组规则算出的组/根榜完全相同，
   *  worker 只算一次、只回传一次，这里按签名共享同一个对象——上千条规则也只是同一份数据。 */
  const 组结果池 = useRef(
    new Map<string, { 组: 重码组信息[]; 根: 重码根候选[] }>(),
  );
  /** 挖榜（字内部件）结果池：结果只由「字库 + 白名单 + 允许复合体」决定，
   *  方案里其它参数都动不了它——上百条规则挖的是同一份，这里按签名共享同一个对象。 */
  const 挖结果池 = useRef(new Map<string, 挖掘结果项[]>());
  /** 同一个结果对象只建一次「名→项」索引（各规则共享结果时不必各建一张 Map）。 */
  const 按名缓存 = useRef(new WeakMap<挖掘结果项[], Map<string, 挖掘结果项>>());
  const 取按名 = (结果: 挖掘结果项[]) => {
    let m = 按名缓存.current.get(结果);
    if (!m) {
      m = new Map(结果.map((x) => [x.名, x]));
      按名缓存.current.set(结果, m);
    }
    return m;
  };
  /** 评分表变了才重挖组挖掘：重码组的成员与分离收益都由评分表决定；
   *  字根表（展开规则）变化不影响组挖掘结果，旧榜保留着直接看。 */
  const 评分表串引用 = useRef("");
  useEffect(() => {
    const 串 = JSON.stringify(表列表);
    if (评分表串引用.current && 评分表串引用.current !== 串) {
      设组挖掘状态((x) => {
        const 新: typeof x = {};
        for (const [键, 值] of Object.entries(x))
          新[键] = { ...值, 进行中: false, 阶段: "", 结果: null };
        return 新;
      });
      组结果池.current.clear();
    }
    评分表串引用.current = 串;
  }, [表列表]);
  useEffect(() => {
    // 同「字内部件」：搜索期间不挖，结束后自动补；停止后也要等旧核心回收
    if (运行中 || 暂停挖掘.current) return;
    for (let i = 0; i < 字根表.length; i++) {
      const r = 字根表[i];
      if (r?.类型 !== "重码组挖掘" || !展开规则.includes(i)) continue;
      const 允许复合体 = r.允许复合体 !== false;
      const 键 = `${i}:${允许复合体 ? "复" : "叶"}`;
      const 槽键 = `组:${键}`;
      const 现状 = 组挖掘状态[键];
      // 同「字内部件」：白名单是挖掘输入，变了就得重挖根榜（判定共用 白名单变化有效）
      if (
        白名单变化有效(
          组挖白名单引用.current[键],
          手动指定白名单,
          现状?.结果 ? new Set(现状.结果.根.map((x) => x.名)) : null,
        )
      ) {
        组挖白名单引用.current[键] = new Set(手动指定白名单);
        clearTimeout(组挖定时引用.current[键]);
        取消挖掘(槽键, false);
      }
      if (现状?.结果 || 现状?.进行中 || 槽任务.current.has(槽键)) continue;
      组挖白名单引用.current[键] = new Set(手动指定白名单);
      设组挖掘状态((x) => ({
        ...x,
        [键]: {
          ...(x[键] ?? { 进行中: false, 阶段: "", 结果: null }),
          进行中: true,
          阶段: "启动后台分析……",
          结果: null,
        },
      }));
      // 防抖 500ms（同「字内部件」）：重码组挖掘要重建分析器，比字内部件更贵，
      // 逐字输入手动指定时更不能每敲一下就来一遍。
      clearTimeout(组挖定时引用.current[键]);
      组挖定时引用.current[键] = setTimeout(() => {
        发挖掘任务(槽键, {
          type: "组挖掘",
          配置,
          内置字库数据: 取选根字库(),
          自定义元素集合: 自定义元素对象,
          原始词典,
          mapping: 起始mapping,
          表列表,
          根起: r.根起 ?? 1,
          根止: r.根止 ?? 100,
          允许复合体,
          字根表列表: 字根表,
        });
      }, 500);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [展开规则, 组挖掘状态, 字根表, 运行中, 挖掘重试]);

  const 开始 = () => {
    if (运行中) return;
    // 新搜索不受「停止后暂停」影响
    暂停挖掘.current = false;
    if (!占位安排) {
      设错误("请先填字根编码（多个用逗号分隔，第一个是默认）");
      return;
    }
    const 无效码 = 码列表.find((码) =>
      [...码].some((键) => !字母表.includes(键)),
    );
    if (无效码) {
      设错误(`字根编码「${无效码}」含有方案字母表之外的键`);
      return;
    }
    if (表列表.length === 0) {
      设错误("请先在「评分表」页签配置至少一张评分表");
      return;
    }
    // 表类型先校验再起 worker：缺省（没写 type）按统计一补「一字词」，
    // 写了无法识别的值就当场报错，别等 worker 构建完再抛（省一次几秒的空等）
    try {
      for (const t of 表列表) 规范表类型(t);
    } catch (e: any) {
      设错误(String(e?.message ?? e));
      return;
    }
    // 清空上一轮的预置归并提示（解析出问题时再写入，避免旧提示残留）
    设归并失败提示([]);
    // 预置归并解析与校验（条目用中英逗号或换行分隔；空格是「第几码」语法：的 1=人 2）
    const 条目 = 按分隔拆分(预置归并文本);
    const 预置: { 根: string; 目标: string; 根位?: number; 目标位?: number }[] =
      [];
    const 整体根集 = new Set<string>(); // 已整体归并的根（整体归并独占该根）
    const 引用根集 = new Set<string>(); // 已有键位引用的根（同根可多位并存）
    const 引用位集 = new Set<string>(); // "根#根位" —— 键位引用按位去重
    const 解归并侧 = (
      s: string,
      条: string,
      序: number,
      侧名: string,
    ): { 名: string; 位: number | null } | null => {
      const ts = s.trim().split(/\s+/).filter(Boolean);
      if (ts.length === 0) {
        设错误(`预置归并第 ${序 + 1} 条（${条}）：${侧名}为空`);
        return null;
      }
      let 位: number | null = null;
      if (ts.length >= 2 && /^\d+$/.test(ts[ts.length - 1]!))
        位 = Number(ts.pop());
      if (ts.length > 1) {
        设错误(
          `预置归并第 ${序 + 1} 条（${条}）：${侧名}「${s.trim()}」元素名不能含空白（空格用于「第几码」语法，如 的 1=人 2）`,
        );
        return null;
      }
      return { 名: ts[0]!, 位 };
    };
    for (let i = 0; i < 条目.length; i++) {
      const 等分 = 条目[i]!.split(/[=＝]/);
      if (等分.length !== 2) {
        设错误(
          `预置归并第 ${i + 1} 条（${条目[i]}）格式应为「根=目标」或「根 位=目标 位」`,
        );
        return;
      }
      const L = 解归并侧(等分[0]!, 条目[i]!, i, "左边");
      if (!L) return;
      const R = 解归并侧(等分[1]!, 条目[i]!, i, "右边");
      if (!R) return;
      if ((L.位 == null) !== (R.位 == null)) {
        设错误(
          `预置归并第 ${i + 1} 条（${条目[i]}）：位数必须两边都写或都不写，如 的 1=人 2（的的第一码归到人的第二码）或 a=人（整体归并）`,
        );
        return;
      }
      const 根 = L.名;
      const 目标 = R.名;
      if (根 === 目标 && (L.位 == null || L.位 === R.位)) {
        设错误(`预置归并第 ${i + 1} 条：根与目标是同一个（${根}）`);
        return;
      }
      if (L.位 == null) {
        // 整体归并：独占该根（不能同时有键位引用/多条整体）
        if (整体根集.has(根) || 引用根集.has(根)) {
          设错误(
            `预置归并第 ${i + 1} 条：根 ${根} 已参与其它归并（整体归并独占该根，不能再绑定）`,
          );
          return;
        }
        整体根集.add(根);
      } else {
        // 键位引用：同根不同根位可并存；已有整体归并的根不能再键位引用
        if (整体根集.has(根)) {
          设错误(
            `预置归并第 ${i + 1} 条：根 ${根} 已整体归并到别的根，不能再写键位引用`,
          );
          return;
        }
        const 位键 = `${根}#${L.位}`;
        if (引用位集.has(位键)) {
          设错误(
            `预置归并第 ${i + 1} 条：根 ${根} 的第 ${L.位} 位已绑定（同一位只能归并一次）`,
          );
          return;
        }
        引用位集.add(位键);
        引用根集.add(根);
      }
      预置.push(
        L.位 == null ? { 根, 目标 } : { 根, 目标, 根位: L.位, 目标位: R.位! },
      );
    }
    const 加范围文本 = 加根范围文本.trim();
    if (加范围文本) {
      try {
        new RegExp(加范围文本, "u");
      } catch {
        设错误(`加根范围「${加范围文本}」不是有效正则`);
        return;
      }
    }
    const 范围文本 = 减根范围文本.trim();
    if (范围文本) {
      try {
        new RegExp(范围文本, "u");
      } catch {
        设错误(`减根范围「${范围文本}」不是有效正则`);
        return;
      }
    }
    // 搜索也投给同一个 worker：队列串行，挖榜/组挖掘排在它前面，全程只有一份核心。
    // 搜索建池时本来就要挖一遍，那份结果会复用核心缓存并回传给界面（查看候选零算力）。
    起始安排引用.current = 配置.form;
    设轮日志([]);
    轮日志引用.current = [];
    // 主线程自己攒一份完整映射：worker 每轮只回传增量（设/删），不传整份快照
    快照引用.current = { ...起始mapping };
    设结果(null);
    设错误("");
    设可加根为空("");
    设运行中(true);
    设进度(null);
    设阶段("启动 Worker……");
    取挖掘worker().worker!.postMessage({
      type: "start",
      材料版本: 引擎版本,
      配置,
      内置字库数据: 取选根字库(),
      自定义元素集合: 自定义元素对象,
      原始词典,
      mapping: 起始mapping,
      参数: {
        轮数,
        加根数,
        减根数,
        重建加根池间隔: 重建间隔,
        // 手动指定以原始文本为源（与预置归并一致：框内不格式化、搜索时才解析）；
        // 传给核心前在此把原始文本拆成数组，核心仍按数组消费，语义不变
        字根表列表: 字根表.map((r) =>
          r.类型 === "手动指定" && typeof r.字根 === "string"
            ? { ...r, 字根: 按分隔拆分(r.字根) }
            : r,
        ),
        占位安排,
        ...(候选编码.length ? { 占位安排候选: 候选编码 } : {}),
        允许加根,
        允许减根,
        自动停止,
        加根范围: 加根范围文本,
        减根范围: 减根范围文本,
        表列表,
        根数惩罚: 罚分表达式,
        自动归并相似根,
        预置归并: 预置,
      },
    });
  };

  // 停止 = 立即强杀（搜索同步按整轮跑，等自然停下可能很久，体验上是"停不了"）。
  // 强杀前已从每轮回传的消息里抓包了「最近一轮的 mapping 快照 + 已累积轮日志」，
  // 据此合成部分结果——mapping 只含已完成的轮，正在评的轮还没应用故不计入，
  // 这样「应用到方案」能把已经选好的根落进方案。
  const 停止 = () => {
    // 搜索是同步长任务，stop 消息在它跑的时候处理不到；直接收掉整个 worker（队列一并作废）。
    // 挖榜结果已经回传在 state 里，缺的槽之后会按需重挖。
    // **停止后不自动重挖**：刚 terminate 的核心（~575MB）浏览器还没回收，effect 看到
    // 运行中变 false 会立刻重建一份，两份峰值直接炸（2026-12-06 用户实测）。
    // 浏览器没有「worker 内存已释放」的通知/查询接口，所以不猜时间：等你下次主动
    // 展开候选或改字根表时再挖（见下方解除暂停的 effect）。
    暂停挖掘.current = true;
    挖掘池.current.worker?.postMessage({ type: "stop" });
    收掉挖掘();
    设运行中(false);
    const 快照 = 快照引用.current;
    const 日志 = 轮日志引用.current;
    if (!结果) {
      设结果({
        mapping: 快照 ?? 起始mapping,
        总分: 日志.length ? 日志[日志.length - 1]!.分数 : 0,
        轮日志: 日志,
        收敛: false,
        已停止: true,
        建议: null,
        备注: 日志.length === 0 ? "停止时尚未完成任何一轮" : undefined,
      });
    }
    设阶段(
      快照
        ? "已手动停止（已选好的根仍可应用）"
        : "已手动停止（尚未完成任何一轮）",
    );
  };

  // —— 应用与显示共用的单一事实来源：将实际写入方案的 mapping ——
  // （预置归并已是搜索内的普通动作，不再有"建议另有一份 mapping"的口径；轮轨迹含未采用轮）
  const 生效mapping = 结果?.mapping ?? null;

  const 应用 = () => {
    if (!生效mapping) return;
    if (!isEqual(起始安排引用.current, 配置.form)) {
      message.error("方案的字根安排已变化，请重新搜索");
      return;
    }
    try {
      const 上下文 = 准备方案(配置, {
        字库,
        原始词典,
        自定义元素集合: Object.fromEntries(自定义元素集),
      });
      const names = new Set([
        ...Object.keys(起始mapping),
        ...Object.keys(生效mapping),
      ]);
      const form = 变更字根(
        上下文,
        [...names]
          .filter((name) => !isEqual(起始mapping[name], 生效mapping[name]))
          .map((name) => ({
            name,
            value: 生效mapping[name] ?? null,
          })),
      );
      组装选根方案(替换方案键盘(上下文, form));
      设配置({ ...配置, form });
      message.success("已把结果写入字根映射");
    } catch (e) {
      message.error(e instanceof Error ? e.message : String(e));
    }
  };

  const 结果直设根 = 生效mapping
    ? Object.keys(生效mapping).filter((k) => typeof 生效mapping[k] === "string")
    : [];
  // diff 按键集比较：任何键的增删都是方案变化——别名条目（{element}，如自动归并相似根的
  // "X→归并→Y"）同样是根身份的获得/失去，只认 string∪数组会把别名增删隐成"无变化"
  const 起始键集 = new Set(Object.keys(起始mapping));
  const 生效键集 = 生效mapping
    ? new Set(Object.keys(生效mapping))
    : new Set<string>();
  const 新增根 = 生效mapping
    ? [...生效键集].filter((k) => !起始键集.has(k))
    : [];
  const 移除项 = 生效mapping
    ? [...起始键集].filter((k) => !生效键集.has(k))
    : [];
  const 连带删除别名 = 移除项.filter((k) => !是根身份(起始mapping[k]));
  const 移除根 = 移除项.filter((k) => 是根身份(起始mapping[k]));
  // 自动归并产生的新根（整体别名 {element} 或键位引用逐位安排）：安排不是独立键位，
  // 按 2026-10-09 定案写入「安排调整」橙标展示，新增根只显示 +根
  const 新增归并 = 新增根.filter((k) => typeof 生效mapping![k] !== "string");
  const 安排调整 = 生效mapping
    ? [
        ...[...生效键集].filter(
          (k) =>
            起始键集.has(k) &&
            JSON.stringify(起始mapping[k]) !== JSON.stringify(生效mapping![k]),
        ),
        ...新增归并,
      ]
    : [];
  // 新增/移除/安排调整全空 = 相对当前方案无变化 → 应用按钮禁用
  const 无变化 =
    !!结果 &&
    新增根.length === 0 &&
    移除项.length === 0 &&
    安排调整.length === 0;

  // 失败提示按「什么时候判死」分流（用户 2026-10-29 定案）：
  //  · 还没开跑就死的（注入期让位/成环/在册、初态越界、初次建池）→ 留顶部橙框，位置正确；
  //  · 跑到第 N 轮才死的（轮首判死、重建池复检、算动作时加根守卫）→ 挂进「搜索轨迹」里第 N 轮**之前**，
  //    与时间顺序一致。以前两类都堆在顶部，读起来成了「先说归不了 → 又说处理了 → 最后根还加上了」。
  const 顶部失败 = 归并失败提示.filter((x) => x.轮 == null).map((x) => x.文本);
  const 按轮失败 = new Map<number, string[]>();
  for (const x of 归并失败提示) {
    if (x.轮 == null) continue;
    按轮失败.set(x.轮, [...(按轮失败.get(x.轮) ?? []), x.文本]);
  }
  // 同一轮号可能出现两行（预置归并触发不占轮数，与紧随其后的真轮共用轮号）→ 只在该轮号第一次出现处渲染一次。
  // 判死后当轮就收敛、那一行压根没生成的，落到尾部兜底，不能吞掉。
  const 已挂载轮 = new Set<number>();
  const 轮内失败 = 轮日志.map((r) => {
    if (已挂载轮.has(r.轮)) return [] as string[];
    已挂载轮.add(r.轮);
    return 按轮失败.get(r.轮) ?? [];
  });
  const 尾部失败 = [...按轮失败]
    .filter(([轮]) => !已挂载轮.has(轮))
    .flatMap(([, v]) => v);

  const 改规则 = (i: number, patch: Record<string, any>) =>
    设字根表((x) =>
      x.map((y, j) => (j === i ? ({ ...y, ...patch } as 字根表规则) : y)),
    );

  return (
    <>
      <Typography.Paragraph type="secondary">
        点击「开始搜索」后，程序将尝试先删所有可删的根，加所有可加的根，最终找出最好的那个并进入下一轮。注：有些难理解的术语，可点击展开详细解释。
        {/* 说明的唯一入口（2026-10-30 定案）：界面各处不再挂 ⓘ／下划线，可发现性全交给这一句。
            与正文同字号同色、紧贴在末尾（用户："字太小，改到小 i 前面，大小和前面一样大"），
            别降成小灰字、也别另起一行占版面。 */}
        <Popover
          trigger="click"
          content={
            <div style={{ maxWidth: 420 }}>
              算法：算法可操作的空间称为「字根池」，包括所有待加根与当前轮次已在方案内的根。开始后，算法以当前方案的字根映射为起点，以评分表为评判标准，自动枚举「删现有根
              /
              加候选字根」两类单步动作，用增量重拆分快速评分（每步只重拆受影响的字），取改进最大的第一个根或前若干根。直到无单步改进。
            </div>
          }
        >
          <InfoCircleOutlined style={{ marginLeft: 6, cursor: "pointer" }} />
        </Popover>
      </Typography.Paragraph>
      <Typography.Title level={3} className="mt-2!">
        <点开提示 内容="此处配置程序可加的字根。如果你想加对降重有用的根，就用重码组挖掘；想加出现在汉字中次数多的根，就用字内部件；想自己指定根，就用手动指定；而字频范围这个表用处不大。">
          候选字根
        </点开提示>
      </Typography.Title>
      <Flex gap={16} align="center" wrap="wrap">
        <Dropdown
          menu={{
            items: [
              { key: "字频范围", label: "字频范围（按词典单字字频排名）" },
              { key: "字内部件", label: "字内部件（按包含该根的字数排名）" },
              {
                key: "重码组挖掘",
                label: "重码组挖掘（按有该根的字从组中分离出的收益排名）",
              },
              {
                key: "手动指定",
                label:
                  "手动指定（标签输入，支持拼音/自定义元素，逗号或换行分隔）",
              },
            ],
            onClick: ({ key }) => {
              const 类型 = key as
                | "字频范围"
                | "字内部件"
                | "重码组挖掘"
                | "手动指定";
              设字根表(
                (x) =>
                  [
                    ...x,
                    类型 === "重码组挖掘"
                      ? { 类型, 根起: 1, 根止: 100, 允许复合体: true }
                      : 类型 === "手动指定"
                        ? { 类型, 字根: "" }
                        : {
                            类型,
                            起: 1,
                            止: 类型 === "字内部件" ? 100 : 200,
                            允许复合体: true,
                          },
                  ] as 字根表规则[],
              );
            },
          }}
        >
          <Button size="small">+ 添加字根表</Button>
        </Dropdown>
        <Typography.Text type="secondary">
          各表并集去重为加根候选池；自动过滤笔画、已有根与无字形字。
        </Typography.Text>
      </Flex>
      <div className="mt-1">
        {字根表.length === 0 && (
          <Typography.Text type="secondary" className="block mb-1">
            暂无规则——不自动加根（删根搜索仍可用）。点上方「+ 添加字根表」创建。
          </Typography.Text>
        )}
        {字根表.map((r, i) => (
          <div key={i}>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              {r.类型 === "字频范围" ? (
                <Tag color="blue">字频范围</Tag>
              ) : r.类型 === "字内部件" ? (
                <Tag color="purple">字内部件</Tag>
              ) : r.类型 === "手动指定" ? (
                <Tag color="cyan">手动指定</Tag>
              ) : (
                <Tag color="magenta">重码组挖掘</Tag>
              )}
              {r.类型 === "手动指定" && (
                <收放输入
                  原文={
                    手动文本[i] ??
                    (typeof r.字根 === "string" ? r.字根 : r.字根.join("，"))
                  }
                  设原文={(v) => {
                    设手动文本((t) => ({ ...t, [i]: v }));
                    改规则(i, { 字根: v });
                  }}
                  收起={手动收起集.has(i)}
                  设收起={(收) =>
                    设手动收起集((s) => {
                      const n = new Set(s);
                      if (收) n.add(i);
                      else n.delete(i);
                      return n;
                    })
                  }
                  占位="输入字根，逗号或换行分隔"
                  引用={手动域引用}
                />
              )}
              {(r.类型 === "字频范围" || r.类型 === "字内部件") && (
                <>
                  第
                  <数字框
                    size="small"
                    min={1}
                    max={Number.MAX_SAFE_INTEGER}
                    值={r.起 ?? 1}
                    设值={(v) => 改规则(i, { 起: v })}
                    回填={r.起 ?? 1}
                  />
                  ~
                  <数字框
                    size="small"
                    min={1}
                    max={Number.MAX_SAFE_INTEGER}
                    值={r.止 ?? 1}
                    设值={(v) => 改规则(i, { 止: v })}
                    回填={r.止 ?? 1}
                  />
                  <点开提示 内容="按「第几个能加的」算：跳过已在方案／受保护／同形的，不占名额，自动往后顺延到取满为止。设大到 300 也不浪费名额。">
                    名
                  </点开提示>
                </>
              )}
              {r.类型 === "重码组挖掘" && (
                <>
                  第
                  <数字框
                    size="small"
                    min={1}
                    max={Number.MAX_SAFE_INTEGER}
                    值={r.根起 ?? 1}
                    设值={(v) => 改规则(i, { 根起: v })}
                    回填={r.根起 ?? 1}
                  />
                  ~
                  <数字框
                    size="small"
                    min={1}
                    max={Number.MAX_SAFE_INTEGER}
                    值={r.根止 ?? 100}
                    设值={(v) => 改规则(i, { 根止: v })}
                    回填={r.根止 ?? 100}
                  />
                  <点开提示 内容="按「第几个能加的」算：跳过已在方案／受保护／同形的，不占名额，自动往后顺延到取满为止。设大到 300 也不浪费名额。">
                    名
                  </点开提示>
                </>
              )}
              {(r.类型 === "字内部件" || r.类型 === "重码组挖掘") && (
                <Flex gap={2} align="center">
                  <Switch
                    size="small"
                    checked={r.允许复合体 !== false}
                    onChange={(v) => 改规则(i, { 允许复合体: v })}
                  />
                  <点开提示 内容="允许把有子结构的形状（如糹、你）也当候选；关闭=只挖叶部件。">
                    <span style={{ opacity: r.允许复合体 === false ? 0.4 : 1 }}>
                      复合体
                    </span>
                  </点开提示>
                </Flex>
              )}
              {/* 行内不再挂灰字说明：四类口径在「+ 添加字根表」菜单里都写了，
                    行内再挂一遍是重复（2026-10-27 / 2026-10-30 两次定案）。 */}
              <Button
                size="small"
                type="text"
                onClick={() =>
                  设展开规则((x) =>
                    x.includes(i) ? x.filter((y) => y !== i) : [...x, i],
                  )
                }
              >
                {展开规则.includes(i) ? "▾ 收起" : "▸ 查看候选"}
              </Button>
              <DeleteButton
                onClick={() => {
                  设字根表((x) => x.filter((_, j) => j !== i));
                  设手动收起集(
                    (s) =>
                      new Set(
                        [...s]
                          .filter((j) => j !== i)
                          .map((j) => (j > i ? j - 1 : j)),
                      ),
                  );
                  设手动文本((t) => 重排索引记录(t, i));
                }}
              />
            </div>
            {展开规则.includes(i) &&
              r.类型 === "重码组挖掘" &&
              (() => {
                const 状态 =
                  组挖掘状态[`${i}:${r.允许复合体 === false ? "叶" : "复"}`];
                if (!状态 || 状态.进行中 || !状态.结果) {
                  return (
                    <div className="ml-6 mt-1 rounded p-2 bg-gray-50 text-gray-500">
                      {状态?.阶段 || "准备中……"}（后台线程执行，页面不卡顿）
                    </div>
                  );
                }
                // 灰提示行与三种规则候选（字频范围/字内部件/手动指定）完全同款：
                // 「已生效 X 个，表内 Y 个（灰=…）」。灰 = 已在方案 或 与已有根同形，两者都不进池；
                // 不灰的那几个才是这条规则真正「已生效」的个数。
                // 起止按「第几个**能加的**」算（与核心 建池 同口径）：已在方案/同形的跳过且不占名额，
                // 一直顺延到取满 (根止-根起+1) 个可用的
                const 根起 = Math.max(1, Math.floor(r.根起 ?? 1));
                const 根止 = Math.max(
                  根起,
                  Math.floor(r.根止 ?? 状态.结果.根.length),
                );
                const 名额 = 根止 - 根起 + 1;
                const 显示项: { rk: (typeof 状态.结果.根)[number] }[] = [];
                let 可用数 = 0;
                for (
                  let k = 根起 - 1;
                  k < 状态.结果.根.length && 可用数 < 名额;
                  k++
                ) {
                  const rk = 状态.结果.根[k]!;
                  const 同形 = 同形已有根(rk.名);
                  if (同形) continue; // 与已加字根同形的不显示
                  if (起始mapping[rk.名] === undefined) 可用数++;
                  显示项.push({ rk });
                }
                const 已生效数 = 显示项.filter(
                  ({ rk }) => 起始mapping[rk.名] === undefined,
                ).length;
                return (
                  // 「注」放进滚动区，与下面「字频范围/字内部件」同一套结构：滚轮一推，
                  // 说明和候选一起往上走。原先注在外层，滚动时它一动不动、其余在滚，很不统一。
                  <div className="ml-6 mt-1 max-h-44 overflow-y-auto flex flex-wrap gap-1 items-start bg-gray-50 p-1">
                    <Typography.Text strong className="w-full!">
                      注：假设加的根可以把有该根的字从所有阶重码组中完全分离，计算其可消除的重码伤害，由大至小排列（标签上的
                      −X 就是预估能减少的总分）：
                    </Typography.Text>
                    <Typography.Text type="secondary" className="w-full!">
                      已生效 {已生效数} 个，表内 {显示项.length}{" "}
                      个（灰=已在方案），点字形看它出现在哪些字/词里：
                    </Typography.Text>
                    {显示项.map(({ rk }, ri) => {
                      return (
                        <Popover
                          key={ri}
                          trigger="click"
                          content={
                            <div className="max-w-100 max-h-60 overflow-y-auto leading-6 break-all">
                              <div className="font-medium mb-1">
                                出现于 {字词数(rk.字列表)}：
                              </div>
                              {rk.字列表.join("、")}
                            </div>
                          }
                        >
                          <Tag
                            color={
                              起始mapping[rk.名] === undefined
                                ? "magenta"
                                : "default"
                            }
                            style={{ cursor: "pointer" }}
                          >
                            {富文本(rk.名)}
                            <span className="text-xs ml-1 opacity-70">
                              {/* 得分 = 可消除的重码伤害 = 预估能减少的总分，与轨迹同号（−） */}
                              {变化显示(rk.得分).文本}
                            </span>
                          </Tag>
                        </Popover>
                      );
                    })}
                  </div>
                );
              })()}
            {展开规则.includes(i) &&
              r.类型 !== "重码组挖掘" &&
              (() => {
                const 状态 =
                  r.类型 === "字内部件" && r.允许复合体 === false
                    ? 挖掘状态.叶
                    : 挖掘状态.复;
                const 起 = Math.max(1, Math.floor((r as any).起 ?? 1));
                const 止 = Math.max(起, Math.floor((r as any).止 ?? 200));
                // 要取满的**可用**个数：不可用的（已在方案/保护/同形）跳过且不占名额，与核心 建池 同口径，
                // 否则这里显示 20 个、真正入池却顺延到第 300 个，两边对不上。
                const 名额 = 止 - 起 + 1;
                // 动态笔画根：与引擎口径一致（名称映射中元素身份为「笔画」者），不写死 '1'-'6'
                const 笔画根集 = new Set<string>();
                for (const [名, e] of 名称映射 ?? [])
                  if (e instanceof 笔画) 笔画根集.add(名);
                const 保护 = 笔画根集;
                const 已有 = new Set(Object.keys(起始mapping));
                const 成员: {
                  名: string;
                  标注: string;
                  在方案: boolean;
                  字列表?: string[];
                }[] = [];
                if (r.类型 === "手动指定") {
                  if (!状态.结果) {
                    return (
                      <div className="ml-6 mt-1 rounded p-2 bg-gray-50 text-gray-500">
                        {状态.阶段 || "字内部件挖掘中……"}
                        （后台首次需扫全字集笔顺，稍等数秒）
                      </div>
                    );
                  }
                  const 根列表 = 解析手动指定(r.字根);
                  const 见过 = new Set<string>();
                  for (const ch of 根列表) {
                    if (保护.has(ch) || 见过.has(ch)) continue;
                    见过.add(ch);
                    const 字符 = 笔顺索引.名到字符.get(ch);
                    const 项 = 状态.按名?.get(ch);
                    const 同形 = 同形已有根(ch);
                    if (同形) continue; // 与已加字根同形的不显示
                    成员.push({
                      名: ch,
                      标注: 字符
                        ? 已有.has(ch)
                          ? "已在方案"
                          : `${项?.次数 ?? 0}字`
                        : 名称映射?.has(ch)
                          ? "名称元素"
                          : "不在字库",
                      在方案: 已有.has(ch),
                      字列表: 项?.字列表,
                    });
                  }
                } else if (r.类型 === "字频范围") {
                  const 排名单 = [...频率表.entries()]
                    .filter(([w]) => [...w].length === 1)
                    .sort((a, b) => b[1] - a[1]);
                  let 可用数 = 0;
                  for (
                    let k = 起 - 1;
                    k < 排名单.length && 可用数 < 名额;
                    k++
                  ) {
                    const [w, f] = 排名单[k]!;
                    if (!笔顺索引.名到串.has(w) || 保护.has(w)) continue;
                    const 同形 = 同形已有根(w);
                    if (同形) continue; // 与已加字根同形的不显示
                    const 在方案 = 已有.has(w);
                    if (!在方案) 可用数++;
                    成员.push({
                      名: w,
                      标注: `频${f}`,
                      在方案,
                      字列表: 状态.按名?.get(w)?.字列表,
                    });
                  }
                } else {
                  if (状态.进行中) {
                    return (
                      <div className="ml-6 mt-1 rounded p-2 bg-gray-50 text-gray-500">
                        {状态.阶段 || "字内部件挖掘中……"}
                        （在后台线程执行，页面不卡顿）
                      </div>
                    );
                  }
                  if (!状态.结果) return null;
                  let 可用数 = 0;
                  for (
                    let k = 起 - 1;
                    k < 状态.结果.length && 可用数 < 名额;
                    k++
                  ) {
                    const c = 状态.结果[k]!;
                    const 同形 = 同形已有根(c.名);
                    if (同形) continue; // 与已加字根同形的不显示
                    const 在方案 = 已有.has(c.名);
                    if (!在方案) 可用数++;
                    成员.push({
                      名: c.名,
                      标注: `${c.次数}字`,
                      在方案,
                      字列表: c.字列表,
                    });
                  }
                }
                // 不灰 = 不在方案，这几个才会真正入池，即「已生效」
                const 已生效数 = 成员.filter((m) => !m.在方案).length;
                return (
                  <div className="ml-6 mt-1 max-h-44 overflow-y-auto flex flex-wrap gap-1 items-start bg-gray-50 p-1">
                    <Typography.Text type="secondary" className="w-full!">
                      已生效 {已生效数} 个，表内 {成员.length}{" "}
                      个（灰=已在方案），点字形看它出现在哪些字里：
                    </Typography.Text>
                    {成员.map((m) => (
                      <Popover
                        key={m.名}
                        trigger="click"
                        content={
                          m.字列表 ? (
                            <div className="max-w-120 max-h-80 overflow-y-auto">
                              <div className="font-medium mb-1">
                                出现于 {m.字列表.length} 字：
                              </div>
                              <div className="leading-6 break-all">
                                {m.字列表.slice(0, 400).join("、")}
                                {m.字列表.length > 400
                                  ? ` ……（共 ${m.字列表.length} 字）`
                                  : ""}
                              </div>
                            </div>
                          ) : 状态.进行中 || !状态.按名 ? (
                            <div className="text-gray-500">
                              字内部件挖掘中……
                            </div>
                          ) : m.标注 === "名称元素" ? (
                            <div className="text-gray-500">
                              名称元素（拼音/自定义）：无字形，不参与字内部件字数统计
                            </div>
                          ) : (
                            <div className="text-gray-500">
                              挖掘完成：该字形作为切片出现 0 次（挖不出）
                            </div>
                          )
                        }
                      >
                        <Tag
                          color={
                            m.在方案
                              ? "default"
                              : r.类型 === "字内部件"
                                ? "purple"
                                : r.类型 === "手动指定"
                                  ? "cyan"
                                  : "blue"
                          }
                          style={{ cursor: "pointer" }}
                        >
                          {富文本(m.名)}
                          <span className="text-xs ml-1 opacity-70">
                            {富文本(m.标注)}
                          </span>
                        </Tag>
                      </Popover>
                    ))}
                  </div>
                );
              })()}
          </div>
        ))}
      </div>
      <Typography.Title level={3} className="mt-2!">
        <点开提示 内容="此处设置字根编码、预置归并、根数罚分。字根编码决定了程序加根时用的编码；自动归并相似根会预先归并内置的若干组相似根；预置归并则可以手动归并你认同的字根组，且有相当高的优先级，程序会无条件地执行你设置好的归并；根数罚分一般会在根越多时分越高，防止总根数过多，也可以防止加入收益不够高的根。">
          根与归并
        </点开提示>
      </Typography.Title>
      <Flex gap={16} align="center" wrap="wrap">
        <Flex gap={6} align="center">
          字根编码（可多个）
          <失焦输入框
            className="w-40! text-center"
            placeholder="如 qq，逗号分隔"
            值={字根编码文本}
            设值={设字根编码文本}
          />
        </Flex>
        <Flex gap={6} align="center">
          <Switch
            size="small"
            checked={自动归并相似根}
            onChange={设自动归并相似根}
          />
          <点开提示
            宽={420}
            内容={
              <div style={{ maxWidth: 420 }}>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  共 {相似根分组.length}{" "}
                  组相似字形。组内任一成员在字根池（候选池 ∪
                  当前映射）中就整组强制归并：不常用者整体归入组内最常用者（箭头右侧）；
                  归入者不能单独增删，随右侧根进出。只有「整组都没入选」时静默、不提示；
                  成环、被手写归并占位而让位等情况，与手写归并一样在橙框提示。
                  若某根在右侧「预置归并」里被手写过（含手写方向与这里相反），
                  以手写条目为准，相应的自动归并取消。
                </Typography.Text>
                <div
                  style={{
                    marginTop: 6,
                    maxHeight: 260,
                    overflowY: "auto",
                    display: "flex",
                    flexDirection: "column",
                    gap: 2,
                  }}
                >
                  {相似根分组.map((group) => {
                    const 名s = [...group];
                    const 主导 = 名s[0]!;
                    return (
                      <div
                        key={group}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          lineHeight: "20px",
                        }}
                      >
                        {名s.slice(1).map((n, i) => (
                          <span key={`${n}-${i}`}>{富文本(n)}</span>
                        ))}
                        <span style={{ color: "#999" }}>→</span>
                        <span style={{ fontWeight: 600 }}>{富文本(主导)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            }
          >
            <span style={{ opacity: 自动归并相似根 ? 1 : 0.4 }}>
              自动归并相似根
            </span>
          </点开提示>
        </Flex>
        {/* 与「手动指定」同一套：行内 wrap + 标签 nowrap + 输入域 flex:1 1 280。
              空间不够时「查看归并条目」自己掉到第二行（手动指定那边是「查看候选」），
              而不是像原来那样压标签、溢出盖住「根数罚分」。
              flex-basis 420 是"内容完整一行"的宽度：不足 420 时由外层 wrap 整组换行，
              不会再把组挤到 320 以下（320 装不下 标签+280 输入域，标签就被压成竖排了）。 */}
        <Flex
          gap={6}
          align="center"
          wrap
          style={{ flex: "1 1 420px", minWidth: 360 }}
        >
          <点开提示
            宽={340}
            内容={
              <div style={{ lineHeight: 1.65 }}>
                <div>整体归并「大=人」：「大」不占码位，始终跟着「人」走。</div>
                <div>· 人在方案 → 大立刻成为别名。</div>
                <div>· 人只在候选池 → 大先退出方案，等人加入时一起回来。</div>
                <div>· 人都不在 → 大不动，记「待生效」。</div>
                <div>· 人被删 → 大跟着删；大不能单独增删。</div>

                <div style={{ marginTop: 8 }}>
                  码位归并「亼 1=人 2」：「亼」保留自己的码，只把第 1
                  码借成「人」的第 2 码。
                </div>
                <div>· 人在方案 → 亼被加入时才带上借位。</div>
                <div>· 人只在候选池 → 亼退出方案，且在人进方案前不许加。</div>
                <div>· 人都不在 → 亼照旧用自己的码；人进池后随即退出方案。</div>
                <div>· 人被删 → 亼跟着删；亼可单独增删，不影响人。</div>

                <div style={{ marginTop: 8, opacity: 0.75 }}>
                  以上判断在开跑、每轮开头、重建加根池时各重算一次。
                </div>
              </div>
            }
          >
            <span style={{ whiteSpace: "nowrap" }}>预置归并</span>
          </点开提示>
          <收放输入
            原文={预置归并文本}
            设原文={设预置归并文本}
            收起={归并收起}
            设收起={设归并收起}
            占位="例：八=人，的 1=人 2"
            引用={归并域引用}
          />
          <Button size="small" onClick={() => 设归并查看(!归并查看)}>
            {归并查看 ? "▾ 收起" : "▸ 查看归并条目"}
          </Button>
        </Flex>
        {归并查看 &&
          (() => {
            const 条目 = 按分隔拆分(预置归并文本);
            return (
              <div className="ml-6 mt-1 w-full max-h-44 overflow-y-auto flex flex-wrap gap-1 items-start bg-gray-50 p-1">
                <Typography.Text type="secondary" className="w-full!">
                  共 {条目.length} 条归并条目（PUA 字根以字形显示）：
                </Typography.Text>
                {条目.length === 0 ? (
                  <Typography.Text type="secondary" className="text-xs!">
                    （空——在上面的输入框里写归并条目，如 大=人）
                  </Typography.Text>
                ) : (
                  条目.map((条: string, i: number) => {
                    const 等分 = 条.split(/[=＝]/);
                    if (等分.length !== 2)
                      return <Tag key={i}>{富文本(条)}</Tag>;
                    const 解侧 = (s: string) => {
                      const ts = s.trim().split(/\s+/).filter(Boolean);
                      let 位: string | null = null;
                      if (ts.length >= 2 && /^\d+$/.test(ts[ts.length - 1]!))
                        位 = ts.pop()!;
                      return { 名: ts[0] ?? "", 位 };
                    };
                    const L = 解侧(等分[0]!);
                    const R = 解侧(等分[1]!);
                    const 字形 = (名: string, key: string) => (
                      <span key={key}>{富文本(名)}</span>
                    );
                    return (
                      <Tag key={i} style={{ cursor: "default" }}>
                        {字形(L.名, `${i}L`)}
                        {L.位 && (
                          <span className="text-xs opacity-70">{L.位}</span>
                        )}
                        <span className="opacity-60">=</span>
                        {字形(R.名, `${i}R`)}
                        {R.位 && (
                          <span className="text-xs opacity-70">{R.位}</span>
                        )}
                      </Tag>
                    );
                  })
                )}
              </div>
            );
          })()}
        <Flex gap={4} align="center">
          <点开提示 内容="n = 可删根数（只数真正占键位的根：一段码或逐位安排算一个；整体归并的别名不占键位、不算），与轨迹里「根」后面的数字同口径。用数字、n、算术运算、比较、条件表达式及 min/max 等数学函数给总分加罚分（可为负），留空=0。">
            根数罚分 f(n)
          </点开提示>
          <失焦输入框
            className="w-56! text-center"
            placeholder="例：max(0, n-150)**2"
            值={罚分表达式}
            设值={设罚分表达式}
          />
        </Flex>
      </Flex>
      <Typography.Title level={3} className="mt-2!">
        <点开提示 内容="自动搜索的核心。搜索程序每轮都会加若干根或删若干根；轮数上限决定了跑几轮；自动停止决定了负收益时是否提前中止；重建加根池则可以在中途重挖重码组，找到当前状态最可能有用的字根（但如果你设置的候选字根表里没有重码组挖掘，则重建加根池对你完全没有作用）。还可以设置加根个数和删根个数，以及加根范围和减根范围。">
          搜索行为
        </点开提示>
      </Typography.Title>
      <Flex gap={16} align="center" wrap="wrap">
        <Flex gap={6} align="center">
          轮数上限
          <数字框
            min={1}
            max={Number.MAX_SAFE_INTEGER}
            值={轮数}
            设值={设轮数}
            回填={12}
          />
        </Flex>
        <Flex gap={6} align="center">
          <Switch size="small" checked={自动停止} onChange={设自动停止} />
          <点开提示 内容="关掉后：最优动作即使让分数变差或不变也照样应用，一直跑到轮数上限。「先减根变差、后面加根吃回来」只有这样才能走通。没有可执行动作时仍会停。">
            <span style={{ opacity: 自动停止 ? 1 : 0.4 }}>自动停止</span>
          </点开提示>
        </Flex>
        <Flex gap={6} align="center">
          每隔
          <数字框
            min={0}
            max={Number.MAX_SAFE_INTEGER}
            值={重建间隔}
            设值={设重建间隔}
            回填={10}
          />
          <点开提示 内容="流程（N=2 时）：建，1，2，建，3，4，建…重码组挖掘按当前映射重排；字频范围／字内部件复用初次名单。0 = 不重建。">
            轮重建一次加根池
          </点开提示>
        </Flex>
      </Flex>
      <Flex gap={16} align="center" wrap="wrap" className="mt-2!">
        <Flex gap={6} align="center">
          <Switch size="small" checked={允许加根} onChange={设允许加根} />
          <span style={{ opacity: 允许加根 ? 1 : 0.4 }}>加根</span>
          <点开提示 内容="每轮同时应用改善最大的前 K 个加根动作（按各自单独收益排），组合后整体合评——根之间互相影响时以合评分为准。1 = 经典单步贪心。">
            <span style={{ opacity: 允许加根 ? 1 : 0.4 }}>加根数</span>
          </点开提示>
          <数字框
            min={1}
            max={Number.MAX_SAFE_INTEGER}
            值={加根数}
            设值={设加根数}
            回填={1}
          />
          <点开提示 内容="按根名称匹配的正则，匹配到的根才允许进加根池；留空=全部可加。如 ^鹤声- 只加声母类元素。">
            <span style={{ opacity: 允许加根 ? 1 : 0.4 }}>加根范围</span>
          </点开提示>
          <失焦输入框
            className="w-40! text-center"
            placeholder="正则，留空=全部"
            值={加根范围文本}
            设值={设加根范围文本}
          />
        </Flex>
        <Flex gap={6} align="center">
          <Switch size="small" checked={允许减根} onChange={设允许减根} />
          <span style={{ opacity: 允许减根 ? 1 : 0.4 }}>减根</span>
          <点开提示 内容="每轮一起删掉收益最好的前 K 个根——删了分数一点不动的那些也算（它们单看是 0 收益，正是要攒成一批删的），连带删掉的别名一起算；合并后整体合评，不比现在差、也不比只删一个差才采用，否则退回只删一个。">
            <span style={{ opacity: 允许减根 ? 1 : 0.4 }}>减根数</span>
          </点开提示>
          <数字框
            min={1}
            max={Number.MAX_SAFE_INTEGER}
            值={减根数}
            设值={设减根数}
            回填={1}
          />
          <点开提示 内容="按根名称匹配的正则，匹配到的才允许删。如 ^鹤声- 只删声母类元素。">
            <span style={{ opacity: 允许减根 ? 1 : 0.4 }}>减根范围</span>
          </点开提示>
          <失焦输入框
            className="w-40! text-center"
            placeholder="正则，留空=全部"
            值={减根范围文本}
            设值={设减根范围文本}
          />
        </Flex>
      </Flex>
      <Flex gap={16} align="center" className="mt-6!">
        <Button type="primary" onClick={开始} loading={运行中}>
          开始搜索
        </Button>
        <Button danger onClick={停止} disabled={!运行中}>
          停止
        </Button>
        {错误 && (
          <Typography.Text type="danger">{富文本(错误)}</Typography.Text>
        )}
      </Flex>
      {(可加根为空文案 || 顶部失败.length > 0) && (
        <Alert
          className="mt-2!"
          type="warning"
          showIcon
          message={
            <div>
              {可加根为空文案 && <div>{可加根为空文案}</div>}
              {顶部失败.map((t, i) => (
                <div key={i}>{富文本(t)}</div>
              ))}
            </div>
          }
        />
      )}
      {(运行中 || 阶段) && (
        <Alert
          className="mt-2!"
          type={运行中 ? "info" : 结果 ? "success" : "warning"}
          showIcon={!!错误}
          // 运行中固定最小高度：进度每轮会置 null、阶段文字长短不一，若不固定高度蓝框会来回跳，影响看轨迹
          style={运行中 ? { minHeight: 104 } : undefined}
          message={
            <div
              style={{
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {运行中 ? 富文本(阶段 || "搜索中……") : 富文本(阶段)}
            </div>
          }
          description={
            // 运行中恒定渲染（无进度时占位），保证蓝框高度不随进度有无而变
            运行中 ? (
              <>
                <Progress
                  className="无过渡进度条"
                  percent={
                    进度
                      ? Math.round((进度.已评 / Math.max(进度.总数, 1)) * 100)
                      : 0
                  }
                  size="small"
                />
                <Typography.Text
                  type="secondary"
                  style={{
                    display: "block",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {进度 ? (
                    <>
                      本轮已评 {进度.已评}/{进度.总数}，当前最优{" "}
                      {富文本(进度.最优)}（
                      {进度.变化 != null && Number.isFinite(进度.变化) && (
                        <Typography.Text
                          type={
                            进度.变化 < 0
                              ? "success"
                              : 进度.变化 > 0
                                ? "danger"
                                : undefined
                          }
                          style={{ fontSize: "inherit" }}
                        >
                          {进度.变化 > 0 ? "+" : ""}
                          {Math.round(进度.变化 * 100) / 100}，{" "}
                        </Typography.Text>
                      )}
                      {Number.isFinite(进度.最优分)
                        ? Math.round(进度.最优分 * 100) / 100
                        : "∞"}
                      ）
                    </>
                  ) : (
                    "\u00A0"
                  )}
                </Typography.Text>
              </>
            ) : undefined
          }
        />
      )}
      {(轮日志.length > 0 || 尾部失败.length > 0) && (
        <div className="mt-2 rounded p-2 bg-gray-50">
          <Flex align="center" justify="space-between">
            <Typography.Text strong>搜索轨迹</Typography.Text>
            <Popover
              trigger="click"
              placement="bottomRight"
              content={
                <div style={{ width: 240 }}>
                  <Flex align="center" justify="space-between" className="mb-1">
                    <Typography.Text strong>列展示</Typography.Text>
                    <Typography.Link onClick={() => 设轨迹列(初始轨迹列)}>
                      重置
                    </Typography.Link>
                  </Flex>
                  {轨迹列定义.map((c) => (
                    <div
                      key={c.键}
                      className="flex items-center gap-2 leading-6"
                    >
                      <Checkbox
                        checked={!!轨迹列[c.键]}
                        onChange={(e) =>
                          设轨迹列((x) => ({ ...x, [c.键]: e.target.checked }))
                        }
                      />
                      <点开提示 内容={c.说明}>{c.名}</点开提示>
                    </div>
                  ))}
                </div>
              }
            >
              <Typography.Link>列展示</Typography.Link>
            </Popover>
          </Flex>
          {/* 轨迹不封顶：日志多少就多高，靠整页那一个滚动条看，不再套一层内部滚轮 */}
          <div>
            {轮日志.map((r, i) => (
              <div key={i}>
                {/* 这一轮判死的预置归并：写在轮号行**之前**——判死发生在该轮算动作之前，位置即时间顺序 */}
                {轮内失败[i]!.map((t, j) => (
                  <div key={`败${j}`} className="text-xs leading-5">
                    <Typography.Text type="warning">
                      {富文本(t)}
                    </Typography.Text>
                  </div>
                ))}
                {(() => {
                  const 段: ReactNode[] = [];
                  const 推 = (键: string, 节点: ReactNode) => {
                    if (段.length)
                      段.push(
                        <span key={`分${键}`} className="opacity-40">
                          {" · "}
                        </span>,
                      );
                    段.push(<span key={键}>{节点}</span>);
                  };
                  // 轮号：和改列之前一模一样——正文大小、正常颜色，后面跟一个空格再是动作标签
                  // （2026-11-17 用户："第x轮的样式你改了吗，怎么看起来不一样了"：
                  //   之前错加了 text-xs / opacity-70，把它做小了；这里不挂任何样式类）
                  段.push(
                    <span key="轮号">
                      {r.轮 === 0 ? "第0轮" : `第${r.轮}轮`}{" "}
                    </span>,
                  );
                  // 动作里可能带 `\n` 的多段（第 0 轮的「处理 / 待生效」、中途踢根后并进来的「归并处理」）。
                  // 拆成独立的小框并排显示（2026-11-27 用户：塞进一个框里太挤）：
                  // 「预置归并…」那几段各给一个蓝框（与第 0 轮同一外观），剩下的加减根动作照旧红/绿框。
                  if (轨迹列.动作) {
                    const 部分 = r.动作.split("\n").filter((t) => t !== "");
                    let 已画 = 0;
                    for (const t of 部分) {
                      if (!t.startsWith("预置归并")) continue;
                      已画++;
                      段.push(
                        <Tag
                          key={`归并${已画}`}
                          // 「待生效」= 还没动方案，用灰框；「处理」= 已经按归并改了方案，用蓝框
                          color={
                            t.startsWith("预置归并待生效") ? "default" : "blue"
                          }
                          style={{ whiteSpace: "pre-line" }}
                        >
                          {富文本(t)}
                        </Tag>,
                      );
                    }
                    const 动作文本 = 部分
                      .filter((t) => !t.startsWith("预置归并"))
                      .join("\n");
                    if (动作文本)
                      段.push(
                        <Tag
                          key="动作"
                          // 万一还带换行（多段动作），别被 antd 的 nowrap 吃掉
                          style={{ whiteSpace: "pre-line", height: "auto" }}
                          color={
                            r.轮 === 0
                              ? "blue"
                              : 动作文本.startsWith("-")
                                ? "red"
                                : "green"
                          }
                        >
                          {富文本(动作文本)}
                        </Tag>,
                      );
                  }
                  // 前分与分数都开时并成「前分 → 分数」一段（箭头本身就是这两个数的关系，
                  // 拆成两段中间再插个 · 反而读不出谁到谁）；只开一个时各显示各的。
                  if (轨迹列.前分 && 轨迹列.分数)
                    推(
                      "分数",
                      <>
                        {r.前分} → {r.分数}
                      </>,
                    );
                  else {
                    if (轨迹列.前分) 推("前分", r.前分);
                    if (轨迹列.分数) 推("分数", r.分数);
                  }
                  if (轨迹列.变化)
                    推(
                      "变化",
                      // 绿减红加，0 = 没变好也不坏 → 无色（与差异分析那边同一口径）
                      <Typography.Text
                        type={
                          r.变化 < 0
                            ? "success"
                            : r.变化 > 0
                              ? "danger"
                              : undefined
                        }
                      >
                        {r.变化 > 0 ? "+" : ""}
                        {r.变化}
                      </Typography.Text>,
                    );
                  // 榜单名次：挖39 / 频12 / 部88 / 手3 / 归（归并没有名次）/ —（不在任何榜里）
                  if (轨迹列.名次 && r.加根名次?.length)
                    推(
                      "名次",
                      r.加根名次
                        .map((x) => `${x.榜 === "—" ? "" : x.榜}${x.位 ?? ""}`)
                        .join("、"),
                    );
                  if (轨迹列.根数) 推("根数", `根 ${r.根数}`);
                  if (轨迹列.动作数) 推("动作数", `${r.动作数} 动作`);
                  if (轨迹列.耗时) 推("耗时", `${r.耗时.toFixed(1)}s`);
                  return <div>{段}</div>;
                })()}
                {r.单加明细 && (
                  <div className="ml-2 text-xs text-gray-500 leading-5">
                    {r.单加明细.map((x) => (
                      <div key={x.描述}>
                        {富文本(x.描述)} {r.多删 ? "单删" : "单加"}预期{" "}
                        {x.预期变化 > 0 ? "+" : ""}
                        {x.预期变化}
                      </div>
                    ))}
                    <div>
                      合评 {r.变化 > 0 ? "+" : ""}
                      {r.变化}（{r.多删 ? "单删" : "单加"}
                      之和≠合评：根间相互作用）
                    </div>
                  </div>
                )}
              </div>
            ))}
            {/* 判死后当轮就收敛、那一轮的行根本没生成 → 落在轨迹末尾兜底，不能吞掉 */}
            {尾部失败.map((t, j) => (
              <div key={`尾${j}`} className="text-xs leading-5">
                <Typography.Text type="warning">{富文本(t)}</Typography.Text>
              </div>
            ))}
          </div>
        </div>
      )}
      {结果 && (
        <div className="mt-2 rounded p-2 bg-gray-50">
          <Typography.Text strong>
            最终总分 {结果.总分}（{(() => {
              // 相对「初态」的净变化：真初态 = 第零步（预置归并处理）的前分；无预置归并时第一个搜索轮的前分即初态。
              // 红=变差(+)、绿=变好(−)，带 +/- 号，与搜索轨迹同一套颜色；|净| < 0.005 按显示精度记 0。
              const 初态 = 结果.轮日志[0]?.前分 ?? 结果.总分;
              const 净 = 结果.总分 - 初态;
              if (Math.abs(净) < 0.005) return "0";
              return (
                <Typography.Text
                  type={净 < 0 ? "success" : "danger"}
                  style={{ fontSize: "inherit" }}
                >
                  {净 > 0 ? "+" : ""}
                  {Math.round(净 * 100) / 100}
                </Typography.Text>
              );
            })()}，{结果.收敛 ? "已收敛" : "未收敛"}，共{" "}
            {结果.轮日志.filter((r) => r.轮 !== 0).length} 轮）
          </Typography.Text>
          {/* 起始分对账（2026-11-13）：把「这个总分是怎么来的」摊开——每张表 权重×值、根数罚分、合计。
              只说一个孤零零的总分，出问题时没法判断是表值变了、权重变了，还是聚合错了。 */}
          {结果.评分构成 && (
            <Typography.Text type="secondary" className="mt-1 block text-xs!">
              起始分构成：
              {结果.评分构成.表
                .map((t) => `${t.名} ${Math.round(t.值 * 100) / 100}×${t.权重}`)
                .join(" + ")}
              {" + "}根数罚分 {Math.round(结果.评分构成.罚分 * 100) / 100}（根{" "}
              {结果.评分构成.根数}）={" "}
              {Math.round(结果.评分构成.合计 * 100) / 100}
            </Typography.Text>
          )}
          {结果.收敛 && 结果.轮日志.filter((r) => r.轮 !== 0).length === 0 && (
            <Typography.Text type="secondary" className="mt-1 block">
              无可改进的动作
            </Typography.Text>
          )}
          <div className="mt-1">
            {新增根.length > 0 && (
              <div>
                新增根：
                {新增根.map((k) => (
                  <Tag key={k} color="green">
                    {富文本(
                      Array.isArray(生效mapping?.[k])
                        ? `+${根安排描述(k, 生效mapping[k])}`
                        : `+${k}`,
                    )}
                  </Tag>
                ))}
              </div>
            )}
            {移除根.length > 0 && (
              <div>
                移除根：
                {移除根.map((k) => (
                  <Tag key={k} color="red">
                    {富文本(`−${k}`)}
                  </Tag>
                ))}
                {连带删除别名.length > 0 && (
                  <Typography.Text type="secondary" className="ml-2">
                    连带删除别名 {连带删除别名.length} 个：
                    {富文本(连带删除别名.join("、"))}
                  </Typography.Text>
                )}
              </div>
            )}
            {安排调整.length > 0 && (
              <div>
                安排调整：
                {安排调整.map((k) => (
                  <Tag key={k} color="orange">
                    {富文本(根安排描述(k, 生效mapping![k]))}
                  </Tag>
                ))}
                <Typography.Text type="secondary" className="ml-2">
                  （预置归并/自动归并生效后的安排）
                </Typography.Text>
              </div>
            )}
            <Typography.Text type="secondary">
              最终直设根 {结果直设根.length} 个
            </Typography.Text>
          </div>
          <Button
            type="primary"
            className="mt-2!"
            onClick={应用}
            disabled={无变化}
            title={无变化 ? "相对当前方案无变化" : undefined}
          >
            应用到方案
          </Button>
        </div>
      )}
      {/* 底部留白：跑搜索时轨迹/结果在下方，留一段空区才能把它们滚到视口上方一眼看到 */}
      <div style={{ height: "60vh" }} aria-hidden />
    </>
  );
}

export default function RootAdditionAnalyzer() {
  const [页签, 设页签] = useState("手动");
  return (
    <>
      <Typography.Title level={2}>智能选根</Typography.Title>
      <Tabs
        activeKey={页签}
        onChange={设页签}
        items={[
          { key: "手动", label: "手动分析", children: <手动分析面板 /> },
          {
            key: "智能",
            label: "自动搜索",
            children: <智能选根面板 />,
          },
          { key: "评分表", label: "评分表", children: <评分表面板 /> },
        ]}
      />
    </>
  );
}
