import { Button, Flex, Popover, Tooltip } from "antd";
import {
  type 元素,
  type 基本分析,
  type 复合体,
  格式化字形ID,
  解析自定义拆分字形,
  部件,
  部件字根,
  type 默认部件分析,
} from "hanzi-chai";
import { useState } from "react";
import {
  useAddAtom,
  useAtomValue,
  useAtomValueUnwrapped,
  useRemoveAtom,
  全部合法元素原子,
  分析配置原子,
  动态分析原子,
  动态自定义拆分原子,
  字库原子,
  强类型自定义分析原子,
  数据配置原子,
  自定义拆分原子,
} from "~/atoms";
import ElementSelect from "./ElementSelect";
import GlyphView from "./GlyphView";
import { BoxedElementWithTooltip, DeleteButton, PlusButton } from "./Utils";

const Customize = ({
  component,
  initialValues,
}: {
  component: 部件 | 复合体;
  initialValues: 元素[];
}) => {
  const add = useAddAtom(自定义拆分原子);
  const { 笔画列表 } = useAtomValueUnwrapped(全部合法元素原子);
  const [content, setContent] = useState<元素[]>(initialValues);
  return (
    <Flex vertical gap="small">
      <Flex gap="small" wrap="wrap">
        {content.map((x, i) => (
          <Flex key={i} align="center">
            <ElementSelect
              className="w-24"
              onlyRootsAndStrokes
              value={x}
              onChange={(v) =>
                setContent(content.map((c, j) => (j === i ? v : c)))
              }
            />
            <DeleteButton
              onClick={() => setContent(content.filter((_, j) => j !== i))}
            />
          </Flex>
        ))}
        <PlusButton onClick={() => setContent([...content, 笔画列表[0]!])} />
      </Flex>
      <Flex gap="small">
        <Button
          type="primary"
          onClick={() =>
            add(
              component.获取名称(),
              content.map((x) => x.获取名称()),
            )
          }
        >
          提交
        </Button>
      </Flex>
    </Flex>
  );
};

const DynamicCustomize = ({
  component,
  initialValues,
}: {
  component: 部件 | 复合体;
  initialValues: 元素[][];
}) => {
  const add = useAddAtom(动态自定义拆分原子);
  const { 笔画列表 } = useAtomValueUnwrapped(全部合法元素原子);
  const [content, setContent] = useState<元素[][]>(initialValues);
  return (
    <Flex vertical gap="small">
      {content.map((group, i) => (
        <Flex key={i} gap="small" align="center" wrap="wrap">
          {group.map((x, j) => (
            <Flex key={j} align="center">
              <ElementSelect
                className="w-24"
                onlyRootsAndStrokes
                includeOptional
                value={x}
                onChange={(v) =>
                  setContent(
                    content.map((g, gi) =>
                      gi === i ? g.map((c, ci) => (ci === j ? v : c)) : g,
                    ),
                  )
                }
              />
              <DeleteButton
                onClick={() =>
                  setContent(
                    content.map((g, gi) =>
                      gi === i ? g.filter((_, ci) => ci !== j) : g,
                    ),
                  )
                }
              />
            </Flex>
          ))}
          <PlusButton
            onClick={() =>
              setContent(
                content.map((g, gi) => (gi === i ? [...g, 笔画列表[0]!] : g)),
              )
            }
          />
          <Button
            size="small"
            onClick={() => setContent(content.filter((_, gi) => gi !== i))}
          >
            删除组
          </Button>
        </Flex>
      ))}
      <Flex gap="small">
        <Button onClick={() => setContent([...content, [笔画列表[0]!]])}>
          添加组
        </Button>
        <Button
          type="primary"
          onClick={() =>
            add(
              component.获取名称(),
              content.map((g) => g.map((x) => x.获取名称())),
            )
          }
        >
          提交
        </Button>
      </Flex>
    </Flex>
  );
};

