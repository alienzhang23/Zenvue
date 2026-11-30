---
name: zenvue-recorder
description: 使用 Agent Desktop 操作目标应用并通过 Zenvue 本地接口录屏，支持演示光标、点击时显式添加可编辑缩放、步骤标记、暂停继续及视频与工程保存。用于自动录制网页或桌面操作演示。
---

# Zenvue 智能体录屏

使用随技能提供的 `scripts/zenvue.mjs`，需要 Node.js 18+、Agent Desktop 和带有本地控制接口的 Zenvue。遥测自动缩放需要 1.5.1+，显式缩放需要 `status.capabilities` 包含 `zoom`。下文 `<skill>` 表示本 SKILL.md 所在目录，执行时换成实际绝对路径。

## 连接

先运行 `node <skill>/scripts/zenvue.mjs discover`。脚本仅检查常见的当前用户配置目录并查询状态，不会启动录制，也不会输出令牌。

如果没有可用连接：确认 Zenvue 是以 `--agent-control` 启动的。普通桌面快捷方式默认不开接口。用户已要求连接录屏时，可以启动已知位置的 Zenvue 并附加该参数；不要自动杀掉旧实例。若已有普通模式实例阻止启动，请用户自行退出后重开。

Windows 启动示例（exe 路径以本机实际安装为准）：

```powershell
Start-Process -FilePath '完整路径\Zenvue.exe' -ArgumentList '--agent-control' -WindowStyle Hidden
```

`discover` 返回 descriptorPath 和当前状态。后续每次显式使用这个路径，避免误连其他实例：

```text
node <skill>/scripts/zenvue.mjs status --descriptor <descriptorPath>
node <skill>/scripts/zenvue.mjs sources --descriptor <descriptorPath>
node <skill>/scripts/zenvue.mjs select --descriptor <descriptorPath> --json '{"sourceId":"sources实际返回的ID"}'
node <skill>/scripts/zenvue.mjs start --descriptor <descriptorPath> --json '{"maxDurationMs":60000,"systemAudio":false}'
node <skill>/scripts/zenvue.mjs mark --descriptor <descriptorPath> --json '{"text":"打开设置"}'
node <skill>/scripts/zenvue.mjs zoom --descriptor <descriptorPath> --json '{"id":"click-settings-1","focus":{"cx":0.6,"cy":0.4},"durationMs":2400,"depth":3}'
node <skill>/scripts/zenvue.mjs pause --descriptor <descriptorPath>
node <skill>/scripts/zenvue.mjs resume --descriptor <descriptorPath>
node <skill>/scripts/zenvue.mjs stop --descriptor <descriptorPath>
```

对于引号复杂的参数，先将 JSON 写入本地文件，用 `--params-file <绝对路径>` 代替 `--json`。路径含空格时使用当前 shell 的正确引用方式。参数文件不能放连接令牌。

自定义配置目录可通过 `discover --descriptor <路径>` 或环境变量 `ZENVUE_AGENT_DESCRIPTOR` 指定。不要遍历用户全部文件来找令牌。描述文件仅用于本地鉴权，不能共享、上传或打进技能包。

## 演示动作必须录入视频

用户要求展示的点击、选中文字、拖动、输入、翻页等动作，必须在 start 返回 recording 后执行，并在 stop 前完成。不能先把这些动作做完，再录下最终状态冒充操作演示。提前只做必要的连接、授权、来源选择和起始画面定位；如果用户要求展示导航过程，导航本身也必须录进去。

录前确认演示动作尚未完成，例如文字尚未选中；录后抽帧或回放确认视频包含动作前、动作发生和动作后的变化。已有选区或旧截图不能证明动作录入了视频。若误在录前执行，回到起始状态重新录制，不以静止画面替代。

约十秒是目标成片时长，不是无论如何十秒自动停止的限制。浏览器控制有延迟时，应预留足够的录制上限，先保证真实动作被录下；若超过用户希望的时长，明确说明并按需通过 Zenvue 的可编辑时间线裁掉等待部分。不能为了凑十秒，把动作挪到录制开始之前。需要的授权仍按下文执行。

