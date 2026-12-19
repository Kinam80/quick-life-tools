import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Overlay from "./Overlay";
import { fetchMessages, joinRoom, listRooms, type RoomInfo, type RoomSummary } from "./api";

vi.mock("./api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./api")>();
  return {
    ...actual,
    listRooms: vi.fn(),
    joinRoom: vi.fn(),
    fetchMessages: vi.fn(),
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

  it("방 클릭 → 비밀번호 → 입장 이면 별칭 없이 바로 들어간다 (기본 별칭 게스트)", async () => {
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
    expect(window.localStorage.getItem("garden:last-nickname")).toBe("게스트");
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
