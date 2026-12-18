/** 源应用直接分句以空行分镜。长段按项目字段上限续分，保持 Unicode 字符完整。 */
export function directSceneTexts(script: string): string[] {
  const scenes: string[] = [];
  const paragraphs = script.replace(/\r\n?/gu, '\n').trim().split(/\n(?:[^\S\n]*\n)+/u);
  for (const paragraph of paragraphs) {
    let text = '';
    for (const char of paragraph.trim()) {
      if (text.length + char.length > 180) {
        if (text.trim()) scenes.push(text.trim());
        text = '';
      }
      text += char;
    }
    if (text.trim()) scenes.push(text.trim());
  }
  return scenes;
}
