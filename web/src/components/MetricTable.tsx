import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  ClearOutlined,
  CopyOutlined,
  DeleteOutlined,
  LeftOutlined,
  PlusOutlined,
  RightOutlined,
} from "@ant-design/icons";
import type { TableColumnsType } from "antd";
import { Button, Flex, Modal, Popconfirm, Select, Switch, Table, Tooltip, Typography } from "antd";
import {
  指法标签列表,
  type 层级指标,
  type 部分指标,
  type 部分目标类型,
  type 元素,
} from "hanzi-chai";
import {
  atom,
  useAtomValue,
  useAtomValueUnwrapped,
  全部合法元素原子,
  如编码结果原子,
  方案序列号原子,
  联合结果原子,
  配置原子,
  用户当量映射原子,
  用户原始词典原子,
  用户键位分布目标原子,
  默认当量原子,
  部分目标类型名称映射,
} from "~/atoms";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ElementDisplay } from "./Utils";
import {
  创建详情查询,
  构建共享投影,
  type 共享投影,
  type 单元格详情,
  type 详情参数,
  type 详情片段,
} from "./metricDetail";
import {
  type 改动片段,
  type 单元格行,
  type 配置项,
  type 摘要用配置,
  type 快照项,
  单元格键,
  取配置摘要,
  段落文本,
  清空对照历史,
  记录数值,
} from "./metric-snapshot";

const 分组选项 = ["效率", "离散", "手感"] as const;
type 分组 = (typeof 分组选项)[number];
const 类型列 = Object.keys(部分目标类型名称映射) as 部分目标类型[];
const 层级列宽 = 52;
const 效率列宽 = 57;
const 离散列宽 = 57;
const 当量列宽 = 45;
const 指法列宽 = 57;
const 排名格式 = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 3 });
const 比例格式 = new Intl.NumberFormat("zh-CN", {
  style: "percent",
  maximumFractionDigits: 3,
});

interface 指标行 {
  id: string;
  名称: string;
  指标: 层级指标 | 部分指标;
}
interface 指标列 {
  标签: string;
  值: (
    指标: 层级指标 | 部分指标,
    名称?: string,
  ) => number | null | undefined;
  比例?: boolean;
  列宽?: number;
}
interface 详情位置 {
  组: string;
  子列: string;
}
type 详情表行 = { key: number; [字段: string]: ReactNode };
const 拼接片段 = (片段: 详情片段[]) => 片段.map((段) => 段.文本).join("");

const 配置摘要原子 = atom((get) =>
  取配置摘要(get(配置原子) as unknown as 摘要用配置, {
    词典: get(用户原始词典原子),
    当量: get(用户当量映射原子),
    分布目标: get(用户键位分布目标原子),
  }),
);

const 生成内容 = (
  指标: 部分指标,
  分层当量?: Map<string, number>,
): Record<分组, 指标列[]> => ({
  效率: (指标.levels ?? []).map(({ length }) => ({
    标签: `${length} 键`,
    值: (项) =>
      项.levels?.find((level) => level.length === length)?.frequency,
    比例: true,
    列宽: 效率列宽,
  })),
  离散: [
    {
      标签: "重码",
      值: (项) => 项.duplication,
      比例: true,
      列宽: 离散列宽,
    },
  ],
  手感: [
    {
      标签: "当量",
      值: (项, 名称) =>
        "pair_equivalence" in 项
          ? 项.pair_equivalence
          : 名称
            ? 分层当量?.get(名称)
            : undefined,
      列宽: 当量列宽,
    },
    ...指法标签列表.slice(0, 6).flatMap((标签, i) =>
      指标.fingering?.[i] == null
        ? []
        : [
            {
              标签,
              值: (项: 层级指标 | 部分指标) => 项.fingering?.[i],
              比例: true,
              列宽: 指法列宽,
            },
          ],
    ),
  ],
});

const 显示指标值 = (
  record: 指标行,
  列: 指标列,
  value: number | null | undefined,
) => {
  if (value == null || !Number.isFinite(value)) return "—";
  return record.id === "weighted" && 列.比例
    ? 比例格式.format(value)
    : 排名格式.format(value);
};

const 生成指标行 = (指标: 部分指标): 指标行[] => [
  ...(指标.tiers ?? []).map((项, i) => ({
    id: `tier-${i}`,
    名称: 项.top == null ? "全部" : `前 ${项.top}`,
    指标: 项,
  })),
  { id: "weighted", 名称: "加权", 指标 },
];

