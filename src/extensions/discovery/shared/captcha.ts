export interface CaptchaEnvelopeInput {
  engine?: string
  action?: string
  verifyUrl?: string
  verifyPartition?: string
  verifyProxyMode?: 'system' | 'none'
  message?: string
}

export interface CaptchaEnvelope {
  ok: false
  reason: 'captcha_required'
  engine?: string
  action?: string
  verify_url?: string
  verify_partition?: string
  verify_proxy_mode?: 'system' | 'none'
  message: string
}

export function buildCaptchaEnvelope(input: CaptchaEnvelopeInput): CaptchaEnvelope {
  return {
    ok: false,
    reason: 'captcha_required',
    engine: input.engine,
    action: input.action,
    verify_url: input.verifyUrl,
    verify_partition: input.verifyPartition,
    verify_proxy_mode: input.verifyProxyMode,
    message: input.message || 'Human verification required',
  }
}
