import {
  WORKOUT_TYPES, addLocalDays, claimReward, cloneState, createInitialState,
  evaluateState, getCycleProgress, localDateString, logWorkout, unpaidTotal, useFreezePass
} from "./logic.js";
import { clearState, downloadBackup, loadState, parseBackup, saveState } from "./storage.js";
import { celebrate } from "./confetti.js";

const $ = (selector) => document.querySelector(selector);
const dialogs = ["workout-dialog", "settings-dialog", "detail-dialog", "penalty-dialog", "reward-dialog"];
const durationOptions = [15, 30, 45, 60];
const FIXED_RULES = Object.freeze({
  penaltyAmount: 100,
  currency: "$",
  recipient: "Ricky",
  rewardGoal: "扭蛋一下",
  monthlyFreezeLimit: 1
});
let state;
let evaluated;
let demoMode = false;
let realState = null;
let fullMonth = false;
let selectedType = "Gym";
let selectedDuration = null;
let toastTimer;
let tickingDate = localDateString();

function persist() {
  if (!demoMode) {
    try { saveState(state); }
    catch (error) { notify(error.message); }
  }
}

function applyFixedRules(targetState) {
  if (!targetState) return targetState;
  targetState.settings = { ...targetState.settings, ...FIXED_RULES };
  return targetState;
}

function refresh(today = localDateString()) {
  evaluated = evaluateState(state, today);
  state = evaluated.state;
  persist();
  render(today);
  openPendingModal();
}

function render(today = localDateString()) {
  const setup = !state;
  $("#setup-view").hidden = !setup;
  $("#dashboard").hidden = setup;
  $("#streak-badge").hidden = setup;
  $(".topbar-actions [data-action='share']").hidden = setup;
  $(".topbar-actions [data-action='settings']").hidden = setup;
  if (setup) return;

  const workoutToday = state.workouts[today];
  const hero = $("#hero-status");
  hero.className = `hero-status surface ${evaluated.dangerDay ? "is-danger" : workoutToday ? "" : "is-rest"}`;
  const heroLabel = workoutToday ? "Checked in today" : evaluated.dangerDay ? "Danger day" : "Rest available";
  const heroTitle = workoutToday ? "You showed up." : evaluated.dangerDay ? "One day from a penalty." : "You’re in the clear.";
  const heroText = workoutToday ? "That counts. Your future self says thanks." : evaluated.dangerDay ? "Yesterday was missed. A workout or freeze today keeps your record intact." : "Today is still yours. A rest day is part of the plan.";
  const heroMark = workoutToday ? "✓" : evaluated.dangerDay ? "!" : "~";
  hero.innerHTML = `<div><div class="hero-label">${heroLabel}</div><h2>${heroTitle}</h2><p>${heroText}</p></div><span class="hero-mark" aria-hidden="true">${heroMark}</span>`;

  const workoutButton = $("#workout-button");
  workoutButton.classList.toggle("is-logged", Boolean(workoutToday));
  workoutButton.innerHTML = workoutToday ? "今日做咗運動，叻叻!" : "I Worked Out Today <span aria-hidden=\"true\">↗</span>";
  $("#danger-banner").hidden = !evaluated.dangerDay;
  const currentMonthPasses = Object.keys(state.freezeDays).filter((date) => date.slice(0, 7) === today.slice(0, 7)).length;
  $("#freeze-button").hidden = !evaluated.dangerDay || currentMonthPasses >= state.settings.monthlyFreezeLimit;
  $("#countdown").textContent = countdownToMidnight();

  const progress = getCycleProgress(state, today);
  const displayedProgress = Math.min(progress.totalDays, progress.penaltyFreeDays);
  $("#progress-number").innerHTML = `${displayedProgress} <small>/ ${progress.totalDays}</small>`;
  $("#progress-fill").style.width = `${progress.totalDays ? displayedProgress / progress.totalDays * 100 : 0}%`;
  $("#progress-bar").setAttribute("aria-valuenow", String(displayedProgress));
  $("#progress-bar").setAttribute("aria-valuemax", String(progress.totalDays));
  $("#days-remaining").textContent = progress.remainingDays === 0 ? "Milestone reached" : `${progress.remainingDays} ${progress.remainingDays === 1 ? "day" : "days"} to go`;
  $("#reward-name").textContent = state.settings.rewardGoal;

  renderStreak(today);
  renderCalendar(today);
  renderJar();
}

