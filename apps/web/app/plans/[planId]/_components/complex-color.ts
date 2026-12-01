// 관심 단지 배지 색. 서버 컴포넌트(CompareTable)도 쓰므로 "use client"인 InvestMap과 따로 둔다
export type FavLabel = "A" | "B" | "C" | "D";
export const COMPLEX_COLOR: Record<FavLabel, string> = { A: "#2f62d6", B: "#7a3fcb", C: "#b85a0c", D: "#c2337a" };
