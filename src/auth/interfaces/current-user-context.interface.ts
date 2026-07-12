import { UserRole } from '@modules/users/enums/user-role.enum';
import { SubscriptionPlan } from '@modules/users/enums/subscription-plan.enum';

export interface CurrentUserContext {
  keycloakSub: string;
  userId: string;
  email: string;
  name?: string;
  role: UserRole;
  keycloakRoles: string[];
  subscriptionPlan: SubscriptionPlan;
}
