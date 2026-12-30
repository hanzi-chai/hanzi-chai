import DeleteOutlined from "@ant-design/icons/DeleteOutlined";
import MinusOutlined from "@ant-design/icons/MinusOutlined";
import PlusOutlined from "@ant-design/icons/PlusOutlined";
import type { ColProps, RowProps } from "antd";
import {
  Select as _Select,
  Button,
  Col,
  InputNumber,
  notification,
  Row,
  Tooltip,
  Upload,
} from "antd";
import {
  二笔,
  type 元素,
  复合体,
  字符,
  type 强类型元素位或编码,
  拼音元素,
  笔画,
  自定义元素,
  部件,
} from "hanzi-chai";
import { type ComponentProps, type MouseEventHandler, memo } from "react";
import {
  useAtom,
  useAtomValue,
  字库原子,
  当前元素原子,
  键盘原子,
} from "~/atoms";
import BorderItem from "./BorderItem";
import { 刚拖完, 池拖拽入口 } from "./dragBridge";
import GlyphView from "./GlyphView";
import Item from "./Item";

export const EditorRow = ({ className, ...props }: RowProps) => (
  <Row className={`h-full overflow-y-auto ${className ?? ""}`} {...props} />
);

export const EditorColumn = ({ className, ...props }: ColProps) => (
  <Col
    className={`gutter-row h-full overflow-y-auto flex flex-col px-4 ${className ?? ""}`}
    {...props}
  />
);

export const NumberInput = (({
  className,
  ...props
}: ComponentProps<typeof InputNumber>) => (
  <InputNumber
    className={`w-12! [&_.ant-input-number-input]:px-2! [&_.ant-input-number-input]:py-1! ${className ?? ""}`}
    {...props}
  />
)) as typeof InputNumber;

export const Select = (({
  className,
  ...props
}: ComponentProps<typeof _Select>) => (
  <_Select className={`w-24! ${className ?? ""}`} {...props} />
)) as typeof _Select;

export const Uploader = ({
  action,
  disabled,
  text,
  type,
}: {
  action: (s: string) => void;
  disabled?: boolean;
  text?: string;
  type?: string;
}) => {
  return (
    <Upload
      accept={type ?? ".yaml"}
      customRequest={({ file }) => {
        const reader = new FileReader();
        reader.addEventListener("load", () => {
          const result = reader.result;
          if (typeof result === "string") {
            action(result);
          } else {
            notification.error({
              message: "无法获取文件内容",
            });
          }
        });
        reader.readAsText(file as File);
      }}
      maxCount={1}
      showUploadList={false}
    >
      <Button disabled={disabled}>{text || "导入"}</Button>
    </Upload>
  );
};

interface Click {
  onClick: MouseEventHandler<HTMLElement>;
  disabled?: boolean;
}

export const PlusButton = ({ onClick }: Click) => {
  return (
    <Button
      shape="circle"
      type="text"
      onClick={onClick}
      icon={<PlusOutlined />}
    />
  );
};

export const MinusButton = ({ onClick }: Click) => {
  return (
    <Button
      shape="circle"
      type="text"
      onClick={onClick}
      icon={<MinusOutlined />}
    />
  );
};

export const DeleteButton = ({ onClick, disabled }: Click) => {
  return (
    <Button
      shape="circle"
      type="text"
      danger
      onClick={onClick}
      disabled={disabled}
      icon={<DeleteOutlined />}
    />
  );
};

export const ElementDisplay = ({
  element,
  hideTypeNames,
  ...rest
}: {
  element: 元素;
  hideTypeNames?: boolean;
} & ComponentProps<"span">) => {
  if (element instanceof 拼音元素 || element instanceof 自定义元素) {
    const text = hideTypeNames ? element.元素 : element.获取名称();
    return <span {...rest}>{text}</span>;
  }
  if (element instanceof 笔画 || element instanceof 二笔) {
    const name = element.获取名称();
    return <span {...rest}>{name}</span>;
  }
  if (element instanceof 字符) {
    return <CharacterDisplay {...rest} character={element} />;
  }
  if (element instanceof 部件 || element instanceof 复合体) {
    return (
      <span {...rest}>
        <GlyphView glyph={element.图形盒子} />
      </span>
    );
  }
  return <span {...rest}>{element.获取名称()}</span>;
};

