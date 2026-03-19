export class AppError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly module: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class ProviderError extends AppError {
  constructor(providerId: string, message: string, cause?: unknown) {
    super(message, 'PROVIDER_ERROR', providerId, cause);
    this.name = 'ProviderError';
  }
}

export class ConfigError extends AppError {
  constructor(message: string, cause?: unknown) {
    super(message, 'CONFIG_ERROR', 'config', cause);
    this.name = 'ConfigError';
  }
}
