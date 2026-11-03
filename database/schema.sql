-- ===================================================
--    GROUP 1 - CATALOGO DE PRODUCTOS Y MATERIALES    
-- ===================================================

CREATE TABLE IF NOT EXISTS product_categories (
    category_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_id               UUID REFERENCES product_categories(category_id), 
    name                    VARCHAR(100) NOT NULL,
    description             TEXT,
    is_active               BOOLEAN NOT NULL DEFAULT TRUE,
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
    volume_m3               DECIMAL(8,6) NOT NULL CHECK (volume_m3 > 0),
    reorder_point           INTEGER NOT NULL DEFAULT 0,
    reorder_quantity        INTEGER NOT NULL DEFAULT 0,
    lead_time_days          INTEGER NOT NULL DEFAULT 0,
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
    volume_m3               DECIMAL(8,6) NOT NULL CHECK (volume_m3 > 0),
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

CREATE SEQUENCE IF NOT EXISTS purchase_order_seq START 1;

CREATE TABLE IF NOT EXISTS purchase_orders (
    order_id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_number            VARCHAR(30) NOT NULL UNIQUE,
    supplier_id             UUID NOT NULL REFERENCES suppliers(supplier_id),
    status                  VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    origin                  VARCHAR(20) NOT NULL DEFAULT 'MANUAL',
    order_date              DATE NOT NULL DEFAULT CURRENT_DATE,
    expected_date           DATE,
    received_date           DATE,
    warehouse_id            UUID,                    -- almacen destino por defecto de las recepciones
    supplier_reference      VARCHAR(60),             -- cotizacion o folio del proveedor
    notes                   TEXT,
    subtotal                DECIMAL(14,2) NOT NULL DEFAULT 0,
    tax_rate                DECIMAL(5,4) NOT NULL DEFAULT 0.16,
    tax_amount              DECIMAL(14,2) NOT NULL DEFAULT 0,
    total_amount            DECIMAL(14,2) NOT NULL DEFAULT 0,
    cancelled_at            TIMESTAMPTZ,
    cancel_reason           TEXT,
    created_by              UUID,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_po_status CHECK (status IN ('DRAFT', 'ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED')),
    CONSTRAINT chk_po_origin CHECK (origin IN ('MANUAL', 'REORDER_ALERT', 'AI_RECOMMENDATION')),
    CONSTRAINT chk_po_tax    CHECK (tax_rate >= 0 AND tax_rate < 1)
);

CREATE TABLE IF NOT EXISTS purchase_order_lines (
    line_id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id                UUID NOT NULL REFERENCES purchase_orders(order_id),
    material_id             UUID NOT NULL REFERENCES raw_materials(material_id),
    quantity_ordered        DECIMAL(12,4) NOT NULL,
    quantity_received       DECIMAL(12,4) NOT NULL DEFAULT 0,
    unit_cost               DECIMAL(12,4) NOT NULL,
    total_cost              DECIMAL(14,2) GENERATED ALWAYS AS (quantity_ordered * unit_cost) STORED,
    UNIQUE(order_id, material_id),
    CONSTRAINT chk_pol_amounts CHECK (
        quantity_ordered > 0 AND unit_cost >= 0
        AND quantity_received >= 0 AND quantity_received <= quantity_ordered
    )
);

-- Recepciones (una orden puede recibirse en varias entregas); cada una genera entradas de inventario.
CREATE TABLE IF NOT EXISTS purchase_receipts (
    receipt_id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id                UUID NOT NULL REFERENCES purchase_orders(order_id),
    receipt_number          VARCHAR(40) NOT NULL UNIQUE,
    warehouse_id            UUID NOT NULL,
    supplier_document       VARCHAR(60),             -- factura o remision del proveedor
    received_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    received_by             UUID,
    notes                   TEXT
);

CREATE TABLE IF NOT EXISTS purchase_receipt_lines (
    receipt_id              UUID NOT NULL REFERENCES purchase_receipts(receipt_id),
    line_id                 UUID NOT NULL REFERENCES purchase_order_lines(line_id),
    quantity                DECIMAL(12,4) NOT NULL CHECK (quantity > 0),
    PRIMARY KEY (receipt_id, line_id)
);

CREATE INDEX IF NOT EXISTS idx_po_supplier_date ON purchase_orders(supplier_id, order_date DESC);
CREATE INDEX IF NOT EXISTS idx_po_status        ON purchase_orders(status, expected_date);
CREATE INDEX IF NOT EXISTS idx_pol_order        ON purchase_order_lines(order_id);
CREATE INDEX IF NOT EXISTS idx_receipts_order   ON purchase_receipts(order_id);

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
    warehouse_type          VARCHAR(20) NOT NULL DEFAULT 'MIXED',
    latitude                DECIMAL(10,8),
    longitude               DECIMAL(11,8),
    total_capacity_m3       DECIMAL(12,4) NOT NULL,
    usable_capacity_m3      DECIMAL(12,4),
    alert_threshold_pct     DECIMAL(5,2) NOT NULL DEFAULT 80.00,
    critical_threshold_pct  DECIMAL(5,2) NOT NULL DEFAULT 95.00,
    is_active               BOOLEAN NOT NULL DEFAULT TRUE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_wh_type       CHECK (warehouse_type IN ('RAW_MATERIAL', 'FINISHED_GOODS', 'MIXED')),
    CONSTRAINT chk_wh_capacity   CHECK (total_capacity_m3 > 0
                                        AND (usable_capacity_m3 IS NULL
                                             OR (usable_capacity_m3 > 0 AND usable_capacity_m3 <= total_capacity_m3))),
    CONSTRAINT chk_wh_thresholds CHECK (alert_threshold_pct > 0
                                        AND alert_threshold_pct < critical_threshold_pct
                                        AND critical_threshold_pct <= 100)
);

