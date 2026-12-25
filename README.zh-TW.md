<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
  <img src="docs/logo.svg" alt="gnocchi" height="88">
</picture>

**[cooker](https://github.com/prep-cook/cooker) 的管理頁：在瀏覽器中查看帳號、金鑰、模型與用量。**

**[線上示範](https://prep-cook.github.io/gnocchi/demo/)** / **[發布](https://github.com/prep-cook/gnocchi/releases)** / **[開發](docs/DEVELOPMENT.md)**

[English](README.md) / 繁體中文 / [简体中文](README.zh-CN.md)

[功能](#功能) / [試用示範](#試用示範) / [使用方式](#使用方式) / [開發](#開發)

</div>

> **Alpha 版。** 僅發布 Alpha 版本。頁面與行為可能在不同 Alpha 版本之間變更。

![顯示可用帳號、請求與失敗的概覽頁面](docs/img/overview.zh-TW.webp)

## 功能

### 帳號

- 查看每個供應商及其可用帳號，以及各帳號的剩餘額度。
- 分三個步驟登入帳號，或新增 API 金鑰。
- 測試 API 金鑰，並使用供應商為它列出的模型。
- 在同一頁面找出需要人工處理的項目，並附上供應商的回覆和處理按鈕。

![包含狀態、剩餘額度與請求的 Claude 帳號](docs/img/accounts.zh-TW.webp)

### 用戶端與模型

- 新增用戶端金鑰並命名，複製可直接用於程式設計工具的設定。
- 為模型設定別名、排除模型，或使用規則變更請求欄位。

![依是否可用分組的模型](docs/img/models.zh-TW.webp)

### 用量與日誌

- 依時間與供應商比較請求和失敗。
- 追蹤即時請求、查看請求失敗的原因，並閱讀應用程式與錯誤日誌。

### 設定、語言與手機

- 用同一個搜尋框前往頁面、設定、模型或帳號（Ctrl/Cmd+K）。
- 搜尋所有設定，並在儲存前檢視變更。
- 儲存別名、排除規則、請求內容規則或設定後，可從通知復原。
- 匯出不含機密資料的設定檔，也可匯入這種檔案。
- 在電腦或手機上使用淺色或深色主題。

![手機上的帳號、用量與設定](docs/img/phone.zh-TW.webp)

## 試用示範

[示範](https://prep-cook.github.io/gnocchi/demo/) 在你的瀏覽器中以虛構資料執行，不會傳送任何內容到伺服器。登出後，使用金鑰 `mock` 再次登入。

## 使用方式

cooker 內含管理頁，不需要另外安裝。啟動 cooker，開啟 `http://127.0.0.1:8317/management.html` 並使用管理金鑰登入。參閱 cooker 的[入門指南](https://github.com/prep-cook/cooker/blob/master/docs/GETTING-STARTED.md)。

## 開發

使用 Node 24。模擬伺服器會取代 cooker：

```sh
npm ci
node tools/mock/server.mjs --port 8317 --scenario cases --key mock
npm run dev        # 在第二個終端機
```

開啟 `http://localhost:5173` 並使用金鑰 `mock` 登入。[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) 涵蓋實際伺服器、指令、發布與伺服器契約。每個 Pull Request 都有專屬的示範頁面。

## 授權

GNU AGPL 3.0 或更新版本，請參閱 [LICENSE](LICENSE)。[NOTICE](NOTICE) 與 [LICENSE-MIT](LICENSE-MIT) 涵蓋 gnocchi 所衍生、以 MIT 授權的程式碼。
