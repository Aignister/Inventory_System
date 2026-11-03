require('dotenv').config();
const pool = require('../src/config/db');

// ============================================================
// DATOS MAESTROS
// ============================================================

const CATEGORIES = [
  { name: 'Sillas',      description: 'Sillas de oficina, ejecutivas y ergonómicas' },
  { name: 'Escritorios', description: 'Escritorios de trabajo, esquineros y modulares' },
  { name: 'Libreros',    description: 'Libreros y organizadores de pared' },
  { name: 'Mesas',       description: 'Mesas de reunión, conferencias y auxiliares' },
  { name: 'Archiveros',  description: 'Archiveros y gabinetes de almacenamiento' },
];

const PRODUCTS = [
  // SILLAS
  {
    sku: 'SIL-EJE-001', name: 'Silla Ejecutiva Mod-A',  category: 'Sillas',
    unit_of_measure: 'PZA', standard_cost: 1850.00, list_price: 3200.00,
    weight_kg: 18.5, volume_m3: 0.420,  // 70cm x 70cm x 120cm aprox
    reorder_point: 10, reorder_quantity: 25, lead_time_days: 7,
  },
  {
    sku: 'SIL-ERG-002', name: 'Silla Ergonómica Lumbar', category: 'Sillas',
    unit_of_measure: 'PZA', standard_cost: 2100.00, list_price: 3800.00,
    weight_kg: 16.2, volume_m3: 0.380,
    reorder_point: 8,  reorder_quantity: 20, lead_time_days: 7,
  },
  {
    sku: 'SIL-VIS-003', name: 'Silla para Visita',       category: 'Sillas',
    unit_of_measure: 'PZA', standard_cost: 650.00,  list_price: 1100.00,
    weight_kg: 8.0,  volume_m3: 0.180,
    reorder_point: 15, reorder_quantity: 30, lead_time_days: 5,
  },
  {
    sku: 'SIL-EST-004', name: 'Silla Estacionaria',      category: 'Sillas',
    unit_of_measure: 'PZA', standard_cost: 420.00,  list_price: 750.00,
    weight_kg: 6.5,  volume_m3: 0.140,
    reorder_point: 20, reorder_quantity: 40, lead_time_days: 5,
  },
  // ESCRITORIOS
  {
    sku: 'ESC-L-001',   name: 'Escritorio en L Mod-B',   category: 'Escritorios',
    unit_of_measure: 'PZA', standard_cost: 3200.00, list_price: 5500.00,
    weight_kg: 65.0, volume_m3: 1.200,  // 160cm x 120cm x 75cm
    reorder_point: 5,  reorder_quantity: 10, lead_time_days: 10,
  },
  {
    sku: 'ESC-REC-002',  name: 'Escritorio Recto 160cm', category: 'Escritorios',
    unit_of_measure: 'PZA', standard_cost: 1800.00, list_price: 3100.00,
    weight_kg: 42.0, volume_m3: 0.720,
    reorder_point: 8,  reorder_quantity: 15, lead_time_days: 10,
  },
  {
    sku: 'ESC-ESQ-003',  name: 'Escritorio Esquinero',   category: 'Escritorios',
    unit_of_measure: 'PZA', standard_cost: 2400.00, list_price: 4200.00,
    weight_kg: 55.0, volume_m3: 0.960,
    reorder_point: 5,  reorder_quantity: 10, lead_time_days: 10,
  },
  // LIBREROS
  {
    sku: 'LIB-5N-001',  name: 'Librero 5 Niveles',      category: 'Libreros',
    unit_of_measure: 'PZA', standard_cost: 1200.00, list_price: 2100.00,
    weight_kg: 38.0, volume_m3: 0.540,  // 90cm x 30cm x 200cm
    reorder_point: 6,  reorder_quantity: 12, lead_time_days: 8,
  },
  {
    sku: 'LIB-3N-002',  name: 'Librero 3 Niveles',      category: 'Libreros',
    unit_of_measure: 'PZA', standard_cost: 750.00,  list_price: 1350.00,
    weight_kg: 24.0, volume_m3: 0.324,
    reorder_point: 8,  reorder_quantity: 16, lead_time_days: 8,
  },
  // MESAS
  {
    sku: 'MES-REU-001',  name: 'Mesa de Reuniones 8p',  category: 'Mesas',
    unit_of_measure: 'PZA', standard_cost: 4500.00, list_price: 7800.00,
    weight_kg: 85.0, volume_m3: 1.680,  // 240cm x 100cm x 75cm
    reorder_point: 3,  reorder_quantity: 6,  lead_time_days: 14,
  },
  {
    sku: 'MES-AUX-002',  name: 'Mesa Auxiliar',         category: 'Mesas',
    unit_of_measure: 'PZA', standard_cost: 580.00,  list_price: 980.00,
    weight_kg: 12.0, volume_m3: 0.168,
    reorder_point: 10, reorder_quantity: 20, lead_time_days: 6,
  },
  {
    sku: 'MES-CEN-003',  name: 'Mesa Centro Sala',      category: 'Mesas',
    unit_of_measure: 'PZA', standard_cost: 920.00,  list_price: 1600.00,
    weight_kg: 18.0, volume_m3: 0.280,
    reorder_point: 8,  reorder_quantity: 15, lead_time_days: 7,
  },
  // ARCHIVEROS
  {
    sku: 'ARC-2C-001',   name: 'Archivero 2 Cajones',   category: 'Archiveros',
    unit_of_measure: 'PZA', standard_cost: 1100.00, list_price: 1900.00,
    weight_kg: 32.0, volume_m3: 0.360,
    reorder_point: 6,  reorder_quantity: 12, lead_time_days: 7,
  },
  {
    sku: 'ARC-4C-002',   name: 'Archivero 4 Cajones',   category: 'Archiveros',
    unit_of_measure: 'PZA', standard_cost: 1800.00, list_price: 3100.00,
    weight_kg: 52.0, volume_m3: 0.630,
    reorder_point: 4,  reorder_quantity: 8,  lead_time_days: 8,
  },
  {
    sku: 'ARC-LAT-003',  name: 'Archivero Lateral',     category: 'Archiveros',
    unit_of_measure: 'PZA', standard_cost: 2200.00, list_price: 3800.00,
    weight_kg: 60.0, volume_m3: 0.756,
    reorder_point: 3,  reorder_quantity: 6,  lead_time_days: 9,
  },
];

