export const WORKOUT_TYPES = ["Gym", "Run", "Home", "Walk", "Sport", "Other"];
export const DURATIONS = [15, 30, 45, 60];

export function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addLocalDays(dateString, amount) {
  const [year, month, day] = dateString.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + amount);
  return localDateString(date);
}

export function compareLocalDates(left, right) {
  return left === right ? 0 : left < right ? -1 : 1;
}

export function createInitialState(settings = {}, today = localDateString()) {
  return {
    version: 1,
    settings: {
      penaltyAmount: Number(settings.penaltyAmount ?? 100),
      currency: String(settings.currency ?? "$"),
      recipient: String(settings.recipient ?? ""),
      rewardGoal: String(settings.rewardGoal ?? "Treat yourself to a guilt-free reward!"),
      monthlyFreezeLimit: Number(settings.monthlyFreezeLimit ?? 0)
    },
    cycleStartDate: today,
    workouts: {},
    freezeDays: {},
    penalties: [],
    rewards: []
  };
}

export function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}

export function logWorkout(state, workout, today = localDateString()) {
  if (workout.date !== today || !WORKOUT_TYPES.includes(workout.type)) return cloneState(state);
  const next = cloneState(state);
  next.workouts[today] = {
    type: workout.type,
    duration: Number.isFinite(workout.duration) ? workout.duration : null,
    note: String(workout.note ?? "").trim().slice(0, 180),
  };
  return next;
}

export function useFreezePass(state, today = localDateString()) {
  const next = cloneState(state);
  const monthPrefix = today.slice(0, 7);
  const usedThisMonth = Object.keys(next.freezeDays).filter((date) => date.startsWith(monthPrefix)).length;
  if (next.workouts[today] || next.freezeDays[today] || usedThisMonth >= next.settings.monthlyFreezeLimit) {
    return { state: next, used: false };
  }
  next.freezeDays[today] = { date: today };
  return { state: next, used: true };
}

export function evaluateState(state, today = localDateString()) {
  const next = cloneState(state);
  const yesterday = addLocalDays(today, -1);
  let date = next.cycleStartDate;
  let consecutiveMissed = 0;
  let latestPenaltyDate = null;

  while (compareLocalDates(date, yesterday) <= 0) {
    if (next.workouts[date] || next.freezeDays[date]) {
      consecutiveMissed = 0;
    } else {
      consecutiveMissed += 1;
      if (consecutiveMissed === 2) {
        if (!next.penalties.some((penalty) => penalty.date === date)) {
          next.penalties.push({
            id: `penalty-${date}`,
            date,
            amount: next.settings.penaltyAmount,
            acknowledged: false,
            paid: false,
            paidAt: null
          });
        }
        latestPenaltyDate = date;
        consecutiveMissed = 0;
      }
    }
    date = addLocalDays(date, 1);
  }

  if (latestPenaltyDate) next.cycleStartDate = addLocalDays(latestPenaltyDate, 1);

  const progress = getCycleProgress(next, today);
  const matchingReward = next.rewards.some((reward) => reward.cycleStartDate === next.cycleStartDate);
  if (progress.penaltyFreeDays >= 30 && !matchingReward) {
    next.rewards.push({
      id: `reward-${next.cycleStartDate}`,
      date: progress.endDate,
      cycleStartDate: next.cycleStartDate,
      rewardName: next.settings.rewardGoal,
      claimed: false
    });
  }

  return {
    state: next,
    consecutiveMissed,
    dangerDay: consecutiveMissed === 1 && !next.workouts[today] && !next.freezeDays[today],
    pendingPenalties: next.penalties.filter((penalty) => !penalty.acknowledged),
    pendingRewards: next.rewards.filter((reward) => !reward.claimed),
    progress: getCycleProgress(next, today)
  };
}

export function getCycleProgress(state, today = localDateString()) {
  const endDate = state.workouts[today] ? today : addLocalDays(today, -1);
  let date = state.cycleStartDate;
  let penaltyFreeDays = 0;
  const penaltyDates = new Set(state.penalties.map((penalty) => penalty.date));

  while (compareLocalDates(date, endDate) <= 0) {
    if (penaltyDates.has(date)) penaltyFreeDays = 0;
    else penaltyFreeDays += 1;
    date = addLocalDays(date, 1);
  }

  return {
    penaltyFreeDays,
    remainingDays: Math.max(0, 30 - penaltyFreeDays),
    endDate
  };
}

export function claimReward(state, rewardId, today = localDateString()) {
  const next = cloneState(state);
  const reward = next.rewards.find((item) => item.id === rewardId);
  if (!reward || reward.claimed) return next;
  reward.claimed = true;
  next.cycleStartDate = addLocalDays(reward.date || today, 1);
  return next;
}

export function unpaidTotal(state) {
  return state.penalties.filter((penalty) => !penalty.paid).reduce((total, penalty) => total + penalty.amount, 0);
}