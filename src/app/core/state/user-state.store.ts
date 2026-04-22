// core/state/user-state.store.ts
// BehaviorSubject-based store that bridges HttpClient data with the UI.
// Components subscribe via async pipe — zero manual subscriptions in components.

import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Observable, combineLatest, of } from 'rxjs';
import {
  map, distinctUntilChanged, debounceTime,
  shareReplay, switchMap, catchError, startWith
} from 'rxjs/operators';

import { User, UserRole, UserStatus } from '../../users/models/user.models';
import { UserStats, DepartmentSummary, UserActivityLog } from '../api/api.models';
import { MockApiService } from '../api/mock-api.service';
import { NotificationStore } from './notification.store';

export interface UserFilter {
  search: string;
  role: string;
  status: string;
}

export interface LoadingState {
  users:    boolean;
  stats:    boolean;
  activity: boolean;
  health:   boolean;
}

@Injectable({ providedIn: 'root' })
export class UserStateStore {
  private api      = inject(MockApiService);
  private notifStore = inject(NotificationStore);

  // ── Core BehaviorSubjects ─────────────────────────────────────────────────
  private readonly _localUsers$  = new BehaviorSubject<User[]>([]);
  private readonly _remoteUsers$ = new BehaviorSubject<User[]>([]);
  private readonly _filter$      = new BehaviorSubject<UserFilter>({ search: '', role: 'all', status: 'all' });
  private readonly _loading$     = new BehaviorSubject<LoadingState>({ users: false, stats: false, activity: false, health: false });
  private readonly _selectedUser$ = new BehaviorSubject<User | null>(null);
  private readonly _remoteStats$  = new BehaviorSubject<Map<string, UserStats>>(new Map());
  private readonly _activity$     = new BehaviorSubject<UserActivityLog[]>([]);
  private readonly _depts$        = new BehaviorSubject<DepartmentSummary[]>([]);

  // ── Derived Observables via map() / combineLatest() ───────────────────────

  /** All users (local + remote merged) */
  readonly allUsers$: Observable<User[]> = combineLatest([
    this._localUsers$,
    this._remoteUsers$,
  ]).pipe(
    map(([local, remote]) => [...local, ...remote]),
    shareReplay(1) // multicast — multiple subscribers share one execution
  );

  /** Filtered users — reacts to both user list AND filter changes */
  readonly filteredUsers$: Observable<User[]> = combineLatest([
    this.allUsers$,
    this._filter$.pipe(debounceTime(200), distinctUntilChanged(
      (a, b) => a.search === b.search && a.role === b.role && a.status === b.status
    )),
  ]).pipe(
    map(([users, filter]) => this.applyFilter(users, filter)),
    shareReplay(1)
  );

  /** Count of filtered users */
  readonly filteredCount$: Observable<number> = this.filteredUsers$.pipe(map(u => u.length));

  /** Total user count */
  readonly totalCount$: Observable<number> = this.allUsers$.pipe(map(u => u.length));

  /** Stats summary computed from allUsers$ using map() */
  readonly userStatsSummary$ = this.allUsers$.pipe(
    map(users => ({
      total:     users.length,
      active:    users.filter(u => u.status === 'active').length,
      inactive:  users.filter(u => u.status === 'inactive').length,
      pending:   users.filter(u => u.status === 'pending').length,
      suspended: users.filter(u => u.status === 'suspended').length,
      byRole: (['admin','developer','designer','manager','viewer'] as UserRole[]).map(r => ({
        role:  r,
        count: users.filter(u => u.role === r).length,
        pct:   users.length ? Math.round(users.filter(u => u.role === r).length / users.length * 100) : 0,
      })),
    })),
    shareReplay(1)
  );

  /** Currently selected user */
  readonly selectedUser$: Observable<User | null> = this._selectedUser$.asObservable();

  /** Loading flags */
  readonly loading$: Observable<LoadingState> = this._loading$.asObservable();

  /** Individual loading flags for granular spinners */
  readonly usersLoading$  = this.loading$.pipe(map(l => l.users),  distinctUntilChanged());
  readonly statsLoading$  = this.loading$.pipe(map(l => l.stats),  distinctUntilChanged());
  readonly activityLoading$ = this.loading$.pipe(map(l => l.activity), distinctUntilChanged());

  /** Remote stats map */
  readonly remoteStats$: Observable<Map<string, UserStats>> = this._remoteStats$.asObservable();

  /** Activity log stream */
  readonly activity$: Observable<UserActivityLog[]> = this._activity$.asObservable();

  /** Department summaries */
  readonly departments$: Observable<DepartmentSummary[]> = this._depts$.asObservable();

