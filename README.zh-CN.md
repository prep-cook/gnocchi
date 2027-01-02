<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
  <img src="docs/logo.svg" alt="gnocchi" height="88">
</picture>

**[cooker](https://github.com/prep-cook/cooker) 的管理页：在浏览器中查看账号、密钥、模型和用量。**

**[在线演示](https://prep-cook.github.io/gnocchi/demo/)** / **[cooker](https://github.com/prep-cook/cooker)** / **[发布](https://github.com/prep-cook/gnocchi/releases)** / **[开发](docs/DEVELOPMENT.md)**

[English](README.md) / [繁體中文](README.zh-TW.md) / 简体中文

[与 cooker 配合使用](#与-cooker-配合使用) / [功能](#功能) / [试用演示](#试用演示) / [使用](#使用) / [开发](#开发)

</div>

> **已可使用，仍是 alpha 版。** 目前只发布 alpha 版本。页面和行为可能在各版本间变化。

![概览页面，每个供应商一张卡片，并列出需要处理的账号](docs/img/overview.zh-CN.webp)

## 与 cooker 配合使用

[cooker](https://github.com/prep-cook/cooker) 是一个 AI 网关：编程工具向它发送请求，它再把每个请求交给能提供该模型的账号或 API 密钥。gnocchi 是其中的界面部分。它通过 `/admin/v0` 下的管理 API 读取和修改 cooker，每个 cooker 镜像都包含它。

## 功能

### 账号

- 同时查看账号和 API 密钥，按供应商分组，并显示它们的状态、剩余额度和请求。可按供应商、类型和状态筛选。
- 通过三个步骤登录账号，或添加 API 密钥（可填写自定义地址）并在保存前测试。
- 选择多个账号和 API 密钥，可一起启用、停用或删除；账号还能一起检查额度、更新令牌或下载。
- 查看账号提供哪些模型，并发送一次真实请求来测试账号。
- 查看 Claude、Codex、Antigravity 或 xAI 账号的套餐和各项额度；Google 要求验证账号时，可直接打开验证页面。
- 查看 Codex 账号的积分与可用的用量重置、重置用量，并设置额度用完后是否使用积分。
- 在一页中找到需要人工处理的事项，包括供应商的回复和对应的解决操作。

![按供应商分组的账号和 API 密钥，显示状态、剩余额度和请求](docs/img/accounts.zh-CN.webp)

![Codex 账号的详细资料，显示各项额度、积分和可用的重置次数](docs/img/account.zh-CN.webp)

### 客户端和模型

- 添加客户端密钥，设置名称、用量上限、到期时间、可用模型和请求数上限，可停用和启用；复制编程工具可直接使用的设置，其中已选好适合该工具的模型。
- 持有客户端密钥的人无需管理密钥，即可在登录页查看剩余额度和到期时间。
- 用别名为模型命名、排除某个模型，或用规则修改请求字段。
- 查看每个模型的价格，为单个模型或一类名称设置自定义价格，并为 API 密钥设置倍率。

![按是否可用分组的模型](docs/img/models.zh-CN.webp)

### 用量和日志

- 按时间和供应商比较请求与失败。
- 按自定义价格与价目表估算用量的费用，可按日期、供应商、客户端密钥或模型查看。
- 跟踪实时请求、查看请求失败的原因，并查看应用日志和错误日志。

![用量页面，包含请求与失败图表](docs/img/usage.zh-CN.webp)

### 设置、语言和手机

- 用同一个搜索框前往页面、设置、模型或账号（Ctrl/Cmd+K）。
- 搜索所有设置，并在保存前查看更改。
- 使用通行密钥登录，不必输入管理密钥。
- 保存别名、排除规则、请求内容规则或设置后，可从通知撤销。
- 导出不含机密数据的配置文件，也可导入这种文件。
- 在电脑或手机上使用浅色或深色主题。

![手机上的账号、用量和设置](docs/img/phone.zh-CN.webp)

## 试用演示

[演示](https://prep-cook.github.io/gnocchi/demo/)在浏览器中使用虚构数据运行，不会向服务器发送任何内容。退出后，可使用密钥 `mock` 再次登录。

## 使用

除 cooker 外，无需安装其他组件。[安装 cooker](https://github.com/prep-cook/cooker#install)，打开 `http://127.0.0.1:8317/management.html`，并使用管理密钥登录，该密钥即 `CK_MANAGEMENT_PASSWORD` 的值。后续步骤请参阅 cooker 的[入门指南](https://github.com/prep-cook/cooker/blob/master/docs/GETTING-STARTED.md)。

## 开发

使用 Node 24。模拟服务器可替代 cooker：

```sh
npm ci
node tools/mock/server.mjs --port 8317 --scenario cases --key mock
npm run dev        # in a second terminal
```

打开 `http://localhost:5173` 并使用密钥 `mock` 登录。[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) 介绍真实服务器、命令、发布和服务器约定。每个 Pull Request 都有自己的演示页面。

## 许可证

GNU AGPL 3.0 或更高版本，见 [LICENSE](LICENSE)。[NOTICE](NOTICE) 和 [LICENSE-MIT](LICENSE-MIT) 涵盖 gnocchi 派生自的 MIT 许可代码。