CREATE TABLE IF NOT EXISTS inventory_stock (
    stock_id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id              UUID NOT NULL REFERENCES products(product_id),
    warehouse_id            UUID NOT NULL REFERENCES warehouses(warehouse_id),
    quantity_on_hand        DECIMAL(12,4) NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
    quantity_reserved       DECIMAL(12,4) NOT NULL DEFAULT 0,
    quantity_available      DECIMAL(12,4) GENERATED ALWAYS AS (quantity_on_hand - quantity_reserved) STORED,
    last_entry_at           TIMESTAMPTZ,
    last_exit_at            TIMESTAMPTZ,
    last_updated            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_inv_reserved CHECK (quantity_reserved >= 0 AND quantity_reserved <= quantity_on_hand),
    UNIQUE(product_id, warehouse_id)
);

CREATE TABLE IF NOT EXISTS material_stock (
    stock_id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    material_id             UUID NOT NULL REFERENCES raw_materials(material_id),
    warehouse_id            UUID NOT NULL REFERENCES warehouses(warehouse_id),
    quantity_on_hand        DECIMAL(12,4) NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
    quantity_reserved       DECIMAL(12,4) NOT NULL DEFAULT 0,
    quantity_available      DECIMAL(12,4) GENERATED ALWAYS AS (quantity_on_hand - quantity_reserved) STORED,
    last_updated            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_mat_reserved CHECK (quantity_reserved >= 0 AND quantity_reserved <= quantity_on_hand),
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
    reason_code             VARCHAR(20),
    quantity                DECIMAL(12,4) NOT NULL CHECK (quantity > 0),
    balance_after           DECIMAL(12,4),   -- stock en warehouse_id tras el movimiento
    balance_after_dest      DECIMAL(12,4),   -- solo TRANSFER: stock en warehouse_dest_id tras el movimiento
    unit_cost_at_time       DECIMAL(12,4),
    reference_type          VARCHAR(20),
    reference_id            UUID,
    document_number         VARCHAR(50),     -- folio externo: factura, remision, nota (opcional)
    moved_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    moved_by                UUID,
    notes                   TEXT,
    CONSTRAINT chk_item CHECK ((product_id IS NOT NULL AND material_id IS NULL) OR (product_id IS NULL AND material_id IS NOT NULL)),
    CONSTRAINT chk_movement_type CHECK (movement_type IN (
        'RECEIPT', 'ISSUE', 'TRANSFER', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'RETURN_CUSTOMER', 'RETURN_SUPPLIER'
    )),
    CONSTRAINT chk_movement_reason CHECK (reason_code IS NULL OR reason_code IN (
        'COUNT_CORRECTION', 'DAMAGED', 'EXPIRED', 'LOST', 'SCRAP', 'FOUND', 'INTERNAL_USE', 'SAMPLE', 'CUSTOMER_REQUEST', 'OTHER'
    )),
    CONSTRAINT chk_movement_reference CHECK (reference_type IS NULL OR reference_type IN (
        'MANUAL', 'SALE', 'PRODUCTION', 'PURCHASE', 'TRANSFER'
    )),
    CONSTRAINT chk_movement_transfer CHECK (
        (movement_type = 'TRANSFER' AND warehouse_dest_id IS NOT NULL AND warehouse_dest_id <> warehouse_id)
        OR (movement_type <> 'TRANSFER' AND warehouse_dest_id IS NULL)
    ),
    CONSTRAINT chk_movement_adjustment_reason CHECK (
        movement_type NOT IN ('ADJUSTMENT_IN', 'ADJUSTMENT_OUT') OR reason_code IS NOT NULL
    ),
    CONSTRAINT chk_movement_return_item CHECK (
        (movement_type <> 'RETURN_CUSTOMER' OR product_id  IS NOT NULL) AND
        (movement_type <> 'RETURN_SUPPLIER' OR material_id IS NOT NULL)
    )
);

