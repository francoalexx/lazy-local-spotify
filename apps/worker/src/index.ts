import { createHandler } from './api.ts';
import { r2Storage } from './r2.ts';

export default {
  fetch(request: Request, env: Env) {
    return createHandler(r2Storage(env.BUCKET), env.ADMIN_KEY)(request);
  },
} satisfies ExportedHandler<Env>;
