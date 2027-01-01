import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Overlay from "./Overlay";
import {
  MAX_FILE_BYTES,
  SecretApiError,
  createInvite,
  deleteFile,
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
  uploadFile,
  type RoomInfo,
  type RoomSummary,
} from "./api";
import { encryptFile, encryptMessage, deriveRoomKeys } from "./crypto";
import { autoNicknameFor, DEVICE_ID_STORAGE_KEY, loadMineOverrides } from "./identity";
import { loadPassToken, PASS_TOKEN_RE } from "./pass";
import { DISCONNECTED_NOTE, PING_INTERVAL_MS, RECONNECT_NOTE } from "./realtime";
import { INACTIVITY_LOCK_MS } from "./inactivity";
import { MESSAGE_EXPIRY_CHECK_INTERVAL_MS } from "./retention";

const heicMocks = vi.hoisted(() => ({ convertHeicToJpeg: vi.fn() }));
vi.mock("./heic", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./heic")>();
  return { ...actual, convertHeicToJpeg: heicMocks.convertHeicToJpeg };
});

vi.mock("./api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./api")>();
  return {
    ...actual,
    listRooms: vi.fn(),
    joinRoom: vi.fn(),
    fetchMessages: vi.fn(),
    postMessage: vi.fn(),
    markRead: vi.fn(),
    uploadFile: vi.fn(),
    fetchFile: vi.fn(),
    deleteFile: vi.fn(),
    enablePass: vi.fn(),
    fetchPassStatus: vi.fn(),
    createInvite: vi.fn(),
    redeemInvite: vi.fn(),
    revokePassDevice: vi.fn(),
    disablePass: vi.fn(),
  };
});

const ROOM_INFO: RoomInfo = {
  room_id: "기남",
  signal: "..",
  ttl_hours: 0,
  created_at: 1_800_000_000,
  expires_at: null,
  created_at_iso: "2026-12-19T13:00:00+09:00",
  expires_at_iso: null,
};

const ROOM_SUMMARY: RoomSummary = {
  room_id: "기남",
  ttl_hours: 0,
  created_at: 1_800_000_000,
  expires_at: null,
  created_at_iso: "2026-12-19T13:00:00+09:00",
  expires_at_iso: null,
};

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  onopen: (() => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  url: string;
  readyState = FakeWebSocket.CONNECTING;
  /** 클라이언트가 보낸 메시지(핑 등) */
  sent: string[] = [];
  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }
  send(data: string) {
    if (this.readyState !== FakeWebSocket.OPEN) return;
    this.sent.push(String(data));
  }
  close() {
    this.readyState = FakeWebSocket.CLOSED;
  }
  /** 테스트에서 서버가 보낸 WebSocket 이벤트를 흉내 낸다. */
  emit(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) } as MessageEvent);
  }
  /** 테스트에서 서버가 연결을 받아 준 것처럼(onopen) 만든다. */
  serverOpen() {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.();
  }
  /** 테스트에서 서버가 연결을 닫은 것처럼(onclose) 만든다. */
  serverClose(code = 1006) {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({ code } as CloseEvent);
  }
}

const EMPTY_READS = { ok: true, reads: {}, read_by: {} };

describe("시크릿 가든 방 입장 — 방 목록 클릭 · 비밀번호만", () => {
  beforeEach(() => {
    FakeWebSocket.instances = [];
    vi.stubGlobal("WebSocket", FakeWebSocket);
    vi.mocked(listRooms).mockResolvedValue({ ok: true, rooms: [ROOM_SUMMARY] });
    vi.mocked(joinRoom).mockResolvedValue({ ok: true, room: ROOM_INFO });
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [] });
    vi.mocked(markRead).mockResolvedValue(EMPTY_READS);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("열린 방이 있으면 방 입장 탭을 먼저 보여 주고, 방을 누르면 비밀번호 칸에 포커스가 간다", async () => {
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);

    const chip = await screen.findByRole("button", { name: /기남/ });
    expect(screen.getByRole("tab", { name: "방 입장" })).toHaveAttribute("aria-selected", "true");
    // 기본 상태: 방 이름 직접 입력칸은 숨겨져 있다
    expect(screen.queryByLabelText("방 이름(ID)")).not.toBeInTheDocument();

    await user.click(chip);
    expect(chip).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("비밀번호")).toHaveFocus();
  });

  it("방 클릭 → 비밀번호 → 입장 이면 별칭 없이 바로 들어간다 (기기 고정 자동 별칭)", async () => {
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);

    await user.click(await screen.findByRole("button", { name: /기남/ }));
    await user.type(screen.getByLabelText("비밀번호"), "1234");
    await user.click(screen.getByRole("button", { name: "입장" }));

    await waitFor(() => expect(joinRoom).toHaveBeenCalledTimes(1));
    const [roomId, authHash] = vi.mocked(joinRoom).mock.calls[0];
    expect(roomId).toBe("기남");
    expect(authHash).toMatch(/^[0-9a-f]{64}$/);
    expect(await screen.findByText("기남")).toBeInTheDocument();
    // 별칭을 비워 두면 누구나 똑같은 "게스트"가 아니라, 이 기기 전용 별칭(예: 게스트 7F3A)으로 들어간다
    const deviceId = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    expect(deviceId).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(screen.getByTestId("garden-my-nickname")).toHaveTextContent(autoNicknameFor(deviceId!));
    // 자동 별칭은 사용자가 고른 별칭이 아니므로 저장하지 않는다
    expect(window.localStorage.getItem("garden:last-nickname")).toBeNull();
  });

  it("직전에 쓴 별칭을 기억해 자동으로 쓰고, 접힌 칸에서 바꿀 수 있다", async () => {
    window.localStorage.setItem("garden:last-nickname", "기남아빠");
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);

    await user.click(await screen.findByRole("button", { name: /기남/ }));
    const summary = screen.getByText("기남아빠");
    expect(summary).toBeInTheDocument();
    // 별칭 입력란은 접혀 있어 화면을 차지하지 않는다
    expect(screen.getByLabelText("별칭(닉네임)")).not.toBeVisible();
  });

  it("열린 방이 없으면 방 이름 직접 입력으로 입장할 수 있다", async () => {
    vi.mocked(listRooms).mockResolvedValue({ ok: true, rooms: [] });
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);

    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "방 만들기" })).toHaveAttribute(
        "aria-selected",
        "true",
      ),
    );
    await user.click(screen.getByRole("tab", { name: "방 입장" }));

    await user.type(await screen.findByLabelText("방 이름(ID)"), "기남");
    await user.type(screen.getByLabelText("비밀번호"), "1234");
    await user.click(screen.getByRole("button", { name: "입장" }));

    await waitFor(() => expect(joinRoom).toHaveBeenCalledTimes(1));
    expect(vi.mocked(joinRoom).mock.calls[0][0]).toBe("기남");
  });

  it("방 목록을 불러오지 못해도 방 이름을 직접 입력해 입장할 수 있다", async () => {
    vi.mocked(listRooms).mockRejectedValue(new Error("offline"));
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);

    await user.click(screen.getByRole("tab", { name: "방 입장" }));
    expect(await screen.findByText(/방 목록을 불러오지 못했어요/)).toBeInTheDocument();
    expect(screen.getByLabelText("방 이름(ID)")).toBeInTheDocument();
  });
});

describe("시크릿 가든 — 나갔다 다시 들어와도 '나'와 '상대' 구분", () => {
  const legacyOtherId = "old-other-device-0001";

  beforeEach(() => {
    FakeWebSocket.instances = [];
    vi.stubGlobal("WebSocket", FakeWebSocket);
    vi.mocked(listRooms).mockResolvedValue({ ok: true, rooms: [ROOM_SUMMARY] });
    vi.mocked(joinRoom).mockResolvedValue({ ok: true, room: ROOM_INFO });
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [] });
    vi.mocked(markRead).mockResolvedValue(EMPTY_READS);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function enterRoom(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("button", { name: /기남/ }));
    await user.type(screen.getByLabelText("비밀번호"), "1234");
    await user.click(screen.getByRole("button", { name: "입장" }));
    await screen.findByTestId("garden-my-nickname");
    const deviceId = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    expect(deviceId).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    return deviceId!;
  }

  /** 예전 코드가 저장해 둔 메시지 — 별칭이 기본값 "게스트" 이고 client_id 는 옛 임시 값. */
  async function legacyOtherMessage() {
    const keys = await deriveRoomKeys("기남", "1234");
    const encrypted = await encryptMessage(keys.key, { nickname: "게스트", text: "옛날 상대 글" });
    return {
      id: "old-1",
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      client_id: legacyOtherId,
      created_at: 1_800_000_100,
    };
  }

  it("내 글은 오른쪽 '나', 상대 글은 꼬리표 붙은 상대 이름으로 보이고 재입장해도 유지된다", async () => {
    const old = await legacyOtherMessage();
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [old] });
    vi.mocked(postMessage).mockImplementation(async (_roomId, payload) => ({
      ok: true,
      message: {
        id: "new-1",
        ciphertext: payload.ciphertext,
        iv: payload.iv,
        client_id: payload.client_id,
        created_at: 1_800_000_200,
      },
    }));

    const user = userEvent.setup();
    const first = render(<Overlay onClose={() => {}} />);
    const deviceId = await enterRoom(user);

    // 옛 상대 글 — 똑같은 "게스트"가 아니라 보낸 사람 꼬리표가 붙는다
    const oldRow = (await screen.findByText("옛날 상대 글")).closest(
      "[data-testid='garden-message']",
    ) as HTMLElement;
    expect(oldRow.dataset.mine).toBe("false");
    expect(oldRow.querySelector(".garden-msg-nick")).toHaveTextContent("게스트 · 0001");

    // 내가 보낸 글 — 오른쪽 · '나' · 기기 고정 식별자로 저장된다
    await user.type(screen.getByLabelText("메시지 입력"), "안녕 나야");
    await user.click(screen.getByRole("button", { name: "보내기" }));
    const mineRow = (await screen.findByText("안녕 나야")).closest(
      "[data-testid='garden-message']",
    ) as HTMLElement;
    expect(mineRow.dataset.mine).toBe("true");
    expect(mineRow.querySelector(".garden-msg-nick")).toHaveTextContent(/^나$/);
    const sent = vi.mocked(postMessage).mock.calls[0][1];
    expect(sent.client_id).toBe(deviceId);

    // 나갔다 다시 들어오기 — 서버에 남아 있던 내 글의 client_id 가 기기 식별자와 같다
    first.unmount();
    vi.mocked(fetchMessages).mockResolvedValue({
      ok: true,
      room: ROOM_INFO,
      messages: [
        old,
        {
          id: "new-1",
          ciphertext: sent.ciphertext,
          iv: sent.iv,
          client_id: sent.client_id,
          created_at: 1_800_000_200,
        },
      ],
    });
    render(<Overlay onClose={() => {}} />);
    const secondDeviceId = await enterRoom(user);
    expect(secondDeviceId).toBe(deviceId);

    const againMine = (await screen.findByText("안녕 나야")).closest(
      "[data-testid='garden-message']",
    ) as HTMLElement;
    expect(againMine.dataset.mine).toBe("true");
    expect(againMine.querySelector(".garden-msg-nick")).toHaveTextContent(/^나$/);

    const againOld = screen.getByText("옛날 상대 글").closest(
      "[data-testid='garden-message']",
    ) as HTMLElement;
    expect(againOld.dataset.mine).toBe("false");
    expect(againOld.querySelector(".garden-msg-nick")).toHaveTextContent("게스트 · 0001");
    expect(screen.getByTestId("garden-my-nickname")).toHaveTextContent(autoNicknameFor(deviceId));
  });

  it("옛 '게스트' 메시지를 '내 글'로 표시하면 오른쪽 '나'로 바뀌고 다시 들어와도 유지된다", async () => {
    const old = await legacyOtherMessage();
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [old] });

    const user = userEvent.setup();
    const first = render(<Overlay onClose={() => {}} />);
    await enterRoom(user);

    const row = (await screen.findByText("옛날 상대 글")).closest(
      "[data-testid='garden-message']",
    ) as HTMLElement;
    expect(row.dataset.mine).toBe("false");

    await user.click(screen.getByRole("button", { name: "이 메시지를 내가 보낸 것으로 표시" }));
    expect(row.dataset.mine).toBe("true");
    expect(row.querySelector(".garden-msg-nick")).toHaveTextContent(/^나$/);
    expect(loadMineOverrides("기남")).toContain("old-1");

    // 다시 들어와도 '내 글' 표시가 유지된다
    first.unmount();
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);
    const again = (await screen.findByText("옛날 상대 글")).closest(
      "[data-testid='garden-message']",
    ) as HTMLElement;
    expect(again.dataset.mine).toBe("true");

    // '표시 해제'로 되돌린다
    await user.click(screen.getByRole("button", { name: "내 글 표시 해제" }));
    expect(again.dataset.mine).toBe("false");
    expect(loadMineOverrides("기남")).not.toContain("old-1");
  });
});

