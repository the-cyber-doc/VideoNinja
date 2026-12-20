// The multi-select drop-down's choices ($lib/MultiSelect.svelte): IDs kept sorted, so that two
// selections compare as lists.

export interface Choice<Id extends string | number> {
	id: Id;
	name: string;
}

/** The names of the chosen ones, in the choices' order (unknown IDs left out). */
export const namesOf = <Id extends string | number>(choices: Choice<Id>[], chosen: Id[]) =>
	choices.filter((c) => chosen.includes(c.id)).map((c) => c.name);

/** The ID added or removed. */
export function toggledId<Id extends string | number>(chosen: Id[], id: Id): Id[] {
	const out = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id];
	return out.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export const sameIds = <Id>(a: Id[], b: Id[]) => a.length === b.length && a.every((x) => b.includes(x));
