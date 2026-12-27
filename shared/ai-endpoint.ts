/** Whether both endpoints are on the same server, so a key given for one may be sent to the other. */
export function sameEndpointOrigin(a: string, b: string): boolean {
  return URL.canParse(a) && URL.canParse(b) && new URL(a).origin === new URL(b).origin;
}
