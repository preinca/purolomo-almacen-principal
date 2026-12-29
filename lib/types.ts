export type Level = "A" | "B" | "C" | "D";

export type Measure = "kg" | "m" | "u";

export type LotStatus = "vigente" | "por-vencer" | "vencido" | "agotado";

export type Product = {
  id: string;
  code: string;
  name: string;
  unit: string;
  allergen?: boolean;
  packaging?: boolean;
  measure?: Measure;
};

export type Lot = {
  id: string;
  productId: string;
  unitsReceived: number;
  weightPerUnit: number;
  palletCount?: number;
  receivedAt: string;
  expiresAt: string;
  documentRef: string;
  proveedor?: string;
  /** Lote tal como viene impreso, cuando el id interno tiene que distinguirlo de otro material. */
  impreso?: string;
  /** Números con los que llegó el material. No salen en la planilla. */
  lotesReales?: string[];
  /** Números de recepción de 6 dígitos. Cada uno pertenece a una sola recepción. No salen en la planilla. */
  numerosRecepcion?: string[];
  createdAt: string;
  allergen?: boolean;
  measure?: Measure;
  /** false: el lote acaba de recibirse y no sale ni se mueve, salvo descarte. Ausente o true: liberado. */
  liberado?: boolean;
};

export type Stock = {
  id: string;
  lotId: string;
  locationId: string;
  units: number;
  temporary: boolean;
  pallet?: number;
  weightPerUnit?: number;
  shared?: boolean;
  /** Paletas que comparten un mismo casillero en una recepción de empaque. */
  grupoId?: string;
  composicion?: string;
};

export type MovementType = "entrada" | "salida" | "reubicacion" | "bloqueo" | "desbloqueo" | "eliminacion";

export type ExitDestination = "produccion" | "prestamo" | "venta" | "descarte";

export type Movement = {
  id: string;
  type: MovementType;
  lotId: string | null;
  locationId: string;
  units: number;
  weight: number;
  note: string;
  createdAt: string;
  destination?: ExitDestination;
};

export type Block = {
  locationId: string;
  reason: string;
  createdAt: string;
};

export type LabelRecord = {
  id: string;
  lotId: string;
  locationId: string;
  createdAt: string;
  pallet?: number;
  palletCount?: number;
  units?: number;
  weightPerUnit?: number;
  shared?: boolean;
  composicion?: string;
};

export type PartialLabel = {
  id: string;
  lotId: string;
  locationId: string;
  pallet: number | null;
  units: number;
  weightPerUnit: number;
  weight: number;
  movementId: string;
  destination: ExitDestination;
  createdAt: string;
};

export type ExitRequest = {
  id: string;
  stockId: string;
  lotId: string;
  locationId: string;
  pallet: number | null;
  units: number;
  weight: number;
  destination: ExitDestination;
  requestedBy: string;
  requestedAt: string;
  observation?: string;
  status: "pendiente" | "aprobada" | "rechazada";
  decidedBy: string | null;
  decidedAt: string | null;
  /** true: al rechazarse, el saldo volvió al inventario. Ausente en rechazos antiguos, que salían como descarte. */
  devuelta?: boolean;
};

export type Supplier = {
  id: string;
  name: string;
};

export type Impresion = {
  id: string;
  lotId: string;
  productCode: string;
  productName: string;
  createdAt: string;
};

export type Database = {
  products: Product[];
  lots: Lot[];
  stocks: Stock[];
  movements: Movement[];
  blocks: Block[];
  labels: LabelRecord[];
  partialLabels: PartialLabel[];
  exitRequests: ExitRequest[];
  suppliers: Supplier[];
  impresiones: Impresion[];
  retirados: string[];
  avisosMovimiento: AvisoMovimiento[];
  seq: number;
  ultimaPaleta: number;
};

export type Capacity = {
  max: number;
  occupied: number;
  free: number;
  blocked: number;
  occupiedPct: number;
  freePct: number;
  blockedPct: number;
};

export type TotalesMedida = {
  kg: number;
  m: number;
  u: number;
};

export type RackSummary = Capacity & { rack: number };

export type LotLocation = {
  stockId: string;
  locationId: string;
  units: number;
  temporary: boolean;
  pallet: number | null;
  weightPerUnit: number;
  shared?: boolean;
};

export type LotRow = {
  id: string;
  productId: string;
  productCode: string;
  productName: string;
  unit: string;
  unitsReceived: number;
  unitsAvailable: number;
  weightPerUnit: number;
  weightAvailable: number;
  receivedAt: string;
  expiresAt: string;
  status: LotStatus;
  allergen: boolean;
  measure: Measure;
  locations: LotLocation[];
};

export type MapCell = {
  id: string;
  level: Level;
  depth: number;
  state: "libre" | "ocupado" | "bloqueado";
  lotId: string | null;
  stockId: string | null;
  productCode: string | null;
  units: number | null;
  status: LotStatus | null;
  reason: string | null;
  allergen?: boolean;
  shared?: boolean;
  retenido?: boolean;
  shares?: { stockId: string; lotId: string; productCode: string; productName: string; units: number; allergen?: boolean; companera?: boolean }[];
};

export type FefoInput = {
  stockId: string;
  lotId: string;
  locationId: string;
  units: number;
  weightPerUnit: number;
  expiresAt: string;
  receivedAt: string;
  temporary: boolean;
};

export type FefoRow = {
  stockId: string;
  lotId: string;
  locationId: string;
  units: number;
  weight: number;
  expiresAt: string;
  temporary: boolean;
  expired: boolean;
  priority: number | null;
  status: LotStatus;
};

export type MovementRow = Movement & { productCode: string | null; measure: Measure };

export type SlotStayStep = {
  createdAt: string;
  kind: "salida" | "reubicacion";
  units: number;
  weight: number;
  freed: boolean;
  sigueOcupada?: boolean;
  toLocation: string | null;
};

export type SlotStay = {
  key: string;
  lotId: string;
  productCode: string;
  productName: string;
  unit: string;
  measure: Measure;
  documentRef: string;
  palletLabel: string | null;
  arrivedAt: string;
  knownArrival: boolean;
  arrival: "entrada" | "reubicacion";
  fromLocation: string | null;
  units: number;
  weight: number;
  steps: SlotStayStep[];
  status: "presente" | "salida" | "reubicada";
  leftAt: string | null;
  leftTo: string | null;
  months: string[];
};

export type SlotNotice = {
  id: string;
  createdAt: string;
  month: string;
  kind: "bloqueo" | "desbloqueo";
  note: string;
};

export type PasilloItem = {
  stockId: string;
  lotId: string;
  locationId: string;
  productCode: string;
  productName: string;
  unit: string;
  units: number;
  weight: number;
  measure: Measure;
  expiresAt: string;
  allergen?: boolean;
  retenido?: boolean;
};

export type AvisoPasillo = {
  lotId: string;
  productCode: string;
  productName: string;
  pasillos: string[];
  paletas: number;
  retenido?: boolean;
};

export type AvisoMovimiento = {
  id: string;
  usuario: string;
  desde: string;
  hasta: string;
  createdAt: string;
  intercambio?: boolean;
};

export type LotDetail = {
  lot: Lot;
  product: Product;
  status: LotStatus;
  unitsAvailable: number;
  weightAvailable: number;
  stocks: Array<LotLocation & { weight: number }>;
  movements: Movement[];
  fefoPriority: number | null;
  enBandeja: boolean;
  suggestion: string | null;
  impresiones: number;
};

export type LocationMode = "auto" | "manual" | "pasillo" | "slots";
