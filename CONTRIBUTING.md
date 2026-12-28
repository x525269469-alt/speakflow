# 开发与发布

## 从一次本地练习开始

从仓库根目录运行以下命令，测试档案与日常档案分开保存。

```bash
python -B -X utf8 app.py --no-browser --data .local/preview
```

打开终端输出的回环地址。主页请求 /init，读入课程、当前档案版本号和本机语音状态。保存时 /save 会比对版本号，旧标签页无法静默覆盖已更新的学习档案。

## 改动位置

| 改动 | 文件 | 要保留的行为 |
| --- | --- | --- |
| 抽题或跟读 | [static/logic.js](static/logic.js) | 缩写可归一化，漏否定、改数量应重试。演示页复用同一逻辑。 |
| 录音和转写 | [static/app.js](static/app.js)、[speech.ps1](speech.ps1)、[engine.py](engine.py) | 空录音不记失败。Windows 同一段音频只启动一次识别。传输中断要先验证本机会话。 |
| 角色和对话 | [characters/Alex.json](characters/Alex.json)、[alex.py](alex.py)、[engine.py](engine.py) | 角色示例不当作订单事实。改口以最新表达为准。求助和告别时优先收敛语气。 |
| 课程与进度 | [courses/coffee.json](courses/coffee.json)、[storage.py](storage.py) | 保持已有 ID，更新课程版本后运行 `python build_course.py`。一并提交 JSON 和 coffee.zip。 |
| 本机服务 | [app.py](app.py) | 仅绑定回环地址，校验来源和会话。不要开放公网端口。 |

## 测试

使用 Python 3.11+ 和 Node.js 18+。基础测试无需真实密钥或麦克风。

```bash
python -B tools/check.py
```

每组 Python 测试独立运行，防止测试用的网络限制影响其他进程。非 Windows 环境会跳过 Windows 专属测试。浏览器测试另需 Playwright 和 Chromium，首次安装需要网络。

```bash
npm install --no-save --package-lock=false playwright
npx playwright install chromium
python -B tools/check.py --ui
```

可用 CHROME_PATH 指定已有的 Chromium 或 Chrome 可执行文件，PYTHON 指定 Python 路径。界面测试使用模拟输入和模拟模型，无法覆盖真实麦克风音质、在线对话效果或费用。真人验证脚本见[产品验收](docs/PRODUCT.md#一杯咖啡的验收脚本)。

## 发布清单

1. 从主分支切出短期分支。每次只处理一个可复测的问题，在提交说明中记录症状、变化和验证方法。
2. 更新根目录 VERSION、README 和 CHANGELOG。修改课程时单独更新课程版本，检查旧版备份能否恢复。
3. 运行基础测试与适用的浏览器测试。语音相关变更还需在目标 Windows 设备验证实际转写，单独记录未测项。
4. 执行 `python -B tools/package.py`。脚本会在 `dist` 下生成 Windows 包、文字演示包和可单独转发的 SpeakFlow-Demo.html。用空目录分别解压测试。
5. 检查暂存差异，确认没有 .env、录音、数据库、私人备份、浏览器配置或第三方二进制。
6. 从通过验收的提交创建 `release-v主版本.次版本.修订号` 分支，例如 `release-v0.2.2`。在该分支的 `dist` 下只提交这两个 ZIP，保留旧版分支。主分支默认忽略构建产物。
7. 在 `main` 更新 README 中的版本和两个下载地址。通过公开链接下载，核对压缩包内容，再试一次演示和启动流程。

提交语音问题时，请附版本、操作系统、浏览器、识别引擎、能否回放、错误码和复现步骤。无需提供真实密钥、学习档案或个人语音。
