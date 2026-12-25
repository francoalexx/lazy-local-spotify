import { createHandler } from './api.ts';
import { r2Storage } from './r2.ts';
import { createSite } from './site.ts';

export default {
  fetch(request: Request, env: Env) {
    const api = createHandler(r2Storage(env.BUCKET), env.ADMIN_KEY);
    return createSite(api, (asset) => env.ASSETS.fetch(asset))(request);
  },
} satisfies ExportedHandler<Env>;
