import assert from 'node:assert/strict';
import { actualBalance, cashEntries, dailyAllowance, forecast, scheduleFor } from '../model.mjs';
import { createBackup, parseBackup, planData } from '../backup.mjs';
import { checkpointPlan, settleDueIncomes, setIncomeManual } from '../reconciliation.mjs';
import { removeOperation } from '../operations.mjs';
const today='2026-11-30';
const make=()=>planData({showDemo:false,opening:1000,customExpenses:[
  {id:'income',title:'Доход',kind:'income',category:'Доход',amount:200,date:today},
  {id:'expense',title:'Трата',kind:'expense',category:'Еда',amount:-50,date:today},
],payments:{expense:today}});
let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};
let s=make();
eq(settleDueIncomes(s,'2026-11-29'),[]);eq(s.payments.income,undefined);
eq(settleDueIncomes(s,today),['income']);eq(s.payments.income,today);
eq(actualBalance(s,today),1150);eq(forecast(s,'2026-11').ledger.get(today).balance,1150);
eq(settleDueIncomes(s,today),[]);eq(settleDueIncomes(s,'2026-12-01'),[]);
eq(actualBalance(s,'2026-12-01'),1150);
eq(parseBackup(JSON.stringify(createBackup(s))).data,s);
// Legacy manual checkpoints already include all money on that date, even when
// the older app had left the income unconfirmed. Migration must not add it again.
s=make();s.snapshot={date:today,amount:1100,paidIds:['expense']};
eq(settleDueIncomes(s,today),['income']);eq(s.snapshot.paidIds,['expense','income']);
eq(actualBalance(s,today),1100);
let record=forecast(s,'2026-11').ledger.get(today);
eq(record.start,1000);eq(record.reconciliation,-50);eq(record.snapshotAmount,1100);eq(record.balance,1100);
eq(record.start+record.operations.reduce((sum,x)=>sum+x.amount,0)+record.reconciliation,record.balance);
eq(forecast(s,'2026-12').ledger.get('2026-12-01').balance,1100);
// Confirming a new real balance includes today's automatic income and paid expense exactly once.
s=make();let confirmed=checkpointPlan(s,today,1100);
eq(s.payments.income,undefined);eq(confirmed.snapshot.paidIds,['income','expense']);
eq(actualBalance(confirmed,today),1100);eq(settleDueIncomes(confirmed,today),[]);
eq(dailyAllowance(confirmed,today,30).amount,36.66);
eq(parseBackup(JSON.stringify(createBackup(confirmed))).data,confirmed);
// New income entered after a cash checkpoint is added unless the user explicitly includes it.
s=checkpointPlan(planData({showDemo:false,opening:1000}),today,1000);
s.customExpenses.push({id:'later',title:'Позднее поступление',kind:'income',category:'Доход',amount:200,date:today});
s.payments.later=today; // The form explicitly records a newly entered same-day receipt.
eq(actualBalance(s,today),1200);
s.snapshot.paidIds.push('later');eq(actualBalance(s,today),1000);
// A future due date is still added after an earlier checkpoint, including app reopening.
s=make();s.customExpenses[0].date='2026-12-01';s.snapshot={date:today,amount:1000,paidIds:['expense']};
eq(settleDueIncomes(s,today),[]);eq(settleDueIncomes(s,'2026-12-01'),['income']);
eq(actualBalance(s,'2026-12-01'),1200);
// Delay and manual mode are explicit: undo must not immediately auto-receive again.
s=make();settleDueIncomes(s,today);
let income=scheduleFor(s).find(x=>x.id==='income');setIncomeManual(s,income);delete s.payments.income;
eq(s.customExpenses[0].autoReceive,false);eq(settleDueIncomes(s,today),[]);
eq(scheduleFor(s).find(x=>x.id==='income').remaining,200);eq(actualBalance(s,today),950);
s=make();s.customExpenses[0].date='2026-12-02';eq(settleDueIncomes(s,today),[]);
// Recurrences, deleted dates, positive loans and partial receipts must remain independent.
s=make();s.customExpenses[0].date='2026-11-28';s.customExpenses[0].repeat='daily';s.customExpenses[0].repeatEnd='2026-12-01';
s.deletedOperations['income@2026-11-29']=true;
eq(settleDueIncomes(s,today),['income','income@2026-11-30']);
eq(actualBalance(s,today),1350);
let item=scheduleFor(s).find(x=>x.id==='income@2026-11-30');setIncomeManual(s,item);delete s.payments[item.id];
eq(settleDueIncomes(s,today),[]);eq(s.edits[item.id].autoReceive,false);
s=make();s.loans=[{id:'loan',title:'Заём',received:500,repay:600,fee:0,receivedDate:today,dueDate:'2026-12-10',extensions:[]}];
settleDueIncomes(s,today);eq(s.payments['loan/in'],undefined);
s=make();s.installments.income=[{id:'part',date:today,amount:50}];eq(settleDueIncomes(s,today),[]);
s=make();s=removeOperation(s,'income');eq(settleDueIncomes(s,today),[]);
// Older copies retain their data and get the new behavior only when the app applies it.
for(const version of [1,2,3,4,5]) {
 const copy=createBackup(make());copy.schemaVersion=version;
 if(version<4)delete copy.data.deletedOperations;
 if(version<3){delete copy.data.cancellations;delete copy.data.operationChanges;}
 if(version<2)delete copy.data.budgets;
 const restored=parseBackup(JSON.stringify(copy)).data;
 eq(restored.payments.income,undefined);eq(settleDueIncomes(restored,today),['income']);
}
console.log(checks+' проверок автоучёта доходов и сверки остатка пройдены.');
