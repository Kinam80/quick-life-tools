import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties, type FormEvent } from "react";
import "./overlay.css";
import {
  BLUR_LOCK_DELAY_MS,
  PICKER_RETURN_GRACE_MS,
  POST_PICKER_GRACE_MS,
  UPLOAD_LOCK_DEFER_MS,
  createLockGuard,
  isEditableElement,
  shouldLockAfterBlur,
  type LockGuardReason,
} from "./lockGuard";
import {
  DISCONNECTED_NOTE,
  PING_INTERVAL_MS,
  RECONNECT_NOTE,
  isTerminalCloseCode,
  mergeMessages,
  reconnectDelay,
} from "./realtime";
import {
  ACTIVITY_EVENTS,
  INACTIVITY_TICK_MS,
  isInactive,
} from "./inactivity";
import {
  MESSAGE_EXPIRY_CHECK_INTERVAL_MS,
  filterActiveMessages,
  isMessageExpired,
} from "./retention";
import {
  MAX_FILE_BYTES,
  SecretApiError,
  createInvite,
  createRoom,
  deleteFile,
  deleteRoom,
  disablePass,
  enablePass,
  fetchFile,
  fetchMessages,
  fetchPassStatus,
  joinRoom,
  listRooms,
  markRead,
  postMessage,
  redeemInvite,
  revokePassDevice,
  secretWsUrl,
  subscribeToPush,
  uploadFile,
  type GardenPassStatus,
  type OpaqueMessage,
  type ReadState,
  type RoomInfo,
  type RoomSummary,
} from "./api";
import {
  decryptFile,
  decryptMessage,
  deriveRoomKeys,
  encryptFile,
  encryptMessage,
  type AttachmentMeta,
  type RoomKeys,
} from "./crypto";
import { attachmentKind, formatFileSize, guessMime } from "./attachments";
import { convertHeicToJpeg, isHeic } from "./heic";
import {
  formatInviteCode,
  generatePassToken,
  isInviteCodeShape,
  normalizeInviteCode,
  savePassToken,
} from "./pass";
import {
  autoNicknameFor,
  effectiveNickname,
  getDeviceId,
  loadMineOverrides,
  loadSavedNickname,
  saveMineOverrides,
  saveNickname,
  senderCode,
  senderColor,
  senderLabel,
  NICKNAME_MAX,
} from "./identity";

const ROOM_ID_PATTERN = /^[가-힣A-Za-z0-9_.-]{1,24}$/;
const MESSAGE_MAX = 500;
const DEFAULT_SIGNAL = "..";

/** 예약된 타이머를 지웁니다. */
function stopTimer(ref: { current: number | null }) {
  if (ref.current !== null) {
    window.clearTimeout(ref.current);
    ref.current = null;
  }
}

/** 예약된 반복 타이머(인터벌)를 지웁니다. */
function stopInterval(ref: { current: number | null }) {
  if (ref.current !== null) {
    window.clearInterval(ref.current);
    ref.current = null;
  }
}

/** 내 말풍선 이름 — 별칭을 직접 정했으면 "나 · 별칭", 기기 자동 별칭이면 그냥 "나". */
function mineLabel(nickname: string, autoNickname: string): string {
  return nickname && nickname !== autoNickname ? `나 · ${nickname}` : "나";
}

function roomSummaryMeta(room: RoomSummary): string {
  if (!room.expires_at) return "직접 폭파할 때까지";
  const date = new Date(room.expires_at * 1000);
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${date.getMonth() + 1}/${date.getDate()} ${hh}:${mm}까지`;
}

interface OverlayProps {
  onClose: () => void;
}

type Mode = "create" | "join";

interface Session {
  room: RoomInfo;
  authHash: string;
  clientId: string;
  nickname: string;
}

interface ChatMessage {
  id: string;
  clientId: string;
  nickname: string;
  text: string;
  createdAt: number;
  mine: boolean;
  locked?: boolean;
  /** 이 메시지까지 읽은 참여자 client_id 목록 (서버가 계산) */
  readBy: string[];
  /** 첨부(사진·음악·파일) 메타 — 암호문 안에서 복호화된 값 */
  attachment?: AttachmentMeta;
}

/** 업로드 중인 파일 한 개의 진행 상태 */
interface PendingUpload {
  name: string;
  size: number;
  stage: "encrypting" | "uploading" | "sending" | "error";
  /** 업로드 진행률 0~1 (모르면 null) */
  progress: number | null;
  error: string;
}

/** 복호화된 첨부의 미리보기 상태(파일 id 별) */
interface AttachmentView {
  status: "loading" | "ready" | "error";
  url?: string;
  error?: string;
  /** HEIC → JPEG 미리보기 변환에 실패해 인라인 표시를 못 할 때의 안내 */
  note?: string;
  /** true 면 사진이지만 미리보기 없이 다운로드 안내만 보여 준다(HEIC 변환 실패) */
  fallback?: boolean;
}

interface BlobEntry {
  /** 미리보기용 URL — HEIC 사진은 JPEG 로 바꾼 URL */
  url: string;
  /** 복호화한 원본 바이트 */
  bytes: Uint8Array<ArrayBuffer>;
  /** 원본 파일 다운로드용 URL(HEIC 를 JPEG 로 바꿔 보여 줄 때는 원본 .heic 로 저장) */
  downloadUrl?: string;
}

function uploadStageText(pending: PendingUpload): string {
  switch (pending.stage) {
    case "encrypting":
      return "암호화 중…";
    case "uploading":
      return pending.progress === null
        ? "전송 중…"
        : `전송 중 ${Math.round(pending.progress * 100)}%`;
    case "sending":
      return "메시지 전달 중…";
    default:
      return "전송 실패";
  }
}

function formatTime(ts: number): string {
  const date = new Date(ts * 1000);
  const now = new Date();
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  if (date.toDateString() === now.toDateString()) return `${hh}:${mm}`;
  return `${date.getMonth() + 1}/${date.getDate()} ${hh}:${mm}`;
}

/** 복호화된 첨부 미리보기(blob URL)를 해제합니다. */
function releaseBlobEntry(entry: BlobEntry) {
  try {
    URL.revokeObjectURL(entry.url);
  } catch {
    /* 이미 해제됨 */
  }
  if (entry.downloadUrl && entry.downloadUrl !== entry.url) {
    try {
      URL.revokeObjectURL(entry.downloadUrl);
    } catch {
      /* 이미 해제됨 */
    }
  }
}

function expiryLabel(room: RoomInfo): string {
  if (!room.expires_at) return "직접 폭파할 때까지 유지";
  const date = new Date(room.expires_at * 1000);
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${date.getMonth() + 1}/${date.getDate()} ${hh}:${mm} 자동 삭제`;
}

async function openMessage(
  raw: OpaqueMessage,
  key: CryptoKey,
  myClientId: string,
): Promise<ChatMessage> {
  const readBy = Array.isArray(raw.read_by)
    ? raw.read_by.filter((id): id is string => typeof id === "string")
    : [];
  const opened = await decryptMessage(key, raw.ciphertext, raw.iv);
  if (!opened) {
    return {
      id: raw.id,
      clientId: raw.client_id,
      nickname: "",
      text: "🔒 복호화할 수 없는 메시지",
      createdAt: raw.created_at,
      mine: raw.client_id === myClientId,
      locked: true,
      readBy,
    };
  }
  const message: ChatMessage = {
    id: raw.id,
    clientId: raw.client_id,
    nickname: opened.nickname.trim(),
    text: opened.text,
    createdAt: raw.created_at,
    mine: raw.client_id === myClientId,
    readBy,
  };
  if (opened.attachment) message.attachment = opened.attachment;
  return message;
}

