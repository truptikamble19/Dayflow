const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const serviceWorkerSource = fs.readFileSync(
  path.join(__dirname, "../../public/sw.js"),
  "utf8"
);

function loadServiceWorker({ clients = {}, showNotification = async () => {} } = {}) {
  const listeners = new Map();
  const self = {
    location: { origin: "https://dayflow.example" },
    registration: { showNotification },
    clients: {
      matchAll: async () => [],
      openWindow: async () => {},
      ...clients,
    },
    addEventListener: (name, handler) => listeners.set(name, handler),
  };

  vm.runInNewContext(serviceWorkerSource, { self, URL, console });
  return listeners;
}

test("push notifications keep navigation URLs on the Dayflow origin", async () => {
  let shownNotification;
  const listeners = loadServiceWorker({
    showNotification: async (title, options) => {
      shownNotification = { title, options };
    },
  });
  let completion;

  listeners.get("push")({
    data: { json: () => ({ title: "Task reminder", url: "https://outside.example/phishing" }) },
    waitUntil: (promise) => { completion = promise; },
  });

  await completion;
  assert.equal(shownNotification.title, "Task reminder");
  assert.equal(shownNotification.options.data.url, "https://dayflow.example/");
});

test("notification clicks navigate and focus an existing Dayflow tab", async () => {
  const calls = [];
  const existingClient = {
    url: "https://dayflow.example/calendar",
    navigate: async (url) => calls.push(["navigate", url]),
    focus: async () => calls.push(["focus"]),
  };
  const listeners = loadServiceWorker({
    clients: {
      matchAll: async (options) => {
        assert.equal(options.type, "window");
        assert.equal(options.includeUncontrolled, true);
        return [existingClient];
      },
      openWindow: async (url) => calls.push(["openWindow", url]),
    },
  });
  let completion;
  let closed = false;

  listeners.get("notificationclick")({
    notification: {
      data: { url: "/tasks?filter=today" },
      close: () => { closed = true; },
    },
    waitUntil: (promise) => { completion = promise; },
  });

  await completion;
  assert.equal(closed, true);
  assert.deepEqual(calls, [
    ["navigate", "https://dayflow.example/tasks?filter=today"],
    ["focus"],
  ]);
});

test("notification clicks open a fresh Dayflow tab when existing-tab navigation fails", async () => {
  const calls = [];
  const existingClient = {
    url: "https://dayflow.example/calendar",
    navigate: async () => {
      calls.push(["navigate"]);
      throw new Error("The existing tab is closing");
    },
    focus: async () => calls.push(["focus"]),
  };
  const listeners = loadServiceWorker({
    clients: {
      matchAll: async () => [existingClient],
      openWindow: async (url) => calls.push(["openWindow", url]),
    },
  });
  let completion;

  listeners.get("notificationclick")({
    notification: { data: { url: "/tasks" }, close: () => {} },
    waitUntil: (promise) => { completion = promise; },
  });

  await completion;
  assert.deepEqual(calls, [
    ["navigate"],
    ["openWindow", "https://dayflow.example/tasks"],
  ]);
});

test("notification clicks open Dayflow when no app tab exists", async () => {
  const opened = [];
  const listeners = loadServiceWorker({
    clients: {
      matchAll: async () => [],
      openWindow: async (url) => opened.push(url),
    },
  });
  let completion;

  listeners.get("notificationclick")({
    notification: { data: { url: "/routines" }, close: () => {} },
    waitUntil: (promise) => { completion = promise; },
  });

  await completion;
  assert.deepEqual(opened, ["https://dayflow.example/routines"]);
});


test("malformed push payload still displays a safe default Dayflow notification", async () => {
  let shownNotification;
  const loggedErrors = [];
  const listeners = loadServiceWorker({
    showNotification: async (title, options) => {
      shownNotification = { title, options };
    },
  });
  let completion;

  // The service worker should recover if the push payload is not valid JSON.
  listeners.get("push")({
    data: {
      json: () => {
        throw new SyntaxError("Unexpected token");
      },
    },
    waitUntil: (promise) => { completion = promise; },
  });

  await completion;
  assert.equal(shownNotification.title, "Dayflow");
  assert.equal(shownNotification.options.body, "You have a reminder.");
  assert.equal(shownNotification.options.data.url, "https://dayflow.example/");
  assert.equal(shownNotification.options.tag, undefined);
});


test("push events without a payload display the default reminder notification", async () => {
  let shownNotification;
  const listeners = loadServiceWorker({
    showNotification: async (title, options) => {
      shownNotification = { title, options };
    },
  });
  let completion;

  listeners.get("push")({
    data: null,
    waitUntil: (promise) => { completion = promise; },
  });

  await completion;
  assert.equal(shownNotification.title, "Dayflow");
  assert.equal(shownNotification.options.body, "You have a reminder.");
  assert.equal(shownNotification.options.data.url, "https://dayflow.example/");
});

test("notification clicks ignore foreign and malformed clients and use the Dayflow tab", async () => {
  const calls = [];
  const clients = [
    {
      url: "https://outside.example/tasks",
      navigate: async () => calls.push(["foreign-navigate"]),
      focus: async () => calls.push(["foreign-focus"]),
    },
    {
      url: "not a valid URL",
      navigate: async () => calls.push(["invalid-navigate"]),
      focus: async () => calls.push(["invalid-focus"]),
    },
    {
      url: "https://dayflow.example/calendar",
      navigate: async (url) => calls.push(["navigate", url]),
      focus: async () => calls.push(["focus"]),
    },
  ];
  const listeners = loadServiceWorker({
    clients: {
      matchAll: async () => clients,
      openWindow: async (url) => calls.push(["openWindow", url]),
    },
  });
  let completion;

  listeners.get("notificationclick")({
    notification: {
      data: { url: "/routines?filter=today" },
      close: () => {},
    },
    waitUntil: (promise) => { completion = promise; },
  });

  await completion;
  assert.deepEqual(calls, [
    ["navigate", "https://dayflow.example/routines?filter=today"],
    ["focus"],
  ]);
});

test("notification clicks fall back to the Dayflow root for malformed target URLs", async () => {
  const calls = [];
  const listeners = loadServiceWorker({
    clients: {
      matchAll: async () => [],
      openWindow: async (url) => calls.push(url),
    },
  });
  let completion;

  listeners.get("notificationclick")({
    notification: {
      data: { url: "http://[invalid-url" },
      close: () => {},
    },
    waitUntil: (promise) => { completion = promise; },
  });

  await completion;
  assert.deepEqual(calls, ["https://dayflow.example/"]);
});


test("valid JSON with a non-object push payload falls back to default notification fields", async () => {
  for (const payload of [null, "reminder", 42, ["unexpected", "array"]]) {
    let shownNotification;
    const listeners = loadServiceWorker({
      showNotification: async (title, options) => {
        shownNotification = { title, options };
      },
    });
    let completion;

    listeners.get("push")({
      data: { json: () => payload },
      waitUntil: (promise) => { completion = promise; },
    });

    await completion;
    assert.equal(shownNotification.title, "Dayflow");
    assert.equal(shownNotification.options.body, "You have a reminder.");
    assert.equal(shownNotification.options.data.url, "https://dayflow.example/");
    assert.equal(shownNotification.options.tag, undefined);
  }
});
