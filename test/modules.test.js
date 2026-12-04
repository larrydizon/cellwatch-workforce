import test from 'node:test';
import assert from 'node:assert/strict';
import { isModuleEnabled, isModuleEntitled, moduleForPath, moduleStates } from '../src/lib/modules.js';

test('timekeeping stays enabled for every plan and cannot be disabled', () => {
  assert.equal(isModuleEnabled({ plan: 'free', settings: { modules: { timekeeping: false } } }, 'timekeeping'), true);
});

test('plan entitlement and company switches both control optional modules', () => {
  assert.equal(isModuleEntitled('free', 'payroll'), false);
  assert.equal(isModuleEnabled({ plan: 'free' }, 'payroll'), false);
  assert.equal(isModuleEnabled({ plan: 'pro' }, 'payroll'), true);
  assert.equal(isModuleEnabled({ plan: 'pro', settings: { modules: { payroll: false } } }, 'payroll'), false);
});

test('route mapping and module states protect direct navigation', () => {
  assert.equal(moduleForPath('/payroll'), 'payroll');
  assert.equal(moduleForPath('/forms?tab=my'), 'forms');
  assert.equal(moduleForPath('/time-clock'), null);
  const states = moduleStates({ plan: 'starter', settings: { modules: { gps: false } } });
  assert.equal(states.timekeeping, true);
  assert.equal(states.gps, false);
  assert.equal(states.payroll, false);
});
