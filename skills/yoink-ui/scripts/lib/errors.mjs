export class YoinkError extends Error {
  constructor(message, exitCode = 1) {
    super(message);
    this.name = 'YoinkError';
    this.exitCode = exitCode;
  }
}
