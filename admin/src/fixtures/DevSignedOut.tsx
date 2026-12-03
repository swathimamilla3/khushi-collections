// DEVELOPMENT FIXTURE: where the invented session's sign out leads.
export function Component() {
  return (
    <main className="p-8">
      <h1 className="text-2xl font-semibold">DEV_FIXTURE: signed out</h1>
      <a href="/admin/" className="mt-4 inline-block underline">
        Back to the admin panel
      </a>
    </main>
  );
}
