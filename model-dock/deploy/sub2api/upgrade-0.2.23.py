#!/usr/bin/env python3
"""2026-11-20 的一次性 Sub2API 0.2.21 → 0.2.23 升级。

仅在目标服务器以 sudo 分阶段执行；不发送模型请求，不自动回退数据库。
命令输出只在内存处理，不将账号、Key、容器环境或原始日志写入操作记录。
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
import urllib.request

ROOT = Path('/opt/modeldock-sub2api')
WORK = ROOT / 'upgrade-0.2.23-20261120'
OLD = 'weishaw/sub2api:0.2.21@sha256:868c15f3c729af05896c94b3456d91a68bc81dce50c4d7b4557682df7ca92c13'
NEW = 'weishaw/sub2api:0.2.23@sha256:149ddcb8a1c013d1b4d0f3fef86f19e7971d0853befc65d3dbe9996855c53f98'
NET = 'modeldock-upgrade-0223-isolated'
PG, REDIS, APP = [f'modeldock-upgrade-0223-{suffix}' for suffix in ['postgres', 'redis', 'app']]
COMPOSE = ['docker', 'compose', '--env-file', str(ROOT / '.env'), '-f', str(ROOT / 'compose.yaml')]
EXPECTED = [
    '251_group_force_openai_ultrafast.sql',
    '251_group_usage_rollup_nonblocking_build.sql',
    '252_channel_pricing_ultrafast_multiplier.sql',
]
TABLES = [
    'users', 'api_keys', 'accounts', 'groups', 'account_groups', 'settings',
    'proxies', 'user_allowed_groups', 'user_group_rate_multipliers',
    'user_group_rpm_overrides', 'user_subscriptions', 'user_platform_quotas',
    'channels', 'channel_model_pricing', 'subscription_plans',
    'payment_provider_instances', 'payment_orders', 'redeem_codes',
    'usage_logs',
]
os.umask(0o077)


def save(name, value):
    p = WORK / name
    temp = p.with_suffix(p.suffix + '.tmp')
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
    temp.chmod(0o600)
    temp.replace(p)


def run(args, *, timeout=120, input=None):
    p = subprocess.run(args, input=input, capture_output=True, timeout=timeout)
    if p.returncode:
        # 不输出可能含认证材料的命令、stdout、stderr 或异常参数。
        raise RuntimeError(f'远程子命令失败，退出码 {p.returncode}；请按阶段检查，原始输出未公开')
    return p.stdout


def sql(query, rehearsal=False):
    prefix = ['docker', 'exec', '-i', PG] if rehearsal else COMPOSE + ['exec', '-T', 'postgres']
    return run(prefix + ['psql', '-v', 'ON_ERROR_STOP=1', '-U', 'sub2api', '-d', 'sub2api', '-Atqc', query], timeout=60).decode().strip()


def schema():
    names = ','.join("'" + name + "'" for name in TABLES)
    data = sql(f"SELECT json_build_object('table',table_name,'column',column_name) FROM information_schema.columns WHERE table_schema='public' AND table_name IN ({names}) ORDER BY table_name,ordinal_position;")
    result = {}
    for line in data.splitlines():
        item = json.loads(line)
        # 时间戳会随后台刷新变化，不属于本次业务配置指纹。
        if item['column'] not in ['updated_at', 'last_used_at', 'last_login_at']:
            result.setdefault(item['table'], []).append(item['column'])
    assert all(t in result for t in ['users', 'api_keys', 'accounts', 'groups', 'settings', 'usage_logs'])
    save('schema-before.json', result)
    return result


def snapshot(rehearsal=False):
    columns = json.loads((WORK / 'schema-before.json').read_text())
    result = {}
    for table, fields in columns.items():
        quoted = ','.join('"' + name + '"' for name in fields)
        # 固定升级前的列集合，新增默认列另行检查；完整行只在内存存在。
        rows = sql(f'SELECT row_to_json(t) FROM (SELECT {quoted} FROM "{table}") t;', rehearsal).splitlines()
        result[table] = {'rows': len(rows), 'sha256': hashlib.sha256('\n'.join(sorted(rows)).encode()).hexdigest()}
    result['migrations'] = sql('SELECT filename FROM schema_migrations ORDER BY filename;', rehearsal).splitlines()
    return result


def compare(before, after):
    return {name: before[name] == after[name] for name in before if name != 'migrations'}


def backup(label):
    run(['flock', '-w', '60', '/run/modeldock-sub2api-backup.lock', str(ROOT / 'backup.sh')], timeout=240)
    manifest = max((ROOT / 'backups').glob('backup-*.sha256'), key=lambda p: p.stat().st_mtime)
    for line in manifest.read_text().splitlines():
        digest, name = line.split(maxsplit=1)
        p = ROOT / name.strip()
        assert p.parent == ROOT / 'backups'
        assert hashlib.sha256(p.read_bytes()).hexdigest() == digest
    stamp = manifest.name.removeprefix('backup-').removesuffix('.sha256')
    result = {'database': str(ROOT / 'backups' / f'database-{stamp}.dump'), 'config': str(ROOT / 'backups' / f'config-{stamp}.tar.gz'), 'checksums': str(manifest)}
    save(f'{label}-backup.json', result)
    return result


def wait_ready(kind):
    for _ in range(90):
        try:
            if kind == 'postgres':
                p = subprocess.run(['docker', 'exec', PG, 'pg_isready', '-U', 'sub2api', '-d', 'sub2api'], capture_output=True, timeout=5)
                if p.returncode == 0:
                    return
            elif kind == 'rehearsal':
                p = subprocess.run(['docker', 'exec', APP, 'wget', '-q', '-T', '3', '-O', '/dev/null', 'http://127.0.0.1:8080/health'], capture_output=True, timeout=6)
                if p.returncode == 0:
                    return
            else:
                with urllib.request.urlopen('http://127.0.0.1:18080/health', timeout=3) as r:
                    if r.status == 200:
                        return
        except (OSError, subprocess.TimeoutExpired):
            pass
        time.sleep(2)
    raise RuntimeError('等待健康检查超时；保留现场，不自动回退数据库')


def rehearse():
    assert not (WORK / 'rehearsal-result.json').exists(), '演练已完成，拒绝重复执行'
    assert OLD in (ROOT / 'compose.yaml').read_text(), '正式镜像与预期不符'
    assert not (WORK / 'data').exists(), '已有演练目录，先检查现场'
    shutil.copy2(ROOT / 'compose.yaml', WORK / 'compose.before.yaml')
    shutil.copy2(ROOT / 'nginx/default.conf', WORK / 'nginx.before.conf')
    schema()
    b = backup('rehearsal')
    config = json.loads(run(COMPOSE + ['config', '--format', 'json']))
    existing = json.loads(run(['docker', 'inspect', 'modeldock-sub2api-sub2api-1']))[0]
    environment = dict(e.split('=', 1) for e in existing['Config']['Env'] if '=' in e)
    pg_password, redis_password = secrets.token_urlsafe(36), secrets.token_urlsafe(36)
    environment.update(DATABASE_HOST=PG, DATABASE_PASSWORD=pg_password, DATABASE_MAX_OPEN_CONNS='5', DATABASE_MAX_IDLE_CONNS='2', REDIS_HOST=REDIS, REDIS_PASSWORD=redis_password, REDIS_POOL_SIZE='8', REDIS_MIN_IDLE_CONNS='1', MCP_PUBLIC_URL='')
    for name, values in [('app.env', environment), ('postgres.env', {'POSTGRES_USER': 'sub2api', 'POSTGRES_DB': 'sub2api', 'POSTGRES_PASSWORD': pg_password}), ('redis.env', {'REDISCLI_AUTH': redis_password})]:
        assert not any('\n' in v for v in values.values()), 'env 字段含换行'
        (WORK / name).write_text('\n'.join(f'{k}={v}' for k, v in values.items()) + '\n')
    shutil.copytree(ROOT / 'data', WORK / 'data', ignore=shutil.ignore_patterns('logs'))
    for name in ['postgres', 'redis']:
        (WORK / name).mkdir()
    run(['docker', 'network', 'create', '--internal', '--label', 'modeldock.upgrade=0.2.23', NET])
    try:
        run(['docker', 'run', '-d', '--name', PG, '--network', NET, '--memory', '256m', '--cpus', '0.3', '--env-file', str(WORK / 'postgres.env'), '-e', 'PGDATA=/var/lib/postgresql/data', '-v', f'{WORK / "postgres"}:/var/lib/postgresql/data', config['services']['postgres']['image'], 'postgres', '-c', 'max_connections=15', '-c', 'shared_buffers=32MB'])
        wait_ready('postgres')
        with Path(b['database']).open('rb') as source:
            p = subprocess.run(['docker', 'exec', '-i', PG, 'pg_restore', '-U', 'sub2api', '-d', 'sub2api', '--no-owner', '--no-privileges', '--exit-on-error'], stdin=source, capture_output=True, timeout=180)
        assert p.returncode == 0, '副本数据库恢复未完成'
        sql('UPDATE accounts SET schedulable=false;', True)
        before = snapshot(True)
        save('rehearsal-before.json', before)
        run(['docker', 'run', '-d', '--name', REDIS, '--network', NET, '--memory', '96m', '--cpus', '0.1', '--env-file', str(WORK / 'redis.env'), '-v', f'{WORK / "redis"}:/data', config['services']['redis']['image'], 'redis-server', '--maxmemory', '32mb', '--maxmemory-policy', 'noeviction', '--requirepass', redis_password])
        run(['docker', 'run', '-d', '--name', APP, '--network', NET, '--memory', '1024m', '--cpus', '0.7', '--env-file', str(WORK / 'app.env'), '-v', f'{WORK / "data"}:/app/data', NEW])
        wait_ready('rehearsal')
        after = snapshot(True)
        save('rehearsal-after.json', after)
        checks = compare(before, after)
        migrations = sorted(set(after['migrations']) - set(before['migrations']))
        internal = json.loads(run(['docker', 'network', 'inspect', NET]))[0]['Internal']
        no_forced_ultrafast = sql('SELECT count(*) FROM groups WHERE force_openai_ultrafast;', True) == '0'
        result = {'health': True, 'internal_network': internal, 'business_data_preserved': checks, 'new_migrations': migrations, 'ultrafast_not_enabled': no_forced_ultrafast, 'model_requests_sent': 0}
        assert all(checks.values()) and migrations == EXPECTED and internal and no_forced_ultrafast, '演练结果需要复核，禁止正式切换'
        save('rehearsal-result.json', result)
        print(json.dumps(result, ensure_ascii=False, indent=2), flush=True)
    finally:
        for name in [APP, REDIS, PG]:
            p = subprocess.run(['docker', 'inspect', name], capture_output=True, timeout=10)
            if p.returncode == 0:
                run(['docker', 'stop', '-t', '15', name], timeout=30)


def preserve_rollback(b):
    target = WORK / 'rollback'
    target.mkdir(mode=0o700)
    for source in [Path(b['database']), Path(b['config']), Path(b['checksums']), WORK / 'compose.before.yaml', WORK / 'nginx.before.conf']:
        dest = target / source.name
        shutil.copy2(source, dest)
        dest.chmod(0o600)
    (target / 'SHA256SUMS').write_text(''.join(f'{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.name}\n' for p in sorted(target.iterdir()) if p.is_file()))
    p = subprocess.run(['sha256sum', '-c', 'SHA256SUMS'], cwd=target, capture_output=True, timeout=60)
    assert p.returncode == 0, '独立回退材料校验未通过'


def cutover():
    result = json.loads((WORK / 'rehearsal-result.json').read_text())
    assert result['health'] and result['internal_network'] and all(result['business_data_preserved'].values())
    assert result['new_migrations'] == EXPECTED and result['ultrafast_not_enabled']
    current = (ROOT / 'compose.yaml').read_text()
    assert current.count(OLD) == 1 and current == (WORK / 'compose.before.yaml').read_text(), '正式 Compose 已变化，禁止覆盖'
    nginx = ROOT / 'nginx/default.conf'
    original_nginx = (WORK / 'nginx.before.conf').read_text()
    assert nginx.read_text() == original_nginx, 'Nginx 已变化，禁止覆盖'
    maintenance = ROOT / 'nginx/upgrade-maintenance.conf'
    assert not maintenance.exists()
    marker = '    listen 443 ssl;'
    assert original_nginx.count(marker) == 1
    maintenance.write_text('map $uri $modeldock_upgrade_maintenance { default 1; ~^/.well-known/acme-challenge/ 0; }\n')
    nginx.write_text(original_nginx.replace(marker, marker + '\n    if ($modeldock_upgrade_maintenance) { return 503; }'))
    run(COMPOSE + ['exec', '-T', 'proxy', 'nginx', '-t'])
    run(COMPOSE + ['exec', '-T', 'proxy', 'nginx', '-s', 'reload'])
    save('cutover-state.json', {'stage': 'maintenance', 'started_at': datetime.datetime.now(datetime.timezone.utc).isoformat()})
    time.sleep(10)
    run(COMPOSE + ['stop', '-t', '90', 'sub2api'], timeout=120)
    before = snapshot()
    save('production-before-cutover.json', before)
    b = backup('cutover')
    preserve_rollback(b)
    private = {name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest() for name in ['.env', 'admin-access.json', 'nginx/proxy-common.inc']}
    save('private-configuration-before.json', private)
    temp = ROOT / 'compose.upgrade.tmp.yaml'
    temp.write_text(current.replace(OLD, NEW))
    run(['docker', 'compose', '--env-file', str(ROOT / '.env'), '-f', str(temp), 'config', '--quiet'])
    temp.replace(ROOT / 'compose.yaml')
    save('cutover-state.json', {'stage': 'starting_new_image', 'backup': b})
    run(COMPOSE + ['up', '-d', '--no-deps', 'sub2api'], timeout=120)
    wait_ready('production')
    after = snapshot()
    save('production-after-cutover.json', after)
    checks = compare(before, after)
    migrations = sorted(set(after['migrations']) - set(before['migrations']))
    save('cutover-checks.json', {'checks': checks, 'new_migrations': migrations})
    assert all(checks.values()) and migrations == EXPECTED, '正式数据摘要发生变化，保持维护并复核，未自动回退'
    assert sql('SELECT count(*) FROM groups WHERE force_openai_ultrafast;') == '0'
    assert all(hashlib.sha256((ROOT / n).read_bytes()).hexdigest() == value for n, value in private.items())
    nginx.write_text(original_nginx)
    maintenance.unlink()
    run(COMPOSE + ['exec', '-T', 'proxy', 'nginx', '-t'])
    run(COMPOSE + ['exec', '-T', 'proxy', 'nginx', '-s', 'reload'])
    summary = {'stage': 'completed', 'image': NEW, 'business_data_preserved': checks, 'new_migrations': migrations, 'backup': b, 'rollback_directory': str(WORK / 'rollback'), 'finished_at': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'model_requests_sent': 0}
    save('cutover-state.json', summary)
    print(json.dumps(summary, ensure_ascii=False, indent=2), flush=True)


if __name__ == '__main__':
    try:
        WORK.mkdir(mode=0o700, exist_ok=True)
        if sys.argv[1:] == ['rehearse']:
            rehearse()
        elif sys.argv[1:] == ['cutover']:
            cutover()
        else:
            raise RuntimeError('仅支持 rehearse 或 cutover，阶段须分别显式执行')
    except Exception as error:
        print(json.dumps({'status': 'stopped', 'error_type': type(error).__name__, 'detail': str(error) if type(error) in [RuntimeError, AssertionError] else '底层输出未公开，需按阶段检查'}, ensure_ascii=False), flush=True)
        sys.exit(1)
