import { Todo, TodoFilter } from './todo.model';

export interface TodoView {
  /** The filter `items` were loaded with; null before the first load. */
  filter: TodoFilter | null;
  items: Todo[];
  /** IDs that appeared since the last load of the same filter. */
  added: ReadonlySet<string>;
}

const NONE: ReadonlySet<string> = new Set();
const INITIAL: TodoView = { filter: null, items: [], added: NONE };

/** Next list to show. `loaded` is null while a request is running or after it failed: keep what we have. */
export function nextTodoView(previous: TodoView | undefined, loaded: Todo[] | null, filter: TodoFilter): TodoView {
  if (!loaded) return previous ?? INITIAL;
  if (previous?.filter !== filter) return { filter, items: loaded, added: NONE };
  const known = new Set(previous.items.map((t) => t.id));
  return { filter, items: loaded, added: new Set(loaded.filter((t) => !known.has(t.id)).map((t) => t.id)) };
}
