import { describe, expect, it } from "vitest";
import type { DebateResult } from "@/lib/agent/debate/run-debate";
import { applyEvent, readNdjson } from "./stream";

const body = (chunks: string[]) => new ReadableStream<Uint8Array>({
  start(c) { for (const s of chunks) c.enqueue(new TextEncoder().encode(s)); c.close(); },
});
const collect = async (chunks: string[]) => { const out = []; for await (const x of readNdjson(body(chunks))) out.push(x); return out; };

describe("readNdjson", () => {
  it("청크 경계에서 잘린 줄도 온전한 객체로 낸다", async () => {
    expect(await collect(['{"type":"pi', 'ck","n":1}\n{"type":"summary","text":"가', '나"}\n'])).toEqual([{ type: "pick", n: 1 }, { type: "summary", text: "가나" }]);
  });
  it("마지막 줄에 줄바꿈이 없어도 읽고, 빈 줄은 건너뛴다", async () => {
    expect(await collect(['{"a":1}\n\n{"b":2}'])).toEqual([{ a: 1 }, { b: 2 }]);
  });
  it("한글이 바이트 경계에서 잘려도 깨지지 않는다", async () => {
    const bytes = new TextEncoder().encode('{"t":"한글"}\n');
    const s = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(bytes.slice(0, 8)); c.enqueue(bytes.slice(8)); c.close(); } });
    const out = []; for await (const x of readNdjson(s)) out.push(x);
    expect(out).toEqual([{ t: "한글" }]);
  });
});

describe("applyEvent", () => {
  const start = { input: { labels: ["A", "B"] }, experts: {}, rebuttals: {} } as unknown as DebateResult;
  it("pick → rebuttal → tally → summary 순으로 채운다", () => {
    let s = applyEvent(start, { type: "pick", expert: "transit", outcome: { expert: "transit", pick: "A", claims: [], say: "", concede: "" } });
    expect(s.experts.transit?.pick).toBe("A");
    expect(start.experts).toEqual({}); // 원래 상태는 바꾸지 않는다
    s = applyEvent(s, { type: "rebuttal", expert: "transit", rebuttal: null });
    expect("transit" in s.rebuttals).toBe(true);
    s = applyEvent(s, { type: "tally", tally: { ranking: ["A", "B"] } as never });
    s = applyEvent(s, { type: "summary", text: "요약" });
    expect(s.tally?.ranking).toEqual(["A", "B"]);
    expect(s.summary).toBe("요약");
  });
  it("error·saved 줄은 상태를 바꾸지 않는다", () => {
    expect(applyEvent(start, { type: "error", error: "llm_quota" })).toBe(start);
    expect(applyEvent(start, { type: "saved", status: "done" })).toBe(start);
  });
});
