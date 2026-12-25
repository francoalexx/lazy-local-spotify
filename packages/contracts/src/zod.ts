import * as z from 'zod';

// Without this, zod probes for `new Function`, which a Content Security Policy blocks and reports. It has to run
// before any schema is created, so every schema module imports `z` from here.
z.config({ jitless: true });

export { z };