describe("시크릿 가든 — 읽음 / 안 읽음 표시", () => {
  const otherDeviceId = "other-device-0002";

  beforeEach(() => {
    FakeWebSocket.instances = [];
    vi.stubGlobal("WebSocket", FakeWebSocket);
    vi.mocked(listRooms).mockResolvedValue({ ok: true, rooms: [ROOM_SUMMARY] });
    vi.mocked(joinRoom).mockResolvedValue({ ok: true, room: ROOM_INFO });
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [] });
    vi.mocked(markRead).mockResolvedValue(EMPTY_READS);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function enterRoom(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("button", { name: /기남/ }));
    await user.type(screen.getByLabelText("비밀번호"), "1234");
    await user.click(screen.getByRole("button", { name: "입장" }));
    await screen.findByTestId("garden-my-nickname");
    return window.localStorage.getItem(DEVICE_ID_STORAGE_KEY)!;
  }

  async function encrypted(nickname: string, text: string) {
    const keys = await deriveRoomKeys("기남", "1234");
    return encryptMessage(keys.key, { nickname, text });
  }

  function rowOf(text: string): HTMLElement {
    const el = screen.getByText(text).closest("[data-testid='garden-message']") as HTMLElement;
    expect(el).toBeTruthy();
    return el;
  }

  it("입장하면 쌓여 있던 상대 메시지까지 자동으로 읽음 처리한다", async () => {
    const enc = await encrypted("게스트 0002", "상대가 남긴 글");
    vi.mocked(fetchMessages).mockResolvedValue({
      ok: true,
      room: ROOM_INFO,
      messages: [
        {
          id: "other-1",
          ciphertext: enc.ciphertext,
          iv: enc.iv,
          client_id: otherDeviceId,
          created_at: 1_800_000_100,
          read_by: [otherDeviceId],
        },
      ],
    });

    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    const deviceId = await enterRoom(user);
    await screen.findByText("상대가 남긴 글");

    await waitFor(() =>
      expect(markRead).toHaveBeenCalledWith("기남", {
        auth_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
        client_id: deviceId,
        message_id: "other-1",
      }),
    );
  });

  it("상대가 보낸 새 메시지를 실시간으로 받으면 읽음 처리한다", async () => {
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    const deviceId = await enterRoom(user);
    expect(markRead).not.toHaveBeenCalled();

    const enc = await encrypted("게스트 0002", "방금 온 메시지");
    const ws = FakeWebSocket.instances.at(-1)!;
    await act(async () => {
      ws.emit({
        type: "message",
        message: {
          id: "other-2",
          ciphertext: enc.ciphertext,
          iv: enc.iv,
          client_id: otherDeviceId,
          created_at: 1_800_000_300,
        },
      });
    });

    const row = (await screen.findByText("방금 온 메시지")).closest(
      "[data-testid='garden-message']",
    ) as HTMLElement;
    expect(row.dataset.mine).toBe("false");

    await waitFor(() =>
      expect(markRead).toHaveBeenCalledWith("기남", {
        auth_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
        client_id: deviceId,
        message_id: "other-2",
      }),
    );
  });

  it("입장 → 내 메시지 전송 → 안 읽음 '1' → 상대가 읽음 → '읽음' → 나갔다 재입장해도 유지", async () => {
    vi.mocked(postMessage).mockImplementation(async (_roomId, payload) => ({
      ok: true,
      message: {
        id: "new-1",
        ciphertext: payload.ciphertext,
        iv: payload.iv,
        client_id: payload.client_id,
        created_at: 1_800_000_200,
      },
    }));

    const user = userEvent.setup();
    const first = render(<Overlay onClose={() => {}} />);
    const deviceId = await enterRoom(user);

    await user.type(screen.getByLabelText("메시지 입력"), "읽음 테스트");
    await user.click(screen.getByRole("button", { name: "보내기" }));
    const row = await waitFor(() => rowOf("읽음 테스트"));
    const badge = () => row.querySelector("[data-testid='garden-read']") as HTMLElement;
    // 상대가 아직 안 읽음 — 보낸 직후에는 '1'
    expect(badge()).toHaveTextContent(/^1$/);
    expect(badge()).toHaveAttribute("data-read", "false");

    // 상대가 방에 들어와 내 메시지를 읽으면 서버가 'read' 이벤트를 보낸다
    const ws = FakeWebSocket.instances.at(-1)!;
    await act(async () => {
      ws.emit({ type: "read", reads: {}, read_by: { "new-1": [deviceId, otherDeviceId] } });
    });
    expect(badge()).toHaveTextContent("읽음");
    expect(badge()).toHaveAttribute("data-read", "true");

    // 나갔다 다시 들어와도 읽음 상태가 그대로
    const sent = vi.mocked(postMessage).mock.calls[0][1];
    first.unmount();
    vi.mocked(fetchMessages).mockResolvedValue({
      ok: true,
      room: ROOM_INFO,
      messages: [
        {
          id: "new-1",
          ciphertext: sent.ciphertext,
          iv: sent.iv,
          client_id: sent.client_id,
          created_at: 1_800_000_200,
          read_by: [deviceId, otherDeviceId],
        },
      ],
    });
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);

    await screen.findByText("읽음 테스트");
    const again = rowOf("읽음 테스트");
    const againBadge = again.querySelector("[data-testid='garden-read']") as HTMLElement;
    expect(again.dataset.mine).toBe("true");
    expect(againBadge).toHaveTextContent("읽음");
    expect(againBadge).toHaveAttribute("data-read", "true");
  });

  it("상대가 아직 안 읽은 내 메시지는 재입장해도 '1' 로 남는다", async () => {
    vi.mocked(postMessage).mockImplementation(async (_roomId, payload) => ({
      ok: true,
      message: {
        id: "new-2",
        ciphertext: payload.ciphertext,
        iv: payload.iv,
        client_id: payload.client_id,
        created_at: 1_800_000_400,
      },
    }));

    const user = userEvent.setup();
    const first = render(<Overlay onClose={() => {}} />);
    const deviceId = await enterRoom(user);
    await user.type(screen.getByLabelText("메시지 입력"), "아직 안 읽음");
    await user.click(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => rowOf("아직 안 읽음"));
    const sent = vi.mocked(postMessage).mock.calls[0][1];
    first.unmount();

    vi.mocked(fetchMessages).mockResolvedValue({
      ok: true,
      room: ROOM_INFO,
      messages: [
        {
          id: "new-2",
          ciphertext: sent.ciphertext,
          iv: sent.iv,
          client_id: sent.client_id,
          created_at: 1_800_000_400,
          read_by: [deviceId],
        },
      ],
    });
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);
    await screen.findByText("아직 안 읽음");
    const again = rowOf("아직 안 읽음");
    const badge = again.querySelector("[data-testid='garden-read']") as HTMLElement;
    expect(badge).toHaveTextContent(/^1$/);
    expect(badge).toHaveAttribute("data-read", "false");
  });
});

