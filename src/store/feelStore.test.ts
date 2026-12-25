import { expect, it } from 'vitest';
import { useFeelStore } from './feelStore';

it('a starter ask waits for the Build panel, however late it mounts, and is answered once', () => {
  const f = useFeelStore.getState();
  expect(f.takeStarterAsk()).toBe(false);
  f.askStarter();                              // the goal card's button, with another panel in the drawer
  expect(f.takeStarterAsk()).toBe(true);       // the panel mounts and asks
  expect(f.takeStarterAsk()).toBe(false);      // reopening Build does not open the proposal again
});
