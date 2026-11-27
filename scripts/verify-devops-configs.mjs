import fs from 'node:fs';
import path from 'node:path';

const requiredFiles = [
  'render.yaml',
  'docker-compose.yml',
  'apps/api/Dockerfile',
  'apps/ai-worker/Dockerfile',
  'apps/web/vercel.json',
  'infra/nginx/nginx.conf',
  'infra/observability/prometheus.yml',
  '.github/workflows/ci-cd-vnsg.yml',
  '.github/workflows/vnsg-shield-rule-sync.yml',
  'DEPLOYMENT_RUNBOOK.md',
];

const errors = [];

for (const rel of requiredFiles) {
  const full = path.resolve(process.cwd(), rel);
  if (!fs.existsSync(full)) {
    errors.push(`Missing DevOps file: ${rel}`);
    continue;
  }
  const text = fs.readFileSync(full, 'utf8');
  if (text.trim().length < 50) {
    errors.push(`File too short / empty: ${rel}`);
  }
  if (rel.endsWith('.json')) {
    try {
      JSON.parse(text);
    } catch (e) {
      errors.push(`Invalid JSON in ${rel}: ${e.message}`);
    }
  }
  if (rel.endsWith('.yaml') || rel.endsWith('.yml')) {
    // Basic YAML indentation & tab check (YAML forbids leading tabs)
    const lines = text.split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (/^\t+/.test(line)) {
        errors.push(`YAML leading tab error in ${rel}:${idx + 1}`);
      }
    });
  }
  if (rel.endsWith('Dockerfile')) {
    if (!text.includes('USER vnsg') || !text.includes('HEALTHCHECK') || (text.match(/^FROM /gm) || []).length < 2) {
      errors.push(`Dockerfile ${rel} missing multi-stage FROM, non-root USER vnsg, or HEALTHCHECK`);
    }
  }
}

const renderYaml = fs.readFileSync(path.resolve(process.cwd(), 'render.yaml'), 'utf8');
for (const svc of ['valuos-api', 'valuos-ai-worker', 'valuos-redis', 'healthCheckPath: /api/v1/health']) {
  if (!renderYaml.includes(svc)) {
    errors.push(`render.yaml missing required entry: ${svc}`);
  }
}

const ciYaml = fs.readFileSync(path.resolve(process.cwd(), '.github/workflows/ci-cd-vnsg.yml'), 'utf8');
for (const tool of ['gitleaks', 'semgrep', 'trivy', 'prisma:validate', 'check-vnsg-prefix.mjs']) {
  if (!ciYaml.includes(tool)) {
    errors.push(`ci-cd-vnsg.yml missing required scanner/guard: ${tool}`);
  }
}

if (errors.length > 0) {
  console.error('DEVOPS_CONFIG_CHECK_FAILED:');
  for (const e of errors) console.error('  -', e);
  process.exit(1);
}

console.log(`DEVOPS_CONFIG_CHECK_PASSED: ${requiredFiles.length} production infra/CI/CD artifacts verified.`);
