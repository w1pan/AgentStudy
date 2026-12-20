/** Route the first document before importing either the journal or the WebGL scene. */
export function showLanding(hash: string, desktop: boolean, userAgent: string) {
  return !hash && desktop && !/Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(userAgent)
}
