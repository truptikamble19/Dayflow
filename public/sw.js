
self.addEventListener("push", (event) => {
  console.log("Push event received by Dayflow service worker");

  let data = {};

  try {
    data = event.data ? event.data.json() : {};
  } catch (error) {
    console.error("Push payload parsing failed:", error);
  }

  const title = data.title || "Dayflow Test";
  const options = {
    body: data.body || "Your push notification reached the service worker!",
    icon: "/favicon.svg",
    badge: "/favicon.svg",
    data: {
      url: data.url || "/"
    },
    silent: false
  };

  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const targetUrl = event.notification.data?.url || "/";

  event.waitUntil(
    clients.openWindow(targetUrl)
  );
});
