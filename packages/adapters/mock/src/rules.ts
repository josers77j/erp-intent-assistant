export interface MockFieldMarkerRule {
  readonly key: string;
  readonly after: readonly string[];
}

export interface MockActionRule {
  readonly actionId: string;
  readonly triggers: readonly string[];
  readonly resourceKeywords?: readonly string[];
  readonly actionVerbs?: readonly string[];
  readonly standaloneResources?: readonly string[];
  readonly nameField?: MockFieldMarkerRule;
  readonly entityField?: MockFieldMarkerRule;
  readonly linesField?: MockFieldMarkerRule;
}

export interface MockAmbiguityRule {
  readonly triggers: readonly string[];
  readonly resourceKeywords?: readonly string[];
  readonly actionVerbs?: readonly string[];
  readonly candidateActionIds: readonly string[];
}

export interface MockAdapterOptions {
  readonly rules: readonly MockActionRule[];
  readonly ambiguityRules?: readonly MockAmbiguityRule[];
}
