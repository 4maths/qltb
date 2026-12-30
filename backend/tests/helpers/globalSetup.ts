import type { Config } from 'jest';
import { ensureDatabase, testDbConfig } from './testDatabase';

export default async function globalSetup(globalConfig: Config & { maxWorkers: number }): Promise<void> {
  for (let worker = 1; worker <= globalConfig.maxWorkers; worker += 1) {
    await ensureDatabase(testDbConfig(String(worker)));
  }
}
