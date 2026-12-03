export const importStatusLabels = {
  NEW: 'Baru', UPDATE: 'Perbarui', SKIP: 'Tidak berubah',
  CONFLICT: 'Konflik data', ERROR: 'Bermasalah',
};
export function chosenAction(row, choices) {
  return choices[row.line] ?? (row.status === 'SKIP' ? 'SKIP' : ['NEW', 'UPDATE'].includes(row.status) ? 'APPLY' : '');
}
export function summarizeImport(rows, choices) {
  const summary = { created: 0, updated: 0, skipped: 0, invalid: 0, unresolved: 0 };
  for (const row of rows) {
    const action = chosenAction(row, choices);
    if (row.status === 'ERROR') summary.invalid++;
    else if (action === 'SKIP') summary.skipped++;
    else if (!action) summary.unresolved++;
    else if (row.status === 'NEW') summary.created++;
    else summary.updated++;
  }
  return summary;
}
export function importDecisions(rows, choices) {
  return rows.filter(row => row.allowed_actions?.length).map(row => ({ line: row.line, action: chosenAction(row, choices) }));
}
