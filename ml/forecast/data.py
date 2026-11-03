import pandas as pd

from .db import read_df


def load_products(conn) -> pd.DataFrame:
    return read_df(conn, """
        SELECT p.product_id::text AS product_id, p.sku, p.name, pc.name AS category, p.lead_time_days,
               p.reorder_point::float8 AS reorder_point, p.list_price::float8 AS list_price, p.standard_cost::float8 AS standard_cost
        FROM products p JOIN product_categories pc ON pc.category_id = p.category_id
        WHERE p.is_active ORDER BY p.sku""")


def load_materials(conn) -> pd.DataFrame:
    return read_df(conn, """
        SELECT m.material_id::text AS material_id, m.sku, m.name, m.unit_of_measure,
               m.reorder_point::float8 AS reorder_point, m.unit_cost::float8 AS unit_cost,
               COALESCE(pref.lead_time_days, m.lead_time_days) AS lead_time_days, m.lead_time_variance
        FROM raw_materials m
        LEFT JOIN LATERAL (
            SELECT ms.lead_time_days FROM material_suppliers ms WHERE ms.material_id = m.material_id AND ms.is_preferred LIMIT 1
        ) pref ON true
        WHERE m.is_active ORDER BY m.sku""")


def load_bom(conn) -> pd.DataFrame:
    return read_df(conn, """
        SELECT product_id::text AS product_id, material_id::text AS material_id, quantity_required::float8 AS qty
        FROM bill_of_materials""")


def load_demand(conn) -> pd.DataFrame:
    return read_df(conn, """
        SELECT l.product_id::text AS product_id, o.order_date AS day, SUM(l.quantity_ordered)::float8 AS qty
        FROM sales_order_lines l JOIN sales_orders o ON o.order_id = l.order_id
        GROUP BY 1, 2""")


def load_material_consumption(conn) -> pd.DataFrame:
    return read_df(conn, """
        SELECT material_id::text AS material_id, moved_at::date AS day, SUM(quantity)::float8 AS qty
        FROM inventory_movements
        WHERE material_id IS NOT NULL AND movement_type = 'ISSUE' AND reference_type = 'PRODUCTION'
        GROUP BY 1, 2""")


def load_calendar(conn) -> pd.DataFrame:
    cal = read_df(conn, "SELECT day, is_holiday, event_name FROM calendar_days ORDER BY day")
    cal["day"] = pd.to_datetime(cal["day"])
    return cal.set_index("day")


def load_stock_now(conn) -> pd.DataFrame:
    prod = read_df(conn, """
        SELECT product_id::text AS item_id, SUM(quantity_available)::float8 AS available, SUM(quantity_on_hand)::float8 AS on_hand,
               MAX(last_exit_at) AS last_exit, MAX(last_entry_at) AS last_entry
        FROM inventory_stock GROUP BY 1""")
    mat = read_df(conn, """
        SELECT material_id::text AS item_id, SUM(quantity_available)::float8 AS available, SUM(quantity_on_hand)::float8 AS on_hand
        FROM material_stock GROUP BY 1""")
    return prod, mat


def load_on_order(conn) -> pd.DataFrame:
    return read_df(conn, """
        SELECT l.material_id::text AS item_id, SUM(l.quantity_ordered - l.quantity_received)::float8 AS on_order
        FROM purchase_order_lines l JOIN purchase_orders po ON po.order_id = l.order_id
        WHERE po.status IN ('ORDERED', 'PARTIALLY_RECEIVED') GROUP BY 1""")


def load_last_issue(conn) -> pd.DataFrame:
    return read_df(conn, """
        SELECT COALESCE(product_id, material_id)::text AS item_id, MAX(moved_at)::date AS last_issue
        FROM inventory_movements WHERE movement_type = 'ISSUE' GROUP BY 1""")


def load_average_stock(conn, days: int = 90) -> pd.DataFrame:
    return read_df(conn, """
        WITH daily AS (
            SELECT snapshot_date, product_id::text AS item_id, SUM(quantity_on_hand)::float8 AS on_hand
            FROM stock_snapshots WHERE product_id IS NOT NULL AND snapshot_date > CURRENT_DATE - %s::int
            GROUP BY 1, 2)
        SELECT item_id, AVG(on_hand)::float8 AS avg_on_hand FROM daily GROUP BY 1""", (days,))


def demand_matrix(demand: pd.DataFrame, ids: list[str], first_day, last_day) -> pd.DataFrame:
    idx = pd.date_range(first_day, last_day, freq="D")
    d = demand.copy()
    d["day"] = pd.to_datetime(d["day"])
    wide = d.pivot_table(index="day", columns="product_id" if "product_id" in d else "material_id", values="qty", aggfunc="sum")
    return wide.reindex(index=idx, columns=ids).fillna(0.0)
