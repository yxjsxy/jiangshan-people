# 来源与分别适用的许可

本项目基于 [DeanChensj/jiangshan-map](https://github.com/DeanChensj/jiangshan-map)，固定上游版本见 UPSTREAM_VERSION.json。保留原作者署名；程序代码按 GPL-3.0 发布。

- 政权轮廓源自 aourednik/historical-basemaps；可再分发地图、手绘一级分区与地形渲染遵循上游分别列出的GPL条款。边界为示意性近似，不是测绘成果。
- CHGIS V6 与 Hartwell 的郡、州、府几何不得再分发。本版已删除对应feature、引用及不再使用的坐标；不包含原始GeoJSON、旧Git历史、全量本机包或含这些图层的本机截图。来源与限制原文见 docs/UPSTREAM_DATA_LICENSE.md。
- 地形底图由上游依据 AWS Terrain Tiles 的 SRTM、GMTED2010、ETOPO1 公开高程数据渲染。古琴录音由上游取自 Wikimedia Commons 并标为公有领域；出处保留于原作及程序中的音频说明。
- 古代作品原文与现代转录、整理文字应区分。维基百科和维基文库的现代编纂、转录与标点依对应页面所示许可使用，保留逐人物、逐作品链接。百科导读节选标注 CC BY-SA 4.0；不将这些资料统一改授GPL。
- 史料补记与生平纪略参考中文维基百科贡献者整理的资料。对应的标题、修订号、日期及定位词见 `data/people/history/wiki-revisions.txt`。卡片提供核读版本及作者历史。编者对材料作了取舍、转述和简繁转换，涉及原条目的改编内容按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hans) 共享。相关人物与器物条目标出参考范围。
- 历史图像逐文件的来源、作者/署名、年代、许可和哈希见 data/people/portrait-sources.json，人物卡中亦可查看。历史旧画像、后世插图与照片分别标记；不表示真实相貌鉴定。列表与传记缩略图所用的 assets/people-previews 为对应原图的等比 WebP 小图，继承原文件的署名与许可，见各条 portrait_preview 与 portrait 所指文件。
- 作品和章节中的图版使用标明为公有领域或 CC0 的文件。逐件题名、馆藏或署名、来源链接、原始文件标识、展示文件及预览的校验值见 `data/people/folio-sources.json`。为方便阅读另制缩略图，部分长卷采用图源提供的缩放版本。摹本与后世叙事画不能视作事件实录。
- AI画像和3幅场景为本机 Qwen-Image 2.1 艺术生成，非历史图像或古址复原。未附模型权重；生成所用模型受 Qwen Research License（docs/QWEN_RESEARCH_LICENSE.txt）约束，不能据本仓库的代码许可证推断模型可无条件商用。
- 站名与朝代题字所用的马善政体（Ma Shan Zheng）为 SIL Open Font License 1.1 字体，仅保留题字用到的字形，许可全文见 `assets/fonts/OFL.txt`。
- 传记引文以殆知阁与漢籍リポジトリ（Kanripo）公开的古籍电子文本互校，页面链接指向维基文库的同书卷页或原句检索。
- OpenCC 字符参考来自上游，其许可保留在 docs/OpenCC-LICENSE.txt。

生平、作品解读、历史评价和后世创作分别呈现。历史评价为署名资料的转述。全库仍需持续校勘。发现错误可在本仓库 Issues 提出，并附可复核出处。
