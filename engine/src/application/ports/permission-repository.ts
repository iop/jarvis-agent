import type { PermissionRequest } from '../../domain/index.js';

export interface PermissionRepository {
  get(id: string): Promise<PermissionRequest | null>;
  save(request: PermissionRequest): Promise<void>;
  /** Requests nobody answered yet, oldest first. */
  listPending(): Promise<readonly PermissionRequest[]>;
  /** Every request of one task, oldest first (ADR-0034). */
  listByTask(taskId: string): Promise<readonly PermissionRequest[]>;
}
