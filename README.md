# 飞书 EPM+FP&A 技能机器人

将 Cursor 技能「企业经营管理智能推演系统」部署到飞书，在群聊或单聊中 @ 机器人即可调用：经营推演、敏感性分析、方案制定等问题由 LLM 按技能内容回答。

## 前置条件

- Node.js 18+
- 飞书开放平台「自建应用」并开通消息与事件
- OpenAI 或兼容 API 的 Key（如 Azure OpenAI、国内中转）

## 一、飞书应用配置

### 1. 创建自建应用

1. 打开 [飞书开放平台](https://open.feishu.cn/app) → 创建企业自建应用 → 填写名称（如「EPM 推演助手」）、描述。
2. 进入应用 → **凭证与基础信息**：复制 **App ID**、**App Secret**，填入 `.env` 的 `FEISHU_APP_ID`、`FEISHU_APP_SECRET`。

### 2. 开通权限

在 **权限管理** 中开通并生效以下权限：

- `im:message`（获取与发送单聊、群聊消息）
- `im:message.group_at_msg`（接收群聊中 @ 机器人的消息）
- `im:message.group_at_msg:readonly`
- `im:message.p2p_msg`（接收单聊消息）
- `im:message.p2p_msg:readonly`
- `im:message:send_as_bot`（以应用身份发消息）
- **读取用户发送的文件（多模态）**：在 **权限管理** 中搜索「消息」或「资源」，开通 **获取消息中的资源文件**（或 `im:resource` 相关权限），以便机器人能下载用户发送的 PDF/PPT 等附件并解析内容。

保存后可在 **版本管理与发布** 中发布版本，或在 **可用性** 中先仅对部分人/群开放测试。

### 3. 事件订阅（接收用户消息）

1. 进入 **事件订阅**。
2. **请求地址**：填写你的公网回调地址，例如：
   - 本地调试：用 [ngrok](https://ngrok.com/) 等暴露本机 `http://localhost:3000`，得到 `https://xxx.ngrok.io`，则请求地址填：`https://xxx.ngrok.io/webhook/event`。
   - 生产：填已部署服务的地址，如 `https://your-domain.com/webhook/event`。
3. **验证**：飞书会向该地址发 POST 校验；本项目已开启 `autoChallenge`，会自动返回 `challenge`，无需手写验证逻辑。
4. **订阅事件**：添加事件 **接收消息**（`im.message.receive_v1`）。
5. 若开启 **Encrypt Key**，将后台显示的 Key 填入 `.env` 的 `FEISHU_ENCRYPT_KEY`。

### 4. 启用机器人

- 在 **应用功能** → **机器人** 中启用机器人能力。
- **消息模式**：勾选「接收消息」等所需能力。
- 将机器人拉入需要使用的群聊，或在单聊中与机器人对话；群聊中需 @ 机器人触发回复。

## 二、本地运行

**注意**：`feishu-epm-bot` 在「dataagent2.0 功能文档」目录下，与 `DataAgent` 同级。若当前在 `DataAgent\data-agent-management` 等子目录，需先回到功能文档再进入本目录，或直接使用完整路径：

```powershell
cd "c:\Users\你的用户名\Desktop\dataagent2.0 功能文档\feishu-epm-bot"
```

```bash
cp .env.example .env
# 编辑 .env，填入 FEISHU_APP_ID、FEISHU_APP_SECRET、OPENAI_API_KEY 等

npm install
npm start
```

- 默认端口 `3000`，可通过环境变量 `PORT` 修改。
- 技能默认从 `~/.cursor/skills/epm-fpa-deduction-system` 读取 `SKILL.md` 与 `reference.md`；若技能在其他路径，设置 `SKILL_DIR` 为该目录绝对路径。

## 三、使用方式

- **单聊**：直接给机器人发文字。
- **群聊**：在群里 @ 机器人并输入问题。

示例问题：

- 「提价 10% 会怎样影响销量和利润？用价格弹性简单算一下。」
- 「怎么做单因素敏感性分析？龙卷风图怎么画？」
- 「年度预算想利润增长 20%，有哪些策略组合可以推演？」

机器人会基于 EPM+FP&A 技能（What-if 推演、敏感性分析、方案制定、指标体系等）用自然语言回答，必要时给出公式或代码思路。

## 四、环境变量说明

| 变量 | 必填 | 说明 |
|------|------|------|
| `FEISHU_APP_ID` | 是 | 飞书应用 App ID |
| `FEISHU_APP_SECRET` | 是 | 飞书应用 App Secret |
| `FEISHU_ENCRYPT_KEY` | 否 | 事件订阅加密 Key（未开启可留空） |
| `OPENAI_API_KEY` | 是 | OpenAI 或兼容 API 的 Key |
| `OPENAI_BASE_URL` | 否 | 自定义 API 地址（如 Azure） |
| `OPENAI_MODEL` | 否 | 模型名，默认 `gpt-4o-mini` |
| `SKILL_DIR` | 否 | 技能目录，默认 `~/.cursor/skills/epm-fpa-deduction-system` |
| `PORT` | 否 | 服务端口，默认 3000 |

## 五、生产部署与长期在线（关电脑也能聊）

- 本地运行：关电脑或休眠后机器人会停。若希望 **一直保持启动、关电脑也能聊天**，需把服务部署到 24 小时在线的服务器或云上。
- 详细步骤见 **[DEPLOY.md](./DEPLOY.md)**（云服务器、PaaS、家里设备 + 内网穿透等方案）。
- 部署要点：将服务部署到有公网 IP 或域名的服务器；回调地址使用 HTTPS；敏感信息仅放在环境变量中，不要提交 `.env`。

## 六、常见问题

**机器人没回复 / ngrok 显示 502 Bad Gateway**  
说明飞书请求没进到机器人，多半是 **端口不一致**：机器人监听端口要和 ngrok 转发端口一致。若机器人是 `http://0.0.0.0:3001`，就执行 `ngrok http 3001`（不是 3000）；若机器人是 3000，就 `ngrok http 3000`。

**报错 `EADDRINUSE: address already in use :::3000`**  
说明 3000 端口已被占用（例如之前没关掉的机器人、其他 Node 服务）。可以：

- 在 `.env` 里把 `PORT=3001`（或其它未占用端口），再 `npm start`；飞书回调地址改为 `https://你的域名:3001/webhook/event`。
- 或在 PowerShell 里查占用的进程：`netstat -ano | findstr :3000`，记下最后一列 PID，再 `taskkill /PID 该PID /F` 结束该进程后重新 `npm start`。

## 七、技能来源

技能内容来自 Cursor 个人技能目录下的 `epm-fpa-deduction-system`（SKILL.md + reference.md）。修改该目录下的 markdown 后，重启本服务即可让飞书机器人使用更新后的技能。
