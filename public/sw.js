// Lets phones and laptops show order notifications. Tapping one brings the staff page back.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((all) => { const staff = all.find((c) => new URL(c.url).pathname.startsWith("/staff")); return staff ? staff.focus() : self.clients.openWindow("/staff"); }));
});
