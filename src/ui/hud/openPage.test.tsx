import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DrawerPages, OpenPage, Page } from './SubPages';

describe('a body that mounts one page only', () => {
  const body = (alerts?: { season: 'warn' }) => renderToStaticMarkup(<DrawerPages drawer="supplies" always alerts={alerts}>
    <Page id="stores">shelves</Page>
    <OpenPage>{id => id !== 'stores' && <Page id={id}>farm:{id}</Page>}</OpenPage>
  </DrawerPages>);
  it('mounts the page the drawer opened on, with or without an alert', () => {
    expect(body({ season: 'warn' })).toContain('farm:season');
    expect(body()).toContain('shelves');
    expect(body()).not.toContain('farm:');
  });
});
