/** Keyboard shortcuts, listed in the ? overlay and the settings page. */
export const SHORTCUTS: { group: string; items: [keys: string, action: string][] }[] = [
  { group: '全局', items: [['?', '显示这张快捷键表'], ['Esc', '关闭弹层 / 退出沉浸练习'], ['⌘K / Ctrl K', '在练习页选择曲目']] },
  { group: '练习', items: [
    ['空格', '听示范 / 暂停'], ['Enter', '开始跟弹 / 暂停'], ['← →', '上一个 / 下一个位置'], ['Shift ← →', '上一小节 / 下一小节'],
    ['[ ]', '减速 / 加速 5 BPM'], ['H', '目标提示开关'], ['L', '设循环起点 → 终点 → 取消'], ['M', '节拍器开关'], ['F', '沉浸练习'],
  ] },
  { group: '电脑键盘弹琴（设置里打开后）', items: [['A S D F G H J K L ;', '白键 C 到 E'], ['W E T Y U O P', '黑键'], ['Z / X', '低 / 高一个八度'], ['Shift + 字母', '弹琴开启时，H L M F 这些快捷键要加 Shift']] },
]