-- ===================================================
--   GROUP 5.5 - MOVIMIENTOS DE INVENTARIO (INDICES)  
-- ===================================================

CREATE INDEX idx_movements_product_date ON inventory_movements(product_id, moved_at DESC);

CREATE INDEX idx_movements_material_date ON inventory_movements(material_id, moved_at DESC);

CREATE INDEX idx_movements_warehouse_date ON inventory_movements(warehouse_id, moved_at DESC);

CREATE INDEX idx_movements_type_date ON inventory_movements(movement_type, moved_at DESC);

CREATE INDEX idx_movements_moved_at ON inventory_movements(moved_at DESC);

CREATE INDEX idx_movements_reference ON inventory_movements(reference_id) WHERE reference_id IS NOT NULL;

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

CREATE SEQUENCE IF NOT EXISTS sales_order_seq START 1;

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
    tax_rate                DECIMAL(5,4) NOT NULL DEFAULT 0.16,   -- IVA
    tax_amount              DECIMAL(14,4) NOT NULL DEFAULT 0,
    total_amount            DECIMAL(14,4) NOT NULL DEFAULT 0,
    warehouse_id            UUID REFERENCES warehouses(warehouse_id),
    cancelled_at            TIMESTAMPTZ,
    cancel_reason           TEXT,
    notes                   TEXT,
    created_by              UUID,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_so_status CHECK (status IN ('DRAFT', 'CONFIRMED', 'PARTIALLY_SHIPPED', 'SHIPPED', 'DELIVERED', 'CANCELLED')),
    CONSTRAINT chk_so_tax CHECK (tax_rate >= 0 AND tax_rate < 1)
);