/**
 * 各层级的「当量」。引擎只在全局给出一项 pair_equivalence，层级指标里没有，
 * 所以照 PR 版的前端口径自己算：
 *   当量 = Σ(字频 × 该词各相邻键对的当量) / Σ(字频 × 键对数)
 * 即频率加权的「每个键对」平均当量（不是每个词的总和）。
 * 先用前缀和把全表累加一遍，各层级直接取前缀，避免每个层级重扫。
 */
const 计算分层当量 = (
  投影: 共享投影,
  type: 部分目标类型,
  tiers: 层级指标[],
  当量映射: Map<string, number>,
): Map<string, number> => {
  const 是单字 = type.includes("character");
  const 条目 = 投影.全部条目.filter((x) => x.单字 === 是单字);
  const 累计当量 = new Float64Array(条目.length + 1);
  const 累计键对 = new Float64Array(条目.length + 1);
  for (let i = 0; i < 条目.length; i++) {
    const x = 条目[i]!;
    let 当量 = 0;
    for (let j = 0; j + 1 < x.码.length; j++) {
      当量 += 当量映射.get(x.码.slice(j, j + 2)) ?? 0;
    }
    const 键对 = Math.max(0, x.码.length - 1);
    累计当量[i + 1] = 累计当量[i]! + 当量 * x.频率;
    累计键对[i + 1] = 累计键对[i]! + 键对 * x.频率;
  }
  const 结果 = new Map<string, number>();
  for (const tier of tiers) {
    const key = tier.top === undefined ? "全部" : `前 ${tier.top}`;
    const 到 = Math.min(tier.top ?? 条目.length, 条目.length);
    const 分母 = 累计键对[到]!;
    结果.set(key, 分母 > 0 ? 累计当量[到]! / 分母 : 0);
  }
  return 结果;
};

const 生成快照行 = (
  指标: 部分指标,
  分层当量: Map<string, number>,
): 单元格行[] => {
  const result: 单元格行[] = [];
  const 内容 = 生成内容(指标, 分层当量);
  for (const record of 生成指标行(指标)) {
    for (const 组 of 分组选项) {
      for (const 列 of 内容[组]) {
        const value = 列.值(record.指标, record.名称);
        if (value == null || !Number.isFinite(value)) continue;
        result.push({
          tier: record.名称,
          type: 组,
          subtype: 列.标签,
          value,
        });
      }
    }
  }
  return result;
};

const 改动内容 = ({
  段落,
  字根表,
}: {
  段落: 改动片段[][];
  字根表: ReadonlyMap<string, 元素>;
}) => (
  <>
    {段落.map((条, i) => (
      <span key={i}>
        {i > 0 ? "；" : null}
        {条.map((段, j) => {
          if ("文字" in 段) return <span key={j}>{段.文字}</span>;
          const 元素对象 = 字根表.get(段.字根);
          return 元素对象 ? (
            <ElementDisplay key={j} element={元素对象} />
          ) : (
            <span key={j}>{段.字根}</span>
          );
        })}
      </span>
    ))}
  </>
);

const 改动行 = ({
  段落,
  文本,
  字根表,
}: {
  段落: 改动片段[][];
  文本: string;
  字根表: ReadonlyMap<string, 元素>;
}) => (
  <div
    aria-label={文本}
    style={{
      flex: 1,
      minWidth: 0,
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
      cursor: "help",
      fontSize: 12,
      lineHeight: 1.6,
      color: "rgba(0, 0, 0, 0.45)",
    }}
  >
    <改动内容 段落={段落} 字根表={字根表} />
  </div>
);

const 表列表键 = (方案: string) => `chai.metricTableList:${方案}`;

const 读取表列表 = (
  方案: string,
  可用类型: 部分目标类型[],
): 部分目标类型[] => {
  try {
    const 原始 = localStorage.getItem(表列表键(方案));
    if (原始 !== null) {
      const 解析: unknown = JSON.parse(原始);
      if (Array.isArray(解析)) {
        const 合法 = 解析.filter(
          (x): x is 部分目标类型 =>
            typeof x === "string" && 可用类型.includes(x as 部分目标类型),
        );
        return 合法;
      }
    }
  } catch {
    // 存储不可用或被改坏时按默认一张表处理
  }
  return 可用类型.length ? [可用类型[0]!] : [];
};

const 写入表列表 = (方案: string, 列表: 部分目标类型[]) => {
  try {
    localStorage.setItem(表列表键(方案), JSON.stringify(列表));
  } catch {
    // 写入失败不影响当前会话
  }
};

