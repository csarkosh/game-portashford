// Keep the engine's rate-limit handling, but notice a short run before its
// default 20-minute first check. Explicit waits still win.
process.env.GATE_FIRST_WAIT_S ??= '180';
process.env.GATE_POLL_S ??= '60';
await import('../node_modules/@csarkosh/engine/tools/gate.mjs');
