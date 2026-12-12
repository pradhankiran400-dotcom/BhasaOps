import json
import os
from dotenv import load_dotenv
from openai import OpenAI

load_dotenv()

client = OpenAI(
    api_key=os.getenv("GROQ_API_KEY"),
    base_url="https://api.groq.com/openai/v1",
)

SYSTEM_PROMPT = (
    "You are BhashaOps, a strict JSON tool-call extractor for Indian MSME orders. "
    "Extract intent, order_id, items, and language from Odia, Hindi, or Hinglish messages. "
    "Return ONLY valid JSON."
)

GEN_PROMPT = """Generate 25 diverse, realistic Indian customer messages for a local grocery/D2C store in Odia-English (romanized Odia like 'mora order cancel karidia', 'kete time lagiba', '2kg chaula pathaidia'), Hinglish, and Hindi with natural typos.

Cover all 4 intents equally: check_order, cancel_order, create_order, initiate_refund.
Return ONLY a valid JSON object with a single key "samples" containing a list of objects:
{"user": "...", "target": {"intent": "...", "order_id": "1042" or null, "items": [{"name": "...", "qty": "..."}], "language": "odia_mixed" | "hinglish" | "hindi"}}
"""


def generate_batch():
    resp = client.chat.completions.create(
        model="openai/gpt-oss-120b",
        messages=[{"role": "user", "content": GEN_PROMPT}],
        response_format={"type": "json_object"},
        temperature=0.8,
    )
    return json.loads(resp.choices[0].message.content)["samples"]


def to_jsonl_row(sample):
    return {
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": sample["user"]},
            {"role": "assistant", "content": json.dumps(sample["target"], ensure_ascii=False)},
        ]
    }


def main():
    os.makedirs("data", exist_ok=True)
    all_samples = []

    # 12 batches x 25 = ~300 rows (1 minute mein ban jayega)
    for i in range(12):
        try:
            batch = generate_batch()
            all_samples.extend(batch)
            print(f"Batch {i+1}/12 done — total {len(all_samples)} rows")
        except Exception as e:
            print(f"Batch {i+1} skipped: {e}")

    # 85% train, 15% test (Before vs After benchmark ke liye)
    split = int(len(all_samples) * 0.85)
    train_data, test_data = all_samples[:split], all_samples[split:]

    with open("data/train.jsonl", "w", encoding="utf-8") as f:
        for s in train_data:
            f.write(json.dumps(to_jsonl_row(s), ensure_ascii=False) + "\n")

    with open("data/test.jsonl", "w", encoding="utf-8") as f:
        for s in test_data:
            f.write(json.dumps(to_jsonl_row(s), ensure_ascii=False) + "\n")

    print(f"Saved {len(train_data)} train rows & {len(test_data)} test rows.")


if __name__ == "__main__":
    main()