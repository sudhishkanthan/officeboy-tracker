import { reportingData } from '../src/utils/time-accounting.ts';
const db = { applicationCategories: Array.from({length:100}, (_,i) => ({
  executableName: 'App'+i, productivity: 'Productive'
})), workSessions: [], attendanceRecords: [], timesheets: [], applicationUsages: [] };
for (let i=0; i<3000; i++) {
  const row = { employeeId: String(i%150), date: '2026-12-'+String(1+Math.floor(i/150)).padStart(2,'0') };
  db.workSessions.push({...row,id:String(i),activeSeconds:1200});
  for (let j=0; j<12; j++) db.applicationUsages.push({...row, executableName:'app'+((i+j)%100),durationSeconds:100});
}
function run() {
  const start = performance.now();
  const result = reportingData(db);
  const elapsed = performance.now()-start;
  if (result.workSessions.reduce((n,w)=>n+w.productiveSeconds,0)!==3600000) throw Error('Incorrect totals');
  return elapsed;
}
run(); run();
console.log('Median projection (ms)',Array.from({length:9},run).sort((a,b)=>a-b)[4]);
