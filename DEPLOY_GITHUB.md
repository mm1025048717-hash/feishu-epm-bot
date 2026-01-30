# 把项目部署到 GitHub

把本仓库推送到你的 GitHub 账号（例如 `https://github.com/mm1025048717-hash`），方便备份、协作和展示。

## 一、在 GitHub 上新建仓库

1. 打开 [GitHub](https://github.com) 并登录（如 [mm1025048717-hash](https://github.com/mm1025048717-hash)）。
2. 右上角 **+** → **New repository**。
3. **Repository name** 填：`feishu-epm-bot`（或你喜欢的名字）。
4. 选 **Public**，**不要**勾选 "Add a README"（本地已有代码）。
5. 点 **Create repository**。

## 二、在本地推送代码

在项目根目录（`feishu-epm-bot`）下执行：

```bash
# 若尚未初始化 git
git init

# 添加所有文件（.gitignore 会排除 node_modules、.env 等）
git add .
git commit -m "feat: 飞书 EPM 推演小助手 - 经营推演 / 联网搜索 / 群消息总结"

# 添加你的 GitHub 远程仓库（把 YOUR_USERNAME 换成你的 GitHub 用户名）
git remote add origin https://github.com/mm1025048717-hash/feishu-epm-bot.git

# 推送到 main 分支（若 GitHub 默认分支是 main）
git branch -M main
git push -u origin main
```

若仓库已存在且你想覆盖为当前本地内容：

```bash
git remote add origin https://github.com/mm1025048717-hash/feishu-epm-bot.git
git branch -M main
git push -u origin main --force
```

## 三、使用 SSH（可选）

若已配置 SSH key，可改用：

```bash
git remote add origin git@github.com:mm1025048717-hash/feishu-epm-bot.git
git push -u origin main
```

## 四、之后更新

修改代码后：

```bash
git add .
git commit -m "你的提交说明"
git push
```

---

**注意**：`.env` 已被 `.gitignore` 排除，不会被推送到 GitHub。密钥、App Secret 等只保存在本地或部署平台的环境变量中。
