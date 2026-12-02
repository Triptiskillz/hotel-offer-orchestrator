/** Error carrying an HTTP status code; handled by the central error middleware. */
export class HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'HttpError';
  }
}
