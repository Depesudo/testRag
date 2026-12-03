# RAGFlow Agentic Chat for DeepSeek Harness

版本 0.2.1：在 DSH 插件配置中管理 RAGFlow 服务地址、API Key、超时和允许访问的知识库。暂不实现用户/角色/部门权限。本版针对 DSH 0.2.2-rc.3 的 ConfigForms 与 Client module API 开发，使用该版本对应的 @deepseek-ai/schemastery 3.19.0；未放宽兼容性检查。DSH 0.2.3-alpha.3 可使用前一版 0.2.0（提交 a4d790874bbddd71eabdd7c981dd7a1a07954561）。新版本尚需在真实 DSH 和 RAGFlow 环境进行集成验证。

## RAGFlow 准备

使用 RAGFlow 1.0 Chat API（`GET /api/v1/chats?id=...`、`POST /api/v1/chat/completions`）。在 RAGFlow 中创建 Chat，绑定已解析的数据集，并配置 Agentic 的 Decision model 和模板。每个插件知识库项对应一个 Chat，可绑定一个或多个 Dataset。若需要 RAGFlow 在一次检索中跨库推理，创建一个绑定这些 Dataset 的 Chat。请勿为 Chat 配置不在允许范围的外部数据源或工具。

- [RAGFlow Agentic 设置](https://github.com/infiniflow/ragflow/blob/main/docs/guides/chat/chat_configuration.md#agentic-settings)
- [RAGFlow Chat API](https://github.com/infiniflow/ragflow/blob/main/docs/references/http_api_reference.md#converse-with-chat-assistant)

## 安装

使用与 DSH 0.2.2-rc.3 兼容的 Node.js（插件要求 >=24.9.0）。源码目录下运行：

```sh
npm install
npm test
npm pack
# 先在 DSH 插件页卸载旧版，保留或备份 profile 配置，再安装新版。
dsh plugin --profile ragflow add "$PWD/dsh-ragflow-agentic-0.2.1.tgz"
```

已有 profile 时替换 `ragflow` 为现有名称。也可在 DSH Web 的 **插件 → 添加插件** 中填写安装包的主机绝对路径并启用。

## 配置

DSH Web 的插件列表中打开 **dsh-ragflow-agentic**，预期在插件详情页显示 RAGFlow 插件配置。输入服务地址、API Key、超时，逐项新增知识库，保存。API Key 留空保留已有值；勾选清除则禁用该密钥。修改 URL 时要求重新输入或清除密钥。没有配置或知识库列表为空时拒绝查询，不会自动扩大到全部知识库。

若页面未加载，可直接使用 DSH profile 的 `cordis.patch.yml`，覆盖已安装 bundle 中 ID 为 `ragflow-agentic` 的行。以下为该行的 **config 内容示例**，不是完整 patch；请保留现有 entry id/name，并按运行版本的 patch 语法配置。

```yaml
baseUrl: https://ragflow.example.com
apiKey: your-ragflow-api-key
timeoutSeconds: 300
knowledgeBases:
  - alias: quality
    description: 质量规范、检验标准和质量问题
    chatId: your-quality-chat-id
    datasetIds:
      - your-quality-dataset-id
  - alias: process
    description: 工艺流程与作业指导书
    chatId: your-process-chat-id
    datasetIds:
      - your-process-dataset-id
```

Dataset ID 是 RAGFlow 知识库 ID，Chat ID 是 RAGFlow Chat 助手 ID，不能混用。别名仅允许英文、数字、下划线、连字符且必须唯一。旧版环境变量（包括 `ragflow.env`）不再自动参与配置；升级后请显式迁移，避免历史环境配置扩大白名单。

## 使用方式

DSH 模型可先调用 `ragflow_list_knowledge_bases` 获取配置的别名和用途描述（不返回 API Key、URL、Chat ID 或 Dataset ID），再调用：

```json
{"question":"比较质量标准中的检验要求","knowledge_base":"quality"}
```

只有一个配置项时可以省略 `knowledge_base`；多个时必须指定。跨知识库问题可以由 DSH 分别调用多个配置项，并综合答案与引用。Agentic 查询固定 `reasoning: 5`，由 RAGFlow 而非插件实现多步检索；不保存聊天历史、不启用流式输出。

查询前插件通过 API 校验指定 Chat 的实际 `dataset_ids` 与配置完全一致，否则拒绝发起 completion；不会修改 RAGFlow Chat。共享总超时及 DSH 取消信号。配置读取以每次新调用的快照为准，正在运行的请求不会因配置编辑而撤销。

## 安全边界

这是插件配置级的访问范围，不是多租户权限或 RAGFlow 数据库权限。请仅授权可信管理员修改 DSH 插件配置、读取 profile 文件和更改 RAGFlow Chat。检查与 completion 之间存在服务端配置并发变更窗口；RAGFlow 内部工具或其它访问入口不受本插件控制。建议使用专用最小权限 API Key、HTTPS 和受限网络。API Key 标记为 DSH secret，配置表单响应不回显；profile 文件并非自动加密，需限制文件权限，勿提交到 Git。插件工具不接受任意 Chat ID、Dataset ID、URL 或 API Key。

## 验证

`npm test` 使用本地 mock HTTP 服务检查请求、引用、错误、取消、超时、多知识库选择、绑定变化、空白名单与配置快照。真实 DSH Web 的插件详情页保存、密钥脱敏、重启持久化以及 RAGFlow Agentic 执行仍需集成验证。
