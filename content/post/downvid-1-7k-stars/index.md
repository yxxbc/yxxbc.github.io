---
title: "DownVid 突破 1.7k Star：一个跨平台视频下载器的诞生"
date: 2026-11-29T00:30:00+08:00
slug: downvid-1-7k-stars
description: "从一堆命令行参数到 1.7k Star，聊聊我做的开源跨平台视频下载工具 DownVid：它解决什么问题、怎么做的、以及一路上踩过的坑。"
tags: ["开源", "DownVid", "Go", "Wails", "Svelte"]
categories: ["技术"]
draft: false
---

![DownVid 界面预览](appview.webp)

上周打开 GitHub 的时候，DownVid 的 Star 数停在 **1696**。对一个从「自己用着顺手」出发的小工具来说，这个数字有点不真实。

## 为什么做 DownVid

用 `yt-dlp` 下载视频的人应该都有体会：它几乎能解决所有平台的解析问题，但你需要记住一长串参数，区分格式 ID，处理合并、字幕、封面，遇到多音轨还要手动挑。

命令行很强大，只是对「偶尔想存个视频」的人来说门槛偏高。DownVid 想做的事情很简单：**把 yt-dlp 和 FFmpeg 包进一个干净、好看的桌面应用里**，粘贴链接、点解析、选清晰度、下载完成，仅此而已。

## 它是怎么工作的

DownVid 本身不实现任何绕过保护的技术，它只是 yt-dlp 的图形界面：解析交给 yt-dlp，音视频合并交给 FFmpeg，应用负责调度、进度、状态和体验。

这些依赖也不需要你手动装。应用内置了一个 Go 写的「依赖边车」，会先检查系统里已有的版本，缺失时才把 yt-dlp / FFmpeg 下载到 `~/.downvid/runtime/bin`，装好即用。

| 能力 | 说明 |
| --- | --- |
| 站点覆盖 | 通过 yt-dlp 支持 1000+ 站点，抖音、快手另有专属直链解析 |
| 画质与格式 | 360P ~ 4K、仅音频（MP3）、仅字幕（SRT）、YouTube 多音轨 |
| 下载加速 | 直链分块并发（默认 8 路、最高 16 路），也可接入 aria2 |
| 断点续传 | 中断后可继续，HLS / DASH 分片并发下载 |
| 登录内容 | 读取已安装浏览器的 Cookie，或手动导入 `cookies.txt` |
| 历史记录 | 自动保存最近 100 条，支持重命名、一键定位文件 |
| 自动更新 | 内置自更新，检查更新后一键应用 |

## 技术栈

选择 Wails 而不是 Electron，理由很实际：调用系统原生 WebView，安装包小、内存占用低，对「一个下载器」来说刚刚好。

| 技术 | 用途 |
| --- | --- |
| Wails v2 | 桌面应用外壳，系统 WebView |
| Go | 核心引擎，拆成十余个低耦合的 internal 包 |
| Svelte 5 | 前端界面，Runes 响应式 |
| yt-dlp / FFmpeg | 解析与合并 |
| `wmlUpdate` | 更新发现、源链降级与校验 |

后端刻意保持「零耦合」：每个包只做一件事，下载队列、并发调度、依赖管理、配置、更新各自独立，前端通过 Binding 调用。这样加功能时不用动一大片代码。

## 1.7k Star 之后

Star 涨得最快的几天，恰好也是 Issue 最密集的几天。有人反馈 Windows 下安装器被杀软误报，有人希望支持代理，有人直接提了 PR 修好了字幕合并的边界情况。

印象最深的是「下载加速」这个功能：最初只是个固定并发数，后来变成按分块大小动态调度的工作队列，再后来加了 HLS 分片并发。现在它在设置里只是一个滑块，背后是好几轮根据 Issue 反馈重写的调度逻辑。

数据上：**1696 Star、204 Fork、MIT 协议**，Windows / macOS / Linux 三平台安装包同步发布，全程没有广告、没有捆绑，以后也不会有。

## 下载与反馈

项目完全开源，安装包在 Releases 里按平台提供（macOS 是 universal 版本，Apple 芯片与 Intel 通用）。

- GitHub 仓库：<a href="https://github.com/DownVid/downvid" target="_blank" rel="noopener">DownVid/downvid</a>
- 官网与文档：<a href="https://downvid-coral.vercel.app" target="_blank" rel="noopener">downvid-coral.vercel.app</a>
- 问题反馈：<a href="https://github.com/DownVid/downvid/issues" target="_blank" rel="noopener">GitHub Issues</a>

如果你也经常需要把喜欢的视频存到本地，欢迎试试看；遇到问题直接提 Issue，我会尽量回。下一个版本的目标是让下载队列更聪明一点，以及把插件机制做得更稳。

> 本项目是 yt-dlp 的图形界面封装，不包含破解或绕过技术保护措施的代码。请遵守当地法律法规与平台规则，尊重内容版权。
