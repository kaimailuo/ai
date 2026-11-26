from ddgs import DDGS
import json

try:
    with DDGS() as ddgs:
        results = list(ddgs.text("锂板块 碳酸锂 走势 行情 研报 2026", max_results=10))
        for r in results:
            print(f"Title: {r['title']}")
            print(f"Body: {r['body']}\n")
except Exception as e:
    import traceback
    traceback.print_exc()
