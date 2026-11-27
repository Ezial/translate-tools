import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';

env.allowLocalModels = false;
env.useBrowserCache = true;
env.backends.onnx.wasm.numThreads = 1;

function update(message, percent) {
  self.postMessage({ type: 'progress', message, percent });
}

self.onmessage = async ({ data }) => {
  if (data.type !== 'process') return;
  let transcriber;
  let translator;
  try {
    update('正在准备英文语音模型，首次使用需要下载…', 18);
    transcriber = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-tiny.en', { device: 'wasm', dtype: 'q8' });
    update('正在识别英语对白…', 36);
    const result = await transcriber(new Float32Array(data.audio), { return_timestamps: true, chunk_length_s: 30, stride_length_s: 5 });
    await transcriber.dispose();
    transcriber = null;
    const raw = Array.isArray(result.chunks) ? result.chunks : [];
    const chunks = raw.map(item => ({
      start: Number(item.timestamp?.[0]),
      end: Number(item.timestamp?.[1]),
      english: String(item.text || '').replace(/\s+/g, ' ').trim(),
    })).filter(item => Number.isFinite(item.start) && Number.isFinite(item.end) && item.end > item.start && item.english);
    if (!chunks.length) throw new Error('没有识别到带时间轴的英文对白，请换一段音轨清晰的视频');
    update('正在准备英译中模型，首次使用需要下载…', 48);
    translator = await pipeline('translation', 'Xenova/opus-mt-en-zh', { device: 'wasm', dtype: 'q8' });
    const cues = [];
    for (let i = 0; i < chunks.length; i++) {
      update(`正在翻译 ${i + 1} / ${chunks.length} 条对白…`, 55 + Math.round((i / chunks.length) * 40));
      const output = await translator(chunks[i].english);
      const chinese = String(output?.[0]?.translation_text || '').replace(/\s+/g, ' ').trim();
      if (!chinese) throw new Error(`第 ${i + 1} 条对白翻译失败，请重试`);
      cues.push({ ...chunks[i], chinese });
    }
    self.postMessage({ type: 'done', cues });
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  } finally {
    try { if (transcriber) await transcriber.dispose(); } catch (_) { /* already reported */ }
    try { if (translator) await translator.dispose(); } catch (_) { /* already reported */ }
  }
};
