// Loaded only by the disposable server launched by smoke-production.cjs.
process.stdin.once('end', () => process.exit(0));
process.stdin.resume();