// Materias primas
// lead_time_variance: varianza típica en días (para el modelo de riesgo)
const MATERIALS = [
  {
    sku: 'MAT-MDF-001',  name: 'Tablero MDF 18mm',
    description: 'Tablero de fibra de densidad media 18mm, 244x122cm',
    unit_of_measure: 'PZA', unit_cost: 285.00,
    reorder_point: 50, reorder_quantity: 100, lead_time_days: 5, lead_time_variance: 1,
    weight_kg: 28.0, volume_m3: 0.054,
  },
  {
    sku: 'MAT-MDF-002',  name: 'Tablero MDF 25mm',
    description: 'Tablero de fibra de densidad media 25mm, 244x122cm',
    unit_of_measure: 'PZA', unit_cost: 380.00,
    reorder_point: 30, reorder_quantity: 60,  lead_time_days: 5, lead_time_variance: 1,
    weight_kg: 39.0, volume_m3: 0.075,
  },
  {
    sku: 'MAT-MET-001',  name: 'Tubo Metalico Cuadrado',
    description: 'Tubo metálico cuadrado 2x2 pulg, calibre 16, barra 6m',
    unit_of_measure: 'PZA', unit_cost: 320.00,
    reorder_point: 40, reorder_quantity: 80,  lead_time_days: 7, lead_time_variance: 2,
    weight_kg: 12.5, volume_m3: 0.012,
  },
  {
    sku: 'MAT-MET-002',  name: 'Tubo Metalico Redondo',
    description: 'Tubo metálico redondo 2 pulg, calibre 14, barra 6m',
    unit_of_measure: 'PZA', unit_cost: 290.00,
    reorder_point: 30, reorder_quantity: 60,  lead_time_days: 7, lead_time_variance: 2,
    weight_kg: 10.8, volume_m3: 0.009,
  },
  {
    sku: 'MAT-TEL-001',  name: 'Tela Tapiz Gris',
    description: 'Tela para tapizado color gris, rollo 50m x 1.40m',
    unit_of_measure: 'RLL', unit_cost: 1800.00,
    reorder_point: 5,  reorder_quantity: 10,  lead_time_days: 8, lead_time_variance: 2,
    weight_kg: 8.0,  volume_m3: 0.049,
  },
  {
    sku: 'MAT-TEL-002',  name: 'Tela Tapiz Negra',
    description: 'Tela para tapizado color negro, rollo 50m x 1.40m',
    unit_of_measure: 'RLL', unit_cost: 1800.00,
    reorder_point: 5,  reorder_quantity: 10,  lead_time_days: 8, lead_time_variance: 2,
    weight_kg: 8.0,  volume_m3: 0.049,
  },
  {
    sku: 'MAT-TOR-001',  name: 'Tornillos y Herrajes Kit',
    description: 'Kit de tornillos, tuercas y herrajes para ensamble de muebles',
    unit_of_measure: 'KIT', unit_cost: 85.00,
    reorder_point: 100, reorder_quantity: 200, lead_time_days: 3, lead_time_variance: 1,
    weight_kg: 0.5, volume_m3: 0.001,
  },
  {
    sku: 'MAT-PIN-001',  name: 'Pintura Electrostatica',
    description: 'Pintura electrostática en polvo para estructuras metálicas, 20kg',
    unit_of_measure: 'SAC', unit_cost: 620.00,
    reorder_point: 10, reorder_quantity: 20,  lead_time_days: 6, lead_time_variance: 2,
    weight_kg: 20.0, volume_m3: 0.020,
  },
  {
    sku: 'MAT-MEC-001',  name: 'Mecanismo y Base para Silla',
    description: 'Mecanismo basculante con pistón de gas y base de nylon de 5 puntas',
    unit_of_measure: 'PZA', unit_cost: 430.00,
    reorder_point: 30, reorder_quantity: 60, lead_time_days: 12, lead_time_variance: 4,
    weight_kg: 3.2, volume_m3: 0.035,
  },
  {
    sku: 'MAT-ESP-001',  name: 'Espuma de Poliuretano para Asiento',
    description: 'Bloque de espuma de alta densidad cortado a medida de asiento o respaldo',
    unit_of_measure: 'PZA', unit_cost: 98.00,
    reorder_point: 60, reorder_quantity: 120, lead_time_days: 4, lead_time_variance: 1,
    weight_kg: 0.9, volume_m3: 0.020,
  },
  {
    sku: 'MAT-RUE-001',  name: 'Juego de Ruedas (5 piezas)',
    description: 'Juego de 5 ruedas dobles de nylon para silla giratoria',
    unit_of_measure: 'KIT', unit_cost: 78.00,
    reorder_point: 40, reorder_quantity: 80, lead_time_days: 12, lead_time_variance: 4,
    weight_kg: 0.6, volume_m3: 0.004,
  },
  {
    sku: 'MAT-COR-001',  name: 'Correderas y Chapa para Archivero',
    description: 'Kit de correderas telescópicas con chapa y llave por cajón',
    unit_of_measure: 'KIT', unit_cost: 245.00,
    reorder_point: 30, reorder_quantity: 60, lead_time_days: 12, lead_time_variance: 4,
    weight_kg: 1.8, volume_m3: 0.006,
  },
];

