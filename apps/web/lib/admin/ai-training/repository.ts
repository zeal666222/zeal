import type { History, TrainingActor, TrainingChange } from "./store";

export const PERSISTENT_TRAINING_MODE = "9l-supabase-v1";

export interface TrainingRepository {
  read(actor: TrainingActor, scope: "dashboard" | "detail" | "bundle", id: string | null): Promise<Record<string, History>>;
  apply(actor: TrainingActor, change: TrainingChange): Promise<void>;
}

export class TrainingError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

type Rpc = (name: string, parameters: Record<string, unknown>) => PromiseLike<{
  data: unknown;
  error: { code?: string } | null;
}>;

export class SupabaseTrainingRepository implements TrainingRepository {
  constructor(private readonly rpc: Rpc) {}

  private async call(name: string, parameters: Record<string, unknown>) {
    let response;
    try { response = await this.rpc(name, parameters); }
    catch { throw new TrainingError(503, "Training storage unavailable. Reload to confirm the last saved state."); }
    if (response.error?.code === "40001" || response.error?.code === "23505")
      throw new TrainingError(409, "The draft or published version changed. Reload before retrying.");
    if (response.error?.code === "42501") throw new TrainingError(403, "Training operation forbidden");
    if (response.error?.code === "22023") throw new TrainingError(422, "Training operation failed validation");
    if (response.error) throw new TrainingError(503, "Training storage unavailable. Reload to confirm the last saved state.");
    return response.data;
  }

  async read(actor: TrainingActor, scope: "dashboard" | "detail" | "bundle", id: string | null) {
    const data = await this.call("ai_training_snapshot", { p_actor: actor.id, p_scope: scope, p_id: id });
    if (!data || typeof data !== "object" || Array.isArray(data) ||
      Object.values(data).some((row) => !row || !Number.isSafeInteger(row.epoch) ||
        !Array.isArray(row.revisions) || !Array.isArray(row.audit)))
      throw new TrainingError(503, "Training storage returned an incompatible snapshot");
    return data as Record<string, History>;
  }

  async apply(actor: TrainingActor, change: TrainingChange) {
    if (await this.call("ai_training_apply", {
      p_actor: actor.id, p_id: change.id, p_epoch: change.epoch, p_action: change.action,
      p_version: change.version, p_data: change.data,
    }) !== true) throw new TrainingError(503, "Training storage did not confirm the change. Reload before retrying.");
  }
}
