import DeleteOutlined from "@ant-design/icons/DeleteOutlined";
import StopOutlined from "@ant-design/icons/StopOutlined";
import {
  Alert,
  Button,
  Checkbox,
  Divider,
  Flex,
  Input,
  List,
  notification,
  Popconfirm,
  Popover,
  Select,
  Typography,
} from "antd";
import {
  type 元素,
  可打印字符列表,
  字符,
  type 强类型安排描述,
  type 强类型广义安排,
  type 强类型非归并安排,
  type 强类型非空安排,
  拼音元素,
  是强类型归并,
  是部件,
  读取表格,
  默认分类器,
} from "hanzi-chai";
import { sortBy } from "lodash-es";
import {
  type ComponentProps,
  createContext,
  Fragment,
  memo,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  useAtom,
  useAtomValue,
  useAtomValueUnwrapped,
  useMapAddAtom,
  useMapRemoveAtom,
  useSetAtom,
  全部合法元素原子,
  字库原子,
  字根显示顺序原子,
  字母表原子,
  强类型决策与决策空间原子,
  强类型决策原子,
  强类型决策空间原子,
  强类型线性化决策原子,
  可拖拽原子,
  当前元素原子,
  方案序列号原子,
  编码类型原子,
  选重色原子,
  显示决策原子,
  显示决策图原子,
  显示决策空间原子,
  显示翻转决策原子,
  显示冻结顺序原子,
} from "~/atoms";
import { 选重淡色 } from "~/selection";
import { exportTSV } from "~/utils";
import { 刚拖完, 池拖拽入口, 记拖完 } from "./dragBridge";
import {
  ElementInsightsButtons,
  ElementInsightsDialog,
  type 洞察类型,
} from "./ElementInsights";
import { ElementGroupingDialog } from "./ElementGrouping";
import SelectionInsightMenu from "./SelectionInsight";
import Item from "./Item";
import MappingSpace, { RulesForm } from "./MappingSpace";
import {
  BoxedElementWithTooltip,
  CodePositionDisplay,
  DeleteButton,
  ElementDisplay,
  Uploader,
} from "./Utils";
import ValueEditor from "./Value";

export const ElementDetail = ({
  element,
  onClose,
}: {
  element: 元素;
  onClose: () => void;
}) => {
  const addMapping = useMapAddAtom(强类型决策原子);
  const removeMapping = useMapRemoveAtom(强类型决策原子);
  const mapping = useAtomValueUnwrapped(显示决策原子);
  const 决策图 = useAtomValueUnwrapped(显示决策图原子);
  const affiliates = 决策图.获取被归并元素(element);
  const alphabet = useAtomValue(字母表原子);
  const { 笔画列表 } = useAtomValueUnwrapped(全部合法元素原子);
  const keys = mapping.get(element)!;

  // 将修改先保存在本地，而非立即触发 addMapping。
  // 如此，用户可以调整多个编码而不会每次都刷新字根表
  const [currentValue, setCurrentValue] = useState<强类型非空安排>(keys);
  const [otherValue, setOtherValue] = useState<强类型非空安排>(
    是强类型归并(keys) ? alphabet[0]! : { element: 笔画列表[0]! },
  );

  // 只有在用户点击「确定」时才更新字根表
  const handleConfirm = () => {
    if (currentValue === null) {
      if (affiliates.length === 0) {
        removeMapping(element);
        onClose();
      } else {
        notification.error({ message: "无法删除有归并关系的元素" });
      }
    } else {
      addMapping(element, currentValue);
      onClose();
    }
  };

  const handleDelete = () => {
    const referenced: 元素[] = [];
    for (const [k, v] of mapping) {
      if (是强类型归并(v)) {
        if (v.element === element) referenced.push(k);
      } else if (Array.isArray(v)) {
        if (v.some((x) => typeof x === "object" && x.element === element))
          referenced.push(k);
      }
    }
    if (referenced.length === 0) {
      removeMapping(element);
      onClose();
    } else {
      notification.error({
        message: (
          <span>
            无法删除元素，因为元素被其他元素引用：
            {referenced.map((x) => (
              <ElementDisplay key={x.获取名称()} element={x} />
            ))}
          </span>
        ),
      });
    }
  };

  if (!element) return null;

  return (
    <Flex vertical gap="middle">
      <Flex gap="small" align="center">
        <BoxedElementWithTooltip element={element} />
        <ValueEditor
          value={currentValue}
          onChange={(newValue) => {
            setCurrentValue(newValue as 强类型非空安排);
          }}
          isCurrent
        />
        <Button onClick={handleConfirm}>确定</Button>
        <DeleteButton onClick={handleDelete} disabled={affiliates.length > 0} />
      </Flex>
      <Flex align="center" gap="small">
        或改为：
        <ValueEditor
          value={otherValue}
          onChange={(newValue) => {
            setOtherValue(newValue as 强类型非空安排);
          }}
          isCurrent
        />
        <Button
          onClick={() => {
            addMapping(element, otherValue);
            onClose();
          }}
        >
          确定
        </Button>
      </Flex>
      <Divider size="small" />
      <RulesForm element={element} />
    </Flex>
  );
};

export const ElementLabelWrapper = ({
  $shouldHighlight,
  className,
  ...props
}: { $shouldHighlight: boolean } & ComponentProps<"span">) => (
  <span
    className={`items-baseline cursor-pointer leading-none py-2 px-0 rounded-sm hover:bg-[#ddd] ${
      $shouldHighlight
        ? "bg-[#91caff] [outline:3px_solid_#1677ff]!"
        : "bg-transparent outline-none"
    } ${className ?? ""}`}
    {...props}
  />
);

/** 按键行的节点 id 前缀，放大镜克隆时靠它区分行。 */
const 行落点前缀 = "行:";

/**
 * 字根不靠颜色分层级：三级起在字根下方标一个小数字，四级标 4、五级标 5……
 * 一级、二级不标。「添加禁用」的整个字根（含角标）压一档淡墨。
 */
const 墨色 = "#2b2b2b";
const 淡墨 = "#959595";

/** 吸附点最多算到第几层，再深也不过多给一个「下一级」。 */
const 最深层级 = 10;

/** 字根下面的层级角标：三级起标数字，一级、二级不标。 */
const 层级角标 = (级: number) => {
  const 层 = Math.max(1, Math.trunc(级));
  return 层 >= 3 ? String(层) : "";
};

/**
 * 展平后的一项：一个标签在整张字根表里的位置。
 * 拖拽的起点、落点都从「名称 → 这一项」的表里查，避免靠 DOM 反推。
 */
interface 扁平项 {
  元素: 元素;
  /** 它现在是第几层：1 = 一级字根 */
  级: number;
  /** 所在按键行；AdjustableElementGroup 自己不知道行，填 ""，由 MappingRow 补上 */
  行: string;
  /** 自己所属的组头（一级字根） */
  组: 元素;
  /** 直接父字根；一级字根没有 */
  父?: 元素;
  /** 从一级字根到父字根的祖先链 */
  祖: 元素[];
  /** 是不是同层里的最后一个 */
  末位: boolean;
  /** 直接子字根 */
  子: 元素[];
  /**
   * 整棵子树（自己 + 全部下级，父在子前），级是相对自己的层数。
   * 拖谁就搬走谁这一整串——下级跟着走，不会留在原地。
   */
  树: { 元素: 元素; 级: number }[];
  /** 一级字根带着的安排，用来画拖动时跟随鼠标的那一份、以及换首键 */
  安排?: 强类型非归并安排;
}

type 归并查询 = {
  获取被归并元素: (元素: 元素) => { from: 元素; to: 元素 }[];
};

/** 把一组字根按「父 → 子」先序展平，带上层级、祖先链和整棵子树。 */
function 展平组(
  根: 元素,
  行: string,
  安排: 强类型非归并安排,
  末位: boolean,
  决策图: 归并查询,
  组顺序: Record<string, string[]>,
): 扁平项[] {
  const 子表 = new Map<string, 元素[]>();
  for (const { from, to } of 决策图.获取被归并元素(根)) {
    const 键 = to.获取名称();
    const 列 = 子表.get(键);
    if (列) 列.push(from);
    else 子表.set(键, [from]);
  }
  const 结果: 扁平项[] = [];
  const 已访 = new Set<string>();
  const 走访 = (
    节点: 元素,
    级: number,
    父: 元素 | undefined,
    祖: 元素[],
    是不是末位: boolean,
  ) => {
    const 名 = 节点.获取名称();
    // 配置万一有环，别把页面转死
    if (已访.has(名)) return;
    已访.add(名);
    const 孩子 = 按顺序排列(
      (子表.get(名) ?? [])
        .filter((x) => !已访.has(x.获取名称()))
        .map((x) => ({ 元素: x })),
      组顺序[名],
    ).map((x) => x.元素);
    结果.push({
      元素: 节点,
      级,
      行,
      组: 根,
      父,
      祖,
      末位: 是不是末位,
      子: 孩子,
      树: [],
      ...(级 === 1 ? { 安排 } : {}),
    });
    for (const [i, 孩] of 孩子.entries()) {
      走访(孩, 级 + 1, 节点, [...祖, 节点], i === 孩子.length - 1);
    }
  };
  走访(根, 1, undefined, [], 末位);
  // 先序展开后，后代紧跟在祖先后面，所以从下一项往后取「祖里含自己」的那些就是整棵子树
  return 结果.map((项, i) => {
    const 树 = [{ 元素: 项.元素, 级: 1 }];
    for (let j = i + 1; j < 结果.length; j++) {
      const 后 = 结果[j]!;
      if (!后.祖.includes(项.元素)) break;
      树.push({ 元素: 后.元素, 级: 后.级 - 项.级 + 1 });
    }
    return { ...项, 树 };
  });
}

