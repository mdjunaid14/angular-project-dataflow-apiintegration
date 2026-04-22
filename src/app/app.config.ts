// app.config.ts
import { ApplicationConfig } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideAnimations } from '@angular/platform-browser/animations';
import { provideHttpClient, withInterceptors, withFetch } from '@angular/common/http';

import { loggingInterceptor } from './interceptors/logging.interceptor';
import { errorInterceptor }   from './interceptors/error.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideAnimations(),

    // HttpClient with functional interceptors (Angular 17+)
    // Interceptor chain: errorInterceptor → loggingInterceptor → HTTP
    provideHttpClient(
      withFetch(),
      withInterceptors([errorInterceptor, loggingInterceptor])
    ),

    provideRouter(
      [
        {
          path: '',
          loadComponent: () =>
            import('./app.component').then(m => m.AppComponent),
          title: 'Nexus Dashboard'
        },
        {
          path: 'users',
          loadChildren: () =>
            import('./users/users.routes').then(m => m.USERS_ROUTES),
          title: 'User Management — Nexus'
        },
        { path: '**', redirectTo: '' }
      ],
      withComponentInputBinding()
    )
  ]
};
