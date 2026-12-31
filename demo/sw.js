// Needed so Android can show order notifications. Tapping one opens the staff page.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((all) => {
    const staff = all.find((c) => c.url.includes("staff"));
    return staff ? staff.focus() : self.clients.openWindow("./staff.html");
  }));
});
