import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  MAXIMUM_PROMPT_LENGTH,
  PARSE_RATE_LIMIT_MAXIMUM_REQUESTS,
  PARSE_RATE_LIMIT_WINDOW_MILLISECONDS,
} from '@/lib/constants';
import { SlidingWindowRateLimiter } from '@/lib/rate-limit';
import { RuleDraftRejectedError } from '@/lib/rule-draft';
import { RuleWriterUnavailableError, VultrRuleWriter } from '@/lib/rule-writer';

const requestSchema = z.object({ instruction: z.string().trim().min(3).max(MAXIMUM_PROMPT_LENGTH) });
const rateLimiter = new SlidingWindowRateLimiter(PARSE_RATE_LIMIT_WINDOW_MILLISECONDS, PARSE_RATE_LIMIT_MAXIMUM_REQUESTS);

const HTTP_BAD_REQUEST = 400;
const HTTP_UNPROCESSABLE = 422;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_SERVER_ERROR = 500;
const HTTP_BAD_GATEWAY = 502;

export async function POST(request: Request): Promise<NextResponse> {
  const clientKey = request.headers.get('x-forwarded-for') ?? 'local';
  if (!rateLimiter.allow(clientKey, Date.now())) {
    return NextResponse.json({ error: 'Too many requests. Wait a minute and try again.' }, { status: HTTP_TOO_MANY_REQUESTS });
  }

  const body = requestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json(
      { error: `Describe the rule in 3 to ${MAXIMUM_PROMPT_LENGTH} characters.` },
      { status: HTTP_BAD_REQUEST },
    );
  }

  const apiKey = process.env.VULTR_INFERENCE_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: 'The rule writer is not configured on this server.' }, { status: HTTP_SERVER_ERROR });
  }

  try {
    const writer = new VultrRuleWriter(apiKey, process.env.POCKETPILOT_MODEL || undefined);
    const draft = await writer.write(body.data.instruction);
    return NextResponse.json({ draft });
  } catch (error) {
    if (error instanceof RuleDraftRejectedError) {
      return NextResponse.json({ error: error.message }, { status: HTTP_UNPROCESSABLE });
    }
    if (error instanceof RuleWriterUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: HTTP_BAD_GATEWAY });
    }
    throw error;
  }
}
