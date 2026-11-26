#!/bin/bash

LOG_FILE="$HOME/.gemini/my_telemetry.log"
BACKUP_DIR="$HOME/.gemini/logs_backup"
DO_BACKUP=false
AUTO_CONFIRM=false

# 帮助信息
usage() {
    echo "用法: $0 [选项]"
    echo "  -b, --backup   清空前备份日志文件 (gzip 压缩)"
    echo "  -y, --yes      自动确认，跳过询问"
    echo "  -h, --help     显示此帮助"
    exit 1
}

# 参数解析
while [[ "$#" -gt 0 ]]; do
    case $1 in
        -b|--backup) DO_BACKUP=true ;;
        -y|--yes) AUTO_CONFIRM=true ;;
        -h|--help) usage ;;
        *) echo "未知参数: $1"; usage ;;
    esac
    shift
done

if [ ! -f "$LOG_FILE" ]; then
    echo "❌ 错误: 找不到日志文件 $LOG_FILE"
    exit 1
fi

OLD_SIZE=$(du -h "$LOG_FILE" | cut -f1)
echo "当前日志文件大小: $OLD_SIZE"

# 确认逻辑
if [ "$AUTO_CONFIRM" = false ]; then
    if [ "$DO_BACKUP" = true ]; then
        read -p "即将备份并清空日志。确定吗？(y/n) " -n 1 -r
    else
        read -p "⚠️  警告: 即将永久清空日志（无备份）。确定吗？(y/n) " -n 1 -r
    fi
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        echo "已取消。"
        exit 0
    fi
fi

# 执行备份
if [ "$DO_BACKUP" = true ]; then
    mkdir -p "$BACKUP_DIR"
    TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
    BACKUP_FILE="$BACKUP_DIR/telemetry_$TIMESTAMP.log.gz"
    
    echo "正在备份到 $BACKUP_FILE ..."
    gzip -c "$LOG_FILE" > "$BACKUP_FILE"
    
    if [ $? -eq 0 ]; then
        echo "✅ 备份成功。"
    else
        echo "❌ 备份失败，终止清理操作。"
        exit 1
    fi
fi

# 清空文件
: > "$LOG_FILE"
NEW_SIZE=$(du -h "$LOG_FILE" | cut -f1)

echo "✅ 日志已清空。"
echo "大小变化: $OLD_SIZE -> $NEW_SIZE"