describe("시크릿 가든 — 사진·음악·파일 첨부(E2EE)", () => {
  const otherDeviceId = "other-device-0003";

  let blobStore: Map<string, Uint8Array<ArrayBuffer>>;
  let createdUrls: string[];
  let revokedUrls: string[];
  let urlSeq: number;
  let uploadSeq: number;
  let sentSeq: number;
  let clickedAnchors: HTMLAnchorElement[];

  beforeEach(() => {
    FakeWebSocket.instances = [];
    vi.stubGlobal("WebSocket", FakeWebSocket);
    vi.mocked(listRooms).mockResolvedValue({ ok: true, rooms: [ROOM_SUMMARY] });
    vi.mocked(joinRoom).mockResolvedValue({ ok: true, room: ROOM_INFO });
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [] });
    vi.mocked(markRead).mockResolvedValue(EMPTY_READS);
    vi.mocked(deleteFile).mockResolvedValue({ ok: true, deleted: true });

    blobStore = new Map();
    createdUrls = [];
    revokedUrls = [];
    urlSeq = 0;
    uploadSeq = 0;
    sentSeq = 0;
    clickedAnchors = [];

    // jsdom 에는 URL.createObjectURL 이 없어 테스트용으로 갈음한다
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn(() => {
        const url = `blob:mock-${++urlSeq}`;
        createdUrls.push(url);
        return url;
      }),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn((url: string) => {
        revokedUrls.push(String(url));
      }),
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clickedAnchors.push(this);
    });

    // 암호화된 블롭을 메모리에 저장하는 가짜 서버
    vi.mocked(uploadFile).mockImplementation(async (_roomId, _authHash, data) => {
      const file_id = (++uploadSeq).toString(16).padStart(32, "0");
      blobStore.set(file_id, new Uint8Array(data));
      return { file_id, size: data.length, created_at: 1_800_000_100 };
    });
    vi.mocked(fetchFile).mockImplementation(async (_roomId, fileId) => {
      const stored = blobStore.get(fileId);
      if (!stored) {
        throw new SecretApiError("file_not_found", 404, "파일을 찾을 수 없어요. 방이 폭파되었거나 만료되어 삭제되었어요.");
      }
      return new Uint8Array(stored);
    });
    vi.mocked(postMessage).mockImplementation(async (_roomId, payload) => ({
      ok: true,
      message: {
        id: `sent-${++sentSeq}`,
        ciphertext: payload.ciphertext,
        iv: payload.iv,
        client_id: payload.client_id,
        created_at: 1_800_000_200,
        ...(payload.attachment_file_id
          ? { attachment: { file_id: payload.attachment_file_id, size: blobStore.get(payload.attachment_file_id)?.length ?? 0 } }
          : {}),
      },
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function enterRoom(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("button", { name: /기남/ }));
    await user.type(screen.getByLabelText("비밀번호"), "1234");
    await user.click(screen.getByRole("button", { name: "입장" }));
    await screen.findByTestId("garden-my-nickname");
    return window.localStorage.getItem(DEVICE_ID_STORAGE_KEY)!;
  }

  /** 상대가 보낸 첨부 메시지를 서버 형식(암호문 블롭 + 암호문 메시지)으로 만든다. */
  async function otherAttachmentMessage(input: {
    id: string;
    fileId: string;
    name: string;
    mime: string;
    bytes: Uint8Array<ArrayBuffer>;
    text?: string;
  }) {
    const keys = await deriveRoomKeys("기남", "1234");
    const blob = await encryptFile(keys.key, input.bytes);
    blobStore.set(input.fileId, new Uint8Array(blob.data));
    const encrypted = await encryptMessage(keys.key, {
      nickname: "게스트 0002",
      text: input.text ?? "",
      attachment: {
        fileId: input.fileId,
        name: input.name,
        mime: input.mime,
        size: input.bytes.length,
        iv: blob.iv,
      },
    });
    return {
      id: input.id,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      client_id: otherDeviceId,
      created_at: 1_800_000_150,
      read_by: [otherDeviceId],
    };
  }

  function rowOf(element: HTMLElement): HTMLElement {
    return element.closest("[data-testid='garden-message']") as HTMLElement;
  }

  it("사진을 보내면 암호화된 블롭만 업로드되고, 말풍선에 미리보기·크게 보기·다운로드·읽음 표시가 뜬다", async () => {
    const user = userEvent.setup();
    const view = render(<Overlay onClose={() => {}} />);
    const deviceId = await enterRoom(user);

    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
    const file = new File([pngBytes], "강아지.png", { type: "image/png" });
    await user.upload(screen.getByTestId("garden-file-input"), file);

    await waitFor(() => expect(postMessage).toHaveBeenCalledTimes(1));
    const [roomId, authHash, uploadedData] = vi.mocked(uploadFile).mock.calls[0];
    expect(roomId).toBe("기남");
    expect(authHash).toMatch(/^[0-9a-f]{64}$/);
    // 원본이 아니라 AES-GCM 암호문(원본 + 16바이트 인증 태그)이 올라간다
    expect(uploadedData.length).toBe(pngBytes.length + 16);
    expect(Array.from(uploadedData.slice(0, 4))).not.toEqual([137, 80, 78, 71]);

    const sent = vi.mocked(postMessage).mock.calls[0][1];
    expect(sent.client_id).toBe(deviceId);
    expect(sent.attachment_file_id).toMatch(/^[0-9a-f]{32}$/);
    // 메시지 암호문에는 파일 이름·종류가 평문으로 남지 않는다
    expect(sent.ciphertext).not.toContain("강아지");
    expect(sent.ciphertext).not.toContain("image/png");

    // 내가 보낸 사진은 바로 미리보기(서버에서 다시 내려받지 않음)
    const img = await screen.findByTestId("garden-image");
    expect(img).toHaveAttribute("alt", "강아지.png");
    expect(img.getAttribute("src")).toMatch(/^blob:mock-/);
    expect(vi.mocked(URL.createObjectURL).mock.calls[0][0]).toBeInstanceOf(Blob);
    expect(fetchFile).not.toHaveBeenCalled();

    const row = rowOf(img);
    expect(row.dataset.mine).toBe("true");
    expect(within(row).getByText("강아지.png")).toBeInTheDocument();
    expect(within(row).getByText("12B")).toBeInTheDocument();
    expect(within(row).getByTestId("garden-read")).toHaveTextContent(/^1$/);
    expect(within(row).getByTestId("garden-attachment")).toHaveAttribute("data-kind", "image");
    // 전송이 끝나면 진행 표시는 사라진다
    expect(screen.queryByTestId("garden-upload")).not.toBeInTheDocument();

    // 탭하면 크게 보기
    await user.click(within(row).getByTestId("garden-image-open"));
    const lightbox = screen.getByTestId("garden-lightbox");
    expect(within(lightbox).getByRole("img", { name: "강아지.png" })).toBeInTheDocument();
    await user.click(within(lightbox).getByRole("button", { name: "닫기" }));
    expect(screen.queryByTestId("garden-lightbox")).not.toBeInTheDocument();

    // 다운로드 버튼 → 원본 파일 이름으로 저장
    await user.click(within(row).getByTestId("garden-download"));
    await waitFor(() => expect(clickedAnchors.length).toBe(1));
    expect(clickedAnchors[0].download).toBe("강아지.png");
    expect(clickedAnchors[0].href).toBe(img.getAttribute("src"));

    // 첨부 메시지에도 읽음 표시가 똑같이 동작한다
    const ws = FakeWebSocket.instances.at(-1)!;
    await act(async () => {
      ws.emit({ type: "read", reads: {}, read_by: { "sent-1": [deviceId, otherDeviceId] } });
    });
    expect(within(row).getByTestId("garden-read")).toHaveTextContent("읽음");

    // 방을 나가면(언마운트) blob URL 을 해제한다
    view.unmount();
    expect(revokedUrls).toContain(img.getAttribute("src"));
  });

  it("상대가 보낸 음악은 복호화해 인라인 재생기로 재생하고, 다운로드하면 원래 파일 이름으로 저장한다", async () => {
    const audioBytes = new Uint8Array(2048).fill(7);
    const fileId = "a".repeat(32);
    const message = await otherAttachmentMessage({
      id: "audio-1",
      fileId,
      name: "봄날의 노래.mp3",
      mime: "audio/mpeg",
      bytes: audioBytes,
    });
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [message] });

    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);

    const audio = await screen.findByTestId("garden-audio");
    expect(audio.tagName).toBe("AUDIO");
    expect(audio).toHaveAttribute("controls");
    expect(audio.getAttribute("src")).toMatch(/^blob:mock-/);
    const row = rowOf(audio);
    expect(row.dataset.mine).toBe("false");
    expect(within(row).getByText("봄날의 노래.mp3")).toBeInTheDocument();
    expect(within(row).getByText("2.0KB")).toBeInTheDocument();
    expect(within(row).queryByTestId("garden-read")).not.toBeInTheDocument();
    expect(vi.mocked(fetchFile).mock.calls[0][0]).toBe("기남");
    expect(vi.mocked(fetchFile).mock.calls[0][1]).toBe(fileId);
    // 받은 메시지도 읽음 처리된다
    await waitFor(() =>
      expect(markRead).toHaveBeenCalledWith("기남", expect.objectContaining({ message_id: "audio-1" })),
    );

    await user.click(within(row).getByTestId("garden-download"));
    await waitFor(() => expect(clickedAnchors.length).toBe(1));
    expect(clickedAnchors[0].download).toBe("봄날의 노래.mp3");

    // 계산기로 숨기면 암호화된 미리보기(blob URL)도 메모리에서 해제한다
    const url = audio.getAttribute("src")!;
    await user.click(screen.getByRole("button", { name: "계산기로 숨기기" }));
    expect(revokedUrls).toContain(url);
  });

  it("일반 파일은 다운로드를 누를 때만 복호화해 원래 파일 이름으로 저장한다", async () => {
    const pdfBytes = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55]);
    const fileId = "b".repeat(32);
    const message = await otherAttachmentMessage({
      id: "file-1",
      fileId,
      name: "계약서.pdf",
      mime: "application/pdf",
      bytes: pdfBytes,
    });
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [message] });

    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);

    const row = rowOf(await screen.findByText("계약서.pdf"));
    expect(within(row).getByTestId("garden-attachment")).toHaveAttribute("data-kind", "file");
    expect(within(row).getByText("8B")).toBeInTheDocument();
    // 목록을 볼 때는 내려받지 않는다
    expect(fetchFile).not.toHaveBeenCalled();

    await user.click(within(row).getByTestId("garden-download"));
    await waitFor(() => expect(clickedAnchors.length).toBe(1));
    expect(fetchFile).toHaveBeenCalledTimes(1);
    expect(clickedAnchors[0].download).toBe("계약서.pdf");
    // 복호화된 원본 바이트가 blob 으로 만들어진다
    const createdBlob = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob;
    expect(createdBlob.size).toBe(pdfBytes.length);
  });

  it("25MB를 넘는 파일은 업로드하지 않고 한글 안내를 띄운다", async () => {
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);

    const tooBig = new File([new Uint8Array([1, 2, 3])], "콘서트.mp3", { type: "audio/mpeg" });
    Object.defineProperty(tooBig, "size", { value: MAX_FILE_BYTES + 1 });
    await user.upload(screen.getByTestId("garden-file-input"), tooBig);

    expect(
      await screen.findByText("파일이 너무 커요. 한 파일은 최대 25MB까지 보낼 수 있어요."),
    ).toBeInTheDocument();
    expect(uploadFile).not.toHaveBeenCalled();
    expect(postMessage).not.toHaveBeenCalled();
    expect(screen.getByTestId("garden-upload")).toHaveAttribute("data-stage", "error");

    await user.click(screen.getByTestId("garden-upload-cancel"));
    expect(screen.queryByTestId("garden-upload")).not.toBeInTheDocument();
  });

  it("업로드가 실패하면 한글 오류와 [다시 시도]가 뜨고, 다시 시도하면 전송된다", async () => {
    vi.mocked(uploadFile).mockRejectedValueOnce(
      new SecretApiError("network", 0, "서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요."),
    );
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);

    const file = new File([new Uint8Array([1, 2, 3, 4])], "목소리.m4a", { type: "" });
    await user.upload(screen.getByTestId("garden-file-input"), file);

    const retry = await screen.findByTestId("garden-upload-retry");
    expect(screen.getByText("서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.")).toBeInTheDocument();
    expect(screen.queryByTestId("garden-attachment")).not.toBeInTheDocument();
    expect(deleteFile).not.toHaveBeenCalled();

    await user.click(retry);
    const audio = await screen.findByTestId("garden-audio");
    // 확장자(m4a)로 음악임을 알아내 재생기를 만든다
    expect(rowOf(audio).dataset.mine).toBe("true");
    expect(within(rowOf(audio)).getByText("목소리.m4a")).toBeInTheDocument();
    expect(screen.queryByTestId("garden-upload")).not.toBeInTheDocument();
    expect(uploadFile).toHaveBeenCalledTimes(2);
  });

  it("첨부를 불러오지 못하면 오류를 보여주고 [다시 불러오기]로 재시도한다", async () => {
    const audioBytes = new Uint8Array(64).fill(3);
    const fileId = "c".repeat(32);
    const message = await otherAttachmentMessage({
      id: "audio-2",
      fileId,
      name: "다시받기.mp3",
      mime: "audio/mpeg",
      bytes: audioBytes,
    });
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [message] });
    vi.mocked(fetchFile).mockRejectedValueOnce(
      new SecretApiError("network", 0, "서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요."),
    );

    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);

    const errorBox = await screen.findByTestId("garden-attachment-error");
    expect(errorBox).toHaveTextContent("서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.");
    expect(screen.queryByTestId("garden-audio")).not.toBeInTheDocument();

    await user.click(within(errorBox).getByRole("button", { name: "다시 불러오기" }));
    expect(await screen.findByTestId("garden-audio")).toBeInTheDocument();
    expect(fetchFile).toHaveBeenCalledTimes(2);
  });

  it("상대가 방을 폭파하면 실시간으로 안내하고, 복호화된 첨부·blob URL 도 함께 비운다", async () => {
    const audioBytes = new Uint8Array(32).fill(5);
    const fileId = "d".repeat(32);
    const message = await otherAttachmentMessage({
      id: "audio-3",
      fileId,
      name: "사라질 노래.mp3",
      mime: "audio/mpeg",
      bytes: audioBytes,
    });
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [message] });

    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);
    const audio = await screen.findByTestId("garden-audio");
    const url = audio.getAttribute("src")!;

    const ws = FakeWebSocket.instances.at(-1)!;
    await act(async () => {
      ws.emit({ type: "room_deleted" });
      ws.serverClose();
    });

    // 대화·첨부 말풍선이 사라지고, 폭파 안내가 연결 끊김 문구로 덮이지 않는다
    expect(screen.queryByTestId("garden-attachment")).not.toBeInTheDocument();
    expect(screen.queryByTestId("garden-audio")).not.toBeInTheDocument();
    expect(screen.getByText("방이 폭파되었어요. 대화가 모두 삭제되었습니다.")).toBeInTheDocument();
    expect(screen.queryByText(/실시간 연결이 끊겼어요/)).not.toBeInTheDocument();
    expect(revokedUrls).toContain(url);
  });

  it("메시지 저장에 실패하면 붙지 못한 첨부 블롭을 서버에서 정리한다", async () => {
    vi.mocked(postMessage).mockRejectedValueOnce(new SecretApiError("network", 0, "서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요."));
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);

    const file = new File([new Uint8Array([9, 8, 7])], "정리할 파일.txt", { type: "text/plain" });
    await user.upload(screen.getByTestId("garden-file-input"), file);

    await screen.findByTestId("garden-upload-retry");
    await waitFor(() => expect(deleteFile).toHaveBeenCalledTimes(1));
    const [roomId, authHash, fileId] = vi.mocked(deleteFile).mock.calls[0];
    expect(roomId).toBe("기남");
    expect(authHash).toMatch(/^[0-9a-f]{64}$/);
    expect(fileId).toBe(vi.mocked(postMessage).mock.calls[0][1].attachment_file_id);
    expect(screen.queryByTestId("garden-attachment")).not.toBeInTheDocument();
  });
});

