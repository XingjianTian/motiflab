/** Interface text with markup: `**x**` is bold, `[[x]]` is a key cap. */
export function Rich({ text }: { text: string }) {
  return text.split(/(\*\*.+?\*\*|\[\[.+?\]\])/).map((part, index) => (
    part.startsWith('**') ? <strong key={index}>{part.slice(2, -2)}</strong>
      : part.startsWith('[[') ? <kbd key={index}>{part.slice(2, -2)}</kbd> : part
  ))
}