const 对照开关键 = "chai.metricCompare";

interface 表视图Props {
  type: 部分目标类型;
  指标: 部分指标;
  投影: 共享投影;
  当量映射: Map<string, number>;
  分组: 分组[];
  配置摘要: 配置项[];
  方案: string;
  索引: number;
  可选类型: 部分目标类型[];
  页码: number;
  总历史数: number;
  对照行: 单元格行[] | null;
  对照改动: 改动片段[][];
  显示对照: boolean;
  字根表: ReadonlyMap<string, 元素>;
  翻页: (type: 部分目标类型, 方向: -1 | 1) => void;
  更改类型: (索引: number, 类型: 部分目标类型) => void;
  移除表: (索引: number) => void;
}

function 指标表视图({
  type,
  指标,
  投影,
  当量映射,
  分组,
  配置摘要,
  方案,
  索引,
  可选类型,
  页码,
  总历史数,
  对照行,
  对照改动,
  显示对照,
  字根表,
  翻页,
  更改类型,
  移除表,
}: 表视图Props) {
  const [详情, 设详情] = useState<单元格详情 | null>(null);
  const [详情位置, 设详情位置] = useState<详情位置>({
    组: "效率",
    子列: "整组",
  });
  const [说明展开, 设说明展开] = useState(false);
  const [行间排序, 设行间排序] = useState<"词频" | "重码数">("词频");
  const [复制状态, 设复制状态] = useState<"idle" | "ok" | "fail">("idle");
  const 复制计时 = useRef<number | undefined>(undefined);
  const 当前表容器 = useRef<HTMLDivElement>(null);
  const 对照表容器 = useRef<HTMLDivElement>(null);

  const 行 = useMemo<指标行[]>(() => 生成指标行(指标), [指标]);

  const 分层当量 = useMemo(
    () => 计算分层当量(投影, type, 指标.tiers ?? [], 当量映射),
    [投影, type, 指标, 当量映射],
  );
  const 内容 = useMemo(
    () => 生成内容(指标, 分层当量),
    [指标, 分层当量],
  );
  const 表最小宽 = useMemo(
    () =>
      层级列宽 +
      分组选项
        .filter((组) => 分组.includes(组))
        .reduce(
          (总, 组) =>
            总 +
            内容[组].reduce((和, 项) => 和 + (项.列宽 ?? 指法列宽), 0),
          0,
        ),
    [分组, 内容],
  );
  const 查询 = useMemo(
    () =>
      创建详情查询({
        type,
        tiers: 指标.tiers ?? [],
        lengths: (指标.levels ?? []).map((x) => x.length),
        投影,
        当量映射,
      } satisfies 详情参数),
    [type, 指标, 投影, 当量映射],
  );

  const 显示左右对照 = 显示对照 && !!对照行;

  useEffect(() => {
    if (!显示左右对照) return;
    const 当前表 = 当前表容器.current?.querySelector<HTMLElement>(
      ".ant-table-content",
    );
    const 对照表 = 对照表容器.current?.querySelector<HTMLElement>(
      ".ant-table-content",
    );
    if (!当前表 || !对照表) return;
    let 忽略来源: HTMLElement | null = null;
    const 绑定 = (源: HTMLElement, 目标: HTMLElement) => () => {
      // 是刚才程序同步触发的滚动事件就跳过，避免两张表来回抢滚动位置
      if (忽略来源 === 源) {
        忽略来源 = null;
        return;
      }
      const x = 源.scrollLeft;
      const 原位置 = 目标.scrollLeft;
      if (原位置 === x) return;
      忽略来源 = 目标;
      目标.scrollLeft = x;
      if (目标.scrollLeft === 原位置) 忽略来源 = null;
    };
    const 从当前滚 = 绑定(当前表, 对照表);
    const 从对照滚 = 绑定(对照表, 当前表);
    对照表.scrollLeft = 当前表.scrollLeft;
    当前表.addEventListener("scroll", 从当前滚, { passive: true });
    对照表.addEventListener("scroll", 从对照滚, { passive: true });
    return () => {
      当前表.removeEventListener("scroll", 从当前滚);
      对照表.removeEventListener("scroll", 从对照滚);
    };
  }, [显示左右对照, 对照行, 分组, 行, 表最小宽]);

  const 打开详情 = useCallback(
    (tier: string, group: string, subtype: string) => {
      设详情(查询.取(tier, group, subtype));
      设详情位置({ 组: group, 子列: subtype });
      设复制状态("idle");
      设说明展开(false);
      设行间排序("词频");
    },
    [查询],
  );

  const 打开数值明细 = (record: 指标行, 组: 分组, 列: 指标列) => {
    if (record.id === "weighted") return;
    const subtype = 组 === "离散" ? "合计" : 列.标签;
    打开详情(record.名称, 组, subtype);
  };

  const 关闭详情 = () => 设详情(null);

  const 处理复制 = useCallback(async () => {
    const 文本 = 详情?.复制(行间排序 === "重码数") ?? "";
    try {
      await navigator.clipboard.writeText(文本);
      设复制状态("ok");
    } catch {
      设复制状态("fail");
    }
    window.clearTimeout(复制计时.current);
    复制计时.current = window.setTimeout(() => 设复制状态("idle"), 1600);
  }, [详情, 行间排序]);

  const 可排重码 = (详情?.行重码数?.length ?? 0) > 0;
  const 显示行们 = useMemo(() => {
    const 行们 = 详情?.行 ?? [];
    const 数们 = 详情?.行重码数;
    if (
      行间排序 !== "重码数" ||
      !可排重码 ||
      !数们 ||
      数们.length !== 行们.length
    )
      return 行们;
    return 行们
      .map((行, i) => ({ 行, 数: 数们[i] ?? 0, i }))
      .sort((a, b) => b.数 - a.数 || a.i - b.i)
      .map((x) => x.行);
  }, [详情, 行间排序, 可排重码]);

  const 副标题文本 =
    行间排序 === "重码数" && 可排重码
      ? (详情?.副标题 ?? "").replace(
          "按组内选重字词字频之和从高到低排列",
          "按重码字数从多到少排列",
        )
      : (详情?.副标题 ?? "");

  const 条目索引 = useMemo(
    () => new Map(投影.全部条目.map((条) => [条.词, 条])),
    [投影],
  );

  const 详情表 = useMemo(() => {
    const 原行们 = 详情?.行 ?? [];
    const 占位 =
      原行们.length === 0 ||
      (原行们.length === 1 && 拼接片段(原行们[0]!) === "（无）");
    const 行们 = 占位 ? [] : (显示行们 ?? 原行们);
    const 列名: string[] = [];
    const 数据: 详情表行[] = [];
    const 加行 = (字段: Record<string, ReactNode>) => {
      数据.push({ key: 数据.length, ...字段 });
    };

    if (详情位置.组 === "效率" || 详情位置.组 === "类型") {
      列名.push("字词", "原码", "排名", "词频");
      const 词条们 =
        详情位置.组 === "效率"
          ? 行们.flatMap((行) =>
              拼接片段(行)
                .split(/\s+/)
                .filter(Boolean),
            )
          : 行们.map((行) => 拼接片段(行).split("\t")[0] ?? "");
      for (const 词 of 词条们) {
        const 条 = 条目索引.get(词);
        加行({
          字词: 词,
          原码: 条?.码 ?? "—",
          排名: 条 ? Math.abs(条.排名) + 1 : "—",
          词频: 条 ? String(条.频率) : "—",
        });
      }
    } else if (详情位置.组 === "离散") {
      列名.push("原码", "字词", "重码数");
      for (const 行 of 行们) {
        const 原码 = (行[0]?.文本 ?? "").replace(/\t$/, "");
        const 词们 = 行.slice(1).filter((段) => 段.文本 !== " ");
        加行({
          原码,
          字词: (
            <span>
              {词们.map((段, i) => (
                <span key={i}>
                  {i > 0 ? " " : null}
                  <span style={段.灰色 ? { color: "#999" } : undefined}>
                    {段.文本}
                  </span>
                </span>
              ))}
            </span>
          ),
          重码数: 词们.length,
        });
      }
    } else if (详情位置.子列 === "整组") {
      列名.push("键对", "字词");
      for (const 行 of 行们) {
        const [键对 = "", 词 = ""] = 拼接片段(行).split("\t");
        加行({ 键对, 字词: 词 });
      }
    } else if (详情位置.子列 === "当量") {
      列名.push("字词", "原码", "词频", "当量");
      for (const 行 of 行们) {
        const [词 = "", 码 = "", 词频 = "", 当量 = ""] = 拼接片段(行).split(
          "\t",
        );
        加行({ 字词: 词, 原码: 码, 词频, 当量 });
      }
    } else {
      列名.push("字词", "原码", "词频");
      for (const 行 of 行们) {
        const [词 = "", 码 = "", 词频 = ""] = 拼接片段(行).split("\t");
        加行({ 字词: 词, 原码: 码, 词频 });
      }
    }

    const 列: TableColumnsType<详情表行> = 列名.map((名) => ({
      title: 名,
      dataIndex: 名,
      key: 名,
    }));
    return { 列, 数据 };
  }, [详情, 详情位置, 显示行们, 条目索引]);

  const 列: TableColumnsType<指标行> = [
    {
      title: "层级",
      dataIndex: "名称",
      fixed: "left",
      width: 层级列宽,
    },
    ...分组选项
      .filter((组) => 分组.includes(组) && 内容[组].length > 0)
      .map((组) => ({
        title: 组,
        onHeaderCell: () =>
          组 === "离散" ? { className: "metric-group-divider" } : {},
        children: 内容[组].map((项) => ({
          title: 项.标签,
          width: 项.列宽 ?? 指法列宽,
          render: (_: unknown, record: 指标行) => {
            const value = 项.值(record.指标, record.名称);
            const 显示值 = 显示指标值(record, 项, value);
            if (record.id === "weighted") return 显示值;
            if (value == null || !Number.isFinite(value)) return 显示值;
            return (
              <Button
                type="link"
                size="small"
                onClick={() => 打开数值明细(record, 组, 项)}
              >
                {显示值}
              </Button>
            );
          },
        })),
      })),
  ];

  const 对照值 = useMemo(() => {
    const map = new Map<string, number | undefined>();
    for (const row of 对照行 ?? []) map.set(单元格键(row), row.value);
    return map;
  }, [对照行]);

  const 对照列: TableColumnsType<指标行> = [
    { title: "层级", dataIndex: "名称", fixed: "left", width: 层级列宽 },
    ...分组选项
      .filter((组) => 分组.includes(组) && 内容[组].length > 0)
      .map((组) => ({
        title: 组,
        onHeaderCell: () =>
          组 === "离散" ? { className: "metric-group-divider" } : {},
        children: 内容[组].map((项) => ({
          title: 项.标签,
          width: 项.列宽 ?? 指法列宽,
          render: (_: unknown, record: 指标行) => {
            const value = 对照值.get(
              单元格键({
                tier: record.名称,
                type: 组,
                subtype: 项.标签,
              }),
            );
            return 显示指标值(record, 项, value);
          },
        })),
      })),
  ];

  const 标题区 = (
    <Flex align="center" gap="small" style={{ marginBottom: 4 }}>
      <Select
        size="small"
        aria-label={`第${索引 + 1}张指标表编码范围`}
        value={type}
        onChange={(value) => 更改类型(索引, value)}
        options={可选类型.map((value) => ({
          value,
          label: 部分目标类型名称映射[value],
        }))}
        style={{ minWidth: 120 }}
      />
      <Button
        type="text"
        size="small"
        danger
        icon={<DeleteOutlined />}
        onClick={() => 移除表(索引)}
      >
        移除
      </Button>
    </Flex>
  );

  return (
    <div>
      {标题区}
      <Flex gap="small" align="flex-start">
        <div ref={当前表容器} style={{ flex: 1, minWidth: 0 }}>
          {显示左右对照 && (
            <Flex
              align="center"
              gap={8}
              style={{ minHeight: 22, marginBottom: 4 }}
            >
              <Typography.Text
                type="secondary"
                style={{ fontSize: 12, flexShrink: 0 }}
              >
                当前
              </Typography.Text>
            </Flex>
          )}
          <Table
            rowKey="id"
            size="small"
            className="metric-table-compact"
            columns={列}
            dataSource={行}
            scroll={{ x: 表最小宽 }}
            pagination={false}
          />
        </div>
        {显示左右对照 && 对照行 && (
          <div ref={对照表容器} style={{ flex: 1, minWidth: 0 }}>
            <Flex
              align="center"
              gap={8}
              style={{ minHeight: 22, marginBottom: 4 }}
            >
              <Typography.Text
                type="secondary"
                style={{ fontSize: 12, flexShrink: 0 }}
              >
                {`对照（上${页码 + 1}次变动）`}
              </Typography.Text>
              {对照改动.length > 0 && (
                <Tooltip
                  title={
                    <div
                      style={{
                        maxWidth: 460,
                        whiteSpace: "normal",
                        wordBreak: "break-word",
                      }}
                    >
                      <改动内容 段落={对照改动} 字根表={字根表} />
                    </div>
                  }
                  placement="topLeft"
                  mouseEnterDelay={0.15}
                >
                  <span style={{ flex: 1, minWidth: 0, display: "block" }}>
                    <改动行
                      段落={对照改动}
                      文本={段落文本(对照改动)}
                      字根表={字根表}
                    />
                  </span>
                </Tooltip>
              )}
              {总历史数 > 1 && (
                <Flex
                  align="center"
                  gap={0}
                  style={{ flexShrink: 0, marginLeft: "auto" }}
                >
                  <Button
                    type="text"
                    size="small"
                    icon={<ArrowLeftOutlined />}
                    title="较新一次"
                    aria-label="较新一次"
                    disabled={页码 === 0}
                    onClick={() => 翻页(type, -1)}
                    style={{ width: 20, minWidth: 20, height: 20 }}
                  />
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {页码 + 1}/{总历史数}
                  </Typography.Text>
                  <Button
                    type="text"
                    size="small"
                    icon={<ArrowRightOutlined />}
                    title="较早一次"
                    aria-label="较早一次"
                    disabled={页码 >= 总历史数 - 1}
                    onClick={() => 翻页(type, 1)}
                    style={{ width: 20, minWidth: 20, height: 20 }}
                  />
                </Flex>
              )}
            </Flex>
            <Table
              rowKey="id"
              size="small"
              className="metric-table-compact"
              columns={对照列}
              dataSource={行}
              scroll={{ x: 表最小宽 }}
              pagination={false}
            />
          </div>
        )}
      </Flex>
      <Modal
        open={详情 !== null}
        width={720}
        footer={null}
        title={
          <Flex
            align="center"
            justify="space-between"
            gap={12}
            style={{ paddingRight: 32 }}
          >
            <span style={{ fontWeight: 600 }}>{详情?.标题}</span>
            <Button
              size="small"
              icon={<CopyOutlined />}
              aria-label="复制完整数据"
              onClick={处理复制}
            >
              {复制状态 === "ok"
                ? "已复制"
                : 复制状态 === "fail"
                  ? "复制失败"
                  : "复制"}
            </Button>
          </Flex>
        }
        onCancel={关闭详情}
      >
        <Flex align="center" wrap="wrap" gap={6} style={{ marginBottom: 8 }}>
          <Button
            type="link"
            size="small"
            aria-label="说明"
            aria-expanded={说明展开}
            onClick={() => 设说明展开((v) => !v)}
            style={{ padding: 0, height: "auto" }}
          >
            说明
          </Button>
          {可排重码 && (
            <Flex align="center" gap={4}>
              <Button
                size="small"
                type={行间排序 === "词频" ? "primary" : "default"}
                aria-pressed={行间排序 === "词频"}
                onClick={() => 设行间排序("词频")}
              >
                按词频排
              </Button>
              <Button
                size="small"
                type={行间排序 === "重码数" ? "primary" : "default"}
                aria-pressed={行间排序 === "重码数"}
                onClick={() => 设行间排序("重码数")}
              >
                按重码数排
              </Button>
            </Flex>
          )}
        </Flex>
        {说明展开 && (
          <div
            style={{
              marginBottom: 8,
              padding: "4px 8px",
              border: "1px solid rgba(0,0,0,0.06)",
              borderRadius: 4,
              background: "rgba(0,0,0,0.02)",
              color: "#00000073",
              fontSize: 12,
              lineHeight: 1.6,
              maxHeight: 120,
              overflowY: "auto",
            }}
          >
            {副标题文本
              .split(" · ")
              .filter(Boolean)
              .map((条目, i) => (
                <div key={i}>· {条目}</div>
              ))}
          </div>
        )}
        <Table
          rowKey="key"
          size="small"
          columns={详情表.列}
          dataSource={详情表.数据}
          pagination={{ pageSize: 20, showSizeChanger: false }}
        />
      </Modal>
    </div>
  );
}