describe("시크릿 가든 — 파일 선택창 자동 잠금 튕김 수정 · 인앱 사진 뷰어", () => {
  const otherDeviceId = "other-device-0003";

  let blobStore: Map<string, Uint8Array<ArrayBuffer>>;
  let urlSeq: number;
  let uploadSeq: number;
  let sentSeq: number;
  let clickedAnchors: HTMLAnchorElement[];

  function setVisibility(state: "hidden" | "visible") {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
  }

  function restoreVisibility() {
    Reflect.deleteProperty(document, "visibilityState");
  }

  beforeEach(() => {
    FakeWebSocket.instances = [];
    vi.stubGlobal("WebSocket", FakeWebSocket);
    vi.mocked(listRooms).mockResolvedValue({ ok: true, rooms: [ROOM_SUMMARY] });
    vi.mocked(joinRoom).mockResolvedValue({ ok: true, room: ROOM_INFO });
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [] });
    vi.mocked(markRead).mockResolvedValue(EMPTY_READS);
    vi.mocked(deleteFile).mockResolvedValue({ ok: true, deleted: true });

    blobStore = new Map();
    urlSeq = 0;
    uploadSeq = 0;
    sentSeq = 0;
    clickedAnchors = [];

    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn(() => `blob:mock-${++urlSeq}`),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clickedAnchors.push(this);
    });

    vi.mocked(uploadFile).mockImplementation(async (_roomId, _authHash, data) => {
      const file_id = (++uploadSeq).toString(16).padStart(32, "0");
      blobStore.set(file_id, new Uint8Array(data));
      return { file_id, size: data.length, created_at: 1_800_000_100 };
    });
    vi.mocked(fetchFile).mockImplementation(async (_roomId, fileId) => {
      const stored = blobStore.get(fileId);
      if (!stored) {
        throw new SecretApiError("file_not_found", 404, "파일을 찾을 수 없어요. 방이 폭파되었거나 만료되어 삭제되었어요.");
      }
      return new Uint8Array(stored);
    });
    vi.mocked(postMessage).mockImplementation(async (_roomId, payload) => ({
      ok: true,
      message: {
        id: `sent-${++sentSeq}`,
        ciphertext: payload.ciphertext,
        iv: payload.iv,
        client_id: payload.client_id,
        created_at: 1_800_000_200,
        ...(payload.attachment_file_id
          ? { attachment: { file_id: payload.attachment_file_id, size: blobStore.get(payload.attachment_file_id)?.length ?? 0 } }
          : {}),
      },
    }));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    restoreVisibility();
  });

  async function enterRoom(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("button", { name: /기남/ }));
    await user.type(screen.getByLabelText("비밀번호"), "1234");
    await user.click(screen.getByRole("button", { name: "입장" }));
    await screen.findByTestId("garden-my-nickname");
    return window.localStorage.getItem(DEVICE_ID_STORAGE_KEY)!;
  }

  async function otherImageMessage(input: { id: string; fileId: string; name: string }) {
    const keys = await deriveRoomKeys("기남", "1234");
    const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, input.id.length]);
    const blob = await encryptFile(keys.key, bytes);
    blobStore.set(input.fileId, new Uint8Array(blob.data));
    const encrypted = await encryptMessage(keys.key, {
      nickname: "게스트 0002",
      text: "",
      attachment: {
        fileId: input.fileId,
        name: input.name,
        mime: "image/png",
        size: bytes.length,
        iv: blob.iv,
      },
    });
    return {
      id: input.id,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      client_id: otherDeviceId,
      created_at: 1_800_000_150,
      read_by: [otherDeviceId],
    };
  }

  it("📎 를 누르고 파일 선택창에 화면을 가려도(hidden·blur·pagehide) 계산기로 튕기지 않고, 고른 사진이 그대로 업로드된다", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Overlay onClose={onClose} />);
    await enterRoom(user);

    const inputClick = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    await user.click(screen.getByTestId("garden-attach-button"));
    expect(inputClick).toHaveBeenCalledTimes(1);

    // 안드로이드에서 파일 선택창이 열린 동안: 문서가 hidden 이 되고 창 포커스가 빠지며 pagehide 가 올 수 있다
    setVisibility("hidden");
    fireEvent(window, new Event("blur"));
    fireEvent(window, new Event("pagehide"));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId("garden-my-nickname")).toBeInTheDocument();
    // 폴더를 오래 살펴봐도(선택창이 열려 있는 동안) 방이 유지된다
    expect(screen.getByTestId("garden-messages")).toBeInTheDocument();

    // 파일을 고르고 돌아온 순간
    setVisibility("visible");
    fireEvent(window, new Event("focus"));
    const file = new File([new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4])], "폴더사진.png", { type: "image/png" });
    await user.upload(screen.getByTestId("garden-file-input"), file);

    await waitFor(() => expect(postMessage).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId("garden-image")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    // 업로드 직후의 짧은 꼬리 유예 동안에도 blur/숨김에 튕기지 않는다
    fireEvent(window, new Event("blur"));
    setVisibility("hidden");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId("garden-image")).toBeInTheDocument();
    inputClick.mockRestore();
  });

  it("파일 선택 유예가 없을 때는 일반적인 탭/앱 전환(visibilitychange hidden·blur)에 예전처럼 즉시 계산기로 숨긴다", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Overlay onClose={onClose} />);
    await enterRoom(user);

    setVisibility("hidden");
    expect(onClose).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByTestId("garden-messages")).not.toBeInTheDocument());
  });

  it("일반 상태에서 창 포커스가 빠져도(blur) 화면이 보이고 입력 중이 아니면 잠시 뒤 자동 잠금된다", async () => {
    const onClose = vi.fn();
    let now = 5_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    const user = userEvent.setup();
    render(<Overlay onClose={onClose} />);
    await enterRoom(user);

    now += 5_000; // 마지막 조작("방 누르기·입장")으로부터 1.5초 이상 지남
    window.dispatchEvent(new Event("blur"));
    // 바로 잠그지 않고 잠시(250ms) 뒤 진짜 이탈인지 확인합니다
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1), { timeout: 2_000 });
  });

  it("방을 누르고 비밀번호칸으로 포커스(소프트 키보드)가 가며 window blur 가 튀어도(화면은 visible) 계산기로 튕기지 않는다", async () => {
    const onClose = vi.fn();
    vi.spyOn(document, "hasFocus").mockReturnValue(false); // 키보드가 올라오며 창 포커스를 잃은 상태
    const user = userEvent.setup();
    render(<Overlay onClose={onClose} />);

    // 방 목록이 뜨고 방을 누른다 → 비밀번호칸으로 포커스(안드로이드에서는 소프트 키보드가 올라오며 blur 가 튈 수 있음)
    await user.click(await screen.findByRole("button", { name: /기남/ }));
    expect(screen.getByLabelText("비밀번호")).toHaveFocus();
    window.dispatchEvent(new Event("blur"));
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(onClose).not.toHaveBeenCalled();

    // 비밀번호를 넣고 입장해 채팅 화면이 올라온 직후에도 마찬가지
    await user.type(screen.getByLabelText("비밀번호"), "1234");
    await user.click(screen.getByRole("button", { name: "입장" }));
    await screen.findByTestId("garden-my-nickname");
    window.dispatchEvent(new Event("blur"));
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId("garden-messages")).toBeInTheDocument();
  });

  it("파일 선택을 취소(cancel)하면 잠시(4초) 유예한 뒤 다시 일반 자동 잠금이 동작한다", async () => {
    let now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Overlay onClose={onClose} />);
    await enterRoom(user);

    const inputClick = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    await user.click(screen.getByTestId("garden-attach-button"));
    now += 500;
    setVisibility("hidden");
    fireEvent(window, new Event("blur"));
    expect(onClose).not.toHaveBeenCalled();

    // 선택창을 취소하고 돌아옴 — input 의 cancel 이벤트
    now += 1_000;
    setVisibility("visible");
    fireEvent(window, new Event("focus"));
    fireEvent(screen.getByTestId("garden-file-input"), new Event("cancel"));

    now += 3_000; // 취소 유예(4초) 안
    setVisibility("hidden");
    expect(onClose).not.toHaveBeenCalled();

    now += 1_500; // 유예가 끝난 뒤
    setVisibility("hidden");
    expect(onClose).toHaveBeenCalledTimes(1);
    inputClick.mockRestore();
  });

  it("선택창에서 change·cancel 이벤트 없이 돌아오면 복귀 4초 뒤 유예가 풀린다", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Overlay onClose={onClose} />);
    await enterRoom(user);

    // 복귀 4초 타이머까지 검증하기 위해 가짜 타이머로 전환
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-28T09:00:00+09:00").getTime());
      const inputClick = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
      fireEvent.click(screen.getByTestId("garden-attach-button"));

      act(() => {
        vi.advanceTimersByTime(100);
      });
      setVisibility("hidden");
      expect(onClose).not.toHaveBeenCalled();

      act(() => {
        vi.advanceTimersByTime(1_000);
      });
      setVisibility("visible"); // 파일 선택 이벤트 없이 돌아옴 → 복귀 4초 타이머 시작
      // 복귀 직후(4초 안)에는 아직 유예 중
      act(() => {
        vi.advanceTimersByTime(1_000);
      });
      setVisibility("hidden");
      expect(onClose).not.toHaveBeenCalled();
      // 복귀 4초가 지나면 타이머가 유예를 풀고, 다음 숨김은 자동 잠금
      act(() => {
        vi.advanceTimersByTime(3_000);
      });
      setVisibility("hidden");
      expect(onClose).toHaveBeenCalledTimes(1);
      inputClick.mockRestore();
    } finally {
      vi.useRealTimers();
    }
  });

  it("다운로드 버튼을 누른 직후 blur/숨김이 와도 유예(8초) 동안은 튕기지 않고, 지나면 잠긴다", async () => {
    let now = 3_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const message = await otherImageMessage({ id: "img-dl", fileId: "e".repeat(32), name: "저장사진.png" });
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [message] });
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Overlay onClose={onClose} />);
    await enterRoom(user);
    const img = await screen.findByTestId("garden-image");
    const row = img.closest("[data-testid='garden-message']") as HTMLElement;

    await user.click(within(row).getByTestId("garden-download"));
    await waitFor(() => expect(clickedAnchors.length).toBe(1));

    now += 500;
    fireEvent(window, new Event("blur"));
    setVisibility("hidden");
    expect(onClose).not.toHaveBeenCalled();

    now += 8_000;
    setVisibility("hidden");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("사진 크게 보기는 가든 안에서 열리고(새 창 없음) 이전/다음·다운로드·닫기가 되며, 일반 숨김 시 뷰어까지 함께 닫힌다", async () => {
    let now = 5_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const first = await otherImageMessage({ id: "img-1", fileId: "1".repeat(32), name: "첫사진.png" });
    const second = await otherImageMessage({ id: "img-2", fileId: "2".repeat(32), name: "둘째사진.png" });
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [first, second] });
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Overlay onClose={onClose} />);
    await enterRoom(user);

    // 사진 두 장의 복호화·미리보기 준비는 비동기 — 배열을 한 번만 잡지 말고 다시 찾으며 기다린다
    await waitFor(() => expect(screen.getAllByTestId("garden-image-open")).toHaveLength(2));
    const opens = screen.getAllByTestId("garden-image-open");
    await user.click(opens[0]);

    const lightbox = screen.getByTestId("garden-lightbox");
    expect(within(lightbox).getByTestId("garden-lightbox-img")).toHaveAttribute("alt", "첫사진.png");
    expect(within(lightbox).getByTestId("garden-lightbox-count")).toHaveTextContent("1 / 2");

    // 다음 사진으로 넘김
    await user.click(within(lightbox).getByTestId("garden-lightbox-next"));
    expect(within(lightbox).getByTestId("garden-lightbox-img")).toHaveAttribute("alt", "둘째사진.png");
    expect(within(lightbox).getByTestId("garden-lightbox-count")).toHaveTextContent("2 / 2");
    // 이전 사진으로 되돌아감
    await user.click(within(lightbox).getByTestId("garden-lightbox-prev"));
    expect(within(lightbox).getByTestId("garden-lightbox-img")).toHaveAttribute("alt", "첫사진.png");

    // 뷰어 안의 다운로드 버튼으로 바로 저장
    await user.click(within(lightbox).getByTestId("garden-lightbox-download"));
    await waitFor(() => expect(clickedAnchors.length).toBe(1));
    expect(clickedAnchors[0].download).toBe("첫사진.png");
    expect(openSpy).not.toHaveBeenCalled();

    // 닫기
    await user.click(within(lightbox).getByTestId("garden-lightbox-close"));
    expect(screen.queryByTestId("garden-lightbox")).not.toBeInTheDocument();
    expect(screen.getByTestId("garden-messages")).toBeInTheDocument();

    // 뷰어를 다시 열고, 파일 선택 유예 없이 홈 버튼(숨김) → 뷰어와 방 모두 계산기로 숨김
    // (방금 다운로드 유예 8초가 지난 뒤)
    now += 9_000;
    await user.click(screen.getAllByTestId("garden-image-open")[0]);
    expect(screen.getByTestId("garden-lightbox")).toBeInTheDocument();
    setVisibility("hidden");
    expect(onClose).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByTestId("garden-lightbox")).not.toBeInTheDocument());
    expect(screen.queryByTestId("garden-messages")).not.toBeInTheDocument();
  });
});

