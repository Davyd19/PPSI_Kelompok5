const kinds = ['guru', 'siswa', 'orang_tua'];
module.exports = {
  async up(q, S) {
    const [duplicates] = await q.sequelize.query(`SELECT login, COUNT(*) AS total FROM (
      SELECT LOWER(TRIM(identitas_login)) AS login FROM guru
      UNION ALL SELECT LOWER(TRIM(identitas_login)) FROM siswa
      UNION ALL SELECT LOWER(TRIM(identitas_login)) FROM orang_tua
    ) accounts GROUP BY login HAVING COUNT(*) > 1 LIMIT 10`);
    if (duplicates.length) throw new Error('Identitas login lintas akun sudah bentrok: ' + duplicates.map(row => row.login).join(', ') + '. Selesaikan bentrokan sebelum migrasi.');
    await q.createTable('identitas_login_global', {
      identitas_login: { type: S.STRING(191), primaryKey: true, allowNull: false },
      jenis_akun: { type: S.STRING(20), allowNull: false },
      id_akun: { type: S.INTEGER.UNSIGNED, allowNull: false },
    }, { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' });
    await q.sequelize.query(`INSERT INTO identitas_login_global (identitas_login, jenis_akun, id_akun)
      SELECT LOWER(identitas_login), 'guru', id FROM guru
      UNION ALL SELECT LOWER(identitas_login), 'siswa', id FROM siswa
      UNION ALL SELECT LOWER(identitas_login), 'orang_tua', id FROM orang_tua`);
    for (const kind of kinds) {
      await q.sequelize.query(`CREATE TRIGGER trg_${kind}_login_insert AFTER INSERT ON ${kind} FOR EACH ROW
        INSERT INTO identitas_login_global (identitas_login, jenis_akun, id_akun) VALUES (LOWER(NEW.identitas_login), '${kind}', NEW.id)`);
      await q.sequelize.query(`CREATE TRIGGER trg_${kind}_login_update AFTER UPDATE ON ${kind} FOR EACH ROW
        BEGIN IF NEW.identitas_login <> OLD.identitas_login THEN
          DELETE FROM identitas_login_global WHERE identitas_login=LOWER(OLD.identitas_login) AND jenis_akun='${kind}' AND id_akun=OLD.id;
          INSERT INTO identitas_login_global (identitas_login, jenis_akun, id_akun) VALUES (LOWER(NEW.identitas_login), '${kind}', NEW.id);
        END IF; END`);
      await q.sequelize.query(`CREATE TRIGGER trg_${kind}_login_delete AFTER DELETE ON ${kind} FOR EACH ROW
        DELETE FROM identitas_login_global WHERE identitas_login=LOWER(OLD.identitas_login) AND jenis_akun='${kind}' AND id_akun=OLD.id`);
    }
  },
  async down() { throw new Error('Identitas login global dilindungi. Gunakan migrasi tambahan.'); },
};
