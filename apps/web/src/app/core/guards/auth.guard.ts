import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { PulseApiService } from '../services/pulse-api.service';

export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const api = inject(PulseApiService);
  const router = inject(Router);

  await auth.init();
  const user = auth.user();
  if (user) {
    api.setActiveUserId(user.id);
    return true;
  }

  return router.createUrlTree(['/login']);
};
