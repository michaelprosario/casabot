import { HttpErrorResponse } from '@angular/common/http';

export type TodoStatus = 'open' | 'done';
export type TodoFilter = TodoStatus | 'all';

export interface Todo {
  id: string;
  title: string;
  notes: string | null;
  dueDate: string | null;
  status: TodoStatus;
  source: 'ui' | 'agent';
  createdAt: string;
  updatedAt: string;
}

export interface NewTodo {
  title: string;
  notes?: string | null;
  dueDate?: string | null;
}

/** Backend ProblemDto (AppResult failure). */
export interface Problem {
  message: string;
  errors: { field: string; message: string }[];
}

export function problemMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const problem = error.error as Partial<Problem> | null;
    if (problem?.errors?.length) return problem.errors.map((e) => e.message).join(' ');
    if (problem?.message) return problem.message;
    if (error.status === 0) return 'Could not reach CasaBot. Is the backend running?';
  }
  return 'Something went wrong. Please try again.';
}
