// /api/debate NDJSON 스트림 읽기와 화면 상태 갱신. 순수 함수
import type { DebateEvent, DebateResult } from "@/lib/agent/debate/run-debate";

export type StreamLine = DebateEvent | { type: "saved"; status: "partial" | "done"; cached?: true } | { type: "error"; error: string };

// 줄이 청크·바이트 경계에서 잘려도 한 줄씩 온전히 낸다
export async function* readNdjson(body: ReadableStream<Uint8Array>): AsyncGenerator<unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    buf += done ? decoder.decode() : decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = done ? "" : lines.pop()!;
    for (const l of lines) if (l.trim()) yield JSON.parse(l);
    if (done) return;
  }
}

export function applyEvent(state: DebateResult, e: StreamLine): DebateResult {
  switch (e.type) {
    case "pick": return { ...state, experts: { ...state.experts, [e.expert]: e.outcome } };
    case "rebuttal": return { ...state, rebuttals: { ...state.rebuttals, [e.expert]: e.rebuttal } };
    case "tally": return { ...state, tally: e.tally };
    case "summary": return { ...state, summary: e.text };
    default: return state;
  }
}
