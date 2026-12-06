"use client";
export default function ErrorState({ reset }: { reset: () => void }) {
  return (
    <section className="panel">
      <h1>Dashboard unavailable</h1>
      <p>Try loading your repository metrics again.</p>
      <button onClick={reset}>Retry</button>
    </section>
  );
}
