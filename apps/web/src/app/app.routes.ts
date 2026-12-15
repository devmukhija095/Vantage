import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () =>
      import('./features/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/overview/overview.component').then((m) => m.OverviewComponent),
  },
  {
    path: 'contracts',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/contracts/contracts.component').then((m) => m.ContractsComponent),
  },
  {
    path: 'architecture',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/architecture/architecture.component').then((m) => m.ArchitectureComponent),
  },
  {
    path: 'patrol',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/patrol/patrol.component').then((m) => m.PatrolComponent),
  },
  {
    path: 'share/:token',
    loadComponent: () =>
      import('./features/shared-report/shared-report.component').then(
        (m) => m.SharedReportComponent,
      ),
  },
  { path: '**', redirectTo: '' },
];
