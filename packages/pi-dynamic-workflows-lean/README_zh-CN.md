# pi-dynamic-workflows-lean（简体中文）

<!-- token-benchmark:summary:start -->
<p align="center"><img src="assets/chart.zh-CN.svg" alt="常驻上下文：上游 1,924 tokens，精简版 0，少 100.0%" width="800"></p>
<!-- token-benchmark:summary:end -->
> 更多 lean 扩展见 [my-lean-pi-setup 单体仓库](https://github.com/loxoron218/my-lean-pi-setup)

[English](./README.md)

[`@quintinshaw/pi-dynamic-workflows`](https://github.com/QuintinShaw/pi-dynamic-workflows)（作者 QuintinShaw，原作者 Michael Livs 的 `pi-dynamic-workflows`）的会话激活型轻量封装。上游扩展继续负责所有工具 schema、命令、工作流引擎、渲染器、journal 与已保存工作流。本封装让两个工具和两个 skill 在用户请求或启动工作流之前不进入会话，触发后则在本次会话剩余时间内启用完整的上游工具集。

## 上下文占用基准

<!-- token-benchmark:benchmark:start -->
只启用这一个扩展时，模型每轮都会读到的内容：

| 版本 | 构成 | 合计 |
| --- | --- | ---: |
| Lean `pi-dynamic-workflows-lean@3.19.1` | 无常驻内容 | **0** |
| 上游 `@quintinshaw/pi-dynamic-workflows@3.19.1` | `workflow` (1,454) + `workflow_control` (470) | **1,924** |

<sub>测量方式：Pi 1.4.0，每个版本在独立的临时进程里测，工作目录和配置都是空的。计入包提供的工具、包自带的 skill 描述和 `before_agent_start` 注入的内容；不计内置工具、无关 Skills、上下文文件、会话历史、用户消息、其他扩展、运行时 UI 和 Slash Commands。Token 按 `ceil(字符数 / 4)` 估算，不是实际计费值。</sub>
<!-- token-benchmark:benchmark:end -->

## 核心特性

* 完整上游引擎：`workflow` 与 `workflow_control` 原样代理自上游（描述、schema、执行、渲染、持久化与控制都不变）；所有上游命令和生命周期钩子保持注册。
* 默认休眠：两个工具以 `defaultActive: false` 和 `exposure: "deferred"` 发布，激活前既不出现在模型提示词中，也不出现在 codemode 目录中；休眠期间的调用会被拦截。deferred exposure 还让 Plan mode 能通过 `/plan tools` 或 `defaultPlanTools` 显式勾选它们。
* 按会话激活：配置的工作流关键词（默认 `workflow` / `workflows`）、`/workflows run`、内置或已保存工作流命令、显式恢复，以及带实质内容的 `/effort` 消息会同时激活两个工具；单纯的管理与设置命令保持休眠。
* 激活后保持到会话结束：激活后两个工具会跨过 `turn_end` 和上游的一次性关键词清理持续可用，并保留无关的 active 工具。新会话、`/new`、`/reload` 或关闭时恢复休眠。
* 按需读取隐藏 skill：`workflow-authoring` 与 `workflow-patterns` 带 `disable-model-invocation: true`；激活期间通过一段简短系统提示词指针给出已安装的 `SKILL.md` 路径。显式 `/skill:workflow-authoring` 与 `/skill:workflow-patterns` 仍可使用。`workflow-patterns` 直接指向 `../workflow-authoring/SKILL.md`，不依赖模型自动发现另一个隐藏 skill。

## 安装

```bash
pi install npm:pi-dynamic-workflows-lean
```

不要与上游 `@quintinshaw/pi-dynamic-workflows` 同时加载，以免重复注册工具和命令。不涉及工作流数据迁移：上游 journal 与已保存工作流格式均未改变。

## 用法

启动时不会激活任何工作流工具。用触发器提出工作流请求、运行内置或已保存工作流，或用 `/effort` 发送实质请求后，两个工作流工具会变为可用，并一直保持到会话结束。`/workflows` 提供上游管理界面，`/skill:workflow-authoring` 可显式打开编写指南。

在 Plan mode 中，请通过 `/plan tools` 或 `defaultPlanTools` 加入 `workflow` 与 `workflow_control`，然后重新开始 Plan mode 以捕获策略。Plan mode 的门控仍然生效：没有显式勾选时，工作流调用仍会被 Plan mode 拦截。

上游负责常驻 `/effort` 与单次命令强度处理。本封装额外接受紧跟在 `run` 后的强度别名；它不会改变会话的常驻 effort：

```text
/workflows run ultra <prompt>        # ULTRA（别名：exhaustive）
/workflows run high <prompt>         # HIGH（别名：thorough）
/workflows run off <prompt>          # 不附加额外指令（别名：standard）
```

## 与 pi-subagents 共存

`pi-subagents` 自带工作流引擎，启动时如果检测到另一个 `workflow` 工具，会为当前会话关闭自己的工作流并打印警告。若要让选择明确并消除警告，在 `~/.pi/agent/subagents.json` 中固定关闭它：

```json
{ "workflowsEnabled": false }
```

如果确实想同时保留两套编排器，可以在 `.pi/subagents.json` 中设为 `"workflowsEnabled": true`，跳过冲突检查并让两者都可用。

## 回滚

卸载本包，必要时改用上游 `@quintinshaw/pi-dynamic-workflows`（若手动添加了本地 source，也从 `~/.pi/agent/settings.json` 中移除）。两者使用相同的 `~/.pi/workflows`（或 `$PI_CODING_AGENT_DIR/workflows`）journal 与已保存工作流，无需转换或删除数据。

## 版本

- 精简封装：`3.19.1`
- 上游依赖锁定为 `@quintinshaw/pi-dynamic-workflows@3.19.1`。

## 开发

```bash
npm install
npm run check
```

## 许可证

MIT。本项目封装 MIT 许可的 [`@quintinshaw/pi-dynamic-workflows`](https://github.com/QuintinShaw/pi-dynamic-workflows)；见 `LICENSE`。
