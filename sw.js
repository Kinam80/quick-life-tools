/* 생활 계산기(퀵생활도구) — 날씨 알림용 서비스 워커
 * 푸시로 받은 내용을 그대로 알림으로 보여 주고, 알림을 누르면 사이트 첫 화면(계산기 홈)을 엽니다.
 */
const ICON = "/icon-192.png";
const HOME_URL = "https://tools.hancum.com/";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = { title: "오늘의 날씨", body: "" };
  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        payload = {
          title: typeof parsed.title === "string" ? parsed.title : payload.title,
          body: typeof parsed.body === "string" ? parsed.body : payload.body,
        };
      }
    }
  } catch (error) {
    /* 형식이 까다로운 푸시는 기본 문구로 */
  }
  event.waitUntil(
    self.registration.showNotification(payload.title || "오늘의 날씨", {
      body: payload.body || "",
      icon: ICON,
      badge: ICON,
      tag: "daily-weather",
      renotify: false,
      data: { url: HOME_URL },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (client.url && client.url.startsWith(HOME_URL)) {
          try {
            if ("navigate" in client) await client.navigate(HOME_URL);
          } catch (error) {
            /* 이동 실패해도 포커스는 시도 */
          }
          return client.focus();
        }
      }
      return self.clients.openWindow(HOME_URL);
    })(),
  );
});
