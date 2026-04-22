// core/api/mock-api.service.ts
// Wraps JSONPlaceholder (real HTTP) + enriches with local domain data.
// Demonstrates: HttpClient, map, switchMap, mergeMap, forkJoin, error handling.

import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams, HttpErrorResponse } from '@angular/common/http';
import {
  Observable, throwError, timer, of, forkJoin
} from 'rxjs';
import {
  map, switchMap, mergeMap, catchError, delay, tap, retry, timeout
} from 'rxjs/operators';

import { User } from '../../users/models/user.models';
import {
  ApiResponse, PaginatedResponse, UserActivityLog,
  UserStats, DepartmentSummary, SystemHealth, ServiceStatus, RequestLog
} from './api.models';

// JSONPlaceholder base — real HTTP calls so network tab shows real requests
const JPH = 'https://jsonplaceholder.typicode.com';

/** Raw shape returned by JSONPlaceholder /users */
interface JPHUser {
  id: number;
  name: string;
  username: string;
  email: string;
  address: { city: string; zipcode: string; };
  phone: string;
  website: string;
  company: { name: string; catchPhrase: string; bs: string; };
}

/** Raw shape returned by JSONPlaceholder /todos */
interface JPHTodo {
  userId: number;
  id: number;
  title: string;
  completed: boolean;
}

@Injectable({ providedIn: 'root' })
export class MockApiService {
  private http = inject(HttpClient);

  // ─────────────────────────────────────────────────────────────────────────
  // Users — backed by JSONPlaceholder /users (real HTTP) enriched with map()
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Fetch all users from JSONPlaceholder, then MAP them into our User shape.
   * Demonstrates: HttpClient.get() → map()
   */
  fetchRemoteUsers(): Observable<User[]> {
    return this.http.get<JPHUser[]>(`${JPH}/users`).pipe(
      // map: transform the raw JPH shape → our domain User model
      map(jphUsers => jphUsers.map((u, i) => this.jphUserToUser(u, i))),
      // tap: side-effect logging (does not alter stream)
      tap(users => console.log(`[API] Fetched ${users.length} users from JSONPlaceholder`)),
      // retry on transient error
      retry(1),
      catchError(this.handleError)
    );
  }

  /**
   * Fetch a single user, then use switchMap to fetch their todos in sequence.
   * Demonstrates: switchMap() — cancels previous inner observable
   */
  fetchUserWithStats(userId: number): Observable<{ user: JPHUser; stats: UserStats }> {
    return this.http.get<JPHUser>(`${JPH}/users/${userId}`).pipe(
      // switchMap: for each user, fetch their todos (cancels previous if called again)
      switchMap(user =>
        this.http.get<JPHTodo[]>(`${JPH}/todos?userId=${userId}`).pipe(
          map(todos => ({
            user,
            stats: this.buildStats(user.id, todos)
          }))
        )
      ),
      tap(result => console.log(`[API] Fetched user ${userId} + ${result.stats.tasksAssigned} todos via switchMap`)),
      catchError(this.handleError)
    );
  }

  /**
   * Fetch activity logs for multiple users simultaneously.
   * Demonstrates: mergeMap() — concurrent inner observables (no cancellation)
   */
  fetchActivityForUsers(userIds: number[]): Observable<UserActivityLog[]> {
    const requests = userIds.map(id =>
      this.http.get<JPHTodo[]>(`${JPH}/todos?userId=${id}`).pipe(
        map(todos => this.todosToActivityLogs(id, todos))
      )
    );

    // mergeMap via from() + mergeMap to fire all requests concurrently
    return forkJoin(requests).pipe(
      map(results => results.flat()),
      tap(logs => console.log(`[API] Fetched ${logs.length} activity logs via mergeMap/forkJoin`)),
      catchError(this.handleError)
    );
  }

  /**
   * Fetch users + posts + todos all at once.
   * Demonstrates: forkJoin() — wait for ALL observables to complete
   */
  fetchDashboardData(): Observable<{
    users: JPHUser[];
    postCount: number;
    completedTodos: number;
    departments: DepartmentSummary[];
  }> {
    return forkJoin({
      users:    this.http.get<JPHUser[]>(`${JPH}/users`),
      posts:    this.http.get<{ id: number }[]>(`${JPH}/posts`),
      todos:    this.http.get<JPHTodo[]>(`${JPH}/todos`),
    }).pipe(
      // map: transform the combined forkJoin result into dashboard shape
      map(({ users, posts, todos }) => ({
        users,
        postCount:       posts.length,
        completedTodos:  todos.filter(t => t.completed).length,
        departments:     this.buildDepartments(users, todos),
      })),
      tap(data => console.log(`[API] forkJoin complete — ${data.users.length} users, ${data.postCount} posts, ${data.completedTodos} completed todos`)),
      catchError(this.handleError)
    );
  }

