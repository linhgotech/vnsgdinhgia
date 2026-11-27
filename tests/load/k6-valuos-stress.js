import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const API_BASE = __ENV.VNSG_API_URL || 'http://localhost:4000/api/v1';
const WORKER_BASE = __ENV.VNSG_WORKER_URL || 'http://localhost:8000';
const AUTH_TOKEN = __ENV.VNSG_BENCHMARK_JWT || '';
const INTERNAL_TOKEN = __ENV.AI_WORKER_INTERNAL_TOKEN || 'local-dev-ai-worker-token-only';
const SAMPLE_CASE_ID = __ENV.VNSG_CASE_ID || '22222222-2222-4222-8222-222222222222';
const SAMPLE_QR_CODE = __ENV.VNSG_QR_CODE || 'VNSG-DEMO-2026';

const vnsgErrorRate = new Rate('vnsg_error_rate');
const qrLatency = new Trend('vnsg_qr_verify_duration_ms');
const gisLatency = new Trend('vnsg_postgis_nearby_duration_ms');
const calcLatency = new Trend('vnsg_decimal_calc_duration_ms');
const surveyLatency = new Trend('vnsg_survey_sync_duration_ms');

export const options = {
  scenarios: {
    spike_mixed_workload: {
      executor: 'ramping-vus',
      startVUs: 10,
      stages: [
        { duration: '30s', target: 60 },
        { duration: '1m', target: 200 },
        { duration: '30s', target: 300 },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '15s',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<900'],
    http_req_failed: ['rate<0.01'],
    vnsg_error_rate: ['rate<0.01'],
    vnsg_qr_verify_duration_ms: ['p(95)<250'],
    vnsg_decimal_calc_duration_ms: ['p(95)<450'],
  },
};

export default function () {
  const authHeaders = {
    'Content-Type': 'application/json',
    ...(AUTH_TOKEN ? { Authorization: `Bearer ${AUTH_TOKEN}` } : {}),
  };

  group('1. Public QR Certificate Verification', () => {
    const res = http.get(`${API_BASE}/public/verify/${SAMPLE_QR_CODE}`, {
      tags: { endpoint: 'qr_verify' },
    });
    qrLatency.add(res.timings.duration);
    const ok = check(res, {
      'QR Verify HTTP 200': (r) => r.status === 200,
      'QR Verify has envelope': (r) => r.body && r.body.includes('verificationState'),
    });
    vnsgErrorRate.add(!ok);
  });

  group('2. Decimal Comparison Calculation Engine (TT 32 & 42/2024)', () => {
    const payload = JSON.stringify({
      subject_area_m2: '100',
      comparables: [
        {
          comparable_id: 'TSSS-1',
          title: 'Nhà phố A',
          transaction_price_vnd: '10000000000',
          area_m2: '100',
          evidence_verified: true,
          adjustments: [{ factor_code: 'LOC', factor_label: 'Vị trí', adjustment_ratio: '0.03' }],
        },
        {
          comparable_id: 'TSSS-2',
          title: 'Nhà phố B',
          transaction_price_vnd: '10300000000',
          area_m2: '100',
          evidence_verified: true,
          adjustments: [{ factor_code: 'TIME', factor_label: 'Thời điểm', adjustment_ratio: '-0.02' }],
        },
        {
          comparable_id: 'TSSS-3',
          title: 'Nhà phố C',
          transaction_price_vnd: '9900000000',
          area_m2: '100',
          evidence_verified: true,
          adjustments: [{ factor_code: 'WIDTH', factor_label: 'Mặt tiền', adjustment_ratio: '0.02' }],
        },
      ],
    });

    const res = http.post(`${WORKER_BASE}/api/v1/calc/comparison`, payload, {
      headers: {
        'Content-Type': 'application/json',
        'X-VNSG-Internal-Token': INTERNAL_TOKEN,
      },
      tags: { endpoint: 'calc_comparison' },
    });
    calcLatency.add(res.timings.duration);
    const ok = check(res, {
      'Calc Engine HTTP 200': (r) => r.status === 200,
      'Calc Engine returns concluded total': (r) => r.body && r.body.includes('concluded_total_value_vnd'),
    });
    vnsgErrorRate.add(!ok);
  });

  if (AUTH_TOKEN) {
    group('3. PostGIS Nearby Comparables Query', () => {
      const res = http.get(
        `${API_BASE}/comparables/nearby?lat=10.7752&lng=106.6881&radiusMeters=3000&assetClass=REAL_ESTATE`,
        { headers: authHeaders, tags: { endpoint: 'postgis_nearby' } },
      );
      gisLatency.add(res.timings.duration);
      const ok = check(res, { 'PostGIS Nearby HTTP 200': (r) => r.status === 200 });
      vnsgErrorRate.add(!ok);
    });

    group('4. Offline Field Survey Sync Upload (Idempotent)', () => {
      const idempKey = `k6-survey-${__VU}-${__ITER}`;
      const body = JSON.stringify({
        latitude: 10.7752,
        longitude: 106.6881,
        gpsAccuracyMeters: 15,
        inspectedAtIso: new Date().toISOString(),
        guideFullName: 'Nguyễn Văn Dẫn',
        guideSignatureDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        photos: [
          {
            angleCode: 'FRONT_FACADE',
            storageKey: `field/${idempKey}/1.jpg`,
            sha256: 'a'.repeat(64),
            latitude: 10.7752,
            longitude: 106.6881,
            capturedAtIso: new Date().toISOString(),
            watermarkApplied: true,
          },
        ],
        idempotencyKey: idempKey,
      });

      const res = http.post(`${API_BASE}/cases/${SAMPLE_CASE_ID}/field-inspections`, body, {
        headers: { ...authHeaders, 'Idempotency-Key': idempKey },
        tags: { endpoint: 'survey_sync' },
      });
      surveyLatency.add(res.timings.duration);
      const ok = check(res, {
        'Survey Sync HTTP 200/201': (r) => r.status === 200 || r.status === 201,
      });
      vnsgErrorRate.add(!ok);
    });
  }

  sleep(0.5);
}
