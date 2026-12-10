import {
  ModalForm,
  type ProFormInstance,
  ProFormItem,
} from "@ant-design/pro-components";
import { Button, Dropdown, Flex } from "antd";
import {
  type IDVariable,
  type OperatorVariable,
  格式化字形ID,
  type 字符,
  type 字形拼写运算,
  type 模式,
} from "hanzi-chai";
import { useAtom, useAtomValue } from "jotai";
import { type ReactNode, useRef } from "react";
import { 字形拼写运算列表原子, 字形字符映射原子 } from "~/atoms";
import GlyphSelect from "./GlyphSelect";
import OperatorSelect from "./OperatorSelect";
import ProFormListMovable from "./ProFormListMovable";
import { CharacterDisplay, MinusButton, PlusButton } from "./Utils";

function serialize(
  模式: 模式,
  映射: Map<number, Set<字符>>,
): ReactNode {
  if (typeof 模式 === "number") {
    const 字符 = 映射.get(模式)?.values().next().value;
    return 字符 ? (
      <CharacterDisplay character={字符} />
    ) : (
      <span>{格式化字形ID(模式)}</span>
    );
  }
  if ("variable" in 模式)
    return "①②③④⑤⑥⑦⑧⑨⑩"[模式.variable - 1] || `{${模式.variable}}`;
  return (
    <>
      {模式.operator}
      {模式.references.map((operand) => serialize(operand, 映射))}
    </>
  );
}

const 示例列表: 字形拼写运算[] = [
  {
    from: {
      operator: "⿱",
      references: [533, { operator: "⿰", references: [686, { variable: 1 }] }],
    },
    to: { operator: "⿸", references: [574019, { variable: 1 }] },
  },
  {
    from: {
      operator: "⿰",
      references: [946, { operator: "⿱", references: [1393, { variable: 1 }] }],
    },
    to: { operator: "⿸", references: [304508, { variable: 1 }] },
  },
  {
    from: {
      operator: "⿰",
      references: [33038, { operator: "⿱", references: [308, { variable: 1 }] }],
    },
    to: { operator: "⿸", references: [286981, { variable: 1 }] },
  },
  {
    from: {
      operator: "⿰",
      references: [
        { operator: "⿱", references: [340, { variable: 1 }] },
        631040,
      ],
    },
    to: { operator: "⿹", references: [87320, { variable: 1 }] },
  },
  {
    // 字框无一
    from: {
      operator: "⿰",
      references: [
        { operator: "⿱", references: [135428, { variable: 1 }] },
        65819,
      ],
    },
    to: { operator: "⿹", references: [324610, { variable: 1 }] },
  },
  {
    // 字框
    from: {
      operator: "⿰",
      references: [
        { operator: "⿱", references: [5157, { variable: 1 }] },
        65819,
      ],
    },
    to: { operator: "⿹", references: [324868, { variable: 1 }] },
  },
  {
    from: {
      operator: "⿱",
      references: [
        123502,
        { operator: "⿲", references: [946, { variable: 1 }, 672] },
      ],
    },
    to: { operator: "⿵", references: [881668, { variable: 1 }] },
  },
  {
    from: {
      operator: "⿲",
      references: [
        638,
        { operator: "⿳", references: [609, 0, { variable: 1 }] },
        16904,
      ],
    },
    to: { operator: "⿵", references: [247607, { variable: 1 }] },
  },
  {
    // 微字框无一
    from: {
      operator: "⿲",
      references: [
        638,
        { operator: "⿱", references: [609, { variable: 1 }] },
        16904,
      ],
    },
    to: { operator: "⿵", references: [247334, { variable: 1 }] },
  },
  {
    from: { operator: "⿲", references: [775, { variable: 1 }, 775] },
    to: { operator: "⿴", references: [393985, { variable: 1 }] },
  },
  {
    from: { operator: "⿲", references: [714, { variable: 1 }, 714] },
    to: { operator: "⿴", references: [234009, { variable: 1 }] },
  },
  {
    from: { operator: "⿲", references: [33826, { variable: 1 }, 33825] },
    to: { operator: "⿴", references: [656900, { variable: 1 }] },
  },
  {
    from: { operator: "⿲", references: [638, { variable: 1 }, 515] },
    to: { operator: "⿴", references: [246272, { variable: 1 }] },
  },
  {
    from: { operator: "⿳", references: [366, { variable: 1 }, 957] },
    to: { operator: "⿴", references: [33573, { variable: 1 }] },
  },
];

