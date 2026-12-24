export function remote(
	request: Request,
	storage: DurableObjectStorage,
	env: Record<string, string>,
): Promise<Response>;
export function external(path: string): boolean;
