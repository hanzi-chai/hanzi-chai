import { Button, Checkbox, Input } from "antd";
import type { ColumnType } from "antd/es/table";
import type { 强类型元素位或编码 } from "hanzi-chai";
import { type Key, type ReactNode, useMemo, useState } from "react";
import { useAtomValue, 字库原子 } from "~/atoms";
import { 匹配元素搜索, 获取元素搜索候选 } from "~/element-filter";

export interface ElementFilterItem {
  element?: 强类型元素位或编码;
  node: ReactNode;
}

const ElementFilterDropdown = ({
  allValues,
  setSelectedKeys,
  selectedKeys,
  confirm,
  clearFilters,
}: {
  allValues: ReadonlyMap<string, ElementFilterItem>;
  setSelectedKeys: (keys: Key[]) => void;
  selectedKeys: Key[];
  confirm: () => void;
  clearFilters?: () => void;
}) => {
  const 字库 = useAtomValue(字库原子);
  const [search, setSearch] = useState("");
  const entries = useMemo(
    () =>
      [...allValues]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, { element, node }]) => ({
          key,
          node,
          候选: 获取元素搜索候选(key, element, 字库),
        })),
    [allValues, 字库],
  );
  const filteredEntries = useMemo(
    () => entries.filter(({ 候选 }) => 匹配元素搜索(候选, search)),
    [entries, search],
  );
  return (
    <div className="flex flex-col gap-2 p-3 w-48">
      <Input
        size="small"
        placeholder="搜索元素…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        allowClear
      />
      <div className="flex flex-col overflow-y-auto max-h-60">
        {filteredEntries.map(({ key, node }) => (
          <div key={key} className="px-1 py-0.5 rounded hover:bg-gray-50">
            <Checkbox
              checked={selectedKeys.includes(key)}
              onChange={(e) =>
                setSelectedKeys(
                  e.target.checked
                    ? [...selectedKeys, key]
                    : selectedKeys.filter((k) => k !== key),
                )
              }
            >
              <span className="leading-tight">{node}</span>
            </Checkbox>
          </div>
        ))}
      </div>
      <div className="flex justify-end gap-2 pt-1 border-t border-gray-100">
        <Button size="small" onClick={() => clearFilters?.()}>
          重置
        </Button>
        <Button size="small" type="primary" onClick={() => confirm()}>
          确认
        </Button>
      </div>
    </div>
  );
};

export function 获取元素列筛选属性<T>(
  allValues: ReadonlyMap<string, ElementFilterItem>,
  getKey: (record: T) => string | undefined,
): Pick<ColumnType<T>, "filterDropdown" | "onFilter"> {
  const filterDropdown: ColumnType<T>["filterDropdown"] = ({
    setSelectedKeys,
    selectedKeys,
    confirm,
    clearFilters,
  }) => (
    <ElementFilterDropdown
      allValues={allValues}
      setSelectedKeys={setSelectedKeys}
      selectedKeys={selectedKeys}
      confirm={confirm}
      clearFilters={clearFilters}
    />
  );
  return {
    filterDropdown,
    onFilter: (value, record) => {
      const key = getKey(record);
      return key !== undefined && key === value;
    },
  };
}
