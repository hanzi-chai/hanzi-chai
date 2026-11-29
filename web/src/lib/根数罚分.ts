// 方案文件可包含罚分表达式。只解析数值语法，浏览器脚本不参与求值。
export function 编译根数罚分(source: string): (n: number) => number {
  type 公式 = (n: number) => number;
  const token =
    /\s*(\d+(?:\.\d*)?(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?|\*\*|>=|<=|===|!==|==|!=|[a-zA-Z.]+|[+\-*/%()?,:<>])/giy;
  const tokens: string[] = [];
  while (token.lastIndex < source.length) {
    const value = token.exec(source);
    if (!value) throw new Error("根数罚分包含不支持的语法");
    tokens.push(value[1]!);
  }
  const ops: Record<
    string,
    readonly [number, (a: number, b: number) => number]
  > = {
    "==": [1, (a, b) => Number(a === b)],
    "!=": [1, (a, b) => Number(a !== b)],
    "===": [1, (a, b) => Number(a === b)],
    "!==": [1, (a, b) => Number(a !== b)],
    "<": [2, (a, b) => Number(a < b)],
    ">": [2, (a, b) => Number(a > b)],
    "<=": [2, (a, b) => Number(a <= b)],
    ">=": [2, (a, b) => Number(a >= b)],
    "+": [3, (a, b) => a + b],
    "-": [3, (a, b) => a - b],
    "*": [4, (a, b) => a * b],
    "/": [4, (a, b) => a / b],
    "%": [4, (a, b) => a % b],
    "**": [6, (a, b) => a ** b],
  };
  const functions = new Map<string, (...args: number[]) => number>([
    ["min", Math.min],
    ["max", Math.max],
    ["abs", Math.abs],
    ["round", Math.round],
    ["floor", Math.floor],
    ["ceil", Math.ceil],
    ["sqrt", Math.sqrt],
    ["pow", Math.pow],
    ["log", Math.log],
    ["log2", Math.log2],
  ]);
  let i = 0;
  const take = (expected: string) => {
    if (tokens[i] !== expected) throw new Error(`根数罚分缺少「${expected}」`);
    i++;
  };
  function term(): 公式 {
    const current = tokens[i++];
    if (current === "+" || current === "-") {
      const value = parse(5);
      return (n) => (current === "+" ? value(n) : -value(n));
    }
    if (current === "(") {
      const value = parse(0);
      take(")");
      return value;
    }
    if (current === "n") return (n) => n;
    if (current !== undefined && /^\d|^\.\d/.test(current))
      return () => Number(current);
    const fn = functions.get(current?.replace(/^Math\./, "") ?? "");
    if (!fn) throw new Error(`根数罚分中无法识别「${current ?? "空"}」`);
    take("(");
    const args = [parse(0)];
    while (tokens[i] === ",") {
      i++;
      args.push(parse(0));
    }
    take(")");
    return (n) => fn(...args.map((arg) => arg(n)));
  }
  function parse(min: number): 公式 {
    let left = term();
    while (i < tokens.length) {
      const symbol = tokens[i]!;
      const op = ops[symbol];
      if (!op || op[0] < min) break;
      i++;
      const right = parse(op[0] + Number(symbol !== "**"));
      const previous = left;
      left = (n) => op[1](previous(n), right(n));
    }
    if (min === 0 && tokens[i] === "?") {
      i++;
      const then = parse(0);
      take(":");
      const otherwise = parse(0);
      const condition = left;
      return (n) => (condition(n) ? then(n) : otherwise(n));
    }
    return left;
  }
  const result = parse(0);
  if (i !== tokens.length) throw new Error("根数罚分表达式不完整");
  return result;
}
