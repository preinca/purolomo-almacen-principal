export function PageHeader({ title, lede }: { title: string; lede: string }) {
  return (
    <header className="no-print mb-6 max-w-3xl">
      <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
      <p className="mt-1 text-sm leading-6 text-stone-700">{lede}</p>
    </header>
  );
}