/** 松手后要做的事，和吸附点/描边显示的内容出自同一个判断。 */
type 落点动作 =
  | { 类型: "根"; 行: string; 前: string | null }
  | { 类型: "子"; 父: 元素; 前: string | null };

/**
 * 这一拖带走的东西，两种：
 * - 项：一个字根，连它下面整棵子树一起搬（含左侧元素池里还没上键的元素）；
 * - 行：拖行首字母时，这一行的一级字根整组搬。
 * 落点判定两者一样，只有「搬走的是什么」不同。
 */
type 拖载 =
  | { 类型: "项"; 项: 扁平项; 名们: ReadonlySet<string> }
  | { 类型: "行"; 行: string; 根们: 元素[]; 名们: ReadonlySet<string> };

interface 落点解析 {
  禁用: boolean;
  级: number;
  动作?: 落点动作;
  /** 落点会排在谁后面（null = 排到最前） */
  前名?: string | null;
  /** 会成为新父字根的那个标签（一级字根没有） */
  父?: 元素;
  /** 压住的是第几个吸附点：0 上、1 中、2 下，-1 表示空白处 */
  点?: number;
}

/**
 * 左侧元素池在 Mapping 组件外面（同一个页面里的兄弟节点），拿不到拖拽上下文，
 * 拖拽入口就用一个模块级变量递过去：Mapping 挂载时填上，卸载时清空。
 */

/**
 * 正在搬走的那一棵子树（自己 + 所有下级）的名字。
 * 它们会一起落地，所以拖动时一起变淡，让人看得见「搬的是一整串」。
 */
const 拖动子树上下文 = createContext<ReadonlySet<string> | null>(null);

const 按顺序排列 = <T extends { 元素: 元素 }>(
  列表: T[],
  名单: string[] | undefined,
): T[] => {
  if (!名单?.length) return 列表;
  const 位置 = new Map(名单.map((名称, i) => [名称, i]));
  // 名单里没有的（新加的字根）排在最后，彼此保持原来的先后
  return [...列表].sort(
    (a, b) =>
      (位置.get(a.元素.获取名称()) ?? Number.MAX_SAFE_INTEGER) -
      (位置.get(b.元素.获取名称()) ?? Number.MAX_SAFE_INTEGER),
  );
};

/** 「首字母-q」「韵母-e」这类元素是跟字母本身绑死的，不能跟着字根换到别的键上。 */
const 是拼音元素 = (元素对象: 元素) => 元素对象 instanceof 拼音元素;

/** 元素页把「按住字根开始拖」的入口从这里传下去；别的页面没有入口，就不响应拖拽。 */
const 开始拖拽上下文 = createContext<
  ((名: string, 事件: PointerEvent) => void) | null
>(null);

/** 行首字母也能拖：拖的是「这一整行的字根」。 */
const 开始拖行上下文 = createContext<
  ((行: string, 事件: PointerEvent) => void) | null
>(null);

/**
 * 把一个标签包成可拖拽的：按下后移动超过 5px 才算拖，单点仍然交给外面的弹窗。
 * 真正的拖拽逻辑都在 MappingComponent 里，这里只负责告诉它「按下了谁」。
 */
const DraggableLabel = ({
  名,
  级,
  行,
  children,
}: {
  名: string;
  级: number;
  行: string;
  children: ReactNode;
}) => {
  const 开始拖 = useContext(开始拖拽上下文);
  // 别处的字根被拖动时，自己若在它那一串下面，也跟着变淡（会被一起搬走）
  const 正在搬 = useContext(拖动子树上下文);
  const 一起走 = 正在搬?.has(名) ?? false;
  return (
    <span
      data-名={名}
      data-级={级}
      data-行={行}
      data-根={级 === 1 ? "1" : "0"}
      onPointerDown={
        开始拖
          ? (event) => {
              if (event.button !== 0) return;
              开始拖(名, event.nativeEvent);
            }
          : undefined
      }
      style={{
        display: "inline-flex",
        alignItems: "baseline",
        touchAction: "none",
        userSelect: "none",
        borderRadius: 2,
        opacity: 一起走 ? 0.35 : undefined,
      }}
    >
      {children}
    </span>
  );
};

/** 每行的每个标签怎么包：元素页包成可拖拽，其它页面原样输出。 */
type 包裹器 = (参数: {
  名: string;
  级: number;
  children: ReactNode;
}) => ReactNode;

const 原样包裹: 包裹器 = ({ children }) => <>{children}</>;


export const AdjustableElementGroup = ({
  element,
  value,
  displayMode,
  末位 = true,
  包裹 = 原样包裹,
}: {
  element: 元素;
  value: 强类型非归并安排;
  displayMode?: boolean;
  /** 这一组在本行里是不是最后一组：只有最后一组的落点才有分层歧义 */
  末位?: boolean;
  /** 元素页用它把每个标签包成可拖拽的；其它页面用默认的原样输出 */
  包裹?: 包裹器;
}) => {
  const 决策图 = useAtomValueUnwrapped(显示决策图原子);
  const 顺序 = useAtomValue(显示冻结顺序原子);
  const 字库 = useAtomValue(字库原子);
  const currentElement = useAtomValue(当前元素原子);
  const 选重色表 = useAtomValue(选重色原子);
  const mappingSpace = useAtomValueUnwrapped(显示决策空间原子);
  const isOptional = (e: 元素) =>
    mappingSpace.get(e)?.some((x) => x.value === null) ?? false;
  const rest = value.slice(1);
  const [弹窗, set弹窗] = useState<元素 | null>(null);
  /** 「选重 / 手感 / 预测」弹窗；只在点按钮时才置上，平时不计算。 */
  const [洞察, set洞察] = useState<{ 元素: 元素; 类型: 洞察类型 } | null>(
    null,
  );
  /** 「组字」弹窗：列出用到这个字根的字。 */
  const [组字元素, set组字元素] = useState<元素 | null>(null);

  /** 私用区里没有图形的字符画不出东西，别给它们留一个孤零零的数字。 */
  const 有字形 = (e: 元素) =>
    !(e instanceof 字符 && e.是私用区() && !字库.查询字符的字形(e)?.length);

  /**
   * 把这一组按「父 → 子」展平成一串，每项带上自己的层级与祖先链。
   * 归并可以套很多层，展平后按先后画出来，层级靠字下角的角标和字号区分。
   * 行号这里不知道，交给 MappingRow 补。
   */
  const 扁平 = useMemo(
    () => 展平组(element, "", value, 末位, 决策图, 顺序.组),
    [决策图, element, value, 顺序.组, 末位],
  );

  return (
    <>
      <Flex align="center">
      {扁平.map((项) => {
        const 禁用 = isOptional(项.元素);
        const 透视色 = 选重色表.get(项.元素.获取名称());
        const 色 = 透视色
          ? 禁用
            ? 选重淡色(透视色)
            : 透视色
          : 禁用
            ? 淡墨
            : 墨色;
        // 名字是空的元素画不出字形，别给它留一个孤零零的数字
        const 标 =
          displayMode || !有字形(项.元素) ? "" : 层级角标(项.级);
        const 名 = 项.元素.获取名称();
        return (
          <Fragment key={名}>
            {包裹({
              名,
              级: 项.级,
              children: (
                <Popover
                  title={
                    <Flex
                      gap="small"
                      align="center"
                      justify="space-between"
                      style={{ width: "100%", paddingRight: 6 }}
                    >
                      <span>编辑决策</span>
                      {!displayMode && (
                        <ElementInsightsButtons
                          onOpen={(类型) => set洞察({ 元素: 项.元素, 类型 })}
                          onGroup={() => set组字元素(项.元素)}
                        />
                      )}
                    </Flex>
                  }
                  trigger="click"
                  open={弹窗 === 项.元素}
                  onOpenChange={(open) => {
                    if (open && 刚拖完()) return;
                    set弹窗(open ? 项.元素 : null);
                  }}
                  content={
                    <ElementDetail
                      element={项.元素}
                      onClose={() => set弹窗(null)}
                    />
                  }
                >
                  <ElementLabelWrapper
                    $shouldHighlight={项.元素 === currentElement}
                    className={项.级 > 1 ? "text-[0.85em]" : undefined}
                    style={{ position: "relative" }}
                  >
                    <ElementDisplay
                      element={项.元素}
                      hideTypeNames={displayMode}
                      style={displayMode ? undefined : { color: 色 }}
                    />
                    {标 !== "" && (
                      <span
                        style={{
                          position: "absolute",
                          left: "50%",
                          bottom: 0,
                          transform: "translateX(-50%)",
                          fontSize: 8,
                          lineHeight: "8px",
                          color: 色,
                          pointerEvents: "none",
                        }}
                      >
                        {标}
                      </span>
                    )}
                  </ElementLabelWrapper>
                </Popover>
              ),
            })}
          </Fragment>
        );
      })}
      {
        /* 第二码及之后的编码 */ rest.length > 0 && (
          <span className="text-[0.85em] pl-0.5 flex items-baseline">
            {typeof rest === "string"
              ? rest
              : rest.map((x, i) => {
                  return <CodePositionDisplay key={i} element={x} />;
                })}
          </span>
        )
      }
      </Flex>
      {洞察 && (
        <ElementInsightsDialog
          key={洞察.元素.获取名称()}
          element={洞察.元素}
          类型={洞察.类型}
          onClose={() => set洞察(null)}
        />
      )}
      {组字元素 && (
        <ElementGroupingDialog
          key={组字元素.获取名称()}
          element={组字元素}
          onClose={() => set组字元素(null)}
        />
      )}
    </>
  );
};

