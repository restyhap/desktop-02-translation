/**
 * 划词弹窗单词信息提取（纯函数，node 可直跑）
 *
 * 复用词典页同一条提取链路：parseDefinition → extractPhonetic / headSoundFiles，
 * 保证弹窗与主窗口词典区展示的音标、英/美发音按钮同源一致。
 */
import { parseDefinition, type DictLine } from "@/lib/parseDefinition";
import { extractPhonetic, type PhoneticData } from "@/lib/dictPhonetic";
import { headSoundFiles, soundTag, type PronTag, type SoundResource } from "@/lib/dictSounds";

export interface WordPronVariant {
  file: string;
  tag: PronTag;
}

export interface DictWordInfo {
  phonetic: PhoneticData | null;
  variants: WordPronVariant[];
}

/** 与主窗口词典查询保持同一判词规则：最长 32 字符、仅英文字母与撇号 */
export function isLookupWord(text: string): boolean {
  const tt = text.trim();
  return tt.length > 0 && tt.length <= 32 && /^[a-zA-Z']+$/.test(tt);
}

/**
 * 词头音标提取：DOCE5 许多词头行被 parseDefinition 归类为 pos（词性），
 * 不能只找 text 行；沿词头前缀行（text / pos）扫描，遇释义/例句/分组即停，
 * 避免把义项里的 `/countable/` 之类误当音标。
 */
function extractHeadPhonetic(lines: DictLine[]): PhoneticData | null {
  for (const line of lines) {
    if (line.type !== "text" && line.type !== "pos") break;
    const ext = extractPhonetic(line.html);
    if (ext) return ext.phonetic;
  }
  return null;
}

/**
 * 从词条 definition + 已按词典作用域过滤的音频资源提取音标与发音变体。
 * scopedResources 为 null（资源仍在加载）时仍返回音标，发音按钮待资源就绪后补齐。
 */
export function buildDictWordInfo(
  definition: string,
  scopedResources: ReadonlyArray<SoundResource> | null,
  dictionaryName?: string | null,
): DictWordInfo {
  const lines = parseDefinition(definition);
  const phonetic = extractHeadPhonetic(lines);
  const variants = (scopedResources ? headSoundFiles(scopedResources, dictionaryName) : []).map(
    (file) => ({ file, tag: soundTag(file) }),
  );
  return { phonetic, variants };
}
