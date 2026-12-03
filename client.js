// DSH 0.2.2-rc.3 browser module factory; no Node or RAGFlow credentials in the client bundle.
window.__ModuleLoader__.load({
  id: 'dsh-ragflow-agentic',
  factory: (require) => {
    const React = require('react');
    const { createElement: h, useState, useSyncExternalStore } = React;
    const emptyEntry = () => ({ alias: '', description: '', chatId: '', datasetIds: '' });
    const fieldStyle = { width: '100%', boxSizing: 'border-box', padding: '8px', border: '1px solid #8886', borderRadius: '6px', background: 'transparent', color: 'inherit' };
    const label = (title, value, onChange, disabled, type = 'text', placeholder = '') =>
      h('label', { style: { display: 'grid', gap: '5px', marginBottom: '12px' } },
        title, h('input', { type, value, onChange: e => onChange(e.target.value), disabled, placeholder, autoComplete: type === 'password' ? 'new-password' : 'off', style: fieldStyle }));
    const button = (title, onClick, disabled = false, type = 'button') =>
      h('button', { type, onClick, disabled, style: { padding: '8px 12px', border: '1px solid #8886', borderRadius: '6px', background: 'transparent', color: 'inherit', marginRight: '8px' } }, title);

    function Editor({ form, snapshot, status, setStatus }) {
      const value = snapshot.value ?? {};
      const [baseUrl, setBaseUrl] = useState(value.baseUrl ?? '');
      const [apiKey, setApiKey] = useState('');
      const [clearKey, setClearKey] = useState(false);
      const [timeout, setTimeoutValue] = useState(String(value.timeoutSeconds ?? 300));
      const [entries, setEntries] = useState(() => (value.knowledgeBases ?? []).map(entry => ({
        ...entry, datasetIds: (entry.datasetIds ?? []).join(', '),
      })));
      const [saving, setSaving] = useState(false);
      const disabled = saving || !snapshot.writable;
      function changeEntry(i, key, next) {
        setEntries(prev => prev.map((entry, j) => i === j ? { ...entry, [key]: next } : entry));
      }
      async function save(event) {
        event.preventDefault();
        if (disabled) return;
        setStatus('');
        const bases = entries.map(entry => ({
          alias: entry.alias.trim(), description: entry.description.trim(), chatId: entry.chatId.trim(),
          datasetIds: entry.datasetIds.split(/[\s,，]+/).filter(Boolean),
        }));
        const url = baseUrl.trim();
        if (url) {
          try {
            const parsed = new URL(url);
            if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) throw new Error();
          } catch { setStatus('服务地址必须为不含账号、查询参数及片段的 HTTP(S) 根地址。'); return; }
        }
        if (new Set(bases.map(b => b.alias)).size !== bases.length || bases.some(b =>
          !/^[a-zA-Z0-9_-]{1,64}$/.test(b.alias) || !b.chatId || !b.datasetIds.length || new Set(b.datasetIds).size !== b.datasetIds.length)) {
          setStatus('请为每个知识库填写唯一英文别名、Chat ID 及不重复的 Dataset ID。'); return;
        }
        const timeoutSeconds = Number(timeout);
        if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 1 || timeoutSeconds > 1800) {
          setStatus('超时必须为 1–1800 秒的整数。'); return;
        }
        if (url !== (value.baseUrl ?? '') && !apiKey.trim() && !clearKey) {
          setStatus('修改服务地址时必须重新填写密钥，或勾选清除密钥，避免将旧密钥发送给新服务器。'); return;
        }
        const ops = [
          { op: 'set', path: ['baseUrl'], value: url },
          { op: 'set', path: ['timeoutSeconds'], value: timeoutSeconds },
          { op: 'set', path: ['knowledgeBases'], value: bases },
        ];
        if (/[\r\n]/.test(apiKey.trim())) { setStatus('API Key 不能包含换行。'); return; }
        if (clearKey) ops.push({ op: 'set', path: ['apiKey'], value: '' });
        else if (apiKey.trim()) ops.push({ op: 'set', path: ['apiKey'], value: apiKey.trim() });
        setSaving(true);
        try {
          const accepted = await form.mutate(ops, snapshot.revision);
          if (accepted) { setApiKey(''); setClearKey(false); setStatus('已保存。新的工具调用将使用更新后的配置。'); }
          else setStatus('配置保存被拒绝或版本已变化，请重新打开页面检查。');
        } catch { setStatus('保存失败，请检查 DSH 连接及配置权限。'); }
        finally { setSaving(false); }
      }
      return h('form', { onSubmit: save, style: { padding: '12px', maxWidth: '760px' } },
        h('h3', null, 'RAGFlow 插件配置'),
        h('p', null, '仅允许查询配置中的知识库。RAGFlow Agentic 模式固定启用；每次查询前核对 Chat 绑定的数据集。'),
        label('RAGFlow 服务地址', baseUrl, setBaseUrl, disabled, 'text', 'https://ragflow.example.com'),
        label('API Key（留空保留原值）', apiKey, setApiKey, disabled || clearKey, 'password'),
        h('label', { style: { display: 'block', marginBottom: '12px' } },
          h('input', { type: 'checkbox', checked: clearKey, disabled, onChange: e => { setClearKey(e.target.checked); setApiKey(''); } }), ' 清除已保存的 API Key'),
        label('超时（秒）', timeout, setTimeoutValue, disabled, 'number'),
        h('h4', null, '允许访问的知识库'),
        h('p', null, 'Dataset ID 支持逗号或空格分隔；必须与对应 RAGFlow Chat 绑定的数据集完全一致。'),
        ...entries.map((entry, i) => h('fieldset', { key: i, disabled, style: { border: '1px solid #8886', borderRadius: '8px', margin: '0 0 12px', padding: '12px' } },
          h('legend', null, '知识库 ' + (i + 1)),
          label('别名（英文、数字、下划线或连字符）', entry.alias, v => changeEntry(i, 'alias', v), disabled, 'text', 'quality'),
          label('用途描述（供 DSH 自动选择）', entry.description, v => changeEntry(i, 'description', v), disabled),
          label('RAGFlow Chat ID', entry.chatId, v => changeEntry(i, 'chatId', v), disabled),
          label('Dataset ID 列表', entry.datasetIds, v => changeEntry(i, 'datasetIds', v), disabled),
          button('移除此知识库', () => setEntries(prev => prev.filter((_, j) => j !== i)), disabled))),
        button('新增知识库', () => setEntries(prev => [...prev, emptyEntry()]), disabled),
        button(saving ? '保存中…' : '保存配置', undefined, disabled, 'submit'),
        h('p', { role: 'status' }, status || (snapshot.writable ? '' : '当前连接没有配置写入权限。')));
    }
    function apply(ctx) {
      const form = ctx.configForms.get('ragflow-agentic');
      const Page = ({ view }) => {
        const [status, setStatus] = useState('');
        const snapshot = useSyncExternalStore(listener => form.subscribe(listener), () => form.getSnapshot());
        if (view === 'summary') return 'RAGFlow Agentic 知识库和密钥配置';
        if (snapshot.status !== 'ready') return h('p', null, '配置暂不可用，请确认插件已启用且 DSH 配置服务正常。');
        return h(Editor, { key: snapshot.revision, form, snapshot, status, setStatus });
      };
      ctx.effect(() => ctx.locale.register('ragflowAgentic', { zh: {}, en: {} }));
      ctx.effect(() => ctx.configForms.whileServed(['ragflow-agentic'], () =>
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config', key: 'dsh-ragflow-agentic', locale: 'ragflowAgentic',
        }, Page))));
    }
    return { name: 'ragflow-agentic-client', inject: ['configForms', 'slots', 'locale'], apply };
  },
});
