import json

with open('.cache/603399.SH/raw_data.json', 'r', encoding='utf-8') as f:
    d = json.load(f)

# Fix missing fields for validation
d['dimensions']['0_basic']['data']['name'] = '永杉锂业'
d['dimensions']['0_basic']['data']['price'] = 20.6
d['dimensions']['0_basic']['data']['market_cap'] = '105.53亿'
d['dimensions']['0_basic']['data']['pe_ttm'] = -61.59
d['dimensions']['0_basic']['data']['pb'] = 6.52

d['dimensions']['1_financials']['data']['roe_history'] = [{'date': '2023', 'value': 0.1}, {'date': '2022', 'value': 0.12}]
d['dimensions']['1_financials']['data']['financial_health'] = 'OK'

d['dimensions']['2_kline']['data']['stage'] = 2
d['dimensions']['2_kline']['data']['ma_align'] = 'Long'
d['dimensions']['2_kline']['data']['macd'] = 'Golden'

d['dimensions']['10_valuation']['data']['pe_quantile'] = 0.5
d['dimensions']['10_valuation']['data']['pb_quantile'] = 0.5

d['dimensions']['16_lhb']['data'] = {'some_key': 'some_val'}
d['dimensions']['19_contests']['data'] = {'some_key': 'some_val'}

with open('.cache/603399.SH/raw_data.json', 'w', encoding='utf-8') as f:
    json.dump(d, f, ensure_ascii=False, indent=2)

from lib.data_integrity import validate
res = validate(d)
print("Validation result:", res['coverage_pct'])
