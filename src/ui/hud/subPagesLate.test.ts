import { expect, it } from 'vitest';
import { filledPages } from './filledPages';

/** A page as the row reads it: its id, its words, and whether it holds a control. */
const page = (id: string, text: string, control = false) => ({ textContent: text, querySelector: () => (control ? {} : null), getAttribute: () => id });

it('a page counts once something is in it, so a panel that loads late brings its chip', () => {
  const pages = [page('family', 'The Hale family'), page('works', ''), page('album', '', true)];
  const root = { querySelectorAll: () => pages } as unknown as ParentNode;
  expect([...filledPages(root)]).toEqual(['family', 'album']);
  pages[1] = page('works', 'Legacy works');
  expect([...filledPages(root)]).toEqual(['family', 'works', 'album']);
});