function renderStreak(today) {
  let date = state.workouts[today] ? today : addLocalDays(today, -1);
  let streak = 0;
  while (state.workouts[date]) { streak += 1; date = addLocalDays(date, -1); }
  $("#streak-count").textContent = String(streak);
}

function renderCalendar(today) {
  const grid = $("#calendar-grid");
  grid.replaceChildren();
  const dates = [];
  let start;
  let length;
  let weekdayOffset = 0;
  if (fullMonth) {
    start = `${today.slice(0, 7)}-01`;
    const [year, month] = today.split("-").map(Number);
    length = new Date(year, month, 0).getDate();
    $("#calendar-month").textContent = new Date(year, month - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    $("#calendar-toggle").textContent = "Monthly progress ↑";
    weekdayOffset = new Date(year, month - 1, 1).getDay();
  } else {
    start = getCycleProgress(state, today).cycleStartDate;
    length = new Date(Number(start.slice(0, 4)), Number(start.slice(5, 7)), 0).getDate() - Number(start.slice(8, 10)) + 1;
    $("#calendar-month").textContent = `${formatDate(start)} — monthly progress`;
    $("#calendar-toggle").textContent = "Full month ↗";
    const [year, month, day] = start.split("-").map(Number);
    weekdayOffset = new Date(year, month - 1, day).getDay();
  }
  for (let index = 0; index < length; index += 1) dates.push(addLocalDays(start, index));
  for (const day of ["S", "M", "T", "W", "T", "F", "S"]) {
    const label = document.createElement("span");
    label.className = "day-heading";
    label.textContent = day;
    grid.append(label);
  }
  for (let index = 0; index < weekdayOffset; index += 1) {
    const blank = document.createElement("span");
    blank.className = "day-heading";
    grid.append(blank);
  }
  for (const date of dates) {
    const button = document.createElement("button");
    const workout = state.workouts[date];
    const penalty = state.penalties.find((item) => item.date === date);
    const frozen = state.freezeDays[date];
    const isFuture = date > today;
    button.type = "button";
    button.className = `day-tile${workout ? " is-workout" : penalty ? " is-penalty" : frozen ? " is-freeze" : isFuture ? " is-future" : ""}${date === today ? " is-today" : ""}`;
    button.disabled = isFuture;
    button.dataset.date = date;
    button.setAttribute("aria-label", `${formatDate(date)}${workout ? `, workout ${workout.type}` : penalty ? ", penalty" : frozen ? ", freeze pass" : isFuture ? ", upcoming" : ", rest day"}`);
    button.textContent = penalty ? "$" : frozen ? "◇" : workout ? "✓" : String(Number(date.slice(-2)));
    grid.append(button);
  }
}

function renderJar() {
  const owed = unpaidTotal(state);
  const paid = state.penalties.filter((penalty) => penalty.paid).reduce((sum, penalty) => sum + penalty.amount, 0);
  $("#jar-total").innerHTML = `${escapeHTML(money(owed))} <small>owed</small>`;
  $("#paid-total").textContent = `${money(paid)} paid`;
  $("#penalty-count").textContent = `${state.penalties.length} ${state.penalties.length === 1 ? "penalty" : "penalties"}`;
  const list = $("#penalty-list");
  list.replaceChildren();
  if (!state.penalties.length) {
    list.innerHTML = '<div class="empty-records">Nothing in the jar. Keep that going.</div>';
  } else {
    for (const penalty of [...state.penalties].sort((a, b) => b.date.localeCompare(a.date))) {
      const row = document.createElement("div");
      row.className = "record-row";
      const status = penalty.paid ? `Paid ${penalty.paidAt ? formatDate(penalty.paidAt.slice(0, 10)) : ""}` : "Unpaid";
      row.innerHTML = `<div class="record-main"><strong>${formatDate(penalty.date)}</strong><span>${status}</span></div><span class="record-amount ${penalty.paid ? "record-paid" : ""}">${escapeHTML(money(penalty.amount))}</span>${penalty.paid ? "" : `<button class="record-action" type="button" data-action="pay-penalty" data-id="${escapeHTML(penalty.id)}">Mark as Paid</button>`}`;
      list.append(row);
    }
  }
  const claimed = state.rewards.filter((reward) => reward.claimed).sort((a, b) => b.date.localeCompare(a.date));
  $("#rewards-area").hidden = claimed.length === 0;
  const rewardList = $("#reward-list");
  rewardList.replaceChildren();
  for (const reward of claimed) {
    const row = document.createElement("div");
    row.className = "record-row reward-row";
    row.innerHTML = `<div class="record-main"><strong>${escapeHTML(reward.rewardName)}</strong><span>${formatDate(reward.date)}</span></div><span class="record-amount">Claimed</span>`;
    rewardList.append(row);
  }
}

function openPendingModal() {
  const pendingPenalties = state.penalties.filter((penalty) => !penalty.acknowledged);
  if (pendingPenalties.length) {
    const total = pendingPenalties.reduce((sum, item) => sum + item.amount, 0);
    $("#penalty-title").textContent = `Need to pay ${money(total)}`;
    $("#penalty-message").textContent = state.settings.recipient ? `Your accountability recipient is ${state.settings.recipient}.` : "These missed dates added to your accountability jar.";
    const list = $("#penalty-dates");
    list.replaceChildren();
    for (const penalty of pendingPenalties) {
      const item = document.createElement("li");
      item.textContent = `${formatDate(penalty.date)} · ${money(penalty.amount)}`;
      list.append(item);
    }
    showDialog("penalty-dialog", true);
    return;
  }
  const reward = state.rewards.find((item) => !item.claimed);
  if (reward) {
    $("#unlocked-reward").textContent = reward.rewardName;
    showDialog("reward-dialog", true);
    celebrate();
  }
}

function showDialog(id, blocking = false) {
  const dialog = $(`#${id}`);
  if (blocking) {
    for (const otherId of dialogs) if (otherId !== id && $(`#${otherId}`).open) $(`#${otherId}`).close();
  }
  if (!dialog.open) dialog.showModal();
}

function formatDate(date) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function money(amount) {
  return `${state?.settings.currency ?? "$"}${Number(amount).toLocaleString()}`;
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[character]);
}

