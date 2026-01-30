# 让机器人一直在线（关电脑也能聊）

在你自己电脑上跑 `npm start` 时，**关电脑或休眠后机器人就停了**，飞书也连不上。

要让机器人 **一直保持启动、关电脑也能聊天**，需要把服务部署到 **24 小时在线的服务器** 上。

---

## 可选方案概览

| 方式 | 特点 | 大致成本 |
|------|------|----------|
| **云服务器（推荐）** | 阿里云 / 腾讯云 / 华为云 轻量机，完全自控 | 约 ￥30–80/月 |
| **PaaS 托管** | Railway、Render、Fly.io 等，上传代码即可跑 | 有免费额度，超出按量 |
| **家里设备常开** | 树莓派、NAS、旧电脑 7×24 开机 | 电费 + 需有公网或内网穿透 |

任选其一，让 **Node 服务** 和 **飞书回调地址** 都在这台「一直开着的机器」上即可。

---

## 方案一：云服务器（阿里云 / 腾讯云 等）

### 1. 买一台轻量应用服务器

- 阿里云：轻量应用服务器，选 1 核 2G 即可，系统选 **Ubuntu 22.04**。
- 腾讯云：轻量云服务器同理。
- 记得放行 **80、443、3000**（或你用的端口）入站。

### 2. 在服务器上部署

SSH 登录后：

```bash
# 安装 Node.js 18+
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# 创建目录并上传代码（或用 git clone）
mkdir -p ~/feishu-epm-bot
# 把本地的 feishu-epm-bot 整个目录拷到服务器 ~/feishu-epm-bot

cd ~/feishu-epm-bot
cp .env.example .env
nano .env   # 填入 FEISHU_APP_ID、FEISHU_APP_SECRET、OPENAI_API_KEY 等

npm install
```

### 3. 用 PM2 保持进程常驻（关机重启后也会自动拉起来）

```bash
sudo npm install -g pm2
pm2 start index.js --name feishu-bot
pm2 save
pm2 startup   # 按提示执行一条命令，实现开机自启
```

### 4. 飞书回调地址

- 若直接用 IP：`http://你的服务器公网IP:3000/webhook/event`（飞书要求 **HTTPS**，所以更建议下面用 Nginx 配域名 + SSL）。
- 若有域名：在服务器用 Nginx 反向代理到 `http://127.0.0.1:3000`，并配置 HTTPS，请求地址填：`https://你的域名/webhook/event`。

这样 **关掉你电脑**，机器人仍在云服务器上跑，随时可以聊。

---

## 方案二：PaaS 托管（Railway / Render）

- **Railway**：https://railway.app  
  - 用 GitHub 关联项目，选 Node，把 `feishu-epm-bot` 推上去，在后台填环境变量（同 `.env`），部署后会给一个 `https://xxx.up.railway.app`，飞书请求地址填：`https://xxx.up.railway.app/webhook/event`。
- **Render**：https://render.com  
  - 新建 Web Service，连 GitHub 仓库，Build 命令 `npm install`，Start 命令 `npm start`，同样在 Environment 里填环境变量，用生成的 HTTPS 地址作为飞书回调。

部署完成后，服务由平台 24 小时运行，**你关电脑也不影响**。

---

## 方案三：家里设备常开（树莓派 / NAS / 旧电脑）

- 在该设备上安装 Node.js，同样 `npm install`、配置 `.env`、用 **pm2** 或 **systemd** 保活。
- 难点：家里宽带多数没有固定公网 IP，飞书又必须用 **公网可访问的 HTTPS 地址**，所以需要：
  - **内网穿透**：用 **ngrok**、**frp**、**花生壳** 等，把本机的 3000 端口暴露成一个 HTTPS 地址，把这个地址填到飞书「事件订阅」里；或
  - 向运营商申请 **公网 IP**，再在路由器做端口转发 + 域名 + SSL（相对复杂）。

适合已有树莓派/NAS、且愿意折腾一下网络的场景。

---

## 小结

- **想关电脑也能聊**：必须把机器人部署到「一直开着的服务器」上，不能只在你本机跑。
- **最省心**：买一台轻量云（阿里云/腾讯云），按上面 **方案一** 用 PM2 跑起来，飞书回调改成该服务器的 HTTPS 地址即可。
- 部署好后，**飞书开放平台 → 事件订阅 → 请求地址** 改为你的 **公网 HTTPS 地址**，例如：`https://你的域名/webhook/event`。

如有具体平台（例如只用阿里云或只用 Railway），可以再针对该平台写一份更细的步骤说明。
