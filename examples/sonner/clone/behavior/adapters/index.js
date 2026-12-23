// The one place that picks each adapter's implementation.
import { assertBackend } from './backend.js';
import { createLocalBackend } from './backend.local.js';

export const backend = assertBackend(createLocalBackend());
