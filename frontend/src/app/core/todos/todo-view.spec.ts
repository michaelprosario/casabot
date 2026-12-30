import { Todo } from './todo.model';
import { nextTodoView } from './todo-view';

const todo = (id: string): Todo => ({
  id, title: id, notes: null, dueDate: null, status: 'open', source: 'ui', createdAt: '', updatedAt: '',
});

describe('nextTodoView', () => {
  it('starts empty and unloaded', () => {
    expect(nextTodoView(undefined, null, 'open')).toEqual({ filter: null, items: [], added: new Set() });
  });

  it('marks nothing as added on the first load', () => {
    expect(nextTodoView(undefined, [todo('a')], 'open').added.size).toBe(0);
  });

  it('marks new todos when the same filter reloads', () => {
    const first = nextTodoView(undefined, [todo('a')], 'open');
    expect([...nextTodoView(first, [todo('b'), todo('a')], 'open').added]).toEqual(['b']);
  });

  it('keeps the previous list while a new filter loads, then swaps without additions', () => {
    const open = nextTodoView(undefined, [todo('a')], 'open');
    const loading = nextTodoView(open, null, 'done');
    expect(loading).toBe(open);
    const done = nextTodoView(loading, [todo('b')], 'done');
    expect(done.items.map((t) => t.id)).toEqual(['b']);
    expect(done.added.size).toBe(0);
  });
});