  /**
   * Simulate paginated user list with search.
   * Demonstrates: map() for pagination transformation
   */
  fetchPaginatedUsers(
    page = 1,
    pageSize = 5,
    search = ''
  ): Observable<PaginatedResponse<User>> {
    return this.http.get<JPHUser[]>(`${JPH}/users`).pipe(
      map(users => {
        // map to domain users
        const domainUsers = users.map((u, i) => this.jphUserToUser(u, i));
        // client-side filter (real API would do server-side)
        const filtered = search
          ? domainUsers.filter(u =>
              `${u.firstName} ${u.lastName} ${u.email} ${u.department}`
                .toLowerCase().includes(search.toLowerCase())
            )
          : domainUsers;
        // map to paginated shape
        const start = (page - 1) * pageSize;
        return {
          items:      filtered.slice(start, start + pageSize),
          total:      filtered.length,
          page,
          pageSize,
          totalPages: Math.ceil(filtered.length / pageSize),
        };
      }),
      catchError(this.handleError)
    );
  }

  /**
   * Fetch system health by checking multiple services concurrently.
   * Demonstrates: forkJoin for parallel requests
   */
  fetchSystemHealth(): Observable<SystemHealth> {
    // Simulate calling multiple health endpoints concurrently with forkJoin
    const endpoints = [
      { name: 'API Gateway',  url: `${JPH}/posts/1`    },
      { name: 'Auth Service', url: `${JPH}/users/1`    },
      { name: 'Data Store',   url: `${JPH}/todos/1`    },
      { name: 'CDN',          url: `${JPH}/albums/1`   },
    ];

    const healthChecks = endpoints.map(ep => {
      const start = Date.now();
      return this.http.get(ep.url).pipe(
        timeout(5000),
        map((): ServiceStatus => ({
          name:        ep.name,
          status:      'up',
          latency:     Date.now() - start,
          lastChecked: new Date().toISOString(),
        })),
        catchError((): Observable<ServiceStatus> => of({
          name:        ep.name,
          status:      'down',
          latency:     -1,
          lastChecked: new Date().toISOString(),
        }))
      );
    });

    return forkJoin(healthChecks).pipe(
      map((services): SystemHealth => ({
        status:       services.every(s => s.status === 'up') ? 'healthy' : 'degraded',
        uptime:       99.87,
        responseTime: Math.round(services.filter(s => s.latency > 0).reduce((a, s) => a + s.latency, 0) / services.length),
        activeUsers:  Math.floor(Math.random() * 50) + 120,
        totalRequests: Math.floor(Math.random() * 10000) + 45000,
        errorRate:    parseFloat((Math.random() * 0.5).toFixed(2)),
        services,
      })),
      tap(h => console.log(`[API] System health: ${h.status}, avg latency: ${h.responseTime}ms`)),
      catchError(this.handleError)
    );
  }

