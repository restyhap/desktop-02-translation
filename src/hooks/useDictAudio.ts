/**
 * 词典词条音频资源加载与播放（主窗口词典视图 / 划词弹窗共用）
 *
 * 资源清单懒加载 → 按词典名作用域过滤（禁止跨库取音）→ 文件名级可播过滤
 * （.spx 等 WKWebView 不解码的容器按「无资源」处理）→ dictGetResource 取数据播放。
 * speakFile 返回是否成功播放，供调用方决定是否走系统语音兜底。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  dictGetResource,
  dictLoadEntryResources,
  dictLoadResources,
  type DictResource,
} from "@/storage/dict";
import { isPlayableSoundFile, scopeResources } from "@/lib/dictSounds";
import { toPlayableAudioUrl } from "@/lib/audioUrl";

export function useDictAudio(
  word: string,
  dictionaryName?: string | null,
  entryId?: number | null,
) {
  // 资源清单（懒加载；Plan B 下 resources 表可能为空 → 行内喇叭静默失败可接受）
  const [resources, setResources] = useState<DictResource[] | null>(null);
  // 已加载的资源内容缓存：key = zip_file/filename → dataUrl
  const loadedRef = useRef(new Map<string, string>());
  // Audio 实例缓存：同一 dataUrl 复用（重复点击零延迟；首次点击等 canplay 再发声）
  const audioCacheRef = useRef(new Map<string, HTMLAudioElement>());

  useEffect(() => {
    loadedRef.current = new Map();
    if (!word) {
      setResources([]);
      return;
    }
    let alive = true;
    setResources(null);
    const load =
      entryId != null ? dictLoadEntryResources(entryId) : dictLoadResources(word);
    load
      .then((list) => {
        if (alive) setResources(list);
      })
      .catch(() => {
        if (alive) setResources([]);
      });
    return () => {
      alive = false;
    };
  }, [word, entryId]);

  // 本词典作用域资源：get_resources 按 word JOIN 会带出同名词形的其他词典行，
  // 必须经 zip_file 目录段过滤，禁止跨库取音（多词典匹配铁律）。
  // 叠加文件名级可播过滤（.spx = Ogg/Speex，WKWebView 无解码器 → 按「无资源」处理，
  // 喇叭不渲染，规格 #3 的可视化降级收口点）
  const scopedResources = useMemo(
    () =>
      resources
        ? scopeResources(resources, dictionaryName).filter(
            (r) => r.kind !== "audio" || isPlayableSoundFile(r.filename),
          )
        : null,
    [resources, dictionaryName],
  );

  /**
   * toPlayableAudioUrl 是唯一容器嗅探处（规格 #3）：null = OggS/Speex 不可播 → false 降级
   * 首次点击无声根因：base64 dataUrl 首次解码异步，READY_STATE=0 时立即 play() 在
   * WKWebView 常静默无效 → 统一先等 canplay（含 4s 兜底）再 play。
   * 返回 Promise<boolean>：true = 成功开始播放，false = 容器不可播 / 加载或播放失败。
   */
  const playPlayable = useCallback((dataUrl: string): Promise<boolean> => {
    const playable = toPlayableAudioUrl(dataUrl);
    if (!playable) {
      console.info("[DictAudio] 音频容器不可播（OggS/Speex），按无资源降级");
      return Promise.resolve(false);
    }
    let audio = audioCacheRef.current.get(playable);
    if (!audio) {
      audio = new Audio();
      audio.preload = "auto";
      audio.src = playable;
      audioCacheRef.current.set(playable, audio);
    }
    const target = audio;
    target.currentTime = 0;
    const start = (): Promise<boolean> =>
      target
        .play()
        .then(() => true)
        .catch((e: unknown) => {
          console.error("[DictAudio] 播放失败:", e);
          return false;
        });
    if (target.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
      return start();
    }
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const cleanup = () => {
        target.removeEventListener("canplay", onCanPlay);
        target.removeEventListener("error", onError);
      };
      const onCanPlay = () => {
        if (settled) return;
        settled = true;
        cleanup();
        void start().then(resolve);
      };
      const onError = () => {
        if (settled) return;
        settled = true;
        cleanup();
        // 缓存的坏实例直接踢掉，下次点击重建
        audioCacheRef.current.delete(playable);
        console.error("[DictAudio] 音频加载失败（已重置缓存）:", target.error);
        resolve(false);
      };
      target.addEventListener("canplay", onCanPlay, { once: true });
      target.addEventListener("error", onError, { once: true });
      // 大 dataUrl 兜底：canplay 迟迟不来也从第 4 秒强制尝试（避免首次点击无响应）
      setTimeout(onCanPlay, 4000);
    });
  }, []);

  /** 提取并播放单个 audio 资源（缓存命中直接复用 dataUrl；容器不可播 = 无资源，静默降级） */
  const playRes = useCallback(
    async (res: DictResource): Promise<boolean> => {
      const key = `${res.zip_file}/${res.filename}`;
      const known = loadedRef.current.get(key);
      if (known) return playPlayable(known);
      const data = await dictGetResource(res.zip_file, res.filename);
      const dataUrl = `data:${data.mime};base64,${data.data_base64}`;
      loadedRef.current.set(key, dataUrl);
      // 伪 WAV 容器重打包后播放（词头/行内喇叭共用链路）
      return playPlayable(dataUrl);
    },
    [playPlayable],
  );

  /**
   * 行内小喇叭：按 filename 在**本词典范围**内解析资源。
   * scopedResources 已按 zip_file 目录段过滤（跨库文件名不可命中），
   * 按 filename 精确匹配后走 dictGetResource（用资源行自身的 zip_file，精确提取）
   * + toPlayableAudioUrl 播放；找不到 / 失败 → false（调用方可兜底），不发起跨库调用。
   */
  const speakFile = useCallback(
    async (filename: string): Promise<boolean> => {
      if (!word) return false;
      try {
        const raw =
          entryId != null
            ? await dictLoadEntryResources(entryId)
            : await dictLoadResources(word);
        const list =
          scopedResources ??
          scopeResources(raw, dictionaryName).filter(
            (r) => r.kind !== "audio" || isPlayableSoundFile(r.filename),
          );
        const res = list.find((r) => r.kind === "audio" && r.filename === filename);
        if (!res) {
          console.info("[DictAudio] 本词典无此音频:", filename, dictionaryName ?? "(未知名)");
          return false;
        }
        return await playRes(res);
      } catch (err) {
        console.error("[DictAudio] 行内播放失败:", err);
        return false;
      }
    },
    [word, dictionaryName, entryId, scopedResources, playRes],
  );

  return { scopedResources, speakFile };
}
