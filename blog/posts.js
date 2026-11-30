// 博客文章清单：添加新文章时，只需在下面数组中追加一项，
// 并在 posts/ 目录下创建对应的 HTML 文件即可。
const POSTS = [
  {
    id: "hello-world",
    title: "你好，博客",
    date: "2026-09-18",
    summary: "这是博客的第一篇文章，介绍本站的结构，以及如何扩展它。",
    tags: ["公告", "指南"],
    file: "posts/hello-world.html"
  },
  {
    id: "first-novel",
    title: "当我证明出P=NP",
    date: "2026-09-18",
    summary: "我证明出P=NP那天，整个世界都疯了。",
    tags: ["小说"],
    file: "posts/first-novel.html"
  },
  {
    id: "bullshit",
    title: "余隙学与隙光界",
    date: "2026-09-18",
    summary: "关于「余隙学」与「隙光界」的世界观设定随想。",
    tags: ["随想", "世界观"],
    file: "posts/bullshit.html"
  }
];
