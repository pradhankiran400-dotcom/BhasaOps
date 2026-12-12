import json
import os
from dotenv import load_dotenv
from openai import OpenAI
from backend.schemas import ExtractedAction

load_dotenv()

adaption_client = OpenAI(
    api_key=os.getenv("ADAPTION_API_KEY", "missing"),
    base_url=os.getenv("ADAPTION_BASE_URL", "https://api.adaptionlabs.ai/v1"),
)

featherless_client = OpenAI(
    api_key=os.getenv("FEATHERLESS_API_KEY", "missing"),
    base_url=os.getenv("FEATHERLESS_BASE_URL", "https://api.featherless.ai/v1"),
)

EXTRACTION_PROMPT = (
    "Extract intent (check_order, cancel_order, create_order, initiate_refund, unknown), "
    "order_id (string or null), customer_name (string or null), recent_only (boolean), "
    "items (list of {name, qty}), and language (odia_mixed, hinglish, hindi, english). "
    "Do NOT require order_id for cancel_order/initiate_refund if customer_name or recent_only applies. "
    "Return ONLY valid JSON."
)


def extract_action_json(
    user_message: str,
    catalog_hint: str = "",
    recent_orders_hint: str = "",
) -> ExtractedAction:
    parts = [EXTRACTION_PROMPT]
    if catalog_hint:
        parts.append(catalog_hint)
    if recent_orders_hint:
        parts.append(recent_orders_hint)
    sys_prompt = "\n".join(parts)
    resp = adaption_client.chat.completions.create(
        model=os.getenv("ADAPTION_MODEL"),
        messages=[
            {"role": "system", "content": sys_prompt},
            {"role": "user", "content": user_message},
        ],
        temperature=0,
    )
    raw = resp.choices[0].message.content.strip()
    if raw.startswith("```"):
        raw = raw.strip("`").removeprefix("json").strip()
    data = json.loads(raw)
    return ExtractedAction(**data)


def generate_user_reply(user_message: str, language: str, tool_result: str) -> str:
    prompt = (
        f"You are a polite Indian store assistant. Reply in {language} matching the user's tone. "
        f"Keep it to 1-2 short sentences based ONLY on this database result: {tool_result}"
    )
    resp = featherless_client.chat.completions.create(
        model=os.getenv("FEATHERLESS_MODEL", "Qwen/Qwen2.5-72B-Instruct"),
        messages=[
            {"role": "system", "content": prompt},
            {"role": "user", "content": user_message},
        ],
        temperature=0.3,
    )
    return resp.choices[0].message.content.strip()