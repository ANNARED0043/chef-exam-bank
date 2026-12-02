# 初级中式面点师题库

从上级目录的 9 份 DOCX 试卷自动提取题目，生成无需后端的静态复习网站。

## 功能

- 按知识分类、题型、来源试卷浏览和搜索
- 随机抽取 10 / 20 / 50 道或全部题目
- 作答后即时判题并统计正确率
- 自动记录错题，可整组复习或手动移除
- 练习进度和错题保存在浏览器 `localStorage`
- 响应式布局，适合手机和电脑

## 本地预览

在本目录运行：

```powershell
python -m http.server 8000
```

然后打开 `http://localhost:8000`。也可以直接双击 `index.html` 打开。

## 重新生成题库

如果上级目录增加或修改了 DOCX，运行：

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\extract-docx.ps1
```

脚本会同时更新 `data/questions.json`（便于检查）和浏览器使用的 `data/questions.js`。

## 发布到 GitHub Pages

1. 在 GitHub 新建一个空仓库。
2. 将本目录的文件提交并推送到仓库 `main` 分支。
3. 在仓库 **Settings → Pages → Build and deployment** 中，将 Source 设为 **Deploy from a branch**。
4. 选择 `main` 分支和 `/ (root)`，保存后等待部署。
5. GitHub 会生成形如 `https://用户名.github.io/仓库名/` 的公开链接。

网站完全静态，不需要数据库或服务器。每位访问者的错题记录独立保存在自己的浏览器中。
