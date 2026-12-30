import { expect, it } from 'vitest';
import { gateBox } from './GateCard';

it('the gate card\'s height limit counts its own padding, so a long card stays inside an 800 px window', () => {
  expect(gateBox.boxSizing).toBe('border-box'); expect(gateBox.maxHeight).toBe('calc(100vh - 32px)');
});
