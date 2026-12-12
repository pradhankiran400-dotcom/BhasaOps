"""Catalog-aware item normalization for vernacular (Odia / Hindi / Hinglish) order transcripts."""
import re
from difflib import SequenceMatcher
from typing import Dict, List, Optional, Tuple

from backend.database import strip_honorifics

_QTY_UNIT_RE = re.compile(
    r"^\s*(\d+(?:\.\d+)?)\s*(kg|kilo|g|gm|gram|grams|l|ltr|litre|liter|ml|bag|bags|pkt|pack|packet|packets|pc|pcs|piece|pieces)?\s*$",
    re.I,
)
_CUSTOMER_NAME_RE = re.compile(
    r"(?:for|naam\s+se|name\s+of)\s+([A-Za-z][A-Za-z\s]{1,35}?)(?:\s+ke\s+(?:naam|liye)|\s*$|[,.])",
    re.I,
)
_PRE_NAAM_RE = re.compile(
    r"\b([A-Za-z]+(?:\s+(?:bhai|bhaiya|ji|sir|babu|didi|dada|[A-Za-z]+))?)\s+(?:ke\s+(?:naam\s+se|liye)|ka\s+order|ki\s+order|ra\s+order)\b",
    re.I,
)
_RECENT_ORDER_HINT_RE = re.compile(
    r"\b(pichla|pichhla|last|latest|recent|abhi|abhi\s+wala|abhi\s+ka|just\s+now|shesha)\b",
    re.I,
)


def _clean_token(text: str) -> str:
    return re.sub(r"[^a-z0-9\s]", " ", (text or "").lower()).strip()


def build_catalog_prompt_hint(products: List[dict]) -> str:
    """Build a compact prompt hint listing the shop's available items and aliases."""
    available = [p for p in products if p.get("is_available") and float(p.get("stock_qty", 0)) > 0]
    if not available:
        return ""
    parts = []
    for p in available[:30]:
        aliases = (p.get("aliases") or "").strip()
        alias_part = f" [aliases: {aliases}]" if aliases else ""
        parts.append(f"{p['name']}{alias_part} ({p.get('unit', 'unit')}, ₹{int(round(float(p.get('price_inr', 0))))})")
    return (
        "Map requested item names to the shop's canonical product names when they match: "
        + "; ".join(parts)
        + "."
    )


def _best_product_match(raw_name: str, products: List[dict]) -> Optional[dict]:
    query = _clean_token(raw_name)
    if not query or not products:
        return None

    best_prod = None
    best_score = 0.0
    query_words = set(query.split())

    for prod in products:
        candidates = [_clean_token(prod.get("name", ""))]
        for alias in (prod.get("aliases") or "").split(","):
            c = _clean_token(alias)
            if c:
                candidates.append(c)

        for cand in candidates:
            if not cand:
                continue
            if query == cand:
                return prod
            # Substring / word overlap boost
            cand_words = set(cand.split())
            if query in cand or cand in query:
                score = 0.90 if (query_words & cand_words) else 0.82
            elif query_words & cand_words:
                overlap = len(query_words & cand_words) / max(len(query_words), len(cand_words))
                score = 0.72 + 0.2 * overlap
            else:
                score = SequenceMatcher(None, query, cand).ratio()

            if score > best_score:
                best_score = score
                best_prod = prod

    return best_prod if best_score >= 0.66 else None


def _parse_qty_for_product(raw_qty: str, product_unit: str) -> Tuple[str, float]:
    """Return (formatted_qty_str, normalized_stock_units_used)."""
    q_str = str(raw_qty or "1").strip()
    m = _QTY_UNIT_RE.match(q_str)
    p_unit = (product_unit or "unit").strip().lower()

    if not m:
        return q_str, 1.0

    num = float(m.group(1))
    num_disp = str(int(num)) if num.is_integer() else str(num)
    given_unit = (m.group(2) or "").lower()

    if not given_unit:
        return f"{num_disp} {product_unit}".strip(), num

    # Convert grams/ml when catalog unit is kg/litre
    if given_unit in ("g", "gm", "gram", "grams") and p_unit in ("kg", "kilo"):
        return f"{num_disp}g", round(num / 1000.0, 3)
    if given_unit == "ml" and p_unit in ("l", "ltr", "litre", "liter"):
        return f"{num_disp}ml", round(num / 1000.0, 3)
    if given_unit in ("bag", "bags") and p_unit in ("kg", "kilo"):
        return f"{num_disp} bag", num * 5.0

    return f"{num_disp} {given_unit}".strip(), num


def build_recent_orders_prompt_hint(recent_orders: List[dict]) -> str:
    """Provide recent active orders context so the extractor can resolve customer_name or recent_only."""
    if not recent_orders:
        return ""
    lines = []
    for o in recent_orders[:5]:
        lines.append(
            f"#{o.get('order_id')} | customer: {o.get('customer')} | items: {o.get('items')} | created_at: {o.get('created_at') or o.get('updated_at')}"
        )
    return (
        "Recent active orders in this store: "
        + " ; ".join(lines)
        + ". If the user cancels by customer name without an order_id, set customer_name; "
        "if they refer to the latest/last order without an order_id, set recent_only=true."
    )