CREATE TABLE IF NOT EXISTS sales_order_lines (
    line_id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id                UUID NOT NULL REFERENCES sales_orders(order_id),
    product_id              UUID NOT NULL REFERENCES products(product_id),
    quantity_ordered        DECIMAL(12,4) NOT NULL,
    quantity_delivered      DECIMAL(12,4) NOT NULL DEFAULT 0,   -- cantidad ya enviada
    quantity_returned       DECIMAL(12,4) NOT NULL DEFAULT 0,
    unit_price              DECIMAL(12,4) NOT NULL,
    discount_pct            DECIMAL(5,4) NOT NULL DEFAULT 0,
    line_total              DECIMAL(14,4) GENERATED ALWAYS AS (quantity_ordered * unit_price * (1 - discount_pct)) STORED,
    benefit_per_unit        DECIMAL(12,4),
    category_id             UUID REFERENCES product_categories(category_id),
    UNIQUE(order_id, product_id),
    CONSTRAINT chk_sol_amounts CHECK (
        quantity_ordered > 0 AND unit_price >= 0 AND discount_pct >= 0 AND discount_pct < 1
        AND quantity_delivered >= 0 AND quantity_delivered <= quantity_ordered
        AND quantity_returned >= 0 AND quantity_returned <= quantity_delivered
    )
);

-- Envios (un pedido puede surtirse en varios) y devoluciones de cliente, ligados a la orden.
CREATE TABLE IF NOT EXISTS sales_shipments (
    shipment_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id                UUID NOT NULL REFERENCES sales_orders(order_id),
    shipment_number         VARCHAR(40) NOT NULL UNIQUE,
    shipped_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    shipped_by              UUID,
    notes                   TEXT
);

CREATE TABLE IF NOT EXISTS sales_shipment_lines (
    shipment_id             UUID NOT NULL REFERENCES sales_shipments(shipment_id),
    line_id                 UUID NOT NULL REFERENCES sales_order_lines(line_id),
    quantity                DECIMAL(12,4) NOT NULL CHECK (quantity > 0),
    PRIMARY KEY (shipment_id, line_id)
);

CREATE TABLE IF NOT EXISTS sales_returns (
    return_id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id                UUID NOT NULL REFERENCES sales_orders(order_id),
    return_number           VARCHAR(40) NOT NULL UNIQUE,
    reason_code             VARCHAR(20) NOT NULL,
    returned_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    returned_by             UUID,
    notes                   TEXT
);

CREATE TABLE IF NOT EXISTS sales_return_lines (
    return_id               UUID NOT NULL REFERENCES sales_returns(return_id),
    line_id                 UUID NOT NULL REFERENCES sales_order_lines(line_id),
    quantity                DECIMAL(12,4) NOT NULL CHECK (quantity > 0),
    PRIMARY KEY (return_id, line_id)
);

CREATE INDEX IF NOT EXISTS idx_sales_lines_order     ON sales_order_lines(order_id);
CREATE INDEX IF NOT EXISTS idx_sales_shipments_order ON sales_shipments(order_id);
CREATE INDEX IF NOT EXISTS idx_sales_returns_order   ON sales_returns(order_id);
CREATE INDEX IF NOT EXISTS idx_sales_orders_customer ON sales_orders(customer_id);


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
    must_change_password    BOOLEAN NOT NULL DEFAULT FALSE,   -- contrasena temporal: se cambia en el primer acceso
    token_version           INTEGER NOT NULL DEFAULT 0,       -- al subirlo se invalidan las sesiones abiertas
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

ALTER TABLE purchase_orders ADD CONSTRAINT fk_po_warehouse FOREIGN KEY (warehouse_id) REFERENCES warehouses(warehouse_id);

ALTER TABLE purchase_receipts ADD CONSTRAINT fk_receipt_warehouse FOREIGN KEY (warehouse_id) REFERENCES warehouses(warehouse_id);

ALTER TABLE purchase_receipts ADD CONSTRAINT fk_receipt_user FOREIGN KEY (received_by) REFERENCES users(user_id);

ALTER TABLE inventory_movements ADD CONSTRAINT fk_mov_user FOREIGN KEY (moved_by) REFERENCES users(user_id);

ALTER TABLE sales_orders ADD CONSTRAINT fk_so_user FOREIGN KEY (created_by) REFERENCES users(user_id);

ALTER TABLE sales_shipments ADD CONSTRAINT fk_ship_user FOREIGN KEY (shipped_by) REFERENCES users(user_id);

