import { Button } from "antd";
import type { ComponentProps } from "react";

const Item = ({ className, type, ...props }: ComponentProps<typeof Button>) => (
  <Button
    type={type}
    // 用 min-w-8 而不是 w-8：声韵元素的名字是「声母-b」「韵母-ang」这类多字符标签，
    // 定宽会把它们挤成 32px 互相压住（旧版就是 min-w-8）。单字/字形本身小于 32px，不受影响。
    className={`min-w-8 h-8! px-2! border-transparent! shadow-none! ${type !== "primary" ? "bg-transparent!" : ""} ${className ?? ""}`}
    {...props}
  />
);

export default Item;
