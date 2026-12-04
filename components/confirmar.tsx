"use client";

export function Confirmar({
  action,
  fields,
  pregunta,
  children,
}: {
  action: (formData: FormData) => void | Promise<void>;
  fields: Record<string, string>;
  pregunta: string;
  children: string;
}) {
  return (
    <form
      action={action}
      onSubmit={(event) => {
        if (!window.confirm(pregunta)) event.preventDefault();
      }}
    >
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <button className="text-sm font-semibold text-[#9f0a14] hover:underline" type="submit">
        {children}
      </button>
    </form>
  );
}
