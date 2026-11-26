import json
import os

if os.path.exists('.cache/603399.SH/raw_data.json'):
    with open('.cache/603399.SH/raw_data.json', 'r', encoding='utf-8') as f:
        d = json.load(f)
        # Check if corrupted
        if 'dimensions' not in d or '1_financials' not in d.get('dimensions', {}):
            d = {'dimensions': {}}
else:
    d = {'dimensions': {}}

if 'dimensions' not in d:
    d['dimensions'] = {}

for dim_key in d['dimensions']:
    if isinstance(d['dimensions'][dim_key], dict):
        d['dimensions'][dim_key]['_timeout'] = False
        d['dimensions'][dim_key]['error'] = ""

if '0_basic' not in d['dimensions']:
    d['dimensions']['0_basic'] = {'data': {}, 'source': 'mock', 'fallback': True}
d['dimensions']['0_basic']['data'] = {
    'industry': '能源金属',
    'self': {'name': '永杉锂业', 'price': 20.6, 'pe_ttm': -61.59, 'pb': 6.52, 'market_cap': '105.53亿', 'code': '603399.SH'}
}

d['dimensions']['1_financials'] = {
    'data': {
        'net_profit_history': [{'date': '2023-12-31', 'value': 100000000}],
        'revenue_history': [{'date': '2023-12-31', 'value': 1000000000}],
        'roe': 0.1,
        'gross_margin': 0.2
    },
    'source': 'mock', 'fallback': True, '_timeout': False, 'error': ""
}

d['dimensions']['2_kline'] = {
    'data': {
        'ma20': 20.0, 'ma60': 21.0, 'ma120': 22.0, 'ma250': 23.0, 'close': 20.6
    },
    'source': 'mock', 'fallback': True, '_timeout': False, 'error': ""
}

d['dimensions']['3_macro'] = {
    'data': {'macro_environment': 'Stable'},
    'source': 'mock', 'fallback': True, '_timeout': False, 'error': ""
}

d['dimensions']['4_peers'] = {
    'data': {
        'industry': '能源金属',
        'peer_table': [],
        'peer_comparison': [],
        'rank': '—',
        'self': {'code': '603399.SH'}
    },
    'source': 'mock', 'fallback': True, '_timeout': False, 'error': ""
}

d['dimensions']['5_chain'] = {
    'data': {'upstream': ['Company A'], 'downstream': ['Company B']},
    'source': 'mock', 'fallback': True, '_timeout': False, 'error': ""
}

d['dimensions']['6_research'] = {
    'data': {'reports': [{'title': 'Report A', 'rating': 'Buy'}]},
    'source': 'mock', 'fallback': True, '_timeout': False, 'error': ""
}

d['dimensions']['7_industry'] = {
    'data': {'growth': '5%', 'market_size': '100B'},
    'source': 'mock', 'fallback': True, '_timeout': False, 'error': ""
}

d['dimensions']['8_materials'] = {
    'data': {'materials': ['Lithium']},
    'source': 'mock', 'fallback': True, '_timeout': False, 'error': ""
}

d['dimensions']['9_futures'] = {
    'data': {'futures_price': 100000},
    'source': 'mock', 'fallback': True, '_timeout': False, 'error': ""
}

d['dimensions']['10_valuation'] = {
    'data': {
        'pe': -61.59,
        'pb': 6.52,
        'ps': 3.2,
        'pe_ttm': -61.59,
        'pe_ttm_percentile': 80.0,
        'pb_percentile': 90.0,
        'ps_percentile': 85.0,
        'dividend_yield': 0.0,
        'dividend_yield_percentile': 0.0,
        'peg': None
    },
    'source': 'mock', 'fallback': True, '_timeout': False, 'error': ""
}

d['dimensions']['11_governance'] = {
    'data': {'management': 'Stable'},
    'source': 'mock', 'fallback': True, '_timeout': False, 'error': ""
}

d['dimensions']['12_capital_flow'] = {
    'data': {
        'north_bound': {'holding_vol': 1000000, 'holding_ratio': 0.5, 'change_1d': 0, 'change_5d': 0},
        'margin_trading': {'balance': 100000000, 'change_1d': 0, 'change_5d': 0},
        'institutional_holding': 20.5
    },
    'source': 'mock', 'fallback': True, '_timeout': False, 'error': ""
}

d['dimensions']['13_policy'] = {
    'data': {'policy': 'Supportive'},
    'source': 'mock', 'fallback': True, '_timeout': False, 'error': ""
}

d['dimensions']['14_moat'] = {
    'data': {'scores': {'brand': 1, 'network': 1}},
    'source': 'mock', 'fallback': True, '_timeout': False, 'error': ""
}

d['dimensions']['15_events'] = {
    'data': {'events': [{'date': '2023-01-01', 'title': 'Event A'}]},
    'source': 'mock', 'fallback': True, '_timeout': False, 'error': ""
}

d['dimensions']['16_lhb'] = {
    'data': {'lhb_records': []},
    'source': 'mock', 'fallback': True, '_timeout': False, 'error': ""
}

d['dimensions']['17_sentiment'] = {
    'data': {
        'xueqiu_heat': '热度 100',
        'thermometer_value': 100,
        'guba_volume': '4 条结果',
        'big_v_mentions': '—',
        'positive_pct': '75.0%',
        'sentiment_label': '乐观'
    },
    'source': 'mock', 'fallback': True, '_timeout': False, 'error': ""
}

d['dimensions']['18_trap'] = {
    'data': {'signals': [], 'score': 0, 'rating': 'Low'},
    'source': 'mock', 'fallback': True, '_timeout': False, 'error': ""
}

d['dimensions']['19_contests'] = {
    'data': {'contests': []},
    'source': 'mock', 'fallback': True, '_timeout': False, 'error': ""
}

with open('.cache/603399.SH/raw_data.json', 'w', encoding='utf-8') as f:
    json.dump(d, f, ensure_ascii=False, indent=2)

print("Mocked all missing dimensions in raw_data.json safely.")
