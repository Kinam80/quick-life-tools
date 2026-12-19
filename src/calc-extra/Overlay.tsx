import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import "./overlay.css";
import {
  SecretApiError,
  createRoom,
  deleteRoom,
  fetchMessages,
  joinRoom,
  listRooms,
  newClientId,
  postMessage,
  secretWsUrl,
  subscribeToPush,
  type OpaqueMessage,
  type RoomInfo,
  type RoomSummary,
} from "./api";
import { decryptMessage, deriveRoomKeys, encryptMessage, type RoomKeys } from "./crypto";

const ROOM_ID_PATTERN = /^[가-힣A-Za-z0-9_.-]{1,24}$/;
const NICKNAME_MAX = 20;
const MESSAGE_MAX = 500;
const DEFAULT_SIGNAL = "..";
/** 별칭을 입력하지 않아도 막히지 않도록 기본으로 쓰는 이름 */
const DEFAULT_NICKNAME = "게스트";
/** 직전에 사용한 별칭 — 다음 입장 때 자동으로 채워 화면을 단순하게 유지합니다. */
const NICKNAME_STORAGE_KEY = "garden:last-nickname";

function loadSavedNickname(): string {
  try {
    return (window.localStorage.getItem(NICKNAME_STORAGE_KEY) || "").trim().slice(0, NICKNAME_MAX);
  } catch {
    return "";
  }
}

function saveNickname(value: string): void {
  const cleaned = value.trim().slice(0, NICKNAME_MAX);
  if (!cleaned) return;
  try {
    window.localStorage.setItem(NICKNAME_STORAGE_KEY, cleaned);
  } catch {
    /* 저장소를 쓸 수 없으면 이번 대화에서만 씁니다 */
  }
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
}

function formatTime(ts: number): string {
  const date = new Date(ts * 1000);
  const now = new Date();
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  if (date.toDateString() === now.toDateString()) return `${hh}:${mm}`;
  return `${date.getMonth() + 1}/${date.getDate()} ${hh}:${mm}`;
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
    };
  }
  return {
    id: raw.id,
    clientId: raw.client_id,
    nickname: opened.nickname || "익명",
    text: opened.text,
    createdAt: raw.created_at,
    mine: raw.client_id === myClientId,
  };
}

