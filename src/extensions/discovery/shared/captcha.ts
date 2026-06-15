export interface CaptchaEnvelopeInput {
  engine?: string
  action?: string
  verifyUrl?: string
  message?: string
}

export interface CaptchaEnvelope {
  ok: false
  reason: 'captcha_required'
  engine?: string
  action?: string
  verify_url?: string
  message: string
}

export function buildCaptchaEnvelope(input: CaptchaEnvelopeInput): CaptchaEnvelope {
  return {
    ok: false,
    reason: 'captcha_required',
    engine: input.engine,
    action: input.action,
    verify_url: input.verifyUrl,
    message: input.message || 'Human verification required',
  }
}
