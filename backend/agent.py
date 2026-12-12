import inspect
from typing import TypedDict

from langgraph.graph import END, StateGraph

from backend.catalog_matcher import (
    build_catalog_prompt_hint,
    build_recent_orders_prompt_hint,
    extract_customer_name_from_text,
    normalize_order_items_with_catalog,
    resolve_customer_name,
)
from backend.database import (
    GUEST_OWNER_ID,
    create_new_order,
    deduct_product_stock,
    find_cancellable_order,
    get_all_customers,
    get_all_products,
    get_order,
    get_recent_active_orders,
    normalize_owner_id,
    update_order_status,
)
from backend.llm_clients import extract_action_json, generate_user_reply


class AgentState(TypedDict, total=False):
    user_message: str
    owner_user_id: str
    extracted_json: dict
    tool_result: str
    reply: str


def extract_node(state: AgentState) -> AgentState:
    owner_id = normalize_owner_id(state.get("owner_user_id") or GUEST_OWNER_ID)
    products = get_all_products(owner_id)
    recent_orders = get_recent_active_orders(owner_id, limit=5)
    catalog_hint = build_catalog_prompt_hint(products)
    recent_hint = build_recent_orders_prompt_hint(recent_orders)

    sig = inspect.signature(extract_action_json)
    kwargs = {}
    if "catalog_hint" in sig.parameters:
        kwargs["catalog_hint"] = catalog_hint
    if "recent_orders_hint" in sig.parameters:
        kwargs["recent_orders_hint"] = recent_hint
    action = extract_action_json(state["user_message"], **kwargs)
    return {**state, "owner_user_id": owner_id, "extracted_json": action.model_dump()}


def execute_tool_node(state: AgentState) -> AgentState:
    owner_id = normalize_owner_id(state.get("owner_user_id") or GUEST_OWNER_ID)
    action = dict(state.get("extracted_json") or {})
    intent = action.get("intent")
    order_id = action.get("order_id")
    customer_name = action.get("customer_name")

    if intent == "check_order" and order_id:
        order = get_order(order_id, owner_user_id=owner_id)
        result = (
            f"Order #{order_id} ({order['items']}, ₹{order['amount']}) is currently '{order['status']}'."
            if order
            else f"Order #{order_id} not found in your store ledger."
        )
    elif intent == "cancel_order":
        inferred_customer = customer_name or extract_customer_name_from_text(state.get("user_message", ""))
        if inferred_customer and not action.get("customer_name"):
            action["customer_name"] = inferred_customer

        resolution = find_cancellable_order(
            owner_id,
            order_id=order_id,
            customer_name=inferred_customer,
            window_minutes=30,
        )
        if resolution["status"] == "found":
            target = resolution["order"]
            target_id = target["order_id"]
            update_order_status(target_id, "Cancelled", owner_user_id=owner_id)
            action["resolved_order_id"] = target_id
            result = (
                f"Order #{target_id} ({target['items']}) for {target['customer']} has been cancelled."
            )
        else:
            result = resolution["message"]
    elif intent == "initiate_refund":
        inferred_customer = customer_name or extract_customer_name_from_text(state.get("user_message", ""))
        resolution = find_cancellable_order(
            owner_id,
            order_id=order_id,
            customer_name=inferred_customer,
            window_minutes=30,
        )
        if resolution["status"] == "found":
            target = resolution["order"]
            target_id = target["order_id"]
            update_order_status(target_id, "Refund Initiated", owner_user_id=owner_id)
            action["resolved_order_id"] = target_id
            result = f"Refund initiated for Order #{target_id} ({target['items']})."
        else:
            result = resolution["message"]
    elif intent == "create_order" and action.get("items"):
        products = get_all_products(owner_id)
        customers = get_all_customers(owner_id)
        norm = normalize_order_items_with_catalog(action["items"], products)
        action["catalog_matches"] = norm["catalog_matches"]

        if not norm["line_display"] and norm["unavailable_notes"]:
            unavail_str = "; ".join(norm["unavailable_notes"])
            result = f"Cannot place order because item is unavailable: {unavail_str}."
        else:
            items_str = ", ".join(norm["line_display"])
            resolved_customer = resolve_customer_name(
                state.get("user_message", ""),
                customers,
                extracted_customer_name=customer_name,
            )
            action["customer_name"] = resolved_customer
            new_id = create_new_order(
                items_str,
                customer=resolved_customer,
                owner_user_id=owner_id,
                amount_inr=norm["total_inr"],
            )
            for prod_id, used_qty in norm["deductions"]:
                deduct_product_stock(prod_id, owner_id, used_qty)

            details = f"New order #{new_id} created for {resolved_customer}: {items_str}."
            if norm["stock_notes"]:
                total_part = f" Total: ₹{norm['total_inr']}." if norm["total_inr"] else ""
                details += f" Catalog pricing: {', '.join(norm['stock_notes'])}.{total_part}"
            if norm["unavailable_notes"]:
                details += f" Note — unavailable items skipped: {'; '.join(norm['unavailable_notes'])}."
            result = details
    else:
        result = "Could not identify a valid order action. Ask the user for their order ID or items."

    return {**state, "owner_user_id": owner_id, "extracted_json": action, "tool_result": result}


def reply_node(state: AgentState) -> AgentState:
    lang = (state.get("extracted_json") or {}).get("language", "hinglish")
    reply = generate_user_reply(state["user_message"], lang, state["tool_result"])
    return {**state, "reply": reply}


builder = StateGraph(AgentState)
builder.add_node("extract", extract_node)
builder.add_node("execute_tool", execute_tool_node)
builder.add_node("generate_reply", reply_node)

builder.set_entry_point("extract")
builder.add_edge("extract", "execute_tool")
builder.add_edge("execute_tool", "generate_reply")
builder.add_edge("generate_reply", END)

bhashaops_graph = builder.compile()
