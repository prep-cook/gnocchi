<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
  <img src="docs/logo.svg" alt="gnocchi" height="88">
</picture>

**[cooker](https://github.com/prep-cook/cooker) 的管理頁：在瀏覽器中查看帳號、金鑰、模型與用量。**

**[線上示範](https://prep-cook.github.io/gnocchi/demo/)** / **[cooker](https://github.com/prep-cook/cooker)** / **[發布](https://github.com/prep-cook/gnocchi/releases)** / **[開發](docs/DEVELOPMENT.md)**

[English](README.md) / 繁體中文 / [简体中文](README.zh-CN.md)

[搭配 cooker](#搭配-cooker) / [功能](#功能) / [試用示範](#試用示範) / [使用方式](#使用方式) / [開發](#開發)

</div>

> **已可使用，仍是 Alpha 版。** 目前只發布 Alpha 版本。頁面與行為可能在不同 Alpha 版本之間變更。

![概覽頁面，每個供應商一張卡片，並列出需要處理的帳號](docs/img/overview.zh-TW.webp)

## 搭配 cooker

[cooker](https://github.com/prep-cook/cooker) 是一套 AI 閘道：程式設計工具會將請求傳送給它，它再將每筆請求交給能提供該模型服務的帳號或 API 金鑰。gnocchi 就是你看到的介面。它透過 `/admin/v0` 下的管理 API 讀取及變更 cooker，而每個 cooker 映像檔都包含 gnocchi。

## 功能

### 帳號

- 在同一處查看帳號與 API 金鑰，依供應商分組，並顯示其狀態、剩餘額度與請求。可依供應商、類型與狀態篩選。
- 分三個步驟登入帳號，或新增 API 金鑰（可填入自訂網址）並在儲存前先測試。
- 可選取多個帳號和 API 金鑰，一起啟用、停用或刪除；帳號還能一起檢查額度、更新權杖或下載。
- 查看帳號提供哪些模型，並傳送一次真實請求來測試帳號。
- 查看 Claude、Codex、Antigravity 或 xAI 帳號的方案與各項額度；Google 要求驗證帳號時，可直接開啟驗證頁面。
- 查看 Codex 帳號的積分與可用的用量重設、重設用量，並設定額度用完後是否使用積分。
- 在同一頁面找出需要人工處理的項目，並附上供應商的回覆和處理按鈕。

![依供應商分組的帳號與 API 金鑰，並顯示狀態、剩餘額度與請求](docs/img/accounts.zh-TW.webp)

![Codex 帳號的詳細資料，顯示各項額度、積分與可用的重設次數](docs/img/account.zh-TW.webp)

### 用戶端與模型

- 新增用戶端金鑰，設定名稱、用量上限、到期時間、可用模型和請求數上限，可停用和啟用；複製可直接用於程式設計工具的設定，其中已選好適合該工具的模型。
- 持有用戶端金鑰的人不需要管理金鑰，即可在登入頁查看剩餘額度與到期時間。
- 為模型設定別名、排除模型，或使用規則變更請求欄位。
- 查看每個模型的價格，為單一模型或一類名稱設定自訂價格，並為 API 金鑰設定倍率。

![依是否可用分組的模型](docs/img/models.zh-TW.webp)

### 用量與日誌

- 依時間與供應商比較請求和失敗。
- 依自訂價格與價目表估算用量的費用，按日期、供應商、用戶端金鑰或模型查看。
- 追蹤即時請求、查看請求失敗的原因，並閱讀應用程式與錯誤日誌。

![包含請求與失敗圖表的用量頁面](docs/img/usage.zh-TW.webp)

### 設定、語言與手機

- 用同一個搜尋框前往頁面、設定、模型或帳號（Ctrl/Cmd+K）。
- 搜尋所有設定，並在儲存前檢視變更。
- 使用通行密鑰登入，不必輸入管理金鑰。
- 儲存別名、排除規則、請求內容規則或設定後，可從通知復原。
- 匯出不含機密資料的設定檔，也可匯入這種檔案。
- 在電腦或手機上使用淺色或深色主題。

![手機上的帳號、用量與設定](docs/img/phone.zh-TW.webp)

## 試用示範

[示範](https://prep-cook.github.io/gnocchi/demo/) 在你的瀏覽器中以虛構資料執行，不會傳送任何內容到伺服器。登出後，使用金鑰 `mock` 再次登入。

## 使用方式

除了 cooker 之外，不需要安裝其他東西。[安裝 cooker](https://github.com/prep-cook/cooker#install)，開啟 `http://127.0.0.1:8317/management.html`，並使用管理金鑰登入。管理金鑰就是 `CK_MANAGEMENT_PASSWORD` 的值。cooker 的[入門指南](https://github.com/prep-cook/cooker/blob/master/docs/GETTING-STARTED.md)會從這裡接著說明。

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
