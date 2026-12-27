import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Overlay from "./Overlay";
import {
  MAX_FILE_BYTES,
  SecretApiError,
  deleteFile,
  fetchFile,
  fetchMessages,
  joinRoom,
  listRooms,
  markRead,
  postMessage,
  uploadFile,
  type RoomInfo,
  type RoomSummary,
} from "./api";
import { encryptFile, encryptMessage, deriveRoomKeys } from "./crypto";
import { autoNicknameFor, DEVICE_ID_STORAGE_KEY, loadMineOverrides } from "./identity";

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
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  url: string;
  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }
  close() {}
  /** 테스트에서 서버가 보낸 WebSocket 이벤트를 흉내 낸다. */
  emit(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) } as MessageEvent);
  }
  /** 테스트에서 서버가 연결을 닫은 것처럼(onclose) 만든다. */
  serverClose() {
    this.onclose?.();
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

  it("일반 상태에서 창 포커스가 빠져도(blur) 자동 잠금된다", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Overlay onClose={onClose} />);
    await enterRoom(user);

    fireEvent(window, new Event("blur"));
    expect(onClose).toHaveBeenCalledTimes(1);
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

    const opens = await screen.findAllByTestId("garden-image-open");
    await waitFor(() => expect(opens).toHaveLength(2));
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
