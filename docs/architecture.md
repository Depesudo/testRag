# 0.3.0 架构与 P0/P1/P2 方案

## 请求链路

DSH Host 从 profile 读取插件配置并注册工具。每次执行先解析知识库别名和数据集范围，再创建一次工具会话，统一管理超时、取消、请求预算、并发、警告及指标。DSH Web 通过配置表单更新 Host，RAGFlow API 请求由 Host 发起。

```mermaid
flowchart TD
    W["DSH 插件设置"] --> C["Host 配置与名单校验"]
    D["DSH 工具调用"] --> C
    C --> R["策略路由与请求预算"]
    R --> H["原文混合检索"]
    R --> K["Wiki、Graph 与结构"]
    R --> A["Chat 绑定核验与 Agentic"]
    K --> H
    H --> E["证据、警告与指标"]
    K --> E
    A --> E
```

| 功能 | RAGFlow 1.0.0 路径 | 处理 |
| --- | --- | --- |
| 原文与编译混合检索 | `POST /api/v1/retrieval` | 每次只传一个 Dataset ID，允许各 Dataset 使用不同 embedding 模型 |
| Wiki 搜索与全文 | `GET /api/v1/datasets/{id}/artifacts`、`…/artifacts/{page_type}/{slug}` | 摘要关键词召回、Wiki Markdown、来源与同库关联页 |
| Graph 与 Wiki Graph | `GET …/artifacts/structure?kind=graph`、`GET …/artifacts/graph` | 局部实体与边，自动模式先尝试编译图谱 |
| 结构导航 | `GET …/navigation`、`GET …/navigation/{parent}/children`、`GET …/artifacts/structure?kind=timeline` 或 `kind=mindmap` | 导航簇、子节点、时间线、思维导图 |
| Tree 与 PageIndex | `GET …/documents/{doc_id}/structure/graph` | 使用指定文档，或从导航与原文检索定位候选文档，再筛选模板 |
| 原文回查 | `GET …/documents/{doc_id}/chunks/{chunk_id}` | 在指定 Dataset 内读取原始 chunk |
| 原生 Agentic | `GET /api/v1/chats?id={chat_id}` → `POST /api/v1/chat/completions` | 先校验 Chat 的全量 Dataset 绑定，再发送 `reasoning: 5`、`stream: false`、`store_history_messages: false`，可附带 `llm_id` |

## P0/P1/P2 实现与验收范围

| 阶段 | 0.3.0 实现 | 验收重点 |
| --- | --- | --- |
| P0 基础接入与范围控制 | DSH rc.3 配置、知识库白名单、工具级预算、原文检索和精确回查 | 配置保存与重启、原文命中、旧配置迁移、越范围请求被拦截 |
| P1 编译产物利用 | Wiki 搜索与全文、局部图谱、结构导航、能力探测缓存和原文补取 | 编译产物实际可读、Wiki 回退、Tree/PageIndex 文档路径、引用可回查 |
| P2 自适应与 Agentic 编排 | 按问题意图选路，按库配置 Agentic，支持单次覆盖及模型覆盖，返回路由、警告和指标 | 对比直接、按需、组合和仅 Agentic，记录质量、耗时与成本 |

### 自适应路由与降级

`ragflow_research` 优先使用调用参数中的策略或知识库固定策略。使用 `auto` 时，优先采纳 DSH 传入的明确意图和关键词，缺省意图由轻量规则识别。参数、型号和条款倾向 Hybrid，概念和复杂查询倾向 Wiki，关系问题倾向 Graph，结构问题倾向导航。能力缓存明确显示不可用时，自动路由可选择 Hybrid。

Wiki 路径最多读取三个命中页，并在预算允许时读一条同数据集的关联页。没有读到全文时允许编译混合检索补充。Wiki、图谱和导航结果可提供文档线索，用于缩小原文检索范围。限定文档检索无命中时，在预算内扩大到同一 Dataset。Wiki 列表用关键词匹配，语义补充使用带编译范围的混合检索。图谱路径面向局部子图。

能力探测用 `available/unavailable/unknown` 表示状态。只有成功探测提供足够信息时才确认能力存在或为空，请求失败与未探测为 `unknown`。单个关键词无命中无法推断全库能力。Tree/PageIndex 抽样最多两个导航候选文档，样本无命中保持 `unknown`。缓存隔离维度为服务、密钥摘要与 Dataset，最多 512 项。列表读取缓存，主动探测使用 inspect，必要时传 `refresh: true`。

Agentic 可独立使用或在直接路径之后调用。按需或组合时先预留两次 HTTP 请求给 Chat 校验和 completion，Agentic 失败时返回警告和已有直接结果。仅 Agentic 时，错误直接向调用方返回。组合调用把两路结果交给 DSH 综合，Agentic 的提问仍为原始问题。RAGFlow 负责自身 Decision model、模板、工具和模型调用。

### 范围与限制

工具从白名单解析别名与数据集引用，Host 使用预定义的 API 路径，拒绝 HTTP 重定向，并限制响应及返回证据大小。真实访问权限由 RAGFlow 判定。Chat 绑定校验与 completion 为分开的调用，存在配置在两者之间发生变化的时间窗口。部署时仅向受信任管理员开放 Chat 绑定和插件配置写权限。

编译接口依赖具体服务版本、引擎、权限和 Dataset 已生成的产物。一次工具调用的预算只统计插件发出的 HTTP 请求。最终核验由 DSH 或操作者根据原文进行，编译摘要和图谱关系作为定位线索。

## 验收

1. **验证安装与配置。** 在实际 DSH rc.3 启用 0.3.0，保存 API Key 和知识库配置，确认密码框留空保留密钥。重启 profile 后调用列表与原文检索，确认配置可恢复。
2. **验证各知识库能力。** 为原文、Wiki、Graph 和长文档各选代表性样本。用 inspect 刷新能力，检查 Wiki 全文、Graph 局部结构、Tree/PageIndex 与原文引用。按相同题目记录错误、警告及降级路线。
3. **验证 Agentic 范围与模型。** 先用空 `agenticModelId` 验证 Chat，然后用已验证的 `llm_id` 发起同题查询。检查服务端模型调用记录，核对实际模型。验证 Chat 多绑或少绑 Dataset 时会阻断请求，多库别名收窄到单库时只执行直接检索。
4. **比较效果。** 固定问题、语料、解析版本和模型。用标准条款、概念、关系、导航和跨文档问题对比 Hybrid、结构化直接路径、按需、组合和仅 Agentic。记录正确率、证据召回率、引用正确率、P50/P95 延时、请求数、Agentic 触发率及失败率。Token 用量由 DSH 或 RAGFlow 的模型统计取得。

仓库的 mock 测试覆盖配置校验、路由、预算、绑定变化及 Wiki/Graph/Tree 等 API 形状。Web 配置持久化、真实模型覆盖和检索效果需在目标环境执行上述验收。

[RAGFlow HTTP API](https://ragflow.io/docs/v1.0.0/http_api_reference) · [RAGFlow Artifact 实现](https://github.com/infiniflow/ragflow/blob/v1.0.0/internal/handler/dataset_artifact.go) · [DSH rc.3 配置表单](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.3/docs/cookbook/adding-a-settings-card.md)
