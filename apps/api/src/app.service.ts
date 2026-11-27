import { Injectable } from '@nestjs/common';
import { PACKAGE_NAME } from '@erp-intent/core';

export interface HealthStatus {
  status: 'ok';
}

@Injectable()
export class AppService {
  getCorePackageName(): string {
    return PACKAGE_NAME;
  }

  getHealth(): HealthStatus {
    return { status: 'ok' };
  }
}