const getDummyTransformer = (): 字形拼写运算 => {
  return {
    from: { operator: "⿰", references: [1, 1] },
    to: { operator: "⿱", references: [1, 1] },
  };
};

const isVariable = (node: 模式): node is IDVariable | OperatorVariable => {
  return typeof node === "object" && node !== null && "variable" in node;
};

const PatternEditor: React.FC<{
  value: 模式;
  onChange: (newValue: 模式) => void;
}> = ({ value, onChange }) => {
  if (typeof value === "number" || isVariable(value)) {
    return (
      <Flex vertical align="center">
        <GlyphSelect
          className="w-22"
          value={value}
          onChange={onChange}
          includeVariables
        />
        <PlusButton onClick={() => onChange(getDummyTransformer().from)} />
      </Flex>
    );
  } else
    return (
      <Flex wrap="wrap">
        <Flex vertical align="center">
          <OperatorSelect
            includeVariables
            value={value.operator}
            onChange={(newOp) => {
              const newValue = { ...value, operator: newOp };
              if (newOp === "⿲" || newOp === "⿳") {
                if (newValue.references.length < 3) {
                  newValue.references = newValue.references.concat([1]);
                }
              } else {
                if (newValue.references.length > 2) {
                  newValue.references = newValue.references.slice(0, 2);
                }
              }
              onChange(newValue);
            }}
          />
          <MinusButton onClick={() => onChange(1)} />
        </Flex>
        <Flex align="center">
          {value.references.map((operand, index) => (
            <PatternEditor
              key={index}
              value={operand}
              onChange={(newOperand) => {
                const newList = [...value.references];
                newList[index] = newOperand;
                onChange({ ...value, references: newList });
              }}
            />
          ))}
        </Flex>
      </Flex>
    );
};

export default function GlyphAlgebraForm() {
  const [algebra, setAlgebra] = useAtom(字形拼写运算列表原子);
  const 字形字符映射 = useAtomValue(字形字符映射原子);
  const formRef = useRef<ProFormInstance>(undefined);

  return (
    <ModalForm
      title="变换器设置"
      layout="horizontal"
      width={600}
      trigger={<Button>编辑变换器</Button>}
      initialValues={{ content: algebra }}
      onFinish={async (v) => {
        setAlgebra(v.content as 字形拼写运算[]);
        return true;
      }}
      formRef={formRef}
    >
      <ProFormListMovable
        name="content"
        creatorRecord={getDummyTransformer}
        alwaysShowItemLabel
      >
        <ProFormItem label="查找" name="from" className="mb-0!">
          {/* @ts-ignore */}
          <PatternEditor />
        </ProFormItem>
        <ProFormItem label="替换为" name="to">
          {/* @ts-ignore */}
          <PatternEditor />
        </ProFormItem>
      </ProFormListMovable>
      <Flex justify="center">
        <Dropdown
          menu={{
            items: 示例列表.map((示例, index) => ({
              key: index,
              label: (
                <span className="flex flex-nowrap leading-none">
                  {serialize(示例.from, 字形字符映射)} →{" "}
                  {serialize(示例.to, 字形字符映射)}
                </span>
              ),
            })),
            onClick: ({ key }) => {
              const 示例 = 示例列表[Number(key)];
              // 读表单当前值，连续插入才能叠加而不是互相覆盖
              const 当前: 字形拼写运算[] =
                formRef.current?.getFieldsValue()?.content ?? algebra;
              formRef.current?.setFieldsValue({
                content: [...当前, 示例],
              });
            },
          }}
        >
          <Button type="primary">插入示例变换器</Button>
        </Dropdown>
      </Flex>
    </ModalForm>
  );
}
