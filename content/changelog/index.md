---
title: 更新日志
description: 博客的功能迭代、样式调整与部署变更记录
date: 2026-11-29T00:00:00+08:00
ShowToc: false
ShowReadingTime: false
ShowBreadCrumbs: false
ShowShareButtons: false
layout: changelog
hideLicense: true
---

这里记录 Black Cat's Blog 的每一次改动：样式、功能、部署方式，都按时间倒序排列。

## 2026-11-29

- **字体**：全站改用自托管的 `Maple Mono NF`，与本地 kitty 终端保持一致，中文回退系统宋体。
- **导航**：顶部导航条滚动后收起为悬浮圆角胶囊，窄屏自动精简标题。
- **首页**：改为单屏铺满布局，最近文章在固定区域内独立滚动。
- **更新日志**：新增本页面，并加入顶部导航。
- **部署**：迁移到 Cloudflare Workers，主域名 `yxxbc.bid`，通过本地 `./deploy.sh` 发布。
- **品牌**：站点头像与浏览器标签页图标换成新的手绘头像。
- **社交**：首页名片新增哔哩哔哩入口。
- **页脚**：新增本站运行时长计时。
- **文章**：发布《DownVid 突破 1.7k Star》。
- **版权**：文章底部新增许可协议卡片（CC BY-NC-SA 4.0），可在 `hugo.yaml` 的 `params.license` 调整。
- **加密**：文章支持在 front matter 写 `password` 一键加密，构建时自动封包为 `protected-content.plb`。
- **评论**：接入 Ecoku 评论区（填好自托管地址后启用）。
- **链接**：GitHub 仓库地址自动渲染为仓库卡片（描述、语言、Star、Fork、协议、更新时间）。

## 2026-09-28

- **上线**：站点基于 Hugo + PaperMod 搭建，启用暖色调纸质主题、文章目录与代码复制按钮。
- **文章**：发布《我的第一篇博客》，确定技术折腾与日常记录的内容方向。

## 2026-09-20

- **初始化**：创建仓库、配置 GitHub Actions 自动构建并发布到 GitHub Pages。
