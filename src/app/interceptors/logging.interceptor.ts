// interceptors/logging.interceptor.ts
// Functional interceptor (Angular 17+) that:
//   1. Logs every outgoing request (method, URL, headers)
//   2. Times the request duration
//   3. Logs the response status + duration
//   4. Publishes each log entry to the RequestLogStore (BehaviorSubject)

import { HttpInterceptorFn, HttpRequest, HttpHandlerFn, HttpEvent, HttpResponse, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Observable, tap, finalize } from 'rxjs';
import { RequestLogStore } from '../core/state/request-log.store';

let requestCounter = 0;

export const loggingInterceptor: HttpInterceptorFn = (
  req: HttpRequest<unknown>,
  next: HttpHandlerFn
): Observable<HttpEvent<unknown>> => {
  const logStore = inject(RequestLogStore);
  const reqId    = ++requestCounter;
  const start    = Date.now();

  // ── Outgoing request log ──────────────────────────────────────────────────
  console.group(`%c[HTTP ↑ #${reqId}] ${req.method} ${req.url}`, 'color:#00e5ff;font-weight:bold');
  console.log('Headers:', req.headers.keys().reduce((acc, k) => ({ ...acc, [k]: req.headers.get(k) }), {}));
  if (req.body) console.log('Body:', req.body);
  console.groupEnd();

  return next(req).pipe(
    tap({
      next: event => {
        if (event instanceof HttpResponse) {
          const duration = Date.now() - start;
          // ── Successful response log ─────────────────────────────────────
          console.log(
            `%c[HTTP ↓ #${reqId}] ${event.status} ${req.method} ${req.url} (${duration}ms)`,
            'color:#39ff14;font-weight:bold'
          );
          // Push to BehaviorSubject store
          logStore.addLog({
            id:        `req-${reqId}`,
            method:    req.method,
            url:       req.urlWithParams,
            status:    event.status,
            duration,
            timestamp: new Date().toISOString(),
          });
        }
      },
      error: (error: HttpErrorResponse) => {
        const duration = Date.now() - start;
        // ── Error response log ──────────────────────────────────────────
        console.error(
          `%c[HTTP ✗ #${reqId}] ${error.status} ${req.method} ${req.url} (${duration}ms)`,
          'color:#ff3860;font-weight:bold',
          error.message
        );
        // Push error log to store
        logStore.addLog({
          id:        `req-${reqId}`,
          method:    req.method,
          url:       req.urlWithParams,
          status:    error.status,
          duration,
          timestamp: new Date().toISOString(),
          error:     error.message,
        });
      }
    }),
    finalize(() => {
      // Called whether success or error
      logStore.setLoading(false);
    })
  );
};
