// Skeleton only. The routes and storage backends arrive in Phase 2 (docs/plan.md).
export const packageName = '@lazylocal/worker';

export default {
  fetch(_request: Request, _env: Env, _ctx: ExecutionContext): Response {
    return new Response('Not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;
