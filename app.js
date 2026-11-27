import { renderSrt } from './srt.js';

const $ = (id) => document.getElementById(id);
const MAX_FILE_BYTES = 200 * 1024 * 1024;
const MAX_SECONDS = 180;
let worker;
let resultBlob;
let resultName;

function setError(message) {
  $('error').textContent = message;
  $('error').hidden = !message;
}

function setProgress(title, message, percent) {
  $('progress-card').hidden = false;
  $('status-title').textContent = title;
  $('status-message').textContent = message;
  $('progress-fill').style.width = `${percent}%`;
}

async function decodeAudio(file) {
  const context = new (window.AudioContext || window.webkitAudioContext)();
  try {
    const buffer = await context.decodeAudioData(await file.arrayBuffer());
    if (buffer.duration > MAX_SECONDS) throw new Error('当前手机版建议处理 3 分钟以内的短视频，请先剪短视频');
    if (!buffer.duration || buffer.duration < 0.1) throw new Error('文件中没有可识别的音轨');
    setProgress('准备音轨', '正在把视频音轨转换为识别所需的格式…', 12);
    const OfflineContext = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const offline = new OfflineContext(1, Math.ceil(buffer.duration * 16000), 16000);
    const source = offline.createBufferSource();
    source.buffer = buffer;
    source.connect(offline.destination);
    source.start(0);
    const rendered = await offline.startRendering();
    return new Float32Array(rendered.getChannelData(0));
  } catch (error) {
    if (error?.name === 'EncodingError' || error?.name === 'NotSupportedError') {
      throw new Error('Safari 无法读取此视频的音轨。请换用含 AAC 音轨的 MP4/MOV，或先将音频另存为 M4A/WAV');
    }
    throw error;
  } finally {
    await context.close();
  }
}

function filenameFor(file, bilingual) {
  const base = file.name.replace(/\.[^.]+$/, '') || '字幕';
  return `${base}.${bilingual ? 'en-zh' : 'zh'}.srt`;
}

function saveBlob() {
  if (!resultBlob) return;
  const file = new File([resultBlob], resultName, { type: 'application/x-subrip' });
  if (navigator.canShare?.({ files: [file] })) {
    navigator.share({ files: [file], title: resultName }).catch((error) => {
      if (error?.name !== 'AbortError') setError('分享失败，请再点一次保存按钮');
    });
  } else {
    const url = URL.createObjectURL(resultBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = resultName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
}

$('video').addEventListener('change', () => {
  const file = $('video').files?.[0];
  $('file-name').textContent = file?.name || '从相册或文件选择视频';
  $('file-note').textContent = file ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : '建议 3 分钟以内，文件不超过 200 MB';
});

$('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  setError('');
  const file = $('video').files?.[0];
  if (!file) return setError('请先选择视频');
  if (file.size > MAX_FILE_BYTES) return setError('当前手机版只处理不超过 200 MB 的文件，请先剪短视频');
  if (!('AudioContext' in window || 'webkitAudioContext' in window) || !('OfflineAudioContext' in window || 'webkitOfflineAudioContext' in window)) return setError('此浏览器不支持音频处理，请使用较新的 iPhone Safari');
  $('start').disabled = true;
  $('result-actions').hidden = true;
  resultBlob = null;
  const bilingual = $('bilingual').checked;
  resultName = filenameFor(file, bilingual);
  setProgress('读取视频', '正在从手机读取视频音轨…', 5);
  try {
    const audio = await decodeAudio(file);
    worker ??= new Worker('./worker.js', { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') setProgress('生成字幕', data.message, data.percent);
      if (data.type === 'done') {
        try {
          resultBlob = new Blob([renderSrt(data.cues, bilingual)], { type: 'application/x-subrip;charset=utf-8' });
          setProgress('字幕已生成', `已生成 ${data.cues.length} 条字幕，点下方按钮保存到手机。`, 100);
          $('result-actions').hidden = false;
        } catch (error) { setError(error.message); }
        $('start').disabled = false;
      }
      if (data.type === 'error') {
        setProgress('生成失败', data.message, 0);
        setError(data.message);
        $('start').disabled = false;
      }
    };
    worker.onerror = () => {
      setError('模型运行失败或内存不足，请换更短的视频并重新打开页面');
      setProgress('生成失败', '请换更短的视频重试。', 0);
      $('start').disabled = false;
      worker?.terminate();
      worker = null;
    };
    worker.postMessage({ type: 'process', audio: audio.buffer }, [audio.buffer]);
  } catch (error) {
    setProgress('无法处理', error.message || '读取视频失败', 0);
    setError(error.message || '读取视频失败');
    $('start').disabled = false;
  }
});

$('save').addEventListener('click', saveBlob);
$('another').addEventListener('click', () => {
  $('form').reset();
  $('file-name').textContent = '从相册或文件选择视频';
  $('file-note').textContent = '建议 3 分钟以内，文件不超过 200 MB';
  $('progress-card').hidden = true;
  $('result-actions').hidden = true;
  setError('');
  resultBlob = null;
  window.scrollTo({ top: 0, behavior: 'smooth' });
});
