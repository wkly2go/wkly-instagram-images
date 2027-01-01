// 체험 모드에서 메모리로 움직이는 위클리 보드 함수 이름 (자료는 collabDemo.ts · 처음 부를 때만 불러옴)
import type { BoardApi } from './boardApi'

export type DemoBoards = Pick<BoardApi, 'listBoards' | 'listAllBoards' | 'getBoard' | 'createBoard' | 'renameBoard' | 'deleteBoard' | 'saveBoard' | 'copyBoard'> & { boardVersion(id: string): Promise<number | null>; boardPreviews(paths: string[]): Promise<Record<string, string>> }
export const DEMO_BOARD_NAMES: Record<keyof DemoBoards, 1> = { listBoards: 1, listAllBoards: 1, getBoard: 1, createBoard: 1, renameBoard: 1, deleteBoard: 1, saveBoard: 1, copyBoard: 1, boardVersion: 1, boardPreviews: 1 }
