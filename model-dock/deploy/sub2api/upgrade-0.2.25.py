#!/usr/bin/env python3
"""2026-11-26 一次性升级 0.2.23 → 0.2.25；复用已校验的备份、快照工具。

依赖同目录原始 upgrade-0.2.23.py，SHA-256 校验后只导入其工具函数。
仅以 sudo 在目标服务器分别执行 rehearse/cutover，不调用模型或自动回退。
"""
import datetime
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import time

HELPER = Path(__file__).with_name('upgrade-0.2.23.py')
HELPER_SHA256 = '13b75bf86ced7d7e0bdc0b0440b431b4e19db4fbb936ed2cbb08d2690f3f690f'
ROOT = Path('/opt/modeldock-sub2api')
WORK = ROOT / 'upgrade-0.2.25-20261126'
OLD = 'weishaw/sub2api:0.2.23@sha256:149ddcb8a1c013d1b4d0f3fef86f19e7971d0853befc65d3dbe9996855c53f98'
NEW = 'weishaw/sub2api:0.2.25@sha256:f4dcb7e9cc0f0d4006abb425391c9521331013764720f08b0f111059d6a78e18'
NET = 'modeldock-upgrade-0225-isolated'
PG, REDIS, APP = [f'modeldock-upgrade-0225-{s}' for s in ['postgres', 'redis', 'app']]
COMPOSE = ['docker', 'compose', '--env-file', str(ROOT / '.env'), '-f', str(ROOT / 'compose.yaml')]
os.umask(0o077)


def load_utilities():
    if hashlib.sha256(HELPER.read_bytes()).hexdigest() != HELPER_SHA256:
        raise RuntimeError('工具脚本摘要不符，未开始操作')
    spec = importlib.util.spec_from_file_location('sub2api_upgrade_utilities', HELPER)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    for key in ['ROOT', 'WORK', 'OLD', 'NEW', 'NET', 'PG', 'REDIS', 'APP', 'COMPOSE']:
        setattr(module, key, globals()[key])
    return module


def rehearse(u):
    assert not (WORK / 'rehearsal-result.json').exists(), '已演练，拒绝重复执行'
    assert not (WORK / 'data').exists(), '已有副本目录，先核对现场'
    assert OLD in (ROOT / 'compose.yaml').read_text(), '正式镜像与预期不符'
    nginx = (ROOT / 'nginx/default.conf').read_text()
    assert nginx.count('client_max_body_size 64m;') == 1
    for source, target in [('compose.yaml', 'compose.before.yaml'), ('nginx/default.conf', 'nginx.before.conf'), ('nginx-https.conf', 'nginx-template.before.conf')]:
        shutil.copy2(ROOT / source, WORK / target)
        (WORK / target).chmod(0o600)
    u.schema()
    backup = u.backup('rehearsal')
    config = json.loads(u.run(COMPOSE + ['config', '--format', 'json']))
    production = json.loads(u.run(['docker', 'inspect', 'modeldock-sub2api-sub2api-1']))[0]
    environment = dict(v.split('=', 1) for v in production['Config']['Env'] if '=' in v)
    pg_password, redis_password = secrets.token_urlsafe(36), secrets.token_urlsafe(36)
    environment.update(DATABASE_HOST=PG, DATABASE_PASSWORD=pg_password, DATABASE_MAX_OPEN_CONNS='5', DATABASE_MAX_IDLE_CONNS='2', REDIS_HOST=REDIS, REDIS_PASSWORD=redis_password, REDIS_POOL_SIZE='8', REDIS_MIN_IDLE_CONNS='1', MCP_PUBLIC_URL='')
    for name, values in [('app.env', environment), ('postgres.env', {'POSTGRES_USER': 'sub2api', 'POSTGRES_DB': 'sub2api', 'POSTGRES_PASSWORD': pg_password}), ('redis.env', {'REDISCLI_AUTH': redis_password})]:
        assert not any('\n' in value for value in values.values())
        (WORK / name).write_text('\n'.join(f'{key}={value}' for key, value in values.items()) + '\n')
    shutil.copytree(ROOT / 'data', WORK / 'data', ignore=shutil.ignore_patterns('logs'))
    for name in ['postgres', 'redis']:
        (WORK / name).mkdir()
    u.run(['docker', 'network', 'create', '--internal', '--label', 'modeldock.upgrade=0.2.25', NET])
    try:
        u.run(['docker', 'run', '-d', '--name', PG, '--network', NET, '--memory', '256m', '--cpus', '0.3', '--env-file', str(WORK / 'postgres.env'), '-e', 'PGDATA=/var/lib/postgresql/data', '-v', f'{WORK / "postgres"}:/var/lib/postgresql/data', config['services']['postgres']['image'], 'postgres', '-c', 'max_connections=15', '-c', 'shared_buffers=32MB'])
        u.wait_ready('postgres')
        with Path(backup['database']).open('rb') as source:
            p = subprocess.run(['docker', 'exec', '-i', PG, 'pg_restore', '-U', 'sub2api', '-d', 'sub2api', '--no-owner', '--no-privileges', '--exit-on-error'], stdin=source, capture_output=True, timeout=180)
        assert p.returncode == 0, '副本数据库恢复未完成'
        u.sql('UPDATE accounts SET schedulable=false;', True)
        before = u.snapshot(True)
        u.save('rehearsal-before.json', before)
        u.run(['docker', 'run', '-d', '--name', REDIS, '--network', NET, '--memory', '96m', '--cpus', '0.1', '--env-file', str(WORK / 'redis.env'), '-v', f'{WORK / "redis"}:/data', config['services']['redis']['image'], 'redis-server', '--maxmemory', '32mb', '--maxmemory-policy', 'noeviction', '--requirepass', redis_password])
        u.run(['docker', 'run', '-d', '--name', APP, '--network', NET, '--memory', '1024m', '--cpus', '0.7', '--env-file', str(WORK / 'app.env'), '-v', f'{WORK / "data"}:/app/data', NEW])
        u.wait_ready('rehearsal')
        after = u.snapshot(True)
        u.save('rehearsal-after.json', after)
        checks = u.compare(before, after)
        internal = json.loads(u.run(['docker', 'network', 'inspect', NET]))[0]['Internal']
        result = {'health': True, 'internal_network': internal, 'business_data_preserved': checks, 'migration_history_unchanged': before['migrations'] == after['migrations'], 'new_migrations': sorted(set(after['migrations']) - set(before['migrations'])), 'model_requests_sent': 0}
        u.save('rehearsal-checks.json', result)
        assert internal and all(checks.values()) and result['migration_history_unchanged'], '演练需复核，不可正式切换'
        u.save('rehearsal-result.json', result)
        print(json.dumps(result, ensure_ascii=False, indent=2), flush=True)
    finally:
        for name in [APP, REDIS, PG]:
            p = subprocess.run(['docker', 'inspect', name], capture_output=True, timeout=10)
            if p.returncode == 0:
                u.run(['docker', 'stop', '-t', '15', name], timeout=30)


