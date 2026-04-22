// interceptors/error.interceptor.ts
// Functional interceptor that:
//   1. Adds auth token header to every request
//   2. Catches 401 → triggers logout flow
//   3. Catches 429 → retries with exponential backoff
//   4. Catches 5xx → notifies global error stream (Subject)

import { HttpInterceptorFn, HttpRequest, HttpHandlerFn, HttpEvent, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Observable, throwError, timer } from 'rxjs';
import { catchError, switchMap, retry } from 'rxjs/operators';
import { NotificationStore } from '../core/state/notification.store';

export const errorInterceptor: HttpInterceptorFn = (
  req: HttpRequest<unknown>,
  next: HttpHandlerFn
): Observable<HttpEvent<unknown>> => {
  const notifStore = inject(NotificationStore);

  // ── 1. Attach auth token (demo — would come from AuthService) ─────────────
  const token = 'nexus-demo-jwt-token';
  const authReq = req.clone({
    setHeaders: {
      Authorization: `Bearer ${token}`,
      'X-Client-Version': '2.4.0',
      'X-Request-ID':     `nexus-${Date.now()}`,
    }
  });

  return next(authReq).pipe(
    // ── 2. Automatic retry with exponential backoff for rate-limiting ────────
    retry({
      count: 2,
      delay: (error, attempt) => {
        if (error instanceof HttpErrorResponse && error.status === 429) {
          const backoff = Math.pow(2, attempt) * 1000; // 2s, 4s
          console.warn(`[ErrorInterceptor] 429 Too Many Requests — retrying in ${backoff}ms (attempt ${attempt})`);
          return timer(backoff);
        }
        return throwError(() => error); // don't retry other errors
      }
    }),

    // ── 3. Catch and classify errors ─────────────────────────────────────────
    catchError((error: HttpErrorResponse) => {
      // 401 Unauthorized → push to logout Subject
      if (error.status === 401) {
        console.warn('[ErrorInterceptor] 401 — session expired, forcing logout');
        notifStore.pushError('Session expired. Please log in again.', 'auth');
        // In a real app: inject Router + navigate to /login
      }

      // 403 Forbidden → notify user
      else if (error.status === 403) {
        notifStore.pushError('Access denied. You do not have permission for this action.', 'permission');
      }

      // 5xx Server errors → notify user
      else if (error.status >= 500) {
        notifStore.pushError(`Server error (${error.status}). Our team has been notified.`, 'server');
      }

      // Network errors (status 0)
      else if (error.status === 0) {
        notifStore.pushError('Network connection lost. Please check your internet connection.', 'network');
      }

      // Re-throw for component-level handling
      return throwError(() => ({
        status:    error.status,
        message:   error.message,
        url:       error.url,
        timestamp: new Date().toISOString(),
      }));
    })
  );
};
