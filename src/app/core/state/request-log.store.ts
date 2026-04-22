// core/state/request-log.store.ts
// BehaviorSubject-based store for HTTP request logs.
// Components subscribe via async pipe — no manual subscription management.

import { Injectable } from '@angular/core';
import { BehaviorSubject, Subject, Observable } from 'rxjs';
import { map, scan, shareReplay } from 'rxjs/operators';
import { RequestLog } from '../api/api.models';

@Injectable({ providedIn: 'root' })
export class RequestLogStore {

  // ── BehaviorSubject: holds current list of request logs ─────────────────
  // BehaviorSubject vs Subject: BehaviorSubject always emits the LAST value
  // to new subscribers (good for state), Subject only emits future values.
  private readonly _logs$ = new BehaviorSubject<RequestLog[]>([]);
  private readonly _loading$ = new BehaviorSubject<boolean>(false);
  private readonly _totalRequests$ = new BehaviorSubject<number>(0);

  // ── Public Observables (read-only views) ─────────────────────────────────
  /** All request logs, newest first */
  readonly logs$: Observable<RequestLog[]> = this._logs$.asObservable();

  /** Is any HTTP request currently in-flight? */
  readonly loading$: Observable<boolean> = this._loading$.asObservable();

  /** Running total of all requests ever made */
  readonly totalRequests$: Observable<number> = this._totalRequests$.asObservable();

  /** Last 10 logs only — derived observable using map() */
  readonly recentLogs$: Observable<RequestLog[]> = this._logs$.pipe(
    map(logs => logs.slice(0, 10))
  );

  /** Count of failed requests — uses map() on the BehaviorSubject stream */
  readonly errorCount$: Observable<number> = this._logs$.pipe(
    map(logs => logs.filter(l => l.status >= 400 || !!l.error).length)
  );

  /** Average response time — map() over the stream */
  readonly avgResponseTime$: Observable<number> = this._logs$.pipe(
    map(logs => {
      if (!logs.length) return 0;
      const sum = logs.reduce((a, l) => a + l.duration, 0);
      return Math.round(sum / logs.length);
    })
  );

  /** Success rate as percentage */
  readonly successRate$: Observable<number> = this._logs$.pipe(
    map(logs => {
      if (!logs.length) return 100;
      const ok = logs.filter(l => l.status >= 200 && l.status < 400).length;
      return Math.round((ok / logs.length) * 100);
    })
  );

  // ── Actions ───────────────────────────────────────────────────────────────
  addLog(log: RequestLog): void {
    this._logs$.next([log, ...this._logs$.getValue()].slice(0, 100)); // keep last 100
    this._totalRequests$.next(this._totalRequests$.getValue() + 1);
    this._loading$.next(true);
  }

  setLoading(loading: boolean): void {
    this._loading$.next(loading);
  }

  clearLogs(): void {
    this._logs$.next([]);
    this._totalRequests$.next(0);
  }

  /** Get current snapshot (for guards/non-reactive code) */
  getSnapshot(): RequestLog[] {
    return this._logs$.getValue();
  }
}
