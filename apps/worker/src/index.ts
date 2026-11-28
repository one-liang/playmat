import { handleRequest } from './app';

export { Room } from './room';

export default {
  fetch(request) {
    return handleRequest(request);
  },
} satisfies ExportedHandler<Env>;
