#!/usr/bin/env python3
"""本次 0.2.16 → 0.2.21 升级：备份、断网副本演练与独立切换步骤。

仅在服务器以 sudo 执行。日志、快照和凭据始终留在 700 权限的升级目录。
不自动回退数据库，不发送模型请求；每个阶段均须显式调用。
"""
import datetime
import hashlib
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request

ROOT = Path('/opt/modeldock-sub2api')
WORK = ROOT / 'upgrade-0.2.21-20261116'
OLD = 'weishaw/sub2api:0.2.16@sha256:799e9b4ee9e3164f13fe74f4df93022048cb902eda533b98fe5751c883eb1a7c'
NEW = 'weishaw/sub2api:0.2.21@sha256:868c15f3c729af05896c94b3456d91a68bc81dce50c4d7b4557682df7ca92c13'
NET = 'modeldock-upgrade-0221-isolated'
PG = 'modeldock-upgrade-0221-postgres'
REDIS = 'modeldock-upgrade-0221-redis'
APP = 'modeldock-upgrade-0221-app'
COMPOSE = ['docker', 'compose', '--env-file', str(ROOT / '.env'), '-f', str(ROOT / 'compose.yaml')]
os.umask(0o077)
WORK.mkdir(mode=0o700, exist_ok=True)


def run(args, *, timeout=120, input=None, logfile='commands.log'):
    result = subprocess.run(args, input=input, capture_output=True, timeout=timeout)
    with (WORK / logfile).open('ab') as log:
        # 不记录命令行参数，避免意外写入凭据。
        log.write(result.stdout + result.stderr + b'\n')
    if result.returncode:
        raise RuntimeError(f'终端操作失败（退出码 {result.returncode}）；私有日志：{WORK / logfile}')
    return result.stdout


def sql(query, rehearsal=False):
    command = ['docker', 'exec', '-i', PG] if rehearsal else COMPOSE + ['exec', '-T', 'postgres']
    return run(command + ['psql', '-v', 'ON_ERROR_STOP=1', '-U', 'sub2api', '-d', 'sub2api', '-Atqc', query], timeout=60).decode().strip()


def snapshot(rehearsal=False):
    tables = {
        'users': 'id,status,balance,concurrency,rpm_limit',
        'api_keys': 'id,user_id,group_id,key,status,quota,quota_used,expires_at,rate_limit_5h,rate_limit_1d,rate_limit_7d',
        'accounts': 'id,platform,type,credentials,status,schedulable,concurrency,priority',
        'groups': 'id,platform,status,subscription_type,rate_multiplier,allow_image_generation',
        'account_groups': 'account_id,group_id,priority',
        'settings': 'key,value',
    }
    result = {}
    for table, columns in tables.items():
        order = 'account_id,group_id' if table == 'account_groups' else 'key' if table == 'settings' else 'id'
        rows = sql(f'SELECT row_to_json(t) FROM (SELECT {columns} FROM {table} ORDER BY {order}) t;', rehearsal).splitlines()
        # 快照仅保存摘要，不把 Key、上游认证或设置值写入结果。
        result[table] = {'rows': len(rows), 'sha256': hashlib.sha256('\n'.join(rows).encode()).hexdigest()}
    result['usage_logs'] = {'rows': int(sql('SELECT count(*) FROM usage_logs;', rehearsal))}
    result['migrations'] = sql('SELECT filename FROM schema_migrations ORDER BY filename;', rehearsal).splitlines()
    return result


def save(name, value):
    path = WORK / name
    temp = path.with_suffix(path.suffix + '.tmp')
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
    temp.chmod(0o600)
    temp.replace(path)


def backup(label):
    run(['flock', '-w', '60', '/run/modeldock-sub2api-backup.lock', str(ROOT / 'backup.sh')], timeout=180, logfile='backup.log')
    checksums = max((ROOT / 'backups').glob('backup-*.sha256'), key=lambda path: path.stat().st_mtime)
    run(['sha256sum', '-c', str(checksums)], timeout=60)
    stamp = checksums.name.removeprefix('backup-').removesuffix('.sha256')
    result = {'checksums': str(checksums), 'database': str(ROOT / 'backups' / f'database-{stamp}.dump'), 'config': str(ROOT / 'backups' / f'config-{stamp}.tar.gz')}
    save(f'{label}-backup.json', result)
    return result


def backup_in_root(label):
    # 校验清单保存相对于部署目录的路径。
    previous = Path.cwd()
    try:
        os.chdir(ROOT)
        return backup(label)
    finally:
        os.chdir(previous)


def wait_postgres():
    for _ in range(60):
        result = subprocess.run(['docker', 'exec', PG, 'pg_isready', '-U', 'sub2api', '-d', 'sub2api'], capture_output=True)
        if result.returncode == 0:
            return
        time.sleep(1)
    raise RuntimeError('演练 PostgreSQL 未就绪')