// Proveedores — valores de métricas basados en rangos del dataset Procurement KPI
// quality_score: 0-1 | on_time_delivery_rate: 0-1 | defect_rate: 0-1 (menor es mejor)
const SUPPLIERS = [
  {
    code: 'PROV-MAD-001', name: 'Maderas del Norte S.A.',
    contact_name: 'Carlos Ruiz',    email: 'ventas@maderasnorte.mx',
    phone: '664-123-4567',          city: 'Tijuana',
    state: 'Baja California',       country_code: 'MX',
    quality_score: 0.920, on_time_delivery_rate: 0.880, defect_rate: 0.025,
  },
  {
    code: 'PROV-MET-001', name: 'Metales Industriales TIJ',
    contact_name: 'Ana González',   email: 'compras@metalestij.mx',
    phone: '664-987-6543',          city: 'Tijuana',
    state: 'Baja California',       country_code: 'MX',
    quality_score: 0.880, on_time_delivery_rate: 0.910, defect_rate: 0.018,
  },
  {
    code: 'PROV-TEX-001', name: 'Textiles del Pacífico',
    contact_name: 'Roberto Medina', email: 'rmedina@textilespacifico.mx',
    phone: '664-456-7890',          city: 'Ensenada',
    state: 'Baja California',       country_code: 'MX',
    quality_score: 0.950, on_time_delivery_rate: 0.860, defect_rate: 0.012,
  },
  {
    code: 'PROV-INS-001', name: 'Insumos Generales MX',
    contact_name: 'Laura Flores',   email: 'lflores@insumosmx.com',
    phone: '664-321-6540',          city: 'Tijuana',
    state: 'Baja California',       country_code: 'MX',
    quality_score: 0.870, on_time_delivery_rate: 0.930, defect_rate: 0.030,
  },
  {
    code: 'PROV-CMP-001', name: 'Componentes para Mobiliario del Bajío',
    contact_name: 'Jorge Villalobos', email: 'jvillalobos@componentesbajio.mx',
    phone: '477-210-3344',          city: 'León',
    state: 'Guanajuato',            country_code: 'MX',
    quality_score: 0.840, on_time_delivery_rate: 0.780, defect_rate: 0.045,
  },
  {
    code: 'PROV-MET-002', name: 'Aceros y Perfiles de Mexicali',
    contact_name: 'Patricia Duarte', email: 'pduarte@acerosmexicali.mx',
    phone: '686-555-2020',          city: 'Mexicali',
    state: 'Baja California',       country_code: 'MX',
    quality_score: 0.900, on_time_delivery_rate: 0.940, defect_rate: 0.020,
  },
];

// Almacenes con capacidades distintas para mostrar diferentes estados de ocupación
const WAREHOUSES = [
  {
    code: 'ALM-TIJ',  name: 'Almacén Tijuana Principal', warehouse_type: 'MIXED',
    address: 'Blvd. Industrial 1450, Parque Industrial El Florido',
    city: 'Tijuana', state: 'Baja California', country_code: 'MX',
    total_capacity_m3: 800.00, usable_capacity_m3: 700.00,
    alert_threshold_pct: 80.00, critical_threshold_pct: 95.00,
    latitude: 32.4897, longitude: -116.9830,
  },
  {
    code: 'ALM-MTY',  name: 'Almacén Monterrey', warehouse_type: 'FINISHED_GOODS',
    address: 'Av. Constitución 2800, Parque Industrial Monterrey',
    city: 'Monterrey', state: 'Nuevo León', country_code: 'MX',
    total_capacity_m3: 500.00, usable_capacity_m3: 430.00,
    alert_threshold_pct: 80.00, critical_threshold_pct: 95.00,
    latitude: 25.6866, longitude: -100.3161,
  },
  {
    code: 'ALM-CDM',  name: 'Almacén CDMX', warehouse_type: 'FINISHED_GOODS',
    address: 'Calz. de la Viga 1800, Iztapalapa',
    city: 'Ciudad de México', state: 'CDMX', country_code: 'MX',
    total_capacity_m3: 350.00, usable_capacity_m3: 295.00,
    alert_threshold_pct: 75.00, critical_threshold_pct: 90.00,
    // CDMX tiene umbral más bajo por costo de espacio más alto
    latitude: 19.3984, longitude: -99.0870,
  },
];

