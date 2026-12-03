// DEVELOPMENT FIXTURE: invented session, removed from production builds.
import type { AdminSession } from '../session';

export const devSession: AdminSession = {
  name: 'DEV_FIXTURE admin',
  signOut: () => {
    window.location.assign('/admin/dev/signed-out');
    return Promise.resolve();
  },
};