def wait_health(rehearsal=False):
    for _ in range(120):
        try:
            if rehearsal:
                result = subprocess.run(['docker', 'exec', APP, 'wget', '-q', '-T', '3', '-O', '/dev/null', 'http://127.0.0.1:8080/health'], capture_output=True, timeout=6)
                if result.returncode == 0:
                    return
            else:
                with urllib.request.urlopen('http://127.0.0.1:18080/health', timeout=3) as response:
                    if response.status == 200:
                        return
        except (OSError, subprocess.TimeoutExpired):
            pass
        time.sleep(2)
    raise RuntimeError('应用健康检查未通过；保留现场，禁止盲目回退数据库')


def prepare():
    if (WORK / 'rehearsal-result.json').exists():
        raise RuntimeError('本次演练已完成，不重复创建')
    deployment = (ROOT / 'compose.yaml').read_text()
    if OLD not in deployment:
        raise RuntimeError('正式部署镜像与预期不符')
    save('original-images.json', json.loads(run(['docker', 'inspect', 'modeldock-sub2api-sub2api-1', '--format', '{{json .Image}}'])))
    shutil.copy2(ROOT / 'compose.yaml', WORK / 'compose.before.yaml')
    b = backup_in_root('rehearsal')
    before = snapshot()
    save('production-before-rehearsal.json', before)
    containers = json.loads(run(['docker', 'inspect', 'modeldock-sub2api-sub2api-1']))
    environment = dict(entry.split('=', 1) for entry in containers[0]['Config']['Env'] if '=' in entry)
    config = json.loads(run(COMPOSE + ['config', '--format', 'json']))
    db_password = secrets.token_urlsafe(36)
    redis_password = secrets.token_urlsafe(36)
    environment.update(DATABASE_HOST=PG, DATABASE_PASSWORD=db_password, DATABASE_MAX_OPEN_CONNS='5', DATABASE_MAX_IDLE_CONNS='2', REDIS_HOST=REDIS, REDIS_PASSWORD=redis_password, REDIS_POOL_SIZE='8', REDIS_MIN_IDLE_CONNS='1', MCP_PUBLIC_URL='')
    for name, values in [('app.env', environment), ('postgres.env', {'POSTGRES_USER': 'sub2api', 'POSTGRES_DB': 'sub2api', 'POSTGRES_PASSWORD': db_password}), ('redis.env', {'REDISCLI_AUTH': redis_password})]:
        if any('\n' in value for value in values.values()):
            raise RuntimeError('凭据包含换行，拒绝生成 env 文件')
        (WORK / name).write_text('\n'.join(f'{key}={value}' for key, value in values.items()) + '\n')
    shutil.copytree(ROOT / 'data', WORK / 'data', ignore=shutil.ignore_patterns('logs'), dirs_exist_ok=False)
    (WORK / 'postgres').mkdir()
    (WORK / 'redis').mkdir()
    run(['docker', 'network', 'create', '--internal', '--label', 'modeldock.upgrade=0.2.21', NET])
    run(['docker', 'run', '-d', '--name', PG, '--network', NET, '--memory', '256m', '--cpus', '0.3', '--env-file', str(WORK / 'postgres.env'), '-e', 'PGDATA=/var/lib/postgresql/data', '-v', f'{WORK / "postgres"}:/var/lib/postgresql/data', config['services']['postgres']['image'], 'postgres', '-c', 'max_connections=15', '-c', 'shared_buffers=32MB'])
    wait_postgres()
    with Path(b['database']).open('rb') as source:
        result = subprocess.run(['docker', 'exec', '-i', PG, 'pg_restore', '-U', 'sub2api', '-d', 'sub2api', '--no-owner', '--no-privileges', '--exit-on-error'], stdin=source, capture_output=True, timeout=120)
        (WORK / 'restore.log').write_bytes(result.stdout + result.stderr)
        if result.returncode:
            raise RuntimeError('副本恢复失败，正式数据库未修改')
    restored = snapshot(True)
    save('rehearsal-before.json', restored)
    # 仅操作断网副本：禁止调度真实上游，网络同时阻止后台访问公网。
    sql('UPDATE accounts SET schedulable=false;', True)
    baseline = snapshot(True)
    run(['docker', 'run', '-d', '--name', REDIS, '--network', NET, '--memory', '96m', '--cpus', '0.1', '--env-file', str(WORK / 'redis.env'), '-v', f'{WORK / "redis"}:/data', config['services']['redis']['image'], 'redis-server', '--maxmemory', '32mb', '--maxmemory-policy', 'noeviction', '--requirepass', redis_password])
    run(['docker', 'run', '-d', '--name', APP, '--network', NET, '--memory', '1024m', '--cpus', '0.7', '--env-file', str(WORK / 'app.env'), '-v', f'{WORK / "data"}:/app/data', NEW])
    try:
        wait_health(True)
    finally:
        run(['docker', 'logs', APP], logfile='rehearsal-app.log')
    after = snapshot(True)
    save('rehearsal-after.json', after)
    checks = {table: baseline[table] == after[table] for table in ['users', 'api_keys', 'accounts', 'groups', 'account_groups', 'usage_logs']}
    result = {'health': True, 'internal_network': json.loads(run(['docker', 'network', 'inspect', NET]))[0]['Internal'], 'business_data_preserved': checks, 'new_migrations': sorted(set(after['migrations']) - set(restored['migrations'])), 'production_untouched': True}
    save('rehearsal-result.json', result)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    if not all(checks.values()):
        raise RuntimeError('演练发现业务字段变化，必须先核对，不能切换正式服务')
    run(['docker', 'stop', APP, REDIS, PG], timeout=90)


