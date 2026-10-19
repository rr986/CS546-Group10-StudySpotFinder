const report = document.querySelector("[data-crowd-expires]");
if (report) {
  const refresh = () => {
    const expired = Date.now() >= new Date(report.dataset.crowdExpires).getTime();
    report.hidden = expired;
    document.getElementById("crowd-stale").hidden = !expired;
    if (!expired) report.querySelector("[data-crowd-age]").textContent =
      Math.max(0, Math.floor((Date.now() - new Date(report.dataset.crowdCreated).getTime()) / 60000));
  };
  refresh();
  setInterval(refresh, 30000);
}
const share = document.getElementById("share-session");
if (share) share.addEventListener("click", async () => {
  const status = document.getElementById("share-status");
  try { await navigator.clipboard.writeText(window.location.href); status.textContent = "Session link copied."; }
  catch { status.textContent = `Copy this session link: ${window.location.href}`; }
});
