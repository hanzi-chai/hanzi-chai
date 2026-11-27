import {
  ModalForm,
  ProFormDependency,
  ProFormDigit,
  ProFormGroup,
  ProFormList,
  ProFormSelect,
} from "@ant-design/pro-components";
import { Button, Flex, Form } from "antd";
import { useWatch } from "antd/es/form/Form";
import {
  复合体,
  type 复合体数据,
  type 字符,
  图形盒子,
  所有源标签,
  是部件,
  type 拼接部件数据,
  type 结构描述字符,
  结构描述字符列表,
} from "hanzi-chai";
import { useAtomValue } from "jotai";
import type { ReactNode } from "react";
import {
  useAtomValueUnwrapped,
  全部标签原子,
  原始字库原子,
  如字库原子,
} from "~/atoms";
import BorderItem from "./BorderItem";
import CharacterSelect from "./CharacterSelect";
import { InlineRender, StaticList } from "./ComponentForm";
import { Box, StrokesView } from "./GlyphView";
import { EditorColumn, EditorRow } from "./Utils";

export const CommonForm = () => {
  const tags = useAtomValue(全部标签原子);
  return (
    <Flex align="flex-start" gap="large">
      <ProFormSelect
        label="类型"
        name="type"
        options={[
          { label: "基本部件", value: "basic_component" },
          { label: "衍生部件", value: "derived_component" },
          { label: "拼接部件", value: "spliced_component" },
          { label: "复合体", value: "compound" },
          { label: "等同", value: "identity" },
        ]}
        disabled
      />
      <ProFormSelect
        label="标签"
        name="tags"
        mode="tags"
        options={tags.map((x) => ({ label: x, value: x }))}
      />
    </Flex>
  );
};

type 拼接部件或复合体 = 拼接部件数据 | 复合体数据;

export default function CompoundForm({
  title,
  character,
  initialValues,
  onFinish,
  noButton,
  primary,
  readonly,
}: {
  title: ReactNode;
  character: 字符;
  initialValues: 拼接部件或复合体;
  onFinish: (c: 拼接部件或复合体) => Promise<boolean>;
  noButton?: boolean;
  primary?: boolean;
  readonly?: boolean;
}) {
  const 字库 = useAtomValueUnwrapped(如字库原子);
  const 原始字库 = useAtomValue(原始字库原子);
  const [form] = Form.useForm<拼接部件或复合体>();
  const list: string[] = useWatch("operandList", form);
  const trigger = noButton ? (
    <span>{title}</span>
  ) : (
    <BorderItem type={primary ? "default" : "text"}>{title}</BorderItem>
  );
  return (
    <ModalForm<拼接部件或复合体>
      form={form}
      title={title}
      layout="horizontal"
      trigger={trigger}
      initialValues={initialValues}
      onFinish={onFinish}
      modalProps={{
        width: 1080,
      }}
      readonly={readonly}
      submitter={readonly ? false : undefined}
    >
      <EditorRow>
        <EditorColumn span={10}>
          <Box>
            <ProFormDependency
              name={["type", "operator", "operandList", "parameters"]}
            >
              {(props) => {
                const compound = props as 复合体数据;
                const 字形列表 = 原始字库.渲染字形(
                  character,
                  { ...compound, tags: new Set(所有源标签), compat: false },
                  字库,
                );
                if (!字形列表.ok) {
                  console.error(字形列表.error);
                  return null;
                }
                // 复合体 → 递归渲染；**拼接部件**（spliced_component）在渲染字形那一步
                // 已经被合并成一个真部件（见 primitive.ts 的渲染字形），直接拿它的矢量图形。
                const 字形 = 字形列表.value[0];
                if (字形 === undefined) return null;
                if (是部件(字形)) {
                  // 拼接部件在「渲染字形」那步已经被合并成一个真部件（见 primitive.ts），
                  // 直接拿它的矢量图形，别再去找复合体实例（那样会找不到 → 预览空白）。
                  return (
                    <StrokesView
                      displayMode
                      glyph={图形盒子.从笔画列表构建(字形.矢量图形)}
                    />
                  );
                }
                const 如图形 = 字库.递归渲染复合体(字形);
                if (!如图形.ok) {
                  console.error(如图形.error);
                  return null;
                }
                return <StrokesView displayMode glyph={如图形.value} />;
              }}
            </ProFormDependency>
          </Box>
        </EditorColumn>
        <EditorColumn span={14}>
          <CommonForm />
          <Flex gap="0px 8px" wrap="wrap">
            <ProFormSelect
              label="结构"
              name="operator"
              onChange={(value: 结构描述字符) => {
                const newLength =
                  value === "⿲" || value === "⿳"
                    ? 3
                    : value === "⿾" || value === "⿿"
                      ? 1
                      : 2;
                const newList = list.concat("一").slice(0, newLength);
                form.setFieldValue("operandList", newList);
              }}
              options={结构描述字符列表.map((x) => ({ value: x, label: x }))}
              className="w-24"
              allowClear={false}
            />
            <StaticList name="operandList" itemRender={InlineRender}>
              {(meta) => (
                <Form.Item noStyle {...meta}>
                  <CharacterSelect className="w-24" disabled={readonly} />
                </Form.Item>
              )}
            </StaticList>
          </Flex>
          <ProFormList
            label="笔顺"
            name="order"
            copyIconProps={false}
            creatorRecord={{ index: 0, strokes: 0 }}
            creatorButtonProps={{ creatorButtonText: "添加一组笔画" }}
          >
            <ProFormGroup>
              <ProFormSelect
                name="index"
                options={list?.map((_, x) => ({
                  value: x,
                  label: `第 ${x + 1} 部`,
                }))}
                allowClear={false}
              />
              <ProFormSelect
                name="strokes"
                options={[...Array(12).keys()].map((x) => ({
                  value: x,
                  label: x === 0 ? "取剩余全部" : `取 ${x} 笔`,
                }))}
                allowClear={false}
              />
            </ProFormGroup>
          </ProFormList>
          <ProFormGroup>
            <ProFormDigit
              name={["parameters", "gap2"]}
              label="间距 2"
              min={-100}
              max={100}
            />
            <ProFormDigit
              name={["parameters", "scale2"]}
              label="缩放 2"
              min={0}
              max={10}
            />
            <ProFormDigit
              name={["parameters", "gap3"]}
              label="间距 3"
              min={-100}
              max={100}
            />
            <ProFormDigit
              name={["parameters", "scale3"]}
              label="缩放 3"
              min={0}
              max={10}
            />
          </ProFormGroup>
          <ProFormGroup>
            <Button onClick={() => form.setFieldValue("order", undefined)}>
              清空笔顺
            </Button>
            <Button onClick={() => form.setFieldValue("parameters", undefined)}>
              清空参数
            </Button>
          </ProFormGroup>
        </EditorColumn>
      </EditorRow>
    </ModalForm>
  );
}
