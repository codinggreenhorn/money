const TEST_MODE = new URLSearchParams(location.search).has("test");
const STORAGE_KEY = TEST_MODE ? "daymark-workout-state-v1-test" : "daymark-workout-state-v1";
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function validDate(value) {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function validateState(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) || value.version !== 1) {
    throw new Error("This backup is not a supported Daymark data file.");
  }
  const { settings, workouts, freezeDays, penalties, rewards } = value;
  if (!settings || !Number.isFinite(settings.penaltyAmount) || settings.penaltyAmount <= 0 ||
      typeof settings.currency !== "string" || !settings.currency ||
      typeof settings.recipient !== "string" || typeof settings.rewardGoal !== "string" ||
      !Number.isInteger(settings.monthlyFreezeLimit) || settings.monthlyFreezeLimit < 0 || settings.monthlyFreezeLimit > 2 ||
      !validDate(value.cycleStartDate) || !workouts || typeof workouts !== "object" || Array.isArray(workouts) ||
      !freezeDays || typeof freezeDays !== "object" || Array.isArray(freezeDays) ||
      !Array.isArray(penalties) || !Array.isArray(rewards)) {
    throw new Error("The backup contains invalid or incomplete workout data.");
  }
  if (value.progressStartDate !== undefined && !validDate(value.progressStartDate)) {
    throw new Error("The backup contains an invalid monthly progress start date.");
  }
  for (const [date, workout] of Object.entries(workouts)) {
    if (!validDate(date) || !workout || typeof workout.type !== "string" || typeof workout.note !== "string") {
      throw new Error("The backup contains an invalid workout record.");
    }
  }
  for (const date of Object.keys(freezeDays)) {
    if (!validDate(date)) throw new Error("The backup contains an invalid freeze date.");
  }
  for (const penalty of penalties) {
    if (!penalty || typeof penalty.id !== "string" || !validDate(penalty.date) ||
        !Number.isFinite(penalty.amount) || typeof penalty.acknowledged !== "boolean" ||
        typeof penalty.paid !== "boolean" || !(penalty.paidAt === null || typeof penalty.paidAt === "string")) {
      throw new Error("The backup contains an invalid penalty record.");
    }
  }
  for (const reward of rewards) {
    if (!reward || typeof reward.id !== "string" || !validDate(reward.date) ||
        typeof reward.rewardName !== "string" || typeof reward.claimed !== "boolean") {
      throw new Error("The backup contains an invalid reward record.");
    }
  }
  return JSON.parse(JSON.stringify(value));
}

export function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === null) return null;
  try {
    return validateState(JSON.parse(raw));
  } catch (error) {
    throw new Error(`Saved data could not be read: ${error.message}`);
  }
}

export function saveState(state) {
  const valid = validateState(state);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(valid));
}

export function clearState() {
  localStorage.removeItem(STORAGE_KEY);
}

export function parseBackup(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("That file is not valid JSON.");
  }
  return validateState(value);
}

export function downloadBackup(state) {
  const blob = new Blob([JSON.stringify(validateState(state), null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `daymark-backup-${new Date().toLocaleDateString("en-CA")}.json`;
  link.click();
  URL.revokeObjectURL(url);
}