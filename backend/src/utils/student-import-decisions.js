const fail = require('./api-error');

function allowedActions(row) {
  return ['NEW', 'UPDATE', 'CONFLICT'].includes(row.status) ? ['APPLY', 'SKIP'] : [];
}

function resolveDecisions(rows, decisions = []) {
  const invalid = message => fail(422, 'IMPORT_INVALID', message);
  if (!Array.isArray(decisions) || decisions.length > rows.length) throw invalid('Pilihan baris impor tidak valid.');
  const byLine = new Map(rows.map(row => [row.line, row]));
  const chosen = new Map();
  for (const decision of decisions) {
    if (!decision || typeof decision !== 'object' || Array.isArray(decision) ||
        Object.keys(decision).some(key => !['line', 'action'].includes(key)) ||
        !Number.isSafeInteger(decision.line) || chosen.has(decision.line)) {
      throw invalid('Pilihan baris impor tidak valid atau berulang.');
    }
    const row = byLine.get(decision.line);
    if (!row || !allowedActions(row).includes(decision.action)) throw invalid('Tindakan tidak diizinkan pada baris ' + decision.line + '.');
    chosen.set(decision.line, decision.action);
  }
  return rows.map(row => {
    if (row.status === 'ERROR') throw invalid('Perbaiki seluruh baris bermasalah di Excel lalu periksa ulang.');
    const action = chosen.get(row.line) ?? (row.status === 'SKIP' ? 'SKIP' : row.status === 'CONFLICT' ? null : 'APPLY');
    if (!action) throw invalid('Pilih tindakan untuk konflik pada baris ' + row.line + '.');
    return { ...row, decision: action };
  });
}

module.exports = { allowedActions, resolveDecisions };
