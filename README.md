# Nexus Dashboard — Angular 17 Full-Stack Project

A complete Angular 17 dashboard + user management system demonstrating:
- Component architecture with @Input/@Output
- Reactive routing with guards & lazy loading  
- Reactive forms with custom validators
- **HttpClient with interceptors**
- **RxJS operators: map, switchMap, mergeMap, forkJoin**
- **BehaviorSubject & Subject state management**
- **async pipe throughout — zero manual subscribe() in components**

## Quick Start

```bash
cd ng-dashboard
npm install
ng serve
# → http://localhost:4200
```

## Demo Login
- Email: `a.reyes@nexus.io` (or any user email)  
- Password: `nexus123`

## Key Routes

| URL | Description | Guard |
|-----|-------------|-------|
| `/` | Main task dashboard | None |
| `/users/login` | Login (reactive form) | None |
| `/users/dashboard` | User stats overview | authGuard |
| `/users/list` | Directory + search/filter | authGuard |
| `/users/profile/:id` | User profile, status control | authGuard |
| `/users/create` | Create user form | adminGuard |
| `/users/edit/:id` | Edit user form | adminGuard |
| `/users/api-explorer` | **RxJS + HttpClient live demo** | authGuard |

## Architecture

```
src/app/
├── root.component.ts              # Router-outlet bootstrap
├── app.component.ts               # Main dashboard (signals-based)
├── app.config.ts                  # provideHttpClient + interceptors
│
├── interceptors/
│   ├── logging.interceptor.ts     # Times + logs every HTTP request
│   └── error.interceptor.ts       # Auth headers, 401/403/5xx handling, retry
│
├── core/
│   ├── api/
│   │   ├── api.models.ts          # HTTP response interfaces
│   │   └── mock-api.service.ts    # HttpClient + map/switchMap/mergeMap/forkJoin
│   └── state/
│       ├── request-log.store.ts   # BehaviorSubject — live HTTP log
│       ├── notification.store.ts  # Subject (toasts) + BehaviorSubject (list)
│       └── user-state.store.ts    # BehaviorSubject + combineLatest state
│
├── guards/
│   └── auth.guard.ts              # authGuard + adminGuard
│
├── models/dashboard.models.ts
├── services/dashboard.service.ts  # Angular Signals state
│
├── components/
│   ├── sidebar/                   # @Output viewChanged
│   ├── header/                    # @Input/@Output
│   ├── stats-widget/              # @Input stat, @Output clicked
│   ├── task-card/                 # @Input/@Output + ng-template
│   └── notification-panel/
│
└── users/                         ← LAZY LOADED MODULE
    ├── users.routes.ts
    ├── users-shell.component.ts   # Toast via Subject async pipe
    ├── models/user.models.ts
    ├── services/user.service.ts   # Angular Signals (local state)
    ├── components/
    │   ├── user-card/             # @Input/@Output
    │   └── role-badge/            # @Input
    └── pages/
        ├── login/                 # Reactive form + validators
        ├── dashboard/             # forkJoin stats
        ├── user-list/             # debounce + query params
        ├── user-profile/          # Route params + status control
        ├── user-form/             # Custom validators + strength meter
        └── activity/
            └── api-explorer/      # Interactive RxJS demo page
```

## RxJS Operator Usage

| Operator | Location | What it does |
|----------|----------|-------------|
| `map()` | `mock-api.service.ts:fetchRemoteUsers()` | Transforms JPH User → domain User |
| `map()` | `mock-api.service.ts:fetchPaginatedUsers()` | Builds paginated response |
| `map()` | `user-state.store.ts` | Derives `filteredUsers$`, `userStatsSummary$` |
| `switchMap()` | `mock-api.service.ts:fetchUserWithStats()` | Chains user → todos requests, cancels stale |
| `switchMap()` | `mock-api.service.ts:createRemoteUser()` | Create → log activity in sequence |
| `switchMap()` | `api-explorer.component.ts` | Live search + health check triggers |
| `mergeMap()` | `mock-api.service.ts:fetchActivityForUsers()` | Concurrent activity log fetching |
| `forkJoin()` | `mock-api.service.ts:fetchDashboardData()` | Parallel users + posts + todos |
| `forkJoin()` | `mock-api.service.ts:fetchSystemHealth()` | Parallel service health checks |
| `debounceTime` | `user-list.component.ts` + `api-explorer` | Throttles search input |
| `distinctUntilChanged` | `user-state.store.ts` + `api-explorer` | Prevents duplicate requests |
| `retry` | `mock-api.service.ts` | Auto-retry transient errors |
| `catchError` | All API calls | Graceful error fallback |
| `takeUntil` | `api-explorer.component.ts` | Automatic subscription cleanup |
| `combineLatest` | `user-state.store.ts` | Merge users + filter streams |
| `shareReplay(1)` | `user-state.store.ts` | Multicast observable |

## Interceptors

### loggingInterceptor
- Assigns a sequential `#ID` to every request
- Logs method, URL, headers to console (colour-coded)
- Times the full round-trip
- Pushes `RequestLog` to `RequestLogStore` (BehaviorSubject)
- Visible in **API Explorer → Request Log table**

### errorInterceptor
- Attaches `Authorization: Bearer …`, `X-Client-Version`, `X-Request-ID` headers
- Catches 401 → triggers logout notification
- Catches 403 → permission denied notification  
- Catches 5xx → server error notification
- Catches status 0 → network error notification
- Implements exponential backoff retry for 429 Too Many Requests
- All errors pushed to `NotificationStore` visible as toast bars

## State Architecture

```
Subject             → NotificationStore.toast$   (ephemeral toasts, no replay)
BehaviorSubject     → NotificationStore.list$     (persisted, replays to new subscribers)
BehaviorSubject     → RequestLogStore.logs$        (HTTP request history)
BehaviorSubject     → UserStateStore._filter$      (current search/filter state)
combineLatest       → UserStateStore.filteredUsers$ (users + filter → derived stream)
async pipe          → Every template — zero manual subscriptions
```