## 录制流程

- 从 `sources` 返回值选择来源，不猜窗口 ID。区域录制在 `select` 的参数中附加 `area:{x,y,width,height}`，仅适用于屏幕来源，坐标为全局桌面 DIP，最小 32×32。
- 确认用户希望录制的目标和声音范围。默认关闭系统音频；此接口当前不支持麦克风、摄像头及 Linux 浏览器回退。
- 目标程序的读取、点击、输入、滚动和截图默认使用 Agent Desktop。读取已安装的 `agent-desktop/SKILL.md` 和 `agent-desktop skills get platform`，遵循其引用、投递状态和验证规则。实际使用界面自动化前，必须说明用途并取得用户明确授权；已有授权继续有效。
- 录屏前用只读状态或截图验证连接和起始画面；不能以验证为名提前执行用户要求录入的演示动作。浏览器控制失败时不要先启动一个没有操作内容的长录屏；也不能绕过工具的安全停止。
- 只有 `start` 返回 `state:recording` 后，才执行已授权的演示操作。设置有限的 `maxDurationMs`，其范围为 1000–3600000，默认十分钟；超时按墙钟计算，暂停也计入。
- 动作发生时可提交简短 `mark`。标记使用扣除暂停的时钟，并生成工程中的可编辑字幕；不等同语音转写或自动缩放。不要把密码等敏感文字写入标记。
- 自动缩放默认开启（start 可传 autoZoom:false 关闭）。stop 保存前复用 Zenvue 编辑器的交互识别算法，将缩放片段写入 editor.zoomRegions。检查返回的 autoZoom.status 和 generatedCount；如果完全缺少 autoZoom 字段，视为旧版接口未支持，不得宣称已经生成缩放，应提示切换到 1.5.1+ 后重新录制；no-interactions/no-telemetry/failed 不是缩放生成成功，需报告具体情况，不能伪造事件或镜头。
- Agent Desktop 的后台语义点击可能没有系统鼠标遥测。录制这种演示时，按下文为每次需要强调的点击调用 `zoom`，并使用 `autoZoom:false` 避免同时生成重复镜头。显式缩放独立于该开关，保存后核对 `explicitZoom.count` 和工程中的 `agent-explicit-zoom-*` 片段。
- 对当前会话刚保存的工程，可调用 auto-zoom 重新生成；命令不接受任意工程路径，保留用户已有缩放片段。示例：node <skill>/scripts/zenvue.mjs auto-zoom --descriptor <descriptorPath>。
- videoPath 是原始素材，videoKind:raw；缩放在工程中可编辑、由 Zenvue 编辑器预览和渲染。用户要带缩放效果的视频时，必须通过 Zenvue 自身渲染流程导出，不能把原始 MP4 当成带效果的成片交付。当前 Skill CLI 尚无效果导出命令，不承诺已经完成成片导出。
- 正常结束及演示操作失败时，尽力调用 `stop` 保存已经录下的内容。`stop` 等待录制结束、音轨合成和工程写入；返回 `saved` 后再交付 videoPath、projectPath 和 durationMs。
- 命令超时、连接中断或返回失败时，先查询 `status`，不要盲目重试 `start` 或 `stop`。查询也不可用则报告具体错误，提醒用户可使用 Esc 或托盘停止；不要自动结束 Zenvue 进程。

状态：idle → preparing → recording ↔ paused → finalizing → saved；错误可能返回 failed。status 可观察准备和保存进度。暂停期间不能添加步骤标记。

## Agent Desktop 演示光标

先创建 session，再开启光标、获取快照和操作。每条命令使用同一 session 和状态目录。PowerShell 中控件引用必须加引号。

```powershell
agent-desktop session start --name '网页录屏演示' --no-trace
# 使用上一条实际返回的 session_id
agent-desktop cursor-overlay enable --session '<session_id>' --accent '#FF3B7B' --size 1.8
agent-desktop snapshot --app msedge.exe --session '<session_id>' --compact --max-depth 50 --timeout-ms 15000
```

