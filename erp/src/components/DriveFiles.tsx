import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Eye,
  FileText,
  Folder,
  FolderOpen,
  LogIn,
  Pencil,
  Trash2,
  Upload,
  X,
  FolderPlus,
} from "lucide-react";
import { useAction, useApp, useAsync } from "../lib/app";
import { dateLabel } from "../lib/date";
import {
  projectDriveUrl,
  type DriveIndexFile,
  type MailFile,
  type Project,
  type ProjectDriveFile,
} from "../lib/types";
import {
  serverDriveToken,
  driveApi,
  driveIdOf,
  editUrl,
  ensureProjectFolder,
  FILE_FIELDS,
  fileMeta,
  FOLDER_MIME,
  googleLogin,
  nativeGoogle,
  onTokenChange,
  previewUrl,
  readToken,
  uploadLarge,
  uploadToDrive,
  type GFile,
} from "../lib/gdrive";
import { officeKind, officeLink, openOffice } from "../lib/office";
import { openLink, openPopup } from "./WebSearch";
import { OpenInBoard, DrivePreview, saveBlob, type DriveBlob } from "./DrivePreview";
import { Button, Empty, Modal, SectionHead } from "./ui";
import { ask } from "./Ask";

/**
 * 구글 문서 편집 열기 (대표 지시 2026-10-20 "인트라넷 내에서 구글 문서의 편집이 가능하게")
 *  - PC 프로그램: 드라이브 탭의 큰 칸에서 구글 문서 · 시트 · 슬라이드를 그대로 편집
 *  - 웹 브라우저: 드라이브 탭의 편집 칸(구글 편집기를 화면 안에)에서 편집 · 안 보이면 새 창 버튼 (대표 지시 2026-10-20 "구글 드라이브 앱내에서 편집 가능하도록")
 */
export function useOpenDoc() {
  // 드라이브 탭은 탐색기만 (2026-10-31) → 문서는 오른쪽 칸(PC 프로그램) · 새 창(웹)에서 편집
  return (url: string) => openLink(editUrl(url));
}

/**
 * 프로젝트 ↔ 드라이브 폴더 맞추기 (대표 지시 2026-10-21): 회사 구글 계정에 로그인돼 있으면
 * #ARTERIOR_연도 / #WKLY_연도 아래 '연번_이름' 폴더를 만들거나 이름 · 위치를 맞추고 주소를 저장.
 * 로그인 전이면 아무것도 하지 않음 (null) — 다음에 프로젝트를 열 때 '폴더 만들기'로
 */
export function useProjectFolderSync() {
  const { api } = useApp();
  return async (p: Project): Promise<string | null> => {
    // 1) 회사 구글 계정이 서버에 연결돼 있으면 서버가 처리 (PC 프로그램 · 웹 모두, 로그인 필요 없음)
    let r = await api.driveEnsure(p.id);
    // 2) 아니면 이 브라우저의 회사 계정 구글 로그인으로
    if (!r) {
      const token = readToken();
      if (!token) return null;
      r = await ensureProjectFolder(token, p);
      if (r.url && r.url !== p.drive_url)
        await api.saveProject({ id: p.id, drive_url: r.url });
    }
    return r.action === "created"
      ? "드라이브 폴더를 샘플 폴더와 같은 구성으로 만들었습니다."
      : r.action === "linked"
        ? "같은 연번의 드라이브 폴더를 연결했습니다."
        : r.action === "renamed"
          ? "드라이브 폴더 이름을 맞췄습니다."
          : r.action === "moved"
            ? "드라이브 폴더를 새 그룹 연도 폴더로 옮겼습니다."
            : null;
  };
}