function countdownToMidnight() {
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const seconds = Math.max(0, Math.floor((midnight.getTime() - now.getTime()) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function notify(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2800);
}

function populateSettingsForm() {
  const form = $("#settings-form");
  for (const [name, value] of Object.entries(state.settings)) if (form.elements[name]) form.elements[name].value = String(value);
}

function setupChips() {
  const typeContainer = $("#type-chips");
  for (const type of WORKOUT_TYPES) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "choice-chip";
    button.textContent = type;
    button.setAttribute("aria-pressed", String(type === selectedType));
    button.dataset.type = type;
    typeContainer.append(button);
  }
  const durationContainer = $("#duration-chips");
  for (const duration of durationOptions) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "choice-chip";
    button.textContent = duration === 60 ? "60m+" : `${duration}m`;
    button.setAttribute("aria-pressed", "false");
    button.dataset.duration = String(duration);
    durationContainer.append(button);
  }
}

function openWorkoutDialog() {
  const workout = state.workouts[localDateString()];
  selectedType = workout?.type ?? "Gym";
  selectedDuration = workout?.duration ?? null;
  $("#workout-form").elements.customDuration.value = "";
  $("#workout-form").elements.note.value = workout?.note ?? "";
  for (const chip of $("#type-chips").querySelectorAll("button")) chip.setAttribute("aria-pressed", String(chip.dataset.type === selectedType));
  for (const chip of $("#duration-chips").querySelectorAll("button")) chip.setAttribute("aria-pressed", String(Number(chip.dataset.duration) === selectedDuration));
  showDialog("workout-dialog");
}

function detailFor(date) {
  const workout = state.workouts[date];
  const penalty = state.penalties.find((item) => item.date === date);
  const frozen = state.freezeDays[date];
  $("#detail-title").textContent = formatDate(date);
  const content = $("#detail-content");
  content.replaceChildren();
  const lines = workout
    ? [`Workout · ${workout.type}`, workout.duration ? `Duration · ${workout.duration >= 60 ? "60m+" : `${workout.duration}m`}` : "Duration · not set", workout.note ? `Note · ${workout.note}` : "No note added"]
    : penalty ? [`Penalty · ${money(penalty.amount)}`, penalty.paid ? "Status · paid" : "Status · unpaid"]
      : frozen ? ["Freeze pass used", "This day is protected."] : ["Rest day", "No workout, freeze, or penalty recorded."];
  for (const line of lines) {
    const element = document.createElement("div");
    element.className = "detail-line";
    element.textContent = line;
    content.append(element);
  }
  showDialog("detail-dialog");
}

