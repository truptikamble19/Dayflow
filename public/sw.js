const getSafeTargetUrl = (value) => {
  try {
    const target = new URL(value || "/", self.location.origin);
    return target.origin === self.location.origin
      ? target.href
      : new URL("/", self.location.origin).href;
  } catch {
    return new URL("/", self.location.origin).href;
  }
};

self.addEventListener("push", (event) => {
  console.log("Push event received by Dayflow service worker");

  let data = {};

  try {
    const payload = event.data ? event.data.json() : {};
    // Push payloads should be objects; ignore valid JSON primitives and arrays.
    if (payload && typeof payload === "object" && !Array.isArray(payload)) {
      data = payload;
    }
  } catch (error) {
    console.error("Push payload parsing failed:", error);
  }

  const title = data.title || "Dayflow";
  const options = {
    body: data.body || "You have a reminder.",
    icon: "/favicon.svg",
    badge: "/favicon.svg",
    data: {
      url: getSafeTargetUrl(data.url),
    },
    ...(typeof data.tag === "string" && data.tag
      ? { tag: data.tag }
      : {}),
    renotify: false,
    silent: false,
  };

  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const targetUrl = getSafeTargetUrl(event.notification.data?.url);

  event.waitUntil((async () => {
    const windowClients = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: true,
    });
    const existingClient = windowClients.find((client) => {
      try {
        return new URL(client.url).origin === self.location.origin;
      } catch {
        return false;
      }
    });

    if (existingClient) {
      if (typeof existingClient.navigate === "function") {
        try {
          await existingClient.navigate(targetUrl);
        } catch (error) {
          // A stale or closing tab may reject navigation; open a fresh tab below.
          console.warn("Unable to navigate the existing Dayflow tab:", error);
          await self.clients.openWindow(targetUrl);
          return;
        }
      }

      try {
        await existingClient.focus();
        return;
      } catch (error) {
        // Navigation may have succeeded even if focusing the tab failed.
        console.warn("Unable to focus the existing Dayflow tab:", error);
        return;
      }
    }

    await self.clients.openWindow(targetUrl);
  })());
});