// Clientes con distintos segmentos para análisis de demanda por segmento en ML
const CUSTOMERS = [
  { code: 'CLI-0001', name: 'Corporativo Banamex', email: 'compras@banamex.corp', phone: '55-5226-0000', segment: 'CORPORATE', city: 'Ciudad de México', country_code: 'MX' },
  { code: 'CLI-0002', name: 'Universidad Autónoma de BC', email: 'adquisiciones@uabc.edu.mx', phone: '664-682-1000', segment: 'CORPORATE', city: 'Tijuana', country_code: 'MX' },
  { code: 'CLI-0003', name: 'Servicios Administrativos TIJ', email: 'satij@gmail.com', phone: '664-555-1234', segment: 'CONSUMER', city: 'Tijuana', country_code: 'MX' },
  { code: 'CLI-0004', name: 'Distribuidora Noreste', email: 'ventas@distnoreste.mx', phone: '81-8000-1234', segment: 'DISTRIBUTOR', city: 'Monterrey', country_code: 'MX' },
  { code: 'CLI-0005', name: 'Home Office Solutions', email: 'info@homeofficesol.mx', phone: '55-4444-5678', segment: 'HOME_OFFICE', city: 'Ciudad de México', country_code: 'MX' },
  { code: 'CLI-0006', name: 'Grupo Industrial Samsung TJ', email: 'compras@gisamsung.mx', phone: '664-900-1100', segment: 'CORPORATE', city: 'Tijuana', country_code: 'MX' },
  { code: 'CLI-0007', name: 'Hospital Ángeles Tijuana', email: 'adquisiciones@hat.mx', phone: '664-635-1800', segment: 'CORPORATE', city: 'Tijuana', country_code: 'MX' },
  { code: 'CLI-0008', name: 'Oficinas Modernas de Baja', email: 'ventas@oficinasbaja.mx', phone: '664-210-4545', segment: 'DISTRIBUTOR', city: 'Tijuana', country_code: 'MX' },
  { code: 'CLI-0009', name: 'Despacho Contable Ríos y Asoc.', email: 'contacto@rioscontadores.mx', phone: '664-321-9876', segment: 'CONSUMER', city: 'Tijuana', country_code: 'MX' },
  { code: 'CLI-0010', name: 'Instituto Tecnológico de Tijuana', email: 'compras@tectijuana.edu.mx', phone: '664-607-8400', segment: 'CORPORATE', city: 'Tijuana', country_code: 'MX' },
  { code: 'CLI-0011', name: 'Coworking Frontera', email: 'admin@coworkingfrontera.mx', phone: '664-777-0102', segment: 'CONSUMER', city: 'Tijuana', country_code: 'MX' },
  { code: 'CLI-0012', name: 'Muebles y Equipos del Norte', email: 'pedidos@mueblesdelnorte.mx', phone: '81-8333-2020', segment: 'DISTRIBUTOR', city: 'Monterrey', country_code: 'MX' },
  { code: 'CLI-0013', name: 'Grupo Financiero Regio', email: 'compras@gfregio.mx', phone: '81-8150-7000', segment: 'CORPORATE', city: 'Monterrey', country_code: 'MX' },
  { code: 'CLI-0014', name: 'Universidad Regiomontana', email: 'adquisiciones@ur.edu.mx', phone: '81-8344-9091', segment: 'CORPORATE', city: 'Monterrey', country_code: 'MX' },
  { code: 'CLI-0015', name: 'Clínica Dental Sonrisa', email: 'admin@clinicasonrisa.mx', phone: '81-1234-5566', segment: 'CONSUMER', city: 'Monterrey', country_code: 'MX' },
  { code: 'CLI-0016', name: 'Despachos Jurídicos Garza', email: 'oficina@garzalegal.mx', phone: '81-8123-4400', segment: 'CONSUMER', city: 'Monterrey', country_code: 'MX' },
  { code: 'CLI-0017', name: 'Papelería y Mobiliario Central', email: 'compras@papeleriacentral.mx', phone: '55-5512-3030', segment: 'DISTRIBUTOR', city: 'Ciudad de México', country_code: 'MX' },
  { code: 'CLI-0018', name: 'Secretaría de Administración', email: 'recursos@sa.gob.mx', phone: '55-5000-1234', segment: 'CORPORATE', city: 'Ciudad de México', country_code: 'MX' },
  { code: 'CLI-0019', name: 'Startup Hub Reforma', email: 'ops@startuphub.mx', phone: '55-6789-1212', segment: 'HOME_OFFICE', city: 'Ciudad de México', country_code: 'MX' },
  { code: 'CLI-0020', name: 'Aseguradora Latinoamericana', email: 'compras@asegurala.mx', phone: '55-5340-2200', segment: 'CORPORATE', city: 'Ciudad de México', country_code: 'MX' },
  { code: 'CLI-0021', name: 'Colegio Americano del Pedregal', email: 'administracion@capedregal.mx', phone: '55-5568-7700', segment: 'CORPORATE', city: 'Ciudad de México', country_code: 'MX' },
  { code: 'CLI-0022', name: 'Mariana Esquivel (particular)', email: 'mesquivel@gmail.com', phone: '55-1122-3344', segment: 'HOME_OFFICE', city: 'Ciudad de México', country_code: 'MX' },
  { code: 'CLI-0023', name: 'Carlos Beltrán (particular)', email: 'cbeltran@hotmail.com', phone: '664-111-2233', segment: 'HOME_OFFICE', city: 'Tijuana', country_code: 'MX' },
  { code: 'CLI-0024', name: 'Arquitectura y Diseño Interior', email: 'proyectos@adiseno.mx', phone: '55-5272-9090', segment: 'CONSUMER', city: 'Ciudad de México', country_code: 'MX' },
];