  /**
   * Create a user on the remote API (POST).
   * Demonstrates: switchMap chaining two requests
   */
  createRemoteUser(userData: Partial<User>): Observable<{ created: JPHUser; activityLog: UserActivityLog }> {
    const payload = {
      name:     `${userData.firstName} ${userData.lastName}`,
      username: userData.email?.split('@')[0],
      email:    userData.email,
      phone:    userData.phone,
      website:  'nexus.io',
      address:  { city: userData.location || '', zipcode: '' },
      company:  { name: userData.department || '', catchPhrase: '', bs: '' },
    };

    return this.http.post<JPHUser>(`${JPH}/users`, payload).pipe(
      // switchMap: after user created, log the creation activity
      switchMap(created =>
        // simulate posting an activity log
        this.http.post<{ id: number; title: string; completed: boolean }>(`${JPH}/todos`, {
          userId: created.id,
          title: `User ${created.name} created`,
          completed: false,
        }).pipe(
          map(log => ({
            created,
            activityLog: {
              id:          `log-${log.id}`,
              userId:      String(created.id),
              action:      'created' as const,
              description: `Account created for ${created.name}`,
              ipAddress:   '192.168.1.1',
              userAgent:   navigator.userAgent,
              timestamp:   new Date().toISOString(),
              performedBy: 'admin',
            }
          }))
        )
      ),
      tap(r => console.log(`[API] Created user ${r.created.id} + activity log via switchMap`)),
      catchError(this.handleError)
    );
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Private helpers
  // ─────────────────────────────────────────────────────────────────────────

  private readonly ROLES = ['admin', 'developer', 'designer', 'manager', 'developer', 'developer', 'viewer', 'manager', 'developer', 'designer'] as const;
  private readonly STATUSES = ['active', 'active', 'active', 'active', 'active', 'inactive', 'pending', 'suspended', 'active', 'active'] as const;
  private readonly COLORS = ['#00e5ff', '#39ff14', '#ffb700', '#bf5af2', '#ff3860'];
  private readonly DEPTS = ['Engineering', 'Design', 'Data', 'Security', 'Frontend', 'Infrastructure', 'Product', 'Legal', 'DevOps', 'Marketing'];

  private jphUserToUser(u: JPHUser, i: number): User {
    const [firstName, ...rest] = u.name.split(' ');
    const lastName = rest.join(' ') || 'User';
    return {
      id:             `remote-${u.id}`,
      firstName,
      lastName,
      email:          u.email.toLowerCase(),
      role:           this.ROLES[i % this.ROLES.length],
      status:         this.STATUSES[i % this.STATUSES.length],
      department:     this.DEPTS[i % this.DEPTS.length],
      location:       u.address.city,
      phone:          u.phone,
      bio:            u.company.catchPhrase,
      avatarInitials: (firstName[0] + (lastName[0] || '')).toUpperCase(),
      avatarColor:    this.COLORS[i % this.COLORS.length],
      joinedDate:     '2023-01-01',
      lastActive:     new Date().toISOString().split('T')[0],
      tasksAssigned:  Math.floor(Math.random() * 20) + 1,
      tasksCompleted: Math.floor(Math.random() * 15),
      permissions:    this.roleToPermissions(this.ROLES[i % this.ROLES.length]),
    };
  }

  private roleToPermissions(role: string): string[] {
    const map: Record<string, string[]> = {
      admin:     ['read', 'write', 'delete', 'admin'],
      manager:   ['read', 'write', 'delete'],
      developer: ['read', 'write'],
      designer:  ['read', 'write'],
      viewer:    ['read'],
    };
    return map[role] ?? ['read'];
  }

  private buildStats(userId: number, todos: JPHTodo[]): UserStats {
    const completed = todos.filter(t => t.completed).length;
    return {
      userId:          String(userId),
      tasksAssigned:   todos.length,
      tasksCompleted:  completed,
      tasksInProgress: todos.length - completed,
      loginCount:      Math.floor(Math.random() * 100) + 10,
      lastLoginAt:     new Date(Date.now() - Math.random() * 7 * 86400000).toISOString(),
      avgResponseTime: parseFloat((Math.random() * 4 + 0.5).toFixed(1)),
      collaborators:   Math.floor(Math.random() * 8) + 2,
    };
  }

  private todosToActivityLogs(userId: number, todos: JPHTodo[]): UserActivityLog[] {
    return todos.slice(0, 5).map(todo => ({
      id:          `log-${todo.id}`,
      userId:      String(userId),
      action:      todo.completed ? 'profile_update' : 'login',
      description: todo.title,
      ipAddress:   `192.168.${userId}.${todo.id % 255}`,
      userAgent:   'Mozilla/5.0 (Nexus Dashboard)',
      timestamp:   new Date(Date.now() - todo.id * 3600000).toISOString(),
      performedBy: 'system',
    }));
  }

  private buildDepartments(users: JPHUser[], todos: JPHTodo[]): DepartmentSummary[] {
    const depts = ['Engineering', 'Design', 'Data', 'Security', 'Frontend'];
    return depts.map((name, i) => {
      const deptUsers = users.slice(i * 2, i * 2 + 2);
      const deptTodos = todos.filter(t => deptUsers.some(u => u.id === t.userId));
      const completed = deptTodos.filter(t => t.completed).length;
      return {
        name,
        memberCount:    deptUsers.length,
        activeCount:    deptUsers.length,
        tasksCompleted: completed,
        tasksTotal:     deptTodos.length,
        completionRate: deptTodos.length ? Math.round(completed / deptTodos.length * 100) : 0,
        avgPerformance: Math.floor(Math.random() * 30) + 70,
      };
    });
  }

  private handleError(error: HttpErrorResponse): Observable<never> {
    let message = 'An unexpected error occurred';
    if (error.status === 0) {
      message = 'Network error — please check your connection';
    } else if (error.status === 401) {
      message = 'Unauthorized — please log in again';
    } else if (error.status === 403) {
      message = 'Forbidden — insufficient permissions';
    } else if (error.status === 404) {
      message = 'Resource not found';
    } else if (error.status >= 500) {
      message = `Server error (${error.status}) — please try again later`;
    } else if (error.error?.message) {
      message = error.error.message;
    }

    console.error(`[API Error] ${error.status}: ${message}`, error);
    return throwError(() => ({ status: error.status, message, timestamp: new Date().toISOString() }));
  }
}