describe("시크릿 가든 — 연결 유지 핑 · 자동 재연결 · 놓친 메시지 따라잡기", () => {
  const otherDeviceId = "other-device-0005";

  beforeEach(() => {
    FakeWebSocket.instances = [];
    vi.stubGlobal("WebSocket", FakeWebSocket);
    vi.mocked(listRooms).mockResolvedValue({ ok: true, rooms: [ROOM_SUMMARY] });
    vi.mocked(joinRoom).mockResolvedValue({ ok: true, room: ROOM_INFO });
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [] });
    vi.mocked(markRead).mockResolvedValue(EMPTY_READS);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function enterRoom(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("button", { name: /기남/ }));
    await user.type(screen.getByLabelText("비밀번호"), "1234");
    await user.click(screen.getByRole("button", { name: "입장" }));
    await screen.findByTestId("garden-my-nickname");
    // 입장 직후의 비동기 메시지 불러오기·복호화(setMessages)가 끝날 때까지 한 번 비워 둔다
    await act(async () => {
      for (let i = 0; i < 8; i += 1) await Promise.resolve();
    });
    return window.localStorage.getItem(DEVICE_ID_STORAGE_KEY)!;
  }

  async function encrypted(nickname: string, text: string) {
    const keys = await deriveRoomKeys("기남", "1234");
    return encryptMessage(keys.key, { nickname, text });
  }

  /** 다시 연결이 예약되기까지의 비동기 확인(마이크로태스크)까지 비워 둔 뒤 소켓을 닫는다. */
  async function closeAndFlush(ws: FakeWebSocket, code = 1006) {
    await act(async () => {
      ws.serverClose(code);
      for (let i = 0; i < 8; i += 1) await Promise.resolve();
    });
  }

  it("열려 있는 동안 25초마다 ping 을 보내고, pong 응답에는 상태를 바꾸지 않으며, 끊기면 핑을 멈춘다", async () => {
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);
    const ws = FakeWebSocket.instances.at(-1)!;
    vi.useFakeTimers();
    act(() => ws.serverOpen());
    expect(screen.getByTestId("garden-connection")).toHaveTextContent("실시간 연결됨");

    act(() => {
      vi.advanceTimersByTime(PING_INTERVAL_MS - 1);
    });
    expect(ws.sent).toEqual([]);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(ws.sent).toEqual(["ping"]);
    act(() => {
      vi.advanceTimersByTime(PING_INTERVAL_MS);
    });
    expect(ws.sent).toEqual(["ping", "ping"]);

    // 서버의 pong 응답 — 상태 문구·오류 없이 조용히 무시
    act(() => {
      ws.emit({ type: "pong" });
    });
    expect(screen.getByTestId("garden-connection")).toHaveTextContent("실시간 연결됨");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    // 끊기면 핑을 멈춘다
    act(() => {
      ws.serverClose(1006);
    });
    act(() => {
      vi.advanceTimersByTime(PING_INTERVAL_MS);
    });
    expect(ws.sent).toEqual(["ping", "ping"]);
  });

  it("계산기로 숨기면(wipeSecrets) 핑·재연결 예약이 모두 멈춘다", async () => {
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);
    const ws = FakeWebSocket.instances.at(-1)!;
    vi.useFakeTimers();
    act(() => ws.serverOpen());
    act(() => {
      vi.advanceTimersByTime(PING_INTERVAL_MS);
    });
    expect(ws.sent).toEqual(["ping"]);

    // 예기치 않게 끊겨 재연결이 예약된 상태에서 계산기로 숨김
    act(() => ws.serverClose(1006));
    expect(screen.getByText(RECONNECT_NOTE)).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "계산기로 숨기기" }));
      // 숨기면서 다시 방 목록을 불러오는 비동기 갱신까지 비워 둔다
      for (let i = 0; i < 5; i += 1) await Promise.resolve();
    });
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(ws.sent).toEqual(["ping"]);
  });

  it("예상치 못한 종료 뒤 1→2→4→8→10초 백오프로 다시 연결하고, 다시 연결되면 놓친 메시지를 중복 없이 합쳐 읽음 처리한다", async () => {
    const first = await encrypted("게스트 0002", "처음 메시지");
    const missed = await encrypted("게스트 0002", "놓친 메시지");
    const oldRaw = {
      id: "o-1",
      ciphertext: first.ciphertext,
      iv: first.iv,
      client_id: otherDeviceId,
      created_at: 1_800_000_100,
      read_by: [otherDeviceId],
    };
    const missedRaw = {
      id: "o-2",
      ciphertext: missed.ciphertext,
      iv: missed.iv,
      client_id: otherDeviceId,
      created_at: 1_800_000_300,
      read_by: [otherDeviceId],
    };
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [oldRaw] });

    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);
    await screen.findByText("처음 메시지");
    const ws1 = FakeWebSocket.instances.at(-1)!;
    vi.useFakeTimers();
    act(() => ws1.serverOpen());
    vi.mocked(fetchMessages).mockClear();
    vi.mocked(markRead).mockClear();

    // 예상치 못한 종료 — 끊김 대신 차분한 "다시 연결 중" 안내
    act(() => ws1.serverClose(1006));
    expect(screen.getByTestId("garden-connection")).toHaveTextContent("연결 중…");
    expect(screen.getByText(RECONNECT_NOTE)).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(999);
    });
    expect(FakeWebSocket.instances).toHaveLength(1);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(FakeWebSocket.instances).toHaveLength(2);

    // 2차: 바로 못 붙으면 2초
    await closeAndFlush(FakeWebSocket.instances[1]);
    act(() => {
      vi.advanceTimersByTime(1_999);
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(FakeWebSocket.instances).toHaveLength(3);

    // 3차: 4초
    await closeAndFlush(FakeWebSocket.instances[2]);
    act(() => {
      vi.advanceTimersByTime(4_000);
    });
    expect(FakeWebSocket.instances).toHaveLength(4);

    // 4차: 8초
    await closeAndFlush(FakeWebSocket.instances[3]);
    act(() => {
      vi.advanceTimersByTime(7_999);
    });
    expect(FakeWebSocket.instances).toHaveLength(4);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(FakeWebSocket.instances).toHaveLength(5);

    // 5차: 상한 10초
    await closeAndFlush(FakeWebSocket.instances[4]);
    act(() => {
      vi.advanceTimersByTime(9_999);
    });
    expect(FakeWebSocket.instances).toHaveLength(5);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(FakeWebSocket.instances).toHaveLength(6);

    // 이번에는 연결 성공 — 다시 받아온 전체 목록에서 놓친 상대 메시지를 합친다
    vi.mocked(fetchMessages).mockClear();
    vi.mocked(fetchMessages).mockResolvedValue({
      ok: true,
      room: ROOM_INFO,
      messages: [oldRaw, missedRaw],
    });
    const ws6 = FakeWebSocket.instances[5];
    await act(async () => {
      ws6.serverOpen();
    });
    vi.useRealTimers();
    expect(await screen.findByText("놓친 메시지")).toBeInTheDocument();

    // 중복 없이 한 번씩, 시간순으로
    const rows = screen.getAllByTestId("garden-message");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("처음 메시지");
    expect(rows[1]).toHaveTextContent("놓친 메시지");
    expect(screen.getAllByText("처음 메시지")).toHaveLength(1);
    // 다시 받아온 목록으로 따라잡기 위해 한 번 더 불러온다
    expect(fetchMessages).toHaveBeenCalledTimes(1);
    // 놓친 상대 메시지까지 읽음 처리
    await waitFor(() =>
      expect(markRead).toHaveBeenCalledWith("기남", expect.objectContaining({ message_id: "o-2" })),
    );
    expect(markRead).not.toHaveBeenCalledWith("기남", expect.objectContaining({ message_id: "o-1" }));
    // 성공하면 안내가 사라지고 연결됨으로 돌아온다
    expect(screen.queryByText(RECONNECT_NOTE)).not.toBeInTheDocument();
    expect(screen.getByTestId("garden-connection")).toHaveTextContent("실시간 연결됨");
  });

  it.each([4403, 4404, 4004]) (
    "종료 코드 %i 뒤에는 다시 연결하지 않는다",
    async (code) => {
      const user = userEvent.setup();
      render(<Overlay onClose={() => {}} />);
      await enterRoom(user);
      const ws = FakeWebSocket.instances.at(-1)!;
      vi.useFakeTimers();
      act(() => ws.serverOpen());
      act(() => ws.serverClose(code));
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(FakeWebSocket.instances).toHaveLength(1);
      expect(screen.getByText(DISCONNECTED_NOTE)).toBeInTheDocument();
    },
  );

  it("방 폭파(room_deleted) 뒤에는 다시 연결하지 않는다", async () => {
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);
    const ws = FakeWebSocket.instances.at(-1)!;
    vi.useFakeTimers();
    act(() => ws.serverOpen());
    act(() => {
      ws.emit({ type: "room_deleted" });
      ws.serverClose(4004);
    });
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(screen.getByText("방이 폭파되었어요. 대화가 모두 삭제되었습니다.")).toBeInTheDocument();
    expect(screen.queryByText(RECONNECT_NOTE)).not.toBeInTheDocument();
  });

  it("화면이 다시 보이거나(visibilitychange visible) 네트워크가 돌아오면(ononline) 끊긴 소켓을 바로 다시 연결한다", async () => {
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);
    const ws1 = FakeWebSocket.instances.at(-1)!;
    vi.useFakeTimers();
    act(() => ws1.serverOpen());
    act(() => ws1.serverClose(1006));
    expect(FakeWebSocket.instances).toHaveLength(1);

    // 예약(1초)을 기다리지 않고 화면이 다시 보이면 바로 다시 연결
    act(() => {
      vi.advanceTimersByTime(100);
    });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    Object.defineProperty(document, "hasFocus", { configurable: true, value: () => true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
    Reflect.deleteProperty(document, "visibilityState");
    Reflect.deleteProperty(document, "hasFocus");

    // 다시 연결 중에 네트워크가 돌아오면(ononline) 또 바로 다시 연결
    const ws2 = FakeWebSocket.instances[1];
    await closeAndFlush(ws2);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(FakeWebSocket.instances).toHaveLength(3);
  });

  it("다시 연결한 소켓이 열리지도 못하고 닫혔을 때 방이 이미 사라졌으면(404) 반복 재연결을 멈춘다", async () => {
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);
    const ws1 = FakeWebSocket.instances.at(-1)!;
    vi.useFakeTimers();
    act(() => ws1.serverOpen());

    act(() => ws1.serverClose(1006));
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
    // 브라우저는 핸드셰이크 거절(4404)을 1006 으로 알려 준다 — 방 상태를 확인해 보니 404
    vi.mocked(fetchMessages).mockRejectedValueOnce(
      new SecretApiError("room_not_found", 404, "방을 찾을 수 없어요."),
    );
    await closeAndFlush(FakeWebSocket.instances[1]);
    expect(screen.getByText("방이 사라졌어요.")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
  });
});

