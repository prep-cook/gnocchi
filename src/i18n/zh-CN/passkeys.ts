export default {
  "zh-CN": {
    "passkeys.row.title": "使用通行密钥登录",
    "passkeys.row.purpose": "使用指纹、面容或设备 PIN 码登录，无需输入管理密钥。",
    "passkeys.row.full": "服务器最多保存 {max, number} 个通行密钥。请先删除一个再添加。",
    "passkeys.row.added": "{when}添加",
    "passkeys.row.elsewhere": "属于 {host}，无法在此使用。",
    "passkeys.list.what": "通行密钥",
    "passkeys.off.address":
      "以通行密钥网址打开本页时才能使用。该网址必须使用 HTTPS 和主机名，不能是 IP 地址。当前网址为 {origin}。",
    "passkeys.off.proxy":
      "本页已用通行密钥网址打开，但服务器无法确认。请到“网络”的“受信任的代理”中加入反向代理。",
    "passkeys.off.browser": "此浏览器无法使用通行密钥。",
    "passkeys.off.fill": "使用当前网址",
    "passkeys.add.button": "添加通行密钥",
    "passkeys.add.submit": "添加",
    "passkeys.add.name": "名称",
    "passkeys.add.nameLength": "请输入 1 到 {max, number} 个字符的名称。",
    "passkeys.add.nameHoldsKey": "名称不能包含管理密钥。",
    "passkeys.add.guess": "{system} 上的 {browser}",
    "passkeys.add.done": "已添加通行密钥“{name}”",
    "passkeys.delete.button": "删除",
    "passkeys.delete.of": "删除“{name}”",
    "passkeys.delete.title": "删除通行密钥“{name}”？",
    "passkeys.delete.description":
      "删除后无法再用它登录，所有浏览器都会退出登录，包括当前使用的浏览器。",
    "passkeys.delete.unsaved": "设置中未保存的更改会丢失。",
    "passkeys.delete.done": "已删除通行密钥，因此所有浏览器都已退出登录。请重新登录。",
    "passkeys.delete.unconfirmed":
      "所有浏览器都已退出登录，但服务器无法确认通行密钥是否已删除。请用管理密钥登录后查看列表。",
    "passkeys.error.exists": "这台设备已有此网址的通行密钥。",
    "passkeys.error.limit": "通行密钥数量已达上限，请先删除一个。",
    "passkeys.error.refused": "服务器未接受新的通行密钥，或操作超过 5 分钟。请重试。",
    "passkeys.error.disabled": "此服务器已关闭通行密钥。",
    "passkeys.error.busy": "通行密钥请求过多，请在 {time}后重试。",
    "passkeys.error.sensitive": "名称含有密钥或卡号，请换一个。",
    "passkeys.error.unconfirmed":
      "服务器无法确认是否已添加，通行密钥可能稍后出现。请先查看列表再重试。",
    "passkeys.error.address": "浏览器不允许在此网址使用通行密钥。",
    "passkeys.error.browser": "浏览器或密码管理器未创建通行密钥（{detail}）。请重试。",
  },
};
