# MotifLab

[English](README.md) · 中文 · [线上版本](https://motiflab.sudox.top/)

个人音乐学习与创作工作台。用一台电钢琴或 Synido TempoPAD C16，完成从单音、简谱和和弦，到伴奏与编曲的持续练习。

## 当前版本

- 今日学习、学习地图、个人曲库、乐理和编曲页面。
- 同一时间启用一台 MIDI 设备，界面在电钢琴与 C16 间切换。
- Three.js 乐器舞台，支持目标提示、按下反馈和视角调整。
- 可折叠导航与沉浸练习布局。
- 示范播放、变速、单音简化、和弦练习、正误反馈与计数。
- 「等我弹」「跟节拍」「一步一步」三种跟弹方式都会计分，弹完或暂停时保存练习记录（准确率、出错最多的小节），并显示在首页；不足 5 秒的不保存。
- 标准 MIDI 0/1 导入、选轨和练习生成，文件仅在浏览器内解析。
- MP3、MP4、WebM 通过本机 ChordFlask 分析和弦、BPM 与拍点，可校对后保存为练习。
- 自定义曲目保存在本机曲库文件夹（默认 Google Drive 的 `MusicScore`），设备与音量设置保存在当前浏览器。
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

## 界面语言

设置 → 通用里可选「跟随系统」「中文」「English」，选择保存在当前浏览器（`motiflab-language`）。跟随系统时，浏览器语言是中文显示中文，其他显示英文。

网址可以指定语言，优先于已保存的选择，但不会改掉它：`https://motiflab.sudox.top/?lang=en#/library`、`https://motiflab.sudox.top/?lang=zh#/library`（写在路由里的 `#/library?lang=en` 也有效）。其他值忽略。

界面文字在 `src/i18n/zh.ts` 与 `en.ts`，报错在 `errors.zh.ts` 与 `errors.en.ts`，两份的词条必须一致（有测试）。写进曲库的固定中文值在 `src/data/stored.ts`，不随界面语言变化；英文界面怎样显示它们由 `src/i18n/display.ts` 决定。

## 技术结构

- React、TypeScript、Vite
- Three.js、React Three Fiber
- Web MIDI API、Web Audio API
- React Router、Lucide 图标
- Vitest、Playwright 浏览器验证

`src/lib/midi.ts` 负责 MIDI 解析。`src/context/StudioContext.tsx` 管理单设备状态、曲库与网页声音。`src/components/InstrumentStage.tsx` 是单设备 3D 演奏舞台。

## 本地音频分析

Vite 开发服务提供 `/motiflab/api/audio-analysis` 本机桥接。浏览器把用户选择的音频发送到同一台电脑，桥接调用 ChordFlask 容器完成分析，再把和弦和节奏结果返回页面。调性仍需人工校对，当前生成的是和弦练习谱面，并非完整五线谱。

默认读取 `../chordflask-local/media`，容器名为 `chordflask-tempo16`。可用环境变量 `MOTIFLAB_CHORDFLASK_MEDIA` 和 `MOTIFLAB_CHORDFLASK_CONTAINER` 覆盖。桥接会查找 Homebrew 常用位置的 Docker，也可用 `MOTIFLAB_DOCKER` 指定。Docker Desktop 未运行时，桥接会尝试在 macOS 上启动它。

## 歌曲转钢琴谱

导入页的「歌曲转钢琴谱」通过 `/motiflab/api/leadsheet` 调用本机 `../leadsheet-local` 的生成流程，有两个版本：

- **钢琴扒谱（默认）**：`piano_transcribe.py`。Demucs 分离人声与伴奏，用 ByteDance piano_transcription 逐音扒出伴奏，按拍点量化到十六分音符，以 G3 分左右手，原样保留不删音。有人声的段落把 pYIN 扒出的主旋律写在右手最上方（第一声部），同段右手高于旋律的伴奏音降八度放到旋律下方；前奏、间奏只有扒出的钢琴。和弦记号由扒出的低音与音高内容推算。整首歌约 2 分钟。
- **简易版**：`leadsheet.py`。人声主旋律作右手，伴奏识别和弦配成左手柱式和弦，约 1 分钟。

两者都输出 MusicXML、PDF（MuseScore `mscore`）、MIDI 和供 MotifLab 读取的 JSON；钢琴扒谱另有 MP3 试听。

- 上传 MP3、M4A、FLAC、WAV 等音频即可现场生成，上传前在页面上选择版本。
- 在命令行生成过的谱子（`leadsheet-local/output/*.json`）会列在同一页，标明版本，可一键导入曲库。
- 钢琴扒谱导入后，练习页的「完整乐谱」按扒出的力度播放双手全部音符，人声旋律更突出；可选「双手」「只弹右手」「只弹左手」「只弹旋律」。曲谱条标出换和弦的位置，纯伴奏位置显示为空心音符。
- 练习页提供「五线谱 PDF」链接，简谱以 `1 = 调主音` 标注。
- 旧版（简易版）导入的曲目照常打开，不需要重新导入。

JSON 格式：简易版为 `version: 1`（`melody` + `chords`）；钢琴扒谱为 `version: 2, kind: "piano"`，`notes` 含每个音的拍位、时值、音高、左右手、力度，人声旋律以 `melody: true` 标出，另有 `chords`、`vocalSections` 与 `files.piano`。

可用 `MOTIFLAB_LEADSHEET_DIR` 与 `MOTIFLAB_LEADSHEET_PYTHON` 覆盖流程目录和 Python 路径。流程环境见 `../leadsheet-local/README.md`。

## 钢琴音色

示范与屏幕琴键使用 `public/samples/piano/` 中的钢琴采样（A0–C8，每小三度一个，共约 1.6 MB），由本机 MuseScore 自带音色库渲染，与 MuseScore 播放的音色一致；授权见同目录 `LICENSE.md`（MIT）。采样加载完成前或缺失时自动退回合成音。需要重新生成时运行：

```bash
python3 scripts/render_piano_samples.py
```

## 曲库存储

开发服务提供 `/motiflab/api/library`，把导入的曲目写进 `<曲库文件夹>/motiflab-library.json`，钢琴谱的 PDF、MusicXML、MIDI 复制到 `<曲库文件夹>/<曲名>/`。曲库文件夹默认自动查找 Google Drive for desktop 中名为 `MusicScore` 的文件夹，可用 `MOTIFLAB_LIBRARY_DIR`（完整路径）或 `MOTIFLAB_LIBRARY_FOLDER`（文件夹名）覆盖；都找不到时使用项目内的 `library-data/`。浏览器里旧的曲目会在首次连接时自动迁移。静态部署没有这项服务，曲目仍保存在浏览器中。

静态部署不包含本机分析能力。MIDI 导入仍可直接在静态页面使用。

## 内容说明

内置曲目为本项目原创练习。用户导入的 MIDI 仅保存在自己的浏览器中，不会随项目公开。
