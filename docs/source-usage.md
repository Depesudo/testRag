# 从源码构建和使用

## 从源码安装

1. 确认 Node.js `>=24.9.0`，DSH 为 `0.2.2-rc.3`。插件的 `engines.dsh` 精确匹配此版本，Schema 依赖为 `@deepseek-ai/schemastery@3.19.0`。
2. 拉取测试分支并在仓库根目录验证、安装依赖和打包。目标电脑没有外网时，请使用[离线安装包打包流程](#离线安装包打包流程)。

   ```sh
   git clone --branch feat/context-engine-0.3.0 https://github.com/Depesudo/testRag.git
   cd testRag
   npm test
   npm install --ignore-scripts --no-package-lock
   node --input-type=module -e "import { Config, apply } from './index.js'; if (typeof Config({}).knowledgeBases.get !== 'function' || typeof apply !== 'function') process.exit(1)"
   npm pack
   ```

   源码是 JavaScript ESM，打包直接使用 `package.json` 中列出的入口文件。也可以在分支的 [GitHub Actions](https://github.com/Depesudo/testRag/actions/workflows/context-engine-test.yml?query=branch%3Afeat%2Fcontext-engine-0.3.0) 成功运行记录中下载同名 artifact 并解压取得 `.tgz`。

3. 升级时先备份目标 profile 的配置并保留可用的旧版包。若已安装旧版，先在 DSH 插件页卸载，然后向同一个 profile 安装并启用新版。把命令中的 `ragflow` 换成实际 profile 名。

   ```sh
   dsh plugin --profile ragflow add "$PWD/dsh-ragflow-agentic-0.3.0.tgz"
   ```

4. 在插件详情页保存[配置](configuration.md)。升级后核对配置与名单，尤其是 Chat 绑定和 Dataset ID。需要回退时，在同一 profile 安装先前保留的兼容版本并恢复相应配置备份。

## 离线安装包打包流程

用 `feat/context-engine-0.3.0` 的源码在联网电脑上打包，再把生成的 `.tgz` 拷到没有外网的 Windows 电脑。联网电脑需要 Git、Node.js `>=24.9.0`，并能访问 GitHub 和 npm registry。离线电脑使用 DSH `0.2.2-rc.3`。

### 1. 在联网电脑上打包

在 PowerShell 中逐条执行，每一步成功后再继续。

```powershell
git clone --branch feat/context-engine-0.3.0 --single-branch https://github.com/Depesudo/testRag.git testRag-context-offline
cd testRag-context-offline
npm pkg set "bundleDependencies[0]=@deepseek-ai/schemastery"
npm install --ignore-scripts
npm test
npm pack
```

`npm pkg set` 在本地源码中声明随包分发的依赖。随后 `npm pack` 会将 Schemastery 和传递依赖一并放进 `dsh-ragflow-agentic-0.3.0.tgz`，本地修改无需提交。

### 2. 核对包内文件

```powershell
tar -tf .\dsh-ragflow-agentic-0.3.0.tgz
```

确认列表中包含 `package/context.js`、`package/cordis.patch.yml`，以及 `package/node_modules/` 下的 `@deepseek-ai/schemastery`、`@deepseek-ai/cosmokit` 和 `@standard-schema/spec`。确认齐全后再转拷安装包。

### 3. 在离线 Windows 电脑上安装

1. 把 `.tgz` 拷到目标电脑，例如 `E:\DSH_TOOL\dsh-ragflow-agentic-0.3.0.tgz`，保留压缩包。
2. 如果目标 profile 已安装旧版，先备份 RAGFlow 插件配置，再到 DSH 插件页卸载旧版。
3. 在 DSH 的 **插件 → 添加插件** 中填写 `.tgz` 的本机绝对路径，安装后启用。也可以在 PowerShell 中执行以下命令，将 `ragflow` 换成实际 profile 名。

   ```powershell
   dsh plugin --profile ragflow add 'E:\DSH_TOOL\dsh-ragflow-agentic-0.3.0.tgz'
   ```

安装后检查插件配置。运行检索和 Agentic 查询时，DSH 主机需要能访问配置的 RAGFlow 服务，可以使用内网地址。

这套流程已在提交 `960c336` 上通过 18 项测试，并使用 pnpm `11.28.5` 在空缓存和 registry 不可达的条件下验证了安装及插件入口加载。Windows DSH 实机安装待验证。

## 修改源码

| 文件 | 入口与职责 |
| --- | --- |
| [index.js](../index.js) | Host 入口，定义插件配置 Schema，注入 `tools`，导出 `context.js` 的 `apply` |
| [context.js](../context.js) | 0.3.0 工具注册、会话请求、能力缓存、检索和 Agentic 编排 |
| [core.js](../core.js) | 配置校验、服务地址解析、Chat 绑定核验、引用解析，并保留旧版工具入口供回归测试 |
| [client.js](../client.js) | DSH Web 配置表单及保存逻辑 |
| [cordis.patch.yml](../cordis.patch.yml) | 注册 ID 为 `ragflow-agentic` 的 bundle entry |
| [test/](../test/) | Node 测试，覆盖本地 HTTP mock、路由、范围校验及客户端注册 |

改动完成后重新运行 `npm test`，需要安装到 DSH 时重新 `npm pack`。测试可按文件运行，例如 `node --test test/context-engine.test.js`。测试可在无真实 RAGFlow API Key 时执行，Host 入口导入检查需要已安装的 Schemastery。

## 工具调用

参数传给 DSH 工具。一般先用 `ragflow_list_knowledge_bases({})` 获取 `knowledge_base` 别名与 `dataset` 引用。仅配置一个别名时可省略 `knowledge_base`。支持 `dataset` 的工具默认在该别名的全部数据集内执行，指定 `d1` 等引用可收窄范围。引用按当前配置的 Dataset 顺序生成，配置调整后重新列出。

| 工具 | 必填业务参数 | 可选参数与用法 |
| --- | --- | --- |
| `ragflow_list_knowledge_bases` | 无 | 返回配置别名、路由设置与缓存中的能力状态 |
| `ragflow_inspect_knowledge_base` | 无 | `dataset`、`capabilities`、`refresh`。能力包括 `hybrid`、`wiki`、`graph`、`wiki_graph`、`navigation`、`tree`、`page_index`、`timeline`、`mindmap` |
| `ragflow_retrieve` | `question` | `dataset`、`scope`（默认 `raw`，也可选 `dataset/document/all` 以包含相应编译产物）、`document_ids`（单数据集时使用，最多 24 个） |
| `ragflow_wiki_search` | 无 | `dataset`、`keywords`（最多 3 个短关键词）、`topic`。返回 Wiki 页面摘要 |
| `ragflow_wiki_read` | `dataset`、`page_type`、`slug` | 使用 Wiki 搜索返回的页面定位值 |
| `ragflow_graph_explore` | `keyword` | `dataset`、`kind`（`auto/graph/wiki`），返回局部节点、关系及可用的来源标识 |
| `ragflow_navigate` | `keyword` | `dataset`、`kind`（`tree/page_index/timeline/mindmap/navigation`，默认 `navigation`）。展开子节点时使用 `parent` 与单一数据集。指定 `document_id` 时使用 `tree/page_index` 与单一数据集 |
| `ragflow_read_source` | `dataset`、`document_id`、`chunk_id` | 使用证据返回的标识获取原始 chunk |
| `ragflow_agentic_chat` | `question` | 使用指定别名的整个 Chat 范围。模型取自插件知识库配置或 RAGFlow Chat |
| `ragflow_research` | `question` | `dataset`、`keywords`、`strategy`、`agentic`、`structure_kind`。可通过 `intent` 指定 `auto/fact/concept/relation/structure/comparison/complex` |

例如，先在 DSH 调用 `ragflow_inspect_knowledge_base`，再比较同一问题在直接检索和组合模式下的输出：

```json
{"knowledge_base":"components","dataset":"d1","capabilities":["wiki","graph","navigation"],"refresh":true}
```

```json
{"knowledge_base":"components","question":"静电防护涉及哪些标准和措施？","intent":"concept","strategy":"wiki","keywords":["静电防护","ESD"],"agentic":"off"}
```

```json
{"knowledge_base":"components","question":"静电防护涉及哪些标准和措施？","intent":"concept","strategy":"wiki","keywords":["静电防护","ESD"],"agentic":"on"}
```

组合示例要求 `components` 已启用 Agentic 且 Chat 绑定与名单一致。多数据集别名中，如果请求只选一个 `dataset`，应同时使用 `agentic: off`；需要对单库单独运行 Agentic 时，为该 Dataset 建独立别名和 Chat。

除列表外，工具返回 `knowledge_base`、`result`、`warnings`、`metrics`。联调时结合 `metrics.routes`、`metrics.requests`、`metrics.failed_requests`、`metrics.elapsed_ms` 和证据内容检查实际路径。输出的 Wiki、图谱和 Agentic 引用是回答的证据线索，技术参数与条款以对应原文为准。
