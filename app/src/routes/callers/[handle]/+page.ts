import { error } from '@sveltejs/kit';
import { isHandle } from '../../../lib/format';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params }) => {
	const handle = params.handle.replace(/^@/, '');
	if (!isHandle(handle)) {
		error(404, 'X handles use 1 to 15 letters, numbers or underscores. Check the link and try again.', { kind: 'caller' });
	}
	return { handle };
};
