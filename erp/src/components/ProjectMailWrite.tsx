import { Mail } from 'lucide-react'
import { openCompose } from '../lib/mailCompose'
import { mailSubjectPrefix, type Project } from '../lib/types'

/** 메일 쓰기 (2026-12-31 인트라넷 안에서): 받는 사람 = 연결한 담당자, 제목 앞 = [연번 프로젝트명] → 답장 · 첨부가 이 프로젝트로 자동 분류 */
export const ProjectMailWrite = ({ project: p }: { project: Project }) => (
  <button type="button" className="btn btn-outline btn-sm" onClick={() => openCompose({ projectId: p.id })} title={`연결한 담당자에게 새 메일 · 제목 앞에 ${mailSubjectPrefix(p).trim()} (답장이 이 프로젝트로 모입니다)`}><Mail size={13} /> 메일 쓰기</button>
)
