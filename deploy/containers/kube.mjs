import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const names = ['site', 'web', 'admin', 'core', 'ai'];
const namespace = 'boomelk';
const host = 'boomelk.ir';
const labels = (name) => ({ 'app.kubernetes.io/name': 'boomelk-' + name });
const metadata = (name) => ({ namespace, name: 'boomelk-' + name, labels: labels(name) });
const probe = (path) => ({ httpGet: { path, port: 8080 }, timeoutSeconds: 4, periodSeconds: 10, failureThreshold: 3 });
export function resources(images) {
  const items = [{ apiVersion: 'v1', kind: 'Namespace', metadata: { name: namespace, labels: { 'pod-security.kubernetes.io/enforce': 'restricted' } } }];
  for (const name of names) {
    const api = name === 'core' || name === 'ai';
    const image = images[name];
    if (!/^[a-z0-9][a-z0-9.:-]*\/[a-z0-9/._-]+@sha256:[a-f0-9]{64}$/.test(image ?? '')) throw Error('برای هر سرویس نشانی ایمیج با digest لازم است.');
    const pod = {
      automountServiceAccountToken: false,
      enableServiceLinks: false,
      terminationGracePeriodSeconds: 45,
      securityContext: { runAsNonRoot: true, runAsUser: api ? 1000 : 101, seccompProfile: { type: 'RuntimeDefault' } },
      volumes: [{ name: 'scratch', emptyDir: { medium: 'Memory', sizeLimit: '32Mi' } }],
      containers: [
        {
          name,
          image,
          imagePullPolicy: 'IfNotPresent',
          ports: [{ containerPort: 8080 }],
          ...(api ? { envFrom: [{ secretRef: { name: 'boomelk-' + name } }] } : {}),
          securityContext: { readOnlyRootFilesystem: true, allowPrivilegeEscalation: false, capabilities: { drop: ['ALL'] } },
          volumeMounts: [{ name: 'scratch', mountPath: '/tmp' }],
          resources: {
            requests: { memory: api ? '128Mi' : '24Mi', cpu: api ? '100m' : '20m' },
            limits: { memory: name === 'core' ? '850Mi' : api ? '384Mi' : '96Mi', cpu: name === 'core' ? '1250m' : api ? '600m' : '300m' },
          },
          startupProbe: { ...probe(api ? '/live' : '/'), failureThreshold: 12 },
          livenessProbe: probe(api ? '/live' : '/'),
          readinessProbe: probe(api ? '/health' : '/'),
        },
      ],
    };
    items.push({
      apiVersion: 'apps/v1',
      kind: 'Deployment',
      metadata: metadata(name),
      spec: {
        replicas: 1,
        revisionHistoryLimit: 2,
        progressDeadlineSeconds: 300,
        minReadySeconds: 10,
        strategy: { type: 'RollingUpdate', rollingUpdate: { maxUnavailable: 0, maxSurge: 1 } },
        selector: { matchLabels: labels(name) },
        template: { metadata: { labels: labels(name) }, spec: pod },
      },
    });
    items.push({ apiVersion: 'v1', kind: 'Service', metadata: metadata(name), spec: { selector: labels(name), ports: [{ port: 80, targetPort: 8080 }] } });
    // کنترلر ورودی تنها مسیری است که به پادها دسترسی دارد.
    items.push({
      apiVersion: 'networking.k8s.io/v1',
      kind: 'NetworkPolicy',
      metadata: metadata(name),
      spec: {
        podSelector: { matchLabels: labels(name) },
        policyTypes: api ? ['Ingress'] : ['Ingress', 'Egress'],
        ingress: [
          { from: [{ namespaceSelector: { matchLabels: { 'kubernetes.io/metadata.name': 'ingress-nginx' } } }], ports: [{ protocol: 'TCP', port: 8080 }] },
        ],
        ...(api ? {} : { egress: [] }),
      },
    });
  }
  const route = (name, path = '/') => ({ path, pathType: 'Prefix', backend: { service: { name: 'boomelk-' + name, port: { number: 80 } } } });
  const rules = [
    { host, http: { paths: [route('site')] } },
    { host: 'app.' + host, http: { paths: [route('web')] } },
    { host: 'admin.' + host, http: { paths: [route('admin')] } },
    { host: 'api.' + host, http: { paths: [route('ai', '/ai'), route('core')] } },
  ];
  items.push({
    apiVersion: 'networking.k8s.io/v1',
    kind: 'Ingress',
    metadata: {
      namespace,
      name: 'boomelk',
      annotations: {
        'nginx.ingress.kubernetes.io/proxy-body-size': '42m',
        'nginx.ingress.kubernetes.io/proxy-read-timeout': '3600',
        'nginx.ingress.kubernetes.io/proxy-buffering': 'off',
        'nginx.ingress.kubernetes.io/enable-access-log': 'false',
        'nginx.ingress.kubernetes.io/ssl-redirect': 'true',
      },
    },
    spec: { ingressClassName: 'nginx', tls: [{ hosts: rules.map((r) => r.host), secretName: 'boomelk-tls' }], rules },
  });
  return { apiVersion: 'v1', kind: 'List', items };
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  console.log(JSON.stringify(resources(JSON.parse(readFileSync(process.argv[2], 'utf8'))), null, 2));
