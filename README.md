# MotifLab

个人音乐学习与创作工作台。用一台电钢琴或 Synido TempoPAD C16，完成从单音、简谱和和弦，到伴奏与编曲的持续练习。

## 当前版本

- 今日学习、学习地图、个人曲库、乐理和编曲页面。
- 同一时间启用一台 MIDI 设备，界面在电钢琴与 C16 间切换。
- Three.js 乐器舞台，支持目标提示、按下反馈和视角调整。
- 可折叠导航与沉浸练习布局。
- 示范播放、变速、单音简化、和弦练习、正误反馈与计数。
- 标准 MIDI 0/1 导入、选轨和练习生成，文件仅在浏览器内解析。
- 自定义曲目与设备、音量设置保存在当前浏览器。
- 桌面与移动布局，键盘可访问的屏幕乐器备用控件。

## 运行

需要 Node.js 22.12 或更新版本。

```bash
npm ci
npm run dev
```

打开终端显示的本地地址。实体 MIDI 设备需要支持 Web MIDI 的 Chrome 或 Edge。没有设备时，可直接点击屏幕乐器。

```bash
npm test
npm run lint
npm run build
```

## 技术结构

- React、TypeScript、Vite
- Three.js、React Three Fiber
- Web MIDI API、Web Audio API
- React Router、Lucide 图标
- Vitest、Playwright 浏览器验证

`src/lib/midi.ts` 负责 MIDI 解析。`src/context/StudioContext.tsx` 管理单设备状态、曲库与网页声音。`src/components/InstrumentStage.tsx` 是单设备 3D 演奏舞台。

## 音频分析边界

ChordFlask 通过本机授权目录和异步任务队列分析音频，没有浏览器上传接口，也没有跨域响应头。MotifLab 后续需要本地桥接服务来传递任务与读取校对结果。

当前公开版本已保留音频分析入口与状态说明，尚未宣称音频识别可用。可以立即使用的是 MIDI 导入练习。

## 内容说明

内置曲目为本项目原创练习。用户导入的 MIDI 仅保存在自己的浏览器中，不会随项目公开。
