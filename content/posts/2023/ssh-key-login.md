---
title: SSH 免密登录
description: 生成SSH密钥，启用公钥认证，将公钥添加至授权列表，实现 Windows/Linux/GitHub SSH 免密登录。
date: 2023-12-25 16:15:00
updated: 2026-11-28 19:29:00
image: https://assets.zhilu.cyou/cover3/ssh-key-login.jpg
categories: [技术]
tags: [SSH, 远程访问]
---

在终端中使用 SSH 之前，可以先美化终端以提升用户体验（macOS 终端配置可参考[我的macOS与AI环境配置偏好](/2026/macos-ai-setup)）。

::link-banner
---
banner: https://assets.zhilu.cyou/cover3/windows-terminal.jpg
title: Windows 终端体验优化指南
description: 一篇优化 Windows Terminal 体验的指南，涵盖 PowerShell 增强、Oh My Posh 主题配置、集成 Git Bash 以及终端美化等方面。
link: /2024/windows-terminal
---
::

## 生成SSH密钥

ED25519 类型的密钥综合性能更好。

:copy{code="ssh-keygen -t ed25519"}

连续按回车键即可。如果你想自定义生成内容，请使用 `ssh-keygen -t ed25519 -C "内容"`{lang="sh"}。生成好的**公钥**可以通过 `cat ~/.ssh/id_ed25519.pub` 查看。

## 将公钥加入认证列表

- **Linux / macOS**：如果服务端支持密码登录，可以直接用 `ssh-copy-id`{lang="sh"} 一键追加公钥并自动设置权限；或者手动将**公钥**逐行添加到服务端的 `~/.ssh/authorized_keys` 中。注意 `~/.ssh` 目录权限应为 `700`，`authorized_keys` 文件权限推荐为 `600`（`644` 虽然大多也可用，但会让同机其他用户可读，推荐用 `600`），否则可能被服务端拒绝读取：
  :copy{code="ssh-copy-id user@host"}
  :copy{code="chmod 700 ~/.ssh && chmod 600 ~/.ssh/authorized_keys"}
- **Windows OpenSSH**：编辑服务端 `%ProgramData%\ssh\sshd_config`（需要管理员权限），取消注释 `PubkeyAuthentication yes`{lang="sh"}，并注释掉文件末尾的 `Match Group administrators` 两行，使其统一读取用户目录下的 `~/.ssh/authorized_keys`（修改后在管理员 PowerShell 执行 `Restart-Service sshd`{lang="powershell"} 生效）：

```sh [%ProgramData%\ssh\sshd_config]
# 取消注释以启用公钥认证
PubkeyAuthentication yes
# 注释掉文件末尾这两行，使管理员账户也读取用户目录下的 ~/.ssh/authorized_keys
# Match Group administrators
#        AuthorizedKeysFile __PROGRAMDATA__/ssh/administrators_authorized_keys
```

示例：[我的SSH公钥](https://gist.github.com/L33Z22L11/fdac255fe90aa9677bf530e7792db703)

### 修改 Windows OpenSSH 默认 Shell

Windows OpenSSH 登录后默认进入 `cmd.exe`{lang="sh"}，推荐将默认 Shell 改为新版 **PowerShell**（`pwsh.exe`{lang="powershell"}，而非旧版 Windows PowerShell `powershell.exe`{lang="powershell"}），参考 [微软 OpenSSH 配置说明](https://learn.microsoft.com/zh-cn/windows-server/administration/openssh/openssh-server-configuration#configuring-the-default-shell-for-openssh-in-windows)。修改注册表后下次 SSH 登录即生效，无需重启 `sshd`{lang="powershell"}（管理员 PowerShell）：

```powershell
# 若尚未安装 PowerShell：winget install Microsoft.PowerShell
# 可先用 (Get-Command pwsh).Source 确认实际路径
New-ItemProperty -Path "HKLM:\SOFTWARE\OpenSSH" -Name DefaultShell -Value "C:\Program Files\PowerShell\7\pwsh.exe" -PropertyType String -Force
```

## 避免每次输入用户名和IP地址

如果你有经常连接的 SSH 服务器，可以在 SSH 配置文件中按照以下格式添加条目，即可直接通过 Host 项的名字连接，还能在 `ssh`{lang="sh"} 命令输到一半时按 Tab 键自动补全：

```ssh-config [~/.ssh/config]
Host zhilu-server
    Hostname 1.1.1.1
    Port 8022
    User zhilu
```

在 SSH 配置文件中，缩进是一个 Tab 或者 4 个空格。（早期 CMake 的惯用缩进 8 个空格作为规范）

## 使用公钥完成 GitHub 登录

参见 GitHub 官方教程：[通过 SSH 连接到 GitHub](https://docs.github.com/zh/authentication/connecting-to-github-with-ssh)。

### 设置 SSH 代理

通常不建议使用 HTTPS 连接到 GitHub，通过 SSH 连接时一般不需要代理即可直接访问。如果没有使用“TUN 模式”或透明代理，系统代理设置不会自动应用到 SSH 连接上。

- 更改仓库的远程地址
  :copy{code="git remote set-url origin git@github.com:username/repo.git"}

当使用代理时，大多数节点**不允许直接访问 22 端口**，因此应在 443 端口通过 SSH 连接到 GitHub 仓库。可以通过修改 SSH 配置文件实现：

```ssh-config [~/.ssh/config]
Host github.com
    Hostname ssh.github.com
    Port 443
    User git
    # TUN 模式或透明代理不需要 ProxyCommand
    # Windows下SOCKS5
    # ProxyCommand connect -S 127.0.0.1:10808 %h %p
    # Windows下HTTP
    # ProxyCommand connect -H 127.0.0.1:10809 %h %p
    # Linux和macOS下SOCKS5
    # ProxyCommand nc -v -x 127.0.0.1:20170 %h %p
    # Linux和macOS下HTTP
    # ProxyCommand nc -v -X connect -x 127.0.0.1:20172 %h %p
```

这样一般能正常执行 git 操作，如果不行，可以通过启用或取消注释来通过代理访问 GitHub，端口可能需要更改。

- Linux 和 macOS：可以使用 `nc`{lang="sh"} 工具来实现 SOCKS5 代理。
- Windows：需要用 `connect`{lang="sh"} 命令，该命令可在 Git for Windows 提供的 Git Bash 中找到，如果无法执行 connect，可能需要使用 Git Bash 操作。

## 关于 SSH 的更多玩法

::link-card
---
icon: https://cdn.yuuu.org/img/favicon-192x192.png
title: ssh 知识整理 | 微霞
link: https://yuuu.org/post/64202.html
---
::
