import re
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import List, Optional

DB_PATH = "bhashaops.db"
GUEST_OWNER_ID = "guest_demo"

_UNIT_PRICES_INR = [
    (re.compile(r"basmati|rice|chawal|chaula", re.I), 120),
    (re.compile(r"mustard oil|sorisa|sarson", re.I), 185),
    (re.compile(r"sunflower oil|oil|tela", re.I), 155),
    (re.compile(r"atta|flour|maida", re.I), 48),
    (re.compile(r"dal|toor|moong|arhar|dali", re.I), 165),
    (re.compile(r"sugar|chini", re.I), 46),
    (re.compile(r"tea|chai|cha", re.I), 440),
    (re.compile(r"milk|doodh|khira", re.I), 58),
    (re.compile(r"ghee", re.I), 620),
]
_QTY_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(kg|g|gm|l|ltr|ml|bag|bags|pkt|pack|packet|piece|pcs)?", re.I)

DEFAULT_STARTER_PRODUCTS = [
    ("Basmati Rice", "chaula, chawal, basmati, arwa rice, bhat", "kg", 120.0, 50.0, 1),
    ("Mustard Oil", "sorisa tela, sarson tel, kachi ghani, mustard", "litre", 185.0, 30.0, 1),
    ("Sunflower Oil", "refined tela, refine oil, sunflower, tel", "litre", 155.0, 25.0, 1),
    ("Chakki Atta", "atta, aata, gehu atta, wheat flour", "kg", 48.0, 60.0, 1),
    ("Toor Dal", "harada dali, arhar dal, rahar dal, toor, dali", "kg", 165.0, 35.0, 1),
    ("Sugar", "chini, cheeni, sakara", "kg", 46.0, 40.0, 1),
    ("Tea Powder", "cha pati, chai patti, tea, cha", "packet", 110.0, 40.0, 1),
    ("Milk Packet", "khira, doodh, dudh, milk", "packet", 30.0, 24.0, 1),
]


_HONORIFICS_RE = re.compile(
    r"\b(bhai|bhaiya|ji|sir|madam|mam|babu|didi|dada|sahab|saheb)\b", re.I
)


def strip_honorifics(name: str) -> str:
    cleaned = _HONORIFICS_RE.sub(" ", str(name or ""))
    return re.sub(r"\s+", " ", cleaned).strip().lower()


def _parse_iso_utc(raw: Optional[str]) -> Optional[datetime]:
    if not raw:
        return None
    s = str(raw).strip()
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(s)
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def normalize_owner_id(raw_owner_id: Optional[str]) -> str:
    clean = (raw_owner_id or "").strip().lower()
    if not clean or clean in ("guest@bhashaops.in", "guest_demo", "guest"):
        return GUEST_OWNER_ID
    return clean


def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def estimate_order_amount_inr(items_text: str, order_id: str = "1040") -> int:
    """Estimate realistic INR order value from kirana item descriptions."""
    total = 0
    segments = [s.strip() for s in str(items_text or "").split(",") if s.strip()]
    for seg in segments:
        explicit_inr = re.search(r"₹\s*(\d+(?:\.\d+)?)", seg)
        if explicit_inr:
            total += round(float(explicit_inr.group(1)))
            continue

        unit_rate = 95
        for pattern, rate in _UNIT_PRICES_INR:
            if pattern.search(seg):
                unit_rate = rate
                break
        m = _QTY_RE.search(seg)
        multiplier = 1.0
        if m:
            n = float(m.group(1))
            unit = (m.group(2) or "").lower()
            if unit in ("g", "gm", "ml"):
                multiplier = n / 1000.0
            elif unit in ("bag", "bags"):
                multiplier = n * 5.0
            else:
                multiplier = n
        total += max(25, round(unit_rate * multiplier))

    if total <= 0:
        try:
            id_num = int(str(order_id))
        except ValueError:
            id_num = 1040
        total = 180 + ((id_num * 73) % 450)
    return int(total)


