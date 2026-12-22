import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideAgentFrameInfra } from './infra/providers';

export const appConfig: ApplicationConfig = {
  providers: [provideBrowserGlobalErrorListeners(), provideAgentFrameInfra()],
};
