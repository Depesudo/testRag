# 配置与模型 ID

## 在 DSH 保存配置

打开目标 profile 的 **插件 → dsh-ragflow-agentic → 配置**。填写服务地址与 API Key，点击 **新增知识库**，输入别名、Dataset ID、检索策略和 Agentic 模式。表单的 Dataset ID 支持空格、英文逗号或中文逗号分隔。配置好后点击 **保存配置**，新的工具调用读取更新后的设置。

密码框留空会保留原密钥。「清除已保存的 API Key」会清空密钥。切换服务地址时须填写新密钥或选择清除。插件使用 DSH 表单的 secret 字段，已有密钥在表单中不回显。部署时限制 profile 配置文件权限，并使用 HTTPS。旧版环境变量需要手动迁移到插件配置。

## 配置字段

| 字段 | 默认值／范围 | 用法 |
| --- | --- | --- |
| `baseUrl` | 空，必填 | RAGFlow 实例根地址，例如 `https://ragflow.example.com`。如反向代理以 `/ragflow` 为挂载前缀，可写 `https://example.com/ragflow`。插件自行追加 `/api/v1/…`。地址仅支持 HTTP(S)，且不得包含账号、查询串或 fragment |
| `apiKey` | 空，必填 | 对应 RAGFlow 实例的 API Key，用于 Bearer 认证。配置模型服务时使用的供应商密钥由 RAGFlow 管理 |
| `timeoutSeconds` | 300，1–1800 | 每次工具调用的总超时，单位秒 |
| `maxRequests` | 20，4–40 | 单次工具可发出的 RAGFlow HTTP 请求上限，含探测、原文请求和 Agentic 的两个外部请求。RAGFlow 服务内部模型调用单独计量 |
| `maxConcurrent` | 3，1–4 | 单次工具执行中的并发工作数 |
| `maxResults` | 6，1–12 | 主要用于每数据集的混合检索及单个 Wiki 搜索请求的返回条数。汇总证据和其他结构有各自的截断规则 |
| `capabilityTtlSeconds` | 300，0–3600 | 能力探测缓存时间，单位秒，`0` 关闭缓存。未知状态最多缓存 30 秒 |
| `knowledgeBases` | `[]` | 工具允许访问的知识库列表。至少配置一个条目后才能发起检索 |

所有数值字段接受整数。每个 `knowledgeBases` 条目包含以下配置。

| 字段 | 默认值／约束 | 用法 |
| --- | --- | --- |
| `alias` | 必填，1–64 个英文字母、数字、下划线或连字符，全局唯一 | DSH 工具的 `knowledge_base` 参数 |
| `description` | 空 | 说明适用的业务领域、材料类型和问题，供 DSH 选库 |
| `datasetIds` | 每条必填 1–16 个不同 ID，每个 1–128 个英文字母、数字、下划线或连字符 | RAGFlow Dataset ID 白名单，顺序对应工具端的 `d1`、`d2` 等引用 |
| `chatId` | 空，Agentic 模式开启时必填 | RAGFlow Chat ID。Chat 绑定的数据集集合必须和 `datasetIds` 完全一致 |
| `strategy` | `auto` | `auto/hybrid/wiki/graph/navigate`，用于确定 `ragflow_research` 的直接检索路径 |
| `agenticMode` | `on_demand` | `off/on_demand/combined/only`，决定原生 Agentic 的默认调用时机 |
| `agenticModelId` | 空，最长 256 字符，禁止内嵌换行 | 空值沿用 Chat。填值后将其作为每次 Agentic completion 的 `llm_id` |
| `verifySource` | `true` | Wiki、Graph、导航结果优先补取原文。即使关闭，事实型问题或直接路线没有证据时仍会尝试补取。仅 Agentic 路线用返回的引用 |

配置示例是 profile 中 `ragflow-agentic` entry 的 `config` 内容。替换示例占位值。

```yaml
baseUrl: https://ragflow.example.com
apiKey: your-ragflow-api-key
timeoutSeconds: 300
maxRequests: 20
maxConcurrent: 3
maxResults: 6
capabilityTtlSeconds: 300
knowledgeBases:
  - alias: components
    description: 电子元器件 Wiki、知识图谱和技术文档
    datasetIds: [your-components-dataset-id]
    chatId: your-components-chat-id
    strategy: auto
    agenticMode: on_demand
    agenticModelId: ''
    verifySource: true
  - alias: standards
    description: 标准条款、型号和数值规格
    datasetIds: [your-standards-dataset-id]
    chatId: ''
    strategy: hybrid
    agenticMode: off
    agenticModelId: ''
    verifySource: true
```

| 知识库用途 | `strategy` | `agenticMode` |
| --- | --- | --- |
| 型号、规格和标准条款 | `hybrid` | `off` |
| 已编译 Wiki，主要查概念和主题 | `wiki` | `off` 或 `on_demand` |
| 已编译图谱，主要查器件关联和影响 | `graph` | `on_demand` |
| 手册目录、长文档结构、工艺流程导航 | `navigate` | `off` 或 `on_demand` |
| 混合知识库，问题类型多样 | `auto` | `on_demand` |
| 固定对照直接证据与 Agentic 答案 | 按问题类型选，或 `auto` | `combined` |
| 单独评估 RAGFlow 原生 Agentic | 任意 | `only` |

