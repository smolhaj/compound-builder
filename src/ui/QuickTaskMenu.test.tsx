// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { useGameStore } from '../store/gameStore';
import { useQuickTaskStore } from '../store/quickTaskStore';
import { newGame } from '../sim/state';
import { remember, NO_PREFS } from './quickTask';
import { QuickTaskList, RowTaskButton } from './QuickTaskMenu';
import { PersonRow } from './PeoplePanel';
import { setFocus } from '../sim/daily';
import { ESC_WINDOW_SELECTOR } from './hud/escStack';

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const setup = () => {
  const g = newGame(11);
  Object.assign(useGameStore.getInitialState(), { game: g, tool: null, selected: null });
  Object.assign(useQuickTaskStore.getInitialState(), { prefs: NO_PREFS, world: null });
  return g;
};

describe('the quick task menu (server-rendered)', () => {
  it('a Family row carries a Task button', () => {
    const g = setup(), p = g.people.find(x => !x.kid)!;
    const html = renderToStaticMarkup(<PersonRow p={p} name={p.first} activity="idle" health={90} morale={80} stress={5}>x</PersonRow>);
    expect(html).toContain(`data-testid="task-btn-${p.id}"`);
    expect(text(html)).toContain('Task');
  });

  it('shows a pinned task on the button', () => {
    const g = setup(), p = g.people.find(x => !x.kid)!;
    setFocus(g, p.id, 'garden');
    expect(text(renderToStaticMarkup(<RowTaskButton pid={p.id} name={p.first} />))).toContain('Garden');
  });

  it('the menu lists tasks with what they need and what they take the person off, the remembered ones first, and is marked as an Esc window', () => {
    const g = setup(), p = g.people.find(x => !x.kid)!;
    setFocus(g, p.id, 'wood');
    Object.assign(useQuickTaskStore.getInitialState(), { prefs: remember(NO_PREFS, p.id, 'water') });
    const html = renderToStaticMarkup(<QuickTaskList pid={p.id} onClose={() => undefined} />);
    expect(html).toContain('data-testid="quick-task-menu"');
    expect(html).toContain('role="menu"');
    expect(html).toContain('role="menuitem"');
    const t = text(html);
    expect(t).toContain(`Give ${p.first} a task`);
    expect(t).toContain('last choice');
    expect(t).toContain('More tasks (');
    expect(t).toContain('Off: Wood, which they are pinned to');
    expect(t).toContain('Back to the planner');
    expect(html.indexOf('data-duty="water"')).toBeLessThan(html.indexOf('data-duty="kitchen"'));
    expect((html.match(/role="menuitem"/g) ?? []).length).toBeLessThanOrEqual(8);
    expect(ESC_WINDOW_SELECTOR).toContain('quick-task-menu');
  });

  it('a person who cannot take a task gets a plain line, not an empty menu', () => {
    const g = setup(), p = g.people[0];
    g.personState.find(s => s.id === p.id)!.needs.died = 1;
    expect(text(renderToStaticMarkup(<QuickTaskList pid={p.id} onClose={() => undefined} />))).toContain('cannot take a task');
  });
});
