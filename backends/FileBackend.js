const AbstractStorageBackend = require(`${__dirname}/AbstractStorageBackend.js`);

/**
 * Default storage backend
 */
class FileBackend extends AbstractStorageBackend {
  constructor() {
    super()
  }

  async saveIndex(idx, filename) {
    const fs = require('node:fs');
    const temporary = './migration.' + require('node:crypto').randomUUID();
    try {
      fs.writeFileSync(temporary, String(idx), { flag: 'wx' });
      fs.renameSync(temporary, './migration');
    } finally {
      fs.rmSync(temporary, { force: true });
    }
  }

  async loadIndex() {
    const fs = require('node:fs');
    try {
      const raw = fs.readFileSync('./migration', 'utf8').trim();
      const index = Number(raw);
      if (!/^\d+$/.test(raw) || !Number.isSafeInteger(index)) throw Error('Invalid migration index');
      return index;
    } catch (error) {
      if (error.code === 'ENOENT') return 0;
      throw error;
    }
  }
}

module.exports = FileBackend;