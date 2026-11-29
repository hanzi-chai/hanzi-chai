import type { SelectProps } from "antd";
import { Select } from "antd";
import { type 元素, 复合体, 字符, 部件 } from "hanzi-chai";
import { useMemo, useState } from "react";
import {
  useAtomValue,
  useAtomValueUnwrapped,
  全部合法元素原子,
  字库原子,
} from "~/atoms";
import { CharacterDisplay, ElementDisplay } from "./Utils";

export default function RootCandidateSelect({
  候选元素,
  ...props
}: SelectProps<string> & { 候选元素?: 元素[] }) {
  const 字库 = useAtomValue(字库原子);
  const { 字符列表, 字形列表, 名称映射 } = useAtomValueUnwrapped(
    全部合法元素原子,
  );
  const [搜索, 设搜索] = useState("");
  const options = useMemo(() => {
    const term = 搜索.trim();
    const pool = 候选元素 ?? [...字符列表, ...字形列表];
    const result: { value: string; label: React.ReactNode }[] = [];
    const 其余: typeof result = [];
    if (term || pool.length <= 200) {
      for (const item of pool) {
        const name = item.获取名称();
        const shapes =
          item instanceof 字符
            ? (字库.查询字符的字形(item) ?? [])
            : item instanceof 部件 || item instanceof 复合体
              ? [item]
              : [];
        if (
          name.includes(term) ||
          shapes.some(
            (shape) =>
              shape.标准笔顺.startsWith(term) || shape.name?.includes(term),
          )
        ) {
          const 命中 =
            term &&
            (name === term || shapes.some((形) => 形.标准笔顺 === term));
          const 列表 = !term || 命中 ? result : 其余;
          if (列表 === 其余 && 列表.length >= 5) continue;
          列表.push({
            value: name,
            label:
              item instanceof 字符 ? (
                <span className="flex gap-1">
                  <CharacterDisplay character={item} />
                  <span className="text-[0.8em]">{item.十六进制()}</span>
                </span>
              ) : (
                <ElementDisplay element={item} />
              ),
          });
        }
      }
    }
    result.push(...其余.slice(0, Math.max(0, 5 - result.length)));
    const current = props.value ? 名称映射.get(props.value) : undefined;
    if (current && !result.some(({ value }) => value === props.value)) {
      result.unshift({
        value: props.value!,
        label: <ElementDisplay element={current} />,
      });
    }
    return result;
  }, [候选元素, 字符列表, 字形列表, 名称映射, 字库, 搜索, props.value]);
  return (
    <Select
      {...props}
      showSearch
      filterOption={false}
      onSearch={设搜索}
      options={options}
    />
  );
}
