export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function background(
  work: Promise<unknown>,
  failed: (message: string) => void,
): Promise<void> {
  try {
    await work;
  } catch (error) {
    failed(errorText(error));
  }
}