  /** Active filter state */
  readonly filter$: Observable<UserFilter> = this._filter$.asObservable();

  // ── Actions ───────────────────────────────────────────────────────────────

  /** Set the local (in-memory) seed users */
  seedLocalUsers(users: User[]): void {
    this._localUsers$.next(users);
  }

  /** Load remote users from API using switchMap */
  loadRemoteUsers(): void {
    this.setLoading('users', true);

    this.api.fetchRemoteUsers().pipe(
      catchError(err => {
        this.notifStore.pushError(`Failed to load remote users: ${err.message}`);
        return of([]);
      })
    ).subscribe(users => {
      this._remoteUsers$.next(users);
      this.setLoading('users', false);
      this.notifStore.pushSuccess(`Loaded ${users.length} remote users from API`);
    });
  }

  /** Load dashboard data (forkJoin demo) */
  loadDashboardData(): void {
    this.setLoading('stats', true);

    this.api.fetchDashboardData().pipe(
      catchError(err => {
        this.notifStore.pushError(`Dashboard data failed: ${err.message}`);
        this.setLoading('stats', false);
        return of(null);
      })
    ).subscribe(data => {
      if (data) {
        this._depts$.next(data.departments);
        this.notifStore.pushInfo(
          `Dashboard synced: ${data.postCount} posts, ${data.completedTodos} completed tasks`
        );
      }
      this.setLoading('stats', false);
    });
  }

  /** Load activity logs for multiple users using mergeMap (concurrent) */
  loadActivityLogs(userIds: number[]): void {
    this.setLoading('activity', true);

    this.api.fetchActivityForUsers(userIds).pipe(
      catchError(err => {
        this.notifStore.pushWarning(`Activity log partial failure: ${err.message}`);
        return of([]);
      })
    ).subscribe(logs => {
      this._activity$.next(logs);
      this.setLoading('activity', false);
    });
  }

  /** Fetch a user + their stats with switchMap */
  selectUserWithStats(userId: number): void {
    this.api.fetchUserWithStats(userId).pipe(
      catchError(err => {
        this.notifStore.pushError(`Could not load user stats: ${err.message}`);
        return of(null);
      })
    ).subscribe(result => {
      if (result) {
        const statsMap = new Map(this._remoteStats$.getValue());
        statsMap.set(String(result.user.id), result.stats);
        this._remoteStats$.next(statsMap);
      }
    });
  }

  // ── Filter actions ────────────────────────────────────────────────────────
  setFilter(partial: Partial<UserFilter>): void {
    this._filter$.next({ ...this._filter$.getValue(), ...partial });
  }

  clearFilter(): void {
    this._filter$.next({ search: '', role: 'all', status: 'all' });
  }

  // ── CRUD ──────────────────────────────────────────────────────────────────
  addUser(user: User): void {
    this._localUsers$.next([user, ...this._localUsers$.getValue()]);
    this.notifStore.pushSuccess(`User ${user.firstName} ${user.lastName} created`);
  }

  updateUser(id: string, data: Partial<User>): void {
    this._localUsers$.next(
      this._localUsers$.getValue().map(u => u.id === id ? { ...u, ...data } : u)
    );
    this._remoteUsers$.next(
      this._remoteUsers$.getValue().map(u => u.id === id ? { ...u, ...data } : u)
    );
    this.notifStore.pushSuccess(`User updated`);
  }

  deleteUser(id: string): void {
    this._localUsers$.next(this._localUsers$.getValue().filter(u => u.id !== id));
    this._remoteUsers$.next(this._remoteUsers$.getValue().filter(u => u.id !== id));
    this.notifStore.pushSuccess(`User deleted`);
  }

  updateStatus(id: string, status: UserStatus): void {
    this.updateUser(id, { status });
  }

  selectUser(user: User | null): void {
    this._selectedUser$.next(user);
  }

  getUserById(id: string): User | undefined {
    return [...this._localUsers$.getValue(), ...this._remoteUsers$.getValue()]
      .find(u => u.id === id);
  }

  // ── Private helpers ───────────────────────────────────────────────────────
  private setLoading(key: keyof LoadingState, value: boolean): void {
    this._loading$.next({ ...this._loading$.getValue(), [key]: value });
  }

  private applyFilter(users: User[], filter: UserFilter): User[] {
    return users.filter(u => {
      const matchSearch = !filter.search ||
        `${u.firstName} ${u.lastName} ${u.email} ${u.department}`
          .toLowerCase().includes(filter.search.toLowerCase());
      const matchRole   = filter.role   === 'all' || u.role   === filter.role;
      const matchStatus = filter.status === 'all' || u.status === filter.status;
      return matchSearch && matchRole && matchStatus;
    });
  }
}
