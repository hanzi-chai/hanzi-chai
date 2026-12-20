# 公开字库快照

`chai-data` 对 `GET /characters`、`GET /glyphs` 和 `GET /repertoire/all` 各查询一次 D1 版本信息及待发布状态，随后转发 R2 对象流。无积压时实测 D1 计 2 行读取。单条记录和管理员写入仍访问 D1。现有 `chai` 桶有公开域名，`snapshots/v1/` 只允许写入上述公开字段。用户、凭证和其他表不参与发布。

## 初始化与整库重建

在仓库根目录执行。已上线环境只需在批量导入、修复快照或更改序列化格式后执行第二步。

1. 给已有字库的 D1 应用一次迁移。新环境先导入 `api/schema.sql` 和字库数据，再运行迁移。迁移创建反向引用表、变更记录及发布状态，首次回填约写入 41 万行。此步骤已在现有生产库执行，免费版环境不要一次性重跑全量回填。
2. 用 Bun 分页读取 D1，校验数据与引用，上传并回读三份文件。所有文件的 SHA-256 匹配且 D1 版本未变化时，才切换整套快照。
3. 首次安装时，快照就绪后再部署 Worker。常规编辑无需重新部署。

```sh
api/node_modules/.bin/wrangler d1 execute chai -c api/wrangler.toml --remote --file api/migrations/0001_snapshots.sql
bun scripts/publish-snapshots.ts --remote
bun run deploy:api
```

本地运行前两条命令时同时改为 `--local`。若为本地 D1 和 R2 指定了 `--persist-to`，发布脚本用环境变量 `CHAI_LOCAL_STATE` 指向同一目录。请先停止共享该目录的开发进程。

## 编辑与恢复

- 字库写入需要有效的管理员 Bearer token 和 `X-Glyph-ID-Version: 1`。脚本从环境变量 `JWT` 读取。令牌过期需重新登录。不要在公开桶中保存令牌。
- 触发器在写入时记录受影响的编号段，每段最多 256 条。Worker 只重读这些段，从已有 R2 文件复制其余字节。一次最多处理 8 段。所有段完成前公开接口保持上个完整版本。以新对象写入，按 D1 修订号进行并发检查。
- 大批量修改、并发冲突或快照发布失败时，写入响应头 `X-Snapshot-Pending: 1` 表示数据库已更新，但整库读取可能还未切换。不要重复提交写入。请求结束后还会尝试处理下一批。每 5 分钟触发一次后续处理。可用 `SELECT dataset, count(*) FROM snapshot_dirty GROUP BY dataset` 检查积压。大量数据建议直接执行整库重建。
- `X-Snapshot-Key` 表示本次读取的对象，ETag 是对象校验标识。当前对象缺失时尝试上一版本，返回的快照标记为待更新。带令牌的共享客户端遇到待更新数据时会返回 SnapshotPending，防止基于旧数据继续维护。两版均无法读取时不会回源扫描整表。修复时先核对 D1 的实际数据，再整库重建。快照切换不会回滚数据库。
- 需要回退代码时，用 Wrangler 选择部署前的 Worker 版本，同时恢复对应定时任务配置。迁移仅增加辅助表和触发器，原版本仍可访问原始表。重新启用快照前执行整库重建。