function enterDemo(kind) {
  if (!demoMode) realState = cloneState(state);
  demoMode = true;
  const today = localDateString();
  const demo = createInitialState(state.settings, today);
  demo.workouts = {};
  demo.freezeDays = {};
  demo.penalties = [];
  demo.rewards = [];
  if (kind === "penalty") {
    demo.cycleStartDate = addLocalDays(today, -2);
  } else if (kind === "danger") {
    demo.cycleStartDate = addLocalDays(today, -1);
  } else {
    demo.cycleStartDate = addLocalDays(today, -29);
    for (let date = demo.cycleStartDate; date <= today; date = addLocalDays(date, 1)) {
      demo.workouts[date] = { type: "Run", duration: 30, note: "Demo workout" };
    }
  }
  state = demo;
  $("#restore-real").hidden = false;
  $("#demo-label").hidden = false;
  $("#reset-button").disabled = true;
  $("#settings-dialog").close();
  refresh(today);
}

function restoreReal() {
  if (!demoMode || !realState) return;
  demoMode = false;
  state = realState;
  realState = null;
  $("#restore-real").hidden = true;
  $("#demo-label").hidden = true;
  $("#reset-button").disabled = false;
  refresh();
  notify("Real saved data restored.");
}

document.addEventListener("click", async (event) => {
  const closeButton = event.target.closest("[data-close]");
  if (closeButton) { closeButton.closest("dialog").close(); return; }
  const typeChip = event.target.closest("[data-type]");
  if (typeChip) {
    selectedType = typeChip.dataset.type;
    for (const chip of $("#type-chips").querySelectorAll("button")) chip.setAttribute("aria-pressed", String(chip === typeChip));
    return;
  }
  const durationChip = event.target.closest("[data-duration]");
  if (durationChip) {
    selectedDuration = Number(durationChip.dataset.duration);
    $("#workout-form").elements.customDuration.value = "";
    for (const chip of $("#duration-chips").querySelectorAll("button")) chip.setAttribute("aria-pressed", String(chip === durationChip));
    return;
  }
  const dayTile = event.target.closest("[data-date]");
  if (dayTile) { detailFor(dayTile.dataset.date); return; }
  const actionButton = event.target.closest("[data-action]");
  if (!actionButton) return;
  const today = localDateString();
  switch (actionButton.dataset.action) {
    case "workout": openWorkoutDialog(); break;
    case "settings": populateSettingsForm(); showDialog("settings-dialog"); break;
    case "share": await shareSummary(); break;
    case "toggle-calendar": fullMonth = !fullMonth; render(today); break;
    case "freeze": {
      if (!confirm("Use one of this month's freeze passes to protect today?")) break;
      const result = useFreezePass(state, today);
      if (result.used) { state = result.state; refresh(today); notify("Freeze pass used. Today is protected."); }
      break;
    }
    case "acknowledge":
      state.penalties = state.penalties.map((item) => item.acknowledged ? item : { ...item, acknowledged: true });
      $("#penalty-dialog").close(); refresh(today); break;
    case "pay-penalty":
      state.penalties = state.penalties.map((item) => item.id === actionButton.dataset.id ? { ...item, paid: true, paidAt: today } : item);
      refresh(today); notify("Payment marked in your jar."); break;
    case "claim-reward": {
      const reward = state.rewards.find((item) => !item.claimed);
      if (reward) state = claimReward(state, reward.id, today);
      $("#reward-dialog").close(); refresh(today); notify("New monthly cycle started."); break;
    }
    case "export":
      try { downloadBackup(state); notify("JSON backup downloaded."); } catch (error) { notify(error.message); }
      break;
    case "import": $("#import-file").click(); break;
    case "reset":
      if (demoMode) { notify("Restore real data before resetting."); break; }
      if (confirm("Delete all Daymark data from this device?") && confirm("This cannot be undone. Delete everything?")) {
        clearState(); state = null; evaluated = null; demoMode = false; realState = null;
        for (const id of dialogs) if ($(`#${id}`).open) $(`#${id}`).close();
        render();
      }
      break;
    case "demo-penalty": enterDemo("penalty"); break;
    case "demo-danger": enterDemo("danger"); break;
    case "demo-reward": enterDemo("reward"); break;
    case "restore-real": restoreReal(); break;
  }
});