/**
 * 如果是私用区字符，则显示其第一个字形的图形，否则显示字符本身。
 */
export const CharacterDisplay = ({
  character,
  ...rest
}: {
  character: 字符;
} & ComponentProps<"span">) => {
  const 字库 = useAtomValue(字库原子);
  const 图形 = 字库.查询字符的字形(character)?.[0]?.图形盒子;
  if (!character.是私用区() || 图形 === undefined) {
    return (
      <span {...rest} className={`whitespace-nowrap ${rest.className ?? ""}`}>
        {character.获取名称()}
      </span>
    );
  }
  return (
    <span {...rest}>
      <GlyphView glyph={图形} />
    </span>
  );
};

export const ElementPositionDisplay = ({
  element,
  index,
}: {
  element: 元素;
  index: number;
}) => {
  const superscripts = "⁰¹²³⁴⁵⁶⁷⁸⁹";
  return (
    <span className="flex flex-nowrap justify-baseline leading-none">
      <ElementDisplay element={element} />
      {index ? superscripts[index] : ""}
    </span>
  );
};

export const CodePositionDisplay = ({
  element,
}: {
  element: 强类型元素位或编码;
}) => {
  if (typeof element === "string") {
    return <span>{element}</span>;
  } else {
    return (
      <ElementPositionDisplay element={element.element} index={element.index} />
    );
  }
};

export const BoxedElementWithTooltip = ({ element }: { element: 元素 }) => {
  const core = (
    <BorderItem
      onClick={() => navigator.clipboard.writeText(element.获取名称())}
    >
      <ElementDisplay element={element} />
    </BorderItem>
  );
  if (element instanceof 字符 && element.是私用区())
    return <Tooltip title={element.获取名称()}>{core}</Tooltip>;
  if (element instanceof 部件 || element instanceof 复合体)
    return <Tooltip title={element.获取名称()}>{core}</Tooltip>;
  return core;
};

export const CharacterWithTooltip = memo(function CharacterWithTooltip({
  element,
  可拖拽,
}: {
  element: 元素;
  /** 元素页左侧的字根框：按住可以直接拖到右边的映射区，框里这一个不会消失。 */
  可拖拽?: boolean;
}) {
  const keyboard = useAtomValue(键盘原子);
  const { mapping } = keyboard;
  const [currentElement, setElement] = useAtom(当前元素原子);
  const type =
    element === currentElement
      ? "primary"
      : mapping[element.获取名称()]
        ? "link"
        : "default";
  let title: React.ReactNode;
  let text: React.ReactNode;
  if (element instanceof 字符) {
    text = <CharacterDisplay character={element} />;
    title = element.是私用区()
      ? `${element.获取名称()} ${element.十六进制()}`
      : element.十六进制();
  } else if (element instanceof 部件 || element instanceof 复合体) {
    text = (
      <span>
        <GlyphView glyph={element.图形盒子} />
      </span>
    );
    title = element.获取名称();
  } else if (typeof element === "string") {
    text = element;
  } else {
    text = element.获取名称();
  }
  const core = (
    <Item
      onClick={() => {
        // 拖完这一下浏览器还会补一个 click，别顺手把选中项改了
        if (可拖拽 && 刚拖完()) return;
        setElement(element === currentElement ? undefined : element);
      }}
      onPointerDown={
        可拖拽
          ? (event) => {
              if (event.button !== 0) return;
              池拖拽入口.开始?.(element.获取名称(), event.nativeEvent);
            }
          : undefined
      }
      style={可拖拽 ? { cursor: "grab", touchAction: "none" } : undefined}
      type={type}
    >
      {text}
    </Item>
  );
  if (!title) return core;
  return <Tooltip title={title}>{core}</Tooltip>;
});

export const Box = ({ children }: { children?: React.ReactNode }) => (
  <div className="border border-black aspect-square min-w-100 min-h-100 max-w-100 max-h-100 text-[348px] leading-none relative z-0">
    {children}
  </div>
);
