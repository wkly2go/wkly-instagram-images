// 제출 마감 · 계약 뒤 준비 통신 (2026-12-31 · 20261231230000_bid_due.sql) — 그 칸이 처음 부를 때만 불러옴
import type { SupabaseClient } from '@supabase/supabase-js'
import type { AfterContractApi } from './afterContract'
import type { Api } from './api'
import { BID_STEPS, type BidStep } from './bidDue'
import type { ProjectBid } from './docConfirm'

export type BidApi = Pick<Api, 'getProjectBid' | 'saveProjectBid'> & AfterContractApi

export function createSupabaseBidApi(sb: SupabaseClient): BidApi {
  const got = <T>({ data, error }: { data: unknown; error: { message: string } | null }): T => {
    if (error) throw new Error(error.message)
    return data as T
  }
  return {
    async getProjectBid(id) {
      const [bid, tasks] = await Promise.all([
        sb.from('project_bids').select('project_id,due_at,place,owner_id').eq('project_id', id).maybeSingle(),
        sb.from('tasks').select('id,status,due_date,origin_ref').eq('project_id', id).like('origin_ref', `bid:${id}:%`),
      ])
      const b = got<Omit<ProjectBid, 'steps'> | null>(bid)
      const rows = got<{ id: string; status: string; due_date: string | null; origin_ref: string }[]>(tasks)
      return b && { ...b, steps: BID_STEPS.flatMap(({ step }) => rows.filter(t => t.origin_ref === `bid:${id}:${step}`).map((t): BidStep => ({ step, task_id: t.id, status: t.status, due_date: t.due_date }))) }
    },
    async saveProjectBid(id, p) {
      got(await sb.rpc('project_bid_save', { p_project: id, p_due: p.due, p_owner: p.owner_id, p_place: p.place }))
    },
    async createReceipts(id, contract, rows) {
      return got<number>(await sb.rpc('project_receipts_create', { p_project: id, p_contract: contract, p_rows: rows }))
    },
    async addInvoiceTasks(id) {
      return got<number>(await sb.rpc('project_invoice_tasks', { p_project: id }))
    },
  }
}
