export const PASSWORD_MIN = 8;
/** New passwords: at least 8 characters with a letter and a number. Leaked passwords are refused by the sign-in service itself. */
export function strongPassword(p: string) {
  return p.length >= PASSWORD_MIN && /\p{L}/u.test(p) && /\d/.test(p);
}
