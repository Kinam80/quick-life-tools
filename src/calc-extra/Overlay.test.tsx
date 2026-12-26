import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Overlay from "./Overlay";
import {
  fetchMessages,
  joinRoom,
  listRooms,
  postMessage,
  type RoomInfo,
  type RoomSummary,
} from "./api";
import { encryptMessage, deriveRoomKeys } from "./crypto";
import { autoNicknameFor, DEVICE_ID_STORAGE_KEY, loadMineOverrides } from "./identity";

vi.mock("./api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./api")>();
  return {
    ...actual,
    listRooms: vi.fn(),
    joinRoom: vi.fn(),
    fetchMessages: vi.fn(),
    postMessage: vi.fn(),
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
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  url: string;
  constructor(url: string) {
    this.url = url;
  }
  close() {}
}

describe("시크릿 가든 방 입장 — 방 목록 클릭 · 비밀번호만", () => {
  beforeEach(() => {
    vi.stubGlobal("WebSocket", FakeWebSocket);
    vi.mocked(listRooms).mockResolvedValue({ ok: true, rooms: [ROOM_SUMMARY] });
    vi.mocked(joinRoom).mockResolvedValue({ ok: true, room: ROOM_INFO });
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [] });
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
    vi.stubGlobal("WebSocket", FakeWebSocket);
    vi.mocked(listRooms).mockResolvedValue({ ok: true, rooms: [ROOM_SUMMARY] });
    vi.mocked(joinRoom).mockResolvedValue({ ok: true, room: ROOM_INFO });
    vi.mocked(fetchMessages).mockResolvedValue({ ok: true, room: ROOM_INFO, messages: [] });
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
