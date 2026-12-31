// POST /api/byl — төлбөрийн хуудас нээх, төлсөн эсэхийг шалгах.
import { createDeps } from './_byl/deps.js';
import { handleByl } from './_byl/logic.js';

export const POST = (request) => handleByl(request, createDeps());
