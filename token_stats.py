import mmap
import os
import sys
import time
import argparse
from datetime import datetime

# 日志文件路径
LOG_FILE = os.path.expanduser("~/.gemini/my_telemetry.log")

def parse_flexible_time(time_str, is_end=False):
    """尝试解析多种时间格式"""
    formats = [
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%d %H:%M",
        "%Y-%m-%d"
    ]
    for fmt in formats:
        try:
            dt = datetime.strptime(time_str, fmt)
            if fmt == "%Y-%m-%d" and is_end:
                dt = dt.replace(hour=23, minute=59, second=59)
            return dt.timestamp()
        except ValueError:
            continue
    raise ValueError(f"无法解析时间格式: {time_str}")

def print_progress(current, total, bar_length=40):
    percent = float(current) / total
    arrow = '-' * int(round(percent * bar_length) - 1) + '>'
    spaces = ' ' * (bar_length - len(arrow))
    sys.stdout.write(f"\r进度: [{arrow}{spaces}] {int(percent * 100)}%")
    sys.stdout.flush()

def extract_number(mm, start_pos):
    """从指定位置开始提取数字"""
    # 跳过可能的空白字符 (空格, \n, \r, \t)
    curr = start_pos
    file_len = len(mm)
    while curr < file_len:
        char = mm[curr:curr+1]
        if char.isdigit():
            break
        curr += 1
    
    num_start = curr
    while curr < file_len:
        char = mm[curr:curr+1]
        if not (char.isdigit() or char == b'.'):
            break
        curr += 1
    
    try:
        if num_start == curr: return 0
        return int(float(mm[num_start:curr]))
    except ValueError:
        return 0

def analyze_tokens_robust(days=None, start_str=None, end_str=None):
    if not os.path.exists(LOG_FILE):
        print(f"错误: 找不到日志文件: {LOG_FILE}")
        return

    file_size = os.path.getsize(LOG_FILE)
    if file_size == 0:
        print("日志文件为空。" )
        return

    # 确定时间范围
    start_ts = 0.0
    end_ts = float('inf')
    time_desc = "所有时间"

    if days is not None:
        start_ts = time.time() - (days * 86400)
        time_desc = f"最近 {days} 天"
    
    if start_str:
        try:
            start_ts = parse_flexible_time(start_str)
            time_desc = f"从 {start_str} 开始"
        except ValueError as e:
            print(e)
            return

    if end_str:
        try:
            end_ts = parse_flexible_time(end_str, is_end=True)
            if start_str:
                time_desc += f" 到 {end_str}"
            else:
                time_desc = f"截止至 {end_str}"
        except ValueError as e:
            print(e)
            return

    print(f"正在分析日志文件 ({file_size / 1024 / 1024:.2f} MB)...")
    print(f"统计范围: {time_desc}")

    input_tokens = 0
    output_tokens = 0
    found_entries = 0
    
    KEY_TYPE_PREFIX = b'"type":'
    KEY_END_TIME = b'"endTime":'
    KEY_VALUE = b'"value":' 

    start_time = time.time()

    try:
        with open(LOG_FILE, "r+b") as f:
            with mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as mm:
                cursor = 0
                file_len = len(mm)
                
                while cursor < file_len:
                    if cursor % (10 * 1024 * 1024) == 0:
                        print_progress(cursor, file_len)

                    # 1. 找 "type":
                    next_pos = mm.find(KEY_TYPE_PREFIX, cursor)
                    if next_pos == -1: break 
                    
                    # 移动到 "type": 之后
                    val_start = next_pos + len(KEY_TYPE_PREFIX)
                    
                    # 往后读一小段（比如30个字节），看看是 "input" 还是 "output"
                    # 这里要处理可能的空格，比如 "type":   "input"
                    snippet = mm[val_start:val_start+30]
                    
                    token_type = None
                    # 检查 snippet 里是否包含 "input" 或 "output"
                    # 这种方式比 startswith 更宽容
                    if b'"input"' in snippet:
                        token_type = 'input'
                    elif b'"output"' in snippet:
                        token_type = 'output'
                    
                    # 如果不是 input/output (比如是 COUNTER)，就直接跳过
                    if not token_type:
                        cursor = val_start
                        continue

                    # 2. 找到了 input/output，现在在有限范围内找 endTime
                    # 范围设大一点 (2000字节)，防止 JSON 被格式化得太散
                    search_limit = min(val_start + 2000, file_len)
                    
                    time_pos = mm.find(KEY_END_TIME, val_start, search_limit)
                    if time_pos == -1:
                        cursor = val_start # 没找到时间，放弃这一条
                        continue
                    
                    # 3. 提取时间
                    ts_val = extract_number(mm, time_pos + len(KEY_END_TIME))
                    
                    # 4. 检查时间是否达标
                    if start_ts <= ts_val <= end_ts:
                        # 5. 找 value
                        val_pos = mm.find(KEY_VALUE, time_pos, search_limit)
                        if val_pos != -1:
                            count = extract_number(mm, val_pos + len(KEY_VALUE))
                            
                            found_entries += 1
                            if token_type == 'input':
                                input_tokens += count
                            else:
                                output_tokens += count
                    
                    # 移动游标
                    cursor = time_pos + 10

                print_progress(file_len, file_len)
                print()

    except Exception as e:
        print(f"\n读取日志出错: {e}")
        import traceback
        traceback.print_exc()
        return

    elapsed = time.time() - start_time
    
    print("-" * 40)
    print(f"📊 Token 统计报告")
    print("-" * 40)
    print(f"Input Tokens  (提问): {input_tokens:>12,}")
    print(f"Output Tokens (回答): {output_tokens:>12,}")
    print("-" * 40)
    print(f"Total Tokens  (总计): {input_tokens + output_tokens:>12,}")
    print("-" * 40)
    print(f"统计条目: {found_entries} (耗时: {elapsed:.2f}s)")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="高效统计 Gemini Token 使用量")
    parser.add_argument("--days", type=float, help="统计最近 N 天")
    parser.add_argument("--start", type=str, help="开始时间")
    parser.add_argument("--end", type=str, help="结束时间")
    
    args = parser.parse_args()
    
    if not any(vars(args).values()):
        args.days = 1

    analyze_tokens_robust(args.days, args.start, args.end)
