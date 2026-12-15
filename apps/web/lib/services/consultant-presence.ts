// Matches cleanup_stale_online_users. Directory reads also enforce the cutoff
// so that discovery stays accurate when the cleanup job hasn't run yet.
export const consultantPresenceCutoff = () => new Date(Date.now() - 120_000).toISOString();
