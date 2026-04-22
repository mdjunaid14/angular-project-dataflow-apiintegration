// users/pages/activity/api-explorer.component.ts
// Live interactive page demonstrating every required RxJS operator with real HTTP.
// All data bound via async pipe — zero manual subscriptions.

import {
  Component, inject, OnInit, OnDestroy
} from '@angular/core';
import { CommonModule, AsyncPipe } from '@angular/common';
import { RouterModule } from '@angular/router';
import {
  Subject, BehaviorSubject, Observable, of, combineLatest,
  interval, merge, from, forkJoin
} from 'rxjs';
import {
  map, switchMap, mergeMap, takeUntil,
  debounceTime, distinctUntilChanged, catchError,
  scan, startWith, tap, share, filter
} from 'rxjs/operators';
import { ReactiveFormsModule, FormControl } from '@angular/forms';

import { MockApiService } from '../../../core/api/mock-api.service';
import { UserStateStore } from '../../../core/state/user-state.store';
import { RequestLogStore } from '../../../core/state/request-log.store';
import { NotificationStore } from '../../../core/state/notification.store';
import { SystemHealth, UserActivityLog, DepartmentSummary } from '../../../core/api/api.models';
import { User } from '../../models/user.models';

@Component({
  selector: 'app-api-explorer',
  standalone: true,
  imports: [CommonModule, AsyncPipe, RouterModule, ReactiveFormsModule],
  template: `
    <div class="page">

      <!-- Page header -->
      <div class="ex-header">
        <div>
          <h1 class="ex-title">API & RxJS Explorer</h1>
          <p class="ex-sub">Live demonstrations of HttpClient, interceptors, and RxJS operators</p>
        </div>
        <div class="ex-header-actions">
          <div class="live-dot" [class.active]="(reqLog.loading$ | async)"></div>
          <span class="live-label">{{ (reqLog.loading$ | async) ? 'REQUEST IN FLIGHT' : 'IDLE' }}</span>
        </div>
      </div>

      <!-- Stats bar — all async pipe, no subscribe() -->
      <div class="ex-stats-bar">
        <div class="ex-stat">
          <span class="es-val">{{ reqLog.totalRequests$ | async }}</span>
          <span class="es-lbl">TOTAL REQUESTS</span>
        </div>
        <div class="ex-stat">
          <span class="es-val">{{ reqLog.avgResponseTime$ | async }}ms</span>
          <span class="es-lbl">AVG LATENCY</span>
        </div>
        <div class="ex-stat">
          <span class="es-val">{{ reqLog.successRate$ | async }}%</span>
          <span class="es-lbl">SUCCESS RATE</span>
        </div>
        <div class="ex-stat">
          <span class="es-val">{{ reqLog.errorCount$ | async }}</span>
          <span class="es-lbl">ERRORS</span>
        </div>
        <div class="ex-stat">
          <span class="es-val">{{ (stateStore.totalCount$ | async) || 0 }}</span>
          <span class="es-lbl">TOTAL USERS</span>
        </div>
      </div>

      <!-- ════════════════════════════════════════════════════════════
           SECTION 1 — map() + HttpClient.get()
           ══════════════════════════════════════════════════════════ -->
      <div class="ex-section">
        <div class="ex-section-header">
          <div class="ex-badge badge-cyan">map()</div>
          <h2 class="ex-section-title">Remote Users via HttpClient + map()</h2>
          <button class="ex-run-btn" (click)="runFetchUsers()" [disabled]="stateStore.usersLoading$ | async">
            @if (stateStore.usersLoading$ | async) {
              <span class="spinner">↻</span> Fetching...
            } @else {
              ▶ FETCH FROM API
            }
          </button>
        </div>
        <p class="ex-desc">
          <code>HttpClient.get&lt;JPHUser[]&gt;(url).pipe(map(users => users.map(toUser)))</code>
          — transforms the raw JSONPlaceholder response into our User domain model.
          Bound via <strong>async pipe</strong>.
        </p>

        @if (stateStore.usersLoading$ | async) {
          <div class="ex-loading">
            <span class="spinner-lg">↻</span>
            <span>Fetching users from JSONPlaceholder API...</span>
          </div>
        }

        <!-- async pipe renders the observable directly — no subscribe() needed -->
        @if (remoteUsers$ | async; as users) {
          @if (users.length > 0) {
            <div class="ex-user-grid">
              @for (user of users; track user.id; let i = $index) {
                <div class="ex-user-card" [style.animation-delay]="i * 0.04 + 's'">
                  <div class="ex-avatar" [style.border-color]="user.avatarColor + '55'" [style.color]="user.avatarColor">
                    {{ user.avatarInitials }}
                  </div>
                  <div class="ex-user-info">
                    <div class="ex-user-name">{{ user.firstName }} {{ user.lastName }}</div>
                    <div class="ex-user-email">{{ user.email }}</div>
                    <div class="ex-user-meta">{{ user.department }} · {{ user.location }}</div>
                  </div>
                  <span class="role-pill role-{{ user.role }}">{{ user.role }}</span>
                </div>
              }
            </div>
          }
        }
      </div>

      <!-- ════════════════════════════════════════════════════════════
           SECTION 2 — switchMap()
           ══════════════════════════════════════════════════════════ -->
      <div class="ex-section">
        <div class="ex-section-header">
          <div class="ex-badge badge-purple">switchMap()</div>
          <h2 class="ex-section-title">User + Stats — Sequential fetch with switchMap</h2>
        </div>
        <p class="ex-desc">
          <code>fetchUser(id).pipe(switchMap(user => fetchTodos(user.id)))</code>
          — fetches a user, then cancels any in-flight stats request and fires a new one.
          Pick a user ID (1–10) to see it in action:
        </p>

        <div class="ex-controls">
          @for (id of [1,2,3,4,5]; track id) {
            <button class="ex-id-btn"
              [class.active]="selectedUserId === id"
              (click)="loadUserStats(id)">
              User {{ id }}
            </button>
          }
        </div>

        @if (userWithStats$ | async; as result) {
          <div class="ex-result-card" style="animation: fade-up 0.3s ease">
            <div class="ex-result-row">
              <span class="ex-result-lbl">Name</span>
              <span class="ex-result-val">{{ result.user.name }}</span>
            </div>
            <div class="ex-result-row">
              <span class="ex-result-lbl">Company</span>
              <span class="ex-result-val">{{ result.user.company.name }}</span>
            </div>
            <div class="ex-result-row">
              <span class="ex-result-lbl">Tasks Assigned</span>
              <span class="ex-result-val accent-cyan">{{ result.stats.tasksAssigned }}</span>
            </div>
            <div class="ex-result-row">
              <span class="ex-result-lbl">Tasks Completed</span>
              <span class="ex-result-val accent-green">{{ result.stats.tasksCompleted }}</span>
            </div>
            <div class="ex-result-row">
              <span class="ex-result-lbl">Avg Response Time</span>
              <span class="ex-result-val">{{ result.stats.avgResponseTime }}h</span>
            </div>
          </div>
        }
      </div>

      <!-- ════════════════════════════════════════════════════════════
           SECTION 3 — mergeMap() + concurrent activity logs
           ══════════════════════════════════════════════════════════ -->
      <div class="ex-section">
        <div class="ex-section-header">
          <div class="ex-badge badge-amber">mergeMap()</div>
          <h2 class="ex-section-title">Activity Logs — Concurrent fetch with mergeMap</h2>
          <button class="ex-run-btn" (click)="runActivityLogs()">
            @if (stateStore.activityLoading$ | async) {
              <span class="spinner">↻</span> Loading...
            } @else {
              ▶ LOAD ACTIVITY
            }
          </button>
        </div>
        <p class="ex-desc">
          <code>from(userIds).pipe(mergeMap(id => fetchActivity(id)))</code>
          — fires requests for multiple users <em>concurrently</em> (no cancellation,
          unlike switchMap). All results are merged as they arrive.
        </p>

        @if (stateStore.activityLoading$ | async) {
          <div class="ex-loading">
            <span class="spinner-lg">↻</span>
            <span>Fetching activity for 3 users concurrently...</span>
          </div>
        }

        @if (stateStore.activity$ | async; as logs) {
          @if (logs.length > 0) {
            <div class="ex-log-list">
              @for (log of logs.slice(0, 12); track log.id) {
                <div class="ex-log-item">
                  <span class="log-action log-{{ log.action }}">{{ log.action }}</span>
                  <span class="log-desc">{{ log.description | slice:0:60 }}...</span>
                  <span class="log-time">User #{{ log.userId }}</span>
                </div>
              }
            </div>
          }
        }
      </div>

      <!-- ════════════════════════════════════════════════════════════
           SECTION 4 — forkJoin() dashboard
           ══════════════════════════════════════════════════════════ -->
      <div class="ex-section">
        <div class="ex-section-header">
          <div class="ex-badge badge-green">forkJoin()</div>
          <h2 class="ex-section-title">Dashboard Data — Parallel fetch with forkJoin</h2>
          <button class="ex-run-btn" (click)="runDashboard()">
            @if (stateStore.statsLoading$ | async) {
              <span class="spinner">↻</span> Fetching...
            } @else {
              ▶ LOAD DASHBOARD
            }
          </button>
        </div>
        <p class="ex-desc">
          <code>forkJoin(&#123; users$, posts$, todos$ &#125;).pipe(map(...))</code>
          — waits for ALL three HTTP calls to complete before emitting.
          Perfect for initial page load that requires multiple data sources.
        </p>

        @if (stateStore.statsLoading$ | async) {
          <div class="ex-loading">
            <span class="spinner-lg">↻</span>
            <span>Running 3 parallel HTTP requests via forkJoin...</span>
          </div>
        }

        @if (stateStore.departments$ | async; as depts) {
          @if (depts.length > 0) {
            <div class="ex-dept-grid">
              @for (dept of depts; track dept.name) {
                <div class="ex-dept-card">
                  <div class="dept-name">{{ dept.name }}</div>
                  <div class="dept-stats">
                    <span class="dept-stat">{{ dept.memberCount }} members</span>
                    <span class="dept-stat accent-green">{{ dept.completionRate }}% done</span>
                  </div>
                  <div class="dept-bar">
                    <div class="dept-bar-fill" [style.width.%]="dept.completionRate"></div>
                  </div>
                </div>
              }
            </div>
          }
        }
      </div>

      <!-- ════════════════════════════════════════════════════════════
           SECTION 5 — System health (forkJoin parallel health checks)
           ══════════════════════════════════════════════════════════ -->
      <div class="ex-section">
        <div class="ex-section-header">
          <div class="ex-badge badge-red">forkJoin + timeout</div>
          <h2 class="ex-section-title">System Health — Parallel service checks</h2>
          <button class="ex-run-btn" (click)="runHealthCheck()">
            @if (healthLoading) { <span class="spinner">↻</span> Checking... }
            @else { ▶ RUN HEALTH CHECK }
          </button>
        </div>
        <p class="ex-desc">
          <code>forkJoin([...healthChecks]).pipe(map(services => buildHealth(services)))</code>
          — pings 4 services concurrently with <code>timeout(5000)</code> fallback.
        </p>

        @if (health$ | async; as health) {
          <div class="ex-health">
            <div class="health-status" [class]="'health-' + health.status">
              <span class="health-icon">{{ health.status === 'healthy' ? '◎' : '△' }}</span>
              <span class="health-label">{{ health.status | uppercase }}</span>
              <span class="health-meta">{{ health.responseTime }}ms avg · {{ health.errorRate }}% errors · {{ health.activeUsers }} online</span>
            </div>
            <div class="health-services">
              @for (svc of health.services; track svc.name) {
                <div class="svc-item">
                  <span class="svc-dot" [class]="'svc-dot--' + svc.status"></span>
                  <span class="svc-name">{{ svc.name }}</span>
                  <span class="svc-latency">{{ svc.latency > 0 ? svc.latency + 'ms' : 'timeout' }}</span>
                </div>
              }
            </div>
          </div>
        }
      </div>

      <!-- ════════════════════════════════════════════════════════════
           SECTION 6 — Live search with debounce + switchMap
           ══════════════════════════════════════════════════════════ -->
      <div class="ex-section">
        <div class="ex-section-header">
          <div class="ex-badge badge-cyan">debounce + switchMap</div>
          <h2 class="ex-section-title">Live Search — debounceTime + distinctUntilChanged + switchMap</h2>
        </div>
        <p class="ex-desc">
          Search input → <code>debounceTime(400)</code> → <code>distinctUntilChanged()</code>
          → <code>switchMap(term => api.search(term))</code>.
          Only fires when input settles, cancels previous requests.
        </p>

        <div class="ex-search-wrap">
          <span class="ex-search-icon">⌕</span>
          <input [formControl]="searchControl" type="text"
                 class="ex-search-input" placeholder="Type to search users...">
          @if (searchControl.value) {
            <button class="ex-clear-btn" (click)="searchControl.setValue('')">✕</button>
          }
        </div>

        @if (searchResults$ | async; as results) {
          <p class="ex-search-count">{{ results.total }} results (page {{ results.page }} of {{ results.totalPages }})</p>
          <div class="ex-search-results">
            @for (user of results.items; track user.id) {
              <div class="ex-search-item">
                <span class="sr-av" [style.color]="user.avatarColor">{{ user.avatarInitials }}</span>
                <span class="sr-name">{{ user.firstName }} {{ user.lastName }}</span>
                <span class="sr-email">{{ user.email }}</span>
                <span class="role-pill role-{{ user.role }}">{{ user.role }}</span>
              </div>
            }
            @empty {
              <div class="ex-empty">No users found for "{{ searchControl.value }}"</div>
            }
          </div>
        }
      </div>

      <!-- ════════════════════════════════════════════════════════════
           SECTION 7 — HTTP Request Log (BehaviorSubject + async pipe)
           ══════════════════════════════════════════════════════════ -->
      <div class="ex-section">
        <div class="ex-section-header">
          <div class="ex-badge badge-purple">BehaviorSubject</div>
          <h2 class="ex-section-title">HTTP Request Log — Live interceptor output</h2>
          <button class="ex-run-btn ex-run-btn--sm" (click)="reqLog.clearLogs()">CLEAR</button>
        </div>
        <p class="ex-desc">
          Every HTTP request flows through the logging interceptor which pushes to a
          <code>BehaviorSubject</code>. This table is bound via <strong>async pipe</strong>
          — check the browser console for full request/response details.
        </p>

        <div class="req-table-wrap">
          <table class="req-table">
            <thead>
              <tr>
                <th>METHOD</th>
                <th>URL</th>
                <th>STATUS</th>
                <th>DURATION</th>
                <th>TIME</th>
              </tr>
            </thead>
            <tbody>
              @for (log of reqLog.recentLogs$ | async; track log.id) {
                <tr [class.req-error]="log.status >= 400 || !!log.error">
                  <td><span class="method-badge method-{{ log.method }}">{{ log.method }}</span></td>
                  <td class="req-url">{{ log.url | slice:0:60 }}{{ log.url.length > 60 ? '…' : '' }}</td>
                  <td><span class="status-badge" [class.st-ok]="log.status < 400" [class.st-err]="log.status >= 400">{{ log.status }}</span></td>
                  <td class="req-dur">{{ log.duration }}ms</td>
                  <td class="req-ts">{{ log.timestamp | date:'HH:mm:ss' }}</td>
                </tr>
              }
              @empty {
                <tr><td colspan="5" class="req-empty">No requests yet — click any ▶ button above</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>

    </div>
  `,
  styleUrls: ['./api-explorer.component.css']
})
export class ApiExplorerComponent implements OnInit, OnDestroy {
  api        = inject(MockApiService);
  stateStore = inject(UserStateStore);
  reqLog     = inject(RequestLogStore);
  notifStore = inject(NotificationStore);

