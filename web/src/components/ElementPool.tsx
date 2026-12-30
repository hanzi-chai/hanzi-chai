import { SearchOutlined } from "@ant-design/icons";
import {
  Button,
  Checkbox,
  Flex,
  Input,
  Modal,
  Pagination,
  Select,
  Typography,
} from "antd";
import { type 元素, 字符, 解析字形ID } from "hanzi-chai";
import { atomWithStorage } from "jotai/utils";
import { useDeferredValue, useMemo, useState } from "react";
import { useAtom, useAtomValue, 可拖拽原子, 字库原子, 字形字符映射原子 } from "~/atoms";
import {
  type 字符字形偏好,
  字符字形偏好列表,
  搜索元素,
  构建元素搜索索引,
} from "~/element-search";
import Classifier from "./Classifier";
import { CharacterWithTooltip } from "./Utils";

const 使用康熙部首原子 = atomWithStorage("使用康熙部首", false);
const 使用部首补充原子 = atomWithStorage("使用部首补充", false);
/** 「推荐相似字根」开关：控制 ElementAdder 里 RootRecommendation 的确认气泡是否弹出。
 *  开关本体在元素池的显示选项里，但生效点在编码页的添加按钮——两处共用这一个原子。 */
export const 相似字根推荐原子 = atomWithStorage("相似字根推荐", true);
const 隐藏旧版私用区原子 = atomWithStorage("隐藏旧版私用区", true);

const 字符字形偏好原子 = atomWithStorage<字符字形偏好>(
  "字符字形偏好",
  "显示字符和不能被字符唯一对应的字形",
);

const 元素键 = (element: 元素) =>
  element instanceof 字符 ? `字符-${element.十六进制()}` : element.获取名称();

export default function ElementPool({
  type,
  content,
}: {
  type: string;
  content: 元素[];
}) {
  const [page, setPage] = useState(1);
  const pageSize = 100;
  const [input, setInput] = useState("");
  const 字库 = useAtomValue(字库原子);
  const 可拖拽 = useAtomValue(可拖拽原子);
  const [isOpen, setOpen] = useState(false);
  const [显示康熙部首, 设置康熙部首] = useAtom(使用康熙部首原子);
  const [显示部首补充, 设置部首补充] = useAtom(使用部首补充原子);
  const [推荐相似字根, 设置推荐相似字根] = useAtom(相似字根推荐原子);
  const [隐藏旧版私用区, 设置隐藏旧版私用区] = useAtom(隐藏旧版私用区原子);
  const [字符字形偏好, 设置字符字形偏好] = useAtom(字符字形偏好原子);
  const 字形字符映射 = useAtomValue(字形字符映射原子);
  const 搜索索引 = useMemo(
    () =>
      type === "字根"
        ? 构建元素搜索索引(content, 字库, 字形字符映射, {
            字符字形偏好,
            显示康熙部首,
            显示部首补充,
            隐藏旧版私用区,
          })
        : undefined,
    [
      content,
      type,
      字库,
      字形字符映射,
      字符字形偏好,
      显示康熙部首,
      显示部首补充,
      隐藏旧版私用区,
    ],
  );
  const 延迟输入 = useDeferredValue(input);
  const filtered = useMemo(() => {
    if (!搜索索引) return content;
    const 搜索文本 = 延迟输入.trim();
    const 搜索字形ID = /^(?:(?:字形-|0x)[0-9a-f]{1,5}|[0-9a-f]{5})$/i.test(
      搜索文本,
    )
      ? 解析字形ID(搜索文本)
      : undefined;
    return 搜索元素(搜索索引, 延迟输入, 搜索字形ID, 字库);
  }, [搜索索引, 延迟输入, 字库, content]);
  const range = filtered.slice((page - 1) * pageSize, page * pageSize);
  return (
    <Flex vertical gap="middle" align="center">
      {type === "字根" && (
        <>
          <Flex align="baseline" justify="center">
            显示康熙部首：
            <Checkbox
              checked={显示康熙部首}
              onChange={(e) => 设置康熙部首(e.target.checked)}
            />
            &nbsp; 显示部首补充：
            <Checkbox
              checked={显示部首补充}
              onChange={(e) => 设置部首补充(e.target.checked)}
            />
          </Flex>
          <Flex>
            推荐相似字根：
            <Checkbox
              checked={推荐相似字根}
              onChange={(e) => 设置推荐相似字根(e.target.checked)}
            />
            &nbsp; 隐藏旧版私用区：
            <Checkbox
              checked={隐藏旧版私用区}
              onChange={(e) => 设置隐藏旧版私用区(e.target.checked)}
            />
          </Flex>
          <Flex>
            字符字形偏好：
            <Select
              value={字符字形偏好}
              onChange={(value) => {
                设置字符字形偏好(value);
                setPage(1);
              }}
              options={字符字形偏好列表.map((value) => ({
                value,
                label: value,
              }))}
            />
          </Flex>
          <Input
            placeholder="输入笔画（12345）、汉字或字形 ID 搜索"
            onChange={(event) => {
              setInput(event.target.value);
              setPage(1);
            }}
            prefix={<SearchOutlined />}
          />
        </>
      )}
      {type === "笔画" && (
        <>
          <Typography.Text>
            您需要首先将笔画分为若干个类别，然后将代表类别的数字放到键盘上。
          </Typography.Text>
          <Button onClick={() => setOpen(true)}>配置笔画分类</Button>
          <Modal
            open={isOpen}
            title="笔画分类"
            footer={false}
            onCancel={() => setOpen(false)}
          >
            <Classifier />
          </Modal>
        </>
      )}
      <Flex wrap="wrap" className="p-2 border border-black w-full">
        {range.map((x) => (
          <CharacterWithTooltip
            key={元素键(x)}
            element={x}
            可拖拽={可拖拽}
          />
        ))}
      </Flex>
      {filtered.length > pageSize && (
        <Pagination
          current={page}
          onChange={(page) => {
            setPage(page);
          }}
          showSizeChanger={false}
          total={filtered.length}
          pageSize={pageSize}
        />
      )}
    </Flex>
  );
}
