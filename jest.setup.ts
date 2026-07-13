import { Logger } from '@nestjs/common';

/**
 * @description Silence NestJS logging during tests — specs intentionally drive error paths
 * (filters, compensating cleanup) and the resulting log lines drown jest output.
 * Real assertions never rely on log output; they inspect responses and mocks
 * */
Logger.overrideLogger(false);
