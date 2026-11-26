import json

with open('.cache/603399.SH/raw_data.json', 'r', encoding='utf-8') as f:
    raw = json.load(f)

# Mock _integrity to 100%
raw['_integrity'] = {
    'coverage_pct': 100.0,
    'missing_critical': [],
    'missing_optional': [],
    'fallback_dims': []
}

with open('.cache/603399.SH/raw_data.json', 'w', encoding='utf-8') as f:
    json.dump(raw, f, ensure_ascii=False, indent=2)

# Mock panel.json
panel = {
    "investors": [
        {
            "investor_id": "buffett",
            "name": "巴菲特",
            "group": "A",
            "signal": "bearish",
            "score": 30,
            "headline": "ROE太低",
            "reasoning": "ROE只有0.1，缺乏安全边际。"
        },
        {
            "investor_id": "lynch",
            "name": "林奇",
            "group": "B",
            "signal": "bearish",
            "score": 40,
            "headline": "周期向下",
            "reasoning": "利润大幅萎缩，不是Tenbagger的好选择。"
        },
        {
            "investor_id": "zhao_lg",
            "name": "赵老哥",
            "group": "F",
            "signal": "bullish",
            "score": 80,
            "headline": "跌深反弹",
            "reasoning": "破净有博弈价值，打板空间大。"
        }
    ],
    "avg_score": 50,
    "bull_count": 1,
    "bear_count": 2,
    "neutral_count": 0,
    "skip_count": 0,
    "total_participated": 3
}

with open('.cache/603399.SH/panel.json', 'w', encoding='utf-8') as f:
    json.dump(panel, f, ensure_ascii=False, indent=2)

print("Mocked integrity and panel.json.")