  // ── Destroy signal to avoid subscription leaks ───────────────────────────
  private destroy$ = new Subject<void>();

  // ── Local state ───────────────────────────────────────────────────────────
  selectedUserId: number | null = null;
  healthLoading = false;

  // ── Subjects for switchMap demo ───────────────────────────────────────────
  private userIdSubject$ = new Subject<number>();
  private healthSubject$ = new Subject<void>();

  // ── Observables exposed to the template (all consumed via async pipe) ─────

  /** Remote users from map() demo */
  remoteUsers$!: Observable<User[]>;

  /**
   * switchMap demo: each emission on userIdSubject$ cancels the previous
   * inner observable and starts a new one.
   */
  userWithStats$!: Observable<{ user: any; stats: any }>;

  /**
   * Live search: debounce → distinctUntilChanged → switchMap
   */
  searchControl = new FormControl('');
  searchResults$!: Observable<any>;

  /**
   * System health via forkJoin
   */
  health$!: Observable<SystemHealth>;

  ngOnInit() {
    // ── switchMap: user stats ─────────────────────────────────────────────
    this.userWithStats$ = this.userIdSubject$.pipe(
      switchMap(id => this.api.fetchUserWithStats(id).pipe(
        catchError(() => of(null))
      )),
      filter(Boolean),
      takeUntil(this.destroy$),
      share()
    );

    // ── debounceTime + distinctUntilChanged + switchMap: live search ──────
    this.searchResults$ = this.searchControl.valueChanges.pipe(
      startWith(''),
      debounceTime(400),
      distinctUntilChanged(),
      switchMap(term =>
        this.api.fetchPaginatedUsers(1, 5, term ?? '').pipe(
          catchError(() => of({ items: [], total: 0, page: 1, pageSize: 5, totalPages: 0 }))
        )
      ),
      takeUntil(this.destroy$),
      share()
    );

    // ── forkJoin: health check (re-fires on each healthSubject$ emission) ─
    this.health$ = this.healthSubject$.pipe(
      switchMap(() => {
        this.healthLoading = true;
        return this.api.fetchSystemHealth().pipe(
          tap(() => this.healthLoading = false),
          catchError(err => {
            this.healthLoading = false;
            return of(null);
          })
        );
      }),
      filter(Boolean),
      takeUntil(this.destroy$),
      share()
    ) as Observable<SystemHealth>;

    // ── Remote users observable (re-uses state store stream) ─────────────
    this.remoteUsers$ = this.stateStore.allUsers$.pipe(
      map(users => users.filter(u => u.id.startsWith('remote-'))),
      takeUntil(this.destroy$)
    );

    // ── Seed local users into state store ─────────────────────────────────
    this.notifStore.pushInfo('API Explorer loaded — click ▶ buttons to run RxJS demos');
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }

  // ── Action handlers ───────────────────────────────────────────────────────

  /** Triggers map() demo */
  runFetchUsers(): void {
    this.stateStore.loadRemoteUsers();
  }

  /** Triggers switchMap demo */
  loadUserStats(id: number): void {
    this.selectedUserId = id;
    this.userIdSubject$.next(id);
  }

  /** Triggers mergeMap demo */
  runActivityLogs(): void {
    this.stateStore.loadActivityLogs([1, 2, 3]);
  }

  /** Triggers forkJoin demo */
  runDashboard(): void {
    this.stateStore.loadDashboardData();
  }

  /** Triggers health check */
  runHealthCheck(): void {
    this.healthSubject$.next();
  }
}
