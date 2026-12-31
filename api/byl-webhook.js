// POST /api/byl-webhook — Byl.mn төлбөр орсныг мэдэгдэнэ. Гарын үсгээр шалгана.
import { createDeps } from './_byl/deps.js';
import { handleWebhook } from './_byl/logic.js';

export const POST = (request) => handleWebhook(request, createDeps());
