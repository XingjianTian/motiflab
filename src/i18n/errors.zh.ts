/**
 * Every error the app or its local services can show, by code. The local
 * services (server/*.ts) import this file too: they answer with the code plus
 * this Chinese text, and the page translates by code.
 */
export type ErrorParams = Record<string, string | number>
type ErrorText = (params: ErrorParams, detail: string) => string

export const zhErrors = {
  // local services: uploads and generated scores
  audioTooLarge: () => '音频文件不能超过 150 MB。',
  audioEmpty: () => '没有收到音频内容。',
  audioNameMissing: () => '缺少音频文件名。',
  leadsheetFormats: () => '支持 MP3、M4A、FLAC、WAV、OGG、MP4 与 WebM。',
  pipelineExit: (p) => `生成进程退出（${p.code}）。`,
  pipelineMissing: () => '钢琴谱生成环境未安装，请检查 leadsheet-local。',
  scoreIdInvalid: () => '无效的谱子编号。',
  scoreNotFound: () => '找不到这份谱子。',
  jobRunning: () => '任务还在进行。',
  fileNotFound: () => '找不到这个文件。',
  unsupportedRequest: () => '不支持的请求。',
  generateFailed: () => '生成失败。',
  leadsheetFailed: () => '钢琴谱生成失败。',
  // local services: ChordFlask
  dockerStopped: () => 'Docker 未运行，请先启动 Docker。',
  dockerTimeout: () => '等待 Docker Desktop 启动超时，请启动后重试。',
  containerMissing: (p) => `找不到 ChordFlask 容器 ${p.container}，请先完成本地安装。`,
  methodNotAllowed: () => '仅支持 GET 或 POST。',
  chordflaskFormats: () => 'ChordFlask 支持 MP3、MP4 和 WebM 文件。',
  btcMissing: () => 'BTC 识别器尚未安装，请先完成本地 BTC 环境。',
  btcInvalid: () => 'BTC 没有返回有效的和弦列表。',
  analysisEmpty: () => '分析完成，但没有生成和弦结果。',
  analysisFailed: () => '本地音频分析失败。',
  // local services: library
  songTooLarge: () => '曲目数据过大。',
  cloudRead: (_, detail) => `曲库文件暂时读不出来（云盘可能还在下载）：${detail}`,
  importEmpty: () => '这个文件里没有曲目、歌单或练习记录。',
  arrangementIncomplete: () => '编配数据不完整。',
  sessionIncomplete: () => '练习记录不完整。',
  songIncomplete: () => '曲目数据不完整。',
  libraryIo: () => '曲库读写失败。',
  // chords and keys
  btcChordUnknown: (p) => `无法识别 BTC 和弦 ${p.label}`,
  chordUnknown: (p) => `无法识别和弦 ${p.symbol}`,
  chordUnsupported: (p) => `暂不支持和弦 ${p.symbol}`,
  bassUnknown: (p) => `无法识别低音 ${p.symbol}`,
  keyUnknown: (p) => `无法识别调性 ${p.key}`,
  // the page itself
  libraryUnavailable: () => '曲库服务不可用。',
  libraryRead: (_, detail) => `曲库读取失败：${detail}`,
  libraryReadPlain: () => '曲库读取失败。',
  saveFailed: () => '保存失败。',
  saveSong: () => '保存曲目失败。',
  deleteSong: () => '删除曲目失败。',
  savePlaylists: () => '保存歌单失败。',
  saveSession: () => '保存练习记录失败。',
  saveArrangement: () => '保存编配失败。',
  deleteArrangement: () => '删除编配失败。',
  revealFailed: () => '打不开曲库文件夹。',
  backupFailed: () => '备份失败。',
  notJson: () => '这不是有效的 JSON 文件。',
  importFailed: () => '导入失败。',
  scoreRead: () => '读取谱子失败。',
  startFailed: () => '无法开始生成。',
  deleteFailed: () => '删除失败。',
  analysisLocal: () => '本地分析失败。',
  analysisNoChords: () => '没有识别到可练习的和弦，请换一段音乐或改用手动 MIDI 导入。',
  analysisOffline: () => '无法连接本地分析服务。',
  leadsheetOffline: () => '无法连接本地钢琴谱服务。',
  serviceError: () => '本地服务出错。',
} satisfies Record<string, ErrorText>

export type ErrorCode = keyof typeof zhErrors
export type ErrorMessages = Record<ErrorCode, ErrorText>
