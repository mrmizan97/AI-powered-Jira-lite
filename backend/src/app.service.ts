import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getInfo() {
    return {
      name: 'Flowboard API',
      description: 'Multi-tenant Jira-lite tracker',
      status: 'ok',
    };
  }
}