| `agenticMode` | `ragflow_research` 默认行为 |
| --- | --- |
| `off` | 直接检索。Agentic 独立工具和强制启用均被拒绝 |
| `on_demand` | 先直接检索。复杂、对比、证据不足，或开启核验但非 Hybrid 路径缺少原文时，再尝试 Agentic |
| `combined` | 先直接检索，再尝试 Agentic。同一结果携带两路证据 |
| `only` | 直接请求 Agentic。其他独立检索工具仍可用 |

单次 `ragflow_research` 的 `agentic` 可用 `auto`（沿用知识库策略）、`off`（直接检索）、`on`（组合）、`only`（仅 Agentic）。知识库设为 `off` 时，`on` 和 `only` 会报错。多 Dataset 别名内仅查一个 Dataset 时，使用 `agentic: off`。Chat 级的 Agentic 请求覆盖其完整绑定范围。

## 获取 Dataset ID 和 Chat ID

使用 RAGFlow 的 API Key。以下为 Bash 示例，需要 `curl` 和 `jq`，给 `RAGFLOW_URL` 填与插件一致的服务根地址。

```bash
RAGFLOW_URL='https://ragflow.example.com'
read -r -s -p 'RAGFlow API Key: ' RAGFLOW_API_KEY
printf '\n'

curl -fsS "${RAGFLOW_URL%/}/api/v1/datasets?page=1&page_size=30" \
  -H "Authorization: Bearer $RAGFLOW_API_KEY" |
  jq -e 'if .code == 0 then [.data[] | {id, name}] else error(.message) end'

curl -fsS "${RAGFLOW_URL%/}/api/v1/chats?page=1&page_size=30" \
  -H "Authorization: Bearer $RAGFLOW_API_KEY" |
  jq -e 'if .code == 0 then [.data.chats[] | {id, name, dataset_ids, llm_id}] else error(.message) end'
```

按名称找到目标 Dataset 和 Chat，分别复制对应 `id`。如果目标未出现在第一页，调整 `page`，也可按 `name` 精确过滤。启用 Agentic 前核对 Chat 响应的 `dataset_ids`。如只使用原文检索，配置 Dataset ID 和 `agenticMode: off` 即可。

## 获取与使用 llm_id

1. **复用现有 Chat 模型**。把 `agenticModelId` 留空。插件省略 completion 请求体里的 `llm_id`，由 RAGFlow 按该 Chat 的配置选择模型。
2. **指定其他生成模型**。在 RAGFlow 的 **用户设置 → 模型供应商** 中添加并验证模型，保存到 Chat 所属租户可用的供应商实例。可在同租户的测试 Chat 上选中该模型并保存，随后查这个测试 Chat，复制响应中的完整 `llm_id`。配置插件时，`chatId` 仍填写实际目标 Chat 的 ID。
3. 在 DSH 插件对应知识库的 **Agentic 生成模型 llm_id** 字段粘贴该值并保存。调用 `ragflow_agentic_chat` 或在 `ragflow_research` 中触发 Agentic 即可验证。插件会将字段作为 `POST /api/v1/chat/completions` 的请求参数。

继续使用上一节 Bash 会话中的地址和密钥：

```bash
CHAT_ID='your-chat-id'
curl -fsSG "${RAGFLOW_URL%/}/api/v1/chats" \
  -H "Authorization: Bearer $RAGFLOW_API_KEY" \
  --data-urlencode "id=$CHAT_ID" |
  jq -er 'if .code != 0 then error(.message) else
    (.data.chats[0] // error("Chat not found")) |
    if (.llm_id // "") == "" then error("Chat has no explicit llm_id") else .llm_id end
  end'
unset RAGFLOW_API_KEY
```

示例返回 `qwen-plus@Tongyi-Qianwen`。实例化供应商可能返回 `<模型名>@<实例名>@<供应商名>`。以本机 API 返回的完整值为准，包括大小写和实例后缀。Chat ID、目录中的 `model_id`、以及供应商原始模型名是不同字段。若 Chat 只使用租户默认模型，可保持此项为空，或先在测试 Chat 显式选择模型后再读取。覆盖仅作用于插件触发的 Agentic 请求。Decision model、Agentic 模板、相关工具以及 Chat 默认模型在 RAGFlow 中管理。

### 常见失败

| 表现 | 检查 |
| --- | --- |
| `Cannot use specified model` 或指定模型后 Agentic 失败 | 用同租户 Chat API 核对完整 `llm_id`，检查模型实例验证状态。可清空覆盖值后重试以验证 Chat 默认模型 |
| Chat 绑定不匹配 | 对照 Chat 返回的 `dataset_ids` 与插件配置。修正绑定后重试，或将知识库 Agentic 设为 `off` |
| 401、403 或 Chat 为空 | 检查 RAGFlow API Key、所属租户、Chat 与 Dataset 访问权限，也要检查目标页码 |
| RAGFlow API 返回 404 | 检查插件地址是否是正确的 RAGFlow 根地址与版本。模型供应商返回 404 时，另在 RAGFlow 的供应商实例里检查模型端点和模型名 |
| Wiki、Graph 或导航为空 | 确认 Dataset 已解析并编译所需产物，以短关键词探测并刷新缓存。编译能力以当前部署返回为准 |

[RAGFlow HTTP API](https://ragflow.io/docs/v1.0.0/http_api_reference) · [模型供应商配置](https://ragflow.io/docs/v1.0.0/llm_api_key_setup) · [Chat 配置](https://ragflow.io/docs/v1.0.0/chat_configuration)