interface ImportResult {
  success: number;
  unknownKeys: string[];
  unknownValues: string[];
}

const ImportResultAlert = ({
  success,
  unknownKeys,
  unknownValues,
}: ImportResult) => {
  const successFeedback = `${success} 个字根已导入。`;
  const unknownKeysFeedback = `${
    unknownKeys.length
  } 个字根无法被系统识别：${unknownKeys.join("、")}。`;
  const unknownValuesFeedback = `${
    unknownValues.length
  } 个字根的键位无法被系统识别：${unknownValues.join(", ")}。`;
  return (
    <Alert
      showIcon
      closable
      type="warning"
      message="导入完成"
      description={
        <>
          <p>{successFeedback}</p>
          {unknownKeys.length > 0 && <p>{unknownKeysFeedback}</p>}
          {unknownValues.length > 0 && <p>{unknownValuesFeedback}</p>}
        </>
      }
    />
  );
};

const MappingUploader = ({
  setImportResult,
}: {
  setImportResult: (a: any) => void;
}) => {
  const repertoire = useAtomValue(字库原子);
  const mapping = useAtomValueUnwrapped(强类型决策原子);
  const setMapping = useSetAtom(强类型决策原子);
  const mappingType = useAtomValue(编码类型原子);
  const alphabet = useAtomValue(字母表原子);
  return (
    <Uploader
      action={(result) => {
        const record = new Map<元素, string>();
        const tsv = 读取表格(result);
        const unknownKeys: string[] = [];
        const unknownValues: string[] = [];
        for (const line of tsv) {
          const [key, value] = line;
          if (key === undefined || value === undefined) continue;
          const ch = repertoire.校验字符(key)?.character;
          if (!ch) {
            unknownKeys.push(key);
            continue;
          }
          const glyphs = repertoire.查询字符的字形(ch);
          if (glyphs === undefined || ch.是私用区()) {
            unknownKeys.push(key);
            continue;
          }
          let isSingleStroke = false;
          for (const glyph of glyphs) {
            if (是部件(glyph) && glyph.获取笔画序列(默认分类器).length === 1) {
              unknownKeys.push(key);
              isSingleStroke = true;
              break;
            }
          }
          if (isSingleStroke) continue;
          if (Array.from(value).some((x) => !alphabet.includes(x))) {
            unknownValues.push(key);
            continue;
          }
          record.set(ch, value.slice(0, mappingType));
        }
        setMapping(new Map([...mapping, ...record]));
        setImportResult({
          success: record.size,
          unknownKeys,
          unknownValues,
        });
      }}
      text="导入键盘映射"
      type=".txt"
    />
  );
};

const MappingExporter = () => {
  const flatMapping = useAtomValueUnwrapped(强类型线性化决策原子);
  return (
    <Button
      onClick={() =>
        exportTSV(
          [...flatMapping].map(([k, v]) => [k.获取名称(), v]),
          "键盘映射.txt",
        )
      }
    >
      导出键盘映射
    </Button>
  );
};

const PUAExporter = () => {
  const mapping = useAtomValueUnwrapped(强类型决策原子);
  return (
    <Button
      onClick={() => {
        const 私用区字符列表 = [...mapping.keys()].filter(
          (x) => x instanceof 字符 && x.是私用区(),
        ) as 字符[];
        私用区字符列表.sort((a, b) => a.toNumber() - b.toNumber());
        const tsv: string[][] = [];
        for (const 字符 of 私用区字符列表) {
          tsv.push([字符.获取名称(), 字符.十六进制()]);
        }
        exportTSV(tsv, "PUA 映射.txt");
      }}
    >
      导出 PUA 映射
    </Button>
  );
};

const LegacyPUAUpdater = () => {
  const repertoire = useAtomValue(字库原子);
  const { 决策, 决策空间 } = useAtomValueUnwrapped(强类型决策与决策空间原子);
  const setMapping = useSetAtom(强类型决策原子);
  const setMappingSpace = useSetAtom(强类型决策空间原子);

  let hasLegacyPUA = false;
  for (const key of [...决策.keys(), ...决策空间.keys()]) {
    if (key instanceof 字符 && key.是私用区()) {
      hasLegacyPUA = true;
      break;
    }
  }

  const convertElement = (element: 元素): 元素 => {
    if (element instanceof 字符 && element.是私用区()) {
      const glyphs = repertoire.查询字符的字形(element);
      if (glyphs && glyphs.length > 0) {
        return glyphs[0]!;
      }
    }
    return element;
  };
  const convertValue = (value: 强类型广义安排): 强类型广义安排 => {
    if (typeof value === "string" || value === null) {
      return value;
    } else if (是强类型归并(value)) {
      return { element: convertElement(value.element) };
    } else {
      return value.map((x) => {
        if (typeof x === "object" && x !== null && "element" in x) {
          return { ...x, element: convertElement(x.element) };
        } else {
          return x;
        }
      });
    }
  };
  if (!hasLegacyPUA) return null;
  return (
    <Flex justify="center" align="baseline" gap="small">
      <Button
        type="primary"
        onClick={() => {
          const newMapping = new Map<元素, 强类型非空安排>();
          for (const [key, value] of 决策) {
            newMapping.set(
              convertElement(key),
              convertValue(value) as 强类型非空安排,
            );
          }
          const newMappingSpace = new Map<元素, 强类型安排描述[]>();
          for (const [key, value] of 决策空间) {
            const newValue: 强类型安排描述[] = [];
            for (const desc of value) {
              newValue.push({
                ...desc,
                value: convertValue(desc.value),
                condition: desc.condition?.map((x) => ({
                  ...x,
                  element: convertElement(x.element),
                })),
              });
            }
            newMappingSpace.set(convertElement(key), newValue);
          }
          setMapping(newMapping);
          setMappingSpace(newMappingSpace);
        }}
      >
        检测到有旧版 PUA，一键迁移
      </Button>
    </Flex>
  );
};

const MappingHeader = () => {
  const [order, setOrder] = useState("");
  const [char, setChar] = useState<string | undefined>(undefined);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [mappingType, setMappingType] = useAtom(编码类型原子);
  const [alphabet, setAlphabet] = useAtom(字母表原子);
  const [可拖拽, 设可拖拽] = useAtom(可拖拽原子);
  return (
    <>
      <Flex
        justify="start"
        align="center"
        gap="small"
        wrap="wrap"
        style={{ marginBottom: 8 }}
      >
        <Typography.Title
          level={3}
          style={{ whiteSpace: "nowrap", flexShrink: 0, margin: 0 }}
        >
          键盘映射
        </Typography.Title>
        <SelectionInsightMenu />
      </Flex>
      <Flex justify="center" align="baseline" gap="small" wrap="wrap">
        编码类型：
        <Select
          value={mappingType}
          onChange={(event) => setMappingType(event)}
          options={[
            { label: "单编码", value: 1 },
            { label: "双编码", value: 2 },
            { label: "三编码", value: 3 },
            { label: "四编码", value: 4 },
          ]}
        />
        添加按键：
        <Select
          className="w-16"
          value={char}
          onChange={setChar}
          options={可打印字符列表
            .filter((x) => !alphabet.includes(x))
            .map((v) => ({
              label: v,
              value: v,
            }))}
        />
        <Button
          type="primary"
          disabled={char === undefined}
          onClick={() => setAlphabet(alphabet + char)}
        >
          添加
        </Button>
        <Popconfirm
          title="请输入排列顺序"
          description={
            <Input
              value={order}
              onChange={(event) => setOrder(event.target.value)}
            />
          }
          onConfirm={() =>
            setAlphabet(
              sortBy(Array.from(alphabet), (x) => order.indexOf(x)).join(""),
            )
          }
        >
          <Button>自定义排列顺序</Button>
        </Popconfirm>
        <Checkbox
          checked={可拖拽}
          onChange={(e) => 设可拖拽(e.target.checked)}
          style={{ whiteSpace: "nowrap" }}
        >
          可拖拽
        </Checkbox>
      </Flex>
      <Flex justify="center" align="baseline" gap="small">
        <MappingUploader setImportResult={setImportResult} />
        <MappingExporter />
        <PUAExporter />
      </Flex>
      <LegacyPUAUpdater />
      {importResult && <ImportResultAlert {...importResult} />}
    </>
  );
};

