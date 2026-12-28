export function allowedEmail(email) {
  return typeof email === "string" && /^[^@\s]+@fas\.com\.uy$/i.test(email.trim());
}

export async function authorized(ctx) {
  if (!ctx?.access) return false;
  try {
    const identity = await ctx.access.getIdentity();
    return allowedEmail(identity?.email);
  } catch {
    return false;
  }
}