export default function Overlay({ onClose }: OverlayProps) {
  const [mode, setMode] = useState<Mode>("create");
  // 이 브라우저(기기)에 고정된 익명 식별자 — 방을 나갔다 다시 들어와도 같은 값이라
  // 내가 보낸 메시지가 다시 들어와도 '나'로 남습니다. (예전에는 입장할 때마다 새로 만들었음)
  const [deviceId] = useState(() => getDeviceId());
  const autoNickname = autoNicknameFor(deviceId);

  // 방 만들기
  const [newRoomId, setNewRoomId] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [signal, setSignal] = useState(DEFAULT_SIGNAL);
  const [autoDelete, setAutoDelete] = useState(true);
  const [newNickname, setNewNickname] = useState(() => loadSavedNickname());

  // 방 입장 — 활성 방 목록에서 방을 누르면 비밀번호만 넣고 바로 들어갑니다.
  const [joinRoomId, setJoinRoomId] = useState("");
  const [joinPassword, setJoinPassword] = useState("");
  const [joinNickname, setJoinNickname] = useState(() => loadSavedNickname());
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [roomsStatus, setRoomsStatus] = useState<"loading" | "ready" | "error">("loading");
  const [manualRoom, setManualRoom] = useState(false);
  const [pickTick, setPickTick] = useState(0);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const modeTouchedRef = useRef(false);
  const autoSwitchedRef = useRef(false);

  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  // 입장한 방
  const [session, setSession] = useState<Session | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [connected, setConnected] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [pushNote, setPushNote] = useState("");
  const [confirmStep, setConfirmStep] = useState<0 | 1 | 2>(0);
  const [deleting, setDeleting] = useState(false);
  // 이 브라우저에서 "내 글"로 직접 표시한 옛 메시지 id (방별 · localStorage 저장)
  const [mineOverrides, setMineOverrides] = useState<Set<string>>(() => new Set());

  // 첨부 파일 — 업로드 진행 상태 / 복호화된 미리보기(blob URL) / 사진 크게 보기
  const [pending, setPending] = useState<PendingUpload | null>(null);
  const [attachmentViews, setAttachmentViews] = useState<Record<string, AttachmentView>>({});
  const [lightbox, setLightbox] = useState<AttachmentMeta | null>(null);
  // HEIC 사진을 변환하지 못해 원본 그대로 올렸을 때의 안내
  const [attachNotice, setAttachNotice] = useState("");

  // 출입증(기기 인증) — 방 안 관리 패널과 입장 화면의 초대 코드 입력
  const [passPanelOpen, setPassPanelOpen] = useState(false);
  const [passStatus, setPassStatus] = useState<GardenPassStatus | null>(null);
  const [passBusy, setPassBusy] = useState(false);
  const [passNote, setPassNote] = useState("");
  const [passDisableConfirm, setPassDisableConfirm] = useState(false);
  const [inviteTtl, setInviteTtl] = useState<1 | 24>(24);
  const [inviteCode, setInviteCode] = useState("");
  const [inviteCopied, setInviteCopied] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteInput, setInviteInput] = useState("");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteNote, setInviteNote] = useState("");
  const [inviteError, setInviteError] = useState("");

  // 메모리에서 지워야 하는 것들(숨기기·탭 전환·언마운트 때 비웁니다)
  const socketRef = useRef<WebSocket | null>(null);
  const keyRef = useRef<CryptoKey | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const draftRef = useRef("");
  // 첨부 파일 업로드·복호화 캐시(파일 id → blob URL) — URL.revokeObjectURL 로 정리합니다
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadQueueRef = useRef<File[]>([]);
  const uploadBusyRef = useRef(false);
  const uploadFailedRef = useRef(false);
  const uploadGenRef = useRef(0);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const blobsRef = useRef<Map<string, BlobEntry>>(new Map());
  const loadsRef = useRef<Map<string, Promise<BlobEntry | null>>>(new Map());
  // 자동 잠금 유예 — 파일 선택창·다운로드를 여는 동안의 hidden/blur/pagehide 를 무시합니다.
  const lockGuardRef = useRef(createLockGuard());
  const pickerReturnTimerRef = useRef<number | null>(null);
  const pendingLockTimerRef = useRef<number | null>(null);
  // window blur 뒤 진짜 이탈인지 확인하는 지연 타이머
  const blurLockTimerRef = useRef<number | null>(null);
  // 마지막 사용자 조작 시각 — 방을 막 누른 직후의 가짜 blur 를 거르는 데 씁니다
  const lastInteractionRef = useRef(0);
  // 5분 무활동 자동 잠금 — 마지막 사용자 입력(터치·클릭·마우스·키·스크롤 등) 시각과 확인 타이머
  const lastActivityRef = useRef(Date.now());
  const inactivityTimerRef = useRef<number | null>(null);
  // 12시간 지난 메시지 자동 제거 — 가든이 열려 있는 동안 1분마다 확인하는 타이머
  const expiryTimerRef = useRef<number | null>(null);
  // 12시간 지난 메시지 정리 함수 참조 — 자동 잠금 이벤트 효과보다 아래에서 정의되므로 ref 로 전달
  const pruneExpiredRef = useRef<() => void>(() => {});
  // 실시간 연결 유지(핑)·자동 재연결 예약 타이머와 즉시 재연결 함수
  const pingTimerRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectNowRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [messages]);

  /** 복호화된 첨부 미리보기(blob URL)와 업로드 중 상태를 모두 비웁니다. */
  const clearAttachmentCache = useCallback(() => {
    for (const entry of blobsRef.current.values()) {
      try {
        URL.revokeObjectURL(entry.url);
      } catch {
        /* 이미 해제됨 */
      }
      if (entry.downloadUrl && entry.downloadUrl !== entry.url) {
        try {
          URL.revokeObjectURL(entry.downloadUrl);
        } catch {
          /* 이미 해제됨 */
        }
      }
    }
    blobsRef.current.clear();
    loadsRef.current.clear();
    setAttachmentViews({});
    setLightbox(null);
  }, []);

  /** 잠금 유예 상태와 예약 타이머를 모두 되돌립니다. */
  const resetLockGuard = useCallback(() => {
    lockGuardRef.current.reset();
    stopTimer(pickerReturnTimerRef);
    stopTimer(pendingLockTimerRef);
    stopTimer(blurLockTimerRef);
  }, []);

  /** 연결 유지 핑·자동 재연결 예약 타이머를 모두 멈춥니다. */
  const stopRealtimeTimers = useCallback(() => {
    stopInterval(pingTimerRef);
    stopTimer(reconnectTimerRef);
  }, []);

  /** WebSocket 닫고 평문 메시지·파생 키·세션 참조·첨부 미리보기를 모두 비웁니다. */
  const wipeSecrets = useCallback(() => {
    stopRealtimeTimers();
    stopInterval(expiryTimerRef);
    reconnectNowRef.current = null;
    const socket = socketRef.current;
    socketRef.current = null;
    if (socket) {
      try {
        socket.onmessage = null;
        socket.onclose = null;
        socket.onerror = null;
        socket.onopen = null;
        socket.close();
      } catch {
        /* 이미 닫힘 */
      }
    }
    // 진행 중인 첨부 업로드를 멈추고 대기열·미리보기(blob URL)를 정리합니다.
    uploadGenRef.current += 1;
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;
    uploadQueueRef.current = [];
    uploadFailedRef.current = false;
    resetLockGuard();
    setPending(null);
    clearAttachmentCache();
    // 평문 배열을 비우고 참조를 끊습니다. (파생 CryptoKey 도 참조를 끊어 GC 대상으로)
    if (messagesRef.current.length > 0) messagesRef.current.length = 0;
    messagesRef.current = [];
    keyRef.current = null;
    sessionRef.current = null;
    setMessages([]);
    setDraft("");
    setSession(null);
    setConnected(false);
    setStatusNote("");
    setPushNote("");
    setConfirmStep(0);
    setMineOverrides(new Set());
    // 출입증 패널·초대 코드 표시도 화면에서 지운다(저장해 둔 기기 출입증 토큰은 남긴다)
    setPassPanelOpen(false);
    setPassStatus(null);
    setPassBusy(false);
    setPassNote("");
    setPassDisableConfirm(false);
    setInviteCode("");
    setInviteCopied(false);
    setAttachNotice("");
  }, [clearAttachmentCache, resetLockGuard, stopRealtimeTimers]);

  /** [계산기로 숨기기]·ESC·탭 전환 — 즉시 숨기고 계산기 표시를 0 으로 되돌립니다. */
  const hideToCalculator = useCallback(() => {
    wipeSecrets();
    onClose();
  }, [onClose, wipeSecrets]);

  /** 업로드 중 지연 확인용 예약 잠금을 취소합니다. */
  const clearPendingLock = useCallback(() => {
    stopTimer(pendingLockTimerRef);
  }, []);

  /**
   * hidden·blur·pagehide 가 들어왔을 때 자동 잠금을 할지 결정합니다.
   * - 파일 선택창이 열려 있거나 다운로드·선택 직후의 짧은 유예 중이면 유지
   * - 업로드 중이면 순간적인 깜빡임을 버티고, 진짜로 화면이 숨겨진 채 이어지면 잠금
   * - 그 밖의 일반 백그라운드 전환(홈 버튼·앱 전환)은 즉시 잠금
   */
  const requestAutoLock = useCallback(
    (reason: LockGuardReason = "visibility") => {
      const guard = lockGuardRef.current;
      if (guard.shouldSuppressLock(Date.now())) return;
      if (reason !== "pagehide" && uploadBusyRef.current) {
        if (pendingLockTimerRef.current === null) {
          pendingLockTimerRef.current = window.setTimeout(() => {
            pendingLockTimerRef.current = null;
            if (
              document.visibilityState === "hidden" &&
              !lockGuardRef.current.isGuarded(Date.now())
            ) {
              hideToCalculator();
            }
          }, UPLOAD_LOCK_DEFER_MS);
        }
        return;
      }
      hideToCalculator();
    },
    [hideToCalculator],
  );

  /** 화면이 다시 보일 때 — 파일 선택창에서 돌아왔으면 복귀 유예를 예약합니다. */
  const handleReturnFromPicker = useCallback(() => {
    const guard = lockGuardRef.current;
    if (!guard.noteVisible(Date.now())) return;
    stopTimer(pickerReturnTimerRef);
    pickerReturnTimerRef.current = window.setTimeout(() => {
      pickerReturnTimerRef.current = null;
      const current = lockGuardRef.current;
      if (current.isPickerOpen(Date.now())) current.releasePicker(Date.now(), 0);
    }, PICKER_RETURN_GRACE_MS);
  }, []);

  // ESC 키 · 탭/앱 전환(visibilitychange·blur·pagehide) 시 자동 잠금 (파일 선택·다운로드 유예 중 제외)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        hideToCalculator();
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        stopTimer(blurLockTimerRef);
        requestAutoLock("visibility");
        return;
      }
      // 5분 넘게 입력 없이 돌아왔으면(모바일 절전·백그라운드에서 타이머가 멈춰 있었어도)
      // 화면이 다시 보이자마자 계산기로 잠급니다 — Date.now() 기준이라 정확합니다.
      if (isInactive(Date.now(), lastActivityRef.current)) {
        stopInterval(inactivityTimerRef);
        hideToCalculator();
        return;
      }
      clearPendingLock();
      stopTimer(blurLockTimerRef);
      handleReturnFromPicker();
      // 돌아온 동안 12시간이 지난 메시지가 있으면 바로 정리합니다.
      pruneExpiredRef.current();
      // 화면이 다시 보일 때 세션은 살아 있는데 소켓이 끊겨 있으면 바로 다시 연결합니다.
      reconnectNowRef.current?.();
    };
    // window blur 는 바로 잠그지 않습니다. 모바일에서 방을 누르거나 입력칸에 포커스가 갈 때
    // (소프트 키보드·화면 전환) 문서가 아직 visible 인데 blur 가 튀어 나와, 방을 누르자마자
    // 계산기로 튕기는 일이 있었습니다. 잠시 뒤에도 진짜로 이탈한 상태인지 확인합니다.
    const onBlur = () => {
      stopTimer(blurLockTimerRef);
      blurLockTimerRef.current = window.setTimeout(() => {
        blurLockTimerRef.current = null;
        if (sessionRef.current === null) return;
        const visible = document.visibilityState !== "hidden";
        const sinceInteractionMs = Date.now() - lastInteractionRef.current;
        const lock = shouldLockAfterBlur({
          visibilityState: document.visibilityState,
          hasFocus: document.hasFocus(),
          editing: isEditableElement(document.activeElement),
          sinceInteractionMs,
        });
        if (!lock) return;
        requestAutoLock(visible ? "blur" : "visibility");
      }, BLUR_LOCK_DELAY_MS);
    };
    const onPageHide = () => {
      stopTimer(blurLockTimerRef);
      requestAutoLock("pagehide");
    };
    const onFocus = () => {
      if (isInactive(Date.now(), lastActivityRef.current)) {
        stopInterval(inactivityTimerRef);
        hideToCalculator();
        return;
      }
      clearPendingLock();
      stopTimer(blurLockTimerRef);
      handleReturnFromPicker();
      pruneExpiredRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [clearPendingLock, handleReturnFromPicker, hideToCalculator, requestAutoLock]);

  // 방·입력칸을 막 누른 직후의 blur(가짜 이탈)를 거르기 위해 마지막 사용자 조작 시각을 기록합니다.
  useEffect(() => {
    const markInteraction = () => {
      lastInteractionRef.current = Date.now();
    };
    window.addEventListener("pointerdown", markInteraction, true);
    window.addEventListener("touchstart", markInteraction, true);
    window.addEventListener("focusin", markInteraction, true);
    return () => {
      window.removeEventListener("pointerdown", markInteraction, true);
      window.removeEventListener("touchstart", markInteraction, true);
      window.removeEventListener("focusin", markInteraction, true);
    };
  }, []);

  // 5분(300,000ms) 무활동 자동 잠금 — 터치·클릭·마우스 이동/다운·키 입력·스크롤 등 어떤
  // 사용자 입력이든 마지막 입력 시각을 갱신하고, 5분 동안 입력이 없으면 세션·메모리 상태를
  // 안전하게 비우고 계산기 화면으로 자동 복귀합니다. 타이머가 백그라운드에서 늦게 울리거나
  // 멈춰 있어도 Date.now() 기준으로 판정하기 때문에 시각만 지났으면 정확히 잠깁니다.
  useEffect(() => {
    let disposed = false;
    const markActivity = () => {
      lastActivityRef.current = Date.now();
    };
    for (const type of ACTIVITY_EVENTS) {
      window.addEventListener(type, markActivity, { capture: true, passive: true });
    }
    stopInterval(inactivityTimerRef);
    inactivityTimerRef.current = window.setInterval(() => {
      if (disposed) return;
      if (!isInactive(Date.now(), lastActivityRef.current)) return;
      stopInterval(inactivityTimerRef);
      hideToCalculator();
    }, INACTIVITY_TICK_MS);
    return () => {
      disposed = true;
      stopInterval(inactivityTimerRef);
      for (const type of ACTIVITY_EVENTS) {
        window.removeEventListener(type, markActivity, true);
      }
    };
  }, [hideToCalculator]);

  // 네트워크가 돌아오면 세션이 살아 있는 한 끊겨 있던 소켓을 바로 다시 연결합니다.
  useEffect(() => {
    const onOnline = () => reconnectNowRef.current?.();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  // 언마운트 때도 흔적을 남기지 않음
  useEffect(() => {
    return () => {
      stopRealtimeTimers();
      stopInterval(expiryTimerRef);
      stopInterval(inactivityTimerRef);
      reconnectNowRef.current = null;
      const socket = socketRef.current;
      socketRef.current = null;
      if (socket) {
        try {
          socket.onopen = null;
          socket.onmessage = null;
          socket.onclose = null;
          socket.onerror = null;
          socket.close();
        } catch {
          /* 이미 닫힘 */
        }
      }
      if (messagesRef.current.length > 0) messagesRef.current.length = 0;
      messagesRef.current = [];
      // 복호화된 첨부 preview(blob URL)도 메모리에서 해제합니다.
      for (const entry of blobsRef.current.values()) {
        try {
          URL.revokeObjectURL(entry.url);
        } catch {
          /* 이미 해제됨 */
        }
        if (entry.downloadUrl && entry.downloadUrl !== entry.url) {
          try {
            URL.revokeObjectURL(entry.downloadUrl);
          } catch {
            /* 이미 해제됨 */
          }
        }
      }
      blobsRef.current.clear();
      loadsRef.current.clear();
      lockGuardRef.current.reset();
      stopTimer(pickerReturnTimerRef);
      stopTimer(pendingLockTimerRef);
      stopTimer(blurLockTimerRef);
      keyRef.current = null;
      sessionRef.current = null;
    };
  }, [stopRealtimeTimers]);

  /** 활성 방 목록(이름·시각만)을 불러옵니다. 마음이 바뀌어 목록이 있으면 입장 탭을 먼저 보여 줍니다. */
  const refreshRooms = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) setRoomsStatus("loading");
    try {
      const response = await listRooms();
      setRooms(response.rooms);
      setRoomsStatus("ready");
      if (!autoSwitchedRef.current && !modeTouchedRef.current && response.rooms.length > 0) {
        autoSwitchedRef.current = true;
        setMode("join");
      }
    } catch {
      setRoomsStatus((previous) => (previous === "ready" ? "ready" : "error"));
    }
  }, []);

  useEffect(() => {
    void refreshRooms();
  }, [refreshRooms]);

  // 방 입장 탭을 볼 때마다 목록을 조용히 새로고침(다른 기기에서 만든 방·폭파 반영)
  useEffect(() => {
    if (mode !== "join" || session) return;
    void refreshRooms({ silent: true });
  }, [mode, session, refreshRooms]);

  // 방 목록에서 사라진 방(폭파·자동 만료)을 골라 둔 채로 두지 않습니다.
  // (목록이 비었거나 직접 입력 중일 때는 칩을 쓰지 않으므로 건드리지 않습니다.)
  useEffect(() => {
    if (roomsStatus !== "ready" || rooms.length === 0 || manualRoom || !joinRoomId) return;
    if (!rooms.some((room) => room.room_id === joinRoomId)) setJoinRoomId("");
  }, [rooms, roomsStatus, manualRoom, joinRoomId]);

  // 방을 누르면 바로 비밀번호 칸으로 포커스 — 방 클릭 → 비밀번호 → 입장
  useEffect(() => {
    if (pickTick === 0) return;
    passwordRef.current?.focus();
  }, [pickTick]);

  const handlePickRoom = (roomId: string) => {
    setJoinRoomId(roomId);
    setManualRoom(false);
    setFormError("");
    setPickTick((tick) => tick + 1);
  };

  const appendMessage = useCallback((message: ChatMessage) => {
    setMessages((previous) => {
      if (previous.some((item) => item.id === message.id)) return previous;
      return [...previous, message];
    });
  }, []);

  /**
   * 화면 상태에서 메시지를 걸러 내고, 사라진 메시지의 첨부 미리보기(blob URL)도 함께 해제합니다.
   * (서버의 12시간 자동 삭제·방 폭파·`messages_expired` 알림이 모두 이 함수를 씁니다.)
   */
  const dropMessages = useCallback((shouldDrop: (message: ChatMessage) => boolean) => {
    const previous = messagesRef.current;
    if (previous.length === 0) return;
    const removed = previous.filter(shouldDrop);
    if (removed.length === 0) return;
    const droppedIds = new Set(removed.map((message) => message.id));
    const kept = previous.filter((message) => !droppedIds.has(message.id));
    const droppedFiles = new Set<string>();
    for (const message of removed) {
      const att = message.attachment;
      if (!att) continue;
      droppedFiles.add(att.fileId);
      const entry = blobsRef.current.get(att.fileId);
      if (entry) {
        releaseBlobEntry(entry);
        blobsRef.current.delete(att.fileId);
      }
      loadsRef.current.delete(att.fileId);
    }
    messagesRef.current = kept;
    setMessages(kept);
    if (droppedFiles.size > 0) {
      setAttachmentViews((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const fileId of droppedFiles) {
          if (fileId in next) {
            delete next[fileId];
            changed = true;
          }
        }
        return changed ? next : prev;
      });
      setLightbox((prev) => (prev && droppedFiles.has(prev.fileId) ? null : prev));
    }
  }, []);

  /** 작성 시각 기준 12시간이 지난 메시지를 화면 상태에서 제거합니다(새로고침 없이 차례로 삭제). */
  const pruneExpiredMessages = useCallback(() => {
    if (messagesRef.current.length === 0) return;
    const nowMs = Date.now();
    if (!messagesRef.current.some((message) => isMessageExpired(message.createdAt, nowMs))) return;
    dropMessages((message) => isMessageExpired(message.createdAt, nowMs));
  }, [dropMessages]);

  /** 서버가 알려 온 삭제된 메시지 id 들을 화면 상태에서 제거합니다. */
  const removeMessagesByIds = useCallback(
    (ids: readonly string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      dropMessages((message) => idSet.has(message.id));
    },
    [dropMessages],
  );

  // 자동 잠금 이벤트 효과(visibilitychange·focus)가 부르는 정리 함수를 최신 것으로 유지합니다.
  useEffect(() => {
    pruneExpiredRef.current = pruneExpiredMessages;
  }, [pruneExpiredMessages]);

  // 가든이 열려 있는 동안 1분마다 확인 — 작성 시각 기준 12시간이 지난 메시지를 새로고침 없이
  // 화면 상태에서 차례대로 제거합니다(사라지는 메시지의 첨부 미리보기 blob URL 도 함께 해제).
  useEffect(() => {
    if (!session) return;
    pruneExpiredMessages();
    stopInterval(expiryTimerRef);
    expiryTimerRef.current = window.setInterval(() => {
      pruneExpiredMessages();
    }, MESSAGE_EXPIRY_CHECK_INTERVAL_MS);
    return () => {
      stopInterval(expiryTimerRef);
    };
  }, [session, pruneExpiredMessages]);

  /** 서버가 돌려준 읽음 상태(read_by: 메시지 id → 읽은 사람 목록)를 화면 메시지에 반영합니다. */
  const applyReadState = useCallback((state: Partial<ReadState> | null | undefined) => {
    const map = state?.read_by;
    if (!map || typeof map !== "object") return;
    setMessages((previous) => {
      let changed = false;
      const next = previous.map((message) => {
        const readers = map[message.id];
        if (!Array.isArray(readers)) return message;
        const readBy = readers.filter((id): id is string => typeof id === "string");
        const same =
          readBy.length === message.readBy.length &&
          readBy.every((id, index) => id === message.readBy[index]);
        if (same) return message;
        changed = true;
        return { ...message, readBy };
      });
      return changed ? next : previous;
    });
  }, []);

  /** 이 참여자가 방금 확인한 메시지까지 읽었다고 서버에 알립니다. */
  const sendRead = useCallback(
    (current: Session, messageId: string) => {
      if (!messageId) return;
      void markRead(current.room.room_id, {
        auth_hash: current.authHash,
        client_id: current.clientId,
        message_id: messageId,
      })
        .then((state) => {
          if (sessionRef.current === current) applyReadState(state);
        })
        .catch(() => {
          /* 읽음 표시는 실패해도 채팅·암호화에는 영향 없음 */
        });
    },
    [applyReadState],
  );

  const openSocket = useCallback(
    (current: Session, key: CryptoKey) => {
      // 이전 연결·예약된 핑/재연결 타이머를 모두 정리합니다.
      stopRealtimeTimers();
      const previous = socketRef.current;
      socketRef.current = null;
      if (previous) {
        try {
          previous.onopen = null;
          previous.onmessage = null;
          previous.onclose = null;
          previous.onerror = null;
          previous.close();
        } catch {
          /* noop */
        }
      }

      let attempt = 0;
      let roomDeleted = false;

      /** 다시 연결해도 소용없는 상태인가? */
      const stillAlive = () => sessionRef.current === current && keyRef.current === key && !roomDeleted;

      /** 다시 받아온 전체 메시지를 지금 화면과 id 기준으로 합칩니다(중복 제거 · 시간순). */
      const syncMissedMessages = async (socket: WebSocket) => {
        try {
          const response = await fetchMessages(current.room.room_id, current.authHash);
          if (socketRef.current !== socket || !stillAlive()) return;
          const opened = await Promise.all(
            response.messages.map((raw) => openMessage(raw, key, current.clientId)),
          );
          if (socketRef.current !== socket || !stillAlive()) return;
          const known = new Set(messagesRef.current.map((item) => item.id));
          const freshPeer = opened.filter(
            (item) => !known.has(item.id) && item.clientId !== current.clientId,
          );
          const merged = mergeMessages(messagesRef.current, opened);
          messagesRef.current = merged;
          setMessages(merged);
          // 따라잡는 사이 12시간이 지난 메시지가 있으면 화면·첨부 캐시에서 정리합니다.
          pruneExpiredRef.current();
          // 다시 연결되는 사이 새로 도착한 상대 메시지까지 읽음 처리합니다.
          if (freshPeer.length > 0) {
            const latest = freshPeer.reduce((a, b) => (b.createdAt >= a.createdAt ? b : a));
            sendRead(current, latest.id);
          }
        } catch (error) {
          if (socketRef.current !== socket || !stillAlive()) return;
          if (error instanceof SecretApiError && (error.status === 403 || error.status === 404)) {
            // 그사이 방이 폭파·만료됐거나 인증이 풀렸습니다 — 다시 연결해도 소용없습니다.
            stopReconnectForGoneRoom(error.status, socket);
          }
          /* 그 밖의 오류(네트워크) — 다음 재연결 때 다시 시도합니다 (입장 시 불러온 메시지는 그대로) */
        }
      };

      /** 방이 사라졌을 때(404) · 인증이 풀렸을 때(403) 다시 연결을 멈춥니다. */
      const stopReconnectForGoneRoom = (status: number, socket: WebSocket | null) => {
        if (!stillAlive()) return;
        roomDeleted = true; // 반복 재연결·즉시 재연결을 막는 표시
        stopTimer(reconnectTimerRef);
        stopInterval(pingTimerRef);
        setConnected(false);
        setStatusNote(status === 404 ? "방이 사라졌어요." : DISCONNECTED_NOTE);
        if (socket && socketRef.current === socket) {
          try {
            socket.close();
          } catch {
            /* 이미 닫힘 */
          }
        }
      };

      const scheduleReconnect = () => {
        if (!stillAlive() || reconnectTimerRef.current !== null) return;
        const delay = reconnectDelay(attempt);
        attempt += 1;
        reconnectTimerRef.current = window.setTimeout(() => {
          reconnectTimerRef.current = null;
          connect(true);
        }, delay);
      };

      /**
       * 다시 연결한 소켓이 열리지도 못하고 닫혔을 때(네트워크 문제인지, 방이 사라졌는지):
       * 브라우저는 핸드셰이크 거절(4403·4404)을 1006 으로 알려 주므로, 방 상태를 한 번 확인해
       * 방이 정말 없으면 반복 재연결을 멈추고, 살아 있으면 계속 다시 연결합니다.
       */
      const probeAndReconnect = async (socket: WebSocket) => {
        if (socketRef.current !== socket || !stillAlive()) return;
        try {
          await fetchMessages(current.room.room_id, current.authHash);
        } catch (error) {
          if (socketRef.current !== socket || !stillAlive()) return;
          if (error instanceof SecretApiError && (error.status === 403 || error.status === 404)) {
            stopReconnectForGoneRoom(error.status, null);
            return;
          }
        }
        if (socketRef.current !== socket || !stillAlive()) return;
        scheduleReconnect();
      };

      const connect = (isReconnect: boolean) => {
        if (!stillAlive()) return;
        let socket: WebSocket;
        try {
          socket = new WebSocket(secretWsUrl(current.room.room_id, current.authHash, current.clientId));
        } catch {
          setStatusNote("실시간 연결을 만들지 못했어요.");
          return;
        }
        socketRef.current = socket;
        let isOpen = false;
        let openedOnce = false;

        // 방 폭파로 닫힌 연결이면 뒤따라 오는 onclose 가 폭파 안내를 덮어쓰지 않게 합니다.
        socket.onopen = () => {
          if (socketRef.current !== socket) return;
          isOpen = true;
          openedOnce = true;
          attempt = 0;
          setConnected(true);
          if (isReconnect) {
            setStatusNote("");
            void syncMissedMessages(socket);
          }
          // Cloudflare Tunnel 이 유휴 WebSocket 을 ~100초 뒤 끊지 않도록 25초마다 핑을 보냅니다.
          stopInterval(pingTimerRef);
          pingTimerRef.current = window.setInterval(() => {
            if (!isOpen || socketRef.current !== socket) return;
            try {
              socket.send("ping");
            } catch {
              /* 닫힌 소켓 — onclose 가 다시 연결을 맡습니다 */
            }
          }, PING_INTERVAL_MS);
        };
        socket.onclose = (event: CloseEvent) => {
          isOpen = false;
          if (socketRef.current !== socket) return;
          stopInterval(pingTimerRef);
          setConnected(false);
          if (roomDeleted || !stillAlive()) return;
          if (isTerminalCloseCode(event?.code)) {
            // 방 인증 실패(4403)·방 없음(4404)·폭파(4004) — 다시 연결해도 소용없음
            setStatusNote(DISCONNECTED_NOTE);
            return;
          }
          setStatusNote(RECONNECT_NOTE);
          if (isReconnect && !openedOnce) {
            void probeAndReconnect(socket);
            return;
          }
          scheduleReconnect();
        };
        socket.onerror = () => {
          /* onclose 가 뒤따라 상태를 정리합니다 */
        };
        socket.onmessage = (event) => {
          if (socketRef.current !== socket) return;
          let data: unknown;
          try {
            data = JSON.parse(String(event.data));
          } catch {
            return;
          }
          if (!data || typeof data !== "object") return;
          const record = data as {
            type?: unknown;
            message?: unknown;
            reads?: unknown;
            read_by?: unknown;
            ids?: unknown;
          };
          if (record.type === "pong") {
            /* 핑에 대한 연결 유지 응답 — 조용히 무시합니다 */
            return;
          }
          if (record.type === "message" && record.message) {
            const incoming = record.message as OpaqueMessage;
            void openMessage(incoming, key, current.clientId).then((message) => {
              if (socketRef.current === socket) appendMessage(message);
            });
            // 상대가 보낸 새 메시지를 화면에서 봤으니 읽음으로 알립니다(내 메아리는 제외).
            if (incoming.client_id && incoming.client_id !== current.clientId) {
              sendRead(current, incoming.id);
            }
          } else if (record.type === "read") {
            applyReadState({ read_by: (record.read_by ?? {}) as Record<string, string[]> });
          } else if (record.type === "messages_expired") {
            // 서버의 12시간 자동 삭제(백그라운드 정리)가 지난 메시지를 지우면 화면에서도 바로 사라집니다.
            const ids = Array.isArray(record.ids)
              ? record.ids.filter((id): id is string => typeof id === "string")
              : [];
            removeMessagesByIds(ids);
          } else if (record.type === "room_deleted") {
            roomDeleted = true;
            stopInterval(pingTimerRef);
            stopTimer(reconnectTimerRef);
            if (messagesRef.current.length > 0) messagesRef.current.length = 0;
            messagesRef.current = [];
            clearAttachmentCache();
            setMessages([]);
            setConnected(false);
            setStatusNote("방이 폭파되었어요. 대화가 모두 삭제되었습니다.");
          }
        };
      };

      // 화면이 다시 보이거나(visibilitychange visible) 네트워크가 돌아올 때 — 끊긴 소켓이면 예약을 건너뛰고 바로 다시 연결합니다.
      const reconnectNow = () => {
        if (!stillAlive()) return;
        const existing = socketRef.current;
        if (existing && (existing.readyState === 0 || existing.readyState === 1)) return;
        stopTimer(reconnectTimerRef);
        connect(true);
      };
      reconnectNowRef.current = reconnectNow;

      connect(false);
    },
    [
      appendMessage,
      applyReadState,
      clearAttachmentCache,
      removeMessagesByIds,
      sendRead,
      stopRealtimeTimers,
    ],
  );

  const enterRoom = useCallback(
    async (room: RoomInfo, keys: RoomKeys, nickname: string) => {
      // 기기 고정 식별자 — 재입장해도 같은 값이라 내가 보낸 옛 메시지의 client_id 와 맞아
      // 다시 들어와도 '나' 말풍선으로 남습니다.
      const clientId = deviceId;
      const current: Session = {
        room,
        authHash: keys.authHash,
        clientId,
        nickname,
      };
      keyRef.current = keys.key;
      sessionRef.current = current;
      setSession(current);
      clearAttachmentCache();
      uploadGenRef.current += 1;
      uploadAbortRef.current = null;
      uploadQueueRef.current = [];
      uploadFailedRef.current = false;
      setPending(null);
      setMineOverrides(new Set(loadMineOverrides(room.room_id)));
      setFormError("");
      setStatusNote("");
      setPushNote("");
      setConfirmStep(0);
      setConnected(false);
      setAttachNotice("");
      setPassPanelOpen(false);
      setPassStatus(null);
      setPassBusy(false);
      setPassNote("");
      setPassDisableConfirm(false);
      setInviteCode("");
      setInviteCopied(false);
      // 비밀번호는 파생이 끝났으니 폼에서 바로 지웁니다
      setNewPassword("");
      setJoinPassword("");

      try {
        const response = await fetchMessages(room.room_id, keys.authHash);
        if (sessionRef.current !== current) return;
        const openedRaw = await Promise.all(
          response.messages.map((raw) => openMessage(raw, keys.key, clientId)),
        );
        if (sessionRef.current !== current) return;
        // 작성 시각 기준 12시간이 지난 메시지는 서버가 지웠거나 조회에서 걸러 냈지만,
        // 혹시 남아 있더라도 화면에는 띄우지 않습니다(방어적 필터).
        const opened = filterActiveMessages(openedRaw, Date.now());
        messagesRef.current = opened;
        setMessages(opened);
        // 방에 들어와 불러온 마지막 메시지까지 읽음 처리 → 상대 화면의 '1' 이 '읽음' 으로 바뀝니다.
        if (opened.length > 0) sendRead(current, opened[opened.length - 1].id);
      } catch (error) {
        if (sessionRef.current === current) {
          setStatusNote(
            error instanceof SecretApiError ? error.detail : "대화를 불러오지 못했어요.",
          );
        }
      }

      openSocket(current, keys.key);

      // 첫 방 입장 시 알림 권한 요청 → VAPID 공개키 → 푸시 구독 등록
      void subscribeToPush(room.room_id, keys.authHash, clientId).then((ok) => {
        if (ok && sessionRef.current === current) {
          setPushNote("날씨 알림이 켜졌어요. (하루 한 번)");
        }
      });
    },
    [clearAttachmentCache, deviceId, openSocket, sendRead],
  );

  /** 첨부 암호문 블롭을 서버에서 받아 방 키로 복호화하고 blob URL 미리보기를 만듭니다. */
  const loadAttachment = useCallback((att: AttachmentMeta): Promise<BlobEntry | null> => {
    const cached = blobsRef.current.get(att.fileId);
    if (cached) return Promise.resolve(cached);
    const inFlight = loadsRef.current.get(att.fileId);
    if (inFlight) return inFlight;
    const current = sessionRef.current;
    const key = keyRef.current;
    if (!current || !key) return Promise.resolve(null);
    setAttachmentViews((prev) => ({ ...prev, [att.fileId]: { status: "loading" } }));
    const promise = (async (): Promise<BlobEntry | null> => {
      try {
        const encrypted = await fetchFile(current.room.room_id, att.fileId, current.authHash);
        if (sessionRef.current !== current || keyRef.current !== key) return null;
        const plain = await decryptFile(key, encrypted, att.iv);
        if (!plain) {
          throw new SecretApiError(
            "decrypt_failed",
            0,
            "파일을 복호화하지 못했어요. 방 비밀번호가 다르거나 파일이 손상되었어요.",
          );
        }
        const originalBlob = new Blob([plain], { type: att.mime || "application/octet-stream" });
        const originalUrl = URL.createObjectURL(originalBlob);
        if (sessionRef.current !== current || keyRef.current !== key) {
          URL.revokeObjectURL(originalUrl);
          return null;
        }
        // HEIC/HEIF 사진은 브라우저가 못 그리므로 JPEG 로 바꿔 미리보기를 만든다.
        // 변환 결과는 이 화면의 blobsRef 에 캐시되어 다시 변환하지 않는다.
        let previewUrl = originalUrl;
        let downloadUrl: string | undefined;
        let note: string | undefined;
        let fallback = false;
        if (isHeic(att.mime, att.name)) {
          const converted = await convertHeicToJpeg(originalBlob, att.name);
          if (sessionRef.current !== current || keyRef.current !== key) {
            URL.revokeObjectURL(originalUrl);
            return null;
          }
          if (converted) {
            previewUrl = URL.createObjectURL(converted.blob);
            downloadUrl = originalUrl;
          } else {
            // 변환 실패 — 인라인 미리보기 대신 원본 다운로드 버튼을 쓰게 안내한다
            fallback = true;
            note = "HEIC 사진을 이 기기에서 바로 표시할 수 없어요. 다운로드로 저장해 확인해 주세요.";
          }
        }
        const entry: BlobEntry = { url: previewUrl, bytes: plain, downloadUrl };
        blobsRef.current.set(att.fileId, entry);
        setAttachmentViews((prev) => ({
          ...prev,
          [att.fileId]: { status: "ready", url: previewUrl, note, fallback },
        }));
        return entry;
      } catch (error) {
        if (sessionRef.current === current) {
          setAttachmentViews((prev) => ({
            ...prev,
            [att.fileId]: {
              status: "error",
              error:
                error instanceof SecretApiError
                  ? error.detail
                  : "파일을 불러오지 못했어요. 다시 시도해 주세요.",
            },
          }));
        }
        return null;
      } finally {
        loadsRef.current.delete(att.fileId);
      }
    })();
    loadsRef.current.set(att.fileId, promise);
    return promise;
  }, []);

  // 사진·음악은 말풍선이 보이면 바로 복호화해 미리보기·재생기를 띄운다(일반 파일은 다운로드 누를 때).
  useEffect(() => {
    if (!session) return;
    for (const message of messages) {
      const att = message.attachment;
      if (!att || message.locked) continue;
      if (attachmentKind(att.mime, att.name) === "file") continue;
      if (blobsRef.current.has(att.fileId) || loadsRef.current.has(att.fileId)) continue;
      if (attachmentViews[att.fileId]) continue; // 실패(error) 표시는 자동 재시도하지 않는다
      void loadAttachment(att);
    }
  }, [session, messages, attachmentViews, loadAttachment]);

  /** 복호화된 첨부를 원래 파일 이름으로 기기 저장(다운로드)합니다. */
  const saveAttachment = useCallback(
    async (att: AttachmentMeta) => {
      // 다운로드를 시작하면 모바일에서 잠깐 blur/숨김이 생길 수 있어 짧은 유예를 겁니다.
      lockGuardRef.current.noteDownload(Date.now());
      let entry = blobsRef.current.get(att.fileId);
      if (!entry) {
        const loaded = await loadAttachment(att);
        if (!loaded) return;
        entry = loaded;
      }
      // 복호화를 기다리는 동안에도 유예가 남도록 다시 한 번 연장합니다.
      lockGuardRef.current.noteDownload(Date.now());
      try {
        const link = document.createElement("a");
        link.href = entry.downloadUrl ?? entry.url;
        link.download = att.name || "file";
        link.rel = "noopener";
        link.style.display = "none";
        document.body.appendChild(link);
        link.click();
        link.remove();
      } catch {
        /* 다운로드를 시작하지 못함 */
      }
    },
    [loadAttachment],
  );

  /** 파일 한 개를 암호화 → 업로드 → 첨부 메시지 전송. true(성공) / false(실패) / "cancelled"(취소) */
  const uploadOne = useCallback(
    async (file: File, current: Session, key: CryptoKey): Promise<boolean | "cancelled"> => {
      const name = file.name || "파일";
      const mime = guessMime(file.type, name);
      const gen = uploadGenRef.current;
      const stale = () =>
        sessionRef.current !== current || keyRef.current !== key || uploadGenRef.current !== gen;
      if (file.size <= 0) {
        uploadFailedRef.current = true;
        setPending({ name, size: 0, stage: "error", progress: null, error: "빈 파일은 보낼 수 없어요." });
        return false;
      }
      if (file.size > MAX_FILE_BYTES) {
        uploadFailedRef.current = true;
        setPending({
          name,
          size: file.size,
          stage: "error",
          progress: null,
          error: "파일이 너무 커요. 한 파일은 최대 25MB까지 보낼 수 있어요.",
        });
        return false;
      }
      setPending({ name, size: file.size, stage: "encrypting", progress: null, error: "" });
      let uploadedId = "";
      try {
        // HEIC/HEIF 사진은 브라우저 안에서 JPEG 로 바꿔 보낸다(받는 기기에서 바로 보이게).
        // 변환에 실패하면 원본 그대로 올리고 안내를 남긴다.
        setAttachNotice("");
        let source: Blob = file;
        let uploadName = name;
        let uploadMime = mime;
        if (isHeic(mime, name)) {
          const converted = await convertHeicToJpeg(file, name);
          if (stale()) return "cancelled";
          if (converted) {
            source = converted.blob;
            uploadName = converted.name;
            uploadMime = converted.mime;
          } else {
            setAttachNotice(
              "HEIC 사진을 이 브라우저에서 변환하지 못해 원본 파일 그대로 보냈어요. 받는 쪽에서는 다운로드해 확인해야 해요.",
            );
          }
        }
        if (source.size > MAX_FILE_BYTES) {
          uploadFailedRef.current = true;
          setPending({
            name: uploadName,
            size: source.size,
            stage: "error",
            progress: null,
            error: "파일이 너무 커요. 한 파일은 최대 25MB까지 보낼 수 있어요.",
          });
          return false;
        }
        const bytes = new Uint8Array(await source.arrayBuffer());
        const encrypted = await encryptFile(key, bytes);
        if (stale()) return "cancelled";
        setPending((prev) => (prev ? { ...prev, stage: "uploading", progress: 0 } : prev));
        const controller = new AbortController();
        uploadAbortRef.current = controller;
        const uploaded = await uploadFile(current.room.room_id, current.authHash, encrypted.data, {
          onProgress: (ratio) =>
            setPending((prev) =>
              prev && prev.stage === "uploading" ? { ...prev, progress: ratio } : prev,
            ),
          signal: controller.signal,
        });
        uploadAbortRef.current = null;
        uploadedId = uploaded.file_id;
        if (stale()) {
          void deleteFile(current.room.room_id, current.authHash, uploadedId).catch(() => undefined);
          return "cancelled";
        }
        setPending((prev) => (prev ? { ...prev, stage: "sending", progress: 1 } : prev));
        const caption = draftRef.current.trim().slice(0, MESSAGE_MAX);
        const attachment: AttachmentMeta = {
          fileId: uploaded.file_id,
          name: uploadName,
          mime: uploadMime,
          size: source.size,
          iv: encrypted.iv,
        };
        const encryptedMessage = await encryptMessage(key, {
          nickname: current.nickname,
          text: caption,
          attachment,
        });
        if (stale()) {
          void deleteFile(current.room.room_id, current.authHash, uploadedId).catch(() => undefined);
          return "cancelled";
        }
        let response;
        try {
          response = await postMessage(current.room.room_id, {
            auth_hash: current.authHash,
            ciphertext: encryptedMessage.ciphertext,
            iv: encryptedMessage.iv,
            client_id: current.clientId,
            attachment_file_id: uploaded.file_id,
          });
        } catch (error) {
          // 메시지 저장에 실패했으면 붙지 못한 첨부 블롭을 서버에서 정리한다
          void deleteFile(current.room.room_id, current.authHash, uploadedId).catch(() => undefined);
          throw error;
        }
        if (stale()) return "cancelled";
        // 방금 보낸 사진·음악은 이미 가진 원본 바이트로 바로 미리보기를 만든다(다시 내려받지 않음).
        if (attachmentKind(uploadMime, uploadName) !== "file" && !blobsRef.current.has(attachment.fileId)) {
          try {
            const previewUrl = URL.createObjectURL(new Blob([bytes], { type: uploadMime }));
            blobsRef.current.set(attachment.fileId, { url: previewUrl, bytes });
            setAttachmentViews((prev) => ({ ...prev, [attachment.fileId]: { status: "ready", url: previewUrl } }));
          } catch {
            /* 미리보기 생성 실패 시 서버에서 다시 받아온다 */
          }
        }
        appendMessage({
          id: response.message.id,
          clientId: response.message.client_id,
          nickname: current.nickname,
          text: caption,
          createdAt: response.message.created_at,
          mine: true,
          readBy: [],
          attachment,
        });
        if (caption) setDraft("");
        return true;
      } catch (error) {
        if (error instanceof SecretApiError && error.code === "aborted") {
          setPending(null);
          return "cancelled";
        }
        uploadFailedRef.current = true;
        const detail =
          error instanceof SecretApiError ? error.detail : "파일을 보내지 못했어요. 다시 시도해 주세요.";
        setPending((prev) =>
          prev
            ? { ...prev, stage: "error", error: detail }
            : { name, size: file.size, stage: "error", progress: null, error: detail },
        );
        return false;
      }
    },
    [appendMessage],
  );

  /** 대기열에 담긴 파일을 하나씩 순서대로 보냅니다. 실패하면 그 파일을 앞에 둔 채 멈춰 [다시 시도]를 기다립니다. */
  const runUploadQueue = useCallback(async () => {
    if (uploadBusyRef.current || uploadFailedRef.current) return;
    const current = sessionRef.current;
    const key = keyRef.current;
    if (!current || !key) return;
    uploadBusyRef.current = true;
    try {
      while (
        uploadQueueRef.current.length > 0 &&
        sessionRef.current === current &&
        keyRef.current === key
      ) {
        const file = uploadQueueRef.current[0];
        const result = await uploadOne(file, current, key);
        if (result === true) {
          uploadQueueRef.current.shift();
          continue;
        }
        if (result === "cancelled") continue; // 취소로 비워졌으면 while 이 끝난다
        break; // 실패 — 맨 앞 파일 그대로 [다시 시도] 대기
      }
      if (uploadQueueRef.current.length === 0) setPending(null);
    } finally {
      uploadBusyRef.current = false;
      if (
        !uploadFailedRef.current &&
        uploadQueueRef.current.length > 0 &&
        sessionRef.current === current &&
        keyRef.current === key
      ) {
        void runUploadQueue();
      }
    }
  }, [uploadOne]);

  /** 파일 선택 완료(change)·취소(cancel) — 선택창 유예를 풀고 짧은 꼬리 유예만 남깁니다. */
  const releasePickerGuard = useCallback((trailMs: number) => {
    stopTimer(pickerReturnTimerRef);
    lockGuardRef.current.releasePicker(Date.now(), trailMs);
  }, []);

  // 안드로이드 Chrome 은 파일 선택을 취소하면 input 에 cancel 이벤트를 보냅니다.
  useEffect(() => {
    if (!session) return;
    const input = fileInputRef.current;
    if (!input) return;
    const onCancel = () => releasePickerGuard(PICKER_RETURN_GRACE_MS);
    input.addEventListener("cancel", onCancel);
    return () => input.removeEventListener("cancel", onCancel);
  }, [session, releasePickerGuard]);

  /** 📎 버튼 — 파일 선택창을 열기 직전에 잠금 유예를 겁니다(선택창이 화면을 가려도 방 유지). */
  const handleAttachClick = () => {
    lockGuardRef.current.beginPicker(Date.now());
    stopTimer(pickerReturnTimerRef);
    clearPendingLock();
    fileInputRef.current?.click();
  };

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    // 파일을 고르고 돌아왔습니다 — 선택창 유예를 풀고 업로드가 시작되는 잠깐 동안만 유예를 남깁니다.
    releasePickerGuard(POST_PICKER_GRACE_MS);
    const picked = event.target.files ? Array.from(event.target.files) : [];
    // 같은 파일을 다시 고를 때도 change 이벤트가 나오게 비운다
    event.target.value = "";
    if (picked.length === 0) return;
    uploadQueueRef.current.push(...picked);
    void runUploadQueue();
  };

  const retryUploads = useCallback(() => {
    uploadFailedRef.current = false;
    void runUploadQueue();
  }, [runUploadQueue]);

  const cancelUploads = useCallback(() => {
    uploadGenRef.current += 1;
    uploadQueueRef.current = [];
    uploadFailedRef.current = false;
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;
    setPending(null);
  }, []);

  // ------------------------------------------------------------------ 출입증(기기 인증)
  /** 방 안 출입증 패널 열기/닫기 — 열 때 허용 기기 목록을 불러옵니다. */
  const togglePassPanel = async () => {
    const current = sessionRef.current;
    if (!current) return;
    const next = !passPanelOpen;
    setPassPanelOpen(next);
    setPassNote("");
    setInviteCopied(false);
    setPassDisableConfirm(false);
    if (!next) return;
    try {
      const response = await fetchPassStatus(current.room.room_id, current.authHash, current.clientId);
      if (sessionRef.current === current) setPassStatus(response.pass);
    } catch (error) {
      if (sessionRef.current === current) {
        setPassNote(
          error instanceof SecretApiError ? error.detail : "출입증 상태를 불러오지 못했어요.",
        );
      }
    }
  };

  /** 출입증 상태(허용 기기 목록)를 다시 불러옵니다. 실패는 조용히 넘어갑니다. */
  const refreshPassStatus = useCallback(async (current: Session) => {
    try {
      const response = await fetchPassStatus(current.room.room_id, current.authHash, current.clientId);
      if (sessionRef.current === current) setPassStatus(response.pass);
    } catch {
      /* 다음에 패널을 열 때 다시 불러옵니다 */
    }
  }, []);

  /** 이 기기를 출입증 기기로 등록하고 방 잠금을 켭니다. */
  const handleEnablePass = async () => {
    const current = sessionRef.current;
    if (!current || passBusy) return;
    setPassBusy(true);
    setPassNote("");
    try {
      const token = generatePassToken();
      const response = await enablePass(current.room.room_id, {
        authHash: current.authHash,
        clientId: current.clientId,
        token,
      });
      savePassToken(current.room.room_id, token);
      if (sessionRef.current === current) {
        const updated: Session = { ...current, room: response.room };
        sessionRef.current = updated;
        setSession(updated);
        setPassStatus(response.pass);
        setPassNote("이 기기를 출입증 기기로 등록하고 방 잠금을 켰어요.");
      }
    } catch (error) {
      setPassNote(error instanceof SecretApiError ? error.detail : "출입증을 등록하지 못했어요.");
    } finally {
      setPassBusy(false);
    }
  };

  /** 1회용 초대 코드 발급 */
  const handleCreateInvite = async () => {
    const current = sessionRef.current;
    if (!current || passBusy) return;
    setPassBusy(true);
    setPassNote("");
    setInviteCopied(false);
    try {
      const response = await createInvite(current.room.room_id, {
        authHash: current.authHash,
        clientId: current.clientId,
        ttlHours: inviteTtl,
      });
      if (sessionRef.current !== current) return;
      setInviteCode(response.code);
      setPassNote(
        `1회용 초대 코드를 만들었어요. ${formatTime(response.expires_at)}까지 한 번만 쓸 수 있어요.`,
      );
      void refreshPassStatus(current);
    } catch (error) {
      setPassNote(error instanceof SecretApiError ? error.detail : "초대 코드를 만들지 못했어요.");
    } finally {
      setPassBusy(false);
    }
  };

  const copyInviteCode = async () => {
    if (!inviteCode) return;
    try {
      await navigator.clipboard.writeText(inviteCode);
      setInviteCopied(true);
    } catch {
      setPassNote("복사가 안 됐어요. 코드를 길게 눌러 직접 복사해 주세요.");
    }
  };

  /** 다른 기기의 출입증을 회수합니다. */
  const handleRevokeDevice = async (targetDeviceId: string) => {
    const current = sessionRef.current;
    if (!current || passBusy) return;
    setPassBusy(true);
    setPassNote("");
    try {
      const response = await revokePassDevice(current.room.room_id, {
        authHash: current.authHash,
        clientId: current.clientId,
        targetDeviceId,
      });
      if (sessionRef.current !== current) return;
      setPassStatus(response.pass);
      setPassNote("그 기기의 출입증을 회수했어요.");
    } catch (error) {
      setPassNote(error instanceof SecretApiError ? error.detail : "출입증을 회수하지 못했어요.");
    } finally {
      setPassBusy(false);
    }
  };

  /** (비상용) 방 잠금 해제 — 출입증이 등록된 기기에서만 가능합니다. */
  const handleDisablePass = async () => {
    const current = sessionRef.current;
    if (!current || passBusy) return;
    setPassBusy(true);
    setPassNote("");
    try {
      const response = await disablePass(current.room.room_id, {
        authHash: current.authHash,
        clientId: current.clientId,
      });
      if (sessionRef.current !== current) return;
      const updated: Session = { ...current, room: response.room };
      sessionRef.current = updated;
      setSession(updated);
      setPassStatus(response.pass);
      setPassDisableConfirm(false);
      setInviteCode("");
      setPassNote("방 잠금을 해제했어요. 지금은 비밀번호만 알면 들어올 수 있어요.");
    } catch (error) {
      setPassNote(error instanceof SecretApiError ? error.detail : "방 잠금을 해제하지 못했어요.");
    } finally {
      setPassBusy(false);
    }
  };

  /** 입장 화면 — 1회용 초대 코드를 이 기기의 출입증 토큰으로 바꿉니다. */
  const handleRedeemInvite = async (event: FormEvent) => {
    event.preventDefault();
    if (inviteBusy) return;
    const normalized = normalizeInviteCode(inviteInput);
    if (!isInviteCodeShape(inviteInput)) {
      setInviteError("초대 코드 8자리를 입력해 주세요. (예: ABCD-EFGH)");
      return;
    }
    setInviteBusy(true);
    setInviteError("");
    setInviteNote("");
    try {
      const token = generatePassToken();
      const response = await redeemInvite({ code: normalized, clientId: deviceId, token });
      savePassToken(response.room_id, token);
      setInviteInput("");
      setInviteOpen(false);
      setInviteNote(
        `출입증을 받았어요. 이제 “${response.room_id}” 방을 목록에서 골라 비밀번호로 입장할 수 있어요.`,
      );
      setJoinRoomId(response.room_id);
      setManualRoom(false);
      await refreshRooms();
    } catch (error) {
      setInviteError(
        error instanceof SecretApiError ? error.detail : "출입증을 받지 못했어요. 다시 시도해 주세요.",
      );
    } finally {
      setInviteBusy(false);
    }
  };

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const roomId = newRoomId.trim();
    const password = newPassword;
    // 별칭을 따로 입력하지 않아도 지난번 별칭(없으면 기기 고정 별칭 예: “게스트 7F3A”)으로 들어갑니다.
    const nickname = effectiveNickname(newNickname, deviceId);
    if (!ROOM_ID_PATTERN.test(roomId)) {
      setFormError("방 이름은 한글·영문·숫자와 _ . - 로 1~24자까지 입력해 주세요.");
      return;
    }
    if (!password) {
      setFormError("비밀번호를 입력해 주세요.");
      return;
    }
    setBusy(true);
    setFormError("");
    try {
      const keys = await deriveRoomKeys(roomId, password);
      const response = await createRoom({
        roomId,
        authHash: keys.authHash,
        signal: signal.trim() || DEFAULT_SIGNAL,
        ttlHours: autoDelete ? 24 : 0,
      });
      saveNickname(newNickname);
      setNewNickname(loadSavedNickname());
      await enterRoom(response.room, keys, nickname);
    } catch (error) {
      setFormError(error instanceof SecretApiError ? error.detail : "방을 만들지 못했어요.");
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const roomId = joinRoomId.trim();
    const password = joinPassword;
    // 별칭 입력란을 건드리지 않았어도 지난번 별칭(없으면 기기 고정 별칭)으로 막힘없이 입장합니다.
    const nickname = effectiveNickname(joinNickname, deviceId);
    if (!roomId) {
      setFormError(
        roomsStatus === "ready" && rooms.length > 0 && !manualRoom
          ? "입장할 방을 눌러 주세요."
          : "방 이름을 입력해 주세요.",
      );
      return;
    }
    if (!password) {
      setFormError("비밀번호를 입력해 주세요.");
      return;
    }
    setBusy(true);
    setFormError("");
    try {
      const keys = await deriveRoomKeys(roomId, password);
      const response = await joinRoom(roomId, keys.authHash);
      saveNickname(joinNickname);
      setJoinNickname(loadSavedNickname());
      await enterRoom(response.room, keys, nickname);
    } catch (error) {
      if (error instanceof SecretApiError && error.code === "pass_required") {
        setFormError(
          "이 방은 출입증이 등록된 기기만 들어올 수 있어요. 방에서 받은 초대 코드로 출입증을 먼저 받아 주세요.",
        );
        setInviteOpen(true);
      } else if (error instanceof SecretApiError && (error.status === 403 || error.status === 404)) {
        setFormError("방 이름 또는 비밀번호가 맞지 않아요.");
      } else {
        setFormError(error instanceof SecretApiError ? error.detail : "방에 입장하지 못했어요.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSend = async (event: FormEvent) => {
    event.preventDefault();
    const current = sessionRef.current;
    const key = keyRef.current;
    const text = draft.trim();
    if (!current || !key || !text || sending) return;
    setSending(true);
    try {
      const encrypted = await encryptMessage(key, { nickname: current.nickname, text });
      const response = await postMessage(current.room.room_id, {
        auth_hash: current.authHash,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        client_id: current.clientId,
      });
      if (sessionRef.current !== current) return;
      appendMessage({
        id: response.message.id,
        clientId: response.message.client_id,
        nickname: current.nickname,
        text,
        createdAt: response.message.created_at,
        mine: true,
        readBy: [],
      });
      setDraft("");
    } catch (error) {
      if (error instanceof SecretApiError && error.status === 404) {
        setStatusNote("방이 사라졌어요.");
      } else {
        setStatusNote(error instanceof SecretApiError ? error.detail : "메시지를 보내지 못했어요.");
      }
    } finally {
      setSending(false);
    }
  };

  const handleConfirmDelete = async () => {
    const current = sessionRef.current;
    if (!current || deleting) return;
    setDeleting(true);
    try {
      await deleteRoom(current.room.room_id, current.authHash);
      hideToCalculator();
    } catch (error) {
      if (error instanceof SecretApiError && error.status === 404) {
        hideToCalculator();
        return;
      }
      setStatusNote(error instanceof SecretApiError ? error.detail : "방을 삭제하지 못했어요.");
      setDeleting(false);
      setConfirmStep(0);
    }
  };

  /**
   * 옛 메시지(기기 식별자가 생기기 전에 보내 '게스트'로만 남은 글)나 다른 기기에서 보낸
   * 내 글을 이 브라우저에서만 "내 글"로 표시합니다. 서버·암호문은 건드리지 않습니다.
   */
  const toggleMineOverride = useCallback((messageId: string) => {
    const roomId = sessionRef.current?.room.room_id;
    if (!roomId) return;
    setMineOverrides((previous) => {
      const next = new Set(previous);
      if (next.has(messageId)) next.delete(messageId);
      else next.add(messageId);
      saveMineOverrides(roomId, next);
      return next;
    });
  }, []);

  const inRoom = session !== null;
  // 방 안의 사진들 — 크게 보기에서 이전/다음으로 넘길 수 있게 순서대로 모읍니다.
  const galleryImages = useMemo(
    () =>
      messages
        .filter(
          (message): message is ChatMessage & { attachment: AttachmentMeta } =>
            Boolean(message.attachment) &&
            !message.locked &&
            attachmentKind(message.attachment!.mime, message.attachment!.name) === "image",
        )
        .map((message) => message.attachment),
    [messages],
  );
  const lightboxIndex = lightbox
    ? galleryImages.findIndex((att) => att.fileId === lightbox.fileId)
    : -1;
  const stepLightbox = (delta: number) => {
    if (lightboxIndex < 0 || galleryImages.length < 2) return;
    const next =
      galleryImages[(lightboxIndex + delta + galleryImages.length) % galleryImages.length];
    setLightbox(next);
  };
  const hasRoomChips = roomsStatus === "ready" && rooms.length > 0;
  const showManualInput =
    manualRoom || roomsStatus === "error" || (roomsStatus === "ready" && rooms.length === 0);
  const selectedRoom = !manualRoom && hasRoomChips && joinRoomId
    ? rooms.find((room) => room.room_id === joinRoomId) || null
    : null;

  /** 말풍선 안 첨부 카드 — 사진 미리보기 / 음악 재생기 / 일반 파일 + 다운로드 버튼 */
  const renderAttachment = (att: AttachmentMeta) => {
    const kind = attachmentKind(att.mime, att.name);
    const view = attachmentViews[att.fileId];
    const sizeText = formatFileSize(att.size);
    const downloadButton = (label = "다운로드") => (
      <button
        type="button"
        className="garden-att-dl"
        onClick={() => void saveAttachment(att)}
        aria-label={`${att.name} ${label}`}
        data-testid="garden-download"
      >
        {label}
      </button>
    );
    const errorBox = view?.status === "error" ? (
      <div className="garden-att-error" role="alert" data-testid="garden-attachment-error">
        <span>{view.error}</span>
        <button
          type="button"
          className="garden-link-btn"
          onClick={() => void loadAttachment(att)}
        >
          다시 불러오기
        </button>
      </div>
    ) : null;
    if (kind === "image") {
      return (
        <>
          <div className="garden-att-card garden-att-image">
            {view?.status === "ready" && view.url && !view.fallback ? (
              <button
                type="button"
                className="garden-att-thumb"
                onClick={() => setLightbox(att)}
                aria-label={`사진 크게 보기: ${att.name}`}
                data-testid="garden-image-open"
              >
                <img src={view.url} alt={att.name} data-testid="garden-image" />
              </button>
            ) : view?.status === "ready" && view.fallback ? (
              <div className="garden-att-fallback" role="status" data-testid="garden-image-fallback">
                {view.note || "이 사진을 바로 표시할 수 없어요. 다운로드해 확인해 주세요."}
              </div>
            ) : (
              errorBox ?? (
                <div className="garden-att-loading" role="status">
                  🔓 사진 복호화 중…
                </div>
              )
            )}
          </div>
          <div className="garden-att-foot">
            <span className="garden-att-name">{att.name}</span>
            <span className="garden-att-size">{sizeText}</span>
            {downloadButton()}
          </div>
        </>
      );
    }
    if (kind === "audio") {
      return (
        <div className="garden-att-card garden-att-audio">
          <div className="garden-att-head">
            <span className="garden-att-icon" aria-hidden="true">
              🎵
            </span>
            <div className="garden-att-info">
              <span className="garden-att-name">{att.name}</span>
              <span className="garden-att-size">{sizeText}</span>
            </div>
            {downloadButton()}
          </div>
          {view?.status === "ready" && view.url ? (
            <audio
              className="garden-audio"
              controls
              preload="metadata"
              src={view.url}
              data-testid="garden-audio"
            />
          ) : (
            errorBox ?? (
              <div className="garden-att-loading" role="status">
                🔓 음악 복호화 중…
              </div>
            )
          )}
        </div>
      );
    }
    return (
      <div className="garden-att-card garden-att-file">
        <span className="garden-att-icon" aria-hidden="true">
          📄
        </span>
        <div className="garden-att-info">
          <span className="garden-att-name">{att.name}</span>
          <span className="garden-att-size">{sizeText}</span>
        </div>
        {view?.status === "loading" ? (
          <button type="button" className="garden-att-dl" disabled aria-label={`${att.name} 다운로드`} data-testid="garden-download">
            받는 중…
          </button>
        ) : (
          downloadButton()
        )}
        {errorBox}
      </div>
    );
  };

  return (
    <div className="garden-backdrop" role="dialog" aria-modal="true" aria-label="시크릿 가든">
      <div className="garden-sheet">
        <header className="garden-head">
          <h2 className="garden-title">
            <span aria-hidden="true">🔐</span> 시크릿 가든
          </h2>
          <button
            type="button"
            className="garden-close"
            onClick={hideToCalculator}
            aria-label="계산기로 숨기기"
          >
            계산기로 숨기기
          </button>
        </header>

        {!inRoom ? (
          <>
            <div className="garden-tabs" role="tablist" aria-label="방 만들기 또는 입장">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "create"}
                className={`garden-tab${mode === "create" ? " is-active" : ""}`}
                onClick={() => {
                  modeTouchedRef.current = true;
                  setMode("create");
                  setFormError("");
                }}
              >
                방 만들기
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "join"}
                className={`garden-tab${mode === "join" ? " is-active" : ""}`}
                onClick={() => {
                  modeTouchedRef.current = true;
                  setMode("join");
                  setFormError("");
                }}
              >
                방 입장
              </button>
            </div>

            {formError ? (
              <p className="garden-error" role="alert">
                {formError}
              </p>
            ) : null}

            {mode === "create" ? (
              <form className="garden-form" onSubmit={handleCreate} aria-label="방 만들기">
                <div className="garden-field">
                  <label htmlFor="garden-new-room">방 이름(ID)</label>
                  <input
                    id="garden-new-room"
                    type="text"
                    value={newRoomId}
                    onChange={(event) => setNewRoomId(event.target.value)}
                    placeholder="예: 비밀정원"
                    maxLength={24}
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                  />
                </div>
                <div className="garden-field">
                  <label htmlFor="garden-new-password">비밀번호</label>
                  <input
                    id="garden-new-password"
                    type="password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    placeholder="방 비밀번호"
                    autoComplete="new-password"
                  />
                  <p className="garden-help">
                    비밀번호로 이 기기에서만 암호화 키를 만들어요. 서버에는 비밀번호가 전송되지
                    않습니다.
                  </p>
                </div>
                <div className="garden-field">
                  <label htmlFor="garden-signal">위장 알림 끝 신호</label>
                  <input
                    id="garden-signal"
                    type="text"
                    value={signal}
                    onChange={(event) => setSignal(event.target.value)}
                    placeholder=".."
                    maxLength={12}
                    autoComplete="off"
                  />
                  <p className="garden-help">
                    알림 문구 끝에 붙는 표시예요. 기본값은 &ldquo;..&rdquo; 입니다.
                  </p>
                </div>
                <label className="garden-check" htmlFor="garden-auto-delete">
                  <input
                    id="garden-auto-delete"
                    type="checkbox"
                    checked={autoDelete}
                    onChange={(event) => setAutoDelete(event.target.checked)}
                  />
                  24시간 자동 삭제 (끄면 직접 폭파할 때까지 유지)
                </label>
                <div className="garden-field">
                  <label htmlFor="garden-new-nickname">별칭(닉네임)</label>
                  <input
                    id="garden-new-nickname"
                    type="text"
                    value={newNickname}
                    onChange={(event) => setNewNickname(event.target.value)}
                    placeholder={`비워 두면 “${autoNickname}”`}
                    maxLength={NICKNAME_MAX}
                    autoComplete="off"
                  />
                  <p className="garden-help">
                    지난번에 쓴 별칭을 기억해 둘게요. 비워 두면 이 기기 전용 별칭 “{autoNickname}”
                    으로 들어가서 상대와 구분돼요.
                  </p>
                </div>
                <button type="submit" className="garden-btn garden-btn-primary" disabled={busy}>
                  {busy ? "방을 만드는 중…" : "방 만들기"}
                </button>
              </form>
            ) : (
              <>
              <form className="garden-form" onSubmit={handleJoin} aria-label="방 입장">
                <div className="garden-field">
                  <span className="garden-label" id="garden-room-list-label">
                    열린 방
                  </span>
                  {roomsStatus === "loading" ? (
                    <p className="garden-help" role="status">
                      방 목록을 불러오는 중…
                    </p>
                  ) : roomsStatus === "error" ? (
                    <div className="garden-room-notice">
                      <p className="garden-help">
                        방 목록을 불러오지 못했어요. 방 이름을 직접 입력해도 돼요.
                      </p>
                      <button
                        type="button"
                        className="garden-link-btn"
                        onClick={() => void refreshRooms()}
                      >
                        다시 불러오기
                      </button>
                    </div>
                  ) : rooms.length === 0 ? (
                    <p className="garden-help" role="status">
                      지금 볼 수 있는 방이 없어요. 출입증이 필요한 방은 목록에 보이지 않으니,
                      아래에 방 이름을 직접 입력하거나 초대 코드로 출입증을 받아 주세요.
                    </p>
                  ) : (
                    <div
                      className="garden-room-chips"
                      role="group"
                      aria-labelledby="garden-room-list-label"
                    >
                      {rooms.map((room) => {
                        const selected = !manualRoom && joinRoomId === room.room_id;
                        return (
                          <button
                            key={room.room_id}
                            type="button"
                            className={`garden-room-chip${selected ? " is-selected" : ""}`}
                            aria-pressed={selected}
                            data-testid={`garden-room-${room.room_id}`}
                            onClick={() => handlePickRoom(room.room_id)}
                          >
                            <span className="garden-room-chip-name">{room.room_id}</span>
                            <span className="garden-room-chip-meta">
                              {roomSummaryMeta(room)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {hasRoomChips ? (
                  <button
                    type="button"
                    className="garden-link-btn garden-manual-toggle"
                    onClick={() => {
                      setManualRoom((previous) => !previous);
                      setFormError("");
                    }}
                  >
                    {manualRoom ? "열린 방 목록에서 고르기" : "다른 방 이름 직접 입력"}
                  </button>
                ) : null}

                {showManualInput ? (
                  <div className="garden-field">
                    <label htmlFor="garden-join-room">방 이름(ID)</label>
                    <input
                      id="garden-join-room"
                      type="text"
                      value={joinRoomId}
                      onChange={(event) => setJoinRoomId(event.target.value)}
                      placeholder="입장할 방 이름"
                      maxLength={24}
                      autoComplete="off"
                      autoCapitalize="off"
                      spellCheck={false}
                    />
                  </div>
                ) : null}

                <div className="garden-field">
                  <label htmlFor="garden-join-password">비밀번호</label>
                  <input
                    id="garden-join-password"
                    ref={passwordRef}
                    type="password"
                    value={joinPassword}
                    onChange={(event) => setJoinPassword(event.target.value)}
                    placeholder={
                      selectedRoom ? `${selectedRoom.room_id} 방 비밀번호` : "방 비밀번호"
                    }
                    autoComplete="current-password"
                  />
                </div>

                <details className="garden-nick">
                  <summary>
                    별칭 <strong>{effectiveNickname(joinNickname, deviceId)}</strong>
                    <span className="garden-nick-edit">바꾸기</span>
                  </summary>
                  <div className="garden-field">
                    <label htmlFor="garden-join-nickname">별칭(닉네임)</label>
                    <input
                      id="garden-join-nickname"
                      type="text"
                      value={joinNickname}
                      onChange={(event) => setJoinNickname(event.target.value)}
                      placeholder={`비워 두면 “${autoNickname}”`}
                      maxLength={NICKNAME_MAX}
                      autoComplete="off"
                    />
                    <p className="garden-help">
                      그냥 입장하면 지난번 별칭(없으면 이 기기 전용 별칭 “{autoNickname}”)으로
                      들어가요.
                    </p>
                  </div>
                </details>

                <button type="submit" className="garden-btn garden-btn-primary" disabled={busy}>
                  {busy ? "입장하는 중…" : "입장"}
                </button>
              </form>

              <section className="garden-pass-entry" aria-label="초대 코드로 출입증 받기">
                <button
                  type="button"
                  className="garden-link-btn"
                  onClick={() => {
                    setInviteOpen((previous) => !previous);
                    setInviteError("");
                  }}
                  aria-expanded={inviteOpen}
                  data-testid="garden-invite-toggle"
                >
                  🎫 초대 코드로 출입증 받기
                </button>
                {inviteNote ? (
                  <p className="garden-help garden-pass-ok" role="status" data-testid="garden-invite-note">
                    {inviteNote}
                  </p>
                ) : null}
                {inviteOpen ? (
                  <form className="garden-invite-form" onSubmit={handleRedeemInvite} aria-label="초대 코드 입력">
                    <div className="garden-field">
                      <label htmlFor="garden-invite-code">초대 코드</label>
                      <input
                        id="garden-invite-code"
                        type="text"
                        value={inviteInput}
                        onChange={(event) => setInviteInput(event.target.value)}
                        placeholder="예: ABCD-EFGH"
                        maxLength={16}
                        autoComplete="off"
                        autoCapitalize="characters"
                        spellCheck={false}
                        data-testid="garden-invite-input"
                      />
                      <p className="garden-help">
                        방 안에서 발급한 1회용 초대 코드예요. 코드를 넣으면 이 기기가 방 출입증을
                        받아요. 브라우저 데이터 삭제·시크릿 모드·기기 변경 시 출입증을 다시 받아야
                        해요.
                      </p>
                    </div>
                    {inviteError ? (
                      <p className="garden-error" role="alert" data-testid="garden-invite-error">
                        {inviteError}
                      </p>
                    ) : null}
                    <button
                      type="submit"
                      className="garden-btn garden-btn-primary"
                      disabled={inviteBusy}
                      data-testid="garden-invite-submit"
                    >
                      {inviteBusy ? "확인 중…" : "출입증 받기"}
                    </button>
                  </form>
                ) : null}
              </section>
              </>
            )}
          </>
        ) : (
          <>
            <div className="garden-room-head">
              <div>
                <strong className="garden-room-name">{session.room.room_id}</strong>
                <span className="garden-room-meta">
                  {expiryLabel(session.room)} · 끝 신호 &ldquo;{session.room.signal}&rdquo;
                </span>
                <span className="garden-room-me" data-testid="garden-my-nickname">
                  내 별칭 <strong>{session.nickname}</strong>
                </span>
                <button
                  type="button"
                  className="garden-link-btn garden-pass-toggle"
                  onClick={() => void togglePassPanel()}
                  aria-expanded={passPanelOpen}
                  data-testid="garden-pass-toggle"
                >
                  🎫 출입증 {session.room.pass_required ? "켜짐" : "꺼짐"}
                </button>
              </div>
              <span className="garden-status" data-testid="garden-connection">
                <span
                  className={`garden-dot${connected ? " is-on" : ""}`}
                  aria-hidden="true"
                />
                {connected ? "실시간 연결됨" : "연결 중…"}
              </span>
            </div>

            {passPanelOpen ? (
              <section className="garden-pass-panel" aria-label="출입증 관리" data-testid="garden-pass-panel">
                <div className="garden-pass-head">
                  <strong>🎫 출입증(기기 인증)</strong>
                  <span className="garden-pass-state" data-testid="garden-pass-state">
                    {session.room.pass_required ? "잠금 켜짐" : "잠금 꺼짐"}
                  </span>
                </div>
                {passNote ? (
                  <p className="garden-help" role="status" data-testid="garden-pass-note">
                    {passNote}
                  </p>
                ) : null}

                {!session.room.pass_required ? (
                  <div className="garden-pass-open">
                    <p className="garden-help">
                      지금은 방 이름과 비밀번호만 알면 누구나 이 방을 볼 수 있어요. 이 기기를 출입증
                      기기로 등록하면 방 잠금이 켜지고, 출입증이 없는 기기에서는 방이 목록에 보이지도
                      않습니다.
                    </p>
                    <button
                      type="button"
                      className="garden-btn garden-btn-primary"
                      onClick={() => void handleEnablePass()}
                      disabled={passBusy}
                      data-testid="garden-pass-enable"
                    >
                      {passBusy ? "등록 중…" : "이 기기 출입증 등록 + 방 잠금 켜기"}
                    </button>
                  </div>
                ) : (
                  <>
                    <p className="garden-help">
                      이 방은 출입증이 등록된 기기만 볼 수 있고 들어올 수 있어요.
                    </p>
                    <div className="garden-pass-devices" data-testid="garden-pass-devices">
                      <span className="garden-pass-label">
                        허용된 기기 {passStatus ? passStatus.devices.length : "…"}대
                      </span>
                      <ul>
                        {(passStatus?.devices ?? []).map((device) => (
                          <li key={device.device_id} data-testid="garden-pass-device">
                            <span className="garden-pass-device-name">
                              기기 ••••{senderCode(device.device_id)}
                              {device.current ? " (이 기기)" : ""}
                            </span>
                            <span className="garden-pass-time">
                              {formatTime(device.created_at)} 등록
                            </span>
                            {!device.current ? (
                              <button
                                type="button"
                                className="garden-link-btn"
                                onClick={() => void handleRevokeDevice(device.device_id)}
                                disabled={passBusy}
                                data-testid="garden-pass-revoke"
                              >
                                회수
                              </button>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="garden-pass-invite">
                      <span className="garden-pass-label">1회용 초대 출입증 만들기</span>
                      <div className="garden-pass-ttl" role="group" aria-label="초대 코드 유효 시간">
                        <button
                          type="button"
                          className={`garden-pass-chip${inviteTtl === 1 ? " is-active" : ""}`}
                          aria-pressed={inviteTtl === 1}
                          onClick={() => setInviteTtl(1)}
                          data-testid="garden-pass-ttl-1"
                        >
                          1시간
                        </button>
                        <button
                          type="button"
                          className={`garden-pass-chip${inviteTtl === 24 ? " is-active" : ""}`}
                          aria-pressed={inviteTtl === 24}
                          onClick={() => setInviteTtl(24)}
                          data-testid="garden-pass-ttl-24"
                        >
                          24시간
                        </button>
                      </div>
                      <button
                        type="button"
                        className="garden-btn garden-btn-primary"
                        onClick={() => void handleCreateInvite()}
                        disabled={passBusy}
                        data-testid="garden-pass-invite-create"
                      >
                        {passBusy ? "만드는 중…" : "1회용 초대 코드 만들기"}
                      </button>
                      {inviteCode ? (
                        <div className="garden-pass-code-row">
                          <code className="garden-pass-code" data-testid="garden-pass-code">
                            {formatInviteCode(inviteCode)}
                          </code>
                          <button
                            type="button"
                            className="garden-btn garden-btn-ghost"
                            onClick={() => void copyInviteCode()}
                            data-testid="garden-pass-copy"
                          >
                            {inviteCopied ? "복사됨" : "복사"}
                          </button>
                        </div>
                      ) : null}
                      <p className="garden-help">
                        상대 폰의 시크릿 가든 입장 화면에서 “초대 코드로 출입증 받기”를 눌러 이 코드를
                        넣으면 그 기기가 출입증을 받아요. 코드는 한 번 쓰면 사라지고, 방 비밀번호도
                        따로 필요해요.
                      </p>
                    </div>

                    <div className="garden-pass-danger">
                      {!passDisableConfirm ? (
                        <button
                          type="button"
                          className="garden-link-btn"
                          onClick={() => setPassDisableConfirm(true)}
                          data-testid="garden-pass-disable"
                        >
                          방 잠금 해제(비상용)
                        </button>
                      ) : (
                        <div className="garden-confirm" role="alertdialog" aria-label="방 잠금 해제 확인">
                          <p>
                            정말 잠금을 해제할까요? 해제하면 비밀번호만 아는 기기도 다시 들어올 수 있어요.
                          </p>
                          <div className="garden-confirm-row">
                            <button
                              type="button"
                              className="garden-btn garden-btn-ghost"
                              onClick={() => setPassDisableConfirm(false)}
                              disabled={passBusy}
                            >
                              취소
                            </button>
                            <button
                              type="button"
                              className="garden-btn garden-btn-danger"
                              onClick={() => void handleDisablePass()}
                              disabled={passBusy}
                              data-testid="garden-pass-disable-confirm"
                            >
                              잠금 해제
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}
                <p className="garden-pass-warn">
                  브라우저 데이터 삭제·시크릿 모드·기기 변경 시 출입증을 다시 받아야 해요.
                </p>
              </section>
            ) : null}

            <div className="garden-messages" ref={scrollerRef} data-testid="garden-messages">
              {messages.length === 0 ? (
                <p className="garden-empty">
                  아직 대화가 없어요.
                  <br />
                  첫 메시지를 보내 보세요. 메시지는 이 기기에서 암호화되어 서버에는 암호문만
                  저장됩니다.
                </p>
              ) : (
                messages.map((message) => {
                  const overriddenMine = !message.mine && mineOverrides.has(message.id);
                  const mine = message.mine || overriddenMine;
                  const label = mine
                    ? overriddenMine
                      ? "나"
                      : mineLabel(message.nickname, autoNickname)
                    : senderLabel(message.nickname, message.clientId);
                  // 내 메시지는 나 말고 다른 참여자가 읽었는지 — 안 읽었으면 '1', 읽었으면 '읽음'
                  const readByOthers = mine
                    ? message.readBy.filter((id) => id !== deviceId)
                    : [];
                  const read = readByOthers.length > 0;
                  const style = mine
                    ? undefined
                    : ({ "--sender-color": senderColor(message.clientId) } as CSSProperties);
                  return (
                    <div
                      key={message.id}
                      className={`garden-msg${mine ? " mine" : ""}${
                        message.locked ? " is-locked" : ""
                      }`}
                      data-testid="garden-message"
                      data-mine={mine ? "true" : "false"}
                      data-sender={message.clientId}
                      style={style}
                    >
                      <div className="garden-msg-head">
                        <span className="garden-msg-nick">{label}</span>
                        <span className="garden-msg-time">{formatTime(message.createdAt)}</span>
                        {mine ? (
                          <span
                            className={`garden-msg-read ${read ? "is-read" : "is-unread"}`}
                            data-testid="garden-read"
                            data-read={read ? "true" : "false"}
                            aria-label={read ? "상대가 읽음" : "상대가 안 읽음"}
                          >
                            {read ? "읽음" : "1"}
                          </span>
                        ) : null}
                        {!message.mine && !message.locked ? (
                          <button
                            type="button"
                            className="garden-msg-mark"
                            onClick={() => toggleMineOverride(message.id)}
                            aria-label={
                              overriddenMine
                                ? "내 글 표시 해제"
                                : "이 메시지를 내가 보낸 것으로 표시"
                            }
                            aria-pressed={overriddenMine}
                            data-testid="garden-mark-mine"
                          >
                            {overriddenMine ? "표시 해제" : "내 글"}
                          </button>
                        ) : null}
                      </div>
                      {message.attachment && !message.locked ? (
                        <div
                          className="garden-att"
                          data-testid="garden-attachment"
                          data-kind={attachmentKind(message.attachment.mime, message.attachment.name)}
                        >
                          {renderAttachment(message.attachment)}
                        </div>
                      ) : null}
                      {message.text ? <div className="garden-msg-text">{message.text}</div> : null}
                    </div>
                  );
                })
              )}
            </div>

            {attachNotice ? (
              <p className="garden-status" role="status" data-testid="garden-attach-notice">
                {attachNotice}
              </p>
            ) : null}
            {statusNote ? (
              <p className="garden-status" role="status">
                {statusNote}
              </p>
            ) : null}
            {pushNote ? (
              <p className="garden-status" role="status">
                {pushNote}
              </p>
            ) : null}

            {pending ? (
              <div className="garden-upload" role="status" data-testid="garden-upload" data-stage={pending.stage}>
                <div className="garden-upload-row">
                  <span className="garden-upload-name">📎 {pending.name}</span>
                  <span className="garden-upload-meta">
                    {formatFileSize(pending.size)} · {uploadStageText(pending)}
                  </span>
                </div>
                {pending.stage === "uploading" ? (
                  <div
                    className="garden-progress"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round((pending.progress ?? 0) * 100)}
                  >
                    <div
                      className="garden-progress-bar"
                      style={{ width: `${Math.round((pending.progress ?? 0) * 100)}%` }}
                    />
                  </div>
                ) : null}
                {pending.stage === "error" ? (
                  <p className="garden-upload-error" role="alert">
                    {pending.error}
                  </p>
                ) : null}
                <div className="garden-upload-actions">
                  {pending.stage === "error" ? (
                    <button type="button" className="garden-link-btn" onClick={retryUploads} data-testid="garden-upload-retry">
                      다시 시도
                    </button>
                  ) : null}
                  <button type="button" className="garden-link-btn" onClick={cancelUploads} data-testid="garden-upload-cancel">
                    취소
                  </button>
                </div>
              </div>
            ) : null}

            <form className="garden-composer" onSubmit={handleSend} aria-label="메시지 보내기">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="garden-file-input"
                aria-label="사진·음악·파일 선택"
                data-testid="garden-file-input"
                tabIndex={-1}
                onChange={handleFileInputChange}
              />
              <button
                type="button"
                className="garden-attach-btn"
                onClick={handleAttachClick}
                aria-label="사진·음악·파일 첨부"
                title="사진·음악·파일 첨부"
                data-testid="garden-attach-button"
              >
                <span aria-hidden="true">📎</span>
              </button>
              <input
                type="text"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="메시지를 입력하세요"
                aria-label="메시지 입력"
                maxLength={MESSAGE_MAX}
                autoComplete="off"
              />
              <button type="submit" className="garden-send" disabled={sending || !draft.trim()}>
                보내기
              </button>
            </form>

            <div className="garden-foot">
              {confirmStep === 0 ? (
                <button
                  type="button"
                  className="garden-btn garden-btn-danger"
                  onClick={() => setConfirmStep(1)}
                >
                  방 폭파 / 대화 전체 삭제
                </button>
              ) : confirmStep === 1 ? (
                <div className="garden-confirm" role="alertdialog" aria-label="방 폭파 확인 1단계">
                  <p>
                    1/2 단계 — 이 방을 정말 폭파할까요? 모든 대화와 알림 구독이 삭제됩니다.
                  </p>
                  <div className="garden-confirm-row">
                    <button
                      type="button"
                      className="garden-btn garden-btn-ghost"
                      onClick={() => setConfirmStep(0)}
                    >
                      취소
                    </button>
                    <button
                      type="button"
                      className="garden-btn garden-btn-danger"
                      onClick={() => setConfirmStep(2)}
                    >
                      계속
                    </button>
                  </div>
                </div>
              ) : (
                <div className="garden-confirm" role="alertdialog" aria-label="방 폭파 확인 2단계">
                  <p>2/2 단계 — 마지막 확인입니다. 되돌릴 수 없어요. 방과 대화 전체를 삭제합니다.</p>
                  <div className="garden-confirm-row">
                    <button
                      type="button"
                      className="garden-btn garden-btn-ghost"
                      onClick={() => setConfirmStep(0)}
                      disabled={deleting}
                    >
                      취소
                    </button>
                    <button
                      type="button"
                      className="garden-btn garden-btn-danger"
                      onClick={() => void handleConfirmDelete()}
                      disabled={deleting}
                    >
                      {deleting ? "폭파 중…" : "방 폭파 확정"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
      {lightbox ? (
        <div
          className="garden-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`사진 크게 보기: ${lightbox.name}`}
          data-testid="garden-lightbox"
          onClick={() => setLightbox(null)}
        >
          <div className="garden-lightbox-inner" onClick={(event) => event.stopPropagation()}>
            {galleryImages.length > 1 && lightboxIndex >= 0 ? (
              <div className="garden-lightbox-nav">
                <button
                  type="button"
                  onClick={() => stepLightbox(-1)}
                  aria-label="이전 사진"
                  data-testid="garden-lightbox-prev"
                >
                  ‹ 이전
                </button>
                <span className="garden-lightbox-count" data-testid="garden-lightbox-count">
                  {lightboxIndex + 1} / {galleryImages.length}
                </span>
                <button
                  type="button"
                  onClick={() => stepLightbox(1)}
                  aria-label="다음 사진"
                  data-testid="garden-lightbox-next"
                >
                  다음 ›
                </button>
              </div>
            ) : null}
            {attachmentViews[lightbox.fileId]?.status === "ready" &&
            attachmentViews[lightbox.fileId]?.url ? (
              <img
                className="garden-lightbox-img"
                src={attachmentViews[lightbox.fileId]?.url}
                alt={lightbox.name}
                data-testid="garden-lightbox-img"
              />
            ) : (
              <div className="garden-lightbox-loading" role="status">
                🔓 사진 복호화 중…
              </div>
            )}
            <div className="garden-lightbox-bar">
              <span className="garden-lightbox-name">
                {lightbox.name} · {formatFileSize(lightbox.size)}
              </span>
              <button
                type="button"
                className="garden-att-dl"
                onClick={() => void saveAttachment(lightbox)}
                aria-label={`${lightbox.name} 다운로드`}
                data-testid="garden-lightbox-download"
              >
                다운로드
              </button>
              <button
                type="button"
                className="garden-lightbox-close"
                onClick={() => setLightbox(null)}
                aria-label="닫기"
                data-testid="garden-lightbox-close"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
