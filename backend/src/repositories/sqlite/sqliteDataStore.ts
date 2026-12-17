import type Database from 'better-sqlite3';
import type { IDataStore, IRepositories } from '../interfaces.js';
import { SqliteWriteMutex } from './sqliteHelpers.js';
import { createSqliteCoreRepos } from './sqliteCoreRepos.js';
import { createSqliteHostelRepos } from './sqliteHostelRepos.js';
import { createSqliteMaterialAndOpsRepos } from './sqliteMaterialRepos.js';
import { createSqliteDashboardRepo } from './sqliteDashboardRepo.js';

export class SqliteDataStore implements IDataStore {
  public readonly adapterName = 'sqlite' as const;
  private readonly mutex = new SqliteWriteMutex();
  private readonly repos: IRepositories;

  constructor(private readonly db: Database.Database) {
    const getAll = () => this.repos;
    this.repos = {
      ...createSqliteCoreRepos(db, getAll),
      ...createSqliteHostelRepos(db),
      ...createSqliteMaterialAndOpsRepos(db),
      dashboard: createSqliteDashboardRepo(db, getAll),
    };
  }

  async isHealthy(): Promise<boolean> {
    try {
      this.db.prepare('SELECT 1').get();
      return true;
    } catch {
      return false;
    }
  }

  getRepos(): IRepositories {
    return this.repos;
  }

  async runTransaction<T>(fn: (repos: IRepositories) => Promise<T>): Promise<T> {
    return this.mutex.run(this.db, () => fn(this.repos));
  }
}
