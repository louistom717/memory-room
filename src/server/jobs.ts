import { randomUUID } from 'node:crypto';
import type { ImportFailure, ImportJobView } from '../shared/types.ts';

export interface JobRegistry {
  create(total: number): ImportJobView;
  update(id: string, patch: Partial<ImportJobView>): ImportJobView | null;
  get(id: string): ImportJobView | undefined;
}

export function createJobRegistry(): JobRegistry {
  const jobs = new Map<string, ImportJobView>();

  return {
    create(total: number) {
      const job: ImportJobView = {
        id: randomUUID(),
        kind: 'import',
        status: 'running',
        total,
        done: 0,
        imported: 0,
        duplicates: 0,
        failures: [] as ImportFailure[],
      };
      jobs.set(job.id, job);
      if (jobs.size > 30) {
        const oldest = jobs.keys().next().value;
        if (oldest) jobs.delete(oldest);
      }
      return job;
    },
    update(id, patch) {
      const job = jobs.get(id);
      if (!job) return null;
      Object.assign(job, patch);
      return job;
    },
    get(id) {
      return jobs.get(id);
    },
  };
}
