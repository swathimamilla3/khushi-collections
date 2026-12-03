// Deployed processes default to production, so forgetting NODE_ENV can never
// silently start the store on the temporary in-memory database.
process.env.NODE_ENV ||= 'production';
await import('../dist/main.js');