export default function MetricTable() {
  const 方案 = useAtomValue(方案序列号原子);
  const [, 评估] = useAtomValueUnwrapped(如编码结果原子);
  const 联合条目 = useAtomValueUnwrapped(联合结果原子);
  const 可用类型 = useMemo(
    () => 类型列.filter((x) => 评估[x] != null),
    [评估],
  );
  const [分组, 设分组] = useState<分组[]>([...分组选项]);
  const 配置摘要 = useAtomValue(配置摘要原子);
  const 用户当量 = useAtomValue(用户当量映射原子);
  const 默认当量 = useAtomValue(默认当量原子);
  const 当量映射 = (用户当量 ?? 默认当量) as Map<string, number>;
  const [表状态, 设表状态] = useState<{
    方案: string;
    列表: 部分目标类型[];
  } | null>(null);
  const 当前列表 = useMemo(() => {
    if (表状态 && 表状态.方案 === 方案) return 表状态.列表;
    return 读取表列表(方案, 可用类型);
  }, [表状态, 方案, 可用类型]);
  const 设置表列表 = useCallback(
    (next: 部分目标类型[]) => {
      设表状态({ 方案, 列表: next });
      写入表列表(方案, next);
    },
    [方案],
  );
  const [对照表, 设对照表] = useState<
    Partial<Record<部分目标类型, 快照项[]>>
  >({});
  const [对照页码, 设对照页码] = useState<
    Partial<Record<部分目标类型, number>>
  >({});
  const [显示对照开关, 设显示对照开关] = useState(() => {
    try {
      return localStorage.getItem(对照开关键) === "1";
    } catch {
      return false;
    }
  });
  const 切换显示对照 = (checked: boolean) => {
    设显示对照开关(checked);
    try {
      localStorage.setItem(对照开关键, checked ? "1" : "0");
    } catch {
      // 忽略存储失败
    }
  };
  const 上报数据 = useCallback(
    (type: 部分目标类型, 行: 单元格行[]) => {
      const 历史 = 记录数值(type, 行, 配置摘要, 方案);
      设对照表((prev) =>
        prev[type] === 历史 ? prev : { ...prev, [type]: 历史 },
      );
      设对照页码((prev) =>
        (prev[type] ?? 0) === 0 ? prev : { ...prev, [type]: 0 },
      );
    },
    [配置摘要, 方案],
  );
  const 全码投影 = useMemo(
    () => 构建共享投影(联合条目, true),
    [联合条目],
  );
  const 简码投影 = useMemo(
    () => 构建共享投影(联合条目, false),
    [联合条目],
  );
  const 全部快照 = useMemo(
    () =>
      可用类型.flatMap((type) => {
        const 指标 = 评估[type];
        if (!指标) return [];
        const 投影 = type.endsWith("_full") ? 全码投影 : 简码投影;
        const 分层当量 = 计算分层当量(
          投影,
          type,
          指标.tiers ?? [],
          当量映射,
        );
        return [[type, 生成快照行(指标, 分层当量)] as const];
      }),
    [可用类型, 评估, 全码投影, 简码投影, 当量映射],
  );
  useLayoutEffect(() => {
    for (const [type, 快照行] of 全部快照) {
      上报数据(type, 快照行);
    }
  }, [全部快照, 上报数据]);
  const 翻页 = (type: 部分目标类型, 方向: -1 | 1) => {
    const 总数 = 对照表[type]?.length ?? 0;
    if (总数 < 2) return;
    设对照页码((prev) => {
      const 当前 = Math.min(prev[type] ?? 0, 总数 - 1);
      const 目标 = Math.min(Math.max(当前 + 方向, 0), 总数 - 1);
      return 目标 === 当前 ? prev : { ...prev, [type]: 目标 };
    });
  };
  const 联合翻页 = (方向: -1 | 1) => {
    设对照页码((prev) => {
      const next = { ...prev };
      for (const type of new Set(当前列表)) {
        const 总数 = 对照表[type]?.length ?? 0;
        if (总数 < 2) continue;
        const 当前 = Math.min(prev[type] ?? 0, 总数 - 1);
        const 目标 = Math.min(Math.max(当前 + 方向, 0), 总数 - 1);
        if (目标 !== 当前) next[type] = 目标;
      }
      return next;
    });
  };
  const 清空对照 = () => {
    清空对照历史(方案);
    设对照表({});
    设对照页码({});
  };
  const 添加表 = () => {
    const 未显示 = 可用类型.find((type) => !当前列表.includes(type));
    const 新类型 =
      未显示 ?? 当前列表[当前列表.length - 1] ?? 可用类型[0];
    if (!新类型) return;
    设置表列表([...当前列表, 新类型]);
  };
  const 更改类型 = (index: number, 类型: 部分目标类型) => {
    const next = [...当前列表];
    next[index] = 类型;
    设置表列表(next);
  };
  const 移除表 = (index: number) => {
    设置表列表(当前列表.filter((_, i) => i !== index));
  };
  const { 名称映射: 字根表 } = useAtomValueUnwrapped(全部合法元素原子);

  if (可用类型.length === 0)
    return <Typography.Text>暂无编码指标</Typography.Text>;

  if (当前列表.length === 0)
    return (
      <Flex gap="small">
        <Button
          type="dashed"
          size="small"
          icon={<PlusOutlined />}
          onClick={添加表}
        >
          添加表
        </Button>
      </Flex>
    );

  const 有过对照 = 当前列表.some(
    (type) => (对照表[type]?.length ?? 0) > 0,
  );
  const 有多次对照 = 当前列表.some(
    (type) => (对照表[type]?.length ?? 0) > 1,
  );
  const 可联合翻 = (方向: -1 | 1) =>
    当前列表.some((type) => {
      const 总数 = 对照表[type]?.length ?? 0;
      if (总数 < 2) return false;
      const 当前 = Math.min(对照页码[type] ?? 0, 总数 - 1);
      return 方向 < 0 ? 当前 > 0 : 当前 < 总数 - 1;
    });

  return (
    <Flex vertical gap="small">
      <Flex vertical gap={4} className="metric-global-toolbar">
        <Flex gap="small" wrap align="center">
          <Select
            mode="multiple"
            aria-label="显示指标"
            value={分组}
            onChange={设分组}
            options={分组选项.map((value) => ({ value, label: value }))}
            style={{ minWidth: 180 }}
          />
          <Flex align="center" gap={4}>
            <Switch
              size="small"
              checked={显示对照开关}
              onChange={切换显示对照}
              aria-label="显示对照"
            />
            <span style={{ fontSize: 12 }}>显示对照</span>
          </Flex>
          <Button
            type="dashed"
            size="small"
            icon={<PlusOutlined />}
            onClick={添加表}
          >
            添加表
          </Button>
          {显示对照开关 && (
            <Flex
              align="center"
              gap={4}
              style={{ marginLeft: "auto", flexWrap: "wrap" }}
            >
              {当前列表.length > 1 && 有多次对照 && (
                <Flex align="center" gap={0}>
                  <Button
                    type="text"
                    size="small"
                    icon={<LeftOutlined />}
                    title="所有表较新一次"
                    aria-label="所有表较新一次"
                    disabled={!可联合翻(-1)}
                    onClick={() => 联合翻页(-1)}
                    style={{ minWidth: 24, height: 24 }}
                  />
                  <Button
                    type="text"
                    size="small"
                    icon={<RightOutlined />}
                    title="所有表较早一次"
                    aria-label="所有表较早一次"
                    disabled={!可联合翻(1)}
                    onClick={() => 联合翻页(1)}
                    style={{ minWidth: 24, height: 24 }}
                  />
                </Flex>
              )}
              <Popconfirm
                title="清空所有表的对照记录？"
                description="清空后不可恢复。"
                okText="清空"
                cancelText="取消"
                okButtonProps={{ danger: true }}
                disabled={!有过对照}
                onConfirm={清空对照}
              >
                <Button
                  type="text"
                  size="small"
                  danger
                  icon={<ClearOutlined />}
                  title="清空所有表的对照记录"
                  aria-label="清空对照"
                  disabled={!有过对照}
                  style={{ paddingInline: 6, height: 24, fontSize: 12 }}
                >
                  清空对照
                </Button>
              </Popconfirm>
            </Flex>
          )}
        </Flex>
        {显示对照开关 && !有过对照 && (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            改动配置后右侧出现对照
          </Typography.Text>
        )}
      </Flex>
      {当前列表.map((type, index) => {
        const 指标 = 评估[type];
        if (!指标) return null;
        const 历史 = 对照表[type] ?? [];
        const 页 = Math.min(对照页码[type] ?? 0, Math.max(历史.length - 1, 0));
        const 当前页 = 历史[页];
        const 显示对照 = 显示对照开关 && !!当前页;
        return (
          <指标表视图
            key={`${type}-${index}`}
            type={type}
            指标={指标}
            投影={type.endsWith("_full") ? 全码投影 : 简码投影}
            当量映射={当量映射}
            分组={分组}
            配置摘要={配置摘要}
            方案={方案}
            索引={index}
            可选类型={可用类型}
            页码={页}
            总历史数={历史.length}
            对照行={显示对照 ? 当前页!.行 : null}
            对照改动={当前页?.改动 ?? []}
            显示对照={显示对照}
            字根表={字根表}
            翻页={翻页}
            更改类型={更改类型}
            移除表={移除表}
          />
        );
      })}
    </Flex>
  );
}