const MappingRow = memo(
  ({
    symbol,
    elements,
  }: {
    symbol: string;
    elements: { 元素: 元素; 安排: 强类型非归并安排 }[];
  }) => {
    const [alphabet, setAlphabet] = useAtom(字母表原子);
    const 顺序 = useAtomValue(显示冻结顺序原子);
    const 开始拖行 = useContext(开始拖行上下文);
    const 行顺序 = 顺序.行[symbol];
    const 排列 = useMemo(
      () => 按顺序排列(elements, 行顺序),
      [elements, 行顺序],
    );
    const 包裹 = useCallback<包裹器>(
      (参数) => <DraggableLabel 行={symbol} {...参数} />,
      [symbol],
    );
    return (
      <Flex
        id={`${行落点前缀}${symbol}`}
        data-按键行={symbol}
        className="border-t border-[#aaa]"
      >
        <Button
          shape="circle"
          type="text"
          danger
          disabled={elements.length > 0}
          onClick={() =>
            setAlphabet(
              Array.from(alphabet)
                .filter((x) => x !== symbol)
                .join(""),
            )
          }
          icon={<DeleteOutlined />}
        />
        <span
          data-行首={symbol}
          onPointerDown={
            开始拖行
              ? (event) => {
                  if (event.button !== 0) return;
                  // 别让这个按钮拿到焦点，否则拖着的时候字母会变成主题蓝
                  event.preventDefault();
                  开始拖行(symbol, event.nativeEvent);
                }
              : undefined
          }
          style={{
            display: "inline-flex",
            touchAction: "none",
            userSelect: "none",
            cursor: 开始拖行 ? "grab" : undefined,
          }}
        >
          <Item>{symbol}</Item>
        </span>
        <Flex align="center" wrap="wrap" gap="small">
          {排列.map(({ 元素, 安排 }, i) => (
            <AdjustableElementGroup
              key={元素.获取名称()}
              element={元素}
              value={安排}
              末位={i === 排列.length - 1}
              包裹={包裹}
            />
          ))}
        </Flex>
      </Flex>
    );
  },
);

/** 拖动时跟着鼠标的「行放大镜」：只放大鼠标所在那一行。宽度固定，高度锁成单行行高的 2 倍。 */
const 镜头宽 = 520;
const 镜头缩放 = 2.2;
/** 单行行高固定为 32px，镜头锁成它的 2 倍，不随整行换行或键位高度变化。 */
const 单行行高 = 32;
const 镜头高 = Math.round(单行行高 * 2);
/** 镜头底边和鼠标之间留的空隙。 */
const 镜头鼠标间距 = 12;

/** 没直接压到字上时，允许上下偏出多少个像素还算压着它。 */
const 触发边 = 8;

/** 行末右边还认多少个汉字宽：内容顶到行边缘时，这一截也得算行末。 */
const 行末放宽字 = 10;

/**
 * 三个吸附点的位置（占字高的比例）：上、中、下。
 * 一级字根上面没有层，上点不画，但位置照旧留着——中、下两点绝不往中间挤，
 * 这样同一行里不管对齐的是几级字根，两个点永远在同一高度。
 */
const 点带位 = [1 / 6, 0.5, 5 / 6] as const;

/** 第 i 个点松手后会落成的层级。 */
const 点级 = (目标级: number, i: number) => {
  if (i === 0) return Math.max(1, 目标级 - 1);
  if (i === 2) return Math.min(目标级 + 1, 最深层级);
  return 目标级;
};

/** 这个点画不画：一级字根没有「上一级」，上点故缺。 */
const 有点 = (目标级: number, i: number) => !(目标级 === 1 && i === 0);

const 光标规则 = (禁止: boolean) =>
  `body, body * { cursor: ${禁止 ? "not-allowed" : "grabbing"} !important; user-select: none !important; -webkit-user-select: none !important; }
   /* 拖动时被按住的字母会吃到 antd 的 :active 主题色，压回去 */ 
   [data-行首] button, [data-行首] button:hover, [data-行首] button:active { color: inherit !important; background: transparent !important; }`;

/** 拖动中的即时数据，全放 ref 里，免得每帧都触发 React 重渲染。 */
interface 拖动会话 {
  载: 拖载;
  起: { x: number; y: number };
  指针: { x: number; y: number };
  已开始: boolean;
  帧: number;
  上次描述: string;
  上次禁: boolean;
  最后解析?: 落点解析;
  /** 拖行首字母时压在另一行的字母上：松手就把这两行字根对换 */
  最后对换?: string | null;
}

/** 拖动开始时量一次每个标签的横向位置：滚动只动 y，x 不会变。 */
interface 位置项 {
  中: number;
  级: number;
  行: string;
}

