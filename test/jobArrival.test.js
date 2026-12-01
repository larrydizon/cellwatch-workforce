import test from 'node:test';
import assert from 'node:assert/strict';
import { arrivalCandidates, arrivalMatches, jobArrivalSite } from '../src/lib/jobArrival.js';
const job = { id: 'a', status: 'scheduled', arrival_prompt_enabled: true, arrival_lat: -36.85,
  arrival_lng: 174.76, arrival_radius_m: 150, assigned_workers: ['worker@example.test'] };
const point = { lat: -36.85, lng: 174.76, accuracy: 10, capturedAt: 100000 };

test('arrival prompts only target enabled active assigned jobs', () => {
  assert.equal(arrivalCandidates([job], 'WORKER@example.test').length, 1);
  assert.equal(arrivalCandidates([job], 'other@example.test').length, 0);
  assert.equal(arrivalCandidates([{...job, status:'completed'}, {...job, arrival_prompt_enabled:false}], 'worker@example.test').length, 0);
  assert.equal(jobArrivalSite({...job,arrival_lat:''}), null);
  assert.equal(jobArrivalSite({...job,arrival_lat:91}), null);
});

test('arrival needs a 20-second stay and supports overlapping job areas', () => {
  const start = arrivalMatches([job], point, {}, 100000);
  assert.equal(start.ready.length, 0);
  assert.equal(arrivalMatches([job], point, start.since, 119999).ready.length, 0);
  assert.equal(arrivalMatches([job], point, start.since, 120000).ready.length, 1);
  assert.equal(arrivalMatches([job,{...job,id:'b'}], point, {a:100000,b:100000},120000).ready.length, 2);
});

test('leaving the radius, inaccurate GPS, invalid coordinates and stale fixes reset arrival', () => {
  for (const fix of [{...point, lat:0}, {...point, accuracy:200}, {...point,lat:NaN}, {...point,capturedAt:0}]) {
    assert.deepEqual(arrivalMatches([job], fix, {a:100000},120000), { since:{}, ready:[] });
  }
  assert.equal(arrivalMatches([job], {...point, accuracy:160}, {a:100000},120000).ready.length,0);
  assert.equal(arrivalMatches([job], {...point, capturedAt:140000}, {},140000).ready.length,0);
});
