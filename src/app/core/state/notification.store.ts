// core/state/notification.store.ts
// Subject-based store for global error/success notifications emitted by interceptors.
// Demonstrates: Subject (fire-and-forget, no replay), BehaviorSubject (persisted state).

import { Injectable } from '@angular/core';
import { Subject, BehaviorSubject, Observable } from 'rxjs';
import { map, filter, scan, shareReplay } from 'rxjs/operators';

export type NotifType = 'error' | 'warning' | 'success' | 'info';
export type NotifCategory = 'auth' | 'permission' | 'server' | 'network' | 'general';

export interface AppNotification {
  id: string;
  type: NotifType;
  category: NotifCategory;
  message: string;
  timestamp: Date;
  read: boolean;
  autoHide?: boolean;
}

@Injectable({ providedIn: 'root' })
export class NotificationStore {

  // ── Subject: push-only stream, no replay for new subscribers ─────────────
  // Used for toast notifications — if you missed it, it's gone.
  private readonly _toast$ = new Subject<AppNotification>();

  // ── BehaviorSubject: persisted notification list with replay ──────────────
  // Used for the notification panel — always shows current list.
  private readonly _notifications$ = new BehaviorSubject<AppNotification[]>([]);

  // ── BehaviorSubject: unread count (derived but kept separate for perf) ────
  private readonly _unreadCount$ = new BehaviorSubject<number>(0);

  // ── Public Observables ────────────────────────────────────────────────────

  /** Stream of toast notifications (Subject — no replay) */
  readonly toast$: Observable<AppNotification> = this._toast$.asObservable();

  /** Full notification list (BehaviorSubject — replays latest to new subscribers) */
  readonly notifications$: Observable<AppNotification[]> = this._notifications$.asObservable();

  /** Unread count — derived from notifications$ using map() */
  readonly unreadCount$: Observable<number> = this._notifications$.pipe(
    map(notifs => notifs.filter(n => !n.read).length)
  );

  /** Only error/warning notifications — uses filter() + map() */
  readonly criticalNotifs$: Observable<AppNotification[]> = this._notifications$.pipe(
    map(notifs => notifs.filter(n => n.type === 'error' || n.type === 'warning'))
  );

  /** Has any unread critical notification? */
  readonly hasCritical$: Observable<boolean> = this.criticalNotifs$.pipe(
    map(notifs => notifs.some(n => !n.read))
  );

  // ── Actions ───────────────────────────────────────────────────────────────

  pushError(message: string, category: NotifCategory = 'general'): void {
    this.push({ type: 'error', category, message, autoHide: false });
  }

  pushWarning(message: string, category: NotifCategory = 'general'): void {
    this.push({ type: 'warning', category, message, autoHide: true });
  }

  pushSuccess(message: string, category: NotifCategory = 'general'): void {
    this.push({ type: 'success', category, message, autoHide: true });
  }

  pushInfo(message: string, category: NotifCategory = 'general'): void {
    this.push({ type: 'info', category, message, autoHide: true });
  }

  markRead(id: string): void {
    this._notifications$.next(
      this._notifications$.getValue().map(n =>
        n.id === id ? { ...n, read: true } : n
      )
    );
  }

  markAllRead(): void {
    this._notifications$.next(
      this._notifications$.getValue().map(n => ({ ...n, read: true }))
    );
  }

  dismiss(id: string): void {
    this._notifications$.next(
      this._notifications$.getValue().filter(n => n.id !== id)
    );
  }

  clearAll(): void {
    this._notifications$.next([]);
  }

  private push(partial: Omit<AppNotification, 'id' | 'timestamp' | 'read'>): void {
    const notif: AppNotification = {
      id:        `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date(),
      read:      false,
      ...partial,
    };

    // Emit on toast Subject (ephemeral — components that miss it won't get it)
    this._toast$.next(notif);

    // Also persist in BehaviorSubject list (components always see full history)
    this._notifications$.next([notif, ...this._notifications$.getValue()].slice(0, 50));
  }
}