ALTER TABLE sales_returns ADD CONSTRAINT fk_return_user FOREIGN KEY (returned_by) REFERENCES users(user_id);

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
    severity                VARCHAR(10) NOT NULL DEFAULT 'WARNING',
    is_active               BOOLEAN NOT NULL DEFAULT TRUE,
    notify_email            BOOLEAN NOT NULL DEFAULT FALSE,   -- reservado: aun no hay envio de correos
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_rule_entity   CHECK (entity_type IN ('WAREHOUSE', 'PRODUCT', 'MATERIAL')),
    CONSTRAINT chk_rule_operator CHECK (operator IN ('>', '>=', '<', '<=', '=')),
    CONSTRAINT chk_rule_severity CHECK (severity IN ('INFO', 'WARNING', 'CRITICAL'))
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
    triggered_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    entity_label            VARCHAR(250),                      -- SKU/nombre al momento de generarla
    details                 JSONB NOT NULL DEFAULT '{}'::jsonb, -- datos para la accion sugerida (reorden, proveedor...)
    dedupe_key              VARCHAR(160),                      -- identifica la condicion: evita alertas duplicadas
    CONSTRAINT chk_alert_type     CHECK (alert_type IN ('WAREHOUSE_FULL', 'OUT_OF_STOCK', 'LOW_STOCK', 'OVERSTOCK', 'SLOW_MOVING', 'ORDER_LATE', 'PURCHASE_LATE', 'CUSTOM',
                                                        'STOCKOUT_RISK', 'REORDER_REVIEW')),
    CONSTRAINT chk_alert_severity CHECK (severity IN ('INFO', 'WARNING', 'CRITICAL')),
    CONSTRAINT chk_alert_status   CHECK (status IN ('PENDING', 'ACKNOWLEDGED', 'RESOLVED')),
    CONSTRAINT chk_alert_entity   CHECK (entity_type IN ('WAREHOUSE', 'PRODUCT', 'MATERIAL', 'SALES_ORDER', 'PURCHASE_ORDER'))
);

-- Una sola alerta abierta por condicion; el motor la crea, la actualiza y la resuelve sola.
CREATE UNIQUE INDEX IF NOT EXISTS uq_alert_open ON system_alerts(dedupe_key) WHERE dedupe_key IS NOT NULL AND status IN ('PENDING', 'ACKNOWLEDGED');

CREATE INDEX IF NOT EXISTS idx_alerts_status_date ON system_alerts(status, triggered_at DESC);

-- ===================================================
--        GROUP 8.5 - BITACORA DE CAMBIOS (AUDIT)
-- ===================================================

-- Historial de cambios de cualquier entidad. entity_id NO tiene llave foranea
-- a proposito: la bitacora debe sobrevivir al borrado de la entidad, y
-- entity_label guarda el nombre/SKU de ese momento.
CREATE TABLE IF NOT EXISTS audit_log (
    log_id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type             VARCHAR(30) NOT NULL,
    entity_id               UUID NOT NULL,
    entity_label            VARCHAR(250),
    action                  VARCHAR(20) NOT NULL,
    changes                 JSONB NOT NULL DEFAULT '{}'::jsonb,
    changed_by              UUID REFERENCES users(user_id),
    changed_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_audit_entity CHECK (entity_type IN (
        'PRODUCT', 'CATEGORY', 'MATERIAL', 'WAREHOUSE', 'SUPPLIER', 'CUSTOMER', 'SALES_ORDER', 'ALERT_RULE', 'PURCHASE_ORDER', 'USER'
    )),
    CONSTRAINT chk_audit_action CHECK (action IN (
        'CREATE', 'UPDATE', 'DEACTIVATE', 'REACTIVATE', 'DELETE'
    ))
);

CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log(entity_type, entity_id, changed_at DESC);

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
    completed_at            TIMESTAMPTZ,
    scope                   VARCHAR(30) NOT NULL DEFAULT 'DEMAND',
    horizon_days            INTEGER,
    baseline_mae            DECIMAL(10,4),
    wape                    DECIMAL(8,4),
    n_samples               INTEGER,
    params                  JSONB,
    feature_importance      JSONB
);

