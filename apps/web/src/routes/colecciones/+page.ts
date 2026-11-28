import { redirect } from '@sveltejs/kit';

export function load({ url }: { url: URL }) {
  throw redirect(308, `/categorias${url.search}`);
}
