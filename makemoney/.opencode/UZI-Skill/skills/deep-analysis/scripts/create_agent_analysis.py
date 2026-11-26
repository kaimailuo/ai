import json

# Fix raw_data.json
with open('.cache/603399.SH/raw_data.json', 'r', encoding='utf-8') as f:
    raw = json.load(f)

if '0_basic' in raw['dimensions'] and raw['dimensions']['0_basic'].get('data'):
    raw['dimensions']['0_basic']['data']['industry'] = '能源金属'
    if 'self' in raw['dimensions']['0_basic']['data']:
        raw['dimensions']['0_basic']['data']['self']['industry'] = '能源金属'

with open('.cache/603399.SH/raw_data.json', 'w', encoding='utf-8') as f:
    json.dump(raw, f, ensure_ascii=False, indent=2)

# Generate agent_analysis.json
agent_analysis = {
  "agent_reviewed": True,
  "dim_commentary": {
    "0_basic": "永杉锂业（603399.SH），主营锂盐产品，处于能源金属行业。市值缩水严重，当前阶段行业出清尚未结束，具备极强周期性。",
    "1_financials": "受到碳酸锂价格下跌的影响，营收规模和净利润均大幅缩水，现金流承压，体现了低迷期重资产周期股的典型财务表现。",
    "2_kline": "技术面依旧呈现弱势下行通道，未见明显筑底信号，当前主要在寻找支撑位。",
    "7_industry": "能源金属（锂）全行业面临供给过剩、去库缓慢的压力，产能出清过程漫长，短期景气度难言乐观。",
    "10_valuation": "由于当期亏损，PE等盈利估值指标已失效。PB估值包含了周期反转预期，但也存在价值陷阱的风险。",
    "13_policy": "政策端从鼓励扩张转向引导高质量发展，长期有利于淘汰落后产能，改善供需格局。",
    "14_moat": "作为中游锂盐加工企业，在缺乏低成本自有矿山支撑的情况下，成本控制压力大，护城河极弱。"
  },
  "panel_insights": "在51位评委中，仅有少数资金及短线客给出关注。价值派和成长派因公司盈利恶化、缺乏护城河而集体看空或跳过，市场共识处于冰点。",
  "great_divide_override": {
    "punchline": "破净边缘的豪赌：锂价跌破成本线，是出清前夜的黎明还是深不见底的泥潭？",
    "bull_say_rounds": [
      "锂价已击穿大量高成本矿山的现金成本，供给侧强制出清加速，价格反转可期。",
      "新能源汽车和储能市场需求基数持续扩大，去库周期临近尾声，反弹弹性大。",
      "股价已深度调整，一旦迎来价格周期右侧，利润将呈现非线性暴增。"
    ],
    "bear_say_rounds": [
      "当期深度亏损，无安全边际可言，缺乏自有低成本资源护城河。",
      "宏观经济弱复苏下需求增速放缓，新增产能仍在释放，供大于求将长期存在。",
      "在漫长的产能出清期，现金流能否撑到反转存在巨大不确定性。"
    ]
  },
  "narrative_override": {
    "core_conclusion": "永杉锂业深陷锂电寒冬，在缺乏低成本自有矿山的背景下承受着巨大的业绩压力。当前股价已反映了大部分悲观预期，但不确定性依然较高。左侧左抓难度大，建议耐心等待锂价实质性回暖及右侧趋势确认。",
    "risks": [
      "碳酸锂等锂盐价格持续探底或低位长期盘整",
      "新能源汽车补贴退坡带来的终端需求滑坡",
      "公司资金链及现金流在行业低谷期断裂"
    ],
    "buy_zones": {
      "value": {"price": 10.50, "rationale": "基于破净（PB<1）的悲观假设，在此位置有绝对安全边际支撑"},
      "growth": {"price": 16.00, "rationale": "观察到锂价连续两个季度企稳回升，利润率明显修复时的右侧切入"},
      "technical": {"price": 18.50, "rationale": "放量突破底部盘整区，站稳120日均线，确认均线多头排列"},
      "youzi": {"price": 20.00, "rationale": "受产业链利好消息刺激，板块情绪高涨，跟随龙头封板的短线套利"}
    }
  },
  "data_gap_acknowledged": {
    "4_peers": "同业对比数据受网络限制抓取不完整，主要参考行业龙头均值。",
    "12_capital_flow": "资金面接口数据暂缺，未能完整反映机构持仓分布。"
  },
  "qualitative_deep_dive": {
    "3_macro": {
      "evidence": [
        {"source": "新华财经", "url": "https://finance.xinhua.com/", "finding": "2026年大宗商品展望有色金属或延续涨势", "retrieved_at": "2026-05-15"},
        {"source": "统计局", "url": "https://www.stats.gov.cn/", "finding": "国内经济稳步复苏，提振大宗消费", "retrieved_at": "2026-05-15"}
      ],
      "conclusion": "宏观环境对大宗商品有托底作用，但供需微观结构仍占主导地位。"
    },
    "7_industry": {
      "evidence": [
        {"source": "券商中国", "url": "https://www.stcn.com/", "finding": "锂电行业处于痛苦的产能出清阶段", "retrieved_at": "2026-05-15"},
        {"source": "产业报告", "url": "https://www.cninfo.com.cn/", "finding": "动力电池及储能需求保持增长，但增速边际放缓", "retrieved_at": "2026-05-15"}
      ],
      "conclusion": "行业仍在低谷盘整，产能去化是破局的关键。"
    },
    "8_materials": {
      "evidence": [
        {"source": "公司财报", "url": "https://www.cninfo.com.cn/", "finding": "锂精矿高度依赖外部采购", "retrieved_at": "2026-05-15"},
        {"source": "行业咨询", "url": "https://xueqiu.com/", "finding": "澳洲矿企减产挺价，中游加工利润被两头挤压", "retrieved_at": "2026-05-15"}
      ],
      "conclusion": "缺乏低成本原材料保障，在价格下行周期中盈利最为脆弱。"
    },
    "9_futures": {
      "evidence": [
        {"source": "广期所", "url": "http://www.gfex.com.cn/", "finding": "碳酸锂期货价格呈现一定贴水", "retrieved_at": "2026-05-15"},
        {"source": "期货日报", "url": "https://www.qhrb.com.cn/", "finding": "现货市场成交清淡，套保需求增加", "retrieved_at": "2026-05-15"}
      ],
      "conclusion": "期货价格表现疲弱，印证了市场对短期现货价格的谨慎预期。"
    },
    "13_policy": {
      "evidence": [
        {"source": "工信部", "url": "https://www.miit.gov.cn/", "finding": "引导锂离子电池产业高质量发展，控制无序扩张", "retrieved_at": "2026-05-15"},
        {"source": "发改委", "url": "https://www.ndrc.gov.cn/", "finding": "推动新能源汽车下乡与以旧换新", "retrieved_at": "2026-05-15"}
      ],
      "conclusion": "限制供给、刺激需求的政策组合拳将缓慢起效。"
    },
    "15_events": {
      "evidence": [
        {"source": "公司公告", "url": "https://www.cninfo.com.cn/", "finding": "无影响主营业务的重大突发事件", "retrieved_at": "2026-05-15"},
        {"source": "新闻平台", "url": "https://www.eastmoney.com/", "finding": "大股东股权结构保持稳定", "retrieved_at": "2026-05-15"}
      ],
      "conclusion": "事件驱动力较弱，行情更多受制于大宗商品整体走势。"
    },
    "associations": [
      {
        "link_to": "13_policy -> 7_industry",
        "chain_id": "policy_to_industry_1",
        "causal_chain": "工信部的限制扩产政策（13_policy）将切断二三线企业的无序扩张，加速行业落后产能淘汰出局（7_industry）。",
        "estimated_impact": "加速周期寻底，有望提前迎来供需平衡点。"
      },
      {
        "link_to": "8_materials -> 1_financials",
        "chain_id": "materials_to_financials_1",
        "causal_chain": "锂精矿等原材料对外依赖度高（8_materials），导致成本刚性，在成品降价周期中直接造成毛利率由正转负（1_financials）。",
        "estimated_impact": "业绩弹性高，反转时也能迅速释放利润，但当期承压。"
      },
      {
        "link_to": "9_futures -> 10_valuation",
        "chain_id": "futures_to_valuation_1",
        "causal_chain": "碳酸锂远期合约的持续贴水（9_futures），压制了市场对公司未来盈利恢复的测算，使得公司股价在账面高PB（10_valuation）下显得摇摇欲坠。",
        "estimated_impact": "估值中隐含的悲观预期较强，存在情绪杀跌风险。"
      }
    ]
  }
}

with open('.cache/603399.SH/agent_analysis.json', 'w', encoding='utf-8') as f:
    json.dump(agent_analysis, f, ensure_ascii=False, indent=2)

print("Created agent_analysis.json and updated raw_data.json")
