# pi-deep-research-lean（简体中文）

<!-- token-benchmark:summary:start -->
<p align="center"><img src="assets/chart.zh-CN.svg" alt="常驻上下文：上游 776 tokens，精简版 0，少 100.0%" width="800"></p>
<!-- token-benchmark:summary:end -->
> 更多精简扩展见 [my-lean-pi-setup 单体仓库](https://github.com/loxoron218/my-lean-pi-setup)

[English](./README.md)

[`pi-deep-research`](https://github.com/fank/pi-deep-research) 的轻量 Pi 封装。完整保留上游深度研究引擎，同时大幅降低启动 token 开销：上游的三个工具（`web_search`、`web_extract`、`research_checkpoint`）合并为一个 `research` 工具，`op` 为 `search` | `extract` | `checkpoint` | `help`。

## 上下文占用基准

<!-- token-benchmark:benchmark:start -->
只启用这一个扩展时，模型每轮都会读到的内容：

| 版本 | 构成 | 合计 |
| --- | --- | ---: |
| Lean `pi-deep-research-lean@0.4.1` | 无常驻内容 | **0** |
| 上游 `pi-deep-research@0.4.1` | `web_search` (234) + `web_extract` (104) + `research_checkpoint` (438) | **776** |

<sub>测量方式：Pi 1.4.0，每个版本在独立的临时进程里测，工作目录和配置都是空的。计入包提供的工具、包自带的 skill 描述和 `before_agent_start` 注入的内容；不计内置工具、无关 Skills、上下文文件、会话历史、用户消息、其他扩展、运行时 UI 和 Slash Commands。Token 按 `ceil(字符数 / 4)` 估算，不是实际计费值。</sub>
<!-- token-benchmark:benchmark:end -->

## 核心特性

* 同样的研究引擎：上游扩展在 facade 之后原样运行—— provider 链（Tavily / Brave）、正文抽取、CONTINUE/PROCEED 检查点门控都不变。
* 三工具合一：`op: search` 找来源，`op: extract` 全文读取页面，`op: checkpoint` 提交进度换取继续/放行 verdict。payload 无歧义时自动推断 `op`。
* 完整 schema 按需获取：`op: help` 返回三个上游工具的完整描述与参数 schema。
* 罕用选项仍然可用：`search_depth` / 域名过滤（search）、`contradictions` / `gaps`（checkpoint）通过 JSON 字符串 `options` 字段传递，常用字段保持类型化。
* 一个命令入口，无常驻模板：`/research [quick|standard|deep|exhaustive] <topic>` 是扩展命令（不是 Pi prompt template，因此不会出现在已加载 prompt-template 列表中）。处理函数会激活工具、等待空闲，然后让 Pi core 展开隐藏的 `/skill:pi-deep-research` 命令。直接输入该隐藏 skill 命令也会在 input 时激活工具。
* 同样的工作流资产：`pi-deep-research` skill（不参与模型自动调用，仍可通过 `/skill:pi-deep-research` 显式使用）、`/research` 扩展命令与报告模板一并提供，仅适配了工具名引用（`research_checkpoint` → `research` op `checkpoint`）。

## 安装

```bash
pi install npm:pi-deep-research-lean
```

不要与其它 `pi-deep-research` 封装同时加载，以免重复注册工具。

## 用法

运行 `/research [quick|standard|deep|exhaustive] <topic>`（或直接输入 `/skill:pi-deep-research <topic>`）。首次显式调用会为当前会话激活 `research` 工具；随后隐藏 skill 正文会驱动同一个工具：

```text
research
```

用 `op: search` 加 `query`/`queries` 搜索，用 `op: extract` 加 `url` 读全文，每轮搜索后用 `op: checkpoint` 提交进度——与上游工具要求一致，必须服从 CONTINUE/PROCEED verdict 才能写报告。

## 版本

- 精简封装：`0.4.1-lean.1`
- 上游依赖锁定为 `pi-deep-research@0.4.1`。

## 开发

```bash
npm install
npm run check
```

## 许可证

MIT。本项目封装 MIT 许可证的 [`pi-deep-research`](https://github.com/fank/pi-deep-research)。
