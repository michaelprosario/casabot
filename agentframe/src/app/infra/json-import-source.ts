import { Injectable } from '@angular/core';
import { type AppResult, failWith, ok } from '../core/results';

export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;

/** Reads pasted text or a picked / dropped .json file for import. */
@Injectable({ providedIn: 'root' })
export class JsonImportSource {
  async readFile(file: Pick<File, 'size' | 'name' | 'text'>): Promise<AppResult<string>> {
    if (file.size > IMPORT_MAX_BYTES) {
      return failWith('file', `${file.name} is larger than 5 MB`);
    }
    try {
      return ok(await file.text());
    } catch (e) {
      return failWith('file', `Could not read ${file.name}: ${e instanceof Error ? e.message : e}`);
    }
  }
}
