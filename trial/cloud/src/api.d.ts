export function handle(
	request: Request,
	storage: DurableObjectStorage,
	env: Record<string, string>,
): Promise<Response>;
