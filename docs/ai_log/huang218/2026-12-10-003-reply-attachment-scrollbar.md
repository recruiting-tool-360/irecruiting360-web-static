# 回复任务附件截图滚动

附件截图使用与在线简历共用的 CDP 拖动函数。通过 iframe 和正文容器边界定位滚动条，根据正文总高度、视口高度和当前位置换算滑块起止坐标。回读位置后，对未推进的滚动使用滚轮，回顶按实际剩余距离补滚。

截图结束后调用方关闭预览。截图函数只读页面位置；回顶失败、分片重复或有缺口时沿用失败路径，上传前仍检查完整覆盖标志。

模拟输入验证覆盖拖动完成多片、拖动无效后滚轮完成多片、回顶失败、下滚越过覆盖区间及单屏无需输入。真实 BOSS 多页 PDF 和系统悬浮滚动条仍需客户端复测。

补充：附件末页按实际覆盖高度拼接，并在稳定读数后复核 1px 底部条件。搜索首片小幅偏移须重截补齐；移除搜索缺片时返回部分长图的路径。

拖动起终点及滚轮中心点分别按 BEFORE/AFTER 记录。外层命中区分附件 iframe、其他 iframe、顶层和空白，内外元素仅保留枚举标签。读不到滚动容器时省略 lastScrollTop。

附件滚轮发送前自动监听附件文档，AFTER 中 wheelEventCount 为实际观测次数，缺失表示无法观测。wheelTargetTag 仅保留枚举标签。

滚轮 BEFORE/AFTER 记录 requestedDeltaY，AFTER 的 wheelEvents 按到达顺序保留最多 128 个事件的 deltaY、deltaMode、hitPdfContainer 和分发后的 defaultPrevented。wheelEventCount 仍是总次数。
