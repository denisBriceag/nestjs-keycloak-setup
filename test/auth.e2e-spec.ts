process.env.AUTH_USER_CONTEXT_CACHE_TTL_SECONDS = '0';
process.env.AUTH_SIGN_IN_MAX_PER_IP_PER_MINUTE = '1000';
process.env.AUTH_SIGN_UP_MAX_PER_IP_PER_MINUTE = '100';
process.env.AUTH_SIGN_UP_MAX_PER_IP_PER_HOUR = '100';

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { Server } from 'net';
import { DataSource } from 'typeorm';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from '../src/app.module';

// getHttpServer() is typed any in NestJS; cast once here so callers are type-safe
function httpServer(app: INestApplication): Server {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return -- INestApplication.getHttpServer() returns any; runtime value is always http.Server
  return app.getHttpServer();
}

interface ErrorBody {
  statusCode: number;
  code: string;
  message: string;
  requestId: string;
}

interface SignUpBody {
  user: {
    id: string;
    email: string;
    role: string;
    status: string;
    subscriptionPlan: string;
  };
}

interface SignInBody {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  user: { email: string };
}

interface RefreshBody {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: number;
  refreshExpiresIn: number;
  user: { email: string };
}

interface ProfileBody {
  id: string;
  email: string;
  language: string;
  defaultCurrency: string;
}

const runId = Date.now();
const password = 'StrongPassword123!';
const landlordEmail = `e2e-landlord-${runId}@example.com`;
const lockoutEmail = `e2e-lockout-${runId}@example.com`;
const blockedEmail = `e2e-blocked-${runId}@example.com`;

