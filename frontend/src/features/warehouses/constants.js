export const WAREHOUSE_TYPE_LABELS = {
  MIXED: 'Mixto',
  RAW_MATERIAL: 'Materia prima',
  FINISHED_GOODS: 'Producto terminado',
};

export const WAREHOUSE_TYPE_OPTIONS = Object.entries(WAREHOUSE_TYPE_LABELS).map(
  ([value, label]) => ({ value, label })
);

export const fmtM3 = (v) => `${Number(v || 0).toFixed(2)} m³`;
