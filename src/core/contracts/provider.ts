export interface ProviderResult<T> {
  data: T;
  fromCache: boolean;
  fetchedAt: Date;
  warnings: string[];
}

export interface ContextProvider<T> {
  readonly id: string;
  readonly name: string;
  isEnabled(): boolean;
  fetch(): Promise<ProviderResult<T>>;
}
