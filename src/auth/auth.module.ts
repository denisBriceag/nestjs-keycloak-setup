import { forwardRef, Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';

import { UsersModule } from '@modules/users/users.module';

import { AuthController } from './controllers/auth.controller';
import { AuthService } from './services/auth/auth.service';
import { KeycloakTokenService } from './services/keycloak-token/keycloak-token.service';
import { KeycloakAdminService } from './services/keycloak-admin/keycloak-admin.service';
import { KeycloakUserService } from './services/keycloak-user/keycloak-user.service';
import { LoginAttemptService } from './services/login-attempt/login-attempt.service';
import { TokenDenylistService } from './services/token-denylist/token-denylist.service';
import { AuthGuard } from './guards/auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { PasswordAuthProvider } from './providers/password-auth.provider';
import { AppleAuthProvider } from './providers/apple-auth.provider';
import { GoogleAuthProvider } from './providers/google-auth.provider';
import { FacebookAuthProvider } from './providers/facebook-auth.provider';

@Module({
  imports: [
    HttpModule.register({ timeout: 10_000 }),
    forwardRef(() => UsersModule),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    KeycloakTokenService,
    KeycloakAdminService,
    KeycloakUserService,
    LoginAttemptService,
    TokenDenylistService,
    AuthGuard,
    RolesGuard,
    PasswordAuthProvider,
    AppleAuthProvider,
    GoogleAuthProvider,
    FacebookAuthProvider,
  ],
  exports: [TokenDenylistService, AuthGuard, RolesGuard],
})
export class AuthModule {}
