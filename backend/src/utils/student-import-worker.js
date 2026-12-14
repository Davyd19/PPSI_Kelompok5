const { parseWorkbook } = require('./xlsx-input');
process.once('message', async message => {
  try {
    const rows = await parseWorkbook(Buffer.isBuffer(message) ? message : message.buffer, message.kind || 'siswa');
    process.send({ rows }, () => process.disconnect());
  } catch {
    process.send({ error: true }, () => process.disconnect());
  }
});
