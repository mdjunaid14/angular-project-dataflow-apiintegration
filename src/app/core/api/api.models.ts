// core/api/api.models.ts
// All shapes that come from / go to the mock REST API

export interface ApiResponse<T> {
  data: T;
  meta: {
    total: number;
    page: number;
    pageSize: number;
    timestamp: string;
  };
  status: 'success' | 'error';
  message?: string;
}

export interface ApiError {
  status: number;
  code: string;
  message: string;
  details?: Record<string, string[]>;
  timestamp: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface UserActivityLog {
  id: string;
  userId: string;
  action: 'login' | 'logout' | 'profile_update' | 'password_change' | 'role_change' | 'status_change' | 'created' | 'deleted';
  description: string;
  ipAddress: string;
  userAgent: string;
  timestamp: string;
  performedBy?: string;
  metadata?: Record<string, unknown>;
}

export interface UserStats {
  userId: string;
  tasksAssigned: number;
  tasksCompleted: number;
  tasksInProgress: number;
  loginCount: number;
  lastLoginAt: string;
  avgResponseTime: number; // hours
  collaborators: number;
}

export interface DepartmentSummary {
  name: string;
  memberCount: number;
  activeCount: number;
  tasksCompleted: number;
  tasksTotal: number;
  completionRate: number;
  avgPerformance: number;
}

export interface SystemHealth {
  status: 'healthy' | 'degraded' | 'down';
  uptime: number;
  responseTime: number;
  activeUsers: number;
  totalRequests: number;
  errorRate: number;
  services: ServiceStatus[];
}

export interface ServiceStatus {
  name: string;
  status: 'up' | 'down' | 'degraded';
  latency: number;
  lastChecked: string;
}

export interface RequestLog {
  id: string;
  method: string;
  url: string;
  status: number;
  duration: number;
  timestamp: string;
  error?: string;
}
