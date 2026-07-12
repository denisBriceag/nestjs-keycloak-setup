import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { Server } from 'net';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from '../src/app.module';

// getHttpServer() is typed any in NestJS; cast once here so callers are type-safe
function httpServer(app: INestApplication): Server {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return -- INestApplication.getHttpServer() returns any; runtime value is always http.Server
  return app.getHttpServer();
}

interface LiveBody {
  status: string;
}

interface ReadyBody {
  status: string;
  details: {
    postgresApp: { status: string };
    redis: { status: string };
    keycloak: { status: string };
  };
}

describe('Health (e2e) — requires docker compose infra', () => {
  let app: INestApplication;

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
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/health/live returns ok', async () => {
    const res = await request(httpServer(app)).get('/api/health/live');
    expect(res.status).toBe(200);
    expect((res.body as LiveBody).status).toBe('ok');
  });

  it('GET /api/health/ready reports all dependencies up', async () => {
    const res = await request(httpServer(app)).get('/api/health/ready');
    expect(res.status).toBe(200);
    const body = res.body as ReadyBody;
    expect(body.details.postgresApp.status).toBe('up');
    expect(body.details.redis.status).toBe('up');
    expect(body.details.keycloak.status).toBe('up');
  });

  it('GET /api/health mirrors readiness', async () => {
    const res = await request(httpServer(app)).get('/api/health');
    expect(res.status).toBe(200);
    expect((res.body as LiveBody).status).toBe('ok');
  });
});