def extract_customer_name_from_text(user_message: str) -> Optional[str]:
    """Extract a customer name from phrases like 'Ramesh bhai ke liye' or 'Ramesh bhai ka order'."""
    msg = (user_message or "").strip()
    if not msg:
        return None
    m1 = _PRE_NAAM_RE.search(msg)
    if m1:
        cand = m1.group(1).strip()
        # Filter out generic words that sometimes precede "ka order"
        if cand.lower() not in ("abhi", "mera", "mora", "last", "pichla", "pichhla", "naya", "new", "ek"):
            return cand.title()
    m2 = _CUSTOMER_NAME_RE.search(msg)
    if m2:
        cand = m2.group(1).strip()
        if cand and len(cand.split()) <= 4 and cand.lower() not in ("order", "delivery"):
            return cand.title()
    return None


def resolve_customer_name(
    user_message: str,
    saved_customers: List[dict],
    extracted_customer_name: Optional[str] = None,
) -> str:
    """Match a saved regular customer or 'X ke naam se' / 'X ke liye' phrase in the user message."""
    if extracted_customer_name and extracted_customer_name.strip():
        ext_clean = strip_honorifics(extracted_customer_name)
        for c in saved_customers:
            cname = (c.get("name") or "").strip()
            if cname and (strip_honorifics(cname) == ext_clean or ext_clean in strip_honorifics(cname)):
                return cname
        return extracted_customer_name.strip().title()

    msg_lower = (user_message or "").lower()
    for c in saved_customers:
        cname = (c.get("name") or "").strip()
        if not cname:
            continue
        c_no_hon = strip_honorifics(cname)
        if cname.lower() in msg_lower or (c_no_hon and len(c_no_hon) >= 3 and c_no_hon in msg_lower):
            return cname

    extracted = extract_customer_name_from_text(user_message)
    if extracted:
        return extracted

    return "Walk-in Customer"


def normalize_order_items_with_catalog(raw_items: List[dict], products: List[dict]) -> Dict:
    """Match extracted items against the shop's product catalog and compute stock/pricing."""
    line_display: List[str] = []
    stock_notes: List[str] = []
    unavailable_notes: List[str] = []
    catalog_matches: List[dict] = []
    deductions: List[Tuple[int, float]] = []
    total_inr = 0

    for item in raw_items:
        raw_name = str(item.get("name", "")).strip()
        raw_qty = str(item.get("qty", "1")).strip() or "1"
        if not raw_name:
            continue

        matched = _best_product_match(raw_name, products)
        if matched:
            p_name = matched["name"]
            p_unit = matched.get("unit") or "unit"
            p_price = float(matched.get("price_inr") or 0)
            p_stock = float(matched.get("stock_qty") or 0)
            p_avail = bool(matched.get("is_available"))

            qty_label, units_used = _parse_qty_for_product(raw_qty, p_unit)

            if not p_avail or p_stock <= 0:
                unavailable_notes.append(f"{p_name} (currently out of stock)")
                catalog_matches.append(
                    {
                        "requested": raw_name,
                        "matched_product": p_name,
                        "qty": qty_label,
                        "available": False,
                        "reason": "out_of_stock",
                    }
                )
                continue

            if units_used > p_stock:
                unavailable_notes.append(
                    f"{p_name} (requested {qty_label}, only {p_stock:g} {p_unit} in stock)"
                )
                catalog_matches.append(
                    {
                        "requested": raw_name,
                        "matched_product": p_name,
                        "qty": qty_label,
                        "available": False,
                        "stock_qty": p_stock,
                        "reason": "insufficient_stock",
                    }
                )
                continue

            line_inr = max(1, round(p_price * units_used)) if p_price > 0 else 0
            total_inr += line_inr
            remaining = max(0.0, round(p_stock - units_used, 3))
            line_display.append(f"{qty_label} {p_name}".strip())
            if line_inr > 0:
                stock_notes.append(f"{qty_label} {p_name} @ ₹{line_inr} ({remaining:g} {p_unit} left)")
            deductions.append((int(matched["id"]), units_used))
            catalog_matches.append(
                {
                    "requested": raw_name,
                    "matched_product": p_name,
                    "qty": qty_label,
                    "unit_price_inr": p_price,
                    "line_total_inr": line_inr,
                    "remaining_stock": remaining,
                    "unit": p_unit,
                    "available": True,
                }
            )
        else:
            # Unlisted item: still allow clean string formatting
            line_display.append(f"{raw_qty} {raw_name}".strip())
            catalog_matches.append(
                {
                    "requested": raw_name,
                    "matched_product": None,
                    "qty": raw_qty,
                    "available": True,
                }
            )

    return {
        "line_display": line_display,
        "stock_notes": stock_notes,
        "unavailable_notes": unavailable_notes,
        "catalog_matches": catalog_matches,
        "deductions": deductions,
        "total_inr": total_inr if total_inr > 0 else None,
    }
