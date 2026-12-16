import { expect, it } from 'vitest';
import { resources } from './kube.mjs';
const pins = Object.fromEntries(
  ['site', 'admin', 'web', 'ai', 'core'].map((name, i) => [name, 'registry.example/' + name + '@sha256:' + String(i).repeat(64)]),
);
it('rejects mutable references and keeps unrelated credentials out of pods', () => {
  expect(() => resources({ ...pins, core: 'registry.example/core:latest' })).toThrow();
  const rows = resources(pins).items;
  const deployments = rows.filter((r) => r.kind === 'Deployment');
  expect(deployments).toHaveLength(5);
  for (const d of deployments) {
    const p = d.spec.template.spec;
    const c = p.containers[0];
    expect(c.securityContext.readOnlyRootFilesystem).toBe(true);
    expect(p.automountServiceAccountToken).toBe(false);
    expect(c.livenessProbe.httpGet.path).toBe(['core', 'ai'].includes(c.name) ? '/live' : '/');
    expect(c.readinessProbe.httpGet.path).toBe(['core', 'ai'].includes(c.name) ? '/health' : '/');
    expect((c.envFrom ?? []).map((e) => e.secretRef.name)).toEqual(['core', 'ai'].includes(c.name) ? ['boomelk-' + c.name] : []);
    expect(rows.find((r) => r.kind === 'Service' && r.metadata.name === d.metadata.name).spec.selector).toEqual(d.spec.template.metadata.labels);
  }
  expect(rows.at(-1).spec.tls[0].hosts).toHaveLength(4);
});
