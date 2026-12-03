// Standalone parser: no application config, account models, database, logs or disk output.
const { parseWorkbook } = require('./xlsx-input');
process.once('message', async buffer => {
  try {
    const rows = await parseWorkbook(buffer);
    process.send({ rows }, () => process.disconnect());
  } catch {
    process.send({ error: true }, () => process.disconnect());
  }
});
