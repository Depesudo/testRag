# DSH RAGFlow Context Engine 0.3.0

给 DeepSeek Harness（DSH）接入 RAGFlow 知识库。每个知识库可分别选择原文混合检索、Wiki、图谱或结构导航，并独立决定是否启用原生 Agentic。当前测试分支为 `feat/context-engine-0.3.0`，适配 DSH `0.2.2-rc.3`、Node.js `>=24.9.0`，目标 RAGFlow API 版本为 `1.0.0`。

| 文档 | 内容 |
| --- | --- |
| [从源码构建和使用](https://github.com/Depesudo/testRag/blob/feat/context-engine-0.3.0/docs/source-usage.md) | 安装、打包、升级、工具参数与联调步骤 |
| [配置与模型 ID](https://github.com/Depesudo/testRag/blob/feat/context-engine-0.3.0/docs/configuration.md) | 全部配置项、知识库选型、Dataset ID、Chat ID 和 `llm_id` |
| [架构与 P0/P1/P2 方案](https://github.com/Depesudo/testRag/blob/feat/context-engine-0.3.0/docs/architecture.md) | 模块和 API 边界、路由与降级、实现范围和验收方法 |

## 快速开始

```sh
git clone --branch feat/context-engine-0.3.0 https://github.com/Depesudo/testRag.git
cd testRag
npm test
npm install --ignore-scripts --no-package-lock
npm pack
dsh plugin --profile ragflow add "$PWD/dsh-ragflow-agentic-0.3.0.tgz"
```

将 `ragflow` 换成实际使用的 DSH profile。已有旧版时先备份配置，详见[升级与安装](https://github.com/Depesudo/testRag/blob/feat/context-engine-0.3.0/docs/source-usage.md#从源码安装)。

在 DSH 的 **插件 → dsh-ragflow-agentic → 配置**中填写 RAGFlow 服务根地址、RAGFlow API Key 和知识库白名单。首次联调可为一个知识库填写 Dataset ID，设为 `strategy: hybrid`、`agenticMode: off`，先验证原文检索。要启用 Agentic，再配置同范围的 Chat ID。复用 Chat 的模型时保持 `agenticModelId` 为空。

在 DSH 中先调用 `ragflow_list_knowledge_bases`，再调用 `ragflow_research`。例如：

```json
{
  "knowledge_base": "components",
  "question": "静电放电对电容器有什么影响？",
  "intent": "relation",
  "keywords": ["静电放电", "ESD", "电容器"],
  "agentic": "off"
}
```

需要指定 Agentic 模型时，从 RAGFlow `GET /api/v1/chats?id=<CHAT_ID>` 的 `data.chats[].llm_id` 复制完整值，填入 DSH 的 **Agentic 生成模型 llm_id**。详见[获取与使用 llm_id](https://github.com/Depesudo/testRag/blob/feat/context-engine-0.3.0/docs/configuration.md#获取与使用-llm_id)。

`npm test` 使用本地 mock。真实环境中的配置保存、API 权限、编译产物和检索效果按[验收步骤](https://github.com/Depesudo/testRag/blob/feat/context-engine-0.3.0/docs/architecture.md#验收)检查。
