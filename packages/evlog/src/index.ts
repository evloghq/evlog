export {
  AUDIT_SCHEMA_VERSION,
  AuditDeniedError,
  audit,
  auditDiff,
  auditEnricher,
  auditOnly,
  auditRedactPreset,
  buildAuditFields,
  defineAuditAction,
  mockAudit,
  relayAudit,
  signed,
  withAudit,
  withAuditMethods,
} from './audit'
export type {
  AuditDiffOptions,
  DefineAuditActionOptions,
  AuditEnricherOptions,
  AuditInput,
  AuditMatcher,
  AuditMethod,
  AuditPatchOp,
  AuditableLogger,
  DefinedAuditAction,
  DrainFn,
  ForkableLogger,
  MockAudit,
  RelayAuditEntry,
  RelayAuditOptions,
  RelayAuditResult,
  SignedChainState,
  SignedOptions,
  WithAuditContext,
  WithAuditOptions,
} from './audit'
export { createAuditLog, memoryAuditStore, sqlAuditStore } from './audit-log'
export type { AuditLog, AuditLogOptions, AuditPage, AuditQuery, AuditStore, SqlAuditStoreOptions } from './audit-log'
export {
  defineAuditCatalog,
  defineError,
  defineErrorCatalog,
  findErrorDefinition,
  formatError,
  listErrorDefinitions,
  toErrorReference,
} from './catalog'
export type {
  AnyDefinedError,
  AuditCatalog,
  AuditCatalogEntry,
  AuditCatalogMap,
  CatalogError,
  DefinedCatalogAudit,
  DefinedError,
  ErrorCatalog,
  ErrorCatalogEntry,
  ErrorCatalogMap,
  ErrorCatalogOptions,
  ErrorReferenceEntry,
  ErrorFactoryOpts,
  ErrorFactoryOverrides,
} from './catalog'
export { EvlogError, createError, createEvlogError } from './error'
export { child, createLogger, createRequestLogger, getEnvironment, initLogger, isEnabled, log, shouldKeep, withTag } from './logger'
export { default } from './logger'
export { isLevelEnabled } from './utils'
export { getLogger, useLogger } from './runtime/server/useLogger'
export { parseError } from './runtime/utils/parseError'

// Building blocks promoted from `evlog/toolkit` for ergonomics on the canonical
// entrypoint. The toolkit subpath remains the comprehensive one.
export { definePlugin, drainPlugin, enricherPlugin } from './shared/plugin'
export type {
  ClientLogContext,
  EvlogPlugin,
  PluginRunner,
  PluginSetupContext,
  RequestFinishContext,
  RequestLifecycleContext,
} from './shared/plugin'
export { defineEvlog, mergeEvlogConfig, toLoggerConfig, toMiddlewareOptions } from './shared/define'
export type { EvlogConfig, EvlogLogsConfig, EvlogMapConfig, EvlogMapRuleId } from './shared/define'

export type {
  AuditAction,
  AuditActionDefinition,
  AuditActor,
  AuditChanges,
  AuditFields,
  AuditLoggerMethod,
  AuditSeverity,
  AuditTarget,
  BaseWideEvent,
  DeepPartial,
  DrainContext,
  EnrichContext,
  EnvironmentContext,
  ErrorCode,
  ErrorOptions,
  EvlogErrorData,
  FieldContext,
  H3EventContext,
  IngestPayload,
  InternalFields,
  Log,
  LoggerConfig,
  LoggerInstanceOptions,
  LogLevel,
  ParsedError,
  RedactConfig,
  RedactReplacement,
  RedactReplacementContext,
  RegisteredAuditCatalogs,
  RegisteredErrorCatalogs,
  RequestLogger,
  RequestLoggerOptions,
  SamplingConfig,
  SamplingRates,
  ServerEvent,
  TaggedLog,
  TailSamplingCondition,
  TailSamplingContext,
  TransportConfig,
  WideEvent,
} from './types'
