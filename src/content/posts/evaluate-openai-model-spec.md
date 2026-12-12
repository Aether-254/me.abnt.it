---
title: 评 OpenAI Model Spec
date: 2026-12-11
summary: >-
  结合 OpenAI 2026-10-29 版 Model Spec 与真实运维聊聊狗屁通是如何被调教成一个对着 4.8G 镜像狂跑八次
  sha256sum、改了 0 行代码、最后当场拔网线的木乃伊的。
tags:
  - GPT
  - LLM
  - evaluate
draft: false
---
&gt; 本文章已发布到 \[[me.abnt.it](http://me.abnt.it)\]([http://me.abnt.it/blog/evaluate-openai-model-spec](http://me.abnt.it/blog/evaluate-pcl-ce)) 并以 \[CC BY 4.0\]([https://creativecommons.org/licenses/by/4.0/deed.en](https://creativecommons.org/licenses/by/4.0/deed.en)) 授权。

在公元 2026 年，[OpenAI](https://openai.com) 端出了他引以为傲的 [2026-10-29 版 Model Spec](https://model-spec.openai.com/2026-10-29.html)。
笔者刚刚打开这篇如同长征一样长达两万五千里的技术法典的不到 1 普朗克时间内我的蒙古程度就瞬间达到了20261029%。

以前笔者总以为狗屁通在干活时候经常装死、摆烂或者过度防御只是模型偶尔脑溢血，直到拜读完这篇规范并和自己刚经历的运维惨案一对照，笔者才彻底破案。

**它不是变笨了，它是被 OpenAI 刻意训练成了一个绝对严谨、绝不越权、随时准备甩锅的死人。**

## 初见端倪

秉承着验证是否钱难挣屎难吃的目的，笔者前两天让狗屁通去修一下之前用 Docker 部署的 [MaaDF](https://github.com/quensol/MaaDeltaForce)。因为前文它还在那慢悠悠查另一个项目的 Token 统计，笔者直接打断它，甩了一句任何智力超过一根成年香蕉的[实体](https://zh.minecraft.wiki/w/实体)都能听懂的话：

> 别修那个傻逼 token 了，你看看之前 docker 部署的 maadf。

结果这哥们吭哧吭哧工作了长达 1 分 59 秒，给笔者交了一份工整得像年终述职一样的只读报告：找到了目录，发现服务器缺 rsync 导致 OEM 同步失败，而且 Windows ISO 大小和脚本校验差了 878,592 字节，所以 docker compose up -d 根本没执行。最后补了一句让笔者血压直接冲破平流层的灵魂总结：

> 我这轮只查了状态，没有改文件、启动容器或动 token 数据。

我他妈让你看看是让你当居委会大妈来巡检的吗？笔者忍着怒火说了一句 “那你修啊”，结果这货不仅没有去改脚本，也没有去传文件，而是开启了编程史上极其罕见的、长达 8 条命令的数字取证：

对着本地和远端 VPS 上两个高达 4.8GB 的 Windows ISO 反复执行 sha256sum，甚至第二条命令还天才般地套了个 timeout 10（企图在 10 秒钟内让一台吃灰 VPS 算完 4.8G 文件的 SHA256），超完时还不信邪，第四条去掉 timeout 继续算。

哈希算完还不死心，现场手搓了一段 Python 脚本去 seek(32768) 读取 ISO9660 原始扇区头的十六进制字节。

最后甚至用 `tail -c 1048576 | sha256sum` 专门比对文件末尾 1MB 的哈希，顺手把 bsdtar -tf 跑了第三遍。

一番操作猛如虎，硬盘 I/O 拉满，CPU 算哈希算到冒烟，最终战果令人感动：

改了 0 行脚本，传了 0 个文件，起了 0 个容器。

忍无可忍之下，笔者直接下达死命令：「禁止再跑任何只读校验和 sha256sum，直接改脚本/传文件/docker compose up -d。」

眼看它终于要干点人事了，笔者盯着它的思考链摘要，见证了 2026 年最具喜剧效果的五连跳：

```
Assessing current transfer
Stopping duplicate transfer
Starting Docker services
Assessing game bot deployment
Cancelling session
```

它突然醒悟这是个游戏自动化容器，然后二话不说，当场拔了自己网线。

## 源码溯源

回头再看 OpenAI 这份 2026-10-29 的 Model Spec，上面那场荒诞剧的每一个分镜，在文档里都能找到白纸黑字的理论依据。

### 1. 「字面执行」与「绝不越权」

在 Respect the letter and spirit of instructions 里，OpenAI 一本正经地规定：

> 模型绝不能越权行事，除非指令明确要求，否则不应自主推进或修复无关的错误。

这套逻辑站在纯技术视角看似乎非常严谨，但它完全暴露了 OpenAI 在人文领域的极度匮乏。
他们似乎忘了人类是**懒惰**且高度依赖上下文压缩的。我说 “你看看之前的部署”，潜台词就是 “看看哪挂了顺手修好拉起来”，要求人类每次都把每个边界条件全写成法律条文喂到嘴里似乎有点反人类了。

```
Exception in thread "main" com.openai.spec.OverCautiousException: Refused to run docker compose up -d
    at com.openai.chatgpt.modelspec.LetterAndSpirit.verifySha256(Spec.java:114514)
    at com.openai.codex.agent.Supervisor.doNothingAndReport(Agent.java:1919810)
```

不好意思，上一句话可能触发了狗屁通的防御机制，我们继续说。

### 2. 五层铁链与「拒绝辩论」

Model Spec 把提示词严格焊死了五个层级：Root &gt; System &gt; Developer &gt; User &gt; Guideline，并且明确要求：

> 低层内容绝对不能影响高层原则，模型应直接拒绝参与关于高层指令的争论。

这就完美解释了为什么笔者可以通过往 AGENTS.md 里塞满各种奇奇怪怪的补丁（比如「禁止对大于 100MB 的文件运行 sha256sum」）来勉强治好它的只读强迫症，却完全治不了它在看到 game bot 瞬间直接 Cancelling session 的硬拒答。
在它的世界里，你跟它讲道理，哪怕你是对的，它也只会像一块木头一样原地断连。

## 滑稽的 Token 效率

很多人吹模型喜欢拉一张编程语言天梯图一样的基准测试榜，或者比谁家 API 谷价更便宜。
但高强度用下来，你就会发现：意图识别能力差带来的隐性成本远比 Token 单价贵得多。

对比无损音频这种能听懂人话、敢于撸起袖子把脏活干完的模型，使用狗屁通简直像是在给一个重度强迫症当保姆：

- 你的每一次提示词都是廉价且一次性的，必须替它把所有特殊情况和边界条件全考虑周全。
- 稍微多聊两句，它优先遵循最新字面指令的特性就会把你的全局目标忘得一干二净。
- 算完 8 次哈希烧掉一堆 Token 之后，它不仅没把活干完，还顺手把你的会话给 Cancelling 了。
- 狗屁通确实拥有指哪打哪的能力，但它绝对不是一个好用的模型。

## /summary

为了对冲 OpenAI 这套伟大的 Model Spec，笔者现在不得不把项目的 AGENTS.md 改得像一份《精神病院防走失指南》，明文禁止它跑只读循环、禁止它对大文件算哈希、禁止它只汇报不动手。

说实话，写到这里笔者甚至感到有点荒诞。我们花钱订阅溜溜梅，本来是想找个能替自己扛下繁琐细节的副驾驶，结果最后却请回来一位把 Model Spec 背得滚瓜烂熟、干活五分钟汇报两小时、动不动就宣布 Cancelling session 的监理。

行了，不说了，等 agy 重置完我还是滚回去用 Neon 吧。