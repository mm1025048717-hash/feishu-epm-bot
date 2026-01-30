# 🧮 飞书 EPM 推演小助手

> 在飞书里 @ 一个会算数、会联网、会总结群聊的 FP&A 小助手 —— 经营推演、敏感性分析、今日行业日报，一句话搞定。

[![Node.js 18+](https://img.shields.io/badge/Node.js-18+-green?logo=node.js)](https://nodejs.org/)
[![飞书开放平台](https://img.shields.io/badge/飞书-开放平台-blue)](https://open.feishu.cn/)
[![OpenAI 兼容](https://img.shields.io/badge/LLM-OpenAI%20兼容-orange)](https://platform.openai.com/)

---

## ✨ 它能干嘛

- **经营推演**：提价 10% 会怎样？多情景利润对比？把收入/成本丢给它，自动算净利润、利润率，并给出结论。
- **联网检索**：要「今天 AI 行业日报」「某政策解读」「竞品动态」？调用搜索接口拿到真实结果再总结，不瞎编。
- **群消息总结**：在群里说「总结一下最近讨论」，拉取本群最近消息，用 LLM 提炼要点、待办和结论（需开通相应权限）。
- **多模态文件**：发 PDF/PPT/DOCX，机器人解析正文后按内容回答或总结。
- **知识库查询**：配置 RAG 地址后，可问公司制度、内部文档，优先走知识库检索。
- **语气**：亲切可爱（～哒、好呀），专业结论不糊弄，数字和逻辑严谨。

技术上：基于 **飞书开放平台** 事件订阅 + **OpenAI 兼容 API**（如 DeepSeek、Azure、国内中转）+ 可选 **Tavily/Serper** 联网 + 可选 **知识库 API**，支持 function calling（价格弹性、敏感性、情景矩阵、联网搜索、知识库）。

---

## 📦 部署到 GitHub

想把这个项目放到自己的 GitHub（例如 [mm1025048717-hash](https://github.com/mm1025048717-hash)）？在项目根目录执行：

```bash
git init
git add .
git commit -m "feat: 飞书 EPM 推演小助手"
git remote add origin https://github.com/mm1025048717-hash/feishu-epm-bot.git
git branch -M main
git push -u origin main
```

（需先在 GitHub 上新建空仓库 `feishu-epm-bot`。）详细步骤见 **[DEPLOY_GITHUB.md](./DEPLOY_GITHUB.md)**。

---

## 🚀 快速开始

### 1. 克隆并安装

```bash
git clone https://github.com/mm1025048717-hash/feishu-epm-bot.git
cd feishu-epm-bot
npm install
```

### 2. 配置环境变量

```bash
cp .env.example .env
# 编辑 .env，至少填入：FEISHU_APP_ID、FEISHU_APP_SECRET、OPENAI_API_KEY
# 可选：OPENAI_BASE_URL（如 DeepSeek）、WEB_SEARCH_API_KEY、KNOWLEDGE_BASE_API_URL 等
```

### 3. 飞书应用配置（简要）

1. [飞书开放平台](https://open.feishu.cn/app) → 创建企业自建应用，拿到 **App ID / App Secret**。
2. **权限管理** 开通：`im:message`、`im:message.group_at_msg`、`im:message.p2p_msg`、`im:message:send_as_bot`；发文件则开通「获取消息中的资源文件」；总结群消息则开通「获取群组中所有消息」。
3. **事件订阅**：请求地址填 `https://你的域名/webhook/event`（本地可用 [ngrok](https://ngrok.com/) 暴露 `PORT`）。
4. **机器人**：启用机器人能力，把机器人拉进群或单聊，群内需 @ 触发。

### 4. 启动

```bash
npm start
# 默认 PORT=3000，可在 .env 中修改
```

详细步骤（权限列表、事件订阅、发布与可用性）见下方 **「飞书应用配置」**。

---

## 📖 飞书应用配置（完整）

### 创建自建应用

1. 打开 [飞书开放平台](https://open.feishu.cn/app) → 创建企业自建应用 → 填写名称（如「EPM 推演助手」）、描述。
2. 进入应用 → **凭证与基础信息**：复制 **App ID**、**App Secret**，填入 `.env` 的 `FEISHU_APP_ID`、`FEISHU_APP_SECRET`。

### 开通权限

在 **权限管理** 中开通并生效：

| 权限 | 说明 |
|------|------|
| `im:message` | 获取与发送单聊、群聊消息 |
| `im:message.group_at_msg` / `readonly` | 接收群聊中 @ 机器人的消息 |
| `im:message.p2p_msg` / `readonly` | 接收单聊消息 |
| `im:message:send_as_bot` | 以应用身份发消息 |
| 获取消息中的资源文件 | 读取用户发送的 PDF/PPT 等（多模态） |
| 获取群组中所有消息 | 可选，用于「总结群消息」 |

保存后可在 **版本管理与发布** 中发布版本，或在 **可用性** 中先对部分人/群开放测试。

### 事件订阅

1. 进入 **事件订阅**。
2. **请求地址**：`https://你的域名/webhook/event`（本地调试用 ngrok 暴露本机端口后填写对应地址）。
3. 本项目已支持 `autoChallenge`，飞书校验时会自动返回 `challenge`。
4. 订阅事件：**接收消息**（`im.message.receive_v1`）。
5. 若开启 **Encrypt Key**，将 Key 填入 `.env` 的 `FEISHU_ENCRYPT_KEY`。

### 启用机器人

- **应用功能** → **机器人**：启用机器人能力，消息模式勾选「接收消息」。
- 将机器人拉入群聊或单聊；群聊中需 **@ 机器人** 后发消息才会触发。

---

## 💬 使用方式

- **单聊**：直接发文字或文件。
- **群聊**：@ 机器人后输入问题或发文件。

示例：

- 「提价 10% 会怎样影响销量和利润？用价格弹性算一下。」
- 「乐观收入 150 万成本 90 万，基准 120 万 70 万，保守 100 万 60 万，对比一下。」
- 「今天的 AI Agent 行业日报。」
- 「总结一下群消息」或「总结最近讨论」（需已开通获取群组消息权限）。
- 直接丢一个 PDF：「请根据这份文件总结要点。」

---

## ⚙️ 环境变量

| 变量 | 必填 | 说明 |
|------|------|------|
| `FEISHU_APP_ID` | 是 | 飞书应用 App ID |
| `FEISHU_APP_SECRET` | 是 | 飞书应用 App Secret |
| `OPENAI_API_KEY` | 是 | OpenAI 或兼容 API 的 Key（如 DeepSeek） |
| `OPENAI_BASE_URL` | 否 | 自定义 API 地址（如 `https://api.deepseek.com`） |
| `OPENAI_MODEL` | 否 | 模型名，默认 `gpt-4o-mini` |
| `FEISHU_ENCRYPT_KEY` | 否 | 事件订阅加密 Key |
| `SKILL_DIR` | 否 | 技能目录，默认 `~/.cursor/skills/epm-fpa-deduction-system` |
| `WEB_SEARCH_API_KEY` / `TAVILY_API_KEY` | 否 | 联网搜索（Tavily 等） |
| `SERPER_API_KEY` | 否 | 联网搜索（Serper，约 2500 次免费） |
| `KNOWLEDGE_BASE_API_URL` | 否 | 知识库 RAG 服务地址 |
| `KNOWLEDGE_BASE_API_KEY` | 否 | 知识库鉴权 |
| `CURRENT_DATE` | 否 | 固定当前日期（如 `2026年1月30日`），避免服务器时间不准 |
| `PORT` | 否 | 服务端口，默认 3000 |

更多见 `.env.example`。

---

## 🌐 部署到线上（关电脑也能聊）

本地关电脑后机器人会停。若需要 24 小时在线，可把服务部署到云服务器或 PaaS（如 Railway、Render）。详见 **[DEPLOY.md](./DEPLOY.md)**。要点：公网 HTTPS、回调地址填 `https://你的域名/webhook/event`、敏感信息只放在环境变量中，不要提交 `.env`。

---

## ❓ 常见问题

- **机器人没回复 / ngrok 502**  
  飞书请求没进到本机，检查：机器人监听端口与 ngrok 转发端口一致（如都 3001）。

- **EADDRINUSE 端口占用**  
  修改 `.env` 的 `PORT`，或结束占用该端口的进程后再 `npm start`。

- **总结群消息失败**  
  确认已开通「获取群组中所有消息」权限并发布版本，且机器人在该群内。

---

## 📁 技能与扩展

- 经营推演与公式逻辑来自 Cursor 技能目录下的 `epm-fpa-deduction-system`（SKILL.md + reference.md）。修改该目录内容后重启服务即可生效。
- 工具在 `tools.js` 中定义（价格弹性、敏感性、情景矩阵、联网搜索、知识库）；可按需增删或改描述。

---

## 📄 License

MIT

---

**如果这个项目对你有用，欢迎 [Star](https://github.com/mm1025048717-hash/feishu-epm-bot) 或 [Fork](https://github.com/mm1025048717-hash/feishu-epm-bot/fork) ~**  
作者：[@mm1025048717-hash](https://github.com/mm1025048717-hash)
