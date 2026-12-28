# SpeakFlow · 英语口语陪练

在咖啡店点单时，你能跟读 *a medium coffee*，可临时想换成大杯，下一句怎么说？

SpeakFlow 把跟读、情境对话和复习放在同一次练习里。先练 **“Actually, make it a large.”**，再和咖啡师改一次订单。练完可以看到，哪些表达是自己说出来的，哪些还需要提示。

**[下载文字演示](https://github.com/x525269469-alt/speakflow/raw/refs/heads/release-v0.2.2/dist/SpeakFlow-Demo-v0.2.2.zip)　·　[下载 Windows 版](https://github.com/x525269469-alt/speakflow/raw/refs/heads/release-v0.2.2/dist/SpeakFlow-Windows-v0.2.2.zip)　·　[产品规划书](docs/SpeakFlow-Product-Plan.pdf)**

v0.2.2　|　[快速上手](docs/QUICKSTART.md)　·　[设计与验收](docs/PRODUCT.md)　·　[开发指南](CONTRIBUTING.md)　·　[版本记录](CHANGELOG.md)

![SpeakFlow 首页，日常练习和直接对话两个入口](docs/images/home.png)

## 先试一句，不用装 Python

下载上方的文字演示包，解压后双击 **SpeakFlow-Demo.html**。第一句漏了 *not*，系统会提示重试。点「试试正确说法」，看看 **I don't want sugar.** 为什么能通过。整个过程可以离线完成，无需麦克风或 API Key。

演示与正式版共用[跟读判定函数](static/logic.js)。如果下载的是仓库源码，直接打开根目录下的 [demo.html](demo.html)，保留旁边的 `static` 文件夹。

| 目标句 | 模拟转写 | 判定 |
| --- | --- | --- |
| I do not want sugar. | I do want sugar. | 80% 匹配，但漏掉了否定词，需重试 |
| I do not want sugar. | I don't want sugar. | 缩写展开后匹配 |
| Two cups, please. | 2 cups, please! | 数量一致，匹配 |
| Two cups, please. | Three cups, please. | 数量改变，需重试 |

相似度只能说明文字有多接近。跟读还会核对目标表达、否定词和数量。**文字试练不计入口语通过，匹配率也不代表发音准确率。**

## 在 Windows 上练习

1. 安装 Python 3.11 或更高版本，完整解压项目。主程序只用 Python 标准库。
2. 双击 **启动练习.cmd**，保留终端窗口。也可以在项目目录执行 `python -B -X utf8 app.py`。
3. 在首页点「今日推荐 → 去练习」。右上角的「设置 → 麦克风测试」可以先录音回放，再测试转写。
4. 要和角色自由对话，在设置中配置自己的文字模型服务，确认地址、模型名与费用后再测试连接。暂时没有密钥也可以看词卡、练跟读、体验 Alex 的本地示例。

程序仅监听本机 `127.0.0.1`。录音需要浏览器授权和可用的本机语音组件。Windows 识别失败时可按[语音排查指南](voice/README.md)切换到支持的 Chrome 离线英文或自行配置 Whisper。

## 这一版能做什么

| 功能 | v0.2.2 的范围 |
| --- | --- |
| 日常练习 | 咖啡店课程有 76 个单词、24 个短语、16 个句型。四档难度各有 50 个候选项，部分词条跨档复用。 |
| 直接对话 | 8 个预设场景、7 种陪练性格，可互换身份或自定义任务。只有咖啡店提供完整跟读课。 |
| 对话辅助 | 先提示关键词，需要时再看例句。Alex 会根据难度、求助和用户的明确要求调整调侃强度。 |
| 复习与记录 | 记录目标表达的使用情况，支持断点续练、收藏、到期复习和本机备份。 |

## 代码导览

| 想了解的问题 | 实现 |
| --- | --- |
| 一段语音怎样变成对话？ | [浏览器采集与交互](static/app.js) → [本机 HTTP 服务](app.py) → [转写与模型适配](engine.py) |
| 怎么判定漏词、改数量和告别？ | [词级比对与抽题](static/logic.js) · [规则用例](tests/test_logic.js) |
| 怎么让同一个角色在求助时停止开玩笑？ | [语气控制](alex.py) · [角色配置](characters/Alex.json) |
| 换课程时怎样保留进度？ | [SQLite 存储与恢复](storage.py) · [课程源文件](courses/coffee.json) |

语音按段处理。转写在本机完成，真实对话会把文字、近期上下文、任务和必要的角色摘要发给你选择的服务商。测试连接和主动请求 AI 帮助也可能计费。密钥仅供当前服务进程使用，退出程序后需要重新填写。导出的学习备份可能含私人文本，请勿提交到仓库。

## 迭代重点

优先验证不同 Windows 设备上的真人转写和短词识别，再扩充酒店入住与英语面试课程。设备实测与模拟测试分开记录，具体标准见[下一阶段计划](docs/PRODUCT.md#下一阶段)。