def cutover(u):
    result = json.loads((WORK / 'rehearsal-result.json').read_text())
    assert result['health'] and result['internal_network'] and result['migration_history_unchanged'] and all(result['business_data_preserved'].values())
    assert not (WORK / 'cutover-state.json').exists(), '已有切换状态，先核对现场'
    current = (ROOT / 'compose.yaml').read_text()
    assert current.count(OLD) == 1 and current == (WORK / 'compose.before.yaml').read_text()
    nginx = ROOT / 'nginx/default.conf'
    original_nginx = (WORK / 'nginx.before.conf').read_text()
    assert nginx.read_text() == original_nginx
    assert original_nginx.count('    listen 443 ssl;') == 1
    assert original_nginx.count('client_max_body_size 64m;') == 1
    maintenance = ROOT / 'nginx/upgrade-maintenance.conf'
    assert not maintenance.exists()
    private = {name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest() for name in ['.env', 'admin-access.json', 'nginx/proxy-common.inc', 'nginx-https.conf']}
    u.save('private-configuration-before.json', private)
    maintenance.write_text('map $uri $modeldock_upgrade_maintenance { default 1; ~^/.well-known/acme-challenge/ 0; }\n')
    nginx.write_text(original_nginx.replace('    listen 443 ssl;', '    listen 443 ssl;\n    if ($modeldock_upgrade_maintenance) { return 503; }'))
    u.run(COMPOSE + ['exec', '-T', 'proxy', 'nginx', '-t'])
    u.run(COMPOSE + ['exec', '-T', 'proxy', 'nginx', '-s', 'reload'])
    u.save('cutover-state.json', {'stage': 'maintenance', 'started_at': datetime.datetime.now(datetime.timezone.utc).isoformat()})
    time.sleep(10)
    u.run(COMPOSE + ['stop', '-t', '90', 'sub2api'], timeout=120)
    before = u.snapshot()
    u.save('production-before-cutover.json', before)
    backup = u.backup('cutover')
    u.preserve_rollback(backup)
    temp = ROOT / 'compose.upgrade.tmp.yaml'
    temp.write_text(current.replace(OLD, NEW))
    u.run(['docker', 'compose', '--env-file', str(ROOT / '.env'), '-f', str(temp), 'config', '--quiet'])
    temp.replace(ROOT / 'compose.yaml')
    u.save('cutover-state.json', {'stage': 'starting_new_image', 'backup': backup})
    u.run(COMPOSE + ['up', '-d', '--no-deps', 'sub2api'], timeout=120)
    u.wait_ready('production')
    after = u.snapshot()
    u.save('production-after-cutover.json', after)
    checks = u.compare(before, after)
    unchanged = before['migrations'] == after['migrations']
    u.save('cutover-checks.json', {'business_data_preserved': checks, 'migration_history_unchanged': unchanged})
    assert all(checks.values()) and unchanged, '业务摘要需复核，保留维护现场，不自动回退'
    assert all(hashlib.sha256((ROOT / name).read_bytes()).hexdigest() == value for name, value in private.items())
    nginx.write_text(original_nginx)
    maintenance.unlink()
    u.run(COMPOSE + ['exec', '-T', 'proxy', 'nginx', '-t'])
    u.run(COMPOSE + ['exec', '-T', 'proxy', 'nginx', '-s', 'reload'])
    summary = {'stage': 'completed', 'image': NEW, 'business_data_preserved': checks, 'migration_history_unchanged': unchanged, 'new_migrations': [], 'backup': backup, 'rollback_directory': str(WORK / 'rollback'), 'nginx_body_size': '64m', 'finished_at': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'model_requests_sent': 0}
    u.save('cutover-state.json', summary)
    print(json.dumps(summary, ensure_ascii=False, indent=2), flush=True)


if __name__ == '__main__':
    try:
        u = load_utilities()
        WORK.mkdir(mode=0o700, exist_ok=True)
        if sys.argv[1:] == ['rehearse']:
            rehearse(u)
        elif sys.argv[1:] == ['cutover']:
            cutover(u)
        else:
            raise RuntimeError('仅支持分别显式执行 rehearse 或 cutover')
    except Exception as error:
        print(json.dumps({'status': 'stopped', 'error_type': type(error).__name__, 'detail': str(error) if type(error) in [RuntimeError, AssertionError] else '底层敏感输出未公开，需按阶段检查'}, ensure_ascii=False), flush=True)
        sys.exit(1)
