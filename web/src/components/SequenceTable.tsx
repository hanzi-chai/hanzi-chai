import { type ProColumns, ProTable } from "@ant-design/pro-components";
import { Button, Flex, Input, Space } from "antd";
import { type 字符, 序列化, 总序列化, 识别符 } from "hanzi-chai";
import { range } from "lodash-es";
import { useMemo, useState } from "react";
import {
  useAtom,
  useAtomValue,
  useAtomValueUnwrapped,
  优先简码原子,
  优先简码映射原子,
  如编码结果原子,
  字库原子,
  最大码长原子,
  type 联合条目,
  联合结果原子,
} from "~/atoms";
import { exportTSV } from "~/utils";
import {
  type ElementFilterItem,
  获取元素列筛选属性,
} from "./ElementColumnFilter";
import { use多重排序 } from "./table-sort";
import { CodePositionDisplay, Select } from "./Utils";

export function 编码渲染({ code, rank }: { code: string; rank: number }) {
  return (
    <span className={rank > 0 ? "text-red-500" : ""}>
      {code}
      {rank > 0 ? `[${rank}]` : ""}
    </span>
  );
}

const ExportCode = () => {
  const [code] = useAtomValueUnwrapped(如编码结果原子);
  return (
    <Button
      onClick={() => {
        const tsv: string[][] = [];
        for (const x of code) {
          tsv.push([
            x.词,
            x.全码,
            x.全码排名.toString(),
            x.简码,
            x.简码排名.toString(),
          ]);
        }
        exportTSV(tsv, "code.txt");
      }}
    >
      导出码表
    </Button>
  );
};

const getColumnSearchProps = (
  dataIndex: "词" | "全码" | "简码",
): ProColumns<联合条目> => ({
  filterDropdown: ({
    setSelectedKeys,
    selectedKeys,
    confirm,
    clearFilters,
  }) => (
    <Flex vertical align="flex-end" gap="middle" className="p-4">
      <Input
        value={selectedKeys[0]}
        onChange={(e) =>
          setSelectedKeys(e.target.value ? [e.target.value] : [])
        }
      />
      <Space>
        <Button onClick={() => clearFilters?.()}>重置</Button>
        <Button type="primary" onClick={() => confirm()}>
          搜索
        </Button>
      </Space>
    </Flex>
  ),
  onFilter: (value, record) => {
    const entry = record[dataIndex];
    const text = Array.isArray(entry)
      ? entry.map((x) => x.获取名称()).join("")
      : entry;
    try {
      return new RegExp(String(value), "u").test(text);
    } catch {
      return text.includes(String(value));
    }
  },
});

interface PendingChange {
  level: number;
  word: 字符[];
  sources: string[][];
}

function CommitShortCodeButton({
  pendingChanges,
  onCommit,
}: {
  pendingChanges: Map<string, PendingChange>;
  onCommit: () => void;
}) {
  const [优先简码列表, set优先简码] = useAtom(优先简码原子);
  const 原始字库 = useAtomValue(字库原子);

  const getEntryHash = (entry: { word: string; sources: string[][] }) => {
    if (!原始字库) return null;
    const chars: 字符[] = [];
    for (const c of entry.word) {
      const ch = 原始字库.校验字符(c);
      if (!ch) return null;
      chars.push(ch.character);
    }
    return 识别符(chars, entry.sources);
  };

  const commit = () => {
    if (!原始字库 || pendingChanges.size === 0) return;
    let newList = [...优先简码列表];
    for (const [hash, { level, word, sources }] of pendingChanges) {
      if (level === -1) {
        newList = newList.filter((entry) => getEntryHash(entry) !== hash);
      } else {
        const idx = newList.findIndex((entry) => getEntryHash(entry) === hash);
        if (idx >= 0) {
          newList = newList.map((entry, i) =>
            i === idx ? { ...entry, level } : entry,
          );
        } else {
          newList.push({
            word: word.map((c) => c.获取名称()).join(""),
            sources,
            level,
          });
        }
      }
    }
    set优先简码(newList);
    onCommit();
  };

  const count = pendingChanges.size;
  return (
    <Space>
      <Button disabled={count === 0} onClick={onCommit}>
        重置 ({count})
      </Button>
      <Button type="primary" disabled={count === 0} onClick={commit}>
        确认 ({count})
      </Button>
    </Space>
  );
}

