// Service worker for installing the scoreboard on a phone home screen. It caches nothing:
// every request goes to the network, so the scoreboard is always live.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
