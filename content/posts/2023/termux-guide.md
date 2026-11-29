---
title: Termux 简单指南
description: Termux 安装、配置 SSH，切换国内源，安装 ZSH、X11 图形界面，探索更多可能性。
date: 2023-11-13 21:50:08
updated: 2026-11-28 18:45:00
image: https://assets.zhilu.cyou/cover3/termux-guide.jpg
categories: [技术]
tags: [Termux, Android, 命令行]
---

## 安装 Termux

[Termux官网](https://termux.dev/cn/)

## 更换为国内镜像源及升级

- 选择单个国内镜像源
  :copy{code="termux-change-repo"}
- 包列表会自动更新，可以直接升级
  :copy{code="pkg upgrade"}
- 此时 `termux-change-repo`{lang="sh"} 也会更新，你可以重新选择镜像群组
  :copy{code="termux-change-repo"}

## 安装 SSH

- 安装 OpenSSH
  :copy{code="pkg install openssh"}
  - 如果报错可能是因为没有执行 `pkg upgrade`{lang="sh"}。
- 设置密码
  :copy{code="passwd"}
- 临时启动 SSH 服务（Termux 的 `sshd`{lang="sh"} 默认监听 `8022` 端口，免密登录配置可参考[SSH 免密登录](/2023/ssh-key-login)）
  :copy{code="sshd"}
- 如果想要通过 `termux-services` 在 Termux 启动后自动管理 `sshd`{lang="sh"}（无需再手动将 `sshd`{lang="sh"} 写入 `profile` 或 `.zprofile`）：
  1. 安装 `termux-services`
     :copy{code="pkg install termux-services"}
  2. 重启 Termux，使服务守护进程生效
  3. 启用 `sshd`{lang="sh"} 自启（也可按需一同启用 `ssh-agent`{lang="sh"}：`sv-enable ssh-agent`{lang="sh"}）
     :copy{code="sv-enable sshd"}
  后续可使用 `sv up/down/status sshd`{lang="sh"} 管理服务状态。

## 使用 Pacman 包管理器(可选)

- 安装 Pacman
  :copy{code="pkg install pacman"}
- 初始化 Pacman
  :copy{code="pacman-key --init && pacman-key --populate"}
- 更新
  :copy{code="pacman -Syyu"}

如果安装遇到 `<filename> exists in filesystem` 问题，可以在安装时添加 `--overwrite="*"`{lang="sh"} 参数。

## 修改欢迎语(Message of the day)

- 安装 Vim
  :copy{code="pkg install vim"}
  - 也可以使用已安装的 Nano 编辑器。
- 拟定欢迎语
  - 我使用 [TAAG](https://patorjk.com/software/taag/#p=display&f=ANSI+Shadow) 生成了艺术字。
- 将欢迎语写入 MOTD 文件
  :copy{code="vim ~/../usr/etc/motd"}

## 安装 Termux:Styling 以更换主题和字体

- 通过 [F-Droid](https://f-droid.org/packages/com.termux.styling/) 下载 Termux:Styling 插件。
  - 可参考 [Termux:Styling - Termux Wiki](https://wiki.termux.com/wiki/Termux:Styling)。
- 安装 Termux:Styling 应用程序。
- 打开 Termux，长按。
- 选择 `More...`，点击 `Style` 即可更改配色方案和字体。
  - 我选择的是 `Base16 One Dark` 配色和 `Iosevka` 字体。

## 安装 Zsh

- 安装 Zsh 和补全插件
  :copy{code="pkg install git zsh zsh-completions"}
- 安装 Zsh 自动建议
  :copy{code="git clone --depth=1 https://github.com/zsh-users/zsh-autosuggestions ~/.zsh/zsh-autosuggestions"}
- 安装 Zsh 语法高亮
  :copy{code="git clone --depth=1 https://github.com/zsh-users/zsh-syntax-highlighting ~/.zsh/zsh-syntax-highlighting"}
- 安装 Zsh 主题
  :copy{code="git clone --depth=1 https://github.com/romkatv/powerlevel10k.git ~/.zsh/powerlevel10k"}
- 向 `~/.zshrc` 添加内容：
  :copy{code="vim ~/.zshrc"}

```sh [~/.zshrc]
HISTFILE=~/.histfile
HISTSIZE=1000
SAVEHIST=1000
autoload -Uz compinit && compinit

source ~/.zsh/zsh-autosuggestions/zsh-autosuggestions.zsh
source ~/.zsh/zsh-syntax-highlighting/zsh-syntax-highlighting.zsh
source ~/.zsh/powerlevel10k/powerlevel10k.zsh-theme

bindkey '^[[H' beginning-of-line
bindkey '^[[F' end-of-line
bindkey '^[[1;5C' forward-word
bindkey '^[[1;5D' backward-word
bindkey '^H' backward-kill-word
bindkey '^[[3~' delete-char

zstyle ':completion:*' menu select

alias ls='ls --color=auto'
alias ll='ls -alFh --time-style=iso'
alias ip='ip --color'
alias grep='grep --color=auto'
```

- 设置默认 Shell 并进入
  :copy{code="chsh -s zsh && exec zsh"}
  其他 Linux 发行版的终端名称应当是绝对路径（如 `/usr/bin/zsh`）而不是别名（如 `zsh`）。
- 初次启动时会进入 Powerlevel10k 的配置界面
  - 配置结束后，你也可以通过 `p10k configure`{lang="sh"} 重新配置主题。

## 安装 Termux:X11 图形界面（可选）

- 启用 X11 仓库并安装 Termux:X11 支持包
  :copy{code="pkg install x11-repo && pkg install termux-x11-nightly"}
- 在手机上安装对应的 [APK文件](https://github.com/termux/termux-x11/releases/tag/nightly)。
- 安装 Xfce4 桌面环境，也可以选择其他桌面环境
  :copy{code="pkg install xfce4 xfce4-goodies"}
- 以后可以使用此命令启动桌面环境进程，亦可将此命令写在脚本中，方便启动。
  :copy{code="termux-x11 :1 -xstartup &quot;dbus-launch --exit-with-session xfce4-session&quot;"}

## 更多

安装了 Termux，还可以干什么？

- 搭配 [Tailscale](/2023/tailscale-incomplete-guide) 直接把手机或平板上的 Termux 当作统一的轻量运维终端，通过 SSH 直连家中电脑与各台设备，无需额外安装专用 SSH App。
- 在大屏平板上借助 `termux-services` 常驻 `sshd` 与 `ssh-agent`，外出搭配键盘按需拉起 Xfce 桌面作为应急 Linux 终端；在已 Root 的设备上还可以把 Termux 当作本地服务与脚本的命令行入口。
- 除此之外，也有人用它启动 code-server、搭建博客或开启 Minecraft 服务器，你可以通过搜索引擎了解更多可能。
