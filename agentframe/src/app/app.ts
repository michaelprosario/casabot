import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'af-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<p>agentFrame</p>',
})
export class App {}
