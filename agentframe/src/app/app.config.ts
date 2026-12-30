import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideAgentFrameInfra } from './infra/providers';
import { provideIcons } from './ui/icons';

export const appConfig: ApplicationConfig = {
  providers: [provideIcons(), provideBrowserGlobalErrorListeners(), provideAgentFrameInfra()],
};
