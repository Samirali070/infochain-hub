/** Never expose provider response bodies, prompts, headers, keys or project IDs. */
export function geminiFailure(status: number): { error: string; status: number } {
  switch (status) {
    case 400: return {error:"Gemini rejected the request format (HTTP 400). The Spot/Perp schema or provider settings need review.",status:502};
    case 401: case 403: return {error:`Gemini denied API access (HTTP ${status}). Check key/project access in AI Studio; do not enable billing automatically.`,status:502};
    case 404: return {error:"Gemini model unavailable (HTTP 404). Check model availability for this project.",status:502};
    case 429: return {error:"Gemini quota or rate limit reached (HTTP 429). Try later; no automatic retry.",status:429};
    case 500: case 502: case 503: case 504: return {error:`Gemini is temporarily unavailable (HTTP ${status}). Try again later; no automatic retry.`,status:503};
    default: return {error:`Gemini request failed (HTTP ${status}). No trade has been sent.`,status:502};
  }
}