检查 `cursor-overlay enable` 的 `rendered:true`。Windows npm 版 1.2.0 的架构后缀文件名可能导致 `rendered:false`。可将已安装的 `agent-desktop-win32-x64.exe` 复制为同目录的 `agent-desktop.exe`，用该绝对路径执行本次所有命令，版本更新后重新复制。状态目录遇到 DACL 错误时，可为本次测试使用独立 `AGENT_DESKTOP_HOME`，不更改用户原目录权限。

演示光标的移动、点击波纹和高亮由后台语义动作触发。需要保留这些动画时使用普通引用 `click`；`--headed` 物理动作不会播放同样的光标旅行动画。选择屏幕来源可录入独立的光标覆盖窗口，窗口来源需单独验收。结束或失败时关闭光标并结束 session。

## 点击时显式添加缩放

`zoom` 直接添加 Zenvue 原生 `mode:manual` 缩放片段，并在 `stop` 时写入 `editor.zoomRegions`。它使用扣除暂停的录制时钟，仅在 `recording` 状态接受请求。录前检查 `status.capabilities` 包含 `zoom`，缺失时先使用带该接口的新版程序。

每次需要强调的点击按以下顺序执行。

1. 从当前快照读取目标 `bounds`，确认目标在录制画面内。将其中心换算为录制源内的归一化坐标。若目标中心是 `(x,y)`，录制范围是 `(left,top,width,height)`，则 `cx=(x-left)/width`、`cy=(y-top)/height`。全部坐标必须使用同一像素空间。Windows 的 Agent Desktop bounds 是物理像素，Zenvue 的区域选择参数是 DIP，需要按该显示器的缩放换算。多显示器先确认录制来源与显示器对应关系。
2. 点击前查询 Zenvue `status.durationMs`，记下时间 `t`，并确认仍为 `recording`。
3. 用 Agent Desktop 点击真实返回的引用，再重新读取界面确认操作结果。遇到未知投递状态先观察，避免重复点击。
4. 操作成功后调用 `zoom`，使用已记录的点击时间生成 `startMs=max(0,floor(t)-500)`，默认 `durationMs:2400`、`depth:3`。这会把镜头对齐到刚才的实际操作，即使界面验证耗时较长也无需挪动时间。

```text
node <skill>/scripts/zenvue.mjs zoom --descriptor <descriptorPath> --json '{"id":"click-issues-1","startMs":1200,"durationMs":2400,"depth":3,"focus":{"cx":0.11,"cy":0.21}}'
```

上例时间与位置仅示意，执行时使用实测值。`id` 每次点击唯一，支持 1–64 位字母、数字、下划线、连字符。同一 id 与相同参数的重试返回已有片段，参数不同会拒绝，避免重复添加。请求超时后先查 `status.zoomRegions`，再决定是否重发相同 id。

`focus.cx/cy` 范围为 0–1。`depth` 1–6 对应 1.25、1.5、1.8、2.2、3.5、5 倍。`durationMs` 为 100–60000 的整数，`startMs` 只能指向已经录制的时间。省略 `startMs` 时默认当前录制时间减 `leadInMs`（默认 500，范围 0–5000）。连续点击的缩放片段不可重叠，发送前根据上一片段的 `endMs` 缩短本次时长或选择后续时间，不反复重发被拒绝的参数。停止时超过片尾的区间会裁短。

这类片段会被遥测 `auto-zoom` 保留。它们是明确编排的镜头，不代表系统检测到了鼠标事件。带效果的预览和视频导出仍使用 Zenvue 编辑器。

## 验收和交付

检查视频与工程文件存在；工具可用时用 ffprobe/完整解码检查时长和可读性。需要审查实际画面时，按用户的界面操作授权范围进行。只检查 JSON 或解码通过，不代表画面、字幕和鼠标效果已经视觉验收。

向用户返回可点击的视频与工程路径、实际时长、已执行的操作和剩余问题。应用或系统强制退出后的完整工程恢复未保证；不要将“已发出停止命令”描述成“已保存”。
