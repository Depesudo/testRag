import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';

test('targets DSH rc.3 and its matching schema dependency', () => {
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(manifest.engines.dsh, '0.2.2-rc.3');
  assert.equal(manifest.dependencies['@deepseek-ai/schemastery'], '3.19.0');
  assert.equal(manifest.version, '0.3.0');
  assert.equal(manifest.exports['./client'], './client.js');
  assert.ok(manifest.files.includes('context.js'));
  assert.equal(manifest.dsh.client.platform, 'web');
});

test('client factory registers the rc.3 bundle configuration slot', () => {
  let bundle;
  runInNewContext(readFileSync(new URL('../client.js', import.meta.url), 'utf8'), {
    window: { __ModuleLoader__: { load(definition) { bundle = definition; } } },
  });
  assert.equal(bundle.id, 'dsh-ragflow-agentic');
  const plugin = bundle.factory(id => {
    assert.equal(id, 'react');
    return { createElement() {}, useState() {}, useSyncExternalStore() {} };
  });
  let slot;
  plugin.apply({
    configForms: {
      get(id) { assert.equal(id, 'ragflow-agentic'); return {}; },
      whileServed(ids, register) {
        assert.equal(ids[0], 'ragflow-agentic');
        return register(new Set(ids));
      },
    },
    locale: { register() { return () => {}; } },
    slots: {
      inject(name, register) {
        assert.equal(name, 'plugins.bundle.config');
        return register();
      },
      register(spec, component) {
        slot = spec;
        assert.equal(typeof component, 'function');
        return () => {};
      },
    },
    effect(register) { register(); },
  });
  assert.equal(slot.name, 'plugins.bundle.config');
  assert.equal(slot.key, 'dsh-ragflow-agentic');
});
