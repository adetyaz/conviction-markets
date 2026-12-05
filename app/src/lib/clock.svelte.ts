import { createSubscriber } from 'svelte/reactivity';

/** Ticks once a second while anything on screen reads `clock.now`. */
const subscribe = createSubscriber((update) => {
	const t = setInterval(update, 1000);
	return () => clearInterval(t);
});

export const clock = {
	/** Current time in unix seconds. */
	get now() {
		subscribe();
		return Date.now() / 1000;
	}
};
