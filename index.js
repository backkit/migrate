const FileBackend = require(`${__dirname}/backends/FileBackend.js`);
const AbstractStorageBackend = require(`${__dirname}/backends/AbstractStorageBackend.js`);

/**
 * General purpose migration service for backkit
 */
class MigrateService {

  /**
   * @param {String} appdir
   * @param {WinstonService} logger
   * @param {ConfigService} config
   */
  constructor({appdir, logger, config}) {
    this.appdir = appdir;
    this.logger = logger;
    this.migrateConfig = config.get('migrate') || {};
    this.migrations = [];
    this.storageBackends = {};
    this.storage = null;
    this.registerStorageBackend('file', FileBackend);
    this.check();
  }

  /**
   * Checks if required configuration is ok
   */
  check() {
    // new backends might have bee registered since constructor run, mets try to discover it
    this.storage = this.migrateConfig && this.migrateConfig.storage ? new this.storageBackends[this.migrateConfig.storage]() : null;

    // check storage value
    if (!this.storage) {
      throw Error("Please define a storage");
    } else if (!(this.storage instanceof AbstractStorageBackend)) {
      throw Error("Storage must inherit AbstractStorageBackend");
    } else if (this.storage.saveIndex.constructor.name !== "AsyncFunction") {
      throw Error("Storage's saveIndex must be async");
    } else if (this.storage.loadIndex.constructor.name !== "AsyncFunction") {
      throw Error("Storage's loadIndex must be async");
    }
  }

  /**
   * Register new storage backend
   */
  registerStorageBackend(name, storageBackend) {
    this.storageBackends[name] = storageBackend;
  }

  /**
   * Saves current migration index
   */
  async saveCurentIndex(newStep, filename) {

    this.check()
    await this.storage.saveIndex(newStep, filename)
  }

  /**
   * Retrieves curent migration index
   */
  async getCurentIndex() {

    this.check()
    return await this.storage.loadIndex()
  }

  /**
   * Register new migration
   *
   * @param {Migration} migration
   */
  use(migration) {
    if (!migration.name) throw Error(`migration name is missing`);
    if (!migration.up) throw Error(`up function is required for ${migration.name}`);
    if (!migration.down) throw Error("down function is required for ${migration.name}");
    if (migration.up.constructor.name !== "AsyncFunction") throw Error(`up function must be async in ${migration.name}`);
    if (migration.down.constructor.name !== "AsyncFunction") throw Error(`down function must be async in ${migration.name}`);
    this.migrations.push(migration);
  }


  /**
   * Create new migration file
   */
  async create() {

    this.check()
    const time = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
    const name = process.argv[3] || time;
    if (!/^[a-zA-Z0-9_-]+$/.test(name)) throw Error('Invalid migration name');
    const path = require('node:path');
    const fs = require('node:fs');
    const directory = path.join(this.appdir, 'res', 'migrate');
    const filePath = path.join(directory, process.argv[3] ? `${time}-${name}.js` : `${time}.js`);
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(filePath, `class Migration {
  constructor({migrate}) {
    this.name = ${JSON.stringify(name)};
    this.fileName = require('node:path').basename(__filename);
    migrate.use(this);
  }

  async up() {}

  async down() {}
}

module.exports = Migration;
`, { flag: 'wx' });
    this.logger.info(`new migration created @${filePath}`)
  }


  /**
   * List migrations as well as curent state
   */
  async list() {

    this.check()
    const migrations = [...this.migrations].sort((a, b) => String(a.fileName).localeCompare(String(b.fileName)));
    let idx = 0;

    let curStep = await this.getCurentIndex();
    this.logger.info(`latest migration run is @${curStep}`)

    for (let el of migrations) {
      let loopStep = ++idx;
      this.logger.info(loopStep > curStep?'[ ]':'[v]', loopStep, el.fileName, loopStep > curStep?'todo':'done')
    }
  }

  /**
   * Migrate up (runs all migrations)
   */
  async up() {

    this.check()
    const migrations = [...this.migrations].sort((a, b) => String(a.fileName).localeCompare(String(b.fileName)));

    let idx = 0;
    let curStep = await this.getCurentIndex();
    this.logger.info(`latest migration run is @${curStep}`)

    for (let el of migrations) {
      let loopStep = ++idx;

      this.logger.info("")
      this.logger.info(loopStep, el.fileName)
      if (loopStep > curStep) {

        // running migration
        await el.up()

        // up succeeded, we now store the result
        //this.logger.info(`saving curent migration index @${loopStep}`)

        await this.saveCurentIndex(loopStep, el.fileName)
        this.logger.info(`updating migration index to @${loopStep}`)
      }
      else {
        this.logger.info(`skiping migration @${loopStep} (already done <= ${curStep})`)
      }
    }
  }

  /**
   * Migrate down (runs one migratioon at a time)
   */
  async down() {

    this.check()
    const migrations = [...this.migrations].sort((a, b) => String(a.fileName).localeCompare(String(b.fileName)));

    let curStep = await this.getCurentIndex();
    let idx = curStep>0?curStep-1:0
    this.logger.info(`latest migration run is @${curStep}`)

    if (curStep > 0) {
      //this.logger.info(curStep, migrations)
      let curMigration = migrations[idx];
      let prevMigration = migrations[idx-1];
      if (curMigration) {
        await curMigration.down()

        // down migration is done, lets update index
        let nextStep = curStep-1
        await this.saveCurentIndex(nextStep, prevMigration?prevMigration.fileName:"")
        this.logger.info(`updating migration index to @${nextStep}`)
      }
      else {
        throw Error("Curent migrataion code is missing")
      }
    }
    else {
      this.logger.info(`no down migration to run`)
    }
  }
  
  /**
   * Start all queue workers
   */
  async run() {
    const command = process.argv[2]?.toLowerCase();
    const actions = { up: () => this.up(), down: () => this.down(), ls: () => this.list(), new: () => this.create() };
    try {
      if (!Object.hasOwn(actions, command)) throw Error(`Unknown migration command: ${command}`);
      await actions[command]();
    } catch (error) {
      this.logger.error(`Migration failed: ${error.message}`);
      process.exitCode = 1;
    }
  }

  /**
   * Register all queue processors
   *
   * @return {String}
   */
  register() {
    return `${this.appdir}/res/migrate/*.js`;
  }
}

module.exports = MigrateService;