/** 구글 로그인 토큰 (웹 브라우저) — 바뀌면 다시 그림 */
export function useDriveToken() {
  const { api } = useApp();
  const [t, setT] = useState<string | null>(readToken);
  const [srv, setSrv] = useState<string | null>(null);
  useEffect(() => {
    const off = onTokenChange(setT);
    return () => {
      off();
    };
  }, []);
  // 개인 로그인이 없으면 회사 계정(서버) 토큰으로 — 연결돼 있으면 로그인 없이 바로
  useEffect(() => {
    if (t) return;
    let alive = true;
    const load = () =>
      serverDriveToken(() => api.driveAccessToken()).then(
        (v) => alive && setSrv(v),
      );
    void load();
    const id = window.setInterval(load, 10 * 60_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [api, t]);
  return t ?? srv;
}

const TYPE_LABEL: Record<string, string> = {
  "application/vnd.google-apps.document": "문서",
  "application/vnd.google-apps.spreadsheet": "시트",
  "application/vnd.google-apps.presentation": "슬라이드",
  "application/vnd.google-apps.form": "설문",
  [FOLDER_MIME]: "폴더",
  "application/pdf": "PDF",
};
const typeLabel = (m: string | null) =>
  m
    ? (TYPE_LABEL[m] ??
      (m.startsWith("image/")
        ? "이미지"
        : m.startsWith("video/")
          ? "영상"
          : "파일"))
    : "파일";

/**
 * 프로젝트 · 구글 드라이브 자료 (대표 지시 2026-10-20 "드라이브의 자료를 프로젝트에 첨부, 첨부한 자료는 구글드라이브와 연동")
 *  - 파일을 복사하지 않고 드라이브 파일을 가리킴 → 드라이브에서 고친 내용이 늘 그대로 (이름도 열 때 최신으로 맞춤)
 *  - 첨부: 드라이브에서 고르기(웹 · 구글 로그인) · 드라이브 링크 붙여 넣기(모두) · 파일 올리기 → 프로젝트 드라이브 폴더에 저장 후 첨부
 *  - 열기: 구글 문서 · 시트 · 슬라이드는 편집 화면으로, 웹에서는 인트라넷 안 미리 보기도
 */
export function ProjectDriveSection({ project }: { project: Project }) {
  const { api, me, version, toast } = useApp();
  const { busy, run } = useAction();
  const openDoc = useOpenDoc();
  const token = useDriveToken();
  const native = nativeGoogle();
  const { data: files, reload } = useAsync(
    () => api.listProjectDriveFiles(project.id),
    [version, project.id],
    [] as ProjectDriveFile[],
  );
  const { data: clientId } = useAsync(
    () => (native ? Promise.resolve(null) : api.getGoogleClientId()),
    [version],
    null as string | null,
  );
  const [picking, setPicking] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  // 누르면 화면 안에서 원본 보기 (대표 지시 2026-11-02 "클릭해서 원본 보기")
  const [viewer, setViewer] = useState<{ url: string; name: string } | null>(null);
  const [err, setErr] = useState("");
  // 위 '프로젝트 폴더' 단추 → 아래 폴더 파일 목록을 펼침 (2026-11-19 대표 지시 '링크로 열리지 말고 인트라넷에서')
  const [folderSignal, setFolderSignal] = useState(0);
  const upload = useRef<HTMLInputElement>(null);
  const folder = projectDriveUrl(project);
  const folderId = folder.exact ? driveIdOf(folder.url) : null;
  const canEdit = (f: ProjectDriveFile) =>
    me.role === "admin" || f.added_by === me.id;
  const syncFolder = useProjectFolderSync();
  const makeFolder = async () => {
    setErr("");
    try {
      const server = (await api.driveStatus()).connected;
      if (!server && !readToken()) await login();
      if (!server && !readToken()) return;
      let msg: string | null = null;
      const ok = await run(async () => {
        msg = await syncFolder(project);
      });
      if (ok) toast(msg ?? "드라이브 폴더가 이미 맞게 정리돼 있습니다.");
    } catch (e) {
      setErr(
        e instanceof Error ? e.message : "드라이브 폴더를 만들지 못했습니다.",
      );
    }
  };

  // 연동: 구글에 로그인돼 있으면 열 때마다 드라이브의 최신 이름 · 종류로 맞춤
  useEffect(() => {
    if (!token || !files.length) return;
    let off = false;
    void (async () => {
      for (const f of files) {
        try {
          const m = await fileMeta(token, f.drive_id);
          if (off) return;
          if (m.name !== f.name || (m.mimeType && m.mimeType !== f.mime_type))
            await api
              .renameProjectDriveFile(f.id, {
                name: m.name,
                mime_type: m.mimeType,
                icon_url: m.iconLink ?? null,
              })
              .catch(() => undefined);
        } catch {
          /* 권한 없음 · 지워짐: 그대로 둠 */
        }
      }
    })();
    return () => {
      off = true;
    };
  }, [token, files.length]);

  const login = async () => {
    setErr("");
    try {
      if (!clientId)
        throw new Error(
          "관리자가 드라이브 탭에서 구글 로그인 연결을 먼저 등록해야 합니다.",
        );
      await googleLogin(clientId, me.email);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "구글 로그인 실패");
    }
  };
  const onUpload = async (list: FileList | null) => {
    if (!list?.length || !token) return;
    setErr("");
    await run(
      async () => {
        const done: GFile[] = [];
        for (const file of Array.from(list))
          done.push(await uploadToDrive(token, file, folderId));
        await api.addProjectDriveFiles(
          project.id,
          done.map((g) => ({
            drive_id: g.id,
            name: g.name,
            mime_type: g.mimeType,
            url:
              g.webViewLink ?? `https://drive.google.com/file/d/${g.id}/view`,
            icon_url: g.iconLink ?? null,
          })),
        );
      },
      folderId
        ? "프로젝트 드라이브 폴더에 올리고 첨부했습니다."
        : "내 드라이브에 올리고 첨부했습니다. (프로젝트 드라이브 폴더를 정하면 그 폴더에 올라갑니다)",
    );
  };
  const open = (f: ProjectDriveFile) =>
    f.mime_type === FOLDER_MIME
      ? native
        ? openDocFolder(f.url)
        : openLink(f.url)
      : openDoc(f.url);
  const openDocFolder = (url: string) => openDoc(url);
  // 엑셀 · 워드 · PPT · 한글은 문서 편집 창으로, 그 밖은 여기서 크게 보기
  const view = (url: string, name: string) => {
    const doc = officeKind(name) ? officeLink(url, name) : null;
    if (!doc || !openOffice(doc)) setViewer({ url, name });
  };

  // 끌어다 놓으면 수신방 › 거래처 › 프로젝트 › 분류 로 저장 (대표 지시 2026-11-01)
  const [drag, setDrag] = useState(false);
  const [inboxProg, setInboxProg] = useState<{ done: number; total: number; ratio: number } | null>(null);
  const toInbox = async (list: FileList | File[] | null) => {
    const arr = Array.from(list ?? []).filter((f) => f.size > 0 || f.type);
    if (!arr.length || inboxProg) return;
    setErr("");
    const kinds: string[] = [];
    try {
      for (let i = 0; i < arr.length; i++) {
        const f = arr[i];
        setInboxProg({ done: i, total: arr.length, ratio: 0 });
        const mime = f.type || "application/octet-stream";
        const s = await api.inboxUploadStart(project.id, { name: f.name, mime, size: f.size });
        const g = await uploadLarge("", f, s.folder_id, async () => s.url, (r) => setInboxProg({ done: i, total: arr.length, ratio: r }));
        if (!g.id) throw new Error(`${f.name}: 올린 뒤 파일 정보를 받지 못했습니다.`);
        await api.inboxUploadDone(project.id, { file_id: g.id, folder_id: s.folder_id, kind: s.kind, name: f.name });
        kinds.push(s.kind);
      }
      const by = [...new Set(kinds)].map((k) => `${k} ${kinds.filter((x) => x === k).length}`).join(" · ");
      toast(`수신방에 ${arr.length}개 분류 저장했습니다 (${by}).`);
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "수신방에 올리지 못했습니다.");
    } finally {
      setInboxProg(null);
    }
  };
  const inboxInput = useRef<HTMLInputElement>(null);

  return (
    <section
      className={`col gap-6 drive-drop${drag ? " on" : ""}`}
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes("Files")) return;
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setDrag(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDrag(false);
        void toInbox(e.dataTransfer.files);
      }}
    >
      <SectionHead
        title="구글 드라이브 자료"
        count={files.length || undefined}
        right={
          <span className="row gap-6">
            <Button
              kind="outline"
              size="sm"
              onClick={() =>
                // 2026-11-19 대표 지시 '프로젝트 폴더가 링크로 열리지 말고 인트라넷에서 열리게': 아래 '프로젝트 폴더 파일'을 펼치고 그 자리로
                folder.exact ? setFolderSignal((n) => n + 1) : native ? openDoc(folder.url) : openLink(folder.url)
              }
              title={
                folder.exact
                  ? "프로젝트 폴더 파일을 인트라넷 안에서 보기"
                  : "연번 · 이름으로 드라이브 검색 (프로젝트 수정에서 폴더 주소를 넣을 수 있음)"
              }
            >
              <FolderOpen size={13} />{" "}
              {folder.exact ? "프로젝트 폴더" : "폴더 찾기"}
            </Button>
            {
              <Button
                kind={folder.exact ? "outline" : "blue"}
                size="sm"
                onClick={makeFolder}
                disabled={busy}
                title="회사 구글 계정 드라이브 #연도 / #ARTERIOR_연도 · #WKLY_연도 아래 '연번_이름' 폴더를 만듦 (기존 드라이브 폴더는 건드리지 않음)"
              >
                <FolderPlus size={13} />{" "}
                {folder.exact ? "폴더 맞추기" : "드라이브 폴더 만들기"}
              </Button>
            }
            {!native &&
              (token ? (
                <>
                  <Button
                    kind="outline"
                    size="sm"
                    onClick={() => setPicking(true)}
                  >
                    <Folder size={13} /> 드라이브에서 고르기
                  </Button>
                  <Button
                    kind="outline"
                    size="sm"
                    onClick={() => upload.current?.click()}
                    disabled={busy}
                    title={
                      folderId
                        ? "프로젝트 드라이브 폴더에 올리고 첨부"
                        : "내 드라이브에 올리고 첨부"
                    }
                  >
                    <Upload size={13} /> 파일 올리기
                  </Button>
                  <input
                    ref={upload}
                    type="file"
                    multiple
                    hidden
                    onChange={(e) => (
                      void onUpload(e.target.files),
                      (e.target.value = "")
                    )}
                  />
                </>
              ) : (
                clientId && (
                  <Button kind="outline" size="sm" onClick={login}>
                    <LogIn size={13} /> 구글 로그인
                  </Button>
                )
              ))}
          </span>
        }
      />
      {/* 링크 붙여 넣기 칸은 뺌 (대표 지시 2026-11-01 "불필요") — 끌어다 놓기로 수신방에 저장 */}
      <button
        type="button"
        className="drop-strip"
        onClick={() => inboxInput.current?.click()}
        disabled={!!inboxProg}
      >
        <Upload size={14} />
        {inboxProg ? (
          <span>
            수신방에 올리는 중 {inboxProg.done + 1}/{inboxProg.total} · {Math.round(inboxProg.ratio * 100)}%
          </span>
        ) : (
          <span>
            <b>파일을 여기로 끌어다 놓기</b> (또는 눌러서 고르기) → 수신방 › 거래처 › 프로젝트 › 분류(계약서 · 견적서 · 도면 · 일정표 · 사진)로 자동 저장
          </span>
        )}
      </button>
      <input
        ref={inboxInput}
        type="file"
        multiple
        hidden
        onChange={(e) => (void toInbox(e.target.files), (e.target.value = ""))}
      />
      <span className="t-cap">드라이브의 프로젝트 폴더나 '수신방'에 직접 넣은 파일도 5분 안에 같은 방식으로 정리됩니다.</span>
      {/* 따로 첨부한 링크가 없으면 아무것도 안 보임 — 폴더 파일은 아래 '프로젝트 폴더 파일'에 (대표 지시 2026-10-31) */}
      {files.length === 0 ? null : (
        <div className="drive-list">
          {files.map((f) => (
            <div key={f.id} className="drive-row as-div">
              {f.icon_url ? (
                <img src={f.icon_url} alt="" width={16} height={16} />
              ) : f.mime_type === FOLDER_MIME ? (
                <Folder size={16} />
              ) : (
                <FileText size={16} />
              )}
              <button
                type="button"
                className="link-btn drive-name grow"
                onClick={() => open(f)}
                title={
                  /docs\.google\.com/.test(f.url)
                    ? "편집 화면으로 열기"
                    : "열기"
                }
              >
                {f.name}
              </button>
              <span className="badge outline">{typeLabel(f.mime_type)}</span>
              <span className="t-cap hide-narrow">
                {dateLabel(f.created_at.slice(0, 10))}
              </span>
              {!native && previewUrl(f.url) && (
                <button
                  type="button"
                  className="icon-btn sm"
                  onClick={() => setPreview(preview === f.url ? null : f.url)}
                  aria-label="인트라넷 안에서 미리 보기"
                  title="인트라넷 안에서 미리 보기"
                >
                  <Eye size={13} />
                </button>
              )}
              {/docs\.google\.com/.test(f.url) && (
                <button
                  type="button"
                  className="icon-btn sm"
                  onClick={() => openDoc(f.url)}
                  aria-label="편집"
                  title="구글 문서 편집"
                >
                  <Pencil size={13} />
                </button>
              )}
              {canEdit(f) && (
                <button
                  type="button"
                  className="icon-btn sm"
                  disabled={busy}
                  onClick={async () =>
                    (await ask(
                      `'${f.name}'를 프로젝트에서 뺄까요? (드라이브 파일은 그대로)`,
                    )) &&
                    run(
                      () => api.removeProjectDriveFile(f.id),
                      "프로젝트에서 뺐습니다.",
                    )
                  }
                  aria-label="첨부 빼기"
                  title="첨부 빼기 (드라이브 파일은 그대로)"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {preview && previewUrl(preview) && (
        <div className="col gap-4">
          <div className="row gap-6">
            <span className="t-cap grow">미리 보기 · 편집은 연필 버튼</span>
            <button
              type="button"
              className="icon-btn sm"
              onClick={() => setPreview(null)}
              aria-label="미리 보기 닫기"
            >
              <X size={13} />
            </button>
          </div>
          <DrivePreview url={preview} name="드라이브 미리 보기" className="drive-preview" />
        </div>
      )}
      <InboxFiles project={project} onView={view} />
      <FolderFiles project={project} onOpen={openDoc} onView={view} openSignal={folderSignal} />
      {viewer && <FileViewer url={viewer.url} name={viewer.name} onClose={() => setViewer(null)} />}
      {err && <span className="err">{err}</span>}
      {picking && token && (
        <DrivePicker
          token={token}
          startFolder={folderId}
          onClose={() => setPicking(false)}
          onPick={async (picked) => {
            if (
              await run(
                () =>
                  api.addProjectDriveFiles(
                    project.id,
                    picked.map((g) => ({
                      drive_id: g.id,
                      name: g.name,
                      mime_type: g.mimeType,
                      url:
                        g.webViewLink ??
                        `https://drive.google.com/file/d/${g.id}/view`,
                      icon_url: g.iconLink ?? null,
                    })),
                  ),
                `${picked.length}개를 첨부했습니다.`,
              )
            ) {
              setPicking(false);
              reload();
            }
          }}
        />
      )}
    </section>
  );
}

/**
 * 프로젝트 폴더 안 파일 — 서버가 5분마다 회사 계정 드라이브와 맞춘 목록 (구글 로그인 없이 누구나 봄 · 드라이브는 읽기만)
 *  - 폴더 경로 · 고친 사람 · 고친 날 · 이름 찾기
 */
/** 수신방에 자동 정리된 자료 (드라이브에 넣은 것 · 메일 첨부) · 분류별 (대표 지시 2026-11-01) */
const INBOX_KINDS = ["계약서", "견적서", "세금계산서", "도면", "일정표", "사진", "첨부"] as const;
function InboxFiles({ project, onView }: { project: Project; onView: (url: string, name: string) => void }) {
  const { api, version } = useApp();
  const { data } = useAsync(
    () => api.listMailFiles(project.id, project.client_id ?? null),
    [project.id, project.client_id, version],
    [] as MailFile[],
  );
  const [kind, setKind] = useState<string | null>(null);
  const mine = data.filter((f) => f.project_ids.includes(project.id));
  if (!mine.length) return null;
  const kinds = INBOX_KINDS.filter((k) => mine.some((f) => f.kind === k));
  const shown = kind ? mine.filter((f) => f.kind === kind) : mine;
  return (
    <div className="inbox-files">
      <div className="row gap-6 wrap">
        <span className="t-smallb">수신방 자동 정리 {mine.length}</span>
        <button type="button" className={`chip${kind === null ? " active" : ""}`} onClick={() => setKind(null)}>
          전체
        </button>
        {kinds.map((k) => (
          <button key={k} type="button" className={`chip${kind === k ? " active" : ""}`} onClick={() => setKind(k)}>
            {k} {mine.filter((f) => f.kind === k).length}
          </button>
        ))}
      </div>
      <ul className="inbox-list">
        {shown.slice(0, 30).map((f) => (
          <li key={f.id}>
            <button type="button" className="link-btn" onClick={() => onView(f.drive_url, f.name)} title={`${f.vendor} · ${f.kind} · 눌러서 원본 보기`}>
              <FileText size={12} /> <span className="truncate">{f.name}</span>
            </button>
            <span className="t-meta">
              {f.kind} · {f.source === "drive" ? "드라이브" : "메일"} · {f.sent_at ? dateLabel(f.sent_at.slice(0, 10)) : ""}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function FolderFiles({
  project,
  onOpen,
  onView,
  openSignal = 0,
}: {
  project: Project;
  onOpen: (url: string) => void;
  onView: (url: string, name: string) => void;
  /** 위 '프로젝트 폴더' 단추를 누를 때마다 커짐 → 목록을 펼치고 그 자리로 */
  openSignal?: number;
}) {
  const { api, version } = useApp();
  const { data: rows } = useAsync(
    () => api.listDriveIndex(project.id),
    [version, project.id],
    [] as DriveIndexFile[],
  );
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  // 접기 · 펼치기 (대표 지시 2026-10-31 "접을 수 있게, 기본은 접혀 있게")
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!openSignal) return;
    setOpen(true);
    window.setTimeout(() => boxRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }, [openSignal]);
  const words = q.trim().toLowerCase();
  // 파일이 아주 많은 프로젝트는 최근 5,000개만 받아 두고, 찾을 때 서버에서 오래된 파일까지 찾음 (2026-12-27)
  const cut = rows.length > 0 && api.driveIndexCut(project.id);
  const [found, setFound] = useState<{ words: string; rows: DriveIndexFile[]; error?: boolean } | null>(null);
  useEffect(() => {
    if (!cut || !words) return;
    let off = false;
    const t = window.setTimeout(() => {
      api
        .findDriveIndex(project.id, words)
        .then((r) => !off && setFound({ words, rows: r }))
        .catch(() => !off && setFound({ words, rows: [], error: true }));
    }, 300);
    return () => {
      off = true;
      window.clearTimeout(t);
    };
  }, [api, cut, words, project.id, version]);
  if (!rows.length) return null;
  const files = rows.filter((r) => r.mime_type !== FOLDER_MIME);
  const waiting = cut && !!words && found?.words !== words;
  const hit = cut && words && found?.words === words && !found.error
    ? found.rows
    : words
    ? files.filter((r) =>
        `${r.path ?? ""} ${r.name} ${r.modified_by ?? ""}`
          .toLowerCase()
          .includes(words),
      )
    : files;
  const shown = all || words ? hit : hit.slice(0, 30);
  return (
    <div className="col gap-4" ref={boxRef}>
      <div className="row gap-6 drive-index-h">
        <button
          type="button"
          className="t-smallb grow fold-btn"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
        >
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}{" "}
          프로젝트 폴더 파일 {cut ? `최근 ${files.length.toLocaleString("ko-KR")}` : files.length}
          <span className="t-cap">
            {" "}
            · 드라이브와 자동으로 맞춤 (5분마다) · {open ? "접기" : "펼치기"}
          </span>
        </button>
        {open && files.length > 10 && (
          <input
            className="input"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="파일 · 폴더 · 고친 사람 찾기"
            aria-label="폴더 파일 찾기"
          />
        )}
      </div>
      {open && (
        <>
          {cut && (
            <p className="t-cap" role="status">
              {!words
                ? "파일이 많아 최근 것만 보입니다. 오래된 파일은 위 칸에서 찾습니다."
                : waiting
                  ? "오래된 파일까지 찾는 중"
                  : found?.error
                    ? "오래된 파일은 찾지 못했습니다. 최근 파일에서만 찾은 결과입니다."
                    : hit.length >= 300
                      ? "최근에 고친 300개까지 보입니다. 낱말을 더 넣어 좁혀 주세요."
                      : `오래된 파일까지 찾은 결과 ${hit.length}개`}
            </p>
          )}
          <div className="drive-list drive-index">
            {shown.map((f) => (
              <div key={f.id} className="drive-row as-div">
                {f.icon_url ? (
                  <img src={f.icon_url} alt="" width={16} height={16} />
                ) : (
                  <FileText size={16} />
                )}
                <button
                  type="button"
                  className="link-btn drive-name grow"
                  onClick={() => f.url && (f.mime_type === FOLDER_MIME || !previewUrl(f.url) ? onOpen(f.url) : onView(f.url, f.name))}
                  title={`${f.path ? `${f.path}/${f.name}` : f.name} · 눌러서 원본 보기`}
                >
                  {f.path && <span className="t-cap">{f.path} / </span>}
                  {f.name}
                </button>
                <span className="badge outline">{typeLabel(f.mime_type)}</span>
                <span className="t-cap hide-narrow">
                  {f.modified_by ? `${f.modified_by} · ` : ""}
                  {f.modified_at ? dateLabel(f.modified_at.slice(0, 10)) : ""}
                </span>
              </div>
            ))}
            {!shown.length && <Empty>{waiting ? "찾는 중" : "찾는 파일이 없습니다."}</Empty>}
          </div>
          {!all && !words && hit.length > 30 && (
            <button
              type="button"
              className="link-btn t-cap"
              onClick={() => setAll(true)}
            >
              {hit.length - 30}개 더 보기
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** 드라이브에서 고르기 (웹 브라우저 · 구글 로그인): 내 드라이브 · 공유 문서함 · 프로젝트 폴더를 둘러보며 여러 개 선택 */
function DrivePicker({
  token,
  startFolder,
  onClose,
  onPick,
}: {
  token: string;
  startFolder: string | null;
  onClose: () => void;
  onPick: (files: GFile[]) => void;
}) {
  type Loc = { id: string | null; name: string; shared?: boolean };
  const roots: Loc[] = [
    ...(startFolder ? [{ id: startFolder, name: "프로젝트 폴더" }] : []),
    { id: "root", name: "내 드라이브" },
    { id: null, name: "공유 문서함", shared: true },
  ];
  const [trail, setTrail] = useState<Loc[]>([roots[0]]);
  const [items, setItems] = useState<GFile[]>([]);
  const [sel, setSel] = useState<Map<string, GFile>>(new Map());
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const here = trail[trail.length - 1];
  useEffect(() => {
    let off = false;
    setLoading(true);
    setErr("");
    const term = q.trim().replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const query = term
      ? `name contains '${term}' and trashed = false`
      : here.shared
        ? "sharedWithMe and trashed = false"
        : `'${here.id}' in parents and trashed = false`;
    const p = new URLSearchParams({
      q: query,
      pageSize: "200",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
      corpora: "allDrives",
      fields: `files(${FILE_FIELDS})`,
    });
    if (!term && !here.shared) p.set("orderBy", "folder,name");
    driveApi<{ files: GFile[] }>(token, `files?${p}`)
      .then((r) => !off && setItems(r.files ?? []))
      .catch(
        (e) =>
          !off &&
          setErr(e instanceof Error ? e.message : "불러오지 못했습니다."),
      )
      .finally(() => !off && setLoading(false));
    return () => {
      off = true;
    };
  }, [token, here, q]);
  const isFolder = (f: GFile) =>
    f.mimeType === FOLDER_MIME ||
    f.shortcutDetails?.targetMimeType === FOLDER_MIME;
  const toggle = (f: GFile) =>
    setSel((m) => {
      const n = new Map(m);
      if (n.has(f.id)) n.delete(f.id);
      else n.set(f.id, f);
      return n;
    });
  return (
    <Modal
      title="드라이브에서 고르기"
      onClose={onClose}
      wide
      actions={
        <>
          <span className="t-cap grow">
            {sel.size}개 선택 · 폴더도 고를 수 있습니다
          </span>
          <Button kind="ghost" onClick={onClose}>
            취소
          </Button>
          <Button
            disabled={!sel.size}
            onClick={() => onPick([...sel.values()])}
          >
            첨부
          </Button>
        </>
      }
    >
      <div className="row wrap gap-6">
        {roots.map((r) => (
          <button
            key={r.name}
            type="button"
            className={`drive-chip${trail[0].name === r.name && !q ? " on" : ""}`}
            onClick={() => (setQ(""), setTrail([r]))}
          >
            {r.name}
          </button>
        ))}
        <input
          className="input grow"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="파일 이름으로 찾기"
          aria-label="파일 찾기"
        />
      </div>
      {!q && (
        <div className="drive-trail">
          {trail.map((t, i) => (
            <span key={i} className="row" style={{ gap: 2 }}>
              {i > 0 && <ChevronRight size={12} />}
              <button
                type="button"
                className="link-btn"
                disabled={i === trail.length - 1}
                onClick={() => setTrail(trail.slice(0, i + 1))}
              >
                {t.name}
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="drive-list picker">
        {loading && (
          <span className="t-cap" style={{ padding: 10 }}>
            불러오는 중…
          </span>
        )}
        {!loading && !items.length && <Empty>파일이 없습니다.</Empty>}
        {items.map((f) => (
          <div
            key={f.id}
            className={`drive-row as-div${sel.has(f.id) ? " on" : ""}`}
          >
            <input
              type="checkbox"
              checked={sel.has(f.id)}
              onChange={() => toggle(f)}
              aria-label={`${f.name} 선택`}
            />
            {f.iconLink ? (
              <img src={f.iconLink} alt="" width={16} height={16} />
            ) : (
              <Folder size={16} />
            )}
            {isFolder(f) ? (
              <button
                type="button"
                className="link-btn drive-name grow"
                onClick={() => (
                  setQ(""),
                  setTrail((t) => [
                    ...t,
                    { id: f.shortcutDetails?.targetId ?? f.id, name: f.name },
                  ])
                )}
              >
                {f.name} ›
              </button>
            ) : (
              <button
                type="button"
                className="link-btn drive-name grow"
                onClick={() => toggle(f)}
              >
                {f.name}
              </button>
            )}
            <span className="t-meta">{f.modifiedTime?.slice(0, 10) ?? ""}</span>
            <button
              type="button"
              className="icon-btn sm"
              onClick={() => f.webViewLink && openLink(f.webViewLink)}
              aria-label="열어 보기"
            >
              <ExternalLink size={12} />
            </button>
          </div>
        ))}
      </div>
      {err && <span className="err">{err}</span>}
    </Modal>
  );
}

/** 원본 보기: 화면 위에 크게 띄움 · 회사 계정으로 받아 이 창 안에서 바로 보여 줌(구글 로그인 없이 · 2026-11-19 '현재 창에서 볼 수 있게') · 새 창 · 내려받기 */
function FileViewer({ url, name, onClose }: { url: string; name: string; onClose: () => void }) {
  const id = driveIdOf(url);
  const [got, setGot] = useState<DriveBlob | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="file-viewer" role="dialog" aria-label={`${name} 원본 보기`} onClick={onClose}>
      <div className="fv-box" onClick={(e) => e.stopPropagation()}>
        <div className="fv-bar">
          <FileText size={14} />
          <b className="grow truncate">{name}</b>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => openPopup(url)}>
            <ExternalLink size={12} /> 새 창
          </button>
          {id && <OpenInBoard url={url} name={name} />}
          {got ? (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => saveBlob(got)}>
              내려받기
            </button>
          ) : id ? (
            <a className="btn btn-outline btn-sm" href={`https://drive.google.com/uc?export=download&id=${id}`} target="_blank" rel="noreferrer">
              내려받기
            </a>
          ) : null}
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label="닫기" title="닫기 (Esc)">
            <X size={14} />
          </button>
        </div>
        <DrivePreview url={url} name={name} onLoaded={setGot} />
      </div>
    </div>
  );
}
