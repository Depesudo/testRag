# DSH RAGFlow Context Engine 0.3.0

基于 0.2.1，专门适配 DSH 0.2.2-rc.3（Schemastery 3.19.0），面向 RAGFlow 1.0.0 API。分支用于测试，不覆盖 main，不增加用户权限系统。插件配置白名单约束所有读取接口。

## 安装

```sh
git clone -b feat/context-engine-0.3.0 https://github.com/Depesudo/testRag.git
cd testRag
npm test
npm install
npm pack
# 备份现有 DSH profile 后，在插件页卸载旧版、安装生成的 tgz，并启用。
dsh plugin --profile ragflow add "$PWD/dsh-ragflow-agentic-0.3.0.tgz"
```

已有 profile 替换 ragflow。Node >=24.9，DSH 0.2.2-rc.3。插件详情页配置服务器根地址、API Key（写入但不回显）、超时、请求预算、并发、结果数及能力缓存。旧版 0.2.1 配置可迁移：未设置 strategy/agenticMode 时默认 auto/on_demand；旧环境变量不自动加载。

## 知识库配置示例（该插件 entry 的 config 内容）

```yaml
baseUrl: https://ragflow.example.com
apiKey: your-ragflow-key
timeoutSeconds: 300
maxRequests: 20
maxConcurrent: 3
maxResults: 6
capabilityTtlSeconds: 300
knowledgeBases:
  - alias: components
    description: 电子元器件 Wiki、知识图谱、标准文档
    datasetIds: [your-dataset-id]
    chatId: your-chat-id
    strategy: auto
    agenticMode: on_demand
    agenticModelId: ''
    verifySource: true
  - alias: standards
    description: 标准条款、具体技术参数
    datasetIds: [your-standards-id]
    chatId: ''
    strategy: hybrid
    agenticMode: off
    verifySource: true
```

策略：auto/hybrid/wiki/graph/navigate。Agentic 独立配置：
- off：拒绝所有 Agentic 调用，不需要 Chat ID。
- on_demand：默认先直接检索，复杂/比较、无实质证据或原文不足时升级；也可由 DSH 明确选择。
- combined：默认直接检索后调用原生 Agentic，将两路结果交给 DSH 综合。
- only：默认只调用 Agentic；不等于禁用其他读取工具。
- 单次 research 的 agentic=auto/off/on/only 可调整默认策略，但不能越过 off。单数据集查询若 Chat 绑定多个 Dataset，必须使用 agentic=off；避免扩大范围。

agenticModelId 可选，对应 RAGFlow completion 的 llm_id 生成模型覆盖参数；留空沿用 Chat。Decision model、Agentic 模板和工具仍在 RAGFlow Chat 后台配置，插件不会修改模型或 Chat。每次 Agentic 查询前验证实际 Chat dataset_ids 与白名单完全一致，然后固定 reasoning:5、stream:false、store_history_messages:false。

## 工具

| 工具 | 使用 |
|---|---|
| ragflow_list_knowledge_bases | 允许的 alias、每库 d1/d2 等内部 dataset ref、策略及缓存能力状态 |
| ragflow_inspect_knowledge_base | 主动探测 Wiki、Graph、Wiki graph、导航、Tree、PageIndex 等，可指定 capabilities 及 refresh |
| ragflow_retrieve | 原文 raw 或 dataset/document/all 编译混合检索，按单数据集分别请求避免 embedding 模型不一致 |
| ragflow_wiki_search | 根据 1–3 个短关键词、可选 topic 检索 Wiki 页面摘要 |
| ragflow_wiki_read | 读取 page_type/slug 的 Markdown、关联链接、来源文档和 chunk ID |
| ragflow_graph_explore | 局部编译图谱或 Wiki graph，auto 自动尝试 |
| ragflow_navigate | tree/page_index/timeline/mindmap/navigation，支持导航子节点；Tree/PageIndex 先定位文档或提供 document_id，再查文档级结构 |
| ragflow_read_source | 在指定白名单 dataset 中读取原始 document_id/chunk_id |
| ragflow_agentic_chat | 独立原生 Agentic，配置关闭时拒绝 |
| ragflow_research | 自适应编排，支持 intent/strategy/agentic/keywords/structure_kind，可选 dataset |

调用示例：

```json
{"knowledge_base":"components","question":"静电放电对电容器有什么影响，应该如何防护？","keywords":["静电放电","ESD","电容器"],"intent":"relation","agentic":"on"}
```

`ragflow_research` 返回策略、证据、图谱/导航、Agentic 答案和引用（若执行成功）、警告和请求计数/总耗时。Wiki 优先：页面摘要→最多三页全文→最多一条同库关联页面→原文检索（优先来源文档）；Wiki 未命中时允许编译混合检索补充。Graph/导航后补充原文。简单精确问题走原文混合检索；复杂问题按策略升级。默认 Auto 为 DSH 显式 intent/短关键词优先、轻量关键词规则兜底，不在插件内部新增 LLM。检索命中不等于事实已验证，最终答案由 DSH 依据原文进行核验。组合模式不自动将 Wiki/Graph 内容注入 Agentic prompt：两路在同一工具结果中融合，以避免不可信内容成为指令。

能力状态 available/unavailable/unknown：只根据成功响应的总量或命中标记；失败为 unknown，关键词空结果不视为全库没有能力。Tree/PageIndex 不使用不支持的 dataset 级 structure kind；通过导航样本文档或实际文档结构检测，仅样本命中才标记可用，未命中为 unknown。缓存按服务/密钥摘要/Dataset 隔离，默认 300 秒、最多 512 项。首次列表不进行网络探测，需 inspect 或实际使用。请求预算和并发限制为单次工具执行，不是整个 DSH 会话预算；多个数据集较多时可能需要分批探测。原生 Agentic 的服务端内部调用次数由 RAGFlow 配置决定。所有读取只使用白名单，拒绝 URL/任意 Dataset ID/Chat ID，路径分段验证，禁止重定向，限制返回证据大小；不记录真实密钥或原始请求正文。Graph 及编译接口在 1.0.0 源码存在，但可能因部署版本、引擎和权限不支持。API Key 需有对应读取权限。失败时返回警告或错误，不静默假装有能力。

## 验证和限制

`npm test` 使用本地 mock HTTP 测试和客户端注册 mock，非真实 DSH Web 联调。真实环境需要验证保存/脱敏/重启、Artifact API 认证和编译状态、Agentic 实际执行、对照测试准确率/召回率/P50/P95/Token。Wiki 搜索列表是关键词检索，不是独立的 Wiki 向量 API；语义补充使用 RAGFlow 已有的编译混合检索，普通 chunks 仍可能命中。图谱接口只返回局部结构，不声称实现了任意多跳 GraphRAG。能力缓存可能暂时滞后；可 refresh。插件配置范围不替代 RAGFlow 权限；Chat 验证到 completion 之间存在并发修改窗口，配置文件未加密，请使用专用 API Key、HTTPS、可信管理员及受限文件权限。

上游依据：[API](https://github.com/infiniflow/ragflow/blob/v1.0.0/docs/references/http_api_reference.md)、[Artifact handlers](https://github.com/infiniflow/ragflow/blob/v1.0.0/internal/handler/dataset_artifact.go)、[DSH rc.3 config](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.3/docs/cookbook/adding-a-settings-card.md)。
