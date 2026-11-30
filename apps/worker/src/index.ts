import { handleRequest } from './app';

export { Room } from './room';

export default {
  fetch(request, env) {
    return handleRequest(request, env);
  },
} satisfies ExportedHandler<Env>;
