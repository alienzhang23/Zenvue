# 智能体辅助录屏（第一版）

支持显式缩放的程序在 `status.capabilities` 中返回 `zoom`。录制过程中可调用 `zoom`，将已验证点击的位置和时间直接编排成编辑器原生缩放片段。目标程序默认使用 Agent Desktop 操作，并可开启其演示光标。

```powershell
node $cli $profileFile zoom '{"id":"click-issues-1","startMs":1200,"durationMs":2400,"depth":3,"focus":{"cx":0.11,"cy":0.21}}'
```

点击前记录 `status.durationMs` 和控件在录制画面中的归一化中心，点击并验证成功后再添加镜头。`startMs` 以扣除暂停的录制时钟计算，可提前约 500ms。省略时默认当前录制时间减 `leadInMs`（默认 500ms）。`depth` 1–6 对应 1.25/1.5/1.8/2.2/3.5/5 倍，`durationMs` 范围 100–60000，焦点坐标范围 0–1。同一 `id` 和参数可安全重试，参数不同、片段重叠、未来时间或暂停状态均拒绝。片尾截断在停止时处理。后台语义点击可使用 `autoZoom:false` 并显式编排缩放，保存响应的 `explicitZoom.count` 提供实际片段数。

这些镜头以 `agent-explicit-zoom-*` ID、`mode:manual` 写入 `editor.zoomRegions`，重新运行遥测 `auto-zoom` 时会保留。它们属于主动编排，不会伪造鼠标遥测。原始 MP4 与带效果的工程预览仍需分别验收。

1.5.1：`start` 默认启用自动缩放，可通过 `autoZoom:false` 关闭。`stop` 完成后复用编辑器的交互算法，将缩放片段写入工程 `editor.zoomRegions`，并返回 `autoZoom.status` / `generatedCount`。没有有效事件时返回 `no-interactions` 或 `no-telemetry`，不伪造镜头。对当前会话已保存的工程可调用 `auto-zoom` 重新生成，保留用户已有缩放片段，不接受任意工程路径。

返回的 `videoPath` 是原始素材（`videoKind:raw`），缩放保存在可编辑工程内；带缩放的成片须通过 Zenvue 编辑器自身的渲染流程导出。当前 CLI 不提供效果导出命令。

演示顺序必须是：定位起始画面 → 确认录制开始 → 执行用户要求展示的点击/拖选/输入 → 停止保存。不得先做完演示动作再录静止结果。浏览器操作有延迟时预留足够的录制时限，不能以“控制十秒”为由将动作移到录前。

从 PowerShell 启动 `& '完整路径\Zenvue.exe' --agent-control`。先退出旧版，避免连接错误实例。普通桌面启动默认关闭接口。CLI 需要 Node.js 18 或更新版本。

启动后，当前用户数据目录生成 `agent-control.json`（可能在 `%APPDATA%\Zenvue`、`%APPDATA%\zenvue` 或沿用的 `%APPDATA%\Recordly Enhanced`）。该文件包含随机端口和访问令牌，仅交给获准连接的本地智能体，不复制到共享目录。退出时删除，重启令牌失效。

```powershell
$profileFile = "$env:APPDATA\Zenvue\agent-control.json" # 改为实际位置
$cli = '完整程序包路径\agent\zenvue-agent.mjs'
node $cli $profileFile sources
node $cli $profileFile select '{"sourceId":"screen:1:0"}' # 使用 sources 实际返回的 ID
node $cli $profileFile start '{"maxDurationMs":600000,"systemAudio":false}'
node $cli $profileFile mark '{"text":"打开设置"}'
node $cli $profileFile pause
node $cli $profileFile resume
node $cli $profileFile status
node $cli $profileFile stop
```

`select` 可选 `area:{x,y,width,height}`，需要屏幕来源；坐标为全局桌面 DIP，与内置区域选择器相同。区域会裁到所选显示器边界，最小 32×32。窗口 ID 在窗口重开后可能改变，需重新列举。

所有结果为 JSON。状态依次为 idle / preparing / recording / paused / finalizing / saved，异常返回 failed 和 error。只有 start 返回 recording 后，智能体才可操作目标程序；stop 等待原生录制结束、音轨合成和工程写入，返回 projectPath、videoPath、durationMs。status 可在收尾期间查询。录制时按 Esc 或托盘停止可保存智能体录制。默认最长十分钟，允许设置一秒到一小时的墙钟超时，暂停也计入超时。

步骤 mark 使用扣除暂停的录制时钟，生成工程中可编辑的字幕段，并保存原始标记数据。字幕默认持续两秒或到下一标记；这不是语音转写。标记应在动作发生时提交，避免把密码等敏感信息写进字幕。

第一版使用现有 Windows/macOS 原生捕获，不提供浏览器回退、摄像头、麦克风或 MCP。系统音频可显式开启。接口只监听 127.0.0.1 的随机端口，要求 Bearer 令牌，拒绝浏览器 Origin，不暴露通用 IPC、脚本执行或文件路径写入命令。

目标网站/软件的操作由调用者独立负责，本功能不会安装 CLI-Anything，也不会自动点击目标程序。任何 Computer Use、截图、键盘、鼠标或 UI 自动化仍需用户明确授权。HTTP/CLI 测试覆盖控制协议，真实录制和编辑器画面需用户手动验收；应用或操作系统强制退出后的完整工程恢复尚未保证。
