/**
 * 划词弹窗单词信息：单个英文单词 → 查词典 → 音标 + 发音变体
 *
 * 词典选择与主窗口一致：entry_count > 0 优先，按 settings.dictOrder 排序；
 * 每本词典查出候选后按信息完整度打分（音标 + 发音都齐全最优），
 * 首本没有音标/发音时继续回退其余词典，避免单词出现在某词典却无音标。
 * 整句、无词典库、查词失败一律返回 null（弹窗只保留翻译，不打断主流程）。
 */
import { useEffect, useMemo, useState } from "react";
import {
  dictLoadEntryResources,
  dictLoadResources,
  dictLookup,
  listDicts,
  type DictInfo,
  type DictResource,
} from "@/storage/dict";
import type { DictEntry } from "@/components/DictEntryView";
import { isPlayableSoundFile, scopeResources } from "@/lib/dictSounds";
import { buildDictWordInfo, isLookupWord, type DictWordInfo } from "@/lib/dictWordInfo";
import { useDictAudio } from "@/hooks/useDictAudio";

interface MatchedWord {
  entry: DictEntry;
  dictionaryName: string;
}

function orderDictionaries(dicts: DictInfo[], order: number[]): DictInfo[] {
  const withData = dicts.filter((d) => d.entry_count > 0);
  const list = withData.length > 0 ? withData : dicts;
  return [...list].sort(
    (a, b) =>
      (order.indexOf(a.id) < 0 ? 1e9 : order.indexOf(a.id)) -
      (order.indexOf(b.id) < 0 ? 1e9 : order.indexOf(b.id)),
  );
}

export function useDictWordInfo(
  text: string,
  dictOrder: number[],
): { info: DictWordInfo | null; speakFile: (filename: string) => Promise<boolean> } {
  const [matched, setMatched] = useState<MatchedWord | null>(null);

  useEffect(() => {
    let cancelled = false;
    setMatched(null);
    const tt = text.trim();
    if (!isLookupWord(tt)) return;

    // 先小写（词典主词条通常是词形原样小写），再原样（兜底专有词）
    const candidates = [...new Set([tt.toLowerCase(), tt])];
    const run = async () => {
      try {
        const { dictionaries } = await listDicts();
        if (cancelled) return;
        let best: MatchedWord | null = null;
        let bestScore = 0;
        outer: for (const dict of orderDictionaries(dictionaries, dictOrder)) {
          for (const candidate of candidates) {
            const res = await dictLookup<DictEntry>(candidate, dict.id);
            if (cancelled) return;
            if (!res.found || !res.entry) continue;
            // 预取该词典资源并打分：2=有音标，1=有发音资源
            let scopedResources: DictResource[] = [];
            try {
              const raw =
                res.entry.id != null
                  ? await dictLoadEntryResources(res.entry.id)
                  : await dictLoadResources(res.entry.word);
              if (cancelled) return;
              scopedResources = scopeResources(raw, dict.name).filter(
                (r) => r.kind !== "audio" || isPlayableSoundFile(r.filename),
              );
            } catch {
              /* 资源加载失败按空资源处理，仍可展示音标 */
            }
            const info = buildDictWordInfo(res.entry.definition, scopedResources, dict.name);
            const score = (info.phonetic ? 2 : 0) + (info.variants.length > 0 ? 1 : 0);
            if (score > bestScore) {
              bestScore = score;
              best = { entry: res.entry, dictionaryName: dict.name };
            }
            if (bestScore === 3) break outer;
            // 该词典已找到词条但信息不足，继续下一本词典补齐
            break;
          }
        }
        if (!cancelled) setMatched(best);
      } catch (err) {
        // 无词典库 / 词典库未构建属正常降级，不打断翻译弹窗
        console.info("[popup] 词典查询跳过:", err);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [text, dictOrder]);

  const { scopedResources, speakFile } = useDictAudio(
    matched?.entry.word ?? "",
    matched?.dictionaryName,
    matched?.entry.id,
  );

  const info = useMemo(() => {
    if (!matched) return null;
    return buildDictWordInfo(
      matched.entry.definition,
      scopedResources,
      matched.dictionaryName,
    );
  }, [matched, scopedResources]);

  return { info, speakFile };
}
