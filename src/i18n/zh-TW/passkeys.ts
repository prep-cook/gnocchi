export default {
  "zh-TW": {
    "passkeys.row.title": "使用通行密鑰登入",
    "passkeys.row.purpose": "使用指紋、臉部或裝置 PIN 碼登入，無須輸入管理金鑰。",
    "passkeys.row.full": "伺服器最多儲存 {max, number} 個通行密鑰。請先刪除一個再新增。",
    "passkeys.row.added": "{when}新增",
    "passkeys.row.elsewhere": "屬於 {host}，無法在此使用。",
    "passkeys.list.what": "通行密鑰",
    "passkeys.off.address":
      "以通行密鑰網址開啟本頁時才能使用。該網址必須使用 HTTPS 和主機名稱，不能是 IP 位址。目前網址為 {origin}。",
    "passkeys.off.proxy":
      "本頁已用通行密鑰網址開啟，但伺服器無法確認。請到「網路」的「受信任的代理」加入反向代理。",
    "passkeys.off.browser": "此瀏覽器無法使用通行密鑰。",
    "passkeys.off.fill": "使用目前網址",
    "passkeys.add.button": "新增通行密鑰",
    "passkeys.add.submit": "新增",
    "passkeys.add.name": "名稱",
    "passkeys.add.nameLength": "請輸入 1 到 {max, number} 個字元的名稱。",
    "passkeys.add.nameHoldsKey": "名稱不能包含管理金鑰。",
    "passkeys.add.guess": "{system} 上的 {browser}",
    "passkeys.add.done": "已新增通行密鑰「{name}」",
    "passkeys.delete.button": "刪除",
    "passkeys.delete.of": "刪除「{name}」",
    "passkeys.delete.title": "刪除通行密鑰「{name}」？",
    "passkeys.delete.description":
      "刪除後無法再用它登入，所有瀏覽器都會登出，包括目前使用的瀏覽器。",
    "passkeys.delete.unsaved": "設定中未儲存的變更會消失。",
    "passkeys.delete.done": "已刪除通行密鑰，因此所有瀏覽器都已登出。請重新登入。",
    "passkeys.delete.unconfirmed":
      "所有瀏覽器都已登出，但伺服器無法確認通行密鑰是否已刪除。請用管理金鑰登入後查看清單。",
    "passkeys.error.exists": "這台裝置已有此網址的通行密鑰。",
    "passkeys.error.limit": "通行密鑰數量已達上限，請先刪除一個。",
    "passkeys.error.refused": "伺服器未接受新的通行密鑰，或操作超過 5 分鐘。請重試。",
    "passkeys.error.disabled": "此伺服器已關閉通行密鑰。",
    "passkeys.error.busy": "通行密鑰請求過多，請在 {time}後重試。",
    "passkeys.error.sensitive": "名稱含有金鑰或卡號，請換一個。",
    "passkeys.error.unconfirmed":
      "伺服器無法確認是否已新增，通行密鑰可能稍後出現。請先查看清單再重試。",
    "passkeys.error.address": "瀏覽器不允許在此網址使用通行密鑰。",
    "passkeys.error.browser": "瀏覽器或密碼管理器未建立通行密鑰（{detail}）。請再試一次。",
  },
};
