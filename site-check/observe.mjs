// Kept for users of the diagnostics entrypoint. Apply the same pacing to every run.
process.env.PART='smoke';
await import('./recheck.mjs');
