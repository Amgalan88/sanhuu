// POST /api/key — өрхийн түлхүүрийг гишүүнд нь өгөх, хуучин мөрийг түгжих.
import { createDeps } from './_key/deps.js';
import { handleKey } from './_key/logic.js';

export const POST = (request) => handleKey(request, createDeps());