export default function SequenceTable() {
  const 最大码长 = useAtomValue(最大码长原子);
  const 联合结果 = useAtomValueUnwrapped(联合结果原子);
  const 优先简码映射 = useAtomValue(优先简码映射原子);
  const [pendingChanges, setPendingChanges] = useState<
    Map<string, PendingChange>
  >(new Map());

  const dataSource = useMemo(
    () =>
      联合结果.map((x, key) => ({ ...x, key })).sort((a, b) => b.频率 - a.频率),
    [联合结果],
  );
  const { 列排序, onChange } = use多重排序<联合条目>("编码", [
    "词",
    "频率",
    "all",
    "全码",
    "简码",
    ...range(最大码长).map((i) => `元素-${i}`),
  ]);

  const columns: ProColumns<联合条目>[] = [
    {
      ...列排序("词", "名称", (a, b) =>
        a.词
          .map((c) => c.获取名称())
          .join("")
          .localeCompare(b.词.map((c) => c.获取名称()).join("")),
      ),
      dataIndex: "词",
      width: 96,
      ...getColumnSearchProps("词"),
      render: (_, record) => (
        <span>{record.词.map((c) => c.获取名称()).join("")}</span>
      ),
    },
    {
      ...列排序("频率", "频率", (a, b) => a.频率 - b.频率),
      dataIndex: "频率",
      width: 96,
    },
    {
      title: "拼音",
      dataIndex: "拼音来源列表",
      render: (_, record) =>
        record.拼音来源列表.map((x) => x.join(" ")).join(", "),
      width: 128,
    },
    {
      ...列排序("all", "全部元素", (a, b) =>
        总序列化(a.元素序列.元素序列).localeCompare(
          总序列化(b.元素序列.元素序列),
        ),
      ),
      render: (_, record) => {
        return (
          <Space>
            {record.元素序列.元素序列.map((element, index) => (
              <CodePositionDisplay key={index} element={element} />
            ))}
          </Space>
        );
      },
      width: 128,
      ellipsis: true,
    },
  ];

  for (const i of Array(最大码长).keys()) {
    const allValues: Map<string, ElementFilterItem> = new Map();
    for (const { 元素序列 } of dataSource) {
      const element = 元素序列.元素序列[i];
      if (element !== undefined) {
        const text = 序列化(element);
        allValues.set(text, {
          element,
          node: <CodePositionDisplay element={element} />,
        });
      }
    }
    columns.push({
      ...列排序(`元素-${i}`, `元素 ${i + 1}`, (a, b) =>
        序列化(a.元素序列.元素序列[i]).localeCompare(
          序列化(b.元素序列.元素序列[i]),
        ),
      ),
      render: (_, record) => {
        const element = record.元素序列.元素序列[i];
        return element ? <CodePositionDisplay element={element} /> : null;
      },
      width: 96,
      ...获取元素列筛选属性<联合条目>(allValues, (record) => {
        const element = record.元素序列.元素序列[i];
        return element === undefined ? undefined : 序列化(element);
      }),
      ellipsis: true,
    });
  }

  columns.push(
    {
      title: "简码级数",
      key: "action",
      width: 128,
      render: (_, record) => {
        const hash = 识别符(record.词, record.拼音来源列表);
        const committedLevel = 优先简码映射.get(hash) ?? -1;
        const pending = pendingChanges.get(hash);
        const effectiveLevel =
          pending !== undefined ? pending.level : committedLevel;
        return (
          <Select
            size="small"
            value={effectiveLevel}
            className={
              pending !== undefined ? "outline outline-orange-400 rounded" : ""
            }
            options={[-1, ...Array(最大码长 + 1).keys()].map((x) => ({
              label: x === -1 ? "默认" : x.toString(),
              value: x,
            }))}
            onChange={(value) => {
              const newMap = new Map(pendingChanges);
              newMap.set(hash, {
                level: value,
                word: record.词,
                sources: record.拼音来源列表,
              });
              setPendingChanges(newMap);
            }}
          />
        );
      },
      filters: true,
      onFilter: (value, record) => {
        const hash = 识别符(record.词, record.拼音来源列表);
        const level = 优先简码映射.get(hash) ?? -1;
        return level.toString() === value;
      },
      valueEnum: Object.fromEntries(
        [...range(0, 最大码长 + 1), -1].map((x) => [
          x,
          x === -1 ? "默认" : `${x} 级简码`,
        ]),
      ),
    },
    {
      ...列排序("全码", "全码", (a, b) => a.全码.localeCompare(b.全码)),
      width: 96,
      render: (_, record) => (
        <编码渲染 code={record.全码} rank={Math.abs(record.全码排名)} />
      ),
      ...getColumnSearchProps("全码"),
    },
    {
      ...列排序("简码", "简码", (a, b) => a.简码.localeCompare(b.简码)),
      width: 96,
      render: (_, record) => (
        <编码渲染 code={record.简码} rank={Math.abs(record.简码排名)} />
      ),
      ...getColumnSearchProps("简码"),
    },
  );

  return (
    <ProTable<联合条目>
      scroll={{ y: 1080 }}
      columns={columns}
      dataSource={dataSource}
      onChange={onChange}
      size="small"
      pagination={{ pageSize: 100 }}
      search={false}
      defaultSize="small"
      toolBarRender={() => [
        <ExportCode key={3} />,
        <CommitShortCodeButton
          key={4}
          pendingChanges={pendingChanges}
          onCommit={() => setPendingChanges(new Map())}
        />,
      ]}
    />
  );
}