export default function ResultSummary({
  glyph,
  analysis,
}: {
  glyph: 部件 | 复合体;
  analysis: 基本分析 | 默认部件分析;
}) {
  let 字根序列 = analysis.字根序列;
  if ("被覆盖拆分方式" in analysis && analysis.被覆盖拆分方式) {
    字根序列 = analysis.被覆盖拆分方式.拆分方式.map((x) => x.字根);
  }
  const 是否动态分析 = useAtomValue(动态分析原子);
  const { 自定义分析映射, 动态自定义分析映射 } = useAtomValueUnwrapped(
    强类型自定义分析原子,
  );
  const 移除自定义分析 = useRemoveAtom(自定义拆分原子);
  const 移除动态自定义分析 = useRemoveAtom(动态自定义拆分原子);
  const 字库 = useAtomValue(字库原子);
  const 分析配置 = useAtomValue(分析配置原子);
  const 数据配置 = useAtomValue(数据配置原子);
  const { 名称映射 } = useAtomValueUnwrapped(全部合法元素原子);
  const 自定义配置 = useAtomValue(自定义拆分原子);
  const 动态自定义配置 = useAtomValue(动态自定义拆分原子);
  const 清除自定义 = (
    配置: Record<string, unknown>,
    移除: (key: string) => void,
  ) => {
    for (const key of Object.keys(配置)) {
      if (
        解析自定义拆分字形(字库, 名称映射, key, 分析配置, 数据配置).some(
          (part) => part.id === glyph.id,
        )
      )
        移除(key);
    }
  };
  const 配置字形 =
    glyph instanceof 部件 ? glyph : (字库.获取字形(glyph.id) ?? glyph);
  const 自定义字根序列 = 自定义分析映射.get(配置字形);
  const 自定义字根序列列表 = 动态自定义分析映射.get(配置字形);
  const 可自定义 =
    glyph instanceof 部件 || (分析配置.compound_analyzer || "默认") === "默认";
  const 当前元素序列 = 字根序列.map((字根) =>
    字根 instanceof 部件字根 ? (字根.元素 ?? 字根.获取部件()) : 字根,
  );
  return (
    <Flex gap="middle" justify="space-between">
      <Flex onClick={(e) => e.stopPropagation()} gap="small" align="center">
        <Tooltip title={`字形-${格式化字形ID(glyph.id)}`}>
          <span>
            <GlyphView glyph={glyph.图形盒子} />
          </span>
        </Tooltip>
        {当前元素序列.map((元素, index) => (
          <Flex key={index} align="center">
            <BoxedElementWithTooltip element={元素} />
          </Flex>
        ))}
        {自定义字根序列 && (
          <Flex gap="small" align="center">
            <span>（自定义：）</span>
            {自定义字根序列.map((x, i) => {
              return <BoxedElementWithTooltip key={i} element={x} />;
            })}
          </Flex>
        )}
        {自定义字根序列列表 && (
          <Flex gap="small" align="center" wrap="wrap">
            <span>（自定义组：）</span>
            {自定义字根序列列表.map((x, i) => (
              <Flex key={i} align="center">
                {x.map((y, j) => {
                  return <BoxedElementWithTooltip key={j} element={y} />;
                })}
                ・
              </Flex>
            ))}
          </Flex>
        )}
      </Flex>
      {可自定义 && (
        <Flex onClick={(e) => e.stopPropagation()} gap="middle">
          {自定义字根序列 && (
            <Button onClick={() => 清除自定义(自定义配置, 移除自定义分析)}>
              取消自定义
            </Button>
          )}
          {自定义字根序列列表 && (
            <Button
              onClick={() => 清除自定义(动态自定义配置, 移除动态自定义分析)}
            >
              取消自定义组
            </Button>
          )}
          {是否动态分析 &&
            ("全部拆分方式" in analysis || !(glyph instanceof 部件)) && (
              <Popover
                title="自定义动态拆分"
                trigger="click"
                content={
                  <DynamicCustomize
                    component={glyph}
                    initialValues={
                      自定义字根序列列表 ??
                      ("全部拆分方式" in analysis
                        ? analysis.全部拆分方式
                            .filter((x) => x.可用)
                            .map((x) =>
                              x.拆分方式.map((y) =>
                                y.字根 instanceof 部件字根
                                  ? y.字根.元素
                                  : y.字根,
                              ),
                            )
                        : [当前元素序列])
                    }
                  />
                }
              >
                <Button>自定义组</Button>
              </Popover>
            )}
          <Popover
            title="自定义拆分"
            trigger="click"
            content={
              <Customize
                component={glyph}
                initialValues={自定义字根序列 ?? 当前元素序列}
              />
            }
          >
            <Button>自定义</Button>
          </Popover>
        </Flex>
      )}
    </Flex>
  );
}