describe("시크릿 가든 — 출입증(기기 인증)", () => {
  const LOCKED_ROOM: RoomInfo = { ...ROOM_INFO, pass_required: true };

  beforeEach(() => {
    FakeWebSocket.instances = [];
    vi.stubGlobal("WebSocket", FakeWebSocket);
    vi.mocked(listRooms).mockResolvedValue({ ok: true, rooms: [] });
    vi.mocked(joinRoom).mockResolvedValue({ ok: true, room: ROOM_INFO });
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [] });
    vi.mocked(markRead).mockResolvedValue(EMPTY_READS);
    vi.mocked(enablePass).mockReset();
    vi.mocked(fetchPassStatus).mockReset();
    vi.mocked(createInvite).mockReset();
    vi.mocked(redeemInvite).mockReset();
    vi.mocked(revokePassDevice).mockReset();
    vi.mocked(disablePass).mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, "clipboard");
  });

  async function enterManualRoom(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole("tab", { name: "방 입장" }));
    await user.type(await screen.findByLabelText("방 이름(ID)"), "기남");
    await user.type(screen.getByLabelText("비밀번호"), "1234");
    await user.click(screen.getByRole("button", { name: "입장" }));
    await screen.findByTestId("garden-my-nickname");
  }

  it("입장 화면 — 1회용 초대 코드를 넣으면 기기 출입증 토큰을 받아 저장하고 방 목록을 다시 불러온다", async () => {
    vi.mocked(redeemInvite).mockResolvedValue({ ok: true, room_id: "기남", room: LOCKED_ROOM });
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await user.click(screen.getByRole("tab", { name: "방 입장" }));
    await user.click(screen.getByTestId("garden-invite-toggle"));
    await user.type(screen.getByTestId("garden-invite-input"), "abcd-efgh");
    await user.click(screen.getByTestId("garden-invite-submit"));

    await waitFor(() => expect(redeemInvite).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(redeemInvite).mock.calls[0][0];
    expect(payload.code).toBe("ABCDEFGH");
    expect(PASS_TOKEN_RE.test(payload.token)).toBe(true);
    expect(loadPassToken("기남")).toBe(payload.token);
    expect(await screen.findByTestId("garden-invite-note")).toHaveTextContent("출입증을 받았어요");
    await waitFor(() => expect(vi.mocked(listRooms).mock.calls.length).toBeGreaterThanOrEqual(2));
  });

  it("짧은 초대 코드는 서버에 보내지 않고 안내한다", async () => {
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await user.click(screen.getByRole("tab", { name: "방 입장" }));
    await user.click(screen.getByTestId("garden-invite-toggle"));
    await user.type(screen.getByTestId("garden-invite-input"), "ABC");
    await user.click(screen.getByTestId("garden-invite-submit"));
    expect(await screen.findByTestId("garden-invite-error")).toHaveTextContent(
      "초대 코드 8자리를 입력해 주세요",
    );
    expect(redeemInvite).not.toHaveBeenCalled();
  });

  it("출입증이 필요한 방에 비밀번호만 넣으면 안내를 띄우고 초대 코드 입력칸을 연다", async () => {
    vi.mocked(listRooms).mockResolvedValue({ ok: true, rooms: [ROOM_SUMMARY] });
    vi.mocked(joinRoom).mockRejectedValue(
      new SecretApiError("pass_required", 403, "이 방은 출입증이 등록된 기기만 들어올 수 있어요."),
    );
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await user.click(await screen.findByRole("button", { name: /기남/ }));
    await user.type(screen.getByLabelText("비밀번호"), "1234");
    await user.click(screen.getByRole("button", { name: "입장" }));
    expect(
      await screen.findByText(/출입증이 등록된 기기만 들어올 수 있어요. 방에서 받은 초대 코드로/),
    ).toBeInTheDocument();
    expect(screen.getByTestId("garden-invite-input")).toBeInTheDocument();
  });

  it("방 안 출입증 패널 — 이 기기 등록 + 방 잠금 켜기 → enablePass 호출·토큰 저장·잠금 상태 표시", async () => {
    vi.mocked(fetchPassStatus).mockResolvedValue({
      ok: true,
      pass: { required: false, devices: [], open_invites: [], max_devices: 20 },
    });
    vi.mocked(enablePass).mockImplementation(async () => ({
      ok: true,
      room: LOCKED_ROOM,
      pass: {
        required: true,
        devices: [
          {
            device_id: "dev-1",
            created_at: 1_800_000_000,
            created_at_iso: "2026-12-19T13:00:00+09:00",
            last_seen_at: 1_800_000_000,
            last_seen_at_iso: "2026-12-19T13:00:00+09:00",
            current: true,
          },
        ],
        open_invites: [],
        max_devices: 20,
      },
    }));
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await enterManualRoom(user);

    await user.click(screen.getByTestId("garden-pass-toggle"));
    expect(await screen.findByTestId("garden-pass-enable")).toBeInTheDocument();
    expect(screen.getByTestId("garden-pass-state")).toHaveTextContent("잠금 꺼짐");
    expect(fetchPassStatus).toHaveBeenCalledWith("기남", expect.any(String), expect.any(String));
    expect(
      screen.getByText(/시크릿 모드·기기 변경 시 출입증을 다시 받아야 해요/),
    ).toBeInTheDocument();

    await user.click(screen.getByTestId("garden-pass-enable"));
    await waitFor(() => expect(enablePass).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(enablePass).mock.calls[0][1];
    expect(PASS_TOKEN_RE.test(payload.token)).toBe(true);
    expect(loadPassToken("기남")).toBe(payload.token);
    expect(await screen.findByTestId("garden-pass-state")).toHaveTextContent("잠금 켜짐");
    expect(screen.getByTestId("garden-pass-device")).toHaveTextContent("이 기기");
    expect(screen.getByText(/출입증 기기로 등록하고 방 잠금을 켰어요/)).toBeInTheDocument();
  });

  it("방 안 출입증 패널 — 1회용 초대 코드(1시간) 발급·복사·다른 기기 회수·잠금 해제", async () => {
    const deviceA = {
      device_id: "aaaa1111bbbb2222",
      created_at: 1_800_000_000,
      created_at_iso: "2026-12-19T13:00:00+09:00",
      last_seen_at: 1_800_000_000,
      last_seen_at_iso: "2026-12-19T13:00:00+09:00",
      current: true,
    };
    const deviceB = {
      device_id: "cccc3333dddd4444",
      created_at: 1_800_000_100,
      created_at_iso: "2026-12-19T13:01:40+09:00",
      last_seen_at: 1_800_000_100,
      last_seen_at_iso: "2026-12-19T13:01:40+09:00",
      current: false,
    };
    vi.mocked(joinRoom).mockResolvedValue({ ok: true, room: LOCKED_ROOM });
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: LOCKED_ROOM, messages: [] });
    vi.mocked(fetchPassStatus).mockResolvedValue({
      ok: true,
      pass: { required: true, devices: [deviceA, deviceB], open_invites: [], max_devices: 20 },
    });
    vi.mocked(createInvite).mockResolvedValue({
      ok: true,
      code: "ABCD-EFGH",
      ttl_hours: 1,
      expires_at: 1_800_003_600,
      expires_at_iso: "2026-12-19T14:00:00+09:00",
    });
    vi.mocked(revokePassDevice).mockResolvedValue({
      ok: true,
      pass: { required: true, devices: [deviceA], open_invites: [], max_devices: 20 },
    });
    vi.mocked(disablePass).mockResolvedValue({
      ok: true,
      room: { ...ROOM_INFO, pass_required: false },
      pass: { required: false, devices: [deviceA], open_invites: [], max_devices: 20 },
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });

    const user = userEvent.setup();
    // userEvent.setup() 이 자체 클립보드 스텁을 끼워 넣으므로, 그 뒤에 다시 갈음한다
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    render(<Overlay onClose={() => {}} />);
    await enterManualRoom(user);
    await user.click(screen.getByTestId("garden-pass-toggle"));
    await waitFor(() => expect(screen.getAllByTestId("garden-pass-device")).toHaveLength(2));
    expect(screen.getByTestId("garden-pass-state")).toHaveTextContent("잠금 켜짐");
    // 이 기기는 회수 버튼이 없고, 다른 기기에만 있다
    expect(screen.getAllByTestId("garden-pass-revoke")).toHaveLength(1);

    await user.click(screen.getByTestId("garden-pass-ttl-1"));
    await user.click(screen.getByTestId("garden-pass-invite-create"));
    await waitFor(() => expect(createInvite).toHaveBeenCalledTimes(1));
    expect(vi.mocked(createInvite).mock.calls[0][1]).toMatchObject({ ttlHours: 1 });
    expect(await screen.findByTestId("garden-pass-code")).toHaveTextContent("ABCD-EFGH");
    await user.click(screen.getByTestId("garden-pass-copy"));
    expect(writeText).toHaveBeenCalledWith("ABCD-EFGH");
    await waitFor(() => expect(screen.getByTestId("garden-pass-copy")).toHaveTextContent("복사됨"));

    await user.click(screen.getByTestId("garden-pass-revoke"));
    await waitFor(() => expect(revokePassDevice).toHaveBeenCalledTimes(1));
    expect(vi.mocked(revokePassDevice).mock.calls[0][1]).toMatchObject({
      targetDeviceId: "cccc3333dddd4444",
    });
    await waitFor(() => expect(screen.getAllByTestId("garden-pass-device")).toHaveLength(1));

    // 비상용 잠금 해제는 확인을 한 번 더 받는다
    await user.click(screen.getByTestId("garden-pass-disable"));
    expect(screen.getByRole("alertdialog", { name: "방 잠금 해제 확인" })).toBeInTheDocument();
    await user.click(screen.getByTestId("garden-pass-disable-confirm"));
    await waitFor(() => expect(disablePass).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId("garden-pass-enable")).toBeInTheDocument();
    expect(screen.getByTestId("garden-pass-state")).toHaveTextContent("잠금 꺼짐");
  });
});

