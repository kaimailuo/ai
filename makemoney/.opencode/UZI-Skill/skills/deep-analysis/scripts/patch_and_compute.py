import json
from lib.pipeline.score_fns import score_dimensions
from lib.investor_evaluator import evaluate_all
from compute_deep_methods import compute_dim_20, compute_dim_21, compute_dim_22
from lib.stock_features import extract_features

with open('.cache/603399.SH/raw_data.json', 'r') as f:
    raw = json.load(f)

# Mock 10_valuation
# ... this is not needed here anymore as we'll run force_mock_all.py first which writes raw_data.json correctly.

dimensions_scored = score_dimensions(raw)

with open('.cache/603399.SH/dimensions.json', 'w', encoding='utf-8') as f:
    json.dump(dimensions_scored, f, ensure_ascii=False, indent=2)

_features_pre = extract_features(raw, dimensions_scored)
raw['features'] = _features_pre

raw["dimensions"]["20_valuation_models"] = compute_dim_20(_features_pre, raw)
raw["dimensions"]["21_research_workflow"] = compute_dim_21(_features_pre, raw, raw["dimensions"]["20_valuation_models"]["data"])
raw["dimensions"]["22_deep_methods"] = compute_dim_22(_features_pre, raw, raw["dimensions"]["20_valuation_models"]["data"], raw["dimensions"]["21_research_workflow"]["data"])

with open('.cache/603399.SH/raw_data.json', 'w') as f:
    json.dump(raw, f, ensure_ascii=False, indent=2)

features = extract_features(raw, dimensions_scored)
panel = evaluate_all(features)
with open('.cache/603399.SH/panel.json', 'w', encoding='utf-8') as f:
    json.dump(panel, f, ensure_ascii=False, indent=2)
print("Panel, dimensions and dim 20-22 computed and saved.")
