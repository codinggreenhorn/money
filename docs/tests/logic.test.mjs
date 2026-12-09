import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../js/logic.js", import.meta.url), "utf8");
const logicUrl = `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const logic = await import(logicUrl);
const { canUseCapsuleMachine, createInitialState, evaluateState, hasPenaltyThisMonth, logWorkout, useFreezePass } = logic;

function evaluateWithMisses(days, { freezeOn } = {}) {
  const today = "2026-12-10";
  const start = logic.addLocalDays(today, -days);
  const state = createInitialState({ monthlyFreezeLimit: freezeOn ? 1 : 0 }, start);
  if (freezeOn) state.freezeDays[logic.addLocalDays(start, freezeOn - 1)] = { date: logic.addLocalDays(start, freezeOn - 1) };
  return evaluateState(state, today);
}

const today = "2026-12-10";
const fresh = createInitialState({}, today);
const checkedIn = logWorkout(fresh, { date: today, type: "Gym", duration: 30, note: "" }, today);
assert.equal(checkedIn.workouts[today].type, "Gym", "normal check-in is recorded");

const oneMissed = evaluateWithMisses(1);
assert.equal(oneMissed.dangerDay, true, "one missed day enters Danger Day");
assert.equal(oneMissed.state.penalties.length, 0);

const twoMissed = evaluateWithMisses(2);
assert.equal(twoMissed.state.penalties.length, 1, "two missed days create one penalty");

const fourMissed = evaluateWithMisses(4);
assert.equal(fourMissed.state.penalties.length, 2, "four missed days create two penalties");
assert.equal(logic.unpaidTotal(fourMissed.state), 200);
assert.equal(hasPenaltyThisMonth(fourMissed.state, today), true, "penalty in current month locks capsule machine");
assert.equal(hasPenaltyThisMonth(fourMissed.state, "2027-01-01"), false, "capsule machine unlocks in a new month");
assert.equal(hasPenaltyThisMonth(createInitialState({}, today), today), false, "no current-month penalty leaves capsule machine available");

const currentMonthSetup = createInitialState({}, "2026-12-01");
assert.equal(canUseCapsuleMachine(currentMonthSetup, "2026-12-10"), false, "capsule machine stays locked before the setup month ends");
const cleanCompletedMonth = createInitialState({}, "2026-11-01");
assert.equal(canUseCapsuleMachine(cleanCompletedMonth, "2026-12-01"), true, "zero penalties in the completed month unlock the machine");
cleanCompletedMonth.penalties.push({ date: "2026-11-12" });
assert.equal(canUseCapsuleMachine(cleanCompletedMonth, "2026-12-01"), false, "one completed-month penalty keeps the machine locked");

const freezePass = evaluateWithMisses(2, { freezeOn: 2 });
assert.equal(freezePass.state.penalties.length, 0, "freeze day breaks a missed-day pair");

const decemberSetup = createInitialState({ rewardGoal: "New shoes" }, "2026-12-07");
const firstOpenProgress = logic.getCycleProgress(decemberSetup, "2026-12-07");
assert.equal(firstOpenProgress.totalDays, 25, "December 7 setup has 25 calendar days in its period");
assert.equal(firstOpenProgress.remainingDays, 25, "the progress card starts with 25 days remaining");
for (let date = "2026-12-07"; date <= "2026-12-31"; date = logic.addLocalDays(date, 1)) {
  decemberSetup.workouts[date] = { type: "Run", duration: 30, note: "" };
}
const monthlyRewardResult = evaluateState(decemberSetup, "2026-12-31");
assert.equal(monthlyRewardResult.progress.penaltyFreeDays, 25);
assert.equal(monthlyRewardResult.progress.totalDays, 25);
assert.equal(monthlyRewardResult.pendingRewards.length, 0, "a reward is not announced before the month is complete");
const rewardOnLaterOpen = evaluateState(monthlyRewardResult.state, "2027-01-02");
assert.equal(rewardOnLaterOpen.pendingRewards[0].rewardName, "New shoes", "a clean completed month unlocks even if the app was not opened on month-end");

const januaryProgress = logic.getCycleProgress(createInitialState({}, "2026-12-07"), "2027-01-01");
assert.equal(januaryProgress.totalDays, 31, "a new January progress period uses all 31 calendar days");
assert.equal(januaryProgress.cycleStartDate, "2027-01-01", "the next month starts a new progress window");

console.log("logic.test.mjs: all core rules passed");