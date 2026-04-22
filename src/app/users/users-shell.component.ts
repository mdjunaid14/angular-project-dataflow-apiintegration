// users/users-shell.component.ts
import { Component, inject, OnInit, OnDestroy } from '@angular/core';
import { CommonModule, AsyncPipe } from '@angular/common';
import { RouterModule, Router, RouterOutlet } from '@angular/router';
import { Subject, takeUntil } from 'rxjs';
import { UserService } from './services/user.service';
import { NotificationStore, AppNotification } from '../core/state/notification.store';
import { RequestLogStore } from '../core/state/request-log.store';
import { UserStateStore } from '../core/state/user-state.store';

@Component({
  selector: 'app-users-shell',
  standalone: true,
  imports: [CommonModule, AsyncPipe, RouterModule, RouterOutlet],
  template: `
    <div class="users-shell">

      <!-- Users Sidebar -->
      <aside class="users-sidebar">
        <div class="users-sidebar-header">
          <button class="back-btn" routerLink="/">← NEXUS</button>
          <div class="module-title">
            <span class="module-icon">◈</span>
            <span>USER MGMT</span>
          </div>
        </div>

        <nav class="users-nav">
          <span class="nav-group-label">MANAGEMENT</span>
          <ul>
            @for (item of navItems; track item.path) {
              <li>
                <a class="users-nav-item"
                   [routerLink]="item.path"
                   routerLinkActive="active"
                   [routerLinkActiveOptions]="{ exact: item.exact ?? false }">
                  <span class="nav-item-icon">{{ item.icon }}</span>
                  <span class="nav-item-label">{{ item.label }}</span>
                </a>
              </li>
            }
          </ul>

          <span class="nav-group-label" style="margin-top:20px">BACKEND / RXJS</span>
          <ul>
            <li>
              <a class="users-nav-item api-link"
                 routerLink="/users/api-explorer"
                 routerLinkActive="active">
                <span class="nav-item-icon">⚡</span>
                <span class="nav-item-label">API Explorer</span>
                <span class="nav-item-badge new-badge">NEW</span>
              </a>
            </li>
          </ul>

          @if (isAdmin()) {
            <span class="nav-group-label" style="margin-top:20px">ADMIN ONLY</span>
            <ul>
              <li>
                <a class="users-nav-item" routerLink="/users/list" routerLinkActive="active">
                  <span class="nav-item-icon">◫</span>
                  <span class="nav-item-label">All Users</span>
                </a>
              </li>
            </ul>
          }
        </nav>

        <!-- Live HTTP activity indicator -->
        <div class="http-status-bar">
          <div class="hsb-row">
            <span class="hsb-label">HTTP Requests</span>
            <span class="hsb-val">{{ reqLog.totalRequests$ | async }}</span>
          </div>
          <div class="hsb-row">
            <span class="hsb-label">Avg Latency</span>
            <span class="hsb-val">{{ reqLog.avgResponseTime$ | async }}ms</span>
          </div>
          <div class="hsb-row">
            <span class="hsb-label">Success Rate</span>
            <span class="hsb-val success">{{ reqLog.successRate$ | async }}%</span>
          </div>
        </div>

        <!-- Auth user -->
        <div class="sidebar-user">
          @if (userSvc.authUser(); as user) {
            <div class="user-avatar" [style.color]="user.avatarColor">{{ user.avatarInitials }}</div>
            <div class="user-info">
              <div class="user-name">{{ user.firstName }} {{ user.lastName }}</div>
              <div class="user-role">{{ user.role | uppercase }}</div>
            </div>
            <button class="logout-btn" (click)="logout()" title="Logout">⏻</button>
          }
        </div>
      </aside>

      <!-- Main content -->
      <div class="users-content">

        <!-- Toast notification bar — async pipe on Subject stream -->
        @if (currentToast) {
          <div class="toast-bar" [class]="'toast-bar--' + currentToast.type">
            <span class="toast-icon">{{ toastIcon(currentToast.type) }}</span>
            <span class="toast-msg">{{ currentToast.message }}</span>
            <button class="toast-close" (click)="currentToast = null">✕</button>
          </div>
        }

        <router-outlet></router-outlet>
      </div>
    </div>
  `,
  styleUrls: ['./users-shell.component.css']
})
export class UsersShellComponent implements OnInit, OnDestroy {
  userSvc     = inject(UserService);
  reqLog      = inject(RequestLogStore);
  notifStore  = inject(NotificationStore);
  stateStore  = inject(UserStateStore);
  private router = inject(Router);
  private destroy$ = new Subject<void>();

  currentToast: AppNotification | null = null;

  navItems = [
    { path: '/users/dashboard', label: 'Dashboard',   icon: '⬡', exact: true },
    { path: '/users/list',      label: 'User List',   icon: '☰' },
    { path: '/users/create',    label: 'Add User',    icon: '+' },
  ];

  ngOnInit() {
    // Seed local users into the observable state store
    // so both Signals (UserService) and Observables (UserStateStore) are in sync
    this.stateStore.seedLocalUsers(
      [...(this.userSvc.users() || [])]
    );

    // Subscribe to toast Subject — gets only future notifications (no replay)
    this.notifStore.toast$.pipe(
      takeUntil(this.destroy$)
    ).subscribe(toast => {
      this.currentToast = toast;
      if (toast.autoHide) {
        setTimeout(() => {
          if (this.currentToast?.id === toast.id) this.currentToast = null;
        }, 4000);
      }
    });
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }

  isAdmin() {
    return this.userSvc.authUser()?.role === 'admin';
  }

  logout() {
    this.userSvc.logout();
    this.router.navigate(['/users/login']);
  }

  toastIcon(type: string): string {
    return { success: '✓', error: '⊘', warning: '△', info: 'ℹ' }[type] ?? 'ℹ';
  }
}