export default function MappingComponent() {
  const 翻转决策 = useAtomValueUnwrapped(显示翻转决策原子);
  const 决策 = useAtomValueUnwrapped(显示决策原子);
  const 设置决策 = useSetAtom(强类型决策原子);
  const 决策图 = useAtomValueUnwrapped(显示决策图原子);
  const 顺序 = useAtomValue(显示冻结顺序原子);
  const 设置顺序 = useSetAtom(字根显示顺序原子);
  const 可拖拽 = useAtomValue(可拖拽原子);

  const [拖动, set拖动] = useState<拖载 | null>(null);
  const 名称映射 = useAtomValueUnwrapped(全部合法元素原子).名称映射;

  /**
   * 全表：名称 → 展平后的一项。
   * 拖拽的起点和落点都从这里查；DOM 只用来量坐标，不靠它推结构。
   */
  const 全图 = useMemo(() => {
    const 表 = new Map<string, 扁平项>();
    for (const [行, 根们] of 翻转决策) {
      const 排列 = 按顺序排列(根们, 顺序.行[行]);
      for (const [i, 根] of 排列.entries()) {
        const 组 = 展平组(
          根.元素,
          行,
          根.安排,
          i === 排列.length - 1,
          决策图,
          顺序.组,
        );
        for (const 项 of 组) 表.set(项.元素.获取名称(), 项);
      }
    }
    return 表;
  }, [翻转决策, 决策图, 顺序]);

  /** 拖动中的那一整串（自己 + 所有下级）会一起搬走，源位置一起变淡 */
  const 子树名单 = useMemo(() => 拖动?.名们 ?? null, [拖动]);

  const 改安排 = (元素对象: 元素, 安排: 强类型非空安排) => {
    const next = new Map(决策);
    next.set(元素对象, 安排);
    设置决策(next);
  };

  /** 把一整串名字插到「前」后面；前为空插到最前，认不出「前」就放到末尾。 */
  const 插成一串 = (
    完整: string[],
    名单: string[],
    前: string | null,
  ): string[] => {
    const 无 = 完整.filter((x) => !名单.includes(x));
    if (前 === null) 无.splice(0, 0, ...名单);
    else {
      const 位 = 无.indexOf(前);
      if (位 < 0) 无.push(...名单);
      else 无.splice(位 + 1, 0, ...名单);
    }
    return 无;
  };

  /** 把一行里的一级字根挪到「前」后面；前为空表示挪到行首。 */
  const 重排根 = (行: string, 元素对象: 元素, 前: string | null) => {
    const 行内 = (翻转决策.get(行) ?? []).map((x) => x.元素.获取名称());
    const 记下的 = (顺序.行[行] ?? []).filter((x) => 行内.includes(x));
    const 完整 = [...记下的, ...行内.filter((x) => !记下的.includes(x))];
    const 名称 = 元素对象.获取名称();
    const 无 = 完整.filter((x) => x !== 名称);
    const 位置号 = 前 === null ? -1 : 无.indexOf(前);
    if (前 === null) 无.unshift(名称);
    // 认不出「前」是谁就放到末尾，别莫名跑到行首
    else if (位置号 < 0) 无.push(名称);
    else 无.splice(位置号 + 1, 0, 名称);
    设置顺序({ 组: 顺序.组, 行: { ...顺序.行, [行]: 无 } });
  };

  /** 把组里的子字根挪到「前」后面；前为空表示排到这一组最前。 */
  const 重排子 = (父: 元素, 元素对象: 元素, 前: string | null) => {
    const 键 = 父.获取名称();
    const 实际 = 决策图
      .获取被归并元素(父)
      .filter((x) => x.to === 父)
      .map((x) => x.from.获取名称());
    const 记下的 = (顺序.组[键] ?? []).filter((x) => 实际.includes(x));
    const 完整 = [...记下的, ...实际.filter((x) => !记下的.includes(x))];
    const 名称 = 元素对象.获取名称();
    const 无 = 完整.filter((x) => x !== 名称);
    const 位置号 = 前 === null ? 0 : 无.indexOf(前) + 1;
    无.splice(位置号, 0, 名称);
    设置顺序({ 行: 顺序.行, 组: { ...顺序.组, [键]: 无 } });
  };

  const 换首键 = (安排: 强类型非归并安排, 键: string): 强类型非归并安排 =>
    typeof 安排 === "string" ? 键 + 安排.slice(1) : [键, ...安排.slice(1)];

  /**
   * 整行对换：把两行的字根互换首键，字母本身留在原位。
   * 行内顺序也一起换过去，换完看着就是两行内容对调。
   *
   * 但「首字母-q」「韵母-e」这类拼音元素跟字母绑死：换过去 q 行里就会出现
   * 「首字母-w」这种自相矛盾的东西，所以它们不参与对换，留在原来那一行。
   */
  const 对换行 = (甲: string, 乙: string) => {
    if (!甲 || !乙 || 甲 === 乙) return;
    const 分拣 = (行: string) => {
      const 根们 = 按顺序排列(翻转决策.get(行) ?? [], 顺序.行[行]);
      return {
        走: 根们.filter((x) => !是拼音元素(x.元素)),
        留: 根们.filter((x) => 是拼音元素(x.元素)),
      };
    };
    /** 换进来的字根占满行内，本行留下的拼音元素排在行末（彼此保持原来的先后）。 */
    const 拼顺序 = (留名: string[], 换入: { 元素: 元素 }[]) => [
      ...换入.map((x) => x.元素.获取名称()),
      ...留名,
    ];
    const 甲分 = 分拣(甲);
    const 乙分 = 分拣(乙);
    // 两边都只剩拼音元素（或压根没字根）就没什么可换的
    if (!甲分.走.length && !乙分.走.length) return;
    const 新决策 = new Map(决策);
    for (const [根们, 新键] of [
      [甲分.走, 乙],
      [乙分.走, 甲],
    ] as const) {
      for (const { 元素: 元素对象 } of 根们) {
        const 原 = 决策.get(元素对象);
        if (!原 || 是强类型归并(原)) continue;
        新决策.set(元素对象, 换首键(原, 新键));
      }
    }
    设置决策(新决策);
    设置顺序({
      组: 顺序.组,
      行: {
        ...顺序.行,
        [甲]: 拼顺序(
          甲分.留.map((x) => x.元素.获取名称()),
          乙分.走,
        ),
        [乙]: 拼顺序(
          乙分.留.map((x) => x.元素.获取名称()),
          甲分.走,
        ),
      },
    });
  };

  const 镜头 = useRef<HTMLDivElement | null>(null);
  const 镜头内 = useRef<HTMLDivElement | null>(null);
  const 镜克隆 = useRef<HTMLDivElement | null>(null);
  const 镜行 = useRef<HTMLElement | null>(null);
  const 镜内容 = useRef({ 左: 0, 右: 0 });
  const 镜指针 = useRef<HTMLDivElement | null>(null);
  const 镜点组 = useRef<HTMLDivElement | null>(null);
  const 镜点们 = useRef<(HTMLDivElement | null)[]>([]);
  const 禁符 = useRef<HTMLDivElement | null>(null);
  const 光标样式 = useRef<HTMLStyleElement | null>(null);
  const 吸附点 = useRef<HTMLDivElement | null>(null);
  const 点们 = useRef<(HTMLDivElement | null)[]>([]);
  const 换示 = useRef<HTMLDivElement | null>(null);

  const 位置 = useRef(new Map<string, 位置项>());
  const 会话 = useRef<拖动会话 | null>(null);
  const 处理器 = useRef<{
    移?: (event: PointerEvent) => void;
    放?: (event: PointerEvent) => void;
    帧?: () => void;
  }>({});

  /** 拖动一开始把所有标签量一遍。 */
  const 量位置 = () => {
    位置.current.clear();
    for (const 标签 of document.querySelectorAll<HTMLElement>("[data-名]")) {
      // 放大镜里的是克隆出来的，别量进去
      if (标签.closest("[data-镜头]")) continue;
      const 名 = 标签.dataset.名;
      if (!名) continue;
      const 框 = 标签.getBoundingClientRect();
      位置.current.set(名, {
        中: 框.left + 框.width / 2,
        级: Number(标签.dataset.级 ?? 1),
        行: 标签.dataset.行 ?? "",
      });
    }
  };

  /** 这一行字根实际占的横向范围与字号；一行没字根返回 null。 */
  const 行内容 = (行节点: HTMLElement) => {
    const 节点们 = [...行节点.querySelectorAll<HTMLElement>("[data-名]")];
    if (!节点们.length) return null;
    let 首 = Number.POSITIVE_INFINITY;
    let 末 = Number.NEGATIVE_INFINITY;
    let 字宽 = 0;
    for (const 节点 of 节点们) {
      const 框 = 节点.getBoundingClientRect();
      if (框.left < 首) 首 = 框.left;
      if (框.right > 末) 末 = 框.right;
      const 字号 = Number.parseFloat(getComputedStyle(节点).fontSize) || 0;
      if (字号 > 字宽) 字宽 = 字号;
    }
    return { 首, 末, 字宽: 字宽 || 18 };
  };

  /**
   * 没直接压到字上时，在这一行里找最近的那个字根：
   * 上下各放宽 触发边 像素，手抖一点也还能命中二、三级的小字。
   *
   * 但只在「这一行字根实际占的那一段」里兜底：行首到第一个字根之间、
   * 最后一字根到行末之间都是目视空白区，那两片一律按行首 / 行末处理，
   * 不许再粘到任何一个字根上。
   */
  const 最近标签 = (行节点: HTMLElement, x: number, y: number) => {
    const 节点们 = [...行节点.querySelectorAll<HTMLElement>("[data-名]")];
    const 内容 = 行内容(行节点);
    if (!内容) return null;
    if (x < 内容.首 || x > 内容.末) return null;
    let 最近: HTMLElement | null = null;
    let 距 = Number.POSITIVE_INFINITY;
    for (const 节点 of 节点们) {
      const 框 = 节点.getBoundingClientRect();
      if (x < 框.left - 3 || x > 框.right + 3) continue;
      const d = Math.abs(y - (框.top + 框.height / 2));
      if (d <= 框.height / 2 + 触发边 && d < 距) {
        距 = d;
        最近 = 节点;
      }
    }
    return 最近;
  };

  /**
   * 鼠标在这一行最右字根之后、又还没出那三个字宽时，仍按这一行的行末处理。
   *
   * 行宽是跟着字根多少变的，行盒右边界不是固定标尺，所以基准取「行盒右边界」和
   * 「最后一个字根右边缘」里更靠右的那个，再往右认三个汉字宽。
   */
  const 行末外推 = (x: number, y: number) => {
    for (const 节 of document.querySelectorAll<HTMLElement>("[data-按键行]")) {
      const 框 = 节.getBoundingClientRect();
      if (y < 框.top || y > 框.bottom) continue;
      const 内容 = 行内容(节);
      if (!内容) continue;
      const 基准 = Math.max(框.right, 内容.末);
      if (x > 基准 && x <= 基准 + 内容.字宽 * 行末放宽字) return 节;
    }
    return null;
  };

  /** 鼠标落在一行里，应该插在哪个一级字根后面：取「中心在鼠标左边」的最后一个。 */
  const 根前于 = (
    行: string,
    指针x: number,
    排除: ReadonlySet<string>,
  ): string | null => {
    let 前: string | null = null;
    let 最好 = Number.NEGATIVE_INFINITY;
    for (const [名, 项] of 位置.current) {
      if (项.级 !== 1 || 项.行 !== 行) continue;
      if (排除.has(名)) continue;
      if (项.中 <= 指针x && 项.中 > 最好) {
        最好 = 项.中;
        前 = 名;
      }
    }
    return 前;
  };

  /** 挂在某个父字根下面时，插在它哪个孩子后面。 */
  const 兄弟前于 = (
    父: 元素,
    指针x: number,
    排除: ReadonlySet<string>,
  ): string | null => {
    let 前: string | null = null;
    let 最好 = Number.NEGATIVE_INFINITY;
    for (const 项 of 全图.values()) {
      if (项.父 !== 父) continue;
      const 名 = 项.元素.获取名称();
      if (排除.has(名)) continue;
      const 位 = 位置.current.get(名);
      if (!位) continue;
      if (位.中 <= 指针x && 位.中 > 最好) {
        最好 = 位.中;
        前 = 名;
      }
    }
    return 前;
  };

  /**
   * 鼠标压在哪个吸附点上：按字高三等分，0 上、1 中、2 下。
   * 点位是固定的三档，一级字根的上点虽然不画，压到上三分之一仍算「同级」。
   */
  const 判点 = (指针y: number, 框: { top: number; height: number }) => {
    const 相对 = (指针y - 框.top) / Math.max(框.height, 1);
    if (相对 < 1 / 3) return 0;
    if (相对 > 2 / 3) return 2;
    return 1;
  };

  /**
   * 松手会落在哪一层、落在哪个位置、要不要拒绝，全在这里算。
   *
   * 以鼠标下面那个字根（目标字）为参照，看鼠标压住了哪一个吸附点：
   * 上点＝与它的父字根并列，中点＝同层，下点＝做它的下级。
   * 落在行首 / 行末的空白处＝这一行的一级字根。位置一律按鼠标来。
   */
  const 解析落点 = (
    载: 拖载,
    行: string,
    目: 扁平项 | undefined,
    指针: { x: number; y: number },
    框: { top: number; height: number },
  ): 落点解析 => {
    const 排除 = 载.名们;
    // 空行没有字根可搬，只能拿去和别的行对换
    if (载.类型 === "行" && !载.根们.length) {
      return { 禁用: true, 级: 1, 点: -1 };
    }
    if (!目) {
      const 前 = 根前于(行, 指针.x, 排除);
      return {
        禁用: false,
        级: 1,
        点: -1,
        前名: 前,
        动作: { 类型: "根", 行, 前 },
      };
    }
    const L = 目.级;
    // 拖到自己身上、或者落点就在自己要搬走的那一串里，都不成立
    if (排除.has(目.元素.获取名称())) return { 禁用: true, 级: L, 点: -1 };
    // 一级字根没有更浅的层：压到上三分之一就按中点（同级）算
    let 点 = 判点(指针.y, 框);
    if (L === 1 && 点 === 0) 点 = 1;
    const 级 = 点级(L, 点);

    if (级 === 1) {
      const 前 = 根前于(行, 指针.x, 排除);
      return {
        禁用: false,
        级,
        点,
        前名: 前,
        动作: { 类型: "根", 行, 前 },
      };
    }

    // 二级及以上：找一个父字根挂上去。链[i] = 第 i+1 层
    const 链 = [...目.祖, 目.元素];
    const 父 = 级 === L + 1 ? 目.元素 : 链[级 - 2];
    if (!父) return { 禁用: true, 级, 点 };
    // 拖到自己身上、或拖进自己要搬走的子树里，都会成环
    if (排除.has(父.获取名称())) {
      return { 禁用: true, 级, 点 };
    }
    // 同层就排在这个字根后面；换层则按鼠标找同级兄弟里的插入点
    const 前 = 级 === L ? 目.元素.获取名称() : 兄弟前于(父, 指针.x, 排除);
    return {
      禁用: false,
      级,
      点,
      前名: 前,
      父,
      动作: { 类型: "子", 父, 前 },
    };
  };

  const 执行 = (载: 拖载, 动作: 落点动作) => {
    if (载.类型 === "项") {
      const 拖 = 载.项;
      if (动作.类型 === "根") {
        if (!动作.行) return;
        if (拖.级 !== 1 || 拖.行 !== 动作.行) {
          改安排(拖.元素, 换首键(拖.安排 ?? "", 动作.行));
        }
        重排根(动作.行, 拖.元素, 动作.前);
        return;
      }
      const 原 = 决策.get(拖.元素);
      if (!(原 && 是强类型归并(原) && 原.element === 动作.父)) {
        改安排(拖.元素, { element: 动作.父 });
      }
      重排子(动作.父, 拖.元素, 动作.前);
      return;
    }

    // 整行：这一行的一级字根（连各自的下级）整组搬过去
    const 名单 = 载.根们.map((x) => x.获取名称());
    if (!名单.length) return;
    if (动作.类型 === "根") {
      if (!动作.行) return;
      const 新决策 = new Map(决策);
      for (const 元素对象 of 载.根们) {
        const 原 = 决策.get(元素对象);
        if (!原 || 是强类型归并(原)) continue;
        新决策.set(元素对象, 换首键(原, 动作.行));
      }
      设置决策(新决策);
      const 行内 = 按顺序排列(
        翻转决策.get(动作.行) ?? [],
        顺序.行[动作.行],
      ).map((x) => x.元素.获取名称());
      const 记下的 = (顺序.行[动作.行] ?? []).filter((x) => 行内.includes(x));
      const 完整 = [...记下的, ...行内.filter((x) => !记下的.includes(x))];
      设置顺序({
        组: 顺序.组,
        行: { ...顺序.行, [动作.行]: 插成一串(完整, 名单, 动作.前) },
      });
      return;
    }
    const 新决策 = new Map(决策);
    for (const 元素对象 of 载.根们) {
      新决策.set(元素对象, { element: 动作.父 });
    }
    设置决策(新决策);
    const 父名 = 动作.父.获取名称();
    const 实际 = 决策图
      .获取被归并元素(动作.父)
      .filter((x) => x.to === 动作.父)
      .map((x) => x.from.获取名称());
    const 记下的 = (顺序.组[父名] ?? []).filter((x) => 实际.includes(x));
    const 完整 = [
      ...记下的,
      ...实际.filter((x) => !记下的.includes(x)),
      ...名单,
    ];
    设置顺序({
      行: 顺序.行,
      组: { ...顺序.组, [父名]: 插成一串(完整, 名单, 动作.前) },
    });
  };

  /** 描一圈虚线：目标字描实一点，将来要挂靠的父字根描淡一点。 */
  const 描边 = (名: string, 强: boolean) => {
    for (const 节点 of document.querySelectorAll<HTMLElement>(
      `[data-名="${CSS.escape(名)}"]`,
    )) {
      节点.setAttribute("data-描边", 强 ? "目标" : "父");
      节点.style.outline = `${强 ? 2 : 1}px ${强 ? "dashed" : "dotted"} ${墨色}`;
      节点.style.outlineOffset = "1px";
      节点.style.borderRadius = "3px";
    }
  };

  const 清描边 = () => {
    for (const 节点 of document.querySelectorAll<HTMLElement>("[data-描边]")) {
      节点.removeAttribute("data-描边");
      节点.style.outline = "";
      节点.style.outlineOffset = "";
      节点.style.borderRadius = "";
    }
  };

  /** 换一行就把这一行重新克隆进镜头；同一行只克隆一次。 */
  const 换镜行 = (行节点: HTMLElement, 行框: DOMRect) => {
    const 壳 = 镜克隆.current;
    if (!壳) return;
    if (镜行.current === 行节点 && 壳.firstElementChild) return;
    镜行.current = 行节点;
    const 克 = 行节点.cloneNode(true) as HTMLElement;
    // 克隆别和真身抢 id、别把「正在被搬走」的变淡带进去
    克.querySelectorAll("[id]").forEach((x) => {
      x.removeAttribute("id");
    });
    克.querySelectorAll<HTMLElement>("[style]").forEach((x) => {
      x.style.opacity = "";
    });
    克.style.width = `${Math.round(行框.width)}px`;
    克.style.margin = "0";
    壳.replaceChildren(克);
    // 这一行字根实际占的横向范围（镜头平移时不让整行滑出镜外）
    const 标们 = 行节点.querySelectorAll<HTMLElement>("[data-名]");
    let 左 = Number.POSITIVE_INFINITY;
    let 右 = Number.NEGATIVE_INFINITY;
    for (const 标 of 标们) {
      const 框 = 标.getBoundingClientRect();
      if (框.left < 左) 左 = 框.left;
      if (框.right > 右) 右 = 框.right;
    }
    镜内容.current = Number.isFinite(左)
      ? { 左: 左 - 行框.left, 右: 右 - 行框.left }
      : { 左: 0, 右: 行框.width };
  };

  /**
   * 放大镜：只放大鼠标所在的那一行，横向、纵向都跟着鼠标走，始终悬在鼠标上方一些
   * （上面实在放不下才翻到下方）。高度固定为单行行高的 2 倍，不随整行换行变高。
   * 镜头里另外画了鼠标位置和吸附点，尺寸都用「原像素」，跟着 scale 一起放大。
   */
  const 设镜 = (
    指针: { x: number; y: number },
    行节点: HTMLElement | null,
    行框: DOMRect | null,
    解析: 落点解析 | null,
    目: 扁平项 | undefined,
    目标框: DOMRect | null,
  ) => {
    const 镜 = 镜头.current;
    const 内 = 镜头内.current;
    const 环 = 镜指针.current;
    const 镜点 = 镜点组.current;
    if (!镜 || !内 || !环 || !镜点) return;
    if (!行节点 || !行框) {
      镜.style.display = "none";
      return;
    }
    镜.style.display = "block";
    换镜行(行节点, 行框);

    // 高度锁死，整行字根换行也不跟着变
    镜.style.height = `${镜头高}px`;
    // 始终悬在鼠标上方；只有贴着窗口顶边放不下时才翻到下方
    let 顶 = 指针.y - 镜头高 - 镜头鼠标间距;
    if (顶 < 8) {
      顶 = Math.min(
        指针.y + 镜头鼠标间距,
        Math.max(innerHeight - 镜头高 - 8, 8),
      );
    }
    顶 = Math.max(
      8,
      Math.min(顶, Math.max(innerHeight - 镜头高 - 8, 8)),
    );
    const 左 = Math.min(
      Math.max(指针.x - 镜头宽 / 2, 8),
      Math.max(innerWidth - 镜头宽 - 8, 8),
    );
    镜.style.transform = `translate3d(${Math.round(左)}px, ${Math.round(顶)}px, 0)`;

    // 横向平移：一般以鼠标为中心；鼠标跑到行首/行末的空白处时改成把那一头留在镜里，
    // 否则整行会被推出镜外，镜里只剩一片空白，反而看不出自己在行末。
    const 内左 = 镜内容.current.左;
    const 内右 = 镜内容.current.右;
    const 留 = 90;
    let 平移 = 镜头宽 / 2 - (指针.x - 行框.left) * 镜头缩放;
    const 贴左 = 镜头宽 - 留 - 内右 * 镜头缩放;
    const 贴右 = 留 - 内左 * 镜头缩放;
    if (贴左 <= 贴右) 平移 = Math.min(Math.max(平移, 贴左), 贴右);
    else 平移 = Math.min(Math.max(平移, 贴右), 贴左);

    // 纵向也以鼠标为中心；但别把整行推出镜外，免得镜头里只剩空白
    const 镜内行高 = Math.max(行框.height, 1) * 镜头缩放;
    let 纵移 = 镜头高 / 2 - (指针.y - 行框.top) * 镜头缩放;
    if (镜内行高 <= 镜头高) 纵移 = (镜头高 - 镜内行高) / 2;
    else 纵移 = Math.min(Math.max(纵移, 镜头高 - 镜内行高), 0);
    内.style.transform = `translate3d(${Math.round(平移)}px, ${Math.round(纵移)}px, 0) scale(${镜头缩放})`;

    // 镜头里的鼠标：一个空心圈，套在指针位置上；跑出镜外就贴住镜边
    const 夹 = (值: number, 总: number) => Math.min(Math.max(值, 18), 总 - 18);
    const 环屏x = 夹(平移 + (指针.x - 行框.left) * 镜头缩放, 镜头宽);
    const 环屏y = 夹(纵移 + (指针.y - 行框.top) * 镜头缩放, 镜头高);
    环.style.display = "block";
    环.style.left = `${(环屏x - 平移) / 镜头缩放 - 7}px`;
    环.style.top = `${(环屏y - 纵移) / 镜头缩放 - 7}px`;

    // 镜头里的吸附点：和页面上那颗药丸同款、同位置
    if (!目 || !目标框 || !解析 || 解析.禁用) {
      镜点.style.display = "none";
      return;
    }
    镜点.style.display = "block";
    const L = 目.级;
    const 高2 = Math.max(32, Math.round(目标框.height + 6));
    const 顶2 = 目标框.top - 行框.top + 目标框.height / 2 - 高2 / 2;
    镜点.style.height = `${高2}px`;
    镜点.style.left = `${目标框.right - 行框.left + 2}px`;
    镜点.style.top = `${顶2}px`;
    const 点号 = 解析.点 ?? -1;
    for (let i = 0; i < 3; i++) {
      const 点 = 镜点们.current[i];
      if (!点) continue;
      if (!有点(L, i)) {
        点.style.display = "none";
        continue;
      }
      const 亮 = i === 点号;
      点.style.display = "block";
      点.style.top = `${Math.round(目标框.top - 行框.top + 目标框.height * 点带位[i]! - 顶2 - 4)}px`;
      点.style.background = 亮 ? "#ff4d4f" : 墨色;
      点.style.opacity = 亮 ? "1" : "0.85";
      点.style.transform = 亮 ? "scale(1.35)" : "scale(1)";
      点.style.boxShadow = 亮
        ? "0 0 0 2px rgba(255, 77, 79, 0.3)"
        : "0 0 0 1px #fff";
    }
  };

  /** 目标字后面摆吸附点；压住的那个变红放大。一级字根的上点不画，但位置留着。 */
  const 摆点 = (目: 扁平项 | undefined, 框: DOMRect | null, 点号: number) => {
    const 组 = 吸附点.current;
    if (!组) return;
    if (!目 || !框) {
      组.style.display = "none";
      return;
    }
    组.style.display = "block";
    const L = 目.级;
    const 高 = Math.max(32, Math.round(框.height + 6));
    const 顶 = 框.top + 框.height / 2 - 高 / 2;
    组.style.height = `${高}px`;
    // 永远贴在目标字的右后方；只有真的会被窗口右边缘切掉时，才让药丸本身往回收几像素
    const 壁 = Math.min(
      框.right + 2,
      Math.max(document.documentElement.clientWidth - 16, 0),
    );
    组.style.left = `${Math.round(壁)}px`;
    组.style.top = `${Math.round(顶)}px`;
    for (let i = 0; i < 3; i++) {
      const 点 = 点们.current[i];
      if (!点) continue;
      if (!有点(L, i)) {
        点.style.display = "none";
        continue;
      }
      const 亮 = i === 点号;
      点.style.display = "block";
      点.style.top = `${Math.round(框.top + 框.height * 点带位[i]! - 顶 - 4)}px`;
      点.style.background = 亮 ? "#ff4d4f" : 墨色;
      点.style.opacity = 亮 ? "1" : "0.85";
      点.style.transform = 亮 ? "scale(1.35)" : "scale(1)";
      点.style.boxShadow = 亮
        ? "0 0 0 2px rgba(255, 77, 79, 0.3)"
        : "0 0 0 1px #fff";
    }
  };

  /** 把落点画出来：禁止符号、目标与父字根的描边、吸附点、放大镜。 */
  const 画提示 = (
    解析: 落点解析,
    目: 扁平项 | undefined,
    行节点: HTMLElement,
    行框: DOMRect,
    目标框: DOMRect | null,
    指针: { x: number; y: number },
  ) => {
    const s = 会话.current;
    const 禁 = 禁符.current;
    if (!s || !禁) return;

    if (解析.禁用 !== s.上次禁) {
      s.上次禁 = 解析.禁用;
      if (光标样式.current) 光标样式.current.textContent = 光标规则(解析.禁用);
    }

    if (解析.禁用) {
      摆点(undefined, null, -1);
      清描边();
      s.上次描述 = "";
      禁.style.display = "block";
      禁.style.transform = `translate3d(${Math.round(指针.x - 9)}px, ${Math.round(指针.y - 9)}px, 0)`;
      设镜(指针, 行节点, 行框, 解析, 目, 目标框);
      return;
    }
    禁.style.display = "none";

    摆点(目, 目标框, 解析.点 ?? -1);
    const 目标名 = 目?.元素.获取名称() ?? "";
    const 父名 = 解析.父?.获取名称() ?? "";
    const 描边键 = `${目标名}|${父名}|${解析.级}`;
    if (描边键 !== s.上次描述) {
      s.上次描述 = 描边键;
      清描边();
      if (目) {
        描边(目标名, true);
        if (父名 && 父名 !== 目标名) 描边(父名, false);
      }
    }
    设镜(指针, 行节点, 行框, 解析, 目, 目标框);
  };

  /** 字根落点那一套提示全关掉（禁符、药丸、镜里的点、放大镜）。 */
  const 藏提示 = () => {
    if (禁符.current) 禁符.current.style.display = "none";
    if (吸附点.current) 吸附点.current.style.display = "none";
    if (镜点组.current) 镜点组.current.style.display = "none";
    if (镜头.current) 镜头.current.style.display = "none";
  };

  /** 整行对换的提示：鼠标旁一个「对换」，目标字母描一圈虚线。 */
  const 摆对换 = (x: number, y: number, 目标行: string) => {
    const 示 = 换示.current;
    if (!示) return;
    // 一路拖过来会经过别的字母，描过的先擦掉，只留这一帧的目标
    for (const 节点 of document.querySelectorAll<HTMLElement>("[data-行描]")) {
      if (节点.dataset.行首 === 目标行) continue;
      delete 节点.dataset.行描;
      节点.style.outline = "";
      节点.style.outlineOffset = "";
      节点.style.borderRadius = "";
    }
    示.style.display = "block";
    const 左 = Math.min(x + 16, Math.max(innerWidth - 56, 8));
    const 顶 = Math.min(y + 16, Math.max(innerHeight - 32, 8));
    示.style.transform = `translate3d(${Math.round(左)}px, ${Math.round(顶)}px, 0)`;
    for (const 节点 of document.querySelectorAll<HTMLElement>(
      `[data-行首="${CSS.escape(目标行)}"]`,
    )) {
      if (节点.dataset.行描) continue;
      节点.dataset.行描 = "1";
      节点.style.outline = `2px dashed ${墨色}`;
      节点.style.outlineOffset = "1px";
      节点.style.borderRadius = "4px";
    }
  };

  const 藏对换 = () => {
    if (换示.current) 换示.current.style.display = "none";
    for (const 节点 of document.querySelectorAll<HTMLElement>("[data-行描]")) {
      delete 节点.dataset.行描;
      节点.style.outline = "";
      节点.style.outlineOffset = "";
      节点.style.borderRadius = "";
    }
  };

  /** 每帧算一次：鼠标下面是哪个字根、压住了哪个吸附点。 */
  const 算 = (x: number, y: number) => {
    const s = 会话.current;
    if (!s) return;
    const 命中 = document.elementFromPoint(x, y) as HTMLElement | null;

    // 拖行首字母：压在别的字母上是「整行对换」，跟字根那套落点不是一回事
    if (s.载.类型 === "行") {
      const 字母 = 命中?.closest<HTMLElement>("[data-行首]");
      const 目标行 = 字母?.dataset.行首 ?? "";
      if (目标行 && 目标行 !== s.载.行) {
        s.最后对换 = 目标行;
        s.最后解析 = undefined;
        s.上次描述 = "";
        清描边();
        藏提示();
        摆对换(x, y, 目标行);
        if (s.上次禁) {
          s.上次禁 = false;
          if (光标样式.current) 光标样式.current.textContent = 光标规则(false);
        }
        return;
      }
      藏对换();
      s.最后对换 = null;
    }

    const 行节点 =
      命中?.closest<HTMLElement>("[data-按键行]") ?? 行末外推(x, y) ?? null;
    if (!行节点) {
      if (s.上次描述) s.上次描述 = "";
      清描边();
      藏提示();
      s.最后解析 = undefined;
      return;
    }
    const 行 = 行节点.dataset.按键行 ?? "";
    if (!行) return;
    const 标签 =
      命中?.closest<HTMLElement>("[data-名]") ?? 最近标签(行节点, x, y);
    const 名 = 标签?.dataset.名 ?? "";
    const 目 = 名 ? 全图.get(名) : undefined;
    const 目标框 = 目 && 标签 ? 标签.getBoundingClientRect() : null;
    const 行框 = 行节点.getBoundingClientRect();
    const 解析 = 解析落点(
      s.载,
      行,
      目,
      { x, y },
      目标框 ?? { top: 行框.top, height: 行框.height },
    );
    s.最后解析 = 解析;
    画提示(解析, 目, 行节点, 行框, 目标框, { x, y });
  };

  /** 一帧只算一次；靠边时顺手把页面滚起来，长表也能拖到底。 */
  const 帧任务 = () => {
    const s = 会话.current;
    if (!s?.已开始) return;
    s.帧 = 0;
    const { x, y } = s.指针;
    let 滚 = 0;
    const 边 = 64;
    if (y < 边) 滚 = -Math.ceil((边 - y) / 4);
    else if (y > innerHeight - 边) 滚 = Math.ceil((y - (innerHeight - 边)) / 4);
    if (滚) window.scrollBy(0, 滚);
    算(x, y);
    if (滚) 排一帧();
  };

  const 排一帧 = () => {
    const s = 会话.current;
    if (!s || s.帧) return;
    s.帧 = requestAnimationFrame(() => 处理器.current.帧?.());
  };

  const 移动中 = (event: PointerEvent) => {
    const s = 会话.current;
    if (!s) return;
    s.指针 = { x: event.clientX, y: event.clientY };
    if (!s.已开始) {
      if (Math.hypot(event.clientX - s.起.x, event.clientY - s.起.y) < 5)
        return;
      s.已开始 = true;
      量位置();
      // 这一步才真正重渲染一次，之后全靠直接改样式，所以跟手
      set拖动(s.载);
      event.preventDefault();
    }
    排一帧();
  };

  const 移动壳 = useCallback((event: PointerEvent) => {
    处理器.current.移?.(event);
  }, []);

  const 松手壳 = useCallback((event: PointerEvent) => {
    处理器.current.放?.(event);
  }, []);

  const 收尾 = () => {
    const s = 会话.current;
    if (s?.帧) cancelAnimationFrame(s.帧);
    会话.current = null;
    window.removeEventListener("pointermove", 移动壳);
    window.removeEventListener("pointerup", 松手壳);
    window.removeEventListener("pointercancel", 松手壳);
    清描边();
    藏对换();
    set拖动(null);
  };

  const 松手 = (event: PointerEvent) => {
    const s = 会话.current;
    if (!s) return;
    if (s.已开始 && event.type === "pointerup") {
      // 用松手这一刻重算一次，保证落下的就是画面上画的那一处
      算(event.clientX, event.clientY);
      记拖完();
      if (s.载.类型 === "行" && s.最后对换) {
        对换行(s.载.行, s.最后对换);
      } else {
        const 解析 = s.最后解析;
        if (解析 && !解析.禁用 && 解析.动作) 执行(s.载, 解析.动作);
      }
    }
    收尾();
  };

  const 开拖 = useCallback(
    (载: 拖载, 事件: PointerEvent) => {
      会话.current = {
        载,
        起: { x: 事件.clientX, y: 事件.clientY },
        指针: { x: 事件.clientX, y: 事件.clientY },
        已开始: false,
        帧: 0,
        上次描述: "",
        上次禁: false,
      };
      // 指针 capture 之后，即使拖到窗口外也还能收到 pointerup
      try {
        (事件.target as Element | null)?.setPointerCapture?.(事件.pointerId);
      } catch {
        // 忽略：拿不到 capture 就退回全局监听
      }
      window.addEventListener("pointermove", 移动壳, { passive: false });
      window.addEventListener("pointerup", 松手壳);
      window.addEventListener("pointercancel", 松手壳);
    },
    [移动壳, 松手壳],
  );

  const 开始拖 = useCallback(
    (名: string, 事件: PointerEvent) => {
      const 项 = 全图.get(名);
      if (项) {
        开拖(
          {
            类型: "项",
            项,
            名们: new Set(项.树.map((x) => x.元素.获取名称())),
          },
          事件,
        );
        return;
      }
      // 左侧元素池里的元素还没上键：现造一项，落点一落就给它那个键
      const 元素对象 = 名称映射.get(名);
      if (!元素对象) return;
      开拖(
        {
          类型: "项",
          项: {
            元素: 元素对象,
            级: 1,
            行: "",
            组: 元素对象,
            祖: [],
            末位: true,
            子: [],
            树: [{ 元素: 元素对象, 级: 1 }],
            安排: "",
          },
          名们: new Set([名]),
        },
        事件,
      );
    },
    [全图, 名称映射, 开拖],
  );

  const 开始拖行 = useCallback(
    (行: string, 事件: PointerEvent) => {
      const 根们 = 按顺序排列(翻转决策.get(行) ?? [], 顺序.行[行]);
      const 名们 = new Set<string>();
      for (const { 元素: 元素对象 } of 根们) {
        const 项 = 全图.get(元素对象.获取名称());
        for (const x of 项?.树 ?? [{ 元素: 元素对象 }]) {
          名们.add(x.元素.获取名称());
        }
      }
      开拖({ 类型: "行", 行, 根们: 根们.map((x) => x.元素), 名们 }, 事件);
    },
    [翻转决策, 顺序, 全图, 开拖],
  );

  // 左侧元素池在本组件外面，把入口挂到模块级变量上
  useEffect(() => {
    if (!可拖拽) {
      池拖拽入口.开始 = null;
      return;
    }
    池拖拽入口.开始 = 开始拖;
    return () => {
      池拖拽入口.开始 = null;
    };
  }, [开始拖, 可拖拽]);

  处理器.current.移 = 移动中;
  处理器.current.放 = 松手;
  处理器.current.帧 = 帧任务;

  // 浮层刚挂上时先算一帧，别等下一次 pointermove 才出现
  useLayoutEffect(() => {
    if (!拖动) return;
    镜行.current = null;
    if (光标样式.current) 光标样式.current.textContent = 光标规则(false);
    排一帧();
  }, [拖动]);

  useEffect(
    () => () => {
      window.removeEventListener("pointermove", 移动壳);
      window.removeEventListener("pointerup", 松手壳);
      window.removeEventListener("pointercancel", 松手壳);
    },
    [移动壳, 松手壳],
  );

  return (
    <开始拖拽上下文.Provider value={可拖拽 ? 开始拖 : null}>
      <开始拖行上下文.Provider value={可拖拽 ? 开始拖行 : null}>
        {拖动 && <style ref={光标样式}>{光标规则(false)}</style>}
        <拖动子树上下文.Provider value={子树名单}>
          <Flex vertical gap="small">
            <MappingHeader />
            <div>
              <List
                dataSource={[...翻转决策]}
                renderItem={([key, roots]) => (
                  <MappingRow key={key} symbol={key} elements={roots} />
                )}
              />
            </div>
            <MappingSpace />
          </Flex>
        </拖动子树上下文.Provider>
      </开始拖行上下文.Provider>
      {拖动 && (
        <>
          <div
            ref={换示}
            style={{
              position: "fixed",
              left: 0,
              top: 0,
              display: "none",
              zIndex: 2003,
              pointerEvents: "none",
              padding: "2px 8px",
              borderRadius: 4,
              background: "#fff",
              color: 墨色,
              fontSize: 12,
              lineHeight: "18px",
              boxShadow: "0 2px 8px rgba(0, 0, 0, 0.22)",
              whiteSpace: "nowrap",
            }}
          >
            对换
          </div>
          <div
            ref={禁符}
            style={{
              position: "fixed",
              left: 0,
              top: 0,
              display: "none",
              zIndex: 2001,
              pointerEvents: "none",
              color: "#ff4d4f",
              fontSize: 18,
              lineHeight: "18px",
            }}
          >
            <StopOutlined />
          </div>
          <div
            ref={吸附点}
            style={{
              position: "fixed",
              left: 0,
              top: 0,
              width: 14,
              height: 32,
              borderRadius: 7,
              display: "none",
              zIndex: 2002,
              pointerEvents: "none",
              background: "rgba(255, 255, 255, 0.95)",
              boxShadow: "0 2px 8px rgba(0, 0, 0, 0.22)",
            }}
          >
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                ref={(node) => {
                  点们.current[i] = node;
                }}
                style={{
                  position: "absolute",
                  left: 3,
                  top: 0,
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  display: "none",
                  background: "#999",
                }}
              />
            ))}
          </div>
          {/* 行放大镜：只放大鼠标所在那一行，里面还画了鼠标位置和吸附点 */}
          <div
            data-镜头
            ref={镜头}
            style={{
              position: "fixed",
              left: 0,
              top: 0,
              width: 镜头宽,
              height: 镜头高,
              display: "none",
              zIndex: 2000,
              pointerEvents: "none",
              background: "#fff",
              borderRadius: 6,
              boxShadow: "0 6px 20px rgba(0, 0, 0, 0.18), 0 0 0 1px #d9d9d9",
              overflow: "hidden",
            }}
          >
            <div
              ref={镜头内}
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                transformOrigin: "0 0",
              }}
            >
              <div ref={镜克隆} />
              {/* 鼠标位置：空心圈，套住指针 */}
              <div
                ref={镜指针}
                style={{
                  position: "absolute",
                  width: 14,
                  height: 14,
                  borderRadius: "50%",
                  border: "1px solid #333",
                  boxShadow: "0 0 0 1px rgba(255, 255, 255, 0.9)",
                  background: "transparent",
                  display: "none",
                  boxSizing: "border-box",
                }}
              />
              {/* 吸附点：和页面上那颗药丸同款同位置，一起放大 */}
              <div
                ref={镜点组}
                style={{
                  position: "absolute",
                  width: 14,
                  borderRadius: 7,
                  display: "none",
                  background: "rgba(255, 255, 255, 0.95)",
                  boxShadow: "0 1px 4px rgba(0, 0, 0, 0.2)",
                }}
              >
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    ref={(node) => {
                      镜点们.current[i] = node;
                    }}
                    style={{
                      position: "absolute",
                      left: 3,
                      top: 0,
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      display: "none",
                      background: "#999",
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </开始拖拽上下文.Provider>
  );
}
