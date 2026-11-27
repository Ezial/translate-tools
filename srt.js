export function timestamp(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) throw new Error('字幕时间无效');
  const total = Math.round(seconds * 1000);
  const hours = Math.floor(total / 3600000);
  const minutes = Math.floor((total % 3600000) / 60000);
  const secs = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(millis).padStart(3, '0')}`;
}

export function renderSrt(cues, bilingual = false) {
  if (!Array.isArray(cues) || cues.length === 0) throw new Error('未识别到可用的英文对白');
  return '\ufeff' + cues.map((cue, index) => {
    const start = Number(cue.start);
    const end = Number(cue.end);
    const chinese = String(cue.chinese || '').replace(/\s+/g, ' ').trim();
    const english = String(cue.english || '').replace(/\s+/g, ' ').trim();
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || !chinese) throw new Error('字幕内容或时间轴无效');
    const lines = [String(index + 1), `${timestamp(start)} --> ${timestamp(end)}`, chinese];
    if (bilingual && english) lines.push(english);
    return lines.join('\n');
  }).join('\n\n') + '\n';
}