describe("시크릿 가든 — HEIC/HEIF 사진 인라인 변환", () => {
  const otherDeviceId = "old-other-device-0002";
  let blobStore: Map<string, Uint8Array>;
  let urlSeq = 0;
  let clickedAnchors: HTMLAnchorElement[];

  beforeEach(() => {
    FakeWebSocket.instances = [];
    vi.stubGlobal("WebSocket", FakeWebSocket);
    vi.mocked(listRooms).mockResolvedValue({ ok: true, rooms: [ROOM_SUMMARY] });
    vi.mocked(joinRoom).mockResolvedValue({ ok: true, room: ROOM_INFO });
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [] });
    vi.mocked(markRead).mockResolvedValue(EMPTY_READS);
    vi.mocked(uploadFile).mockReset();
    vi.mocked(postMessage).mockReset();
    vi.mocked(fetchFile).mockReset();
    heicMocks.convertHeicToJpeg.mockReset();

    blobStore = new Map();
    urlSeq = 0;
    clickedAnchors = [];
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn(() => `blob:heic-${++urlSeq}`),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clickedAnchors.push(this);
    });

    vi.mocked(uploadFile).mockImplementation(async (_roomId, _authHash, data) => {
      const file_id = "c".repeat(32);
      blobStore.set(file_id, new Uint8Array(data));
      return { file_id, size: data.length, created_at: 1_800_000_100 };
    });
    vi.mocked(fetchFile).mockImplementation(async (_roomId, fileId) => {
      const stored = blobStore.get(fileId);
      if (!stored) {
        throw new SecretApiError("file_not_found", 404, "파일을 찾을 수 없어요.");
      }
      return new Uint8Array(stored);
    });
    vi.mocked(postMessage).mockImplementation(async (_roomId, payload) => ({
      ok: true,
      message: {
        id: "sent-heic",
        ciphertext: payload.ciphertext,
        iv: payload.iv,
        client_id: payload.client_id,
        created_at: 1_800_000_200,
      },
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function enterRoom(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("button", { name: /기남/ }));
    await user.type(screen.getByLabelText("비밀번호"), "1234");
    await user.click(screen.getByRole("button", { name: "입장" }));
    await screen.findByTestId("garden-my-nickname");
  }

  async function otherHeicMessage(input: { id: string; fileId: string; bytes: Uint8Array<ArrayBuffer> }) {
    const keys = await deriveRoomKeys("기남", "1234");
    const blob = await encryptFile(keys.key, input.bytes);
    blobStore.set(input.fileId, new Uint8Array(blob.data));
    const encrypted = await encryptMessage(keys.key, {
      nickname: "게스트 0002",
      text: "",
      attachment: {
        fileId: input.fileId,
        name: "20261229_110626.heic",
        mime: "image/heic",
        size: input.bytes.length,
        iv: blob.iv,
      },
    });
    return {
      id: input.id,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      client_id: otherDeviceId,
      created_at: 1_800_000_150,
      read_by: [],
    };
  }

  it("보내기 전에 HEIC → JPEG(품질 0.9)로 바꿔 변환된 바이트를 암호화해 올리고 .jpg 로 보인다", async () => {
    const jpegBytes = new Uint8Array([255, 216, 255, 224, 1, 2, 3, 4, 5, 6]);
    heicMocks.convertHeicToJpeg.mockResolvedValue({
      blob: new Blob([jpegBytes], { type: "image/jpeg" }),
      name: "20261229_110626.jpg",
      mime: "image/jpeg",
    });
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);

    const heicBytes = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 104, 101, 105, 99]);
    const file = new File([heicBytes], "20261229_110626.heic", { type: "image/heic" });
    await user.upload(screen.getByTestId("garden-file-input"), file);

    await waitFor(() => expect(postMessage).toHaveBeenCalledTimes(1));
    expect(heicMocks.convertHeicToJpeg).toHaveBeenCalledTimes(1);
    expect(heicMocks.convertHeicToJpeg.mock.calls[0][1]).toBe("20261229_110626.heic");
    // 올라간 암호문은 원본 .heic(12B)이 아니라 변환된 JPEG(10B) + 인증 태그(16B)
    const uploaded = vi.mocked(uploadFile).mock.calls[0][2];
    expect(uploaded.length).toBe(jpegBytes.length + 16);

    const img = await screen.findByTestId("garden-image");
    expect(img).toHaveAttribute("alt", "20261229_110626.jpg");
    expect(screen.getAllByText("20261229_110626.jpg").length).toBeGreaterThan(0);
    expect(screen.queryByTestId("garden-attach-notice")).not.toBeInTheDocument();
  });

  it("변환에 실패하면 원본 그대로 올리고 안내를 띄운다", async () => {
    heicMocks.convertHeicToJpeg.mockResolvedValue(null);
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);

    const heicBytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const file = new File([heicBytes], "사진.heic", { type: "" });
    await user.upload(screen.getByTestId("garden-file-input"), file);

    await waitFor(() => expect(postMessage).toHaveBeenCalledTimes(1));
    expect(vi.mocked(uploadFile).mock.calls[0][2].length).toBe(heicBytes.length + 16);
    expect(await screen.findByTestId("garden-attach-notice")).toHaveTextContent(
      "HEIC 사진을 이 브라우저에서 변환하지 못해 원본 파일 그대로 보냈어요",
    );
  });

  it("이미 올라간 .heic 첨부는 복호화 뒤 JPEG 로 바꿔 인라인 미리보기를 띄우고, 다운로드는 원본 .heic 를 저장한다", async () => {
    const heicBytes = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 104, 101, 105, 99]);
    const fileId = "d".repeat(32);
    const message = await otherHeicMessage({ id: "heic-1", fileId, bytes: heicBytes });
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [message] });
    heicMocks.convertHeicToJpeg.mockResolvedValue({
      blob: new Blob([new Uint8Array([255, 216, 255, 1])], { type: "image/jpeg" }),
      name: "20261229_110626.jpg",
      mime: "image/jpeg",
    });

    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);

    const img = await screen.findByTestId("garden-image");
    expect(heicMocks.convertHeicToJpeg).toHaveBeenCalledTimes(1);
    const convertedArg = heicMocks.convertHeicToJpeg.mock.calls[0][0] as Blob;
    expect(convertedArg.size).toBe(heicBytes.length);
    // 변환은 한 번만 — 미리보기 URL 이 그대로 재사용된다
    expect(img.getAttribute("src")).toBe("blob:heic-2");
    // 원래 파일 이름(.heic)은 그대로 보인다
    expect(screen.getAllByText("20261229_110626.heic").length).toBeGreaterThan(0);

    await user.click(screen.getByTestId("garden-image-open"));
    expect(screen.getByTestId("garden-lightbox-img")).toHaveAttribute("src", "blob:heic-2");
    await user.click(screen.getByTestId("garden-lightbox-close"));

    // 다운로드 버튼은 변환본이 아니라 원본 .heic(원본 URL)을 저장한다
    await user.click(screen.getByTestId("garden-download"));
    await waitFor(() => expect(clickedAnchors.length).toBe(1));
    expect(clickedAnchors[0].download).toBe("20261229_110626.heic");
    expect(clickedAnchors[0].href).toBe("blob:heic-1");
  });

  it("HEIC 변환에 실패하면 인라인 미리보기 대신 안내와 다운로드 버튼을 남긴다", async () => {
    const heicBytes = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 104, 101, 105, 99]);
    const fileId = "e".repeat(32);
    const message = await otherHeicMessage({ id: "heic-2", fileId, bytes: heicBytes });
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [message] });
    heicMocks.convertHeicToJpeg.mockResolvedValue(null);

    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);

    expect(await screen.findByTestId("garden-image-fallback")).toHaveTextContent(
      "HEIC 사진을 이 기기에서 바로 표시할 수 없어요. 다운로드로 저장해 확인해 주세요.",
    );
    expect(screen.queryByTestId("garden-image")).not.toBeInTheDocument();
    expect(screen.getByTestId("garden-download")).toBeInTheDocument();
  });
});