def cutover():
    result = json.loads((WORK / 'rehearsal-result.json').read_text())
    if not result['health'] or not result['internal_network'] or not all(result['business_data_preserved'].values()):
        raise RuntimeError('演练不满足切换条件')
    current = (ROOT / 'compose.yaml').read_text()
    if current.count(OLD) != 1:
        raise RuntimeError('正式镜像与预期不符，禁止重复升级')
    # ACME 路径不受影响；只在本次操作期间阻止新的业务流量。
    maintenance = ROOT / 'nginx' / 'upgrade-maintenance.conf'
    if maintenance.exists():
        raise RuntimeError('已有维护文件，须人工核对')
    maintenance.write_text('map $uri $modeldock_upgrade_maintenance { default 1; ~^/.well-known/acme-challenge/ 0; }\n')
    nginx = ROOT / 'nginx' / 'default.conf'
    original_nginx = nginx.read_text()
    shutil.copy2(nginx, WORK / 'nginx.before.conf')
    # 仅 HTTPS 业务入口维护；HTTP 续证和跳转保持不变。
    marker = '    listen 443 ssl;'
    if original_nginx.count(marker) != 1:
        raise RuntimeError('Nginx 配置不符合预期')
    nginx.write_text(original_nginx.replace(marker, marker + '\n    if ($modeldock_upgrade_maintenance) { return 503; }'))
    run(COMPOSE + ['exec', '-T', 'proxy', 'nginx', '-t'])
    run(COMPOSE + ['exec', '-T', 'proxy', 'nginx', '-s', 'reload'])
    save('cutover-state.json', {'stage': 'maintenance', 'started_at': datetime.datetime.now(datetime.timezone.utc).isoformat()})
    # 给既有请求时间收尾，再停止唯一写入的业务应用。
    time.sleep(10)
    run(COMPOSE + ['stop', '-t', '90', 'sub2api'], timeout=120)
    before = snapshot()
    save('production-before-cutover.json', before)
    b = backup_in_root('cutover')
    # 先校验 Compose 的解析结果，只替换应用镜像。
    temp = ROOT / 'compose.upgrade.tmp.yaml'
    temp.write_text(current.replace(OLD, NEW))
    run(['docker', 'compose', '--env-file', str(ROOT / '.env'), '-f', str(temp), 'config', '--quiet'])
    temp.replace(ROOT / 'compose.yaml')
    save('cutover-state.json', {'stage': 'starting_new_image', 'backup': b})
    run(COMPOSE + ['up', '-d', '--no-deps', 'sub2api'], timeout=120)
    try:
        wait_health()
    finally:
        run(COMPOSE + ['logs', '--tail', '250', 'sub2api'], logfile='production-new-app.log')
    after = snapshot()
    save('production-after-cutover.json', after)
    checks = {table: before[table] == after[table] for table in ['users', 'api_keys', 'accounts', 'groups', 'account_groups', 'usage_logs']}
    if not all(checks.values()):
        save('cutover-state.json', {'stage': 'business_data_check_requires_review', 'checks': checks})
        raise RuntimeError('业务数据摘要发生变化，保持维护窗口等待核对；未自动回退')
    # 旧 Nginx worker 可能缓存旧容器地址，恢复入口时必须重新解析。
    nginx.write_text(original_nginx)
    maintenance.unlink()
    run(COMPOSE + ['exec', '-T', 'proxy', 'nginx', '-t'])
    run(COMPOSE + ['exec', '-T', 'proxy', 'nginx', '-s', 'reload'])
    summary = {'stage': 'completed', 'image': NEW, 'business_data_preserved': checks, 'new_migrations': sorted(set(after['migrations']) - set(before['migrations'])), 'backup': b, 'finished_at': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'model_requests_sent': 0}
    save('cutover-state.json', summary)
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    try:
        if sys.argv[1:] == ['rehearse']:
            prepare()
        elif sys.argv[1:] == ['cutover']:
            cutover()
        else:
            raise RuntimeError('仅支持 rehearse 或 cutover，需要分别显式执行')
    except Exception as error:
        # 不输出可能包含凭据的命令行和服务端原始错误。
        print(json.dumps({'status': 'stopped', 'error_type': type(error).__name__, 'detail': str(error) if type(error) is RuntimeError else '请核对服务器私有日志；未输出底层敏感信息'}, ensure_ascii=False))
        sys.exit(1)
