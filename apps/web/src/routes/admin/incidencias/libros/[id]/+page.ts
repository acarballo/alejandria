import { redirect } from '@sveltejs/kit';

export function load({ params }: { params: { id: string } }) {
  throw redirect(308, `/admin/calidad/libros/${params.id}`);
}
