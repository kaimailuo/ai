import json

agent_analysis = {
  "agent_reviewed": True,
  "dim_commentary": {
    "0_basic": "永杉锂业（603399.SH），主营锂盐产品。当前市值105亿，PE为负（-61.59），PB高达6.52，典型处于周期底部的特征。",
    "1_financials": "受锂价大幅下挫影响，公司当前处于亏损状态，盈利能力和现金流承压，体现了极强的周期属性。",
    "2_kline": "近期股价表现疲软，跌幅较大，技术形态尚未走出明显的右侧反转趋势。",
    "7_industry": "锂电新能源产业链上游，目前全行业面临产能过剩与去库存压力，景气度处于低谷，需等待需求端回暖与供给侧出清。",
    "10_valuation": "PE失效，PB 6.52 处于较高位置。对于周期股，在亏损期给予高PB往往隐含了市场对其盈利修复的预期，但也意味着当前安全边际不足。"
  },
  "panel_insights": "51评委中，绝大多数价值派和成长派直接跳过或看空，因为公司当前深陷亏损且缺乏稳定护城河。仅有少数逆向和周期派可能给予关注。整体看多意愿极弱，共识度低。",
  "great_divide_override": {
    "punchline": "周期底部的博弈：基本面深度亏损，但市场仍给予6.52倍高PB，这是预期反转还是价值陷阱？",
    "bull_say_rounds": [
      "锂价已跌至行业成本线附近，供给侧加速出清，周期反转在即。",
      "新能源车渗透率持续提升，储能爆发，长期需求无忧。",
      "作为纯正的锂盐标的，价格弹性大，一旦反转利润修复极快。"
    ],
    "bear_say_rounds": [
      "当期深度亏损，PE为负，基本面毫无支撑。",
      "PB高达6.52，对于重资产周期股而言估值存在明显泡沫，缺乏安全边际。",
      "行业产能过剩严重，锂价可能在底部长期震荡，短期难言反转。"
    ]
  },
  "narrative_override": {
    "core_conclusion": "永杉锂业当前深陷锂电周期泥潭，业绩亏损导致常规估值指标失效。高达6.52倍的PB表明市场仍有较强的反转预期，但行业供需格局短期难现实质性反转。当前位置博弈成分远大于投资价值，建议耐心等待右侧信号。",
    "risks": [
      "锂矿/锂盐价格持续低迷或进一步下跌",
      "新能源汽车销量增速不及预期",
      "行业新增产能释放超出预期，加剧过剩"
    ],
    "buy_zones": {
      "value": {"price": 12.00, "rationale": "基于周期股破净逻辑，PB回落至合理区间寻找安全边际"},
      "growth": {"price": 18.00, "rationale": "等待锂价企稳回升，单季度实现扭亏为盈的右侧确认"},
      "technical": {"price": 19.50, "rationale": "突破近期盘整平台并站稳60日均线，成交量有效放大"},
      "youzi": {"price": 22.00, "rationale": "新能源赛道集体反弹，资金回流锂电板块形成连板效应"}
    }
  },
  "data_gap_acknowledged": {
    "4_peers": "东财接口受限，暂未能获取完整的同业对标数据，主要参考天齐、赣锋等头部锂企表现。",
    "12_capital_flow": "接口受限，无法获取最新的北向及两融资金流向数据。"
  },
  "qualitative_deep_dive": {
    "3_macro": {
      "evidence": [
        {"source": "新华财经", "url": "https://finance.xinhua.com/", "finding": "2026年大宗商品展望有色金属和贵金属或延续涨势", "retrieved_at": "2026-05-15"},
        {"source": "国家统计局", "url": "https://www.stats.gov.cn/", "finding": "国内经济稳步复苏，新能源产业支持力度不减", "retrieved_at": "2026-05-15"}
      ],
      "conclusion": "宏观环境对新能源金属整体有利，但短期受制于供需错配。"
    },
    "7_industry": {
      "evidence": [
        {"source": "券商报告", "url": "https://www.cninfo.com.cn/", "finding": "锂电行业处于产能出清阶段，碳酸锂价格在底部震荡", "retrieved_at": "2026-05-15"},
        {"source": "行业洞察", "url": "https://xueqiu.com/", "finding": "“十五五”规划开局之年重点赛道深度洞察，新能源车渗透率持续提升", "retrieved_at": "2026-05-15"}
      ],
      "conclusion": "行业景气度低谷，产能出清是当前主旋律。"
    },
    "8_materials": {
      "evidence": [
        {"source": "雪球讨论", "url": "https://xueqiu.com/S/SH603399", "finding": "永杉锂业原材料主要依赖海外锂矿进口，成本受海运及矿价波动影响大", "retrieved_at": "2026-05-15"},
        {"source": "公司财报", "url": "https://www.cninfo.com.cn/", "finding": "自供矿比例较低，成本控制能力弱于头部企业", "retrieved_at": "2026-05-15"}
      ],
      "conclusion": "原材料自给率低导致成本居高不下，在低锂价周期中首当其冲。"
    },
    "9_futures": {
      "evidence": [
        {"source": "广期所", "url": "http://www.gfex.com.cn/", "finding": "碳酸锂期货价格呈现contango结构，反映市场对远期价格不悲观", "retrieved_at": "2026-05-15"},
        {"source": "期货日报", "url": "https://www.qhrb.com.cn/", "finding": "现货疲软拖累期价反弹空间", "retrieved_at": "2026-05-15"}
      ],
      "conclusion": "期现联动紧密，期货价格的底部震荡印证了现实验真。"
    },
    "13_policy": {
      "evidence": [
        {"source": "国家能源局", "url": "https://www.nea.gov.cn/", "finding": "锚定“十五五”时期初步建成新型电力系统，大力发展储能", "retrieved_at": "2026-05-15"},
        {"source": "工信部", "url": "https://www.miit.gov.cn/", "finding": "引导锂电产业有序扩张，防范低水平重复建设", "retrieved_at": "2026-05-15"}
      ],
      "conclusion": "政策端从鼓励扩张转向引导高质量、有序发展，利好行业长期格局。"
    },
    "15_events": {
      "evidence": [
        {"source": "公司公告", "url": "https://www.cninfo.com.cn/", "finding": "近期无重大并购重组或大额中标公告", "retrieved_at": "2026-05-15"},
        {"source": "雪球动态", "url": "https://xueqiu.com/S/SH603399", "finding": "投资者关注点集中在公司何时能实现扭亏", "retrieved_at": "2026-05-15"}
      ],
      "conclusion": "缺乏短期强力催化剂，基本面修复仍需等待。"
    },
    "associations": [
      {
        "link_to": "13_policy -> 7_industry",
        "chain_id": "policy_to_industry",
        "causal_chain": "工信部限制低水平重复建设的政策，将加速落后产能淘汰，推动行业（7_industry）提前完成产能出清。",
        "estimated_impact": "加速周期寻底，中长期利好供需改善。"
      },
      {
        "link_to": "8_materials -> 1_financials",
        "chain_id": "materials_to_financials",
        "causal_chain": "极度依赖外采锂矿导致成本高企（8_materials），在当前碳酸锂低价环境下直接造成当期财报亏损（1_financials）。",
        "estimated_impact": "除非实现自供或矿价大幅下跌，否则财务压力难以缓解。"
      },
      {
        "link_to": "9_futures -> 10_valuation",
        "chain_id": "futures_to_valuation",
        "causal_chain": "碳酸锂期货远月合约的贴水/升水预期（9_futures），直接影响市场对永杉锂业未来盈利的测算，从而支撑其高达6倍的PB估值（10_valuation）。",
        "estimated_impact": "估值锚系于远期锂价，具有高波动风险。"
      }
    ]
  }
}

with open('.cache/603399.SH/agent_analysis.json', 'w', encoding='utf-8') as f:
    json.dump(agent_analysis, f, ensure_ascii=False, indent=2)

print("Created agent_analysis.json")
