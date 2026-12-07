// 로컬 개발에서만 켜는 스위치. next build(Vercel 포함)는 NODE_ENV=production이라 값이 있어도 꺼진 채로 둔다

// AI 전문가 토론 하루 한도(DAILY_DEBATE_LIMIT)를 끈다. Gemini 무료 한도는 그대로라 그쪽에 걸리면 llm_quota로 멈춘다
export const debateLimitOff = () => process.env.NODE_ENV !== "production" && process.env.DEBATE_LIMIT_OFF === "1";