def init_db():
    conn = get_conn()
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS orders (
            order_id TEXT PRIMARY KEY,
            owner_user_id TEXT NOT NULL DEFAULT 'guest_demo',
            customer TEXT NOT NULL,
            items TEXT NOT NULL,
            status TEXT NOT NULL,
            amount_inr INTEGER,
            updated_at TEXT
        )
        """
    )
    order_cols = {r["name"] for r in conn.execute("PRAGMA table_info(orders)").fetchall()}
    if "updated_at" not in order_cols:
        conn.execute("ALTER TABLE orders ADD COLUMN updated_at TEXT")
    if "owner_user_id" not in order_cols:
        conn.execute("ALTER TABLE orders ADD COLUMN owner_user_id TEXT NOT NULL DEFAULT 'guest_demo'")
    if "amount_inr" not in order_cols:
        conn.execute("ALTER TABLE orders ADD COLUMN amount_inr INTEGER")
    if "created_at" not in order_cols:
        conn.execute("ALTER TABLE orders ADD COLUMN created_at TEXT")

    conn.execute(
        "UPDATE orders SET owner_user_id = 'guest_demo' WHERE owner_user_id IS NULL OR TRIM(owner_user_id) = ''"
    )

    existing_guest_orders = conn.execute(
        "SELECT COUNT(*) FROM orders WHERE owner_user_id = 'guest_demo'"
    ).fetchone()[0]
    total_orders = conn.execute("SELECT COUNT(*) FROM orders").fetchone()[0]
    if total_orders == 0 and existing_guest_orders == 0:
        seed_orders = [
            ("1041", GUEST_OWNER_ID, "Ramesh Sahu", "5kg Basmati Rice, 1L Mustard Oil", "Out for Delivery"),
            ("1042", GUEST_OWNER_ID, "Priya Panda", "2kg Atta, 500g Toor Dal", "Confirmed"),
            ("1043", GUEST_OWNER_ID, "Amit Verma", "1kg Sugar, 250g Tea Powder", "Delivered"),
            ("1044", GUEST_OWNER_ID, "Suresh Das", "3L Sunflower Oil", "Confirmed"),
        ]
        conn.executemany(
            "INSERT INTO orders (order_id, owner_user_id, customer, items, status) VALUES (?, ?, ?, ?, ?)",
            seed_orders,
        )

    conn.execute(
        "UPDATE orders SET updated_at = '1970-01-01T00:00:00.' || printf('%06d', CAST(order_id AS INTEGER)) || 'Z' "
        "WHERE updated_at IS NULL"
    )
    conn.execute("UPDATE orders SET created_at = updated_at WHERE created_at IS NULL")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_orders_owner ON orders(owner_user_id)")

    # Users & Dukan onboarding table
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            owner_user_id TEXT,
            owner_name TEXT NOT NULL DEFAULT '',
            email TEXT UNIQUE NOT NULL,
            phone TEXT NOT NULL DEFAULT '',
            shop_name TEXT NOT NULL DEFAULT '',
            shop_type TEXT NOT NULL DEFAULT '',
            location TEXT NOT NULL DEFAULT '',
            picture TEXT,
            auth_provider TEXT NOT NULL DEFAULT 'otp',
            is_verified INTEGER NOT NULL DEFAULT 0,
            theme_accent TEXT NOT NULL DEFAULT 'emerald',
            catalog_seeded INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        )
        """
    )
    user_cols = {r["name"] for r in conn.execute("PRAGMA table_info(users)").fetchall()}
    if "picture" not in user_cols:
        conn.execute("ALTER TABLE users ADD COLUMN picture TEXT")
    if "theme_accent" not in user_cols:
        conn.execute("ALTER TABLE users ADD COLUMN theme_accent TEXT NOT NULL DEFAULT 'emerald'")
    if "owner_user_id" not in user_cols:
        conn.execute("ALTER TABLE users ADD COLUMN owner_user_id TEXT")
    if "catalog_seeded" not in user_cols:
        conn.execute("ALTER TABLE users ADD COLUMN catalog_seeded INTEGER NOT NULL DEFAULT 0")

    # Backfill owner_user_id on existing users
    rows = conn.execute("SELECT id, email, auth_provider FROM users").fetchall()
    for r in rows:
        oid = GUEST_OWNER_ID if (r["auth_provider"] == "guest" or r["email"] == "guest@bhashaops.in") else normalize_owner_id(r["email"])
        conn.execute("UPDATE users SET owner_user_id = ? WHERE id = ?", (oid, r["id"]))

    # Email OTP verification codes table
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS otp_codes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT NOT NULL,
            code_hash TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            verified INTEGER NOT NULL DEFAULT 0
        )
        """
    )

    # Regular repeat customers table (per-user isolated)
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS customers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            owner_user_id TEXT NOT NULL DEFAULT 'guest_demo',
            name TEXT NOT NULL,
            phone TEXT NOT NULL DEFAULT '',
            default_address TEXT NOT NULL DEFAULT '',
            pending_udhaar REAL NOT NULL DEFAULT 0,
            notes TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL
        )
        """
    )
    cust_cols = {r["name"] for r in conn.execute("PRAGMA table_info(customers)").fetchall()}
    if "owner_user_id" not in cust_cols:
        conn.execute("ALTER TABLE customers ADD COLUMN owner_user_id TEXT NOT NULL DEFAULT 'guest_demo'")
    conn.execute(
        "UPDATE customers SET owner_user_id = 'guest_demo' WHERE owner_user_id IS NULL OR TRIM(owner_user_id) = ''"
    )
    conn.execute("CREATE INDEX IF NOT EXISTS idx_customers_owner ON customers(owner_user_id)")

    existing_guest_customers = conn.execute(
        "SELECT COUNT(*) FROM customers WHERE owner_user_id = 'guest_demo'"
    ).fetchone()[0]
    if existing_guest_customers == 0:
        now = _now()
        seed_customers = [
            (
                GUEST_OWNER_ID,
                "Ramesh Sahu",
                "+91 94370 11204",
                "Plot 42, Saheed Nagar, Bhubaneswar",
                450.0,
                "Monthly ration buyer, prefers India Gate Basmati",
                now,
            ),
            (
                GUEST_OWNER_ID,
                "Priya Panda",
                "+91 98611 44890",
                "Lane 3, Badambadi Colony, Cuttack",
                0.0,
                "Morning home delivery before 10 AM",
                now,
            ),
            (
                GUEST_OWNER_ID,
                "Suresh Das",
                "+91 93372 80915",
                "Near Jagannath Temple Road, Puri",
                1200.0,
                "Small tiffin center bulk oil & atta orders",
                now,
            ),
        ]
        conn.executemany(
            """
            INSERT INTO customers (owner_user_id, name, phone, default_address, pending_udhaar, notes, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            seed_customers,
        )

    # Available Saman / Products inventory table (per-user isolated)
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS products (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            owner_user_id TEXT NOT NULL,
            name TEXT NOT NULL,
            aliases TEXT NOT NULL DEFAULT '',
            unit TEXT NOT NULL DEFAULT 'kg',
            price_inr REAL NOT NULL DEFAULT 0,
            stock_qty REAL NOT NULL DEFAULT 0,
            is_available INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT NOT NULL
        )
        """
    )
    conn.execute("CREATE INDEX IF NOT EXISTS idx_products_owner ON products(owner_user_id)")

    # Seed guest_demo catalog if empty
    guest_prod_count = conn.execute(
        "SELECT COUNT(*) FROM products WHERE owner_user_id = ?", (GUEST_OWNER_ID,)
    ).fetchone()[0]
    if guest_prod_count == 0:
        _seed_products_for_owner_conn(conn, GUEST_OWNER_ID)

    conn.commit()
    conn.close()