describe('Auth (e2e) — requires docker compose infra', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    // mirror main.ts bootstrap wiring
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    dataSource = app.get(DataSource);
  });

  afterAll(async () => {
    await dataSource.query(
      `DELETE FROM users WHERE email LIKE 'e2e-%-${runId}@example.com'`,
    );
    await app.close();
  });

  const signUp = (body: Record<string, unknown>) =>
    request(httpServer(app)).post('/api/auth/sign-up').send(body);

  const signIn = (body: Record<string, unknown>) =>
    request(httpServer(app)).post('/api/auth/sign-in').send(body);

  const refresh = (body: Record<string, unknown>) =>
    request(httpServer(app)).post('/api/auth/refresh').send(body);

  it('signs up a landlord by default', async () => {
    const res = await signUp({
      email: landlordEmail,
      password,
      name: 'E2E Landlord',
    });
    expect(res.status).toBe(201);
    const body = res.body as SignUpBody;
    expect(body.user).toMatchObject({
      email: landlordEmail,
      role: 'LANDLORD',
      status: 'ACTIVE',
      subscriptionPlan: 'FREE',
    });
    expect(res.body).not.toHaveProperty('accessToken');
  });

  it('rejects a duplicate sign-up with USER_ALREADY_EXISTS', async () => {
    const res = await signUp({ email: landlordEmail, password });
    expect(res.status).toBe(409);
    expect((res.body as ErrorBody).code).toBe('USER_ALREADY_EXISTS');
  });

  it('rejects public ADMIN sign-up', async () => {
    const res = await signUp({
      email: `e2e-admin-${runId}@example.com`,
      password,
      role: 'ADMIN',
    });
    expect(res.status).toBe(403);
    expect((res.body as ErrorBody).code).toBe('ADMIN_SIGNUP_NOT_ALLOWED');
  });

  it('rejects invalid payloads with VALIDATION_ERROR', async () => {
    const res = await signUp({ email: 'not-an-email', password: 'weak' });
    expect(res.status).toBe(400);
    expect((res.body as ErrorBody).code).toBe('VALIDATION_ERROR');
    // Request-id traceability: header set by middleware, echoed in the body.
    expect(res.headers['x-request-id']).toBeDefined();
    expect((res.body as ErrorBody).requestId).toBe(res.headers['x-request-id']);
  });

  let accessToken: string;
  let refreshToken: string;

  it('signs in and returns tokens + user', async () => {
    const res = await signIn({
      email: landlordEmail,
      password,
      deviceId: 'e2e-device',
    });
    expect(res.status).toBe(200);
    const body = res.body as SignInBody;
    expect(body.accessToken).toBeDefined();
    expect(body.refreshToken).toBeDefined();
    expect(body.tokenType).toBe('Bearer');
    expect(body.user.email).toBe(landlordEmail);
    accessToken = body.accessToken;
    refreshToken = body.refreshToken;
  });

  it('rejects a wrong password with INVALID_CREDENTIALS', async () => {
    const res = await signIn({
      email: landlordEmail,
      password: 'WrongPassword123!',
    });
    expect(res.status).toBe(401);
    expect((res.body as ErrorBody).code).toBe('INVALID_CREDENTIALS');
  });

  describe('POST /api/auth/refresh', () => {
    it('returns new tokens and the new accessToken works on /api/me', async () => {
      // Fresh sign-in: keeps the suite-level accessToken/refreshToken intact
      // for the logout test further down.
      const signedIn = await signIn({ email: landlordEmail, password });
      expect(signedIn.status).toBe(200);
      const { refreshToken: freshRefresh } = signedIn.body as SignInBody;

      const res = await refresh({ refreshToken: freshRefresh });
      expect(res.status).toBe(200);
      const body = res.body as RefreshBody;
      expect(body.accessToken).toBeDefined();
      expect(body.refreshToken).toBeDefined();
      expect(body.tokenType).toBe('Bearer');
      expect(body.expiresIn).toBeGreaterThan(0);
      expect(body.refreshExpiresIn).toBeGreaterThan(0);
      expect(body.user.email).toBe(landlordEmail);

      const me = await request(httpServer(app))
        .get('/api/me')
        .set('Authorization', `Bearer ${body.accessToken}`);
      expect(me.status).toBe(200);
      expect((me.body as ProfileBody).email).toBe(landlordEmail);
    });

    it('returns 401 UNAUTHORIZED for a garbage refresh token', async () => {
      const res = await refresh({ refreshToken: 'garbage-not-a-token' });
      expect(res.status).toBe(401);
      expect((res.body as ErrorBody).code).toBe('UNAUTHORIZED');
    });
  });

  it('uses the same error for unknown emails (no user enumeration)', async () => {
    const res = await signIn({
      email: `e2e-ghost-${runId}@example.com`,
      password: 'WrongPassword123!',
    });
    expect(res.status).toBe(401);
    expect((res.body as ErrorBody).code).toBe('INVALID_CREDENTIALS');
  });

  it('locks the email after repeated failures', async () => {
    await signUp({ email: lockoutEmail, password });
    for (let i = 0; i < 5; i++) {
      await signIn({ email: lockoutEmail, password: 'WrongPassword123!' });
    }
    const res = await signIn({ email: lockoutEmail, password });
    expect(res.status).toBe(423);
    expect((res.body as ErrorBody).code).toBe('ACCOUNT_TEMPORARILY_LOCKED');
  });

  it('rejects /api/me without a token', async () => {
    const res = await request(httpServer(app)).get('/api/me');
    expect(res.status).toBe(401);
  });

  it('returns the profile on /api/me with a valid token', async () => {
    const res = await request(httpServer(app))
      .get('/api/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(res.status).toBe(200);
    const body = res.body as ProfileBody;
    expect(body.email).toBe(landlordEmail);
    expect(res.body).not.toHaveProperty('keycloakSub');
  });

  it('updates preferences', async () => {
    const res = await request(httpServer(app))
      .patch('/api/me/preferences')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ language: 'ro', defaultCurrency: 'USD' });
    expect(res.status).toBe(200);
    const body = res.body as ProfileBody;
    expect(body.language).toBe('ro');
    expect(body.defaultCurrency).toBe('USD');
  });

  it('logs out and denylists the access token', async () => {
    const res = await request(httpServer(app))
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ refreshToken, deviceId: 'e2e-device' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });

    const me = await request(httpServer(app))
      .get('/api/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(me.status).toBe(401);
    expect((me.body as ErrorBody).code).toBe('TOKEN_REVOKED');
  });

  it('blocks BLOCKED users from sign-in and protected endpoints', async () => {
    await signUp({ email: blockedEmail, password });
    const signedIn = await signIn({ email: blockedEmail, password });
    const blockedToken = (signedIn.body as SignInBody).accessToken;

    await dataSource.query(
      `UPDATE users SET status = 'BLOCKED' WHERE email = $1`,
      [blockedEmail],
    );

    const me = await request(httpServer(app))
      .get('/api/me')
      .set('Authorization', `Bearer ${blockedToken}`);
    expect(me.status).toBe(403);
    expect((me.body as ErrorBody).code).toBe('USER_BLOCKED');

    const res = await signIn({ email: blockedEmail, password });
    expect(res.status).toBe(403);
    expect((res.body as ErrorBody).code).toBe('USER_BLOCKED');
  });
});
