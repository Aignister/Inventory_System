-- ===================================================
--    GROUP 1 - CATALOGO DE PRODUCTOS Y MATERIALES    
-- ===================================================

CREATE TABLE IF NOT EXISTS product_categories (
    category_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_id               UUID REFERENCES product_categories(category_id), 
    name                    VARCHAR(100) NOT NULL,
    description             TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
    product_id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sku                     VARCHAR(50) NOT NULL UNIQUE,
    barcode                 VARCHAR(30) UNIQUE,
    name                    VARCHAR(200) NOT NULL,
    category_id             UUID NOT NULL REFERENCES product_categories(category_id),
    unit_of_measure         VARCHAR(20)  NOT NULL DEFAULT 'PZA',
    standard_cost           DECIMAL(12,4) NOT NULL DEFAULT 0,
    list_price              DECIMAL(12,4) NOT NULL DEFAULT 0,
    weight_kg               DECIMAL(8,3),
    volume_m3               DECIMAL(8,6),
    reorder_point           INTEGER NOT NULL DEFAULT 0,
    reorder_quantity        INTEGER NOT NULL DEFAULT 0,
    lead_time_days          INTEGER NOT NULL DEFAULT 0,
    manufacturing_date      DATE,
    discontinue_date        DATE,
    is_active               BOOLEAN NOT NULL DEFAULT TRUE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS raw_materials (
    material_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sku                     VARCHAR(50) NOT NULL UNIQUE,
    name                    VARCHAR(200)  NOT NULL,
    description             TEXT,
    unit_of_measure         VARCHAR(20)  NOT NULL DEFAULT 'PZA',
    unit_cost               DECIMAL(12,4) NOT NULL DEFAULT 0,
    reorder_point           INTEGER NOT NULL DEFAULT 0,
    reorder_quantity        INTEGER NOT NULL DEFAULT 0,
    lead_time_days          INTEGER NOT NULL DEFAULT 0,
    lead_time_variance      INTEGER NOT NULL DEFAULT 0,
    weight_kg               DECIMAL(8,3),
    volume_m3               DECIMAL(8,6),
    is_active               BOOLEAN NOT NULL DEFAULT TRUE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ===================================================
--         GROUP 2 - BILL OF MATERIALS (BOM)          
-- ===================================================

CREATE TABLE IF NOT EXISTS bill_of_materials (
    bom_id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id              UUID NOT NULL REFERENCES products(product_id),
    material_id             UUID NOT NULL REFERENCES raw_materials(material_id),
    quantity_required       DECIMAL(10,4) NOT NULL,
    unit_of_measure         VARCHAR(20) NOT NULL,
    notes                   TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(product_id, material_id)
);

-- ===================================================
--     GROUP 3 - PROVEEDORES Y ORDENES DE COMPRA      
-- ===================================================

CREATE TABLE IF NOT EXISTS suppliers (
    supplier_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code                    VARCHAR(20) NOT NULL UNIQUE,
    name                    VARCHAR(200) NOT NULL,
    contact_name            VARCHAR(100),
    email                   VARCHAR(150),
    phone                   VARCHAR(30),
    address                 TEXT,
    city                    VARCHAR(100),
    state                   VARCHAR(100),
    country_code            CHAR(2) NOT NULL DEFAULT 'MX',
    quality_score           DECIMAL(4,3),
    on_time_delivery_rate   DECIMAL(4,3),
    defect_rate             DECIMAL(4,3),
    is_active               BOOLEAN NOT NULL DEFAULT TRUE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS material_suppliers (
    material_id             UUID NOT NULL REFERENCES raw_materials(material_id),
    supplier_id             UUID NOT NULL REFERENCES suppliers(supplier_id),
    is_preferred            BOOLEAN NOT NULL DEFAULT FALSE,
    unit_cost               DECIMAL(12,4),
    lead_time_days          INTEGER,
    PRIMARY KEY (material_id, supplier_id)
);

CREATE TABLE IF NOT EXISTS purchase_orders (
    order_id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_number            VARCHAR(30) NOT NULL UNIQUE,
    supplier_id             UUID NOT NULL REFERENCES suppliers(supplier_id),
    status                  VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    origin                  VARCHAR(20) NOT NULL DEFAULT 'MANUAL',
    order_date              DATE NOT NULL DEFAULT CURRENT_DATE,
    expected_date           DATE,
    received_date           DATE,
    notes                   TEXT,
    total_amount            DECIMAL(14,2),
    created_by              UUID,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchase_order_lines (
    line_id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id                UUID NOT NULL REFERENCES purchase_orders(order_id),
    material_id             UUID NOT NULL REFERENCES raw_materials(material_id),
    quantity_ordered        DECIMAL(12,4) NOT NULL,
    quantity_received       DECIMAL(12,4) NOT NULL DEFAULT 0,
    unit_cost               DECIMAL(12,4) NOT NULL,
    total_cost              DECIMAL(14,2) GENERATED ALWAYS AS (quantity_ordered * unit_cost) STORED,
    UNIQUE(order_id, material_id)
);

-- ===================================================
--         GROUP 4 - ALMACENES E INVENTARIO           
-- ===================================================

CREATE TABLE IF NOT EXISTS warehouses (
    warehouse_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code                    VARCHAR(20) NOT NULL UNIQUE,
    name                    VARCHAR(100) NOT NULL,
    address                 TEXT,
    city                    VARCHAR(100),
    state                   VARCHAR(100),
    country_code            CHAR(2) NOT NULL DEFAULT 'MX',
    latitude                DECIMAL(10,8),
    longitude               DECIMAL(11,8),
    total_capacity_m3       DECIMAL(12,4) NOT NULL,
    usable_capacity_m3      DECIMAL(12,4),
    alert_threshold_pct     DECIMAL(5,2) NOT NULL DEFAULT 80.00,
    critical_threshold_pct  DECIMAL(5,2) NOT NULL DEFAULT 95.00,
    is_active               BOOLEAN NOT NULL DEFAULT TRUE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_stock (
    stock_id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id              UUID NOT NULL REFERENCES products(product_id),
    warehouse_id            UUID NOT NULL REFERENCES warehouses(warehouse_id),
    quantity_on_hand        DECIMAL(12,4) NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
    quantity_reserved       DECIMAL(12,4) NOT NULL DEFAULT 0,
    quantity_available      DECIMAL(12,4) GENERATED ALWAYS AS (quantity_on_hand - quantity_reserved) STORED,
    occupied_volume_m3      DECIMAL(14,6) GENERATED ALWAYS AS (quantity_on_hand * 0) STORED, -- se recalcula via un trigger utilizando producs.volume_m3
    last_entry_at           TIMESTAMPTZ,
    last_exit_at            TIMESTAMPTZ,
    last_updated            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(product_id, warehouse_id)
);

CREATE TABLE IF NOT EXISTS material_stock (
    stock_id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    material_id             UUID NOT NULL REFERENCES raw_materials(material_id),
    warehouse_id            UUID NOT NULL REFERENCES warehouses(warehouse_id),
    quantity_on_hand        quantity_on_hand DECIMAL(12,4) NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
    quantity_reserved       DECIMAL(12,4) NOT NULL DEFAULT 0,
    quantity_available      DECIMAL(12,4) GENERATED ALWAYS AS (quantity_on_hand - quantity_reserved) STORED,
    last_updated            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(material_id, warehouse_id)
);

-- ===================================================
--       GROUP 5 - MOVIMIENTOS DE INVENTARIO          
-- ===================================================

CREATE TABLE IF NOT EXISTS inventory_movements (
    movement_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id              UUID REFERENCES products(product_id),
    material_id             UUID REFERENCES raw_materials(material_id),
    category_id             UUID REFERENCES product_categories(category_id),
    warehouse_id            UUID NOT NULL REFERENCES warehouses(warehouse_id),
    warehouse_dest_id       UUID REFERENCES warehouses(warehouse_id),
    movement_type           VARCHAR(20) NOT NULL,
    quantity                DECIMAL(12,4) NOT NULL,
    unit_cost_at_time       DECIMAL(12,4),
    reference_type          VARCHAR(20),
    reference_id            UUID,
    moved_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    moved_by                UUID,
    notes                   TEXT,
    CONSTRAINT chk_item CHECK ((product_id IS NOT NULL AND material_id IS NULL) OR (product_id IS NULL AND material_id IS NOT NULL))
);

-- ===================================================
--   GROUP 5.5 - MOVIMIENTOS DE INVENTARIO (INDICES)  
-- ===================================================

CREATE INDEX idx_movements_product_date ON inventory_movements(product_id, moved_at DESC);

CREATE INDEX idx_movements_warehouse_date ON inventory_movements(warehouse_id, moved_at DESC);

CREATE INDEX idx_movements_type_date ON inventory_movements(movement_type, moved_at DESC);

CREATE UNIQUE INDEX uq_material_suppliers_preferred ON material_suppliers (material_id) WHERE is_preferred = true;

-- ===================================================
--      GROUP 6 - CLIENTES Y ORDENES DE VENTA         
-- ===================================================

CREATE TABLE IF NOT EXISTS customers (
    customer_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code                    VARCHAR(30) NOT NULL UNIQUE,
    name                    VARCHAR(200) NOT NULL,
    email                   VARCHAR(150),
    phone                   VARCHAR(30),
    segment                 VARCHAR(30) NOT NULL DEFAULT 'GENERAL',
    city                    VARCHAR(100),
    state                   VARCHAR(100),
    country_code            CHAR(2) NOT NULL DEFAULT 'MX',
    is_active               BOOLEAN NOT NULL DEFAULT TRUE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sales_orders (
    order_id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_number            VARCHAR(30) NOT NULL UNIQUE,
    customer_id             UUID NOT NULL REFERENCES customers(customer_id),
    status                  VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    channel                 VARCHAR(30) NOT NULL DEFAULT 'DIRECT',
    order_date              DATE NOT NULL DEFAULT CURRENT_DATE,
    promised_date           DATE,
    shipped_date            DATE,
    delivered_date          DATE,
    shipping_mode           VARCHAR(30),
    subtotal                DECIMAL(14,4) NOT NULL DEFAULT 0,
    discount_amount         DECIMAL(14,4) NOT NULL DEFAULT 0,
    total_amount            DECIMAL(14,4) NOT NULL DEFAULT 0,
    warehouse_id            UUID REFERENCES warehouses(warehouse_id),
    notes                   TEXT,
    created_by              UUID,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sales_order_lines (
    line_id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id                UUID NOT NULL REFERENCES sales_orders(order_id),
    product_id              UUID NOT NULL REFERENCES products(product_id),
    quantity_ordered        DECIMAL(12,4) NOT NULL,
    quantity_delivered      DECIMAL(12,4) NOT NULL DEFAULT 0,
    unit_price              DECIMAL(12,4) NOT NULL,
    discount_pct            DECIMAL(5,4) NOT NULL DEFAULT 0,
    line_total              DECIMAL(14,4) GENERATED ALWAYS AS (quantity_ordered * unit_price * (1 - discount_pct)) STORED,
    benefit_per_unit        DECIMAL(12,4),
    category_id             UUID REFERENCES product_categories(category_id),
    UNIQUE(order_id, product_id)
);

-- ===================================================
--  GROUP 6.6 - CLIENTES Y ORDENES DE VENTA (INDICES) 
-- ===================================================

CREATE INDEX idx_sales_orders_date ON sales_orders(order_date DESC, status);

CREATE INDEX idx_sales_lines_product ON sales_order_lines(product_id);

-- ===================================================
--     GROUP 7 - USUARIOS, ROLES Y PERMISOS (RBAC)    
-- ===================================================

CREATE TABLE IF NOT EXISTS roles (
    role_id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                    VARCHAR(50) NOT NULL UNIQUE,
    description             TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
    user_id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id                 UUID NOT NULL REFERENCES roles(role_id),
    email                   VARCHAR(150) NOT NULL UNIQUE,
    password_hash           VARCHAR(255) NOT NULL,
    first_name              VARCHAR(100) NOT NULL,
    last_name               VARCHAR(100) NOT NULL,
    warehouse_id            UUID REFERENCES warehouses(warehouse_id),
    is_active               BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at           TIMESTAMPTZ,
    password_reset_token    VARCHAR(255),
    password_reset_expires  TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ===================================================
-- GROUP 7.7 - USUARIOS, ROLES Y PERMISOS (CONSTRAINT)
-- ===================================================

ALTER TABLE purchase_orders ADD CONSTRAINT fk_po_user FOREIGN KEY (created_by) REFERENCES users(user_id);

ALTER TABLE inventory_movements ADD CONSTRAINT fk_mov_user FOREIGN KEY (moved_by) REFERENCES users(user_id);

ALTER TABLE sales_orders ADD CONSTRAINT fk_so_user FOREIGN KEY (created_by) REFERENCES users(user_id);

ALTER TABLE product_categories ADD CONSTRAINT uq_product_categories_name UNIQUE (name);

-- ===================================================
--          GROUP 8 - ALERTAS DEL SISTEMA             
-- ===================================================

CREATE TABLE IF NOT EXISTS alert_rules (
    rule_id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_by              UUID NOT NULL REFERENCES users(user_id),
    name                    VARCHAR(100) NOT NULL,
    description             TEXT,
    entity_type             VARCHAR(20) NOT NULL,
    entity_id               UUID,
    metric                  VARCHAR(50) NOT NULL,
    operator                VARCHAR(10) NOT NULL,
    threshold_value         DECIMAL(12,4) NOT NULL,
    is_active               BOOLEAN NOT NULL DEFAULT TRUE,
    notify_email            BOOLEAN NOT NULL DEFAULT FALSE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS system_alerts (
    alert_id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    alert_type              VARCHAR(20) NOT NULL,
    rule_id                 UUID REFERENCES alert_rules(rule_id),
    severity                VARCHAR(10) NOT NULL DEFAULT 'WARNING',
    entity_type             VARCHAR(20) NOT NULL,
    entity_id               UUID NOT NULL,
    warehouse_id            UUID REFERENCES warehouses(warehouse_id),
    title                   VARCHAR(200) NOT NULL,
    message                 TEXT NOT NULL,
    metric_value            DECIMAL(12,4),
    threshold_value         DECIMAL(12,4),
    status                  VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    acknowledged_by         UUID REFERENCES users(user_id),
    acknowledged_at         TIMESTAMPTZ,
    resolved_at             TIMESTAMPTZ,
    triggered_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ===================================================
--        GROUP 9 - MACHINE LEARNING E IA             
-- ===================================================

CREATE TABLE IF NOT EXISTS ml_model_runs (
    run_id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    model_version           VARCHAR(50) NOT NULL,
    model_type              VARCHAR(50) NOT NULL,
    training_data_from      DATE NOT NULL,
    training_data_to        DATE NOT NULL,
    mae                     DECIMAL(10,4),
    mape                    DECIMAL(8,4),
    rmse                    DECIMAL(10,4),
    r_squared               DECIMAL(6,4),
    status                  VARCHAR(20) NOT NULL DEFAULT 'RUNNING',
    error_message           TEXT,
    started_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at            TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS ml_predictions (
    prediction_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id                  UUID NOT NULL REFERENCES ml_model_runs(run_id),
    product_id              UUID NOT NULL REFERENCES products(product_id),
    period_start            DATE NOT NULL,
    period_end              DATE NOT NULL,
    predicted_demand        DECIMAL(12,4) NOT NULL,
    confidence_lower        DECIMAL(12,4),
    confidence_upper        DECIMAL(12,4),
    confidence_score        DECIMAL(5,4) NOT NULL,
    rotation_score          DECIMAL(5,4),
    seasonality_index       DECIMAL(8,4),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_recommendations (
    rec_id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id                  UUID REFERENCES ml_model_runs(run_id),
    rec_type                VARCHAR(30) NOT NULL,
    product_id              UUID REFERENCES products(product_id),
    material_id             UUID REFERENCES raw_materials(material_id),
    warehouse_id            UUID REFERENCES warehouses(warehouse_id),
    ml_data_snapshot        JSONB NOT NULL,
    ml_confidence           DECIMAL(5,4) NOT NULL,
    report_text             TEXT,
    report_generated_at     TIMESTAMPTZ,
    status                  VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    resolution_notes        TEXT,
    resolved_by             UUID REFERENCES users(user_id),
    resolved_at             TIMESTAMPTZ,
    expires_at              TIMESTAMPTZ,
    generated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ===================================================
--       GROUP 0.0 - VISTAS PARA DASHBOARD            
-- ===================================================

CREATE OR REPLACE VIEW v_warehouse_occupancy AS
    SELECT
        w.warehouse_id,
        w.code,
        w.name,
        w.total_capacity_m3,
        w.alert_threshold_pct,
        w.critical_threshold_pct,
        COALESCE(pv.vol, 0) + COALESCE(mv.vol, 0) AS occupied_volume_m3,
        CASE
            WHEN w.total_capacity_m3 > 0
                THEN ROUND((COALESCE(pv.vol, 0) + COALESCE(mv.vol, 0)) / w.total_capacity_m3 * 100, 2)
            ELSE 0
        END AS occupancy_pct,
        CASE
            WHEN (COALESCE(pv.vol, 0) + COALESCE(mv.vol, 0)) / NULLIF(w.total_capacity_m3, 0) * 100 >= w.critical_threshold_pct
                THEN 'CRITICAL'
            WHEN (COALESCE(pv.vol, 0) + COALESCE(mv.vol, 0)) / NULLIF(w.total_capacity_m3, 0) * 100 >= w.alert_threshold_pct
                THEN 'WARNING'
            ELSE 'OK'
        END AS status
    FROM warehouses w
    LEFT JOIN (
        SELECT s.warehouse_id, SUM(p.volume_m3 * s.quantity_on_hand) AS vol
        FROM inventory_stock s
        JOIN products p ON p.product_id = s.product_id
        GROUP BY s.warehouse_id
    ) pv ON pv.warehouse_id = w.warehouse_id
    LEFT JOIN (
        SELECT s.warehouse_id, SUM(r.volume_m3 * s.quantity_on_hand) AS vol
        FROM material_stock s
        JOIN raw_materials r ON r.material_id = s.material_id
        GROUP BY s.warehouse_id
    ) mv ON mv.warehouse_id = w.warehouse_id
    WHERE w.is_active = TRUE;

CREATE VIEW v_product_stock_summary AS
    SELECT p.product_id, p.sku, p.name, pc.name AS category, p.reorder_point, p.unit_of_measure,
        SUM(s.quantity_on_hand) AS total_stock,
        SUM(s.quantity_available) AS total_available,
        COUNT(DISTINCT s.warehouse_id) AS warehouses_count,
        EXTRACT(DAY FROM NOW() - MAX(s.last_exit_at)) AS days_since_last_exit,
        CASE
            WHEN SUM(s.quantity_on_hand) <= 0 THEN 'OUT_OF_STOCK'
            WHEN SUM(s.quantity_on_hand) <= p.reorder_point THEN 'LOW_STOCK'
            ELSE 'OK'
        END AS stock_status
    FROM products p
        JOIN product_categories pc ON pc.category_id = p.category_id
        LEFT JOIN inventory_stock s ON s.product_id = p.product_id
    WHERE p.is_active = TRUE
    GROUP BY p.product_id, p.sku, p.name, pc.name, p.reorder_point, p.unit_of_measure;

CREATE VIEW v_monthly_sales AS
    SELECT sol.product_id, DATE_TRUNC('month', so.order_date) AS month,
        SUM(sol.quantity_ordered)   AS total_ordered,
        SUM(sol.quantity_delivered) AS total_delivered,
        SUM(sol.line_total)         AS total_revenue,
        COUNT(DISTINCT so.order_id) AS order_count
    FROM sales_orders so
        JOIN sales_order_lines sol ON sol.order_id = so.order_id
    WHERE so.status = 'DELIVERED'
    GROUP BY sol.product_id, DATE_TRUNC('month', so.order_date) ORDER BY product_id, month;