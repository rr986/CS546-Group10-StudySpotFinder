const crowdPanel = document.querySelector("[data-crowd-panel]");
if (crowdPanel) {
  const report = crowdPanel.querySelector("[data-crowd-current]");
  const stale = crowdPanel.querySelector("[data-crowd-stale]");
  const refresh = () => {
    if (!report.dataset.crowdExpires) return;
    const expired = Date.now() >= new Date(report.dataset.crowdExpires).getTime();
    report.hidden = expired;
    stale.hidden = !expired;
    if (!expired) report.querySelector("[data-crowd-age]").textContent =
      Math.max(0, Math.floor((Date.now() - new Date(report.dataset.crowdCreated).getTime()) / 60000));
  };
  refresh();
  setInterval(refresh, 30000);

  const form = crowdPanel.querySelector("form[data-crowd-form]");
  if (form) {
    const select = form.elements.level;
    const button = form.querySelector('button[type="submit"]');
    const feedback = form.querySelector("[data-crowd-feedback]");
    const show = (message, ok) => {
      feedback.textContent = message;
      feedback.classList.toggle("is-success", ok);
      feedback.classList.toggle("is-error", !ok);
    };
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (button.disabled) return;
      if (!/^[a-f0-9]{24}$/i.test(form.dataset.crowdForm)) {
        show("Invalid place. Reload the page and try again.", false);
        return;
      }
      if (!select.value) {
        show("Choose a crowd level before submitting.", false);
        select.focus();
        return;
      }
      show("Sending your report…", true);
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      try {
        const response = await fetch(`/api/places/${form.dataset.crowdForm}/crowd-reports`, {
          method: "POST",
          signal: AbortSignal.timeout(15000),
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "X-CSRF-Token": document.querySelector('meta[name="csrf-token"]')
              .content,
          },
          body: JSON.stringify({ level: select.value }),
        });
        if (response.status === 401)
          throw new Error("Your login has expired. Log in again to report the crowd level.");
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not save your crowd report.");
        const saved = result.report;
        if (!saved || typeof saved.label !== "string" || Number.isNaN(new Date(saved.createdAt).getTime()))
          throw new Error("The server returned an invalid report. Reload the page to see it.");
        report.dataset.crowdCreated = saved.createdAt;
        report.dataset.crowdExpires = saved.expiresAt;
        report.querySelector("[data-crowd-level]").textContent = saved.label;
        let time = report.querySelector("time");
        if (!time) {
          time = document.createElement("time");
          report.querySelector("[data-crowd-time]").replaceWith(time);
        }
        time.dateTime = saved.createdAt;
        time.textContent = new Date(saved.createdAt).toLocaleString("en-US", {
          dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" }) + " Eastern";
        refresh();
        form.reset();
        show("Crowd report added. Thank you!", true);
      } catch (error) {
        show(error.name === "TimeoutError"
          ? "The request timed out. Check your connection and try again."
          : error.message, false);
      } finally {
        button.disabled = false;
        button.removeAttribute("aria-busy");
      }
    });
  }
}
const share = document.getElementById("share-session");
if (share) share.addEventListener("click", async () => {
  const status = document.getElementById("share-status");
  try { await navigator.clipboard.writeText(window.location.href); status.textContent = "Session link copied."; }
  catch { status.textContent = `Copy this session link: ${window.location.href}`; }
});
