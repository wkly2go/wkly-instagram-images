// 주간 보고 자동 취합 (2026-12-20 — 제출 단계를 없앰: 금요일 자동 채움 → 월요일 아침 대표에게 취합본)

/** 자동으로 채워진 뒤 사람이 고쳤는가 ('덧붙임' 표시) — 자동 채움이 없던 보고는 글이 있으면 사람이 쓴 것 */
export const weeklyEdited = (r: { auto_draft_at?: string | null; updated_at: string; summary: string | null; next_plan: string | null }) =>
  r.auto_draft_at ? Date.parse(r.updated_at) > Date.parse(r.auto_draft_at) + 60_000 : !!(r.summary?.trim() || r.next_plan?.trim())
