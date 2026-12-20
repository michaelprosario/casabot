import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { NewTodo, Todo, TodoStatus } from './todo.model';

export const TODOS_URL = '/todos';

/** Mutations against the /todos REST API. Reads use httpResource in the stores/components. */
@Injectable({ providedIn: 'root' })
export class TodoApiService {
  private readonly http = inject(HttpClient);

  add(todo: NewTodo): Promise<Todo> {
    return firstValueFrom(this.http.post<Todo>(TODOS_URL, todo));
  }

  setStatus(id: string, status: TodoStatus): Promise<Todo> {
    return firstValueFrom(this.http.patch<Todo>(`${TODOS_URL}/${encodeURIComponent(id)}`, { status }));
  }

  delete(id: string): Promise<void> {
    return firstValueFrom(this.http.delete<void>(`${TODOS_URL}/${encodeURIComponent(id)}`));
  }
}