describe("시크릿 가든 — 5분 무활동 자동 잠금 · 12시간 메시지 자동 삭제", () => {
  const otherDeviceId = "other-device-0008";
  const BASE_MS = new Date("2027-01-01T12:00:00+09:00").getTime();
  const BASE_SEC = Math.floor(BASE_MS / 1000);

  let blobStore: Map<string, Uint8Array<ArrayBuffer>>;
  let urlSeq: number;

  function setVisibility(state: "hidden" | "visible") {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
  }

  function restoreVisibility() {
    Reflect.deleteProperty(document, "visibilityState");
  }

  beforeEach(() => {
    FakeWebSocket.instances = [];
    vi.stubGlobal("WebSocket", FakeWebSocket);
    vi.mocked(listRooms).mockResolvedValue({ ok: true, rooms: [ROOM_SUMMARY] });
    vi.mocked(joinRoom).mockResolvedValue({ ok: true, room: ROOM_INFO });
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [] });
    vi.mocked(markRead).mockResolvedValue(EMPTY_READS);
    vi.mocked(deleteFile).mockResolvedValue({ ok: true, deleted: true });

    blobStore = new Map();
    urlSeq = 0;
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn(() => `blob:ttl-${++urlSeq}`),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
    vi.mocked(fetchFile).mockImplementation(async (_roomId, fileId) => {
      const stored = blobStore.get(fileId);
      if (!stored) {
        throw new SecretApiError("file_not_found", 404, "파일을 찾을 수 없어요.");
      }
      return new Uint8Array(stored);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    restoreVisibility();
  });

  async function enterRoom(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("button", { name: /기남/ }));
    await user.type(screen.getByLabelText("비밀번호"), "1234");
    await user.click(screen.getByRole("button", { name: "입장" }));
    await screen.findByTestId("garden-my-nickname");
    await act(async () => {
      for (let i = 0; i < 8; i += 1) await Promise.resolve();
    });
  }

  async function encryptedText(text: string) {
    const keys = await deriveRoomKeys("기남", "1234");
    return encryptMessage(keys.key, { nickname: "게스트 0002", text });
  }

  async function encryptedImage(input: { id: string; fileId: string; name: string; createdAt: number }) {
    const keys = await deriveRoomKeys("기남", "1234");
    const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, input.id.length]);
    const blob = await encryptFile(keys.key, bytes);
    blobStore.set(input.fileId, new Uint8Array(blob.data));
    const encrypted = await encryptMessage(keys.key, {
      nickname: "게스트 0002",
      text: "",
      attachment: {
        fileId: input.fileId,
        name: input.name,
        mime: "image/png",
        size: bytes.length,
        iv: blob.iv,
      },
    });
    return {
      id: input.id,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      client_id: otherDeviceId,
      created_at: input.createdAt,
      read_by: [otherDeviceId],
    };
  }

  it("5분(300,000ms) 동안 입력이 없으면 세션을 비우고 계산기로 자동 복귀하며, 입력이 있으면 5분이 다시 시작된다", async () => {
    let now = 1_800_000_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Overlay onClose={onClose} />);
    await enterRoom(user);
    const ws = FakeWebSocket.instances.at(-1)!;

    // 4분 59초 시점 — 아직 잠기지 않는다
    now += INACTIVITY_LOCK_MS - 1_000;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1_200));
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId("garden-messages")).toBeInTheDocument();

    // 사용자 입력(키 입력) — 5분이 다시 시작된다
    fireEvent.keyDown(window, { key: "a" });
    now += 4 * 60 * 1000;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1_200));
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId("garden-messages")).toBeInTheDocument();

    // 마지막 입력에서 5분이 지나면 계산기로 복귀하고 세션·메모리(소켓)도 정리된다
    now += 60 * 1000;
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1), { timeout: 2_500 });
    await waitFor(() => expect(screen.queryByTestId("garden-messages")).not.toBeInTheDocument());
    expect(ws.readyState).toBe(FakeWebSocket.CLOSED);
  });

  it("파일 선택창 유예로 화면이 가려진 채 5분 넘게 지나 다시 보이면(visibilitychange) 복귀 즉시 계산기로 잠긴다", async () => {
    let now = 1_800_000_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Overlay onClose={onClose} />);
    await enterRoom(user);

    const inputClick = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    await user.click(screen.getByTestId("garden-attach-button"));
    setVisibility("hidden");
    expect(onClose).not.toHaveBeenCalled(); // 선택창 유예 중에는 아직 잠기지 않는다

    // 타이머가 멈춘 절전 상태처럼 시각만 5분 넘게 흘렀다(백그라운드에서는 타이머가 안 울릴 수 있음)
    now += INACTIVITY_LOCK_MS + 30_000;
    setVisibility("visible");
    expect(onClose).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByTestId("garden-messages")).not.toBeInTheDocument());
    inputClick.mockRestore();
  });

  it("가든이 열려 있는 동안 1분마다 확인해 작성 시각 기준 12시간이 지난 메시지를 새로고침 없이 차례로 사라지게 한다", async () => {
    let now = BASE_MS;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    // 1분 주기 자동 제거 인터벌의 콜백을 가로채 직접 실행한다(실제 60초를 기다리지 않도록)
    let expiryTick: (() => void) | null = null;
    const realSetInterval = window.setInterval.bind(window);
    vi.spyOn(window, "setInterval").mockImplementation(((
      handler: TimerHandler,
      timeout?: number,
      ...args: unknown[]
    ) => {
      if (
        timeout === MESSAGE_EXPIRY_CHECK_INTERVAL_MS &&
        expiryTick === null &&
        typeof handler === "function"
      ) {
        expiryTick = handler as () => void;
        return 777_001;
      }
      return realSetInterval(handler, timeout, ...args);
    }) as unknown as typeof window.setInterval);

    const oldText = await encryptedText("13시간 전 메시지");
    const edgeText = await encryptedText("11시간 59분 메시지");
    const freshText = await encryptedText("2시간 전 메시지");
    vi.mocked(fetchMessages).mockResolvedValue({
      ok: true,
      room: ROOM_INFO,
      messages: [
        {
          id: "m-old",
          ...oldText,
          client_id: otherDeviceId,
          created_at: BASE_SEC - 13 * 3600,
          read_by: [otherDeviceId],
        },
        {
          id: "m-edge",
          ...edgeText,
          client_id: otherDeviceId,
          // 지금(BASE)부터 30초 뒤에 딱 12시간이 된다
          created_at: BASE_SEC - 43_200 + 30,
          read_by: [otherDeviceId],
        },
        {
          id: "m-fresh",
          ...freshText,
          client_id: otherDeviceId,
          created_at: BASE_SEC - 2 * 3600,
          read_by: [otherDeviceId],
        },
      ],
    });

    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);

    // 입장 시점에 이미 12시간이 지난 메시지(13시간 전)는 화면에 뜨지 않는다
    expect(expiryTick).not.toBeNull();
    expect(screen.getByText("11시간 59분 메시지")).toBeInTheDocument();
    expect(screen.getByText("2시간 전 메시지")).toBeInTheDocument();
    expect(screen.queryByText("13시간 전 메시지")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("garden-message")).toHaveLength(2);

    // 1분 주기 확인 — 11시간 59분 메시지가 12시간을 넘기자 새로고침 없이 사라진다
    now = BASE_MS + 45_000;
    act(() => {
      expiryTick!();
    });
    expect(screen.queryByText("11시간 59분 메시지")).not.toBeInTheDocument();
    expect(screen.getByText("2시간 전 메시지")).toBeInTheDocument();
    expect(screen.getAllByTestId("garden-message")).toHaveLength(1);

    // 2시간 전 메시지도 작성 시각 기준 12시간이 지나면 사라져 빈 대화가 된다(하루 동안 채팅 안 하면 전부 삭제)
    now = BASE_MS + 10 * 3600 * 1000 + 1_000;
    act(() => {
      expiryTick!();
    });
    expect(screen.queryByText("2시간 전 메시지")).not.toBeInTheDocument();
    expect(screen.getByText(/아직 대화가 없어요/)).toBeInTheDocument();
    expect(screen.queryAllByTestId("garden-message")).toHaveLength(0);
  });

  it("서버가 12시간 자동 삭제(messages_expired)를 알려 오면 화면에서 바로 사라지고 첨부 미리보기도 정리된다", async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const image = await encryptedImage({
      id: "m-img",
      fileId: "a".repeat(32),
      name: "지난사진.png",
      createdAt: nowSec - 60,
    });
    const text = await encryptedText("지난 글");
    vi.mocked(fetchMessages).mockResolvedValue({
      ok: true,
      room: ROOM_INFO,
      messages: [
        image,
        {
          id: "m-text",
          ...text,
          client_id: otherDeviceId,
          created_at: nowSec - 60,
          read_by: [otherDeviceId],
        },
      ],
    });
    const user = userEvent.setup();
    render(<Overlay onClose={() => {}} />);
    await enterRoom(user);
    expect(await screen.findByTestId("garden-image")).toBeInTheDocument();
    expect(screen.getByText("지난 글")).toBeInTheDocument();
    expect(screen.getAllByTestId("garden-message")).toHaveLength(2);

    const ws = FakeWebSocket.instances.at(-1)!;
    act(() => {
      ws.emit({ type: "messages_expired", ids: ["m-img", "m-text"] });
    });

    expect(screen.queryByTestId("garden-image")).not.toBeInTheDocument();
    expect(screen.queryByText("지난 글")).not.toBeInTheDocument();
    expect(screen.getByText(/아직 대화가 없어요/)).toBeInTheDocument();
    // 사라진 사진의 미리보기 blob URL 도 메모리에서 해제했다
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:ttl-1");
  });
});
