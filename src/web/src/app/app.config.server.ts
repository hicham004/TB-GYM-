import { ApplicationConfig, mergeApplicationConfig, provideAppInitializer } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';
import { preloadRegularFace } from './core/theme/regular-face';

/**
 * The browser configuration plus what the build-time render needs. `app.routes.server.ts` says which
 * addresses are rendered (four since the trainee fix plan's CX06a), and `main.server.ts` is the entry
 * the build runs. Each rendered document asks for the regular face with itself, which the shell does
 * not (CX06b).
 */
export const serverConfig: ApplicationConfig = mergeApplicationConfig(appConfig, {
  providers: [
    provideServerRendering(withRoutes(serverRoutes)),
    provideAppInitializer(preloadRegularFace),
  ],
});