// BOM — receta de fabricación
// Define qué materias primas y en qué cantidad necesita cada producto
// quantity_required es por UNA unidad del producto
// Estructura: [sku_producto, sku_material, cantidad, unidad]
const BOM_ITEMS = [
  // Silla Ejecutiva Mod-A
  ['SIL-EJE-001', 'MAT-MET-001', 2.0,   'PZA'],
  ['SIL-EJE-001', 'MAT-TEL-001', 0.026, 'RLL'],  // ~1.8 m2 de tela (rollo de 70 m2)
  ['SIL-EJE-001', 'MAT-TOR-001', 1.0,   'KIT'],
  ['SIL-EJE-001', 'MAT-MEC-001', 1.0,   'PZA'],
  ['SIL-EJE-001', 'MAT-ESP-001', 2.0,   'PZA'],  // asiento + respaldo
  ['SIL-EJE-001', 'MAT-RUE-001', 1.0,   'KIT'],
  // Silla Ergonómica
  ['SIL-ERG-002', 'MAT-MET-001', 2.5,   'PZA'],
  ['SIL-ERG-002', 'MAT-TEL-001', 0.034, 'RLL'],
  ['SIL-ERG-002', 'MAT-TOR-001', 1.0,   'KIT'],
  ['SIL-ERG-002', 'MAT-MEC-001', 1.0,   'PZA'],
  ['SIL-ERG-002', 'MAT-ESP-001', 3.0,   'PZA'],  // asiento + respaldo + soporte lumbar
  ['SIL-ERG-002', 'MAT-RUE-001', 1.0,   'KIT'],
  // Silla Visita
  ['SIL-VIS-003', 'MAT-MET-002', 1.5,   'PZA'],
  ['SIL-VIS-003', 'MAT-TEL-002', 0.018, 'RLL'],
  ['SIL-VIS-003', 'MAT-TOR-001', 1.0,   'KIT'],
  ['SIL-VIS-003', 'MAT-ESP-001', 1.0,   'PZA'],
  // Silla Estacionaria
  ['SIL-EST-004', 'MAT-MET-002', 1.0,   'PZA'],
  ['SIL-EST-004', 'MAT-TOR-001', 1.0,   'KIT'],
  ['SIL-EST-004', 'MAT-ESP-001', 1.0,   'PZA'],
  // Escritorio en L
  ['ESC-L-001',   'MAT-MDF-001', 4.0,  'PZA'],  // 4 tableros MDF
  ['ESC-L-001',   'MAT-MET-001', 3.0,  'PZA'],
  ['ESC-L-001',   'MAT-TOR-001', 2.0,  'KIT'],
  ['ESC-L-001',   'MAT-PIN-001', 0.5,  'SAC'],
  // Escritorio Recto
  ['ESC-REC-002', 'MAT-MDF-001', 2.5,  'PZA'],
  ['ESC-REC-002', 'MAT-MET-001', 2.0,  'PZA'],
  ['ESC-REC-002', 'MAT-TOR-001', 1.0,  'KIT'],
  ['ESC-REC-002', 'MAT-PIN-001', 0.3,  'SAC'],
  // Escritorio Esquinero
  ['ESC-ESQ-003', 'MAT-MDF-001', 3.5,  'PZA'],
  ['ESC-ESQ-003', 'MAT-MET-001', 2.5,  'PZA'],
  ['ESC-ESQ-003', 'MAT-TOR-001', 2.0,  'KIT'],
  ['ESC-ESQ-003', 'MAT-PIN-001', 0.4,  'SAC'],
  // Librero 5 niveles
  ['LIB-5N-001',  'MAT-MDF-001', 3.0,  'PZA'],
  ['LIB-5N-001',  'MAT-MET-001', 1.5,  'PZA'],
  ['LIB-5N-001',  'MAT-TOR-001', 1.0,  'KIT'],
  // Librero 3 niveles
  ['LIB-3N-002',  'MAT-MDF-001', 2.0,  'PZA'],
  ['LIB-3N-002',  'MAT-MET-001', 1.0,  'PZA'],
  ['LIB-3N-002',  'MAT-TOR-001', 1.0,  'KIT'],
  // Mesa de Reuniones
  ['MES-REU-001', 'MAT-MDF-002', 5.0,  'PZA'],  // MDF más grueso para resistencia
  ['MES-REU-001', 'MAT-MET-001', 4.0,  'PZA'],
  ['MES-REU-001', 'MAT-TOR-001', 3.0,  'KIT'],
  ['MES-REU-001', 'MAT-PIN-001', 0.8,  'SAC'],
  // Mesa Auxiliar
  ['MES-AUX-002', 'MAT-MDF-001', 1.0,  'PZA'],
  ['MES-AUX-002', 'MAT-MET-002', 1.5,  'PZA'],
  ['MES-AUX-002', 'MAT-TOR-001', 1.0,  'KIT'],
  // Mesa Centro
  ['MES-CEN-003', 'MAT-MDF-001', 1.5,  'PZA'],
  ['MES-CEN-003', 'MAT-MET-001', 2.0,  'PZA'],
  ['MES-CEN-003', 'MAT-TOR-001', 1.0,  'KIT'],
  // Archivero 2 cajones
  ['ARC-2C-001',  'MAT-MET-001', 2.0,  'PZA'],
  ['ARC-2C-001',  'MAT-TOR-001', 1.0,  'KIT'],
  ['ARC-2C-001',  'MAT-PIN-001', 0.4,  'SAC'],
  ['ARC-2C-001',  'MAT-COR-001', 2.0,  'KIT'],
  // Archivero 4 cajones
  ['ARC-4C-002',  'MAT-MET-001', 3.0,  'PZA'],
  ['ARC-4C-002',  'MAT-TOR-001', 2.0,  'KIT'],
  ['ARC-4C-002',  'MAT-PIN-001', 0.6,  'SAC'],
  ['ARC-4C-002',  'MAT-COR-001', 4.0,  'KIT'],
  // Archivero Lateral
  ['ARC-LAT-003', 'MAT-MET-001', 3.5,  'PZA'],
  ['ARC-LAT-003', 'MAT-MDF-002', 2.0,  'PZA'],
  ['ARC-LAT-003', 'MAT-TOR-001', 2.0,  'KIT'],
  ['ARC-LAT-003', 'MAT-PIN-001', 0.7,  'SAC'],
  ['ARC-LAT-003', 'MAT-COR-001', 3.0,  'KIT'],
];

