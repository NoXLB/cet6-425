# Cloudflare Worker + KV 云同步部署指南

本目录是一个极简的 Cloudflare Worker 后端，用于在多个设备间通过唯一 `syncKey` 读写学习记录快照（`progress` + `vocabOverrides`）。完全免费额度即可满足个人日常使用。

## 1. 准备工作

1. 注册并登录 [Cloudflare Dashboard](https://dash.cloudflare.com/)（免费版即可，无需绑卡）。
2. 本地确认已安装 Node.js（建议 18+）。

## 2. 创建 KV 命名空间并部署

在项目根目录或 `worker/` 目录下执行：

```bash
cd worker

# 1) 登录 Cloudflare（会打开浏览器授权）
npx wrangler login

# 2) 创建 KV 命名空间
npx wrangler kv namespace create SYNC_KV
```

命令执行后会输出类似如下的配置片段：

```toml
[[kv_namespaces]]
binding = "SYNC_KV"
id = "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
```

将输出的 `id` 填入 [wrangler.toml](./wrangler.toml) 中的 `REPLACE_WITH_YOUR_KV_NAMESPACE_ID`，然后部署：

```bash
npx wrangler deploy
```

部署成功后，终端会打印你的 Worker 公网地址，例如：

```text
https://cet6-sync-worker.<你的子域名>.workers.dev
```

> 可选：如果国内访问 `workers.dev` 较慢，可在 Cloudflare Dashboard 中为该 Worker 绑定一个你自己的自定义域名。

## 3. 配置到前端页面

有两种方式二选一（也可以同时使用）：

1. **直接在网页内填写**：
   打开「六级默写本」右上角的 **同步/登录** → 填入你的标识、口令以及上面部署好的 Worker 地址即可。手机扫电脑端生成的二维码时，会自动携带该地址。
2. **写入 GitHub Actions 构建环境变量（推荐）**：
   在 GitHub 仓库的 **Settings → Secrets and variables → Actions → Variables** 中新增变量：
   - Name: `VITE_SYNC_ENDPOINT`
   - Value: `https://cet6-sync-worker.<你的子域名>.workers.dev`

   重新触发一次 GitHub Pages 部署后，所有设备打开网页都会默认使用这个地址，无需手动填写服务地址。

## 4. 安全与 CORS 说明

- 浏览器端在发送前会将 `同步标识 + 同步口令` 做 `SHA-256` 哈希生成 64 位 `syncKey`，Worker 仅存储与 `syncKey` 关联的 JSON 快照，不会记录明文口令。
- 默认开启 `Access-Control-Allow-Origin: *`，如需收紧为仅限你的 GitHub Pages 域名访问，可在 `wrangler.toml` 中添加 `[vars]` 配置 `ALLOWED_ORIGIN = "https://<你的用户名>.github.io"`。
