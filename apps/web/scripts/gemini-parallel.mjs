// Gemini 무료 요금제 동시 호출 실측: 토론 1라운드처럼 5개를 동시에 보내고 상태·지연을 기록한다.
// 키는 apps/web/.env.local의 GEMINI_API_KEY에서 읽고 출력하지 않는다.
// 사용: node gemini-parallel.mjs <repo>/apps/web/.env.local [동시 개수=5] [반복=2]
import { readFileSync } from "node:fs";

const [envPath, nArg = "5", roundsArg = "2"] = process.argv.slice(2);
const key = readFileSync(envPath, "utf8").match(/^GEMINI_API_KEY=(.+)$/m)?.[1]?.trim();
if (!key) { console.error("GEMINI_API_KEY가 없어요"); process.exit(1); }
const N = Number(nArg), ROUNDS = Number(roundsArg);
const URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const roles = ["교통", "예산", "교육", "생활", "투자"];

async function call(i) {
  const t = Date.now();
  const r = await fetch(URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: "gemini-3.5-flash-lite",
      messages: [
        { role: "system", content: `당신은 ${roles[i % 5]} 전문가입니다. JSON 하나만 답하세요.` },
        { role: "user", content: '단지 A, B, C 중 하나를 고르세요. {"pick":"A|B|C","say":"숫자 없이 한 문장"}' },
      ],
    }),
  });
  const body = await r.text();
  return { i, status: r.status, ms: Date.now() - t, head: r.ok ? body.slice(0, 0) : body.slice(0, 120) };
}

for (let round = 1; round <= ROUNDS; round++) {
  const t = Date.now();
  const res = await Promise.all(Array.from({ length: N }, (_, i) => call(i)));
  console.log(`round ${round}: total ${Date.now() - t}ms`);
  for (const x of res) console.log(`  #${x.i} ${x.status} ${x.ms}ms ${x.head}`);
}
