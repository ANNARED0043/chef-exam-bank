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