// Qué proveedor surte qué material
// [sku_material, codigo_proveedor, es_preferido, costo_especifico]
const MATERIAL_SUPPLIER_LINKS = [
  ['MAT-MDF-001', 'PROV-MAD-001', true,  280.00],
  ['MAT-MDF-002', 'PROV-MAD-001', true,  375.00],
  ['MAT-MET-001', 'PROV-MET-001', true,  315.00],
  ['MAT-MET-002', 'PROV-MET-001', true,  285.00],
  ['MAT-TEL-001', 'PROV-TEX-001', true,  1750.00],
  ['MAT-TEL-002', 'PROV-TEX-001', true,  1750.00],
  ['MAT-TOR-001', 'PROV-INS-001', true,  82.00],
  ['MAT-PIN-001', 'PROV-INS-001', true,  610.00],
  ['MAT-MEC-001', 'PROV-CMP-001', true,  420.00],
  ['MAT-ESP-001', 'PROV-INS-001', true,  95.00],
  ['MAT-RUE-001', 'PROV-CMP-001', true,  75.00],
  ['MAT-COR-001', 'PROV-CMP-001', true,  240.00],
  // Proveedores alternativos (respaldo)
  ['MAT-MDF-001', 'PROV-INS-001', false, 295.00],
  ['MAT-MET-001', 'PROV-MET-002', false, 330.00],
  ['MAT-MET-002', 'PROV-MET-002', false, 300.00],
];

// ============================================================
// FUNCIONES DE INSERCIÓN
// ============================================================

