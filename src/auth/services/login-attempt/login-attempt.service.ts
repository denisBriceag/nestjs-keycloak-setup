import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';

import { RedisService } from '@core/redis/redis.service';
import { authConfig } from '@core/config/configs/auth.config';

import { ErrorCodes } from '@common/errors/error-codes';
import { AppException } from '@common/errors/app.exception';

const DEVICE_WINDOW_SECONDS = 600;
const DEVICE_MAX_ATTEMPTS = 20;

const lockedException = () =>
  new AppException(
    ErrorCodes.ACCOUNT_TEMPORARILY_LOCKED,
    'Too many failed attempts. Try again later.',
    HttpStatus.LOCKED,
  );
const tooManyException = () =>
  new AppException(
    ErrorCodes.TOO_MANY_REQUESTS,
    'Too many requests. Try again later.',
    HttpStatus.TOO_MANY_REQUESTS,
  );

@Injectable()
export class LoginAttemptService {
  private readonly _maxFailures: number;
  private readonly _failureWindowSeconds: number;
  private readonly _lockoutSeconds: number;
  private readonly _maxPerIpPerMinute: number;
  private readonly _signUpPerMinute: number;
  private readonly _signUpPerHour: number;

  constructor(
    private readonly _redis: RedisService,
    @Inject(authConfig.KEY)
    config: ConfigType<typeof authConfig>,
  ) {
    this._maxFailures = config.signInMaxFailures;
    this._failureWindowSeconds = config.signInFailureWindowSeconds;
    this._lockoutSeconds = config.lockoutSeconds;
    this._maxPerIpPerMinute = config.signInMaxPerIpPerMinute;
    this._signUpPerMinute = config.signUpMaxPerIpPerMinute;
    this._signUpPerHour = config.signUpMaxPerIpPerHour;
  }

  async assertSignInAllowed(
    email: string,
    ip: string,
    deviceId?: string,
  ): Promise<void> {
    if (await this._redis.exists(`auth:lockout:email:${email}`))
      throw lockedException();
    if (await this._redis.exists(`auth:lockout:ip:${ip}`))
      throw lockedException();

    const ipAttempts = await this._redis.incrWithWindow(
      `auth:sign-in:ip:${ip}`,
      60,
    );
    if (ipAttempts > this._maxPerIpPerMinute) {
      await this._redis.setex(
        `auth:lockout:ip:${ip}`,
        this._lockoutSeconds,
        '1',
      );
      throw lockedException();
    }

    if (deviceId) {
      const deviceAttempts = await this._redis.incrWithWindow(
        `auth:sign-in:device:${deviceId}`,
        DEVICE_WINDOW_SECONDS,
      );
      if (deviceAttempts > DEVICE_MAX_ATTEMPTS) throw tooManyException();
    }
  }

  async recordFailedSignIn(email: string): Promise<void> {
    const failures = await this._redis.incrWithWindow(
      `auth:sign-in:email:${email}`,
      this._failureWindowSeconds,
    );
    if (failures >= this._maxFailures) {
      await this._redis.setex(
        `auth:lockout:email:${email}`,
        this._lockoutSeconds,
        '1',
      );
    }
  }

  async resetSignIn(email: string): Promise<void> {
    await this._redis.del(
      `auth:sign-in:email:${email}`,
      `auth:lockout:email:${email}`,
    );
  }

  async assertSignUpAllowed(ip: string): Promise<void> {
    const perMinute = await this._redis.incrWithWindow(
      `auth:sign-up:ip:${ip}:minute`,
      60,
    );
    if (perMinute > this._signUpPerMinute) throw tooManyException();
    const perHour = await this._redis.incrWithWindow(
      `auth:sign-up:ip:${ip}:hour`,
      3600,
    );
    if (perHour > this._signUpPerHour) throw tooManyException();
  }
}
