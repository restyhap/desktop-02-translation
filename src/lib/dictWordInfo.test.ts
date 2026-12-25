import { describe, it, expect } from "vitest";
import { buildDictWordInfo, isLookupWord } from "./dictWordInfo";

describe("isLookupWord", () => {
  it("单个英文单词（含大写、撇号）命中", () => {
    expect(isLookupWord("hello")).toBe(true);
    expect(isLookupWord(" Hello ")).toBe(true);
    expect(isLookupWord("don't")).toBe(true);
  });

  it("整句 / 超长 / 非英文 / 空串不命中", () => {
    expect(isLookupWord("hello world")).toBe(false);
    expect(isLookupWord("hello!")).toBe(false);
    expect(isLookupWord("你好")).toBe(false);
    expect(isLookupWord("a".repeat(33))).toBe(false);
    expect(isLookupWord("   ")).toBe(false);
  });
});

describe("buildDictWordInfo", () => {
  const definition =
    "<b>hello</b> /həˈləʊ, he- $ -ˈloʊ/<br>exclamation<br>hello!";
  const resources = [
    { kind: "audio", filename: "bre_hello0205.wav", zip_file: "/d/Longman_DOCE5/a.zip" },
    { kind: "audio", filename: "ame_hello0205.wav", zip_file: "/d/Longman_DOCE5/a.zip" },
  ];

  it("提取音标与英/美发音变体", () => {
    const info = buildDictWordInfo(definition, resources, "Longman_DOCE5");
    expect(info.phonetic?.plain).toContain("həˈləʊ");
    expect(info.variants).toEqual([
      { file: "bre_hello0205.wav", tag: "英音" },
      { file: "ame_hello0205.wav", tag: "美音" },
    ]);
  });

  it("资源未就绪（null）时仍返回音标，发音变体为空", () => {
    const info = buildDictWordInfo(definition, null, "Longman_DOCE5");
    expect(info.phonetic?.plain).toContain("həˈləʊ");
    expect(info.variants).toEqual([]);
  });

  it("不可解析或空释义返回空结果", () => {
    const info = buildDictWordInfo("", [], "Longman_DOCE5");
    expect(info.phonetic).toBeNull();
    expect(info.variants).toEqual([]);
  });

  it("DOCE5 词头行被归类为 pos 时仍提取音标与发音变体", () => {
    const def =
      "<b>book</b><sup>1</sup><b> S1</b><b> W1</b> /bʊk/ BrE  AmE <i> noun</i><br>" +
      "[Language: Old English; Origin: boc]<br>" +
      "<b>PRINTED PAGES</b> [countable] a set of printed pages";
    const info = buildDictWordInfo(def, resources, "Longman_DOCE5");
    expect(info.phonetic?.plain).toBe("/bʊk/");
    expect(info.phonetic?.plain).not.toContain("countable");
    expect(info.variants.length).toBe(2);
  });

  it("没有 text 行时发音变体仍从资源清单直接提取", () => {
    const def = "<b>I. </b> \\ˈbərd\\ <i>noun</i><br><b>1.</b> a creature";
    const info = buildDictWordInfo(def, resources, "MW11");
    expect(info.phonetic?.plain).toContain("bərd");
    expect(info.variants.length).toBe(2);
  });
});
