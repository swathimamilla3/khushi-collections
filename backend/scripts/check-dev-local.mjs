// tsx watch stays alive after a failed start, so refuse before starting anything.
if (process.env.NODE_ENV === 'production') {
  console.error('npm run dev:local uses a temporary database and is refused when NODE_ENV=production');
  process.exit(1);
}