const run = async () => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    console.log('🌱 Iniciando seed de datos maestros\n');

    // ----------------------------------------------------------
    // 1. CATEGORÍAS
    // ----------------------------------------------------------
    console.log('📁 Insertando categorías de productos...');
    const categoryIds = {}; // { 'Sillas': uuid, 'Escritorios': uuid, ... }

    for (const cat of CATEGORIES) {
      const result = await client.query(`
        INSERT INTO product_categories (category_id, name, description)
        VALUES (gen_random_uuid(), $1, $2)
        ON CONFLICT (name) DO UPDATE SET description = $2
        RETURNING category_id, name
      `, [cat.name, cat.description]);
      categoryIds[cat.name] = result.rows[0].category_id;
    }
    console.log(`   ✅ ${CATEGORIES.length} categorías insertadas`);

    // ----------------------------------------------------------
    // 2. PRODUCTOS
    // ----------------------------------------------------------
    console.log('📦 Insertando productos terminados...');
    const productIds = {}; // { 'SIL-EJE-001': uuid, ... }

    for (const prod of PRODUCTS) {
      const catId = categoryIds[prod.category];
      if (!catId) {
        console.warn(`   ⚠️  Categoría "${prod.category}" no encontrada para ${prod.sku}`);
        continue;
      }
      const result = await client.query(`
        INSERT INTO products (
          product_id, sku, name, category_id, unit_of_measure,
          standard_cost, list_price, weight_kg, volume_m3,
          reorder_point, reorder_quantity, lead_time_days
        ) VALUES (
          gen_random_uuid(), $1, $2, $3, $4,
          $5, $6, $7, $8, $9, $10, $11
        )
        ON CONFLICT (sku) DO UPDATE SET
          name = $2, list_price = $6, volume_m3 = $8,
          reorder_point = $9, updated_at = NOW()
        RETURNING product_id, sku
      `, [
        prod.sku, prod.name, catId, prod.unit_of_measure,
        prod.standard_cost, prod.list_price, prod.weight_kg, prod.volume_m3,
        prod.reorder_point, prod.reorder_quantity, prod.lead_time_days,
      ]);
      productIds[prod.sku] = result.rows[0].product_id;
    }
    console.log(`   ✅ ${PRODUCTS.length} productos insertados`);

    // ----------------------------------------------------------
    // 3. MATERIAS PRIMAS
    // ----------------------------------------------------------
    console.log('🔩 Insertando materias primas...');
    const materialIds = {}; // { 'MAT-MDF-001': uuid, ... }

    for (const mat of MATERIALS) {
      const result = await client.query(`
        INSERT INTO raw_materials (
          material_id, sku, name, description, unit_of_measure,
          unit_cost, reorder_point, reorder_quantity,
          lead_time_days, lead_time_variance, weight_kg, volume_m3
        ) VALUES (
          gen_random_uuid(), $1, $2, $3, $4,
          $5, $6, $7, $8, $9, $10, $11
        )
        ON CONFLICT (sku) DO UPDATE SET
          unit_cost = $5, reorder_point = $6, updated_at = NOW()
        RETURNING material_id, sku
      `, [
        mat.sku, mat.name, mat.description, mat.unit_of_measure,
        mat.unit_cost, mat.reorder_point, mat.reorder_quantity,
        mat.lead_time_days, mat.lead_time_variance, mat.weight_kg, mat.volume_m3,
      ]);
      materialIds[mat.sku] = result.rows[0].material_id;
    }
    console.log(`   ✅ ${MATERIALS.length} materias primas insertadas`);

    // ----------------------------------------------------------
    // 4. PROVEEDORES
    // ----------------------------------------------------------
    console.log('🏭 Insertando proveedores...');
    const supplierIds = {}; // { 'PROV-MAD-001': uuid, ... }

    for (const sup of SUPPLIERS) {
      const result = await client.query(`
        INSERT INTO suppliers (
          supplier_id, code, name, contact_name, email, phone,
          city, state, country_code,
          quality_score, on_time_delivery_rate, defect_rate
        ) VALUES (
          gen_random_uuid(), $1, $2, $3, $4, $5,
          $6, $7, $8, $9, $10, $11
        )
        ON CONFLICT (code) DO UPDATE SET
          quality_score = $9, on_time_delivery_rate = $10,
          defect_rate = $11, updated_at = NOW()
        RETURNING supplier_id, code
      `, [
        sup.code, sup.name, sup.contact_name, sup.email, sup.phone,
        sup.city, sup.state, sup.country_code,
        sup.quality_score, sup.on_time_delivery_rate, sup.defect_rate,
      ]);
      supplierIds[sup.code] = result.rows[0].supplier_id;
    }
    console.log(`   ✅ ${SUPPLIERS.length} proveedores insertados`);

    // ----------------------------------------------------------
    // 5. MATERIAL_SUPPLIERS (relación material ↔ proveedor)
    // ----------------------------------------------------------
    console.log('🔗 Vinculando materiales con proveedores...');
    let msCount = 0;

    for (const [matSku, supCode, isPreferred, unitCost] of MATERIAL_SUPPLIER_LINKS) {
      const materialId = materialIds[matSku];
      const supplierId = supplierIds[supCode];
      if (!materialId || !supplierId) continue;

      await client.query(`
        INSERT INTO material_suppliers (material_id, supplier_id, is_preferred, unit_cost)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (material_id, supplier_id) DO UPDATE SET
          is_preferred = $3, unit_cost = $4
      `, [materialId, supplierId, isPreferred, unitCost]);
      msCount++;
    }
    console.log(`   ✅ ${msCount} vínculos material-proveedor creados`);

    // ----------------------------------------------------------
    // 6. ALMACENES
    // ----------------------------------------------------------
    console.log('🏭 Insertando almacenes...');
    const warehouseIds = {}; // { 'ALM-TIJ': uuid, ... }

    for (const wh of WAREHOUSES) {
      const result = await client.query(`
        INSERT INTO warehouses (
          warehouse_id, code, name, address, city, state, country_code,
          total_capacity_m3, usable_capacity_m3,
          alert_threshold_pct, critical_threshold_pct,
          latitude, longitude, warehouse_type
        ) VALUES (
          gen_random_uuid(), $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11, $12, $13
        )
        ON CONFLICT (code) DO UPDATE SET
          alert_threshold_pct    = $9,
          critical_threshold_pct = $10,
          warehouse_type         = $13,
          updated_at             = NOW()
        RETURNING warehouse_id, code
      `, [
        wh.code, wh.name, wh.address, wh.city, wh.state, wh.country_code,
        wh.total_capacity_m3, wh.usable_capacity_m3,
        wh.alert_threshold_pct, wh.critical_threshold_pct,
        wh.latitude, wh.longitude, wh.warehouse_type,
      ]);
      warehouseIds[wh.code] = result.rows[0].warehouse_id;
    }
    console.log(`   ✅ ${WAREHOUSES.length} almacenes insertados`);

    // ----------------------------------------------------------
    // 7. BILL OF MATERIALS
    // ----------------------------------------------------------
    console.log('📋 Insertando BOM (recetas de fabricación)...');
    let bomCount = 0;
    let bomSkipped = 0;

    for (const [prodSku, matSku, qty, uom] of BOM_ITEMS) {
      const productId  = productIds[prodSku];
      const materialId = materialIds[matSku];

      if (!productId || !materialId) {
        bomSkipped++;
        continue; // SKU no encontrado — se omite sin romper la transacción
      }

      await client.query(`
        INSERT INTO bill_of_materials (
          bom_id, product_id, material_id, quantity_required, unit_of_measure
        ) VALUES (
          gen_random_uuid(), $1, $2, $3, $4
        )
        ON CONFLICT (product_id, material_id) DO UPDATE SET
          quantity_required = $3, unit_of_measure = $4
      `, [productId, materialId, qty, uom]);
      bomCount++;
    }
    console.log(`   ✅ ${bomCount} items BOM insertados`);
    if (bomSkipped > 0) {
      console.log(`   ⚠️  ${bomSkipped} items BOM omitidos (SKU no encontrado)`);
    }

    // ----------------------------------------------------------
    // 8. CLIENTES
    // ----------------------------------------------------------
    console.log('👤 Insertando clientes...');

    for (const cust of CUSTOMERS) {
      await client.query(`
        INSERT INTO customers (
          customer_id, code, name, email, phone,
          segment, city, country_code
        ) VALUES (
          gen_random_uuid(), $1, $2, $3, $4,
          $5, $6, $7
        )
        ON CONFLICT (code) DO NOTHING
      `, [
        cust.code, cust.name, cust.email, cust.phone,
        cust.segment, cust.city, cust.country_code,
      ]);
    }
    console.log(`   ✅ ${CUSTOMERS.length} clientes insertados`);

    // ----------------------------------------------------------
    // 9. STOCK INICIAL EN 0
    // Crea registros en inventory_stock para cada combinación
    // producto × almacén con stock = 0
    // Así los endpoints de stock devuelven datos estructurados
    // desde el inicio, aunque todo esté en 0
    // ----------------------------------------------------------
    console.log('📊 Inicializando registros de stock en 0...');
    let stockCount = 0;

    for (const prodSku of Object.keys(productIds)) {
      for (const whCode of Object.keys(warehouseIds)) {
        await client.query(`
          INSERT INTO inventory_stock (
            stock_id, product_id, warehouse_id,
            quantity_on_hand, quantity_reserved
          ) VALUES (
            gen_random_uuid(), $1, $2, 0, 0
          )
          ON CONFLICT (product_id, warehouse_id) DO NOTHING
        `, [productIds[prodSku], warehouseIds[whCode]]);
        stockCount++;
      }
    }
    console.log(`   ✅ ${stockCount} registros de stock inicializados`);

    // Stock inicial de materiales también en 0
    let matStockCount = 0;
    for (const matSku of Object.keys(materialIds)) {
      for (const whCode of Object.keys(warehouseIds)) {
        await client.query(`
          INSERT INTO material_stock (
            stock_id, material_id, warehouse_id,
            quantity_on_hand, quantity_reserved
          ) VALUES (
            gen_random_uuid(), $1, $2, 0, 0
          )
          ON CONFLICT (material_id, warehouse_id) DO NOTHING
        `, [materialIds[matSku], warehouseIds[whCode]]);
        matStockCount++;
      }
    }
    console.log(`   ✅ ${matStockCount} registros de stock de materiales inicializados`);

    await client.query('COMMIT');

    // ----------------------------------------------------------
    // RESUMEN FINAL
    // ----------------------------------------------------------
    console.log('\n✅ Seed completado exitosamente\n');
    console.log('📊 Resumen:');
    console.log(`   Categorías:      ${CATEGORIES.length}`);
    console.log(`   Productos:       ${PRODUCTS.length}`);
    console.log(`   Materias primas: ${MATERIALS.length}`);
    console.log(`   Proveedores:     ${SUPPLIERS.length}`);
    console.log(`   Almacenes:       ${WAREHOUSES.length}`);
    console.log(`   Clientes:        ${CUSTOMERS.length}`);
    console.log(`   Items BOM:       ${bomCount}`);
    console.log(`   Registros stock: ${stockCount + matStockCount}`);
    console.log('\n🔍 Verifica en Thunder Client:');
    console.log('   GET http://localhost:3000/api/products    → 15 productos');
    console.log('   GET http://localhost:3000/api/warehouses  → 3 almacenes');
    console.log('   GET http://localhost:3000/api/dashboard/kpis → total_products: 15');

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('\n❌ Error en el seed — ROLLBACK ejecutado');
    console.error('   Mensaje:', err.message);
    console.error('   Detalle:', err.detail || '');
    // Si el error es de FK, indica qué tabla falló
    if (err.code === '23503') {
      console.error('   → Error de FK: verifica que 00_auth.js se ejecutó primero');
    }
  } finally {
    client.release();
    await pool.end();
    console.log('\n🔌 Conexión a BD cerrada');
  }
};

run();