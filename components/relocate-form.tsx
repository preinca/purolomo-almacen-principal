import { relocateStock } from "@/app/actions";
import { formatLocation } from "@/lib/format";
import { DEPTH_COUNT, LEVELS, RACK_COUNT } from "@/lib/warehouse";

export function RelocateForm({ stockId, lotId, suggestion }: { stockId: string; lotId: string; suggestion: string | null }) {
  return (
    <div className="mt-4 grid gap-4 rounded-lg border border-line bg-paper p-4">
      <div>
        <h3 className="font-semibold">Reubicar desde el pasillo</h3>
        {suggestion ? (
          <p className="mt-1 text-sm text-stone-700">La primera ubicación libre es {formatLocation(suggestion)} ({suggestion}).</p>
        ) : (
          <p className="mt-1 text-sm text-stone-700">Los racks siguen al máximo. El lote permanece en el pasillo.</p>
        )}
      </div>
      {suggestion ? (
        <form action={relocateStock}>
          <input type="hidden" name="stockId" value={stockId} />
          <input type="hidden" name="lotId" value={lotId} />
          <input type="hidden" name="mode" value="auto" />
          <button className="btn" type="submit">
            Mover a {suggestion}
          </button>
        </form>
      ) : null}
      <form action={relocateStock} className="grid gap-3">
        <input type="hidden" name="stockId" value={stockId} />
        <input type="hidden" name="lotId" value={lotId} />
        <input type="hidden" name="mode" value="manual" />
        <div className="grid grid-cols-3 gap-2">
          <label className="text-sm font-medium">
            Rack
            <select className="field" name="rack" defaultValue="1">
              {Array.from({ length: RACK_COUNT }, (_, index) => (
                <option key={index + 1} value={index + 1}>
                  {String(index + 1).padStart(2, "0")}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Nivel
            <select className="field" name="level" defaultValue="A">
              {LEVELS.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Profundidad
            <select className="field" name="depth" defaultValue="1">
              {Array.from({ length: DEPTH_COUNT }, (_, index) => (
                <option key={index + 1} value={index + 1}>
                  {String(index + 1).padStart(2, "0")}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div>
          <button className="btn-quiet" type="submit">
            Mover a la ubicación elegida
          </button>
        </div>
      </form>
    </div>
  );
}
