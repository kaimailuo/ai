import akshare as ak
import pandas as pd

# 1. 碳酸锂期货主连行情
try:
    lc_futures = ak.futures_zh_spot(symbol="lc2411", market="CFFE", adjust='0')
    print("碳酸锂期货价格信息:")
    print(lc_futures)
except Exception as e:
    print("无法获取期货数据:", e)

# 2. 行业资讯 - 碳酸锂/锂电池
try:
    news = ak.stock_info_global_sina()
    # news is a dataframe, we can filter by keywords
    pass
except Exception as e:
    pass

# 3. 锂电池板块代表性股票走势 (赣锋锂业 002460, 天齐锂业 002466)
try:
    print("\n赣锋锂业近期行情:")
    gf = ak.stock_zh_a_hist(symbol="002460", period="daily", start_date="20240401", adjust="qfq")
    print(gf.tail(5))
    
    print("\n天齐锂业近期行情:")
    tq = ak.stock_zh_a_hist(symbol="002466", period="daily", start_date="20240401", adjust="qfq")
    print(tq.tail(5))
except Exception as e:
    print("获取股票数据失败:", e)
