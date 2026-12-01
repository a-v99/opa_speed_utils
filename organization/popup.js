"use strict";
(() => {
  const tab = document.getElementById("tab-queue");
  const panel = document.getElementById("queue-summary");
  const status = document.getElementById("queue-quick-status");
  let loading = false;
  async function render() {
    try {
      const result = await SpeedVideosView.send({ type: "OQ_STATE" });
      for (const name of ["grouping", "sort", "alerts"]) document.getElementById("queue-quick-" + name).checked = result.settings[name];
      status.textContent = "Alerta após " + OpaQueue.duration(result.settings.inactivityMinutes) + " sem interação. Organização em Meus atendimentos.";
      status.dataset.error = "false";
    } catch (error) { status.textContent = error.message; status.dataset.error = "true"; }
  }
  tab.addEventListener("click", () => void render());
  for (const name of ["grouping", "sort", "alerts"]) document.getElementById("queue-quick-" + name).addEventListener("change", async (event) => {
    if (loading) return;
    loading = true;
    panel.querySelectorAll("input").forEach((element) => { element.disabled = true; });
    try { await SpeedVideosView.send({ type: "OQ_SAVE", settings: { [name]: event.target.checked } }); await render(); }
    catch (error) { await render(); status.textContent = error.message; status.dataset.error = "true"; }
    finally { loading = false; panel.querySelectorAll("input").forEach((element) => { element.disabled = false; }); }
  });
  document.getElementById("queue-open-options").addEventListener("click", () => { void SpeedVideosView.send({ type: "OQ_OPEN" }); });
  chrome.storage.onChanged.addListener((changes, area) => { if (area === "local" && !panel.hidden && OpaQueue.settingsKey in changes) void render(); });
})();
