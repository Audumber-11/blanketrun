/**
 * Activity feed entries are best-effort: a failure is logged and never fails
 * the main write that triggered it.
 */
export async function recordActivity(ctx, { type, message, actor, meta, now, isSample = false }) {
  try {
    await ctx.store.addActivity({
      id: ctx.newId(),
      type,
      message,
      actor: actor ?? 'BlanketRun',
      meta: meta ?? {},
      isSample: Boolean(isSample),
      createdAt: now,
    });
  } catch (error) {
    ctx.logger?.warn?.('[blanketrun] activity write failed', {
      type,
      error: error?.message || String(error),
    });
  }
}
