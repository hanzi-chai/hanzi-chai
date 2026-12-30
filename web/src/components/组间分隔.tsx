import { Fragment, type ReactNode } from "react";

/**
 * 组间分隔号：一个普通的全角空格 U+3000，不带背景或任何样式。
 * 宽度与普通全角空格一致，不会改变「限宽三行」的换行测量。
 */
export const 全角无色空格 = () => <span>{"\u3000"}</span>;

/**
 * 把一组节点用全角空格连接，返回可直接放进 JSX 的数组，替代显示层的 `.join("　")`。
 * 保留这套 ReactNode 写法，将来若要给分隔号换样式（换颜色、加边框等）只需改本文件一处。
 */
export const 全角无色空格连接 = (项们: ReactNode[]): ReactNode =>
  项们.map((项, i) => (
    <Fragment key={i}>
      {i > 0 && <全角无色空格 />}
      {项}
    </Fragment>
  ));
