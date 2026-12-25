/**
 * 系统语音朗读（Web Speech）— 词典音频不可用时的发音兜底
 *
 * 必须在点击事件同步栈内立即调用 speak()，避免异步等待丢失用户手势；
 * 语速/音调/音量后台刷新缓存，供下一次朗读使用（与 TTSButton 同源设置）。
 */
import { getSettings } from "@/storage";

interface PlaybackPrefs {
  playbackRate: number;
  pitch: number;
  volume: number;
}

let cachedPrefs: PlaybackPrefs = { playbackRate: 1, pitch: 1, volume: 1 };

export function speakSystemText(text: string, lang: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || typeof speechSynthesis === "undefined") return false;
  try {
    const u = new SpeechSynthesisUtterance(trimmed);
    u.lang = lang;
    u.rate = Math.max(0.1, cachedPrefs.playbackRate);
    u.pitch = cachedPrefs.pitch;
    u.volume = cachedPrefs.volume;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
    getSettings<{ tts?: Partial<PlaybackPrefs> }>()
      .then((s) => {
        if (s.tts) cachedPrefs = { ...cachedPrefs, ...s.tts };
      })
      .catch(() => {
        /* 读取失败沿用缓存参数 */
      });
    return true;
  } catch {
    return false;
  }
}
