import { HealthController } from './health.controller';
import { CheckReadinessUseCase } from './use-cases/check-readiness.use-case';

const ready = new CheckReadinessUseCase({
  pingDatabase: () => Promise.resolve(),
  checkUploads: () => Promise.resolve(),
});

describe('HealthController', () => {
  it('reports liveness without exposing any other detail', () => {
    const controller = new HealthController(ready);
    expect(controller.getLiveness()).toEqual({ status: 'ok' });
  });

  it('reports readiness without exposing any other detail', async () => {
    const controller = new HealthController(ready);
    await expect(controller.getReadiness()).resolves.toEqual({ status: 'ok' });
  });
});
