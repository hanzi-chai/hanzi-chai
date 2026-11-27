import {
  ModalForm,
  ProFormGroup,
  ProFormList,
  ProFormSelect,
  ProFormSwitch,
} from "@ant-design/pro-components";
import { Button } from "antd";
import { type 笔画名称, 默认分类器 } from "hanzi-chai";
import { useAtom, 退化配置原子 } from "~/atoms";

export default function Degenerator() {
  const [degenerator, setDegenerator] = useAtom(退化配置原子);
  const initialValue = {
    no_cross: degenerator.no_cross,
    不分平笔: degenerator.不分平笔 ?? true,
    散件不隔开: degenerator.散件不隔开 ?? true,
    feature: Object.entries(degenerator.feature ?? {}).map(([from, to]) => ({
      from,
      to,
    })),
  };
  const options = Object.keys(默认分类器).map((feature) => ({
    label: feature,
    value: feature,
  }));
  return (
    <ModalForm<{
      no_cross: boolean;
      不分平笔: boolean;
      散件不隔开: boolean;
      feature: { from: 笔画名称; to: 笔画名称 }[];
    }>
      trigger={<Button>配置字根认同规则</Button>}
      title="字根认同"
      initialValues={initialValue}
      layout="horizontal"
      onFinish={async (values) => {
        const acc = {} as Record<笔画名称, 笔画名称>;
        values.feature.forEach(({ from, to }) => {
          acc[from] = to;
        });
        setDegenerator({
          no_cross: values.no_cross,
          不分平笔: values.不分平笔,
          散件不隔开: values.散件不隔开,
          feature: acc,
        });
        return true;
      }}
    >
      <ProFormList name="feature" alwaysShowItemLabel>
        <ProFormGroup>
          <ProFormSelect
            name="from"
            label="认为"
            options={options}
            fieldProps={{ style: { width: 100 } }}
          />
          <ProFormSelect
            name="to"
            label="等同于"
            options={options}
            fieldProps={{ style: { width: 100 } }}
          />
        </ProFormGroup>
      </ProFormList>
      <ProFormSwitch name="不分平笔" label="不分平笔" />
      <ProFormSwitch name="散件不隔开" label="散件不隔开" />
      <ProFormSwitch name="no_cross" label="相交不拆" />
      <div style={{ marginBlockStart: 8 }}>
        不分平笔：平撇、平点、平捺在字形数据里直接当作撇、点、捺，判「平行／垂直」时不再区分；
        关掉则按笔画原样区分。
        <br />
        散件不隔开：横线或竖线能切成两半的根（丷、二、千二、吕）不许被别的笔画隔开去拼；
        夹在接缝里的笔画只要有一段落在空隙里就算隔开，除非它穿过根（相交）。
      </div>
    </ModalForm>
  );
}