$("#setup-form").addEventListener("submit", (event) => {
  event.preventDefault();
  state = createInitialState(FIXED_RULES);
  refresh();
});

$("#settings-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  state.settings = { ...state.settings, ...FIXED_RULES };
  $("#settings-dialog").close(); refresh(); notify("Settings saved.");
});

$("#workout-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const customDuration = Number(data.get("customDuration"));
  const duration = Number.isFinite(customDuration) && customDuration > 0 ? customDuration : selectedDuration;
  state = logWorkout(state, { date: localDateString(), type: selectedType, duration, note: data.get("note") }, localDateString());
  $("#workout-dialog").close(); refresh(); celebrate(); notify("Workout logged. Nice work showing up.");
});

$("#import-file").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    if (demoMode) throw new Error("Restore real data before importing a backup.");
    const imported = parseBackup(await file.text());
    if (!confirm("Import this backup and replace the data currently on this device?")) return;
    state = applyFixedRules(imported); demoMode = false; realState = null; saveState(state);
    $("#settings-dialog").close(); refresh(); notify("Backup restored.");
  } catch (error) { notify(error.message); }
  finally { event.target.value = ""; }
});

async function shareSummary() {
  const progress = getCycleProgress(state);
  const workoutCount = Object.keys(state.workouts).length;
  const summary = `Daymark check-in\n${progress.penaltyFreeDays}/${progress.totalDays} penalty-free days this month\n${workoutCount} workouts logged\n${money(unpaidTotal(state))} in penalties owed\nNext reward: ${state.settings.rewardGoal}`;
  try {
    if (navigator.share) await navigator.share({ title: "My Daymark progress", text: summary });
    else { await navigator.clipboard.writeText(summary); notify("Progress summary copied."); }
  } catch (error) {
    if (error.name !== "AbortError") {
      try { await navigator.clipboard.writeText(summary); notify("Progress summary copied."); }
      catch { notify("Sharing is unavailable in this browser."); }
    }
  }
}

function start() {
  const testMode = new URLSearchParams(location.search).has("test");
  const versionLabel = $("#version-label");
  const versionLink = $("#version-link");
  const versionText = testMode ? "DAYMARK · TEST DATA ONLY" : "DAYMARK · YOUR DATA STAYS HERE";
  const switchHref = testMode ? "./workout.html" : "./workout.html?test=1";
  const switchText = testMode ? "Open production" : "Open test version";
  versionLabel.textContent = versionText;
  versionLink.href = switchHref;
  versionLink.textContent = switchText;
  $("#setup-version-label").textContent = testMode ? "TEST VERSION · SEPARATE DATA" : "PRODUCTION VERSION";
  $("#setup-version-link").href = switchHref;
  $("#setup-version-link").textContent = switchText;
  $("#capsule-link").href = testMode ? "./index.html?capsule&test=1" : "./index.html?capsule";

  setupChips();
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const openId = dialogs.find((id) => $(`#${id}`).open);
    if (!openId) return;
    event.preventDefault();
    if (openId === "penalty-dialog" || openId === "reward-dialog") return;
    $(`#${openId}`).close();
  });
  for (const id of ["penalty-dialog", "reward-dialog"]) {
    $(`#${id}`).addEventListener("cancel", (event) => event.preventDefault());
  }
  try { state = applyFixedRules(loadState()); }
  catch (error) { notify(error.message); state = null; }
  if (state) refresh();
  else render();
  setInterval(() => {
    const currentDate = localDateString();
    if (currentDate !== tickingDate) {
      tickingDate = currentDate;
      if (state) refresh(currentDate);
    } else if (state && evaluated?.dangerDay) {
      $("#countdown").textContent = countdownToMidnight();
    }
  }, 1000);
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

start();