CREATE TABLE IF NOT EXISTS ml_predictions (
    prediction_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id                  UUID NOT NULL REFERENCES ml_model_runs(run_id),
    product_id              UUID REFERENCES products(product_id),
    period_start            DATE NOT NULL,
    period_end              DATE NOT NULL,
    predicted_demand        DECIMAL(12,4) NOT NULL,
    confidence_lower        DECIMAL(12,4),
    confidence_upper        DECIMAL(12,4),
    confidence_score        DECIMAL(5,4) NOT NULL,
    rotation_score          DECIMAL(5,4),
    seasonality_index       DECIMAL(8,4),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    material_id             UUID REFERENCES raw_materials(material_id),
    horizon_days            INTEGER,
    actual_demand           DECIMAL(12,4),   -- se completa al vencer el periodo (backtesting en vivo)
    CONSTRAINT chk_pred_item CHECK ((product_id IS NOT NULL AND material_id IS NULL) OR (product_id IS NULL AND material_id IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_predictions_run ON ml_predictions (run_id);

-- Indicadores por producto/material que calcula el pipeline de ML (consumidos por alertas y reportes de IA).
CREATE TABLE IF NOT EXISTS ml_insights (
    insight_id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id                  UUID NOT NULL REFERENCES ml_model_runs(run_id),
    product_id              UUID REFERENCES products(product_id),
    material_id             UUID REFERENCES raw_materials(material_id),
    as_of_date              DATE NOT NULL,
    avg_daily_demand        DECIMAL(12,4) NOT NULL,       -- pronóstico próximo mes / 30
    demand_cv               DECIMAL(8,4),                 -- variabilidad histórica (desv. / media)
    stock_available         DECIMAL(12,4) NOT NULL,
    days_of_cover           DECIMAL(10,2),                -- días que alcanza el stock al ritmo pronosticado
    lead_time_days          INTEGER,
    stockout_risk           DECIMAL(5,4),                 -- prob. de quedarse sin stock durante el tiempo de entrega
    overstock_risk          DECIMAL(5,4),
    abc_class               CHAR(1),                      -- A: ~80% del valor, B: siguiente 15%, C: resto
    xyz_class               CHAR(1),                      -- X: estable, Y: variable, Z: errática
    days_idle               INTEGER,
    suggested_safety_stock  DECIMAL(12,4),
    suggested_reorder_point DECIMAL(12,4),
    current_reorder_point   DECIMAL(12,4),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_insight_item CHECK ((product_id IS NOT NULL AND material_id IS NULL) OR (product_id IS NULL AND material_id IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_insights_run ON ml_insights (run_id);

-- Foto diaria del inventario (historial para entrenar modelos y reconstruir el stock de cualquier fecha).
CREATE TABLE IF NOT EXISTS stock_snapshots (
    snapshot_date           DATE NOT NULL,
    warehouse_id            UUID NOT NULL REFERENCES warehouses(warehouse_id),
    product_id              UUID REFERENCES products(product_id),
    material_id             UUID REFERENCES raw_materials(material_id),
    quantity_on_hand        DECIMAL(12,4) NOT NULL,
    quantity_reserved       DECIMAL(12,4) NOT NULL DEFAULT 0,
    CONSTRAINT chk_snapshot_item CHECK ((product_id IS NOT NULL AND material_id IS NULL) OR (product_id IS NULL AND material_id IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_snapshot_product  ON stock_snapshots (snapshot_date, warehouse_id, product_id)  WHERE product_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_snapshot_material ON stock_snapshots (snapshot_date, warehouse_id, material_id) WHERE material_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_snapshots_date ON stock_snapshots (snapshot_date DESC);

-- Feriados y eventos comerciales de México (variables explicativas de la demanda).
CREATE TABLE IF NOT EXISTS calendar_days (
    day                     DATE PRIMARY KEY,
    is_holiday              BOOLEAN NOT NULL DEFAULT FALSE,
    holiday_name            VARCHAR(80),
    event_name              VARCHAR(40)      -- BUEN_FIN, HOT_SALE, REGRESO_A_CLASES, SEMANA_SANTA, FIN_DE_ANO
);

-- Cada generación de recomendaciones (IA generativa o plantilla), con tokens y costo estimado.
CREATE TABLE IF NOT EXISTS ai_generation_runs (
    generation_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    status                  VARCHAR(12) NOT NULL DEFAULT 'RUNNING',
    mode                    VARCHAR(10) NOT NULL,               -- AI: redactado por el modelo; TEMPLATE: texto fijo (sin clave o si la API falla)
    trigger                 VARCHAR(12) NOT NULL DEFAULT 'MANUAL',
    requested_by            UUID REFERENCES users(user_id),
    ml_run_id               UUID REFERENCES ml_model_runs(run_id),
    model                   VARCHAR(60),
    started_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at             TIMESTAMPTZ,
    n_candidates            INTEGER NOT NULL DEFAULT 0,
    n_recommendations       INTEGER NOT NULL DEFAULT 0,
    input_tokens            INTEGER NOT NULL DEFAULT 0,
    output_tokens           INTEGER NOT NULL DEFAULT 0,
    cost_usd                DECIMAL(10,6) NOT NULL DEFAULT 0,   -- estimado con la tabla de precios de constants/ai.js
    summary_text            TEXT,                               -- resumen ejecutivo de la generación
    error                   TEXT,
    CONSTRAINT chk_aigen_status  CHECK (status IN ('RUNNING', 'COMPLETED', 'FAILED')),
    CONSTRAINT chk_aigen_mode    CHECK (mode IN ('AI', 'TEMPLATE')),
    CONSTRAINT chk_aigen_trigger CHECK (trigger IN ('MANUAL', 'SCHEDULED'))
);
CREATE INDEX IF NOT EXISTS idx_aigen_started ON ai_generation_runs (started_at DESC);

-- La acción (cantidades, proveedor, nuevo punto de reorden) la calcula el sistema; la IA solo redacta y prioriza.
CREATE TABLE IF NOT EXISTS ai_recommendations (
    rec_id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    generation_id           UUID REFERENCES ai_generation_runs(generation_id),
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
    generated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    title                   VARCHAR(200),
    priority                VARCHAR(10) NOT NULL DEFAULT 'MEDIUM',
    action                  JSONB NOT NULL DEFAULT '{}'::jsonb,
    dedupe_key              VARCHAR(160),                      -- tipo + producto/material: una sola pendiente por situación
    outcome                 JSONB,                             -- qué se ejecutó al aceptarla (orden creada, punto de reorden, producción)
    CONSTRAINT chk_rec_type     CHECK (rec_type IN ('PURCHASE', 'PRODUCTION', 'ADJUST_REORDER_POINT', 'REDUCE_STOCK')),
    CONSTRAINT chk_rec_status   CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'IGNORED', 'EXPIRED')),
    CONSTRAINT chk_rec_priority CHECK (priority IN ('HIGH', 'MEDIUM', 'LOW'))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_rec_pending ON ai_recommendations (dedupe_key) WHERE dedupe_key IS NOT NULL AND status = 'PENDING';
CREATE INDEX IF NOT EXISTS idx_rec_status_date ON ai_recommendations (status, generated_at DESC);

-- ===================================================
--       GROUP 0.0 - VISTAS PARA DASHBOARD            
-- ===================================================

-- La ocupación se calcula contra la capacidad útil (usable_capacity_m3);
-- si no está definida se usa la capacidad total.
CREATE OR REPLACE VIEW v_warehouse_occupancy AS
    SELECT
        w.warehouse_id,
        w.code,
        w.name,
        w.total_capacity_m3,
        w.usable_capacity_m3,
        COALESCE(w.usable_capacity_m3, w.total_capacity_m3) AS capacity_m3,
        w.alert_threshold_pct,
        w.critical_threshold_pct,
        COALESCE(pv.vol, 0) AS product_volume_m3,
        COALESCE(mv.vol, 0) AS material_volume_m3,
        COALESCE(pv.vol, 0) + COALESCE(mv.vol, 0) AS occupied_volume_m3,
        ROUND((COALESCE(pv.vol, 0) + COALESCE(mv.vol, 0))
              / COALESCE(w.usable_capacity_m3, w.total_capacity_m3) * 100, 2) AS occupancy_pct,
        CASE
            WHEN (COALESCE(pv.vol, 0) + COALESCE(mv.vol, 0))
                 / COALESCE(w.usable_capacity_m3, w.total_capacity_m3) * 100 >= w.critical_threshold_pct
                THEN 'CRITICAL'
            WHEN (COALESCE(pv.vol, 0) + COALESCE(mv.vol, 0))
                 / COALESCE(w.usable_capacity_m3, w.total_capacity_m3) * 100 >= w.alert_threshold_pct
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

-- is_overstock: existencia mayor a punto de reorden + 2 x cantidad de reorden
--   (solo si el producto define cantidad de reorden). Es una regla simple que el ML refinara.
-- days_idle: dias desde la ultima salida o, si nunca ha salido, desde la ultima entrada.
CREATE OR REPLACE VIEW v_product_stock_summary AS
    SELECT p.product_id, p.sku, p.name, pc.name AS category, p.reorder_point, p.unit_of_measure,
        COALESCE(SUM(s.quantity_on_hand), 0)  AS total_stock,
        COALESCE(SUM(s.quantity_available), 0) AS total_available,
        COUNT(DISTINCT s.warehouse_id) FILTER (WHERE s.quantity_on_hand > 0) AS warehouses_count,
        EXTRACT(DAY FROM NOW() - MAX(s.last_exit_at)) AS days_since_last_exit,
        CASE
            WHEN COALESCE(SUM(s.quantity_on_hand), 0) <= 0 THEN 'OUT_OF_STOCK'
            WHEN COALESCE(SUM(s.quantity_available), 0) <= p.reorder_point THEN 'LOW_STOCK'
            ELSE 'OK'
        END AS stock_status,
        (p.reorder_quantity > 0
            AND COALESCE(SUM(s.quantity_on_hand), 0) > p.reorder_point + 2 * p.reorder_quantity) AS is_overstock,
        EXTRACT(DAY FROM NOW() - COALESCE(MAX(s.last_exit_at), MAX(s.last_entry_at))) AS days_idle
    FROM products p
        JOIN product_categories pc ON pc.category_id = p.category_id
        LEFT JOIN inventory_stock s ON s.product_id = p.product_id
    WHERE p.is_active = TRUE
    GROUP BY p.product_id, p.sku, p.name, pc.name, p.reorder_point, p.unit_of_measure;

-- Demanda real: cuenta lo ya enviado (parcial o total) en el mes del primer envio,
-- no solo lo entregado; asi el ML no ve la demanda con semanas de retraso.
CREATE OR REPLACE VIEW v_monthly_sales AS
    SELECT sol.product_id, DATE_TRUNC('month', COALESCE(so.shipped_date, so.order_date)) AS month,
        SUM(sol.quantity_ordered)   AS total_ordered,
        SUM(sol.quantity_delivered) AS total_delivered,
        SUM(sol.quantity_delivered * sol.unit_price * (1 - sol.discount_pct)) AS total_revenue,
        COUNT(DISTINCT so.order_id) AS order_count,
        SUM(sol.quantity_returned)  AS total_returned
    FROM sales_orders so
        JOIN sales_order_lines sol ON sol.order_id = so.order_id
    WHERE so.status IN ('PARTIALLY_SHIPPED', 'SHIPPED', 'DELIVERED')
    GROUP BY sol.product_id, DATE_TRUNC('month', COALESCE(so.shipped_date, so.order_date)) ORDER BY product_id, month;
