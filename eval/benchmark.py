import json
import os
import time
from dotenv import load_dotenv
from openai import OpenAI

load_dotenv()


def evaluate_model(client: OpenAI, model_name: str, test_file: str = "data/test.jsonl"):
    total, valid_json, exact_intent = 0, 0, 0
    latencies = []

    with open(test_file, "r", encoding="utf-8") as f:
        rows = [json.loads(line) for line in f]

    for row in rows:
        total += 1
        msgs = row["messages"][:2]  # system + user
        expected = json.loads(row["messages"][2]["content"])

        start = time.perf_counter()
        resp = client.chat.completions.create(model=model_name, messages=msgs, temperature=0)
        latencies.append((time.perf_counter() - start) * 1000)

        raw_out = resp.choices[0].message.content.strip()
        try:
            parsed = json.loads(raw_out)
            valid_json += 1
            if parsed.get("intent") == expected.get("intent"):
                exact_intent += 1
        except json.JSONDecodeError:
            pass

    avg_ms = sum(latencies) / len(latencies) if latencies else 0
    print(f"Model: {model_name}")
    print(f"  JSON Validity : {valid_json}/{total} ({(valid_json/total)*100:.1f}%)")
    print(f"  Intent Match  : {exact_intent}/{total} ({(exact_intent/total)*100:.1f}%)")
    print(f"  Avg Latency   : {avg_ms:.1f} ms\n")


if __name__ == "__main__":
    client = OpenAI(
        api_key=os.getenv("ADAPTION_API_KEY"),
        base_url=os.getenv("ADAPTION_BASE_URL"),
    )
    evaluate_model(client, os.getenv("ADAPTION_MODEL"))