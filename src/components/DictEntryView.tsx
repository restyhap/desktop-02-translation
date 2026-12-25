/**
 * 词典词条视图 — v2 视觉（front-preview）× src 资源能力
 *
 * 视觉：文章式词条卡（词典名头 + 巨大衬线词头 + 义项排印 + 行内小喇叭）。
 * 数据：@/storage/dict 的 dictLoadResources / dictGetResource（zip_file + mime/data_base64）。
 * 词条类型 DictEntry 沿用 src 形状（word/word_raw/definition/audio_ref），
 * dictionary_name 由查询侧可选附带，缺失时回退词典占位名。
 */
import { useMemo } from "react";
import { attachSounds } from "@/lib/dictSounds";
import { DictBody, useParsed } from "@/components/DictBody";
import { XIcon } from "@/components/icons";
import { useAppLocale } from "@/lib/i18n";
import { useDictAudio } from "@/hooks/useDictAudio";

export interface DictEntry {
  /** 词条行 id（精确取资源用；旧数据/测试夹具可能缺省） */
  id?: number;
  word: string;
  word_raw: string;
  definition: string;
  audio_ref?: string | null;
  dictionary_name?: string;
}

interface DictEntryViewProps {
  entry: DictEntry;
  /** 收起释义（词典页只需回到查询态；结果区复用为可选） */
  onClose?: () => void;
  /** 词条所属词典名（= dictionaries.name，与 zip_file 目录段一致）。用于资源越库过滤 */
  dictionaryName?: string;
}

export function DictEntryView({ entry, onClose, dictionaryName }: DictEntryViewProps) {
  const { t } = useAppLocale();
  const parsed = useParsed(entry.definition);
  const { scopedResources, speakFile } = useDictAudio(entry.word, dictionaryName, entry.id);

  // 解析行 + 音频挂载：词头英/美 + 例句槽逐位（dictSounds 槽位律，防护不等不挂）
  const lines = useMemo(
    () => (scopedResources ? attachSounds(parsed, scopedResources, dictionaryName) : parsed),
    [parsed, scopedResources, dictionaryName],
  );

  return (
    <div className="rise-in flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
      <div className="rounded-card border border-line bg-bg-elevated shadow-[var(--shadow-card)]">
        {/* 头部：词头 + 词典名 + 关闭 */}
        <div className="flex items-center gap-2 border-b border-line px-4 py-2 text-xs text-ink-3">
          <span className="font-mono">{entry.dictionary_name ?? t("dict.fallbackName")}</span>
          {onClose && (
            <button
              onClick={onClose}
              title={t("dict.collapseDef")}
              className="ml-auto grid h-6 w-6 place-items-center rounded-md text-ink-3 transition-colors hover:bg-hover hover:text-ink"
            >
              <XIcon size={13} />
            </button>
          )}
        </div>
        <DictBody
          lines={lines}
          entryTitle={entry.word_raw || entry.word}
          onSpeakFile={speakFile}
        />
      </div>
    </div>
  );
}