def _seed_products_for_owner_conn(conn: sqlite3.Connection, owner_id: str) -> None:
    now = _now()
    rows = [
        (owner_id, name, aliases, unit, price, stock, avail, now)
        for (name, aliases, unit, price, stock, avail) in DEFAULT_STARTER_PRODUCTS
    ]
    conn.executemany(
        """
        INSERT INTO products (owner_user_id, name, aliases, unit, price_inr, stock_qty, is_available, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        rows,
    )


def ensure_user_seed_products(owner_user_id: str) -> None:
    """Seed starter inventory items once for a newly onboarded shop owner."""
    owner_id = normalize_owner_id(owner_user_id)
    conn = get_conn()
    user_row = conn.execute(
        "SELECT id, catalog_seeded FROM users WHERE owner_user_id = ? LIMIT 1", (owner_id,)
    ).fetchone()
    existing_count = conn.execute(
        "SELECT COUNT(*) FROM products WHERE owner_user_id = ?", (owner_id,)
    ).fetchone()[0]

    if existing_count == 0 and (not user_row or not user_row["catalog_seeded"]):
        _seed_products_for_owner_conn(conn, owner_id)
        if user_row:
            conn.execute("UPDATE users SET catalog_seeded = 1 WHERE id = ?", (user_row["id"],))
        conn.commit()
    elif user_row and not user_row["catalog_seeded"] and existing_count > 0:
        conn.execute("UPDATE users SET catalog_seeded = 1 WHERE id = ?", (user_row["id"],))
        conn.commit()
    conn.close()


# ---------------- Orders (Scoped by owner_user_id) ----------------

def _serialize_order(row: sqlite3.Row) -> dict:
    d = dict(row)
    explicit = d.get("amount_inr")
    if isinstance(explicit, (int, float)) and explicit > 0:
        d["amount"] = int(round(explicit))
    else:
        d["amount"] = estimate_order_amount_inr(d.get("items", ""), d.get("order_id", "1040"))
    d["customer_name"] = d.get("customer") or ""
    return d


def get_all_orders(owner_user_id: str = GUEST_OWNER_ID) -> List[dict]:
    owner_id = normalize_owner_id(owner_user_id)
    conn = get_conn()
    rows = conn.execute(
        "SELECT * FROM orders WHERE owner_user_id = ? ORDER BY updated_at DESC, CAST(order_id AS INTEGER) DESC",
        (owner_id,),
    ).fetchall()
    conn.close()
    return [_serialize_order(r) for r in rows]


def get_order(order_id: str, owner_user_id: str = GUEST_OWNER_ID) -> Optional[dict]:
    clean_id = str(order_id).strip().lstrip("#").strip()
    owner_id = normalize_owner_id(owner_user_id)
    conn = get_conn()
    row = conn.execute(
        "SELECT * FROM orders WHERE order_id = ? AND owner_user_id = ?",
        (clean_id, owner_id),
    ).fetchone()
    conn.close()
    return _serialize_order(row) if row else None


def update_order_status(order_id: str, new_status: str, owner_user_id: str = GUEST_OWNER_ID) -> bool:
    clean_id = str(order_id).strip().lstrip("#").strip()
    owner_id = normalize_owner_id(owner_user_id)
    conn = get_conn()
    cur = conn.execute(
        "UPDATE orders SET status = ?, updated_at = ? WHERE order_id = ? AND owner_user_id = ?",
        (new_status, _now(), clean_id, owner_id),
    )
    conn.commit()
    conn.close()
    return cur.rowcount > 0


def create_new_order(
    items_text: str,
    customer: str = "Walk-in Customer",
    owner_user_id: str = GUEST_OWNER_ID,
    amount_inr: Optional[int] = None,
) -> str:
    clean_items = str(items_text).strip()
    owner_id = normalize_owner_id(owner_user_id)
    now = _now()
    conn = get_conn()
    last = conn.execute("SELECT MAX(CAST(order_id AS INTEGER)) FROM orders").fetchone()[0]
    next_id = str((last or 1040) + 1)
    computed_amount = (
        int(amount_inr) if isinstance(amount_inr, (int, float)) and amount_inr > 0 else estimate_order_amount_inr(clean_items, next_id)
    )
    conn.execute(
        """
        INSERT INTO orders (order_id, owner_user_id, customer, items, status, amount_inr, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (next_id, owner_id, str(customer).strip() or "Walk-in Customer", clean_items, "Confirmed", computed_amount, now, now),
    )
    conn.commit()
    conn.close()
    return next_id


def get_recent_active_orders(owner_user_id: str = GUEST_OWNER_ID, limit: int = 5) -> List[dict]:
    """Return recent active (Confirmed / Out for Delivery) orders for prompt context."""
    owner_id = normalize_owner_id(owner_user_id)
    conn = get_conn()
    rows = conn.execute(
        """
        SELECT * FROM orders
        WHERE owner_user_id = ? AND status IN ('Confirmed', 'Out for Delivery')
        ORDER BY COALESCE(created_at, updated_at) DESC, CAST(order_id AS INTEGER) DESC
        LIMIT ?
        """,
        (owner_id, int(limit)),
    ).fetchall()
    conn.close()
    return [_serialize_order(r) for r in rows]


def find_cancellable_order(
    owner_user_id: str,
    order_id: Optional[str] = None,
    customer_name: Optional[str] = None,
    window_minutes: int = 30,
) -> dict:
    """Resolve an active order to cancel by order_id, customer_name, or recent 30-minute window."""
    owner_id = normalize_owner_id(owner_user_id)

    if order_id:
        clean_id = str(order_id).strip().lstrip("#").strip()
        order = get_order(clean_id, owner_user_id=owner_id)
        if not order:
            return {"status": "not_found", "message": f"Order #{clean_id} not found in your store ledger."}
        if order["status"] in ("Cancelled", "Refund Initiated"):
            return {
                "status": "already_closed",
                "order": order,
                "message": f"Order #{clean_id} is already '{order['status']}'.",
            }
        return {"status": "found", "order": order}

    conn = get_conn()
    rows = conn.execute(
        """
        SELECT * FROM orders
        WHERE owner_user_id = ? AND status = 'Confirmed'
        ORDER BY COALESCE(created_at, updated_at) DESC, CAST(order_id AS INTEGER) DESC
        """,
        (owner_id,),
    ).fetchall()
    conn.close()
    active_orders = [_serialize_order(r) for r in rows]

    cutoff = datetime.now(timezone.utc) - timedelta(minutes=window_minutes)

    if customer_name and str(customer_name).strip():
        raw_query = str(customer_name).strip()
        clean_query = strip_honorifics(raw_query) or raw_query.lower()

        matches = []
        for o in active_orders:
            cust_clean = strip_honorifics(o.get("customer", ""))
            cust_raw = (o.get("customer") or "").strip().lower()
            if clean_query and (
                clean_query == cust_clean
                or clean_query in cust_clean
                or cust_clean in clean_query
                or raw_query.lower() in cust_raw
            ):
                matches.append(o)

        if not matches:
            return {
                "status": "not_found",
                "message": f"No active Confirmed order found for '{raw_query}' in your store ledger.",
            }

        if len(matches) == 1:
            return {"status": "found", "order": matches[0]}

        distinct_items = {str(m.get("items", "")).strip().lower() for m in matches}
        if len(distinct_items) > 1:
            choices = "; ".join(f"#{m['order_id']} ({m['items']})" for m in matches[:4])
            return {
                "status": "ambiguous",
                "orders": matches,
                "message": (
                    f"Found {len(matches)} active orders for {matches[0]['customer']}: {choices}. "
                    "Ask the customer which item or Order ID they want to cancel."
                ),
            }
        return {"status": "found", "order": matches[0]}

    if not active_orders:
        return {
            "status": "not_found",
            "message": "No active Confirmed orders found to cancel in your store ledger.",
        }

    latest = active_orders[0]
    ts = _parse_iso_utc(latest.get("created_at") or latest.get("updated_at"))
    if ts is not None and ts >= cutoff:
        return {"status": "found", "order": latest}

    return {
        "status": "too_old",
        "order": latest,
        "message": (
            f"Your latest active order #{latest['order_id']} ({latest['items']} for {latest['customer']}) "
            f"is older than {window_minutes} minutes. Please confirm Order #{latest['order_id']} to cancel it."
        ),
    }


def get_dashboard_summary(owner_user_id: str = GUEST_OWNER_ID) -> dict:
    """Aggregate store metrics and recent activity for a single isolated owner_user_id."""
    orders = get_all_orders(owner_user_id)
    today_prefix = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    today_orders = [
        o
        for o in orders
        if (o.get("updated_at") or "").startswith(today_prefix)
        or (o.get("updated_at") or "").startswith("1970-01-01")
    ]
    if not today_orders and orders:
        today_orders = orders

    confirmed_count = sum(
        1 for o in today_orders if o.get("status") in ("Confirmed", "Out for Delivery", "Delivered")
    )
    cancelled_count = sum(1 for o in today_orders if o.get("status") == "Cancelled")
    refund_count = sum(1 for o in today_orders if o.get("status") == "Refund Initiated")
    today_revenue = sum(
        int(o.get("amount", 0))
        for o in today_orders
        if o.get("status") not in ("Cancelled", "Refund Initiated")
    )

    return {
        "today_orders_count": len(today_orders),
        "today_revenue": today_revenue,
        "confirmed_count": confirmed_count,
        "cancelled_count": cancelled_count,
        "refund_count": refund_count,
        "recent_activity": orders[:6],
    }


# ---------------- Users & OTP ----------------

def _serialize_user(row: sqlite3.Row) -> dict:
    d = dict(row)
    shop_name = (d.get("shop_name") or "").strip()
    owner_name = (d.get("owner_name") or "").strip() or d["email"].split("@")[0]
    auth_prov = d.get("auth_provider") or "otp"
    owner_uid = d.get("owner_user_id") or (
        GUEST_OWNER_ID if auth_prov == "guest" or d["email"] == "guest@bhashaops.in" else normalize_owner_id(d["email"])
    )
    return {
        "id": d["id"],
        "user_id": owner_uid,
        "owner_user_id": owner_uid,
        "name": owner_name,
        "owner_name": owner_name,
        "email": d["email"],
        "phone": d.get("phone") or "",
        "shop_name": shop_name,
        "shop_type": d.get("shop_type") or "",
        "location": d.get("location") or "",
        "picture": d.get("picture"),
        "auth_provider": auth_prov,
        "auth_mode": auth_prov if auth_prov in ("google", "guest", "otp") else "otp",
        "is_verified": bool(d.get("is_verified")),
        "shop_registered": bool(shop_name),
        "theme_accent": d.get("theme_accent") or "emerald",
        "created_at": d.get("created_at") or "",
    }


def get_user_by_email(email: str) -> Optional[dict]:
    clean_email = email.strip().lower()
    conn = get_conn()
    row = conn.execute("SELECT * FROM users WHERE LOWER(email) = ?", (clean_email,)).fetchone()
    conn.close()
    return _serialize_user(row) if row else None


def get_user_by_owner_id(owner_user_id: str) -> Optional[dict]:
    oid = normalize_owner_id(owner_user_id)
    conn = get_conn()
    row = conn.execute("SELECT * FROM users WHERE owner_user_id = ? LIMIT 1", (oid,)).fetchone()
    conn.close()
    return _serialize_user(row) if row else None


def upsert_auth_user(
    email: str,
    owner_name: str = "",
    auth_provider: str = "otp",
    picture: Optional[str] = None,
    is_verified: bool = False,
) -> dict:
    clean_email = email.strip().lower()
    clean_name = owner_name.strip()
    owner_uid = GUEST_OWNER_ID if (auth_provider == "guest" or clean_email == "guest@bhashaops.in") else normalize_owner_id(clean_email)
    conn = get_conn()
    existing = conn.execute("SELECT * FROM users WHERE LOWER(email) = ?", (clean_email,)).fetchone()
    if existing:
        new_name = existing["owner_name"] or clean_name or clean_email.split("@")[0]
        new_pic = picture if picture is not None else existing["picture"]
        new_verified = 1 if (is_verified or existing["is_verified"]) else 0
        conn.execute(
            """
            UPDATE users
            SET owner_user_id = ?, owner_name = ?, picture = ?, is_verified = ?, auth_provider = ?
            WHERE id = ?
            """,
            (owner_uid, new_name, new_pic, new_verified, auth_provider, existing["id"]),
        )
    else:
        conn.execute(
            """
            INSERT INTO users (
                owner_user_id, owner_name, email, picture, auth_provider,
                is_verified, theme_accent, catalog_seeded, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, 'emerald', 0, ?)
            """,
            (
                owner_uid,
                clean_name or clean_email.split("@")[0],
                clean_email,
                picture,
                auth_provider,
                1 if is_verified else 0,
                _now(),
            ),
        )
    conn.commit()
    row = conn.execute("SELECT * FROM users WHERE LOWER(email) = ?", (clean_email,)).fetchone()
    conn.close()
    ensure_user_seed_products(owner_uid)
    return _serialize_user(row)


def save_shop_profile(
    email: str,
    owner_name: str,
    shop_name: str,
    shop_type: str,
    location: str,
    phone: str,
    theme_accent: Optional[str] = None,
    expected_owner_id: Optional[str] = None,
) -> dict:
    clean_email = email.strip().lower()
    conn = get_conn()
    existing = conn.execute("SELECT * FROM users WHERE LOWER(email) = ?", (clean_email,)).fetchone()
    if existing:
        owner_uid = existing["owner_user_id"] or normalize_owner_id(clean_email)
        if expected_owner_id and normalize_owner_id(expected_owner_id) != owner_uid:
            conn.close()
            raise PermissionError("Cannot modify another user's shop profile")
        accent = (theme_accent or existing["theme_accent"] or "emerald").strip().lower()
        conn.execute(
            """
            UPDATE users
            SET owner_user_id = ?, owner_name = ?, shop_name = ?, shop_type = ?, location = ?, phone = ?,
                is_verified = 1, theme_accent = ?
            WHERE id = ?
            """,
            (
                owner_uid,
                owner_name.strip(),
                shop_name.strip(),
                shop_type.strip(),
                location.strip(),
                phone.strip(),
                accent,
                existing["id"],
            ),
        )
    else:
        owner_uid = normalize_owner_id(expected_owner_id or clean_email)
        accent = (theme_accent or "emerald").strip().lower()
        conn.execute(
            """
            INSERT INTO users (
                owner_user_id, owner_name, email, phone, shop_name, shop_type, location,
                auth_provider, is_verified, theme_accent, catalog_seeded, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, 'otp', 1, ?, 0, ?)
            """,
            (
                owner_uid,
                owner_name.strip(),
                clean_email,
                phone.strip(),
                shop_name.strip(),
                shop_type.strip(),
                location.strip(),
                accent,
                _now(),
            ),
        )
    conn.commit()
    row = conn.execute("SELECT * FROM users WHERE LOWER(email) = ?", (clean_email,)).fetchone()
    conn.close()
    ensure_user_seed_products(owner_uid)
    return _serialize_user(row)


def update_user_theme(owner_user_id: str, theme_accent: str) -> Optional[dict]:
    oid = normalize_owner_id(owner_user_id)
    conn = get_conn()
    conn.execute(
        "UPDATE users SET theme_accent = ? WHERE owner_user_id = ?",
        (theme_accent.strip().lower(), oid),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM users WHERE owner_user_id = ? LIMIT 1", (oid,)).fetchone()
    conn.close()
    return _serialize_user(row) if row else None


def store_otp_code(email: str, code_hash: str, expires_at: str) -> None:
    clean_email = email.strip().lower()
    conn = get_conn()
    conn.execute("DELETE FROM otp_codes WHERE LOWER(email) = ? AND verified = 0", (clean_email,))
    conn.execute(
        "INSERT INTO otp_codes (email, code_hash, expires_at, verified) VALUES (?, ?, ?, 0)",
        (clean_email, code_hash, expires_at),
    )
    conn.commit()
    conn.close()


def get_latest_otp(email: str) -> Optional[dict]:
    clean_email = email.strip().lower()
    conn = get_conn()
    row = conn.execute(
        "SELECT * FROM otp_codes WHERE LOWER(email) = ? AND verified = 0 ORDER BY id DESC LIMIT 1",
        (clean_email,),
    ).fetchone()
    conn.close()
    return dict(row) if row else None


def mark_otp_verified(otp_id: int) -> None:
    conn = get_conn()
    conn.execute("UPDATE otp_codes SET verified = 1 WHERE id = ?", (otp_id,))
    conn.commit()
    conn.close()


# ---------------- Regular Customers (Scoped by owner_user_id) ----------------

def get_all_customers(owner_user_id: str = GUEST_OWNER_ID) -> List[dict]:
    owner_id = normalize_owner_id(owner_user_id)
    conn = get_conn()
    rows = conn.execute(
        "SELECT * FROM customers WHERE owner_user_id = ? ORDER BY updated_at DESC, id DESC",
        (owner_id,),
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def create_customer(
    name: str,
    phone: str = "",
    default_address: str = "",
    pending_udhaar: float = 0.0,
    notes: str = "",
    owner_user_id: str = GUEST_OWNER_ID,
) -> dict:
    owner_id = normalize_owner_id(owner_user_id)
    conn = get_conn()
    now = _now()
    cur = conn.execute(
        """
        INSERT INTO customers (owner_user_id, name, phone, default_address, pending_udhaar, notes, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            owner_id,
            name.strip(),
            phone.strip(),
            default_address.strip(),
            float(pending_udhaar or 0),
            notes.strip(),
            now,
        ),
    )
    new_id = cur.lastrowid
    conn.commit()
    row = conn.execute(
        "SELECT * FROM customers WHERE id = ? AND owner_user_id = ?", (new_id, owner_id)
    ).fetchone()
    conn.close()
    return dict(row)


def delete_customer(customer_id: int, owner_user_id: str = GUEST_OWNER_ID) -> bool:
    owner_id = normalize_owner_id(owner_user_id)
    conn = get_conn()
    cur = conn.execute(
        "DELETE FROM customers WHERE id = ? AND owner_user_id = ?",
        (int(customer_id), owner_id),
    )
    conn.commit()
    conn.close()
    return cur.rowcount > 0


# ---------------- Available Saman / Products (Scoped by owner_user_id) ----------------

def _serialize_product(row: sqlite3.Row) -> dict:
    d = dict(row)
    d["is_available"] = bool(d.get("is_available"))
    return d


def get_all_products(owner_user_id: str = GUEST_OWNER_ID) -> List[dict]:
    owner_id = normalize_owner_id(owner_user_id)
    ensure_user_seed_products(owner_id)
    conn = get_conn()
    rows = conn.execute(
        "SELECT * FROM products WHERE owner_user_id = ? ORDER BY is_available DESC, name ASC",
        (owner_id,),
    ).fetchall()
    conn.close()
    return [_serialize_product(r) for r in rows]


def create_product(
    owner_user_id: str,
    name: str,
    aliases: str = "",
    unit: str = "kg",
    price_inr: float = 0.0,
    stock_qty: float = 0.0,
    is_available: bool = True,
) -> dict:
    owner_id = normalize_owner_id(owner_user_id)
    conn = get_conn()
    now = _now()
    cur = conn.execute(
        """
        INSERT INTO products (owner_user_id, name, aliases, unit, price_inr, stock_qty, is_available, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            owner_id,
            name.strip(),
            aliases.strip(),
            (unit or "kg").strip(),
            max(0.0, float(price_inr or 0)),
            max(0.0, float(stock_qty or 0)),
            1 if is_available else 0,
            now,
        ),
    )
    new_id = cur.lastrowid
    conn.commit()
    row = conn.execute(
        "SELECT * FROM products WHERE id = ? AND owner_user_id = ?", (new_id, owner_id)
    ).fetchone()
    conn.close()
    return _serialize_product(row)


def update_product(
    product_id: int,
    owner_user_id: str,
    name: Optional[str] = None,
    aliases: Optional[str] = None,
    unit: Optional[str] = None,
    price_inr: Optional[float] = None,
    stock_qty: Optional[float] = None,
    is_available: Optional[bool] = None,
) -> Optional[dict]:
    owner_id = normalize_owner_id(owner_user_id)
    conn = get_conn()
    existing = conn.execute(
        "SELECT * FROM products WHERE id = ? AND owner_user_id = ?",
        (int(product_id), owner_id),
    ).fetchone()
    if not existing:
        conn.close()
        return None

    next_name = name.strip() if name is not None and name.strip() else existing["name"]
    next_aliases = aliases.strip() if aliases is not None else existing["aliases"]
    next_unit = unit.strip() if unit is not None and unit.strip() else existing["unit"]
    next_price = max(0.0, float(price_inr)) if price_inr is not None else float(existing["price_inr"])
    next_stock = max(0.0, float(stock_qty)) if stock_qty is not None else float(existing["stock_qty"])
    next_avail = (1 if is_available else 0) if is_available is not None else int(existing["is_available"])

    conn.execute(
        """
        UPDATE products
        SET name = ?, aliases = ?, unit = ?, price_inr = ?, stock_qty = ?, is_available = ?, updated_at = ?
        WHERE id = ? AND owner_user_id = ?
        """,
        (next_name, next_aliases, next_unit, next_price, next_stock, next_avail, _now(), int(product_id), owner_id),
    )
    conn.commit()
    row = conn.execute(
        "SELECT * FROM products WHERE id = ? AND owner_user_id = ?",
        (int(product_id), owner_id),
    ).fetchone()
    conn.close()
    return _serialize_product(row) if row else None


def deduct_product_stock(product_id: int, owner_user_id: str, used_qty: float) -> None:
    if used_qty <= 0:
        return
    owner_id = normalize_owner_id(owner_user_id)
    conn = get_conn()
    row = conn.execute(
        "SELECT stock_qty FROM products WHERE id = ? AND owner_user_id = ?",
        (int(product_id), owner_id),
    ).fetchone()
    if row:
        remaining = max(0.0, round(float(row["stock_qty"]) - used_qty, 3))
        conn.execute(
            "UPDATE products SET stock_qty = ?, updated_at = ? WHERE id = ? AND owner_user_id = ?",
            (remaining, _now(), int(product_id), owner_id),
        )
        conn.commit()
    conn.close()


def delete_product(product_id: int, owner_user_id: str) -> bool:
    owner_id = normalize_owner_id(owner_user_id)
    conn = get_conn()
    cur = conn.execute(
        "DELETE FROM products WHERE id = ? AND owner_user_id = ?",
        (int(product_id), owner_id),
    )
    conn.commit()
    conn.close()
    return cur.rowcount > 0
