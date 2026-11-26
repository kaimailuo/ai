import { describe, expect, it } from 'vitest';
import { parse } from 'smol-toml';
import { renderCodex } from '../src/main/core/config';
import { renderOfficialConfig } from '../src/main/core/accounts';
import type { StoredProvider } from '../src/main/core/store';

const provider: StoredProvider = { id: '08b2e6f1-f7a4-4b29-badb-8b18d37ccabc', name: '保留格式测试', baseUrl: 'https://example.com', targets: ['codex'], models: { codex: 'new-model', claude: '' }, sealedKey: '', keyHint: '', updatedAt: '' };
const id = `modeldock_${provider.id.replaceAll('-', '')}`;
describe('TOML 局部编辑', () => {
  it('保留顶层注释、行尾注释、空白、CRLF 与无关表的原始文本', () => {
    const unrelated = '# 项目说明\r\n[projects."/my.work"]\r\ntrust_level  =  "trusted" # 手工排版\r\n';
    const before = `# 配置说明\r\n"model"  =  'old' # 模型说明\r\napproval_policy = 'on-request'\r\n\r\n${unrelated}`;
    const result = renderCodex(before, provider, 'fixture-key');
    expect(result).toContain('# 配置说明\r\n"model"  =  "new-model" # 模型说明\r\n');
    expect(result).toContain(unrelated); expect(result).toContain("approval_policy = 'on-request'\r\n");
    expect(result.replace(/\r\n/g, '')).not.toContain('\n'); expect(parse(result).model_provider).toBe(id);
  });
  it('不会把多行字符串、数组或数组表中的伪配置当作根字段', () => {
    const before = String.raw`# 保留多行文字
notes = """
model = "fake"
[model_providers.fake]
not_a_key = "quoted # text"
"""
literal = '''
model_provider = 'fake'
'''
list = [
  "a # b", # 数组注释
  { path = 'C:\folder', text = "escaped \\\" quote" },
]
timestamp = 2025-01-02T03:04:05Z
[[agents]]
model = "untouched"
`;
    const result = renderCodex(before, provider, 'fixture-key'); expect(result).toContain(before.slice(0, before.indexOf('[[agents]]'))); expect(result).toContain('[[agents]]\nmodel = "untouched"\n');
    expect(parse(result).notes).toEqual(parse(before).notes); expect(parse(result).agents).toEqual(parse(before).agents);
  });
  it('重复接入局部更新自己的表，保留未知字段和子表', () => {
    const before = `model = "old"\nmodel_provider = "${id}"\n\n[model_providers."${id}"] # 服务商\nname = "ModelDock · ${provider.id}"\nbase_url  = 'https://old.example.com' # 地址\nwire_api = "responses"\nexperimental_bearer_token = "old"\nrequest_max_retries = 3 # 自定义选项\n\n[model_providers."${id}".http_headers]\n"X-Custom" = "keep"\n`;
    const result = renderCodex(before, provider, 'new-fixture-key'); expect(result).toContain('base_url  = "https://example.com/v1" # 地址'); expect(result).toContain('request_max_retries = 3 # 自定义选项'); expect(result).toContain('"X-Custom" = "keep"');
    expect(renderCodex(result, provider, 'new-fixture-key')).toBe(result);
  });
  it('官方切换清除地址覆盖和 openai 表，但保留所有无关表与注释', () => {
    const other = '[model_providers.other]\nbase_url = "https://keep.example.com" # 不动\n';
    const before = `# 原配置\nmodel = "relay" # 模型\nopenai_base_url = "https://override.example.com" # 地址说明\n[model_providers.openai]\nbase_url = "https://other.example.com"\n[model_providers.openai.http_headers]\n"X-Auth" = "old"\n${other}`;
    const result = renderOfficialConfig(before, 'official-model'); expect(result).toContain('# 原配置'); expect(result).toContain('model = "official-model" # 模型'); expect(result).toContain('# 地址说明'); expect(result).toContain(other);
    const data = parse(result); expect(data.openai_base_url).toBeUndefined(); expect(data.model_provider).toBe('openai'); expect(data.model_providers).toEqual({ other: { base_url: 'https://keep.example.com' } });
  });
  it('只有表头且无末尾换行时，新增顶层键不会落进子表', () => {
    const result = renderCodex('[projects."/work"]', provider, 'fixture-key'); expect(parse(result).model).toBe('new-model'); expect(parse(result).projects).toEqual({ '/work': {} });
  });
  it('处理 BOM 和无末尾换行', () => {
    const before = '\ufeff# 注释\nmodel = "old" # 尾注释'; const result = renderCodex(before, provider, 'fixture-key'); expect(result.startsWith('\ufeff# 注释')).toBe(true); expect(result).toContain('model = "new-model" # 尾注释\n'); expect(parse(result).model).toBe('new-model');
  });
  it('拒绝无法安全修改的受管理内联表，而不重新序列化整个文件', () => {
    expect(() => renderOfficialConfig('model_providers = { openai = { base_url = "https://override.example.com" } }\n', null)).toThrow('安全局部编辑');
    expect(() => renderCodex('model_providers = {}\n', provider, 'fixture-key')).toThrow('安全局部编辑');
  });
});
