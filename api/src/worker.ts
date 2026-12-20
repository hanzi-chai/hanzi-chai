import { error, json, Router } from "itty-router";
import { cors } from "itty-router/cors";
import type { Ctx, Env } from "./dto/context";
import { Err, ErrCode } from "./error/error";
import { routerApi } from "./router/router";
import { 更新快照 } from "./snapshots";

const { preflight, corsify } = cors({
  allowHeaders: ["Content-Type", "Authorization", "X-Glyph-ID-Version"],
  allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
});

const router = Router()
  .all("*", preflight)
  // 主路由
  .all("*", routerApi.fetch)
  // fallback
  .all("*", () => error(404, new Err(ErrCode.ResourceNotFound, "资源不存在")));

/*
# 目录结构

- `src`
  - `router`: 所有路由定义
  - `def`: 全局常量定义
  - `dto`: 所有交互数据类型定义
  - `error`: 错误类型定义和枚举
  - `controller`: 所有请求处理逻辑
  - `model`: 所有数据库操作接口
  - `utils`: 一些通用的工具函数
*/

export default {
  async scheduled(_event: ScheduledController, env: Env) {
    await 更新快照(env);
  },
  async fetch(request: Request, env: Env, ctx: Ctx): Promise<Response> {
    const writing =
      !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
      /^\/(glyphs|characters|repertoire)(\/|$)/.test(
        new URL(request.url).pathname,
      );
    if (writing && request.headers.get("X-Glyph-ID-Version") !== "1") {
      return corsify(
        Response.json(
          {
            err: "GlyphIDVersionRequired",
            msg: "字形编号已迁移，请更新客户端并重新加载字库",
          },
          { status: 409, headers: { "Cache-Control": "no-store" } },
        ),
      );
    }
    // 附加 Response Headers
    ctx.extraHeaders = new Headers();

    return await router
      .fetch(request, env, ctx)
      .then(async (result) => {
        if (writing && (result === true || typeof result === "number")) {
          // 等待常规编辑发布，避免维护脚本在下一轮读到旧字库。
          try {
            await 更新快照(env);
            if (
              await env.CHAI.prepare(
                "SELECT 1 FROM snapshot_dirty LIMIT 1",
              ).first()
            ) {
              ctx.extraHeaders.set("X-Snapshot-Pending", "1");
              ctx.waitUntil(更新快照(env));
            }
          } catch (error) {
            ctx.extraHeaders.set("X-Snapshot-Pending", "1");
            console.error("字库已写入，等待重试发布", error);
          }
        }
        return json(result);
      })
      .then((response: Response) => {
        response.headers.set("X-Glyph-ID-Version", "1");
        response.headers.set(
          "Access-Control-Expose-Headers",
          "X-Glyph-ID-Version, X-Snapshot-Key, X-Snapshot-Pending, ETag",
        );
        // 注入附加响应头
        for (const [key, value] of ctx.extraHeaders.entries()) {
          response.headers.set(key, value);
        }
        return response;
      })
      .then(corsify);
  },
};
