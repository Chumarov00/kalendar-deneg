import { amountIsValid, cashEntries, dateIsValid, scheduleFor } from './model.mjs?v=0.1.6';
import { planData, validatePlan } from './backup.mjs?v=0.1.6';

export const isAutomaticIncome = (item) => item?.kind === 'income' && item.amount > 0
  && !item.loanId && item.autoReceive !== false;

// Materialize automatic receipts once, on their planned dates (also after reopening
// the app). A real cash checkpoint already includes earlier/same-day income.
export function settleDueIncomes(state, today) {
  if (!dateIsValid(today)) throw new Error('Некорректная дата учёта дохода.');
  state.payments ??= {};
  const added = [];
  for (const item of scheduleFor(state, undefined, today.slice(0, 7))) {
    if (!isAutomaticIncome(item) || item.date > today || state.payments[item.id]
      || state.installments?.[item.id]?.length) continue;
    state.payments[item.id] = item.date;
    if (state.snapshot?.date === item.date && !state.snapshot.paidIds.includes(item.id)) state.snapshot.paidIds.push(item.id);
    added.push(item.id);
  }
  return added;
}

export function setIncomeManual(state, item) {
  if (item.kind !== 'income' || item.amount <= 0 || item.loanId) return;
  if (item.seriesId) state.edits[item.id] = { ...state.edits[item.id], date: item.date, amount: item.amount, autoReceive: false };
  else {
    const source = state.customExpenses.find(({ id }) => id === item.id);
    if (source) source.autoReceive = false;
  }
}

export function checkpointPlan(state, today, amount) {
  if (!dateIsValid(today) || !amountIsValid(amount)) throw new Error('Некорректный фактический остаток.');
  const data = JSON.parse(JSON.stringify(planData(state)));
  settleDueIncomes(data, today);
  data.snapshot = { date: today, amount,
    paidIds: scheduleFor(data, undefined, today.slice(0, 7)).flatMap(cashEntries)
      .filter((entry) => entry.date === today).map(({ id }) => id) };
  return validatePlan(data);
}
