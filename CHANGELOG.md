# Zenvue changes

## 1.5.6 — 2026-11-30

- 摄像头叠加新增本地人像抠图，支持透明、模糊、纯色和图片背景。摄像头原片保留，预览与导出共用分割与合成逻辑。
- Windows 录制支持跟随可获取的文字插入点缩放。常用组合键可生成可编辑的展示片段，普通输入文本不保存。
- 新增独立区域聚光灯图层，支持位置、大小、遮罩强度和淡入淡出调整。
- 时间线视频和缩放片段支持右键删除。缩放选中更明显，且可批量应用缩放倍数并一次撤销。
- 关闭编辑窗口后，Windows 托盘继续保留 Zenvue，支持重新打开主页与退出。
- 随包附带本地录屏 CLI。智能体可生成自动缩放，也可在录制过程中显式添加可编辑镜头。

## 1.5.1 — 2026-11-05

- 智能体录屏停止保存时默认生成可编辑缩放片段，复用编辑器的交互检测与镜头参数。
- 增加 `auto-zoom` 重生成接口，保留用户已有镜头；返回生成状态和数量，并区分原始视频与工程效果。
- 更新录屏 Skill：用户要求展示的动作必须在录制期间执行，禁止先完成动作再录制最终状态。

## 1.4.4 — 2026-11-04

- 增强时间轴片段选中高亮，将删除、撤销、重做集中到剪刀工具栏。
- 缩放、自动生成缩放、分割、删除和历史操作提供悬浮说明及快捷键。
- 录制选框左上角新增比例下拉，支持自定义和常见固定比例；拖动边缘或角点时保持比例。
- 编辑选区时黄框、遮罩和控制点共用选区状态，避免独立边框层停留在旧位置。
- 同步发布 Windows x64 和 macOS Apple Silicon / Intel 包，保留对应源码及许可证。

## 1.4.3 — 2026-10-28

- 字幕模型下载入口改为 HF-Mirror，增加失败重试及文件大小、SHA-256 完整性校验。
- 优先验证已保存的模型路径，再检测常见缓存、模型目录和下载目录；找到兼容的本地 GGML 模型后直接复用。
- 字幕面板显示当前模型路径，支持手动选择模型；其他软件的模型仅复用，不通过删除按钮移除。
- 手动选择模型时校验 whisper.cpp 格式，并提示 Python Whisper 与 Faster-Whisper 模型不兼容。
- 新增本地模型检测、下载失败重试、并发下载与损坏文件校验测试；修正原有字幕测试的 Windows 路径匹配。

## 1.4.2 — 2026-10-27

- 编辑器右上角新增关闭按钮，沿用现有窗口关闭与未保存内容处理流程。
- 简化主页右上角入口，移除重复的“返回录制浮窗”文字按钮，保留关闭主页并返回浮窗的图标。
- 桌面快捷方式更新脚本使用带 BOM 的 UTF-8 编码，改善 Windows PowerShell 的中文兼容性。

## 1.4.1 — 2026-10-27

- 默认 README 改为中文，介绍主要功能、下载方式与录制操作；保留英文说明和上游声明。
- 黄色待录制选框新增醒目的 Esc 提示；支持取消已确认的录制区域并清理遮罩。
- 框选松开即选中，支持调整非全屏框选区域，并保持录制浮窗可见。
- Windows 托盘支持唤出录制浮窗；主页新增返回浮窗和关闭入口。
- 新增桌面快捷方式更新脚本，打包后将桌面入口指向当前程序。
- 发布 Windows x64 ZIP 包，附带许可证、对应源码包和 SHA-256 校验文件。


- Hide unavailable sign-in, account settings and cloud-sharing controls by default.
- Keep the local build's recording path independent of optional cloud accounts.
- Restore saved cloud-export choices to local export when sharing is unavailable.
- Route feedback to the Zenvue GitHub Issues page without an application login.

## 1.4.0-zenvue.1 — derivative snapshot, 2026-10-27

- Establish independent Zenvue branding and retain Recordly / OpenScreen attribution.
- Add Windows region recording and improve recording-source selection and overlay behavior.
- Add typing-triggered zoom using the most recent click as the input anchor.
- Improve cursor presentation, transitions, export options and recording-library workflows.
- Provide a Simplified Chinese interface, including shared notification messages.
- Preserve editable project compatibility, third-party notices and AGPLv3 licensing.

This is an initial source snapshot of an existing local derivative, not a reconstruction of its upstream commit history. Automated checks and source inspection do not replace end-to-end recording acceptance on each supported machine.
