import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../js/logic.js", import.meta.url), "utf8");
const logicUrl = `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const logic = await import(logicUrl);
const { createInitialState, evaluateState, logWorkout, useFreezePass } = logic;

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

const freezePass = evaluateWithMisses(2, { freezeOn: 2 });
assert.equal(freezePass.state.penalties.length, 0, "freeze day breaks a missed-day pair");

const rewardStart = logic.addLocalDays(today, -29);
const rewardState = createInitialState({ rewardGoal: "New shoes" }, rewardStart);
for (let date = rewardStart; date <= today; date = logic.addLocalDays(date, 1)) {
  rewardState.workouts[date] = { type: "Run", duration: 30, note: "" };
}
const rewardResult = evaluateState(rewardState, today);
assert.equal(rewardResult.progress.penaltyFreeDays, 30);
assert.equal(rewardResult.pendingRewards[0].rewardName, "New shoes", "30 days unlock a reward");

console.log("logic.test.mjs: all core rules passed");