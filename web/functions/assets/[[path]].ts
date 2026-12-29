/**
 * Cloudflare Pages Function for the built files. Their names change with their
 * content, so browsers keep them for a year (#410). Pages answers a missing file
 * with index.html and status 200; that must be a 404, or a browser would keep a
 * page under a script's name.
 */
interface Context {
  next: () => Promise<Response>
}

export async function onRequestGet({ next }: Context): Promise<Response> {
  const file = await next()
  if (file.headers.get('Content-Type')?.startsWith('text/html')) {
    return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })
  }
  if (!file.ok) return file // 304: the browser keeps what it has.
  const kept = new Response(file.body, file)
  kept.headers.set('Cache-Control', 'public, max-age=31536000, immutable')
  return kept
}
