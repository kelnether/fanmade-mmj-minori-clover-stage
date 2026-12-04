# 本地运行与 GitHub 上传

## 第一次运行

解压仓库包，进入含有 `README.md` 和 `pyproject.toml` 的目录。准备 Python 3.11 或 3.12 与 uv。以下示例使用 Python 3.12。

```bash
uv sync --frozen --python 3.12
uv run --frozen python server/app.py --port 8765
```

打开[游戏首页](http://127.0.0.1:8765/)。点击 **Enter rooftop prep**，选择歌曲、难度、搭档与训练，再点 **Start live**。用 D、F、J、K 或触屏判定音符。Grit 达到 45 时可以按空格或点提示按钮发动搭档技能。Esc 会退出本局。

完成后打开 [Analytics Studio](http://127.0.0.1:8765/analytics.html)。选 **Live sessions** 并点 **Rebuild report** 查看刚才的对局。选 **Synthetic cohort** 可以体验固定随机种子生成的 24 人演示数据。两个来源分别写入 `data/` 和 `data/sandbox_sim/`。

## 验收与替换旧版本

```bash
uv run --frozen python -m pytest
```

新版需要安装锁文件中的依赖。旧版 JSONL 可以直接回放到独立目录，原始文件保留在原位置。将下面输入路径替换为旧项目的 `data/raw` 目录。

```bash
uv run --frozen python analytics/pipeline.py --raw-dir "/path/to/previous/data/raw" --out-dir data/replay
```

希望把旧版的真实事件也显示在本地工作台时，可以先备份自己的数据，再把旧版 `events_*.jsonl` 复制到新版 `data/raw/`，选择 **Live sessions → Rebuild report**。工作台重算会去重。事件检查器与原始导出读取当前运行用的采集数据库，单独回放 JSONL 只会更新分析结果。

## 上传 GitHub

发布目录已经包含代码、依赖锁、自动检查、文档和 6 张界面截图。真实游戏事件、本地虚拟环境和数据库均排除在仓库之外。上传时使用解压后的目录内容，让 `README.md` 位于仓库根目录。

如果使用 Git 命令行，先在自己的 GitHub 账号创建一个空仓库，自行选择可见性。然后在项目目录运行下列命令。将远端地址替换为自己仓库的实际地址。

```bash
git init -b main
git add .
git status --short
git diff --cached --stat
git commit -m "Prepare Clover Stage rhythm game and analytics studio"
git remote add origin https://github.com/YOUR-ACCOUNT/mmj-minori-clover-stage.git
git push -u origin main
```

GitHub 会渲染 README 和相对路径下的截图，并在推送后运行测试。游戏与工作台需要 Python 后端，直接使用 GitHub Pages 只会提供静态文件。仓库包的插画是为本次改版生成的同人图，角色名称与作品归属见 README。

## 重拍截图

从浏览器打开本地服务，依次进入首页、排练、演出和结算。桌面示例使用 1440 像素宽的视口，移动端示例为 390 像素宽。分析截图选 **Synthetic cohort**，页面会明确标出合成数据来源。替换 `docs/screenshots/` 内对应的 JPG 文件即可更新 README 展示。所有截图均取自运行中的页面。
