<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
  <img src="docs/logo.svg" alt="gnocchi" height="88">
</picture>

**[cooker](https://github.com/prep-cook/cooker) 的管理页：在浏览器中查看账号、密钥、模型和用量。**

**[在线演示](https://prep-cook.github.io/gnocchi/demo/)** / **[发布](https://github.com/prep-cook/gnocchi/releases)** / **[开发](docs/DEVELOPMENT.md)**

[English](README.md) / [繁體中文](README.zh-TW.md) / 简体中文

[功能](#功能) / [试用演示](#试用演示) / [使用](#使用) / [开发](#开发)

</div>

> **Alpha。**只发布 alpha 版本。页面和行为可能在各版本间变化。

![概览页面，显示可用账号、请求和失败](docs/img/overview.zh-CN.webp)

## 功能

### 账号

- 查看每个供应商及其可用账号，以及每个账号的剩余额度。
- 通过三个步骤登录账号，或添加 API 密钥。
- 测试 API 密钥，并使用供应商为它列出的模型。
- 在一页中找到需要人工处理的事项，包括供应商的回复和对应的解决操作。

![Claude 账号及其状态、剩余额度和请求](docs/img/accounts.zh-CN.webp)

### 客户端和模型

- 添加客户端密钥并命名，复制编码工具可直接使用的设置。
- 用别名为模型命名、排除某个模型，或用规则修改请求字段。

![按是否可用分组的模型](docs/img/models.zh-CN.webp)

### 用量和日志

- 按时间和供应商比较请求与失败。
- 跟踪实时请求、查看请求失败的原因，并查看应用日志和错误日志。

### 设置、语言和手机

- 用同一个搜索框前往页面、设置、模型或账号（Ctrl/Cmd+K）。
- 搜索所有设置，并在保存前查看更改。
- 保存别名、排除规则、请求内容规则或设置后，可从通知撤销。
- 导出不含机密数据的配置文件，也可导入这种文件。
- 在电脑或手机上使用浅色或深色主题。

![手机上的账号、用量和设置](docs/img/phone.zh-CN.webp)

## 试用演示

[演示](https://prep-cook.github.io/gnocchi/demo/)在浏览器中使用虚构数据运行，不会向服务器发送任何内容。退出后，可使用密钥 `mock` 再次登录。

## 使用

cooker 包含管理页，无需另外安装。启动 cooker，打开 `http://127.0.0.1:8317/management.html`，并使用管理密钥登录。请参阅 cooker 的[入门指南](https://github.com/prep-cook/cooker/blob/master/docs/GETTING-STARTED.md)。

## 开发

使用 Node 24。模拟服务器可替代 cooker：

```sh
npm ci
node tools/mock/server.mjs --port 8317 --scenario cases --key mock
npm run dev        # 在另一个终端中
```

打开 `http://localhost:5173` 并使用密钥 `mock` 登录。[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) 介绍真实服务器、命令、发布和服务器约定。每个 Pull Request 都有自己的演示页面。

## 许可证

GNU AGPL 3.0 或更高版本，见 [LICENSE](LICENSE)。[NOTICE](NOTICE) 和 [LICENSE-MIT](LICENSE-MIT) 涵盖 gnocchi 派生自的 MIT 许可代码。
