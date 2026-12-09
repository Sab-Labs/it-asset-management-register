import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('reports liveness without exposing any other detail', () => {
    const controller = new HealthController();

    expect(controller.getLiveness()).toEqual({ status: 'ok' });
  });
});