export default function Overlay({ onClose }: OverlayProps) {
  const [mode, setMode] = useState<Mode>("create");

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

  // 메모리에서 지워야 하는 것들(숨기기·탭 전환·언마운트 때 비웁니다)
  const socketRef = useRef<WebSocket | null>(null);
  const keyRef = useRef<CryptoKey | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [messages]);

  /** WebSocket 닫고 평문 메시지·파생 키·세션 참조를 모두 비웁니다. */
  const wipeSecrets = useCallback(() => {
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
  }, []);

  /** [계산기로 숨기기]·ESC·탭 전환 — 즉시 숨기고 계산기 표시를 0 으로 되돌립니다. */
  const hideToCalculator = useCallback(() => {
    wipeSecrets();
    onClose();
  }, [onClose, wipeSecrets]);

  // ESC 키 · 탭/앱 전환(visibilitychange) 시 자동 잠금
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        hideToCalculator();
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") hideToCalculator();
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [hideToCalculator]);

  // 언마운트 때도 흔적을 남기지 않음
  useEffect(() => {
    return () => {
      const socket = socketRef.current;
      socketRef.current = null;
      if (socket) {
        try {
          socket.close();
        } catch {
          /* 이미 닫힘 */
        }
      }
      if (messagesRef.current.length > 0) messagesRef.current.length = 0;
      messagesRef.current = [];
      keyRef.current = null;
      sessionRef.current = null;
    };
  }, []);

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

  const openSocket = useCallback(
    (current: Session, key: CryptoKey) => {
      const previous = socketRef.current;
      socketRef.current = null;
      if (previous) {
        try {
          previous.close();
        } catch {
          /* noop */
        }
      }
      let socket: WebSocket;
      try {
        socket = new WebSocket(secretWsUrl(current.room.room_id, current.authHash, current.clientId));
      } catch {
        setStatusNote("실시간 연결을 만들지 못했어요.");
        return;
      }
      socketRef.current = socket;
      socket.onopen = () => {
        if (socketRef.current === socket) setConnected(true);
      };
      socket.onclose = () => {
        if (socketRef.current !== socket) return;
        setConnected(false);
        if (sessionRef.current?.clientId === current.clientId) {
          setStatusNote("실시간 연결이 끊겼어요. 새 메시지는 다시 입장하면 볼 수 있어요.");
        }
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
        const record = data as { type?: unknown; message?: unknown };
        if (record.type === "message" && record.message) {
          void openMessage(record.message as OpaqueMessage, key, current.clientId).then((message) => {
            if (socketRef.current === socket) appendMessage(message);
          });
        } else if (record.type === "room_deleted") {
          if (messagesRef.current.length > 0) messagesRef.current.length = 0;
          messagesRef.current = [];
          setMessages([]);
          setConnected(false);
          setStatusNote("방이 폭파되었어요. 대화가 모두 삭제되었습니다.");
        }
      };
    },
    [appendMessage],
  );

  const enterRoom = useCallback(
    async (room: RoomInfo, keys: RoomKeys, nickname: string) => {
      const clientId = newClientId();
      const current: Session = {
        room,
        authHash: keys.authHash,
        clientId,
        nickname,
      };
      keyRef.current = keys.key;
      sessionRef.current = current;
      setSession(current);
      setFormError("");
      setStatusNote("");
      setPushNote("");
      setConfirmStep(0);
      setConnected(false);
      // 비밀번호는 파생이 끝났으니 폼에서 바로 지웁니다
      setNewPassword("");
      setJoinPassword("");

      try {
        const response = await fetchMessages(room.room_id, keys.authHash);
        if (sessionRef.current?.clientId !== clientId) return;
        const opened = await Promise.all(
          response.messages.map((raw) => openMessage(raw, keys.key, clientId)),
        );
        if (sessionRef.current?.clientId !== clientId) return;
        messagesRef.current = opened;
        setMessages(opened);
      } catch (error) {
        if (sessionRef.current?.clientId === clientId) {
          setStatusNote(
            error instanceof SecretApiError ? error.detail : "대화를 불러오지 못했어요.",
          );
        }
      }

      openSocket(current, keys.key);

      // 첫 방 입장 시 알림 권한 요청 → VAPID 공개키 → 푸시 구독 등록
      void subscribeToPush(room.room_id, keys.authHash, clientId).then((ok) => {
        if (ok && sessionRef.current?.clientId === clientId) {
          setPushNote("날씨 알림이 켜졌어요. (하루 한 번)");
        }
      });
    },
    [openSocket],
  );

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const roomId = newRoomId.trim();
    const password = newPassword;
    // 별칭을 따로 입력하지 않아도 지난번 별칭(없으면 기본 별칭)으로 막힘없이 들어갑니다.
    const nickname = newNickname.trim() || loadSavedNickname() || DEFAULT_NICKNAME;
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
      saveNickname(nickname);
      setNewNickname(nickname);
      await enterRoom(response.room, keys, nickname.slice(0, NICKNAME_MAX));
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
    // 별칭 입력란을 건드리지 않았어도 지난번 별칭(없으면 기본 별칭)으로 막힘없이 입장합니다.
    const nickname = joinNickname.trim() || loadSavedNickname() || DEFAULT_NICKNAME;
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
      saveNickname(nickname);
      setJoinNickname(nickname);
      await enterRoom(response.room, keys, nickname.slice(0, NICKNAME_MAX));
    } catch (error) {
      if (error instanceof SecretApiError && (error.status === 403 || error.status === 404)) {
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
      if (sessionRef.current?.clientId !== current.clientId) return;
      appendMessage({
        id: response.message.id,
        clientId: response.message.client_id,
        nickname: current.nickname,
        text,
        createdAt: response.message.created_at,
        mine: true,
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

  const inRoom = session !== null;
  const hasRoomChips = roomsStatus === "ready" && rooms.length > 0;
  const showManualInput =
    manualRoom || roomsStatus === "error" || (roomsStatus === "ready" && rooms.length === 0);
  const selectedRoom = !manualRoom && hasRoomChips && joinRoomId
    ? rooms.find((room) => room.room_id === joinRoomId) || null
    : null;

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
                    placeholder={`비워 두면 “${DEFAULT_NICKNAME}”`}
                    maxLength={NICKNAME_MAX}
                    autoComplete="off"
                  />
                  <p className="garden-help">
                    지난번에 쓴 별칭을 기억해 둘게요. 비워 두면 “{DEFAULT_NICKNAME}”로 보여요.
                  </p>
                </div>
                <button type="submit" className="garden-btn garden-btn-primary" disabled={busy}>
                  {busy ? "방을 만드는 중…" : "방 만들기"}
                </button>
              </form>
            ) : (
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
                      지금 열린 방이 없어요. 아래에 방 이름을 직접 입력해 입장해 주세요.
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
                    별칭 <strong>{joinNickname.trim() || DEFAULT_NICKNAME}</strong>
                    <span className="garden-nick-edit">바꾸기</span>
                  </summary>
                  <div className="garden-field">
                    <label htmlFor="garden-join-nickname">별칭(닉네임)</label>
                    <input
                      id="garden-join-nickname"
                      type="text"
                      value={joinNickname}
                      onChange={(event) => setJoinNickname(event.target.value)}
                      placeholder={`비워 두면 “${DEFAULT_NICKNAME}”`}
                      maxLength={NICKNAME_MAX}
                      autoComplete="off"
                    />
                    <p className="garden-help">
                      그냥 입장하면 지난번 별칭(없으면 “{DEFAULT_NICKNAME}”)으로 들어가요.
                    </p>
                  </div>
                </details>

                <button type="submit" className="garden-btn garden-btn-primary" disabled={busy}>
                  {busy ? "입장하는 중…" : "입장"}
                </button>
              </form>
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
              </div>
              <span className="garden-status" data-testid="garden-connection">
                <span
                  className={`garden-dot${connected ? " is-on" : ""}`}
                  aria-hidden="true"
                />
                {connected ? "실시간 연결됨" : "연결 중…"}
              </span>
            </div>

            <div className="garden-messages" ref={scrollerRef} data-testid="garden-messages">
              {messages.length === 0 ? (
                <p className="garden-empty">
                  아직 대화가 없어요.
                  <br />
                  첫 메시지를 보내 보세요. 메시지는 이 기기에서 암호화되어 서버에는 암호문만
                  저장됩니다.
                </p>
              ) : (
                messages.map((message) => (
                  <div
                    key={message.id}
                    className={`garden-msg${message.mine ? " mine" : ""}${
                      message.locked ? " is-locked" : ""
                    }`}
                    data-testid="garden-message"
                  >
                    <div className="garden-msg-head">
                      <span className="garden-msg-nick">{message.mine ? "나" : message.nickname}</span>
                      <span className="garden-msg-time">{formatTime(message.createdAt)}</span>
                    </div>
                    <div className="garden-msg-text">{message.text}</div>
                  </div>
                ))
              )}
            </div>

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

            <form className="garden-composer" onSubmit={handleSend} aria-label="메시지 보내기">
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
    </div>
  );
}
