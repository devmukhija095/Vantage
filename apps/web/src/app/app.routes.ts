import { Routes } from '@angular/router';
import { MissionControlComponent } from './features/mission-control/mission-control.component';
import { OnboardingComponent } from './features/onboarding/onboarding.component';
import { SharedReportComponent } from './features/shared-report/shared-report.component';
import { VaultComponent } from './features/vault/vault.component';

export const routes: Routes = [
  { path: '', component: MissionControlComponent },
  { path: 'onboarding', component: OnboardingComponent },
  { path: 'vault', component: VaultComponent },
  { path: 'share/:token', component: SharedReportComponent },
  { path: '**', redirectTo: '' },
];
