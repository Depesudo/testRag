# RAGFlow Agentic Chat for DeepSeek Harness

在 DeepSeek Harness（DSH）中使用 `ragflow_agentic_chat` 查询 RAGFlow 知识库。插件对指定的 Chat 发起 `POST /api/v1/chat/completions`，固定传入 `reasoning: 5`。RAGFlow 使用该 Chat 的数据集、模型和 Agentic 模板执行检索，DSH 获得最终答案及其引用对应的文档、链接和摘录。

## 准备 RAGFlow

使用支持 `reasoning: 5` 和 `store_history_messages: false` 的 RAGFlow 1.0 Chat API。在 RAGFlow 中打开目标 Chat，绑定已完成解析的数据集，并在 **聊天设置 → 高级设置 → Agentic** 中配置可用的 Decision model 和 Agentic 模板。先在 RAGFlow 的 Chat 中选 **Agentic**，用一条需要跨文档查证的问题验证配置。Chat ID 可以从 Chat 页面或 `GET /api/v1/chats` 获取。API Key 需有权运行该 Chat。

- [RAGFlow Agentic 设置](https://github.com/infiniflow/ragflow/blob/main/docs/guides/chat/chat_configuration.md#agentic-settings)
- [RAGFlow Chat API](https://github.com/infiniflow/ragflow/blob/main/docs/references/http_api_reference.md#converse-with-chat-assistant)

## 安装到 DSH

插件 `0.1.2` 需要 Node.js `24.9+`。同一个安装包可用于 DSH `0.2.2-rc.3`、`0.2.2-rc.4`、`0.2.2-rc.5` 和 `0.2.3-alpha.3`。若 `0.1.0` 或 `0.1.1` 已出现在 DSH 的已安装列表中，先卸载旧版本，再安装 `0.1.2`。[安装包 dsh-ragflow-agentic-0.1.2.tgz](releases/dsh-ragflow-agentic-0.1.2.tgz)

已有 DSH profile 时，将命令里的 `ragflow` 换成你的 profile 名并跳过初始化。`--from-default-profile` 会重建同名 profile。下面的命令从源码目录生成安装包，已有 `.tgz` 时可直接安装。

```sh
npm pack
dsh --profile ragflow --from-default-profile web --dump-config > /dev/null
dsh plugin --profile ragflow add "$PWD/dsh-ragflow-agentic-0.1.2.tgz"
```

也可在已有 DSH Web 实例的 **插件 → 添加插件** 中输入 `.tgz` 文件在 DSH 主机上的绝对路径，安装后启用。

## 配置并使用

通过 DSH 主机的环境变量或部署密钥管理设置 `RAGFLOW_API_KEY`，使其在 DSH 启动时已注入。设置服务器根地址和目标 Chat ID 后启动 DSH。使用反向代理路径前缀时，将前缀包含在 `RAGFLOW_BASE_URL` 中。

```sh
export RAGFLOW_BASE_URL='https://ragflow.example.com'
export RAGFLOW_CHAT_ID='your-chat-id'
# RAGFLOW_API_KEY 由 DSH 主机的环境注入。
dsh --profile ragflow
```

在已配置对话模型的 DSH 会话中输入：

> 请调用 `ragflow_agentic_chat`，比较知识库中两份上线文档的回滚条件，并标注每条结论的文档来源。

工具等待 RAGFlow 返回最终答案。默认请求超时为 300 秒，可通过 `RAGFLOW_TIMEOUT_SECONDS` 设置为 1 至 1800 秒。每次调用只发送当前这条问题，RAGFlow 不保存该次调用的聊天历史。追问时 DSH 可以把必要上下文放进下一条问题。

### systemd 的 `EnvironmentFile` 与文件兜底

systemd 启动的 DSH 不会继承交互终端里的 `export`。可以在服务的 `[Service]` 中使用 `EnvironmentFile=/path/to/ragflow.env`。如果 DSH 进程环境里仍有未设置的键，插件会按以下规则从文件补齐：

- 设置了 `RAGFLOW_ENV_FILE` 时，只读取它指定的文件。可以在 unit 中声明 `Environment=RAGFLOW_ENV_FILE=/path/to/ragflow.env`。
- 未设置 `RAGFLOW_ENV_FILE` 时，按顺序查找服务运行用户的 `~/.dsh/ragflow.env`、插件目录上一级的 `ragflow.env`、DSH 工作目录的 `ragflow.env`。

进程环境始终优先，包括显式设置的空值。文件不存在或无法读取时会跳过。请确保服务运行用户能读取所用的文件，并将权限设为 `0600`。使用默认路径时，建议把文件放在服务运行用户的 `~/.dsh/ragflow.env`。

```sh
export RAGFLOW_BASE_URL='https://ragflow.example.com'
RAGFLOW_CHAT_ID='your-chat-id'
RAGFLOW_API_KEY='your-ragflow-api-key'
# RAGFLOW_TIMEOUT_SECONDS=300
```

上面的 `export` 写法适用于插件直接读取。如果同一个文件交给 systemd 的 `EnvironmentFile=`，请使用 `KEY=value` 写法。修改 unit 后重新加载并重启服务。插件直接读取的文件会在每次工具调用时重新读取。

## 开发验证

`npm test` 启动本地 HTTP 测试服务，验证 Agentic 请求、引用映射、错误和取消行为。
